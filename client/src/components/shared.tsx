import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, errMsg, fmtDateTime, relTime, youtubeId, type Section } from '../lib/api';
import { Badge, Button, Card, Empty, Notice, Spinner, TextArea, cx, toast } from './ui';

export function PageHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{title}</h1>
        {sub ? <p className="mt-1 text-sm text-mute">{sub}</p> : null}
      </div>
      {right ? <div className="flex flex-wrap gap-2">{right}</div> : null}
    </div>
  );
}

/** Live countdown. Purely informational — the backend always re-checks schedules. */
export function Countdown({ to, prefix = '' }: { to?: string | null; prefix?: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, []);
  if (!to) return null;
  const ms = Date.parse(to) - Date.now();
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return <span className="font-semibold text-rose-300">{prefix}finished</span>;
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return (
    <span className="tabular-nums">
      {prefix}
      {d > 0 ? `${d}d ` : ''}
      {h}h {m}m {s}s
    </span>
  );
}

export function YouTubeEmbed({ url, title }: { url?: string; title?: string }) {
  const id = youtubeId(url || '');
  if (!id) return null;
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black ring-1 ring-line">
      <iframe
        className="absolute inset-0 h-full w-full"
        src={`https://www.youtube-nocookie.com/embed/${id}`}
        title={title || 'YT EVENT video'}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}

export type EventView = {
  id: string;
  title: string;
  description?: string;
  bannerUrl?: string;
  gameMode?: string;
  category?: string;
  prizeInfo?: string;
  rules?: string;
  youtubeUrl?: string;
  startAt?: string;
  endAt?: string;
  status: string;
  statusLabel?: string;
  registrationStatus?: string;
  participantCount?: number;
  maxParticipants?: number;
  manualStatus?: string;
};

