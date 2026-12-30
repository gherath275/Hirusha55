import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, errMsg, fmtDateTime, SECTION_TITLES, SECTIONS, type Section } from '../lib/api';
import { Badge, Button, Card, Empty, Notice, Spinner, Tabs, useAsync } from '../components/ui';
import {
  Countdown,
  EventCard,
  ListResults,
  PageHead,
  PostFeed,
  YouTubeEmbed,
  type EventView,
  type PostView,
  type SectionList,
} from '../components/shared';
import { Icon, useSettings } from '../layouts';

type PublicSectionState = {
  section: Section;
  status: string;
  statusLabel: string;
  isOpen: boolean;
  opensAt?: string | null;
  closesAt?: string | null;
  nextChangeAt?: string | null;
  listVisible?: boolean;
  detail?: string;
};

type SectionStat = {
  section: Section;
  joinedPlayers?: number;
  totalTeams?: number;
  filledTeams?: number;
  status?: string;
  statusLabel?: string;
  isOpen?: boolean;
  opensAt?: string | null;
  closesAt?: string | null;
  nextChangeAt?: string | null;
  listVisible?: boolean;
};

const UPCOMING_STATUSES = ['UPCOMING', 'REGISTRATION_OPEN', 'LIVE', 'REGISTRATION_CLOSED'];

function StatBox({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-line bg-void/60 px-4 py-3">
      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-mute">{label}</p>
      <p className="mt-1 text-2xl font-black tabular-nums">{value}</p>
    </div>
  );
}

/* ------------------------------ HOME ------------------------------ */

