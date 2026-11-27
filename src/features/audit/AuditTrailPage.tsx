import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { useExecutionContext } from '../../app/providers/TenantProvider';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { mapApiError } from '../../api/errorMapper';
import { Badge } from '../../shared/components/Badge';
import { deriveActionOptions, listAuditEvents } from './auditApi';
import { AuditEvent, AuditFilters } from './auditTypes';

type AuditCategory = 'AUTH' | 'EXECUTION' | 'SCAN' | 'PRINT' | 'SHIPMENT' | 'ADMIN';
type DatePreset = '24h' | '7d' | '30d' | 'custom';
type ResultFilter = 'all' | 'success' | 'failed' | 'replay';

type FilterState = {
  datePreset: DatePreset;
  from: string;
  to: string;
  categories: AuditCategory[];
  actions: string[];
  actionSearch: string;
  entityType: string;
  workOrderOrPo: string;
  performedBy: string;
  correlationId: string;
  result: ResultFilter;
  hideAuthNoise: boolean;
};

const DEFAULT_PAGE_SIZE = 25;
const PAGE_SIZE_OPTIONS = [25, 50, 100];
const FILTERS_STORAGE_KEY = 'auditTrail.filters.v2';
const ALL_CATEGORIES: AuditCategory[] = ['AUTH', 'EXECUTION', 'SCAN', 'PRINT', 'SHIPMENT', 'ADMIN'];

