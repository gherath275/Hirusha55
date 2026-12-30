import { colomboToUtcMs, nowColombo, COLOMBO_TZ, formatColombo } from './time.js';
import type { Row, Store } from '../db/store.js';
import { SECTIONS, type Section, DEFAULT_SETTINGS } from '../db/schema.js';

export type SectionStatus = 'OPEN' | 'LOCKED' | 'SCHEDULED' | 'DISABLED';

export type LockMode = 'FOLLOW_SCHEDULE' | 'FORCE_OPEN' | 'FORCE_LOCK';

export interface SectionInfo {
  section: Section;
  title: string;
  status: SectionStatus;
  statusLabel: string;
  isOpen: boolean;
  source: 'SCHEDULE' | 'MANUAL' | 'OVERRIDE' | 'DISABLED';
  detail: string;
  opensAt: number | null;
  closesAt: number | null;
  nextChangeAt: number | null;
  listVisible: boolean;
  lockMode: LockMode;
  overrideExpiresAt: string | null;
  schedule: {
    section: Section;
    startDate: string;
    startTime: string;
    endDate: string;
    endTime: string;
    timezone: string;
    enabled: boolean;
    opensAt: string | null;
    closesAt: string | null;
    updatedAt: string;
    updatedBy: string;
  };
  settings: {
    section: Section;
    listVisible: boolean;
    lockMode: LockMode;
    overrideExpiresAt: string;
    overrideReason: string;
    overrideSetBy: string;
    overrideSetAt: string;
    scheduleVersion: number;
  };
}

export const SECTION_TITLES: Record<Section, string> = {
  SOLO: 'Solo Player',
  DUO: 'Duo Team',
  SQUAD: 'Squad Team',
  GUILD: 'Guild',
};

export function defaultSchedule(section: Section): Row {
  return {
    id: section,
    section,
    startDate: '',
    startTime: '',
    endDate: '',
    endTime: '',
    timezone: COLOMBO_TZ,
    enabled: false,
    updatedAt: '',
    updatedBy: '',
  };
}

export function defaultSettings(section: Section): Row {
  return {
    id: section,
    section,
    listVisible: true,
    lockMode: 'FOLLOW_SCHEDULE',
    overrideExpiresAt: '',
    overrideReason: '',
    overrideSetBy: '',
    overrideSetAt: '',
    scheduleVersion: 0,
  };
}

export function getSchedule(store: Store, section: Section): Row {
  return store.getById<Row>('REGISTRATION_SCHEDULES', section) || defaultSchedule(section);
}

export function getSettings(store: Store, section: Section): Row {
  const row = store.getById<Row>('SECTION_SETTINGS', section);
  if (row) return { ...defaultSettings(section), ...row };
  return defaultSettings(section);
}

/**
 * Computes the live registration state for one section from the server clock
 * (Asia/Colombo). Manual overrides take precedence over the schedule:
 * - FORCE_OPEN: permanent manual unlock that ignores the original deadline.
 * - FORCE_LOCK: manual lock, overrides an open window.
 * - overrideExpiresAt: temporary unlock that re-locks automatically when it expires.
 * Schedule rules: before start -> SCHEDULED, between start and end -> OPEN,
 * after end -> LOCKED (unless a manual override is active).
 */
