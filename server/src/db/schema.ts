/**
 * Sheet / collection schema for the YT EVENT database.
 *
 * Every collection maps 1:1 to a tab in the Google Sheets database (through the
 * Apps Script API) and to an array in the local JSON store. Fields are declared
 * explicitly so existing spreadsheets keep stable column headers and new
 * columns are only ever appended.
 */
export const COLLECTIONS: Record<string, string[]> = {
  PROFILES: ['id', 'playerNumber', 'gamingName', 'region', 'status', 'createdAt', 'updatedAt'],
  PRIVATE_DATA: ['id', 'playerNumber', 'email', 'freeFireId', 'passwordHash', 'lastLoginAt', 'updatedAt'],
  SESSIONS: ['id', 'kind', 'subject', 'role', 'expiresAt', 'createdAt', 'revokedAt', 'ip', 'userAgent'],
  SOLO_PLAYERS: ['id', 'playerNumber', 'gamingName', 'status', 'joinedAt', 'removedAt', 'removedBy', 'reason'],
  DUO_TEAMS: ['id', 'name', 'code', 'leaderPlayerNumber', 'codeJoin', 'openJoin', 'status', 'createdAt', 'updatedAt', 'disbandedAt', 'disbandedBy'],
  SQUAD_TEAMS: ['id', 'name', 'code', 'leaderPlayerNumber', 'codeJoin', 'openJoin', 'status', 'createdAt', 'updatedAt', 'disbandedAt', 'disbandedBy'],
  GUILD_TEAMS: ['id', 'name', 'code', 'leaderPlayerNumber', 'guildId', 'guildName', 'size', 'codeJoin', 'openJoin', 'status', 'createdAt', 'updatedAt', 'disbandedAt', 'disbandedBy'],
  TEAM_MEMBERS: ['id', 'teamKind', 'teamId', 'playerNumber', 'gamingName', 'role', 'status', 'joinedAt', 'leftAt', 'removedBy'],
  TEAM_JOIN_REQUESTS: ['id', 'teamKind', 'teamId', 'playerNumber', 'gamingName', 'status', 'method', 'createdAt', 'decidedAt', 'decidedBy'],
  GUILDS: ['id', 'name', 'tag', 'description', 'leaderPlayerNumber', 'status', 'createdAt', 'updatedAt', 'updatedBy'],
  GUILD_MEMBERS: ['id', 'guildId', 'playerNumber', 'gamingName', 'role', 'status', 'joinedAt', 'updatedAt', 'updatedBy'],
  EVENTS: ['id', 'title', 'description', 'bannerUrl', 'eventDate', 'startTime', 'endTime', 'regStartDate', 'regStartTime', 'regEndDate', 'regEndTime', 'gameMode', 'category', 'maxParticipants', 'rules', 'prizeInfo', 'youtubeUrl', 'status', 'published', 'reminder24h', 'reminder1h', 'reminder15m', 'reminderStart', 'customReminder', 'createdAt', 'updatedAt', 'createdBy', 'manualStatus'],
  EVENT_PARTICIPANTS: ['id', 'eventId', 'eventTitle', 'playerNumber', 'gamingName', 'status', 'joinedAt'],
  EVENT_REMINDERS: ['id', 'eventId', 'key', 'label', 'scheduledAt', 'sent', 'sentAt', 'createdAt'],
  EVENT_POSTS: ['id', 'title', 'body', 'type', 'imageUrl', 'youtubeUrl', 'eventId', 'pinned', 'commentsDisabled', 'status', 'createdAt', 'updatedAt', 'author'],
  COMMENTS: ['id', 'postId', 'parentId', 'playerNumber', 'gamingName', 'body', 'status', 'createdAt', 'updatedAt'],
  NOTIFICATIONS: ['id', 'recipient', 'audience', 'type', 'title', 'body', 'link', 'dedupeKey', 'createdAt'],
  NOTIFICATION_READS: ['id', 'notificationId', 'playerNumber', 'readAt'],
  ADMIN_USERS: ['id', 'email', 'name', 'role', 'status', 'passwordHash', 'requestNumber', 'createdAt', 'updatedAt', 'approvedBy', 'approvedAt', 'lastLoginAt'],
  ADMIN_ACCESS_REQUESTS: ['id', 'requestNumber', 'email', 'name', 'passwordHash', 'status', 'createdAt', 'decidedAt', 'decidedBy', 'decisionNote'],
  ADMIN_PERMISSIONS: ['id', 'email', 'permission', 'enabled', 'updatedBy', 'updatedAt'],
  REGISTRATION_SCHEDULES: ['id', 'section', 'startDate', 'startTime', 'endDate', 'endTime', 'timezone', 'enabled', 'opensAt', 'closesAt', 'updatedBy', 'updatedAt'],
  REGISTRATION_OVERRIDES: ['id', 'section', 'mode', 'unlockStart', 'unlockEnd', 'reason', 'createdBy', 'createdEmail', 'createdAt', 'undoneAt'],
  SECTION_SETTINGS: ['id', 'section', 'listVisible', 'lockMode', 'overrideExpiresAt', 'overrideReason', 'overrideSetBy', 'overrideSetAt', 'scheduleVersion', 'updatedBy', 'updatedAt'],
  ADMIN_ACTIVITY_LOGS: ['id', 'adminName', 'adminEmail', 'role', 'action', 'section', 'prevStatus', 'newStatus', 'reason', 'createdAt'],
  SETTINGS: ['id', 'value', 'updatedBy', 'updatedAt'],
  SUPPORT_REQUESTS: ['id', 'playerNumber', 'gamingName', 'email', 'subject', 'message', 'status', 'adminReply', 'createdAt', 'updatedAt', 'handledBy'],
  PASSWORD_RESET_REQUESTS: ['id', 'playerNumber', 'email', 'status', 'tokenHash', 'tokenExpiresAt', 'issuedBy', 'issuedAt', 'createdAt', 'usedAt'],
};

export const SHEET_COUNTERS = 'COUNTERS';

export const SECTIONS = ['SOLO', 'DUO', 'SQUAD', 'GUILD'] as const;
export type Section = (typeof SECTIONS)[number];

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
] as const;

/** Every permission Gaming HIRU can independently switch ON/OFF for a sub admin. */
export const PERMISSIONS = [
  'player_management',
  'solo_management',
  'duo_management',
  'squad_management',
  'guild_management',
  'team_management',
  'schedule_management',
  'registration_lock',
  'player_list_visibility',
  'event_management',
  'post_management',
  'comment_management',
  'notification_management',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<Permission, string> = {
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

export const DEFAULT_SETTINGS: Record<string, string> = {
  supportEmail: 'gherath275@gmail.com',
  youtubeGamingHiru: 'https://www.youtube.com/@GamingHiru',
  youtubeYtEvent: '',
  whatsappGroupUrl: '',
  logoUrl: '',
  brandBannerUrl: '',
  aboutText:
    'YT EVENT is the official Free Fire tournament platform of Gaming HIRU. Register with your Free Fire ID, join Solo, Duo, Squad and Guild tournaments, follow events and never miss a match.',
};
