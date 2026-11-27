import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { finalizeWorkOrder, getReconciliation, listClosedPendingQaWorkOrders, qaReleaseWorkOrder, reconcileWorkOrder } from '../../api/client';
import type { ReconciliationRun, WorkOrder } from '../../api/types';
import { createRegulatedActionContext } from '../../api/idempotency';
import { mapApiError } from '../../api/errorMapper';
import { useExecutionContext } from '../../app/providers/TenantProvider';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { useAuth } from '../../app/providers/AuthProvider';
import { useESignModal } from '../../shared/esign/useESignModal';
import { EmptyState, LoadingSkeleton, RegulatedActionFooter } from '../../shared/components/UxFeedback';

type ActionTrace = {
  action: string;
  correlationId: string;
  idempotencyKey: string;
  whenIso: string;
};

function formatDate(value?: string | null) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString();
}

function formatDateTime(value?: string | null) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

export function SerializationReportPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { refreshCorrelationId } = useExecutionContext();
  const { notify } = useNotifications();
  const { openESign, modal } = useESignModal();

  const [pageError, setPageError] = useState<string | null>(null);
  const [lastActionTrace, setLastActionTrace] = useState<ActionTrace | null>(null);

  const ordersQuery = useQuery({
    queryKey: ['reporting', 'work-orders'],
    queryFn: () => listClosedPendingQaWorkOrders(),
    refetchInterval: 10000,
  });

  const reconciliationMapQuery = useQuery({
    queryKey: ['reporting', 'reconciliation-map', (ordersQuery.data || []).map((order) => order.id).join('|')],
    enabled: Boolean(ordersQuery.data?.length),
    queryFn: async () => {
      const entries = await Promise.all(
        (ordersQuery.data || []).map(async (order) => {
          try {
            const reconciliation = await getReconciliation(order.id);
            return [order.id, reconciliation] as const;
          } catch {
            return [order.id, null] as const;
          }
        }),
      );

      return Object.fromEntries(entries) as Record<string, ReconciliationRun | null>;
    },
    refetchInterval: 10000,
  });

  const reconciliationMutation = useMutation({
    mutationFn: async (order: WorkOrder) => {
      const actionCtx = createRegulatedActionContext({ actionName: 'create-reconciliation', refreshCorrelationId });
      const signature = await openESign({ action: 'Create Reconciliation', user: user?.name || '', correlationId: actionCtx.correlationId });
      if (!signature) {
        throw new Error('E-signature cancelled');
      }
      setLastActionTrace({
        action: 'create-reconciliation',
        correlationId: actionCtx.correlationId,
        idempotencyKey: actionCtx.idempotencyKey,
        whenIso: new Date().toISOString(),
      });
      return reconcileWorkOrder(order.id, {
        'X-Correlation-Id': actionCtx.correlationId,
        'Idempotency-Key': actionCtx.idempotencyKey,
        'X-ESign-Reason': signature.reason,
        'X-ESign-Meaning': signature.meaning,
        'X-ESign-User': signature.user,
        'X-ESign-Password': signature.password,
        ...(signature.tempPassword ? { 'X-ESign-Temp-Password': signature.tempPassword } : {}),
      });
    },
    onSuccess: () => {
      setPageError(null);
      notify('Reconciliation created', 'success');
      qc.invalidateQueries({ queryKey: ['reporting', 'reconciliation-map'] });
      qc.invalidateQueries({ queryKey: ['ops', 'reconciliation'] });
    },
    onError: (error) => {
      if (error instanceof Error && error.message === 'E-signature cancelled') {
        return;
      }
      const message = mapApiError(error);
      setPageError(message);
      notify(message, 'warning');
    },
  });

  const qaReleaseAndReportMutation = useMutation({
    mutationFn: async (order: WorkOrder) => {
      const actionCtx = createRegulatedActionContext({ actionName: 'qa-release-reporting', refreshCorrelationId });
      const signature = await openESign({ action: 'QA Release', user: user?.name || '', correlationId: actionCtx.correlationId });
      if (!signature) {
        throw new Error('E-signature cancelled');
      }

      setLastActionTrace({
        action: 'qa-release-reporting',
        correlationId: actionCtx.correlationId,
        idempotencyKey: actionCtx.idempotencyKey,
        whenIso: new Date().toISOString(),
      });

      const baseHeaders = {
        'X-Correlation-Id': actionCtx.correlationId,
        'Idempotency-Key': actionCtx.idempotencyKey,
        'X-ESign-Reason': signature.reason,
        'X-ESign-Meaning': signature.meaning,
        'X-ESign-User': signature.user,
        'X-ESign-Password': signature.password,
      };

      await qaReleaseWorkOrder(order.id, baseHeaders);

      try {
        return await finalizeWorkOrder(order.poNumber, {
          ...baseHeaders,
          'Idempotency-Key': `${actionCtx.idempotencyKey}-report`,
        });
      } catch (error) {
        const wrappedError = new Error('External reporting failed');
        (wrappedError as Error & { qaReleased?: boolean; originalError?: unknown }).qaReleased = true;
        (wrappedError as Error & { qaReleased?: boolean; originalError?: unknown }).originalError = error;
        throw wrappedError;
      }
    },
    onSuccess: () => {
      setPageError(null);
      notify('QA release and external reporting completed', 'success');
    },
    onError: (error) => {
      if (error instanceof Error && error.message === 'E-signature cancelled') {
        return;
      }

      const wrapped = error as Error & { qaReleased?: boolean; originalError?: unknown };
      const message = mapApiError(wrapped.originalError || error);
      const finalMessage = wrapped.qaReleased
        ? `QA release recorded, but external reporting failed: ${message}`
        : message;

      setPageError(finalMessage);
      notify(finalMessage, 'warning');
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['reporting', 'work-orders'] });
      qc.invalidateQueries({ queryKey: ['reporting', 'reconciliation-map'] });
      qc.invalidateQueries({ queryKey: ['work-orders'] });
      qc.invalidateQueries({ queryKey: ['ops', 'orders'] });
      qc.invalidateQueries({ queryKey: ['ops', 'order'] });
      qc.invalidateQueries({ queryKey: ['ops', 'reconciliation'] });
    },
  });

  const reconciliationByOrder = reconciliationMapQuery.data || {};
  const qaPendingOrders = useMemo(() => {
    return (ordersQuery.data || [])
      .sort((left, right) => String(left.poNumber || '').localeCompare(String(right.poNumber || '')));
  }, [ordersQuery.data, reconciliationByOrder]);

  const isLoading = ordersQuery.isLoading || reconciliationMapQuery.isLoading;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="text-sm text-slate-600">Reporting</div>
        <h1 className="text-2xl font-semibold text-slate-900">Serialization Order Confirmation</h1>
        <p className="max-w-3xl text-sm text-slate-600">
          This queue shows work orders closed by the operator after serialization and aggregation completion. QA release will automatically trigger external reporting.
        </p>
      </div>

      {pageError ? (
        <div className="rounded border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {pageError}
        </div>
      ) : null}

      <section className="rounded border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-slate-900">Serialization Orders Awaiting QA Release</div>
            <div className="text-xs text-slate-600">
              Only orders in close-order stage are listed here.
            </div>
          </div>
          <div className="text-xs text-slate-500">Rows: {qaPendingOrders.length}</div>
        </div>

        {isLoading ? <LoadingSkeleton rows={5} /> : null}

        {!isLoading && !qaPendingOrders.length ? (
          <EmptyState
            title="No pending serialization order confirmations"
            description="There are no production-finished orders waiting for QA release at the moment."
          />
        ) : null}

        {!isLoading && qaPendingOrders.length ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">PO</th>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 font-medium">Batch</th>
                  <th className="px-3 py-2 font-medium">Production / Expiry</th>
                  <th className="px-3 py-2 font-medium">Closed At</th>
                  <th className="px-3 py-2 font-medium">Closed By</th>
                  <th className="px-3 py-2 font-medium">Quantity</th>
                  <th className="px-3 py-2 font-medium">Reconciliation</th>
                  <th className="px-3 py-2 font-medium">Reporting</th>
                  <th className="px-3 py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {qaPendingOrders.map((order) => {
                  const reconciliation = reconciliationByOrder[order.id];
                  const hasReconciliation = Boolean(reconciliation?.snapshotHash);
                  const actionLocked = reconciliationMutation.isPending || qaReleaseAndReportMutation.isPending;
                  const rowBusy = reconciliationMutation.variables?.id === order.id || qaReleaseAndReportMutation.variables?.id === order.id;

                  return (
                    <tr key={order.id} className="align-top">
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-900">{order.poNumber}</div>
                        <div className="text-xs text-slate-500">Status: {order.status}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-900">{order.productMaster?.productName || '-'}</div>
                        <div className="text-xs text-slate-500">GTIN: {order.productMaster?.gtin || '-'}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div>{order.batchNumber}</div>
                        <div className="text-xs text-slate-500">Order ID: {order.id}</div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700">
                        <div>Prod: {formatDate(order.productionDate)}</div>
                        <div>Exp: {formatDate(order.expiryDate)}</div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700">{formatDateTime(order.closedAt)}</td>
                      <td className="px-3 py-3 text-xs text-slate-700">{order.closedByName || '-'}</td>
                      <td className="px-3 py-3 text-xs text-slate-700">
                        <div>Target: {order.targetQuantity}</div>
                        <div>Produced: {order.producedQuantity ?? '-'}</div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700">
                        {hasReconciliation ? (
                          <>
                            <div className="font-medium text-slate-900">Ready</div>
                            <div>{reconciliation?.snapshotHash}</div>
                          </>
                        ) : (
                          <>
                            <div className="font-medium text-amber-700">Required</div>
                            <div>Create reconciliation before QA release.</div>
                          </>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700">
                        <div>{order.reportingStatus || 'NOT_READY'}</div>
                        <div className="text-slate-500">Visible because status is CLOSED</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex justify-end gap-2">
                          <button
                            className="btn btn-ghost text-xs"
                            disabled={actionLocked}
                            onClick={() => {
                              setPageError(null);
                              reconciliationMutation.mutate(order);
                            }}
                          >
                            {rowBusy && reconciliationMutation.variables?.id === order.id ? 'Working...' : 'Create Reconciliation'}
                          </button>
                          <button
                            className="btn btn-primary text-xs"
                            disabled={!hasReconciliation || actionLocked}
                            title={hasReconciliation ? 'QA release and reporting' : 'Reconciliation snapshot is required before QA release'}
                            onClick={() => {
                              setPageError(null);
                              qaReleaseAndReportMutation.mutate(order);
                            }}
                          >
                            {rowBusy && qaReleaseAndReportMutation.variables?.id === order.id ? 'Working...' : 'QA Release + Report'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <RegulatedActionFooter
        action={lastActionTrace?.action}
        correlationId={lastActionTrace?.correlationId}
        idempotencyKey={lastActionTrace?.idempotencyKey}
        whenIso={lastActionTrace?.whenIso}
      />

      {modal}
    </div>
  );
}