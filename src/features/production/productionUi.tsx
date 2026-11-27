import { useState } from 'react';
import { mapApiError } from '../../api/errorMapper';
import { useAuth, type Role } from '../../app/providers/AuthProvider';
import { Badge } from '../../shared/components/Badge';
import { useESignModal, type ESignPayload } from '../../shared/esign/useESignModal';

/** Backend role names (UserRole) for the signed-in user; screens only hide what the API would refuse anyway. */
const BACKEND_ROLE: Record<Role, string> = {
  Operator: 'OPERATOR',
  ProductionSupervisor: 'PRODUCTION_SUPERVISOR',
  QA: 'QA_MANAGER',
  SystemAdmin: 'ADMIN',
  SystemOwner: 'SYSTEM_OWNER',
};

export function useProductionRole() {
  const { user } = useAuth();
  const role = user?.role ? BACKEND_ROLE[user.role] : '';
  const has = (...roles: string[]) => roles.includes(role);
  return { role, username: user?.name || '', has };
}

/** Display labels for backend signature meanings (the API maps them back, e.g. 'Responsibility' -> RESPONSIBILITY). */
const MEANING_LABEL: Record<string, string> = {
  APPROVAL: 'Approved',
  RELEASE: 'Released',
  RESPONSIBILITY: 'Responsibility',
  REJECTION: 'Rejected',
  REVIEW: 'Reviewed',
  VERIFICATION: 'Verified',
  ATTESTATION: 'Attested',
};
export const meaningLabels = (meanings: string[] | null | undefined) => (meanings || ['APPROVAL']).map((m) => MEANING_LABEL[m] || m);

/**
 * E-signature for a regulated action (21 CFR 11.50 / 11.200): the signer is the signed-in
 * user (the API refuses anyone else), with password re-entry, reason and meaning.
 */
export function useSignature() {
  const { openESign, modal } = useESignModal();
  const { username } = useProductionRole();
  const sign = (action: string, meanings: string[] | null | undefined, correlationId?: string): Promise<ESignPayload | null> =>
    openESign({ action, user: username, lockUser: true, meanings: meaningLabels(meanings), correlationId });
  return { sign, modal };
}

const TONE: Record<string, 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'closed'> = {
  OPEN: 'info', RELEASED: 'success', BLOCKED: 'warning', RECALLED: 'danger', WITHDRAWN: 'danger',
  PLANNED: 'neutral', WAITING_SERIALS: 'warning', READY: 'info', IN_PROGRESS: 'info', PAUSED: 'warning',
  COMPLETED: 'success', CLOSED: 'closed', QA_RELEASED: 'success', CANCELLED: 'neutral', ABORTED: 'danger',
  REQUESTED: 'info', RECEIVED: 'success', PARTIAL: 'warning', FAILED: 'danger',
  ACTIVE: 'success', INACTIVE: 'neutral', AVAILABLE: 'success', RESERVED: 'info',
  SUSPECT: 'warning', ILLEGITIMATE: 'danger', CLEARED: 'success', QUARANTINED: 'warning', DETERMINED: 'info', RETURNED: 'warning', REINSTATED: 'success', DECOMMISSIONED: 'neutral', DESTROYED: 'neutral',
  PICKING: 'info', PACKED: 'warning', SHIPPED: 'success', DELIVERED: 'closed', ISSUED: 'info', SENT: 'success', ACKNOWLEDGED: 'success', REJECTED: 'danger', PENDING: 'info',
};
export function StatusBadge({ status }: { status: string }) {
  return <Badge label={status} tone={TONE[status] || 'neutral'} />;
}

export const fmtDate = (v?: string | null) => (v ? String(v).slice(0, 10) : '—');
export const fmtTime = (v?: string | null) => (v ? new Date(v).toLocaleString() : '—');

/** Reason prompt for unsigned changes that still need a reason in the audit trail. */
export function useReasonPrompt() {
  const [state, setState] = useState<{ title: string; resolve: (v: string | null) => void } | null>(null);
  const [reason, setReason] = useState('');
  const ask = (title: string) => new Promise<string | null>((resolve) => { setReason(''); setState({ title, resolve }); });
  const close = (v: string | null) => { state?.resolve(v); setState(null); };
  const modal = state ? (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-md shadow-lg p-4 w-full max-w-md space-y-3" role="dialog" aria-label={state.title}>
        <div className="text-lg font-semibold">{state.title}</div>
        <label className="block text-sm">Reason (recorded in the audit trail)
          <textarea className="mt-1 w-full border rounded p-2" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <div className="flex justify-end space-x-2 text-sm">
          <button className="btn btn-ghost" onClick={() => close(null)}>Cancel</button>
          <button className="btn btn-primary" disabled={!reason.trim()} onClick={() => close(reason.trim())}>Confirm</button>
        </div>
      </div>
    </div>
  ) : null;
  return { ask, modal };
}

export const inputCls = 'mt-1 w-full rounded border border-slate-300 px-2 py-2';
export const cardCls = 'rounded border border-slate-200 bg-white p-3';

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="text-xs text-slate-700 block">{label}{children}</label>;
}

export function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return <div role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>;
}

/**
 * API error with its rule code (e.g. "WORK_ORDER_LOT_NOT_USABLE: …") so operators can quote it
 * in a deviation. Uses the server message when there is one: a 403 can be a failed signature
 * (ESIGN_INVALID), not only a missing role.
 */
export function errorText(error: unknown): string {
  const data = (error as { response?: { data?: { code?: string; message?: string | string[] } } })?.response?.data;
  const raw = Array.isArray(data?.message) ? data?.message.join(" · ") : data?.message;
  const msg = typeof raw === "string" && raw.trim() ? raw : mapApiError(error);
  return data?.code && !msg.includes(data.code) ? `${data.code}: ${msg}` : msg;
}
