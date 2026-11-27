import { useExecutionContext } from '../providers/TenantProvider';
import { RegulatoryBadges } from '../../shared/badges/RegulatoryBadges';
import { useFeatureFlags } from '../providers/FeatureFlagProvider';

export function EnvironmentBanner() {
  const { tenantId } = useExecutionContext();
  const flags = useFeatureFlags();

  return (
    <div className="col-span-2 bg-slate-900 text-white px-4 py-2 border-b border-slate-700 flex flex-wrap items-center gap-3 text-xs">
      <span className="px-2 py-1 rounded bg-slate-700 border border-slate-600">Tenant: {tenantId}</span>
      <RegulatoryBadges
        flags={{
          auditImmutable: flags.auditImmutable,
          signatureMeaningRequired: flags.signatureMeaningRequired,
          fsmEnforce: flags.fsmEnforce,
          tenantGuard: flags.tenantGuard,
          shadowMode: flags.shadowMode,
          canary: flags.canary,
        }}
      />
    </div>
  );
}
