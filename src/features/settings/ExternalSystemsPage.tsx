import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { createExternalSystem, deleteExternalSystem, listExternalSystems, testExternalSystem, updateExternalSystem } from '../../api/client';
import { ExternalSystem, ExternalSystemCreate, ExternalSystemUpdate } from '../../api/types';

const PROVIDER_KEYS = ['TRACELINK', 'EU_HUB', 'SAP_ATTP', 'RFXCEL', 'SIMULATOR', 'CUSTOM'];
const ENVIRONMENTS = ['DEV', 'TEST', 'QA', 'UAT', 'PROD'];
const SYSTEM_PURPOSES = ['SN', 'REPORTING'];
const PROTOCOL_TYPES = ['HTTPS_POST', 'SFTP', 'AS2'];
const AUTH_TYPES = ['OAUTH2_CLIENT_CREDENTIALS', 'API_KEY', 'BASIC', 'MTLS'];
const MESSAGE_STANDARDS = ['SNX_V3', 'EPCIS_1_2', 'EPCIS_2_0', 'JSON'];
const REGULATORY_SCOPES = ['TR_ITS', 'EU_FMD', 'DSCSA', 'ANVISA'];

const GLN_REGEX = /^\d{13}$/;
const GS1_PREFIX_REGEX = /^\d{6,12}$/;

const emptyCreate: ExternalSystemCreate = { l4SystemId: '', partnerName: '', endpointUrl: '', marketRegion: '' };

