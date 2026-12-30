export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, message: string, code = 'error', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type ApiOptions = { method?: string; body?: unknown };

/** Thin JSON fetch wrapper. Always same-origin so the session cookie is sent. */
export async function api<T = any>(path: string, opts: ApiOptions = {}): Promise<T> {
  const url = path.startsWith('/api') ? path : `/api${path}`;
  const method = opts.method || (opts.body !== undefined ? 'POST' : 'GET');
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Network error — please check your connection and try again.', 'network');
  }
  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    throw new ApiError(res.status, data?.error || `Request failed (${res.status}).`, data?.code || 'error', data?.details);
  }
  return (data ?? {}) as T;
}

export function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Something went wrong. Please try again.';
}

/* ------------------------------ small helpers ------------------------------ */

export function fmtDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/** Human "in 2h 15m" / "3m ago" style relative label. */
export function relTime(iso?: string | null): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const diff = t - Date.now();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  const label =
    mins < 1 ? '<1m' : mins < 60 ? `${mins}m` : mins < 1440 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${Math.floor(mins / 1440)}d ${Math.floor((mins % 1440) / 60)}h`;
  return diff >= 0 ? `in ${label}` : `${label} ago`;
}

/** Extract a YouTube video id from a full URL or a bare id. */
export function youtubeId(url?: string | null): string | null {
  const s = String(url || '').trim();
  if (!s) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

export const SECTIONS = ['SOLO', 'DUO', 'SQUAD', 'GUILD'] as const;
export type Section = (typeof SECTIONS)[number];

export const SECTION_TITLES: Record<string, string> = {
  SOLO: 'Solo Player',
  DUO: 'Duo Team',
  SQUAD: 'Squad Team',
  GUILD: 'Guild',
};

export const REGIONS = [
  'India',
  'Singapore',
  'Bangladesh',
  'Indonesia',
  'Thailand',
  'Malaysia',
  'Pakistan',
  'Brazil',
  'Other',
];

export const ADMIN_PERMISSION_LABELS: Record<string, string> = {
  player_management: 'Player Management',
  solo_management: 'Solo Management',
  duo_management: 'Duo Management',
  squad_management: 'Squad Management',
  guild_management: 'Guild Management',
  team_management: 'Team Management',
  schedule_management: 'Registration Schedule Management',
  registration_lock: 'Registration Lock / Unlock',
  player_list_visibility: 'Player List Visibility',
  event_management: 'Event Management',
  post_management: 'Post Management',
  comment_management: 'Comment Management',
  notification_management: 'Notification Management',
};
