import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createSerialPool, getPoolOptions, listProductChoices, listSerialPools, type PoolSource, type SerialPoolCreate } from '../../api/production';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, inputCls, useProductionRole } from './productionUi';

const EMPTY = { identifierType: 'SGTIN' as 'SGTIN' | 'SSCC', level: 'UNIT' as SerialPoolCreate['level'], productId: '', companyPrefixId: '', source: 'L4' as PoolSource, externalSystemId: '', minThreshold: '', refillQuantity: '' };

/**
 * Serial-number pools: SGTIN per product and packaging level, SSCC per GS1 company prefix.
 * Serial numbers come from an approved L4 connection or the internal generator; each request
 * is traced on the pool page.
 */
export function SerialPoolsPage() {
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const canCreate = has('PRODUCTION_SUPERVISOR', 'ADMIN');
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const pools = useQuery({ queryKey: ['v2', 'pools'], queryFn: listSerialPools });
  const options = useQuery({ queryKey: ['v2', 'pool-options'], queryFn: getPoolOptions, enabled: canCreate });
  const products = useQuery({ queryKey: ['v2', 'product-choices'], queryFn: listProductChoices, enabled: canCreate });

  const create = useMutation({
    mutationFn: () => {
      const p: SerialPoolCreate = { identifierType: form.identifierType, level: form.level, source: form.source };
      if (form.identifierType === 'SGTIN') p.productId = form.productId; else p.companyPrefixId = form.companyPrefixId;
      if (form.source === 'L4') p.externalSystemId = form.externalSystemId;
      if (form.minThreshold !== '') p.minThreshold = Number(form.minThreshold);
      if (form.refillQuantity !== '') p.refillQuantity = Number(form.refillQuantity);
      return createSerialPool(p);
    },
    onSuccess: () => { notify('Serial pool created', 'success'); setForm(EMPTY); setError(null); qc.invalidateQueries({ queryKey: ['v2', 'pools'] }); },
    onError: (e) => setError(errorText(e)),
  });

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value } as typeof EMPTY));
  const valid = (form.identifierType === 'SGTIN' ? form.productId : form.companyPrefixId) && (form.source !== 'L4' || form.externalSystemId);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Serial number pools</h1>
        <p className="text-sm text-slate-600">Supply of SGTIN serial numbers and SSCCs for work orders.</p>
      </div>
      <ErrorLine error={error} />
      <div className="grid lg:grid-cols-[340px_1fr] gap-4">
        {canCreate ? (
          <div className={`${cardCls} space-y-3`}>
            <div className="font-semibold text-sm">Create pool</div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Identifier">
                <select aria-label="Identifier type" className={inputCls} value={form.identifierType} onChange={set('identifierType')}>
                  <option>SGTIN</option><option>SSCC</option>
                </select>
              </Field>
              <Field label="Level">
                <select aria-label="Level" className={inputCls} value={form.level} onChange={set('level')}>
                  {['UNIT', 'BUNDLE', 'CASE', 'PALLET'].map((l) => <option key={l}>{l}</option>)}
                </select>
              </Field>
            </div>
            {form.identifierType === 'SGTIN' ? (
              <Field label="Product (GTIN of this level)">
                <select aria-label="Product" className={inputCls} value={form.productId} onChange={set('productId')}>
                  <option value="">Select…</option>
                  {(products.data || []).map((p) => <option key={p.id} value={p.id}>{p.productName} — {p.gtin}</option>)}
                </select>
              </Field>
            ) : (
              <Field label="GS1 company prefix">
                <select aria-label="Company prefix" className={inputCls} value={form.companyPrefixId} onChange={set('companyPrefixId')}>
                  <option value="">Select…</option>
                  {(options.data?.companyPrefixes || []).map((c) => <option key={c.id} value={c.id}>{c.prefix} — {c.companyName}</option>)}
                </select>
              </Field>
            )}
            <Field label="Source">
              <select aria-label="Source" className={inputCls} value={form.source} onChange={set('source')}>
                <option value="L4">L4 (approved connection)</option>
                <option value="INTERNAL_RANDOM">Internal, randomised</option>
                <option value="INTERNAL_SEQUENTIAL">Internal, sequential</option>
              </select>
            </Field>
            {form.source === 'L4' && (
              <Field label="L4 connection (approved, active)">
                <select aria-label="L4 connection" className={inputCls} value={form.externalSystemId} onChange={set('externalSystemId')}>
                  <option value="">Select…</option>
                  {(options.data?.l4Configs || []).map((c) => <option key={c.id} value={c.id}>{c.l4SystemId} — {c.partnerName} v{c.configVersion}</option>)}
                </select>
              </Field>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Field label="Low-stock threshold"><input aria-label="Threshold" type="number" min={0} className={inputCls} value={form.minThreshold} onChange={set('minThreshold')} /></Field>
              <Field label="Refill quantity"><input aria-label="Refill quantity" type="number" min={0} className={inputCls} value={form.refillQuantity} onChange={set('refillQuantity')} /></Field>
            </div>
            <button className="btn btn-primary" disabled={!valid || create.isPending} onClick={() => create.mutate()}>Create pool</button>
          </div>
        ) : (
          <div className={`${cardCls} text-xs text-slate-600`}>Pools are set up by a production supervisor. Open a pool to request serial numbers.</div>
        )}
        <div className={`${cardCls} p-0 overflow-hidden`}>
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left">Pool</th><th className="px-3 py-2 text-left">For</th><th className="px-3 py-2 text-left">Source</th>
                <th className="px-3 py-2 text-right">Available</th><th className="px-3 py-2 text-right">Reserved</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2 text-left">State</th>
              </tr>
            </thead>
            <tbody>
              {(pools.data || []).map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="px-3 py-2"><Link className="text-blue-700 underline" to={`/production/serial-pools/${p.id}`}>{p.identifierType} · {p.level}</Link></td>
                  <td className="px-3 py-2 text-xs">{p.identifierType === 'SGTIN' ? `${p.productName || ''} ${p.gtin || ''}` : `prefix ${p.companyPrefix}`}</td>
                  <td className="px-3 py-2 text-xs">{p.source === 'L4' ? `L4 ${p.l4SystemId || ''}` : p.source}</td>
                  <td className="px-3 py-2 text-right">{p.available}{p.belowThreshold && <span className="ml-1 text-xs font-semibold text-amber-700">low</span>}</td>
                  <td className="px-3 py-2 text-right">{p.reserved ?? '—'}</td>
                  <td className="px-3 py-2 text-right">{p.total}</td>
                  <td className="px-3 py-2"><StatusBadge status={p.isActive ? 'ACTIVE' : 'INACTIVE'} /></td>
                </tr>
              ))}
              {!pools.isLoading && !(pools.data || []).length && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No pools.</td></tr>}
            </tbody>
          </table>
          {pools.isError && <div className="p-3"><ErrorLine error={errorText(pools.error)} /></div>}
        </div>
      </div>
    </div>
  );
}
