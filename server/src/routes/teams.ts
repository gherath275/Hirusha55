import { Router } from 'express';
import { HttpError, assert, param } from '../lib/http.js';
import { requirePlayer } from '../lib/auth.js';
import { cleanText, newId, nowIso } from '../lib/util.js';
import { computeSectionState } from '../lib/schedule.js';
import {
  TEAM_COLLECTION,
  TEAM_SECTION,
  activeMembers,
  addTeamMember,
  disbandTeam,
  findActiveTeamFor,
  findMembership,
  generateTeamCode,
  isActiveStatus,
  pendingRequests,
  removeTeamMember,
  teamCapacity,
  teamView,
  type TeamKind,
} from '../lib/teams.js';
import { notifyPlayer } from '../lib/notify.js';
import { computeSectionState as _unused } from '../lib/schedule.js';
import type { Row, Store } from '../db/store.js';

export const teamsRouter = Router();
teamsRouter.use(requirePlayer);

function parseKind(value: string): TeamKind {
  const kind = String(value || '').toUpperCase();
  if (kind === 'DUO' || kind === 'SQUAD' || kind === 'GUILD') return kind;
  throw new HttpError(404, 'Unknown team type.', 'bad_team_kind');
}

function requireSectionOpen(store: Store, kind: TeamKind, listVisible = false): void {
  const state = computeSectionState(store, TEAM_SECTION[kind]);
  if (!state.isOpen) {
    throw new HttpError(
      403,
      `${state.title} registration is ${state.statusLabel}. ${state.detail}`,
      'registration_closed',
    );
  }
  if (listVisible && !state.listVisible) {
    throw new HttpError(403, 'This team list is currently hidden by the administrator.', 'list_hidden');
  }
}

function getTeam(store: Store, kind: TeamKind, teamId: string): Row {
  const team = store.getById<Row>(TEAM_COLLECTION[kind], teamId);
  if (!team || !isActiveStatus(team.status)) throw new HttpError(404, 'Team not found.', 'not_found');
  return team;
}

function assertNoOtherTeam(store: Store, kind: TeamKind, playerNumber: string, allowedTeamId = ''): void {
  const existing = findActiveTeamFor(store, kind, playerNumber);
  if (existing && existing.id !== allowedTeamId) {
    throw new HttpError(
      409,
      `You are already in an active ${kind === 'GUILD' ? 'Guild' : kind} team. Leave it first.`,
      'already_in_team',
    );
  }
}

function playerInfo(store: Store, playerNumber: string): { playerNumber: string; gamingName: string } {
  const profile = store.getById<Row>('PROFILES', playerNumber);
  return { playerNumber, gamingName: profile?.gamingName || playerNumber };
}

function verifiedGuildMembership(store: Store, playerNumber: string): Row | null {
  return (
    store.findOne<Row>(
      'GUILD_MEMBERS',
      (row) => row.playerNumber === playerNumber && row.status === 'VERIFIED',
    ) || null
  );
}

function assertGuildEligible(store: Store, playerNumber: string, guildId: string): void {
  const membership = verifiedGuildMembership(store, playerNumber);
  if (!membership) {
    throw new HttpError(403, 'Only verified guild members can join a Guild Team.', 'not_guild_member');
  }
  if (membership.guildId !== guildId) {
    throw new HttpError(403, 'Members of different guilds cannot join the same Guild Team.', 'different_guild');
  }
}

