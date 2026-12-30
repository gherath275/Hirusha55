import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { api, ApiError, errMsg } from './lib/api';
import { Button, Card, Notice, Spinner, cx } from './components/ui';

/* ------------------------------- ICONS ------------------------------- */

const ICON_PATHS: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',
  events: 'M4 6h16v15H4zM8 3v4M16 3v4M4 10h16',
  solo: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5',
  duo: 'M9 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 21c0-3.5 3-5.5 7-5.5s7 2 7 5.5M17 12a3 3 0 1 0 0-6M22 21c0-2.6-1.6-4.3-4-4.9',
  squad: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5',
  users: 'M9 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 21c0-3.5 3-5.5 7-5.5s7 2 7 5.5M17 12a3 3 0 1 0 0-6M22 21c0-2.6-1.6-4.3-4-4.9',
  guild: 'M12 3 4 6v6c0 4.5 3.2 8 8 9 4.8-1 8-4.5 8-9V6z',
  lists: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21c0-4 3-6 7-6s7 2 7 6',
  bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M13.7 21a2 2 0 0 1-3.4 0',
  about: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 8h.01M11 12h1v5h1',
  support: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .8-1 1.7M12 17h.01',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6 6 18',
  install: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3',
  unlock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 5.5-1.6',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4l10-10-4-4L4 16zM14 6l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  check: 'M5 12l5 5L20 7',
  play: 'M6 4l14 8-14 8z',
  comment: 'M4 5h16v11H8l-4 4z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2 1-2 3-2-1-2 1-1 2h-4l-1-2-2-1-2 1-2-3 2-1v-2l-2-1 2-3 2 1 2-1 1-2h4l1 2 2 1 2-1 2 3-2 1z',
  reset: 'M15 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 12H3M6 12v3',
  shield: 'M12 3 4 6v6c0 4.5 3.2 8 8 9 4.8-1 8-4.5 8-9V6zM9 12l2 2 4-4',
};

export function Icon({ name, className = 'h-5 w-5' }: { name: string; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICON_PATHS[name] || ICON_PATHS.home} />
    </svg>
  );
}

/* ------------------------------ BRANDING ------------------------------ */

export function Brand({ logoUrl, to = '/', small = false }: { logoUrl?: string; to?: string; small?: boolean }) {
  return (
    <Link to={to} className="flex shrink-0 select-none items-center gap-2.5">
      {logoUrl ? (
        <img src={logoUrl} alt="YT EVENT" className="h-9 w-9 rounded-xl object-cover ring-1 ring-gold/50" />
      ) : (
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-gold to-[#c89500] text-[13px] font-black text-black shadow-lg shadow-gold/20">
          YT
        </span>
      )}
      <span className="leading-none">
        <span className={cx('block font-black tracking-wider gold-text', small ? 'text-base' : 'text-lg')}>YT EVENT</span>
        <span className="mt-0.5 block text-[9px] font-semibold uppercase tracking-[0.2em] text-mute">Free Fire Tournaments</span>
      </span>
    </Link>
  );
}

export type AppSettings = {
  logoUrl?: string;
  brandBannerUrl?: string;
  supportEmail?: string;
  whatsappGroupUrl?: string;
  aboutText?: string;
  youtubeYtEvent?: string;
  youtubeGamingHiru?: string;
};

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>({});
  useEffect(() => {
    let alive = true;
    api<AppSettings & { settings?: AppSettings }>('/settings')
      .then((res) => {
        if (alive) setSettings((res && (res.settings || res)) as AppSettings);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return settings;
}

/* --------------------------- PWA INSTALL --------------------------- */

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export function useInstallPrompt() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setEvt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);
  const install = useCallback(async () => {
    if (!evt) return;
    await evt.prompt();
    try {
      await evt.userChoice;
    } catch {
      /* ignore */
    }
    setEvt(null);
  }, [evt]);
  return { canInstall: !!evt && !installed, install };
}

export function InstallButton({ compact = false }: { compact?: boolean }) {
  const { canInstall, install } = useInstallPrompt();
  if (!canInstall) return null;
  return (
    <button
      type="button"
      onClick={() => void install()}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 font-bold text-gold transition hover:bg-gold/20',
        compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs',
      )}
    >
      <Icon name="install" className="h-4 w-4" />
      {compact ? null : 'Install App'}
    </button>
  );
}

