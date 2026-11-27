import { useState } from 'react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useESignModal, ESignPayload } from '../esign/useESignModal';
import { useAuditGuard } from '../../app/providers/AuditGuardProvider';
import { useExecutionContext } from '../../app/providers/TenantProvider';
import { createRegulatedActionContext } from '../../api/idempotency';

interface Props {
  label: string;
  transition: string;
  allowed: string[];
  allowedRoles: string[];
  requireESign?: boolean;
  /** Signature meanings allowed for this transition (e.g. ['Rejected']). */
  meanings?: string[];
  onExecute: (payload: { headers: Record<string, string>; esign?: ESignPayload | null }) => Promise<void>;
}

export function TransitionButton({ label, transition, allowed, allowedRoles, onExecute, requireESign = true, meanings }: Props) {
  const { user } = useAuth();
  const { openESign, modal } = useESignModal();
  const [busy, setBusy] = useState(false);
  const { refreshCorrelationId } = useExecutionContext();
  const { auditAvailable } = useAuditGuard();

  const disabled = !auditAvailable || !user || !allowed.includes(transition) || !allowedRoles.includes(user.role);
  const reason = !auditAvailable
    ? 'Audit unavailable (fail-closed)'
    : !user
    ? 'Login required'
    : !allowed.includes(transition)
    ? 'Transition not allowed'
    : !allowedRoles.includes(user.role)
    ? 'Insufficient role'
    : '';

  const handleClick = async () => {
    if (disabled) return;
    const actionCtx = createRegulatedActionContext({
      actionName: transition || label,
      refreshCorrelationId,
    });
    let sig: ESignPayload | null = null;
    if (requireESign) {
      // The backend only accepts the session user's own signature (21 CFR 11.100/11.200).
      sig = await openESign({ action: label, correlationId: actionCtx.correlationId, user: user?.name, lockUser: true, meanings });
      if (!sig) return;
    }
    setBusy(true);
    try {
      await onExecute({
        headers: {
          'X-Correlation-Id': actionCtx.correlationId,
          'Idempotency-Key': actionCtx.idempotencyKey,
          ...(sig
            ? {
                'X-ESign-Reason': sig.reason,
                'X-ESign-Meaning': sig.meaning,
                'X-ESign-User': sig.user,
                'X-ESign-Password': sig.password,
                ...(sig.tempPassword ? { 'X-ESign-Temp-Password': sig.tempPassword } : {}),
              }
            : {}),
        },
        esign: sig,
      });
    } catch {
      // Error handling lives in callers; avoid unhandled promise rejections.
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {modal}
      <button className="btn btn-primary" disabled={disabled || busy} title={reason} onClick={handleClick}>
        {busy ? 'Working…' : label}
      </button>
    </>
  );
}
