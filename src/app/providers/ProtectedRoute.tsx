import { Navigate, Outlet } from 'react-router-dom';
import { useAuth, AppRole, Role } from './AuthProvider';
import { useRbac } from './RbacProvider';

export function ProtectedRoute({ roles, appRoles }: { roles?: Role[]; appRoles?: AppRole[] }) {
  const { user, mustChangePassword, restoring } = useAuth();
  const { can } = useRbac();
  // After a reload the session is restored from the refresh cookie; wait before deciding.
  if (!user && restoring) return <div className="p-6 text-sm text-slate-600" role="status">Restoring your session…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (mustChangePassword) return <Navigate to="/change-password" replace />;
  if (roles && roles.length > 0 && !can(user.role, roles)) return <Navigate to="/login" replace />;
  if (appRoles && appRoles.length > 0 && !appRoles.includes(user.appRole)) {
    return <Navigate to="/" replace />;
  }
  return <Outlet />;
}
