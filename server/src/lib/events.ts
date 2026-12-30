import type { Row, Store } from '../db/store.js';
import { colomboToUtcMs } from './time.js';
import { newId, nowIso, cleanText } from './util.js';
import { broadcastPlayers } from './notify.js';

export const EVENT_AUTO_STATUSES = [
  'UPCOMING',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'LIVE',
  'COMPLETED',
] as const;

export const EVENT_MANUAL_STATUSES = ['DRAFT', 'PUBLISHED', 'LIVE', 'COMPLETED', 'CANCELLED', 'DELETED'] as const;

export const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'DRAFT',
  UPCOMING: 'UPCOMING',
  REGISTRATION_OPEN: 'REGISTRATION OPEN',
  REGISTRATION_CLOSED: 'REGISTRATION CLOSED',
  LIVE: 'LIVE',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  DELETED: 'DELETED',
};

export interface EventTimes {
  startAt: string;
  endAt: string;
  regOpensAt: string;
  regClosesAt: string;
}

/** Derives absolute UTC instants from the Asia/Colombo date/time fields. */
export function eventTimes(event: Row): EventTimes {
  const startMs = colomboToUtcMs(String(event.eventDate || ''), String(event.startTime || ''));
  let endMs = colomboToUtcMs(String(event.eventDate || ''), String(event.endTime || ''));
  if (startMs !== null && endMs !== null && endMs <= startMs) endMs = startMs + 24 * 60 * 60 * 1000;
  const regOpenMs = colomboToUtcMs(String(event.regStartDate || event.eventDate || ''), String(event.regStartTime || ''));
  let regCloseMs = colomboToUtcMs(String(event.regEndDate || event.eventDate || ''), String(event.regEndTime || ''));
  if (startMs !== null && regCloseMs !== null && regCloseMs > endMs!) regCloseMs = endMs;
  return {
    startAt: startMs !== null ? new Date(startMs).toISOString() : '',
    endAt: endMs !== null ? new Date(endMs).toISOString() : '',
    regOpensAt: regOpenMs !== null ? new Date(regOpenMs).toISOString() : '',
    regClosesAt: regCloseMs !== null ? new Date(regCloseMs).toISOString() : '',
  };
}

export function registrationStatusAt(event: Row, nowMs: number): 'OPEN' | 'CLOSED' | 'SCHEDULED' {
  const manual = String(event.manualStatus || '');
  if (manual === 'DRAFT' || manual === 'CANCELLED' || manual === 'COMPLETED' || manual === 'DELETED') return 'CLOSED';
  const times = eventTimes(event);
  const openMs = times.regOpensAt ? Date.parse(times.regOpensAt) : null;
  const closeMs = times.regClosesAt ? Date.parse(times.regClosesAt) : null;
  if (openMs !== null && nowMs < openMs) return 'SCHEDULED';
  if (closeMs !== null && nowMs >= closeMs) return 'CLOSED';
  if (openMs === null && closeMs === null) return 'OPEN';
  return 'OPEN';
}

export function effectiveStatusAt(event: Row, nowMs: number): string {
  const manual = String(event.manualStatus || event.status || 'PUBLISHED');
  if (['DRAFT', 'CANCELLED', 'COMPLETED', 'DELETED'].includes(manual)) return manual;
  const times = eventTimes(event);
  const startMs = times.startAt ? Date.parse(times.startAt) : null;
  const endMs = times.endAt ? Date.parse(times.endAt) : null;
  const regCloseMs = times.regClosesAt ? Date.parse(times.regClosesAt) : null;
  if (endMs !== null && nowMs >= endMs) return 'COMPLETED';
  if (startMs !== null && nowMs >= startMs && (endMs === null || nowMs < endMs)) return 'LIVE';
  if (manual === 'LIVE') return 'LIVE';
  if (regCloseMs !== null && nowMs >= regCloseMs) return 'REGISTRATION_CLOSED';
  return registrationStatusAt(event, nowMs) === 'SCHEDULED' ? 'UPCOMING' : 'REGISTRATION_OPEN';
}

/** Refreshes derived fields (startAt/endAt/registrationStatus/status) on EVENTS rows. */
export function refreshEventRows(store: Store): Row[] {
  const nowMs = Date.now();
  const rows = store.list<Row>('EVENTS');
  for (const row of rows) {
    const times = eventTimes(row);
    row.startAt = times.startAt;
    row.endAt = times.endAt;
    row.regOpensAt = times.regOpensAt;
    row.regClosesAt = times.regClosesAt;
    row.registrationStatus = registrationStatusAt(row, nowMs);
    row.status = effectiveStatusAt(row, nowMs);
    row.statusLabel = STATUS_LABELS[row.status] || row.status;
  }
  return rows;
}

export function eventView(store: Store, row: Row): Row {
  const nowMs = Date.now();
  const times = eventTimes(row);
  const view: Row = {
    ...row,
    ...times,
    registrationStatus: registrationStatusAt(row, nowMs),
    status: effectiveStatusAt(row, nowMs),
  };
  view.statusLabel = STATUS_LABELS[view.status] || view.status;
  view.participantCount = store.find<Row>(
    'EVENT_PARTICIPANTS',
    (p) => p.eventId === row.id && p.status !== 'REMOVED',
  ).length;
  return view;
}

