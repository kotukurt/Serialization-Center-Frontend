import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listMappingProfiles, createMappingProfile, activateMappingProfile, retireMappingProfile } from '../../api/client';

const CONNECTOR_KEYS = ['L4_DEMO', 'TRACELINK', 'RFXCEL', 'EU_HUB', 'CUSTOM'];
const MESSAGE_TYPES = ['SN_REQUEST', 'SN_RESPONSE', 'REPORTING'];
const TARGET_SCHEMAS = ['JSON', 'EPCIS_1_2', 'EPCIS_2_0'];

export function MappingProfilesPage() {
  const qc = useQueryClient();
  const [connectorKey, setConnectorKey] = useState('');
  const [messageType, setMessageType] = useState('');
  const [targetSchema, setTargetSchema] = useState('');
  const [engine, setEngine] = useState('');
  const [sourceSchema, setSourceSchema] = useState('');
  const [definitionRef, setDefinitionRef] = useState('');
  const [tenantKey, setTenantKey] = useState('');
  const [externalSystemId, setExternalSystemId] = useState('');
  const [configJson, setConfigJson] = useState('{}');
  const [createError, setCreateError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['mapping-profiles'],
    queryFn: async () => listMappingProfiles(),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      let config: Record<string, unknown> = {};
      try {
        config = configJson.trim() ? JSON.parse(configJson) : {};
      } catch {
        throw new Error('Config must be valid JSON');
      }
      return createMappingProfile({
        tenantKey: tenantKey || undefined,
        externalSystemId: externalSystemId || undefined,
        connectorKey,
        messageType,
        engine: engine || undefined,
        sourceSchema: sourceSchema || undefined,
        targetSchema: targetSchema || undefined,
        definitionRef: definitionRef || undefined,
        config,
      });
    },
    onSuccess: () => {
      setConnectorKey('');
      setMessageType('');
      setTargetSchema('');
      setEngine('');
      setSourceSchema('');
      setDefinitionRef('');
      setTenantKey('');
      setExternalSystemId('');
      setConfigJson('{}');
      setCreateError(null);
      qc.invalidateQueries({ queryKey: ['mapping-profiles'] });
    },
    onError: (err: any) => setCreateError(err?.message || 'Create failed'),
  });

  const activateMutation = useMutation({
    mutationFn: (id: string) => activateMappingProfile(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['mapping-profiles'] }),
  });

  const retireMutation = useMutation({
    mutationFn: (id: string) => retireMappingProfile(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['mapping-profiles'] }),
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Reporting Profiles</h1>

      <div className="card space-y-2 text-sm">
        <div className="font-semibold">Create draft</div>
        <div className="grid md:grid-cols-2 gap-2">
          <label className="text-xs uppercase text-slate-600">Connector key
            <select className="mt-1 w-full border rounded p-2" value={connectorKey} onChange={(e) => setConnectorKey(e.target.value)}>
              <option value="">Select connector</option>
              {CONNECTOR_KEYS.map((key) => (
                <option key={key} value={key}>{key}</option>
              ))}
            </select>
          </label>
          <label className="text-xs uppercase text-slate-600">Message type
            <select className="mt-1 w-full border rounded p-2" value={messageType} onChange={(e) => setMessageType(e.target.value)}>
              <option value="">Select message type</option>
              {MESSAGE_TYPES.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </label>
          <label className="text-xs uppercase text-slate-600">Target schema
            <select className="mt-1 w-full border rounded p-2" value={targetSchema} onChange={(e) => setTargetSchema(e.target.value)}>
              <option value="">Optional</option>
              {TARGET_SCHEMAS.map((schema) => (
                <option key={schema} value={schema}>{schema}</option>
              ))}
            </select>
          </label>
          <label className="text-xs uppercase text-slate-600">Engine (opt)
            <input className="mt-1 w-full border rounded p-2" value={engine} onChange={(e) => setEngine(e.target.value)} placeholder="JSON_TEMPLATE" />
          </label>
          <label className="text-xs uppercase text-slate-600">Source schema (opt)
            <input className="mt-1 w-full border rounded p-2" value={sourceSchema} onChange={(e) => setSourceSchema(e.target.value)} placeholder="CANONICAL_V1" />
          </label>
          <label className="text-xs uppercase text-slate-600">Definition ref (opt)
            <input className="mt-1 w-full border rounded p-2" value={definitionRef} onChange={(e) => setDefinitionRef(e.target.value)} placeholder="s3://bucket/template.json" />
          </label>
          <label className="text-xs uppercase text-slate-600">Tenant key (opt)
            <input className="mt-1 w-full border rounded p-2" value={tenantKey} onChange={(e) => setTenantKey(e.target.value)} placeholder="tenant-001" />
          </label>
          <label className="text-xs uppercase text-slate-600">External system ID (opt)
            <input className="mt-1 w-full border rounded p-2" value={externalSystemId} onChange={(e) => setExternalSystemId(e.target.value)} placeholder="L4_DEMO_REPORT" />
          </label>
        </div>
        <label className="text-xs uppercase text-slate-600">Config (JSON)
          <textarea className="mt-1 w-full border rounded p-2 min-h-[90px]" value={configJson} onChange={(e) => setConfigJson(e.target.value)} placeholder='{"format":"JSON"}' />
        </label>
        <button className="btn btn-primary" disabled={!connectorKey || !messageType || createMutation.isLoading} onClick={() => createMutation.mutate()}>Create Draft</button>
        {createError && <div className="text-red-600">{createError}</div>}
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-2">
          <div className="font-semibold">Profiles</div>
          {isLoading && <span className="text-xs text-slate-500">Loading…</span>}
          {error && <span className="text-xs text-red-600">Error loading profiles</span>}
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr><th className="text-left">Connector</th><th>Message</th><th>Version</th><th>Status</th><th>Updated</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {data?.map((m) => (
              <tr key={m.id} className="border-t">
                <td className="py-2">{m.connectorKey}</td>
                <td className="text-center">{m.messageType}</td>
                <td className="text-center">{m.version}</td>
                <td className="text-center">{m.status === 'ACTIVE' ? <span className="px-2 py-1 bg-green-100 text-green-800 rounded">Active</span> : m.status}</td>
                <td className="text-center text-xs text-slate-500">{m.updatedAt?.slice(0,16) || '—'}</td>
                <td className="flex gap-2 py-2">
                  <button className="btn btn-ghost text-xs" disabled={m.status === 'ACTIVE' || activateMutation.isLoading} onClick={() => activateMutation.mutate(m.id)}>Activate</button>
                  <button className="btn btn-ghost text-xs" disabled={m.status === 'RETIRED' || retireMutation.isLoading} onClick={() => retireMutation.mutate(m.id)}>Retire</button>
                </td>
              </tr>
            ))}
            {!isLoading && !data?.length && (
              <tr><td colSpan={6} className="py-4 text-center text-slate-500">No profiles</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
