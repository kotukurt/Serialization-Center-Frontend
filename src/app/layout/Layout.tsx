import { Topbar } from './Topbar';
import { Sidebar } from './Sidebar';
import { EnvironmentBanner } from './EnvironmentBanner';
import { FooterBuildInfo } from '../../components/FooterBuildInfo';
import { useAuditGuard } from '../providers/AuditGuardProvider';
import { Badge } from '../../shared/components/Badge';
import { useExecutionContext } from '../providers/TenantProvider';
import { apiClient } from '../../api/apiClient';
import { auditChannel } from '../../shared/audit/auditChannel';
import { useState } from 'react';

export function Layout({ children }: { children: React.ReactNode }) {
  const { auditAvailable } = useAuditGuard();
  const { correlationId, refreshCorrelationId } = useExecutionContext();
  const [retrying, setRetrying] = useState(false);

  const retryAuditHealth = async () => {
    setRetrying(true);
    const nextCorrelationId = refreshCorrelationId();
    try {
      await apiClient.get('/admin/audit/health', { headers: { 'X-Correlation-Id': nextCorrelationId } });
      auditChannel.setAvailable(true);
    } catch {
      auditChannel.setAvailable(false);
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-[260px_1fr] grid-rows-[auto_auto_1fr_auto] bg-slate-100 text-slate-900">
      <EnvironmentBanner />
      <Sidebar />
      <Topbar />
      <main className="col-span-2 lg:col-span-1 p-4 space-y-4">
        {!auditAvailable && (
          <div className="card border-red-300 bg-red-50 text-red-800 flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <Badge label="Fail-Closed" tone="danger" />
              <span>Audit subsystem unavailable. Critical actions are blocked.</span>
              <span className="text-xs">Correlation: {correlationId}</span>
            </div>
            <button className="btn btn-ghost" onClick={retryAuditHealth} disabled={retrying}>
              {retrying ? 'Retrying…' : 'Retry'}
            </button>
          </div>
        )}
        {children}
      </main>
      <footer className="col-span-2 border-t bg-white p-3 text-xs text-slate-600">
        <FooterBuildInfo />
      </footer>
    </div>
  );
}
