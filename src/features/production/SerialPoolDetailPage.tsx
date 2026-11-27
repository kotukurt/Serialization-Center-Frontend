import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSerialPool, newReplenishmentKey, replenishPool, setSerialPoolActive } from '../../api/production';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtTime, inputCls, useProductionRole, useReasonPrompt } from './productionUi';

/**
 * Pool detail and synchronous replenishment (Mode B). One Idempotency-Key per user request:
 * it is kept until the request succeeds, so pressing the button again after a timeout or an
 * error returns the same request instead of ordering serial numbers twice.
 * Automatic top-up and asynchronous L4 completion are not part of this screen yet.
 */
export function SerialPoolDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const canReplenish = has('PRODUCTION_SUPERVISOR', 'OPERATOR');
  const canManage = has('PRODUCTION_SUPERVISOR', 'ADMIN');
  const [quantity, setQuantity] = useState('');
  const [requestKey, setRequestKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reasonPrompt = useReasonPrompt();

  const pool = useQuery({ queryKey: ['v2', 'pool', id], queryFn: () => getSerialPool(id), enabled: Boolean(id) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['v2', 'pool', id] }); qc.invalidateQueries({ queryKey: ['v2', 'pools'] }); };

  const replenish = useMutation({
    mutationFn: (a: { qty: number; key: string }) => replenishPool(id, a.qty, a.key),
    onSuccess: (r) => {
      if (r.status === 'REQUESTED') notify('Request sent; the L4 answers later (asynchronous). It stays REQUESTED until then.', 'info');
      else notify(`${r.receivedQuantity ?? 0} of ${r.requestedQuantity} serial numbers ${r.status}`, r.status === 'RECEIVED' ? 'success' : 'warning');
      setRequestKey(null);
      setQuantity('');
      setError(null);
      refresh();
    },
    onError: (e) => { setError(`${errorText(e)} — pressing "Request" again repeats the same request.`); refresh(); },
  });

  const toggle = useMutation({
    mutationFn: (a: { active: boolean; reason: string }) => setSerialPoolActive(id, a.active, a.reason),
    onSuccess: (p) => { notify(`Pool ${p.isActive ? 'activated' : 'deactivated'}`, 'success'); setError(null); refresh(); },
    onError: (e) => setError(errorText(e)),
  });

  const submit = () => {
    const qty = Number(quantity);
    const key = requestKey || newReplenishmentKey();
    setRequestKey(key);
    replenish.mutate({ qty, key });
  };

  const askToggle = async (active: boolean) => {
    const reason = await reasonPrompt.ask(`${active ? 'Activate' : 'Deactivate'} pool`);
    if (reason) toggle.mutate({ active, reason });
  };

  if (pool.isLoading) return <div className="text-sm text-slate-600">Loading pool…</div>;
  if (pool.isError || !pool.data) return <ErrorLine error={errorText(pool.error) || 'Pool not found.'} />;
  const p = pool.data;
  const qtyOk = Number.isInteger(Number(quantity)) && Number(quantity) >= 1 && Number(quantity) <= 100000;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link className="text-sm text-blue-700 underline" to="/production/serial-pools">← Pools</Link>
        <h1 className="text-xl font-semibold">{p.identifierType} pool · {p.level}</h1>
        <StatusBadge status={p.isActive ? 'ACTIVE' : 'INACTIVE'} />
      </div>
      <ErrorLine error={error} />
      <div className={`${cardCls} grid md:grid-cols-4 gap-3 text-sm`}>
        <div><div className="text-xs text-slate-500">For</div>{p.identifierType === 'SGTIN' ? <span className="font-mono">{p.gtin}</span> : `prefix ${p.companyPrefix}`}</div>
        <div><div className="text-xs text-slate-500">Source</div>{p.source}</div>
        <div><div className="text-xs text-slate-500">Available / total</div>{p.available} / {p.total}</div>
        <div><div className="text-xs text-slate-500">Threshold / refill</div>{p.minThreshold} / {p.refillQuantity}</div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {canReplenish && (
          <div className={`${cardCls} space-y-2`}>
            <div className="font-semibold text-sm">Request serial numbers</div>
            <Field label="Quantity">
              <input aria-label="Quantity" type="number" min={1} max={100000} className={inputCls} value={quantity}
                onChange={(e) => { setQuantity(e.target.value); setRequestKey(null); }} disabled={!p.isActive || replenish.isPending} />
            </Field>
            <button className="btn btn-primary" disabled={!p.isActive || !qtyOk || replenish.isPending} onClick={submit}>
              {replenish.isPending ? 'Requesting…' : requestKey ? 'Repeat request' : 'Request'}
            </button>
            {requestKey && <div className="text-xs text-slate-500">Request key: <span className="font-mono">{requestKey}</span></div>}
          </div>
        )}
        {canManage && (
          <div className={`${cardCls} space-y-2`}>
            <div className="font-semibold text-sm">Pool state</div>
            <button className="btn btn-ghost" disabled={toggle.isPending} onClick={() => askToggle(!p.isActive)}>{p.isActive ? 'Deactivate pool' : 'Activate pool'}</button>
          </div>
        )}
      </div>

      <div className={`${cardCls} p-0 overflow-hidden`}>
        <div className="px-3 py-2 border-b text-sm font-semibold">Requests (latest 50)</div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-3 py-2 text-left">Requested</th><th className="px-3 py-2 text-left">By</th><th className="px-3 py-2 text-right">Asked</th>
              <th className="px-3 py-2 text-right">Received</th><th className="px-3 py-2 text-left">Status</th><th className="px-3 py-2 text-left">Request key / L4 id</th><th className="px-3 py-2 text-left">Error</th>
            </tr>
          </thead>
          <tbody>
            {(p.replenishments || []).map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-3 py-2 text-xs">{fmtTime(r.requestedAt)}</td>
                <td className="px-3 py-2 text-xs">{r.requestedBy || '—'}</td>
                <td className="px-3 py-2 text-right">{r.requestedQuantity}</td>
                <td className="px-3 py-2 text-right">{r.receivedQuantity ?? '—'}</td>
                <td className="px-3 py-2"><StatusBadge status={r.status} /></td>
                <td className="px-3 py-2 font-mono text-xs">{r.correlationId}{r.externalRequestId ? ` / ${r.externalRequestId}` : ''}</td>
                <td className="px-3 py-2 text-xs text-red-700">{r.errorMessage || ''}</td>
              </tr>
            ))}
            {!(p.replenishments || []).length && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">No requests yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {reasonPrompt.modal}
    </div>
  );
}
