import { Router } from 'express';
import type { Row, Store } from '../db/store.js';
import { HttpError, assert, param } from '../lib/http.js';
import { logActivity, requireAdmin, requirePermission, revokeSessions, type AdminCtx } from '../lib/auth.js';
import { requireAnyPermission, teamPermission } from '../lib/adminMeta.js';
import {
  computeSectionState,
  defaultSchedule,
  getSchedule,
  getSettings,
  SECTION_TITLES,
} from '../lib/schedule.js';
import { SECTIONS, type Section } from '../db/schema.js';
import { colomboToUtcMs, COLOMBO_TZ, isValidColomboDateTime, nowColombo, type ColomboParts } from '../lib/time.js';
import { bool, cleanMultiline, cleanText, nowIso, upper } from '../lib/util.js';
import { broadcastPlayers, notifyPlayer } from '../lib/notify.js';
import {
  TEAM_COLLECTION,
  disbandTeam,
  findMembership,
  generateTeamCode,
  removeTeamMember,
  teamView,
  type TeamKind,
} from '../lib/teams.js';
import { guildList, sectionStats, soloEntries } from '../lib/lists.js';
import { refreshEventRows } from '../lib/events.js';

export const adminOpsRouter = Router();
adminOpsRouter.use(requireAdmin);

/* ------------------------------ HELPERS ------------------------------- */

function parseSection(value: unknown): Section {
  const section = String(value || '').toUpperCase();
  assert((SECTIONS as readonly string[]).includes(section), 400, 'Unknown registration section.', 'bad_section');
  return section as Section;
}

function parseKind(value: unknown): TeamKind {
  const kind = String(value || '').toUpperCase();
  assert(['DUO', 'SQUAD', 'GUILD'].includes(kind), 400, 'Unknown team kind.', 'bad_kind');
  return kind as TeamKind;
}

function toColomboPartsFromMs(ms: number): ColomboParts {
  const d = new Date(ms + 330 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  };
}

async function ensureSectionDocuments(store: Store, section: Section, admin: AdminCtx, patch: Row): Promise<void> {
  const existingSettings = store.getById<Row>('SECTION_SETTINGS', section);
  const now = nowIso();
  if (existingSettings) {
    await store.update('SECTION_SETTINGS', section, { ...patch, updatedBy: admin.email, updatedAt: now });
  } else {
    await store.insert('SECTION_SETTINGS', {
      id: section,
      section,
      listVisible: true,
      lockMode: 'FOLLOW_SCHEDULE',
      overrideExpiresAt: '',
      overrideReason: '',
      overrideSetBy: '',
      overrideSetAt: '',
      scheduleVersion: 1,
      ...patch,
      updatedBy: admin.email,
      updatedAt: now,
    });
  }
}