/* ------------------------------- PUBLIC ------------------------------- */

const PUBLIC_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/events', label: 'Events' },
  { to: '/posts', label: 'Feed' },
  { to: '/lists', label: 'Player Lists' },
  { to: '/about', label: 'About' },
  { to: '/support', label: 'Support' },
];

export function PublicShell() {
  const settings = useSettings();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);
  const email = settings.supportEmail || 'gherath275@gmail.com';

  return (
    <div className="flex min-h-screen flex-col text-white">
      <header className="sticky top-0 z-40 border-b border-line/80 bg-void/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
          <Brand logoUrl={settings.logoUrl} />
          <nav className="ml-4 hidden flex-1 items-center gap-1 lg:flex">
            {PUBLIC_LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  cx(
                    'rounded-lg px-3 py-2 text-sm font-semibold transition',
                    isActive ? 'bg-white/[0.07] text-white' : 'text-mute hover:bg-white/5 hover:text-white',
                  )
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden sm:block">
              <InstallButton compact />
            </div>
            <Link
              to="/login"
              className="hidden rounded-xl border border-line px-3.5 py-2 text-sm font-semibold text-white/90 transition hover:border-gold/40 hover:text-gold sm:inline-flex"
            >
              Login
            </Link>
            <Link
              to="/register"
              className="hidden rounded-xl bg-gradient-to-r from-royal to-royal2 px-3.5 py-2 text-sm font-bold text-white shadow-lg shadow-royal/25 transition hover:brightness-110 sm:inline-flex"
            >
              Register
            </Link>
            <button
              type="button"
              aria-label="Toggle menu"
              className="rounded-xl border border-line p-2 text-white lg:hidden"
              onClick={() => setOpen((v) => !v)}
            >
              <Icon name={open ? 'close' : 'menu'} className="h-5 w-5" />
            </button>
          </div>
        </div>
        {open ? (
          <div className="border-t border-line bg-void px-4 py-3 lg:hidden">
            <div className="grid gap-1">
              {PUBLIC_LINKS.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.end}
                  className={({ isActive }) =>
                    cx('rounded-lg px-3 py-2.5 text-sm font-semibold', isActive ? 'bg-white/[0.07] text-white' : 'text-mute')
                  }
                >
                  {l.label}
                </NavLink>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link to="/login" className="rounded-xl border border-line px-3 py-2.5 text-center text-sm font-semibold">
                Login
              </Link>
              <Link to="/register" className="rounded-xl bg-gradient-to-r from-royal to-royal2 px-3 py-2.5 text-center text-sm font-bold">
                Register
              </Link>
            </div>
            <div className="mt-2">
              <InstallButton />
            </div>
          </div>
        ) : null}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">
        <Outlet />
      </main>

      <footer className="mt-14 border-t border-line bg-panel/60">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Brand logoUrl={settings.logoUrl} />
            <p className="text-xs leading-relaxed text-mute">
              YT EVENT is a Free Fire tournament platform for Solo, Duo, Squad and Guild competitions, managed by Gaming HIRU.
            </p>
          </div>
          <div>
            <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-gold">Explore</p>
            <div className="grid gap-2 text-sm text-mute">
              {PUBLIC_LINKS.map((l) => (
                <Link key={l.to} to={l.to} className="hover:text-white">
                  {l.label}
                </Link>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-gold">Players</p>
            <div className="grid gap-2 text-sm text-mute">
              <Link to="/register" className="hover:text-white">
                Create an account
              </Link>
              <Link to="/login" className="hover:text-white">
                Player login
              </Link>
              <Link to="/support" className="hover:text-white">
                Support
              </Link>
            </div>
          </div>
          <div>
            <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-gold">Contact</p>
            <div className="grid gap-2 text-sm text-mute">
              <a href={`mailto:${email}`} className="break-all hover:text-white">
                {email}
              </a>
              {settings.whatsappGroupUrl ? (
                <a href={settings.whatsappGroupUrl} target="_blank" rel="noreferrer" className="hover:text-white">
                  WhatsApp Group
                </a>
              ) : null}
              <Link to="/admin" className="text-violet-300 hover:text-violet-200">
                Admin Portal
              </Link>
            </div>
          </div>
        </div>
        <p className="border-t border-line px-4 py-4 text-center text-[11px] text-mute">
          © {new Date().getFullYear()} YT EVENT · Free Fire Tournament Management · Master Admin: Gaming HIRU
        </p>
      </footer>
    </div>
  );
}

/* ------------------------------- SHARED NAV ------------------------------- */

type NavItem = { to: string; label: string; icon: string; end?: boolean; badge?: number };

function SideLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cx(
          'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
          isActive
            ? 'bg-gradient-to-r from-royal to-royal2 text-white shadow-lg shadow-royal/25'
            : 'text-mute hover:bg-white/5 hover:text-white',
        )
      }
    >
      <Icon name={item.icon} className="h-[18px] w-[18px]" />
      <span className="flex-1 truncate">{item.label}</span>
      {item.badge ? (
        <span className="rounded-full bg-gold px-1.5 py-0.5 text-[10px] font-black leading-none text-black">
          {item.badge > 99 ? '99+' : item.badge}
        </span>
      ) : null}
    </NavLink>
  );
}

