import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  changePartnerAuthorization,
  createCompany,
  createTradingPartner,
  deleteCompany,
  deleteTradingPartner,
  listAuthorizationBases,
  listCompanies,
  listTradingPartners,
  reactivateCompany,
  reactivateTradingPartner,
  updateCompany,
  updateTradingPartner,
} from '../../api/client';
import {
  Company,
  CompanyCreate,
  CompanyUpdate,
  PartnerAuthorizationRequest,
  TradingPartner,
  TradingPartnerCreate,
  TradingPartnerType,
  TradingPartnerUpdate,
} from '../../api/types';
import { useAuth } from '../../app/providers/AuthProvider';
import { esignHeaders, useESignModal } from '../../shared/esign/useESignModal';

const PARTNER_TYPES: TradingPartnerType[] = ['WHOLESALER', 'DISTRIBUTOR', 'WAREHOUSE', 'PHARMACY', 'HOSPITAL', 'MANUFACTURER', 'REPACKAGER'];
// UI category -> DSCSA §581 partner type (mirrors the backend mapping, used to filter bases only)
const PARTNER_TYPE_V2: Record<string, string> = {
  WHOLESALER: 'WHOLESALE_DISTRIBUTOR', DISTRIBUTOR: 'WHOLESALE_DISTRIBUTOR', WAREHOUSE: 'THIRD_PARTY_LOGISTICS',
  PHARMACY: 'DISPENSER', HOSPITAL: 'DISPENSER', MANUFACTURER: 'MANUFACTURER', REPACKAGER: 'REPACKAGER',
};
const EU = new Set(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'XI']);
const US = new Set(['US', 'PR', 'GU', 'VI', 'AS', 'MP']);
const jurisdictionOf = (cc?: string | null) => (cc && US.has(cc) ? 'US' : cc && EU.has(cc) ? 'EU' : cc === 'TR' ? 'TR' : 'OTHER');
const VERIFICATION_SOURCES = ['FDA_DRUG_ESTABLISHMENTS', 'FDA_WDD_3PL_DATABASE', 'STATE_BOARD_LOOKUP', 'NABP', 'EUDRAGMDP', 'NATIONAL_AUTHORITY_REGISTER', 'TITCK', 'ITS', 'OTHER_PRIMARY_SOURCE'];

const emptyCompany: CompanyCreate = { companyName: '', companyPrefix: '', corporateGln: '', companyGln: '', countryCode: '', address: '' };
const emptyPartner: TradingPartnerCreate = { companyName: '', companyPrefix: '', corporateGln: '', companyGln: '', type: 'DISTRIBUTOR', countryCode: '', stateProvince: '', address: '' };

const isValidGln = (value: string | undefined) => /^[0-9]{13}$/.test(String(value || '').trim());
const isValidPrefix = (value: string | undefined) => /^[0-9]{6,12}$/.test(String(value || '').trim());
const isValidCountry = (value: string | undefined) => /^[A-Z]{2}$/.test(String(value || '').trim());
const formatUpdated = (value?: string | null) => (value ? value.slice(0, 16) : '—');
const blankToUndefined = <T extends Record<string, unknown>>(o: T): T =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' && !v.trim() ? undefined : v])) as T;

function errorMessage(error: unknown, fallback: string) {
  const data = (error as { response?: { data?: { message?: unknown; code?: string } } })?.response?.data;
  const msg = Array.isArray(data?.message) ? data?.message.join('; ') : (data?.message as string | undefined);
  return [data?.code, msg].filter(Boolean).join(': ') || fallback;
}

function authBadge(p: TradingPartner) {
  const a = p.authorization;
  if (!a) return <span className="text-slate-500">—</span>;
  const color = a.status === 'AUTHORIZED' ? (a.reviewOverdue ? 'text-amber-700' : 'text-green-700') : a.status === 'PENDING' ? 'text-slate-600' : 'text-red-700';
  return (
    <span className={color} title={a.statusReason || ''}>
      {a.status}{a.status === 'AUTHORIZED' && a.reviewOverdue ? ' (review overdue)' : ''}
      {a.status === 'AUTHORIZED' && a.nextReviewDueOn ? <span className="block text-xs text-slate-500">review by {String(a.nextReviewDueOn).slice(0, 10)}</span> : null}
    </span>
  );
}

