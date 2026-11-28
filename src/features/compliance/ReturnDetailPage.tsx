import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  closeReturn, decommissionReturnItem, getReturn, getReturnOptions, receiveReturnItem, reinstateReturnItem, verifyReturnItem, type ReturnItem, type ReturnView,
} from '../../api/compliance';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtTime, inputCls, useProductionRole, useSignature } from '../production/productionUi';
import { gs1ScanKeyDown } from '../../shared/scan/gs1Scan';

/**
 * Return detail (port step 7): receive items by scan; per item the receiving check (label scan with
 * the verifier's grade + VRS through the L4 / VRS interface); then QA reinstates (signed) or the
 * item is decommissioned. A failed check quarantines the item under a new investigation.
 */
export function ReturnDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const { sign, modal } = useSignature();
  const canReceive = has('PRODUCTION_SUPERVISOR', 'OPERATOR', 'QA_MANAGER');
  const isQa = has('QA_MANAGER');
  const canDecom = has('PRODUCTION_SUPERVISOR', 'QA_MANAGER');
  const [code, setCode] = useState('');
  const [check, setCheck] = useState<Record<string, { data: string; grade: string; reason: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['v2', 'return', id], queryFn: () => getReturn(id) });
  const opts = useQuery({ queryKey: ['v2', 'return-options'], queryFn: getReturnOptions, enabled: canDecom });
  const done = (msg: string) => (r: ReturnView) => { qc.setQueryData(['v2', 'return', id], r); qc.invalidateQueries({ queryKey: ['v2', 'returns'] }); setError(null); notify(msg, 'success'); };
  const fail = (e: unknown) => setError(errorText(e));
  const receive = useMutation({ mutationFn: () => receiveReturnItem(id, code.trim()), onSuccess: (r) => { setCode(''); done('Item received')(r); }, onError: fail });
  const verify = useMutation({ mutationFn: (i: ReturnItem) => verifyReturnItem(id, i.id, check[i.id].data, check[i.id].grade), onSuccess: done('Receiving check recorded'), onError: fail });
  const reinstate = useMutation({ mutationFn: (a: { i: ReturnItem; sig: Parameters<typeof reinstateReturnItem>[2] }) => reinstateReturnItem(id, a.i.id, a.sig), onSuccess: done('Back in stock'), onError: fail });
  const decom = useMutation({ mutationFn: (a: { i: ReturnItem; code: string; sig: Parameters<typeof decommissionReturnItem>[3] }) => decommissionReturnItem(id, a.i.id, a.code, a.sig), onSuccess: done('Decommissioned'), onError: fail });
  const close = useMutation({ mutationFn: () => closeReturn(id), onSuccess: done('Return closed'), onError: fail });

  const r = q.data;
  if (!r) return <div className="p-4 text-sm">{q.isError ? errorText(q.error) : 'Loading…'}</div>;
  const open = r.status === 'OPEN';
  const busy = receive.isPending || verify.isPending || reinstate.isPending || decom.isPending || close.isPending;
  const set = (itemId: string, k: 'data' | 'grade' | 'reason', v: string) =>
    setCheck((c) => ({ ...c, [itemId]: { ...{ data: '', grade: 'A', reason: '' }, ...c[itemId], [k]: v } }));

  const doReinstate = async (i: ReturnItem) => { const sig = await sign(`Reinstate returned ${i.level} ${i.code} (verified) into stock`, ['APPROVAL']); if (sig) reinstate.mutate({ i, sig }); };
  const doDecom = async (i: ReturnItem) => {
    const codeSel = check[i.id]?.reason;
    const reason = (opts.data?.decommissionReasons || []).find((x) => x.code === codeSel);
    let sig = null;
    if (reason?.requiresEsignature) { sig = await sign(`Decommission returned ${i.code} — ${codeSel}`, ['RESPONSIBILITY', 'APPROVAL']); if (!sig) return; }
    decom.mutate({ i, code: codeSel, sig });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link to="/returns" className="text-blue-700 underline text-sm">← Returns</Link>
        <h1 className="text-xl font-semibold">Return {r.returnNumber}</h1><StatusBadge status={r.status} />
      </div>
      <ErrorLine error={error} />
      <div className={`${cardCls} grid md:grid-cols-4 gap-3 text-sm`}>
        <div><div className="text-xs text-slate-500">From</div>{r.partnerName}</div>
        <div><div className="text-xs text-slate-500">Shipment</div>{r.shipmentNumber}</div>
        <div><div className="text-xs text-slate-500">Reason</div>{r.reasonCode}</div>
        <div><div className="text-xs text-slate-500">Received</div>{r.receivedAtName} · {fmtTime(r.createdAt)} · {r.createdByName}</div>
      </div>
      {canReceive && open && (
        <div className={`${cardCls} grid md:grid-cols-[1fr_auto] gap-2 items-end`}>
          <Field label="Scan a returned item (case, pallet or pack)">
            <input aria-label="Returned item code" className={`${inputCls} font-mono text-xs`} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={gs1ScanKeyDown(setCode)} />
          </Field>
          <button className="btn btn-secondary" disabled={!code.trim() || busy} onClick={() => receive.mutate()}>Receive</button>
        </div>
      )}
      <div className={`${cardCls} space-y-3`}>
        <div className="font-semibold text-sm">Items</div>
        {r.items.map((i) => (
          <div key={i.id} className="rounded border border-slate-200 p-2 space-y-2" aria-label={`Returned item ${i.code}`}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-xs text-slate-500">{i.level}{i.children ? ` (${i.children} inside)` : ''}</span><span className="font-mono text-xs">{i.code}</span>
              <StatusBadge status={i.status} /><span className="text-xs">disposition <b>{i.disposition}</b></span>
              {i.lastScan && <span className="text-xs">scan {i.lastScan}</span>}
              {i.vrs && <span className={`text-xs ${i.vrs.verified ? 'text-emerald-700' : 'text-red-700'}`}>VRS {i.vrs.verified ? 'verified' : `not verified: ${i.vrs.reason}`}</span>}
              {i.investigationId && <Link className="text-xs text-blue-700 underline" to={`/investigations/${i.investigationId}`}>investigation</Link>}
            </div>
            {open && i.disposition === 'PENDING' && i.status === 'RETURNED' && (
              <div className="grid md:grid-cols-[1fr_90px_auto] gap-2 items-end">
                {canReceive && <>
                  <Field label="Receiving scan (data read from the package / label)">
                    <input aria-label={`Scan data ${i.code}`} className={`${inputCls} font-mono text-xs`} value={check[i.id]?.data || ''} onChange={(e) => set(i.id, 'data', e.target.value)} onKeyDown={gs1ScanKeyDown((v) => set(i.id, 'data', v))} />
                  </Field>
                  <Field label="Grade">
                    <select aria-label={`Grade ${i.code}`} className={inputCls} value={check[i.id]?.grade || 'A'} onChange={(e) => set(i.id, 'grade', e.target.value)}>
                      {['A', 'B', 'C', 'D', 'F'].map((g) => <option key={g}>{g}</option>)}
                    </select>
                  </Field>
                  <button className="btn btn-secondary" disabled={!check[i.id]?.data || busy} onClick={() => verify.mutate(i)}>Check (scan + VRS)</button>
                </>}
              </div>
            )}
            {open && ['PENDING', 'QUARANTINED'].includes(i.disposition) && (
              <div className="flex flex-wrap items-end gap-2">
                {isQa && i.status === 'RETURNED' && i.disposition === 'PENDING' && <button className="btn btn-primary" disabled={busy} onClick={() => doReinstate(i)}>Reinstate…</button>}
                {canDecom && i.disposition === 'PENDING' && (
                  <>
                    <select aria-label={`Decommission reason ${i.code}`} className="rounded border border-slate-300 px-2 py-2 text-sm" value={check[i.id]?.reason || ''} onChange={(e) => set(i.id, 'reason', e.target.value)}>
                      <option value="">Decommission reason…</option>
                      {(opts.data?.decommissionReasons || []).map((x) => <option key={`${x.market}:${x.code}`} value={x.code}>{x.code} ({x.market}){x.requiresEsignature ? ' — signature' : ''}</option>)}
                    </select>
                    <button className="btn btn-ghost" disabled={!check[i.id]?.reason || busy} onClick={() => doDecom(i)}>Decommission</button>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
        {!r.items.length && <div className="text-sm text-slate-500">No items yet.</div>}
        {canReceive && open && <button className="btn btn-ghost" disabled={busy || !r.items.length} onClick={() => close.mutate()}>Close return</button>}
      </div>
      {modal}
    </div>
  );
}
