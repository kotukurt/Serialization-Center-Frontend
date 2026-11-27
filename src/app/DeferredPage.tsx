import { Link } from 'react-router-dom';

/**
 * Placeholder for screens built on the retired v1 data model and deferred to the backlog by the
 * owner (2026-11-27 finish line). It makes no API calls, so the old v1 endpoints are never hit.
 */
export function DeferredPage({ title, replacement }: { title: string; replacement?: { to: string; label: string } }) {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">{title}</h1>
      <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
        This screen was built on the retired v1 data model and is deferred to the backlog. It will be rebuilt on data model v2.
        {replacement && <> Until then, use <Link className="text-blue-700 underline" to={replacement.to}>{replacement.label}</Link>.</>}
      </div>
    </div>
  );
}