/* ------------------------------- PLAYER ------------------------------- */

export type PlayerSession = {
  playerNumber: string;
  gamingName: string;
  email: string;
  freeFireId: string;
  region: string;
  status: string;
  registrationDate?: string;
};

type PlayerCtxValue = {
  player: PlayerSession;
  unread: number;
  reload: () => void;
  setUnread: (n: number) => void;
};

const PlayerCtx = createContext<PlayerCtxValue | null>(null);

export function usePlayerSession(): PlayerCtxValue {
  const ctx = useContext(PlayerCtx);
  if (!ctx) throw new Error('Player session is not available outside the player dashboard.');
  return ctx;
}

export function PlayerShell() {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [player, setPlayer] = useState<PlayerSession | null>(null);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const settings = useSettings();

  const load = useCallback(async () => {
    try {
      const res = await api<{ player: PlayerSession }>('/auth/session-info');
      setPlayer(res.player);
      setError(null);
      api<{ unreadCount?: number; notifications?: { read?: boolean; readAt?: string }[] }>('/player/notifications')
        .then((r) => {
          const count =
            typeof r.unreadCount === 'number'
              ? r.unreadCount
              : (r.notifications || []).filter((n) => !n.read && !n.readAt).length;
          setUnread(count);
        })
        .catch(() => {});
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        nav('/login', { replace: true });
        return;
      }
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [nav]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => setOpen(false), [pathname]);

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      /* session may already be gone */
    }
    nav('/login', { replace: true });
  }, [nav]);

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner label="Loading your dashboard…" />
      </div>
    );
  }
  if (!player) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <Card className="w-full max-w-sm p-6 text-center">
          <Notice kind="err">{error || 'Unable to load your session.'}</Notice>
          <div className="mt-4 flex justify-center gap-2">
            <Button onClick={() => void load()}>Retry</Button>
            <Button variant="ghost" onClick={() => nav('/login')}>
              Go to Login
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const items: NavItem[] = [
    { to: '/dashboard', label: 'Home', icon: 'home', end: true },
    { to: '/dashboard/events', label: 'Events', icon: 'events' },
    { to: '/dashboard/solo', label: 'Solo', icon: 'solo' },
    { to: '/dashboard/duo', label: 'Duo', icon: 'duo' },
    { to: '/dashboard/squad', label: 'Squad / Team', icon: 'squad' },
    { to: '/dashboard/guild', label: 'Guild', icon: 'guild' },
    { to: '/dashboard/lists', label: 'Player Lists', icon: 'lists' },
    { to: '/dashboard/account', label: 'My Account', icon: 'account' },
    { to: '/dashboard/notifications', label: 'Notifications', icon: 'bell', badge: unread },
    { to: '/about', label: 'About', icon: 'about' },
    { to: '/dashboard/support', label: 'Support', icon: 'support' },
  ];

  const ctxValue: PlayerCtxValue = { player, unread, reload: () => void load(), setUnread };

  const navList = (onNavigate?: () => void) => (
    <>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {items.map((item) => (
          <SideLink key={item.to} item={item} onNavigate={onNavigate} />
        ))}
      </nav>
      <div className="border-t border-line p-3">
        <button
          type="button"
          onClick={() => void logout()}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/10"
        >
          <Icon name="logout" className="h-[18px] w-[18px]" />
          Logout
        </button>
      </div>
    </>
  );

  return (
    <PlayerCtx.Provider value={ctxValue}>
      <div className="min-h-screen text-white lg:pl-64">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-panel/80 backdrop-blur-xl lg:flex">
          <div className="flex h-16 items-center border-b border-line px-4">
            <Brand logoUrl={settings.logoUrl} />
          </div>
          {navList()}
        </aside>

        {open ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-line bg-panel shadow-2xl">
              <div className="flex h-16 items-center justify-between border-b border-line px-4">
                <Brand logoUrl={settings.logoUrl} small />
                <button type="button" aria-label="Close menu" className="rounded-lg border border-line p-1.5" onClick={() => setOpen(false)}>
                  <Icon name="close" className="h-4 w-4" />
                </button>
              </div>
              {navList(() => setOpen(false))}
            </aside>
          </div>
        ) : null}

        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-void/85 px-4 backdrop-blur-xl">
          <button
            type="button"
            aria-label="Open menu"
            className="rounded-xl border border-line p-2 lg:hidden"
            onClick={() => setOpen(true)}
          >
            <Icon name="menu" className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{player.gamingName}</p>
            <p className="font-mono text-[11px] text-gold">{player.playerNumber}</p>
          </div>
          <Link
            to="/dashboard/notifications"
            className="relative rounded-xl border border-line p-2 text-mute transition hover:text-white"
            aria-label="Notifications"
          >
            <Icon name="bell" className="h-5 w-5" />
            {unread ? (
              <span className="absolute -right-1 -top-1 rounded-full bg-gold px-1.5 py-0.5 text-[9px] font-black leading-none text-black">
                {unread > 99 ? '99+' : unread}
              </span>
            ) : null}
          </Link>
          <span className="hidden h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-royal to-royal2 text-sm font-black sm:flex">
            {player.gamingName.slice(0, 2).toUpperCase()}
          </span>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-6 pb-16">
          <Outlet context={ctxValue} />
        </main>
      </div>
    </PlayerCtx.Provider>
  );
}

