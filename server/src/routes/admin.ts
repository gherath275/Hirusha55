import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { Row, Store } from '../db/store.js';
import { config, masterPasswordConfigured } from '../config.js';
import { HttpError, assert, param } from '../lib/http.js';
import {
  adminPermissions,
  clearSessionCookie,
  createSession,
  hashPassword,
  logActivity,
  requireAdmin,
  requireMaster,
  requirePermission,
  revokeSessions,
  setSessionCookie,
  verifyPassword,
  type AdminCtx,
} from '../lib/auth.js';
import { adminSessionPayload } from './auth.js';
import { isRead, markRead, notify, notifyMaster } from '../lib/notify.js';
import { cleanMultiline, cleanText, cleanUrl, isEmail, newId, nowIso, randomToken, sha256 } from '../lib/util.js';
import { DEFAULT_SETTINGS, PERMISSION_LABELS, PERMISSIONS, SECTIONS, type Permission } from '../db/schema.js';
import { computeSectionState } from '../lib/schedule.js';
import { SECTION_PERMISSION } from '../lib/adminMeta.js';
import { settingsMap } from './public.js';

export const adminRouter = Router();

const adminLoginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many admin login attempts. Please wait a few minutes.', code: 'rate_limited' },
});

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Master admin identity comes from configuration; ensure its database row exists. */
async function ensureMasterRow(store: Store): Promise<Row> {
  const email = config.masterEmail;
  const existing = store.getById<Row>('ADMIN_USERS', email);
  if (existing) {
    if (existing.role !== 'MASTER' || existing.status !== 'ACTIVE') {
      await store.update('ADMIN_USERS', email, { role: 'MASTER', status: 'ACTIVE', name: 'GAMING HIRU', updatedAt: nowIso() });
      existing.role = 'MASTER';
      existing.status = 'ACTIVE';
      existing.name = 'GAMING HIRU';
    }
    return existing;
  }
  const row = {
    id: email,
    email,
    name: 'GAMING HIRU',
    role: 'MASTER',
    status: 'ACTIVE',
    passwordHash: '',
    requestNumber: '',
    createdAt: nowIso(),
    updatedAt: nowIso(),
    approvedBy: 'SYSTEM',
    approvedAt: nowIso(),
    lastLoginAt: '',
  };
  await store.insert('ADMIN_USERS', row);
  return row;
}

async function nextRequestNumber(store: Store): Promise<string> {
  let requestNumber = '';
  do {
    const seq = await store.nextCounter('ADMIN_REQUEST');
    requestNumber = `YTE-${String(seq).padStart(4, '0')}`;
  } while (store.findOne<Row>('ADMIN_ACCESS_REQUESTS', (row: Row) => row.requestNumber === requestNumber));
  return requestNumber;
}

/* ------------------------------- LOGIN ------------------------------- */

