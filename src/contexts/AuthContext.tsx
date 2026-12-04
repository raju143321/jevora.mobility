import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabase';
import { getEnvConfig } from '../config/env';
import type { PaymentMethod, UserRole } from '../types/domain';

export interface UserProfile {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  preferredPaymentMethod: PaymentMethod;
  pushEnabled: boolean;
}

interface AuthContextValue {
  isConfigured: boolean;
  phoneAuthEnabled: boolean | null;
  googleAuthEnabled: boolean | null;
  schemaReady: boolean | null;
  loading: boolean;
  session: Session | null;
  user: User | null;
  role: UserRole | null;
  profile: UserProfile | null;
  authError: string | null;
  sendMobileOtp: (phoneE164: string, fullName?: string, requestedRole?: 'passenger' | 'captain') => Promise<void>;
  verifyMobileOtp: (phoneE164: string, token: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    fullName?: string,
    requestedRole?: 'passenger' | 'captain'
  ) => Promise<{ needsEmailConfirmation: boolean }>;
  signInWithGoogle: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { isSupabaseConfigured, supabaseUrl, supabaseAnonKey } = getEnvConfig();
  const [loading, setLoading] = useState(true);
  const [phoneAuthEnabled, setPhoneAuthEnabled] = useState<boolean | null>(null);
  const [googleAuthEnabled, setGoogleAuthEnabled] = useState<boolean | null>(null);
  const [schemaReady, setSchemaReady] = useState<boolean | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadRoleAndProfile = useCallback(async (uid: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const [{ data: roleData, error: roleErr }, { data: profData, error: profErr }] = await Promise.all([
      supabase.from('user_roles').select('role').eq('user_id', uid).maybeSingle(),
      supabase
        .from('profiles')
        .select('id, full_name, phone, email, preferred_payment_method, push_enabled')
        .eq('id', uid)
        .maybeSingle(),
    ]);

    if (roleErr) {
      setAuthError(roleErr.message);
    }
    if (profErr) {
      setAuthError(profErr.message);
    }

    setRole((roleData?.role as UserRole | undefined) ?? 'passenger');
    if (profData) {
      setProfile({
        id: profData.id,
        fullName: profData.full_name ?? '',
        phone: profData.phone ?? null,
        email: profData.email ?? null,
        preferredPaymentMethod: (profData.preferred_payment_method as PaymentMethod) ?? 'UPI',
        pushEnabled: Boolean(profData.push_enabled),
      });
    }
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    // Inspect live Auth provider settings and whether JEVORA tables are migrated
    Promise.all([
      fetch(`${supabaseUrl}/auth/v1/settings`, {
        headers: { apikey: supabaseAnonKey },
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      supabase.from('service_areas').select('id', { count: 'exact', head: true }),
    ]).then(([settings, tableProbe]) => {
      if (!active) return;
      if (settings && typeof settings.external?.phone === 'boolean') {
        setPhoneAuthEnabled(settings.external.phone);
      }
      if (settings && typeof settings.external?.google === 'boolean') {
        setGoogleAuthEnabled(settings.external.google);
      }
      setSchemaReady(!tableProbe.error);
    });

    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!active) return;
      if (error) setAuthError(error.message);
      setSession(data.session ?? null);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        await loadRoleAndProfile(data.session.user.id);
      }
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        await loadRoleAndProfile(nextSession.user.id);
      } else {
        setRole(null);
        setProfile(null);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadRoleAndProfile, supabaseUrl, supabaseAnonKey]);

  const sendMobileOtp = async (
    phoneE164: string,
    fullName?: string,
    requestedRole: 'passenger' | 'captain' = 'passenger'
  ) => {
    setAuthError(null);
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase backend is not configured.');
    const { error } = await supabase.auth.signInWithOtp({
      phone: phoneE164,
      options: {
        data: {
          full_name: fullName?.trim() || '',
          requested_role: requestedRole,
        },
      },
    });
    if (error) {
      setAuthError(error.message);
      throw error;
    }
  };

  const verifyMobileOtp = async (phoneE164: string, token: string) => {
    setAuthError(null);
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase backend is not configured.');
    const { error } = await supabase.auth.verifyOtp({
      phone: phoneE164,
      token,
      type: 'sms',
    });
    if (error) {
      setAuthError(error.message);
      throw error;
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase backend is not configured.');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setAuthError(error.message);
      throw error;
    }
  };

  const signUpWithEmail = async (
    email: string,
    password: string,
    fullName?: string,
    requestedRole: 'passenger' | 'captain' = 'passenger'
  ): Promise<{ needsEmailConfirmation: boolean }> => {
    setAuthError(null);
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase backend is not configured.');
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName?.trim() || '',
          requested_role: requestedRole,
        },
      },
    });
    if (error) {
      setAuthError(error.message);
      throw error;
    }
    return { needsEmailConfirmation: !data.session };
  };

  const signInWithGoogle = async () => {
    setAuthError(null);
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase backend is not configured.');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth`,
      },
    });
    if (error) {
      setAuthError(error.message);
      throw error;
    }
  };

  const refreshProfile = async () => {
    if (user) {
      await loadRoleAndProfile(user.id);
    }
  };

  const signOut = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider
      value={{
        isConfigured: isSupabaseConfigured,
        phoneAuthEnabled,
        googleAuthEnabled,
        schemaReady,
        loading,
        session,
        user,
        role,
        profile,
        authError,
        sendMobileOtp,
        verifyMobileOtp,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
