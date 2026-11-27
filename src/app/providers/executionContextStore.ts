// Vite only injects env values where the literal `import.meta.env` appears (no optional chaining).
type ExecutionContextSnapshot = {
  tenantId: string;
  correlationId: string;
};

const defaultTenantId = import.meta.env.VITE_TENANT_ID || 'tenant-001';

let snapshot: ExecutionContextSnapshot = {
  tenantId: String(defaultTenantId),
  correlationId: crypto.randomUUID(),
};

export function getExecutionContextSnapshot(): ExecutionContextSnapshot {
  return snapshot;
}

export function setExecutionContextSnapshot(next: Partial<ExecutionContextSnapshot>) {
  snapshot = {
    ...snapshot,
    ...next,
  };
}

export function rotateCorrelationId() {
  const nextCorrelationId = crypto.randomUUID();
  snapshot = { ...snapshot, correlationId: nextCorrelationId };
  return nextCorrelationId;
}
