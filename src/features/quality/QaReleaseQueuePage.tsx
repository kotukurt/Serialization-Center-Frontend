import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { listReleaseQueue } from '../../api/quality';
import { StatusBadge, cardCls, fmtTime } from '../production/productionUi';

/** Release queue (port step 6): closed orders awaiting QA, and released ones. Review and release happen on the work-order page. */
export function QaReleaseQueuePage() {
  const [status, setStatus] = useState('CLOSED');
  const q = useQuery({ queryKey: ['v2', 'release-queue', status], queryFn: () => listReleaseQueue(status || undefined) });
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">QA release</h1>
      <div className={`${cardCls} space-y-2`}>
        <select aria-label="Queue filter" className="rounded border border-slate-300 px-2 py-1 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="CLOSED">Awaiting release (closed)</option>
          <option value="QA_RELEASED">Released</option>
          <option value="">Both</option>
        </select>
        <table className="w-full text-sm">
          <thead className="bg-slate-50"><tr>
            <th className="px-2 py-1 text-left">Order</th><th className="px-2 py-1 text-left">Product / lot</th><th className="px-2 py-1 text-left">Status</th>
            <th className="px-2 py-1 text-left">Closed</th><th className="px-2 py-1 text-left">Last review</th><th className="px-2 py-1 text-left">Released</th>
          </tr></thead>
          <tbody>
            {(q.data || []).map((w) => (
              <tr key={w.id} className="border-t">
                <td className="px-2 py-1"><Link className="text-blue-700 underline" to={`/production/work-orders/${w.id}`}>{w.orderNumber}</Link></td>
                <td className="px-2 py-1 text-xs">{w.productName} · {w.lotNumber}</td>
                <td className="px-2 py-1"><StatusBadge status={w.status} /></td>
                <td className="px-2 py-1 text-xs">{fmtTime(w.closedAt)} · {w.closedByName}</td>
                <td className="px-2 py-1 text-xs">{w.lastReviewAt ? `${fmtTime(w.lastReviewAt)} · ${w.lastReviewBalanced ? 'balanced' : 'not balanced'}` : '—'}</td>
                <td className="px-2 py-1 text-xs">{w.qaReleasedAt ? `${fmtTime(w.qaReleasedAt)} · ${w.releasedByName}` : '—'}</td>
              </tr>
            ))}
            {!(q.data || []).length && <tr><td colSpan={6} className="px-2 py-4 text-center text-slate-500">Nothing here.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