/* ------------------------------- ADMIN ------------------------------- */

export type AdminInfo = {
  email: string;
  name: string;
  role: 'MASTER' | 'SUB';
  status: string;
  permissions: string[];
};

export type AdminCtxValue = {
  admin: AdminInfo;
  base: string;
  isMaster: boolean;
  can: (perms?: string | string[]) => boolean;
  reload: () => void;
  unread: number;
};

const AdminCtx = createContext<AdminCtxValue | null>(null);

export function useAdminCtx(): AdminCtxValue {
  const ctx = useContext(AdminCtx);
  if (!ctx) throw new Error('Admin session is not available outside the admin dashboard.');
  return ctx;
}

export type AdminNavDef = {
  path: string;
  label: string;
  icon: string;
  group: 'Overview' | 'Master Control' | 'Registration' | 'Content' | 'System';
  masterOnly?: boolean;
  perms?: string[];
};

export const ADMIN_NAV: AdminNavDef[] = [
  { path: '', label: 'Overview', icon: 'home', group: 'Overview' },
  { path: 'requests', label: 'Access Requests', icon: 'shield', group: 'Master Control', masterOnly: true },
  { path: 'admins', label: 'Admins & Permissions', icon: 'users', group: 'Master Control', masterOnly: true },
  { path: 'control', label: 'Control Center', icon: 'lock', group: 'Registration', perms: ['schedule_management', 'registration_lock', 'player_list_visibility'] },
  { path: 'players', label: 'Players', icon: 'solo', group: 'Registration', perms: ['player_management'] },
  { path: 'solo', label: 'Solo Players', icon: 'solo', group: 'Registration', perms: ['solo_management'] },
  { path: 'teams', label: 'Teams', icon: 'duo', group: 'Registration', perms: ['duo_management', 'squad_management', 'team_management', 'guild_management'] },
  { path: 'guilds', label: 'Guilds', icon: 'guild', group: 'Registration', perms: ['guild_management'] },
  { path: 'events', label: 'Events', icon: 'events', group: 'Content', perms: ['event_management'] },
  { path: 'posts', label: 'Posts & Videos', icon: 'play', group: 'Content', perms: ['post_management'] },
  { path: 'comments', label: 'Comments', icon: 'comment', group: 'Content', perms: ['comment_management'] },
  { path: 'notifications', label: 'Notifications', icon: 'bell', group: 'Content', perms: ['notification_management'] },
  { path: 'resets', label: 'Password Resets', icon: 'reset', group: 'System', masterOnly: true },
  { path: 'support', label: 'Support Requests', icon: 'support', group: 'System', masterOnly: true },
  { path: 'logs', label: 'Activity Logs', icon: 'lists', group: 'System' },
  { path: 'settings', label: 'Application Settings', icon: 'settings', group: 'System', masterOnly: true },
];

