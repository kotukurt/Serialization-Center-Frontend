import { NavLink } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../../app/providers/AuthProvider';

export function ConfigLayout({ children, sourceNote }: { children: ReactNode; sourceNote?: string }) {
  const { user } = useAuth();
  const isAdmin = user?.appRole === 'ADMIN';

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Configuration</h1>
      <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        TODO Backend Contract: provide CRUD endpoints for printers/devices and label mappings.
        <div className="mt-1 text-xs">
          Required contracts: `GET/POST/PATCH/DELETE /settings/printers-devices`, `GET/POST/PATCH/DELETE /settings/label-mappings`.
        </div>
        {sourceNote && <div className="mt-1 text-xs">Data source: {sourceNote}</div>}
      </div>

      <div className="flex gap-2 text-sm">
        <NavLink to="/config/printers" className={({ isActive }) => `px-3 py-2 rounded border ${isActive ? 'bg-slate-200 border-slate-300 font-semibold' : 'bg-white border-slate-200'}`}>
          Printers & Devices
        </NavLink>
        <NavLink to="/config/label-mappings" className={({ isActive }) => `px-3 py-2 rounded border ${isActive ? 'bg-slate-200 border-slate-300 font-semibold' : 'bg-white border-slate-200'}`}>
          Label Mappings
        </NavLink>
        {isAdmin && (
          <NavLink to="/config/packaging-lines" className={({ isActive }) => `px-3 py-2 rounded border ${isActive ? 'bg-slate-200 border-slate-300 font-semibold' : 'bg-white border-slate-200'}`}>
            Packaging Lines
          </NavLink>
        )}
      </div>

      {children}
    </div>
  );
}
