import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { listShipmentOrders } from '../../api/client';
import type { ShipmentOrderDraft } from '../../api/types';
import { EmptyState, LoadingSkeleton } from '../../shared/components/UxFeedback';
import { ShipmentOrderFilters, defaultShipmentOrderFilters, filterShipmentOrders, type ShipmentOrderFilterState } from '../shipments/ShipmentOrderFilters';

function formatDateTime(value?: string | null) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function sortOrders(orders: ShipmentOrderDraft[]) {
  return [...orders].sort((left, right) => {
    const leftDate = new Date(left.closedAt || left.updatedAt || left.createdAt || 0).getTime();
    const rightDate = new Date(right.closedAt || right.updatedAt || right.createdAt || 0).getTime();
    return rightDate - leftDate;
  });
}

export function ShipmentOrderConfirmationPage() {
  const [searchParams] = useSearchParams();
  const focusedShipmentOrderNo = (searchParams.get('shipmentOrderNo') || '').trim();
  const focusedReportingShipmentId = (searchParams.get('reportingShipmentId') || '').trim();
  const [filters, setFilters] = useState<ShipmentOrderFilterState>(() => ({
    ...defaultShipmentOrderFilters,
    status: 'CLOSED',
    search: focusedShipmentOrderNo || focusedReportingShipmentId || '',
  }));

  const shipmentOrdersQuery = useQuery({
    queryKey: ['reporting', 'shipment-order-confirmation'],
    queryFn: () => listShipmentOrders(),
    refetchInterval: 10000,
  });

  const confirmationOrders = useMemo(() => {
    const allOrders = shipmentOrdersQuery.data || [];
    const filtered = filterShipmentOrders(allOrders, filters);
    return sortOrders(filtered);
  }, [shipmentOrdersQuery.data, filters]);
  const focusedOrder = confirmationOrders.find((order) => {
    if (focusedShipmentOrderNo && order.shipmentOrderNo === focusedShipmentOrderNo) return true;
    if (focusedReportingShipmentId && order.reportingShipmentId === focusedReportingShipmentId) return true;
    return false;
  }) || null;

  const isLoading = shipmentOrdersQuery.isLoading;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="text-sm text-slate-600">Reporting</div>
        <h1 className="text-2xl font-semibold text-slate-900">Shipment Order Confirmation</h1>
        <p className="max-w-3xl text-sm text-slate-600">
          Review closed shipment orders and confirm the downstream reporting shipment that was created from warehouse execution closure.
        </p>
      </div>

      <section className="rounded border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-slate-900">Closed Shipment Orders</div>
            <div className="text-xs text-slate-600">Only shipment orders closed from execution should be confirmed here.</div>
          </div>
          <div className="text-xs text-slate-500">Rows: {confirmationOrders.length}</div>
        </div>

        {focusedOrder ? (
          <div className="rounded border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800">
            <div className="font-semibold text-sky-900">Focused Shipment Confirmation</div>
            <div>Shipment Order: {focusedOrder.shipmentOrderNo}</div>
            <div>Reporting Shipment: {focusedOrder.reportingShipmentId || 'Not linked'}</div>
            <div>Destination: {focusedOrder.destination?.name || focusedOrder.destinationId}</div>
          </div>
        ) : null}

        <ShipmentOrderFilters
          value={filters}
          onChange={setFilters}
          orders={shipmentOrdersQuery.data || []}
          title="Find Shipment Orders"
          description="Filter by shipment order no, status, destination, PO, batch, or product to locate the correct confirmation record."
        />

        {isLoading ? <LoadingSkeleton rows={5} /> : null}

        {!isLoading && !confirmationOrders.length ? (
          <EmptyState
            title="No shipment order confirmations"
            description="There are no shipment orders matching the current confirmation filter." 
          />
        ) : null}

        {!isLoading && confirmationOrders.length ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Shipment Order</th>
                  <th className="px-3 py-2 font-medium">Destination</th>
                  <th className="px-3 py-2 font-medium">Planning / Status</th>
                  <th className="px-3 py-2 font-medium">Lines</th>
                  <th className="px-3 py-2 font-medium">Requested / Fulfilled</th>
                  <th className="px-3 py-2 font-medium">Reporting Shipment</th>
                  <th className="px-3 py-2 font-medium">Closed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {confirmationOrders.map((order) => (
                  <tr
                    key={order.id}
                    className={`align-top ${focusedOrder?.id === order.id ? 'bg-sky-50' : ''}`}
                  >
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-900">{order.shipmentOrderNo}</div>
                      <div className="text-xs text-slate-500">Read Point GLN: {order.readPointGln}</div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700">
                      <div>{order.destination?.name || order.destinationId}</div>
                      <div className="text-slate-500">{order.destination?.gln || '-'}</div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700">
                      <div>{order.planningMode}</div>
                      <div className="text-slate-500">{order.status}</div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700">
                      <div>{order.lineCount}</div>
                      <div className="text-slate-500">POs: {(order.summary?.poNumbers || []).join(', ') || '-'}</div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700">
                      <div>Requested: {order.totalRequestedQuantity}</div>
                      <div>Fulfilled: {order.totalFulfilledQuantity}</div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700">
                      <div>{order.reportingShipmentId || 'Not linked'}</div>
                      {order.reportingShipmentId ? (
                        <Link className="text-blue-600 underline" to={`/shipments/${order.reportingShipmentId}`}>
                          Open shipment detail
                        </Link>
                      ) : null}
                      <div className="text-slate-500">Batches: {(order.summary?.batches || []).join(', ') || '-'}</div>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700">{formatDateTime(order.closedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  );
}