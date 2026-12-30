export const ACHIEVEMENTS = [
  { id: 'first-registration', title: 'Rookie', description: 'Created your YT EVENT player account.' },
  { id: 'solo-player', title: 'Solo Warrior', description: 'Joined the Solo Player List.' },
  { id: 'team-leader', title: 'Team Leader', description: 'Created and leads an active team.' },
  { id: 'guild-member', title: 'Guild Verified', description: 'Verified member of a registered guild.' },
  { id: 'event-joined', title: 'Tournament Ready', description: 'Registered for a YT EVENT tournament.' },
] as const;

export const GAME_MODES = ['Solo', 'Duo', 'Squad', 'Guild Duo', 'Guild Squad', 'Clash Squad', 'Lone Wolf'] as const;
export const EVENT_CATEGORIES = ['Tournament', 'Scrims', 'Special Event', 'Announcement', 'Results'] as const;
export const EVENT_STATUSES = ['DRAFT', 'UPCOMING', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'LIVE', 'COMPLETED', 'CANCELLED'] as const;

export type EventStatus = (typeof EVENT_STATUSES)[number];
