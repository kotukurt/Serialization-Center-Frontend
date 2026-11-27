import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  assignWorkOrderLine, getWorkOrderV2, listLineChoices, listSerialPools, reserveSerials, transitionWorkOrderV2, type WorkOrderTransition,
} from '../../api/production';
import { useNotifications } from '../../app/providers/NotificationProvider';
import type { ESignPayload } from '../../shared/esign/useESignModal';
import { PrintJobsPanel } from './PrintJobsPanel';
import { AggregationPanel } from './AggregationPanel';
import { QaReleasePanel } from '../quality/QaReleasePanel';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtDate, fmtTime, inputCls, useProductionRole, useReasonPrompt, useSignature } from './productionUi';

const LABEL: Record<string, string> = {
  WAITING_SERIALS: 'Wait for serial numbers', READY: 'Set READY', IN_PROGRESS: 'Start / resume', PAUSED: 'Pause',
  COMPLETED: 'Complete', CLOSED: 'Close order', CANCELLED: 'Cancel order', ABORTED: 'Abort order',
};
const OPEN_FOR_RESERVATION = ['PLANNED', 'WAITING_SERIALS', 'READY', 'IN_PROGRESS', 'PAUSED'];

/**
 * Work-order detail: serial-number reservation, line assignment and the lifecycle steps the
 * API offers (`allowedTransitions`). Close, cancel and abort are e-signed by the signed-in user
 * (password re-entry, reason, meaning) and are only shown to the roles allowed to sign them.
 * Unit label printing (port step 3) is in PrintJobsPanel; packing, closure labels and rework
 * (step 4) in AggregationPanel; reconciliation review, QA release and revocation (step 6) in
 * QaReleasePanel. Shipping (step 5) has its own pages.
 */
