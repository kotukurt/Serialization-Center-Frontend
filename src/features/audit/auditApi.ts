import { apiClient } from '../../api/apiClient';
import { AuditEvent, AuditEventSchema, AuditFilters, AuditListResponse, AuditListResponseSchema } from './auditTypes';

const AUDIT_ENDPOINT_CANDIDATES = ['/admin/audit/events', '/admin/audit/trail', '/audit/events'];

function toSearchParams(filters: AuditFilters) {
  const search = new URLSearchParams();
  const entries = Object.entries(filters) as Array<[keyof AuditFilters, string | number | undefined]>;
  for (const [key, value] of entries) {
    if (value === undefined || value === null || value === '') continue;
    search.set(String(key), String(value));
  }
  return search;
}

function tryNormalizeAuditPayload(payload: any, fallbackPage: number, fallbackPageSize: number): AuditListResponse {
  if (payload && Array.isArray(payload.items)) {
    return AuditListResponseSchema.parse(payload);
  }
  if (Array.isArray(payload)) {
    const items = payload.map((item) => AuditEventSchema.parse(item));
    return {
      items,
      page: fallbackPage,
      pageSize: fallbackPageSize,
      total: items.length,
    };
  }
  if (payload && Array.isArray(payload.logs)) {
    const items = payload.logs.map((item: unknown) => AuditEventSchema.parse(item));
    return {
      items,
      page: fallbackPage,
      pageSize: fallbackPageSize,
      total: Number(payload.total || items.length),
    };
  }
  return {
    items: [],
    page: fallbackPage,
    pageSize: fallbackPageSize,
    total: 0,
  };
}

export async function listAuditEvents(filters: AuditFilters): Promise<AuditListResponse> {
  const page = Number(filters.page || 1);
  const pageSize = Number(filters.pageSize || 20);
  const query = toSearchParams(filters).toString();

  let lastError: any = null;
  for (const endpoint of AUDIT_ENDPOINT_CANDIDATES) {
    try {
      const url = query ? `${endpoint}?${query}` : endpoint;
      const res = await apiClient.get(url);
      return tryNormalizeAuditPayload(res.data, page, pageSize);
    } catch (error: any) {
      const status = Number(error?.response?.status || 0);
      if (status === 404 || status === 405) {
        lastError = error;
        continue;
      }
      throw error;
    }
  }

  throw lastError || new Error('No compatible audit endpoint found');
}

export function deriveActionOptions(items: AuditEvent[]): string[] {
  const unique = new Set<string>();
  items.forEach((item) => {
    const action = String(item.action || '').trim();
    if (action) unique.add(action);
  });
  return [...unique].sort((a, b) => a.localeCompare(b));
}