export function HomePage() {
  const settings = useSettings();
  const { data, loading } = useAsync(async () => {
    const [sec, ev, po] = await Promise.all([
      api<{ sections: PublicSectionState[]; stats: SectionStat[] }>('/sections'),
      api<{ events: EventView[] }>('/events'),
      api<{ posts: PostView[] }>('/posts'),
    ]);
    return {
      sections: sec.sections || [],
      stats: sec.stats || [],
      events: ev.events || [],
      posts: po.posts || [],
    };
  }, []);
  const events = data?.events || [];
  const upcoming = events.filter((e) => UPCOMING_STATUSES.includes(String(e.status))).slice(0, 4);
  const soloJoined = data?.stats.find((s) => s.section === 'SOLO')?.joinedPlayers || 0;
  const teamTotal = ['DUO', 'SQUAD', 'GUILD'].reduce((sum, section) => {
    const st = data?.stats.find((s) => s.section === section);
    return sum + (st?.totalTeams || 0);
  }, 0);
  const eventCount = events.length;

  return (
    <div className="space-y-10">
      <section className="relative overflow-hidden rounded-3xl border border-line bg-panel">
        {settings.brandBannerUrl ? (
          <img src={settings.brandBannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-tr from-void via-void/85 to-royal/40" />
        <div className="relative px-5 py-10 sm:px-10 sm:py-14">
          <span className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-gold">
            Free Fire Tournament Hub
          </span>
          <h1 className="mt-4 text-3xl font-black leading-[1.05] tracking-tight sm:text-5xl">
            PLAY. COMPETE. <span className="gold-text">WIN.</span>
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/75 sm:text-base">
            YT EVENT hosts Free Fire Solo, Duo, Squad and Guild tournaments. Register your player account, build your team
            and compete in official events managed by Gaming HIRU.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-royal to-royal2 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-royal/30 transition hover:brightness-110"
            >
              Register as a Player
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-gold/50 bg-gold/10 px-5 py-3 text-sm font-bold text-gold transition hover:bg-gold/20"
            >
              Player Login
            </Link>
            <Link
              to="/events"
              className="inline-flex items-center gap-2 rounded-xl border border-line px-5 py-3 text-sm font-semibold text-white/90 transition hover:border-gold/40"
            >
              Browse Events
            </Link>
          </div>
          <div className="mt-8 grid grid-cols-2 gap-3 sm:max-w-lg sm:grid-cols-3">
            <StatBox label="Solo Players" value={soloJoined} />
            <StatBox label="Teams" value={teamTotal} />
            <StatBox label="Events" value={eventCount} />
          </div>
        </div>
      </section>

      <section>
        <PageHead
          title="Registration Sections"
          sub="Each section has its own independent schedule, lock state and player list visibility."
        />
        {loading ? (
          <div className="flex justify-center py-8">
            <Spinner label="Loading registration status…" />
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {SECTIONS.map((section) => {
              const st = data?.sections.find((s) => s.section === section);
              const stat = data?.stats.find((s) => s.section === section);
              const isOpen = st?.isOpen ?? stat?.isOpen ?? false;
              const statusLabel = st?.statusLabel || stat?.statusLabel || (isOpen ? 'Registration Open' : 'Registration Closed');
              const status = st?.status || stat?.status || (isOpen ? 'OPEN' : 'CLOSED');
              const listVisible = st?.listVisible ?? stat?.listVisible ?? false;
              const closesAt = st?.closesAt ?? stat?.closesAt ?? null;
              const opensAt = st?.opensAt ?? stat?.opensAt ?? null;
              const nextChangeAt = st?.nextChangeAt ?? stat?.nextChangeAt ?? null;
              return (
                <Card key={section} className="flex flex-col p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-royal/20 text-violet-200">
                        <Icon
                          name={section === 'SOLO' ? 'solo' : section === 'DUO' ? 'duo' : section === 'SQUAD' ? 'squad' : 'guild'}
                          className="h-5 w-5"
                        />
                      </span>
                      <div>
                        <h3 className="text-base font-extrabold">{SECTION_TITLES[section]}</h3>
                        <p className="text-[11px] text-mute">
                          {section === 'SOLO'
                            ? `${stat?.joinedPlayers ?? 0} players joined`
                            : `${stat?.totalTeams ?? 0} teams · ${stat?.joinedPlayers ?? 0} players`}
                        </p>
                      </div>
                    </div>
                    <Badge status={status} label={statusLabel} />
                  </div>

                  <div className="mt-4 space-y-1.5 text-xs text-mute">
                    {isOpen ? (
                      <>
                        <p>
                          Closes: <span className="font-semibold text-white/85">{closesAt ? fmtDateTime(closesAt) : 'Manual close'}</span>
                        </p>
                        {nextChangeAt ? (
                          <p>
                            Time remaining: <Countdown to={nextChangeAt} />
                          </p>
                        ) : null}
                      </>
                    ) : (
                      <p>
                        {opensAt && Date.parse(opensAt) > Date.now() ? (
                          <>
                            Opens: <span className="font-semibold text-white/85">{fmtDateTime(opensAt)}</span>
                          </>
                        ) : (
                          'Registration is currently closed. Watch for announcements from the admin team.'
                        )}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-mute">
                      <Icon name={listVisible ? 'check' : 'lock'} className="h-3.5 w-3.5" />
                      {listVisible ? 'Player list visible' : 'Player list hidden'}
                    </span>
                    <Link
                      to={`/lists?section=${section}`}
                      className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-white/90 transition hover:border-gold/40 hover:text-gold"
                    >
                      View {section === 'SOLO' ? 'Player List' : section === 'GUILD' ? 'Guild List' : 'Team List'}
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <PageHead
          title="Upcoming Events"
          sub="Official YT EVENT Free Fire tournaments."
          right={
            <Link to="/events" className="rounded-xl border border-line px-3.5 py-2 text-sm font-semibold text-white/90 hover:border-gold/40">
              All Events
            </Link>
          }
        />
        {upcoming.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {upcoming.map((event) => (
              <EventCard key={event.id} event={event} to={`/events/${event.id}`} />
            ))}
          </div>
        ) : (
          <Empty title="No upcoming events" sub="New tournaments will be announced here soon." icon="events" />
        )}
      </section>

      <section>
        <PageHead
          title="Latest Event Feed"
          sub="Announcements, videos, results and special messages."
          right={
            <Link to="/posts" className="rounded-xl border border-line px-3.5 py-2 text-sm font-semibold text-white/90 hover:border-gold/40">
              Open Feed
            </Link>
          }
        />
        <PostFeed posts={(data?.posts || []).slice(0, 3)} commentsBase="/posts" canInteract={false} />
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <Icon name="solo" className="h-6 w-6 text-gold" />
          <h3 className="mt-3 text-base font-extrabold">Solo, Duo & Squad</h3>
          <p className="mt-1 text-xs leading-relaxed text-mute">
            Join Solo player lists, create Duo and Squad teams with unique Team Codes or open joining.
          </p>
          <Link to="/register" className="mt-3 inline-block text-xs font-bold text-gold hover:underline">
            Create your account →
          </Link>
        </Card>
        <Card className="p-5">
          <Icon name="guild" className="h-6 w-6 text-gold" />
          <h3 className="mt-3 text-base font-extrabold">Verified Guild System</h3>
          <p className="mt-1 text-xs leading-relaxed text-mute">
            Registered guilds compete in Guild Duo and Guild Squad matches with verified membership.
          </p>
          <Link to="/about" className="mt-3 inline-block text-xs font-bold text-gold hover:underline">
            About YT EVENT →
          </Link>
        </Card>
        <Card className="p-5">
          <Icon name="support" className="h-6 w-6 text-gold" />
          <h3 className="mt-3 text-base font-extrabold">Player Support</h3>
          <p className="mt-1 text-xs leading-relaxed text-mute">
            Need help with registration, teams or events? Reach the admin team through the support page.
          </p>
          <Link to="/support" className="mt-3 inline-block text-xs font-bold text-gold hover:underline">
            Get support →
          </Link>
        </Card>
      </section>
    </div>
  );
}

/* ------------------------------ EVENTS ------------------------------ */

export function PublicEventsPage() {
  const [filter, setFilter] = useStateFilter('ALL');
  const { data, loading, error } = useAsync(() => api<{ events: EventView[] }>('/events'), []);
  const events = data?.events || [];
  const counts: Record<string, number> = { ALL: events.length };
  for (const e of events) counts[e.status] = (counts[e.status] || 0) + 1;
  const tabs = [
    { key: 'ALL', label: 'All' },
    { key: 'UPCOMING', label: 'Upcoming' },
    { key: 'REGISTRATION_OPEN', label: 'Registration Open' },
    { key: 'LIVE', label: 'Live' },
    { key: 'REGISTRATION_CLOSED', label: 'Registration Closed' },
    { key: 'COMPLETED', label: 'Completed' },
  ].map((t) => ({ ...t, badge: counts[t.key] || 0 }));
  const shown = filter === 'ALL' ? events : events.filter((e) => e.status === filter);

  return (
    <div>
      <PageHead title="Events" sub="All YT EVENT Free Fire tournaments." />
      <div className="mb-5">
        <Tabs tabs={tabs} active={filter} onChange={setFilter} />
      </div>
      {error ? <Notice kind="err">{errMsg(error)}</Notice> : null}
      {loading ? (
        <div className="flex justify-center py-10">
          <Spinner label="Loading events…" />
        </div>
      ) : shown.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((event) => (
            <EventCard key={event.id} event={event} to={`/events/${event.id}`} />
          ))}
        </div>
      ) : (
        <Empty title="No events found" sub="Try another status filter." icon="events" />
      )}
    </div>
  );
}

function useStateFilter(initial: string) {
  const [value, setValue] = (globalThis as { useState?: unknown } as any).__useState ? (globalThis as any).__useState(initial) : [initial, (_: string) => {}];
  return [value, setValue] as [string, (v: string) => void];
}

export function PublicEventDetailPage() {
  const { id } = useParams();
  const { data, loading, error } = useAsync(async () => {
    const res = await api<({ event?: EventView; participants?: { playerNumber: string; gamingName: string }[] } & Partial<EventView>)>(
      `/events/${id}`,
    );
    const event = (res.event || res) as EventView;
    return { event, participants: res.participants || [] };
  }, [id]);

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner label="Loading event…" />
      </div>
    );
  }
  if (error || !data?.event?.id) {
    return (
      <div className="space-y-4">
        <Notice kind="err">{errMsg(error) || 'This event is no longer available.'}</Notice>
        <Link to="/events" className="text-sm font-semibold text-gold hover:underline">
          ← Back to events
        </Link>
      </div>
    );
  }
  const event = data.event;
  const now = Date.now();
  const regOpen =
    event.registrationStatus === 'REGISTRATION_OPEN' ||
    event.status === 'REGISTRATION_OPEN' ||
    (!!event.startAt && Date.parse(event.startAt) > now && event.status === 'UPCOMING');

  return (
    <div className="space-y-6">
      <Link to="/events" className="inline-block text-xs font-semibold text-mute hover:text-white">
        ← All events
      </Link>
      <Card className="overflow-hidden p-0">
        <div className="relative aspect-video w-full bg-panel2">
          {event.bannerUrl ? (
            <img src={event.bannerUrl} alt={event.title} className="h-full w-full object-cover" />
          ) : (
            <div className="grid h-full w-full place-items-center text-5xl font-black tracking-tighter text-white/10">YT EVENT</div>
          )}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-void via-void/70 to-transparent p-4 sm:p-6">
            <Badge status={event.status} label={event.statusLabel || event.status} />
            <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">{event.title}</h1>
          </div>
        </div>
        <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            {event.description ? <p className="whitespace-pre-line text-sm leading-relaxed text-white/85">{event.description}</p> : null}
            {event.rules ? (
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-gold">Rules</h2>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-white/80">{event.rules}</p>
              </div>
            ) : null}
            {event.youtubeUrl ? (
              <div>
                <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-gold">Official Video</h2>
                <YouTubeEmbed url={event.youtubeUrl} title={event.title} />
              </div>
            ) : null}
            {data.participants.length ? (
              <div>
                <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-gold">Participants</h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  {data.participants.map((p) => (
                    <div key={p.playerNumber} className="flex items-center justify-between rounded-lg border border-line bg-panel2 px-3 py-2 text-sm">
                      <span className="truncate font-semibold">{p.gamingName}</span>
                      <span className="font-mono text-[11px] text-gold">{p.playerNumber}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <aside className="space-y-4">
            <Card className="space-y-3 p-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-mute">Event Starts</p>
                <p className="mt-0.5 text-sm font-semibold">{fmtDateTime(event.startAt)}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-mute">Event Ends</p>
                <p className="mt-0.5 text-sm font-semibold">{event.endAt ? fmtDateTime(event.endAt) : 'Until completion'}</p>
              </div>
              {event.gameMode ? (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-mute">Game Mode</p>
                  <p className="mt-0.5 text-sm font-semibold">{event.gameMode}</p>
                </div>
              ) : null}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-mute">Participants</p>
                <p className="mt-0.5 text-sm font-semibold">
                  {event.participantCount ?? 0}
                  {event.maxParticipants ? ` / ${event.maxParticipants}` : ''}
                </p>
              </div>
              {event.prizeInfo ? (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-mute">Prize Information</p>
                  <p className="mt-0.5 whitespace-pre-line text-sm text-white/85">{event.prizeInfo}</p>
                </div>
              ) : null}
            </Card>
            {regOpen ? (
              <Link
                to="/login"
                className="block rounded-xl bg-gradient-to-r from-royal to-royal2 px-4 py-3 text-center text-sm font-bold text-white shadow-lg shadow-royal/25"
              >
                Log in to Register
              </Link>
            ) : (
              <p className="rounded-xl border border-line px-4 py-3 text-center text-xs text-mute">Registration is not open for this event.</p>
            )}
          </aside>
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------ FEED ------------------------------ */

export function PublicFeedPage() {
  const { data, loading, error } = useAsync(() => api<{ posts: PostView[] }>('/posts'), []);
  return (
    <div>
      <PageHead title="Event Feed" sub="Announcements, posters, videos and results from YT EVENT." />
      {error ? <Notice kind="err">{errMsg(error)}</Notice> : null}
      {loading ? (
        <div className="flex justify-center py-10">
          <Spinner label="Loading feed…" />
        </div>
      ) : (
        <PostFeed posts={data?.posts || []} commentsBase="/posts" canInteract={false} />
      )}
    </div>
  );
}

/* ------------------------------ LISTS ------------------------------ */

export function PublicListsPage() {
  const [params, setParams] = useSearchParams();
  const raw = (params.get('section') || 'SOLO').toUpperCase();
  const section: Section = (SECTIONS as readonly string[]).includes(raw) ? (raw as Section) : 'SOLO';
  const { data, loading, reload } = useAsync(async () => {
    try {
      const res = await api<SectionList>(`/lists/${section}`);
      return res;
    } catch (e) {
      return { section, visible: false, items: [], hiddenMessage: errMsg(e) } as SectionList & { hiddenMessage: string };
    }
  }, [section]);

  const hiddenMessage = (data as (SectionList & { hiddenMessage?: string }) | null)?.hiddenMessage;

  return (
    <div>
      <PageHead
        title="Player Lists"
        sub="Public lists show only Player Numbers and Gaming Names. Private details are never exposed."
      />
      <div className="mb-5">
        <Tabs
          tabs={SECTIONS.map((s) => ({ key: s, label: SECTION_TITLES[s] }))}
          active={section}
          onChange={(key) => setParams({ section: key })}
        />
      </div>
      {loading ? (
        <div className="flex justify-center py-10">
          <Spinner label="Loading list…" />
        </div>
      ) : hiddenMessage ? (
        <Notice kind="warn">{hiddenMessage}</Notice>
      ) : data ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs text-mute">
            <span>Registration status: <span className="font-semibold text-white/85">{data.registrationStatus || '—'}</span></span>
            <button type="button" onClick={() => reload()} className="rounded-lg border border-line px-2.5 py-1 font-semibold hover:text-white">
              Refresh
            </button>
          </div>
          <ListResults section={section} listed={data} />
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------ ABOUT ------------------------------ */

export function AboutPage() {
  const settings = useSettings();
  const email = settings.supportEmail || 'gherath275@gmail.com';
  const aboutText =
    settings.aboutText ||
    'YT EVENT is a Free Fire tournament community that runs Solo, Duo, Squad and Guild competitions with transparent registration schedules, verified guilds and live results. The platform is administered by Gaming HIRU.';

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-3xl border border-line bg-panel p-6 sm:p-10">
        <div className="absolute inset-0 bg-gradient-to-tr from-void via-transparent to-royal/30" />
        <div className="relative">
          <span className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-gold">
            About YT EVENT
          </span>
          <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">
            The home of <span className="gold-text">Free Fire</span> tournaments
          </h1>
          <p className="mt-4 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-white/80">{aboutText}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="https://www.youtube.com/@GamingHiru"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-white/90 hover:border-gold/40"
            >
              <Icon name="play" className="h-4 w-4 text-gold" />
              Gaming HIRU on YouTube
            </a>
            {settings.youtubeYtEvent ? (
              <a
                href={settings.youtubeYtEvent}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-white/90 hover:border-gold/40"
              >
                <Icon name="play" className="h-4 w-4 text-gold" />
                YT EVENT on YouTube
              </a>
            ) : null}
            {settings.whatsappGroupUrl ? (
              <a
                href={settings.whatsappGroupUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 px-4 py-2.5 text-sm font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                Official WhatsApp Group
              </a>
            ) : null}
            <a
              href={`mailto:${email}`}
              className="inline-flex items-center gap-2 rounded-xl border border-gold/40 bg-gold/10 px-4 py-2.5 text-sm font-semibold text-gold"
            >
              Contact: {email}
            </a>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <Icon name="solo" className="h-6 w-6 text-gold" />
          <h3 className="mt-3 text-base font-extrabold">Solo Player</h3>
          <p className="mt-1 text-xs leading-relaxed text-mute">Independent Solo registrations with unique Player Numbers.</p>
        </Card>
        <Card className="p-5">
          <Icon name="duo" className="h-6 w-6 text-gold" />
          <h3 className="mt-3 text-base font-extrabold">Duo & Squad Teams</h3>
          <p className="mt-1 text-xs leading-relaxed text-mute">Team Codes, open joining, join requests and FULL status tracking.</p>
        </Card>
        <Card className="p-5">
          <Icon name="guild" className="h-6 w-6 text-gold" />
          <h3 className="mt-3 text-base font-extrabold">Guild System</h3>
          <p className="mt-1 text-xs leading-relaxed text-mute">Verified guilds compete in Guild Duo and Guild Squad teams.</p>
        </Card>
      </section>

      {settings.youtubeYtEvent || settings.youtubeGamingHiru ? (
        <section>
          <PageHead title="Official Channels" sub="Watch YT EVENT broadcasts and Gaming HIRU content." />
          <div className="grid gap-4 md:grid-cols-2">
            {settings.youtubeGamingHiru ? (
              <Card className="p-4">
                <h3 className="mb-3 text-sm font-extrabold">Gaming HIRU</h3>
                <YouTubeEmbed url={settings.youtubeGamingHiru} title="Gaming HIRU" />
              </Card>
            ) : null}
            {settings.youtubeYtEvent ? (
              <Card className="p-4">
                <h3 className="mb-3 text-sm font-extrabold">YT EVENT</h3>
                <YouTubeEmbed url={settings.youtubeYtEvent} title="YT EVENT" />
              </Card>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}

/* ------------------------------ SUPPORT ------------------------------ */

export function PublicSupportPage() {
  const settings = useSettings();
  const email = settings.supportEmail || 'gherath275@gmail.com';
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead title="Support" sub="We are here to help with accounts, teams, guilds and events." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-5">
          <Icon name="support" className="h-6 w-6 text-gold" />
          <h3 className="mt-3 text-base font-extrabold">Contact via Email</h3>
          <p className="mt-1 text-xs text-mute">Send your question directly to the YT EVENT support inbox.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href={`mailto:${email}?subject=YT%20EVENT%20Support%20Request`}
              className="rounded-xl bg-gradient-to-r from-royal to-royal2 px-4 py-2.5 text-xs font-bold text-white"
            >
              Email Support
            </a>
            <a href={`mailto:${email}`} className="rounded-xl border border-line px-4 py-2.5 text-xs font-semibold text-mute">
              {email}
            </a>
          </div>
        </Card>
        <Card className="p-5">
          <Icon name="users" className="h-6 w-6 text-gold" />
          <h3 className="mt-3 text-base font-extrabold">WhatsApp Group</h3>
          {settings.whatsappGroupUrl ? (
            <>
              <p className="mt-1 text-xs text-mute">Get match updates and announcements in the official group.</p>
              <a
                href={settings.whatsappGroupUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex rounded-xl bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
              >
                Join WhatsApp Group
              </a>
            </>
          ) : (
            <p className="mt-1 text-xs leading-relaxed text-mute">
              The official WhatsApp group link has not been published yet. The Master Admin adds it in Admin → Settings →
              WhatsApp Group URL.
            </p>
          )}
        </Card>
      </div>
      <Card className="mt-4 p-5">
        <h3 className="text-base font-extrabold">Support Request Form</h3>
        <p className="mt-1 text-xs leading-relaxed text-mute">
          Support requests are tracked in the admin dashboard. Log in to your player account to submit a request and follow
          its status.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to="/login" className="rounded-xl bg-gradient-to-r from-royal to-royal2 px-4 py-2.5 text-xs font-bold text-white">
            Log In to Submit a Request
          </Link>
          <Link to="/register" className="rounded-xl border border-line px-4 py-2.5 text-xs font-semibold text-white/90">
            Create an Account
          </Link>
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------ 404 ------------------------------ */

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <p className="text-6xl font-black gold-text">404</p>
      <h1 className="mt-3 text-xl font-extrabold">Page not found</h1>
      <p className="mt-1 text-sm text-mute">The page you are looking for does not exist or has moved.</p>
      <div className="mt-5 flex justify-center gap-2">
        <Link to="/" className="rounded-xl bg-gradient-to-r from-royal to-royal2 px-4 py-2.5 text-sm font-bold text-white">
          Go Home
        </Link>
        <Link to="/events" className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-white/90">
          Browse Events
        </Link>
      </div>
    </div>
  );
}
