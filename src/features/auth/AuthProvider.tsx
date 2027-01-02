import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { useLiveRefresh } from '../../lib/useLiveRefresh';
import { AuthContext, type AuthState, type Profile } from './auth-context';

function profileFromUser(user: { id: string; email?: string; user_metadata?: Record<string, unknown> } | null): Profile | null {
  if (!user) return null;
  const meta = user.user_metadata ?? {};
  return {
    id: user.id,
    name: (meta.full_name as string) || (meta.name as string) || user.email || 'User',
    role: 'user',
    coin_balance: 0,
    is_blocked: false,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  const refreshProfile = async () => {
    const client = supabase;
    if (!client) return;
    const { data: userData } = await client.auth.getUser();
    const user = userData.user ?? null;
    if (!user) {
      setProfile(null);
      return;
    }
    const { data, error } = await client
      .from('profiles')
      .select('id,name,role,coin_balance,is_blocked')
      .eq('id', user.id)
      .maybeSingle();

    if (!error && data) {
      setProfile(data as Profile);
    } else {
      setProfile(profileFromUser(user as any));
    }
  };

  useEffect(() => {
    const client = supabase;
    if (!client) return;

    let mounted = true;
    const init = async () => {
      const { data } = await client.auth.getSession();
      if (!mounted) return;
      setSession(data.session ?? null);
      if (data.session?.user) {
        const { data: profileData, error } = await client
          .from('profiles')
          .select('id,name,role,coin_balance,is_blocked')
          .eq('id', data.session.user.id)
          .maybeSingle();
        if (!mounted) return;
        if (!error && profileData) setProfile(profileData as Profile);
        else setProfile(profileFromUser(data.session.user as any));
      }
      if (mounted) setLoading(false);
    };
    void init();

    const { data: sub } = client.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (newSession?.user) {
        void (async () => {
          const { data: profileData, error } = await client
            .from('profiles')
            .select('id,name,role,coin_balance,is_blocked')
            .eq('id', newSession.user.id)
            .maybeSingle();
          if (!error && profileData) setProfile(profileData as Profile);
          else setProfile(profileFromUser(newSession.user as any));
        })();
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useLiveRefresh(() => {
    void refreshProfile();
  }, Boolean(isSupabaseConfigured && session?.user));

  const value = useMemo<AuthState>(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      session,
      user: session?.user ?? null,
      profile,
      isAdmin: profile?.role === 'admin',
      refreshProfile,
      signInWithGoogle: async () => {
        const client = supabase;
        if (!client) return { error: 'Supabase is not configured yet.' };
        const { error } = await client.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: window.location.origin,
            queryParams: {
              prompt: 'select_account consent',
            },
          },
        });
        return error ? { error: error.message } : {};
      },
      signOut: async (options) => {
        const client = supabase;
        if (!client) return;
        await client.auth.signOut({ scope: 'local' });
        setSession(null);
        setProfile(null);

        // Clear app-owned saved user state. Theme preference is intentionally kept.
        Object.keys(localStorage).forEach((key) => {
          if (key.startsWith('couponloop:')) localStorage.removeItem(key);
        });
        Object.keys(sessionStorage).forEach((key) => {
          if (key.startsWith('couponloop:')) sessionStorage.removeItem(key);
        });

        const target = options?.redirectTo && options.redirectTo.startsWith('/')
          ? options.redirectTo
          : '/';
        window.location.replace(window.location.origin + target);
      },
    }),
    [loading, session, profile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
