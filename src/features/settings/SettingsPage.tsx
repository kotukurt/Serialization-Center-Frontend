import { Link } from 'react-router-dom';
const settingsItems = [
  {
    title: 'L4 External',
    description: 'Configure L4 endpoints and partner routing details.',
    to: '/settings/external-systems',
  },
  {
    title: 'Company',
    description: 'Manage MAH companies and trading partners.',
    to: '/settings/company-settings',
  },
  {
    title: 'Role Management',
    description: 'Review available roles and governance rules.',
    to: '/settings/role-management',
  },
  {
    title: 'User Management',
    description: 'Create users, reset passwords, and activate or deactivate access without deleting accounts.',
    to: '/settings/user-management',
  },
];

export function SettingsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Settings</h1>
        <p className="text-sm text-slate-600">System configuration hub.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {settingsItems.map((item) => (
          <div key={item.to} className="card space-y-3">
            <div>
              <div className="text-base font-semibold">{item.title}</div>
              <div className="text-sm text-slate-600">{item.description}</div>
            </div>
            <Link className="btn btn-primary w-fit" to={item.to}>
              Open
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
