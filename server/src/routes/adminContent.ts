import { Router } from 'express';
import type { Row } from '../db/store.js';
import { assert, param } from '../lib/http.js';
import { logActivity, requireAdmin, requireMaster, requirePermission } from '../lib/auth.js';
import { bool, cleanDate, cleanMultiline, cleanText, cleanTime, cleanUrl, newId, nowIso, toInt, upper, youtubeId } from '../lib/util.js';
import {
  EVENT_MANUAL_STATUSES,
  eventView,
  removeEventReminders,
  scheduleEventReminders,
  visibleEvents,
} from '../lib/events.js';
import { broadcastPlayers, notifyMaster, notifyPlayer } from '../lib/notify.js';
import { colomboToUtcMs, isValidColomboDateTime } from '../lib/time.js';
import { EVENT_CATEGORIES, GAME_MODES } from '../lib/content.js';

export const adminContentRouter = Router();
adminContentRouter.use(requireAdmin);

/* ---------------------------- EVENTS ---------------------------------- */

function buildEventFields(body: any, existing: Row | null): Row {
  const src = { ...(existing || {}), ...body };
  const title = cleanText(src.title, 100);
  assert(title.length >= 3, 400, 'Event title must be at least 3 characters.', 'invalid_title');
  const description = cleanMultiline(src.description, 3000);
  const eventDate = cleanDate(src.eventDate);
  const startTime = cleanTime(src.startTime);
  const endTime = cleanTime(src.endTime);
  assert(isValidColomboDateTime(eventDate, startTime), 400, 'Please enter a valid event date and starting time.', 'invalid_event_time');
  if (endTime) assert(isValidColomboDateTime(eventDate, endTime), 400, 'Ending time is invalid.', 'invalid_end_time');

  const regStartDate = cleanDate(src.regStartDate);
  const regStartTime = cleanTime(src.regStartTime);
  const regEndDate = cleanDate(src.regEndDate);
  const regEndTime = cleanTime(src.regEndTime);
  let regOpensMs: number | null = null;
  let regClosesMs: number | null = null;
  if (regStartDate || regStartTime) {
    assert(isValidColomboDateTime(regStartDate, regStartTime), 400, 'Registration start date/time is invalid. Provide both date and time.', 'invalid_reg_start');
    regOpensMs = colomboToUtcMs(regStartDate, regStartTime);
  }
  if (regEndDate || regEndTime) {
    assert(isValidColomboDateTime(regEndDate, regEndTime), 400, 'Registration end date/time is invalid. Provide both date and time.', 'invalid_reg_end');
    regClosesMs = colomboToUtcMs(regEndDate, regEndTime);
  }
  if (regOpensMs !== null && regClosesMs !== null) {
    assert(regClosesMs > regOpensMs, 400, 'Registration end must be after registration start.', 'invalid_reg_range');
  }

  const gameMode = cleanText(src.gameMode, 40) || 'Squad';
  assert((GAME_MODES as readonly string[]).includes(gameMode), 400, 'Unknown game mode.', 'invalid_game_mode');
  const category = cleanText(src.category, 40) || 'Tournament';
  assert((EVENT_CATEGORIES as readonly string[]).includes(category), 400, 'Unknown event category.', 'invalid_category');

  const maxParticipants = Math.max(0, Math.min(100000, toInt(src.maxParticipants, 0)));
  const bannerUrl = cleanUrl(src.bannerUrl);
  const youtubeUrl = cleanUrl(src.youtubeUrl);
  if (youtubeUrl) assert(!!youtubeId(youtubeUrl), 400, 'Please enter a valid YouTube link.', 'invalid_youtube_url');

  let manualStatus = upper(src.manualStatus || src.status || 'DRAFT', 20);
  if (manualStatus === 'DELETED') manualStatus = 'DRAFT';
  assert((EVENT_MANUAL_STATUSES as readonly string[]).includes(manualStatus), 400, 'Invalid event status.', 'invalid_status');

  const customRaw = String(src.customReminder ?? '').trim();
  let customReminder = '';
  if (customRaw) {
    const minutes = Number(customRaw);
    assert(Number.isFinite(minutes) && minutes > 0 && minutes <= 7 * 24 * 60, 400, 'Custom reminder must be between 1 and 10080 minutes.', 'invalid_reminder');
    customReminder = String(Math.round(minutes));
  }

  return {
    title,
    description,
    bannerUrl,
    eventDate,
    startTime,
    endTime,
    regStartDate,
    regStartTime,
    regEndDate,
    regEndTime,
    gameMode,
    category,
    maxParticipants,
    rules: cleanMultiline(src.rules, 3000),
    prizeInfo: cleanMultiline(src.prizeInfo, 1000),
    youtubeUrl,
    manualStatus,
    published: manualStatus !== 'DRAFT',
    reminder24h: bool(src.reminder24h),
    reminder1h: bool(src.reminder1h),
    reminder15m: bool(src.reminder15m),
    reminderStart: bool(src.reminderStart),
    customReminder,
  };
}

