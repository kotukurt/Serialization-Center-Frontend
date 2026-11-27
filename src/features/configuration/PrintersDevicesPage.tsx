import { useExecutionContext } from '../../app/providers/TenantProvider';

export function PrintersDevicesPage() {
  const { tenantId, correlationId } = useExecutionContext();

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Printers & Devices</h1>
      <div className="card space-y-2 text-sm text-slate-700">
        <p>Device endpoint and printer assignment management for regulated print execution.</p>
        <div className="text-xs text-slate-600">Tenant: {tenantId}</div>
        <div className="text-xs text-slate-600">Correlation: {correlationId}</div>
      </div>
    </div>
  );
}
