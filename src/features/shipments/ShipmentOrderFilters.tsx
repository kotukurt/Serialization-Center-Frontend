import { useDeferredValue } from 'react';
import { ShipmentOrderDraft } from '../../api/types';

export type ShipmentOrderFilterState = {
  search: string;
  status: string;
  destinationId: string;
};

type ShipmentOrderFiltersProps = {
  value: ShipmentOrderFilterState;
  onChange: (next: ShipmentOrderFilterState) => void;
  orders: ShipmentOrderDraft[];
  title: string;
  description: string;
};

export const defaultShipmentOrderFilters: ShipmentOrderFilterState = {
  search: '',
  status: 'ALL',
  destinationId: 'ALL',
};

export function filterShipmentOrders(orders: ShipmentOrderDraft[], filters: ShipmentOrderFilterState) {
  const normalizedSearch = filters.search.trim().toLowerCase();
  return orders.filter((order) => {
    const matchesStatus = filters.status === 'ALL' || order.status === filters.status;
    const matchesDestination = filters.destinationId === 'ALL' || order.destinationId === filters.destinationId;
    const searchableFields = [
      order.shipmentOrderNo,
      order.destination?.name,
      order.destination?.gln,
      ...(order.summary?.poNumbers || []),
      ...(order.summary?.batches || []),
      ...(order.summary?.productNames || []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    const matchesSearch = !normalizedSearch || searchableFields.includes(normalizedSearch);
    return matchesStatus && matchesDestination && matchesSearch;
  });
}

export function ShipmentOrderFilters({ value, onChange, orders, title, description }: ShipmentOrderFiltersProps) {
  const deferredSearch = useDeferredValue(value.search);
  const destinationOptions = Array.from(
    new Map(
      orders
        .filter((order) => order.destinationId)
        .map((order) => [
          order.destinationId,
          {
            id: order.destinationId,
            label: order.destination?.name ? `${order.destination.name} (${order.destination.gln || order.destinationId})` : order.destinationId,
          },
        ]),
    ).values(),
  );
  const statusOptions = Array.from(new Set(orders.map((order) => order.status)));

  return (
    <div className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
      <div className="font-semibold text-slate-800">{title}</div>
      <div className="mt-1 text-xs text-slate-600">{description}</div>
      <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,2fr)_180px_220px]">
        <label className="block text-xs uppercase text-slate-600">Search
          <input
            className="mt-1 w-full rounded border p-2"
            value={value.search}
            onChange={(e) => onChange({ ...value, search: e.target.value })}
            placeholder="Order no, destination, PO, batch, product"
          />
        </label>
        <label className="block text-xs uppercase text-slate-600">Status
          <select className="mt-1 w-full rounded border p-2" value={value.status} onChange={(e) => onChange({ ...value, status: e.target.value })}>
            <option value="ALL">All statuses</option>
            {statusOptions.map((status) => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs uppercase text-slate-600">Destination
          <select className="mt-1 w-full rounded border p-2" value={value.destinationId} onChange={(e) => onChange({ ...value, destinationId: e.target.value })}>
            <option value="ALL">All destinations</option>
            {destinationOptions.map((destination) => (
              <option key={destination.id} value={destination.id}>{destination.label}</option>
            ))}
          </select>
        </label>
      </div>
      {deferredSearch !== value.search && <div className="mt-2 text-[11px] text-slate-500">Updating filter…</div>}
    </div>
  );
}