async function announceEventChange(
  store: any,
  before: Row | null,
  after: Row,
): Promise<void> {
  const prevStatus = before ? String(before.manualStatus || '') : '';
  const nextStatus = String(after.manualStatus);
  const eventViewRow = eventView(store, after);
  if (!before && nextStatus !== 'DRAFT') {
    await broadcastPlayers(store, {
      type: 'NEW_EVENT',
      title: `NEW EVENT: ${after.title}`,
      body: `${after.eventDate} ${after.startTime} (${after.gameMode}) — registration ${eventViewRow.registrationStatus === 'OPEN' ? 'is OPEN now' : eventViewRow.registrationStatus === 'SCHEDULED' ? 'opens soon' : 'closed'}.`,
      link: '/dashboard/events',
      dedupeKey: `event_new:${after.id}`,
    });
    return;
  }
  if (!before) return;
  if (prevStatus === 'DRAFT' && nextStatus !== 'DRAFT') {
    await broadcastPlayers(store, {
      type: 'NEW_EVENT',
      title: `NEW EVENT: ${after.title}`,
      body: `${after.eventDate} ${after.startTime} (${after.gameMode}).`,
      link: '/dashboard/events',
      dedupeKey: `event_new:${after.id}`,
    });
  } else if (prevStatus !== 'CANCELLED' && nextStatus === 'CANCELLED') {
    await broadcastPlayers(store, {
      type: 'EVENT_CANCELLED',
      title: `EVENT CANCELLED: ${after.title}`,
      body: 'This event was cancelled by the administrator.',
      link: '/dashboard/events',
      dedupeKey: `event_cancelled:${after.id}`,
    });
  } else if (nextStatus === 'PUBLISHED' && prevStatus === 'PUBLISHED') {
    const changed =
      before.title !== after.title ||
      before.eventDate !== after.eventDate ||
      before.startTime !== after.startTime ||
      before.endTime !== after.endTime ||
      before.description !== after.description ||
      before.prizeInfo !== after.prizeInfo ||
      before.rules !== after.rules;
    if (changed) {
      await broadcastPlayers(store, {
        type: 'EVENT_UPDATED',
        title: `EVENT UPDATED: ${after.title}`,
        body: 'Event details were updated. Please check the Events page for the latest information.',
        link: '/dashboard/events',
        dedupeKey: `event_update:${after.id}:${nowIso()}`,
      });
    }
  }
}

adminContentRouter.get('/events', requirePermission('event_management'), (req, res) => {
  const events = visibleEvents(req.store, { includeDrafts: true });
  res.json({ events });
});

adminContentRouter.post('/events', requirePermission('event_management'), async (req, res) => {
  const store = req.store;
  const fields = buildEventFields(req.body || {}, null);
  const now = nowIso();
  const row: Row = {
    id: newId('evt'),
    ...fields,
    createdAt: now,
    updatedAt: now,
    createdBy: req.admin!.email,
  };
  await store.insert('EVENTS', row);
  await scheduleEventReminders(store, row);
  await announceEventChange(store, null, row);
  await logActivity(store, req.admin, {
    action: fields.manualStatus === 'DRAFT' ? 'EVENT CREATED (DRAFT)' : 'EVENT PUBLISHED',
    section: 'EVENT',
    newStatus: fields.manualStatus,
    reason: row.title,
  });
  res.status(201).json({ message: `Event "${row.title}" saved.`, event: eventView(store, row) });
});

