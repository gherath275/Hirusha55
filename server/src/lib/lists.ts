import type { Row, Store } from '../db/store.js';
import { SECTIONS, type Section } from '../db/schema.js';
import { computeSectionState } from './schedule.js';
import { TEAM_COLLECTION, teamView, isActiveStatus } from './teams.js';
import { publicPlayer } from './players.js';

export interface SoloEntry {
  playerNumber: string;
  gamingName: string;
  joinedAt: string;
}

export function soloEntries(store: Store): SoloEntry[] {
  const rows = store
    .find<Row>('SOLO_PLAYERS', (row) => isActiveStatus(row.status))
    .sort((a, b) => String(a.joinedAt).localeCompare(String(b.joinedAt)));
  return rows.map((row) => ({
    playerNumber: row.playerNumber,
    gamingName:
      store.getById<Row>('PROFILES', row.playerNumber)?.gamingName || row.gamingName || row.playerNumber,
    joinedAt: row.joinedAt,
  }));
}

export function teamList(store: Store, kind: 'DUO' | 'SQUAD' | 'GUILD') {
  return store
    .find<Row>(TEAM_COLLECTION[kind], (row) => isActiveStatus(row.status))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((team) => teamView(store, kind, team, { includeCode: false }));
}

export function guildList(store: Store) {
  const guilds = store
    .list<Row>('GUILDS')
    .filter((guild) => guild.status !== 'DELETED')
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return guilds.map((guild) => {
    const members = store
      .find<Row>('GUILD_MEMBERS', (row) => row.guildId === guild.id && row.status !== 'REMOVED')
      .map((member) => {
        const profile = store.getById<Row>('PROFILES', member.playerNumber);
        return {
          ...(publicPlayer(profile) || { playerNumber: member.playerNumber, gamingName: member.playerNumber }),
          role: member.role || 'MEMBER',
          verificationStatus: member.status,
          joinedAt: member.joinedAt,
        };
      });
    const teams = store
      .find<Row>('GUILD_TEAMS', (row) => row.guildId === guild.id && isActiveStatus(row.status))
      .map((team) => teamView(store, 'GUILD', team, { includeCode: false }));
    return {
      id: guild.id,
      name: guild.name,
      tag: guild.tag || '',
      description: guild.description || '',
      leaderPlayerNumber: guild.leaderPlayerNumber || '',
      leaderGamingName: guild.leaderPlayerNumber
        ? store.getById<Row>('PROFILES', guild.leaderPlayerNumber)?.gamingName || ''
        : '',
      memberCount: members.length,
      verifiedCount: members.filter((m) => m.verificationStatus === 'VERIFIED').length,
      members,
      teams,
      createdAt: guild.createdAt,
    };
  });
}

/** Returns the list for a section only when its independent visibility switch is ON. */
export function buildSectionList(store: Store, section: Section) {
  const state = computeSectionState(store, section);
  const base = { section, visible: state.listVisible, registrationStatus: state.statusLabel };
  if (!state.listVisible) return { ...base, items: [] as unknown[] };
  if (section === 'SOLO') return { ...base, items: soloEntries(store) };
  if (section === 'GUILD') return { ...base, items: guildList(store) };
  return { ...base, items: teamList(store, section) };
}

export function sectionStats(store: Store) {
  return SECTIONS.map((section) => {
    const state = computeSectionState(store, section);
    const counts =
      section === 'SOLO'
        ? { joinedPlayers: soloEntries(store).length, totalTeams: 0, filledTeams: 0 }
        : (() => {
            const teams = store
              .find<Row>(TEAM_COLLECTION[section as 'DUO' | 'SQUAD' | 'GUILD'], (row) => isActiveStatus(row.status));
            const views = teams.map((team) => teamView(store, section as 'DUO' | 'SQUAD' | 'GUILD', team));
            return {
              joinedPlayers: views.reduce((sum, view) => sum + view.memberCount, 0),
              totalTeams: views.length,
              filledTeams: views.filter((view) => view.status === 'FULL').length,
            };
          })();
    return {
      section,
      status: state.status,
      statusLabel: state.statusLabel,
      source: state.source,
      detail: state.detail,
      isOpen: state.isOpen,
      opensAt: state.opensAt,
      closesAt: state.closesAt,
      nextChangeAt: state.nextChangeAt,
      listVisible: state.listVisible,
      schedule: state.schedule,
      settings: state.settings,
      overrideExpiresAt: state.overrideExpiresAt,
      lockMode: state.lockMode,
      ...counts,
    };
  });
}
