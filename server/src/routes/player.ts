import { Router, type Request } from 'express';
import { HttpError, assert, param } from '../lib/http.js';
import { requirePlayer } from '../lib/auth.js';
import { cleanText, isEmail, newId, nowIso } from '../lib/util.js';
import { REGIONS } from '../db/schema.js';
import { allPublicSectionStates, computeSectionState, publicSectionState } from '../lib/schedule.js';
import { buildSectionList, sectionStats, soloEntries, guildList } from '../lib/lists.js';
import { TEAM_COLLECTION, isActiveStatus, teamView, teamCapacity, type TeamKind } from '../lib/teams.js';
import { notifyMaster } from '../lib/notify.js';
import { notificationsForPlayer, isRead, markRead } from '../lib/notify.js';
import type { Row, Store } from '../db/store.js';
import { ACHIEVEMENTS } from '../lib/content.js';

export const playerRouter = Router();

playerRouter.use(requirePlayer);

function pairOf(req: Request): { playerNumber: string; gamingName: string } {
  const profile = req.store.getById<Row>('PROFILES', req.player!.playerNumber);
  return { playerNumber: req.player!.playerNumber, gamingName: profile?.gamingName || req.player!.playerNumber };
}

playerRouter.get('/dashboard', (req, res) => {
  const store = req.store;
  const playerNumber = req.player!.playerNumber;
  const profile = store.getById<Row>('PROFILES', playerNumber)!;
  const priv = store.getById<Row>('PRIVATE_DATA', playerNumber);
  const solo = store.findOne<Row>(
    'SOLO_PLAYERS',
    (row) => row.playerNumber === playerNumber && isActiveStatus(row.status),
  );
  const myTeams = (['DUO', 'SQUAD', 'GUILD'] as const).map((kind) => {
    const membership = store.findOne<Row>(
      'TEAM_MEMBERS',
      (row) => row.teamKind === kind && row.playerNumber === playerNumber && isActiveStatus(row.status),
    );
    if (!membership) return { kind, team: null, role: '' };
    const team = store.getById<Row>(TEAM_COLLECTION[kind], membership.teamId);
    if (!team || !isActiveStatus(team.status)) return { kind, team: null, role: '' };
    return {
      kind,
      role: membership.role,
      team: teamView(store, kind, team, { includeCode: membership.role === 'LEADER' }),
    };
  });

  const events = store
    .list<Row>('EVENTS')
    .filter((event) => event.status !== 'DRAFT' && event.status !== 'DELETED')
    .sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)));
  const upcoming = events.filter((event) => Date.parse(String(event.endAt || event.startAt)) >= Date.now()).slice(0, 4);
  const eventsWithParticipation = events.map((event) => ({
    ...event,
    joined: isParticipant(store, event.id, playerNumber),
  }));

  const posts = store
    .list<Row>('EVENT_POSTS')
    .filter((post) => post.status === 'PUBLISHED')
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 4)
    .map((post) => ({
      ...post,
      commentCount: store.find<Row>('COMMENTS', (c) => c.postId === post.id && c.status === 'VISIBLE').length,
    }));

  const notifications = notificationsForPlayer(store, playerNumber).map((row) => ({
    ...row,
    read: isRead(store, row.id, playerNumber),
  }));

  res.json({
    profile: {
      playerNumber: profile.playerNumber,
      gamingName: profile.gamingName,
      region: profile.region,
      status: profile.status,
      registrationDate: profile.createdAt,
    },
    email: priv?.email || '',
    registrationStatus: {
      soloJoined: !!solo,
      soloJoinedAt: solo?.joinedAt || '',
      teams: myTeams,
    },
    sections: allPublicSectionStates(store),
    sectionStats: sectionStats(store),
    upcomingEvents: upcoming,
    latestEvents: eventsWithParticipation.slice(0, 3),
    latestPosts: posts,
    notifications: notifications.slice(0, 5),
    unreadNotifications: notifications.filter((n) => !n.read).length,
    achievements: ACHIEVEMENTS.map((achievement) => ({
      ...achievement,
      unlocked: checkAchievement(store, achievement.id, playerNumber),
    })),
  });
});

function isParticipant(store: Store, eventId: string, playerNumber: string): boolean {
  return !!store.findOne<Row>(
    'EVENT_PARTICIPANTS',
    (row: Row) => row.eventId === eventId && row.playerNumber === playerNumber && row.status !== 'REMOVED',
  );
}