async function recordOverride(
  store: Store,
  section: Section,
  admin: AdminCtx,
  mode: string,
  reason: string,
  unlockStart = '',
  unlockEnd = '',
): Promise<void> {
  await store.insert('REGISTRATION_OVERRIDES', {
    id: `ovr_${section}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    section,
    mode,
    unlockStart,
    unlockEnd,
    reason,
    createdBy: admin.name,
    createdEmail: admin.email,
    createdAt: nowIso(),
    undoneAt: '',
  });
}

function scheduleView(store: Store, section: Section) {
  const state = computeSectionState(store, section);
  const schedule = getSchedule(store, section);
  const settings = getSettings(store, section);
  return {
    section,
    title: SECTION_TITLES[section],
    state,
    schedule: {
      startDate: schedule.startDate || '',
      startTime: schedule.startTime || '',
      endDate: schedule.endDate || '',
      endTime: schedule.endTime || '',
      timezone: COLOMBO_TZ,
      enabled: schedule.enabled === true || schedule.enabled === 'true',
      opensAt: schedule.opensAt || '',
      closesAt: schedule.closesAt || '',
      updatedAt: schedule.updatedAt || '',
      updatedBy: schedule.updatedBy || '',
    },
    listVisible: state.listVisible,
    lockMode: settings.lockMode || 'FOLLOW_SCHEDULE',
    overrideExpiresAt: settings.overrideExpiresAt || '',
    overrideReason: settings.overrideReason || '',
    overrideSetBy: settings.overrideSetBy || '',
    overrideSetAt: settings.overrideSetAt || '',
    overrides: store
      .find<Row>('REGISTRATION_OVERRIDES', (row) => row.section === section)
      .slice()
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 8),
  };
}

/* ----------------------- MASTER CONTROL CENTER ----------------------- */

adminOpsRouter.get('/control', requireAnyPermission('schedule_management', 'registration_lock', 'player_list_visibility'), (req, res) => {
  const store = req.store;
  refreshEventRows(store);
  const stats = sectionStats(store);
  res.json({
    sections: SECTIONS.map((section) => ({
      ...scheduleView(store, section),
      stats: stats.find((s) => s.section === section) || null,
    })),
    stats,
    now: { colombo: nowColombo(), iso: nowIso() },
  });
});

/* -------------------- MASTER REGISTRATION SCHEDULE MANAGER -------------- */

adminOpsRouter.put('/schedules/:section', requirePermission('schedule_management'), async (req, res) => {
  const store = req.store;
  const section = parseSection(param(req, 'section'));
  const body = req.body || {};
  const startDate = cleanText(body.startDate, 10);
  const startTime = cleanText(body.startTime, 5);
  const endDate = cleanText(body.endDate, 10);
  const endTime = cleanText(body.endTime, 5);
  const enabled = bool(body.enabled);

  let opensAt = '';
  let closesAt = '';
  if (enabled) {
    assert(isValidColomboDateTime(startDate, startTime), 400, 'Please enter a valid start date and time.', 'invalid_start');
    assert(isValidColomboDateTime(endDate, endTime), 400, 'Please enter a valid end date and time.', 'invalid_end');
    const openMs = colomboToUtcMs(startDate, startTime)!;
    const closeMs = colomboToUtcMs(endDate, endTime)!;
    assert(closeMs > openMs, 400, 'The end date/time must be after the start date/time.', 'invalid_range');
    opensAt = new Date(openMs).toISOString();
    closesAt = new Date(closeMs).toISOString();
  }

  const prev = computeSectionState(store, section);
  const now = nowIso();
  const row: Row = {
    id: section,
    section,
    startDate: enabled ? startDate : '',
    startTime: enabled ? startTime : '',
    endDate: enabled ? endDate : '',
    endTime: enabled ? endTime : '',
    timezone: COLOMBO_TZ,
    enabled,
    opensAt,
    closesAt,
    updatedBy: req.admin!.email,
    updatedAt: now,
  };
  if (store.getById('REGISTRATION_SCHEDULES', section)) {
    await store.update('REGISTRATION_SCHEDULES', section, row);
  } else {
    await store.insert('REGISTRATION_SCHEDULES', row);
  }
  const settings = getSettings(store, section);
  const nextVersion = Number(settings.scheduleVersion || 0) + 1;
  await ensureSectionDocuments(store, section, req.admin!, { scheduleVersion: nextVersion });

  const next = computeSectionState(store, section);
  await logActivity(store, req.admin, {
    action: `${SECTION_TITLES[section]} SCHEDULE UPDATED`,
    section: 'SCHEDULE',
    prevStatus: prev.statusLabel,
    newStatus: next.statusLabel,
    reason: enabled ? `${startDate} ${startTime} → ${endDate} ${endTime} (${COLOMBO_TZ})` : 'Schedule disabled',
  });
  res.json({ message: `${SECTION_TITLES[section]} schedule saved.`, ...scheduleView(store, section) });
});

adminOpsRouter.post('/schedules/:section/extend', requirePermission('schedule_management'), async (req, res) => {
  const store = req.store;
  const section = parseSection(param(req, 'section'));
  const schedule = getSchedule(store, section);
  const minutes = Number(req.body?.extendMinutes || 0);
  assert(Number.isFinite(minutes) && minutes > 0 && minutes <= 30 * 24 * 60, 400, 'Extension must be between 1 minute and 30 days.', 'invalid_extension');

  let closesMs = schedule.closesAt ? Date.parse(schedule.closesAt) : NaN;
  if (!Number.isFinite(closesMs)) {
    closesMs = colomboToUtcMs(String(schedule.endDate || ''), String(schedule.endTime || '')) ?? NaN;
  }
  if (!Number.isFinite(closesMs)) closesMs = Date.now();
  const newClosesMs = closesMs + minutes * 60_000;
  const parts = toColomboPartsFromMs(newClosesMs);
  const prev = computeSectionState(store, section);
  const now = nowIso();
  const row = {
    startDate: schedule.startDate || '',
    startTime: schedule.startTime || '',
    endDate: parts.date,
    endTime: parts.time,
    timezone: COLOMBO_TZ,
    enabled: true,
    opensAt: schedule.opensAt || '',
    closesAt: new Date(newClosesMs).toISOString(),
    updatedBy: req.admin!.email,
    updatedAt: now,
  };
  if (store.getById('REGISTRATION_SCHEDULES', section)) {
    await store.update('REGISTRATION_SCHEDULES', section, row);
  } else {
    await store.insert('REGISTRATION_SCHEDULES', { id: section, section, ...row });
  }
  const settings = getSettings(store, section);
  await ensureSectionDocuments(store, section, req.admin!, { scheduleVersion: Number(settings.scheduleVersion || 0) + 1 });
  const next = computeSectionState(store, section);
  await logActivity(store, req.admin, {
    action: `${SECTION_TITLES[section]} REGISTRATION EXTENDED`,
    section: 'SCHEDULE',
    prevStatus: prev.statusLabel,
    newStatus: next.statusLabel,
    reason: `+${minutes} minutes → new deadline ${parts.date} ${parts.time} (${COLOMBO_TZ})`,
  });
  await broadcastPlayers(store, {
    type: 'REGISTRATION_EXTENDED',
    title: `${SECTION_TITLES[section]} REGISTRATION EXTENDED`,
    body: `The registration deadline was extended by ${minutes} minutes to ${parts.date} ${parts.time} (${COLOMBO_TZ}).`,
    link: `/dashboard/${section.toLowerCase()}`,
  });
  res.json({ message: `${SECTION_TITLES[section]} registration extended to ${parts.date} ${parts.time}.`, ...scheduleView(store, section) });
});

adminOpsRouter.post('/schedules/:section/reset', requirePermission('schedule_management'), async (req, res) => {
  const store = req.store;
  const section = parseSection(param(req, 'section'));
  const prev = computeSectionState(store, section);
  const fresh = defaultSchedule(section);
  const now = nowIso();
  const row = {
    startDate: fresh.startDate || '',
    startTime: fresh.startTime || '',
    endDate: fresh.endDate || '',
    endTime: fresh.endTime || '',
    timezone: COLOMBO_TZ,
    enabled: false,
    opensAt: '',
    closesAt: '',
    updatedBy: req.admin!.email,
    updatedAt: now,
  };
  if (store.getById('REGISTRATION_SCHEDULES', section)) {
    await store.update('REGISTRATION_SCHEDULES', section, row);
  } else {
    await store.insert('REGISTRATION_SCHEDULES', { id: section, section, ...row });
  }
  await logActivity(store, req.admin, {
    action: `${SECTION_TITLES[section]} SCHEDULE RESET`,
    section: 'SCHEDULE',
    prevStatus: prev.statusLabel,
    newStatus: computeSectionState(store, section).statusLabel,
  });
  res.json({ message: `${SECTION_TITLES[section]} schedule reset.`, ...scheduleView(store, section) });
});

/* ------------------------ LOCK / UNLOCK CENTER ------------------------ */

adminOpsRouter.post('/sections/:section/lock', requirePermission('registration_lock'), async (req, res) => {
  const store = req.store;
  const section = parseSection(param(req, 'section'));
  const reason = cleanText(req.body?.reason, 300);
  const prev = computeSectionState(store, section);
  const now = nowIso();
  await ensureSectionDocuments(store, section, req.admin!, {
    lockMode: 'FORCE_LOCK',
    overrideExpiresAt: '',
    overrideReason: reason,
    overrideSetBy: req.admin!.name,
    overrideSetAt: now,
  });
  await recordOverride(store, section, req.admin!, 'FORCE_LOCK', reason);
  const next = computeSectionState(store, section);
  await logActivity(store, req.admin, {
    action: `${SECTION_TITLES[section]} REGISTRATION LOCKED`,
    section: 'REGISTRATION',
    prevStatus: prev.statusLabel,
    newStatus: next.statusLabel,
    reason,
  });
  await broadcastPlayers(store, {
    type: 'REGISTRATION_CLOSED',
    title: `${SECTION_TITLES[section]} REGISTRATION CLOSED`,
    body: reason || `Registration for ${SECTION_TITLES[section]} has been locked by the administrator.`,
    link: `/dashboard/${section.toLowerCase()}`,
  });
  res.json({ message: `${SECTION_TITLES[section]} registration locked.`, ...scheduleView(store, section) });
});

adminOpsRouter.post('/sections/:section/unlock', requirePermission('registration_lock'), async (req, res) => {
  const store = req.store;
  const section = parseSection(param(req, 'section'));
  const mode = String(req.body?.mode || 'PERMANENT').toUpperCase();
  assert(['PERMANENT', 'TEMPORARY'].includes(mode), 400, 'Unlock mode must be PERMANENT or TEMPORARY.', 'bad_mode');
  const reason = cleanText(req.body?.reason, 300);
  const prev = computeSectionState(store, section);
  const now = nowIso();

  let unlockStart = '';
  let unlockEnd = '';
  let overrideExpiresAt = '';
  if (mode === 'TEMPORARY') {
    const endMs = Date.parse(String(req.body?.unlockEnd || ''));
    const startMs = req.body?.unlockStart ? Date.parse(String(req.body.unlockStart)) : Date.now();
    assert(Number.isFinite(endMs), 400, 'Please choose when the temporary unlock ends.', 'invalid_unlock_end');
    assert(Number.isFinite(startMs), 400, 'Invalid unlock start.', 'invalid_unlock_start');
    assert(endMs > Date.now(), 400, 'The temporary unlock end must be in the future.', 'unlock_end_past');
    assert(endMs > startMs, 400, 'Temporary unlock end must be after its start.', 'invalid_unlock_range');
    unlockStart = new Date(startMs).toISOString();
    unlockEnd = new Date(endMs).toISOString();
    overrideExpiresAt = unlockEnd;
  }

  await ensureSectionDocuments(store, section, req.admin!, {
    lockMode: 'FORCE_OPEN',
    overrideExpiresAt,
    overrideReason: reason,
    overrideSetBy: req.admin!.name,
    overrideSetAt: now,
  });
  await recordOverride(store, section, req.admin!, mode === 'TEMPORARY' ? 'TEMPORARY_OPEN' : 'PERMANENT_OPEN', reason, unlockStart, unlockEnd);
  const next = computeSectionState(store, section);
  await logActivity(store, req.admin, {
    action: mode === 'TEMPORARY' ? `${SECTION_TITLES[section]} TEMPORARY UNLOCK` : `${SECTION_TITLES[section]} PERMANENT UNLOCK`,
    section: 'REGISTRATION',
    prevStatus: prev.statusLabel,
    newStatus: next.statusLabel,
    reason: [reason, unlockEnd ? `Until ${unlockEnd}` : 'Until manually closed'].filter(Boolean).join(' — '),
  });
  await broadcastPlayers(store, {
    type: 'REGISTRATION_OPEN',
    title: `${SECTION_TITLES[section]} REGISTRATION OPEN`,
    body:
      mode === 'TEMPORARY'
        ? `Registration has been unlocked temporarily until ${unlockEnd}.`
        : 'Registration has been unlocked by the administrator.',
    link: `/dashboard/${section.toLowerCase()}`,
  });
  res.json({ message: `${SECTION_TITLES[section]} registration unlocked${mode === 'TEMPORARY' ? ' temporarily' : ''}.`, ...scheduleView(store, section) });
});

/* ------------------- PLAYER LIST VISIBILITY CONTROL -------------------- */

adminOpsRouter.put('/sections/:section/visibility', requirePermission('player_list_visibility'), async (req, res) => {
  const store = req.store;
  const section = parseSection(param(req, 'section'));
  assert(req.body?.listVisible !== undefined, 400, 'listVisible is required.', 'missing_visibility');
  const listVisible = bool(req.body.listVisible);
  const prev = computeSectionState(store, section);
  await ensureSectionDocuments(store, section, req.admin!, { listVisible });
  const next = computeSectionState(store, section);
  const reason = cleanText(req.body?.reason, 300);
  await logActivity(store, req.admin, {
    action: `${SECTION_TITLES[section]} PLAYER LIST ${listVisible ? 'SHOWN' : 'HIDDEN'}`,
    section: 'VISIBILITY',
    prevStatus: prev.listVisible ? 'SHOWN' : 'HIDDEN',
    newStatus: listVisible ? 'SHOWN' : 'HIDDEN',
    reason,
  });
  res.json({ message: `${SECTION_TITLES[section]} player list is now ${listVisible ? 'visible' : 'hidden'}.`, ...scheduleView(store, section) });
});

/* ------------------------- PLAYER MANAGEMENT ------------------------- */

adminOpsRouter.get('/players', requirePermission('player_management'), (req, res) => {
  const store = req.store;
  const profiles = store
    .list<Row>('PROFILES')
    .slice()
    .sort((a, b) => String(a.playerNumber).localeCompare(String(b.playerNumber)));
  const players = profiles.map((profile) => {
    const priv = store.getById<Row>('PRIVATE_DATA', profile.playerNumber) || {};
    const solo = store.findOne<Row>('SOLO_PLAYERS', (row) => row.playerNumber === profile.playerNumber && row.status === 'ACTIVE');
    const teamMember =
      store.findOne<Row>('TEAM_MEMBERS', (row) => row.playerNumber === profile.playerNumber && row.status === 'ACTIVE') || null;
    let team: Row | null = null;
    if (teamMember) {
      const kind = String(teamMember.teamKind) as TeamKind;
      const teamRow = store.getById<Row>(TEAM_COLLECTION[kind] || '', teamMember.teamId);
      if (teamRow && teamRow.status === 'ACTIVE') team = { kind, id: teamRow.id, name: teamRow.name, code: teamRow.code };
    }
    const guildMember =
      store.findOne<Row>('GUILD_MEMBERS', (row) => row.playerNumber === profile.playerNumber && row.status === 'VERIFIED') || null;
    const guild = guildMember ? store.getById<Row>('GUILDS', guildMember.guildId) : null;
    return {
      playerNumber: profile.playerNumber,
      gamingName: profile.gamingName,
      region: profile.region,
      status: profile.status,
      createdAt: profile.createdAt,
      email: priv.email || '',
      freeFireId: priv.freeFireId || '',
      lastLoginAt: priv.lastLoginAt || '',
      inSolo: !!solo,
      team: team ? { kind: team.kind, name: team.name, code: team.code } : null,
      guild: guild ? { id: guild.id, name: guild.name, role: guildMember?.role || '' } : null,
    };
  });
  res.json({ players, total: players.length });
});

adminOpsRouter.get('/players/:playerNumber', requirePermission('player_management'), (req, res) => {
  const store = req.store;
  const profile = store.getById<Row>('PROFILES', param(req, 'playerNumber'));
  assert(profile, 404, 'Player not found.', 'not_found');
  const priv = store.getById<Row>('PRIVATE_DATA', profile.playerNumber) || {};
  res.json({
    player: {
      ...profile,
      email: priv.email || '',
      freeFireId: priv.freeFireId || '',
      lastLoginAt: priv.lastLoginAt || '',
    },
    solo: store.find<Row>('SOLO_PLAYERS', (row) => row.playerNumber === profile.playerNumber),
    teams: store
      .find<Row>('TEAM_MEMBERS', (row) => row.playerNumber === profile.playerNumber)
      .slice()
      .sort((a, b) => String(b.joinedAt).localeCompare(String(a.joinedAt)))
      .slice(0, 20),
    events: store.find<Row>('EVENT_PARTICIPANTS', (row) => row.playerNumber === profile.playerNumber && row.status !== 'REMOVED'),
    guilds: store.find<Row>('GUILD_MEMBERS', (row) => row.playerNumber === profile.playerNumber),
  });
});

adminOpsRouter.put('/players/:playerNumber/status', requirePermission('player_management'), async (req, res) => {
  const store = req.store;
  const profile = store.getById<Row>('PROFILES', param(req, 'playerNumber'));
  assert(profile, 404, 'Player not found.', 'not_found');
  const status = upper(req.body?.status, 20);
  assert(['ACTIVE', 'SUSPENDED', 'BANNED'].includes(status), 400, 'Status must be ACTIVE, SUSPENDED or BANNED.', 'bad_status');
  const reason = cleanText(req.body?.reason, 300);
  await store.update('PROFILES', profile.id, { status, updatedAt: nowIso() });
  if (status !== 'ACTIVE') await revokeSessions(store, profile.playerNumber, 'PLAYER');
  await notifyPlayer(store, profile.playerNumber, {
    type: 'ACCOUNT_STATUS',
    title: `ACCOUNT STATUS: ${status}`,
    body: reason || `Your account status was changed to ${status} by the administrator.`,
    link: '/dashboard/account',
  });
  await logActivity(store, req.admin, {
    action: `PLAYER STATUS → ${status}`,
    section: 'PLAYER',
    prevStatus: String(profile.status),
    newStatus: status,
    reason: `${profile.playerNumber} ${profile.gamingName}${reason ? ` — ${reason}` : ''}`,
  });
  res.json({ message: `${profile.gamingName} (${profile.playerNumber}) is now ${status}.` });
});

/* -------------------------- SOLO MANAGEMENT --------------------------- */

adminOpsRouter.get('/solo', requirePermission('solo_management'), (req, res) => {
  const store = req.store;
  const active = soloEntries(store).map((entry) => {
    const row = store.findOne<Row>('SOLO_PLAYERS', (r) => r.playerNumber === entry.playerNumber && r.status === 'ACTIVE');
    const profile = store.getById<Row>('PROFILES', entry.playerNumber);
    return { ...entry, id: row?.id || '', status: profile?.status || 'ACTIVE', removedAt: '', reason: '' };
  });
  const removed = store
    .find<Row>('SOLO_PLAYERS', (row) => row.status === 'REMOVED')
    .slice()
    .sort((a, b) => String(b.removedAt).localeCompare(String(a.removedAt)))
    .map((row) => ({
      id: row.id,
      playerNumber: row.playerNumber,
      gamingName: store.getById<Row>('PROFILES', row.playerNumber)?.gamingName || row.gamingName || row.playerNumber,
      status: row.status,
      removedAt: row.removedAt || '',
      removedBy: row.removedBy || '',
      reason: row.reason || '',
    }));
  res.json({ active, removed, state: computeSectionState(store, 'SOLO') });
});

adminOpsRouter.post('/solo/:playerNumber/remove', requirePermission('solo_management'), async (req, res) => {
  const store = req.store;
  const playerNumber = String(param(req, 'playerNumber') || '');
  const row = store.findOne<Row>('SOLO_PLAYERS', (r) => r.playerNumber === playerNumber && r.status === 'ACTIVE');
  assert(row, 404, 'Player is not in the Solo list.', 'not_found');
  const reason = cleanText(req.body?.reason, 300);
  await store.update('SOLO_PLAYERS', row.id, { status: 'REMOVED', removedAt: nowIso(), removedBy: req.admin!.email, reason });
  await notifyPlayer(store, playerNumber, {
    type: 'SOLO_REMOVED',
    title: 'REMOVED FROM SOLO LIST',
    body: reason || 'An administrator removed you from the Solo Player List.',
    link: '/dashboard/solo',
  });
  await logActivity(store, req.admin, {
    action: 'SOLO PLAYER REMOVED',
    section: 'SOLO',
    prevStatus: 'ACTIVE',
    newStatus: 'REMOVED',
    reason: `${playerNumber}${reason ? ` — ${reason}` : ''}`,
  });
  res.json({ message: `${playerNumber} removed from the Solo list.` });
});

adminOpsRouter.post('/solo/:playerNumber/restore', requirePermission('solo_management'), async (req, res) => {
  const store = req.store;
  const playerNumber = String(param(req, 'playerNumber') || '');
  const profile = store.getById<Row>('PROFILES', playerNumber);
  assert(profile, 404, 'Player not found.', 'not_found');
  assert(profile.status === 'ACTIVE', 409, 'Only active players can be restored to the Solo list.', 'player_inactive');
  const existing = store.findOne<Row>('SOLO_PLAYERS', (r) => r.playerNumber === playerNumber && r.status === 'ACTIVE');
  assert(!existing, 409, 'Player is already in the Solo list.', 'already_joined');
  const state = computeSectionState(store, 'SOLO');
  assert(state.isOpen, 409, 'Solo registration is currently closed. Unlock SOLO first to restore players.', 'registration_closed');
  await store.insert('SOLO_PLAYERS', {
    id: `solo_${playerNumber}`,
    playerNumber,
    gamingName: profile.gamingName,
    status: 'ACTIVE',
    joinedAt: nowIso(),
    removedAt: '',
    removedBy: '',
    reason: '',
  });
  await notifyPlayer(store, playerNumber, {
    type: 'SOLO_RESTORED',
    title: 'RESTORED TO SOLO LIST',
    body: 'An administrator restored you to the Solo Player List.',
    link: '/dashboard/solo',
  });
  await logActivity(store, req.admin, {
    action: 'SOLO PLAYER RESTORED',
    section: 'SOLO',
    prevStatus: 'REMOVED',
    newStatus: 'ACTIVE',
    reason: playerNumber,
  });
  res.json({ message: `${playerNumber} restored to the Solo list.` });
});

/* ------------------------- TEAM MANAGEMENT ---------------------------- */

adminOpsRouter.get('/teams', requireAnyPermission('duo_management', 'squad_management', 'guild_management', 'team_management'), (req, res) => {
  const store = req.store;
  const kinds: TeamKind[] = ['DUO', 'SQUAD', 'GUILD'];
  const allowed = kinds.filter((kind) => {
    const admin = req.admin!;
    if (admin.role === 'MASTER') return true;
    return admin.permissions.includes(teamPermission(kind)) || admin.permissions.includes('team_management');
  });
  const teams: Record<string, Row[]> = {};
  for (const kind of allowed) {
    teams[kind] = store
      .list<Row>(TEAM_COLLECTION[kind])
      .slice()
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((team) => {
        const view = teamView(store, kind, team, { includeCode: true });
        const pending = store.find<Row>(
          'TEAM_JOIN_REQUESTS',
          (row) => row.teamKind === kind && row.teamId === team.id && row.status === 'PENDING',
        ).length;
        return { ...view, kind, pendingRequests: pending };
      });
  }
  res.json({ teams, allowedKinds: allowed });
});

adminOpsRouter.get('/teams/:kind/:id', (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  const team = store.getById<Row>(TEAM_COLLECTION[kind], param(req, 'id'));
  assert(team, 404, 'Team not found.', 'not_found');
  const admin = req.admin!;
  const permitted =
    admin.role === 'MASTER' ||
    admin.permissions.includes(teamPermission(kind)) ||
    admin.permissions.includes('team_management');
  assert(permitted, 403, 'You do not have permission to view this team.', 'missing_permission');
  const requests = store
    .find<Row>('TEAM_JOIN_REQUESTS', (row) => row.teamKind === kind && row.teamId === team.id)
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 30);
  res.json({ team: teamView(store, kind, team, { includeCode: true }), kind, requests });
});

adminOpsRouter.post('/teams/:kind/:id/rename', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  const team = store.getById<Row>(TEAM_COLLECTION[kind], param(req, 'id'));
  assert(team, 404, 'Team not found.', 'not_found');
  assert(team.status === 'ACTIVE', 409, 'Only active teams can be edited.', 'team_inactive');
  const name = cleanText(req.body?.name, 40);
  assert(name.length >= 2 && name.length <= 40, 400, 'Team name must be 2–40 characters.', 'invalid_team_name');
  const prevName = team.name;
  await store.update(TEAM_COLLECTION[kind], team.id, { name, updatedAt: nowIso() });
  await logActivity(store, req.admin, {
    action: `${kind} TEAM RENAMED`,
    section: kind,
    prevStatus: prevName,
    newStatus: name,
    reason: `${team.id}`,
  });
  res.json({ message: 'Team name updated.', team: teamView(store, kind, store.getById<Row>(TEAM_COLLECTION[kind], team.id)!, { includeCode: true }) });
});

adminOpsRouter.post('/teams/:kind/:id/disband', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  const team = store.getById<Row>(TEAM_COLLECTION[kind], param(req, 'id'));
  assert(team, 404, 'Team not found.', 'not_found');
  assert(team.status === 'ACTIVE', 409, 'This team is already disbanded.', 'team_inactive');
  const members = store.find<Row>('TEAM_MEMBERS', (row) => row.teamKind === kind && row.teamId === team.id && row.status === 'ACTIVE');
  await disbandTeam(store, kind, team, req.admin!.email);
  for (const member of members) {
    await notifyPlayer(store, member.playerNumber, {
      type: 'TEAM_DISBANDED',
      title: 'TEAM DISBANDED',
      body: `Your ${kind} team "${team.name}" was disbanded by an administrator.`,
      link: `/dashboard/${kind.toLowerCase()}`,
    });
  }
  await logActivity(store, req.admin, {
    action: `${kind} TEAM DISBANDED`,
    section: kind,
    prevStatus: 'ACTIVE',
    newStatus: 'DISBANDED',
    reason: `${team.name} — ${cleanText(req.body?.reason, 200)}`.trim(),
  });
  res.json({ message: `Team "${team.name}" disbanded.` });
});

adminOpsRouter.post('/teams/:kind/:id/kick', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  const team = store.getById<Row>(TEAM_COLLECTION[kind], param(req, 'id'));
  assert(team, 404, 'Team not found.', 'not_found');
  assert(team.status === 'ACTIVE', 409, 'Team is not active.', 'team_inactive');
  const playerNumber = cleanText(req.body?.playerNumber, 40);
  const membership = findMembership(store, kind, team.id, playerNumber);
  assert(membership && membership.status === 'ACTIVE', 404, 'Player is not a member of this team.', 'not_member');
  const reason = cleanText(req.body?.reason, 200);
  await removeTeamMember(store, membership, req.admin!.email);
  await store.update(TEAM_COLLECTION[kind], team.id, { updatedAt: nowIso() });
  await notifyPlayer(store, playerNumber, {
    type: 'TEAM_MEMBER_REMOVED',
    title: 'REMOVED FROM TEAM',
    body: `An administrator removed you from ${kind} team "${team.name}".`,
    link: `/dashboard/${kind.toLowerCase()}`,
  });
  await logActivity(store, req.admin, {
    action: `${kind} TEAM MEMBER REMOVED`,
    section: kind,
    prevStatus: 'ACTIVE',
    newStatus: 'REMOVED',
    reason: `${team.name} — ${playerNumber}${reason ? ` (${reason})` : ''}`,
  });
  res.json({ message: `${playerNumber} removed from "${team.name}".` });
});

adminOpsRouter.post('/teams/:kind/:id/regenerate-code', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  const team = store.getById<Row>(TEAM_COLLECTION[kind], param(req, 'id'));
  assert(team, 404, 'Team not found.', 'not_found');
  assert(team.status === 'ACTIVE', 409, 'Team is not active.', 'team_inactive');
  const code = generateTeamCode(store);
  await store.update(TEAM_COLLECTION[kind], team.id, { code, updatedAt: nowIso() });
  await logActivity(store, req.admin, {
    action: `${kind} TEAM CODE REGENERATED`,
    section: kind,
    prevStatus: String(team.code),
    newStatus: code,
    reason: String(team.name),
  });
  res.json({
    message: `New team code generated: ${code}`,
    team: teamView(store, kind, store.getById<Row>(TEAM_COLLECTION[kind], team.id)!, { includeCode: true }),
  });
});

/* ---------------------------- GUILD MANAGEMENT ------------------------- */

adminOpsRouter.get('/guilds', requirePermission('guild_management'), (req, res) => {
  const store = req.store;
  const guilds = guildList(store) as Row[];
  const hydrated = guilds.map((guild) => ({
    ...guild,
    teams: store.find<Row>('GUILD_TEAMS', (row) => row.guildId === guild.id && row.status === 'ACTIVE').length,
  }));
  res.json({ guilds: hydrated });
});

adminOpsRouter.post('/guilds', requirePermission('guild_management'), async (req, res) => {
  const store = req.store;
  const name = cleanText(req.body?.name, 50);
  assert(name.length >= 3 && name.length <= 50, 400, 'Guild name must be 3–50 characters.', 'invalid_guild_name');
  const tag = upper(req.body?.tag, 8);
  const description = cleanMultiline(req.body?.description, 500);
  const leaderPlayerNumber = cleanText(req.body?.leaderPlayerNumber, 40);
  const exists = store.findOne<Row>('GUILDS', (row) => row.status !== 'DELETED' && String(row.name).toLowerCase() === name.toLowerCase());
  assert(!exists, 409, 'A guild with this name already exists.', 'duplicate_guild');
  if (leaderPlayerNumber) {
    const profile = store.getById<Row>('PROFILES', leaderPlayerNumber);
    assert(profile && profile.status === 'ACTIVE', 400, 'Guild leader must be an active player.', 'invalid_leader');
  }
  const now = nowIso();
  const guild = {
    id: `gld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    name,
    tag,
    description,
    leaderPlayerNumber,
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
    updatedBy: req.admin!.email,
  };
  await store.insert('GUILDS', guild);
  if (leaderPlayerNumber) {
    const profile = store.getById<Row>('PROFILES', leaderPlayerNumber);
    await store.insert('GUILD_MEMBERS', {
      id: `gmem_${guild.id}_${leaderPlayerNumber}`,
      guildId: guild.id,
      playerNumber: leaderPlayerNumber,
      gamingName: profile?.gamingName || leaderPlayerNumber,
      role: 'LEADER',
      status: 'VERIFIED',
      joinedAt: now,
      updatedAt: now,
      updatedBy: req.admin!.email,
    });
  }
  await logActivity(store, req.admin, {
    action: 'GUILD CREATED',
    section: 'GUILD',
    newStatus: 'ACTIVE',
    reason: `${name}${leaderPlayerNumber ? ` — leader ${leaderPlayerNumber}` : ''}`,
  });
  res.json({ message: `Guild "${name}" created.`, guild });
});

