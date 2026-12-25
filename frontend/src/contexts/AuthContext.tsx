import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { Profile } from '../types';

export type ProfileStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'error';

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  profileStatus: ProfileStatus;
  profileError: string | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileStatus, setProfileStatus] = useState<ProfileStatus>('idle');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [sessionLoading, setSessionLoading] = useState(isSupabaseConfigured);
  const activeFetchIdRef = useRef(0);

  const fetchProfileForUser = useCallback(async (uid: string) => {
    if (!isSupabaseConfigured) return null;
    const fetchId = ++activeFetchIdRef.current;
    await Promise.resolve();
    if (fetchId !== activeFetchIdRef.current) return null;
    setProfileStatus('loading');
    setProfileError(null);

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, role, full_name, phone, avatar_url')
        .eq('id', uid)
        .maybeSingle();

      if (fetchId !== activeFetchIdRef.current) return null;

      if (error) {
        setProfile(null);
        setProfileStatus('error');
        setProfileError(error.message);
        return null;
      }

      const resolved = (data as Profile) ?? null;
      setProfile(resolved);
      setProfileStatus(resolved ? 'ready' : 'missing');
      return resolved;
    } catch (err) {
      if (fetchId !== activeFetchIdRef.current) return null;
      setProfile(null);
      setProfileStatus('error');
      setProfileError(err instanceof Error ? err.message : 'Unable to load profile.');
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return;
    }

    let active = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!active) return;
      setUser(session?.user ?? null);
      setSessionLoading(false);
    });

    // Keep auth event handler lightweight; profile loading runs in the user?.id effect below
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      setSessionLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    if (!user) {
      activeFetchIdRef.current += 1;
      void Promise.resolve().then(() => {
        setProfile(null);
        setProfileStatus('idle');
        setProfileError(null);
      });
      return;
    }
    void Promise.resolve().then(() => fetchProfileForUser(user.id));
  }, [user, fetchProfileForUser]);

  const refreshProfile = useCallback(async () => {
    if (user) await fetchProfileForUser(user.id);
  }, [user, fetchProfileForUser]);

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    activeFetchIdRef.current += 1;
    setUser(null);
    setProfile(null);
    setProfileStatus('idle');
    setProfileError(null);
  }, []);

  const loading =
    sessionLoading ||
    (Boolean(user) && (profileStatus === 'idle' || profileStatus === 'loading'));

  return (
    <AuthContext.Provider
      value={{ user, profile, profileStatus, profileError, loading, refreshProfile, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