export function EventCard({ event, to }: { event: EventView; to: string }) {
  return (
    <Link to={to} className="group block">
      <Card className="h-full overflow-hidden p-0 transition hover:border-gold/40 hover:shadow-xl hover:shadow-black/40">
        <div className="relative aspect-video w-full overflow-hidden bg-panel2">
          {event.bannerUrl ? (
            <img src={event.bannerUrl} alt={event.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
          ) : (
            <div className="grid h-full w-full place-items-center text-4xl font-black tracking-tighter text-white/10">YT EVENT</div>
          )}
          <div className="absolute left-3 top-3 flex flex-wrap gap-2">
            <Badge status={event.status} label={event.statusLabel || event.status} />
          </div>
        </div>
        <div className="space-y-2 p-4">
          <h3 className="truncate text-base font-extrabold">{event.title}</h3>
          <p className="line-clamp-2 text-xs text-mute">{event.description || 'Free Fire tournament hosted by YT EVENT.'}</p>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-mute">
            <span>{fmtDateTime(event.startAt)}</span>
            {event.gameMode ? <span className="rounded bg-white/5 px-1.5 py-0.5">{event.gameMode}</span> : null}
            {typeof event.participantCount === 'number' ? (
              <span>
                {event.participantCount}
                {event.maxParticipants ? `/${event.maxParticipants}` : ''} joined
              </span>
            ) : null}
          </div>
        </div>
      </Card>
    </Link>
  );
}

export type TeamMemberView = { playerNumber: string; gamingName: string; role?: string; joinedAt?: string };
export type TeamView = {
  id: string;
  kind?: string;
  name: string;
  code?: string;
  guildId?: string;
  guildName?: string;
  leaderPlayerNumber?: string;
  leaderGamingName?: string;
  capacity?: number;
  memberCount?: number;
  status?: string;
  codeJoin?: boolean;
  openJoin?: boolean;
  members?: TeamMemberView[];
  createdAt?: string;
  pendingCount?: number;
};

const KIND_LABEL: Record<string, string> = { DUO: 'Duo Team', SQUAD: 'Squad Team', GUILD: 'Guild Team' };

export function TeamCard({
  team,
  showCode = false,
  footer,
  highlight,
}: {
  team: TeamView;
  showCode?: boolean;
  footer?: ReactNode;
  highlight?: boolean;
}) {
  const members = team.members || [];
  const capacity = team.capacity ?? members.length;
  const memberCount = team.memberCount ?? members.length;
  const full = team.status === 'FULL' || memberCount >= capacity;
  const statusLabel = team.status === 'DISBANDED' ? 'DISBANDED' : full ? 'FULL' : 'OPEN';
  return (
    <Card className={cx('p-4', highlight && 'border-gold/40 shadow-lg shadow-gold/10')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-base font-extrabold">{team.name}</h3>
            {team.guildName ? (
              <span className="rounded bg-gold/10 px-1.5 py-0.5 text-[10px] font-bold text-gold">{team.guildName}</span>
            ) : null}
          </div>
          <p className="mt-0.5 text-[11px] uppercase tracking-wider text-mute">
            {KIND_LABEL[team.kind || 'DUO'] || 'Team'} · {memberCount}/{capacity}
          </p>
        </div>
        <Badge status={full ? 'FULL' : 'OPEN'} label={statusLabel} />
      </div>
      <div className="mt-3 grid gap-1.5">
        {members.map((m) => (
          <div key={m.playerNumber} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-3 py-2 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate font-semibold">{m.gamingName}</span>
              {m.role === 'LEADER' ? (
                <span className="shrink-0 rounded bg-gold/15 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-gold">Leader</span>
              ) : null}
            </span>
            <span className="font-mono text-[11px] text-mute">{m.playerNumber}</span>
          </div>
        ))}
        {Array.from({ length: Math.max(0, capacity - memberCount) }).map((_, i) => (
          <div key={`slot-${i}`} className="flex items-center justify-center rounded-lg border border-dashed border-line px-3 py-2 text-xs text-mute">
            Open slot
          </div>
        ))}
      </div>
      {showCode && team.code ? (
        <div className="mt-3 flex items-center justify-between rounded-lg border border-gold/25 bg-gold/5 px-3 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-gold">Team Code</span>
          <span className="font-mono text-sm font-bold tracking-widest">{team.code}</span>
        </div>
      ) : null}
      {footer ? <div className="mt-3 flex flex-wrap gap-2">{footer}</div> : null}
    </Card>
  );
}

export type GuildView = {
  id: string;
  name: string;
  tag?: string;
  description?: string;
  leaderPlayerNumber?: string;
  leaderGamingName?: string;
  memberCount?: number;
  verifiedCount?: number;
  members?: { playerNumber: string; gamingName: string; role?: string; verificationStatus?: string; joinedAt?: string }[];
  teams?: TeamView[];
  createdAt?: string;
};

export function GuildCard({ guild }: { guild: GuildView }) {
  const members = guild.members || [];
  const teams = guild.teams || [];
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-base font-extrabold">{guild.name}</h3>
            {guild.tag ? <span className="rounded bg-royal/25 px-1.5 py-0.5 text-[10px] font-bold text-violet-200">[{guild.tag}]</span> : null}
          </div>
          {guild.description ? <p className="mt-1 text-xs text-mute">{guild.description}</p> : null}
        </div>
        <span className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-mute">
          {members.length} member{members.length === 1 ? '' : 's'}
        </span>
      </div>
      {guild.leaderGamingName ? (
        <p className="mt-2 text-xs text-mute">
          Leader: <span className="font-semibold text-white">{guild.leaderGamingName}</span>
        </p>
      ) : null}
      {members.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {members.map((m) => (
            <span
              key={m.playerNumber}
              className={cx(
                'rounded-lg px-2 py-1 text-[11px] font-semibold',
                m.verificationStatus === 'VERIFIED' ? 'bg-emerald-500/10 text-emerald-200' : 'bg-white/5 text-mute',
              )}
            >
              {m.gamingName}
              {m.role === 'LEADER' ? ' · Leader' : ''}
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-xs text-mute">No members yet.</p>
      )}
      {teams.length ? (
        <p className="mt-3 text-xs text-mute">
          Guild teams: <span className="font-semibold text-white">{teams.length}</span>
        </p>
      ) : null}
    </Card>
  );
}

export type SectionList = {
  section: Section;
  visible: boolean;
  registrationStatus?: string;
  items: unknown[];
};

export function ListResults({ section, listed }: { section: Section; listed: SectionList | null }) {
  if (!listed) return null;
  if (!listed.visible) {
    return <Notice kind="warn">This player list is currently hidden by the administrator.</Notice>;
  }
  if (!listed.items.length) {
    return <Empty title="No entries yet" sub="Registrations will appear here once players join." icon="lists" />;
  }
  if (section === 'SOLO') {
    const items = listed.items as { playerNumber: string; gamingName: string; joinedAt?: string }[];
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {items.map((p, i) => (
          <div key={p.playerNumber} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-panel2 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="w-6 shrink-0 text-center font-mono text-xs text-mute">{i + 1}</span>
              <span className="truncate text-sm font-semibold">{p.gamingName}</span>
            </div>
            <span className="font-mono text-[11px] text-gold">{p.playerNumber}</span>
          </div>
        ))}
      </div>
    );
  }
  if (section === 'GUILD') {
    const items = listed.items as GuildView[];
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((g) => (
          <GuildCard key={g.id} guild={g} />
        ))}
      </div>
    );
  }
  const items = listed.items as TeamView[];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((t) => (
        <TeamCard key={t.id} team={t} />
      ))}
    </div>
  );
}