adminOpsRouter.put('/guilds/:id', requirePermission('guild_management'), async (req, res) => {
  const store = req.store;
  const guild = store.getById<Row>('GUILDS', param(req, 'id'));
  assert(guild, 404, 'Guild not found.', 'not_found');
  const patch: Row = { updatedAt: nowIso(), updatedBy: req.admin!.email };
  if (req.body?.name !== undefined) {
    const name = cleanText(req.body.name, 50);
    assert(name.length >= 3, 400, 'Guild name must be at least 3 characters.', 'invalid_guild_name');
    const clash = store.findOne<Row>('GUILDS', (row) => row.id !== guild.id && row.status !== 'DELETED' && String(row.name).toLowerCase() === name.toLowerCase());
    assert(!clash, 409, 'A guild with this name already exists.', 'duplicate_guild');
    patch.name = name;
  }
  if (req.body?.tag !== undefined) patch.tag = upper(req.body.tag, 8);
  if (req.body?.description !== undefined) patch.description = cleanMultiline(req.body.description, 500);
  if (req.body?.status !== undefined) {
    const status = upper(req.body.status, 20);
    assert(['ACTIVE', 'SUSPENDED', 'DELETED'].includes(status), 400, 'Invalid guild status.', 'bad_status');
    patch.status = status;
  }
  await store.update('GUILDS', guild.id, patch);
  await logActivity(store, req.admin, {
    action: 'GUILD UPDATED',
    section: 'GUILD',
    prevStatus: String(guild.name),
    newStatus: String(patch.name || guild.name),
    reason: String(guild.id),
  });
  res.json({ message: 'Guild updated.' });
});

