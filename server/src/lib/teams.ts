import type { Row, Store } from '../db/store.js';
import type { Section } from '../db/schema.js';
import { newId, nowIso } from './util.js';

export type TeamKind = 'DUO' | 'SQUAD' | 'GUILD';

export const TEAM_COLLECTION: Record<TeamKind, string> = {
  DUO: 'DUO_TEAMS',
  SQUAD: 'SQUAD_TEAMS',
  GUILD: 'GUILD_TEAMS',
};

/** The registration section that gates a team kind. */
export const TEAM_SECTION: Record<TeamKind, Section> = {
  DUO: 'DUO',
  SQUAD: 'SQUAD',
  GUILD: 'GUILD',
};

export function teamCapacity(kind: TeamKind, team: Row): number {
  if (kind === 'DUO') return 2;
  if (kind === 'SQUAD') return 4;
  return Number(team.size) === 2 ? 2 : 4;
}

export function isActiveStatus(value: unknown): boolean {
  return value === 'ACTIVE' || value === true || value === 'true';
}

export function activeMembers(store: Store, kind: TeamKind, teamId: string): Row[] {
  return store.find<Row>(
    'TEAM_MEMBERS',
    (row) => row.teamKind === kind && row.teamId === teamId && isActiveStatus(row.status),
  );
}

export interface MemberView extends PublicTeamMember {
  role: string;
  joinedAt: string;
}
export interface PublicTeamMember {
  playerNumber: string;
  gamingName: string;
}

export interface TeamView {
  id: string;
  kind: TeamKind;
  name: string;
  code?: string;
  guildId?: string;
  guildName?: string;
  leaderPlayerNumber: string;
  leaderGamingName: string;
  capacity: number;
  memberCount: number;
  status: 'FULL' | 'OPEN' | 'DISBANDED';
  codeJoin: boolean;
  openJoin: boolean;
  members: MemberView[];
  createdAt: string;
  updatedAt: string;
  disbandedAt?: string;
}

export function teamView(
  store: Store,
  kind: TeamKind,
  team: Row,
  opts: { includeCode?: boolean } = {},
): TeamView {
  const capacity = teamCapacity(kind, team);
  const members = activeMembers(store, kind, team.id);
  const memberViews: MemberView[] = members.map((member) => ({
    playerNumber: member.playerNumber,
    gamingName:
      store.getById<Row>('PROFILES', member.playerNumber)?.gamingName ||
      member.gamingName ||
      member.playerNumber,
    role: member.role,
    joinedAt: member.joinedAt,
  }));
  memberViews.sort((a, b) => (a.role === 'LEADER' ? -1 : b.role === 'LEADER' ? 1 : 0));
  const active = isActiveStatus(team.status);
  const leader = memberViews.find((m) => m.role === 'LEADER');
  const leaderProfile = store.getById<Row>('PROFILES', team.leaderPlayerNumber);
  return {
    id: team.id,
    kind,
    name: team.name,
    ...(opts.includeCode ? { code: team.code } : {}),
    ...(kind === 'GUILD' ? { guildId: team.guildId, guildName: team.guildName } : {}),
    leaderPlayerNumber: team.leaderPlayerNumber,
    leaderGamingName: leader?.gamingName || leaderProfile?.gamingName || team.leaderPlayerNumber,
    capacity,
    memberCount: memberViews.length,
    status: !active ? 'DISBANDED' : memberViews.length >= capacity ? 'FULL' : 'OPEN',
    codeJoin: team.codeJoin === true || team.codeJoin === 'true',
    openJoin: team.openJoin === true || team.openJoin === 'true',
    members: memberViews,
    createdAt: team.createdAt,
    updatedAt: team.updatedAt || team.createdAt,
    ...(team.disbandedAt ? { disbandedAt: team.disbandedAt } : {}),
  };
}

export function findActiveTeamFor(store: Store, kind: TeamKind, playerNumber: string): Row | null {
  const membership = store.findOne<Row>(
    'TEAM_MEMBERS',
    (row) =>
      row.teamKind === kind &&
      row.playerNumber === playerNumber &&
      isActiveStatus(row.status),
  );
  if (!membership) return null;
  const team = store.getById<Row>(TEAM_COLLECTION[kind], membership.teamId);
  if (!team || !isActiveStatus(team.status)) return null;
  return team;
}

export function findMembership(store: Store, kind: TeamKind, teamId: string, playerNumber: string): Row | null {
  return (
    store.findOne<Row>(
      'TEAM_MEMBERS',
      (row) =>
        row.teamKind === kind &&
        row.teamId === teamId &&
        row.playerNumber === playerNumber &&
        isActiveStatus(row.status),
    ) || null
  );
}

/** Team codes: 6 characters from an unambiguous alphabet, unique across every team kind. */
export function generateTeamCode(store: Store): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) code += alphabet[Math.floor(Math.random() * alphabet.length)];
    const taken = Object.values(TEAM_COLLECTION).some((coll) =>
      store.findOne<Row>(coll, (row) => String(row.code).toUpperCase() === code),
    );
    if (!taken) return code;
  }
  return `T${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

export async function addTeamMember(
  store: Store,
  kind: TeamKind,
  teamId: string,
  player: { playerNumber: string; gamingName: string },
  role: 'LEADER' | 'MEMBER',
): Promise<Row> {
  return store.insert('TEAM_MEMBERS', {
    id: newId('tm'),
    teamKind: kind,
    teamId,
    playerNumber: player.playerNumber,
    gamingName: player.gamingName,
    role,
    status: 'ACTIVE',
    joinedAt: nowIso(),
    leftAt: '',
    removedBy: '',
  });
}

export async function removeTeamMember(
  store: Store,
  membership: Row,
  removedBy: string,
): Promise<void> {
  await store.update('TEAM_MEMBERS', membership.id, {
    status: 'REMOVED',
    leftAt: nowIso(),
    removedBy,
  });
}

export async function disbandTeam(store: Store, kind: TeamKind, team: Row, by: string): Promise<void> {
  await store.update(TEAM_COLLECTION[kind], team.id, {
    status: 'DISBANDED',
    disbandedAt: nowIso(),
    disbandedBy: by,
    updatedAt: nowIso(),
    openJoin: false,
    codeJoin: false,
  });
  for (const member of activeMembers(store, kind, team.id)) {
    await store.update('TEAM_MEMBERS', member.id, {
      status: 'REMOVED',
      leftAt: nowIso(),
      removedBy: by,
    });
  }
  for (const request of store.find<Row>(
    'TEAM_JOIN_REQUESTS',
    (row) => row.teamKind === kind && row.teamId === team.id && row.status === 'PENDING',
  )) {
    await store.update('TEAM_JOIN_REQUESTS', request.id, {
      status: 'CANCELLED',
      decidedAt: nowIso(),
      decidedBy: by,
    });
  }
}

export function pendingRequests(store: Store, kind: TeamKind, teamId: string): Row[] {
  return store.find<Row>(
    'TEAM_JOIN_REQUESTS',
    (row) => row.teamKind === kind && row.teamId === teamId && row.status === 'PENDING',
  );
}
