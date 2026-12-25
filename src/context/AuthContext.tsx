import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  authFetch,
  clearAdminSessionToken,
  getAdminSessionToken,
  logOut,
  saveAdminSessionToken,
} from '../lib/firebase.ts';
import type { RoleCode } from '../shared/types.ts';

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  roles: RoleCode[];
}

interface AuthContextValue {
  profile: UserProfile | null;
  loading: boolean;
  isOpsUser: boolean;
  signIn: (loginId: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async () => {
    if (!getAdminSessionToken()) {
      setProfile(null);
      return;
    }
    try {
      const resp = await authFetch('/api/auth/me');
      if (resp.ok) {
        const data = (await resp.json()) as { user: UserProfile };
        setProfile(data.user);
      } else if (resp.status === 401) {
        clearAdminSessionToken();
        setProfile(null);
      }
    } catch {
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    void loadProfile().finally(() => setLoading(false));
  }, [loadProfile]);

  const signIn = useCallback(async (loginId: string, password: string) => {
    const resp = await fetch('/api/auth/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId, password }),
    });
    const data = (await resp.json()) as { token?: string; error?: string };
    if (!resp.ok || !data.token) {
      throw new Error(data.error || 'Unable to sign in.');
    }
    saveAdminSessionToken(data.token);
    await loadProfile();
  }, [loadProfile]);

  const signOut = useCallback(async () => {
    clearAdminSessionToken();
    await logOut();
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadProfile();
  }, [loadProfile]);

  const isOpsUser = Boolean(
    profile?.roles.some((r) => ['SUPER_ADMIN', 'STAFF', 'ACCOUNTANT'].includes(r)),
  );

  return (
    <AuthContext.Provider
      value={{
        profile,
        loading,
        isOpsUser,
        signIn,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