adminRouter.post('/login', adminLoginLimiter, async (req, res) => {
  const store = req.store;
  const email = cleanText(req.body?.email, 254).toLowerCase();
  const password = String(req.body?.password || '');
  assert(isEmail(email), 400, 'Please enter a valid email address.', 'invalid_email');
  assert(password.length > 0, 400, 'Please enter your password.', 'invalid_password');

  /* ------------- A. GAMING HIRU — MASTER ADMIN ------------- */
  if (email === config.masterEmail) {
    assert(masterPasswordConfigured(), 503, 'Master Admin password is not configured on the server yet. Please set MASTER_ADMIN_PASSWORD in the deployment environment.', 'master_not_configured');
    if (!safeEqual(password, config.masterPassword)) {
      throw new HttpError(401, 'Invalid Master Admin credentials.', 'invalid_credentials');
    }
    const row = await ensureMasterRow(store);
    const session = await createSession(store, { kind: 'ADMIN', subject: email, role: 'MASTER', req });
    await store.update('ADMIN_USERS', row.id, { lastLoginAt: nowIso() });
    setSessionCookie(res, session.token, 'ADMIN');
    await logActivity(
      store,
      { email, name: 'GAMING HIRU', role: 'MASTER', status: 'ACTIVE', permissions: [...PERMISSIONS] },
      { action: 'MASTER ADMIN LOGIN', section: 'AUTH', newStatus: 'ACTIVE' },
    );
    const admin: AdminCtx = { email, name: 'GAMING HIRU', role: 'MASTER', status: 'ACTIVE', permissions: [...PERMISSIONS] };
    res.json({ message: 'Welcome back, GAMING HIRU.', admin: adminSessionPayload(admin), approved: true });
    return;
  }

  /* ------------- B. YT EVENT — SUB ADMIN ------------- */
  const adminRow = store.getById<Row>('ADMIN_USERS', email);
  if (adminRow && adminRow.role === 'MASTER') {
    throw new HttpError(403, 'Only the configured Master Admin email can access Gaming HIRU Master Admin.', 'master_only');
  }
  if (adminRow && adminRow.status === 'ACTIVE') {
    const ok = await verifyPassword(password, String(adminRow.passwordHash || ''));
    if (!ok) throw new HttpError(401, 'Invalid email or password.', 'invalid_credentials');
    const session = await createSession(store, { kind: 'ADMIN', subject: email, role: 'SUB', req });
    await store.update('ADMIN_USERS', adminRow.id, { lastLoginAt: nowIso() });
    setSessionCookie(res, session.token, 'ADMIN');
    const admin: AdminCtx = {
      email,
      name: adminRow.name || 'YT EVENT ADMIN',
      role: 'SUB',
      status: 'ACTIVE',
      permissions: adminPermissions(store, email, 'SUB'),
    };
    await logActivity(store, admin, { action: 'SUB ADMIN LOGIN', section: 'AUTH', newStatus: 'ACTIVE' });
    res.json({ message: 'Welcome back, YT EVENT Admin.', admin: adminSessionPayload(admin), approved: true });
    return;
  }

  if (adminRow && adminRow.status === 'SUSPENDED') {
    throw new HttpError(403, 'Your YT EVENT Admin account is suspended. Please contact GAMING HIRU.', 'admin_suspended');
  }

  /* Not yet approved → create (or reuse) an access request with a unique YTE-#### number. */
  const latest = store
    .find<Row>('ADMIN_ACCESS_REQUESTS', (row) => row.email === email)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];

  if (latest && latest.status === 'PENDING') {
    assert(password.length >= 8, 400, 'Password must be at least 8 characters.', 'weak_password');
    const updatedHash = await hashPassword(password);
    await store.update('ADMIN_ACCESS_REQUESTS', latest.id, { passwordHash: updatedHash });
    res.status(202).json({
      pending: true,
      requestNumber: latest.requestNumber,
      message: `Your access request is still pending approval by GAMING HIRU. Request Number: ${latest.requestNumber}.`,
    });
    return;
  }
  if (latest && latest.status === 'REJECTED') {
    throw new HttpError(
      403,
      `Your YT EVENT Admin access request ${latest.requestNumber} was rejected by GAMING HIRU. Contact gherath275@gmail.com for help.`,
      'request_rejected',
    );
  }
  if (latest && latest.status === 'APPROVED') {
    throw new HttpError(403, 'Your YT EVENT Admin account is not active. Please contact GAMING HIRU.', 'admin_inactive');
  }

  assert(password.length >= 8, 400, 'Password must be at least 8 characters for an admin access request.', 'weak_password');
  const passwordHash = await hashPassword(password);
  const requestNumber = await nextRequestNumber(store);
  const now = nowIso();
  const request = {
    id: newId('areq'),
    requestNumber,
    email,
    name: cleanText(req.body?.name, 60) || 'YT EVENT ADMIN',
    passwordHash,
    status: 'PENDING',
    createdAt: now,
    decidedAt: '',
    decidedBy: '',
    decisionNote: '',
  };
  await store.insert('ADMIN_ACCESS_REQUESTS', request);
  await notifyMaster(store, {
    type: 'ADMIN_ACCESS_REQUEST',
    title: 'YT EVENT ADMIN ACCESS REQUEST',
    body: `Request ${requestNumber} from ${email} — status PENDING.`,
    link: '/admin/hiru/requests',
  });
  res.status(202).json({
    pending: true,
    requestNumber,
    message: `Access request ${requestNumber} created. GAMING HIRU has been notified. You can log in once approved.`,
  });
});

