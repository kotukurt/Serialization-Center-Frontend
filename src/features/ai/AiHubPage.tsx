import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { listAiModules } from '../../api/client';

const moduleNotes: Record<string, { purpose: string; howItWorks: string }> = {
  'deviation-copilot': {
    purpose: 'Helps QA and admin users produce a first deviation draft from work-order evidence.',
    howItWorks: 'Collects work-order, reconciliation, print, and audit context; then stores an advisory draft with provenance hashes.',
  },
  'reporting-exception-triage-routing': {
    purpose: 'Speeds up review of reporting failures and next safe action decisions.',
    howItWorks: 'Normalizes transmission problems into advisory classes and keeps execution on the existing manual path.',
  },
  'gs1-label-quality-preflight-copilot': {
    purpose: 'Surfaces label and GS1 issues before print or dispatch.',
    howItWorks: 'Rules-first validation checks payload and template quality, then AI explains the findings in plain language.',
  },
  'sop-assistant-approved-documents-only': {
    purpose: 'Lets users retrieve controlled SOP guidance from approved document sources only.',
    howItWorks: 'Indexes only approved folder content and returns bounded retrieval results with document lineage.',
  },
  'kpi-oee-narrative-layer': {
    purpose: 'Turns validated operational data into short management-friendly summaries.',
    howItWorks: 'Builds narratives from durable KPI and OEE aggregates once that data foundation exists.',
  },
  'predictive-maintenance-printer-camera-assets': {
    purpose: 'Highlights potential printer or vision-system issues before failures occur.',
    howItWorks: 'Requires long-term telemetry and maintenance history before model-driven advisories become trustworthy.',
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

export function AiHubPage() {
  const modulesQuery = useQuery({
    queryKey: ['ai-modules'],
    queryFn: () => listAiModules(),
  });

  const modules = modulesQuery.data || [];

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">AI Control Center</h1>
        <p className="text-sm text-slate-600">
          Admin-only AI module catalog. All modules are advisory-only and must remain behind the existing audit and human approval controls.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {modules.map((item) => (
          <div key={item.key} className="card space-y-4 border border-slate-200">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="text-base font-semibold leading-tight text-slate-900">{item.title}</div>
                <span className={`rounded-full px-2 py-1 text-[11px] font-medium ${readinessStyles[item.readiness] || 'bg-slate-100 text-slate-700'}`}>
                  {readinessLabels[item.readiness] || item.readiness}
                </span>
              </div>
              <p className="text-sm leading-6 text-slate-600">{item.summary}</p>
            </div>

            <div className="rounded border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-700">
              <div className="font-semibold text-slate-900">Quick note</div>
              <div className="mt-1">Purpose: {moduleNotes[item.key]?.purpose || 'Advisory module for controlled AI use cases.'}</div>
              <div className="mt-1">How it works: {moduleNotes[item.key]?.howItWorks || 'Uses controlled business evidence and keeps actions advisory-only.'}</div>
            </div>

            <div className="space-y-2 text-xs text-slate-500">
              <div>Visibility: {item.visibility}</div>
              <div>Execution mode: {item.advisoryOnly ? 'Advisory only' : 'Executable'}</div>
              <div>Human approval: {item.requiresHumanApproval ? 'Required' : 'Not mandatory'}</div>
            </div>

            <Link className="btn btn-primary w-fit" to={item.route}>
              Open module
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}