function checkAchievement(store: Store, id: string, playerNumber: string): boolean {
  if (id === 'first-registration') return true;
  if (id === 'solo-player') {
    return !!store.findOne<Row>('SOLO_PLAYERS', (row: Row) => row.playerNumber === playerNumber && isActiveStatus(row.status));
  }
  if (id === 'team-leader') {
    return store
      .find<Row>('TEAM_MEMBERS', (row: Row) => row.playerNumber === playerNumber && row.role === 'LEADER' && isActiveStatus(row.status))
      .some((member) => {
        const kind = member.teamKind as TeamKind;
        const team = store.getById<Row>(TEAM_COLLECTION[kind], member.teamId);
        return !!team && isActiveStatus(team.status);
      });
  }
  if (id === 'guild-member') {
    return !!store.findOne<Row>(
      'GUILD_MEMBERS',
      (row: Row) => row.playerNumber === playerNumber && row.status === 'VERIFIED',
    );
  }
  if (id === 'event-joined') {
    return !!store.findOne<Row>('EVENT_PARTICIPANTS', (row: Row) => row.playerNumber === playerNumber);
  }
  return false;
}

playerRouter.get('/account', (req, res) => {
  const store = req.store;
  const playerNumber = req.player!.playerNumber;
  const profile = store.getById<Row>('PROFILES', playerNumber)!;
  const priv = store.getById<Row>('PRIVATE_DATA', playerNumber)!;
  const joinedEvents = store
    .find<Row>('EVENT_PARTICIPANTS', (row) => row.playerNumber === playerNumber && row.status !== 'REMOVED')
    .map((row) => store.getById<Row>('EVENTS', row.eventId))
    .filter((event): event is Row => !!event && event.status !== 'DELETED')
    .map((event) => ({ id: event.id, title: event.title, startAt: event.startAt, status: event.status }));
  const teams = (['DUO', 'SQUAD', 'GUILD'] as const).map((kind) => {
    const membership = store.findOne<Row>(
      'TEAM_MEMBERS',
      (row) => row.teamKind === kind && row.playerNumber === playerNumber && isActiveStatus(row.status),
    );
    if (!membership) return { kind, team: null, role: '' };
    const team = store.getById<Row>(TEAM_COLLECTION[kind], membership.teamId);
    if (!team || !isActiveStatus(team.status)) return { kind, team: null, role: '' };
    return {
      kind,
      role: membership.role,
      team: teamView(store, kind, team, { includeCode: membership.role === 'LEADER' }),
    };
  });
  const guildMember = store.findOne<Row>('GUILD_MEMBERS', (row) => row.playerNumber === playerNumber);
  const guild = guildMember ? store.getById<Row>('GUILDS', guildMember.guildId) : null;
  res.json({
    profile: {
      playerNumber: profile.playerNumber,
      gamingName: profile.gamingName,
      freeFireId: priv.freeFireId,
      email: priv.email,
      region: profile.region,
      status: profile.status,
      registrationDate: profile.createdAt,
      lastLoginAt: priv.lastLoginAt || '',
    },
    joinedEvents,
    teams,
    guild: guild
      ? {
          id: guild.id,
          name: guild.name,
          tag: guild.tag || '',
          role: guildMember?.role || 'MEMBER',
          verificationStatus: guildMember?.status || 'UNVERIFIED',
          joinedAt: guildMember?.joinedAt || '',
        }
      : null,
  });
});

