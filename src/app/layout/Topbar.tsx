import { useAuth } from '../providers/AuthProvider';
import { useTenant } from '../providers/TenantProvider';

export function Topbar() {
  const { user, logout } = useAuth();
  const { tenantId } = useTenant();
  return (
    <header className="col-span-2 lg:col-span-1 bg-white border-b h-14 flex items-center justify-between px-4">
      <div className="flex items-center space-x-3">
        <span className="font-semibold">Tenant: {tenantId}</span>
      </div>
      <div className="flex items-center space-x-3 text-sm">
        <span>{user?.name} ({user?.role})</span>
        <button className="btn btn-ghost" onClick={logout}>Logout</button>
      </div>
    </header>
  );
}
