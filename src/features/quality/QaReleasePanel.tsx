import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { downloadReconciliationPdf, getReconciliation, qaRelease, reviewReconciliation, revokeRelease, type ReconciliationSnapshot } from '../../api/quality';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtTime, useProductionRole, useSignature } from '../production/productionUi';

const REVOKE_CODES = ['REWORK_AFTER_RELEASE', 'DEVIATION_UNDER_REVIEW', 'COMPLAINT_INVESTIGATION', 'RECALL_ASSESSMENT'];
const BLOCKING_TEXT: Record<string, string> = {
  RESERVED_SERIALS_NOT_RETURNED: 'reserved serial numbers not returned to the pool (use "Return unused serials" in Packing)',
  PRINT_JOBS_OPEN: 'unit print jobs still open',
  LABELS_WITHOUT_SCAN_RESULT: 'printed labels without a scan result',
  CONTAINERS_OPEN: 'open containers',
  CLOSURE_LABELS_NOT_VERIFIED: 'closure labels not read',
  LABEL_BALANCE_MISMATCH: 'label balance does not add up',
};

function Balance({ s }: { s: ReconciliationSnapshot }) {
  const lb = s.unitLabels;
  return (
    <div className="space-y-2 text-sm">
      <div className={`rounded px-3 py-2 ${s.balanced ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`} role="status">
        <b>{s.balanced ? 'Balanced' : 'Not balanced'}</b>
        {!s.balanced && `: ${s.blocking.map((b) => BLOCKING_TEXT[b] || b).join('; ')}`}
      </div>
      <table className="w-full text-sm" aria-label="Unit label balance">
        <tbody>
          <tr><td className="py-1">Unit labels issued for print</td><td className="py-1 text-right font-semibold">{lb.issued}</td></tr>
          <tr className="border-t"><td className="py-1 pl-4">in the supply chain (commissioned / packed / shipped)</td><td className="py-1 text-right">{lb.in_supply_chain}</td></tr>
          <tr><td className="py-1 pl-4">decommissioned (samples, damaged, line clearance)</td><td className="py-1 text-right">{lb.decommissioned}</td></tr>
          <tr><td className="py-1 pl-4">rejected, awaiting destruction</td><td className="py-1 text-right">{lb.rejected}</td></tr>
          <tr><td className="py-1 pl-4">destroyed</td><td className="py-1 text-right">{lb.destroyed}</td></tr>
          <tr><td className="py-1 pl-4">without scan result</td><td className="py-1 text-right">{lb.open}</td></tr>
          <tr className="border-t"><td className="py-1">Reserved serials not returned / unit print jobs open</td><td className="py-1 text-right">{s.reservedUnused} / {s.printJobsOpen}</td></tr>
          <tr><td className="py-1">Containers closed / open / closure label not read</td><td className="py-1 text-right">{s.containers.closed} / {s.containers.open} / {s.containers.unverified}</td></tr>
        </tbody>
      </table>
      <div className="text-xs text-slate-600">
        {Object.entries(s.serials).map(([level, st]) => <div key={level}><b>{level}</b>: {Object.entries(st).map(([k, n]) => `${k} ${n}`).join(' · ')}</div>)}
      </div>
    </div>
  );
}

/**
 * QA release (port step 6): the reconciliation is computed by the database; QA signs the review
 * (meaning Reviewed), then signs the release (meaning Released) — two separate signatures. A
 * release can be revoked (reason + meaning Rejected) only while nothing of the order has shipped.
 */