playerRouter.patch('/account', async (req, res) => {
  const store = req.store;
  const playerNumber = req.player!.playerNumber;
  const profile = store.getById<Row>('PROFILES', playerNumber)!;
  const priv = store.getById<Row>('PRIVATE_DATA', playerNumber)!;
  const body = req.body || {};
  const updates: Row = {};
  const privUpdates: Row = {};

  if (body.gamingName !== undefined) {
    const gamingName = cleanText(body.gamingName, 30);
    assert(/^[\p{L}\p{N} ._-]{3,24}$/u.test(gamingName), 400, 'Gaming Name must be 3-24 characters.', 'invalid_gaming_name');
    updates.gamingName = gamingName;
  }
  if (body.region !== undefined) {
    const region = cleanText(body.region, 40);
    assert((REGIONS as readonly string[]).includes(region), 400, 'Please select a valid Free Fire region.', 'invalid_region');
    updates.region = region;
  }
  if (body.freeFireId !== undefined && String(body.freeFireId) !== String(priv.freeFireId)) {
    const freeFireId = cleanText(body.freeFireId, 30);
    assert(/^[A-Za-z0-9_-]{4,20}$/.test(freeFireId), 400, 'Free Fire ID must be 4-20 letters or numbers.', 'invalid_ff_id');
    const clash = store.findOne<Row>(
      'PRIVATE_DATA',
      (row) => row.playerNumber !== playerNumber && String(row.freeFireId).toLowerCase() === freeFireId.toLowerCase(),
    );
    assert(!clash, 409, 'This Free Fire ID is already registered.', 'ff_id_taken');
    privUpdates.freeFireId = freeFireId;
  }
  if (Object.keys(updates).length) {
    updates.updatedAt = nowIso();
    await store.update('PROFILES', profile.id, updates);
    if (updates.gamingName) {
      // keep denormalised names in sync for older rows
      for (const coll of ['SOLO_PLAYERS', 'TEAM_MEMBERS', 'GUILD_MEMBERS']) {
        for (const row of store.find<Row>(coll, (r) => r.playerNumber === playerNumber)) {
          await store.update(coll, row.id, { gamingName: updates.gamingName });
        }
      }
    }
  }
  if (Object.keys(privUpdates).length) {
    privUpdates.updatedAt = nowIso();
    await store.update('PRIVATE_DATA', priv.id, privUpdates);
  }
  res.json({ message: 'Profile updated.' });
});

playerRouter.post('/change-password', async (req, res) => {
  const store = req.store;
  const playerNumber = req.player!.playerNumber;
  const priv = store.getById<Row>('PRIVATE_DATA', playerNumber)!;
  const { currentPassword, password, confirmPassword } = req.body || {};
  const { verifyPassword, hashPassword } = await import('../lib/auth.js');
  const valid = await verifyPassword(String(currentPassword || ''), priv.passwordHash);
  assert(valid, 400, 'Your current password is incorrect.', 'invalid_password');
  assert(typeof password === 'string' && password.length >= 8, 400, 'Password must be at least 8 characters.', 'weak_password');
  assert(password === confirmPassword, 400, 'Password confirmation does not match.', 'password_mismatch');
  await store.update('PRIVATE_DATA', priv.id, { passwordHash: await hashPassword(password), updatedAt: nowIso() });
  res.json({ message: 'Password changed.' });
});

playerRouter.get('/sections', (req, res) => {
  res.json({ sections: allPublicSectionStates(req.store), stats: sectionStats(req.store) });
});

/* ------------------------------- SOLO ------------------------------- */

playerRouter.post('/solo/join', async (req, res) => {
  const store = req.store;
  const playerNumber = req.player!.playerNumber;
  const state = computeSectionState(store, 'SOLO');
  if (!state.isOpen) {
    throw new HttpError(
      403,
      `Solo registration is ${state.statusLabel}. ${state.detail}`,
      'registration_closed',
    );
  }
  const existing = store.findOne<Row>('SOLO_PLAYERS', (row) => row.playerNumber === playerNumber);
  if (existing && isActiveStatus(existing.status)) {
    throw new HttpError(409, 'You are already on the Solo Player List.', 'already_joined');
  }
  const player = pairOf(req);
  const now = nowIso();
  if (existing) {
    await store.update('SOLO_PLAYERS', existing.id, {
      status: 'JOINED',
      joinedAt: now,
      gamingName: player.gamingName,
      removedBy: '',
      removedAt: '',
    });
  } else {
    await store.insert('SOLO_PLAYERS', {
      id: newId('solo'),
      playerNumber,
      gamingName: player.gamingName,
      status: 'JOINED',
      joinedAt: now,
      removedBy: '',
      removedAt: '',
    });
  }
  res.json({ message: 'You joined the Solo Player List.' });
});

playerRouter.post('/solo/leave', async (req, res) => {
  const store = req.store;
  const playerNumber = req.player!.playerNumber;
  const state = computeSectionState(store, 'SOLO');
  if (!state.isOpen) {
    throw new HttpError(
      403,
      `Solo registration is ${state.statusLabel}. Contact an administrator to leave the list.`,
      'registration_closed',
    );
  }
  const existing = store.findOne<Row>(
    'SOLO_PLAYERS',
    (row) => row.playerNumber === playerNumber && isActiveStatus(row.status),
  );
  if (!existing) throw new HttpError(404, 'You are not on the Solo Player List.', 'not_joined');
  await store.update('SOLO_PLAYERS', existing.id, {
    status: 'LEFT',
    removedBy: playerNumber,
    removedAt: nowIso(),
  });
  res.json({ message: 'You left the Solo Player List.' });
});

