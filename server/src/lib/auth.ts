import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { HttpError, clientIp } from './http.js';
import { newId, nowIso, randomToken, sha256 } from './util.js';
import { PERMISSIONS, type Permission } from '../db/schema.js';
import type { Row, Store } from '../db/store.js';

export interface PlayerCtx {
  playerNumber: string;
  gamingName: string;
  email: string;
  status: string;
}

export interface AdminCtx {
  email: string;
  name: string;
  role: 'MASTER' | 'SUB';
  status: string;
  permissions: Permission[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      store: Store;
      player?: PlayerCtx;
      admin?: AdminCtx;
      session?: Row;
      sessionToken?: string;
    }
  }
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  if (!hash) return false;
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    return false;
  }
}

export function sessionTtlMs(kind: 'PLAYER' | 'ADMIN'): number {
  return kind === 'PLAYER'
    ? config.playerSessionDays * 24 * 60 * 60 * 1000
    : config.adminSessionHours * 60 * 60 * 1000;
}

export async function createSession(
  store: Store,
  opts: { kind: 'PLAYER' | 'ADMIN'; subject: string; role: string; req: Request },
): Promise<{ token: string; expiresAt: string }> {
  const token = randomToken(32);
  const ttl = sessionTtlMs(opts.kind);
  const expiresAt = new Date(Date.now() + ttl).toISOString();
  await store.insert('SESSIONS', {
    id: sha256(token),
    kind: opts.kind,
    subject: opts.subject,
    role: opts.role,
    expiresAt,
    createdAt: nowIso(),
    revokedAt: '',
    ip: clientIp(opts.req),
    userAgent: String(opts.req.headers['user-agent'] || '').slice(0, 200),
  });
  return { token, expiresAt };
}

export function setSessionCookie(res: Response, token: string, kind: 'PLAYER' | 'ADMIN'): void {
  const maxAge = sessionTtlMs(kind);
  res.cookie(config.sessionCookie, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(config.sessionCookie, { path: '/' });
}

export function adminPermissions(store: Store, email: string, role: string): Permission[] {
  if (role === 'MASTER') return [...PERMISSIONS];
  return store
    .find<Row>('ADMIN_PERMISSIONS', (row) => row.email === email && (row.enabled === true || row.enabled === 'true'))
    .map((row) => row.permission as Permission)
    .filter((p) => (PERMISSIONS as readonly string[]).includes(p));
}

export async function revokeSessions(store: Store, subject: string, kind?: 'PLAYER' | 'ADMIN'): Promise<number> {
  const rows = store.find<Row>(
    'SESSIONS',
    (row) => row.subject === subject && !row.revokedAt && (!kind || row.kind === kind),
  );
  for (const row of rows) {
    await store.update('SESSIONS', row.id, { revokedAt: nowIso() });
  }
  return rows.length;
}

function tokenFromRequest(req: Request): string {
  const cookies = (req as any).cookies || {};
  return typeof cookies[config.sessionCookie] === 'string' ? cookies[config.sessionCookie] : '';
}

function activeSession(store: Store, req: Request): Row | null {
  const token = tokenFromRequest(req);
  if (!token) return null;
  const session = store.getById<Row>('SESSIONS', sha256(token));
  if (!session) return null;
  if (session.revokedAt) return null;
  if (Date.parse(String(session.expiresAt)) < Date.now()) return null;
  req.session = session;
  req.sessionToken = token;
  return session;
}

/** Attaches player / admin context when a valid session cookie is present. */
export function attachSession(req: Request, _res: Response, next: NextFunction): void {
  const store = req.store;
  const session = activeSession(store, req);
  if (session) {
    if (session.kind === 'PLAYER') {
      const profile = store.getById<Row>('PROFILES', session.subject);
      const priv = store.getById<Row>('PRIVATE_DATA', session.subject);
      if (profile && priv && profile.status === 'ACTIVE') {
        req.player = {
          playerNumber: profile.playerNumber,
          gamingName: profile.gamingName,
          email: priv.email,
          status: profile.status,
        };
      }
    } else if (session.kind === 'ADMIN') {
      const admin = store.getById<Row>('ADMIN_USERS', session.subject);
      if (admin && admin.status === 'ACTIVE') {
        req.admin = {
          email: admin.email,
          name: admin.name || (admin.role === 'MASTER' ? 'GAMING HIRU' : 'YT EVENT ADMIN'),
          role: admin.role === 'MASTER' ? 'MASTER' : 'SUB',
          status: admin.status,
          permissions: adminPermissions(store, admin.email, admin.role),
        };
      }
    }
  }
  next();
}

export function requirePlayer(req: Request, _res: Response, next: NextFunction): void {
  if (!req.player) {
    next(new HttpError(401, 'Player login required.', 'not_authenticated'));
    return;
  }
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.admin) {
    next(new HttpError(401, 'Administrator login required.', 'not_authenticated'));
    return;
  }
  next();
}

export function requireMaster(req: Request, _res: Response, next: NextFunction): void {
  if (!req.admin) {
    next(new HttpError(401, 'Administrator login required.', 'not_authenticated'));
    return;
  }
  if (req.admin.role !== 'MASTER') {
    next(new HttpError(403, 'Only GAMING HIRU (Master Admin) can perform this action.', 'master_only'));
    return;
  }
  next();
}

export function hasPermission(admin: AdminCtx | undefined, permission: Permission): boolean {
  if (!admin) return false;
  if (admin.role === 'MASTER') return true;
  return admin.permissions.includes(permission);
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.admin) {
      next(new HttpError(401, 'Administrator login required.', 'not_authenticated'));
      return;
    }
    if (!hasPermission(req.admin, permission)) {
      next(
        new HttpError(
          403,
          `Your administrator account does not have the "${permission}" permission.`,
          'missing_permission',
        ),
      );
      return;
    }
    next();
  };
}

export async function logActivity(
  store: Store,
  admin: AdminCtx | undefined,
  entry: {
    action: string;
    section?: string;
    prevStatus?: string;
    newStatus?: string;
    reason?: string;
    adminName?: string;
    adminEmail?: string;
    role?: string;
  },
): Promise<void> {
  await store.insert('ADMIN_ACTIVITY_LOGS', {
    id: newId('log'),
    adminName: entry.adminName || admin?.name || 'SYSTEM',
    adminEmail: entry.adminEmail || admin?.email || 'system',
    role: entry.role || admin?.role || 'SYSTEM',
    action: entry.action,
    section: entry.section || '',
    prevStatus: entry.prevStatus || '',
    newStatus: entry.newStatus || '',
    reason: entry.reason || '',
    createdAt: nowIso(),
  });
}