adminOpsRouter.delete('/guilds/:id', requirePermission('guild_management'), async (req, res) => {
  const store = req.store;
  const guild = store.getById<Row>('GUILDS', param(req, 'id'));
  assert(guild, 404, 'Guild not found.', 'not_found');
  await store.update('GUILDS', guild.id, { status: 'DELETED', updatedAt: nowIso(), updatedBy: req.admin!.email });
  await logActivity(store, req.admin, {
    action: 'GUILD DELETED',
    section: 'GUILD',
    prevStatus: String(guild.status),
    newStatus: 'DELETED',
    reason: String(guild.name),
  });
  res.json({ message: `Guild "${guild.name}" deleted. Existing records are preserved.` });
});

adminOpsRouter.post('/guilds/:id/members', requirePermission('guild_management'), async (req, res) => {
  const store = req.store;
  const guild = store.getById<Row>('GUILDS', param(req, 'id'));
  assert(guild && guild.status !== 'DELETED', 404, 'Guild not found.', 'not_found');
  const playerNumber = cleanText(req.body?.playerNumber, 40);
  const profile = store.getById<Row>('PROFILES', playerNumber);
  assert(profile, 400, 'Player not found. Ask the player to register first.', 'invalid_player');
  const status = upper(req.body?.status, 20) || 'VERIFIED';
  assert(['VERIFIED', 'PENDING', 'SUSPENDED'].includes(status), 400, 'Invalid membership status.', 'bad_status');
  const role = upper(req.body?.role, 20) || 'MEMBER';
  assert(['LEADER', 'CO_LEADER', 'MEMBER'].includes(role), 400, 'Invalid guild role.', 'bad_role');

  const existing = store.findOne<Row>('GUILD_MEMBERS', (row) => row.guildId === guild.id && row.playerNumber === playerNumber);
  const otherVerified = store.findOne<Row>(
    'GUILD_MEMBERS',
    (row) => row.guildId !== guild.id && row.playerNumber === playerNumber && row.status === 'VERIFIED',
  );
  if (otherVerified && status === 'VERIFIED') {
    const otherGuild = store.getById<Row>('GUILDS', otherVerified.guildId);
    assert(
      !otherGuild || otherGuild.status === 'DELETED',
      409,
      `${playerNumber} is already a verified member of guild "${otherGuild?.name || otherVerified.guildId}". Remove or suspend that membership first.`,
      'other_guild_member',
    );
  }
  const now = nowIso();
  const base = {
    guildId: guild.id,
    playerNumber,
    gamingName: profile.gamingName,
    role,
    status,
    updatedAt: now,
    updatedBy: req.admin!.email,
  };
  if (existing) {
    await store.update('GUILD_MEMBERS', existing.id, base);
  } else {
    await store.insert('GUILD_MEMBERS', { id: `gmem_${guild.id}_${playerNumber}`, joinedAt: now, ...base });
  }
  await notifyPlayer(store, playerNumber, {
    type: 'GUILD_MEMBERSHIP',
    title: `GUILD MEMBERSHIP ${status}`,
    body: `Your membership in guild "${guild.name}" is ${status}${status === 'VERIFIED' ? '. You can now join Guild Duo and Guild Squad teams.' : '.'}`,
    link: '/dashboard/guild',
  });
  await logActivity(store, req.admin, {
    action: 'GUILD MEMBER UPDATED',
    section: 'GUILD',
    prevStatus: String(existing?.status || 'NONE'),
    newStatus: status,
    reason: `${guild.name} — ${playerNumber} (${role})`,
  });
  res.json({ message: `${profile.gamingName} (${playerNumber}) is ${status} in "${guild.name}".` });
});