adminContentRouter.put('/events/:id', requirePermission('event_management'), async (req, res) => {
  const store = req.store;
  const existing = store.getById<Row>('EVENTS', param(req, 'id'));
  assert(existing && existing.manualStatus !== 'DELETED', 404, 'Event not found.', 'not_found');
  const prevSnapshot = { ...existing };
  const fields = buildEventFields(req.body || {}, existing);
  const updated = await store.update('EVENTS', existing.id, { ...fields, updatedAt: nowIso() });
  assert(updated, 404, 'Event not found.', 'not_found');
  await scheduleEventReminders(store, updated);
  await announceEventChange(store, prevSnapshot, updated);
  const action =
    prevSnapshot.manualStatus === 'DRAFT' && updated.manualStatus !== 'DRAFT'
      ? 'EVENT PUBLISHED'
      : prevSnapshot.manualStatus !== 'DRAFT' && updated.manualStatus === 'DRAFT'
        ? 'EVENT UNPUBLISHED'
        : prevSnapshot.manualStatus === 'CANCELLED'
          ? 'EVENT STATUS CHANGED'
          : 'EVENT UPDATED';
  await logActivity(store, req.admin, {
    action,
    section: 'EVENT',
    prevStatus: String(prevSnapshot.manualStatus || ''),
    newStatus: String(updated.manualStatus),
    reason: updated.title,
  });
  res.json({ message: `Event "${updated.title}" updated.`, event: eventView(store, updated) });
});

adminContentRouter.delete('/events/:id', requirePermission('event_management'), async (req, res) => {
  const store = req.store;
  const existing = store.getById<Row>('EVENTS', param(req, 'id'));
  assert(existing && existing.manualStatus !== 'DELETED', 404, 'Event not found.', 'not_found');
  await removeEventReminders(store, existing.id);
  await store.update('EVENTS', existing.id, {
    manualStatus: 'DELETED',
    published: false,
    updatedAt: nowIso(),
  });
  for (const post of store.find<Row>('EVENT_POSTS', (row) => row.eventId === existing.id)) {
    await store.update('EVENT_POSTS', post.id, { eventId: '' });
  }
  await logActivity(store, req.admin, {
    action: 'EVENT DELETED',
    section: 'EVENT',
    prevStatus: String(existing.manualStatus || ''),
    newStatus: 'DELETED',
    reason: existing.title,
  });
  res.json({ message: `Event "${existing.title}" deleted. Registration records are preserved.` });
});

adminContentRouter.get('/events/:id/participants', requirePermission('event_management'), (req, res) => {
  const store = req.store;
  const event = store.getById<Row>('EVENTS', param(req, 'id'));
  assert(event, 404, 'Event not found.', 'not_found');
  const participants = store
    .find<Row>('EVENT_PARTICIPANTS', (row) => row.eventId === event.id && row.status !== 'REMOVED')
    .map((row) => ({
      playerNumber: row.playerNumber,
      gamingName: store.getById<Row>('PROFILES', row.playerNumber)?.gamingName || row.gamingName || row.playerNumber,
      status: row.status,
      joinedAt: row.joinedAt,
    }))
    .sort((a, b) => String(a.joinedAt).localeCompare(String(b.joinedAt)));
  res.json({ event: { id: event.id, title: event.title }, participants });
});

/* ------------------------- EVENT POSTS + VIDEOS ------------------------ */

const POST_TYPES = ['POST', 'IMAGE', 'VIDEO', 'ANNOUNCEMENT', 'RESULT'];

