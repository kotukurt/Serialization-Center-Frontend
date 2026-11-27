import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  activateExternalSystem,
  approveExternalSystem,
  getExternalSystem,
  rejectExternalSystem,
  submitExternalSystem,
  supersedeExternalSystem,
  deactivateExternalSystem,
  updateExternalSystem,
} from '../../api/client';
import { ExternalSystemCreate, ExternalSystemUpdate } from '../../api/types';
import { TransitionButton } from '../../shared/components/TransitionButton';

const emptySupersede: ExternalSystemCreate = { l4SystemId: '', partnerName: '', endpointUrl: '', marketRegion: '' };
const REGULATORY_SCOPES = ['TR_ITS', 'EU_FMD', 'DSCSA', 'ANVISA'] as const;

function parseRegulatoryScopeCsv(value: string): string[] {
  return value
    .split(',')
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean);
}

export function ExternalSystemDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [rejectReason, setRejectReason] = useState('');
  const [approveReason, setApproveReason] = useState('');
  const [changeControlRef, setChangeControlRef] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [regulatoryScopeCsv, setRegulatoryScopeCsv] = useState('');
  const [supersedeForm, setSupersedeForm] = useState<ExternalSystemCreate>(emptySupersede);
  const [supersedeRegulatoryScopeCsv, setSupersedeRegulatoryScopeCsv] = useState('');
  const [editForm, setEditForm] = useState<ExternalSystemUpdate>({});
  const [actionMeta, setActionMeta] = useState<{ auditRef?: string; correlationId?: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['external-system', id],
    enabled: !!id,
    queryFn: () => getExternalSystem(id!),
  });

  useEffect(() => {
    if (!data) return;
    setChangeControlRef(data.changeControlRef || '');
    setRegulatoryScopeCsv((data.regulatoryScope || []).join(','));
    setSupersedeForm({
      l4SystemId: data.l4SystemId,
      partnerName: data.partnerName,
      endpointUrl: data.endpointUrl,
      marketRegion: data.marketRegion || '',
      senderGln: data.senderGln,
      receiverGln: data.receiverGln,
      allowedPrefixes: data.allowedPrefixes,
      messageStandard: data.messageStandard,
      plantLocationId: data.plantLocationId,
      environment: data.environment,
      regulatoryScope: data.regulatoryScope,
      protocolType: data.protocolType,
      authType: data.authType,
      credentialRef: data.credentialRef,
      endpoints: data.endpoints,
    });
    setSupersedeRegulatoryScopeCsv((data.regulatoryScope || []).join(','));
    setEditForm({});
  }, [data]);

  const approvalStatus = data?.approvalStatus || 'DRAFT';
  const editable = approvalStatus === 'DRAFT' || approvalStatus === 'REJECTED';
  const parsedRegulatoryScope = parseRegulatoryScopeCsv(regulatoryScopeCsv);
  const approvalBlockedByRegulatoryScope = parsedRegulatoryScope.length === 0;

  const allowedTransitions = useMemo(() => {
    const transitions: string[] = [];
    // QA reviews only submitted configurations (DB lifecycle: PENDING_QA -> APPROVED / REJECTED).
    if (approvalStatus === 'PENDING_QA') transitions.push('approve', 'reject');
    if (approvalStatus === 'APPROVED') transitions.push('supersede');
    if (approvalStatus === 'APPROVED' && data?.isActive) transitions.push('deactivate');
    if (approvalStatus === 'APPROVED' && !data?.isActive) transitions.push('activate');
    return transitions;
  }, [approvalStatus, data?.isActive]);

  const updateMut = useMutation({
    mutationFn: (payload: ExternalSystemUpdate) => updateExternalSystem(id!, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['external-system', id] });
      qc.invalidateQueries({ queryKey: ['external-systems'] });
      setEditForm({});
    },
  });

  const approveMut = useMutation({
    mutationFn: ({ headers }: { headers: Record<string, string> }) => approveExternalSystem(
      id!,
      {
        reason: approveReason || 'QA approval',
        changeControlRef: changeControlRef || data?.changeControlRef || '',
        effectiveFrom: effectiveFrom || undefined,
        // Sign what was reviewed: the backend refuses if the content changed since (NF-01).
        checksum: (data as any)?.contentHash || undefined,
      },
      headers
    ),
    onSuccess: (resp) => {
      setActionError(null);
      setApproveReason('');
      setEffectiveFrom('');
      setActionMeta({ auditRef: resp.auditRef ?? undefined, correlationId: resp.correlationId ?? undefined });
      qc.invalidateQueries({ queryKey: ['external-system', id] });
      qc.invalidateQueries({ queryKey: ['external-systems'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Approve failed';
      setActionError(String(msg));
    },
  });

  // DRAFT / REJECTED -> PENDING_QA (no signature; QA signs the approval of the submitted content).
  const [submitReason, setSubmitReason] = useState('');
  const submitMut = useMutation({
    mutationFn: () => submitExternalSystem(id!, { reason: submitReason.trim() || undefined }, { 'X-Correlation-Id': crypto.randomUUID() }),
    onSuccess: () => {
      setActionError(null);
      setSubmitReason('');
      qc.invalidateQueries({ queryKey: ['external-system', id] });
      qc.invalidateQueries({ queryKey: ['external-systems'] });
    },
    onError: (err: any) => setActionError(String(err?.response?.data?.message || err?.message || 'Submit failed')),
  });

  const rejectMut = useMutation({
    mutationFn: ({ headers }: { headers: Record<string, string> }) => rejectExternalSystem(
      id!,
      {
        reason: rejectReason,
      },
      headers
    ),
    onSuccess: (resp) => {
      setActionError(null);
      setRejectReason('');
      setActionMeta({ auditRef: resp.auditRef ?? undefined, correlationId: resp.correlationId ?? undefined });
      qc.invalidateQueries({ queryKey: ['external-system', id] });
      qc.invalidateQueries({ queryKey: ['external-systems'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Reject failed';
      setActionError(String(msg));
    },
  });

  const supersedeMut = useMutation({
    mutationFn: ({ headers, payload }: { headers: Record<string, string>; payload: ExternalSystemCreate }) => supersedeExternalSystem(id!, payload, headers),
    onSuccess: (resp) => {
      setActionError(null);
      setActionMeta({ auditRef: resp.auditRef ?? undefined, correlationId: resp.correlationId ?? undefined });
      qc.invalidateQueries({ queryKey: ['external-system', id] });
      qc.invalidateQueries({ queryKey: ['external-systems'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Supersede failed';
      setActionError(String(msg));
    },
  });

  const activateMut = useMutation({
    mutationFn: ({ headers }: { headers: Record<string, string> }) => activateExternalSystem(id!, {}, headers),
    onSuccess: (resp) => {
      setActionError(null);
      setActionMeta({ auditRef: resp.auditRef ?? undefined, correlationId: resp.correlationId ?? undefined });
      qc.invalidateQueries({ queryKey: ['external-system', id] });
      qc.invalidateQueries({ queryKey: ['external-systems'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Activate failed';
      setActionError(String(msg));
    },
  });

  const deactivateMut = useMutation({
    mutationFn: ({ headers }: { headers: Record<string, string> }) => deactivateExternalSystem(id!, {}, headers),
    onSuccess: (resp) => {
      setActionError(null);
      setActionMeta({ auditRef: resp.auditRef ?? undefined, correlationId: resp.correlationId ?? undefined });
      qc.invalidateQueries({ queryKey: ['external-system', id] });
      qc.invalidateQueries({ queryKey: ['external-systems'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Deactivate failed';
      setActionError(String(msg));
    },
  });

  if (isLoading || !data) return <div>Loading…</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn btn-ghost text-sm"
          onClick={() => {
            if (window.history.length > 1) {
              navigate(-1);
              return;
            }
            navigate('/settings/external-systems');
          }}
        >
          Back
        </button>
        <h1 className="text-xl font-semibold">External System {data.l4SystemId}</h1>
      </div>
      <div className="card space-y-2 text-sm">
        <div className="font-semibold">Lifecycle</div>
        <div>Approval: {approvalStatus}</div>
        <div>Active: {data.isActive ? 'Yes' : 'No'}</div>
        <div>Environment: {data.environment || '—'}</div>
        <div>Regulatory Scope: {data.regulatoryScope?.join(', ') || '—'}</div>
        <div>Config Version: {data.configVersion ?? '—'}</div>
        <div>Change Control Ref: {data.changeControlRef || '—'}</div>
        <div>Effective From: {data.effectiveFrom || '—'}</div>
        <div>Approved By: {data.approvedByUserId || '—'}</div>
        <div>Approved At: {data.approvedAt || '—'}</div>
        <div>Superseded By: {data.supersededByConfigId || '—'}</div>
        <div>Audit Ref: {data.auditRef || actionMeta?.auditRef || '—'}</div>
        <div>Correlation ID: {data.correlationId || actionMeta?.correlationId || '—'}</div>
      </div>

      <div className="card space-y-2 text-sm">
        <div className="font-semibold">Configuration</div>
        <div className="grid md:grid-cols-2 gap-2">
          <input className="border rounded p-2" value={editForm.partnerName ?? data.partnerName ?? ''} disabled={!editable} onChange={(e) => setEditForm({ ...editForm, partnerName: e.target.value })} />
          <input className="border rounded p-2" value={editForm.endpointUrl ?? data.endpointUrl ?? ''} disabled={!editable} onChange={(e) => setEditForm({ ...editForm, endpointUrl: e.target.value })} />
        </div>
        <div className="grid md:grid-cols-3 gap-2">
          <input className="border rounded p-2" value={editForm.marketRegion ?? data.marketRegion ?? ''} disabled={!editable} onChange={(e) => setEditForm({ ...editForm, marketRegion: e.target.value })} />
          <input className="border rounded p-2" value={editForm.senderGln ?? data.senderGln ?? ''} disabled={!editable} onChange={(e) => setEditForm({ ...editForm, senderGln: e.target.value })} />
          <input className="border rounded p-2" value={editForm.receiverGln ?? data.receiverGln ?? ''} disabled={!editable} onChange={(e) => setEditForm({ ...editForm, receiverGln: e.target.value })} />
        </div>
        <div className="grid md:grid-cols-3 gap-2">
          <input className="border rounded p-2" value={editForm.allowedPrefixes ?? data.allowedPrefixes ?? ''} disabled={!editable} onChange={(e) => setEditForm({ ...editForm, allowedPrefixes: e.target.value })} />
          <input className="border rounded p-2" value={editForm.messageStandard ?? data.messageStandard ?? ''} disabled={!editable} onChange={(e) => setEditForm({ ...editForm, messageStandard: e.target.value })} />
          <input className="border rounded p-2" value={editForm.plantLocationId ?? data.plantLocationId ?? ''} disabled={!editable} onChange={(e) => setEditForm({ ...editForm, plantLocationId: e.target.value })} />
        </div>
        <div className="grid md:grid-cols-2 gap-2">
          <select
            className="border rounded p-2"
            disabled={!editable}
            value={parsedRegulatoryScope[0] || ''}
            onChange={(e) => setRegulatoryScopeCsv(e.target.value)}
          >
            <option value="">Regulatory Scope</option>
            {REGULATORY_SCOPES.map((scope) => (
              <option key={scope} value={scope}>{scope}</option>
            ))}
          </select>
          <input
            className="border rounded p-2"
            disabled={!editable}
            placeholder="Regulatory Scope (CSV)"
            value={regulatoryScopeCsv}
            onChange={(e) => setRegulatoryScopeCsv(e.target.value)}
          />
        </div>
        {editable && (
          <div className="flex gap-2">
            <button
              className="btn btn-primary"
              disabled={updateMut.isPending}
              onClick={() => updateMut.mutate({ ...editForm, regulatoryScope: parsedRegulatoryScope })}
            >
              Save Draft
            </button>
            {updateMut.isError && <span className="text-red-600 text-xs">Update failed</span>}
          </div>
        )}
        {!editable && <div className="text-xs text-slate-500">Approved configs are immutable. Supersede to change.</div>}
      </div>

      <div className="card space-y-2 text-sm">
        <div className="font-semibold">Lifecycle Actions</div>
        {approvalBlockedByRegulatoryScope && (
          <div className="text-red-600 text-xs">
            regulatoryScope is required before approval. Select scope in Configuration and click Save Draft.
          </div>
        )}
        {actionError && <div className="text-red-600 text-xs">{actionError}</div>}
        {editable && (
          <div className="grid md:grid-cols-2 gap-2">
            <input className="border rounded p-2" placeholder="Submission note (opt)" value={submitReason} onChange={(e) => setSubmitReason(e.target.value)} />
            <button className="btn btn-secondary" disabled={submitMut.isPending || approvalBlockedByRegulatoryScope} onClick={() => submitMut.mutate()}>Submit for QA review</button>
          </div>
        )}
        <div className="grid md:grid-cols-3 gap-2">
          <input className="border rounded p-2" placeholder="Change control ref" value={changeControlRef} onChange={(e) => setChangeControlRef(e.target.value)} />
          <input className="border rounded p-2" placeholder="Effective from (ISO)" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
        </div>
        <div className="grid md:grid-cols-2 gap-2">
          <input className="border rounded p-2" placeholder="Approval reason" value={approveReason} onChange={(e) => setApproveReason(e.target.value)} />
          <TransitionButton
            label="Approve"
            transition="approve"
            allowed={approvalBlockedByRegulatoryScope ? allowedTransitions.filter((t) => t !== 'approve') : allowedTransitions}
            allowedRoles={['QA']}
            meanings={['Approved']}
            onExecute={async ({ headers }) => {
              if (approvalBlockedByRegulatoryScope) {
                setActionError('regulatoryScope is required before approval. Save Draft first.');
                return;
              }
              await approveMut.mutateAsync({ headers });
            }}
          />
        </div>
        <div className="grid md:grid-cols-2 gap-2">
          <input className="border rounded p-2" placeholder="Reject reason" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          <TransitionButton
            label="Reject"
            transition="reject"
            allowed={rejectReason.trim() ? allowedTransitions : allowedTransitions.filter((t) => t !== 'reject')}
            allowedRoles={['QA']}
            meanings={['Rejected']}
            onExecute={async ({ headers }) => {
              await rejectMut.mutateAsync({ headers });
            }}
          />
        </div>
        {(approveMut.isError || rejectMut.isError || activateMut.isError || deactivateMut.isError) && (
          <div className="text-red-600">Action failed</div>
        )}
      </div>

      <div className="card space-y-2 text-sm">
        <div className="font-semibold">Supersede Approved Config</div>
        <div className="text-xs text-slate-500">
          APPROVED config’ler immutable. Degisiklik yapmak icin Supersede ile yeni versiyon (DRAFT) olusturulur. REJECTED bir config ise zaten editable’dir; supersede gerekmez, direkt duzenleyip tekrar approve/reject akisini kullanabilirsin.
        </div>
        <div className="grid md:grid-cols-2 gap-2">
          <input className="border rounded p-2" value={supersedeForm.partnerName || ''} onChange={(e) => setSupersedeForm({ ...supersedeForm, partnerName: e.target.value })} />
          <input className="border rounded p-2" value={supersedeForm.endpointUrl || ''} onChange={(e) => setSupersedeForm({ ...supersedeForm, endpointUrl: e.target.value })} />
        </div>
        <div className="grid md:grid-cols-3 gap-2">
          <input className="border rounded p-2" value={supersedeForm.marketRegion || ''} onChange={(e) => setSupersedeForm({ ...supersedeForm, marketRegion: e.target.value })} />
          <input className="border rounded p-2" value={supersedeForm.senderGln || ''} onChange={(e) => setSupersedeForm({ ...supersedeForm, senderGln: e.target.value })} />
          <input className="border rounded p-2" value={supersedeForm.receiverGln || ''} onChange={(e) => setSupersedeForm({ ...supersedeForm, receiverGln: e.target.value })} />
        </div>
        <div className="grid md:grid-cols-3 gap-2">
          <input className="border rounded p-2" value={supersedeForm.allowedPrefixes || ''} onChange={(e) => setSupersedeForm({ ...supersedeForm, allowedPrefixes: e.target.value })} />
          <input className="border rounded p-2" value={supersedeForm.messageStandard || ''} onChange={(e) => setSupersedeForm({ ...supersedeForm, messageStandard: e.target.value })} />
          <input className="border rounded p-2" value={supersedeForm.plantLocationId || ''} onChange={(e) => setSupersedeForm({ ...supersedeForm, plantLocationId: e.target.value })} />
        </div>
        <div className="grid md:grid-cols-2 gap-2">
          <select
            className="border rounded p-2"
            value={parseRegulatoryScopeCsv(supersedeRegulatoryScopeCsv)[0] || ''}
            onChange={(e) => setSupersedeRegulatoryScopeCsv(e.target.value)}
          >
            <option value="">Regulatory Scope</option>
            {REGULATORY_SCOPES.map((scope) => (
              <option key={scope} value={scope}>{scope}</option>
            ))}
          </select>
          <input
            className="border rounded p-2"
            placeholder="Regulatory Scope (CSV)"
            value={supersedeRegulatoryScopeCsv}
            onChange={(e) => setSupersedeRegulatoryScopeCsv(e.target.value)}
          />
        </div>
        <TransitionButton
          label="Supersede"
          transition="supersede"
          allowed={allowedTransitions}
          allowedRoles={['SystemAdmin', 'SystemOwner']}
          onExecute={async ({ headers }) => {
            await supersedeMut.mutateAsync({
              headers,
              payload: {
                ...supersedeForm,
                regulatoryScope: parseRegulatoryScopeCsv(supersedeRegulatoryScopeCsv),
              },
            });
          }}
        />
        {supersedeMut.isError && <div className="text-red-600">Supersede failed</div>}
      </div>
    </div>
  );
}
