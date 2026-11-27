import { Badge } from '../components/Badge';

export function RegulatoryBadges({ flags }: { flags: Record<string, boolean> }) {
  return (
    <div className="flex items-center space-x-2 text-xs">
      {flags.auditImmutable && <Badge tone="danger" label="Audit Immutable" />}
      {flags.signatureMeaningRequired && <Badge tone="warning" label="E-Sign Required" />}
      {flags.fsmEnforce && <Badge tone="info" label="FSM Enforced" />}
      {flags.tenantGuard && <Badge tone="info" label="Tenant Guard" />}
      {flags.shadowMode && <Badge tone="neutral" label="Shadow Mode" />}
      {flags.canary && <Badge tone="success" label="Canary" />}
    </div>
  );
}