export function AuditTrailPage() {
  const { correlationId } = useExecutionContext();
  const { notify } = useNotifications();
  const [searchParams, setSearchParams] = useSearchParams();

  const [filters, setFilters] = useState<FilterState>(() => getInitialFilters(searchParams));
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('page') || 1)));
  const [pageSize, setPageSize] = useState(() => {
    const fromQuery = Number(searchParams.get('pageSize') || DEFAULT_PAGE_SIZE);
    return PAGE_SIZE_OPTIONS.includes(fromQuery) ? fromQuery : DEFAULT_PAGE_SIZE;
  });
  const [selected, setSelected] = useState<AuditEvent | null>(null);

  const dateRange = useMemo(() => resolveDateRange(filters), [filters]);

  const queryFilters: AuditFilters = useMemo(
    () => ({
      from: dateRange.from || undefined,
      to: dateRange.to || undefined,
      entityId: filters.workOrderOrPo || undefined,
      poNumber: filters.workOrderOrPo || undefined,
      performedBy: filters.performedBy || undefined,
      correlationId: filters.correlationId || undefined,
      page,
      pageSize,
    }),
    [dateRange.from, dateRange.to, filters.workOrderOrPo, filters.performedBy, filters.correlationId, page, pageSize],
  );

  const auditQuery = useQuery({
    queryKey: ['audit-events', queryFilters],
    queryFn: () => listAuditEvents(queryFilters),
  });

  useEffect(() => {
    if (!auditQuery.error) return;
    notify(mapApiError(auditQuery.error), 'error');
  }, [auditQuery.error, notify]);

  useEffect(() => {
    const payload = {
      filters,
      page,
      pageSize,
    };
    localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(payload));

    const params = toQueryParams(filters, page, pageSize);
    setSearchParams(params, { replace: true });
  }, [filters, page, pageSize, setSearchParams]);

  const rawItems = auditQuery.data?.items || [];
  const actionOptions = deriveActionOptions(rawItems);
  const filteredItems = useMemo(() => applyClientFilters(rawItems, filters), [rawItems, filters]);
  const correlationTimeline = useMemo(() => {
    if (!filters.correlationId) return [] as AuditEvent[];
    return [...filteredItems].sort((a, b) => getTimestampMs(b) - getTimestampMs(a));
  }, [filters.correlationId, filteredItems]);

  const total = auditQuery.data?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const missingContractFields = useMemo(() => detectMissingContractFields(rawItems), [rawItems]);

  const exportCsv = () => {
    const rows = filteredItems.map((item) => ({
      timestamp: String(item.timestamp || item.createdAt || ''),
      action: String(item.action || ''),
      category: resolveCategory(item),
      entityType: String(resolveEntityType(item)),
      entityId: String(item.entityId || ''),
      poNumber: String(item.poNumber || ''),
      performedBy: String(item.displayName || item.performedBy || ''),
      roleAtTime: String(item.roleAtTime || ''),
      result: resolveResult(item),
      isSigned: Boolean(item.isSigned),
      reason: String(item.reason || ''),
      meaning: String(item.signatureMeaning || item.meaning || ''),
      correlationId: String(item.correlationId || item.requestId || ''),
      idempotencyKey: String(item.idempotencyKey || ''),
      requestHash: String(item.requestHash || ''),
      auditRef: String(item.auditRef || item.requestId || ''),
    }));

    const headers = Object.keys(rows[0] || {
      timestamp: '',
      action: '',
      category: '',
      entityType: '',
      entityId: '',
      poNumber: '',
      performedBy: '',
      roleAtTime: '',
      result: '',
      isSigned: false,
      reason: '',
      meaning: '',
      correlationId: '',
      idempotencyKey: '',
      requestHash: '',
      auditRef: '',
    });
    const csv = [
      headers.join(','),
      ...rows.map((row) => headers.map((h) => csvEscape(String((row as Record<string, unknown>)[h] ?? ''))).join(',')),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-export-page-${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Audit CSV export generated', 'success');
  };

  const emptyText = filters.hideAuthNoise
    ? 'No execution events found. Try disabling “Hide AUTH noise”.'
    : 'No audit records for current filter.';

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Audit Trail</h1>

      <div className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
        Audit Immutable: records are append-only and hash-chain protected.
      </div>

      {missingContractFields.length > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <div className="font-semibold">Missing backend contract</div>
          <div>
            Missing/rare fields for full evidence completeness: {missingContractFields.join(', ')}.
            UI is running in graceful degradation mode with placeholders.
          </div>
        </div>
      )}

      <div className="rounded border border-slate-200 bg-white p-3 space-y-3">
        <div className="grid md:grid-cols-4 gap-2 text-xs">
          <label className="text-slate-700">
            Date preset
            <select
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
              value={filters.datePreset}
              onChange={(event) => {
                setPage(1);
                setFilters((prev) => ({ ...prev, datePreset: event.target.value as DatePreset }));
              }}
            >
              <option value="24h">Last 24h</option>
              <option value="7d">Last 7d</option>
              <option value="30d">Last 30d</option>
              <option value="custom">Custom</option>
            </select>
          </label>

          {filters.datePreset === 'custom' && (
            <>
              <label className="text-slate-700">
                From
                <input
                  type="date"
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
                  value={filters.from}
                  onChange={(event) => {
                    setPage(1);
                    setFilters((prev) => ({ ...prev, from: event.target.value }));
                  }}
                />
              </label>
              <label className="text-slate-700">
                To
                <input
                  type="date"
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
                  value={filters.to}
                  onChange={(event) => {
                    setPage(1);
                    setFilters((prev) => ({ ...prev, to: event.target.value }));
                  }}
                />
              </label>
            </>
          )}

          <label className="text-slate-700">
            Entity type
            <select
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
              value={filters.entityType}
              onChange={(event) => {
                setPage(1);
                setFilters((prev) => ({ ...prev, entityType: event.target.value }));
              }}
            >
              <option value="">All</option>
              <option value="WorkOrder">WorkOrder</option>
              <option value="Serial">Serial</option>
              <option value="PrintJob">PrintJob</option>
              <option value="Shipment">Shipment</option>
              <option value="User">User</option>
              <option value="System">System</option>
            </select>
          </label>

          <label className="text-slate-700">
            Result
            <select
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
              value={filters.result}
              onChange={(event) => {
                setPage(1);
                setFilters((prev) => ({ ...prev, result: event.target.value as ResultFilter }));
              }}
            >
              <option value="all">All</option>
              <option value="success">SUCCESS</option>
              <option value="failed">FAILED</option>
              <option value="replay">REPLAY</option>
            </select>
          </label>

          <label className="text-slate-700">
            Action search
            <input
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
              placeholder="Type to narrow actions"
              value={filters.actionSearch}
              onChange={(event) => setFilters((prev) => ({ ...prev, actionSearch: event.target.value }))}
            />
          </label>

          <label className="text-slate-700 md:col-span-2">
            Action (multi-select)
            <select
              multiple
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2 h-[110px]"
              value={filters.actions}
              onChange={(event) => {
                const values = Array.from(event.target.selectedOptions).map((option) => option.value);
                setPage(1);
                setFilters((prev) => ({ ...prev, actions: values }));
              }}
            >
              {actionOptions
                .filter((action) => action.toLowerCase().includes(filters.actionSearch.toLowerCase()))
                .map((action) => (
                  <option key={action} value={action}>
                    {action}
                  </option>
                ))}
            </select>
          </label>

          <label className="text-slate-700 md:col-span-1">
            Category
            <select
              multiple
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2 h-[110px]"
              value={filters.categories}
              onChange={(event) => {
                const values = Array.from(event.target.selectedOptions).map((option) => option.value as AuditCategory);
                setPage(1);
                setFilters((prev) => ({ ...prev, categories: values }));
              }}
            >
              {ALL_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>

          <label className="text-slate-700">
            PO / WorkOrder id
            <input
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
              value={filters.workOrderOrPo}
              onChange={(event) => {
                setPage(1);
                setFilters((prev) => ({ ...prev, workOrderOrPo: event.target.value }));
              }}
            />
          </label>

          <label className="text-slate-700">
            PerformedBy
            <input
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
              value={filters.performedBy}
              onChange={(event) => {
                setPage(1);
                setFilters((prev) => ({ ...prev, performedBy: event.target.value }));
              }}
            />
          </label>

          <label className="text-slate-700">
            CorrelationId
            <input
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
              value={filters.correlationId}
              onChange={(event) => {
                setPage(1);
                setFilters((prev) => ({ ...prev, correlationId: event.target.value }));
              }}
            />
          </label>

          <label className="flex items-center gap-2 mt-6 text-sm text-slate-800" data-testid="hide-auth-toggle">
            <input
              type="checkbox"
              checked={filters.hideAuthNoise}
              onChange={(event) => {
                setPage(1);
                setFilters((prev) => ({ ...prev, hideAuthNoise: event.target.checked }));
              }}
            />
            Hide AUTH noise
          </label>
        </div>

        <div className="flex items-center justify-between">
          <div className="text-xs text-slate-600">Request correlation: {correlationId}</div>
          <button className="btn btn-ghost text-xs" onClick={exportCsv} disabled={!filteredItems.length}>
            Export CSV
          </button>
        </div>
      </div>

      {filters.correlationId && (
        <div className="rounded border border-slate-200 bg-white p-3" data-testid="correlation-timeline">
          <div className="font-semibold text-sm mb-2">Correlation timeline: {filters.correlationId}</div>
          <div className="space-y-2 text-xs">
            {correlationTimeline.map((item, index) => (
              <div key={`${item.id || index}-${item.timestamp || item.createdAt || ''}`} className="border-l-2 border-slate-200 pl-3">
                <div className="font-medium">{item.action || '-'}</div>
                <div className="text-slate-600">
                  {formatUtc(item.timestamp || item.createdAt)} · {resolveEntityType(item)} {item.entityId || '-'} · {resolveResult(item)}
                </div>
              </div>
            ))}
            {!correlationTimeline.length && <div className="text-slate-500">No events for this correlation on current page.</div>}
          </div>
        </div>
      )}

      <div className="rounded border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-700">
            <tr>
              <th className="px-3 py-2 text-left">Timestamp</th>
              <th className="px-3 py-2 text-left">Action</th>
              <th className="px-3 py-2 text-left">Entity</th>
              <th className="px-3 py-2 text-left">PO/WO</th>
              <th className="px-3 py-2 text-left">Performed By</th>
              <th className="px-3 py-2 text-left">Result</th>
              <th className="px-3 py-2 text-left">Signature</th>
              <th className="px-3 py-2 text-left">CorrelationId</th>
              <th className="px-3 py-2 text-left">Idempotency</th>
            </tr>
          </thead>
          <tbody>
            {auditQuery.isLoading &&
              Array.from({ length: 6 }).map((_, index) => (
                <tr key={`skeleton-${index}`} className="border-t border-slate-200 animate-pulse">
                  <td className="px-3 py-3" colSpan={9}>
                    <div className="h-3 bg-slate-100 rounded" />
                  </td>
                </tr>
              ))}

            {!auditQuery.isLoading &&
              filteredItems.map((item, index) => {
                const entityType = resolveEntityType(item);
                const deepLink = resolveEntityLink(item, entityType);
                const result = resolveResult(item);
                const correlationValue = item.correlationId || item.requestId || '';
                const idempotencyValue = item.idempotencyKey || '';
                return (
                  <tr
                    key={`${item.id || index}-${item.createdAt || item.timestamp || ''}`}
                    className="border-t border-slate-200 cursor-pointer hover:bg-slate-50"
                    onClick={() => setSelected(item)}
                    data-testid="audit-row"
                  >
                    <td className="px-3 py-2">
                      <div>{formatUtc(item.timestamp || item.createdAt)}</div>
                      <div className="text-xs text-slate-500">{formatRelative(item.timestamp || item.createdAt)}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium">{item.action || '-'}</div>
                      <div className="mt-1">
                        <Badge label={resolveCategory(item)} tone={categoryTone(resolveCategory(item))} />
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="text-xs text-slate-500">{entityType}</div>
                      {deepLink ? (
                        <Link className="text-blue-700 hover:underline" to={deepLink} onClick={(event) => event.stopPropagation()}>
                          {item.entityId || '-'}
                        </Link>
                      ) : (
                        <div>{item.entityId || '-'}</div>
                      )}
                    </td>
                    <td className="px-3 py-2">{item.workOrderId || item.poNumber || '-'}</td>
                    <td className="px-3 py-2">
                      <div>{item.displayName || item.performedBy || '-'}</div>
                      <div className="text-xs text-slate-500">{item.roleAtTime || '-'}</div>
                    </td>
                    <td className="px-3 py-2">
                      <Badge label={result} tone={resultTone(result)} />
                    </td>
                    <td className="px-3 py-2">{item.isSigned ? '🔒 E-Signed' : '—'}</td>
                    <td className="px-3 py-2" onClick={(event) => event.stopPropagation()}>
                      <CopyWithActions
                        value={correlationValue}
                        onView={() => {
                          setPage(1);
                          setFilters((prev) => ({ ...prev, correlationId: correlationValue }));
                        }}
                        viewLabel="View"
                      />
                    </td>
                    <td className="px-3 py-2" onClick={(event) => event.stopPropagation()}>
                      <CopyWithActions value={idempotencyValue} />
                      {item.idempotentReplay ? (
                        <div className="mt-1" data-testid="replay-badge">
                          <Badge label="Replay" tone="warning" />
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}

            {!auditQuery.isLoading && !filteredItems.length && (
              <tr>
                <td colSpan={9} className="px-3 py-8 text-center text-slate-500">
                  {emptyText}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="flex items-center justify-between border-t border-slate-200 px-3 py-2 text-xs text-slate-600">
          <div>Total: {total}</div>
          <div className="flex items-center gap-2">
            <label className="text-xs">
              Page size
              <select
                className="ml-1 rounded border border-slate-300 px-1 py-1"
                value={pageSize}
                onChange={(event) => {
                  setPage(1);
                  setPageSize(Number(event.target.value));
                }}
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn btn-ghost text-xs" disabled={page <= 1} onClick={() => setPage((prev) => Math.max(1, prev - 1))}>
              Prev
            </button>
            <span>
              Page {page} / {totalPages}
            </span>
            <button className="btn btn-ghost text-xs" disabled={page >= totalPages} onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}>
              Next
            </button>
          </div>
        </div>
      </div>

      {auditQuery.error && (
        <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{mapApiError(auditQuery.error)}</div>
      )}

      {selected && <AuditDetailDrawer item={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function CopyWithActions({ value, onView, viewLabel }: { value?: string | null; onView?: () => void; viewLabel?: string }) {
  const text = value || '';
  return (
    <div className="flex items-center gap-1">
      <span className="max-w-[120px] truncate" title={text || '-'}>
        {text || '-'}
      </span>
      <CopyButton value={text} />
      {onView ? (
        <button className="btn btn-ghost text-xs" type="button" onClick={onView} data-testid="correlation-view-button">
          {viewLabel || 'View'}
        </button>
      ) : null}
    </div>
  );
}

function CopyButton({ value }: { value?: string | null }) {
  const canCopy = Boolean(value);
  return (
    <button
      type="button"
      className="btn btn-ghost text-xs"
      aria-label="Copy value"
      disabled={!canCopy}
      onClick={async () => {
        if (!value) return;
        try {
          if (navigator?.clipboard?.writeText) {
            await navigator.clipboard.writeText(value);
          } else {
            const textArea = document.createElement('textarea');
            textArea.value = value;
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand('copy');
            document.body.removeChild(textArea);
          }
        } catch {
          // no-op
        }
      }}
      data-testid="copy-button"
    >
      Copy
    </button>
  );
}

function AuditDetailDrawer({ item, onClose }: { item: AuditEvent; onClose: () => void }) {
  const result = resolveResult(item);
  const beforeValue = item.before ?? item.oldValue;
  const afterValue = item.after ?? item.newValue;

  const exportEvent = () => {
    const blob = new Blob([JSON.stringify(item, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-event-${String(item.id || 'unknown')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-[900] bg-black/30" onClick={onClose} data-testid="audit-detail-drawer">
      <aside
        className="absolute right-0 top-0 h-full w-[760px] max-w-[95vw] bg-white border-l border-slate-200 p-4 overflow-auto"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h2 className="text-lg font-semibold">{item.action || '-'}</h2>
            <div className="text-xs text-slate-500">{formatUtc(item.timestamp || item.createdAt)}</div>
            <div className="mt-2 flex items-center gap-2">
              <Badge label={result} tone={resultTone(result)} />
              <Badge label={item.isSigned ? 'E-Signed' : 'Not signed'} tone={item.isSigned ? 'success' : 'neutral'} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost text-xs" onClick={exportEvent} type="button">
              Export this event
            </button>
            <button className="btn btn-ghost text-xs" onClick={onClose} type="button">
              Close
            </button>
          </div>
        </div>

        <Section title="Actor">
          <Row label="performedBy" value={item.displayName || item.performedBy || '-'} />
          <Row label="userId" value={String(item.userId || '-')} />
          <Row label="roleAtTime" value={String(item.roleAtTime || '-')} />
          <Row label="stationId" value={String(item.stationId || '-')} />
          <Row label="ip" value={String(item.ip || '-')} />
        </Section>

        <Section title="Trace">
          <RowWithCopy label="correlationId" value={item.correlationId || item.requestId || '-'} />
          <RowWithCopy label="idempotencyKey" value={item.idempotencyKey || '-'} />
          <RowWithCopy label="requestHash" value={item.requestHash || '-'} />
          <RowWithCopy label="auditRef" value={item.auditRef || item.requestId || '-'} />
        </Section>

        <Section title="Entity">
          <Row label="entityType" value={resolveEntityType(item)} />
          <Row label="entityId" value={String(item.entityId || '-')} />
          <Row label="workOrderId / poNumber" value={String(item.workOrderId || item.poNumber || '-')} />
          <Row label="printJobNo" value={String(item.printJobNo || '-')} />
          <Row label="sscc / sgtin" value={String(item.sscc || item.sgtin || '-')} />
        </Section>

        <Section title="Reason & Meaning">
          <Row label="reason" value={item.reason || '-'} />
          <Row label="meaning" value={item.signatureMeaning || item.meaning || '-'} />
        </Section>

        <Section title="Before / After">
          {item.beforeHash || item.afterHash ? (
            <div className="space-y-2 text-xs">
              <div className="font-semibold">hash-chain mode</div>
              <RowWithCopy label="beforeHash" value={String(item.beforeHash || '-')} />
              <RowWithCopy label="afterHash" value={String(item.afterHash || '-')} />
            </div>
          ) : null}

          <details open>
            <summary className="cursor-pointer text-sm font-semibold">Before value</summary>
            <JsonBlock value={beforeValue} />
          </details>
          <details open>
            <summary className="cursor-pointer text-sm font-semibold">After value</summary>
            <JsonBlock value={afterValue} />
          </details>
        </Section>

        <Section title="Raw payload">
          <details>
            <summary className="cursor-pointer text-sm font-semibold">Show raw payload</summary>
            <JsonBlock value={item.rawPayload ?? item} />
          </details>
        </Section>
      </aside>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded border border-slate-200 p-3 mb-3">
      <h3 className="font-semibold text-sm mb-2">{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[180px_1fr] gap-2 text-sm">
      <div className="text-slate-500">{label}</div>
      <div className="font-medium break-all">{value}</div>
    </div>
  );
}

function RowWithCopy({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[180px_1fr] gap-2 text-sm">
      <div className="text-slate-500">{label}</div>
      <div className="font-medium break-all flex items-center gap-2">
        <span>{value}</span>
        <CopyButton value={value === '-' ? '' : value} />
      </div>
    </div>
  );
}

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="text-xs whitespace-pre-wrap break-words max-h-72 overflow-auto bg-slate-50 p-2 rounded border border-slate-200 mt-2">
      {truncateText(safeJson(value), 7000)}
    </pre>
  );
}

function getInitialFilters(searchParams: URLSearchParams): FilterState {
  const fromStorage = readStoredFilters();
  const categoriesFromQuery = searchParams.get('categories')?.split(',').filter(Boolean) as AuditCategory[] | undefined;
  const actionsFromQuery = searchParams.get('actions')?.split(',').filter(Boolean) || undefined;

  return {
    datePreset: (searchParams.get('preset') as DatePreset) || fromStorage?.datePreset || '24h',
    from: searchParams.get('from') || fromStorage?.from || '',
    to: searchParams.get('to') || fromStorage?.to || '',
    categories: categoriesFromQuery || fromStorage?.categories || [],
    actions: actionsFromQuery || fromStorage?.actions || [],
    actionSearch: fromStorage?.actionSearch || '',
    entityType: searchParams.get('entityType') || fromStorage?.entityType || '',
    workOrderOrPo: searchParams.get('workOrderOrPo') || fromStorage?.workOrderOrPo || '',
    performedBy: searchParams.get('performedBy') || fromStorage?.performedBy || '',
    correlationId: searchParams.get('correlationId') || fromStorage?.correlationId || '',
    result: (searchParams.get('result') as ResultFilter) || fromStorage?.result || 'all',
    hideAuthNoise: (searchParams.get('hideAuthNoise') || '').toLowerCase() === 'false' ? false : fromStorage?.hideAuthNoise ?? true,
  };
}

function readStoredFilters(): FilterState | null {
  try {
    const raw = localStorage.getItem(FILTERS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { filters?: FilterState };
    return parsed.filters || null;
  } catch {
    return null;
  }
}

function toQueryParams(filters: FilterState, page: number, pageSize: number) {
  const params = new URLSearchParams();
  params.set('preset', filters.datePreset);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.categories.length) params.set('categories', filters.categories.join(','));
  if (filters.actions.length) params.set('actions', filters.actions.join(','));
  if (filters.entityType) params.set('entityType', filters.entityType);
  if (filters.workOrderOrPo) params.set('workOrderOrPo', filters.workOrderOrPo);
  if (filters.performedBy) params.set('performedBy', filters.performedBy);
  if (filters.correlationId) params.set('correlationId', filters.correlationId);
  if (filters.result !== 'all') params.set('result', filters.result);
  params.set('hideAuthNoise', String(filters.hideAuthNoise));
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return params;
}

function resolveDateRange(filters: FilterState) {
  if (filters.datePreset === 'custom') {
    return { from: filters.from, to: filters.to };
  }
  const now = new Date();
  const from = new Date(now);
  if (filters.datePreset === '24h') {
    from.setHours(now.getHours() - 24);
  } else if (filters.datePreset === '7d') {
    from.setDate(now.getDate() - 7);
  } else {
    from.setDate(now.getDate() - 30);
  }
  return { from: toDateInputValue(from), to: toDateInputValue(now) };
}

function toDateInputValue(value: Date) {
  return value.toISOString().slice(0, 10);
}

function resolveCategory(item: AuditEvent): AuditCategory {
  const action = String(item.action || '').toUpperCase();
  if (/^(LOGIN_|REFRESH|CSRF_|SESSION_)/.test(action)) return 'AUTH';
  if (/^(SCAN_|VERIFY_)/.test(action)) return 'SCAN';
  if (/^PRINT_/.test(action)) return 'PRINT';
  if (/^(SHIPMENT_|EPCIS_|ACK_)/.test(action)) return 'SHIPMENT';
  if (/^(USER_|ROLE_|COMPANY_|EXTERNAL_SYSTEM_)/.test(action)) return 'ADMIN';
  if (/^(QA_RELEASE|FINALIZE_REPORT|PROVISION|RECONCILIATION|WORKORDER_)/.test(action)) return 'EXECUTION';
  return 'EXECUTION';
}

function resolveEntityType(item: AuditEvent) {
  const explicit = String(item.entityType || '').trim();
  if (explicit) return explicit;
  const action = String(item.action || '').toUpperCase();
  if (resolveCategory(item) === 'AUTH') return 'User';
  if (/SHIPMENT_/.test(action)) return 'Shipment';
  if (/PRINT_/.test(action) || item.printJobNo) return 'PrintJob';
  if (/SCAN_|VERIFY_/.test(action) || item.sgtin || item.entityId) return 'Serial';
  if (/WORKORDER_|QA_RELEASE|FINALIZE_REPORT|RECONCILIATION/.test(action) || item.workOrderId || item.poNumber) return 'WorkOrder';
  return 'System';
}

function resolveEntityLink(item: AuditEvent, entityType: string) {
  if (entityType === 'WorkOrder') {
    if (item.workOrderId) return `/work-orders/${item.workOrderId}`;
    if (item.entityId) return `/work-orders/${item.entityId}`;
    return '/work-orders';
  }
  if (entityType === 'Shipment') {
    if (item.entityId) return `/shipments/${item.entityId}`;
    return '/shipments';
  }
  if (entityType === 'Serial') {
    return '/sn-management';
  }
  if (entityType === 'PrintJob') {
    return '/work-orders';
  }
  return '';
}

function resolveResult(item: AuditEvent) {
  if (item.idempotentReplay) return 'REPLAY';
  const raw = String(item.result || item.status || '').toUpperCase();
  const action = String(item.action || '').toUpperCase();
  if (raw.includes('REPLAY')) return 'REPLAY';
  if (raw.includes('FAIL') || action.includes('FAILED')) return 'FAILED';
  return 'SUCCESS';
}

function categoryTone(category: AuditCategory): 'info' | 'success' | 'warning' | 'danger' | 'neutral' {
  if (category === 'AUTH') return 'neutral';
  if (category === 'EXECUTION') return 'info';
  if (category === 'SCAN') return 'warning';
  if (category === 'PRINT') return 'info';
  if (category === 'SHIPMENT') return 'success';
  return 'neutral';
}

function resultTone(result: string): 'info' | 'success' | 'warning' | 'danger' | 'neutral' {
  if (result === 'FAILED') return 'danger';
  if (result === 'REPLAY') return 'warning';
  return 'success';
}

function applyClientFilters(items: AuditEvent[], filters: FilterState) {
  return items.filter((item) => {
    const category = resolveCategory(item);
    const action = String(item.action || '');
    const entityType = resolveEntityType(item);
    const result = resolveResult(item).toLowerCase();

    if (filters.hideAuthNoise && category === 'AUTH') return false;
    if (filters.categories.length > 0 && !filters.categories.includes(category)) return false;
    if (filters.actions.length > 0 && !filters.actions.includes(action)) return false;
    if (filters.entityType && entityType.toLowerCase() !== filters.entityType.toLowerCase()) return false;
    if (filters.result !== 'all' && result !== filters.result) return false;

    return true;
  });
}

function detectMissingContractFields(items: AuditEvent[]) {
  const checks: Array<{ label: string; key: keyof AuditEvent }> = [
    { label: 'entityType', key: 'entityType' },
    { label: 'result', key: 'result' },
    { label: 'idempotencyKey', key: 'idempotencyKey' },
    { label: 'requestHash', key: 'requestHash' },
    { label: 'roleAtTime', key: 'roleAtTime' },
    { label: 'stationId', key: 'stationId' },
    { label: 'auditRef', key: 'auditRef' },
    { label: 'rawPayload', key: 'rawPayload' },
  ];

  return checks
    .filter((check) => !items.some((item) => item[check.key] !== undefined && item[check.key] !== null && String(item[check.key]).trim() !== ''))
    .map((check) => check.label);
}

function formatUtc(value?: string | null) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString();
}

function formatRelative(value?: string | null) {
  if (!value) return '-';
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return '-';
  const diff = Date.now() - timestamp;
  const minutes = Math.round(diff / 60000);
  if (Math.abs(minutes) < 1) return 'just now';
  if (Math.abs(minutes) < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function getTimestampMs(item: AuditEvent) {
  const ts = item.timestamp || item.createdAt;
  const value = ts ? new Date(ts).getTime() : 0;
  return Number.isFinite(value) ? value : 0;
}

function safeJson(value: unknown) {
  if (value === undefined) return '-';
  if (value === null) return 'null';
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return JSON.stringify(parsed, null, 2);
    } catch {
      return value;
    }
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function truncateText(value: string, limit: number) {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit)}\n... (truncated)`;
}

function csvEscape(value: string) {
  const escaped = value.replace(/"/g, '""');
  return `"${escaped}"`;
}
