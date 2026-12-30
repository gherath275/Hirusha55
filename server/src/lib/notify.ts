import { newId, nowIso, sha256 } from './util.js';
import type { Row, Store } from '../db/store.js';

export interface NotifyInput {
  /** playerNumber | 'ALL' | 'MASTER' */
  recipient: string;
  audience: 'PLAYER' | 'ADMIN';
  type: string;
  title: string;
  body?: string;
  link?: string;
  /** Identical dedupe keys are only ever delivered once. */
  dedupeKey?: string;
}

export async function notify(store: Store, input: NotifyInput): Promise<Row | null> {
  const dedupeKey = input.dedupeKey || '';
  if (dedupeKey && store.findOne('NOTIFICATIONS', (row: Row) => row.dedupeKey === dedupeKey)) {
    return null;
  }
  const row = {
    id: newId('ntf'),
    recipient: String(input.recipient),
    audience: input.audience,
    type: String(input.type),
    title: String(input.title).slice(0, 160),
    body: String(input.body || '').slice(0, 1000),
    link: String(input.link || '').slice(0, 200),
    dedupeKey,
    createdAt: nowIso(),
  };
  await store.insert('NOTIFICATIONS', row);
  return row;
}

export function notifyMaster(
  store: Store,
  input: { type: string; title: string; body?: string; link?: string; dedupeKey?: string },
) {
  return notify(store, { ...input, recipient: 'MASTER', audience: 'ADMIN' });
}

export function notifyPlayer(
  store: Store,
  playerNumber: string,
  input: { type: string; title: string; body?: string; link?: string; dedupeKey?: string },
) {
  return notify(store, { ...input, recipient: playerNumber, audience: 'PLAYER' });
}

export function broadcastPlayers(
  store: Store,
  input: { type: string; title: string; body?: string; link?: string; dedupeKey?: string },
) {
  return notify(store, { ...input, recipient: 'ALL', audience: 'PLAYER' });
}

export function notificationsForPlayer(store: Store, playerNumber: string): Row[] {
  const rows = store
    .list<Row>('NOTIFICATIONS')
    .filter((row) => row.audience === 'PLAYER' && (row.recipient === playerNumber || row.recipient === 'ALL'));
  return rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function notificationsForMaster(store: Store): Row[] {
  return store
    .list<Row>('NOTIFICATIONS')
    .filter((row) => row.audience === 'ADMIN' && row.recipient === 'MASTER')
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function readKey(notificationId: string, playerNumber: string): string {
  return sha256(`${notificationId}:${playerNumber}`);
}

export function isRead(store: Store, notificationId: string, playerNumber: string): boolean {
  return !!store.getById('NOTIFICATION_READS', readKey(notificationId, playerNumber));
}

export async function markRead(store: Store, notificationId: string, playerNumber: string): Promise<void> {
  const id = readKey(notificationId, playerNumber);
  if (store.getById('NOTIFICATION_READS', id)) return;
  await store.insert('NOTIFICATION_READS', {
    id,
    notificationId,
    playerNumber,
    readAt: nowIso(),
  });
}
