import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  getExecutionContextSnapshot,
  rotateCorrelationId,
  setExecutionContextSnapshot,
} from './executionContextStore';

interface TenantContextValue {
  tenantId: string;
  correlationId: string;
  setTenantId: (value: string) => void;
  refreshCorrelationId: () => string;
}

const TenantContext = createContext<TenantContextValue | undefined>(undefined);

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const initial = getExecutionContextSnapshot();
  const [tenantId, setTenantIdState] = useState(initial.tenantId);
  const [correlationId, setCorrelationId] = useState(initial.correlationId);

  useEffect(() => {
    setExecutionContextSnapshot({ tenantId, correlationId });
  }, [tenantId, correlationId]);

  const setTenantId = (value: string) => {
    const normalized = String(value || '').trim() || 'tenant-001';
    setTenantIdState(normalized);
  };

  const refreshCorrelationId = () => {
    const next = rotateCorrelationId();
    setCorrelationId(next);
    return next;
  };

  const value = useMemo(
    () => ({ tenantId, correlationId, setTenantId, refreshCorrelationId }),
    [tenantId, correlationId],
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('TenantProvider missing');
  return { tenantId: ctx.tenantId };
}

export function useExecutionContext() {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('TenantProvider missing');
  return ctx;
}