export function computeSectionState(store: Store, section: Section): SectionInfo {
  const schedule = { ...defaultSchedule(section), ...getSchedule(store, section) };
  const settings = getSettings(store, section);
  const lockMode = (settings.lockMode as LockMode) || 'FOLLOW_SCHEDULE';
  const nowDate = nowColombo();
  const nowMs = colomboToUtcMs(nowDate.date, nowDate.time) ?? Date.now();
  const overrideMs = settings.overrideExpiresAt ? Date.parse(settings.overrideExpiresAt) : null;
  const overrideActive =
    overrideMs !== null && Number.isFinite(overrideMs) && overrideMs > nowMs && !!settings.overrideSetAt;

  const opensMs = schedule.startDate && schedule.startTime ? colomboToUtcMs(schedule.startDate, schedule.startTime) : null;
  const closesMs = schedule.endDate && schedule.endTime ? colomboToUtcMs(schedule.endDate, schedule.endTime) : null;
  const enabled = schedule.enabled === true || schedule.enabled === 'true';

  let status: SectionStatus;
  let source: SectionInfo['source'] = 'SCHEDULE';
  let detail = '';
  let nextChangeAt: number | null = null;

  if (lockMode === 'FORCE_OPEN' && !overrideActive) {
    status = 'OPEN';
    source = 'MANUAL';
    detail = settings.overrideReason
      ? `Manually unlocked by Master Admin — ${settings.overrideReason}`
      : 'Manually unlocked by Master Admin.';
  } else if (lockMode === 'FORCE_LOCK') {
    status = 'LOCKED';
    source = 'MANUAL';
    detail = settings.overrideReason
      ? `Locked by Master Admin — ${settings.overrideReason}`
      : 'Locked by Master Admin.';
  } else if (overrideActive) {
    status = 'OPEN';
    source = 'OVERRIDE';
    detail = `Temporary unlock active until ${formatColombo(settings.overrideExpiresAt)} (Asia/Colombo).`;
    nextChangeAt = overrideMs;
  } else if (!enabled || opensMs === null || closesMs === null) {
    status = 'DISABLED';
    source = 'DISABLED';
    detail = 'Registration schedule is not enabled for this section.';
  } else if (nowMs < opensMs) {
    status = 'SCHEDULED';
    detail = `Registration opens ${formatColombo(schedule.opensAt || new Date(opensMs))} (Asia/Colombo).`;
    nextChangeAt = opensMs;
  } else if (nowMs < closesMs) {
    status = 'OPEN';
    detail = `Registration closes ${formatColombo(schedule.closesAt || new Date(closesMs))} (Asia/Colombo).`;
    nextChangeAt = closesMs;
  } else {
    status = 'LOCKED';
    detail = `Registration closed ${formatColombo(schedule.closesAt || new Date(closesMs))} (Asia/Colombo).`;
    if (lockMode === 'FOLLOW_SCHEDULE') nextChangeAt = null;
  }

  if (lockMode === 'FORCE_OPEN' && overrideActive) {
    // The temporary unlock expired while a permanent unlock was also requested.
    status = 'OPEN';
    source = 'MANUAL';
    nextChangeAt = null;
  }

  const statusLabel =
    status === 'OPEN'
      ? 'OPEN'
      : status === 'LOCKED'
        ? 'LOCKED'
        : status === 'SCHEDULED'
          ? 'SCHEDULED / CLOSED'
          : 'CLOSED';

  return {
    section,
    title: SECTION_TITLES[section],
    status,
    statusLabel,
    isOpen: status === 'OPEN',
    source,
    detail,
    opensAt: opensMs,
    closesAt: closesMs,
    nextChangeAt,
    listVisible: settings.listVisible === true || settings.listVisible === 'true',
    lockMode,
    overrideExpiresAt: settings.overrideExpiresAt || null,
    schedule: {
      section,
      startDate: schedule.startDate || '',
      startTime: schedule.startTime || '',
      endDate: schedule.endDate || '',
      endTime: schedule.endTime || '',
      timezone: schedule.timezone || COLOMBO_TZ,
      enabled,
      opensAt: schedule.opensAt || (opensMs !== null ? new Date(opensMs).toISOString() : null),
      closesAt: schedule.closesAt || (closesMs !== null ? new Date(closesMs).toISOString() : null),
      updatedAt: schedule.updatedAt || '',
      updatedBy: schedule.updatedBy || '',
    },
    settings: {
      section,
      listVisible: settings.listVisible === true || settings.listVisible === 'true',
      lockMode,
      overrideExpiresAt: settings.overrideExpiresAt || '',
      overrideReason: settings.overrideReason || '',
      overrideSetBy: settings.overrideSetBy || '',
      overrideSetAt: settings.overrideSetAt || '',
      scheduleVersion: Number(settings.scheduleVersion || 0),
    },
  };
}

export function publicSectionState(info: SectionInfo) {
  return {
    section: info.section,
    title: info.title,
    status: info.status,
    statusLabel: info.statusLabel,
    isOpen: info.isOpen,
    detail: info.detail,
    opensAt: info.opensAt ? new Date(info.opensAt).toISOString() : null,
    closesAt: info.closesAt ? new Date(info.closesAt).toISOString() : null,
    nextChangeAt: info.nextChangeAt ? new Date(info.nextChangeAt).toISOString() : null,
    listVisible: info.listVisible,
    schedule: {
      startDate: info.schedule.startDate,
      startTime: info.schedule.startTime,
      endDate: info.schedule.endDate,
      endTime: info.schedule.endTime,
      timezone: info.schedule.timezone,
      enabled: info.schedule.enabled,
    },
  };
}

export function allSectionStates(store: Store): SectionInfo[] {
  return SECTIONS.map((section) => computeSectionState(store, section));
}

export function allPublicSectionStates(store: Store) {
  return allSectionStates(store).map(publicSectionState);
}

export function storeDefaults(store: Store) {
  if (!store.getById('SETTINGS', 'app')) {
    // handled at bootstrap; kept for completeness
  }
}

export { DEFAULT_SETTINGS };
