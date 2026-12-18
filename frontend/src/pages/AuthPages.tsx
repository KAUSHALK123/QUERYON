import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertTriangle, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { QueryonLogo } from '../components/QueryonLogo';
import { useAuth } from '../contexts/AuthContext';

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#06090F] text-[#F2F4F4] p-3 sm:p-5 flex items-center justify-center">
      <div
        className="relative w-full max-w-md rounded-[28px] border border-white/12 bg-[#0B101B] p-7 sm:p-9 shadow-[0_28px_80px_rgba(0,0,0,0.65)] overflow-hidden"
        style={{
          backgroundImage:
            'radial-gradient(85% 60% at 50% 0%, rgba(168, 42, 74, 0.22) 0%, transparent 70%), ' +
            'radial-gradient(70% 60% at 0% 100%, rgba(37, 139, 135, 0.18) 0%, transparent 70%)',
        }}
      >
        <div className="flex items-center justify-between mb-6">
          <Link to="/" className="flex items-center gap-2.5">
            <QueryonLogo className="w-7 h-7" />
            <span className="font-cursive text-2xl font-bold text-white">Queryon</span>
          </Link>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-white/55">
            <Lock className="w-3 h-3" />
            Supabase Auth
          </span>
        </div>

        <h1 className="text-2xl font-extrabold tracking-tight text-white">{title}</h1>
        <p className="mt-1.5 text-sm text-white/60">{subtitle}</p>

        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

function SupabaseConfigNotice() {
  return (
    <div className="mb-5 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 leading-relaxed">
      <div className="flex items-center gap-2 font-bold text-amber-300 mb-1">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        Supabase configuration required
      </div>
      Add <code className="text-white">VITE_SUPABASE_URL</code> and{' '}
      <code className="text-white">VITE_SUPABASE_ANON_KEY</code> to{' '}
      <code className="text-white">frontend/.env</code>, and{' '}
      <code className="text-white">SUPABASE_URL</code> /{' '}
      <code className="text-white">SUPABASE_JWT_SECRET</code> to <code className="text-white">.env</code>.
    </div>
  );
}

export function LoginPage() {
  const { user, supabaseConfigured, authError, signIn, resetPassword, resendConfirmation } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [confirmSent, setConfirmSent] = useState(false);

  if (user) {
    return <Navigate to="/app" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async () => {
    setError(null);
    setResetSent(false);
    if (!email.trim()) {
      setError('Enter your email address first to send a password reset link.');
      return;
    }
    try {
      await resetPassword(email.trim());
      setResetSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to access your datasets, analyses, and charts."
    >
      {!supabaseConfigured && <SupabaseConfigNotice />}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-white/75 mb-1.5">Email</label>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="analyst@company.com"
            className="w-full rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#D2F45C]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-semibold text-white/75">Password</label>
            {supabaseConfigured && (
              <button
                type="button"
                onClick={handleReset}
                className="text-xs font-medium text-[#52CBD8] hover:underline"
              >
                Forgot password?
              </button>
            )}
          </div>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2.5 pr-10 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#D2F45C]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {(error || authError) && (
          <div className="rounded-xl border border-red-400/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 space-y-2">
            <div>{error || authError}</div>
            {(error || authError || '').toLowerCase().includes('not confirmed') && email.trim() && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await resendConfirmation(email.trim());
                    setConfirmSent(true);
                    setError(null);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Could not resend confirmation email.');
                  }
                }}
                className="underline font-semibold text-[#D2F45C]"
              >
                Resend confirmation email
              </button>
            )}
          </div>
        )}
        {confirmSent && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            Confirmation email resent to {email}. Click the link in your inbox (or disable Confirm Email in Supabase Dashboard).
          </div>
        )}
        {resetSent && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            Password reset link sent to {email}. Check your inbox.
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl py-2.5 text-sm font-bold bg-[#D2F45C] text-[#202020] hover:brightness-95 transition disabled:opacity-60 flex items-center justify-center gap-2"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          Sign in
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-white/60">
        Don&apos;t have an account?{' '}
        <Link to="/register" className="font-semibold text-[#D2F45C] hover:underline">
          Create one
        </Link>
      </p>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { user, supabaseConfigured, signUp } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState(false);

  if (user) {
    return <Navigate to="/app" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !email.trim() || !password) {
      setError('All fields are required.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await signUp(name.trim(), email.trim(), password);
      if (res.needsEmailConfirmation) {
        setVerifyNotice(true);
      } else {
        navigate('/app', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="New accounts start with the Analyst role for dataset exploration."
    >
      {!supabaseConfigured && <SupabaseConfigNotice />}

      {verifyNotice ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 text-sm text-emerald-200">
            Account created! Please check <strong>{email}</strong> to verify your email address,
            then sign in.
          </div>
          <Link
            to="/login"
            className="block w-full text-center rounded-xl py-2.5 text-sm font-bold bg-[#D2F45C] text-[#202020]"
          >
            Go to Sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-white/75 mb-1.5">Full name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Alex Rivera"
              className="w-full rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#D2F45C]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-white/75 mb-1.5">Email</label>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="analyst@company.com"
              className="w-full rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#D2F45C]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-white/75 mb-1.5">Password</label>
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#D2F45C]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-white/75 mb-1.5">Confirm password</label>
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Repeat password"
              className="w-full rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#D2F45C]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-400/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl py-2.5 text-sm font-bold bg-[#D2F45C] text-[#202020] hover:brightness-95 transition disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            Create Analyst account
          </button>
        </form>
      )}

      <p className="mt-5 text-center text-xs text-white/60">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-[#D2F45C] hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