export function QaReleasePanel({ workOrderId, status }: { workOrderId: string; status: string }) {
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const isQa = has('QA_MANAGER');
  const canPdf = has('QA_MANAGER', 'PRODUCTION_SUPERVISOR', 'ADMIN');
  const { sign, modal } = useSignature();
  const [revokeCode, setRevokeCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const relevant = ['CLOSED', 'QA_RELEASED'].includes(status);
  const q = useQuery({ queryKey: ['v2', 'reconciliation', workOrderId, status], queryFn: () => getReconciliation(workOrderId), enabled: relevant });
  const done = (msg: string) => () => {
    notify(msg, 'success'); setError(null);
    qc.invalidateQueries({ queryKey: ['v2', 'reconciliation', workOrderId] });
    qc.invalidateQueries({ queryKey: ['v2', 'work-order', workOrderId] });
  };
  const review = useMutation({ mutationFn: (sig: Parameters<typeof reviewReconciliation>[1]) => reviewReconciliation(workOrderId, sig), onSuccess: done('Reconciliation reviewed and signed'), onError: (e) => setError(errorText(e)) });
  const release = useMutation({ mutationFn: (sig: Parameters<typeof qaRelease>[1]) => qaRelease(workOrderId, sig), onSuccess: done('Work order QA released'), onError: (e) => setError(errorText(e)) });
  const revoke = useMutation({ mutationFn: (sig: Parameters<typeof revokeRelease>[2]) => revokeRelease(workOrderId, revokeCode, sig), onSuccess: done('QA release revoked'), onError: (e) => setError(errorText(e)) });

  if (!relevant) return null;
  const r = q.data;
  if (!r) return <div className={cardCls}>{q.isError ? errorText(q.error) : 'Loading reconciliation…'}</div>;
  const latest = r.runs[0];
  const busy = review.isPending || release.isPending || revoke.isPending;

  return (
    <div className={`${cardCls} space-y-3`} aria-label="QA release">
      <div className="flex items-center gap-2"><span className="font-semibold text-sm">QA release</span><StatusBadge status={r.workOrder.status} />
        {r.workOrder.closedByName && <span className="text-xs text-slate-600">closed by {r.workOrder.closedByName} {fmtTime(r.workOrder.closedAt)}</span>}
        {r.workOrder.releasedByName && <span className="text-xs text-slate-600">· released by {r.workOrder.releasedByName} {fmtTime(r.workOrder.qaReleasedAt)}</span>}
      </div>
      <ErrorLine error={error} />
      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <div className="text-xs font-semibold text-slate-600 mb-1">Reconciliation now (computed by the database)</div>
          <Balance s={r.live} />
        </div>
        <div className="space-y-3">
          <div>
            <div className="text-xs font-semibold text-slate-600">Step 1 · Reconciliation review</div>
            {latest
              ? <div className="text-sm">{r.reviewCurrent ? 'Current review' : 'Last review is no longer current'}: {latest.reviewedByName} ({latest.meaning}) {fmtTime(latest.signedAt)} · {latest.snapshot.balanced ? 'balanced' : 'not balanced'}
                  {canPdf && <button className="btn btn-ghost text-xs ml-1" onClick={() => downloadReconciliationPdf(workOrderId, latest.id).catch((e) => setError(errorText(e)))}>Report PDF</button>}</div>
              : <div className="text-sm text-slate-600">Not reviewed yet.</div>}
            {isQa && r.canReview && (
              <button className="btn btn-secondary mt-1" disabled={busy}
                onClick={async () => { const sig = await sign(`Review the reconciliation of ${r.workOrder.orderNumber} (${r.live.balanced ? 'balanced' : 'NOT balanced'})`, ['REVIEW']); if (sig) review.mutate(sig); }}>
                Review and sign reconciliation…
              </button>
            )}
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-600">Step 2 · QA release</div>
            {isQa && r.workOrder.status === 'CLOSED' && (
              <button className="btn btn-primary mt-1" disabled={busy || !r.canRelease}
                onClick={async () => { const sig = await sign(`QA release of ${r.workOrder.orderNumber}`, ['RELEASE']); if (sig) release.mutate(sig); }}>
                QA release…
              </button>
            )}
            {r.workOrder.status === 'CLOSED' && !r.canRelease && <div className="text-xs text-amber-700 mt-1">Release needs a current, balanced, signed review.</div>}
          </div>
          {isQa && r.canRevoke && (
            <div className="flex items-end gap-2">
              <Field label="Revoke the release (only while nothing has shipped)">
                <select aria-label="Revocation reason" className="mt-1 rounded border border-slate-300 px-2 py-2" value={revokeCode} onChange={(e) => setRevokeCode(e.target.value)}>
                  <option value="">Select…</option>
                  {REVOKE_CODES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <button className="btn btn-ghost" disabled={!revokeCode || busy}
                onClick={async () => { const sig = await sign(`Revoke the QA release of ${r.workOrder.orderNumber} — ${revokeCode}`, ['REJECTION']); if (sig) revoke.mutate(sig); }}>
                Revoke release…
              </button>
            </div>
          )}
        </div>
      </div>
      {r.runs.length > 1 && (
        <details className="text-xs"><summary className="cursor-pointer">All reviews ({r.runs.length})</summary>
          {r.runs.map((x) => <div key={x.id}>{fmtTime(x.signedAt)} · {x.reviewedByName} · {x.snapshot.balanced ? 'balanced' : 'not balanced'} · {x.signatureReason}</div>)}
        </details>
      )}
      {modal}
    </div>
  );
}