/* --------------------------- PLAYER LISTS --------------------------- */

playerRouter.get('/lists/:section', (req, res) => {
  const section = String(param(req, 'section') || '').toUpperCase();
  assert(['SOLO', 'DUO', 'SQUAD', 'GUILD'].includes(section), 400, 'Unknown section.', 'bad_section');
  const listed = buildSectionList(req.store, section as any);
  if (!listed.visible) {
    throw new HttpError(403, 'This player list is currently hidden by the administrator.', 'list_hidden');
  }
  res.json(listed);
});

/* ------------------------- NOTIFICATIONS --------------------------- */

playerRouter.get('/notifications', (req, res) => {
  const playerNumber = req.player!.playerNumber;
  const rows = notificationsForPlayer(req.store, playerNumber).map((row) => ({
    ...row,
    read: isRead(req.store, row.id, playerNumber),
  }));
  res.json({ notifications: rows, unreadCount: rows.filter((row) => !row.read).length });
});

playerRouter.post('/notifications/read-all', async (req, res) => {
  const playerNumber = req.player!.playerNumber;
  for (const row of notificationsForPlayer(req.store, playerNumber)) {
    await markRead(req.store, row.id, playerNumber);
  }
  res.json({ message: 'All notifications marked as read.' });
});

playerRouter.post('/notifications/:id/read', async (req, res) => {
  const notification = req.store.getById<Row>('NOTIFICATIONS', param(req, 'id'));
  assert(notification, 404, 'Notification not found.', 'not_found');
  await markRead(req.store, notification.id, req.player!.playerNumber);
  res.json({ message: 'Notification marked as read.' });
});

/* ------------------------------ SUPPORT ----------------------------- */

playerRouter.get('/support', (req, res) => {
  const rows = req.store
    .find<Row>('SUPPORT_REQUESTS', (row) => row.playerNumber === req.player!.playerNumber)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({ requests: rows });
});

playerRouter.post('/support', async (req, res) => {
  const store = req.store;
  const subject = cleanText(req.body?.subject, 120);
  const message = cleanText(req.body?.message, 2000);
  assert(subject.length >= 3, 400, 'Please enter a short subject.', 'invalid_subject');
  assert(message.length >= 10, 400, 'Please describe your issue (at least 10 characters).', 'invalid_message');
  const player = pairOf(req);
  const row = {
    id: newId('sup'),
    playerNumber: player.playerNumber,
    gamingName: player.gamingName,
    email: req.player!.email,
    subject,
    message,
    status: 'OPEN',
    adminReply: '',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  await store.insert('SUPPORT_REQUESTS', row);
  await notifyMaster(store, {
    type: 'SUPPORT_REQUEST',
    title: 'NEW SUPPORT REQUEST',
    body: `${subject} — from ${player.gamingName} (${player.playerNumber})`,
    link: '/admin/hiru/support',
  });
  res.status(201).json({ message: 'Support request submitted. Our team will reply soon.', request: row });
});

/* ------------------------------ EVENTS ------------------------------ */

playerRouter.get('/events', (req, res) => {
  const store = req.store;
  const playerNumber = req.player!.playerNumber;
  const events = store
    .list<Row>('EVENTS')
    .filter((event) => event.status !== 'DRAFT' && event.status !== 'DELETED')
    .sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)))
    .map((event) => ({
      ...event,
      participantCount: store.find<Row>('EVENT_PARTICIPANTS', (row) => row.eventId === event.id && row.status !== 'REMOVED').length,
      joined: isParticipant(store, event.id, playerNumber),
    }));
  res.json({ events });
});

playerRouter.post('/events/:id/join', async (req, res) => {
  const store = req.store;
  const playerNumber = req.player!.playerNumber;
  const event = store.getById<Row>('EVENTS', param(req, 'id'));
  assert(event && event.status !== 'DELETED', 404, 'Event not found.', 'not_found');
  const now = Date.now();
  const regOpen = event.registrationStatus === 'OPEN';
  if (!regOpen) throw new HttpError(403, 'Registration for this event is not open.', 'registration_closed');
  const existing = store.findOne<Row>(
    'EVENT_PARTICIPANTS',
    (row) => row.eventId === event.id && row.playerNumber === playerNumber,
  );
  if (existing && existing.status !== 'REMOVED') throw new HttpError(409, 'You are already registered for this event.', 'already_joined');
  const max = Number(event.maxParticipants || 0);
  const count = store.find<Row>('EVENT_PARTICIPANTS', (row) => row.eventId === event.id && row.status !== 'REMOVED').length;
  if (max > 0 && count >= max) throw new HttpError(409, 'This event is full.', 'event_full');
  const player = pairOf(req);
  if (existing) {
    await store.update('EVENT_PARTICIPANTS', existing.id, { status: 'JOINED', joinedAt: new Date(now).toISOString(), gamingName: player.gamingName });
  } else {
    await store.insert('EVENT_PARTICIPANTS', {
      id: newId('evp'),
      eventId: event.id,
      eventTitle: event.title,
      playerNumber,
      gamingName: player.gamingName,
      status: 'JOINED',
      joinedAt: new Date(now).toISOString(),
    });
  }
  res.json({ message: 'You are registered for this event.' });
});

