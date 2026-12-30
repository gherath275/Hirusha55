import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api, errMsg, REGIONS } from '../lib/api';
import { Button, Card, Field, Input, Notice, Select, cx } from '../components/ui';

function AuthCard({ title, sub, children, footer }: { title: string; sub?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md py-6 sm:py-10">
      <Card className="p-6 sm:p-7">
        <h1 className="text-2xl font-black tracking-tight">{title}</h1>
        {sub ? <p className="mt-1 text-sm text-mute">{sub}</p> : null}
        <div className="mt-5">{children}</div>
        {footer ? <div className="mt-5 border-t border-line pt-4 text-center text-xs text-mute">{footer}</div> : null}
      </Card>
    </div>
  );
}

export function LoginPage() {
  const nav = useNavigate();
  const loc = useLocation() as { state?: { playerNumber?: string; notice?: string } };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notice = loc.state?.notice || (loc.state?.playerNumber ? `Registration successful! Your Player Number is ${loc.state.playerNumber}. Please log in to continue.` : null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!email.trim() || !password) {
      setError('Please enter your email address and password.');
      return;
    }
    setBusy(true);
    try {
      await api('/auth/login', { method: 'POST', body: { email: email.trim(), password } });
      nav('/dashboard', { replace: true });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Player Login"
      sub="Log in to your YT EVENT player dashboard."
      footer={
        <>
          New to YT EVENT?{' '}
          <Link to="/register" className="font-semibold text-gold hover:underline">
            Create an account
          </Link>
          <span className="mx-1.5 text-line">|</span>
          <Link to="/forgot-password" className="font-semibold text-violet-300 hover:underline">
            Forgot password?
          </Link>
        </>
      }
    >
      {notice ? (
        <div className="mb-4">
          <Notice kind="ok">{notice}</Notice>
        </div>
      ) : null}
      {error ? (
        <div className="mb-4">
          <Notice kind="err">{error}</Notice>
        </div>
      ) : null}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email Address">
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Field label="Password">
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
        </Field>
        <Button type="submit" className="w-full" loading={busy}>
          Log In
        </Button>
      </form>
      <p className="mt-4 text-center text-[11px] text-mute">
        Administrator?{' '}
        <Link to="/admin" className="font-semibold text-violet-300 hover:underline">
          Open the Admin Portal
        </Link>
      </p>
    </AuthCard>
  );
}