export function visibleEvents(store: Store, opts: { includeDrafts?: boolean } = {}): Row[] {
  return refreshEventRows(store)
    .filter((row) => row.manualStatus !== 'DELETED' && row.status !== 'DELETED')
    .filter((row) => (opts.includeDrafts ? true : row.manualStatus !== 'DRAFT'))
    .sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)))
    .map((row) => eventView(store, row));
}

/* --------------------------- EVENT REMINDERS --------------------------- */

function reminderTimes(event: Row): { key: string; label: string; at: Date }[] {
  const times = eventTimes(event);
  if (!times.startAt) return [];
  const startMs = Date.parse(times.startAt);
  const list: { key: string; label: string; at: Date }[] = [];
  const truthy = (v: unknown) => v === true || v === 'true' || v === 'TRUE';
  if (truthy(event.reminder24h)) list.push({ key: '24h', label: '24 hours before start', at: new Date(startMs - 24 * 3600_000) });
  if (truthy(event.reminder1h)) list.push({ key: '1h', label: '1 hour before start', at: new Date(startMs - 3600_000) });
  if (truthy(event.reminder15m)) list.push({ key: '15m', label: '15 minutes before start', at: new Date(startMs - 15 * 60_000) });
  if (truthy(event.reminderStart)) list.push({ key: 'start', label: 'At event start', at: new Date(startMs) });
  const custom = Number(String(event.customReminder || '').trim() || NaN);
  if (Number.isFinite(custom) && custom > 0 && custom <= 7 * 24 * 60) {
    list.push({ key: `custom_${custom}`, label: `${custom} minutes before start`, at: new Date(startMs - custom * 60_000) });
  }
  return list;
}

/** Rebuilds unsent reminder rows for an event (sent reminders are preserved). */
export async function scheduleEventReminders(store: Store, event: Row): Promise<void> {
  const existing = store.find<Row>('EVENT_REMINDERS', (row) => row.eventId === event.id);
  const sentKeys = new Set(existing.filter((row) => row.sent === true || row.sent === 'true').map((row) => row.key));
  for (const row of existing) {
    if (!sentKeys.has(row.key)) await store.remove('EVENT_REMINDERS', row.id);
  }
  if (['DRAFT', 'CANCELLED', 'DELETED'].includes(String(event.manualStatus || ''))) return;
  for (const reminder of reminderTimes(event)) {
    if (sentKeys.has(reminder.key)) continue;
    await store.insert('EVENT_REMINDERS', {
      id: newId('rem'),
      eventId: event.id,
      key: reminder.key,
      label: reminder.label,
      scheduledAt: reminder.at.toISOString(),
      sent: false,
      sentAt: '',
      createdAt: nowIso(),
    });
  }
}

export async function removeEventReminders(store: Store, eventId: string): Promise<void> {
  for (const row of store.find<Row>('EVENT_REMINDERS', (r) => r.eventId === eventId && !(r.sent === true || r.sent === 'true'))) {
    await store.remove('EVENT_REMINDERS', row.id);
  }
}

/**
 * Server-side dispatcher: sends due event reminders once (dedupe-keyed), so a
 * reminder can never be delivered twice even across restarts or multiple ticks.
 */
export async function dispatchDueReminders(store: Store): Promise<number> {
  const nowMs = Date.now();
  let sent = 0;
  const reminders = store.find<Row>(
    'EVENT_REMINDERS',
    (row) => !(row.sent === true || row.sent === 'true'),
  );
  for (const reminder of reminders) {
    const dueMs = Date.parse(String(reminder.scheduledAt));
    if (!Number.isFinite(dueMs) || dueMs > nowMs) continue;
    const event = store.getById<Row>('EVENTS', reminder.eventId);
    if (!event) {
      await store.update('EVENT_REMINDERS', reminder.id, { sent: true, sentAt: nowIso() });
      continue;
    }
    if (['DRAFT', 'CANCELLED', 'DELETED', 'COMPLETED'].includes(String(event.manualStatus || ''))) {
      await store.update('EVENT_REMINDERS', reminder.id, { sent: true, sentAt: nowIso() });
      continue;
    }
    const startMs = Date.parse(eventTimes(event).startAt || '');
    if (Number.isFinite(startMs) && nowMs - startMs > 30 * 60_000) {
      // Event already started more than 30 minutes ago — skip stale reminders.
      await store.update('EVENT_REMINDERS', reminder.id, { sent: true, sentAt: nowIso(), skipped: true });
      continue;
    }
    const minutesLeft = Number.isFinite(startMs) ? Math.max(0, Math.round((startMs - nowMs) / 60_000)) : 0;
    await broadcastPlayers(store, {
      type: 'EVENT_REMINDER',
      title: `EVENT REMINDER — ${cleanText(event.title, 100)}`,
      body: `${reminder.label}. ${minutesLeft > 0 ? `Starts in about ${minutesLeft} minute(s).` : 'Starting now.'} Join from the Events page.`,
      link: '/dashboard/events',
      dedupeKey: `evt-reminder:${event.id}:${reminder.key}`,
    });
    await store.update('EVENT_REMINDERS', reminder.id, { sent: true, sentAt: nowIso() });
    sent += 1;
  }
  return sent;
}
