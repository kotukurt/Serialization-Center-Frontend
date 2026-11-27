import { useEffect, useState } from 'react';
import { apiClient, postWithIdempotency } from '../../api/apiClient';
import { useAuth } from '../../app/providers/AuthProvider';
import { useESignModal } from '../../shared/esign/useESignModal';

interface AdminUser {
  id: string;
  username: string;
  fullName?: string | null;
  role: string;
  isActive: boolean;
  mustChangePassword?: boolean;
  lockoutUntil?: string | null;
}

const USER_ROLES = ['SYSTEM_OWNER', 'ADMIN', 'QA_MANAGER', 'PRODUCTION_SUPERVISOR', 'OPERATOR'];

export function AdminUsersPage({ title = 'User Management' }: { title?: string }) {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [status, setStatus] = useState('');
  const [createError, setCreateError] = useState('');
  const [newUser, setNewUser] = useState({ username: '', fullName: '', password: '', role: 'QA_MANAGER', isActive: true });
  const { openESign, modal } = useESignModal();

  const fetchUsers = () => {
    apiClient.get('/admin/users').then((res) => setUsers(res.data || [])).catch(() => setUsers([]));
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const createUser = async () => {
    setStatus('');
    setCreateError('');
    try {
      await apiClient.post('/admin/users', {
        username: newUser.username.trim(),
        // Printed name shown on every e-signature (21 CFR 11.50); signing is refused without it.
        fullName: newUser.fullName.trim(),
        password: newUser.password,
        role: newUser.role,
        isActive: newUser.isActive,
      });
      setNewUser({ username: '', fullName: '', password: '', role: 'QA_MANAGER', isActive: true });
      setStatus('User created.');
      fetchUsers();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.response?.data?.code || 'Create failed.';
      setCreateError(String(msg));
    }
  };

  const resetPassword = async (user: AdminUser) => {
    const signature = await openESign({ action: 'Reset Password', user: currentUser?.name, requireTempPassword: true });
    if (!signature) return;
    setStatus('');
    try {
      const correlationId = crypto.randomUUID();
      const res = await apiClient.patch(
        `/admin/users/${user.id}/reset-password`,
        {
          adminPassword: signature.password,
          temporaryPassword: signature.tempPassword,
          signatureMeaning: signature.meaning,
          reason: signature.reason,
        },
        { headers: { 'X-Correlation-Id': correlationId } }
      );
      const token = res?.data?.token ? 'reset token created' : 'reset issued';
      setStatus(`Password reset issued for ${user.username} (${token}). Correlation: ${correlationId}.`);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.response?.data?.code || 'Reset failed.';
      setStatus(String(msg));
    }
  };

  const unlockUser = async (user: AdminUser) => {
    setStatus('');
    try {
      await apiClient.patch(`/admin/users/${user.id}`, { unlockAccount: true });
      setStatus(`Account unlocked for ${user.username}.`);
      fetchUsers();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.response?.data?.code || 'Unlock failed.';
      setStatus(String(msg));
    }
  };

  const setUserActiveState = async (user: AdminUser, nextActive: boolean) => {
    setStatus('');
    try {
      const correlationId = crypto.randomUUID();
      const path = nextActive ? `/admin/users/${user.id}/activate` : `/admin/users/${user.id}/deactivate`;
      const result = await postWithIdempotency(path, {}, { 'X-Correlation-Id': correlationId });
      const message = result?.data?.message || `${user.username} ${nextActive ? 'reactivated' : 'deactivated'}.`;
      setStatus(`${message} Correlation: ${correlationId}.`);
      fetchUsers();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.response?.data?.code || `${nextActive ? 'Reactivate' : 'Deactivate'} failed.`;
      setStatus(String(msg));
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{title}</h1>
      {status && <div className="text-sm text-slate-700">{status}</div>}
      <div className="card space-y-3">
        <div className="text-sm text-slate-600">Create user</div>
        <div className="grid md:grid-cols-4 gap-2">
          <input
            className="border rounded p-2"
            placeholder="Username"
            value={newUser.username}
            onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
          />
          <input
            className="border rounded p-2"
            placeholder="Full name (printed on e-signatures)"
            value={newUser.fullName}
            onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
          />
          <input
            className="border rounded p-2"
            placeholder="Temporary password"
            type="password"
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
          />
          <select
            className="border rounded p-2"
            value={newUser.role}
            onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
          >
            {USER_ROLES.map((role) => (
              <option key={role} value={role}>{role}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={newUser.isActive}
              onChange={(e) => setNewUser({ ...newUser, isActive: e.target.checked })}
            />
            Active
          </label>
        </div>
        <button
          className="btn btn-primary"
          disabled={!newUser.username.trim() || !newUser.fullName.trim() || !newUser.password || !newUser.role}
          onClick={createUser}
        >
          Create User
        </button>
        {createError && <div className="text-red-600 text-sm">{createError}</div>}
      </div>
      <div className="card space-y-3">
        <div className="text-sm text-slate-600">Users</div>
        <div className="space-y-2">
          {users.map((u) => (
            <div key={u.id} className="flex items-center justify-between border rounded p-2">
              <div>
                <div className="font-medium">{u.username}{u.fullName ? <span className="ml-2 font-normal text-slate-600">{u.fullName}</span> : <span className="ml-2 text-xs text-amber-700">no full name: cannot sign</span>}</div>
                <div className="text-xs text-slate-500">
                  {u.role} · {u.isActive ? 'active' : 'inactive'}
                  {u.lockoutUntil && new Date(u.lockoutUntil).getTime() > Date.now() ? ' · locked' : ''}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  className="btn btn-outline"
                  disabled={!(u.lockoutUntil && new Date(u.lockoutUntil).getTime() > Date.now())}
                  onClick={() => unlockUser(u)}
                >
                  Unlock
                </button>
                <button className="btn btn-outline" onClick={() => resetPassword(u)}>Reset Password</button>
                <button className="btn btn-outline" onClick={() => setUserActiveState(u, !u.isActive)}>
                  {u.isActive ? 'Deactivate' : 'Reactivate'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      {modal}
    </div>
  );
}
