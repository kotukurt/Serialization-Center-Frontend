import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createLot, listLots, listProductChoices } from '../../api/production';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtDate, inputCls, useProductionRole } from './productionUi';

const AI82 = /^[!"%-?A-Z_a-z]{1,20}$/;
const EMPTY = { productId: '', lotNumber: '', expiryDate: '', manufacturingDate: '' };

/** Lots (GS1 AI 10 / 17). Created OPEN; release, block, recall and withdrawal are QA dispositions on the lot page. */
export function LotsPage() {
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const canCreate = has('PRODUCTION_SUPERVISOR', 'ADMIN');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const lots = useQuery({ queryKey: ['v2', 'lots', status], queryFn: () => listLots({ status: status || undefined }) });
  const products = useQuery({ queryKey: ['v2', 'product-choices'], queryFn: listProductChoices, enabled: canCreate });

  const create = useMutation({
    mutationFn: () => createLot({
      productId: form.productId, lotNumber: form.lotNumber.trim(), expiryDate: form.expiryDate,
      ...(form.manufacturingDate ? { manufacturingDate: form.manufacturingDate } : {}),
    }),
    onSuccess: (l) => { notify(`Lot ${l.lotNumber} created (OPEN)`, 'success'); setForm(EMPTY); setError(null); qc.invalidateQueries({ queryKey: ['v2', 'lots'] }); },
    onError: (e) => setError(errorText(e)),
  });

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const lotOk = AI82.test(form.lotNumber.trim());
  const valid = form.productId && lotOk && form.expiryDate;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Lots</h1>
        <p className="text-sm text-slate-600">Batch / lot (AI 10) with expiry (AI 17). QA disposition is signed on the lot page.</p>
      </div>
      <ErrorLine error={error} />
      <div className="grid lg:grid-cols-[340px_1fr] gap-4">
        {canCreate ? (
          <div className={`${cardCls} space-y-3`}>
            <div className="font-semibold text-sm">Create lot</div>
            <Field label="Product">
              <select aria-label="Product" className={inputCls} value={form.productId} onChange={set('productId')}>
                <option value="">Select…</option>
                {(products.data || []).map((p) => <option key={p.id} value={p.id}>{p.productName} — {p.gtin}{p.status && p.status !== 'APPROVED' ? ` (${p.status})` : ''}</option>)}
              </select>
            </Field>
            <Field label="Lot number (AI 10, max 20, GS1 AI-82 characters)">
              <input aria-label="Lot number" className={inputCls} value={form.lotNumber} onChange={set('lotNumber')} maxLength={20} />
            </Field>
            {form.lotNumber && !lotOk && <div className="text-xs text-red-700">Only GS1 AI-82 characters, 1–20 long.</div>}
            <Field label="Expiry date (AI 17)"><input aria-label="Expiry date" type="date" className={inputCls} value={form.expiryDate} onChange={set('expiryDate')} /></Field>
            <Field label="Manufacturing date (optional)"><input aria-label="Manufacturing date" type="date" className={inputCls} value={form.manufacturingDate} onChange={set('manufacturingDate')} /></Field>
            <button className="btn btn-primary" disabled={!valid || create.isPending} onClick={() => create.mutate()}>Create lot</button>
          </div>
        ) : (
          <div className={`${cardCls} text-xs text-slate-600`}>Lots are created by a production supervisor.</div>
        )}
        <div className={`${cardCls} p-0 overflow-hidden`}>
          <div className="flex items-center justify-between px-3 py-2 border-b">
            <span className="text-sm font-semibold">Lots</span>
            <select aria-label="Status filter" className="text-xs border rounded px-1 py-1" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {['OPEN', 'RELEASED', 'BLOCKED', 'RECALLED', 'WITHDRAWN'].map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left">Lot</th><th className="px-3 py-2 text-left">Product</th><th className="px-3 py-2 text-left">GTIN</th>
                <th className="px-3 py-2 text-left">Expiry</th><th className="px-3 py-2 text-left">Status</th><th className="px-3 py-2 text-left">In use</th>
              </tr>
            </thead>
            <tbody>
              {(lots.data || []).map((l) => (
                <tr key={l.id} className="border-t">
                  <td className="px-3 py-2 font-medium"><Link className="text-blue-700 underline" to={`/production/lots/${l.id}`}>{l.lotNumber}</Link></td>
                  <td className="px-3 py-2">{l.productName}</td>
                  <td className="px-3 py-2 font-mono text-xs">{l.gtin}</td>
                  <td className="px-3 py-2">{fmtDate(l.expiryDate)}{l.expired && <span className="ml-1 text-xs text-red-700">expired</span>}</td>
                  <td className="px-3 py-2"><StatusBadge status={l.status} /></td>
                  <td className="px-3 py-2 text-xs">{l.inUse ? 'yes' : 'no'}</td>
                </tr>
              ))}
              {!lots.isLoading && !(lots.data || []).length && <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">No lots.</td></tr>}
            </tbody>
          </table>
          {lots.isError && <div className="p-3"><ErrorLine error={errorText(lots.error)} /></div>}
        </div>
      </div>
    </div>
  );
}
