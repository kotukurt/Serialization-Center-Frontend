import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  closeContainer, decommissionItem, getClosurePreview, getContainer, listContainers, listDecommissionReasons, listLinePrinters, newContainerKey,
  nextContainer, packCodes, releaseUnusedContainers, reopenContainer, reprintContainerLabel, unpackItem, type ContainerChild, type ContainerRow,
} from '../../api/production';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtTime, inputCls, useProductionRole, useReasonPrompt, useSignature } from './productionUi';
import { gs1ScanKeyDown, splitPackScans } from '../../shared/scan/gs1Scan';

/** Reason codes recorded on the identifier and aggregation events (free text goes to the audit trail). */
const CLOSURE_CODES = ['END_OF_BATCH', 'END_OF_ORDER', 'LINE_CLEARANCE', 'REWORK'];
const REWORK_CODES = ['REWORK', 'QC_SAMPLE', 'DAMAGED_LABEL', 'LINE_CLEARANCE', 'PACKING_ERROR'];
const ACTIVE = ['IN_PROGRESS', 'PAUSED', 'COMPLETED', 'CLOSED', 'QA_RELEASED'];

/** Choose a reason code (+ optional comment). */
function useCodePrompt() {
  const [state, setState] = useState<{ title: string; options: Array<{ value: string; label: string }>; resolve: (v: { code: string; comment: string } | null) => void } | null>(null);
  const [code, setCode] = useState('');
  const [comment, setComment] = useState('');
  const ask = (title: string, options: Array<{ value: string; label: string }>) =>
    new Promise<{ code: string; comment: string } | null>((resolve) => { setCode(''); setComment(''); setState({ title, options, resolve }); });
  const close = (v: { code: string; comment: string } | null) => { state?.resolve(v); setState(null); };
  const modal = state ? (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-md shadow-lg p-4 w-full max-w-md space-y-3" role="dialog" aria-label={state.title}>
        <div className="text-lg font-semibold">{state.title}</div>
        <Field label="Reason code">
          <select aria-label="Reason code" className={inputCls} value={code} onChange={(e) => setCode(e.target.value)}>
            <option value="">Select…</option>
            {state.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="Comment (audit trail)">
          <textarea aria-label="Comment" className="mt-1 w-full border rounded p-2" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
        <div className="flex justify-end space-x-2 text-sm">
          <button className="btn btn-ghost" onClick={() => close(null)}>Cancel</button>
          <button className="btn btn-primary" disabled={!code} onClick={() => close({ code, comment: comment.trim() })}>Continue</button>
        </div>
      </div>
    </div>
  ) : null;
  return { ask, modal };
}

/**
 * Packing, closure with print-at-close labels, and rework (port step 4). The screen sends
 * scanned codes and the operator's decisions; the backend and database decide what is allowed
 * (aggregation rules, closure type, signatures) and record every change. Partial / mixed
 * closures, reopening and some decommission reasons are e-signed by the signed-in user.
 */
export function AggregationPanel({ workOrderId, status, market }: { workOrderId: string; status: string; market: string }) {
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const { sign, modal: signModal } = useSignature();
  const codePrompt = useCodePrompt();
  const reasonPrompt = useReasonPrompt();
  const canPack = has('PRODUCTION_SUPERVISOR', 'OPERATOR', 'QA_MANAGER');
  const canSign = has('PRODUCTION_SUPERVISOR', 'QA_MANAGER');
  const [selected, setSelected] = useState<string | null>(null);
  const [start, setStart] = useState('');
  const [codes, setCodes] = useState('');
  const [printerId, setPrinterId] = useState('');
  const [closeKey, setCloseKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = ACTIVE.includes(status);

  const list = useQuery({ queryKey: ['v2', 'containers', workOrderId], queryFn: () => listContainers(workOrderId), enabled: live, refetchInterval: 5000 });
  const detail = useQuery({ queryKey: ['v2', 'container', selected], queryFn: () => getContainer(selected as string), enabled: Boolean(selected), refetchInterval: 4000 });
  const preview = useQuery({
    queryKey: ['v2', 'container-preview', selected, detail.data?.children.length],
    queryFn: () => getClosurePreview(selected as string),
    enabled: Boolean(selected) && canPack && Boolean(detail.data) && !detail.data?.containerClosedAt && (detail.data?.children.length || 0) > 0,
  });
  const printers = useQuery({ queryKey: ['v2', 'line-printers', workOrderId], queryFn: () => listLinePrinters(workOrderId), enabled: canPack && live });
  const reasons = useQuery({ queryKey: ['v2', 'decommission-reasons', market], queryFn: () => listDecommissionReasons(market), enabled: canSign && live });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['v2', 'containers', workOrderId] });
    qc.invalidateQueries({ queryKey: ['v2', 'container'] });
    qc.invalidateQueries({ queryKey: ['v2', 'container-preview'] });
    qc.invalidateQueries({ queryKey: ['v2', 'work-order', workOrderId] });
    qc.invalidateQueries({ queryKey: ['v2', 'print-jobs', workOrderId] });
  };
  const fail = (e: unknown) => { setError(errorText(e)); refresh(); };
  const ok = (msg: string) => { notify(msg, 'success'); setError(null); refresh(); };

  const open = useMutation({
    mutationFn: () => { const [level, type] = start.split(':'); return nextContainer(workOrderId, level, type); },
    onSuccess: (c) => { setSelected(c.id); setCloseKey(null); setError(null); notify(`Packing into ${c.level} ${c.code}`, 'info'); },
    onError: fail,
  });
  const pack = useMutation({
    // Lines that only carry attributes (e.g. the (17)(10) symbol of a case label) are skipped, not sent.
    mutationFn: async () => {
      const { codes: list, skipped } = splitPackScans(codes);
      if (!list.length) throw new Error(`No item code to pack: ${skipped.length} line(s) carry only expiry / lot data (${skipped.join(', ')}). Scan the (00) or (01)…(21) barcode.`);
      return { r: await packCodes(selected as string, list), skipped };
    },
    onSuccess: ({ r, skipped }) => {
      setCodes('');
      ok(`${r.packed.length} packed${r.alreadyPacked.length ? `, ${r.alreadyPacked.length} already in this container` : ''}`);
      if (skipped.length) notify(`${skipped.length} line(s) skipped: expiry / lot data only, not an item code (${skipped.join(', ')})`, 'warning');
    },
    onError: fail,
  });
  const close = useMutation({
    mutationFn: (a: { key: string; signed: Parameters<typeof closeContainer>[3] }) => closeContainer(selected as string, printerId, a.key, a.signed),
    onSuccess: (r) => {
      setCloseKey(null);
      if (r.printJob.dispatched) ok(`${r.container.closureType} closure; label ${r.printJob.jobNumber} sent to the printer`);
      else { setError(`Closed ${r.container.closureType}, but the label was not printed: ${r.printJob.error}. Use "Reprint label".`); refresh(); }
    },
    onError: (e) => fail(e),
  });
  const reprint = useMutation({
    mutationFn: (a: { reason: string }) => reprintContainerLabel(selected as string, printerId, a.reason, newContainerKey()),
    onSuccess: (r) => ok(`Reprint ${r.printJob.jobNumber} sent (same content)`),
    onError: fail,
  });
  const reopen = useMutation({
    mutationFn: (a: { code: string; sig: Parameters<typeof reopenContainer>[2] }) => reopenContainer(selected as string, a.code, a.sig),
    onSuccess: () => ok('Container reopened; its label is no longer valid'),
    onError: fail,
  });
  const unpack = useMutation({
    mutationFn: (a: { id: string; code: string; comment: string }) => unpackItem(a.id, a.code, a.comment),
    onSuccess: () => ok('Item taken out'),
    onError: fail,
  });
  // Line clearance (AG-D2): never-printed case / pallet serials go back to their pool.
  const releaseUnused = useMutation({
    mutationFn: (a: { code: string; comment: string }) => releaseUnusedContainers(workOrderId, a.code, a.comment),
    onSuccess: (r) => ok(`${r.released} unused serial numbers returned to the pool`),
    onError: fail,
  });
  const doReleaseUnused = async () => {
    const free = (list.data?.free || []).reduce((n, f) => n + f.count, 0);
    const r = await codePrompt.ask(`Return the unused, never-printed serial numbers of this order to the pool${free ? ` (${free} containers)` : ''}`, ['LINE_CLEARANCE', 'END_OF_ORDER', 'OVER_RESERVED'].map((v) => ({ value: v, label: v })));
    if (r) releaseUnused.mutate(r);
  };
  const decom = useMutation({
    mutationFn: (a: { id: string; code: string; comment: string; sig: Parameters<typeof decommissionItem>[3] }) => decommissionItem(a.id, a.code, a.comment, a.sig),
    onSuccess: () => ok('Item decommissioned'),
    onError: fail,
  });

  const c = detail.data;
  const closed = Boolean(c?.containerClosedAt);
  const p = preview.data;

  const doClose = async () => {
    if (!c) return;
    const key = closeKey || newContainerKey();
    setCloseKey(key);
    let signed: Parameters<typeof closeContainer>[3] = null;
    if (p?.needsSignature) {
      const r = await codePrompt.ask(`Close ${c.code}: ${p.closureType} ${p.childCount} of ${p.standardCount ?? 'n/a'}`, CLOSURE_CODES.map((v) => ({ value: v, label: v })));
      if (!r) return;
      const sig = await sign(`Close ${c.level} ${c.code} as ${p.closureType} (${p.childCount} of ${p.standardCount ?? 'n/a'}) — ${r.code}`, ['RESPONSIBILITY', 'APPROVAL']);
      if (!sig) return;
      signed = { reasonCode: r.code, sig };
    }
    close.mutate({ key, signed });
  };
  const doReopen = async () => {
    if (!c) return;
    const r = await codePrompt.ask(`Reopen ${c.code}`, REWORK_CODES.map((v) => ({ value: v, label: v })));
    if (!r) return;
    const sig = await sign(`Reopen ${c.level} ${c.code} (closure ${c.closureSeq}, ${c.closureType}) — ${r.code}`, ['RESPONSIBILITY', 'APPROVAL']);
    if (sig) reopen.mutate({ code: r.code, sig });
  };
  const doReprint = async () => {
    const reason = await reasonPrompt.ask(`Reprint the label of ${c?.code} (identical content)`);
    if (reason) reprint.mutate({ reason });
  };
  const doUnpack = async (ch: ContainerChild) => {
    const r = await codePrompt.ask(`Take ${ch.code} out of ${c?.code}`, REWORK_CODES.map((v) => ({ value: v, label: v })));
    if (r) unpack.mutate({ id: ch.id, code: r.code, comment: r.comment });
  };
  const doDecommission = async (ch: ContainerChild) => {
    const opts = (reasons.data || []).map((x) => ({ value: x.code, label: `${x.code} (${x.market})${x.requiresEsignature ? ' — signature' : ''}` }));
    const r = await codePrompt.ask(`Decommission ${ch.code}`, opts);
    if (!r) return;
    const reason = (reasons.data || []).find((x) => x.code === r.code);
    let sig = null;
    if (reason?.requiresEsignature) {
      sig = await sign(`Decommission ${ch.code} — ${r.code} (${reason.market})`, ['RESPONSIBILITY', 'APPROVAL']);
      if (!sig) return;
    }
    decom.mutate({ id: ch.id, code: r.code, comment: r.comment || `Decommissioned from ${c?.code}`, sig });
  };

  const rows = list.data?.containers || [];
  const busy = releaseUnused.isPending || pack.isPending || close.isPending || reprint.isPending || reopen.isPending || unpack.isPending || decom.isPending;
  const verifiedText = (r: ContainerRow) => (r.containerClosedAt ? (r.verificationStatus === 'VERIFIED' ? 'label read' : 'label not read') : '—');

  return (
    <div className={`${cardCls} space-y-3`}>
      <div className="font-semibold text-sm">Packing and containers</div>
      <ErrorLine error={error} />
      {!live && <div className="text-xs text-slate-600">Packing starts when the order is IN_PROGRESS.</div>}
      {live && canPack && (
        <div className="grid md:grid-cols-[1fr_auto] gap-2 items-end">
          <Field label="Start packing into the next free container">
            <select aria-label="Container type" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)}>
              <option value="">Select…</option>
              {(list.data?.free || []).map((f) => <option key={`${f.level}:${f.identifierType}`} value={`${f.level}:${f.identifierType}`}>{f.level} · {f.identifierType} ({f.count} free)</option>)}
            </select>
          </Field>
          <button className="btn btn-secondary" disabled={!start || open.isPending} onClick={() => open.mutate()}>Start container</button>
        </div>
      )}
      {live && canSign && (

        <div className="text-xs">
          <button className="btn btn-ghost text-xs" disabled={busy} onClick={doReleaseUnused}>Return unused serials to the pool…</button>
        </div>
      )}
      <table className="w-full text-sm">
        <thead className="bg-slate-50">
          <tr>
            <th className="px-2 py-1 text-left">Container</th><th className="px-2 py-1 text-left">Status</th><th className="px-2 py-1 text-right">Contents</th>
            <th className="px-2 py-1 text-left">Closure</th><th className="px-2 py-1 text-left">Label</th><th className="px-2 py-1 text-left">In</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={`border-t cursor-pointer ${selected === r.id ? 'bg-sky-50' : ''}`} onClick={() => { setSelected(r.id); setCloseKey(null); }}>
              <td className="px-2 py-1"><span className="text-xs text-slate-500">{r.level}</span> <span className="font-mono text-xs">{r.code}</span></td>
              <td className="px-2 py-1"><StatusBadge status={r.status} /></td>
              <td className="px-2 py-1 text-right">{r.childCount}</td>
              <td className="px-2 py-1 text-xs">{r.closureType ? `${r.closureType} ${r.closedChildCount}${r.standardChildCount ? `/${r.standardChildCount}` : ''} · #${r.closureSeq}` : 'open'}</td>
              <td className="px-2 py-1 text-xs">{verifiedText(r)}{r.labelJobStatus === 'FAILED' ? ' · print failed' : ''}</td>
              <td className="px-2 py-1 font-mono text-xs">{r.parentCode || ''}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={6} className="px-2 py-4 text-center text-slate-500">No containers in use.</td></tr>}
        </tbody>
      </table>

      {c && (
        <div className="rounded border border-sky-200 p-3 space-y-3" aria-label="Selected container">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">{c.level} · {c.identifierType}</span>
            <span className="font-mono text-sm">{c.code}</span>
            <StatusBadge status={c.status} />
            {closed && <span className="text-xs">{c.closureType} {c.closedChildCount}{c.standardChildCount ? ` of ${c.standardChildCount}` : ''} · closure #{c.closureSeq} · {c.verificationStatus === 'VERIFIED' ? 'label read' : 'label not read yet'}</span>}
          </div>

          {canPack && !closed && (
            <div className="grid md:grid-cols-[1fr_auto] gap-2 items-end">
              <Field label="Scanned codes (one per line)">
                <textarea aria-label="Scanned codes" className="mt-1 w-full border rounded p-2 font-mono text-xs" rows={3} value={codes} onChange={(e) => setCodes(e.target.value)} onKeyDown={gs1ScanKeyDown(setCodes)} />
              </Field>
              <button className="btn btn-secondary" disabled={!codes.trim() || busy} onClick={() => pack.mutate()}>Pack</button>
            </div>
          )}

          {canPack && (
            <div className="grid md:grid-cols-[1fr_auto_auto] gap-2 items-end">
              <Field label="Label printer on this line">
                <select aria-label="Label printer" className={inputCls} value={printerId} onChange={(e) => { setPrinterId(e.target.value); setCloseKey(null); }}>
                  <option value="">Select…</option>
                  {(printers.data || []).map((x) => <option key={x.id} value={x.id}>{x.name}{!x.configured ? ' (not configured)' : ''}</option>)}
                </select>
              </Field>
              {!closed && (
                <button className="btn btn-primary" disabled={!printerId || busy || !c.children.length || Boolean(p?.blocked) || Boolean(p?.needsSignature && !canSign)} onClick={doClose}>
                  {close.isPending ? 'Closing…' : closeKey ? 'Repeat close request' : 'Close and print label'}
                </button>
              )}
              {closed && c.status === 'CLOSED' && <button className="btn btn-secondary" disabled={!printerId || busy} onClick={doReprint}>Reprint label</button>}
              {closed && c.status === 'CLOSED' && canSign && <button className="btn btn-ghost" disabled={busy} onClick={doReopen}>Reopen…</button>}
            </div>
          )}
          {!closed && p && (
            <div className={`text-xs ${p.blocked ? 'text-red-700' : p.needsSignature ? 'text-amber-700' : 'text-slate-600'}`}>
              {p.blocked ? `Cannot close now: ${p.blocked.code}: ${p.blocked.message}`
                : `Closing now gives ${p.closureType} ${p.childCount}${p.standardCount ? ` of ${p.standardCount}` : ''}${p.needsSignature ? (canSign ? ' — needs a reason code and your e-signature' : ' — a supervisor or QA manager must close it (reason code + e-signature)') : ''}.`}
            </div>
          )}

          <table className="w-full text-sm">
            <thead className="bg-slate-50"><tr><th className="px-2 py-1 text-left">Contents</th><th className="px-2 py-1 text-left">Status</th><th className="px-2 py-1" /></tr></thead>
            <tbody>
              {c.children.map((ch) => (
                <tr key={ch.id} className="border-t">
                  <td className="px-2 py-1"><span className="text-xs text-slate-500">{ch.level}</span> <span className="font-mono text-xs">{ch.code}</span></td>
                  <td className="px-2 py-1"><StatusBadge status={ch.status} /></td>
                  <td className="px-2 py-1 text-right space-x-1">
                    {canPack && !closed && <button className="btn btn-ghost text-xs" disabled={busy} onClick={() => doUnpack(ch)}>Take out</button>}
                    {canSign && !closed && ch.level === 'UNIT' && <button className="btn btn-ghost text-xs" disabled={busy} onClick={() => doDecommission(ch)}>Decommission…</button>}
                  </td>
                </tr>
              ))}
              {!c.children.length && <tr><td colSpan={3} className="px-2 py-3 text-center text-slate-500">Empty — scan items to pack.</td></tr>}
            </tbody>
          </table>

          {c.labels.length > 0 && (
            <div className="text-xs space-y-1">
              <div className="font-semibold">Labels</div>
              {c.labels.map((l) => (
                <div key={l.id} className="font-mono">
                  #{l.closureSeq} {l.labelKind} {l.elementString} · {l.jobNumber} {l.jobStatus}{l.isReprint ? ` · reprint: ${l.reprintReason}` : ''} · {fmtTime(l.printedAt)} {l.printedByName}
                  {l.jobError && <span className="text-red-700"> · {l.jobError}</span>}
                </div>
              ))}
            </div>
          )}
          {c.events.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer">Aggregation history ({c.events.length})</summary>
              {c.events.map((e, i) => (
                <div key={i}>{fmtTime(e.occurredAt)} · {e.action}{e.closureType ? ` ${e.closureType} #${e.closureSeq}` : ''} · {e.children} item(s){e.reasonCode ? ` · ${e.reasonCode}` : ''}{e.signed ? ' · signed' : ''} · {e.actorName}</div>
              ))}
            </details>
          )}
        </div>
      )}
      {codePrompt.modal}
      {reasonPrompt.modal}
      {signModal}
    </div>
  );
}
