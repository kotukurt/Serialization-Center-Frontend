import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, restoreSession, setAccessToken } from '../../api/apiClient';
import { IdleTimeoutModal } from '../../features/auth/IdleTimeoutModal';

export type Role = 'Operator' | 'ProductionSupervisor' | 'QA' | 'SystemAdmin' | 'SystemOwner';
export type AppRole = 'OPERATOR' | 'QA' | 'ADMIN';

const toAppRole = (role: Role): AppRole => {
  if (role === 'QA') return 'QA';
  if (role === 'SystemAdmin' || role === 'SystemOwner') return 'ADMIN';
  return 'OPERATOR';
};

const normalizeRole = (raw?: string): Role => {
  const normalized = (raw || '').trim().toUpperCase();
  const value = normalized.startsWith('ROLE_') ? normalized.slice(5) : normalized;
  switch (value) {
    case 'QA_MANAGER':
      return 'QA';
    case 'ADMIN':
    case 'SYSTEM_ADMIN':
    case 'SYSTEMADMIN':
      return 'SystemAdmin';
    case 'SYSTEM_OWNER':
    case 'SYSTEMOWNER':
      return 'SystemOwner';
    case 'OPERATOR':
      return 'Operator';
    case 'PRODUCTION_SUPERVISOR':
      return 'ProductionSupervisor';
    default:
      return 'Operator';
  }
};

interface AuthContextValue {
  user: { id: string; name: string; role: Role; appRole: AppRole } | null;
  /** True while a page reload restores the session from the refresh cookie. */
  restoring: boolean;
  login: (name: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  extendSession: () => Promise<void>;
  idleWarning: boolean;
  mustChangePassword: boolean;
  setMustChangePassword: (value: boolean) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** Owner decision 2026-11-25: 15 minutes without activity (configuration may only shorten it). */
const MAX_IDLE_MS = 15 * 60 * 1000;
const ACTIVITY_KEY = 'zt_last_activity'; // timestamp only (no credential); shared by the tabs of this browser
const PING_EVERY_MS = 60 * 1000;
const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'wheel'] as const;

const readShared = () => {
  try { return Number(window.localStorage.getItem(ACTIVITY_KEY) || 0); } catch { return 0; }
};
const writeShared = (t: number) => {
  try { window.localStorage.setItem(ACTIVITY_KEY, String(t)); } catch { /* storage unavailable */ }
};

/**
 * Session handling (21 CFR 11.300 / Annex 11 §12):
 * - access token in memory only; after a reload the session is restored from the httpOnly
 *   refresh cookie (the server re-checks idle / absolute limits and rotates the token);
 * - idle = no user activity in any tab of this browser for 15 minutes: a warning one minute
 *   before, then logout (the server session is revoked). Activity is reported to the server
 *   at most once a minute, so the server's idle limit follows real use; the 8-hour absolute
 *   limit is enforced by the server.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthContextValue['user']>(null);
  const [restoring, setRestoring] = useState(true);
  const [idleWarning, setIdleWarning] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const lastActivity = useRef(Date.now());
  const lastPing = useRef(0);
  const warningRef = useRef(false);
  const navigate = useNavigate();
  const env = { VITE_IDLE_MS: import.meta.env.VITE_IDLE_MS, VITE_IDLE_WARNING_MS: import.meta.env.VITE_IDLE_WARNING_MS };
  const configuredIdle = Number(env.VITE_IDLE_MS ?? MAX_IDLE_MS);
  const idleMs = Number.isFinite(configuredIdle) && configuredIdle > 0 ? Math.min(configuredIdle, MAX_IDLE_MS) : MAX_IDLE_MS;
  const warningLeadMs = Math.min(Number(env.VITE_IDLE_WARNING_MS ?? 60 * 1000), idleMs);

  const applyUser = (u: { id?: string; username?: string; roles?: string[]; mustChangePassword?: boolean } | undefined, fallbackName = '') => {
    const role = normalizeRole(u?.roles?.[0]);
    setUser({ id: u?.id ?? 'u1', name: u?.username || fallbackName, role, appRole: toAppRole(role) });
    setMustChangePassword(Boolean(u?.mustChangePassword));
  };

  const markActive = useCallback((now = Date.now()) => {
    lastActivity.current = now;
    writeShared(now);
  }, []);

  const clearSession = () => {
    setUser(null);
    setMustChangePassword(false);
    setAccessToken(null);
    setIdleWarning(false);
    warningRef.current = false;
  };

  const logout = useCallback(async () => {
    try {
      await apiClient.post('/auth/logout', {});
    } catch {
      // the session is cleared locally either way
    }
    clearSession();
    navigate('/login');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  const login = async (name: string, password: string) => {
    const username = name.trim();
    const res = await apiClient.post('/auth/login', { username, password });
    const token = res.data?.accessToken ?? res.data?.access_token ?? null;
    setAccessToken(token);
    applyUser(res.data?.user, username);
    setIdleWarning(false);
    warningRef.current = false;
    markActive();
    lastPing.current = Date.now();
    navigate(res.data?.user?.mustChangePassword ? '/change-password' : '/');
  };

  const ping = async () => {
    lastPing.current = Date.now();
    const res = await apiClient.post('/auth/session/ping', {});
    if (res?.data?.accessToken) setAccessToken(res.data.accessToken);
  };

  const extendSession = async () => {
    await ping();
    markActive();
    setIdleWarning(false);
    warningRef.current = false;
  };

  // Page reload: restore the session from the refresh cookie (nothing is stored in web storage).
  useEffect(() => {
    let cancelled = false;
    try { window.localStorage.removeItem('access_token'); } catch { /* copy left by an earlier build */ }
    restoreSession()
      .then((r) => {
        if (cancelled || !r) return;
        if (!r.user?.username) { setAccessToken(null); return; } // no identity, no session

        applyUser(r.user);
        markActive();
        lastPing.current = Date.now();
      })
      .finally(() => { if (!cancelled) setRestoring(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // User activity (any tab): resets the idle clock; reported to the server at most once a minute.
  useEffect(() => {
    if (!user) return undefined;
    const onActivity = () => {
      if (warningRef.current) return; // once warned, only "Extend session" keeps the session
      const now = Date.now();
      markActive(now);
      if (now - lastPing.current > PING_EVERY_MS) ping().catch(() => { /* the interceptor handles expiry */ });
    };
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    const timer = window.setInterval(() => {
      const last = Math.max(lastActivity.current, readShared());
      const idle = Date.now() - last;
      if (idle >= idleMs) {
        logout();
      } else if (idle >= idleMs - warningLeadMs) {
        if (!warningRef.current) { warningRef.current = true; setIdleWarning(true); }
      } else if (warningRef.current) {
        // another tab extended the session
        warningRef.current = false;
        setIdleWarning(false);
      }
    }, Math.min(1000, Math.max(250, Math.floor(warningLeadMs / 4))));
    return () => {
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, onActivity));
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, idleMs, warningLeadMs, logout, markActive]);

  return (
    <AuthContext.Provider value={{ user, restoring, login, logout, extendSession, idleWarning, mustChangePassword, setMustChangePassword }}>
      {children}
      {idleWarning && <IdleTimeoutModal onExtend={extendSession} onLogout={logout} />}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('AuthProvider missing');
  return ctx;
}