adminOpsRouter.put('/guilds/:id/members/:memberId', requirePermission('guild_management'), async (req, res) => {
  const store = req.store;
  const guild = store.getById<Row>('GUILDS', param(req, 'id'));
  assert(guild, 404, 'Guild not found.', 'not_found');
  const member = store.getById<Row>('GUILD_MEMBERS', param(req, 'memberId'));
  assert(member && member.guildId === guild.id, 404, 'Guild member not found.', 'not_found');
  const patch: Row = { updatedAt: nowIso(), updatedBy: req.admin!.email };
  if (req.body?.status !== undefined) {
    const status = upper(req.body.status, 20);
    assert(['VERIFIED', 'PENDING', 'SUSPENDED', 'REMOVED'].includes(status), 400, 'Invalid membership status.', 'bad_status');
    if (status === 'VERIFIED') {
      const other = store.findOne<Row>(
        'GUILD_MEMBERS',
        (row) => row.guildId !== guild.id && row.playerNumber === member.playerNumber && row.status === 'VERIFIED',
      );
      assert(!other, 409, `${member.playerNumber} is already verified in another guild.`, 'other_guild_member');
    }
    patch.status = status;
  }
  if (req.body?.role !== undefined) {
    const role = upper(req.body.role, 20);
    assert(['LEADER', 'CO_LEADER', 'MEMBER'].includes(role), 400, 'Invalid guild role.', 'bad_role');
    patch.role = role;
  }
  await store.update('GUILD_MEMBERS', member.id, patch);
  await logActivity(store, req.admin, {
    action: 'GUILD MEMBER UPDATED',
    section: 'GUILD',
    prevStatus: String(member.status),
    newStatus: String(patch.status || member.status),
    reason: `${guild.name} — ${member.playerNumber}`,
  });
  res.json({ message: 'Guild member updated.' });
});

