import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { createDeviationDraftFromWorkOrder, getAiModule, listDeviationDrafts, listWorkOrders } from '../../api/client';
import { mapApiError } from '../../api/errorMapper';
import { createRegulatedActionContext } from '../../api/idempotency';
import { useExecutionContext } from '../../app/providers/TenantProvider';
import { useNotifications } from '../../app/providers/NotificationProvider';

const moduleNotes: Record<string, { purpose: string; howItWorks: string; operatorNote: string }> = {
  'deviation-copilot': {
    purpose: 'Produces a first-pass deviation draft from regulated execution evidence so QA starts from a traceable baseline instead of a blank screen.',
    howItWorks: 'Reads work-order, print, reconciliation, and audit context; then writes a draft plus provenance hashes to the backend AI trace tables.',
    operatorNote: 'Use this when you need a draft summary quickly, but keep the final record under normal QA review and e-sign.',
  },
  'reporting-exception-triage-routing': {
    purpose: 'Explains shipment or external reporting failures and helps the user choose the next safe path.',
    howItWorks: 'Maps failure context into advisory categories and recommends a next step without auto-retrying regulated transmissions.',
    operatorNote: 'Use this to shorten triage time, not to bypass approval or retry controls.',
  },
  'gs1-label-quality-preflight-copilot': {
    purpose: 'Flags data and template quality issues before they become print or scan failures.',
    howItWorks: 'Combines deterministic GS1 and template checks with explanatory guidance for operators and admins.',
    operatorNote: 'Use this before dispatch or template release when you want a quick quality sanity check.',
  },
  'sop-assistant-approved-documents-only': {
    purpose: 'Provides contextual SOP answers sourced only from approved documentation.',
    howItWorks: 'Retrieves passages from a controlled approved-folder ingest and returns bounded, source-linked guidance.',
    operatorNote: 'Use this for guidance, but always follow the approved source document shown in the response.',
  },
  'kpi-oee-narrative-layer': {
    purpose: 'Summarizes validated KPI and OEE trends into readable operational narratives.',
    howItWorks: 'Consumes durable metrics aggregates and converts them into short situation updates for admins.',
    operatorNote: 'This module becomes meaningful only after stable KPI data products exist.',
  },
  'predictive-maintenance-printer-camera-assets': {
    purpose: 'Predicts equipment drift before printer or camera quality problems affect execution.',
    howItWorks: 'Learns from telemetry and maintenance history once those signals are captured consistently.',
    operatorNote: 'Treat this as a future diagnostics layer, not a current production decision engine.',
  },
};

const readinessStyles: Record<string, string> = {
  FOUNDATION_READY: 'bg-emerald-100 text-emerald-800',
  RULES_FIRST: 'bg-sky-100 text-sky-800',
  DOCUMENT_CONTROL_REQUIRED: 'bg-amber-100 text-amber-800',
  DATA_FOUNDATION_REQUIRED: 'bg-orange-100 text-orange-800',
  TELEMETRY_REQUIRED: 'bg-rose-100 text-rose-800',
};

const readinessLabels: Record<string, string> = {
  FOUNDATION_READY: 'Foundation ready',
  RULES_FIRST: 'Rules first',
  DOCUMENT_CONTROL_REQUIRED: 'Document control required',
  DATA_FOUNDATION_REQUIRED: 'Data foundation required',
  TELEMETRY_REQUIRED: 'Telemetry required',
};

