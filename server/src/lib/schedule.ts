import { colomboToUtcMs, nowColombo, COLOMBO_TZ } from './time.js';
import type { Row, Store } from '../db/store.js';
import type { Section } from '../db/schema.js';

export type SectionStatus = 'OPEN' | 'LOCKED' | 'SCHEDULED' | 'DISABLED';

export interface SectionState {
  section: Section;
  status: SectionStatus;
  /** true only when players may register right now */
  isOpen: boolean;
  /** how the current status was produced */
  source:
    | 'SCHEDULE'
    | 'SCHEDULE_DISABLED'
    | 'MANUAL_OPEN'
    | 'TEMPORARY_UNLOCK'
    | 'MANUAL_LOCK'
    | 'OVERRIDE_EXPIRED';
  statusLabel: string;
  detail: string;
  opensAt: string;
  closesAt: string;
  nextChangeAt: number | null;
  listVisible: boolean;
  schedule: Row;
  settings: Row;
  timezone: string;
}

export function getSchedule(store: Store, section: Section): Row {
  return (
    store.getById<Row>('REGISTRATION_SCHEDULES', section) || {
      id: section,
      section,
      startDate: '',
      startTime: '',
      endDate: '',
      endTime: '',
      timezone: COLOMBO_TZ,
      enabled: false,
      updatedBy: '',
      updatedAt: '',
    }
  );
}

export function getSettings(store: Store, section: Section): Row {
  return (
    store.getById<Row>('SECTION_SETTINGS', section) || {
      id: section,
      section,
      listVisible: false,
      lockMode: 'FOLLOW_SCHEDULE',
      overrideExpiresAt: '',
      overrideReason: '',
      updatedBy: '',
      updatedAt: '',
    }
  );
}

/**
 * Effective registration state for one section.
 * Manual overrides always win over the original schedule, exactly as required:
 * a permanent manual unlock is never re-locked because the old deadline passed,
 * and a temporary unlock re-locks automatically when its window expires.
 */
export function computeSectionState(store: Store, section: Section, now = Date.now()): SectionState {
  const schedule = getSchedule(store, section);
  const settings = getSettings(store, section);
  const listVisible = settings.listVisible === true || settings.listVisible === 'true';
  const lockMode = String(settings.lockMode || 'FOLLOW_SCHEDULE');

  const startMs = schedule.enabled
    ? colomboToUtcMs(String(schedule.startDate || ''), String(schedule.startTime || ''))
    : null;
  const endMs = schedule.enabled
    ? colomboToUtcMs(String(schedule.endDate || ''), String(schedule.endTime || ''))
    : null;

  const base: Omit<SectionState, 'status' | 'isOpen' | 'source' | 'statusLabel' | 'detail' | 'nextChangeAt'> = {
    section,
    opensAt: startMs ? new Date(startMs).toISOString() : '',
    closesAt: endMs ? new Date(endMs).toISOString() : '',
    listVisible,
    schedule,
    settings,
    timezone: schedule.timezone || COLOMBO_TZ,
  };

  // 1. Manual lock always wins.
  if (lockMode === 'FORCE_LOCK') {
    return {
      ...base,
      status: 'LOCKED',
      isOpen: false,
      source: 'MANUAL_LOCK',
      statusLabel: 'LOCKED',
      detail: settings.overrideReason || 'Registration manually locked by administrator.',
      nextChangeAt: null,
    };
  }

  // 2. Manual / temporary unlock overrides the original schedule.
  if (lockMode === 'FORCE_OPEN') {
    const expiry = settings.overrideExpiresAt ? Date.parse(String(settings.overrideExpiresAt)) : NaN;
    if (Number.isFinite(expiry)) {
      if (now < expiry) {
        return {
          ...base,
          status: 'OPEN',
          isOpen: true,
          source: 'TEMPORARY_UNLOCK',
          statusLabel: 'OPEN (TEMP UNLOCK)',
          detail: settings.overrideReason || 'Temporarily unlocked by administrator.',
          nextChangeAt: expiry,
        };
      }
      // Temporary window expired: fall back to the schedule.
      return applySchedule(base, schedule, startMs, endMs, now, 'OVERRIDE_EXPIRED');
    }
    return {
      ...base,
      status: 'OPEN',
      isOpen: true,
      source: 'MANUAL_OPEN',
      statusLabel: 'OPEN (MANUAL)',
      detail: settings.overrideReason || 'Manually unlocked by administrator.',
      nextChangeAt: null,
    };
  }

  // 3. Follow the configured schedule.
  return applySchedule(base, schedule, startMs, endMs, now, 'SCHEDULE');
}

function applySchedule(
  base: Omit<SectionState, 'status' | 'isOpen' | 'source' | 'statusLabel' | 'detail' | 'nextChangeAt'>,
  schedule: Row,
  startMs: number | null,
  endMs: number | null,
  now: number,
  source: 'SCHEDULE' | 'OVERRIDE_EXPIRED',
): SectionState {
  if (!schedule.enabled || startMs === null || endMs === null) {
    return {
      ...base,
      status: 'DISABLED',
      isOpen: false,
      source: source === 'OVERRIDE_EXPIRED' ? 'OVERRIDE_EXPIRED' : 'SCHEDULE_DISABLED',
      statusLabel: 'CLOSED',
      detail: 'No registration window is configured for this section.',
      nextChangeAt: null,
    };
  }
  if (now < startMs) {
    return {
      ...base,
      status: 'SCHEDULED',
      isOpen: false,
      source,
      statusLabel: 'SCHEDULED',
      detail: 'Registration has not started yet.',
      nextChangeAt: startMs,
    };
  }
  if (now <= endMs) {
    return {
      ...base,
      status: 'OPEN',
      isOpen: true,
      source,
      statusLabel: 'OPEN',
      detail: 'Registration is open.',
      nextChangeAt: endMs,
    };
  }
  return {
    ...base,
    status: 'LOCKED',
    isOpen: false,
    source,
    statusLabel: 'LOCKED',
    detail: 'Registration deadline has passed.',
    nextChangeAt: null,
  };
}

export function allSectionStates(store: Store, now = Date.now()): Record<Section, SectionState> {
  return {
    SOLO: computeSectionState(store, 'SOLO', now),
    DUO: computeSectionState(store, 'DUO', now),
    SQUAD: computeSectionState(store, 'SQUAD', now),
    GUILD: computeSectionState(store, 'GUILD', now),
  };
}

/** Compact state for public/player APIs (never leaks admin-only internals). */
export function publicSectionState(state: SectionState) {
  return {
    section: state.section,
    status: state.status,
    statusLabel: state.statusLabel,
    isOpen: state.isOpen,
    detail: state.detail,
    source: state.source,
    opensAt: state.opensAt,
    closesAt: state.closesAt,
    nextChangeAt: state.nextChangeAt,
    listVisible: state.listVisible,
    timezone: state.timezone,
    schedule: {
      enabled: state.schedule.enabled === true || state.schedule.enabled === 'true',
      startDate: state.schedule.startDate || '',
      startTime: state.schedule.startTime || '',
      endDate: state.schedule.endDate || '',
      endTime: state.schedule.endTime || '',
    },
    updatedAt: state.schedule.updatedAt || '',
    updatedBy: state.schedule.updatedBy || '',
    serverTime: nowColombo(),
  };
}
