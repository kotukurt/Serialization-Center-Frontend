import axios from 'axios';
import { auditChannel } from '../shared/audit/auditChannel';
import { getExecutionContextSnapshot } from '../app/providers/executionContextStore';
import { createIdempotencyKey } from './idempotency';
import { mapApiError } from './errorMapper';
import { notifyError } from '../shared/notifications/notificationCenter';

const getCookie = (name: string) => {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/([.$?*|{}()\[\]\\\/\+^])/g, '\\$1') + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : undefined;
};

/**
 * The access token lives in memory only (owner decision 2026-11-25): never in localStorage /
 * sessionStorage, where any injected script could read it. After a page reload the session
 * is restored from the httpOnly refresh cookie (restoreSession). Earlier builds stored the
 * token under 'access_token'; that copy is removed on load.
 */
const LEGACY_TOKEN_KEY = 'access_token';
if (typeof window !== 'undefined') {
  try { window.localStorage.removeItem(LEGACY_TOKEN_KEY); } catch { /* storage unavailable */ }
}

let accessToken: string | null = null;
let refreshPromise: Promise<RefreshResult | null> | null = null;

export interface RefreshResult {
  accessToken: string;
  user?: { id: string; username: string; roles: string[]; tenant?: string | null; mustChangePassword?: boolean };
}

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

export const apiClient = axios.create({ baseURL: '/api', timeout: 15000, withCredentials: true });
const refreshClient = axios.create({ baseURL: '/api', timeout: 15000, withCredentials: true });

const isRegulatedOperation = (config: { method?: string; url?: string }) => {
  const method = String(config.method || 'GET').toUpperCase();
  const path = String(config.url || '').split('?')[0];
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) return false;
  // Segment-aware prefix match: '/work-orders' covers the collection itself
  // (POST /work-orders = create) as well as every '/work-orders/...' action.
  // The previous substring match on '/work-orders/' missed the create call.
  return [
    '/work-orders',
    '/serialization/orders',
    '/operations/scan',
    '/operations/aggregation',
    '/operations/rework',
    '/shipments',
    '/sn-management/job-groups/manual',
  ].some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
};

export const __testing = { isRegulatedOperation, getAccessToken: () => accessToken };

const doRefresh = async (): Promise<RefreshResult | null> => {
  const { tenantId, correlationId } = getExecutionContextSnapshot();
  // Read inside the lock: another tab may just have rotated the cookies.
  const csrf = getCookie('csrf_token');
  try {
    const res = await refreshClient.post('/auth/refresh', {}, {
      headers: {
        'X-Tenant-Id': tenantId,
        'X-Correlation-Id': correlationId,
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      },
    });
    const token = res?.data?.accessToken ?? res?.data?.access_token ?? null;
    setAccessToken(token);
    return token ? { accessToken: token, user: res?.data?.user } : null;
  } catch {
    setAccessToken(null);
    return null;
  }
};

/**
 * Refresh tokens rotate on every use and a reused one revokes the session, so two tabs must not
 * refresh at the same time: the Web Locks API serialises them across tabs (one request per tab
 * at a time otherwise).
 */
const refreshSession = async (): Promise<RefreshResult | null> => {
  if (refreshPromise) return refreshPromise;
  const locks = typeof navigator !== 'undefined' ? (navigator as any).locks : undefined;
  refreshPromise = (locks?.request ? locks.request('zt-auth-refresh', () => doRefresh()) : doRefresh())
    .finally(() => { refreshPromise = null; });
  return refreshPromise as Promise<RefreshResult | null>;
};

const refreshAccessToken = async () => (await refreshSession())?.accessToken ?? null;

/** After a page reload: new access token + who is signed in, from the httpOnly refresh cookie. */
export const restoreSession = () => refreshSession();

apiClient.interceptors.request.use((config) => {
  const { tenantId, correlationId } = getExecutionContextSnapshot();
  const existingCorrelation =
    (config.headers as Record<string, string> | undefined)?.['X-Correlation-Id'] ||
    (config.headers as Record<string, string> | undefined)?.['x-correlation-id'];
  const effectiveCorrelationId = existingCorrelation || correlationId;
  const csrf = getCookie('csrf_token');
  const headers = {
    ...config.headers,
    'X-Tenant-Id': tenantId,
    'X-Correlation-Id': effectiveCorrelationId,
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
  };
  if (isRegulatedOperation(config) && !headers['Idempotency-Key']) {
    headers['Idempotency-Key'] = createIdempotencyKey(String(config.url || 'regulated-op'));
  }
  config.headers = headers;
  return config;
});

apiClient.interceptors.response.use(
  (resp) => resp,
  async (error) => {
    if (error?.response?.status === 401) {
      const url = String(error?.config?.url || '');
      const isLogin = url.includes('/auth/login');
      const isRefresh = url.includes('/auth/refresh');
      const originalRequest = error?.config || {};
      const alreadyRetried = Boolean(originalRequest?._retry);

      if (!isLogin && !isRefresh && !alreadyRetried) {
        originalRequest._retry = true;
        const refreshedToken = await refreshAccessToken();
        if (refreshedToken) {
          return apiClient(originalRequest);
        }
      }

      if (!isLogin && !isRefresh && window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    if (error?.response?.status === 419) {
      window.location.href = '/login';
    }
    if (error?.response?.status === 403) {
      const message = error?.response?.data?.message;
      if (message === 'PASSWORD_CHANGE_REQUIRED') {
        // Client-side navigation: a full reload would drop the in-memory access token, and the refresh
        // endpoint refuses a session that must change its password, leaving the user signed out.
        if (window.location.pathname !== '/change-password') {
          window.history.pushState({}, '', '/change-password');
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
      } else {
        notifyError(mapApiError(error));
      }
    }
    if (error?.response?.data?.code === 'AUDIT_UNAVAILABLE') {
      auditChannel.setAvailable(false);
    }
    // 403 is reported above (once); 409 and audit-unavailable here.
    if (Number(error?.response?.status) === 409 || error?.response?.data?.code === 'AUDIT_UNAVAILABLE') {
      notifyError(mapApiError(error));
    }
    return Promise.reject(error);
  }
);

// Helpers for regulated actions
export async function postWithIdempotency<T>(url: string, body: any, headers: Record<string, string>) {
  const idempotencyKey = headers['Idempotency-Key'] || crypto.randomUUID();
  return apiClient.post<T>(url, body, { headers: { ...headers, 'Idempotency-Key': idempotencyKey } });
}