adminRouter.post('/logout', async (req, res) => {
  if (req.session && req.sessionToken) {
    await req.store.update('SESSIONS', req.session.id, { revokedAt: nowIso() });
  }
  clearSessionCookie(res);
  res.json({ message: 'Logged out.' });
});

/* ---------------------------- ADMIN CONTEXT --------------------------- */

adminRouter.use(requireAdmin);

adminRouter.get('/me', (req, res) => {
  const admin = req.admin!;
  res.json({
    admin: adminSessionPayload(admin),
    permissionLabels: PERMISSION_LABELS,
    sections: SECTIONS.map((section) => {
      const state = computeSectionState(req.store, section);
      return { section, status: state.status, statusLabel: state.statusLabel, isOpen: state.isOpen, listVisible: state.listVisible };
    }),
  });
});

function notificationKey(admin: AdminCtx): string {
  return admin.role === 'MASTER' ? 'MASTER' : admin.email;
}

function notificationsForAdmin(store: Store, admin: AdminCtx): Row[] {
  const wanted = admin.role === 'MASTER' ? ['MASTER', admin.email] : [admin.email];
  return store
    .list<Row>('NOTIFICATIONS')
    .filter((row) => row.audience === 'ADMIN' && wanted.includes(String(row.recipient)))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

adminRouter.get('/notifications', (req, res) => {
  const admin = req.admin!;
  const rows = notificationsForAdmin(req.store, admin).map((row) => ({
    ...row,
    read: isRead(req.store, row.id, notificationKey(admin)),
  }));
  res.json({ notifications: rows, unreadCount: rows.filter((row) => !row.read).length });
});

adminRouter.post('/notifications/read-all', async (req, res) => {
  const admin = req.admin!;
  for (const row of notificationsForAdmin(req.store, admin)) {
    await markRead(req.store, row.id, notificationKey(admin));
  }
  res.json({ message: 'All notifications marked as read.' });
});

adminRouter.post('/notifications/:id/read', async (req, res) => {
  const notification = req.store.getById<Row>('NOTIFICATIONS', param(req, 'id'));
  assert(notification, 404, 'Notification not found.', 'not_found');
  await markRead(req.store, notification.id, notificationKey(req.admin!));
  res.json({ message: 'Notification marked as read.' });
});

/* ------------------------------- SUMMARY ------------------------------ */

adminRouter.get('/summary', (req, res) => {
  const store = req.store;
  const admin = req.admin!;
  const sections = SECTIONS.map((section) => {
    const state = computeSectionState(store, section);
    return {
      section,
      status: state.status,
      statusLabel: state.statusLabel,
      statusDetail: state.detail,
      isOpen: state.isOpen,
      listVisible: state.listVisible,
      source: state.source,
    };
  });
  res.json({
    admin: adminSessionPayload(admin),
    counts: {
      players: store.list<Row>('PROFILES').length,
      soloPlayers: store.find<Row>('SOLO_PLAYERS', (row) => row.status === 'ACTIVE').length,
      duoTeams: store.find<Row>('DUO_TEAMS', (row) => row.status === 'ACTIVE').length,
      squadTeams: store.find<Row>('SQUAD_TEAMS', (row) => row.status === 'ACTIVE').length,
      guilds: store.find<Row>('GUILDS', (row) => row.status !== 'DELETED').length,
      guildTeams: store.find<Row>('GUILD_TEAMS', (row) => row.status === 'ACTIVE').length,
      events: store.list<Row>('EVENTS').filter((row) => row.manualStatus !== 'DELETED').length,
      posts: store.list<Row>('EVENT_POSTS').length,
      pendingRequests: store.find<Row>('ADMIN_ACCESS_REQUESTS', (row) => row.status === 'PENDING').length,
      admins: store.find<Row>('ADMIN_USERS', (row) => row.role === 'SUB' && row.status === 'ACTIVE').length,
      openSupport: store.find<Row>('SUPPORT_REQUESTS', (row) => row.status === 'OPEN').length,
      pendingResets: store.find<Row>('PASSWORD_RESET_REQUESTS', (row) => row.status === 'PENDING').length,
    },
    sections,
    recentLogs: store
      .list<Row>('ADMIN_ACTIVITY_LOGS')
      .slice()
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 12),
  });
});