function buildPostFields(body: any, existing: Row | null): Row {
  const src = { ...(existing || {}), ...body };
  const title = cleanText(src.title, 120);
  assert(title.length >= 3, 400, 'Post title must be at least 3 characters.', 'invalid_title');
  const type = upper(src.type, 20) || 'POST';
  assert(POST_TYPES.includes(type), 400, 'Invalid post type.', 'invalid_type');
  const bodyText = cleanMultiline(src.body, 4000);
  const imageUrl = cleanUrl(src.imageUrl);
  const youtubeUrl = cleanUrl(src.youtubeUrl);
  if (youtubeUrl) assert(!!youtubeId(youtubeUrl), 400, 'Please enter a valid YouTube link.', 'invalid_youtube_url');
  assert(bodyText || imageUrl || youtubeUrl, 400, 'A post needs text, an image or a YouTube video.', 'empty_post');
  const status = upper(src.status, 20) || 'PUBLISHED';
  assert(['DRAFT', 'PUBLISHED'].includes(status), 400, 'Invalid post status.', 'invalid_status');
  return {
    title,
    body: bodyText,
    type,
    imageUrl,
    youtubeUrl,
    eventId: cleanText(src.eventId, 60),
    pinned: bool(src.pinned),
    commentsDisabled: bool(src.commentsDisabled),
    status,
  };
}

