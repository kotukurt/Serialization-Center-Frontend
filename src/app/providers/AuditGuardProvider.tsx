import { createContext, useContext, useEffect, useState } from 'react';
import { auditChannel } from '../../shared/audit/auditChannel';

interface AuditGuardValue {
  auditAvailable: boolean;
}

const AuditGuardContext = createContext<AuditGuardValue>({ auditAvailable: true });

export function AuditGuardProvider({ children }: { children: React.ReactNode }) {
  const [auditAvailable, setAuditAvailable] = useState(true);

  useEffect(() => {
    const unsub = auditChannel.subscribe((available) => setAuditAvailable(available));
    return () => unsub();
  }, []);

  return <AuditGuardContext.Provider value={{ auditAvailable }}>{children}</AuditGuardContext.Provider>;
}

export function useAuditGuard() {
  return useContext(AuditGuardContext);
}
