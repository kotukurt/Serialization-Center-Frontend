import type { ReactNode } from 'react';

/*
UX consistency checklist (regulated product baseline)
- Use LoadingSkeleton when list/panel data is pending.
- Use EmptyState when no records are available (no silent blank panels).
- Use RegulatedActionFooter after regulated actions to display correlation/idempotency traceability.
- Keep error text user-facing and actionable (409 conflict, 503 unavailable).
*/

export function LoadingSkeleton({ rows = 4, compact = false }: { rows?: number; compact?: boolean }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className={`animate-pulse rounded border border-slate-200 bg-slate-50 ${compact ? 'h-8' : 'h-12'}`} />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded border border-slate-200 bg-slate-50 px-4 py-5 text-sm text-slate-700">
      <div className="font-semibold text-slate-900">{title}</div>
      {description && <div className="mt-1">{description}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function RegulatedActionFooter({
  action,
  correlationId,
  idempotencyKey,
  whenIso,
}: {
  action?: string;
  correlationId?: string;
  idempotencyKey?: string;
  whenIso?: string;
}) {
  if (!correlationId && !idempotencyKey && !action) return null;

  return (
    <div className="rounded border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
      <div className="font-semibold text-slate-900">Action Footer</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        {action && <span>Action: {action}</span>}
        {correlationId && <span>Correlation: {correlationId}</span>}
        {idempotencyKey && <span>Idempotency: {idempotencyKey}</span>}
        {whenIso && <span>At: {new Date(whenIso).toLocaleString()}</span>}
      </div>
    </div>
  );
}