/* -------------------- ADMIN ACCESS REQUESTS (MASTER) ------------------ */

adminRouter.get('/requests', requireMaster, (req, res) => {
  const requests = req.store
    .list<Row>('ADMIN_ACCESS_REQUESTS')
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((row) => {
      const adminRow = req.store.getById<Row>('ADMIN_USERS', row.email);
      return {
        id: row.id,
        requestNumber: row.requestNumber,
        email: row.email,
        name: row.name,
        status: row.status,
        createdAt: row.createdAt,
        decidedAt: row.decidedAt,
        decidedBy: row.decidedBy,
        decisionNote: row.decisionNote,
        adminStatus: adminRow ? adminRow.status : '',
        lastLoginAt: adminRow ? adminRow.lastLoginAt : '',
      };
    });
  res.json({ requests });
});

async function upsertPermissionRows(store: Store, email: string, enabled: boolean, updatedBy: string): Promise<void> {
  for (const permission of PERMISSIONS) {
    const id = `${email}:${permission}`;
    const existing = store.getById<Row>('ADMIN_PERMISSIONS', id);
    if (existing) {
      if ((existing.enabled === true || existing.enabled === 'true') !== enabled) {
        await store.update('ADMIN_PERMISSIONS', id, { enabled, updatedBy, updatedAt: nowIso() });
      }
    } else {
      await store.insert('ADMIN_PERMISSIONS', { id, email, permission, enabled, updatedBy, updatedAt: nowIso() });
    }
  }
}

adminRouter.post('/requests/:id/approve', requireMaster, async (req, res) => {
  const store = req.store;
  const request = store.getById<Row>('ADMIN_ACCESS_REQUESTS', param(req, 'id'));
  assert(request, 404, 'Access request not found.', 'not_found');
  assert(request.status === 'PENDING', 409, `This request is already ${request.status}.`, 'not_pending');
  const now = nowIso();
  const existingAdmin = store.getById<Row>('ADMIN_USERS', request.email);
  if (existingAdmin) {
    await store.update('ADMIN_USERS', existingAdmin.id, {
      name: request.name || existingAdmin.name,
      role: 'SUB',
      status: 'ACTIVE',
      passwordHash: request.passwordHash,
      requestNumber: request.requestNumber,
      approvedBy: req.admin!.email,
      approvedAt: now,
      updatedAt: now,
    });
  } else {
    await store.insert('ADMIN_USERS', {
      id: request.email,
      email: request.email,
      name: request.name || 'YT EVENT ADMIN',
      role: 'SUB',
      status: 'ACTIVE',
      passwordHash: request.passwordHash,
      requestNumber: request.requestNumber,
      createdAt: now,
      updatedAt: now,
      approvedBy: req.admin!.email,
      approvedAt: now,
      lastLoginAt: '',
    });
  }
  await upsertPermissionRows(store, String(request.email), false, req.admin!.email);
  await store.update('ADMIN_ACCESS_REQUESTS', request.id, {
    status: 'APPROVED',
    decidedAt: now,
    decidedBy: req.admin!.email,
    decisionNote: cleanText(req.body?.note, 300),
  });
  await notify(store, {
    recipient: String(request.email),
    audience: 'ADMIN',
    type: 'ADMIN_REQUEST_APPROVED',
    title: 'YT EVENT ADMIN ACCESS APPROVED',
    body: `Request ${request.requestNumber} was approved by GAMING HIRU. You can now log in to the YT EVENT Admin Dashboard.`,
    link: '/admin/login',
  });
  await logActivity(store, req.admin, {
    action: 'ADMIN ACCESS APPROVED',
    section: 'ADMIN',
    prevStatus: 'PENDING',
    newStatus: 'APPROVED',
    reason: `Request ${request.requestNumber} — ${request.email}`,
  });
  res.json({ message: `Request ${request.requestNumber} approved. ${request.email} can now log in.` });
});

