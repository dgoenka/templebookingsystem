import {
  hasPermission,
  type Permission,
  type StaffUserProfile,
} from '@garba/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { getStoredToken, setStoredToken, StaffApiError, staffApi } from '../services/staffApi';

interface AuthContextValue {
  user: StaffUserProfile | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  can: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Provides authenticated staff user state and PBAC `can(permission)` helper.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StaffUserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }

    staffApi
      .getMe()
      .then((profile) => setUser(profile))
      .catch((err) => {
        // Only a definitive 401 destroys the session. Transient network/5xx
        // failures keep the stored token so a reload can recover.
        if (err instanceof StaffApiError && err.status === 401) {
          setStoredToken(null);
        }
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const response = await staffApi.login({ username, password });
    setStoredToken(response.accessToken);
    setUser(response.user);
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
  }, []);

  const can = useCallback(
    (permission: Permission) => hasPermission(user, permission),
    [user],
  );

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, can }}>
      {children}
    </AuthContext.Provider>
  );
}

/**
 * Hook to access current staff auth state and PBAC permission checks.
 */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
