import { Link } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';

export function ConfigurationPage() {
  const { user } = useAuth();
  const isAdmin = user?.appRole === 'ADMIN';

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Configuration</h1>
      <div className="card space-y-2 text-sm text-slate-700">
        <p>Select a configuration domain:</p>
        <ul className="list-disc pl-5 space-y-1">
          <li><Link className="underline" to="/config/printers">Printers & Devices</Link></li>
          <li><Link className="underline" to="/config/label-mappings">Label Mappings</Link></li>
          {isAdmin && <li><Link className="underline" to="/config/packaging-lines">Packaging Lines</Link></li>}
        </ul>
      </div>
    </div>
  );
}