adminRouter.post('/requests/:id/reject', requireMaster, async (req, res) => {
  const store = req.store;
  const request = store.getById<Row>('ADMIN_ACCESS_REQUESTS', param(req, 'id'));
  assert(request, 404, 'Access request not found.', 'not_found');
  assert(request.status === 'PENDING', 409, `This request is already ${request.status}.`, 'not_pending');
  const now = nowIso();
  await store.update('ADMIN_ACCESS_REQUESTS', request.id, {
    status: 'REJECTED',
    decidedAt: now,
    decidedBy: req.admin!.email,
    decisionNote: cleanText(req.body?.note, 300),
  });
  await notify(store, {
    recipient: String(request.email),
    audience: 'ADMIN',
    type: 'ADMIN_REQUEST_REJECTED',
    title: 'YT EVENT ADMIN ACCESS REJECTED',
    body: `Request ${request.requestNumber} was rejected by GAMING HIRU.`,
    link: '/admin/login',
  });
  await logActivity(store, req.admin, {
    action: 'ADMIN ACCESS REJECTED',
    section: 'ADMIN',
    prevStatus: 'PENDING',
    newStatus: 'REJECTED',
    reason: `Request ${request.requestNumber} — ${request.email}`,
  });
  res.json({ message: `Request ${request.requestNumber} rejected.` });
});

/* --------------------- ADMIN USERS + PERMISSIONS ---------------------- */

adminRouter.get('/admins', requireMaster, (req, res) => {
  const store = req.store;
  const admins = store
    .list<Row>('ADMIN_USERS')
    .slice()
    .sort((a, b) => String(a.role).localeCompare(String(b.role)) || String(a.email).localeCompare(String(b.email)))
    .map((admin) => {
      const enabled = new Set(
        store
          .find<Row>('ADMIN_PERMISSIONS', (row) => row.email === admin.email && (row.enabled === true || row.enabled === 'true'))
          .map((row) => row.permission),
      );
      return {
        email: admin.email,
        name: admin.name,
        role: admin.role,
        status: admin.status,
        requestNumber: admin.requestNumber || '',
        approvedBy: admin.approvedBy || '',
        approvedAt: admin.approvedAt || '',
        lastLoginAt: admin.lastLoginAt || '',
        createdAt: admin.createdAt,
        permissions:
          admin.role === 'MASTER'
            ? []
            : PERMISSIONS.map((permission) => ({
                permission,
                label: PERMISSION_LABELS[permission],
                enabled: enabled.has(permission),
              })),
      };
    });
  res.json({ admins, permissions: PERMISSIONS.map((p) => ({ permission: p, label: PERMISSION_LABELS[p] })) });
});

adminRouter.put('/admins/:email/permissions/:permission', requireMaster, async (req, res) => {
  const store = req.store;
  const email = String(param(req, 'email') || '').toLowerCase();
  const permission = String(param(req, 'permission') || '') as Permission;
  assert(email !== config.masterEmail, 403, 'Master Admin permissions cannot be modified.', 'master_only');
  assert((PERMISSIONS as readonly string[]).includes(permission), 400, 'Unknown permission.', 'bad_permission');
  const adminRow = store.getById<Row>('ADMIN_USERS', email);
  assert(adminRow && adminRow.role === 'SUB', 404, 'Sub admin not found.', 'not_found');
  const enabled = req.body?.enabled === true || req.body?.enabled === 'true';
  const id = `${email}:${permission}`;
  const existing = store.getById<Row>('ADMIN_PERMISSIONS', id);
  const prev = existing && (existing.enabled === true || existing.enabled === 'true');
  if (existing) {
    await store.update('ADMIN_PERMISSIONS', id, { enabled, updatedBy: req.admin!.email, updatedAt: nowIso() });
  } else {
    await store.insert('ADMIN_PERMISSIONS', { id, email, permission, enabled, updatedBy: req.admin!.email, updatedAt: nowIso() });
  }
  await logActivity(store, req.admin, {
    action: 'ADMIN PERMISSION CHANGED',
    section: 'ADMIN',
    prevStatus: prev ? 'ON' : 'OFF',
    newStatus: enabled ? 'ON' : 'OFF',
    reason: `${email} → ${PERMISSION_LABELS[permission]}`,
  });
  res.json({ message: `${PERMISSION_LABELS[permission]} ${enabled ? 'enabled' : 'disabled'} for ${email}.` });
});

