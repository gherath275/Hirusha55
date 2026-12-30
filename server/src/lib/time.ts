/** Asia/Colombo (UTC+05:30, no DST) helpers — all registration windows use this zone. */
export const COLOMBO_TZ = 'Asia/Colombo';
const COLOMBO_OFFSET_MIN = 330;

export interface ColomboParts {
  date: string;
  time: string;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Convert a Colombo local date + time into a UTC epoch value (ms). */
export function colomboToUtcMs(date: string, time: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
  if (!/^\d{2}:\d{2}/.test(time || '')) return null;
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.slice(0, 5).split(':').map(Number);
  if (!y || !m || !d || hh > 23 || mm > 59) return null;
  const utc = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
  return utc - COLOMBO_OFFSET_MIN * 60000;
}

export function nowColombo(): ColomboParts {
  const shifted = new Date(Date.now() + COLOMBO_OFFSET_MIN * 60000);
  return {
    date: shifted.toISOString().slice(0, 10),
    time: shifted.toISOString().slice(11, 16),
  };
}

export function formatColombo(msOrIso: number | string | null | undefined): string {
  if (!msOrIso) return '';
  const ms = typeof msOrIso === 'number' ? msOrIso : Date.parse(msOrIso);
  if (!Number.isFinite(ms)) return '';
  const shifted = new Date(ms + COLOMBO_OFFSET_MIN * 60000);
  return `${shifted.toISOString().slice(0, 10)} ${shifted.toISOString().slice(11, 16)}`;
}

/** Human readable countdown such as "2d 5h" or "45m". */
export function humanDuration(ms: number): string {
  const abs = Math.abs(ms);
  const mins = Math.floor(abs / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const minutes = mins % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function isValidColomboDateTime(date: string, time: string): boolean {
  return colomboToUtcMs(date, time) !== null;
}
