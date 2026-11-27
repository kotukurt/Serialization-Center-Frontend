import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mapApiError } from '../../api/errorMapper';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { useAuth } from '../../app/providers/AuthProvider';
import { ConfigLayout } from './ConfigLayout';
import { createPrinterDevice, deletePrinterDevice, listPackagingLinesConfig, listPrintersDevices, testPrinterDevice, updatePrinterDevice } from './configApi';
import { DeviceType, PackagingLine, PrinterDevice } from './configTypes';
import { apiClient } from '../../api/apiClient';

/** The labeling service sends ZPL over raw TCP and reads { protocol: 'RAW_TCP', host, port } (printer-transport.ts). */
const zplTarget = (f: { host: string; port: string }): Record<string, string> => (f.host.trim() ? { protocol: 'RAW_TCP', host: f.host.trim(), port: f.port || '9100' } : {});

export function PrintersPage() {
  const qc = useQueryClient();
  // Line-device key (printer + camera station). Issued once, shown once, audited (DEVICE_KEY_ISSUED); revoking needs a reason.
  const [issued, setIssued] = useState<{ deviceId: string; key: string } | null>(null);
  const [revoking, setRevoking] = useState<{ id: string; reason: string } | null>(null);
  const issueKey = useMutation({
    mutationFn: async (id: string) => (await apiClient.post(`/labeling/devices/${id}/key`, {})).data as { deviceId: string; key: string },
    onSuccess: (r) => setIssued({ deviceId: r.deviceId, key: r.key }),
    onError: (e) => notify(mapApiError(e), 'error'),
  });
  const revokeKey = useMutation({
    mutationFn: async (a: { id: string; reason: string }) => (await apiClient.post(`/labeling/devices/${a.id}/key/revoke`, { reason: a.reason })).data,
    onSuccess: () => { setRevoking(null); notify('Device key revoked', 'success'); },
    onError: (e) => notify(mapApiError(e), 'error'),
  });
  const { notify } = useNotifications();
  const { user } = useAuth();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    locationLine: '',
    type: 'PRINTER' as DeviceType,
    status: 'ACTIVE',
    endpoint: '',
    queue: '',
    printerId: '',
    host: '',
    port: '9100',
  });

  const canManage = user?.appRole === 'ADMIN';

  const listQuery = useQuery({
    queryKey: ['config', 'printers'],
    queryFn: () => listPrintersDevices(),
  });

  const packagingLinesQuery = useQuery({
    queryKey: ['config', 'packaging-lines'],
    queryFn: () => listPackagingLinesConfig(),
  });

  const items = listQuery.data?.items || [];

  const createMut = useMutation({
    mutationFn: () =>
      createPrinterDevice({
        name: form.name.trim(),
        locationLine: form.locationLine.trim(),
        type: form.type,
        status: form.status as any,
        connectionConfig: {
          ...zplTarget(form),
          endpoint: form.endpoint.trim(),
          queue: form.queue.trim(),
          printerId: form.printerId.trim(),
        },
      }),
    onSuccess: () => {
      notify('Device created', 'success');
      resetForm();
      qc.invalidateQueries({ queryKey: ['config', 'printers'] });
    },
    onError: (error) => notify(mapApiError(error), 'error'),
  });

  const updateMut = useMutation({
    mutationFn: (args: { id: string; payload: Partial<PrinterDevice> }) => updatePrinterDevice(args.id, args.payload),
    onSuccess: () => {
      notify('Device updated', 'success');
      qc.invalidateQueries({ queryKey: ['config', 'printers'] });
    },
    onError: (error) => notify(mapApiError(error), 'error'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deletePrinterDevice(id),
    onSuccess: () => {
      notify('Device deleted', 'success');
      qc.invalidateQueries({ queryKey: ['config', 'printers'] });
    },
    onError: (error) => notify(mapApiError(error), 'error'),
  });

  const testMut = useMutation({
    mutationFn: (id: string) => testPrinterDevice(id),
    onSuccess: (result) => {
      if (result.ok) {
        notify(`Connection OK (status ${result.status || 200})`, 'success');
      } else {
        notify(result.message || `Connection failed (status ${result.status || 'unknown'})`, 'error');
      }
    },
    onError: (error) => notify(mapApiError(error), 'error'),
  });

  const submitDisabled = useMemo(() => {
    return !canManage || !form.name.trim() || !form.locationLine.trim();
  }, [canManage, form.locationLine, form.name]);

  const beginEdit = (item: PrinterDevice) => {
    setEditingId(item.id);
    setForm({
      name: item.name,
      locationLine: item.locationLine,
      type: item.type,
      status: item.status || 'ACTIVE',
      endpoint: item.connectionConfig.endpoint || '',
      queue: item.connectionConfig.queue || '',
      printerId: item.connectionConfig.printerId || '',
      host: item.connectionConfig.host || '',
      port: String(item.connectionConfig.port || '9100'),
    });
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({ name: '', locationLine: '', type: 'PRINTER', status: 'ACTIVE', endpoint: '', queue: '', printerId: '', host: '', port: '9100' });
  };

  return (
    <ConfigLayout sourceNote={listQuery.isError ? `Backend API unavailable: ${mapApiError(listQuery.error)}` : 'Backend API'}>
      <div className="grid lg:grid-cols-[360px_1fr] gap-4">
        <div className="rounded border border-slate-200 bg-white p-3 space-y-3">
          <div className="font-semibold text-sm">{editingId ? 'Edit Device' : 'Add Device'}</div>
          {!canManage && <div className="text-xs text-amber-700">ADMIN role required for changes.</div>}
          <label className="text-xs text-slate-700 block">Name
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-700 block">Location / Line
            <select className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.locationLine} onChange={(e) => setForm((p) => ({ ...p, locationLine: e.target.value }))}>
              <option value="">Select packaging line</option>
              {(packagingLinesQuery.data?.items || []).map((line: PackagingLine) => (
                <option key={line.id} value={line.lineCode}>{line.lineCode} | {line.lineName}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-700 block">Type
            <select className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value as DeviceType }))}>
              <option value="PRINTER">PRINTER</option>
              <option value="L2">L2</option>
              <option value="DOWNLOAD">DOWNLOAD</option>
            </select>
          </label>
          <label className="text-xs text-slate-700 block">Status
            <select className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}>
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
              <option value="DEGRADED">DEGRADED</option>
            </select>
          </label>
          <label className="text-xs text-slate-700 block">ZPL printer host (raw TCP)
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.host} onChange={(e) => setForm((p) => ({ ...p, host: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-700 block">ZPL printer port
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" inputMode="numeric" value={form.port} onChange={(e) => setForm((p) => ({ ...p, port: e.target.value.replace(/[^0-9]/g, '') }))} />
          </label>
          <label className="text-xs text-slate-700 block">Connection endpoint (opaque)
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.endpoint} onChange={(e) => setForm((p) => ({ ...p, endpoint: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-700 block">Queue/key (opaque)
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.queue} onChange={(e) => setForm((p) => ({ ...p, queue: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-700 block">PrinterId (PrintNode)
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.printerId} onChange={(e) => setForm((p) => ({ ...p, printerId: e.target.value }))} />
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
                      name: form.name.trim(),
                      locationLine: form.locationLine.trim(),
                      type: form.type,
                      status: form.status as any,
                      connectionConfig: { ...zplTarget(form), endpoint: form.endpoint.trim(), queue: form.queue.trim(), printerId: form.printerId.trim() },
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
                <th className="px-3 py-2 text-left">Name</th>
                <th className="px-3 py-2 text-left">Line</th>
                <th className="px-3 py-2 text-left">Type</th>
                <th className="px-3 py-2 text-left">Status</th>
                <th className="px-3 py-2 text-left">Connection</th>
                <th className="px-3 py-2 text-left">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-slate-200">
                  <td className="px-3 py-2">{item.name}</td>
                  <td className="px-3 py-2">{item.locationLine}</td>
                  <td className="px-3 py-2">{item.type}</td>
                  <td className="px-3 py-2">{item.status || '-'}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{Object.keys(item.connectionConfig || {}).join(', ') || '-'}</td>
                  <td className="px-3 py-2">
                    <div className="flex gap-2">
                      <button className="btn btn-ghost text-xs" disabled={!canManage || testMut.isPending} onClick={() => testMut.mutate(item.id)}>Test</button>
                      <button className="btn btn-ghost text-xs" disabled={!canManage} onClick={() => beginEdit(item)}>Edit</button>
                      <button className="btn btn-ghost text-xs" disabled={!canManage || deleteMut.isPending} onClick={() => deleteMut.mutate(item.id)}>Delete</button>
                      {item.type === 'PRINTER' && <button className="btn btn-ghost text-xs" disabled={!canManage || issueKey.isPending} onClick={() => issueKey.mutate(item.id)}>Issue device key</button>}
                      {item.type === 'PRINTER' && <button className="btn btn-ghost text-xs" disabled={!canManage} onClick={() => setRevoking({ id: item.id, reason: '' })}>Revoke key…</button>}
                    </div>
                    {issued?.deviceId === item.id && (
                      <div className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs" role="status">
                        Device key (shown once; store it in the line device configuration):
                        <div className="mt-1 font-mono break-all select-all" aria-label="Issued device key">{issued.key}</div>
                        <button className="btn btn-ghost text-xs mt-1" onClick={() => setIssued(null)}>Done</button>
                      </div>
                    )}
                    {revoking?.id === item.id && (
                      <div className="mt-2 flex gap-2">
                        <input aria-label="Revoke reason" className="rounded border border-slate-300 px-2 py-1 text-xs" placeholder="Reason (required)" value={revoking.reason} onChange={(e) => setRevoking({ ...revoking, reason: e.target.value })} />
                        <button className="btn btn-ghost text-xs text-red-600" disabled={!revoking.reason.trim() || revokeKey.isPending} onClick={() => revokeKey.mutate({ id: item.id, reason: revoking.reason.trim() })}>Revoke</button>
                        <button className="btn btn-ghost text-xs" onClick={() => setRevoking(null)}>Cancel</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {!items.length && !listQuery.isLoading && (
                <tr><td className="px-3 py-8 text-center text-slate-500" colSpan={6}>No devices configured.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </ConfigLayout>
  );
}
