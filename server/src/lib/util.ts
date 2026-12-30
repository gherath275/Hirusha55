import { randomBytes, createHash } from 'node:crypto';

export function newId(prefix = ''): string {
  const id = randomBytes(9).toString('hex');
  return prefix ? `${prefix}_${id}` : id;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}

/** Strip HTML tags / control characters from user supplied text (XSS defence in depth). */
export function cleanText(value: unknown, maxLength = 5000): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<\/?[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function cleanMultiline(value: unknown, maxLength = 5000): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<\/?[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(value) && value.length <= 254;
}

/** Only http(s) URLs are accepted for images/links. */
export function cleanUrl(value: unknown, maxLength = 800): string {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  if (!url) return '';
  if (url.length > maxLength) return '';
  return /^https?:\/\/[^\s"']+$/i.test(url) ? url : '';
}

const YT_PATTERNS = [
  /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/|youtube\.com\/live\/)([A-Za-z0-9_-]{6,20})/,
];

/** Returns the YouTube video id for a valid YouTube link, otherwise ''. */
export function youtubeId(value: unknown): string {
  if (typeof value !== 'string') return '';
  const url = cleanUrl(value);
  if (!url) return '';
  for (const pattern of YT_PATTERNS) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return '';
}

export function cleanDate(value: unknown): string {
  if (typeof value !== 'string') return '';
  const v = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
}

export function cleanTime(value: unknown): string {
  if (typeof value !== 'string') return '';
  const v = value.trim();
  if (/^\d{2}:\d{2}$/.test(v)) return v;
  if (/^\d{2}:\d{2}:\d{2}$/.test(v)) return v.slice(0, 5);
  return '';
}

export function bool(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}

export function toInt(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function upper(value: unknown, maxLength = 120): string {
  return String(value ?? '').trim().toUpperCase().slice(0, maxLength);
}
