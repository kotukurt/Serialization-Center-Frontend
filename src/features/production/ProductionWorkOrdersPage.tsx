import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createWorkOrderV2, getPoolOptions, listLineChoices, listLocations, listLots, listProductChoices, listWorkOrdersV2, MARKETS, type Market,
} from '../../api/production';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtDate, inputCls, useProductionRole } from './productionUi';

const EMPTY = { orderNumber: '', productId: '', lotId: '', market: 'US_DSCSA' as Market, targetQuantity: '', locationId: '', packagingLineId: '', l4ConfigId: '' };
const STATUSES = ['PLANNED', 'WAITING_SERIALS', 'READY', 'IN_PROGRESS', 'PAUSED', 'COMPLETED', 'CLOSED', 'QA_RELEASED', 'CANCELLED', 'ABORTED'];

/**
 * Work orders (data model v2). The API checks product approval, market registration, lot
 * usability, site / line / L4 tenancy and the lifecycle; this screen only collects the order.
 */
export function ProductionWorkOrdersPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const canCreate = has('PRODUCTION_SUPERVISOR', 'ADMIN', 'SYSTEM_OWNER');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const orders = useQuery({ queryKey: ['v2', 'work-orders', status], queryFn: () => listWorkOrdersV2({ status: status || undefined }) });
  const products = useQuery({ queryKey: ['v2', 'product-choices'], queryFn: listProductChoices, enabled: canCreate });
  const lots = useQuery({ queryKey: ['v2', 'lots', 'for', form.productId], queryFn: () => listLots({ productId: form.productId }), enabled: canCreate && Boolean(form.productId) });
  const locations = useQuery({ queryKey: ['v2', 'locations', false], queryFn: () => listLocations(), enabled: canCreate });
  const lines = useQuery({ queryKey: ['v2', 'line-choices'], queryFn: listLineChoices, enabled: canCreate });
  const options = useQuery({ queryKey: ['v2', 'pool-options'], queryFn: getPoolOptions, enabled: canCreate });

  const sites = useMemo(() => (locations.data || []).filter((l) => l.locationType === 'MANUFACTURING_SITE' || l.locationType === 'PACKAGING_SITE'), [locations.data]);
  const usableLots = (lots.data || []).filter((l) => (l.status === 'OPEN' || l.status === 'RELEASED') && !l.expired);

  const create = useMutation({
    mutationFn: () => createWorkOrderV2({
      orderNumber: form.orderNumber.trim(), productId: form.productId, lotId: form.lotId, market: form.market, targetQuantity: Number(form.targetQuantity),
      ...(form.locationId ? { locationId: form.locationId } : {}),
      ...(form.packagingLineId ? { packagingLineId: form.packagingLineId } : {}),
      ...(form.l4ConfigId ? { l4ConfigId: form.l4ConfigId } : {}),
    }),
    onSuccess: (w) => {
      notify(`Work order ${w.orderNumber} created (PLANNED)`, 'success');
      setForm(EMPTY);
      setError(null);
      qc.invalidateQueries({ queryKey: ['v2', 'work-orders'] });
      navigate(`/production/work-orders/${w.id}`);
    },
    onError: (e) => setError(errorText(e)),
  });

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value, ...(k === 'productId' ? { lotId: '' } : {}) } as typeof EMPTY));
  const qty = Number(form.targetQuantity);
  const valid = form.orderNumber.trim() && form.productId && form.lotId && Number.isInteger(qty) && qty >= 1;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Work orders</h1>
        <p className="text-sm text-slate-600">Packaging orders for one product and lot. Reserve serial numbers on the order page before it can be READY.</p>
      </div>
      <ErrorLine error={error} />
      <div className="grid lg:grid-cols-[360px_1fr] gap-4">
        {canCreate ? (
          <div className={`${cardCls} space-y-3`}>
            <div className="font-semibold text-sm">Create work order</div>
            <Field label="Order number"><input aria-label="Order number" className={inputCls} value={form.orderNumber} onChange={set('orderNumber')} maxLength={64} /></Field>
            <Field label="Product">
              <select aria-label="Product" className={inputCls} value={form.productId} onChange={set('productId')}>
                <option value="">Select…</option>
                {(products.data || []).map((p) => <option key={p.id} value={p.id}>{p.productName} — {p.gtin}{p.status && p.status !== 'APPROVED' ? ` (${p.status})` : ''}</option>)}
              </select>
            </Field>
            <Field label="Lot (open or released, not expired)">
              <select aria-label="Lot" className={inputCls} value={form.lotId} onChange={set('lotId')} disabled={!form.productId}>
                <option value="">Select…</option>
                {usableLots.map((l) => <option key={l.id} value={l.id}>{l.lotNumber} — exp {fmtDate(l.expiryDate)} ({l.status})</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Market">
                <select aria-label="Market" className={inputCls} value={form.market} onChange={set('market')}>{MARKETS.map((m) => <option key={m}>{m}</option>)}</select>
              </Field>
              <Field label="Target units"><input aria-label="Target units" type="number" min={1} className={inputCls} value={form.targetQuantity} onChange={set('targetQuantity')} /></Field>
            </div>
            <Field label="Site">
              <select aria-label="Site" className={inputCls} value={form.locationId} onChange={set('locationId')}>
                <option value="">—</option>
                {sites.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.gln})</option>)}
              </select>
            </Field>
            <Field label="Packaging line">
              <select aria-label="Packaging line" className={inputCls} value={form.packagingLineId} onChange={set('packagingLineId')}>
                <option value="">—</option>
                {(lines.data || []).map((l) => <option key={l.id} value={l.id}>{l.lineCode} — {l.lineName}</option>)}
              </select>
            </Field>
            <Field label="L4 connection (reporting)">
              <select aria-label="L4 connection" className={inputCls} value={form.l4ConfigId} onChange={set('l4ConfigId')}>
                <option value="">—</option>
                {(options.data?.l4Configs || []).map((c) => <option key={c.id} value={c.id}>{c.l4SystemId} — {c.partnerName}</option>)}
              </select>
            </Field>
            <button className="btn btn-primary" disabled={!valid || create.isPending} onClick={() => create.mutate()}>Create work order</button>
          </div>
        ) : (
          <div className={`${cardCls} text-xs text-slate-600`}>Work orders are created by a production supervisor.</div>
        )}
        <div className={`${cardCls} p-0 overflow-hidden`}>
          <div className="flex items-center justify-between px-3 py-2 border-b">
            <span className="text-sm font-semibold">Orders</span>
            <select aria-label="Status filter" className="text-xs border rounded px-1 py-1" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left">Order</th><th className="px-3 py-2 text-left">Product</th><th className="px-3 py-2 text-left">Lot</th>
                <th className="px-3 py-2 text-left">Market</th><th className="px-3 py-2 text-right">Units (reserved / target)</th><th className="px-3 py-2 text-left">Line</th><th className="px-3 py-2 text-left">Status</th>
              </tr>
            </thead>
            <tbody>
              {(orders.data || []).map((w) => (
                <tr key={w.id} className="border-t">
                  <td className="px-3 py-2 font-medium"><Link className="text-blue-700 underline" to={`/production/work-orders/${w.id}`}>{w.orderNumber}</Link></td>
                  <td className="px-3 py-2 text-xs">{w.productName}</td>
                  <td className="px-3 py-2 text-xs">{w.lotNumber}</td>
                  <td className="px-3 py-2 text-xs">{w.market}</td>
                  <td className="px-3 py-2 text-right">{w.reservedUnits} / {w.targetQuantity}</td>
                  <td className="px-3 py-2 text-xs">{w.lineCode || '—'}</td>
                  <td className="px-3 py-2"><StatusBadge status={w.status} /></td>
                </tr>
              ))}
              {!orders.isLoading && !(orders.data || []).length && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No work orders.</td></tr>}
            </tbody>
          </table>
          {orders.isError && <div className="p-3"><ErrorLine error={errorText(orders.error)} /></div>}
        </div>
      </div>
    </div>
  );
}
