import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, errMsg, fmtDateTime, REGIONS, relTime, SECTIONS, SECTION_TITLES, type Section } from '../lib/api';
import {
  Button,
  Card,
  Empty,
  Field,
  Input,
  Notice,
  Select,
  Spinner,
  StatTile,
  Tabs,
  TextArea,
  cx,
  toast,
  useAsync,
} from '../components/ui';
import {
  Countdown,
  EventCard,
  ListResults,
  PageHead,
  PostFeed,
  TeamCard,
  type PostView,
  type SectionList,
  type TeamView,
} from '../components/shared';
import { Icon, InstallButton, usePlayerSession, useSettings } from '../layouts';

/* ------------------------------- helpers ------------------------------- */

type SectionStat = {
  section: Section;
  status: string;
  statusLabel: string;
  detail?: string;
  isOpen: boolean;
  opensAt?: string;
  closesAt?: string;
  nextChangeAt?: string;
  listVisible: boolean;
  joinedPlayers?: number;
  totalTeams?: number;
  filledTeams?: number;
};

type TeamKind = 'DUO' | 'SQUAD' | 'GUILD';

const TEAM_TYPE_LABEL: Record<TeamKind, string> = { DUO: 'Duo Team', SQUAD: 'Squad Team', GUILD: 'Guild Team' };

function CenterSpinner({ label }: { label?: string }) {
  return (
    <div className="flex justify-center py-12">
      <Spinner label={label || 'Loading…'} />
    </div>
  );
}

function ErrorNotice({ message }: { message: string }) {
  return <Notice kind="err">{message}</Notice>;
}

function StatusPill({ open, label }: { open: boolean; label: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide',
        open ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' : 'border-rose-500/40 bg-rose-500/10 text-rose-300',
      )}
    >
      <span className={cx('h-1.5 w-1.5 rounded-full', open ? 'bg-emerald-400' : 'bg-rose-400')} />
      {label}
    </span>
  );
}

function SectionCard({ stat }: { stat: SectionStat }) {
  return (
    <Card className="flex flex-col gap-2 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-extrabold tracking-tight">{SECTION_TITLES[stat.section] || stat.section}</div>
        <StatusPill open={stat.isOpen} label={stat.statusLabel} />
      </div>
      {stat.detail ? <p className="text-xs leading-relaxed text-mute">{stat.detail}</p> : null}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-mute">
        <span>
          {stat.section === 'SOLO'
            ? `${stat.joinedPlayers ?? 0} joined`
            : `${stat.totalTeams ?? 0} teams · ${stat.filledTeams ?? 0} full`}
        </span>
        {stat.nextChangeAt ? (
          <span className="text-violet-200">
            <Countdown to={stat.nextChangeAt} prefix={stat.isOpen ? 'Closes in ' : 'Opens in '} />
          </span>
        ) : null}
      </div>
    </Card>
  );
}

/* -------------------------------- HOME -------------------------------- */