/* ------------------------------ POST FEED ------------------------------ */

export type PostView = {
  id: string;
  title?: string;
  body?: string;
  content?: string;
  description?: string;
  type?: string;
  imageUrl?: string;
  youtubeUrl?: string;
  youtubeId?: string;
  pinned?: boolean;
  commentsDisabled?: boolean;
  commentCount?: number;
  createdAt?: string;
};

type CommentView = {
  id: string;
  parentId?: string;
  playerNumber: string;
  gamingName: string;
  body: string;
  createdAt?: string;
};

const POST_TYPE_LABELS: Record<string, string> = {
  VIDEO: 'VIDEO',
  POSTER: 'POSTER',
  IMAGE: 'IMAGE',
  ANNOUNCEMENT: 'ANNOUNCEMENT',
  RESULT: 'RESULTS',
  RESULTS: 'RESULTS',
  MESSAGE: 'MESSAGE',
  SPECIAL: 'SPECIAL',
  POST: 'POST',
  TEXT: 'POST',
};

function PostCard({
  post,
  commentsBase,
  currentPlayerNumber,
  canInteract,
}: {
  post: PostView;
  commentsBase: '/posts' | '/player/posts';
  currentPlayerNumber?: string;
  canInteract: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<CommentView[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentView | null>(null);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(post.commentCount ?? 0);
  const [error, setError] = useState<string | null>(null);
  const disabled = post.commentsDisabled === true;
  const body = post.body || post.content || post.description || '';
  const yt = post.youtubeId || (post.youtubeUrl ? youtubeId(post.youtubeUrl) : '') || '';
  const showImage = !!post.imageUrl && !yt;

  async function loadComments() {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ comments: CommentView[] }>(`${commentsBase}/${post.id}/comments`);
      setComments(res.comments || []);
      setCount(res.comments?.length ?? 0);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && comments === null) void loadComments();
  }

  async function submit() {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${commentsBase}/${post.id}/comments`, {
        method: 'POST',
        body: { body: value, parentId: replyTo?.id || '' },
      });
      setText('');
      setReplyTo(null);
      await loadComments();
      toast('Comment posted');
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function removeComment(id: string) {
    try {
      await api(`/player/comments/${id}`, { method: 'DELETE' });
      await loadComments();
      setCount((c) => Math.max(0, c - 1));
      toast('Comment deleted');
    } catch (e) {
      setError(errMsg(e));
    }
  }

  const roots = (comments || []).filter((c) => !c.parentId);

  function CommentItem({ c, depth = 0 }: { c: CommentView; depth?: number }) {
    const replies = (comments || []).filter((r) => r.parentId === c.id);
    const mine = !!currentPlayerNumber && c.playerNumber === currentPlayerNumber;
    return (
      <div className={cx('space-y-2', depth > 0 && 'ml-5 border-l border-line pl-3')}>
        <div className="rounded-lg bg-white/[0.03] px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold">
              {c.gamingName} <span className="font-mono text-[10px] font-normal text-mute">{c.playerNumber}</span>
            </span>
            <span className="text-[10px] text-mute">{relTime(c.createdAt)}</span>
          </div>
          <p className="mt-1 whitespace-pre-line break-words text-sm text-white/90">{c.body}</p>
          {canInteract && !disabled ? (
            <div className="mt-1.5 flex gap-3 text-[11px]">
              {depth === 0 ? (
                <button type="button" className="text-violet-300 hover:text-violet-200" onClick={() => setReplyTo(c)}>
                  Reply
                </button>
              ) : null}
              {mine ? (
                <button type="button" className="text-rose-300 hover:text-rose-200" onClick={() => void removeComment(c.id)}>
                  Delete
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {replies.length ? (
          <div className="space-y-2">
            {replies.map((r) => (
              <CommentItem key={r.id} c={r} depth={depth + 1} />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        {post.pinned ? <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-gold">Pinned</span> : null}
        {post.type ? (
          <span className="rounded bg-royal/30 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-200">
            {POST_TYPE_LABELS[post.type] || post.type}
          </span>
        ) : null}
        <h3 className="min-w-0 flex-1 truncate text-base font-extrabold">{post.title || 'YT EVENT update'}</h3>
        <span className="text-[11px] text-mute">{relTime(post.createdAt)}</span>
      </div>
      <div className="space-y-3 px-4 py-4">
        {yt ? <YouTubeEmbed url={post.youtubeUrl || yt} title={post.title} /> : null}
        {showImage ? (
          <img src={post.imageUrl} alt={post.title || 'YT EVENT'} className="aspect-video w-full rounded-xl object-cover ring-1 ring-line" loading="lazy" />
        ) : null}
        {body ? <p className="whitespace-pre-line break-words text-sm leading-relaxed text-white/85">{body}</p> : null}
      </div>
      <div className="border-t border-line px-4 py-2.5">
        <button type="button" onClick={toggle} className="text-xs font-semibold text-violet-300 hover:text-violet-200">
          {open ? 'Hide comments' : `Comments (${count})`}
        </button>
        {open ? (
          <div className="mt-3 space-y-3">
            {loading ? (
              <div className="flex justify-center py-3">
                <Spinner label="Loading comments…" />
              </div>
            ) : null}
            {error ? <Notice kind="err">{error}</Notice> : null}
            {disabled ? <p className="text-xs text-mute">Comments are disabled for this post.</p> : null}
            {!loading && comments && !roots.length ? <p className="text-xs text-mute">No comments yet. Be the first to comment.</p> : null}
            {roots.map((c) => (
              <CommentItem key={c.id} c={c} />
            ))}
            {canInteract && !disabled ? (
              <div className="space-y-2 rounded-xl border border-line bg-panel2 p-3">
                {replyTo ? (
                  <div className="flex items-center justify-between text-[11px] text-mute">
                    <span>Replying to {replyTo.gamingName}</span>
                    <button type="button" className="text-rose-300" onClick={() => setReplyTo(null)}>
                      Cancel
                    </button>
                  </div>
                ) : null}
                <TextArea
                  rows={2}
                  value={text}
                  maxLength={1000}
                  placeholder={replyTo ? 'Write a reply…' : 'Write a comment…'}
                  onChange={(e) => setText(e.target.value)}
                />
                <div className="flex justify-end">
                  <Button size="sm" loading={busy} disabled={!text.trim()} onClick={() => void submit()}>
                    {replyTo ? 'Post reply' : 'Post comment'}
                  </Button>
                </div>
              </div>
            ) : null}
            {!canInteract && !disabled ? <p className="text-[11px] text-mute">Log in as a player to join the conversation.</p> : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

export function PostFeed({
  posts,
  commentsBase,
  currentPlayerNumber,
  canInteract = false,
  emptyLabel,
}: {
  posts: PostView[];
  commentsBase: '/posts' | '/player/posts';
  currentPlayerNumber?: string;
  canInteract?: boolean;
  emptyLabel?: string;
}) {
  if (!posts.length) {
    return <Empty title="No posts yet" sub={emptyLabel || 'Announcements, videos and results will appear here.'} icon="comment" />;
  }
  return (
    <div className="space-y-5">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} commentsBase={commentsBase} currentPlayerNumber={currentPlayerNumber} canInteract={canInteract} />
      ))}
    </div>
  );
}
