import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  backToPicking, cancelShipment, downloadEpcis, downloadTiPdf, getShipment, issueTiTs, packShipment, pickContainers, shipShipment, type ShipmentDetail,
} from '../../api/shipping';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtTime, useProductionRole, useReasonPrompt, useSignature } from '../production/productionUi';
import { gs1ScanKeyDown } from '../../shared/scan/gs1Scan';

const CANCEL_CODES = ['ORDER_WITHDRAWN', 'PICKING_ERROR', 'PARTNER_NOT_READY', 'OTHER'];

/**
 * Shipment detail (port step 5): pick top-level containers by scan, pack, issue TI/TS with the
 * TS attested by the signed-in user (sale), ship. Ship builds the EPCIS 1.2 document once and
 * sends it synchronously to the MAH's L4; if the L4 does not take it the shipment stays PACKED
 * and Ship resends the same document.
 */
export function ShipmentDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const { sign, modal: signModal } = useSignature();
  const reasonPrompt = useReasonPrompt();
  const canPick = has('PRODUCTION_SUPERVISOR', 'OPERATOR');
  const canPlan = has('PRODUCTION_SUPERVISOR');
  const canAttest = has('PRODUCTION_SUPERVISOR', 'QA_MANAGER');
  const canExport = has('PRODUCTION_SUPERVISOR', 'QA_MANAGER', 'ADMIN');
  const [codes, setCodes] = useState('');
  const [cancelCode, setCancelCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const q = useQuery({ queryKey: ['v2', 'shipment', id], queryFn: () => getShipment(id), enabled: Boolean(id) });
  const done = (msg: string) => (s: ShipmentDetail) => { qc.setQueryData(['v2', 'shipment', id], s); qc.invalidateQueries({ queryKey: ['v2', 'shipments'] }); setError(null); notify(msg, 'success'); };
  const fail = (e: unknown) => { setError(errorText(e)); qc.invalidateQueries({ queryKey: ['v2', 'shipment', id] }); };

  const pick = useMutation({
    mutationFn: () => pickContainers(id, codes.split(/[\r\n]+/).map((c) => c.trim()).filter(Boolean)),
    onSuccess: (r) => { setCodes(''); done(`${r.added.length} container(s) picked`)(r.shipment); },
    onError: fail,
  });
  const pack = useMutation({ mutationFn: () => packShipment(id), onSuccess: done('Shipment packed; contents frozen'), onError: fail });
  const unpack = useMutation({ mutationFn: () => backToPicking(id), onSuccess: done('Back to picking'), onError: fail });
  const tits = useMutation({ mutationFn: (sig: Parameters<typeof issueTiTs>[1]) => issueTiTs(id, sig), onSuccess: done('TI issued; TS attested'), onError: fail });
  const ship = useMutation({ mutationFn: () => shipShipment(id), onSuccess: done('Shipped: the L4 accepted the EPCIS document'), onError: fail });
  const cancel = useMutation({ mutationFn: (a: { code: string; comment: string }) => cancelShipment(id, a.code, a.comment), onSuccess: done('Shipment cancelled'), onError: fail });

  const s = q.data;
  if (!s) return <div className="p-4 text-sm text-slate-600">{q.isError ? errorText(q.error) : 'Loading…'}</div>;
  const isSale = s.shipmentType === 'SALE';
  const ti = s.tiDocuments.find((d) => d.status !== 'SUPERSEDED');
  const tx = s.transmissions[0];
  const busy = pick.isPending || pack.isPending || unpack.isPending || tits.isPending || ship.isPending || cancel.isPending;
  const units = Object.values(s.unitSummary || {}).reduce((a, b) => a + b, 0);

  const attest = async () => {
    const sig = await sign(`Attest the DSCSA transaction statement for ${s.shipmentNumber} (${units} units to ${s.partnerName})`, ['ATTESTATION']);
    if (sig) tits.mutate(sig);
  };
  const doCancel = async () => {
    const comment = await reasonPrompt.ask(`Cancel ${s.shipmentNumber} (${cancelCode})`);
    if (comment) cancel.mutate({ code: cancelCode, comment });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link to="/shipping/shipments" className="text-blue-700 underline text-sm">← Shipments</Link>
        <h1 className="text-xl font-semibold">Shipment {s.shipmentNumber}</h1>
        <StatusBadge status={s.status} />
      </div>
      <ErrorLine error={error} />
      <div className={`${cardCls} grid md:grid-cols-4 gap-3 text-sm`}>
        <div><div className="text-xs text-slate-500">Type</div>{isSale ? 'Sale (TI/TS + EPCIS)' : `Transfer on behalf of ${s.ownerName}`}</div>
        <div><div className="text-xs text-slate-500">Ship from</div>{s.shipFromName}<div className="text-xs font-mono">{s.shipFromGln}</div></div>
        <div><div className="text-xs text-slate-500">Ship to</div>{s.partnerName} · {s.shipToName}<div className="text-xs font-mono">{s.shipToGln}</div></div>
        <div><div className="text-xs text-slate-500">EPCIS to L4</div>{s.l4SystemId} · {s.l4PartnerName}</div>
        <div><div className="text-xs text-slate-500">PO / invoice / carrier</div>{[s.customerPoNumber, s.invoiceNumber, s.carrier].filter(Boolean).join(' · ') || '—'}</div>
        <div><div className="text-xs text-slate-500">Created</div>{fmtTime(s.createdAt)} · {s.createdByName}</div>
        <div><div className="text-xs text-slate-500">Shipped</div>{s.shippedAt ? `${fmtTime(s.shippedAt)} · ${s.shippedByName}` : '—'}</div>
        {s.status === 'CANCELLED' && <div><div className="text-xs text-slate-500">Cancelled</div>{s.cancelReason} · {s.cancelledByName}</div>}
      </div>

      <div className={`${cardCls} space-y-3`}>
        <div className="font-semibold text-sm">Contents ({s.contents.length} containers, {units} units)</div>
        {canPick && s.status === 'PICKING' && (
          <div className="grid md:grid-cols-[1fr_auto] gap-2 items-end">
            <Field label="Scanned codes of top-level containers (one per line)">
              <textarea aria-label="Scanned containers" className="mt-1 w-full border rounded p-2 font-mono text-xs" rows={3} value={codes} onChange={(e) => setCodes(e.target.value)} onKeyDown={gs1ScanKeyDown(setCodes)} />
            </Field>
            <button className="btn btn-secondary" disabled={!codes.trim() || busy} onClick={() => pick.mutate()}>Pick</button>
          </div>
        )}
        <table className="w-full text-sm">
          <thead className="bg-slate-50"><tr><th className="px-2 py-1 text-left">Container</th><th className="px-2 py-1 text-left">Status</th><th className="px-2 py-1 text-right">Units</th><th className="px-2 py-1 text-left">Picked</th></tr></thead>
          <tbody>
            {s.contents.map((c) => (
              <tr key={c.id} className="border-t">
                <td className="px-2 py-1"><span className="text-xs text-slate-500">{c.level}{c.closureType ? ` ${c.closureType}` : ''}</span> <span className="font-mono text-xs">{c.code}</span></td>
                <td className="px-2 py-1"><StatusBadge status={c.status} /></td>
                <td className="px-2 py-1 text-right">{c.units}</td>
                <td className="px-2 py-1 text-xs">{fmtTime(c.addedAt)} · {c.addedByName}</td>
              </tr>
            ))}
            {!s.contents.length && <tr><td colSpan={4} className="px-2 py-3 text-center text-slate-500">Nothing picked yet.</td></tr>}
          </tbody>
        </table>
        <div className="flex flex-wrap gap-2">
          {canPick && s.status === 'PICKING' && <button className="btn btn-primary" disabled={!s.contents.length || busy} onClick={() => pack.mutate()}>Pack (freeze contents)</button>}
          {canPick && s.status === 'PACKED' && !ti && !s.epcisDocument && <button className="btn btn-ghost" disabled={busy} onClick={() => unpack.mutate()}>Back to picking</button>}
        </div>
      </div>

      {isSale && (
        <div className={`${cardCls} space-y-2`}>
          <div className="font-semibold text-sm">Transaction information / statement (DSCSA)</div>
          {!ti && <div className="text-xs text-slate-600">Issued after packing. The transaction statement is attested with your e-signature.</div>}
          {!ti && canAttest && s.status === 'PACKED' && <button className="btn btn-primary" disabled={busy} onClick={attest}>Issue TI and attest TS…</button>}
          {ti && (
            <div className="text-sm space-y-1">
              <div><StatusBadge status={ti.status} /> issued {String(ti.transactionDate).slice(0, 10)} · attested by {ti.attestedByName} ({ti.meaning}) {fmtTime(ti.signedAt)}</div>
              {ti.products.map((p, i) => <div key={i} className="text-xs">{p.name} · NDC {p.ndc || 'n/a'} · GTIN {p.gtin} · lot {p.lot} · exp {p.expiry} · <b>{p.quantity}</b></div>)}
              <div className="text-xs font-mono text-slate-500">SHA-256 {ti.documentHash}</div>
              {canExport && <button className="btn btn-ghost text-xs" onClick={() => downloadTiPdf(s.id, ti.id).catch(fail)}>PDF summary</button>}
            </div>
          )}
        </div>
      )}

      <div className={`${cardCls} space-y-2`}>
        <div className="font-semibold text-sm">EPCIS exchange with the L4</div>
        {s.epcisDocument
          ? <div className="text-xs">Document {s.epcisDocument.instanceId} · {s.epcisDocument.eventCount} events · SHA-256 <span className="font-mono">{s.epcisDocument.documentHash}</span>
              {canExport && <button className="btn btn-ghost text-xs ml-2" onClick={() => downloadEpcis(s.id).catch(fail)}>EPCIS XML</button>}</div>
          : <div className="text-xs text-slate-600">Built when the shipment is shipped (EPCIS 1.2: commissioning, aggregation, shipping events).</div>}
        {tx && (
          <div className="text-xs"><StatusBadge status={tx.status} /> attempt {tx.attempts} · {tx.l4SystemId}{tx.acknowledgedAt ? ` · accepted ${fmtTime(tx.acknowledgedAt)}` : ''}
            {tx.lastError && <span className="text-red-700"> · {tx.lastError}</span>}
            {tx.ackPayload && (tx.ackPayload as { messageId?: string }).messageId && <span> · message {(tx.ackPayload as { messageId?: string }).messageId}</span>}
          </div>
        )}
        {canPlan && s.status === 'PACKED' && (
          <button className="btn btn-primary" disabled={busy || (isSale && !ti)} onClick={() => ship.mutate()}>
            {ship.isPending ? 'Sending to the L4…' : tx?.status === 'FAILED' ? 'Ship (resend the same EPCIS document)' : 'Ship'}
          </button>
        )}
        {isSale && !ti && s.status === 'PACKED' && <div className="text-xs text-amber-700">A sale ships only with its TI/TS.</div>}
      </div>

      {canPlan && ['PICKING', 'PACKED'].includes(s.status) && (
        <div className={`${cardCls} flex items-end gap-2`}>
          <Field label="Cancel with reason code">
            <select aria-label="Cancel reason" className="mt-1 rounded border border-slate-300 px-2 py-2" value={cancelCode} onChange={(e) => setCancelCode(e.target.value)}>
              <option value="">Select…</option>
              {CANCEL_CODES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <button className="btn btn-ghost" disabled={!cancelCode || busy} onClick={doCancel}>Cancel shipment…</button>
        </div>
      )}
      {signModal}
      {reasonPrompt.modal}
    </div>
  );
}
