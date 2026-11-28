import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { listInvestigations, openInvestigation } from '../../api/compliance';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtTime, inputCls, useProductionRole } from '../production/productionUi';
import { gs1ScanKeyDown } from '../../shared/scan/gs1Scan';

const SOURCES = ['INTERNAL', 'TRADING_PARTNER', 'FDA_NOTICE', 'RECALL', 'VERIFICATION'];

/** Suspect / illegitimate product investigations (port step 7). Returns open them automatically when a check fails. */
export function InvestigationsPage() {
  const navigate = useNavigate();
  const { has } = useProductionRole();
  const canOpen = has('QA_MANAGER', 'PRODUCTION_SUPERVISOR');
  const [form, setForm] = useState({ summary: '', triggerSource: 'INTERNAL', codes: '' });
  const [error, setError] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['v2', 'investigations'], queryFn: listInvestigations });
  const open = useMutation({
    mutationFn: () => openInvestigation({ summary: form.summary, triggerSource: form.triggerSource, codes: form.codes.split(/[\r\n]+/).map((c) => c.trim()).filter(Boolean) }),
    onSuccess: (r) => navigate(`/investigations/${r.id}`), onError: (e) => setError(errorText(e)),
  });
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Investigations</h1>
      {canOpen && (
        <div className={`${cardCls} space-y-3`}>
          <div className="font-semibold text-sm">Open an investigation (suspect product)</div>
          <ErrorLine error={error} />
          <div className="grid md:grid-cols-[1fr_200px] gap-3">
            <Field label="Summary"><input aria-label="Summary" className={inputCls} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></Field>
            <Field label="Source">
              <select aria-label="Source" className={inputCls} value={form.triggerSource} onChange={(e) => setForm({ ...form, triggerSource: e.target.value })}>
                {SOURCES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Items to put on hold (scanned codes, one per line)">
            <textarea aria-label="Codes to hold" className="mt-1 w-full border rounded p-2 font-mono text-xs" rows={2} value={form.codes} onChange={(e) => setForm({ ...form, codes: e.target.value })} onKeyDown={gs1ScanKeyDown((v) => setForm((f) => ({ ...f, codes: v })))} />
          </Field>
          <button className="btn btn-primary" disabled={!form.summary.trim() || open.isPending} onClick={() => open.mutate()}>Open investigation</button>
        </div>
      )}
      <div className={cardCls}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50"><tr>
            <th className="px-2 py-1 text-left">Case</th><th className="px-2 py-1 text-left">Summary</th><th className="px-2 py-1 text-left">Classification</th>
            <th className="px-2 py-1 text-left">Status</th><th className="px-2 py-1 text-right">Holds</th><th className="px-2 py-1 text-left">Opened</th>
          </tr></thead>
          <tbody>
            {(list.data || []).map((x) => (
              <tr key={x.id} className="border-t">
                <td className="px-2 py-1"><Link className="text-blue-700 underline" to={`/investigations/${x.id}`}>{x.caseNumber}</Link></td>
                <td className="px-2 py-1 text-xs">{x.summary}</td>
                <td className="px-2 py-1"><StatusBadge status={x.classification} /></td>
                <td className="px-2 py-1"><StatusBadge status={x.status} /></td>
                <td className="px-2 py-1 text-right">{x.activeHolds}</td>
                <td className="px-2 py-1 text-xs">{fmtTime(x.openedAt)} · {x.openedByName}</td>
              </tr>
            ))}
            {!(list.data || []).length && <tr><td colSpan={6} className="px-2 py-4 text-center text-slate-500">No investigations.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