adminOpsRouter.delete('/guilds/:id/members/:memberId', requirePermission('guild_management'), async (req, res) => {
  const store = req.store;
  const guild = store.getById<Row>('GUILDS', param(req, 'id'));
  assert(guild, 404, 'Guild not found.', 'not_found');
  const member = store.getById<Row>('GUILD_MEMBERS', param(req, 'memberId'));
  assert(member && member.guildId === guild.id, 404, 'Guild member not found.', 'not_found');
  await store.update('GUILD_MEMBERS', member.id, { status: 'REMOVED', updatedAt: nowIso(), updatedBy: req.admin!.email });
  await notifyPlayer(store, member.playerNumber, {
    type: 'GUILD_MEMBERSHIP',
    title: 'GUILD MEMBERSHIP REMOVED',
    body: `Your membership in guild "${guild.name}" was removed by an administrator.`,
    link: '/dashboard/guild',
  });
  await logActivity(store, req.admin, {
    action: 'GUILD MEMBER REMOVED',
    section: 'GUILD',
    prevStatus: String(member.status),
    newStatus: 'REMOVED',
    reason: `${guild.name} — ${member.playerNumber}`,
  });
  res.json({ message: `${member.playerNumber} removed from "${guild.name}".` });
});

export { scheduleView, toColomboPartsFromMs };