adminContentRouter.get('/posts', requirePermission('post_management'), (req, res) => {
  const store = req.store;
  const posts = store
    .list<Row>('EVENT_POSTS')
    .slice()
    .sort((a, b) => Number(bool(b.pinned)) - Number(bool(a.pinned)) || String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((post) => ({
      ...post,
      youtubeId: youtubeId(post.youtubeUrl),
      commentCount: store.find<Row>('COMMENTS', (row) => row.postId === post.id && row.status !== 'DELETED').length,
    }));
  res.json({ posts });
});

adminContentRouter.post('/posts', requirePermission('post_management'), async (req, res) => {
  const store = req.store;
  const fields = buildPostFields(req.body || {}, null);
  const now = nowIso();
  const row: Row = {
    id: newId('post'),
    ...fields,
    createdAt: now,
    updatedAt: now,
    author: req.admin!.name,
  };
  await store.insert('EVENT_POSTS', row);
  if (fields.pinned) {
    for (const other of store.find<Row>('EVENT_POSTS', (p) => p.id !== row.id && bool(p.pinned))) {
      await store.update('EVENT_POSTS', other.id, { pinned: false });
    }
  }
  if (fields.status === 'PUBLISHED') {
    await broadcastPlayers(store, {
      type: 'NEW_POST',
      title: `NEW ${fields.type === 'ANNOUNCEMENT' ? 'ANNOUNCEMENT' : 'POST'}: ${fields.title}`,
      body: fields.body ? fields.body.slice(0, 160) : 'A new post was published on YT EVENT.',
      link: '/dashboard/home',
      dedupeKey: `post_new:${row.id}`,
    });
  }
  await logActivity(store, req.admin, {
    action: fields.status === 'PUBLISHED' ? 'POST PUBLISHED' : 'POST DRAFT SAVED',
    section: 'POST',
    newStatus: fields.status,
    reason: fields.title,
  });
  res.status(201).json({ message: `Post "${fields.title}" saved.`, post: row });
});

adminContentRouter.put('/posts/:id', requirePermission('post_management'), async (req, res) => {
  const store = req.store;
  const existing = store.getById<Row>('EVENT_POSTS', param(req, 'id'));
  assert(existing, 404, 'Post not found.', 'not_found');
  const prevStatus = String(existing.status);
  const fields = buildPostFields(req.body || {}, existing);
  if (fields.pinned && !bool(existing.pinned)) {
    for (const other of store.find<Row>('EVENT_POSTS', (p) => p.id !== existing.id && bool(p.pinned))) {
      await store.update('EVENT_POSTS', other.id, { pinned: false });
    }
  }
  const updated = await store.update('EVENT_POSTS', existing.id, { ...fields, updatedAt: nowIso() });
  if (prevStatus !== 'PUBLISHED' && fields.status === 'PUBLISHED') {
    await broadcastPlayers(store, {
      type: 'NEW_POST',
      title: `NEW POST: ${fields.title}`,
      body: fields.body ? fields.body.slice(0, 160) : 'A new post was published on YT EVENT.',
      link: '/dashboard/home',
      dedupeKey: `post_new:${existing.id}`,
    });
  }
  await logActivity(store, req.admin, {
    action: 'POST UPDATED',
    section: 'POST',
    prevStatus,
    newStatus: fields.status,
    reason: fields.title,
  });
  res.json({ message: 'Post updated.', post: updated });
});

adminContentRouter.put('/posts/:id/flags', requirePermission('post_management'), async (req, res) => {
  const store = req.store;
  const existing = store.getById<Row>('EVENT_POSTS', param(req, 'id'));
  assert(existing, 404, 'Post not found.', 'not_found');
  const patch: Row = { updatedAt: nowIso() };
  const notes: string[] = [];
  if (req.body?.pinned !== undefined) {
    patch.pinned = bool(req.body.pinned);
    notes.push(patch.pinned ? 'pinned' : 'unpinned');
    if (patch.pinned) {
      for (const other of store.find<Row>('EVENT_POSTS', (p) => p.id !== existing.id && bool(p.pinned))) {
        await store.update('EVENT_POSTS', other.id, { pinned: false });
      }
    }
  }
  if (req.body?.commentsDisabled !== undefined) {
    patch.commentsDisabled = bool(req.body.commentsDisabled);
    notes.push(patch.commentsDisabled ? 'comments disabled' : 'comments enabled');
  }
  const updated = await store.update('EVENT_POSTS', existing.id, patch);
  await logActivity(store, req.admin, {
    action: `POST ${patch.pinned !== undefined ? (patch.pinned ? 'PINNED' : 'UNPINNED') : 'COMMENTS SETTING CHANGED'}`,
    section: 'POST',
    reason: `${existing.title}${notes.length ? ` — ${notes.join(', ')}` : ''}`,
  });
  res.json({ message: `Post updated (${notes.join(', ') || 'no changes'}).`, post: updated });
});

adminContentRouter.delete('/posts/:id', requirePermission('post_management'), async (req, res) => {
  const store = req.store;
  const existing = store.getById<Row>('EVENT_POSTS', param(req, 'id'));
  assert(existing, 404, 'Post not found.', 'not_found');
  for (const comment of store.find<Row>('COMMENTS', (row) => row.postId === existing.id)) {
    await store.remove('COMMENTS', comment.id);
  }
  await store.remove('EVENT_POSTS', existing.id);
  await logActivity(store, req.admin, {
    action: 'POST DELETED',
    section: 'POST',
    reason: existing.title,
  });
  res.json({ message: 'Post deleted.' });
});

/* ------------------------- COMMENT MODERATION -------------------------- */

adminContentRouter.get('/comments', requirePermission('comment_management'), (req, res) => {
  const store = req.store;
  const postId = String(req.query.postId || '');
  const status = upper(req.query.status, 20);
  const comments = store
    .list<Row>('COMMENTS')
    .filter((row) => (postId ? row.postId === postId : true))
    .filter((row) => (status ? String(row.status) === status : true))
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 300)
    .map((comment) => ({
      ...comment,
      postTitle: store.getById<Row>('EVENT_POSTS', comment.postId)?.title || '(deleted post)',
    }));
  res.json({ comments });
});

adminContentRouter.put('/comments/:id', requirePermission('comment_management'), async (req, res) => {
  const store = req.store;
  const comment = store.getById<Row>('COMMENTS', param(req, 'id'));
  assert(comment, 404, 'Comment not found.', 'not_found');
  const status = upper(req.body?.status, 20);
  assert(['VISIBLE', 'HIDDEN'].includes(status), 400, 'Status must be VISIBLE or HIDDEN.', 'bad_status');
  await store.update('COMMENTS', comment.id, { status, updatedAt: nowIso() });
  if (comment.playerNumber) {
    await notifyPlayer(store, String(comment.playerNumber), {
      type: 'COMMENT_MODERATED',
      title: status === 'HIDDEN' ? 'COMMENT HIDDEN' : 'COMMENT RESTORED',
      body: status === 'HIDDEN' ? 'One of your comments was hidden by a moderator.' : 'Your comment is visible again.',
      link: '/dashboard/home',
    });
  }
  await logActivity(store, req.admin, {
    action: status === 'HIDDEN' ? 'COMMENT HIDDEN' : 'COMMENT RESTORED',
    section: 'COMMENT',
    prevStatus: String(comment.status),
    newStatus: status,
    reason: cleanText(comment.body, 80),
  });
  res.json({ message: status === 'HIDDEN' ? 'Comment hidden from players.' : 'Comment restored.' });
});

