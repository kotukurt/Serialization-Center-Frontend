import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { changeLotStatus, getLot, type LotStatus, type LotTransition } from '../../api/production';
import { useNotifications } from '../../app/providers/NotificationProvider';
import type { ESignPayload } from '../../shared/esign/useESignModal';
import { ErrorLine, StatusBadge, cardCls, errorText, fmtDate, fmtTime, useProductionRole, useSignature } from './productionUi';

const ACTION: Record<LotStatus, string> = {
  RELEASED: 'Release lot', BLOCKED: 'Block lot', OPEN: 'Unblock lot', RECALLED: 'Recall lot', WITHDRAWN: 'Withdraw lot',
};

/**
 * Lot detail with the QA disposition (release / block / unblock / recall / withdraw).
 * Each disposition is an e-signature by the signed-in QA manager (password re-entry,
 * reason, meaning); the API records it in the lot history and the audit trail.
 */
export function LotDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const isQa = has('QA_MANAGER');
  const { sign, modal } = useSignature();
  const [error, setError] = useState<string | null>(null);

  const lot = useQuery({ queryKey: ['v2', 'lot', id], queryFn: () => getLot(id), enabled: Boolean(id) });

  const change = useMutation({
    mutationFn: (a: { to: LotStatus; sig: ESignPayload }) => changeLotStatus(id, a.to, a.sig),
    onSuccess: (l) => {
      notify(`Lot ${l.lotNumber} is now ${l.status}`, 'success');
      setError(null);
      qc.setQueryData(['v2', 'lot', id], l);
      qc.invalidateQueries({ queryKey: ['v2', 'lots'] });
    },
    onError: (e) => setError(errorText(e)),
  });

  const run = async (t: LotTransition) => {
    const l = lot.data;
    if (!l) return;
    const sig = await sign(`${ACTION[t.toStatus]} ${l.lotNumber} (${l.status} → ${t.toStatus})`, t.meanings);
    if (sig) change.mutate({ to: t.toStatus, sig });
  };

  if (lot.isLoading) return <div className="text-sm text-slate-600">Loading lot…</div>;
  if (lot.isError || !lot.data) return <ErrorLine error={errorText(lot.error) || 'Lot not found.'} />;
  const l = lot.data;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link className="text-sm text-blue-700 underline" to="/production/lots">← Lots</Link>
        <h1 className="text-xl font-semibold">Lot {l.lotNumber}</h1>
        <StatusBadge status={l.status} />
        {l.expired && <span className="text-xs font-semibold text-red-700">EXPIRED</span>}
      </div>
      <ErrorLine error={error} />
      <div className={`${cardCls} grid md:grid-cols-3 gap-3 text-sm`}>
        <div><div className="text-xs text-slate-500">Product</div>{l.productName}</div>
        <div><div className="text-xs text-slate-500">GTIN</div><span className="font-mono">{l.gtin}</span></div>
        <div><div className="text-xs text-slate-500">Expiry (AI 17)</div>{fmtDate(l.expiryDate)}</div>
        <div><div className="text-xs text-slate-500">Manufactured</div>{fmtDate(l.manufacturingDate)}</div>
        <div><div className="text-xs text-slate-500">In use</div>{l.inUse ? 'yes — lot number and expiry are frozen' : 'no'}</div>
        <div><div className="text-xs text-slate-500">Status reason</div>{l.statusReason || '—'}</div>
      </div>

      <div className={`${cardCls} space-y-2`}>
        <div className="font-semibold text-sm">QA disposition</div>
        {!isQa && <div className="text-xs text-slate-600">Lot dispositions are signed by a QA manager.</div>}
        {isQa && !(l.allowedTransitions || []).length && <div className="text-xs text-slate-600">No further disposition from {l.status}.</div>}
        {isQa && (
          <div className="flex flex-wrap gap-2">
            {(l.allowedTransitions || []).map((t) => (
              <button key={t.toStatus} className={`btn ${t.toStatus === 'RELEASED' || t.toStatus === 'OPEN' ? 'btn-primary' : 'btn-danger'}`} disabled={change.isPending} onClick={() => run(t)}>
                {ACTION[t.toStatus] || t.toStatus}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={`${cardCls} p-0 overflow-hidden`}>
        <div className="px-3 py-2 border-b text-sm font-semibold">Lot history</div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50">
            <tr><th className="px-3 py-2 text-left">When</th><th className="px-3 py-2 text-left">Change</th><th className="px-3 py-2 text-left">By</th><th className="px-3 py-2 text-left">Signature</th><th className="px-3 py-2 text-left">Reason</th></tr>
          </thead>
          <tbody>
            {(l.history || []).map((h, i) => (
              <tr key={i} className="border-t">
                <td className="px-3 py-2 text-xs">{fmtTime(h.occurredAt)}</td>
                <td className="px-3 py-2 text-xs">{h.fromStatus || '—'} → {h.toStatus}</td>
                <td className="px-3 py-2 text-xs">{h.actor}</td>
                <td className="px-3 py-2 text-xs">{h.signerFullName ? `${h.signerFullName} (${h.signatureMeaning})` : '—'}</td>
                <td className="px-3 py-2 text-xs">{h.reason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modal}
    </div>
  );
}
