import { createContext, useContext } from 'react';
import { Role } from './AuthProvider';

interface RbacValue {
  can: (role: Role, allowed: Role[]) => boolean;
}

const RbacContext = createContext<RbacValue>({ can: (role, allowed) => allowed.includes(role) });

export function RbacProvider({ children }: { children: React.ReactNode }) {
  return <RbacContext.Provider value={RbacContext._currentValue}>{children}</RbacContext.Provider>;
}

export function useRbac() {
  return useContext(RbacContext);
}