type Deactivation = { kind: 'company' | 'partner'; id: string; name: string; reactivate: boolean };

export function AdminCompaniesPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { openESign, modal } = useESignModal();
  const [companyForm, setCompanyForm] = useState<CompanyCreate>(emptyCompany);
  const [partnerForm, setPartnerForm] = useState<TradingPartnerCreate>(emptyPartner);
  const [editCompanyId, setEditCompanyId] = useState<string | null>(null);
  const [editCompanyForm, setEditCompanyForm] = useState<CompanyUpdate>({});
  const [editPartnerId, setEditPartnerId] = useState<string | null>(null);
  const [editPartnerForm, setEditPartnerForm] = useState<TradingPartnerUpdate>({});
  const [createCompanyError, setCreateCompanyError] = useState<string | null>(null);
  const [createPartnerError, setCreatePartnerError] = useState<string | null>(null);
  const [deactivation, setDeactivation] = useState<Deactivation | null>(null);
  const [deactivationReason, setDeactivationReason] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [authPartner, setAuthPartner] = useState<TradingPartner | null>(null);
  const [authForm, setAuthForm] = useState<PartnerAuthorizationRequest>({ action: 'AUTHORIZE' });
  const [authError, setAuthError] = useState<string | null>(null);

  const canAdmin = user?.role === 'SystemAdmin' || user?.role === 'SystemOwner';
  const canCreate = canAdmin;
  // Partner authorization is a quality-unit decision (DSCSA §582 / EU GDP §5).
  const canAuthorize = user?.role === 'QA';
  const canViewCompanies = user?.role === 'SystemAdmin' || user?.role === 'SystemOwner' || user?.role === 'QA' || user?.role === 'Operator';
  const canViewPartners = user?.role === 'SystemAdmin' || user?.role === 'SystemOwner' || user?.role === 'QA';

  const companyQuery = useQuery({ queryKey: ['companies'], queryFn: () => listCompanies(), enabled: canViewCompanies });
  const partnerQuery = useQuery({ queryKey: ['trading-partners'], queryFn: () => listTradingPartners(), enabled: canViewPartners });
  const basesQuery = useQuery({ queryKey: ['authorization-bases'], queryFn: () => listAuthorizationBases(), enabled: canViewPartners });

  const createCompanyMut = useMutation({
    mutationFn: () => createCompany(blankToUndefined({ ...companyForm, countryCode: companyForm.countryCode.trim().toUpperCase() })),
    onSuccess: () => { setCompanyForm(emptyCompany); setCreateCompanyError(null); qc.invalidateQueries({ queryKey: ['companies'] }); },
    onError: (error) => setCreateCompanyError(errorMessage(error, 'Create failed')),
  });

  const updateCompanyMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: CompanyUpdate }) => updateCompany(id, blankToUndefined(payload)),
    onSuccess: () => { setEditCompanyId(null); setEditCompanyForm({}); qc.invalidateQueries({ queryKey: ['companies'] }); },
    onError: (error) => setStatusError(errorMessage(error, 'Update failed')),
  });

  const createPartnerMut = useMutation({
    mutationFn: () => createTradingPartner(blankToUndefined({ ...partnerForm, countryCode: partnerForm.countryCode.trim().toUpperCase() })),
    onSuccess: () => { setPartnerForm(emptyPartner); setCreatePartnerError(null); qc.invalidateQueries({ queryKey: ['trading-partners'] }); },
    onError: (error) => setCreatePartnerError(errorMessage(error, 'Create failed')),
  });

  const updatePartnerMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: TradingPartnerUpdate }) => updateTradingPartner(id, blankToUndefined(payload)),
    onSuccess: () => { setEditPartnerId(null); setEditPartnerForm({}); qc.invalidateQueries({ queryKey: ['trading-partners'] }); },
    onError: (error) => setStatusError(errorMessage(error, 'Update failed')),
  });

  const statusMut = useMutation({
    mutationFn: async ({ target, reason }: { target: Deactivation; reason: string }) => {
      if (target.kind === 'company') {
        return target.reactivate ? reactivateCompany(target.id, reason) : deleteCompany(target.id, reason);
      }
      return target.reactivate ? reactivateTradingPartner(target.id, reason) : deleteTradingPartner(target.id, reason);
    },
    onSuccess: (_data, vars) => {
      setDeactivation(null); setDeactivationReason(''); setStatusError(null);
      qc.invalidateQueries({ queryKey: [vars.target.kind === 'company' ? 'companies' : 'trading-partners'] });
    },
    onError: (error) => setStatusError(errorMessage(error, 'Status change failed')),
  });

  const authMut = useMutation({
    mutationFn: async ({ partner, payload }: { partner: TradingPartner; payload: PartnerAuthorizationRequest }) => {
      const correlationId = crypto.randomUUID();
      let headers: Record<string, string> = { 'X-Correlation-Id': correlationId };
      if (payload.action !== 'SUSPEND') {
        const sig = await openESign({
          action: payload.action === 'AUTHORIZE' ? `Authorize trading partner ${partner.name}` : `Revoke trading partner ${partner.name}`,
          user: user?.name, lockUser: true, correlationId,
          meanings: payload.action === 'AUTHORIZE' ? ['Verified'] : ['Approved'],
        });
        if (!sig) throw new Error('Signature cancelled');
        headers = { ...headers, ...esignHeaders(sig) };
      }
      return changePartnerAuthorization(partner.id, blankToUndefined(payload), headers);
    },
    onSuccess: () => { setAuthPartner(null); setAuthForm({ action: 'AUTHORIZE' }); setAuthError(null); qc.invalidateQueries({ queryKey: ['trading-partners'] }); },
    onError: (error) => setAuthError(errorMessage(error, (error as Error)?.message || 'Authorization failed')),
  });

  const basesForPartner = useMemo(() => {
    if (!authPartner) return [];
    const j = jurisdictionOf(authPartner.countryCode);
    const t = authPartner.partnerType || PARTNER_TYPE_V2[authPartner.type];
    return (basesQuery.data || []).filter((b) => b.jurisdiction === j && b.partnerType === t);
  }, [authPartner, basesQuery.data]);
  const selectedBasis = basesForPartner.find((b) => b.basis === authForm.authorizationBasis);

  const companyCreateValid = Boolean(companyForm.companyName.trim() && isValidPrefix(companyForm.companyPrefix)
    && isValidGln(companyForm.corporateGln) && isValidGln(companyForm.companyGln) && isValidCountry(companyForm.countryCode.toUpperCase()));
  const partnerCreateValid = Boolean(partnerForm.companyName.trim() && (!partnerForm.companyPrefix || isValidPrefix(partnerForm.companyPrefix))
    && isValidGln(partnerForm.corporateGln) && isValidGln(partnerForm.companyGln) && isValidCountry(partnerForm.countryCode.toUpperCase()));
  const authValid = authForm.action !== 'AUTHORIZE'
    ? Boolean(authForm.reason?.trim())
    : Boolean(authForm.authorizationBasis && authForm.licenseNumber?.trim() && authForm.licenseIssuingAuthority?.trim()
      && authForm.verificationSource && authForm.nextReviewDueOn && (!selectedBasis?.registryRequirement || authForm.registryVerified));

  return (
    <div className="space-y-6">
      {modal}
      <h1 className="text-xl font-semibold">Company Settings</h1>

      <div className="card space-y-3 text-sm">
        <div className="font-semibold">Create Company</div>
        <div className="grid gap-2 md:grid-cols-6">
          <input className="border rounded p-2" placeholder="Company Name" value={companyForm.companyName} onChange={(e) => setCompanyForm({ ...companyForm, companyName: e.target.value })} />
          <input className="border rounded p-2" placeholder="GS1 Company Prefix (6–12 digits)" value={companyForm.companyPrefix} onChange={(e) => setCompanyForm({ ...companyForm, companyPrefix: e.target.value })} />
          <input className="border rounded p-2" placeholder="Corporate GLN (13)" value={companyForm.corporateGln} onChange={(e) => setCompanyForm({ ...companyForm, corporateGln: e.target.value })} />
          <input className="border rounded p-2" placeholder="Company GLN (13)" value={companyForm.companyGln} onChange={(e) => setCompanyForm({ ...companyForm, companyGln: e.target.value })} />
          <input className="border rounded p-2" placeholder="Country (ISO, e.g. US)" maxLength={2} value={companyForm.countryCode} onChange={(e) => setCompanyForm({ ...companyForm, countryCode: e.target.value.toUpperCase() })} />
          <input className="border rounded p-2" placeholder="Address" value={companyForm.address || ''} onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })} />
        </div>
        <button className="btn btn-primary" disabled={!canCreate || !companyCreateValid || createCompanyMut.isPending} onClick={() => { setCreateCompanyError(null); createCompanyMut.mutate(); }}>
          Create Company
        </button>
        {!canCreate && <div className="text-xs text-slate-500">Create requires System Admin or System Owner.</div>}
        {companyForm.companyPrefix && !isValidPrefix(companyForm.companyPrefix) && <div className="text-xs text-slate-500">GS1 company prefix must be 6–12 digits.</div>}
        {!isValidGln(companyForm.corporateGln) && companyForm.corporateGln && <div className="text-xs text-slate-500">Corporate GLN must be exactly 13 digits.</div>}
        {!isValidGln(companyForm.companyGln) && companyForm.companyGln && <div className="text-xs text-slate-500">Company GLN must be exactly 13 digits.</div>}
        {createCompanyError && <div className="text-red-600">{createCompanyError}</div>}
      </div>

      <div className="card text-sm">
        <div className="flex items-center justify-between mb-2">
          <div className="font-semibold">Companies</div>
          {companyQuery.isLoading && <span className="text-xs text-slate-500">Loading…</span>}
          {companyQuery.error && <span className="text-xs text-red-600">Error loading companies</span>}
        </div>
        {!canViewCompanies && <div className="text-xs text-slate-500">Access requires System Admin, System Owner, QA, or Operator.</div>}
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="text-left">Company Name</th>
              <th className="text-left">Company Prefix</th>
              <th className="text-left">Corporate GLN</th>
              <th className="text-left">Company GLN</th>
              <th className="text-left">Country</th>
              <th className="text-left">Address</th>
              <th className="text-center">Status</th>
              <th className="text-center">Updated</th>
              <th className="text-center">Edit</th>
              <th className="text-center">Disable</th>
            </tr>
          </thead>
          <tbody>
            {companyQuery.data?.map((company: Company) => {
              const isEditing = editCompanyId === company.id;
              const companyPrefix = company.companyPrefix || '';
              const corporateGln = company.corporateGln || company.gln;
              const companyGln = company.companyGln || company.gln;
              const editValid = isValidGln(String(editCompanyForm.corporateGln ?? corporateGln)) && isValidGln(String(editCompanyForm.companyGln ?? companyGln));
              return (
                <tr key={company.id} className="border-t">
                  <td className="py-2">{isEditing ? <input className="border rounded p-2 w-full" value={editCompanyForm.companyName ?? company.companyName} onChange={(e) => setEditCompanyForm({ ...editCompanyForm, companyName: e.target.value })} /> : company.companyName}</td>
                  <td className="py-2">{isEditing ? <input className="border rounded p-2 w-full" value={editCompanyForm.companyPrefix ?? companyPrefix} onChange={(e) => setEditCompanyForm({ ...editCompanyForm, companyPrefix: e.target.value })} /> : (companyPrefix || '—')}</td>
                  <td className="py-2">{isEditing ? <input className="border rounded p-2 w-full" value={String(editCompanyForm.corporateGln ?? corporateGln)} onChange={(e) => setEditCompanyForm({ ...editCompanyForm, corporateGln: e.target.value })} /> : corporateGln}</td>
                  <td className="py-2">{isEditing ? <input className="border rounded p-2 w-full" value={String(editCompanyForm.companyGln ?? companyGln)} onChange={(e) => setEditCompanyForm({ ...editCompanyForm, companyGln: e.target.value })} /> : companyGln}</td>
                  <td className="py-2">{isEditing ? <input className="border rounded p-2 w-16" maxLength={2} value={editCompanyForm.countryCode ?? company.countryCode ?? ''} onChange={(e) => setEditCompanyForm({ ...editCompanyForm, countryCode: e.target.value.toUpperCase() })} /> : (company.countryCode || '—')}</td>
                  <td className="py-2">{isEditing ? <input className="border rounded p-2 w-full" value={editCompanyForm.address ?? company.address ?? ''} onChange={(e) => setEditCompanyForm({ ...editCompanyForm, address: e.target.value })} /> : (company.address || '—')}</td>
                  <td className="text-center" title={company.deactivationReason || ''}>{company.isActive ? 'Active' : 'Inactive'}</td>
                  <td className="text-center text-xs text-slate-500">{formatUpdated(company.updatedAt)}</td>
                  <td className="text-center">
                    {!isEditing && <button className="btn btn-ghost text-xs" disabled={!canAdmin || company.isActive === false} onClick={() => { setEditCompanyId(company.id); setEditCompanyForm({}); }}>Edit</button>}
                    {isEditing && <div className="flex justify-center gap-2"><button className="btn btn-primary text-xs" disabled={!canAdmin || !editValid || updateCompanyMut.isPending} onClick={() => updateCompanyMut.mutate({ id: company.id, payload: editCompanyForm })}>Save</button><button className="btn btn-ghost text-xs" onClick={() => { setEditCompanyId(null); setEditCompanyForm({}); }}>Cancel</button></div>}
                  </td>
                  <td className="text-center">
                    <button className="btn btn-ghost text-xs text-red-600" disabled={!canAdmin} onClick={() => { setStatusError(null); setDeactivationReason(''); setDeactivation({ kind: 'company', id: company.id, name: company.companyName, reactivate: company.isActive === false }); }}>
                      {company.isActive === false ? 'Reactivate' : 'Disable'}
                    </button>
                  </td>
                </tr>
              );
            })}
            {!companyQuery.isLoading && !companyQuery.data?.length && <tr><td colSpan={10} className="py-4 text-center text-slate-500">No companies</td></tr>}
          </tbody>
        </table>
      </div>

      {deactivation && (
        <div className="card space-y-2 text-sm border-red-200">
          <div className="font-semibold">{deactivation.reactivate ? 'Reactivate' : 'Disable'} {deactivation.kind === 'company' ? 'company' : 'trading partner'}: {deactivation.name}</div>
          <div className="text-xs text-slate-600">
            Records are never deleted (retention). {deactivation.kind === 'partner' && !deactivation.reactivate ? 'Disabling suspends the partner authorization; shipments are blocked.' : ''}
            {deactivation.kind === 'partner' && deactivation.reactivate ? 'A reactivated partner returns to PENDING and must be re-authorized by QA.' : ''}
          </div>
          <input className="border rounded p-2 w-full" placeholder="Reason (required)" value={deactivationReason} onChange={(e) => setDeactivationReason(e.target.value)} />
          <div className="flex gap-2">
            <button className="btn btn-primary text-xs" disabled={!deactivationReason.trim() || statusMut.isPending} onClick={() => statusMut.mutate({ target: deactivation, reason: deactivationReason.trim() })}>Confirm</button>
            <button className="btn btn-ghost text-xs" onClick={() => setDeactivation(null)}>Cancel</button>
          </div>
        </div>
      )}
      {statusError && <div className="text-red-600 text-sm">{statusError}</div>}

      <div className="card space-y-3 text-sm">
        <div className="font-semibold">Create Trading Partner</div>
        <div className="grid gap-2 md:grid-cols-4">
          <input className="border rounded p-2" placeholder="Company Name" value={partnerForm.companyName} onChange={(e) => setPartnerForm({ ...partnerForm, companyName: e.target.value })} />
          <input className="border rounded p-2" placeholder="GS1 Company Prefix (optional)" value={partnerForm.companyPrefix || ''} onChange={(e) => setPartnerForm({ ...partnerForm, companyPrefix: e.target.value })} />
          <input className="border rounded p-2" placeholder="Corporate GLN (13)" value={partnerForm.corporateGln} onChange={(e) => setPartnerForm({ ...partnerForm, corporateGln: e.target.value })} />
          <input className="border rounded p-2" placeholder="Ship-to GLN (13)" value={partnerForm.companyGln} onChange={(e) => setPartnerForm({ ...partnerForm, companyGln: e.target.value })} />
          <input className="border rounded p-2" placeholder="Country (ISO, e.g. US)" maxLength={2} value={partnerForm.countryCode} onChange={(e) => setPartnerForm({ ...partnerForm, countryCode: e.target.value.toUpperCase() })} />
          <input className="border rounded p-2" placeholder="State / province" value={partnerForm.stateProvince || ''} onChange={(e) => setPartnerForm({ ...partnerForm, stateProvince: e.target.value })} />
          <input className="border rounded p-2" placeholder="Address" value={partnerForm.address || ''} onChange={(e) => setPartnerForm({ ...partnerForm, address: e.target.value })} />
          <select aria-label="Partner type" className="border rounded p-2" value={partnerForm.type} onChange={(e) => setPartnerForm({ ...partnerForm, type: e.target.value as TradingPartnerType, ...(e.target.value === 'WAREHOUSE' ? {} : { designatedByCompanyId: undefined }) })}>
            {PARTNER_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
          {partnerForm.type === 'WAREHOUSE' && (
            <select aria-label="Designated by product owner" className="border rounded p-2" value={partnerForm.designatedByCompanyId || ''} onChange={(e) => setPartnerForm({ ...partnerForm, designatedByCompanyId: e.target.value || undefined })}>
              <option value="">Designated by product owner (3PL)…</option>
              {(companyQuery.data || []).filter((c: Company) => c.isActive !== false).map((c: Company) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
            </select>
          )}
        </div>
        <div className="text-xs text-slate-500">New partners start as PENDING. Shipments are only possible after QA authorization (DSCSA §582 / EU GDP).</div>
        <button className="btn btn-primary" disabled={!canCreate || !partnerCreateValid || createPartnerMut.isPending} onClick={() => { setCreatePartnerError(null); createPartnerMut.mutate(); }}>
          Create Trading Partner
        </button>
        {!canCreate && <div className="text-xs text-slate-500">Create requires System Admin or System Owner.</div>}
        {createPartnerError && <div className="text-red-600">{createPartnerError}</div>}
      </div>

      <div className="card text-sm">
        <div className="flex items-center justify-between mb-2">
          <div className="font-semibold">Trading Partners</div>
          {partnerQuery.isLoading && <span className="text-xs text-slate-500">Loading…</span>}
          {partnerQuery.error && <span className="text-xs text-red-600">Error loading partners</span>}
        </div>
        {!canViewPartners && <div className="text-xs text-slate-500">Trading partners are visible to System Admin, System Owner, and QA.</div>}
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="text-left">Company Name</th>
              <th className="text-left">Corporate GLN</th>
              <th className="text-left">Ship-to GLN</th>
              <th className="text-left">Country</th>
              <th className="text-left">Type</th>
              <th className="text-left">Authorization</th>
              <th className="text-center">Status</th>
              <th className="text-center">Updated</th>
              <th className="text-center">Actions</th>
            </tr>
          </thead>
          <tbody>
            {partnerQuery.data?.map((partner: TradingPartner) => {
              const isEditing = editPartnerId === partner.id;
              const companyName = partner.companyName || partner.name;
              const companyGln = partner.companyGln || partner.gln;
              const corporateGln = partner.corporateGln || partner.gln;
              const editValid = isValidGln(String(editPartnerForm.corporateGln ?? corporateGln)) && isValidGln(String(editPartnerForm.companyGln ?? companyGln));
              const status = partner.authorization?.status;
              return (
                <tr key={partner.id} className="border-t align-top">
                  <td className="py-2">{isEditing ? <input className="border rounded p-2 w-full" value={editPartnerForm.companyName ?? companyName} onChange={(e) => setEditPartnerForm({ ...editPartnerForm, companyName: e.target.value })} /> : companyName}</td>
                  <td className="py-2">{isEditing ? <input className="border rounded p-2 w-full" value={String(editPartnerForm.corporateGln ?? corporateGln)} onChange={(e) => setEditPartnerForm({ ...editPartnerForm, corporateGln: e.target.value })} /> : corporateGln}</td>
                  <td className="py-2">{isEditing ? <input className="border rounded p-2 w-full" value={String(editPartnerForm.companyGln ?? companyGln)} onChange={(e) => setEditPartnerForm({ ...editPartnerForm, companyGln: e.target.value })} /> : companyGln}</td>
                  <td className="py-2">{isEditing ? <input className="border rounded p-2 w-16" maxLength={2} value={editPartnerForm.countryCode ?? partner.countryCode ?? ''} onChange={(e) => setEditPartnerForm({ ...editPartnerForm, countryCode: e.target.value.toUpperCase() })} /> : (partner.countryCode || '—')}</td>
                  <td className="py-2">{isEditing ? <select className="border rounded p-2 w-full" value={editPartnerForm.type ?? partner.type} onChange={(e) => setEditPartnerForm({ ...editPartnerForm, type: e.target.value as TradingPartnerType })}>{PARTNER_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select> : partner.type}</td>
                  <td className="py-2">{authBadge(partner)}</td>
                  <td className="text-center" title={partner.deactivationReason || ''}>{partner.isActive === false ? 'Inactive' : 'Active'}</td>
                  <td className="text-center text-xs text-slate-500">{formatUpdated(partner.updatedAt)}</td>
                  <td className="text-center space-x-1 whitespace-nowrap">
                    {!isEditing && <button className="btn btn-ghost text-xs" disabled={!canAdmin || partner.isActive === false} onClick={() => { setEditPartnerId(partner.id); setEditPartnerForm({}); }}>Edit</button>}
                    {isEditing && <><button className="btn btn-primary text-xs" disabled={!canAdmin || !editValid || updatePartnerMut.isPending} onClick={() => updatePartnerMut.mutate({ id: partner.id, payload: editPartnerForm })}>Save</button><button className="btn btn-ghost text-xs" onClick={() => { setEditPartnerId(null); setEditPartnerForm({}); }}>Cancel</button></>}
                    {canAuthorize && partner.isActive !== false && status !== 'REVOKED' && (
                      <button className="btn btn-ghost text-xs" onClick={() => {
                        const a = partner.authorization;
                        setAuthError(null); setAuthPartner(partner);
                        setAuthForm({ action: 'AUTHORIZE', authorizationBasis: a?.basis || undefined, licenseNumber: a?.licenseNumber || '', licenseState: a?.licenseState || partner.stateProvince || '', licenseIssuingAuthority: a?.licenseIssuingAuthority || '', licenseExpiresOn: a?.licenseExpiresOn ? String(a.licenseExpiresOn).slice(0, 10) : '', verificationSource: a?.verificationSource || undefined, verificationReference: a?.verificationReference || '', registryVerified: false, nextReviewDueOn: '' });
                      }}>{status === 'AUTHORIZED' ? 'Re-verify / Suspend' : 'Authorize'}</button>
                    )}
                    <button className="btn btn-ghost text-xs text-red-600" disabled={!canAdmin} onClick={() => { setStatusError(null); setDeactivationReason(''); setDeactivation({ kind: 'partner', id: partner.id, name: companyName, reactivate: partner.isActive === false }); }}>
                      {partner.isActive === false ? 'Reactivate' : 'Disable'}
                    </button>
                  </td>
                </tr>
              );
            })}
            {!partnerQuery.isLoading && !partnerQuery.data?.length && <tr><td colSpan={9} className="py-4 text-center text-slate-500">No trading partners</td></tr>}
          </tbody>
        </table>
      </div>

      {authPartner && (
        <div className="card space-y-3 text-sm">
          <div className="font-semibold">Trading-partner authorization: {authPartner.name} ({authPartner.countryCode}, {authPartner.partnerType || authPartner.type})</div>
          <div className="flex gap-3">
            {(['AUTHORIZE', 'SUSPEND', 'REVOKE'] as const).map((action) => (
              <label key={action} className="flex items-center gap-1"><input type="radio" checked={authForm.action === action} onChange={() => setAuthForm({ ...authForm, action })} />{action}</label>
            ))}
          </div>
          {authForm.action === 'AUTHORIZE' ? (
            <div className="grid gap-2 md:grid-cols-3">
              <label className="block">Authorization basis
                <select className="mt-1 w-full border rounded p-2" value={authForm.authorizationBasis || ''} onChange={(e) => setAuthForm({ ...authForm, authorizationBasis: e.target.value || undefined })}>
                  <option value="">Select…</option>
                  {basesForPartner.map((b) => <option key={b.basis} value={b.basis}>{b.basis}</option>)}
                </select>
                {selectedBasis && <span className="text-xs text-slate-500">{selectedBasis.legalReference}</span>}
                {!basesForPartner.length && <span className="text-xs text-red-600">No accepted basis for this partner type in jurisdiction {jurisdictionOf(authPartner.countryCode)}.</span>}
              </label>
              <label className="block">Licence number<input className="mt-1 w-full border rounded p-2" value={authForm.licenseNumber || ''} onChange={(e) => setAuthForm({ ...authForm, licenseNumber: e.target.value })} /></label>
              <label className="block">Licence state (US)<input className="mt-1 w-full border rounded p-2" value={authForm.licenseState || ''} onChange={(e) => setAuthForm({ ...authForm, licenseState: e.target.value })} /></label>
              <label className="block">Issuing authority<input className="mt-1 w-full border rounded p-2" value={authForm.licenseIssuingAuthority || ''} onChange={(e) => setAuthForm({ ...authForm, licenseIssuingAuthority: e.target.value })} /></label>
              <label className="block">Licence expires on<input type="date" className="mt-1 w-full border rounded p-2" value={authForm.licenseExpiresOn || ''} onChange={(e) => setAuthForm({ ...authForm, licenseExpiresOn: e.target.value })} /></label>
              <label className="block">Next re-verification (≤ 12 months)<input type="date" className="mt-1 w-full border rounded p-2" value={authForm.nextReviewDueOn || ''} onChange={(e) => setAuthForm({ ...authForm, nextReviewDueOn: e.target.value })} /></label>
              <label className="block">Verification source
                <select className="mt-1 w-full border rounded p-2" value={authForm.verificationSource || ''} onChange={(e) => setAuthForm({ ...authForm, verificationSource: e.target.value || undefined })}>
                  <option value="">Select…</option>
                  {VERIFICATION_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="block md:col-span-2">Evidence reference (lookup URL, document id)<input className="mt-1 w-full border rounded p-2" value={authForm.verificationReference || ''} onChange={(e) => setAuthForm({ ...authForm, verificationReference: e.target.value })} /></label>
              {selectedBasis?.registryRequirement && (
                <label className="flex items-center gap-2 md:col-span-3">
                  <input type="checkbox" checked={Boolean(authForm.registryVerified)} onChange={(e) => setAuthForm({ ...authForm, registryVerified: e.target.checked })} />
                  {selectedBasis.registryRequirement === 'FDA_ANNUAL_REPORTING' ? 'FDA annual licensure reporting verified (WDD / 3PL database)' : 'İTS GLN stakeholder registration verified'}
                </label>
              )}
            </div>
          ) : (
            <input className="border rounded p-2 w-full" placeholder="Reason (required)" value={authForm.reason || ''} onChange={(e) => setAuthForm({ ...authForm, reason: e.target.value })} />
          )}
          <div className="flex gap-2">
            <button className="btn btn-primary text-xs" disabled={!authValid || authMut.isPending} onClick={() => authMut.mutate({ partner: authPartner, payload: authForm })}>
              {authForm.action === 'SUSPEND' ? 'Suspend' : authForm.action === 'REVOKE' ? 'Sign & Revoke' : 'Sign & Authorize'}
            </button>
            <button className="btn btn-ghost text-xs" onClick={() => setAuthPartner(null)}>Cancel</button>
          </div>
          {authError && <div className="text-red-600">{authError}</div>}
        </div>
      )}
    </div>
  );
}