adminContentRouter.delete('/comments/:id', requirePermission('comment_management'), async (req, res) => {
  const store = req.store;
  const comment = store.getById<Row>('COMMENTS', param(req, 'id'));
  assert(comment, 404, 'Comment not found.', 'not_found');
  await store.update('COMMENTS', comment.id, {
    status: 'DELETED',
    body: 'This comment was removed by a moderator.',
    updatedAt: nowIso(),
  });
  await logActivity(store, req.admin, {
    action: 'COMMENT DELETED',
    section: 'COMMENT',
    prevStatus: String(comment.status),
    newStatus: 'DELETED',
    reason: cleanText(comment.body, 80),
  });
  res.json({ message: 'Comment deleted.' });
});

/* --------------------- NOTIFICATION MANAGEMENT ------------------------- */

adminContentRouter.get('/notifications/sent', requirePermission('notification_management'), (req, res) => {
  const store = req.store;
  const rows = store
    .list<Row>('NOTIFICATIONS')
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 200);
  const reminders = store
    .find<Row>('EVENT_REMINDERS', (row) => !(row.sent === true || row.sent === 'true'))
    .slice()
    .sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt)))
    .slice(0, 60)
    .map((row) => ({
      ...row,
      eventTitle: store.getById<Row>('EVENTS', row.eventId)?.title || '(deleted event)',
    }));
  res.json({ notifications: rows, upcomingReminders: reminders });
});

adminContentRouter.post('/notifications/send', requirePermission('notification_management'), async (req, res) => {
  const store = req.store;
  const audience = upper(req.body?.audience, 20) || 'ALL';
  const title = cleanText(req.body?.title, 120);
  const body = cleanMultiline(req.body?.body, 600);
  const link = cleanText(req.body?.link, 200);
  assert(title.length >= 3, 400, 'Notification title must be at least 3 characters.', 'invalid_title');
  if (link) assert(link.startsWith('/') || /^https?:\/\//i.test(link), 400, 'Notification link must start with / or http(s)://.', 'invalid_link');
  assert(['ALL', 'PLAYER', 'MASTER'].includes(audience), 400, 'Audience must be ALL, PLAYER or MASTER.', 'invalid_audience');

  let delivered = 0;
  if (audience === 'ALL') {
    delivered = (await broadcastPlayers(store, { type: 'ADMIN_ANNOUNCEMENT', title, body, link: link || '/dashboard/notifications' })) ? 1 : 0;
  } else if (audience === 'PLAYER') {
    const recipient = cleanText(req.body?.recipient, 40);
    const profile = store.getById<Row>('PROFILES', recipient);
    assert(profile, 400, 'Player not found. Enter a valid Player Number (e.g. YT-0001).', 'invalid_recipient');
    await notifyPlayer(store, recipient, { type: 'ADMIN_ANNOUNCEMENT', title, body, link: link || '/dashboard/notifications' });
    delivered = 1;
  } else {
    await notifyMaster(store, { type: 'ADMIN_ANNOUNCEMENT', title, body, link: link || '/admin/hiru' });
    delivered = 1;
  }
  await logActivity(store, req.admin, {
    action: 'NOTIFICATION SENT',
    section: 'NOTIFICATION',
    newStatus: audience,
    reason: title,
  });
  res.json({ message: `Notification sent to ${delivered} recipient(s).`, delivered });
});

export { buildEventFields };
