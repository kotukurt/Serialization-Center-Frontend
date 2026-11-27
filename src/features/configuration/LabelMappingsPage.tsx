import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mapApiError } from '../../api/errorMapper';
import { useExecutionContext } from '../../app/providers/TenantProvider';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ConfigLayout } from './ConfigLayout';
import { createLabelMapping, deleteLabelMapping, listCompanies, listLabelMappings, listPackagingLinesConfig, listPrintersDevices, updateLabelMapping } from './configApi';
import { LabelMapping, MappingField, PackagingLevel, PackagingLine, PayloadType, TemplateFormat } from './configTypes';

const ALL_FIELDS: MappingField[] = ['GTIN', 'Serial', 'Lot', 'Expiry', 'SSCC', 'GS1'];

export function LabelMappingsPage() {
  const qc = useQueryClient();
  const { tenantId } = useExecutionContext();
  const { notify } = useNotifications();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [filters, setFilters] = useState({
    companyId: '',
    packagingLevel: '',
    templateFormat: '',
    lineId: '',
    productId: '',
    printerId: '',
  });
  const [form, setForm] = useState({
    companyId: '',
    templateId: 'DEMO_LABEL',
    templateFormat: 'NICELABEL' as TemplateFormat,
    templateBody: '',
    packagingLevel: 'UNIT' as PackagingLevel,
    outputPayloadType: 'CSV' as PayloadType,
    tenant: tenantId,
    productId: '',
    lineId: '',
    printerId: '',
    fieldPreview: ['GTIN', 'Serial', 'Lot', 'Expiry'] as MappingField[],
  });

  const listQuery = useQuery({
    queryKey: ['config', 'label-mappings', filters],
    queryFn: () => listLabelMappings({
      companyId: filters.companyId || undefined,
      packagingLevel: filters.packagingLevel || undefined,
      templateFormat: filters.templateFormat || undefined,
      lineId: filters.lineId || undefined,
      productId: filters.productId || undefined,
      printerId: filters.printerId || undefined,
    }),
  });

  const companiesQuery = useQuery({
    queryKey: ['config', 'companies'],
    queryFn: () => listCompanies(),
  });

  const printersQuery = useQuery({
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
      createLabelMapping({
        companyId: form.companyId,
        templateId: form.templateId.trim(),
        templateFormat: form.templateFormat,
        templateBody: form.templateBody.trim() || undefined,
        packagingLevel: form.packagingLevel,
        outputPayloadType: form.outputPayloadType,
        fieldPreview: form.fieldPreview,
        tenant: form.tenant.trim(),
        productId: form.productId.trim() || undefined,
        lineId: form.lineId.trim() || undefined,
        printerId: form.printerId || undefined,
      }),
    onSuccess: () => {
      notify('Label mapping created', 'success');
      resetForm();
      qc.invalidateQueries({ queryKey: ['config', 'label-mappings'] });
    },
    onError: (error) => notify(mapApiError(error), 'error'),
  });

  const updateMut = useMutation({
    mutationFn: (args: { id: string; payload: Partial<LabelMapping> }) => updateLabelMapping(args.id, args.payload),
    onSuccess: () => {
      notify('Label mapping updated', 'success');
      qc.invalidateQueries({ queryKey: ['config', 'label-mappings'] });
    },
    onError: (error) => notify(mapApiError(error), 'error'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteLabelMapping(id),
    onSuccess: () => {
      notify('Label mapping deleted', 'success');
      qc.invalidateQueries({ queryKey: ['config', 'label-mappings'] });
    },
    onError: (error) => notify(mapApiError(error), 'error'),
  });

  const submitDisabled = useMemo(() => {
    if (!form.companyId || !form.templateId.trim() || !form.tenant.trim()) return true;
    if (form.templateFormat !== 'ZPL' && !form.fieldPreview.length) return true;
    if (form.templateFormat === 'ZPL' && !form.templateBody.trim()) return true;
    return false;
  }, [form]);

  const toggleField = (field: MappingField) => {
    setForm((prev) => ({
      ...prev,
      fieldPreview: prev.fieldPreview.includes(field)
        ? prev.fieldPreview.filter((item) => item !== field)
        : [...prev.fieldPreview, field],
    }));
  };

  const beginEdit = (item: LabelMapping) => {
    setEditingId(item.id);
    setForm({
      companyId: item.companyId,
      templateId: item.templateId,
      templateFormat: item.templateFormat,
      templateBody: item.templateBody || '',
      packagingLevel: item.packagingLevel,
      outputPayloadType: item.outputPayloadType,
      tenant: item.tenant,
      productId: item.productId || '',
      lineId: item.lineId || '',
      printerId: item.printerId || '',
      fieldPreview: item.fieldPreview,
    });
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({
      companyId: '',
      templateId: 'DEMO_LABEL',
      templateFormat: 'NICELABEL',
      templateBody: '',
      packagingLevel: 'UNIT',
      outputPayloadType: 'CSV',
      tenant: tenantId,
      productId: '',
      lineId: '',
      printerId: '',
      fieldPreview: ['GTIN', 'Serial', 'Lot', 'Expiry'],
    });
  };

  const companies = companiesQuery.data || [];
  const companyMap = useMemo(() => {
    const map = new Map<string, string>();
    companies.forEach((company) => map.set(company.id, company.companyName));
    return map;
  }, [companies]);

  const printers = printersQuery.data?.items || [];
  const printerMap = useMemo(() => {
    const map = new Map<string, string>();
    printers.forEach((printer) => map.set(printer.id, printer.name));
    return map;
  }, [printers]);

  const formatDate = (value?: string | null) => {
    if (!value) return '-';
    return value.replace('T', ' ').slice(0, 19);
  };

  return (
    <ConfigLayout sourceNote={listQuery.isError ? `Backend API unavailable: ${mapApiError(listQuery.error)}` : 'Backend API'}>
      <div className="grid lg:grid-cols-[380px_1fr] gap-4">
        <div className="rounded border border-slate-200 bg-white p-3 space-y-3">
          <div className="font-semibold text-sm">{editingId ? 'Edit Label Mapping' : 'Add Label Mapping'}</div>
          <label className="text-xs text-slate-700 block">Company
            <select
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
              value={form.companyId}
              onChange={(e) => setForm((p) => ({ ...p, companyId: e.target.value }))}
            >
              <option value="">Select company</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>{company.companyName}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-700 block">templateId (external)
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.templateId} onChange={(e) => setForm((p) => ({ ...p, templateId: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-700 block">Template format
            <select
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
              value={form.templateFormat}
              onChange={(e) => setForm((p) => ({ ...p, templateFormat: e.target.value as TemplateFormat }))}
            >
              <option value="ZPL">ZPL</option>
              <option value="NICELABEL">NiceLabel</option>
              <option value="BARTENDER">BarTender</option>
            </select>
          </label>
          {form.templateFormat === 'ZPL' && (
            <label className="text-xs text-slate-700 block">ZPL Template Body
              <textarea
                className="mt-1 w-full rounded border border-slate-300 px-2 py-2 min-h-[120px]"
                value={form.templateBody}
                onChange={(e) => setForm((p) => ({ ...p, templateBody: e.target.value }))}
                placeholder="Use placeholders like {{GTIN}}, {{SERIAL}}, {{SSCC}}, {{BATCH}}, {{EXPIRY}}, {{QTY}}, {{GS1}}"
              />
            </label>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-700 block">Packaging Level
              <select className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.packagingLevel} onChange={(e) => setForm((p) => ({ ...p, packagingLevel: e.target.value as PackagingLevel }))}>
                <option value="UNIT">UNIT</option>
                <option value="BUNDLE">BUNDLE</option>
                <option value="CASE">CASE</option>
                <option value="PARTIAL_CASE">PARTIAL_CASE</option>
                <option value="PALLET">PALLET</option>
              </select>
            </label>
            <label className="text-xs text-slate-700 block">Payload Type
              <select className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.outputPayloadType} onChange={(e) => setForm((p) => ({ ...p, outputPayloadType: e.target.value as PayloadType }))}>
                <option value="CSV">CSV</option>
                <option value="JSON">JSON</option>
                <option value="RAW_ZPL">RAW_ZPL</option>
              </select>
            </label>
          </div>
          <label className="text-xs text-slate-700 block">Tenant
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.tenant} onChange={(e) => setForm((p) => ({ ...p, tenant: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-700 block">Product (optional)
            <input className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.productId} onChange={(e) => setForm((p) => ({ ...p, productId: e.target.value }))} />
          </label>
          <label className="text-xs text-slate-700 block">Station / Line (optional)
            <select className="mt-1 w-full rounded border border-slate-300 px-2 py-2" value={form.lineId} onChange={(e) => setForm((p) => ({ ...p, lineId: e.target.value }))}>
              <option value="">All lines / no line scope</option>
              {(packagingLinesQuery.data?.items || []).map((line: PackagingLine) => (
                <option key={line.id} value={line.lineCode}>{line.lineCode} | {line.lineName}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-700 block">Printer (optional)
            <select
              className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
              value={form.printerId}
              onChange={(e) => setForm((p) => ({ ...p, printerId: e.target.value }))}
            >
              <option value="">Select printer</option>
              {printers.map((printer) => (
                <option key={printer.id} value={printer.id}>{printer.name}</option>
              ))}
            </select>
          </label>
          <div className="text-xs text-slate-700">
            Field mapping preview
            {form.templateFormat !== 'ZPL' && (
              <div className="mt-1 text-[11px] text-slate-500">
                NiceLabel/BarTender requires selecting the fields exported in CSV/JSON.
              </div>
            )}
            {form.templateFormat === 'ZPL' && (
              <div className="mt-1 text-[11px] text-slate-500">
                ZPL uses the template body; field preview is optional.
              </div>
            )}
            <div className="mt-1 flex flex-wrap gap-2">
              {ALL_FIELDS.map((field) => (
                <label key={field} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1">
                  <input type="checkbox" checked={form.fieldPreview.includes(field)} onChange={() => toggleField(field)} />
                  <span>{field}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              className="btn btn-primary"
              disabled={submitDisabled || createMut.isPending || updateMut.isPending}
              onClick={() => {
                if (editingId) {
                  updateMut.mutate({
                    id: editingId,
                    payload: {
                      companyId: form.companyId,
                      templateId: form.templateId.trim(),
                      templateFormat: form.templateFormat,
                      templateBody: form.templateBody.trim() || undefined,
                      packagingLevel: form.packagingLevel,
                      outputPayloadType: form.outputPayloadType,
                      tenant: form.tenant.trim(),
                      productId: form.productId.trim() || undefined,
                      lineId: form.lineId.trim() || undefined,
                      printerId: form.printerId || undefined,
                      fieldPreview: form.fieldPreview,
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
          <div className="border-b border-slate-200 bg-slate-50 px-3 py-2">
            <div className="grid md:grid-cols-3 gap-2 text-xs">
              <label className="block">Company
                <select
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                  value={filters.companyId}
                  onChange={(e) => setFilters((prev) => ({ ...prev, companyId: e.target.value }))}
                >
                  <option value="">All</option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>{company.companyName}</option>
                  ))}
                </select>
              </label>
              <label className="block">Packaging Level
                <select
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                  value={filters.packagingLevel}
                  onChange={(e) => setFilters((prev) => ({ ...prev, packagingLevel: e.target.value }))}
                >
                  <option value="">All</option>
                  <option value="UNIT">UNIT</option>
                  <option value="BUNDLE">BUNDLE</option>
                  <option value="CASE">CASE</option>
                  <option value="PARTIAL_CASE">PARTIAL_CASE</option>
                  <option value="PALLET">PALLET</option>
                </select>
              </label>
              <label className="block">Template Format
                <select
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                  value={filters.templateFormat}
                  onChange={(e) => setFilters((prev) => ({ ...prev, templateFormat: e.target.value }))}
                >
                  <option value="">All</option>
                  <option value="ZPL">ZPL</option>
                  <option value="NICELABEL">NiceLabel</option>
                  <option value="BARTENDER">BarTender</option>
                </select>
              </label>
              <label className="block">Line
                <select
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                  value={filters.lineId}
                  onChange={(e) => setFilters((prev) => ({ ...prev, lineId: e.target.value }))}
                >
                  <option value="">All</option>
                  {(packagingLinesQuery.data?.items || []).map((line: PackagingLine) => (
                    <option key={line.id} value={line.lineCode}>{line.lineCode} | {line.lineName}</option>
                  ))}
                </select>
              </label>
              <label className="block">Product ID
                <input
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                  value={filters.productId}
                  onChange={(e) => setFilters((prev) => ({ ...prev, productId: e.target.value }))}
                  placeholder="UUID"
                />
              </label>
              <label className="block">Printer
                <select
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                  value={filters.printerId}
                  onChange={(e) => setFilters((prev) => ({ ...prev, printerId: e.target.value }))}
                >
                  <option value="">All</option>
                  {printers.map((printer) => (
                    <option key={printer.id} value={printer.id}>{printer.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-2 flex justify-end">
              <button
                className="btn btn-ghost text-xs"
                onClick={() => setFilters({ companyId: '', packagingLevel: '', templateFormat: '', lineId: '', productId: '', printerId: '' })}
              >
                Clear filters
              </button>
            </div>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left">Template</th>
                <th className="px-3 py-2 text-left">Level</th>
                <th className="px-3 py-2 text-left">Format</th>
                <th className="px-3 py-2 text-left">Payload</th>
                <th className="px-3 py-2 text-left">Company</th>
                <th className="px-3 py-2 text-left">Scope</th>
                <th className="px-3 py-2 text-left">Printer</th>
                <th className="px-3 py-2 text-left">Fields</th>
                <th className="px-3 py-2 text-left">Updated</th>
                <th className="px-3 py-2 text-left">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-slate-200">
                  <td className="px-3 py-2">{item.templateId}</td>
                  <td className="px-3 py-2">{item.packagingLevel}</td>
                  <td className="px-3 py-2">{item.templateFormat}</td>
                  <td className="px-3 py-2">{item.outputPayloadType}</td>
                  <td className="px-3 py-2">{companyMap.get(item.companyId) || item.companyId}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">
                    {item.productId ? `product:${item.productId}` : ''}
                    {item.productId && item.lineId ? ' · ' : ''}
                    {item.lineId ? `line:${item.lineId}` : ''}
                    {(item.productId || item.lineId) && item.printerId ? ' · ' : ''}
                    {item.printerId ? `printer:${item.printerId}` : ''}
                    {!item.productId && !item.lineId ? 'global' : ''}
                  </td>
                  <td className="px-3 py-2 text-xs">{item.printerId ? (printerMap.get(item.printerId) || item.printerId) : '-'}</td>
                  <td className="px-3 py-2 text-xs">{item.fieldPreview.join(', ')}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{formatDate(item.updatedAt)}</td>
                  <td className="px-3 py-2">
                    <div className="flex gap-2">
                      <button className="btn btn-ghost text-xs" onClick={() => beginEdit(item)}>Edit</button>
                      <button className="btn btn-ghost text-xs" disabled={deleteMut.isPending} onClick={() => deleteMut.mutate(item.id)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
              {!items.length && !listQuery.isLoading && (
                <tr><td className="px-3 py-8 text-center text-slate-500" colSpan={10}>No label mappings configured.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </ConfigLayout>
  );
}