export function AiModulePage() {
  const { moduleKey } = useParams();
  const qc = useQueryClient();
  const { refreshCorrelationId } = useExecutionContext();
  const { notify } = useNotifications();
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState('');
  const [observation, setObservation] = useState('');
  const [includeReconciliation, setIncludeReconciliation] = useState(true);
  const [includePrintHistory, setIncludePrintHistory] = useState(true);
  const [includeAuditSignals, setIncludeAuditSignals] = useState(true);
  const moduleQuery = useQuery({
    queryKey: ['ai-module', moduleKey],
    queryFn: () => getAiModule(moduleKey || ''),
    enabled: Boolean(moduleKey),
  });
  const workOrdersQuery = useQuery({
    queryKey: ['ai-module', 'deviation-copilot', 'work-orders'],
    queryFn: () => listWorkOrders(),
    enabled: moduleKey === 'deviation-copilot',
  });
  const draftsQuery = useQuery({
    queryKey: ['ai-module', 'deviation-copilot', 'drafts', selectedWorkOrderId],
    queryFn: () => listDeviationDrafts(selectedWorkOrderId || undefined),
    enabled: moduleKey === 'deviation-copilot',
  });

  const workOrders = workOrdersQuery.data || [];
  const selectedWorkOrder = useMemo(
    () => workOrders.find((item) => item.id === selectedWorkOrderId) || null,
    [selectedWorkOrderId, workOrders],
  );

  const draftMutation = useMutation({
    mutationFn: async () => {
      if (!selectedWorkOrderId) throw new Error('Select a work order first');
      const actionCtx = createRegulatedActionContext({
        actionName: 'ai-deviation-draft',
        refreshCorrelationId,
      });
      return createDeviationDraftFromWorkOrder(
        selectedWorkOrderId,
        {
          observation: observation.trim() || undefined,
          includeReconciliation,
          includePrintHistory,
          includeAuditSignals,
        },
        {
          'X-Correlation-Id': actionCtx.correlationId,
          'Idempotency-Key': actionCtx.idempotencyKey,
        },
      );
    },
    onSuccess: (draft) => {
      notify(`Deviation draft created for ${draft.workOrder.poNumber || draft.workOrder.id}`, 'success');
      qc.invalidateQueries({ queryKey: ['ai-module', 'deviation-copilot', 'drafts'] });
      qc.setQueryData(['ai-module', 'deviation-copilot', 'drafts', selectedWorkOrderId], (prev: unknown) => {
        if (!Array.isArray(prev)) return [draft];
        return [draft, ...prev.filter((item: any) => item?.id !== draft.id)];
      });
    },
    onError: (error) => notify(mapApiError(error), 'error'),
  });

  const moduleItem = moduleQuery.data;

  if (moduleQuery.isLoading) {
    return <div className="card text-sm text-slate-600">Loading AI module...</div>;
  }

  if (!moduleItem) {
    return (
      <div className="card space-y-3">
        <h1 className="text-xl font-semibold">AI module not found</h1>
        <Link className="btn btn-secondary w-fit" to="/ai">
          Back to AI Control Center
        </Link>
      </div>
    );
  }

  const note = moduleNotes[moduleItem.key] || {
    purpose: 'Advisory module for controlled AI use cases.',
    howItWorks: 'Uses validated business context and keeps outputs traceable and advisory-only.',
    operatorNote: 'Use this only as a decision-support layer within existing controlled workflows.',
  };

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <Link className="text-sm text-slate-500 underline" to="/ai">
          Back to AI Control Center
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold">{moduleItem.title}</h1>
          <span className={`rounded-full px-2 py-1 text-[11px] font-medium ${readinessStyles[moduleItem.readiness] || 'bg-slate-100 text-slate-700'}`}>
            {readinessLabels[moduleItem.readiness] || moduleItem.readiness}
          </span>
        </div>
        <p className="text-sm leading-6 text-slate-600">{moduleItem.summary}</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card space-y-3 lg:col-span-3 border border-sky-200 bg-sky-50/70">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-sky-900">Module Notes</h2>
          <div className="grid gap-3 md:grid-cols-3 text-sm text-slate-700">
            <div>
              <div className="font-semibold text-slate-900">Purpose</div>
              <div className="mt-1 leading-6">{note.purpose}</div>
            </div>
            <div>
              <div className="font-semibold text-slate-900">How It Works</div>
              <div className="mt-1 leading-6">{note.howItWorks}</div>
            </div>
            <div>
              <div className="font-semibold text-slate-900">Operator Note</div>
              <div className="mt-1 leading-6">{note.operatorNote}</div>
            </div>
          </div>
        </section>

        <section className="card space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-500">Guardrails</h2>
          <div className="space-y-2 text-sm text-slate-700">
            <div>Visibility: {moduleItem.visibility}</div>
            <div>Execution mode: {moduleItem.advisoryOnly ? 'Advisory only' : 'Executable'}</div>
            <div>Human approval: {moduleItem.requiresHumanApproval ? 'Required' : 'Not mandatory'}</div>
          </div>
        </section>

        <section className="card space-y-3 lg:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-500">Current Evidence</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm text-slate-700">
            {moduleItem.currentEvidence.map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
        </section>

        <section className="card space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-500">Minimum Backend Capabilities</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm text-slate-700">
            {moduleItem.minimumBackendCapabilities.map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
        </section>

        <section className="card space-y-3 lg:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-500">Next Steps</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm text-slate-700">
            {moduleItem.nextSteps.map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
        </section>

        {moduleItem.key === 'deviation-copilot' && (
          <>
            <section className="card space-y-4 lg:col-span-3 border border-emerald-200">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-emerald-900">Create Deviation Draft</h2>
                <p className="text-sm text-slate-600">
                  This panel calls the real backend draft endpoint and stores provenance in the AI trace layer.
                </p>
              </div>

              <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
                <div className="space-y-3">
                  <label className="block text-sm text-slate-700">
                    Work order
                    <select
                      className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
                      value={selectedWorkOrderId}
                      onChange={(event) => setSelectedWorkOrderId(event.target.value)}
                    >
                      <option value="">Select work order</option>
                      {workOrders.map((order) => (
                        <option key={order.id} value={order.id}>
                          {order.poNumber} | {order.status}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-sm text-slate-700">
                    Observation
                    <textarea
                      className="mt-1 min-h-[108px] w-full rounded border border-slate-300 px-3 py-2"
                      placeholder="Describe what the operator or QA reviewer observed."
                      value={observation}
                      onChange={(event) => setObservation(event.target.value)}
                    />
                  </label>

                  <div className="grid gap-2 md:grid-cols-3 text-sm text-slate-700">
                    <label className="flex items-center gap-2 rounded border border-slate-200 px-3 py-2">
                      <input type="checkbox" checked={includeReconciliation} onChange={(event) => setIncludeReconciliation(event.target.checked)} />
                      Include reconciliation
                    </label>
                    <label className="flex items-center gap-2 rounded border border-slate-200 px-3 py-2">
                      <input type="checkbox" checked={includePrintHistory} onChange={(event) => setIncludePrintHistory(event.target.checked)} />
                      Include print history
                    </label>
                    <label className="flex items-center gap-2 rounded border border-slate-200 px-3 py-2">
                      <input type="checkbox" checked={includeAuditSignals} onChange={(event) => setIncludeAuditSignals(event.target.checked)} />
                      Include audit signals
                    </label>
                  </div>

                  <button
                    className="btn btn-primary"
                    disabled={!selectedWorkOrderId || draftMutation.isPending}
                    onClick={() => draftMutation.mutate()}
                  >
                    {draftMutation.isPending ? 'Creating draft...' : 'Create draft'}
                  </button>
                </div>

                <div className="rounded border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                  <div className="font-semibold text-slate-900">Draft request notes</div>
                  <ul className="mt-2 list-disc space-y-2 pl-5">
                    <li>The backend stores prompt, model, input hash, output hash, and evidence refs with the generated draft.</li>
                    <li>The output remains advisory-only and is not a released deviation record.</li>
                    <li>Use a concrete observation when you want the draft to reflect a specific line issue.</li>
                  </ul>
                  {selectedWorkOrder && (
                    <div className="mt-4 rounded border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                      Selected work order: {selectedWorkOrder.poNumber} | {selectedWorkOrder.productMaster?.productName || selectedWorkOrder.productMaster?.name || '-'}
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className="card space-y-4 lg:col-span-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-500">Generated Drafts</h2>
                {draftsQuery.isFetching && <span className="text-xs text-slate-500">Refreshing...</span>}
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                {(draftsQuery.data || []).map((draft) => {
                  const payload = draft.draftPayload as {
                    advisoryBoundary?: string;
                    recommendedActions?: string[];
                    sourceMetrics?: Record<string, unknown>;
                  };
                  return (
                    <div key={draft.id} className="rounded border border-slate-200 px-4 py-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-semibold text-slate-900">{draft.title}</div>
                          <div className="text-xs text-slate-500">
                            {draft.workOrder.poNumber || draft.workOrder.id} | {draft.status}
                          </div>
                        </div>
                        <span className="rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-medium text-emerald-800">
                          {draft.status}
                        </span>
                      </div>

                      <p className="text-sm leading-6 text-slate-600">{draft.summary}</p>

                      <div className="rounded border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-700">
                        <div className="font-semibold text-slate-900">How this draft works</div>
                        <div className="mt-1">{payload.advisoryBoundary || 'Draft remains advisory-only.'}</div>
                        <div className="mt-2">Provider: {draft.provenance?.provider || '-'} | Model: {draft.provenance?.modelName || '-'}</div>
                        <div className="mt-1">Prompt version: {draft.provenance?.promptVersion || '-'}</div>
                      </div>

                      <div>
                        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Recommended Actions</div>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                          {(payload.recommendedActions || []).map((action) => (
                            <li key={action}>{action}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="grid gap-2 md:grid-cols-2 text-xs text-slate-600">
                        <div className="rounded border border-slate-200 px-3 py-2">
                          Input hash: {draft.provenance?.inputHash || '-'}
                        </div>
                        <div className="rounded border border-slate-200 px-3 py-2">
                          Output hash: {draft.provenance?.outputHash || '-'}
                        </div>
                      </div>

                      {payload.sourceMetrics && (
                        <div className="rounded border border-slate-200 px-3 py-2 text-xs text-slate-600">
                          Source metrics: {Object.entries(payload.sourceMetrics).map(([key, value]) => `${key}=${String(value)}`).join(' | ')}
                        </div>
                      )}
                    </div>
                  );
                })}
                {(!draftsQuery.data || draftsQuery.data.length === 0) && (
                  <div className="rounded border border-dashed border-slate-300 px-4 py-6 text-sm text-slate-500 xl:col-span-2">
                    No drafts yet. Create one from a work order to verify the full backend flow.
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}