adminRouter.post('/admins/:email/status', requireMaster, async (req, res) => {
  const store = req.store;
  const email = String(param(req, 'email') || '').toLowerCase();
  assert(email !== config.masterEmail, 403, 'Master Admin cannot be suspended, revoked or changed.', 'master_only');
  const adminRow = store.getById<Row>('ADMIN_USERS', email);
  assert(adminRow && adminRow.role === 'SUB', 404, 'Sub admin not found.', 'not_found');
  const status = String(req.body?.status || '').toUpperCase();
  assert(['ACTIVE', 'SUSPENDED', 'REVOKED'].includes(status), 400, 'Invalid status.', 'bad_status');
  const now = nowIso();
  await store.update('ADMIN_USERS', adminRow.id, { status, updatedAt: now });
  if (status !== 'ACTIVE') {
    await revokeSessions(store, email, 'ADMIN');
  }
  if (status === 'REVOKED') {
    for (const request of store.find<Row>(
      'ADMIN_ACCESS_REQUESTS',
      (row) => row.email === email && row.status === 'APPROVED',
    )) {
      await store.update('ADMIN_ACCESS_REQUESTS', request.id, { status: 'REVOKED' });
    }
  }
  await notify(store, {
    recipient: email,
    audience: 'ADMIN',
    type: 'ADMIN_STATUS_CHANGED',
    title: `YT EVENT ADMIN ACCESS ${status}`,
    body: `Your YT EVENT Admin access status is now ${status}.`,
    link: '/admin/login',
  });
  await logActivity(store, req.admin, {
    action: status === 'ACTIVE' ? 'ADMIN ACCESS REACTIVATED' : `ADMIN ACCESS ${status}`,
    section: 'ADMIN',
    prevStatus: String(adminRow.status),
    newStatus: status,
    reason: cleanText(req.body?.note, 300) || email,
  });
  res.json({ message: `${email} is now ${status}.${status !== 'ACTIVE' ? ' Active sessions were invalidated.' : ''}` });
});

/* --------------------------- ACTIVITY LOGS --------------------------- */

adminRouter.get('/logs', requireAdmin, (req, res) => {
  const admin = req.admin!;
  const limit = Math.min(500, Math.max(1, Number(req.query.limit || 200)));
  const sectionFilter = String(req.query.section || '').toUpperCase();
  const rows = req.store
    .list<Row>('ADMIN_ACTIVITY_LOGS')
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const visible = rows.filter((row) => {
    if (admin.role === 'MASTER') return true;
    if (['ADMIN', 'AUTH', 'SETTINGS', 'SUPPORT'].includes(String(row.section))) return false;
    const needed = SECTION_PERMISSION[String(row.section)];
    return needed ? admin.permissions.includes(needed) : false;
  });
  const filtered = sectionFilter ? visible.filter((row) => String(row.section) === sectionFilter) : visible;
  res.json({ logs: filtered.slice(0, limit), total: filtered.length });
});

/* --------------------------- APPLICATION SETTINGS -------------------- */

adminRouter.get('/settings', requireAdmin, (req, res) => {
  res.json({ settings: settingsMap(req.store) });
});

