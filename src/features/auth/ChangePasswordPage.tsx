import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/apiClient';
import { useAuth } from '../../app/providers/AuthProvider';

export function ChangePasswordPage() {
  const { mustChangePassword, setMustChangePassword } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [policy, setPolicy] = useState<{ minLength: number; regex: string; historyCount: number; expireDays: number } | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const valid = next && next === confirm && (mustChangePassword ? true : current.length > 0);

  const getPolicyHint = (regex: string) => {
    const normalized = regex.replace(/\s+/g, '');
    if (normalized === '^\\d{4}$' || normalized === '^\d{4}$') {
      return 'Must be a 4-digit number.';
    }
    return 'Must satisfy the configured password rules.';
  };

  useEffect(() => {
    apiClient
      .get('/auth/password-policy')
      .then((res) => setPolicy(res.data))
      .catch(() => setPolicy(null));
  }, []);

  const submit = async () => {
    setError('');
    setSuccess('');
    try {
      await apiClient.post('/auth/change-password', {
        oldPassword: mustChangePassword ? undefined : current,
        newPassword: next,
      });
      setMustChangePassword(false);
      setSuccess('Password updated.');
      navigate('/');
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.response?.data?.code || 'Password change failed.';
      setError(String(msg));
    }
  };

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-xl font-semibold">Change Password</h1>
      {mustChangePassword && <div className="text-sm text-amber-700">Password change required before continuing.</div>}
      {policy && (
        <div className="text-sm text-slate-600">
          <div>Min length: {policy.minLength}</div>
          <div>{getPolicyHint(policy.regex)}</div>
          <div>Cannot reuse last {policy.historyCount} passwords.</div>
          {policy.expireDays > 0 && <div>Password expires every {policy.expireDays} days.</div>}
        </div>
      )}
      {!mustChangePassword && (
        <input type="password" className="border rounded p-2 w-full" placeholder="Current" value={current} onChange={(e) => setCurrent(e.target.value)} />
      )}
      <input type="password" className="border rounded p-2 w-full" placeholder="New" value={next} onChange={(e) => setNext(e.target.value)} />
      <input type="password" className="border rounded p-2 w-full" placeholder="Confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      {error && <div className="text-sm text-red-600">{error}</div>}
      {success && <div className="text-sm text-green-700">{success}</div>}
      <button className="btn btn-primary" disabled={!valid} onClick={submit}>Update Password</button>
    </div>
  );
}
