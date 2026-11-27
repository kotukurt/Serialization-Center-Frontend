import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { createShipment, getShippingOptions, listShipments, type ShipmentType } from '../../api/shipping';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, fmtTime, inputCls, useProductionRole } from '../production/productionUi';

/**
 * Shipments (port step 5). A supervisor creates a shipment (sale, or transfer on behalf of the
 * product owner to a 3PL it designated) with the MAH's L4 that receives the EPCIS document.
 * Partners, locations and L4 configurations come from the backend (authorized / approved only).
 */
export function ShipmentsPage() {
  const navigate = useNavigate();
  const { has } = useProductionRole();
  const canCreate = has('PRODUCTION_SUPERVISOR');
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ shipmentType: 'SALE' as ShipmentType, tradingPartnerId: '', shipToLocationId: '', shipFromLocationId: '', ownerCompanyId: '', l4ConfigId: '', customerPoNumber: '', invoiceNumber: '', carrier: '' });
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v, ...(k === 'tradingPartnerId' ? { shipToLocationId: '' } : {}) }));

  const list = useQuery({ queryKey: ['v2', 'shipments', status], queryFn: () => listShipments(status || undefined) });
  const options = useQuery({ queryKey: ['v2', 'shipping-options'], queryFn: getShippingOptions, enabled: canCreate });
  const partner = useMemo(() => options.data?.partners.find((p) => p.id === form.tradingPartnerId), [options.data, form.tradingPartnerId]);
  const isTransfer = form.shipmentType === 'TRANSFER_ON_BEHALF_OF_OWNER';

  const create = useMutation({
    mutationFn: () => createShipment({
      shipmentType: form.shipmentType, tradingPartnerId: form.tradingPartnerId, shipToLocationId: form.shipToLocationId, shipFromLocationId: form.shipFromLocationId,
      l4ConfigId: form.l4ConfigId, ...(isTransfer ? { ownerCompanyId: form.ownerCompanyId } : {}),
      ...(form.customerPoNumber ? { customerPoNumber: form.customerPoNumber } : {}), ...(form.invoiceNumber ? { invoiceNumber: form.invoiceNumber } : {}), ...(form.carrier ? { carrier: form.carrier } : {}),
    }),
    onSuccess: (s) => navigate(`/shipping/shipments/${s.id}`),
    onError: (e) => setError(errorText(e)),
  });
  const ready = form.tradingPartnerId && form.shipToLocationId && form.shipFromLocationId && form.l4ConfigId && (!isTransfer || form.ownerCompanyId);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Shipments</h1>
      {canCreate && (
        <div className={`${cardCls} space-y-3`}>
          <div className="font-semibold text-sm">New shipment</div>
          <ErrorLine error={error} />
          <div className="grid md:grid-cols-3 gap-3">
            <Field label="Type">
              <select aria-label="Shipment type" className={inputCls} value={form.shipmentType} onChange={(e) => set('shipmentType', e.target.value)}>
                <option value="SALE">Sale (TI/TS + EPCIS)</option>
                <option value="TRANSFER_ON_BEHALF_OF_OWNER">Transfer on behalf of the owner (EPCIS, no TI/TS)</option>
              </select>
            </Field>
            <Field label="Trading partner (authorized)">
              <select aria-label="Trading partner" className={inputCls} value={form.tradingPartnerId} onChange={(e) => set('tradingPartnerId', e.target.value)}>
                <option value="">Select…</option>
                {(options.data?.partners || []).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.partnerType})</option>)}
              </select>
            </Field>
            <Field label="Ship to">
              <select aria-label="Ship to" className={inputCls} value={form.shipToLocationId} onChange={(e) => set('shipToLocationId', e.target.value)} disabled={!partner}>
                <option value="">Select…</option>
                {(partner?.shipTo || []).map((l) => <option key={l.id} value={l.id}>{l.name}{l.gln ? ` · ${l.gln}` : ''}</option>)}
              </select>
            </Field>
            <Field label="Ship from">
              <select aria-label="Ship from" className={inputCls} value={form.shipFromLocationId} onChange={(e) => set('shipFromLocationId', e.target.value)}>
                <option value="">Select…</option>
                {(options.data?.locations || []).map((l) => <option key={l.id} value={l.id}>{l.name} ({l.companyName})</option>)}
              </select>
            </Field>
            {isTransfer && (
              <Field label="Product owner (MAH)">
                <select aria-label="Product owner" className={inputCls} value={form.ownerCompanyId} onChange={(e) => set('ownerCompanyId', e.target.value)}>
                  <option value="">Select…</option>
                  {(options.data?.companies || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
            )}
            <Field label="MAH L4 (receives the EPCIS document)">
              <select aria-label="L4 configuration" className={inputCls} value={form.l4ConfigId} onChange={(e) => set('l4ConfigId', e.target.value)}>
                <option value="">Select…</option>
                {(options.data?.l4Configs || []).map((c) => <option key={c.id} value={c.id}>{c.l4SystemId} · {c.partnerName} v{c.configVersion}</option>)}
              </select>
            </Field>
            <Field label="Customer PO"><input aria-label="Customer PO" className={inputCls} value={form.customerPoNumber} onChange={(e) => set('customerPoNumber', e.target.value)} /></Field>
            <Field label="Invoice"><input aria-label="Invoice" className={inputCls} value={form.invoiceNumber} onChange={(e) => set('invoiceNumber', e.target.value)} /></Field>
            <Field label="Carrier"><input aria-label="Carrier" className={inputCls} value={form.carrier} onChange={(e) => set('carrier', e.target.value)} /></Field>
          </div>
          <button className="btn btn-primary" disabled={!ready || create.isPending} onClick={() => create.mutate()}>Create shipment</button>
        </div>
      )}
      <div className={`${cardCls} space-y-2`}>
        <div className="flex items-center gap-2">
          <span className="font-semibold text-sm">Shipments</span>
          <select aria-label="Status filter" className="rounded border border-slate-300 px-2 py-1 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {['PICKING', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50"><tr>
            <th className="px-2 py-1 text-left">Number</th><th className="px-2 py-1 text-left">Type</th><th className="px-2 py-1 text-left">Partner / ship to</th>
            <th className="px-2 py-1 text-right">Containers</th><th className="px-2 py-1 text-left">Status</th><th className="px-2 py-1 text-left">Created</th><th className="px-2 py-1 text-left">Shipped</th>
          </tr></thead>
          <tbody>
            {(list.data || []).map((s) => (
              <tr key={s.id} className="border-t">
                <td className="px-2 py-1"><Link className="text-blue-700 underline" to={`/shipping/shipments/${s.id}`}>{s.shipmentNumber}</Link></td>
                <td className="px-2 py-1 text-xs">{s.shipmentType === 'SALE' ? 'Sale' : 'Transfer (owner)'}</td>
                <td className="px-2 py-1 text-xs">{s.partnerName} · {s.shipToName}</td>
                <td className="px-2 py-1 text-right">{s.containers}</td>
                <td className="px-2 py-1"><StatusBadge status={s.status} /></td>
                <td className="px-2 py-1 text-xs">{fmtTime(s.createdAt)}</td>
                <td className="px-2 py-1 text-xs">{fmtTime(s.shippedAt)}</td>
              </tr>
            ))}
            {!(list.data || []).length && <tr><td colSpan={7} className="px-2 py-4 text-center text-slate-500">No shipments.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