export function ExternalSystemsPage() {
  const qc = useQueryClient();
  const [createForm, setCreateForm] = useState<ExternalSystemCreate>(emptyCreate);
  const [endpointsJson, setEndpointsJson] = useState('');
  const [vendorJson, setVendorJson] = useState('');
  const [securityJson, setSecurityJson] = useState('');
  const [operationalJson, setOperationalJson] = useState('');
  const [regulatoryCsv, setRegulatoryCsv] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [createValidateError, setCreateValidateError] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<ExternalSystemUpdate>({});
  const [editValidateError, setEditValidateError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({ queryKey: ['external-systems'], queryFn: () => listExternalSystems() });

  const parseJson = (value: string, label: string) => {
    if (!value.trim()) return undefined;
    try {
      return JSON.parse(value);
    } catch {
      throw new Error(`${label} must be valid JSON`);
    }
  };

  const buildPayload = (base: ExternalSystemCreate | ExternalSystemUpdate) => {
    const endpoints = parseJson(endpointsJson, 'Endpoints');
    const vendorConfig = parseJson(vendorJson, 'Vendor config');
    const securityConfig = parseJson(securityJson, 'Security config');
    const operationalConfig = parseJson(operationalJson, 'Operational config');
    const regulatoryScope = regulatoryCsv
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    return {
      ...base,
      receiverGln: base.receiverGln?.trim() || undefined,
      senderGln: base.senderGln?.trim(),
      allowedPrefixes: base.allowedPrefixes?.trim(),
      endpoints: endpoints || undefined,
      vendorConfig: vendorConfig || undefined,
      securityConfig: securityConfig || undefined,
      operationalConfig: operationalConfig || undefined,
      regulatoryScope: regulatoryScope.length ? regulatoryScope : undefined,
    } as ExternalSystemCreate;
  };

  const validateExternalConfig = (payload: Pick<ExternalSystemCreate, 'receiverGln' | 'allowedPrefixes'>) => {
    if (payload.receiverGln && !GLN_REGEX.test(payload.receiverGln)) {
      return 'Receiver GLN 13 haneli GS1 GLN olmalı (opsiyonel alandır).';
    }
    const prefixes = (payload.allowedPrefixes || '')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (!prefixes.length) return 'Allowed prefixes zorunlu.';
    if (!prefixes.every((p) => GS1_PREFIX_REGEX.test(p))) {
      return 'Allowed prefixes 6-12 haneli GS1 prefix olmalı (virgülle ayır).';
    }
    return null;
  };

  const createMut = useMutation({
    mutationFn: () => {
      const payload = buildPayload(createForm);
      const validation = validateExternalConfig(payload);
      if (validation) {
        setCreateValidateError(validation);
        throw new Error(validation);
      }
      setCreateValidateError(null);
      return createExternalSystem(payload);
    },
    onSuccess: (created) => {
      setCreateForm(emptyCreate);
      setEndpointsJson('');
      setVendorJson('');
      setSecurityJson('');
      setOperationalJson('');
      setRegulatoryCsv('');
      setCreateError(null);
      setCreateSuccess(`Created ${created.partnerName || created.l4SystemId}`);
      qc.invalidateQueries({ queryKey: ['external-systems'] });
    },
    onError: (err: any) => {
      setCreateSuccess(null);
      const msg = err?.response?.data?.message || err?.message || 'Create failed';
      setCreateError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    },
  });

  const formTouched = Boolean(
    createForm.l4SystemId ||
    createForm.partnerName ||
    createForm.marketRegion ||
    createForm.senderGln ||
    createForm.allowedPrefixes ||
    createForm.endpointUrl ||
    endpointsJson.trim()
  );

  const normalizedEnvironment = (createForm.environment || 'PROD').toUpperCase();
  const missingRequired = [
    !createForm.l4SystemId ? 'L4 System ID' : null,
    !createForm.partnerName ? 'Partner name' : null,
    !createForm.marketRegion ? 'Market region' : null,
    !createForm.senderGln ? 'Sender GLN' : null,
    !createForm.allowedPrefixes ? 'Allowed prefixes' : null,
    normalizedEnvironment === 'PROD' && !createForm.secretsRef ? 'Secrets ref (required in PROD)' : null,
    !(createForm.endpointUrl || endpointsJson.trim()) ? 'Endpoint URL or Endpoints JSON' : null,
  ].filter(Boolean) as string[];
  const createDisabled = missingRequired.length > 0 || createMut.isLoading;
  const createDisabledReason = missingRequired.length
    ? `Missing: ${missingRequired.join(', ')}`
    : '';
  const showMissing = formTouched && createDisabled && createDisabledReason;

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ExternalSystemUpdate }) => {
      const validation = validateExternalConfig({
        receiverGln: payload.receiverGln,
        allowedPrefixes: payload.allowedPrefixes ?? '',
      });
      if (validation) {
        setEditValidateError(validation);
        throw new Error(validation);
      }
      setEditValidateError(null);
      return updateExternalSystem(id, payload);
    },
    onSuccess: () => {
      setEditId(null);
      setEditForm({});
      qc.invalidateQueries({ queryKey: ['external-systems'] });
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteExternalSystem(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['external-systems'] }),
  });

  const testMut = useMutation({
    mutationFn: (id: string) => testExternalSystem(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['external-systems'] }),
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">External Systems (L4)</h1>

      <div className="card space-y-2 text-sm">
        <div className="font-semibold">Register system</div>
        <div className="grid md:grid-cols-2 gap-2">
          <input className="border rounded p-2" placeholder="L4 System ID" value={createForm.l4SystemId} onChange={(e) => setCreateForm({ ...createForm, l4SystemId: e.target.value })} />
          <select className="border rounded p-2" value={createForm.providerKey || ''} onChange={(e) => setCreateForm({ ...createForm, providerKey: e.target.value || undefined })}>
            <option value="">Provider key (opt)</option>
            {PROVIDER_KEYS.map((key) => (
              <option key={key} value={key}>{key}</option>
            ))}
          </select>
          <input className="border rounded p-2" placeholder="Partner name" value={createForm.partnerName} onChange={(e) => setCreateForm({ ...createForm, partnerName: e.target.value })} />
          <select className="border rounded p-2" value={createForm.environment || ''} onChange={(e) => setCreateForm({ ...createForm, environment: e.target.value || undefined })}>
            <option value="">Environment (opt)</option>
            {ENVIRONMENTS.map((env) => (
              <option key={env} value={env}>{env}</option>
            ))}
          </select>
          <select className="border rounded p-2" value={createForm.systemPurpose || ''} onChange={(e) => setCreateForm({ ...createForm, systemPurpose: e.target.value || undefined })}>
            <option value="">System purpose (opt)</option>
            {SYSTEM_PURPOSES.map((purpose) => (
              <option key={purpose} value={purpose}>{purpose}</option>
            ))}
          </select>
          <input className="border rounded p-2" placeholder="Endpoint URL (opt)" value={createForm.endpointUrl || ''} onChange={(e) => setCreateForm({ ...createForm, endpointUrl: e.target.value })} />
          <input className="border rounded p-2" placeholder="Market region" value={createForm.marketRegion || ''} onChange={(e) => setCreateForm({ ...createForm, marketRegion: e.target.value })} />
        </div>
        <div className="grid md:grid-cols-2 gap-2">
          <select className="border rounded p-2" value={regulatoryCsv} onChange={(e) => setRegulatoryCsv(e.target.value)}>
            <option value="">Regulatory scope (opt)</option>
            {REGULATORY_SCOPES.map((scope) => (
              <option key={scope} value={scope}>{scope}</option>
            ))}
          </select>
          <input className="border rounded p-2" placeholder="Change control ref (opt)" value={createForm.changeControlRef || ''} onChange={(e) => setCreateForm({ ...createForm, changeControlRef: e.target.value })} />
        </div>
        <div className="grid md:grid-cols-2 gap-2">
          <input className="border rounded p-2" placeholder="Effective from (ISO)" value={createForm.effectiveFrom || ''} onChange={(e) => setCreateForm({ ...createForm, effectiveFrom: e.target.value })} />
          <select className="border rounded p-2" value={createForm.protocolType || ''} onChange={(e) => setCreateForm({ ...createForm, protocolType: e.target.value || undefined })}>
            <option value="">Protocol type (opt)</option>
            {PROTOCOL_TYPES.map((protocol) => (
              <option key={protocol} value={protocol}>{protocol}</option>
            ))}
          </select>
        </div>
        <div className="grid md:grid-cols-3 gap-2">
          <input className="border rounded p-2" placeholder="Sender GLN" value={createForm.senderGln || ''} onChange={(e) => setCreateForm({ ...createForm, senderGln: e.target.value })} />
          <div className="space-y-1">
            <input className="border rounded p-2" placeholder="Receiver GLN (opt, 13 hane)" value={createForm.receiverGln || ''} onChange={(e) => setCreateForm({ ...createForm, receiverGln: e.target.value })} />
            <div className="text-[11px] text-slate-500">Opsiyonel; girersen 13 haneli GS1 GLN olmalı.</div>
          </div>
          <div className="space-y-1">
            <input className="border rounded p-2" placeholder="Allowed prefixes (virgülle ayır)" value={createForm.allowedPrefixes || ''} onChange={(e) => setCreateForm({ ...createForm, allowedPrefixes: e.target.value })} />
            <div className="text-[11px] text-slate-500">Zorunlu; her prefix 6-12 haneli GS1 prefix olmalı.</div>
          </div>
        </div>
        <div className="grid md:grid-cols-3 gap-2">
          <select className="border rounded p-2" value={createForm.messageStandard || ''} onChange={(e) => setCreateForm({ ...createForm, messageStandard: e.target.value || undefined })}>
            <option value="">Message standard (opt)</option>
            {MESSAGE_STANDARDS.map((standard) => (
              <option key={standard} value={standard}>{standard}</option>
            ))}
          </select>
          <input className="border rounded p-2" placeholder="Plant location ID (opt)" value={createForm.plantLocationId || ''} onChange={(e) => setCreateForm({ ...createForm, plantLocationId: e.target.value })} />
          <select className="border rounded p-2" value={createForm.authType || ''} onChange={(e) => setCreateForm({ ...createForm, authType: e.target.value || undefined })}>
            <option value="">Auth type (opt)</option>
            {AUTH_TYPES.map((auth) => (
              <option key={auth} value={auth}>{auth}</option>
            ))}
          </select>
        </div>
        <div className="grid md:grid-cols-3 gap-2">
          <input className="border rounded p-2" placeholder="Credential ref (opt)" value={createForm.credentialRef || ''} onChange={(e) => setCreateForm({ ...createForm, credentialRef: e.target.value })} />
          <input className="border rounded p-2" placeholder="Secrets ref (required in PROD)" value={createForm.secretsRef || ''} onChange={(e) => setCreateForm({ ...createForm, secretsRef: e.target.value })} />
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={Boolean(createForm.isActive)} onChange={(e) => setCreateForm({ ...createForm, isActive: e.target.checked })} />
            Active
          </label>
        </div>
        <div className="grid md:grid-cols-2 gap-2">
          <div className="space-y-1">
            <textarea className="border rounded p-2 min-h-[90px]" placeholder='Endpoints JSON (opt) e.g. {"snRequestUrl":"https://...","reportUrl":"https://..."}' value={endpointsJson} onChange={(e) => setEndpointsJson(e.target.value)} />
            <div className="text-xs text-slate-500">SN request/response ve raporlama endpointlerini burada ayirabilirsin.</div>
          </div>
          <div className="space-y-1">
            <textarea className="border rounded p-2 min-h-[90px]" placeholder='Vendor config JSON (opt) e.g. {"accountId":"123","glnCmo":"868000..."}' value={vendorJson} onChange={(e) => setVendorJson(e.target.value)} />
            <div className="text-xs text-slate-500">Partner-ozel ayarlar (GLN, accountId, vb.).</div>
          </div>
        </div>
        <div className="grid md:grid-cols-2 gap-2">
          <div className="space-y-1">
            <textarea className="border rounded p-2 min-h-[90px]" placeholder='Security config JSON (opt) e.g. {"ipAllowlist":["1.2.3.4/32"]}' value={securityJson} onChange={(e) => setSecurityJson(e.target.value)} />
            <div className="text-xs text-slate-500">Guvenlik/erisim kurallari (IP allowlist, sertifika ref, vb.).</div>
          </div>
          <div className="space-y-1">
            <textarea className="border rounded p-2 min-h-[90px]" placeholder='Operational config JSON (opt) e.g. {"timeoutMs":15000,"maxRetries":3}' value={operationalJson} onChange={(e) => setOperationalJson(e.target.value)} />
            <div className="text-xs text-slate-500">Operasyonel ayarlar (timeout, retry, packagingLevels, vb.).</div>
          </div>
        </div>
        <button
          className="btn btn-primary"
          disabled={createDisabled}
          title={showMissing ? createDisabledReason : undefined}
          onClick={() => {
            setCreateError(null);
            setCreateSuccess(null);
            createMut.mutate();
          }}
        >
          Create
        </button>
        {showMissing && <div className="text-xs text-amber-700">{createDisabledReason}</div>}
        {createValidateError && <div className="text-amber-700 text-xs">{createValidateError}</div>}
        {createError && !createValidateError && <div className="text-red-600">{createError}</div>}
        {createSuccess && <div className="text-green-700 text-sm">{createSuccess}</div>}
      </div>

      <div className="card space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <div className="font-semibold">Configured systems</div>
          {isLoading && <span className="text-xs text-slate-500">Loading…</span>}
          {error && <span className="text-xs text-red-600">Failed to load</span>}
        </div>
        <div className="text-xs text-slate-500">
          APPROVED config’ler immutable. Degisiklik yapmak icin Supersede ile yeni versiyon (DRAFT) olusturulur. REJECTED bir config ise zaten editable’dir; supersede gerekmez, direkt duzenleyip tekrar submit edebilirsin.
        </div>
        <div className="space-y-3">
          {!isLoading && !data?.length && <div className="text-sm text-slate-500">No external systems</div>}
          {(() => {
            const latestBySystem = new Map<string, ExternalSystem>();
            (data || []).forEach((item) => {
              const key = item.l4SystemId;
              const current = latestBySystem.get(key);
              const nextVersion = item.configVersion ?? 0;
              const currentVersion = current?.configVersion ?? 0;
              if (!current || nextVersion >= currentVersion) {
                latestBySystem.set(key, item);
              }
            });
            return Array.from(latestBySystem.values());
          })().map((s: ExternalSystem) => {
            const key = s.id ?? s.l4SystemId;
            const approval = s.approvalStatus || 'DRAFT';
            const editable = approval === 'DRAFT' || approval === 'REJECTED';
            const isEditing = editId === s.l4SystemId && editable;
            return (
              <div key={key} className="border p-3 rounded space-y-2">
                <div className="flex items-center justify-between">
                  <Link className="font-semibold text-blue-600" to={`/settings/external-systems/${key}`}>
                    {s.partnerName} ({s.l4SystemId})
                  </Link>
                  <div className="flex gap-2">
                    <Link className="btn btn-ghost text-xs" to={`/settings/external-systems/${key}`}>View</Link>
                    {!isEditing && editable && <button className="btn btn-ghost text-xs" onClick={() => { setEditId(s.l4SystemId); setEditForm(s); }}>Edit</button>}
                    {isEditing && <button className="btn btn-ghost text-xs" onClick={() => { setEditId(null); setEditForm({}); }}>Cancel</button>}
                    <button className="btn btn-ghost text-xs" onClick={() => testMut.mutate(key)} disabled={testMut.isLoading}>Test</button>
                    <button className="btn btn-ghost text-xs text-red-600" onClick={() => deleteMut.mutate(key)} disabled={deleteMut.isLoading}>Delete</button>
                  </div>
                </div>

                {!isEditing && (
                  <div className="grid md:grid-cols-2 gap-1 text-xs text-slate-700">
                    <div>Endpoint: {s.endpointUrl}</div>
                    <div>Market: {s.marketRegion || '—'}</div>
                    <div>Status: {approval}</div>
                    <div>Active: {s.isActive ? 'Yes' : 'No'}</div>
                    <div>Effective: {s.effectiveFrom || '—'}</div>
                    <div>Sender GLN: {s.senderGln || '—'}</div>
                    <div>Receiver GLN: {s.receiverGln || '—'}</div>
                    <div>Allowed prefixes: {s.allowedPrefixes || '—'}</div>
                    <div>Standard: {s.messageStandard || '—'}</div>
                    <div>Plant: {s.plantLocationId || '—'}</div>
                  </div>
                )}

                {isEditing && (
                  <div className="space-y-2 text-sm">
                    <div className="grid md:grid-cols-2 gap-2">
                      <input className="border rounded p-2" value={editForm.partnerName ?? s.partnerName} onChange={(e) => setEditForm({ ...editForm, partnerName: e.target.value })} />
                      <input className="border rounded p-2" value={editForm.endpointUrl ?? s.endpointUrl} onChange={(e) => setEditForm({ ...editForm, endpointUrl: e.target.value })} />
                    </div>
                    <div className="grid md:grid-cols-3 gap-2">
                      <input className="border rounded p-2" value={editForm.marketRegion ?? s.marketRegion ?? ''} onChange={(e) => setEditForm({ ...editForm, marketRegion: e.target.value })} />
                      <input className="border rounded p-2" value={editForm.senderGln ?? s.senderGln ?? ''} onChange={(e) => setEditForm({ ...editForm, senderGln: e.target.value })} placeholder="Sender GLN (13 hane)" />
                      <div className="space-y-1">
                        <input className="border rounded p-2" value={editForm.receiverGln ?? s.receiverGln ?? ''} onChange={(e) => setEditForm({ ...editForm, receiverGln: e.target.value })} placeholder="Receiver GLN (opsiyonel, 13 hane)" />
                        <div className="text-[11px] text-slate-500">Opsiyonel; girersen 13 haneli GS1 GLN olmalı.</div>
                      </div>
                    </div>
                    <div className="grid md:grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <input className="border rounded p-2" value={editForm.allowedPrefixes ?? s.allowedPrefixes ?? ''} onChange={(e) => setEditForm({ ...editForm, allowedPrefixes: e.target.value })} placeholder="Allowed prefixes (virgülle ayır)" />
                        <div className="text-[11px] text-slate-500">Zorunlu; her prefix 6-12 haneli GS1 prefix olmalı.</div>
                      </div>
                      <input className="border rounded p-2" value={editForm.messageStandard ?? s.messageStandard ?? ''} onChange={(e) => setEditForm({ ...editForm, messageStandard: e.target.value })} />
                      <input className="border rounded p-2" value={editForm.plantLocationId ?? s.plantLocationId ?? ''} onChange={(e) => setEditForm({ ...editForm, plantLocationId: e.target.value })} />
                    </div>
                    <div className="flex gap-2">
                      <button
                        className="btn btn-primary"
                        disabled={updateMut.isLoading}
                        onClick={() => updateMut.mutate({ id: s.l4SystemId, payload: editForm })}
                      >
                        Save
                      </button>
                      {editValidateError && <span className="text-amber-700 text-xs">{editValidateError}</span>}
                      {updateMut.isError && !editValidateError && <span className="text-red-600 text-xs">Update failed</span>}
                    </div>
                  </div>
                )}
                {!editable && approval === 'PENDING_QA' && (
                  <div className="text-xs text-slate-500">Pending QA approval. Only QA can approve or reject.</div>
                )}
                {!editable && approval === 'APPROVED' && (
                  <div className="text-xs text-slate-500">Approved configs are immutable. Supersede to change.</div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}