export function PlayerHome() {
  const { player } = usePlayerSession();
  const { data, error, loading, reload } = useAsync<any>(() => api('/api/player/dashboard'), []);

  if (loading && !data) return <CenterSpinner label="Loading your dashboard…" />;
  if (!data) return <ErrorNotice message={error || 'Unable to load your dashboard.'} />;

  const profile = data.profile || {};
  const stats: SectionStat[] = data.sectionStats || [];
  const reg = data.registrationStatus || {};
  const soloJoined = !!reg.soloJoined;
  const myTeams: Array<{ kind: string; team: TeamView | null; role: string }> = reg.teams || [];
  const activeTeam = myTeams.find((t) => t.team);
  const upcoming: any[] = data.upcomingEvents || [];
  const posts: PostView[] = data.latestPosts || [];
  const notifications: any[] = data.notifications || [];
  const achievements: any[] = data.achievements || [];
  const registrations = data.unreadNotifications ?? 0;
  const initials = String(profile.gamingName || player.gamingName || 'P').trim().slice(0, 2).toUpperCase();

  return (
    <div className="space-y-6">
      <PageHead
        title={`Welcome, ${profile.gamingName || player.gamingName}`}
        sub="Your home base for registrations, events and tournament updates."
        right={<InstallButton />}
      />

      <Card className="relative overflow-hidden p-5">
        <div className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-royal/30 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-4">
          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-royal to-royal2 text-xl font-black text-white ring-2 ring-gold/40">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-xl font-black">{profile.gamingName || player.gamingName}</h2>
              <span className="rounded-full border border-gold/40 bg-gold/10 px-2.5 py-0.5 font-mono text-xs font-bold text-gold">
                {profile.playerNumber || player.playerNumber}
              </span>
              <StatusPill open={String(profile.status || 'ACTIVE') === 'ACTIVE'} label={String(profile.status || 'ACTIVE')} />
            </div>
            <p className="mt-1 text-xs text-mute">
              {data.email || player.email} · {profile.region || player.region}
              {profile.registrationDate ? ` · Joined ${fmtDateTime(profile.registrationDate)}` : ''}
            </p>
          </div>
        </div>
        <div className="relative mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Player Number" value={<span className="font-mono text-gold">{profile.playerNumber || player.playerNumber}</span>} icon={<Icon name="solo" className="h-5 w-5" />} />
          <StatTile
            label="Solo Registration"
            value={soloJoined ? 'Joined' : 'Not joined'}
            sub={soloJoined && reg.soloJoinedAt ? `Since ${fmtDateTime(reg.soloJoinedAt)}` : 'Join from the Solo page'}
            accent={soloJoined ? 'green' : 'royal'}
            icon={<Icon name="solo" className="h-5 w-5" />}
          />
          <StatTile
            label="Current Team"
            value={activeTeam ? activeTeam.team?.name || 'Active' : 'None'}
            sub={activeTeam ? `${activeTeam.kind} · ${activeTeam.role || 'MEMBER'}` : 'Create or join a team'}
            accent={activeTeam ? 'gold' : 'royal'}
            icon={<Icon name="duo" className="h-5 w-5" />}
          />
          <StatTile
            label="Unread Notifications"
            value={registrations}
            sub="Team, event and registration alerts"
            accent="sky"
            icon={<Icon name="bell" className="h-5 w-5" />}
          />
        </div>
      </Card>

      <section>
        <div className="mb-3 flex items-end justify-between gap-2">
          <h3 className="text-lg font-extrabold tracking-tight">Registration Status</h3>
          <span className="text-[11px] text-mute">Schedules are validated on the server</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat) => (
            <SectionCard key={stat.section} stat={stat} />
          ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between gap-2">
          <h3 className="text-lg font-extrabold tracking-tight">Upcoming Events</h3>
          <span className="text-[11px] font-semibold text-violet-300">
            <a href="#/dashboard/events" className="hover:text-violet-200">All events →</a>
          </span>
        </div>
        {upcoming.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {upcoming.map((event) => (
              <EventCard key={event.id} event={event} to="/dashboard/events" />
            ))}
          </div>
        ) : (
          <Card>
            <Empty title="No upcoming events" sub="New tournaments will be announced here soon." icon={<Icon name="events" className="h-8 w-8 text-mute" />} />
          </Card>
        )}
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between gap-2">
          <h3 className="text-lg font-extrabold tracking-tight">Latest Event Posts</h3>
          <span className="text-[11px] text-mute">Announcements, videos and results</span>
        </div>
        <PostFeed posts={posts} commentsBase="/player/posts" currentPlayerNumber={profile.playerNumber || player.playerNumber} canInteract emptyLabel="Announcements, videos and results will appear here." />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold">Latest Notifications</h3>
            <a href="#/dashboard/notifications" className="text-[11px] font-semibold text-violet-300 hover:text-violet-200">
              View all →
            </a>
          </div>
          {notifications.length ? (
            <div className="space-y-2">
              {notifications.map((n) => (
                <div key={n.id} className={cx('rounded-xl border px-3 py-2.5', n.read ? 'border-line bg-panel2/60' : 'border-royal2/50 bg-royal/10')}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{n.title || 'Notification'}</span>
                    <span className="shrink-0 text-[10px] text-mute">{relTime(n.createdAt)}</span>
                  </div>
                  {n.body || n.message ? <p className="mt-1 text-xs text-mute">{n.body || n.message}</p> : null}
                </div>
              ))}
            </div>
          ) : (
            <Empty title="No notifications yet" sub="Registration and team updates will show up here." icon={<Icon name="bell" className="h-7 w-7 text-mute" />} />
          )}
        </Card>

        <Card className="p-4">
          <h3 className="mb-3 text-base font-extrabold">Achievements</h3>
          <div className="flex flex-wrap gap-2">
            {achievements.map((a) => (
              <span
                key={a.id}
                className={cx(
                  'rounded-full border px-3 py-1 text-[11px] font-semibold',
                  a.unlocked ? 'border-gold/40 bg-gold/10 text-gold' : 'border-line bg-panel2 text-mute opacity-60',
                )}
                title={a.description || a.label}
              >
                {a.unlocked ? '★ ' : '☆ '}
                {a.label || a.title || a.id}
              </span>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <a href="#/dashboard/solo" className="rounded-xl border border-line bg-panel2 px-3 py-2.5 text-xs font-semibold hover:border-gold/40">
              Solo Player List
            </a>
            <a href="#/dashboard/duo" className="rounded-xl border border-line bg-panel2 px-3 py-2.5 text-xs font-semibold hover:border-gold/40">
              Duo Teams
            </a>
            <a href="#/dashboard/squad" className="rounded-xl border border-line bg-panel2 px-3 py-2.5 text-xs font-semibold hover:border-gold/40">
              Squad Teams
            </a>
            <a href="#/dashboard/guild" className="rounded-xl border border-line bg-panel2 px-3 py-2.5 text-xs font-semibold hover:border-gold/40">
              Guild
            </a>
          </div>
          <div className="mt-3">
            <Button variant="ghost" size="sm" onClick={reload}>
              Refresh dashboard
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------- EVENTS ------------------------------- */

export function PlayerEventsPage() {
  const [filter, setFilter] = useState('ALL');
  const { data, error, loading, reload } = useAsync<any>(() => api('/api/player/events'), []);
  const [busy, setBusy] = useState('');

  const events: any[] = data?.events || [];
  const shown = events.filter((event) => {
    if (filter === 'JOINED') return event.joined;
    if (filter === 'UPCOMING') return Date.parse(String(event.endAt || event.startAt)) >= Date.now();
    return true;
  });

  async function act(id: string, join: boolean) {
    if (busy) return;
    setBusy(id);
    try {
      const res = await api(`/api/player/events/${id}/${join ? 'join' : 'leave'}`, { method: 'POST' });
      toast(res?.message || (join ? 'You joined this event.' : 'You left this event.'));
      reload();
    } catch (e) {
      toast(errMsg(e), 'err');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="space-y-5">
      <PageHead title="Events" sub="Browse tournaments and register to play." />
      <Tabs
        tabs={[
          { key: 'ALL', label: 'All Events', badge: events.length },
          { key: 'UPCOMING', label: 'Upcoming' },
          { key: 'JOINED', label: 'Joined', badge: events.filter((e) => e.joined).length },
        ]}
        active={filter}
        onChange={setFilter}
      />
      {loading && !data ? (
        <CenterSpinner />
      ) : error && !data ? (
        <ErrorNotice message={error} />
      ) : !shown.length ? (
        <Card>
          <Empty title="No events found" sub="Try a different filter or check back soon." icon={<Icon name="events" className="h-8 w-8 text-mute" />} />
        </Card>
      ) : (
        <div className="space-y-4">
          {shown.map((event) => {
            const max = Number(event.maxParticipants || 0);
            const count = Number(event.participantCount || 0);
            return (
              <Card key={event.id} className="overflow-hidden p-0">
                <div className="grid gap-0 md:grid-cols-[280px_1fr]">
                  <div className="relative aspect-video w-full bg-panel2 md:aspect-auto">
                    {event.bannerUrl ? (
                      <img src={event.bannerUrl} alt={event.title} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="grid h-full w-full place-items-center text-2xl font-black tracking-tighter text-white/10">YT EVENT</div>
                    )}
                  </div>
                  <div className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill open={['UPCOMING', 'REGISTRATION_OPEN', 'LIVE'].includes(String(event.status))} label={event.statusLabel || event.status} />
                      {event.mode ? <span className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-mute">{event.mode}</span> : null}
                      {event.category ? <span className="rounded-full bg-royal/25 px-2.5 py-1 text-[11px] font-semibold text-violet-200">{event.category}</span> : null}
                      {event.joined ? <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">REGISTERED</span> : null}
                    </div>
                    <h3 className="text-lg font-extrabold">{event.title}</h3>
                    {event.description ? <p className="line-clamp-3 text-sm text-white/80">{event.description}</p> : null}
                    <div className="grid gap-1 text-xs text-mute sm:grid-cols-2">
                      <span>Start: {fmtDateTime(event.startAt)}</span>
                      <span>End: {fmtDateTime(event.endAt)}</span>
                      {event.prize ? <span>Prize: {event.prize}</span> : null}
                      <span>
                        Players: {count}
                        {max > 0 ? ` / ${max}` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {event.joined ? (
                        <Button size="sm" variant="outline" loading={busy === event.id} onClick={() => act(event.id, false)}>
                          Leave Event
                        </Button>
                      ) : (
                        <Button size="sm" variant="gold" loading={busy === event.id} onClick={() => act(event.id, true)}>
                          Join Event
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* -------------------------------- SOLO -------------------------------- */

export function PlayerSoloPage() {
  const dashQ = useAsync<any>(() => api('/api/player/dashboard'), []);
  const listQ = useAsync<{ listed: SectionList | null; hidden: string }>(async () => {
    try {
      const listed = await api<SectionList>('/api/player/lists/SOLO');
      return { listed, hidden: '' };
    } catch (e) {
      return { listed: null, hidden: errMsg(e) };
    }
  }, []);
  const [busy, setBusy] = useState(false);

  const stat: SectionStat | undefined = (dashQ.data?.sectionStats || []).find((s: SectionStat) => s.section === 'SOLO');
  const joined = !!dashQ.data?.registrationStatus?.soloJoined;
  const joinedAt = dashQ.data?.registrationStatus?.soloJoinedAt || '';

  async function act(join: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api(`/api/player/solo/${join ? 'join' : 'leave'}`, { method: 'POST' });
      toast(res?.message || (join ? 'You joined the Solo Player List.' : 'You left the Solo Player List.'));
      dashQ.reload();
      listQ.reload();
    } catch (e) {
      toast(errMsg(e), 'err');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHead title="Solo Player" sub="Join the independent Solo Player List for the current Solo tournament." />

      {dashQ.loading && !dashQ.data ? (
        <CenterSpinner />
      ) : dashQ.error && !dashQ.data ? (
        <ErrorNotice message={dashQ.error} />
      ) : (
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-extrabold">Solo Registration</h3>
                <StatusPill open={!!stat?.isOpen} label={stat?.statusLabel || '—'} />
                {joined ? <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">JOINED</span> : null}
              </div>
              {stat?.detail ? <p className="mt-2 text-sm text-mute">{stat.detail}</p> : null}
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-mute">
                <span>{stat?.joinedPlayers ?? 0} players joined</span>
                {joined && joinedAt ? <span>Joined {fmtDateTime(joinedAt)}</span> : null}
                {stat?.nextChangeAt ? (
                  <span className="text-violet-200">
                    <Countdown to={stat.nextChangeAt} prefix={stat.isOpen ? 'Closes in ' : 'Opens in '} />
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {joined ? (
                <Button variant="outline" loading={busy} onClick={() => act(false)}>
                  Leave Solo
                </Button>
              ) : (
                <Button variant="gold" loading={busy} disabled={!stat?.isOpen} onClick={() => act(true)}>
                  Join Solo
                </Button>
              )}
            </div>
          </div>
          {!stat?.isOpen ? (
            <div className="mt-4">
              <Notice kind="warn">Solo registration is currently {stat?.statusLabel || 'closed'}. The server validates the schedule on every join request.</Notice>
            </div>
          ) : null}
        </Card>
      )}

      <Card className="p-4">
        <h3 className="mb-3 text-base font-extrabold">Solo Player List</h3>
        {listQ.loading && !listQ.data ? (
          <CenterSpinner />
        ) : listQ.data?.hidden ? (
          <Notice kind="warn">{listQ.data.hidden}</Notice>
        ) : (
          <ListResults section="SOLO" listed={listQ.data?.listed || null} />
        )}
      </Card>
    </div>
  );
}

/* -------------------------------- TEAMS -------------------------------- */

export function PlayerTeamPage({ kind: kindProp }: { kind?: TeamKind }) {
  const params = useParams();
  const raw = kindProp || String(params.kind || 'duo').toUpperCase();
  const kind = (['DUO', 'SQUAD', 'GUILD'].includes(raw) ? raw : 'DUO') as TeamKind;
  const typeLabel = TEAM_TYPE_LABEL[kind];

  const overviewQ = useAsync<any>(() => api('/api/teams'), [kind]);
  const entry = (overviewQ.data?.overview || []).find((o: any) => o.kind === kind);
  const state = entry?.state || {};
  const myTeamId: string = entry?.team?.id || '';
  const openNow = !!state.isOpen && !myTeamId;

  const detailQ = useAsync<any>(() => (myTeamId ? api(`/api/teams/${kind}/${myTeamId}`) : Promise.resolve(null)), [kind, myTeamId]);
  const openQ = useAsync<any>(() => (openNow ? api(`/api/teams/${kind}/open`) : Promise.resolve(null)), [kind, openNow]);
  const guildQ = useAsync<any>(() => (kind === 'GUILD' ? api('/api/teams/guild/membership') : Promise.resolve(null)), [kind]);

  const [busy, setBusy] = useState('');
  const [teamName, setTeamName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [rename, setRename] = useState('');

  function reloadAll() {
    overviewQ.reload();
    detailQ.reload();
    openQ.reload();
    guildQ.reload();
  }

  async function run(key: string, fn: () => Promise<any>, okMsg: string, after?: () => void) {
    if (busy) return;
    setBusy(key);
    try {
      const res = await fn();
      toast(res?.message || okMsg);
      after?.();
      reloadAll();
    } catch (e) {
      toast(errMsg(e), 'err');
    } finally {
      setBusy('');
    }
  }

  const detail = detailQ.data;
  const team: TeamView | null = detail?.team || entry?.team || null;
  const myRole: string = detail?.myRole || entry?.role || '';
  const requests: any[] = detail?.requests || [];
  const myRequests: any[] = entry?.myRequests || [];
  const isLeader = !!team && myRole === 'LEADER';
  const guildInfo = guildQ.data;
  const guildBlocked = kind === 'GUILD' && !!guildInfo && (!guildInfo.membership || guildInfo.membership.status !== 'VERIFIED');
  const openTeams: TeamView[] = openQ.data?.teams || openQ.data?.items || [];

  return (
    <div className="space-y-5">
      <PageHead
        title={`${typeLabel}s`}
        sub={
          kind === 'DUO'
            ? 'Create or join a Duo team of exactly 2 players.'
            : kind === 'SQUAD'
              ? 'Create or join a Squad team of exactly 4 players.'
              : 'Guild Duo (2 players) and Guild Squad (4 players) teams for verified guild members.'
        }
      />

      {overviewQ.loading && !overviewQ.data ? (
        <CenterSpinner />
      ) : overviewQ.error && !overviewQ.data ? (
        <ErrorNotice message={overviewQ.error} />
      ) : (
        <>
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill open={!!state.isOpen} label={state.statusLabel || '—'} />
                {state.nextChangeAt ? (
                  <span className="text-xs text-violet-200">
                    <Countdown to={state.nextChangeAt} prefix={state.isOpen ? 'Closes in ' : 'Opens in '} />
                  </span>
                ) : null}
              </div>
              {state.detail ? <p className="mt-1.5 text-xs text-mute">{state.detail}</p> : null}
            </div>
            <Button variant="ghost" size="sm" onClick={reloadAll}>
              Refresh
            </Button>
          </Card>

          {guildBlocked ? (
            <Notice kind="warn">
              {guildInfo?.membership
                ? `Your guild membership is ${guildInfo.membership.status}. Only verified members of the same registered Guild can join Guild Teams.`
                : 'Only verified members of a registered Guild can create or join Guild Teams. Ask the Master Admin to add you to your Guild first.'}
            </Notice>
          ) : null}

          {team ? (
            <>
              {detailQ.loading && !detail ? <CenterSpinner label="Loading your team…" /> : null}
              <TeamCard
                team={team}
                showCode={isLeader}
                highlight
                footer={
                  <div className="space-y-3">
                    {isLeader ? (
                      <>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant={team.codeJoin !== false ? 'primary' : 'outline'}
                            loading={busy === 'codeJoin'}
                            onClick={() =>
                              run(
                                'codeJoin',
                                () => api(`/api/teams/${kind}/${team.id}`, { method: 'PATCH', body: { codeJoin: team.codeJoin === false } }),
                                'Team settings updated.',
                              )
                            }
                          >
                            Team Code Join: {team.codeJoin !== false ? 'ON' : 'OFF'}
                          </Button>
                          <Button
                            size="sm"
                            variant={team.openJoin ? 'primary' : 'outline'}
                            loading={busy === 'openJoin'}
                            onClick={() =>
                              run(
                                'openJoin',
                                () => api(`/api/teams/${kind}/${team.id}`, { method: 'PATCH', body: { openJoin: !team.openJoin } }),
                                'Team settings updated.',
                              )
                            }
                          >
                            Open Join: {team.openJoin ? 'ON' : 'OFF'}
                          </Button>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            value={rename || team.name}
                            onChange={(e) => setRename(e.target.value)}
                            maxLength={24}
                            placeholder="Team name"
                            className="max-w-[220px]"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busy === 'rename'}
                            onClick={() => {
                              if (!window.confirm('Rename this team?')) return;
                              run('rename', () => api(`/api/teams/${kind}/${team.id}`, { method: 'PATCH', body: { name: rename || team.name } }), 'Team name updated.');
                            }}
                          >
                            Save Name
                          </Button>
                        </div>
                      </>
                    ) : null}

                    <div className="flex flex-wrap gap-2">
                      {isLeader ? (
                        <Button
                          size="sm"
                          variant="danger"
                          loading={busy === 'disband'}
                          onClick={() => {
                            if (!window.confirm('Disband this team? All members will be removed.')) return;
                            run('disband', () => api(`/api/teams/${kind}/${team.id}/disband`, { method: 'POST' }), 'Team disbanded.');
                          }}
                        >
                          Disband Team
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busy === 'leave'}
                          onClick={() => {
                            if (!window.confirm('Leave this team?')) return;
                            run('leave', () => api(`/api/teams/${kind}/${team.id}/leave`, { method: 'POST' }), 'You left the team.');
                          }}
                        >
                          Leave Team
                        </Button>
                      )}
                    </div>
                  </div>
                }
              />

              {isLeader ? (
                <Card className="p-4">
                  <h3 className="mb-3 text-base font-extrabold">Join Requests</h3>
                  {requests.length ? (
                    <div className="space-y-2">
                      {requests.map((r) => (
                        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel2 px-3 py-2.5">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold">{r.gamingName}</div>
                            <div className="text-[11px] text-mute">
                              {r.playerNumber} · {r.method === 'OPEN' ? 'Open Join' : 'Team Code'} · {relTime(r.createdAt)}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="gold"
                              loading={busy === `req${r.id}`}
                              onClick={() => run(`req${r.id}`, () => api(`/api/teams/${kind}/${team.id}/requests/${r.id}/accept`, { method: 'POST' }), 'Request accepted.')}
                            >
                              Accept
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              loading={busy === `req${r.id}`}
                              onClick={() => run(`req${r.id}`, () => api(`/api/teams/${kind}/${team.id}/requests/${r.id}/reject`, { method: 'POST' }), 'Request rejected.')}
                            >
                              Reject
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-mute">No pending join requests right now.</p>
                  )}

                  {(team.members || []).filter((m) => m.playerNumber !== team.leaderPlayerNumber && m.role !== 'LEADER').length ? (
                    <>
                      <h3 className="mb-2 mt-5 text-base font-extrabold">Manage Members</h3>
                      <div className="space-y-2">
                        {(team.members || [])
                          .filter((m) => m.playerNumber !== team.leaderPlayerNumber && m.role !== 'LEADER')
                          .map((m) => (
                            <div key={m.playerNumber} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-panel2 px-3 py-2 text-sm">
                              <span className="min-w-0 truncate">
                                <span className="font-semibold">{m.gamingName}</span> <span className="text-[11px] text-mute">{m.playerNumber}</span>
                              </span>
                              <Button
                                size="sm"
                                variant="danger"
                                loading={busy === `kick${m.playerNumber}`}
                                onClick={() => {
                                  if (!window.confirm(`Remove ${m.gamingName} from the team?`)) return;
                                  run(`kick${m.playerNumber}`, () => api(`/api/teams/${kind}/${team.id}/kick`, { method: 'POST', body: { playerNumber: m.playerNumber } }), 'Member removed.');
                                }}
                              >
                                Remove
                              </Button>
                            </div>
                          ))}
                      </div>
                    </>
                  ) : null}
                </Card>
              ) : null}
            </>
          ) : (
            <>
              {myRequests.length ? (
                <Notice kind="info">
                  Pending join requests:{' '}
                  {myRequests.map((r) => `${r.teamName} (${r.method === 'OPEN' ? 'Open Join' : 'Team Code'})`).join(', ')}
                </Notice>
              ) : null}

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="p-4">
                  <h3 className="mb-1 text-base font-extrabold">Create {typeLabel}</h3>
                  <p className="mb-3 text-xs text-mute">
                    You automatically become the Team Leader and receive a unique Team Code. Fill {kind === 'DUO' ? '2' : '4'} positions to reach FULL.
                  </p>
                  <div className="space-y-3">
                    <Field label="Team Name" hint="2-24 characters.">
                      <Input value={teamName} onChange={(e) => setTeamName(e.target.value)} maxLength={24} placeholder="e.g. Team Alpha" />
                    </Field>
                    <Button
                      variant="gold"
                      loading={busy === 'create'}
                      disabled={!state.isOpen || teamName.trim().length < 2}
                      onClick={() =>
                        run(
                          'create',
                          () => api(`/api/teams/${kind}/create`, { method: 'POST', body: { name: teamName.trim() } }),
                          `${typeLabel} created.`,
                          () => setTeamName(''),
                        )
                      }
                    >
                      Create Team
                    </Button>
                    {!state.isOpen ? <p className="text-[11px] text-mute">Team creation is available while {SECTION_TITLES[kind]} registration is open.</p> : null}
                  </div>
                </Card>

                <Card className="p-4">
                  <h3 className="mb-1 text-base font-extrabold">Join with Team Code</h3>
                  <p className="mb-3 text-xs text-mute">Enter the Team Code shared by the Team Leader. Depending on the leader's settings your request is sent for approval.</p>
                  <div className="space-y-3">
                    <Field label="Team Code">
                      <Input
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        placeholder="e.g. AB12CD"
                        className="font-mono tracking-widest"
                        maxLength={16}
                      />
                    </Field>
                    <Button
                      variant="primary"
                      loading={busy === 'code'}
                      disabled={!state.isOpen || joinCode.trim().length < 3}
                      onClick={() =>
                        run(
                          'code',
                          () => api(`/api/teams/${kind}/join-code`, { method: 'POST', body: { code: joinCode.trim() } }),
                          'Join request sent.',
                          () => setJoinCode(''),
                        )
                      }
                    >
                      Join by Code
                    </Button>
                  </div>
                </Card>
              </div>

              <Card className="p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold">Open Teams</h3>
                    <p className="text-xs text-mute">Teams whose leader enabled Open Joining. No Team Code needed.</p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => openQ.reload()}>
                    Refresh list
                  </Button>
                </div>
                {!state.isOpen ? (
                  <Notice kind="warn">The team list is available while {SECTION_TITLES[kind]} registration is open.</Notice>
                ) : openQ.loading && !openQ.data ? (
                  <CenterSpinner />
                ) : openQ.error ? (
                  <Notice kind="warn">{openQ.error}</Notice>
                ) : !openTeams.length ? (
                  <Empty title="No open teams right now" sub="Ask a Team Leader to enable Open Joining, or create your own team." icon={<Icon name="duo" className="h-8 w-8 text-mute" />} />
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {openTeams.map((t) => (
                      <TeamCard
                        key={t.id}
                        team={t}
                        footer={
                          <Button
                            size="sm"
                            variant="gold"
                            loading={busy === `open${t.id}`}
                            disabled={t.status === 'FULL'}
                            onClick={() => run(`open${t.id}`, () => api(`/api/teams/${kind}/${t.id}/join-open`, { method: 'POST' }), 'Join request sent.')}
                          >
                            {t.status === 'FULL' ? 'Team is FULL' : 'Request to Join'}
                          </Button>
                        }
                      />
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}

/* -------------------------------- GUILD -------------------------------- */

export function PlayerGuildPage() {
  const guildQ = useAsync<any>(() => api('/api/teams/guild/membership'), []);
  const data = guildQ.data;

  return (
    <div className="space-y-5">
      <PageHead title="Guild" sub="Your guild membership, guild members and Guild Duo / Guild Squad teams." />

      {guildQ.loading && !data ? (
        <CenterSpinner />
      ) : guildQ.error && !data ? (
        <ErrorNotice message={guildQ.error} />
      ) : !data?.membership ? (
        <Notice kind="info">
          You are not a member of a registered Guild yet. Ask the Master Admin (Gaming HIRU) to assign you to a Guild. Only verified members of the same Guild can join Guild Duo or Guild Squad teams.
        </Notice>
      ) : (
        <Card className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-lg font-extrabold">
                {data.guild?.name || 'Guild'}
                {data.guild?.tag ? <span className="ml-2 rounded bg-royal/25 px-1.5 py-0.5 text-[10px] font-bold text-violet-200">[{data.guild.tag}]</span> : null}
              </h3>
              <p className="mt-1 text-xs text-mute">
                Your role: {data.membership.role || 'MEMBER'} · Membership: {data.membership.status}
              </p>
              {data.guild?.description ? <p className="mt-2 text-sm text-white/80">{data.guild.description}</p> : null}
            </div>
            <StatusPill open={data.membership.status === 'VERIFIED'} label={data.membership.status} />
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {(data.members || []).map((m: any) => (
              <div key={m.playerNumber} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-panel2 px-3 py-2 text-sm">
                <span className="min-w-0 truncate font-semibold">{m.gamingName}</span>
                <span className="shrink-0 text-[11px] text-mute">
                  {m.playerNumber} · {m.role}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <PlayerTeamPage kind="GUILD" />
    </div>
  );
}

/* -------------------------------- LISTS -------------------------------- */

export function PlayerListsPage() {
  const [active, setActive] = useState<Section>('SOLO');
  const sectionsQ = useAsync<any>(() => api('/api/player/sections'), []);
  const listQ = useAsync<{ listed: SectionList | null; hidden: string }>(async () => {
    try {
      const listed = await api<SectionList>(`/api/player/lists/${active}`);
      return { listed, hidden: '' };
    } catch (e) {
      return { listed: null, hidden: errMsg(e) };
    }
  }, [active]);

  const stat: SectionStat | undefined = (sectionsQ.data?.stats || []).find((s: SectionStat) => s.section === active);
  const tabs = SECTIONS.map((s) => ({ key: s, label: SECTION_TITLES[s] || s }));

  return (
    <div className="space-y-5">
      <PageHead title="Player Lists" sub="Public lists show only Player Number and Gaming Name." />
      <Tabs tabs={tabs} active={active} onChange={(key) => setActive(key as Section)} />
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold">{SECTION_TITLES[active] || active} List</h3>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <StatusPill open={!!stat?.isOpen} label={stat?.statusLabel || '—'} />
            <span
              className={cx(
                'rounded-full border px-2.5 py-1 font-semibold',
                stat?.listVisible ? 'border-sky-500/40 bg-sky-500/10 text-sky-200' : 'border-line bg-panel2 text-mute',
              )}
            >
              List {stat?.listVisible ? 'Visible' : 'Hidden'}
            </span>
          </div>
        </div>
        {listQ.loading && !listQ.data ? (
          <CenterSpinner />
        ) : listQ.data?.hidden ? (
          <Notice kind="warn">{listQ.data.hidden}</Notice>
        ) : (
          <ListResults section={active} listed={listQ.data?.listed || null} />
        )}
      </Card>
    </div>
  );
}

/* ---------------------------- NOTIFICATIONS ---------------------------- */

export function PlayerNotificationsPage() {
  const { setUnread } = usePlayerSession();
  const { data, error, loading, reload } = useAsync<any>(() => api('/api/player/notifications'), []);
  const [busy, setBusy] = useState('');

  const notifications: any[] = data?.notifications || [];
  const unreadCount = Number(data?.unreadCount || 0);

  useEffect(() => {
    if (data) setUnread(Number(data.unreadCount || 0));
  }, [data, setUnread]);

  async function markRead(id: string) {
    if (busy) return;
    setBusy(id);
    try {
      await api(`/api/player/notifications/${id}/read`, { method: 'POST' });
      reload();
    } catch (e) {
      toast(errMsg(e), 'err');
    } finally {
      setBusy('');
    }
  }

  async function readAll() {
    if (busy) return;
    setBusy('all');
    try {
      await api('/api/player/notifications/read-all', { method: 'POST' });
      toast('All notifications marked as read.');
      reload();
    } catch (e) {
      toast(errMsg(e), 'err');
    } finally {
      setBusy('');
    }
  }

  async function enablePush() {
    if (!('Notification' in window)) {
      toast('Browser notifications are not supported on this device.', 'err');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        toast('Notification permission was not granted.', 'err');
        return;
      }
      const body = { body: 'Browser notifications are enabled for YT EVENT on this device.', icon: '/icons/icon-192.png' };
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.ready : null;
      if (reg) await reg.showNotification('YT EVENT', body);
      else new Notification('YT EVENT', body);
      toast('Browser notifications enabled.');
    } catch (e) {
      toast(errMsg(e), 'err');
    }
  }

  return (
    <div className="space-y-5">
      <PageHead
        title="Notifications"
        sub="Registration, team, event and admin announcements."
        right={
          <>
            <Button variant="outline" size="sm" onClick={enablePush}>
              Enable browser notifications
            </Button>
            <Button variant="ghost" size="sm" loading={busy === 'all'} disabled={!unreadCount} onClick={readAll}>
              Mark all read
            </Button>
          </>
        }
      />

      {loading && !data ? (
        <CenterSpinner />
      ) : error && !data ? (
        <ErrorNotice message={error} />
      ) : !notifications.length ? (
        <Card>
          <Empty title="No notifications yet" sub="You will be notified about registration schedules, team requests and event reminders." icon={<Icon name="bell" className="h-8 w-8 text-mute" />} />
        </Card>
      ) : (
        <div className="space-y-2">
          {notifications.map((n) => (
            <Card key={n.id} className={cx('p-4', !n.read && 'border-royal2/50')}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {!n.read ? <span className="h-2 w-2 rounded-full bg-gold" /> : null}
                    <h3 className="text-sm font-extrabold">{n.title || 'Notification'}</h3>
                    {n.type ? <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-mute">{n.type}</span> : null}
                  </div>
                  {n.body || n.message ? <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-white/80">{n.body || n.message}</p> : null}
                  <div className="mt-1 text-[10px] text-mute">{fmtDateTime(n.createdAt)} · {relTime(n.createdAt)}</div>
                </div>
                {!n.read ? (
                  <Button size="sm" variant="ghost" loading={busy === n.id} onClick={() => markRead(n.id)}>
                    Mark read
                  </Button>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* -------------------------------- ACCOUNT -------------------------------- */

export function PlayerAccountPage() {
  const navigate = useNavigate();
  const { reload: reloadSession } = usePlayerSession();
  const { data, error, loading, reload } = useAsync<any>(() => api('/api/player/account'), []);
  const [gamingName, setGamingName] = useState('');
  const [region, setRegion] = useState('');
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (data?.profile) {
      setGamingName((prev) => prev || data.profile.gamingName || '');
      setRegion((prev) => prev || data.profile.region || '');
    }
  }, [data]);

  async function saveProfile() {
    if (busy) return;
    setBusy('profile');
    try {
      const res = await api('/api/player/account', { method: 'PATCH', body: { gamingName, region } });
      toast(res?.message || 'Profile updated.');
      reload();
      reloadSession();
    } catch (e) {
      toast(errMsg(e), 'err');
    } finally {
      setBusy('');
    }
  }

  async function changePassword() {
    if (busy) return;
    if (newPw.length < 8) {
      toast('New password must be at least 8 characters.', 'err');
      return;
    }
    if (newPw !== confirmPw) {
      toast('Password confirmation does not match.', 'err');
      return;
    }
    setBusy('password');
    try {
      const res = await api('/api/player/change-password', { method: 'POST', body: { currentPassword: curPw, newPassword: newPw } });
      toast(res?.message || 'Password changed.');
      setCurPw('');
      setNewPw('');
      setConfirmPw('');
    } catch (e) {
      toast(errMsg(e), 'err');
    } finally {
      setBusy('');
    }
  }

  async function logout() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      /* session may already be gone */
    }
    navigate('/login', { replace: true });
  }

  if (loading && !data) return <CenterSpinner label="Loading your account…" />;
  if (!data) return <ErrorNotice message={error || 'Unable to load your account.'} />;

  const profile = data.profile || {};
  const teams: Array<{ kind: string; team: TeamView | null; role?: string }> = data.teams || [];
  const joinedEvents: any[] = data.joinedEvents || [];
  const guild = data.guild;

  return (
    <div className="space-y-5">
      <PageHead title="My Account" sub="Private profile information — only you and administrators can see this." />

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-mute">Player Number</div>
            <div className="font-mono text-3xl font-black text-gold">{profile.playerNumber}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill open={String(profile.status) === 'ACTIVE'} label={String(profile.status || 'ACTIVE')} />
            <Button variant="outline" size="sm" onClick={logout}>
              Logout
            </Button>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['Gaming Name', profile.gamingName],
            ['Free Fire ID', profile.freeFireId],
            ['Email Address', profile.email],
            ['Free Fire Region', profile.region],
            ['Account Status', profile.status],
            ['Registration Date', fmtDateTime(profile.registrationDate)],
            ['Last Login', profile.lastLoginAt ? fmtDateTime(profile.lastLoginAt) : '—'],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-line bg-panel2 px-3 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">{label}</div>
              <div className="mt-0.5 truncate text-sm font-semibold">{String(value || '—')}</div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h3 className="mb-1 text-base font-extrabold">Edit Profile</h3>
          <p className="mb-3 text-xs text-mute">You can update your Gaming Name and Region. Your Player Number never changes.</p>
          <div className="space-y-3">
            <Field label="Gaming Name" hint="3-24 characters.">
              <Input value={gamingName} onChange={(e) => setGamingName(e.target.value)} maxLength={24} />
            </Field>
            <Field label="Free Fire Region">
              <Select value={region} onChange={(e) => setRegion(e.target.value)}>
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </Field>
            <Button variant="primary" loading={busy === 'profile'} onClick={saveProfile}>
              Save Changes
            </Button>
          </div>
        </Card>

        <Card className="p-4">
          <h3 className="mb-1 text-base font-extrabold">Change Password</h3>
          <p className="mb-3 text-xs text-mute">Use at least 8 characters. You stay signed in after changing your password.</p>
          <div className="space-y-3">
            <Field label="Current Password">
              <Input type="password" value={curPw} onChange={(e) => setCurPw(e.target.value)} autoComplete="current-password" />
            </Field>
            <Field label="New Password">
              <Input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
            </Field>
            <Field label="Confirm New Password">
              <Input type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} autoComplete="new-password" />
            </Field>
            <Button variant="gold" loading={busy === 'password'} disabled={!curPw || !newPw || !confirmPw} onClick={changePassword}>
              Update Password
            </Button>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4">
          <h3 className="mb-2 text-base font-extrabold">Current Team</h3>
          {teams.filter((t) => t.team).length ? (
            <div className="space-y-2">
              {teams
                .filter((t) => t.team)
                .map((t) => (
                  <div key={t.kind} className="rounded-xl border border-line bg-panel2 px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">{t.kind}</div>
                    <div className="truncate text-sm font-semibold">{t.team?.name}</div>
                    <div className="text-[11px] text-mute">{t.role || 'MEMBER'}</div>
                  </div>
                ))}
            </div>
          ) : (
            <p className="text-xs text-mute">You are not in an active team.</p>
          )}
        </Card>

        <Card className="p-4">
          <h3 className="mb-2 text-base font-extrabold">Guild</h3>
          {guild ? (
            <div className="rounded-xl border border-line bg-panel2 px-3 py-2">
              <div className="truncate text-sm font-semibold">
                {guild.name}
                {guild.tag ? ` [${guild.tag}]` : ''}
              </div>
              <div className="text-[11px] text-mute">
                {guild.role} · {guild.verificationStatus}
              </div>
            </div>
          ) : (
            <p className="text-xs text-mute">You are not a member of a guild.</p>
          )}
        </Card>

        <Card className="p-4">
          <h3 className="mb-2 text-base font-extrabold">Joined Events</h3>
          {joinedEvents.length ? (
            <div className="space-y-2">
              {joinedEvents.map((e: any) => (
                <div key={e.id || e.eventId} className="rounded-xl border border-line bg-panel2 px-3 py-2">
                  <div className="truncate text-sm font-semibold">{e.title || e.eventTitle || 'Event'}</div>
                  <div className="text-[11px] text-mute">{fmtDateTime(e.startAt || e.createdAt)}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-mute">You have not joined any events yet.</p>
          )}
        </Card>
      </div>
    </div>
  );
}

/* -------------------------------- FEED -------------------------------- */

export function PlayerFeedPage() {
  const { player } = usePlayerSession();
  const { data, error, loading } = useAsync<any>(() => api('/api/player/posts'), []);
  const posts: PostView[] = data?.posts || [];

  return (
    <div className="space-y-5">
      <PageHead title="Event Posts & Videos" sub="Announcements, YouTube videos, results and special messages." />
      {loading && !data ? (
        <CenterSpinner />
      ) : error && !data ? (
        <ErrorNotice message={error} />
      ) : (
        <PostFeed posts={posts} commentsBase="/player/posts" currentPlayerNumber={player.playerNumber} canInteract emptyLabel="Announcements, videos and results will appear here." />
      )}
    </div>
  );
}

/* ------------------------------- SUPPORT ------------------------------- */

export function PlayerSupportPage() {
  const settings = useSettings();
  const { data, error, loading, reload } = useAsync<any>(() => api('/api/player/support'), []);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const requests: any[] = data?.requests || [];
  const supportEmail = settings?.supportEmail || 'gherath275@gmail.com';

  async function submit() {
    if (busy) return;
    if (subject.trim().length < 3) {
      toast('Please enter a short subject.', 'err');
      return;
    }
    if (message.trim().length < 10) {
      toast('Please describe your issue (at least 10 characters).', 'err');
      return;
    }
    setBusy(true);
    try {
      const res = await api('/api/player/support', { method: 'POST', body: { subject: subject.trim(), message: message.trim() } });
      toast(res?.message || 'Support request sent.');
      setSubject('');
      setMessage('');
      reload();
    } catch (e) {
      toast(errMsg(e), 'err');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHead title="Support" sub="Need help with registration, teams or your account? Reach the YT EVENT team." />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col gap-2 p-4">
          <div className="flex items-center gap-2 text-sm font-extrabold">
            <Icon name="support" className="h-5 w-5 text-gold" /> Contact via Email
          </div>
          <p className="text-xs text-mute">Email the support team directly at {supportEmail}.</p>
          <a className="mt-auto" href={`mailto:${supportEmail}?subject=YT EVENT Support`}>
            <Button variant="outline" full>
              Email Support
            </Button>
          </a>
        </Card>
        <Card className="flex flex-col gap-2 p-4">
          <div className="flex items-center gap-2 text-sm font-extrabold">
            <Icon name="users" className="h-5 w-5 text-gold" /> WhatsApp Group
          </div>
          <p className="text-xs text-mute">Join the official YT EVENT WhatsApp group for announcements and match updates.</p>
          {settings?.whatsappGroupUrl ? (
            <a className="mt-auto" href={settings.whatsappGroupUrl} target="_blank" rel="noreferrer">
              <Button variant="outline" full>
                Open WhatsApp Group
              </Button>
            </a>
          ) : (
            <div className="mt-auto">
              <Notice kind="info">The WhatsApp group link has not been configured yet by the administrator.</Notice>
            </div>
          )}
        </Card>
        <Card className="flex flex-col gap-2 p-4">
          <div className="flex items-center gap-2 text-sm font-extrabold">
            <Icon name="comment" className="h-5 w-5 text-gold" /> Support Request
          </div>
          <p className="text-xs text-mute">Submit a request here and the admin team will review it in the dashboard.</p>
          <a className="mt-auto" href="#support-form">
            <Button variant="gold" full>
              Write a Request
            </Button>
          </a>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2" id="support-form">
        <Card className="p-4">
          <h3 className="mb-3 text-base font-extrabold">New Support Request</h3>
          <div className="space-y-3">
            <Field label="Subject">
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} placeholder="Short summary of your issue" />
            </Field>
            <Field label="Message">
              <TextArea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} placeholder="Describe your issue in detail…" />
            </Field>
            <Button variant="primary" loading={busy} onClick={submit}>
              Submit Request
            </Button>
          </div>
        </Card>

        <Card className="p-4">
          <h3 className="mb-3 text-base font-extrabold">My Support Requests</h3>
          {loading && !data ? (
            <CenterSpinner />
          ) : error && !data ? (
            <ErrorNotice message={error} />
          ) : !requests.length ? (
            <Empty title="No requests yet" sub="Submitted support requests and admin replies will appear here." icon={<Icon name="support" className="h-7 w-7 text-mute" />} />
          ) : (
            <div className="space-y-2">
              {requests.map((r) => (
                <div key={r.id} className="rounded-xl border border-line bg-panel2 px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{r.subject}</span>
                    <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-bold text-mute">{r.status || 'OPEN'}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-line text-xs text-white/80">{r.message}</p>
                  {r.adminReply || r.reply ? <div className="mt-2 rounded-lg border border-royal2/40 bg-royal/10 px-2.5 py-2 text-xs text-violet-100"><span className="font-bold">Admin reply: </span>{r.adminReply || r.reply}</div> : null}
                  <div className="mt-1 text-[10px] text-mute">{fmtDateTime(r.createdAt)}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export type { ReactNode };