const GROUP_ORDER: AdminNavDef['group'][] = ['Overview', 'Master Control', 'Registration', 'Content', 'System'];

export function AdminShell({ panel }: { panel: 'MASTER' | 'SUB' }) {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const base = panel === 'MASTER' ? '/admin/hiru' : '/admin/yt';
  const [admin, setAdmin] = useState<AdminInfo | null>(null);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const settings = useSettings();

  const load = useCallback(async () => {
    try {
      const res = await api<{ admin: AdminInfo }>('/admin/me');
      setAdmin(res.admin);
      setError(null);
      api<{ unreadCount?: number; notifications?: { read?: boolean; readAt?: string }[] }>('/admin/notifications')
        .then((r) => {
          const count =
            typeof r.unreadCount === 'number'
              ? r.unreadCount
              : (r.notifications || []).filter((n) => !n.read && !n.readAt).length;
          setUnread(count);
        })
        .catch(() => {});
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        nav('/admin', { replace: true });
        return;
      }
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [nav]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!admin) return;
    if (panel === 'MASTER' && admin.role !== 'MASTER') nav('/admin/yt', { replace: true });
    if (panel === 'SUB' && admin.role !== 'SUB') nav('/admin/hiru', { replace: true });
  }, [admin, panel, nav]);

  const logout = useCallback(async () => {
    try {
      await api('/admin/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    nav('/admin', { replace: true });
  }, [nav]);

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner label="Loading admin dashboard…" />
      </div>
    );
  }
  if (!admin) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <Card className="w-full max-w-sm p-6 text-center">
          <Notice kind="err">{error || 'Unable to load the admin session.'}</Notice>
          <div className="mt-4 flex justify-center gap-2">
            <Button onClick={() => void load()}>Retry</Button>
            <Button variant="ghost" onClick={() => nav('/admin')}>
              Admin Portal
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const isMaster = admin.role === 'MASTER';
  if ((panel === 'MASTER') !== isMaster) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner label="Redirecting…" />
      </div>
    );
  }

  const perms = admin.permissions || [];
  const can = (permsWanted?: string | string[]) => {
    if (isMaster) return true;
    if (!permsWanted) return true;
    const list = Array.isArray(permsWanted) ? permsWanted : [permsWanted];
    return list.some((p) => perms.includes(p));
  };

  const visible = ADMIN_NAV.filter((item) => (!item.masterOnly || isMaster) && can(item.perms));
  const grouped = GROUP_ORDER.map((group) => ({ group, items: visible.filter((item) => item.group === group) })).filter(
    (g) => g.items.length,
  );

  const panelTitle = isMaster ? 'GAMING HIRU' : 'YT EVENT';
  const panelSub = isMaster ? 'Master Admin' : 'Approved Sub Admin';

  const navList = (onNavigate?: () => void) => (
    <>
      <div className="flex-1 overflow-y-auto p-3">
        {grouped.map(({ group, items }) => (
          <div key={group} className="mb-4">
            <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-mute">{group}</p>
            <div className="space-y-1">
              {items.map((item) => (
                <SideLink
                  key={item.path}
                  item={{
                    to: item.path ? `${base}/${item.path}` : base,
                    label: item.label,
                    icon: item.icon,
                    end: !item.path,
                    badge: item.path === 'notifications' ? unread : undefined,
                  }}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-line p-3">
        <button
          type="button"
          onClick={() => void logout()}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/10"
        >
          <Icon name="logout" className="h-[18px] w-[18px]" />
          Logout
        </button>
      </div>
    </>
  );

  const ctxValue: AdminCtxValue = { admin, base, isMaster, can, reload: () => void load(), unread };

  return (
    <AdminCtx.Provider value={ctxValue}>
      <div className={cx('min-h-screen text-white lg:pl-64', isMaster ? 'admin-master' : 'admin-sub')}>
        <aside
          className={cx(
            'fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r bg-panel/85 backdrop-blur-xl lg:flex',
            isMaster ? 'border-gold/20' : 'border-royal/30',
          )}
        >
          <div className={cx('flex h-16 items-center border-b px-4', isMaster ? 'border-gold/20' : 'border-royal/30')}>
            <Brand logoUrl={settings.logoUrl} small to="/" />
          </div>
          <div className={cx('mx-3 mt-3 rounded-xl border px-3 py-2.5', isMaster ? 'border-gold/30 bg-gold/10' : 'border-royal/40 bg-royal/15')}>
            <p className={cx('text-[10px] font-black uppercase tracking-[0.16em]', isMaster ? 'text-gold' : 'text-violet-200')}>{panelTitle}</p>
            <p className="mt-0.5 text-[11px] text-mute">{panelSub}</p>
          </div>
          {navList()}
        </aside>

        {open ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} />
            <aside
              className={cx(
                'absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r bg-panel shadow-2xl',
                isMaster ? 'border-gold/20' : 'border-royal/30',
              )}
            >
              <div className="flex h-16 items-center justify-between border-b border-line px-4">
                <Brand logoUrl={settings.logoUrl} small />
                <button type="button" aria-label="Close menu" className="rounded-lg border border-line p-1.5" onClick={() => setOpen(false)}>
                  <Icon name="close" className="h-4 w-4" />
                </button>
              </div>
              <div className={cx('mx-3 mt-3 rounded-xl border px-3 py-2.5', isMaster ? 'border-gold/30 bg-gold/10' : 'border-royal/40 bg-royal/15')}>
                <p className={cx('text-[10px] font-black uppercase tracking-[0.16em]', isMaster ? 'text-gold' : 'text-violet-200')}>{panelTitle}</p>
                <p className="mt-0.5 text-[11px] text-mute">{panelSub}</p>
              </div>
              {navList(() => setOpen(false))}
            </aside>
          </div>
        ) : null}

        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-void/85 px-4 backdrop-blur-xl">
          <button type="button" aria-label="Open menu" className="rounded-xl border border-line p-2 lg:hidden" onClick={() => setOpen(true)}>
            <Icon name="menu" className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className={cx('truncate text-sm font-black tracking-wide', isMaster ? 'text-gold' : 'text-violet-200')}>
              {panelTitle}
            </p>
            <p className="truncate text-[11px] text-mute">
              {admin.name || admin.email} · {panelSub}
            </p>
          </div>
          {can(['notification_management']) ? (
            <Link
              to={`${base}/notifications`}
              className="relative rounded-xl border border-line p-2 text-mute transition hover:text-white"
              aria-label="Admin notifications"
            >
              <Icon name="bell" className="h-5 w-5" />
              {unread ? (
                <span className="absolute -right-1 -top-1 rounded-full bg-gold px-1.5 py-0.5 text-[9px] font-black leading-none text-black">
                  {unread > 99 ? '99+' : unread}
                </span>
              ) : null}
            </Link>
          ) : null}
          <Link to="/" className="hidden rounded-xl border border-line px-3 py-2 text-xs font-semibold text-mute hover:text-white sm:block">
            View Site
          </Link>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-6 pb-16">
          <Outlet context={ctxValue} />
        </main>
      </div>
    </AdminCtx.Provider>
  );
}

export function useAdminOutlet(): AdminCtxValue {
  return useOutletContext<AdminCtxValue>();
}

export function PermissionDenied({ permLabel }: { permLabel?: string }) {
  return (
    <Card className="p-6 text-center">
      <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-rose-500/10 text-rose-300">
        <Icon name="lock" className="h-6 w-6" />
      </div>
      <h2 className="text-lg font-extrabold">Access restricted</h2>
      <p className="mx-auto mt-1 max-w-sm text-sm text-mute">
        {permLabel
          ? `Your sub-admin account does not have the ${permLabel} permission. Ask Gaming HIRU to enable it in Admins & Permissions.`
          : 'Your account does not have permission to view this page.'}
      </p>
    </Card>
  );
}

export function GuardedNotice({ error }: { error?: string | null }) {
  if (!error) return null;
  return <Notice kind="err">{error}</Notice>;
}