adminRouter.put('/settings', requireMaster, async (req, res) => {
  const store = req.store;
  const current = settingsMap(store);
  const body = req.body || {};
  const next: Record<string, string> = { ...current };

  if (body.supportEmail !== undefined) {
    const email = cleanText(body.supportEmail, 254).toLowerCase();
    assert(isEmail(email), 400, 'Support email is invalid.', 'invalid_email');
    next.supportEmail = email;
  }
  for (const key of ['youtubeGamingHiru', 'youtubeYtEvent', 'whatsappGroupUrl', 'logoUrl', 'brandBannerUrl']) {
    if (body[key] !== undefined) {
      const url = cleanUrl(body[key]);
      assert(!url || /^https?:\/\//i.test(url), 400, 'Please enter a valid URL (https://...).', 'invalid_url');
      next[key] = url;
    }
  }
  if (body.aboutText !== undefined) {
    next.aboutText = cleanMultiline(body.aboutText, 2000) || DEFAULT_SETTINGS.aboutText;
  }
  const row = { id: 'app', value: JSON.stringify(next), updatedBy: req.admin!.email, updatedAt: nowIso() };
  if (store.getById('SETTINGS', 'app')) {
    await store.update('SETTINGS', 'app', { value: row.value, updatedBy: row.updatedBy, updatedAt: row.updatedAt });
  } else {
    await store.insert('SETTINGS', row);
  }
  await logActivity(store, req.admin, { action: 'APPLICATION SETTINGS UPDATED', section: 'SETTINGS' });
  res.json({ message: 'Application settings saved.', settings: next });
});

/* --------------------------- PLAYER RESET REQUESTS ------------------- */

adminRouter.get('/reset-requests', requireMaster, (req, res) => {
  const requests = req.store
    .list<Row>('PASSWORD_RESET_REQUESTS')
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((row) => ({
      id: row.id,
      playerNumber: row.playerNumber,
      email: row.email,
      status: row.status,
      createdAt: row.createdAt,
      issuedAt: row.issuedAt,
      tokenExpiresAt: row.tokenExpiresAt,
      usedAt: row.usedAt,
      issuedBy: row.issuedBy,
    }));
  res.json({ requests });
});

adminRouter.post('/reset-requests/:id/issue', requireMaster, async (req, res) => {
  const store = req.store;
  const request = store.getById<Row>('PASSWORD_RESET_REQUESTS', param(req, 'id'));
  assert(request, 404, 'Reset request not found.', 'not_found');
  assert(['PENDING', 'LINK_SENT', 'EXPIRED'].includes(String(request.status)), 409, 'This reset request was already used.', 'already_used');
  const token = randomToken(24);
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  await store.update('PASSWORD_RESET_REQUESTS', request.id, {
    status: 'LINK_SENT',
    tokenHash: sha256(token),
    tokenExpiresAt: expiresAt,
    issuedBy: req.admin!.email,
    issuedAt: nowIso(),
  });
  await logActivity(store, req.admin, {
    action: 'PASSWORD RESET LINK ISSUED',
    section: 'PLAYER',
    newStatus: 'LINK_SENT',
    reason: `${request.email} (${request.playerNumber})`,
  });
  res.json({
    message: `One-time reset link generated for ${request.email}. Valid for 2 hours — send it to the player securely.`,
    token,
    resetPath: `/reset-password?token=${token}`,
    expiresAt,
  });
});

/* ------------------------------- SUPPORT ----------------------------- */

adminRouter.get('/support', requireAdmin, (req, res) => {
  const requests = req.store
    .list<Row>('SUPPORT_REQUESTS')
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({ requests });
});

adminRouter.put('/support/:id', requirePermission('player_management'), async (req, res) => {
  const store = req.store;
  const ticket = store.getById<Row>('SUPPORT_REQUESTS', param(req, 'id'));
  assert(ticket, 404, 'Support request not found.', 'not_found');
  const status = String(req.body?.status || ticket.status).toUpperCase();
  assert(['OPEN', 'ANSWERED', 'CLOSED'].includes(status), 400, 'Invalid support status.', 'bad_status');
  const adminReply = cleanText(req.body?.adminReply, 2000);
  await store.update('SUPPORT_REQUESTS', ticket.id, {
    status,
    adminReply,
    handledBy: req.admin!.email,
    updatedAt: nowIso(),
  });
  if (adminReply && ticket.playerNumber) {
    await notify(store, {
      recipient: String(ticket.playerNumber),
      audience: 'PLAYER',
      type: 'SUPPORT_REPLY',
      title: `SUPPORT REPLY — ${ticket.subject}`,
      body: adminReply,
      link: '/dashboard/support',
    });
  }
  await logActivity(store, req.admin, {
    action: 'SUPPORT REQUEST UPDATED',
    section: 'SUPPORT',
    prevStatus: String(ticket.status),
    newStatus: status,
  });
  res.json({ message: 'Support request updated.' });
});

export { notificationsForAdmin, notificationKey };