teamsRouter.get('/', (req, res) => {
  const store = req.store;
  const playerNumber = req.player!.playerNumber;
  const overview = (['DUO', 'SQUAD', 'GUILD'] as const).map((kind) => {
    const state = computeSectionState(store, TEAM_SECTION[kind]);
    const team = findActiveTeamFor(store, kind, playerNumber);
    const membership = team ? findMembership(store, kind, team.id, playerNumber) : null;
    const requests = team && membership?.role === 'LEADER'
      ? pendingRequests(store, kind, team.id).map((request) => ({
          id: request.id,
          playerNumber: request.playerNumber,
          gamingName: playerInfo(store, request.playerNumber).gamingName,
          method: request.method,
          createdAt: request.createdAt,
        }))
      : [];
    const myRequests = store
      .find<Row>(
        'TEAM_JOIN_REQUESTS',
        (row) => row.teamKind === kind && row.playerNumber === playerNumber && row.status === 'PENDING',
      )
      .map((request) => {
        const target = store.getById<Row>(TEAM_COLLECTION[kind], request.teamId);
        return {
          id: request.id,
          teamId: request.teamId,
          teamName: target?.name || 'Team',
          method: request.method,
          createdAt: request.createdAt,
        };
      });
    return {
      kind,
      section: TEAM_SECTION[kind],
      state: {
        status: state.status,
        statusLabel: state.statusLabel,
        isOpen: state.isOpen,
        detail: state.detail,
        listVisible: state.listVisible,
      },
      team: team
        ? teamView(store, kind, team, { includeCode: membership?.role === 'LEADER' })
        : null,
      role: membership?.role || '',
      pendingRequests: requests,
      myRequests,
      guildMembership: kind === 'GUILD' ? verifiedGuildMembership(store, playerNumber) : undefined,
    };
  });
  res.json({ teams: overview });
});

teamsRouter.post('/:kind/create', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  requireSectionOpen(store, kind);
  const playerNumber = req.player!.playerNumber;
  assertNoOtherTeam(store, kind, playerNumber);

  const name = cleanText(req.body?.name, 30);
  assert(/^[\p{L}\p{N} ._\-']{2,24}$/u.test(name), 400, 'Team Name must be 2-24 characters.', 'invalid_team_name');

  const now = nowIso();
  const player = playerInfo(store, playerNumber);
  let team: Row;

  if (kind === 'GUILD') {
    const membership = verifiedGuildMembership(store, playerNumber);
    if (!membership) {
      throw new HttpError(403, 'Only verified guild members can create a Guild Team.', 'not_guild_member');
    }
    const size = Number(req.body?.size);
    assert(size === 2 || size === 4, 400, 'Guild team size must be Duo (2) or Squad (4).', 'invalid_size');
    const guild = store.getById<Row>('GUILDS', membership.guildId);
    if (!guild || guild.status === 'DELETED') throw new HttpError(404, 'Guild not found.', 'not_found');
    team = await store.insert('GUILD_TEAMS', {
      id: newId('gt'),
      name,
      code: generateTeamCode(store),
      leaderPlayerNumber: playerNumber,
      guildId: guild.id,
      guildName: guild.name,
      size,
      codeJoin: true,
      openJoin: false,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    });
  } else {
    team = await store.insert(TEAM_COLLECTION[kind], {
      id: newId(kind === 'DUO' ? 'duo' : 'sqd'),
      name,
      code: generateTeamCode(store),
      leaderPlayerNumber: playerNumber,
      codeJoin: true,
      openJoin: false,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    });
  }

  await addTeamMember(store, kind, team.id, player, 'LEADER');
  res.status(201).json({
    message: `${name} created. Your Team Code is ${team.code}.`,
    team: teamView(store, kind, team, { includeCode: true }),
  });
});

teamsRouter.post('/:kind/join-code', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  requireSectionOpen(store, kind);
  const code = cleanText(req.body?.code, 12).toUpperCase();
  assert(code.length >= 4, 400, 'Please enter the Team Code.', 'invalid_code');
  const team = store.findOne<Row>(TEAM_COLLECTION[kind], (row) => String(row.code).toUpperCase() === code);
  if (!team || !isActiveStatus(team.status)) throw new HttpError(404, 'No team was found for that Team Code.', 'team_not_found');
  if (!(team.codeJoin === true || team.codeJoin === 'true')) {
    throw new HttpError(403, 'This team has disabled Team Code joining.', 'code_join_disabled');
  }
  const playerNumber = req.player!.playerNumber;
  assertNoOtherTeam(store, kind, playerNumber, team.id);
  if (findMembership(store, kind, team.id, playerNumber)) {
    throw new HttpError(409, 'You are already a member of this team.', 'already_member');
  }
  if (kind === 'GUILD') assertGuildEligible(store, playerNumber, team.guildId);
  ensureCapacity(store, kind, team);

  await addTeamMember(store, kind, team.id, playerInfo(store, playerNumber), 'MEMBER');
  await store.update(TEAM_COLLECTION[kind], team.id, { updatedAt: nowIso() });
  const leader = team.leaderPlayerNumber;
  if (leader && leader !== playerNumber) {
    await notifyPlayer(store, leader, {
      type: 'TEAM_MEMBERSHIP',
      title: 'NEW TEAM MEMBER',
      body: `${playerInfo(store, playerNumber).gamingName} joined ${team.name} with the Team Code.`,
      link: '/dashboard/teams',
    });
  }
  res.json({ message: `You joined ${team.name}.`, team: teamView(store, kind, team, { includeCode: false }) });
});

