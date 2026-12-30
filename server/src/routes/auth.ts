import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config, masterPasswordConfigured } from '../config.js';
import { HttpError, assert, clientIp, param } from '../lib/http.js';
import {
  clearSessionCookie,
  createSession,
  hashPassword,
  requirePlayer,
  revokeSessions,
  setSessionCookie,
  verifyPassword,
  type AdminCtx,
  type PlayerCtx,
} from '../lib/auth.js';
import { cleanText, isEmail, nowIso, randomToken, sha256, upper } from '../lib/util.js';
import { notifyMaster } from '../lib/notify.js';
import { REGIONS } from '../db/schema.js';
import { newId } from '../lib/util.js';
import type { Row, Store } from '../db/store.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.', code: 'rate_limited' },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many registration attempts. Please try again later.', code: 'rate_limited' },
});

function validatePassword(password: string, confirm: string): void {
  assert(typeof password === 'string' && password.length >= 8, 400, 'Password must be at least 8 characters.', 'weak_password');
  assert(password.length <= 128, 400, 'Password is too long.', 'weak_password');
  assert(password === confirm, 400, 'Password confirmation does not match.', 'password_mismatch');
}

export function playerSessionPayload(store: Store, playerNumber: string) {
  const profile = store.getById<Row>('PROFILES', playerNumber);
  const priv = store.getById<Row>('PRIVATE_DATA', playerNumber);
  if (!profile || !priv) return null;
  return {
    playerNumber: profile.playerNumber,
    gamingName: profile.gamingName,
    email: priv.email,
    freeFireId: priv.freeFireId,
    region: profile.region,
    status: profile.status,
    registrationDate: profile.createdAt,
  };
}

authRouter.post('/register', registerLimiter, async (req, res) => {
  const store = req.store;
  const body = req.body || {};
  const freeFireId = cleanText(body.freeFireId, 30);
  const gamingName = cleanText(body.gamingName, 30);
  const email = cleanText(body.email, 254).toLowerCase();
  const region = cleanText(body.region, 40);

  assert(/^[A-Za-z0-9_-]{4,20}$/.test(freeFireId), 400, 'Free Fire ID must be 4-20 letters or numbers.', 'invalid_ff_id');
  assert(/^[\p{L}\p{N} ._-]{3,24}$/u.test(gamingName), 400, 'Gaming Name must be 3-24 characters.', 'invalid_gaming_name');
  assert(isEmail(email), 400, 'Please enter a valid email address.', 'invalid_email');
  assert((REGIONS as readonly string[]).includes(region), 400, 'Please select a valid Free Fire region.', 'invalid_region');
  validatePassword(body.password, body.confirmPassword);

  // Uniqueness checks happen synchronously against the in-memory mirror.
  const existingEmail = store.findOne<Row>('PRIVATE_DATA', (row) => String(row.email).toLowerCase() === email);
  if (existingEmail) throw new HttpError(409, 'This email is already registered.', 'email_taken');
  const existingFf = store.findOne<Row>(
    'PRIVATE_DATA',
    (row) => String(row.freeFireId).toLowerCase() === freeFireId.toLowerCase(),
  );
  if (existingFf) throw new HttpError(409, 'This Free Fire ID is already registered.', 'ff_id_taken');

  const passwordHash = await hashPassword(String(body.password));

  // Re-check after the await so two concurrent requests cannot both pass.
  if (store.findOne<Row>('PRIVATE_DATA', (row) => String(row.email).toLowerCase() === email)) {
    throw new HttpError(409, 'This email is already registered.', 'email_taken');
  }
  if (
    store.findOne<Row>(
      'PRIVATE_DATA',
      (row) => String(row.freeFireId).toLowerCase() === freeFireId.toLowerCase(),
    )
  ) {
    throw new HttpError(409, 'This Free Fire ID is already registered.', 'ff_id_taken');
  }

  let playerNumber = '';
  do {
    const seq = await store.nextCounter('PLAYER_NUMBER');
    playerNumber = `YT-${String(seq).padStart(4, '0')}`;
  } while (store.getById('PROFILES', playerNumber));

  const now = nowIso();
  await store.insert('PROFILES', {
    id: playerNumber,
    playerNumber,
    gamingName,
    region,
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
  });
  await store.insert('PRIVATE_DATA', {
    id: playerNumber,
    playerNumber,
    email,
    freeFireId,
    passwordHash,
    lastLoginAt: '',
    updatedAt: now,
  });

  res.status(201).json({
    message: 'Registration successful! Your player number is ready. Please log in.',
    playerNumber,
  });
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  const store = req.store;
  const email = cleanText(req.body?.email, 254).toLowerCase();
  const password = String(req.body?.password || '');
  assert(isEmail(email), 400, 'Please enter a valid email address.', 'invalid_email');
  assert(password.length > 0, 400, 'Please enter your password.', 'invalid_password');

  const priv = store.findOne<Row>('PRIVATE_DATA', (row) => String(row.email).toLowerCase() === email);
  if (!priv) throw new HttpError(401, 'Invalid email or password.', 'invalid_credentials');
  const valid = await verifyPassword(password, priv.passwordHash);
  if (!valid) throw new HttpError(401, 'Invalid email or password.', 'invalid_credentials');

  const profile = store.getById<Row>('PROFILES', priv.playerNumber);
  if (!profile) throw new HttpError(401, 'Invalid email or password.', 'invalid_credentials');
  if (profile.status !== 'ACTIVE') {
    throw new HttpError(
      403,
      `Your account status is ${profile.status}. Please contact support for help.`,
      'account_inactive',
    );
  }

  const session = await createSession(store, {
    kind: 'PLAYER',
    subject: playerNumberOf(priv),
    role: 'PLAYER',
    req,
  });
  await store.update('PRIVATE_DATA', priv.id, { lastLoginAt: nowIso() });
  setSessionCookie(res, session.token, 'PLAYER');
  res.json({ message: 'Login successful.', player: playerSessionPayload(store, playerNumberOf(priv)) });
});