export function ProductionWorkOrderDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { role, has } = useProductionRole();
  const { sign, modal } = useSignature();
  const reasonPrompt = useReasonPrompt();
  const [error, setError] = useState<string | null>(null);
  const [poolId, setPoolId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [lineId, setLineId] = useState('');

  const wo = useQuery({ queryKey: ['v2', 'work-order', id], queryFn: () => getWorkOrderV2(id), enabled: Boolean(id) });
  const canReserve = has('PRODUCTION_SUPERVISOR', 'OPERATOR');
  const canAssign = has('PRODUCTION_SUPERVISOR', 'ADMIN', 'SYSTEM_OWNER');
  const canTransition = has('PRODUCTION_SUPERVISOR', 'OPERATOR', 'QA_MANAGER');
  const pools = useQuery({ queryKey: ['v2', 'pools'], queryFn: listSerialPools, enabled: canReserve });
  const lines = useQuery({ queryKey: ['v2', 'line-choices'], queryFn: listLineChoices, enabled: canAssign });

  const onDone = (msg: string) => (w: Awaited<ReturnType<typeof getWorkOrderV2>>) => {
    notify(msg, 'success');
    setError(null);
    qc.setQueryData(['v2', 'work-order', id], w);
    qc.invalidateQueries({ queryKey: ['v2', 'work-orders'] });
    qc.invalidateQueries({ queryKey: ['v2', 'pools'] });
  };

  const reserve = useMutation({
    mutationFn: () => reserveSerials(id, poolId, Number(quantity)),
    onSuccess: (w) => { onDone(`${quantity} serial numbers reserved`)(w); setQuantity(''); },
    onError: (e) => setError(errorText(e)),
  });
  const transition = useMutation({
    mutationFn: (a: { to: string; sig: ESignPayload | null }) => transitionWorkOrderV2(id, a.to, a.sig),
    onSuccess: (w) => onDone(`Work order is now ${w.status}`)(w),
    onError: (e) => setError(errorText(e)),
  });
  const assign = useMutation({
    mutationFn: (a: { lineId: string; reason: string }) => assignWorkOrderLine(id, { packagingLineId: a.lineId || null, reason: a.reason }),
    onSuccess: (w) => onDone(`Line ${w.lineCode || 'removed'}`)(w),
    onError: (e) => setError(errorText(e)),
  });

  const w = wo.data;
  // SGTIN pools of this product plus SSCC pools (cases / pallets / shippers).
  const usablePools = useMemo(
    () => (pools.data || []).filter((p) => p.isActive && (p.identifierType === 'SSCC' || p.productId === w?.productId)),
    [pools.data, w?.productId],
  );

  const run = async (t: WorkOrderTransition) => {
    if (!w) return;
    let sig: ESignPayload | null = null;
    if (t.requiresEsignature) {
      sig = await sign(`${LABEL[t.toStatus] || t.toStatus} ${w.orderNumber} (${w.status} → ${t.toStatus})`, t.signatureMeanings);
      if (!sig) return;
    }
    transition.mutate({ to: t.toStatus, sig });
  };

  const askAssign = async () => {
    const reason = await reasonPrompt.ask('Change packaging line');
    if (reason) assign.mutate({ lineId, reason });
  };

  if (wo.isLoading) return <div className="text-sm text-slate-600">Loading work order…</div>;
  if (wo.isError || !w) return <ErrorLine error={errorText(wo.error) || 'Work order not found.'} />;

  // A signed step is only offered to the roles that may sign it (the API refuses others).
  const visible = (w.allowedTransitions || []).filter((t) => !t.signerRoles || t.signerRoles.includes(role));
  const qtyOk = Number.isInteger(Number(quantity)) && Number(quantity) >= 1;
  const selectedPool = usablePools.find((p) => p.id === poolId);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link className="text-sm text-blue-700 underline" to="/production/work-orders">← Work orders</Link>
        <h1 className="text-xl font-semibold">Work order {w.orderNumber}</h1>
        <StatusBadge status={w.status} />
      </div>
      <ErrorLine error={error} />
      <div className={`${cardCls} grid md:grid-cols-4 gap-3 text-sm`}>
        <div><div className="text-xs text-slate-500">Product</div>{w.productName} <span className="font-mono text-xs">{w.gtin}</span></div>
        <div><div className="text-xs text-slate-500">Lot / expiry</div>{w.lotNumber} · {fmtDate(w.expiryDate)} {w.lotStatus && <StatusBadge status={w.lotStatus} />}</div>
        <div><div className="text-xs text-slate-500">Market</div>{w.market}</div>
        <div><div className="text-xs text-slate-500">Unit serial numbers reserved / target</div>{w.reservedUnits} / {w.targetQuantity}</div>
        <div><div className="text-xs text-slate-500">Site</div>{w.locationName || '—'}</div>
        <div><div className="text-xs text-slate-500">Line</div>{w.lineCode || '—'}</div>
        <div><div className="text-xs text-slate-500">L4</div>{w.l4SystemId || '—'}</div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className={`${cardCls} space-y-2`}>
          <div className="font-semibold text-sm">Lifecycle</div>
          {!canTransition && <div className="text-xs text-slate-600">Your role cannot change the order status.</div>}
          {canTransition && !visible.length && <div className="text-xs text-slate-600">No step available for your role from {w.status}.</div>}
          {canTransition && (
            <div className="flex flex-wrap gap-2">
              {visible.map((t) => (
                <button key={t.toStatus} className={`btn ${t.toStatus === 'CANCELLED' || t.toStatus === 'ABORTED' ? 'btn-danger' : 'btn-primary'}`} disabled={transition.isPending} onClick={() => run(t)}>
                  {LABEL[t.toStatus] || t.toStatus}{t.requiresEsignature ? ' (e-sign)' : ''}
                </button>
              ))}
            </div>
          )}
        </div>

        {canReserve && OPEN_FOR_RESERVATION.includes(w.status) && (
          <div className={`${cardCls} space-y-2`}>
            <div className="font-semibold text-sm">Reserve serial numbers</div>
            <Field label="Pool">
              <select aria-label="Pool" className={inputCls} value={poolId} onChange={(e) => setPoolId(e.target.value)}>
                <option value="">Select…</option>
                {usablePools.map((p) => (
                  <option key={p.id} value={p.id}>{p.identifierType} · {p.level} · {p.identifierType === 'SSCC' ? `prefix ${p.companyPrefix}` : p.gtin} — {p.available} available</option>
                ))}
              </select>
            </Field>
            <Field label="Quantity"><input aria-label="Reserve quantity" type="number" min={1} className={inputCls} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
            {selectedPool && qtyOk && Number(quantity) > selectedPool.available && (
              <div className="text-xs text-amber-700">Only {selectedPool.available} available — request serial numbers on the pool page first.</div>
            )}
            <button className="btn btn-primary" disabled={!poolId || !qtyOk || reserve.isPending} onClick={() => reserve.mutate()}>Reserve</button>
          </div>
        )}

        {canAssign && ['PLANNED', 'WAITING_SERIALS', 'READY'].includes(w.status) && (
          <div className={`${cardCls} space-y-2`}>
            <div className="font-semibold text-sm">Packaging line</div>
            <Field label="Line">
              <select aria-label="Line" className={inputCls} value={lineId} onChange={(e) => setLineId(e.target.value)}>
                <option value="">— none —</option>
                {(lines.data || []).map((l) => <option key={l.id} value={l.id}>{l.lineCode} — {l.lineName}</option>)}
              </select>
            </Field>
            <button className="btn btn-ghost" disabled={assign.isPending || lineId === (w.packagingLineId || '')} onClick={askAssign}>Assign line (reason)</button>
          </div>
        )}
      </div>

      <PrintJobsPanel workOrderId={w.id} status={w.status} reservedUnits={w.reservedUnits} />
      <AggregationPanel workOrderId={w.id} status={w.status} market={w.market} />
      <QaReleasePanel workOrderId={w.id} status={w.status} />

      <div className="grid md:grid-cols-2 gap-4">
        <div className={`${cardCls} p-0 overflow-hidden`}>
          <div className="px-3 py-2 border-b text-sm font-semibold">Serial numbers on this order</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50"><tr><th className="px-3 py-2 text-left">Level</th><th className="px-3 py-2 text-left">Type</th><th className="px-3 py-2 text-left">Status</th><th className="px-3 py-2 text-right">Count</th></tr></thead>
            <tbody>
              {(w.serials || []).map((s, i) => (
                <tr key={i} className="border-t"><td className="px-3 py-2">{s.level}</td><td className="px-3 py-2">{s.identifierType}</td><td className="px-3 py-2"><StatusBadge status={s.status} /></td><td className="px-3 py-2 text-right">{s.count}</td></tr>
              ))}
              {!(w.serials || []).length && <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-500">None reserved yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className={`${cardCls} p-0 overflow-hidden`}>
          <div className="px-3 py-2 border-b text-sm font-semibold">Status history</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50"><tr><th className="px-3 py-2 text-left">When</th><th className="px-3 py-2 text-left">Change</th><th className="px-3 py-2 text-left">By</th><th className="px-3 py-2 text-left">Signature / reason</th></tr></thead>
            <tbody>
              {(w.history || []).map((h, i) => (
                <tr key={i} className="border-t">
                  <td className="px-3 py-2 text-xs">{fmtTime(h.occurredAt)}</td>
                  <td className="px-3 py-2 text-xs">{h.fromStatus || '—'} → {h.toStatus}</td>
                  <td className="px-3 py-2 text-xs">{h.actor}</td>
                  <td className="px-3 py-2 text-xs">{h.signerFullName ? `${h.signerFullName} (${h.signatureMeaning})` : ''}{h.reasonCode ? ` ${h.reasonCode}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {modal}
      {reasonPrompt.modal}
    </div>
  );
}