function ensureCapacity(store: Store, kind: TeamKind, team: Row): void {
  const capacity = teamCapacity(kind, team);
  const members = activeMembers(store, kind, team.id);
  if (members.length >= capacity) {
    throw new HttpError(409, `${team.name} is FULL (${members.length}/${capacity}).`, 'team_full');
  }
}

teamsRouter.get('/:kind/open', (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  requireSectionOpen(store, kind, true);
  const playerNumber = req.player!.playerNumber;
  let teams = store.find<Row>(
    TEAM_COLLECTION[kind],
    (row) => isActiveStatus(row.status) && (row.openJoin === true || row.openJoin === 'true'),
  );
  if (kind === 'GUILD') {
    const membership = verifiedGuildMembership(store, playerNumber);
    teams = membership ? teams.filter((team) => team.guildId === membership.guildId) : [];
  }
  const views = teams
    .map((team) => teamView(store, kind, team, { includeCode: false }))
    .filter((view) => view.status === 'OPEN');
  res.json({ teams: views, guildOnly: kind === 'GUILD' });
});

teamsRouter.post('/:kind/:teamId/join-open', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  requireSectionOpen(store, kind, true);
  const team = getTeam(store, kind, param(req, 'teamId'));
  if (!(team.openJoin === true || team.openJoin === 'true')) {
    throw new HttpError(403, 'This team has disabled Open Joining.', 'open_join_disabled');
  }
  const playerNumber = req.player!.playerNumber;
  assertNoOtherTeam(store, kind, playerNumber, team.id);
  if (findMembership(store, kind, team.id, playerNumber)) {
    throw new HttpError(409, 'You are already a member of this team.', 'already_member');
  }
  if (kind === 'GUILD') assertGuildEligible(store, playerNumber, team.guildId);
  const pending = store.findOne<Row>(
    'TEAM_JOIN_REQUESTS',
    (row) => row.teamKind === kind && row.teamId === team.id && row.playerNumber === playerNumber && row.status === 'PENDING',
  );
  if (pending) throw new HttpError(409, 'You already have a pending request for this team.', 'already_requested');
  ensureCapacity(store, kind, team);

  const request = await store.insert('TEAM_JOIN_REQUESTS', {
    id: newId('jr'),
    teamKind: kind,
    teamId: team.id,
    playerNumber,
    gamingName: playerInfo(store, playerNumber).gamingName,
    status: 'PENDING',
    method: 'OPEN',
    createdAt: nowIso(),
    decidedAt: '',
    decidedBy: '',
  });
  await notifyPlayer(store, team.leaderPlayerNumber, {
    type: 'TEAM_JOIN_REQUEST',
    title: 'TEAM JOIN REQUEST',
    body: `${request.gamingName} (${playerNumber}) requested to join ${team.name}.`,
    link: '/dashboard/teams',
  });
  res.status(201).json({ message: `Join request sent to ${team.leaderPlayerNumber}.`, requestId: request.id });
});

teamsRouter.get('/:kind/:teamId', (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  const team = getTeam(store, kind, param(req, 'teamId'));
  const membership = findMembership(store, kind, team.id, req.player!.playerNumber);
  const requests =
    membership?.role === 'LEADER'
      ? pendingRequests(store, kind, team.id).map((request) => ({
          id: request.id,
          playerNumber: request.playerNumber,
          gamingName: playerInfo(store, request.playerNumber).gamingName,
          method: request.method,
          createdAt: request.createdAt,
        }))
      : [];
  res.json({
    team: teamView(store, kind, team, { includeCode: membership?.role === 'LEADER' }),
    myRole: membership?.role || '',
    requests,
  });
});

