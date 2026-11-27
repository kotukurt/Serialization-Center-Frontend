import { useMemo } from 'react';
import { domainMap } from './domainMaps';
import { canTransition } from './fsmEngine';

export function useFsmGuard(domain: keyof typeof domainMap, state: string, allowed: string[] | undefined, context?: { role?: string; flags?: Record<string, boolean> }) {
  const def = domainMap[domain];
  return useMemo(() => {
    const can = (t: string) => Boolean(allowed?.includes(t) && canTransition(def, state, t));
    const reason = (t: string) => {
      if (!allowed?.includes(t)) return 'Backend disallowed';
      if (!canTransition(def, state, t)) return 'FSM invalid';
      if (context?.flags?.ackDowngradeProtection && state === 'ACK') return 'ACK immutable';
      if (context?.role === 'Operator' && t === 'close') return 'QA/Admin only';
      return '';
    };
    return { can, reason };
  }, [allowed, def, state, context?.flags, context?.role]);
}
