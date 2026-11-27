import { useEffect, useState } from 'react';
import { ESignPayload } from './useESignModal';

export const DEFAULT_MEANINGS = ['Approved', 'Reviewed', 'Verified'];

interface Props {
  open: boolean;
  defaultUser?: string;
  lockUser?: boolean;
  showTempPassword?: boolean;
  correlationId?: string;
  /** What is being signed; shown so the signer sees the action (21 CFR 11.50). */
  action?: string;
  /** Allowed signature meanings; the backend rejects a meaning that does not fit the action. */
  meanings?: string[];
  onSubmit: (v: ESignPayload) => void;
  onCancel: () => void;
}

export function ESignModal({ open, defaultUser, lockUser, showTempPassword, correlationId, action, meanings, onSubmit, onCancel }: Props) {
  const options = meanings && meanings.length ? meanings : DEFAULT_MEANINGS;
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [reason, setReason] = useState('');
  const [meaning, setMeaning] = useState(options[0]);
  useEffect(() => {
    if (!open) return;
    setUser(defaultUser || '');
    setPassword('');
    setTempPassword('');
    setReason('');
    setMeaning(options[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultUser]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-md shadow-lg p-4 w-full max-w-md space-y-3">
        <div className="text-lg font-semibold">Electronic Signature</div>
        {action && <div className="text-sm text-slate-600">Action: <span className="font-medium">{action}</span></div>}
        <div className="space-y-2 text-sm">
          <label className="block">Signed by<input className="mt-1 w-full border rounded p-2" value={user} onChange={(e) => setUser(e.target.value)} readOnly={lockUser} /></label>
          <label className="block">Correlation ID<input className="mt-1 w-full border rounded p-2 bg-slate-50" value={correlationId || ''} readOnly /></label>
          <label className="block">Your password<input type="password" className="mt-1 w-full border rounded p-2" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {showTempPassword && (
            <label className="block">Temporary password<input type="password" className="mt-1 w-full border rounded p-2" value={tempPassword} onChange={(e) => setTempPassword(e.target.value)} /></label>
          )}
          <label className="block">Reason<input className="mt-1 w-full border rounded p-2" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <label className="block">Meaning<select className="mt-1 w-full border rounded p-2" value={meaning} onChange={(e) => setMeaning(e.target.value)} disabled={options.length === 1}>{options.map((m) => <option key={m}>{m}</option>)}</select></label>
          <div className="text-xs text-slate-500">
            By signing you confirm that this electronic signature is the legally binding equivalent of your handwritten signature.
          </div>
        </div>
        <div className="flex justify-end space-x-2 text-sm">
          <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          <button
            className="btn btn-primary"
            onClick={() => onSubmit({ user, password, reason, meaning, tempPassword })}
            disabled={!user || !password || !reason || (showTempPassword && !tempPassword)}
          >
            Sign
          </button>
        </div>
      </div>
    </div>
  );
}