export function RegisterPage() {
  const nav = useNavigate();
  const [form, setForm] = useState({
    freeFireId: '',
    gamingName: '',
    email: '',
    password: '',
    confirmPassword: '',
    region: 'India',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [done, setDone] = useState<{ playerNumber: string; message: string } | null>(null);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => nav('/login', { state: { playerNumber: done.playerNumber } }), 6000);
    return () => clearTimeout(id);
  }, [done, nav]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setFieldError(null);
    if (!form.freeFireId.trim()) return setFieldError('Free Fire ID is required.');
    if (!form.gamingName.trim()) return setFieldError('Gaming Name is required.');
    if (!form.email.trim()) return setFieldError('Email Address is required.');
    if (form.password.length < 6) return setFieldError('Password must be at least 6 characters.');
    if (form.password !== form.confirmPassword) return setFieldError('Password confirmation does not match.');
    if (!form.region) return setFieldError('Free Fire Region is required.');
    setBusy(true);
    try {
      const res = await api<{ message: string; playerNumber: string }>('/auth/register', {
        method: 'POST',
        body: {
          freeFireId: form.freeFireId.trim(),
          gamingName: form.gamingName.trim(),
          email: form.email.trim(),
          password: form.password,
          confirmPassword: form.confirmPassword,
          region: form.region,
        },
      });
      setDone({ playerNumber: res.playerNumber, message: res.message || 'Registration successful.' });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AuthCard title="Registration Successful" sub="Welcome to YT EVENT!">
        <div className="space-y-4 text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-300">
            <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12l5 5L20 7" />
            </svg>
          </div>
          <p className="text-sm text-white/85">{done.message}</p>
          <div className="rounded-xl border border-gold/30 bg-gold/5 px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gold">Your Player Number</p>
            <p className="mt-1 font-mono text-2xl font-black tracking-widest text-white">{done.playerNumber}</p>
          </div>
          <p className="text-xs text-mute">Please keep your Player Number safe. Redirecting you to the login page…</p>
          <Button className="w-full" onClick={() => nav('/login', { state: { playerNumber: done.playerNumber } })}>
            Continue to Login
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Player Registration"
      sub="Create your YT EVENT player account to join Free Fire tournaments."
      footer={
        <>
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-gold hover:underline">
            Log in
          </Link>
        </>
      }
    >
      {error ? (
        <div className="mb-4">
          <Notice kind="err">{error}</Notice>
        </div>
      ) : null}
      {fieldError ? (
        <div className="mb-4">
          <Notice kind="warn">{fieldError}</Notice>
        </div>
      ) : null}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Free Fire ID" hint="Must be unique. Used to verify you in-game.">
          <Input value={form.freeFireId} onChange={set('freeFireId')} placeholder="e.g. 1234567890" autoComplete="off" />
        </Field>
        <Field label="Gaming Name" hint="Shown on public player lists and team cards.">
          <Input value={form.gamingName} onChange={set('gamingName')} placeholder="e.g. SHADOWxKILLER" autoComplete="nickname" />
        </Field>
        <Field label="Email Address" hint="Must be unique. Used for login.">
          <Input type="email" value={form.email} onChange={set('email')} placeholder="you@example.com" autoComplete="email" />
        </Field>
        <Field label="Free Fire Region">
          <Select value={form.region} onChange={set('region')}>
            {REGIONS.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password">
            <Input type="password" value={form.password} onChange={set('password')} placeholder="••••••••" autoComplete="new-password" />
          </Field>
          <Field label="Confirm Password">
            <Input type="password" value={form.confirmPassword} onChange={set('confirmPassword')} placeholder="••••••••" autoComplete="new-password" />
          </Field>
        </div>
        <Button type="submit" className="w-full" loading={busy}>
          Register Account
        </Button>
      </form>
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!email.trim()) return setError('Please enter your email address.');
    setBusy(true);
    try {
      const res = await api<{ message: string }>('/auth/forgot-password', { method: 'POST', body: { email: email.trim() } });
      setSent(res.message || 'If that email is registered, a password reset request has been sent to the administrators.');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Forgot Password"
      sub="Request a password reset from the YT EVENT administration."
      footer={
        <Link to="/login" className="font-semibold text-gold hover:underline">
          Back to login
        </Link>
      }
    >
      {sent ? (
        <Notice kind="ok">{sent}</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error ? <Notice kind="err">{error}</Notice> : null}
          <Field label="Email Address" hint="The email you registered with.">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
          </Field>
          <Button type="submit" className="w-full" loading={busy}>
            Request Password Reset
          </Button>
        </form>
      )}
    </AuthCard>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const nav = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!token) return setError('This reset link is missing its token. Please request a new password reset.');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    if (password !== confirmPassword) return setError('Password confirmation does not match.');
    setBusy(true);
    try {
      await api('/auth/reset-password', { method: 'POST', body: { token, password, confirmPassword } });
      setDone(true);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Reset Password" sub="Choose a new password for your YT EVENT account.">
      {done ? (
        <div className="space-y-4 text-center">
          <Notice kind="ok">Your password has been updated. You can now log in with your new password.</Notice>
          <Button className="w-full" onClick={() => nav('/login', { replace: true })}>
            Go to Login
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {!token ? <Notice kind="warn">No reset token was provided in the link. Request a new reset from the login page.</Notice> : null}
          {error ? <Notice kind="err">{error}</Notice> : null}
          <Field label="New Password">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="••••••••" />
          </Field>
          <Field label="Confirm New Password">
            <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" placeholder="••••••••" />
          </Field>
          <Button type="submit" className={cx('w-full')} loading={busy}>
            Update Password
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
