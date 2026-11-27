import { useState } from 'react';
import { useAuth } from '../../app/providers/AuthProvider';

export function LoginPage() {
  const { login } = useAuth();
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100">
      <div className="bg-white p-6 rounded shadow w-full max-w-md space-y-4">
        <h1 className="text-xl font-semibold">Login</h1>
        <input className="w-full border rounded p-2" placeholder="User" value={user} onChange={(e) => { setUser(e.target.value); if (error) setError(''); }} />
        <input className="w-full border rounded p-2" placeholder="Password" type="password" value={password} onChange={(e) => { setPassword(e.target.value); if (error) setError(''); }} />
        {error && <div className="text-sm text-red-600">{error}</div>}
        <button
          className="btn btn-primary w-full"
          onClick={async () => {
            setError('');
            try {
              await login(user, password);
            } catch (err: any) {
              const msg = err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Login failed.';
              setError(String(msg));
            }
          }}
          disabled={!user || !password}
        >
          Login
        </button>
      </div>
    </div>
  );
}
