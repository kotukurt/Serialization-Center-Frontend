import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mapApiError } from '../../api/errorMapper';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { useAuth } from '../../app/providers/AuthProvider';
import { ConfigLayout } from './ConfigLayout';
import { createPackagingLine, deletePackagingLine, listPackagingLinesConfig, updatePackagingLine } from './configApi';
import { PackagingLine } from './configTypes';
import { listLocations } from '../../api/production';

export function PackagingLinesPage() {
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { user } = useAuth();
  const canManage = user?.appRole === 'ADMIN';

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    lineCode: '',
    lineName: '',
    siteId: '',
    siteName: '',
    locationId: '',
  });
  const locationsQuery = useQuery({ queryKey: ['v2', 'locations', 'for-lines'], queryFn: () => listLocations() });
  const sites = (locationsQuery.data || []).filter((l) => l.isActive !== false && l.locationType === 'PACKAGING_SITE');

  const listQuery = useQuery({
    queryKey: ['config', 'packaging-lines'],
    queryFn: () => listPackagingLinesConfig({ includeInactive: true }),
  });

  const items = listQuery.data?.items || [];

  const createMut = useMutation({
    mutationFn: () => createPackagingLine({
      lineCode: form.lineCode.trim(),
      lineName: form.lineName.trim(),
      siteId: form.siteId.trim(),
      siteName: form.siteName.trim() || undefined,
      locationId: form.locationId || undefined,
    }),
    onSuccess: () => {
      notify('Packaging line created', 'success');
      resetForm();
      qc.invalidateQueries({ queryKey: ['config', 'packaging-lines'] });
      qc.invalidateQueries({ queryKey: ['packaging-lines'] });
      qc.invalidateQueries({ queryKey: ['ops', 'packaging-lines'] });
    },
    onError: (error) => notify(mapApiError(error), 'error'),
  });

  const updateMut = useMutation({
    mutationFn: (args: { id: string; payload: Partial<PackagingLine> }) => updatePackagingLine(args.id, args.payload),
    onSuccess: () => {
      notify('Packaging line updated', 'success');
      resetForm();
      qc.invalidateQueries({ queryKey: ['config', 'packaging-lines'] });
      qc.invalidateQueries({ queryKey: ['packaging-lines'] });
      qc.invalidateQueries({ queryKey: ['ops', 'packaging-lines'] });
    },
    onError: (error) => notify(mapApiError(error), 'error'),
  });

  const deactivateMut = useMutation({
    mutationFn: (id: string) => deletePackagingLine(id),
    onSuccess: () => {
      notify('Packaging line deactivated', 'success');
      qc.invalidateQueries({ queryKey: ['config', 'packaging-lines'] });
      qc.invalidateQueries({ queryKey: ['packaging-lines'] });
      qc.invalidateQueries({ queryKey: ['ops', 'packaging-lines'] });
    },
    onError: (error) => notify(mapApiError(error), 'error'),
  });

  const submitDisabled = useMemo(() => {
    return !canManage || !form.lineCode.trim() || !form.lineName.trim() || !form.siteId.trim();
  }, [canManage, form]);

  const resetForm = () => {
    setEditingId(null);
    setForm({ lineCode: '', lineName: '', siteId: '', siteName: '', locationId: '' });
  };

  const beginEdit = (item: PackagingLine) => {
    setEditingId(item.id);
    setForm({
      lineCode: item.lineCode,
      lineName: item.lineName,
      siteId: item.siteId,
      siteName: item.siteName || '',
      locationId: item.locationId || '',
    });
  };

  return (
    <ConfigLayout sourceNote={listQuery.isError ? `Backend API unavailable: ${mapApiError(listQuery.error)}` : 'Backend API'}>
      <div className="grid lg:grid-cols-[360px_1fr] gap-4">
        <div className="rounded border border-slate-200 bg-white p-3 space-y-3">
          <div className="font-semibold text-sm">{editingId ? 'Edit Packaging Line' : 'Add Packaging Line'}</div>
          {!canManage && <div className="text-xs text-amber-700">ADMIN role required for changes.</div>}
          <label className="text-xs text-slate-700 block">Line code
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.lineCode} onChange={(e) => setForm((prev) => ({ ...prev, lineCode: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-700 block">Line name
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.lineName} onChange={(e) => setForm((prev) => ({ ...prev, lineName: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-700 block">Site ID
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.siteId} onChange={(e) => setForm((prev) => ({ ...prev, siteId: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-700 block">Site name
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.siteName} onChange={(e) => setForm((prev) => ({ ...prev, siteName: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-700 block">Packaging site (location)
            <select className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.locationId} onChange={(e) => setForm((prev) => ({ ...prev, locationId: e.target.value }))}>
              <option value="">Select packaging site</option>
              {sites.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.gln})</option>)}
            </select>
          </label>
          <div className="flex gap-2">
            <button
              className="btn btn-primary"
              disabled={submitDisabled || createMut.isPending || updateMut.isPending}
              onClick={() => {
                if (editingId) {
                  updateMut.mutate({
                    id: editingId,
                    payload: {
                      lineCode: form.lineCode.trim(),
                      lineName: form.lineName.trim(),
                      siteId: form.siteId.trim(),
                      siteName: form.siteName.trim() || null,
                      locationId: form.locationId || null,
                    },
                  });
                } else {
                  createMut.mutate();
                }
              }}
            >
              {editingId ? 'Update' : 'Create'}
            </button>
            <button className="btn btn-ghost" onClick={resetForm}>Clear</button>
          </div>
        </div>

        <div className="rounded border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left">Line Code</th>
                <th className="px-3 py-2 text-left">Line Name</th>
                <th className="px-3 py-2 text-left">Site</th>
                <th className="px-3 py-2 text-left">State</th>
                <th className="px-3 py-2 text-left">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-slate-200">
                  <td className="px-3 py-2 font-medium">{item.lineCode}</td>
                  <td className="px-3 py-2">{item.lineName}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{item.siteId}{item.siteName ? ` | ${item.siteName}` : ''}</td>
                  <td className="px-3 py-2">{item.isActive ? 'ACTIVE' : 'INACTIVE'}</td>
                  <td className="px-3 py-2">
                    <div className="flex gap-2">
                      <button className="btn btn-ghost text-xs" disabled={!canManage} onClick={() => beginEdit(item)}>Edit</button>
                      <button className="btn btn-ghost text-xs" disabled={!canManage || !item.isActive || deactivateMut.isPending} onClick={() => deactivateMut.mutate(item.id)}>Deactivate</button>
                    </div>
                  </td>
                </tr>
              ))}
              {!items.length && !listQuery.isLoading && (
                <tr><td className="px-3 py-8 text-center text-slate-500" colSpan={5}>No packaging lines configured.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </ConfigLayout>
  );
}