function playerNumberOf(priv: Row): string {
  return String(priv.playerNumber);
}

authRouter.post('/logout', async (req, res) => {
  if (req.session && req.sessionToken) {
    await req.store.update('SESSIONS', req.session.id, { revokedAt: nowIso() });
  }
  clearSessionCookie(res);
  res.json({ message: 'Logged out.' });
});

authRouter.get('/me', async (req, res) => {
  const store = req.store;
  const payload: Record<string, unknown> = {
    kind: null,
    player: null,
    admin: null,
    googleSheetsConnected: store.driverKind === 'sheets',
    masterPasswordConfigured: masterPasswordConfigured(),
    masterEmail: config.masterEmail,
  };
  if (req.player) {
    payload.kind = 'player';
    payload.player = playerSessionPayload(store, req.player.playerNumber);
  } else if (req.admin) {
    payload.kind = 'admin';
    payload.admin = adminSessionPayload(req.admin);
  }
  res.json(payload);
});

export function adminSessionPayload(admin: AdminCtx) {
  return {
    email: admin.email,
    name: admin.name,
    role: admin.role,
    status: admin.status,
    permissions: admin.permissions,
  };
}

authRouter.post('/forgot-password', loginLimiter, async (req, res) => {
  const store = req.store;
  const email = cleanText(req.body?.email, 254).toLowerCase();
  assert(isEmail(email), 400, 'Please enter a valid email address.', 'invalid_email');

  const priv = store.findOne<Row>('PRIVATE_DATA', (row) => String(row.email).toLowerCase() === email);
  if (priv) {
    const existing = store.findOne<Row>(
      'PASSWORD_RESET_REQUESTS',
      (row) => row.email === email && row.status === 'PENDING',
    );
    if (!existing) {
      await store.insert('PASSWORD_RESET_REQUESTS', {
        id: newId('pwr'),
        playerNumber: priv.playerNumber,
        email,
        status: 'PENDING',
        tokenHash: '',
        tokenExpiresAt: '',
        issuedBy: '',
        issuedAt: '',
        createdAt: nowIso(),
        usedAt: '',
      });
      await notifyMaster(store, {
        type: 'PASSWORD_RESET_REQUEST',
        title: 'PASSWORD RESET REQUESTED',
        body: `${priv.email} (${priv.playerNumber}) requested a password reset.`,
        link: '/admin/hiru/players',
      });
    }
  }
  res.json({
    message:
      'If that email is registered, a reset request has been sent to YT EVENT support. You will receive a one-time reset link from our team.',
  });
});

authRouter.post('/reset-password', loginLimiter, async (req, res) => {
  const store = req.store;
  const token = cleanText(req.body?.token, 200);
  assert(token.length >= 20, 400, 'This reset link is invalid.', 'invalid_token');
  validatePassword(req.body?.password, req.body?.confirmPassword);

  const request = store.findOne<Row>(
    'PASSWORD_RESET_REQUESTS',
    (row) => row.tokenHash === sha256(token) && row.status === 'LINK_SENT',
  );
  assert(request, 400, 'This reset link is invalid or has already been used.', 'invalid_token');
  assert(
    request.tokenExpiresAt && Date.parse(request.tokenExpiresAt) > Date.now(),
    400,
    'This reset link has expired. Please request a new one.',
    'expired_token',
  );

  const priv = store.findOne<Row>('PRIVATE_DATA', (row) => row.email === request.email);
  assert(priv, 400, 'This reset link is invalid.', 'invalid_token');

  await store.update('PRIVATE_DATA', priv.id, {
    passwordHash: await hashPassword(String(req.body.password)),
    updatedAt: nowIso(),
  });
  await store.update('PASSWORD_RESET_REQUESTS', request.id, { status: 'USED', usedAt: nowIso() });
  await revokeSessions(store, request.playerNumber, 'PLAYER');
  res.json({ message: 'Password updated. You can now log in with your new password.' });
});

authRouter.get('/session-info', requirePlayer, (req, res) => {
  const player = req.player as PlayerCtx;
  res.json({ player: playerSessionPayload(req.store, player.playerNumber) });
});

export { clientIp, upper, randomToken };