teamsRouter.patch('/:kind/:teamId', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  const team = getTeam(store, kind, param(req, 'teamId'));
  const membership = findMembership(store, kind, team.id, req.player!.playerNumber);
  if (!membership || membership.role !== 'LEADER') {
    throw new HttpError(403, 'Only the Team Leader can change team settings.', 'not_leader');
  }
  const patch: Row = { updatedAt: nowIso() };
  if (req.body?.name !== undefined) {
    const name = cleanText(req.body.name, 30);
    assert(/^[\p{L}\p{N} ._\-']{2,24}$/u.test(name), 400, 'Team Name must be 2-24 characters.', 'invalid_team_name');
    patch.name = name;
  }
  if (req.body?.codeJoin !== undefined) patch.codeJoin = req.body.codeJoin === true;
  if (req.body?.openJoin !== undefined) patch.openJoin = req.body.openJoin === true;
  await store.update(TEAM_COLLECTION[kind], team.id, patch);
  res.json({ message: 'Team settings updated.', team: teamView(store, kind, team, { includeCode: true }) });
});

teamsRouter.post('/:kind/:teamId/requests/:requestId/:decision', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  const decision = String(param(req, 'decision')).toLowerCase();
  assert(decision === 'accept' || decision === 'reject', 400, 'Unknown decision.', 'bad_decision');
  const team = getTeam(store, kind, param(req, 'teamId'));
  const membership = findMembership(store, kind, team.id, req.player!.playerNumber);
  if (!membership || membership.role !== 'LEADER') {
    throw new HttpError(403, 'Only the Team Leader can respond to join requests.', 'not_leader');
  }
  const request = store.getById<Row>('TEAM_JOIN_REQUESTS', param(req, 'requestId'));
  assert(request && request.teamId === team.id && request.status === 'PENDING', 404, 'Join request not found.', 'not_found');

  if (decision === 'reject') {
    await store.update('TEAM_JOIN_REQUESTS', request.id, {
      status: 'REJECTED',
      decidedAt: nowIso(),
      decidedBy: req.player!.playerNumber,
    });
    await notifyPlayer(store, request.playerNumber, {
      type: 'TEAM_MEMBERSHIP',
      title: 'TEAM REQUEST REJECTED',
      body: `${team.name} rejected your join request.`,
      link: '/dashboard/teams',
    });
    res.json({ message: 'Join request rejected.' });
    return;
  }

  requireSectionOpen(store, kind);
  assertNoOtherTeam(store, kind, request.playerNumber, team.id);
  if (kind === 'GUILD') assertGuildEligible(store, request.playerNumber, team.guildId);
  ensureCapacity(store, kind, team);
  if (findMembership(store, kind, team.id, request.playerNumber)) {
    throw new HttpError(409, 'That player is already a member of this team.', 'already_member');
  }
  await addTeamMember(store, kind, team.id, playerInfo(store, request.playerNumber), 'MEMBER');
  await store.update('TEAM_JOIN_REQUESTS', request.id, {
    status: 'APPROVED',
    decidedAt: nowIso(),
    decidedBy: req.player!.playerNumber,
  });
  await store.update(TEAM_COLLECTION[kind], team.id, { updatedAt: nowIso() });
  await notifyPlayer(store, request.playerNumber, {
    type: 'TEAM_MEMBERSHIP',
    title: 'TEAM REQUEST ACCEPTED',
    body: `You are now a member of ${team.name}.`,
    link: '/dashboard/teams',
  });
  res.json({ message: 'Join request accepted.', team: teamView(store, kind, team, { includeCode: true }) });
});

