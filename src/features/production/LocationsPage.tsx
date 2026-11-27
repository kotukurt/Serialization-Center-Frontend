import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createLocation, listCompanyChoices, listLocations, setLocationActive, LOCATION_TYPES, type LocationCreate, type LocationType } from '../../api/production';
import { useNotifications } from '../../app/providers/NotificationProvider';
import { ErrorLine, Field, StatusBadge, cardCls, errorText, inputCls, useProductionRole, useReasonPrompt } from './productionUi';

const EMPTY = { companyId: '', name: '', locationType: 'PACKAGING_SITE' as LocationType, gln: '', sgln: '', street: '', city: '', stateProvince: '', postalCode: '', countryCode: 'US' };

/**
 * Physical sites (GLN / SGLN) — EPCIS readPoint / bizLocation, work-order site, ship-from.
 * The API checks the GLN check digit, tenant and company; the GLN is frozen once the site is in use;
 * sites are deactivated with a reason, never deleted.
 */
export function LocationsPage() {
  const qc = useQueryClient();
  const { notify } = useNotifications();
  const { has } = useProductionRole();
  const canManage = has('ADMIN', 'SYSTEM_OWNER');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const reasonPrompt = useReasonPrompt();

  const locations = useQuery({ queryKey: ['v2', 'locations', includeInactive], queryFn: () => listLocations({ includeInactive }) });
  const companies = useQuery({ queryKey: ['v2', 'company-choices'], queryFn: listCompanyChoices, enabled: canManage });

  const refresh = () => qc.invalidateQueries({ queryKey: ['v2', 'locations'] });
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const create = useMutation({
    mutationFn: () => {
      const payload: LocationCreate = { companyId: form.companyId, name: form.name.trim(), locationType: form.locationType, gln: form.gln.trim(), countryCode: form.countryCode.trim().toUpperCase() };
      for (const k of ['sgln', 'street', 'city', 'stateProvince', 'postalCode'] as const) if (form[k].trim()) payload[k] = form[k].trim();
      return createLocation(payload);
    },
    onSuccess: (l) => { notify(`Location ${l.name} created`, 'success'); setForm(EMPTY); setError(null); refresh(); },
    onError: (e) => setError(errorText(e)),
  });

  const toggle = useMutation({
    mutationFn: (a: { id: string; active: boolean; reason: string }) => setLocationActive(a.id, a.active, a.reason),
    onSuccess: (l) => { notify(`Location ${l.name} ${l.isActive ? 'reactivated' : 'deactivated'}`, 'success'); setError(null); refresh(); },
    onError: (e) => setError(errorText(e)),
  });

  const askToggle = async (id: string, name: string, active: boolean) => {
    const reason = await reasonPrompt.ask(`${active ? 'Reactivate' : 'Deactivate'} ${name}`);
    if (reason) toggle.mutate({ id, active, reason });
  };

  const valid = form.companyId && form.name.trim() && /^\d{13}$/.test(form.gln.trim()) && /^[A-Za-z]{2}$/.test(form.countryCode.trim());

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Locations (GLN)</h1>
        <p className="text-sm text-slate-600">Sites of your companies used as work-order site, EPCIS read point and ship-from.</p>
      </div>
      <ErrorLine error={error} />
      <div className="grid lg:grid-cols-[360px_1fr] gap-4">
        {canManage ? (
          <div className={`${cardCls} space-y-3`}>
            <div className="font-semibold text-sm">Add location</div>
            <Field label="Company">
              <select aria-label="Company" className={inputCls} value={form.companyId} onChange={set('companyId')}>
                <option value="">Select…</option>
                {(companies.data || []).filter((c) => c.isActive).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Name"><input aria-label="Name" className={inputCls} value={form.name} onChange={set('name')} /></Field>
            <Field label="Type">
              <select aria-label="Type" className={inputCls} value={form.locationType} onChange={set('locationType')}>
                {LOCATION_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="GLN (13 digits, check digit validated)"><input aria-label="GLN" className={inputCls} value={form.gln} onChange={set('gln')} maxLength={13} /></Field>
            <Field label="SGLN URN (optional)"><input aria-label="SGLN" className={inputCls} value={form.sgln} onChange={set('sgln')} placeholder="urn:epc:id:sgln:…" /></Field>
            <Field label="Street"><input className={inputCls} value={form.street} onChange={set('street')} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="City"><input aria-label="City" className={inputCls} value={form.city} onChange={set('city')} /></Field>
              <Field label="State / province"><input className={inputCls} value={form.stateProvince} onChange={set('stateProvince')} /></Field>
              <Field label="Postal code"><input className={inputCls} value={form.postalCode} onChange={set('postalCode')} /></Field>
              <Field label="Country (ISO 2)"><input aria-label="Country" className={inputCls} value={form.countryCode} onChange={set('countryCode')} maxLength={2} /></Field>
            </div>
            <button className="btn btn-primary" disabled={!valid || create.isPending} onClick={() => create.mutate()}>Create location</button>
          </div>
        ) : (
          <div className={`${cardCls} text-xs text-slate-600`}>Locations are maintained by an administrator.</div>
        )}
        <div className={`${cardCls} p-0 overflow-hidden`}>
          <div className="flex items-center justify-between px-3 py-2 border-b">
            <span className="text-sm font-semibold">Sites</span>
            <label className="text-xs flex items-center gap-1">
              <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} /> Show inactive
            </label>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left">Name</th><th className="px-3 py-2 text-left">Company</th><th className="px-3 py-2 text-left">Type</th>
                <th className="px-3 py-2 text-left">GLN</th><th className="px-3 py-2 text-left">Place</th><th className="px-3 py-2 text-left">State</th>
                {canManage && <th className="px-3 py-2 text-left">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {(locations.data || []).map((l) => (
                <tr key={l.id} className="border-t">
                  <td className="px-3 py-2 font-medium">{l.name}</td>
                  <td className="px-3 py-2">{l.companyName}</td>
                  <td className="px-3 py-2 text-xs">{l.locationType}</td>
                  <td className="px-3 py-2 font-mono text-xs">{l.gln}</td>
                  <td className="px-3 py-2 text-xs">{[l.city, l.stateProvince, l.countryCode].filter(Boolean).join(', ')}</td>
                  <td className="px-3 py-2"><StatusBadge status={l.isActive ? 'ACTIVE' : 'INACTIVE'} /></td>
                  {canManage && (
                    <td className="px-3 py-2">
                      <button className="btn btn-ghost text-xs" disabled={toggle.isPending} onClick={() => askToggle(l.id, l.name, !l.isActive)}>
                        {l.isActive ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {!locations.isLoading && !(locations.data || []).length && (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No locations.</td></tr>
              )}
            </tbody>
          </table>
          {locations.isError && <div className="p-3"><ErrorLine error={errorText(locations.error)} /></div>}
        </div>
      </div>
      {reasonPrompt.modal}
    </div>
  );
}
