import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addHolds, closeInvestigation, decommissionHeld, determineInvestigation, getInvestigation, recordNotifications, releaseHolds, type InvestigationView,
} from '../../api/compliance';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtTime, inputCls, useProductionRole, useSignature } from '../production/productionUi';
import { gs1ScanKeyDown } from '../../shared/scan/gs1Scan';

/**
 * Investigation (DSCSA §582 suspect / illegitimate product; port step 7): items on hold, QA
 * determination (signed), for ILLEGITIMATE the FDA Form 3911 and partner notifications (24 h) and
 * decommissioning, for CLEARED the signed release of the holds, then the signed closure.
 */
export function InvestigationDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const { sign, modal } = useSignature();
  const isQa = has('QA_MANAGER');
  const canHold = has('QA_MANAGER', 'PRODUCTION_SUPERVISOR');
  const [codes, setCodes] = useState('');
  const [basis, setBasis] = useState('');
  const [n, setN] = useState({ fdaForm3911Ref: '', fdaNotifiedAt: '', partnersNotifiedAt: '' });
  const [error, setError] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['v2', 'investigation', id], queryFn: () => getInvestigation(id) });
  const done = (msg: string) => (v: InvestigationView) => { qc.setQueryData(['v2', 'investigation', id], v); qc.invalidateQueries({ queryKey: ['v2', 'investigations'] }); setError(null); notify(msg, 'success'); };
  const fail = (e: unknown) => setError(errorText(e));
  const hold = useMutation({ mutationFn: () => addHolds(id, codes.split(/[\r\n]+/).map((c) => c.trim()).filter(Boolean), 'Placed under investigation'), onSuccess: (v) => { setCodes(''); done('Items on hold')(v); }, onError: fail });
  const determine = useMutation({ mutationFn: (a: { c: 'CLEARED' | 'ILLEGITIMATE'; sig: Parameters<typeof determineInvestigation>[3] }) => determineInvestigation(id, a.c, basis, a.sig), onSuccess: done('Determination recorded'), onError: fail });
  const notif = useMutation({
    mutationFn: () => recordNotifications(id, {
      ...(n.fdaForm3911Ref ? { fdaForm3911Ref: n.fdaForm3911Ref } : {}),
      ...(n.fdaNotifiedAt ? { fdaNotifiedAt: new Date(n.fdaNotifiedAt).toISOString() } : {}),
      ...(n.partnersNotifiedAt ? { partnersNotifiedAt: new Date(n.partnersNotifiedAt).toISOString() } : {}),
    }), onSuccess: done('Notifications recorded'), onError: fail,
  });
  const release = useMutation({ mutationFn: (sig: Parameters<typeof releaseHolds>[1]) => releaseHolds(id, sig), onSuccess: done('Holds released'), onError: fail });
  const decom = useMutation({ mutationFn: (sig: Parameters<typeof decommissionHeld>[1]) => decommissionHeld(id, sig), onSuccess: done('Held items decommissioned'), onError: fail });
  const close = useMutation({ mutationFn: (sig: Parameters<typeof closeInvestigation>[1]) => closeInvestigation(id, sig), onSuccess: done('Investigation closed'), onError: fail });

  const v = q.data;
  if (!v) return <div className="p-4 text-sm">{q.isError ? errorText(q.error) : 'Loading…'}</div>;
  const busy = hold.isPending || determine.isPending || notif.isPending || release.isPending || decom.isPending || close.isPending;
  const openish = ['OPEN', 'QUARANTINED'].includes(v.status);
  const activeHolds = v.holds.filter((h) => !h.releasedAt);
  const flag = (ok: boolean | null) => (ok === null ? '' : ok ? ' (within 24 h)' : ' (LATE: more than 24 h after the determination)');

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link to="/investigations" className="text-blue-700 underline text-sm">← Investigations</Link>
        <h1 className="text-xl font-semibold">{v.caseNumber}</h1><StatusBadge status={v.status} /><StatusBadge status={v.classification} />
      </div>
      <ErrorLine error={error} />
      <div className={`${cardCls} text-sm space-y-1`}>
        <div>{v.summary}</div>
        <div className="text-xs text-slate-600">Source {v.triggerSource} · opened {fmtTime(v.openedAt)} by {v.openedByName}
          {v.determinedAt && ` · determined ${fmtTime(v.determinedAt)} by ${v.determinedByName}: ${v.determinationReason}`}
          {v.closedAt && ` · closed ${fmtTime(v.closedAt)} by ${v.closedByName}`}</div>
      </div>

      <div className={`${cardCls} space-y-2`}>
        <div className="font-semibold text-sm">Items on hold</div>
        <table className="w-full text-sm"><tbody>
          {v.holds.map((h) => (
            <tr key={h.id} className="border-t">
              <td className="px-2 py-1"><span className="text-xs text-slate-500">{h.level}</span> <span className="font-mono text-xs">{h.code}</span></td>
              <td className="px-2 py-1"><StatusBadge status={h.status} /></td>
              <td className="px-2 py-1 text-xs">{h.reason}</td>
              <td className="px-2 py-1 text-xs">{h.releasedAt ? `released ${fmtTime(h.releasedAt)} · ${h.releasedByName}` : `on hold since ${fmtTime(h.placedAt)}`}</td>
            </tr>
          ))}
          {!v.holds.length && <tr><td className="px-2 py-2 text-slate-500">None.</td></tr>}
        </tbody></table>
        {canHold && openish && (
          <div className="grid md:grid-cols-[1fr_auto] gap-2 items-end">
            <Field label="Put more items on hold (scanned codes)"><textarea aria-label="Codes to hold" className="mt-1 w-full border rounded p-2 font-mono text-xs" rows={2} value={codes} onChange={(e) => setCodes(e.target.value)} onKeyDown={gs1ScanKeyDown(setCodes)} /></Field>
            <button className="btn btn-secondary" disabled={!codes.trim() || busy} onClick={() => hold.mutate()}>Hold</button>
          </div>
        )}
        {v.verifications.length > 0 && (
          <div className="text-xs">{v.verifications.map((x) => <div key={x.id}>VRS {fmtTime(x.receivedAt)}: GTIN {x.gtin} SN {x.serialNumber} lot {x.lotNumber} — {x.verified ? 'verified' : `not verified (${x.responseDetail?.reason || ''})`}</div>)}</div>
        )}
      </div>

      {isQa && openish && (
        <div className={`${cardCls} space-y-2`}>
          <div className="font-semibold text-sm">Determination (QA, signed)</div>
          <Field label="Basis of the determination"><input aria-label="Determination basis" className={inputCls} value={basis} onChange={(e) => setBasis(e.target.value)} /></Field>
          <div className="flex gap-2">
            <button className="btn btn-secondary" disabled={!basis.trim() || busy} onClick={async () => { const sig = await sign(`Determine ${v.caseNumber} CLEARED`, ['APPROVAL']); if (sig) determine.mutate({ c: 'CLEARED', sig }); }}>Cleared…</button>
            <button className="btn btn-danger" disabled={!basis.trim() || busy} onClick={async () => { const sig = await sign(`Determine ${v.caseNumber} ILLEGITIMATE`, ['REJECTION']); if (sig) determine.mutate({ c: 'ILLEGITIMATE', sig }); }}>Illegitimate…</button>
          </div>
        </div>
      )}

      {v.status === 'DETERMINED' && v.classification === 'ILLEGITIMATE' && (
        <div className={`${cardCls} space-y-2`}>
          <div className="font-semibold text-sm">Notifications (within 24 hours of the determination)</div>
          <div className="text-xs">FDA Form 3911: {v.fdaForm3911Ref || '—'} · FDA {v.fdaNotifiedAt ? fmtTime(v.fdaNotifiedAt) + flag(v.fdaNotifiedWithin24h) : 'not recorded'} · partners {v.partnersNotifiedAt ? fmtTime(v.partnersNotifiedAt) + flag(v.partnersNotifiedWithin24h) : 'not recorded'}</div>
          {isQa && (!v.fdaNotifiedAt || !v.partnersNotifiedAt) && (
            <div className="grid md:grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end">
              <Field label="FDA Form 3911 reference"><input aria-label="FDA 3911 reference" className={inputCls} value={n.fdaForm3911Ref} onChange={(e) => setN({ ...n, fdaForm3911Ref: e.target.value })} /></Field>
              <Field label="FDA notified at"><input aria-label="FDA notified at" type="datetime-local" className={inputCls} value={n.fdaNotifiedAt} onChange={(e) => setN({ ...n, fdaNotifiedAt: e.target.value })} /></Field>
              <Field label="Partners notified at"><input aria-label="Partners notified at" type="datetime-local" className={inputCls} value={n.partnersNotifiedAt} onChange={(e) => setN({ ...n, partnersNotifiedAt: e.target.value })} /></Field>
              <button className="btn btn-secondary" disabled={busy} onClick={() => notif.mutate()}>Record</button>
            </div>
          )}
          {isQa && activeHolds.some((h) => !['DECOMMISSIONED', 'DESTROYED'].includes(h.status)) && (
            <button className="btn btn-danger" disabled={busy} onClick={async () => { const sig = await sign(`Decommission the held items of ${v.caseNumber} (ILLEGITIMATE)`, ['REJECTION']); if (sig) decom.mutate(sig); }}>Decommission held items…</button>
          )}
        </div>
      )}
      {isQa && v.status === 'DETERMINED' && v.classification === 'CLEARED' && activeHolds.length > 0 && (
        <div className={cardCls}><button className="btn btn-secondary" disabled={busy} onClick={async () => { const sig = await sign(`Release the ${activeHolds.length} holds of ${v.caseNumber}`, ['APPROVAL']); if (sig) release.mutate(sig); }}>Release holds…</button></div>
      )}
      {isQa && v.status === 'DETERMINED' && (
        <div className={cardCls}><button className="btn btn-primary" disabled={busy} onClick={async () => { const sig = await sign(`Close investigation ${v.caseNumber}`, ['APPROVAL']); if (sig) close.mutate(sig); }}>Close investigation…</button></div>
      )}
      {modal}
    </div>
  );
}
