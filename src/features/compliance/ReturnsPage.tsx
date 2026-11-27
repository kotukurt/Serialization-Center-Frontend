import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { createReturn, getReturnOptions, listReturns } from '../../api/compliance';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtTime, inputCls, useProductionRole } from '../production/productionUi';

const RETURN_REASONS = ['SALEABLE_RETURN', 'DAMAGED', 'EXPIRED', 'RECALL', 'WRONG_DELIVERY'];

/** Returns (port step 7): a return documents goods coming back from the partner of a shipped shipment. */
export function ReturnsPage() {
  const navigate = useNavigate();
  const { has } = useProductionRole();
  const canReceive = has('PRODUCTION_SUPERVISOR', 'OPERATOR', 'QA_MANAGER');
  const [form, setForm] = useState({ shipmentId: '', reasonCode: 'SALEABLE_RETURN', receivedLocationId: '', notes: '' });
  const [error, setError] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['v2', 'returns'], queryFn: listReturns });
  const options = useQuery({ queryKey: ['v2', 'return-options'], queryFn: getReturnOptions, enabled: canReceive });
  const create = useMutation({ mutationFn: () => createReturn(form), onSuccess: (r) => navigate(`/returns/${r.id}`), onError: (e) => setError(errorText(e)) });
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Returns</h1>
      {canReceive && (
        <div className={`${cardCls} space-y-3`}>
          <div className="font-semibold text-sm">Receive a return</div>
          <ErrorLine error={error} />
          <div className="grid md:grid-cols-4 gap-3">
            <Field label="Shipped shipment">
              <select aria-label="Shipment" className={inputCls} value={form.shipmentId} onChange={(e) => setForm({ ...form, shipmentId: e.target.value })}>
                <option value="">Select…</option>
                {(options.data?.shipments || []).map((s) => <option key={s.id} value={s.id}>{s.shipmentNumber} · {s.partnerName}</option>)}
              </select>
            </Field>
            <Field label="Reason">
              <select aria-label="Return reason" className={inputCls} value={form.reasonCode} onChange={(e) => setForm({ ...form, reasonCode: e.target.value })}>
                {RETURN_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="Received at">
              <select aria-label="Received at" className={inputCls} value={form.receivedLocationId} onChange={(e) => setForm({ ...form, receivedLocationId: e.target.value })}>
                <option value="">Select…</option>
                {(options.data?.locations || []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </Field>
            <Field label="Notes"><input aria-label="Notes" className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          </div>
          <button className="btn btn-primary" disabled={!form.shipmentId || !form.receivedLocationId || create.isPending} onClick={() => create.mutate()}>Create return</button>
        </div>
      )}
      <div className={cardCls}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50"><tr>
            <th className="px-2 py-1 text-left">Return</th><th className="px-2 py-1 text-left">Shipment / partner</th><th className="px-2 py-1 text-left">Reason</th>
            <th className="px-2 py-1 text-right">Items (open)</th><th className="px-2 py-1 text-left">Status</th><th className="px-2 py-1 text-left">Received</th>
          </tr></thead>
          <tbody>
            {(list.data || []).map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-2 py-1"><Link className="text-blue-700 underline" to={`/returns/${r.id}`}>{r.returnNumber}</Link></td>
                <td className="px-2 py-1 text-xs">{r.shipmentNumber} · {r.partnerName}</td>
                <td className="px-2 py-1 text-xs">{r.reasonCode}</td>
                <td className="px-2 py-1 text-right">{r.items} ({r.pending})</td>
                <td className="px-2 py-1"><StatusBadge status={r.status} /></td>
                <td className="px-2 py-1 text-xs">{fmtTime(r.createdAt)}</td>
              </tr>
            ))}
            {!(list.data || []).length && <tr><td colSpan={6} className="px-2 py-4 text-center text-slate-500">No returns.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