teamsRouter.post('/:kind/:teamId/kick', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  const team = getTeam(store, kind, param(req, 'teamId'));
  const membership = findMembership(store, kind, team.id, req.player!.playerNumber);
  if (!membership || membership.role !== 'LEADER') {
    throw new HttpError(403, 'Only the Team Leader can remove members.', 'not_leader');
  }
  const targetNumber = cleanText(req.body?.playerNumber, 20);
  assert(targetNumber && targetNumber !== req.player!.playerNumber, 400, 'Choose a member to remove.', 'invalid_member');
  const target = findMembership(store, kind, team.id, targetNumber);
  assert(target, 404, 'That player is not a member of this team.', 'not_member');
  await removeTeamMember(store, target, req.player!.playerNumber);
  await store.update(TEAM_COLLECTION[kind], team.id, { updatedAt: nowIso() });
  await notifyPlayer(store, targetNumber, {
    type: 'TEAM_MEMBERSHIP',
    title: 'REMOVED FROM TEAM',
    body: `You were removed from ${team.name} by the Team Leader.`,
    link: '/dashboard/teams',
  });
  res.json({ message: 'Member removed.', team: teamView(store, kind, team, { includeCode: true }) });
});

teamsRouter.post('/:kind/:teamId/leave', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  const team = getTeam(store, kind, param(req, 'teamId'));
  const playerNumber = req.player!.playerNumber;
  const membership = findMembership(store, kind, team.id, playerNumber);
  assert(membership, 404, 'You are not a member of this team.', 'not_member');

  await removeTeamMember(store, membership, playerNumber);
  const remaining = activeMembers(store, kind, team.id);
  if (remaining.length === 0) {
    await disbandTeam(store, kind, team, playerNumber);
    res.json({ message: `${team.name} was disbanded because it has no members.` });
    return;
  }
  if (membership.role === 'LEADER') {
    const nextLeader = remaining.sort((a, b) => String(a.joinedAt).localeCompare(String(b.joinedAt)))[0];
    await store.update('TEAM_MEMBERS', nextLeader.id, { role: 'LEADER' });
    await store.update(TEAM_COLLECTION[kind], team.id, {
      leaderPlayerNumber: nextLeader.playerNumber,
      updatedAt: nowIso(),
    });
    await notifyPlayer(store, nextLeader.playerNumber, {
      type: 'TEAM_MEMBERSHIP',
      title: 'YOU ARE NOW TEAM LEADER',
      body: `You became the Team Leader of ${team.name}.`,
      link: '/dashboard/teams',
    });
  }
  await store.update(TEAM_COLLECTION[kind], team.id, { updatedAt: nowIso() });
  res.json({ message: `You left ${team.name}.` });
});

teamsRouter.post('/:kind/:teamId/disband', async (req, res) => {
  const store = req.store;
  const kind = parseKind(param(req, 'kind'));
  const team = getTeam(store, kind, param(req, 'teamId'));
  const membership = findMembership(store, kind, team.id, req.player!.playerNumber);
  if (!membership || membership.role !== 'LEADER') {
    throw new HttpError(403, 'Only the Team Leader can disband the team.', 'not_leader');
  }
  await disbandTeam(store, kind, team, req.player!.playerNumber);
  res.json({ message: `${team.name} was disbanded.` });
});

/** Guild membership view for the player: my guild + verified members (public identity only). */
teamsRouter.get('/guild/membership', (req, res) => {
  const store = req.store;
  const membership = store.findOne<Row>(
    'GUILD_MEMBERS',
    (row) => row.playerNumber === req.player!.playerNumber && row.status !== 'REMOVED',
  );
  if (!membership) {
    res.json({ membership: null, guild: null, members: [] });
    return;
  }
  const guild = store.getById<Row>('GUILDS', membership.guildId);
  const members = store
    .find<Row>('GUILD_MEMBERS', (row) => row.guildId === membership.guildId && row.status !== 'REMOVED')
    .map((row) => ({
      ...playerInfo(store, row.playerNumber),
      role: row.role,
      verificationStatus: row.status,
    }));
  res.json({
    membership: { guildId: membership.guildId, role: membership.role, status: membership.status },
    guild: guild ? { id: guild.id, name: guild.name, tag: guild.tag || '', description: guild.description || '' } : null,
    members,
  });
});

export { _unused, verifiedGuildMembership };
