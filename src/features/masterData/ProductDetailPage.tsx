import { useNavigate, useParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getProduct, setProductStatus, updateProduct } from '../../api/client';
import { useESignModal } from '../../shared/esign/useESignModal';
import { TransitionButton } from '../../shared/components/TransitionButton';
import { ProductUpdate } from '../../api/types';
import { validateNdc } from '../../shared/ndc';

const PACKAGING_LEVELS = ['UNIT', 'BUNDLE', 'CASE', 'PALLET'] as const;
type PackagingLevelKey = typeof PACKAGING_LEVELS[number];

export function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['product', id], enabled: !!id, queryFn: () => getProduct(id!) });
  const { modal } = useESignModal();
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [changeReason, setChangeReason] = useState('');
  const [changeControlRef, setChangeControlRef] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<ProductUpdate & { productCode?: string; name?: string }>({});
  const [bundleGtin, setBundleGtin] = useState('');
  const [levelNdc, setLevelNdc] = useState<Record<PackagingLevelKey, string>>({ UNIT: '', BUNDLE: '', CASE: '', PALLET: '' });
  const [caseSsccPrefix, setCaseSsccPrefix] = useState('');
  const [palletSsccPrefix, setPalletSsccPrefix] = useState('');
  const [palletItemCount, setPalletItemCount] = useState('');
  const [palletItemError, setPalletItemError] = useState<string | null>(null);

  const ndcErrors = PACKAGING_LEVELS.reduce((acc, level) => {
    const result = validateNdc(levelNdc[level]);
    acc[level] = result.valid ? null : result.reason || `${level} NDC is invalid.`;
    return acc;
  }, {} as Record<PackagingLevelKey, string | null>);

  const syncPalletRatioFromItems = (rawValue: string, nextItemsPerCase?: number) => {
    const trimmed = String(rawValue || '').trim();
    setPalletItemCount(trimmed);
    if (!trimmed) {
      setEditForm((current) => ({ ...current, casesPerPallet: undefined }));
      setPalletItemError(null);
      return;
    }
    const itemsValue = Number(trimmed);
    const caseSize = Number(nextItemsPerCase || editForm.itemsPerCase || 0);
    if (!Number.isFinite(itemsValue) || itemsValue <= 0) {
      setEditForm((current) => ({ ...current, casesPerPallet: undefined }));
      setPalletItemError('Items per pallet must be a positive whole number.');
      return;
    }
    if (!caseSize || caseSize <= 0) {
      setEditForm((current) => ({ ...current, casesPerPallet: undefined }));
      setPalletItemError('Define boxes per case first so pallet quantity can be converted to cases per pallet.');
      return;
    }
    if (itemsValue % caseSize !== 0) {
      setEditForm((current) => ({ ...current, casesPerPallet: undefined }));
      setPalletItemError(`Items per pallet must be a multiple of boxes per case (${caseSize}).`);
      return;
    }
    setEditForm((current) => ({ ...current, casesPerPallet: itemsValue / caseSize }));
    setPalletItemError(null);
  };

  const resetEditForm = () => {
    if (!data) return;
    setEditForm({
      productCode: data.productCode || data.gtin || data.materialNumber || '',
      name: data.name || data.productName || '',
      description: data.description || '',
      manufacturer: data.manufacturer || '',
      countryOfOrigin: data.countryOfOrigin || '',
      storageCondition: data.storageCondition || '',
      temperatureRange: data.temperatureRange || '',
      coldChainRequired: Boolean(data.coldChainRequired),
      lightSensitive: Boolean(data.lightSensitive),
      doNotFreeze: Boolean(data.doNotFreeze),
      caseGtin: data.caseGtin || '',
      itemsPerBundle: data.itemsPerBundle ?? undefined,
      itemsPerCase: data.itemsPerCase ?? undefined,
      casesPerPallet: data.casesPerPallet ?? undefined,
      companyPrefixValue: data.companyPrefixValue || '',
    });
    const bundle = data.levels?.find((lvl) => lvl.levelType === 'BUNDLE');
    const unit = data.levels?.find((lvl) => lvl.levelType === 'UNIT');
    const caseLevel = data.levels?.find((lvl) => lvl.levelType === 'CASE');
    const palletLevel = data.levels?.find((lvl) => lvl.levelType === 'PALLET');
    setBundleGtin(bundle?.bundleGtin || '');
    setLevelNdc({
      UNIT: unit?.ndcInput || '',
      BUNDLE: bundle?.ndcInput || '',
      CASE: caseLevel?.ndcInput || '',
      PALLET: palletLevel?.ndcInput || '',
    });
    setCaseSsccPrefix(caseLevel?.ssccPrefix || '');
    setPalletSsccPrefix(palletLevel?.ssccPrefix || '');
    setPalletItemCount(
      data.itemsPerCase && data.casesPerPallet
        ? String(Number(data.itemsPerCase) * Number(data.casesPerPallet))
        : ''
    );
    setPalletItemError(null);
    setChangeReason('');
    setChangeControlRef('');
    setEditError(null);
  };

  useEffect(() => {
    if (!data) return;
    resetEditForm();
    setIsEditing(false);
  }, [data]);

  useEffect(() => {
    if (!palletItemCount) return;
    syncPalletRatioFromItems(palletItemCount, editForm.itemsPerCase);
  }, [editForm.itemsPerCase]);

  const statusMut = useMutation({
    mutationFn: async ({ status, headers }: { status: 'APPROVED' | 'REJECTED'; headers: Record<string, string> }) => {
      if (!id) return;
      if (status === 'REJECTED' && !reason.trim()) {
        setReasonError('Reason required to reject');
        return;
      }
      setReasonError(null);
      await setProductStatus(id, { status, reason: status === 'REJECTED' ? reason || undefined : undefined, esign: headers });
    },
    onSuccess: () => {
      setReason('');
      qc.invalidateQueries({ queryKey: ['product', id] });
    },
  });

  const updateMut = useMutation({
    mutationFn: async (payload: ProductUpdate) => {
      if (!id) throw new Error('Missing product id');
      return updateProduct(id, payload);
    },
    onSuccess: () => {
      setIsEditing(false);
      setEditError(null);
      qc.invalidateQueries({ queryKey: ['product', id] });
      qc.invalidateQueries({ queryKey: ['products'] });
    },
    onError: () => {
      setEditError('Update failed');
    },
  });

  if (!data) return <div>Loading…</div>;
  const rejectBlocked = !reason.trim();
  // Approve / reject only DRAFT or PENDING products; APPROVED/REJECTED/RETIRED go back through change control.
  const approveAllowed = data.status === 'DRAFT' || data.status === 'PENDING';
  const rejectAllowed = (data.status === 'DRAFT' || data.status === 'PENDING') && !rejectBlocked;

  const handleSaveEdit = () => {
    const normalize = (value?: string) => (value && value.trim() ? value.trim() : undefined);
    const activeNdcErrors = PACKAGING_LEVELS.filter((level) => ndcErrors[level]).map((level) => `${level} NDC: ${ndcErrors[level]}`);
    if (activeNdcErrors.length) {
      setEditError(activeNdcErrors.join(' | '));
      return;
    }
    const payload: ProductUpdate = {
      productCode: normalize(editForm.productCode),
      name: normalize(editForm.name),
      description: normalize(editForm.description),
      manufacturer: normalize(editForm.manufacturer),
      countryOfOrigin: normalize(editForm.countryOfOrigin),
      storageCondition: normalize(editForm.storageCondition),
      temperatureRange: normalize(editForm.temperatureRange),
      caseGtin: normalize(editForm.caseGtin),
      companyPrefixValue: normalize(editForm.companyPrefixValue),
      coldChainRequired: editForm.coldChainRequired ?? undefined,
      lightSensitive: editForm.lightSensitive ?? undefined,
      doNotFreeze: editForm.doNotFreeze ?? undefined,
      itemsPerBundle: editForm.itemsPerBundle ?? undefined,
      itemsPerCase: editForm.itemsPerCase ?? undefined,
      casesPerPallet: editForm.casesPerPallet ?? undefined,
    };
    const levels: ProductUpdate['levels'] = [];
    if (levelNdc.UNIT) {
      levels.push({ levelType: 'UNIT', packageQuantity: 1, ndcInput: normalize(levelNdc.UNIT) });
    }
    if (editForm.itemsPerBundle || bundleGtin || levelNdc.BUNDLE) {
      levels.push({ levelType: 'BUNDLE', packageQuantity: editForm.itemsPerBundle, bundleGtin: normalize(bundleGtin), ndcInput: normalize(levelNdc.BUNDLE) });
    }
    if (editForm.itemsPerCase || caseSsccPrefix || editForm.caseGtin || levelNdc.CASE) {
      levels.push({ levelType: 'CASE', packageQuantity: editForm.itemsPerCase, ssccPrefix: normalize(caseSsccPrefix), caseGtin: normalize(editForm.caseGtin), ndcInput: normalize(levelNdc.CASE) });
    }
    if (editForm.casesPerPallet || palletSsccPrefix || levelNdc.PALLET) {
      levels.push({ levelType: 'PALLET', packageQuantity: editForm.casesPerPallet, ssccPrefix: normalize(palletSsccPrefix), ndcInput: normalize(levelNdc.PALLET) });
    }
    if (levels.length) {
      payload.levels = levels;
    }
    if (data.status === 'APPROVED') {
      payload.changeReason = normalize(changeReason);
      payload.changeControlRef = normalize(changeControlRef);
      if (!payload.changeReason || !payload.changeControlRef) {
        setEditError('Açıklama ve Change Control numarası zorunlu.');
        return;
      }
    } else {
      if (normalize(changeReason)) payload.changeReason = normalize(changeReason);
      if (normalize(changeControlRef)) payload.changeControlRef = normalize(changeControlRef);
    }
    setEditError(null);
    updateMut.mutate(payload);
  };

  return (
    <div className="space-y-4">
      {modal}
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn btn-ghost text-sm"
          onClick={() => {
            if (window.history.length > 1) {
              navigate(-1);
              return;
            }
            navigate('/products');
          }}
        >
          Back
        </button>
        <h1 className="text-xl font-semibold">Product {data.name}</h1>
      </div>
      <div className="card space-y-2 text-sm">
        <div>ID: {data.id}</div>
        <div>Product Code: {data.productCode || data.gtin || data.materialNumber}</div>
        <div>Owner: {data.ownerId}</div>
        <div>Status: {data.status}{data.version ? ` (version ${data.version})` : ''}</div>
        {data.approvalSignature && (
          <div className="text-xs text-slate-600">
            Approved by {data.approvalSignature.signerFullName} ({data.approvalSignature.meaning}) at {String(data.approvalSignature.signedAt).slice(0, 19).replace('T', ' ')}: {data.approvalSignature.reason}
          </div>
        )}
        {data.status === 'REJECTED' && data.rejectionReason && (
          <div className="text-xs text-red-700">
            Rejected{data.rejectionSignature ? ` by ${data.rejectionSignature.signerFullName}` : ''}: {data.rejectionReason}
          </div>
        )}
        {data.manufacturer && <div>Manufacturer: {data.manufacturer}</div>}
        {data.countryOfOrigin && <div>Origin: {data.countryOfOrigin}</div>}
        {data.description && <div>Description: {data.description}</div>}
        {(data.storageCondition || data.temperatureRange || data.coldChainRequired || data.lightSensitive || data.doNotFreeze) && (
          <div className="border-t pt-2 space-y-1">
            <div className="font-semibold text-sm">Storage & handling</div>
            {data.storageCondition && <div>Storage Condition: {data.storageCondition}</div>}
            {data.temperatureRange && <div>Temperature Range: {data.temperatureRange}</div>}
            {data.coldChainRequired && <div>Cold Chain Required: Yes</div>}
            {data.lightSensitive && <div>Light Sensitive: Yes</div>}
            {data.doNotFreeze && <div>Do Not Freeze: Yes</div>}
          </div>
        )}
        <div className="border-t pt-2 space-y-1">
          <div className="font-semibold text-sm">L4 Configuration</div>
          <div>Config ID: {data.l4ConfigId || '—'}</div>
          <div>System ID: {data.l4SystemId || '—'}</div>
          <div>Config Version: {data.l4ConfigVersion ?? '—'}</div>
          <div>Audit Ref: {data.auditRef || '—'}</div>
          <div>Correlation ID: {data.correlationId || '—'}</div>
        </div>
        <div className="flex flex-wrap gap-2 pt-2 items-start">
          <button
            className="btn btn-secondary"
            onClick={() => {
              if (isEditing) {
                resetEditForm();
              }
              setIsEditing((prev) => !prev);
            }}
          >
            {isEditing ? 'Cancel edit' : 'Edit'}
          </button>
          <TransitionButton
            label="Approve"
            transition="approve"
            allowed={approveAllowed && !isEditing ? ['approve'] : []}
            allowedRoles={['QA']}
            meanings={['Approved']}
            onExecute={async ({ headers }) => {
              await statusMut.mutateAsync({ status: 'APPROVED', headers });
            }}
          />
          <div className="flex flex-col flex-1 min-w-[240px] gap-1">
            <div className="flex gap-2">
              <TransitionButton
                label="Reject"
                transition="reject"
                allowed={rejectAllowed && !isEditing ? ['reject'] : []}
                allowedRoles={['QA']}
                meanings={['Rejected']}
                onExecute={async ({ headers }) => {
                  await statusMut.mutateAsync({ status: 'REJECTED', headers });
                }}
              />
              <input
                className="border rounded p-2 flex-1 min-w-[200px]"
                placeholder="Reason for rejection"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError(null);
                }}
                disabled={isEditing}
              />
            </div>
            {(rejectBlocked || reasonError) && (
              <div className="text-xs text-slate-600">
                {reasonError || 'Enter a reason to enable rejection.'}
              </div>
            )}
          </div>
          {statusMut.isError && <div className="text-red-600">Status update failed</div>}
        </div>
        {isEditing && (
          <div className="border-t pt-3 space-y-3">
            <div className="text-sm font-semibold">Edit master data</div>
            <div className="grid md:grid-cols-2 gap-2">
              <input
                className="border rounded p-2"
                placeholder="Product code"
                value={editForm.productCode || ''}
                onChange={(e) => setEditForm({ ...editForm, productCode: e.target.value })}
              />
              <input
                className="border rounded p-2"
                placeholder="Name"
                value={editForm.name || ''}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              />
            </div>
            <div className="grid md:grid-cols-2 gap-2">
              <input
                className="border rounded p-2"
                placeholder="Description"
                value={editForm.description || ''}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              />
              <input
                className="border rounded p-2"
                placeholder="Manufacturer"
                value={editForm.manufacturer || ''}
                onChange={(e) => setEditForm({ ...editForm, manufacturer: e.target.value })}
              />
            </div>
            <div className="grid md:grid-cols-3 gap-2">
              <input
                className="border rounded p-2"
                placeholder="Country of origin"
                value={editForm.countryOfOrigin || ''}
                onChange={(e) => setEditForm({ ...editForm, countryOfOrigin: e.target.value })}
              />
              <input
                className="border rounded p-2"
                placeholder="Storage condition"
                value={editForm.storageCondition || ''}
                onChange={(e) => setEditForm({ ...editForm, storageCondition: e.target.value })}
              />
              <input
                className="border rounded p-2"
                placeholder="Temperature range"
                value={editForm.temperatureRange || ''}
                onChange={(e) => setEditForm({ ...editForm, temperatureRange: e.target.value })}
              />
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(editForm.coldChainRequired)}
                  onChange={(e) => setEditForm({ ...editForm, coldChainRequired: e.target.checked })}
                />
                Cold chain required
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(editForm.lightSensitive)}
                  onChange={(e) => setEditForm({ ...editForm, lightSensitive: e.target.checked })}
                />
                Light sensitive
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(editForm.doNotFreeze)}
                  onChange={(e) => setEditForm({ ...editForm, doNotFreeze: e.target.checked })}
                />
                Do not freeze
              </label>
            </div>
            <div className="space-y-2">
              <div className="text-sm font-semibold">Packaging levels</div>
              <div className="text-xs text-slate-600">Use absolute parent quantities. BUNDLE = number of UNIT boxes in one bundle, CASE = total number of UNIT boxes in one case, PALLET = total number of UNIT boxes on one pallet. Bundles per case are derived automatically when both BUNDLE and CASE are present.</div>
              <table className="w-full text-sm border">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="text-left px-2 py-1">Level</th>
                    <th className="text-left px-2 py-1">Contained quantity</th>
                    <th className="text-left px-2 py-1">GTIN</th>
                    <th className="text-left px-2 py-1">SSCC prefix</th>
                    <th className="text-left px-2 py-1">NDC</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t">
                    <td className="px-2 py-1">UNIT (Box)</td>
                    <td className="px-2 py-1 text-slate-600">1</td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Unit GTIN"
                        value={editForm.productCode || ''}
                        onChange={(e) => setEditForm({ ...editForm, productCode: e.target.value })}
                      />
                    </td>
                    <td className="px-2 py-1 text-slate-400">—</td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Unit NDC"
                        value={levelNdc.UNIT}
                        onChange={(e) => setLevelNdc({ ...levelNdc, UNIT: e.target.value })}
                      />
                    </td>
                  </tr>
                  <tr className="border-t">
                    <td className="px-2 py-1">BUNDLE</td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Boxes per bundle"
                        value={editForm.itemsPerBundle?.toString() || ''}
                        onChange={(e) => setEditForm({ ...editForm, itemsPerBundle: e.target.value ? Number(e.target.value) : undefined })}
                      />
                      <div className="mt-1 text-[11px] text-slate-500">How many UNIT boxes are packed into one bundle.</div>
                    </td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Bundle GTIN"
                        value={bundleGtin}
                        onChange={(e) => setBundleGtin(e.target.value)}
                      />
                    </td>
                    <td className="px-2 py-1 text-slate-400">—</td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Bundle NDC"
                        value={levelNdc.BUNDLE}
                        onChange={(e) => setLevelNdc({ ...levelNdc, BUNDLE: e.target.value })}
                      />
                    </td>
                  </tr>
                  <tr className="border-t">
                    <td className="px-2 py-1">CASE</td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Boxes per case"
                        value={editForm.itemsPerCase?.toString() || ''}
                        onChange={(e) => setEditForm({ ...editForm, itemsPerCase: e.target.value ? Number(e.target.value) : undefined })}
                      />
                      <div className="mt-1 text-[11px] text-slate-500">Total UNIT boxes inside one case, not bundles per case.</div>
                    </td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Case GTIN"
                        value={editForm.caseGtin || ''}
                        onChange={(e) => setEditForm({ ...editForm, caseGtin: e.target.value })}
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Case SSCC prefix"
                        value={caseSsccPrefix}
                        onChange={(e) => setCaseSsccPrefix(e.target.value)}
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Case NDC"
                        value={levelNdc.CASE}
                        onChange={(e) => setLevelNdc({ ...levelNdc, CASE: e.target.value })}
                      />
                    </td>
                  </tr>
                  <tr className="border-t">
                    <td className="px-2 py-1">PALLET</td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Items per pallet"
                        value={palletItemCount}
                        onChange={(e) => syncPalletRatioFromItems(e.target.value)}
                      />
                      <div className="mt-1 text-[11px] text-slate-500">Total UNIT boxes on one pallet. The system derives cases per pallet from boxes per case.</div>
                      {palletItemError ? <div className="mt-1 text-[11px] text-red-600">{palletItemError}</div> : null}
                    </td>
                    <td className="px-2 py-1 text-slate-400">—</td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Pallet SSCC prefix"
                        value={palletSsccPrefix}
                        onChange={(e) => setPalletSsccPrefix(e.target.value)}
                      />
                    </td>
                    <td className="px-2 py-1">
                      <input
                        className="border rounded p-2 w-full"
                        placeholder="Pallet NDC"
                        value={levelNdc.PALLET}
                        onChange={(e) => setLevelNdc({ ...levelNdc, PALLET: e.target.value })}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="grid md:grid-cols-2 gap-2">
                <input
                  className="border rounded p-2"
                  placeholder="Company prefix"
                  value={editForm.companyPrefixValue || ''}
                  onChange={(e) => setEditForm({ ...editForm, companyPrefixValue: e.target.value })}
                />
              </div>
            </div>
            {data.status === 'APPROVED' && (
              <div className="space-y-2">
                <div className="text-xs text-slate-600">Approved master data düzenlendiğinde kayıt Draft statüsüne döner.</div>
                <div className="grid md:grid-cols-2 gap-2">
                  <input
                    className="border rounded p-2"
                    placeholder="Change Control #"
                    value={changeControlRef}
                    onChange={(e) => setChangeControlRef(e.target.value)}
                  />
                  <input
                    className="border rounded p-2"
                    placeholder="Açıklama / Reason"
                    value={changeReason}
                    onChange={(e) => setChangeReason(e.target.value)}
                  />
                </div>
              </div>
            )}
            <div className="flex gap-2 items-center">
              <button className="btn btn-primary" onClick={handleSaveEdit} disabled={updateMut.isLoading}>
                {updateMut.isLoading ? 'Saving…' : 'Save changes'}
              </button>
              <button
                className="btn"
                onClick={() => {
                  setIsEditing(false);
                  resetEditForm();
                }}
                disabled={updateMut.isLoading}
              >
                Cancel
              </button>
              <div className="text-xs text-slate-600">Kaydettiğinizde statü otomatik olarak Draft kalır.</div>
            </div>
            {editError && <div className="text-red-600 text-sm">{editError}</div>}
            {PACKAGING_LEVELS.filter((level) => ndcErrors[level]).map((level) => (
              <div key={level} className="text-xs text-red-600">{level} NDC: {ndcErrors[level]}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