playerRouter.post('/events/:id/leave', async (req, res) => {
  const existing = req.store.findOne<Row>(
    'EVENT_PARTICIPANTS',
    (row) => row.eventId === param(req, 'id') && row.playerNumber === req.player!.playerNumber && row.status !== 'REMOVED',
  );
  assert(existing, 404, 'You are not registered for this event.', 'not_joined');
  await req.store.update('EVENT_PARTICIPANTS', existing.id, { status: 'REMOVED' });
  res.json({ message: 'You left the event.' });
});

/* --------------------------- EVENT POSTS --------------------------- */

playerRouter.get('/posts', (req, res) => {
  const store = req.store;
  const posts = store
    .list<Row>('EVENT_POSTS')
    .filter((post) => post.status === 'PUBLISHED')
    .map((post) => ({
      ...post,
      commentCount: store.find<Row>('COMMENTS', (c) => c.postId === post.id && c.status === 'VISIBLE').length,
      commentsDisabled: post.commentsDisabled === true || post.commentsDisabled === 'true',
    }))
    .sort((a: Row, b: Row) => {
      const pin = Number(b.pinned === true || b.pinned === 'true') - Number(a.pinned === true || a.pinned === 'true');
      if (pin !== 0) return pin;
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
  res.json({ posts });
});

playerRouter.post('/posts/:id/comments', async (req, res) => {
  const store = req.store;
  const post = store.getById<Row>('EVENT_POSTS', param(req, 'id'));
  assert(post && post.status === 'PUBLISHED', 404, 'Post not found.', 'not_found');
  if (post.commentsDisabled === true || post.commentsDisabled === 'true') {
    throw new HttpError(403, 'Comments are disabled on this post.', 'comments_disabled');
  }
  const body = cleanText(req.body?.body, 1000);
  assert(body.length >= 1, 400, 'Please write a comment.', 'invalid_comment');
  const parentId = cleanText(req.body?.parentId, 60);
  if (parentId) {
    const parent = store.getById<Row>('COMMENTS', parentId);
    assert(parent && parent.postId === post.id && parent.status === 'VISIBLE', 404, 'Reply target not found.', 'not_found');
  }
  const player = pairOf(req);
  const row = {
    id: newId('cmt'),
    postId: post.id,
    parentId: parentId || '',
    playerNumber: player.playerNumber,
    gamingName: player.gamingName,
    body,
    status: 'VISIBLE',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  await store.insert('COMMENTS', row);
  res.status(201).json({ message: 'Comment posted.', comment: row });
});

playerRouter.get('/posts/:id/comments', (req, res) => {
  const rows = req.store
    .find<Row>('COMMENTS', (row) => row.postId === param(req, 'id') && row.status === 'VISIBLE')
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  res.json({ comments: rows });
});

playerRouter.delete('/comments/:id', async (req, res) => {
  const comment = req.store.getById<Row>('COMMENTS', param(req, 'id'));
  assert(comment, 404, 'Comment not found.', 'not_found');
  assert(comment.playerNumber === req.player!.playerNumber, 403, 'You can only delete your own comments.', 'forbidden');
  await req.store.remove('COMMENTS', comment.id);
  res.json({ message: 'Comment deleted.' });
});

/* ------------------------------ META ------------------------------ */

playerRouter.get('/meta', (req, res) => {
  const settings = req.store.getById<Row>('SETTINGS', 'app') || {};
  res.json({
    regions: REGIONS,
    achievements: ACHIEVEMENTS,
    sectionTitles: { SOLO: 'Solo Player', DUO: 'Duo Team', SQUAD: 'Squad Team', GUILD: 'Guild' },
    supportEmail: settings.supportEmail || 'gherath275@gmail.com',
  });
});

export { isEmail, soloEntries, guildList, teamCapacity, notifyMaster };
