import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { completePrintJob, createPrintJob, destroyRejectedLabels, listLinePrinters, listPrintJobs, newPrintKey, type PrintJob } from '../../api/production';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtTime, inputCls, useProductionRole, useReasonPrompt, useSignature } from './productionUi';

/**
 * Unit label printing for a running work order (port step 3). The backend issues reserved
 * serials into the job, records the ZPL with its SHA-256 and sends it to the line printer;
 * labels are commissioned only by passed camera reads. One Idempotency-Key per request, kept
 * until it succeeds, so pressing Print again after a timeout never prints twice.
 */
export function PrintJobsPanel({ workOrderId, status, reservedUnits }: { workOrderId: string; status: string; reservedUnits: number }) {
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const canPrint = has('PRODUCTION_SUPERVISOR', 'OPERATOR');
  const isQa = has('QA_MANAGER');
  const { sign, modal: signModal } = useSignature();
  const running = status === 'IN_PROGRESS';
  const [printerId, setPrinterId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [requestKey, setRequestKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reasonPrompt = useReasonPrompt();

  const jobs = useQuery({ queryKey: ['v2', 'print-jobs', workOrderId], queryFn: () => listPrintJobs(workOrderId), refetchInterval: running ? 5000 : false });
  const printers = useQuery({ queryKey: ['v2', 'line-printers', workOrderId], queryFn: () => listLinePrinters(workOrderId), enabled: canPrint && running });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['v2', 'print-jobs', workOrderId] });
    qc.invalidateQueries({ queryKey: ['v2', 'work-order', workOrderId] });
  };

  // Camera reads change label states on the server; when a job's counts move, refresh the order (serial table, reserved count).
  const labelSignature = JSON.stringify((jobs.data || []).map((j) => [j.id, j.status, j.labelStatus]));
  useEffect(() => {
    qc.invalidateQueries({ queryKey: ['v2', 'work-order', workOrderId] });
  }, [labelSignature, qc, workOrderId]);

  const print = useMutation({
    mutationFn: (a: { qty: number; key: string }) => createPrintJob(workOrderId, a.qty, printerId, a.key),
    onSuccess: (j) => { notify(`${j.jobNumber}: ${j.quantityRequested} labels sent to ${j.printerName}`, 'success'); setRequestKey(null); setQuantity(''); setError(null); refresh(); },
    onError: (e) => { setError(`${errorText(e)} — pressing "Print" again repeats the same request.`); refresh(); },
  });
  const complete = useMutation({
    mutationFn: (a: { id: string; reason?: string }) => completePrintJob(a.id, a.reason),
    onSuccess: (j) => { notify(`${j.jobNumber} completed`, 'success'); setError(null); refresh(); },
    onError: (e) => setError(errorText(e)),
  });

  // S3-D3: QA destroys all rejected labels of an ended job with one signature.
  const destroy = useMutation({
    mutationFn: (a: { id: string; sig: Parameters<typeof destroyRejectedLabels>[1] }) => destroyRejectedLabels(a.id, a.sig),
    onSuccess: (j) => { notify(`${j.destroyed} rejected labels of ${j.jobNumber} destroyed`, 'success'); setError(null); refresh(); },
    onError: (e) => setError(errorText(e)),
  });
  const destroyRejected = async (j: PrintJob) => {
    const sig = await sign(`Destroy the ${j.labelStatus?.REJECTED} rejected labels of ${j.jobNumber}`, ['APPROVAL']);
    if (sig) destroy.mutate({ id: j.id, sig });
  };
  const open = (j: PrintJob) => (j.labelStatus?.ISSUED_FOR_PRINT || 0) + (j.labelStatus?.PRINTED || 0);
  const end = async (j: PrintJob) => {
    const n = open(j);
    if (n === 0) { complete.mutate({ id: j.id }); return; }
    const reason = await reasonPrompt.ask(`End ${j.jobNumber}: ${n} labels without a passed scan will be rejected`);
    if (reason) complete.mutate({ id: j.id, reason });
  };
  const submit = () => {
    const key = requestKey || newPrintKey();
    setRequestKey(key);
    print.mutate({ qty: Number(quantity), key });
  };

  const qty = Number(quantity);
  const qtyOk = Number.isInteger(qty) && qty >= 1 && qty <= reservedUnits;
  const selected = (printers.data || []).find((p) => p.id === printerId);

  return (
    <div className={`${cardCls} space-y-3`}>
      <div className="font-semibold text-sm">Unit labels</div>
      <ErrorLine error={error} />
      {canPrint && running && (
        <div className="grid md:grid-cols-[1fr_140px_auto] gap-2 items-end">
          <Field label="Printer on this line">
            <select aria-label="Printer" className={inputCls} value={printerId} onChange={(e) => { setPrinterId(e.target.value); setRequestKey(null); }}>
              <option value="">Select…</option>
              {(printers.data || []).map((p) => <option key={p.id} value={p.id}>{p.name}{!p.configured ? ' (not configured)' : ''}{!p.hasDeviceKey ? ' (no camera key)' : ''}</option>)}
            </select>
          </Field>
          <Field label={`Labels (≤ ${reservedUnits} reserved)`}>
            <input aria-label="Labels" type="number" min={1} max={reservedUnits} className={inputCls} value={quantity}
              onChange={(e) => { setQuantity(e.target.value); setRequestKey(null); }} />
          </Field>
          <button className="btn btn-primary" disabled={!printerId || !qtyOk || print.isPending || (selected && !selected.configured)} onClick={submit}>
            {print.isPending ? 'Printing…' : requestKey ? 'Repeat print request' : 'Print'}
          </button>
        </div>
      )}
      {canPrint && !running && <div className="text-xs text-slate-600">Labels are printed while the order is IN_PROGRESS.</div>}
      {selected && !selected.hasDeviceKey && <div className="text-xs text-amber-700">This printer has no device key: its camera cannot report reads, so labels would stay unconfirmed.</div>}
      <table className="w-full text-sm">
        <thead className="bg-slate-50">
          <tr>
            <th className="px-2 py-1 text-left">Job</th><th className="px-2 py-1 text-left">Printer</th><th className="px-2 py-1 text-right">Labels</th>
            <th className="px-2 py-1 text-left">Label status</th><th className="px-2 py-1 text-left">Status</th><th className="px-2 py-1 text-left">Sent</th><th className="px-2 py-1" />
          </tr>
        </thead>
        <tbody>
          {(jobs.data || []).map((j) => (
            <tr key={j.id} className="border-t">
              <td className="px-2 py-1 font-mono text-xs" title={j.snapshotHash ? `ZPL SHA-256 ${j.snapshotHash}` : undefined}>{j.jobNumber}{j.labelLevel !== 'UNIT' && <span className="ml-1 text-slate-500">{j.labelLevel}</span>}</td>
              <td className="px-2 py-1 text-xs">{j.printerName || j.target}</td>
              <td className="px-2 py-1 text-right">{j.quantityRequested}</td>
              <td className="px-2 py-1 text-xs">{Object.entries(j.labelStatus || {}).map(([k, v]) => `${k} ${v}`).join(' · ') || '—'}</td>
              <td className="px-2 py-1"><StatusBadge status={j.status} />{j.errorMessage && <div className="text-xs text-red-700">{j.errorMessage}</div>}</td>
              <td className="px-2 py-1 text-xs">{fmtTime(j.createdAt)} · {j.createdByName}</td>
              <td className="px-2 py-1">
                {canPrint && j.status === 'PROCESSING' && <button className="btn btn-ghost text-xs" disabled={complete.isPending} onClick={() => end(j)}>End job</button>}
                {isQa && ['COMPLETED', 'FAILED', 'CANCELLED'].includes(j.status) && (j.labelStatus?.REJECTED || 0) > 0 && (
                  <button className="btn btn-ghost text-xs" disabled={destroy.isPending} onClick={() => destroyRejected(j)}>Destroy rejected…</button>
                )}
              </td>
            </tr>
          ))}
          {!(jobs.data || []).length && <tr><td colSpan={7} className="px-2 py-4 text-center text-slate-500">No print jobs.</td></tr>}
        </tbody>
      </table>
      {reasonPrompt.modal}
      {signModal}
    </div>
  );
}
