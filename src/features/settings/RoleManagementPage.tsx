const roles = [
  { key: 'SystemOwner', label: 'System Owner', description: 'Full control, including audit and security configuration.' },
  { key: 'SystemAdmin', label: 'System Admin', description: 'Manage users, roles, and operational settings.' },
  { key: 'QA', label: 'QA Manager', description: 'Quality oversight and verification flows.' },
  { key: 'Operator', label: 'Operator', description: 'Daily execution of serialization operations.' },
];

export function RoleManagementPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Settings - Role Management</h1>
      <div className="text-sm text-slate-600">Roles are managed by Admin and System Owner only.</div>
      <div className="card space-y-3">
        {roles.map((role) => (
          <div key={role.key} className="border rounded p-3">
            <div className="font-semibold">{role.label}</div>
            <div className="text-xs text-slate-600">{role.description}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
