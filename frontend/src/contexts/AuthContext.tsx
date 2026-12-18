import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getAuthMe, setAuthTokenProvider, type AuthUser } from '../services/api';

interface AuthContextValue {
  user: AuthUser | null;
  session: Session | null;
  loading: boolean;
  supabaseConfigured: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<{ needsEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendConfirmation: (email: string) => Promise<void>;
  refreshProfile: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncToken = useCallback((nextSession: Session | null) => {
    setAuthTokenProvider(() => nextSession?.access_token ?? null);
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      setAuthError(null);
      const res = await getAuthMe();
      setUser(res.user);
      return res.user;
    } catch (err) {
      setUser(null);
      const msg = err instanceof Error ? err.message : 'Unable to verify session.';
      setAuthError(msg);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      if (!supabase) {
        // When Supabase env vars are not configured yet, check whether backend allows local session mode
        syncToken(null);
        try {
          const res = await getAuthMe();
          if (active && res.user.auth_mode === 'legacy_session' && !res.supabase_configured) {
            setUser(res.user);
          } else if (active) {
            setUser(null);
          }
        } catch {
          if (active) setUser(null);
        } finally {
          if (active) setLoading(false);
        }
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setSession(data.session);
      syncToken(data.session);
      if (data.session) {
        await refreshProfile();
      } else {
        setUser(null);
      }
      if (active) setLoading(false);
    }

    init();

    if (!supabase) return () => { active = false; };

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      syncToken(nextSession);
      if (nextSession) {
        await refreshProfile();
      } else {
        setUser(null);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [refreshProfile, syncToken]);

  const signIn = async (email: string, password: string) => {
    if (!supabase) {
      throw new Error(
        'Supabase Auth is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.'
      );
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    setSession(data.session);
    syncToken(data.session);
    const verified = await refreshProfile();
    if (!verified) {
      throw new Error('Signed in with Supabase, but backend session verification failed. Restart the FastAPI backend so it loads SUPABASE_URL.');
    }
  };

  const signUp = async (name: string, email: string, password: string) => {
    if (!supabase) {
      throw new Error(
        'Supabase Auth is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.'
      );
    }
    // Note: Never pass role from frontend; backend assigns default 'analyst' role.
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: name.trim() } },
    });
    if (error) throw new Error(error.message);
    if (data.session) {
      setSession(data.session);
      syncToken(data.session);
      await refreshProfile();
      return { needsEmailConfirmation: false };
    }
    return { needsEmailConfirmation: true };
  };

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    syncToken(null);
    setSession(null);
    setUser(null);
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key && (key === 'queryon_session_id' || key.startsWith('queryon_workspace_charts_'))) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // Ignore storage cleanup errors
    }
  };

  const resetPassword = async (email: string) => {
    if (!supabase) {
      throw new Error('Supabase Auth is not configured.');
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    if (error) throw new Error(error.message);
  };

  const resendConfirmation = async (email: string) => {
    if (!supabase) {
      throw new Error('Supabase Auth is not configured.');
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${window.location.origin}/login` },
    });
    if (error) throw new Error(error.message);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        supabaseConfigured: isSupabaseConfigured,
        authError,
        signIn,
        signUp,
        signOut,
        resetPassword,
        resendConfirmation,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider.');
  return ctx;
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--app-bg)] text-[var(--text-secondary)] text-sm font-medium">
        Verifying session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return <>{children}</>;
}

export function AdminRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'admin' || user.auth_mode !== 'jwt') {
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}
