import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

/* ------------------------------- class helper ------------------------------ */

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/* --------------------------------- Button --------------------------------- */

type ButtonProps = {
  children: ReactNode;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  type?: 'button' | 'submit';
  variant?: 'primary' | 'gold' | 'ghost' | 'outline' | 'danger' | 'success';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
  className?: string;
  full?: boolean;
  title?: string;
};

export function Button({
  children,
  onClick,
  type = 'button',
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className = '',
  full = false,
  title,
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-xl font-semibold tracking-wide transition-all duration-150 select-none disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/70 active:scale-[0.98]';
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2.5 text-sm',
    lg: 'px-6 py-3 text-base',
  }[size];
  const variants = {
    primary: 'bg-gradient-to-r from-royal to-royal2 text-white shadow-lg shadow-royal/30 hover:from-royal2 hover:to-royal',
    gold: 'bg-gradient-to-r from-gold to-[#f5b100] text-black shadow-lg shadow-gold/25 hover:brightness-110 font-bold',
    ghost: 'bg-white/5 text-white hover:bg-white/10 border border-white/10',
    outline: 'border border-royal2/60 text-royal2 hover:bg-royal/20 hover:text-white',
    danger: 'bg-red-600/90 text-white hover:bg-red-600',
    success: 'bg-emerald-600/90 text-white hover:bg-emerald-600',
  }[variant];
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled || loading}
      className={cx(base, sizes, variants, full && 'w-full', className)}
    >
      {loading && (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}

/* ---------------------------------- Card ---------------------------------- */

export function Card({
  children,
  className = '',
  glow = false,
}: {
  children: ReactNode;
  className?: string;
  glow?: boolean;
}) {
  return (
    <div
      className={cx(
        'rounded-2xl border border-line/80 bg-panel/90 backdrop-blur-sm',
        glow && 'panel-glow',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHead({
  title,
  sub,
  right,
  icon,
}: {
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 px-4 py-3 sm:px-5">
      <div className="flex items-center gap-3">
        {icon && <div className="text-gold">{icon}</div>}
        <div>
          <div className="text-sm font-bold tracking-wide text-white sm:text-base">{title}</div>
          {sub && <div className="text-xs text-mute">{sub}</div>}
        </div>
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

/* ---------------------------------- Badge --------------------------------- */

const BADGE_STYLES: Record<string, string> = {
  OPEN: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  REGISTRATION_OPEN: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  LIVE: 'bg-red-500/20 text-red-300 border-red-500/50',
  FULL: 'bg-gold/15 text-gold border-gold/40',
  SCHEDULED: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  UPCOMING: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  CLOSED: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  LOCKED: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  REGISTRATION_CLOSED: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  EXPIRED: 'bg-gray-500/15 text-gray-300 border-gray-500/40',
  COMPLETED: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40',
  CANCELLED: 'bg-red-500/15 text-red-300 border-red-500/40',
  DRAFT: 'bg-gray-500/15 text-gray-300 border-gray-500/40',
  PENDING: 'bg-gold/15 text-gold border-gold/40',
  APPROVED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  ACTIVE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  VERIFIED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  VISIBLE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  PUBLISHED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  REJECTED: 'bg-red-500/15 text-red-300 border-red-500/40',
  REVOKED: 'bg-red-500/15 text-red-300 border-red-500/40',
  SUSPENDED: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  BANNED: 'bg-red-500/15 text-red-300 border-red-500/40',
  REMOVED: 'bg-gray-500/15 text-gray-300 border-gray-500/40',
  DISBANDED: 'bg-gray-500/15 text-gray-300 border-gray-500/40',
  HIDDEN: 'bg-gray-500/15 text-gray-300 border-gray-500/40',
  UNVERIFIED: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  ANSWERED: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  MASTER: 'bg-gold/15 text-gold border-gold/40',
  SUB: 'bg-royal/25 text-royal2 border-royal2/40',
  MANUAL_OPEN_PERMANENT: 'bg-gold/15 text-gold border-gold/40',
  MANUAL_OPEN_TEMPORARY: 'bg-gold/15 text-gold border-gold/40',
  FORCE_LOCKED: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  FOLLOW_SCHEDULE: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
};

export function Badge({ status, label, className = '' }: { status?: string; label?: string; className?: string }) {
  const key = String(status || '').toUpperCase();
  const style = BADGE_STYLES[key] || 'bg-white/8 text-white/80 border-white/15';
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap',
        style,
        className,
      )}
    >
      {label || String(status || '—').replaceAll('_', ' ')}
    </span>
  );
}

/* ------------------------------- form inputs ------------------------------ */

export const inputCls =
  'w-full rounded-xl border border-line bg-void/70 px-3.5 py-2.5 text-sm text-white placeholder-mute/60 outline-none transition focus:border-royal2 focus:ring-2 focus:ring-royal/40 disabled:opacity-50';

export function Field({
  label,
  hint,
  children,
  className = '',
}: {
  label?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1.5 block text-xs font-semibold tracking-wide text-mute">{label}</span>}
      {children}
      {hint && <span className="mt-1 block text-[11px] text-mute/80">{hint}</span>}
    </label>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const { className = '', ...rest } = props;
  return <input {...rest} className={cx(inputCls, className)} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { className = '', ...rest } = props;
  return <textarea {...rest} className={cx(inputCls, 'min-h-[96px] resize-y', className)} />;
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const { className = '', children, ...rest } = props;
  return (
    <select {...rest} className={cx(inputCls, 'appearance-none pr-8', className)}>
      {children}
    </select>
  );
}

/* ---------------------------------- Modal --------------------------------- */

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cx(
          'anim-in max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-line bg-panel shadow-2xl sm:rounded-2xl scroll-thin',
          wide ? 'sm:max-w-3xl' : 'sm:max-w-lg',
        )}
      >
        <div className="flex items-center justify-between border-b border-line/70 px-5 py-3.5">
          <div className="text-sm font-bold tracking-wide text-white">{title}</div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-mute hover:bg-white/10 hover:text-white" aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line/70 px-5 py-3.5">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------------------------------- Toast --------------------------------- */

type ToastItem = { id: number; message: string; kind: 'ok' | 'err' | 'info' };
let toastListener: ((t: ToastItem) => void) | null = null;
let toastSeq = 1;

export function toast(message: string, kind: 'ok' | 'err' | 'info' = 'ok') {
  const item = { id: toastSeq++, message, kind };
  if (toastListener) toastListener(item);
}

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    toastListener = (t) => {
      setItems((prev) => [...prev.slice(-3), t]);
      setTimeout(() => setItems((prev) => prev.filter((x) => x.id !== t.id)), 3800);
    };
    return () => {
      toastListener = null;
    };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[200] flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <div
          key={t.id}
          className={cx(
            'anim-in pointer-events-auto max-w-md rounded-xl border px-4 py-2.5 text-sm font-medium shadow-2xl backdrop-blur',
            t.kind === 'ok' && 'border-emerald-500/50 bg-emerald-900/80 text-emerald-100',
            t.kind === 'err' && 'border-red-500/50 bg-red-900/80 text-red-100',
            t.kind === 'info' && 'border-royal2/50 bg-panel2/95 text-white',
          )}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------- misc helpers ----------------------------- */

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-mute">
      <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-royal2 border-t-transparent" />
      {label && <span className="text-sm">{label}</span>}
    </div>
  );
}

export function Empty({ title, sub, icon, action }: { title: string; sub?: string; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      {icon && <div className="text-3xl opacity-70">{icon}</div>}
      <div className="text-sm font-semibold text-white/85">{title}</div>
      {sub && <div className="max-w-sm text-xs text-mute">{sub}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'ok' | 'err' | 'warn'; children: ReactNode }) {
  const styles = {
    info: 'border-sky-500/40 bg-sky-500/10 text-sky-100',
    ok: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100',
    err: 'border-red-500/40 bg-red-500/10 text-red-100',
    warn: 'border-gold/40 bg-gold/10 text-yellow-100',
  }[kind];
  return <div className={cx('rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed', styles)}>{children}</div>;
}

export function StatTile({
  label,
  value,
  sub,
  accent = 'royal',
  icon,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  accent?: 'royal' | 'gold' | 'green' | 'red' | 'sky';
  icon?: ReactNode;
}) {
  const ring = {
    royal: 'from-royal/30 to-royal2/10 border-royal2/40 text-royal2',
    gold: 'from-gold/25 to-gold/5 border-gold/40 text-gold',
    green: 'from-emerald-500/25 to-emerald-500/5 border-emerald-500/40 text-emerald-300',
    red: 'from-red-500/25 to-red-500/5 border-red-500/40 text-red-300',
    sky: 'from-sky-500/25 to-sky-500/5 border-sky-500/40 text-sky-300',
  }[accent];
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-mute">{label}</div>
          <div className="mt-1 truncate text-2xl font-black text-white">{value}</div>
          {sub && <div className="mt-0.5 text-[11px] text-mute">{sub}</div>}
        </div>
        {icon && (
          <div className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-gradient-to-br', ring)}>
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ key: string; label: string; badge?: ReactNode }>;
  active: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="scroll-thin flex gap-1 overflow-x-auto rounded-xl border border-line/70 bg-void/60 p-1">
      {tabs.map((t) => (
        <button
          key={t.key}
          onClick={() => onChange(t.key)}
          className={cx(
            'flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold tracking-wide transition',
            active === t.key ? 'bg-gradient-to-r from-royal to-royal2 text-white shadow' : 'text-mute hover:bg-white/5 hover:text-white',
          )}
        >
          {t.label}
          {t.badge !== undefined && t.badge !== null && (
            <span className="rounded-full bg-black/30 px-1.5 py-0.5 text-[10px] font-bold">{t.badge}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------- data hook ------------------------------- */

export function useAsync<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const reload = useCallback(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    loaderRef
      .current()
      .then((res) => {
        if (alive) setData(res);
      })
      .catch((e) => {
        if (alive) setError(e?.message || 'Failed to load.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const cancel = reload();
    return cancel;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const setDataSafe = useCallback((v: T) => setData(v), []);
  return useMemo(() => ({ data, error, loading, reload, setData: setDataSafe }), [data, error, loading, reload, setDataSafe]);
}

/* ------------------------------ Confirm dialog ---------------------------- */

export function useConfirm() {
  const [state, setState] = useState<{
    open: boolean;
    title: string;
    body?: ReactNode;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm?: () => void;
  }>({ open: false, title: '' });

  const ask = useCallback(
    (opts: { title: string; body?: ReactNode; confirmLabel?: string; danger?: boolean; onConfirm: () => void }) => {
      setState({ ...opts, open: true });
    },
    [],
  );

  const dialog = (
    <Modal
      open={state.open}
      onClose={() => setState((s) => ({ ...s, open: false }))}
      title={state.title}
      footer={
        <>
          <Button variant="ghost" onClick={() => setState((s) => ({ ...s, open: false }))}>
            Cancel
          </Button>
          <Button
            variant={state.danger ? 'danger' : 'primary'}
            onClick={() => {
              const fn = state.onConfirm;
              setState((s) => ({ ...s, open: false }));
              fn?.();
            }}
          >
            {state.confirmLabel || 'Confirm'}
          </Button>
        </>
      }
    >
      <div className="text-sm leading-relaxed text-white/85">{state.body}</div>
    </Modal>
  );

  return { ask, dialog };
}

/* ------------------------------ section badge ----------------------------- */

export function SectionStatusCard({
  title,
  status,
  statusLabel,
  detail,
  listVisible,
  extra,
}: {
  title: string;
  status: string;
  statusLabel?: string;
  detail?: string;
  listVisible?: boolean;
  extra?: ReactNode;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-bold tracking-wide text-white">{title}</div>
          <Badge status={status} label={statusLabel} className="mt-1.5" />
        </div>
        {listVisible !== null && listVisible !== undefined && (
          <Badge status={listVisible ? 'VISIBLE' : 'HIDDEN'} label={listVisible ? 'List Visible' : 'List Hidden'} />
        )}
      </div>
      {detail && <div className="mt-2 text-xs leading-relaxed text-mute">{detail}</div>}
      {extra && <div className="mt-3">{extra}</div>}
    </Card>
  );
}
