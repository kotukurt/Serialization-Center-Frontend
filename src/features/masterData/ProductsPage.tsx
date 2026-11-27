import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { createProduct, listAllowedExternalSystems, listCompanies, listProducts } from '../../api/client';
import { AllowedExternalSystem, Company, Product, ProductCreate } from '../../api/types';
import { gtinCheckDigit, validateGtin14 } from '../../shared/gs1';
import { validateNdc } from '../../shared/ndc';

const TARGET_MARKETS = [
  { value: 'TR_ITS', label: 'Türkiye (TR_ITS)' },
  { value: 'EU_FMD', label: 'Avrupa (EU_FMD)' },
  { value: 'US_DSCSA', label: 'ABD (US_DSCSA)' },
  { value: 'GLOBAL', label: 'Global' },
];

const PRODUCT_ENVIRONMENTS = ['DEV', 'TEST', 'QA', 'UAT', 'PROD'];
const PACKAGING_LEVELS = ['UNIT', 'BUNDLE', 'CASE', 'PALLET'] as const;
const ALLOWED_LOOKUP_DEBOUNCE_MS = 150;
type PackagingLevelKey = typeof PACKAGING_LEVELS[number];

type ProductsPageProps = {
  autoLookupMode?: 'auto' | 'manual';
};

export function ProductsPage({ autoLookupMode = 'auto' }: ProductsPageProps) {
  const { data: products, isLoading } = useQuery({ queryKey: ['products'], queryFn: () => listProducts() });
  const { data: companies } = useQuery({ queryKey: ['companies'], queryFn: () => listCompanies() });
  const qc = useQueryClient();
  const [form, setForm] = useState<ProductCreate>({ ownerId: '', productCode: '', gtin: '', name: '', l4ConfigId: '', market: '', productEnvironment: 'PROD' });
  const [bundleGtin, setBundleGtin] = useState('');
  const [levelNdc, setLevelNdc] = useState<Record<PackagingLevelKey, string>>({ UNIT: '', BUNDLE: '', CASE: '', PALLET: '' });
  const [caseSsccPrefix, setCaseSsccPrefix] = useState('');
  const [palletSsccPrefix, setPalletSsccPrefix] = useState('');
  const [palletItemCount, setPalletItemCount] = useState('');
  const [palletItemError, setPalletItemError] = useState<string | null>(null);
  const [filters, setFilters] = useState({ market: '', regulatoryScope: '', gs1CompanyPrefix: '', gln: '', packagingLevel: '', environment: '', messageStandard: '' });
  const [allowed, setAllowed] = useState<AllowedExternalSystem[]>([]);
  const [allowedError, setAllowedError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [allowedChecked, setAllowedChecked] = useState(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [ownerGln, setOwnerGln] = useState('');

  const validateOptionalGtin = (label: string, value?: string) => {
    const raw = String(value || '').trim();
    if (!raw) return null;
    const result = validateGtin14(raw);
    if (result.valid) return null;
    const numeric = raw.replace(/\D/g, '');
    if (numeric.length === 13) {
      const suggested = `${numeric}${gtinCheckDigit(numeric)}`;
      return `${label} must be 14 digits (check digit included). Suggested: ${suggested}`;
    }
    return `${label}: ${result.reason}`;
  };

  const unitGtinError = useMemo(() => validateOptionalGtin('Unit GTIN', form.gtin), [form.gtin]);
  const bundleGtinError = useMemo(() => validateOptionalGtin('Bundle GTIN', bundleGtin), [bundleGtin]);
  const caseGtinError = useMemo(() => validateOptionalGtin('Case GTIN', form.caseGtin), [form.caseGtin]);
  const ndcErrors = useMemo(
    () => PACKAGING_LEVELS.reduce((acc, level) => {
      const result = validateNdc(levelNdc[level]);
      acc[level] = result.valid ? null : result.reason || `${level} NDC is invalid.`;
      return acc;
    }, {} as Record<PackagingLevelKey, string | null>),
    [levelNdc]
  );
  const hasNdcError = PACKAGING_LEVELS.some((level) => Boolean(ndcErrors[level]));

  const syncPalletRatioFromItems = (rawValue: string, nextItemsPerCase?: number) => {
    const trimmed = String(rawValue || '').trim();
    setPalletItemCount(trimmed);
    if (!trimmed) {
      setForm((current) => ({ ...current, casesPerPallet: undefined }));
      setPalletItemError(null);
      return;
    }
    const itemsValue = Number(trimmed);
    const caseSize = Number(nextItemsPerCase || form.itemsPerCase || 0);
    if (!Number.isFinite(itemsValue) || itemsValue <= 0) {
      setForm((current) => ({ ...current, casesPerPallet: undefined }));
      setPalletItemError('Items per pallet must be a positive whole number.');
      return;
    }
    if (!caseSize || caseSize <= 0) {
      setForm((current) => ({ ...current, casesPerPallet: undefined }));
      setPalletItemError('Define boxes per case first so pallet quantity can be converted to cases per pallet.');
      return;
    }
    if (itemsValue % caseSize !== 0) {
      setForm((current) => ({ ...current, casesPerPallet: undefined }));
      setPalletItemError(`Items per pallet must be a multiple of boxes per case (${caseSize}).`);
      return;
    }
    setForm((current) => ({ ...current, casesPerPallet: itemsValue / caseSize }));
    setPalletItemError(null);
  };

  useEffect(() => {
    if (!palletItemCount) return;
    syncPalletRatioFromItems(palletItemCount, form.itemsPerCase);
  }, [form.itemsPerCase]);

  const createMut = useMutation({
    mutationFn: () => {
      const levels = [] as ProductCreate['levels'];
      if (levelNdc.UNIT) {
        levels?.push({
          levelType: 'UNIT',
          packageQuantity: 1,
          ndcInput: levelNdc.UNIT || undefined,
        });
      }
      if (form.itemsPerBundle || bundleGtin || levelNdc.BUNDLE) {
        levels?.push({
          levelType: 'BUNDLE',
          packageQuantity: form.itemsPerBundle,
          bundleGtin: bundleGtin || undefined,
          ndcInput: levelNdc.BUNDLE || undefined,
        });
      }
      if (form.itemsPerCase || caseSsccPrefix || form.caseGtin || levelNdc.CASE) {
        levels?.push({
          levelType: 'CASE',
          packageQuantity: form.itemsPerCase,
          ssccPrefix: caseSsccPrefix || undefined,
          caseGtin: form.caseGtin || undefined,
          ndcInput: levelNdc.CASE || undefined,
        });
      }
      if (form.casesPerPallet || palletSsccPrefix || levelNdc.PALLET) {
        levels?.push({
          levelType: 'PALLET',
          packageQuantity: form.casesPerPallet,
          ssccPrefix: palletSsccPrefix || undefined,
          ndcInput: levelNdc.PALLET || undefined,
        });
      }
      const { l4SystemId: _dropSys, l4ConfigVersion: _dropVer, ...rest } = form;
      const payload: ProductCreate = {
        ...rest,
        gtin: rest.gtin?.trim() || undefined,
        productCode: rest.productCode?.trim() || '',
        description: rest.description || undefined,
        storageCondition: rest.storageCondition || undefined,
        temperatureRange: rest.temperatureRange || undefined,
        caseGtin: rest.caseGtin || undefined,
        companyPrefixValue: rest.companyPrefixValue || undefined,
        levels: levels && levels.length ? levels : undefined,
      };
      return createProduct(payload);
    },
    onSuccess: () => {
      setForm({ ownerId: '', productCode: '', gtin: '', name: '', l4ConfigId: '', market: '', productEnvironment: 'PROD' });
      setBundleGtin('');
      setLevelNdc({ UNIT: '', BUNDLE: '', CASE: '', PALLET: '' });
      setCaseSsccPrefix('');
      setPalletSsccPrefix('');
      setPalletItemCount('');
      setPalletItemError(null);
      setCreateError(null);
      qc.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (error) => {
      const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setCreateError(message || 'Create failed');
    },
  });
  const allowedMut = useMutation({
    mutationFn: () => listAllowedExternalSystems(filters),
    onSuccess: (data) => {
      setAllowed(data);
      setAllowedError(null);
      setAllowedChecked(true);
    },
    onError: () => {
      setAllowedError('Failed to load allowed L4 configs');
      setAllowedChecked(true);
    },
  });
  const selected = allowed.find((item) => (item.id ?? item.l4SystemId) === form.l4ConfigId);
  const canAutoFind = Boolean(filters.market && filters.environment && (filters.gln || filters.gs1CompanyPrefix));
  const autoLookupEnabled = autoLookupMode === 'auto';
  const triggerAllowedLookup = () => {
    if (!canAutoFind || allowedMut.isPending) return;
    setAllowedChecked(false);
    allowedMut.mutate();
  };
  useEffect(() => {
    const company = companies?.find((item: Company) => item.id === form.ownerId);
    const companyGln = company?.companyGln || company?.gln || '';
    setOwnerGln(companyGln);
    setFilters((prev) => ({
      ...prev,
      gln: companyGln,
      market: company?.marketRegion || prev.market,
    }));
  }, [companies, form.ownerId]);
  useEffect(() => {
    setFilters((prev) => ({ ...prev, market: form.market || '' }));
  }, [form.market]);
  useEffect(() => {
    setFilters((prev) => ({ ...prev, environment: form.productEnvironment || '' }));
  }, [form.productEnvironment]);
  useEffect(() => {
    setFilters((prev) => ({ ...prev, gs1CompanyPrefix: form.companyPrefixValue || '' }));
  }, [form.companyPrefixValue]);
  useEffect(() => {
    if (!autoLookupEnabled || !canAutoFind) return;
    const timeoutId = window.setTimeout(() => {
      triggerAllowedLookup();
    }, ALLOWED_LOOKUP_DEBOUNCE_MS);
    return () => window.clearTimeout(timeoutId);
  }, [autoLookupEnabled, canAutoFind, filters.market, filters.environment, filters.gln, filters.gs1CompanyPrefix]);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Products</h1>
      <div className="card space-y-2 text-sm">
        <div className="font-semibold">Create product</div>
        <div className="grid md:grid-cols-3 gap-2">
          <select
            className="border rounded p-2"
            aria-label="Owner"
            value={form.ownerId}
            onChange={(e) => {
              const value = e.target.value;
              const company = companies?.find((item: Company) => item.id === value);
              setForm({
                ...form,
                ownerId: value,
                manufacturer: company?.companyName || form.manufacturer,
                market: company?.marketRegion || form.market,
              });
            }}
          >
            <option value="">Owner</option>
            {companies?.map((company: Company) => (
              <option key={company.id} value={company.id}>{company.companyName} ({company.companyPrefix || company.companyCode})</option>
            ))}
          </select>
          {!companies?.length && (
            <input
              className="border rounded p-2"
              placeholder="Owner ID"
              value={form.ownerId}
              onChange={(e) => setForm({ ...form, ownerId: e.target.value })}
            />
          )}
        </div>
        {ownerGln && (
          <div className="grid md:grid-cols-3 gap-2">
            <input className="border rounded p-2 bg-slate-50" value={ownerGln} disabled aria-label="Owner GLN" />
            <div className="text-xs text-slate-500 flex items-center">Owner GLN otomatik dolduruldu</div>
          </div>
        )}
        <div className="grid md:grid-cols-3 gap-2">
          <div className="space-y-1">
            <input
              className="border rounded p-2"
              placeholder="Product Code (müşteri kodu, GTIN değil)"
              value={form.productCode}
              onChange={(e) => setForm({ ...form, productCode: e.target.value })}
            />
            <div className="text-xs text-slate-500">Internal Material Number.</div>
          </div>
          <div className="space-y-1">
            <input
              className="border rounded p-2"
              placeholder="Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <div className="text-xs text-slate-500">Product Market Name.</div>
          </div>
        </div>
        <div className="grid md:grid-cols-3 gap-2">
          <select
            className="border rounded p-2"
            aria-label="Market"
            value={form.market}
            onChange={(e) => {
              const value = e.target.value;
              setForm({ ...form, market: value });
            }}
          >
            <option value="">Market</option>
            {TARGET_MARKETS.map((market) => (
              <option key={market.value} value={market.value}>{market.label}</option>
            ))}
          </select>
          <select
            className="border rounded p-2"
            aria-label="Environment"
            value={form.productEnvironment || ''}
            onChange={(e) => {
              const value = e.target.value;
              setForm({ ...form, productEnvironment: value });
            }}
          >
            <option value="">Environment</option>
            {PRODUCT_ENVIRONMENTS.map((env) => (
              <option key={env} value={env}>{env}</option>
            ))}
          </select>
          <input
            className="border rounded p-2"
            placeholder="Description (opt)"
            value={form.description || ''}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>
        <div className="grid md:grid-cols-3 gap-2">
          <input
            className="border rounded p-2"
            placeholder="Storage condition (opt)"
            value={form.storageCondition || ''}
            onChange={(e) => setForm({ ...form, storageCondition: e.target.value })}
          />
          <input
            className="border rounded p-2"
            placeholder="Temperature range (opt)"
            value={form.temperatureRange || ''}
            onChange={(e) => setForm({ ...form, temperatureRange: e.target.value })}
          />
          <div className="flex items-center gap-4 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(form.coldChainRequired)}
                onChange={(e) => setForm({ ...form, coldChainRequired: e.target.checked })}
              />
              Cold chain required
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(form.lightSensitive)}
                onChange={(e) => setForm({ ...form, lightSensitive: e.target.checked })}
              />
              Light sensitive
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(form.doNotFreeze)}
                onChange={(e) => setForm({ ...form, doNotFreeze: e.target.checked })}
              />
              Do not freeze
            </label>
          </div>
        </div>
        <div className="border rounded p-3 space-y-2">
          <div className="font-semibold text-sm">Packaging levels</div>
          <div className="text-xs text-slate-600">Levels are fixed (UNIT/BUNDLE/CASE/PALLET). Enter absolute quantities for each parent level. BUNDLE = number of UNIT boxes in one bundle, CASE = total number of UNIT boxes in one case, PALLET = total number of UNIT boxes on one pallet. If bundle is used, bundles per case are derived automatically from CASE boxes divided by BUNDLE boxes.</div>
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="text-left">Level</th>
                <th className="text-left">Contained quantity</th>
                <th className="text-left">GTIN</th>
                <th className="text-left">SSCC prefix</th>
                <th className="text-left">NDC</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t">
                <td className="py-2">UNIT (Box)</td>
                <td>1</td>
                <td>
                  <input
                    className="border rounded p-2 w-full"
                    placeholder="Unit GTIN (opt)"
                    value={form.gtin || ''}
                    onChange={(e) => setForm({ ...form, gtin: e.target.value })}
                  />
                </td>
                <td>—</td>
                <td>
                  <input
                    className="border rounded p-2 w-full"
                    placeholder="Unit NDC"
                    value={levelNdc.UNIT}
                    onChange={(e) => setLevelNdc({ ...levelNdc, UNIT: e.target.value })}
                  />
                </td>
              </tr>
              <tr className="border-t">
                <td className="py-2">BUNDLE</td>
                <td>
                  <input
                    className="border rounded p-2 w-full"
                    placeholder="Boxes per bundle"
                    value={form.itemsPerBundle?.toString() || ''}
                    onChange={(e) => setForm({ ...form, itemsPerBundle: e.target.value ? Number(e.target.value) : undefined })}
                  />
                  <div className="mt-1 text-[11px] text-slate-500">How many UNIT boxes are packed into one bundle.</div>
                </td>
                <td>
                  <input
                    className="border rounded p-2 w-full"
                    placeholder="Bundle GTIN"
                    value={bundleGtin}
                    onChange={(e) => setBundleGtin(e.target.value)}
                  />
                </td>
                <td>—</td>
                <td>
                  <input
                    className="border rounded p-2 w-full"
                    placeholder="Bundle NDC"
                    value={levelNdc.BUNDLE}
                    onChange={(e) => setLevelNdc({ ...levelNdc, BUNDLE: e.target.value })}
                  />
                </td>
              </tr>
              <tr className="border-t">
                <td className="py-2">CASE</td>
                <td>
                  <input
                    className="border rounded p-2 w-full"
                    placeholder="Boxes per case"
                    value={form.itemsPerCase?.toString() || ''}
                    onChange={(e) => setForm({ ...form, itemsPerCase: e.target.value ? Number(e.target.value) : undefined })}
                  />
                  <div className="mt-1 text-[11px] text-slate-500">Total UNIT boxes inside one case, not bundles per case.</div>
                </td>
                <td>
                  <input
                    className="border rounded p-2 w-full"
                    placeholder="Case GTIN"
                    value={form.caseGtin || ''}
                    onChange={(e) => setForm({ ...form, caseGtin: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    className="border rounded p-2 w-full"
                    placeholder="Case SSCC prefix"
                    value={caseSsccPrefix}
                    onChange={(e) => setCaseSsccPrefix(e.target.value)}
                  />
                </td>
                <td>
                  <input
                    className="border rounded p-2 w-full"
                    placeholder="Case NDC"
                    value={levelNdc.CASE}
                    onChange={(e) => setLevelNdc({ ...levelNdc, CASE: e.target.value })}
                  />
                </td>
              </tr>
              <tr className="border-t">
                <td className="py-2">PALLET</td>
                <td>
                  <input
                    className="border rounded p-2 w-full"
                    placeholder="Items per pallet"
                    value={palletItemCount}
                    onChange={(e) => syncPalletRatioFromItems(e.target.value)}
                  />
                  <div className="mt-1 text-[11px] text-slate-500">Total UNIT boxes on one pallet. The system derives cases per pallet from boxes per case.</div>
                  {palletItemError ? <div className="mt-1 text-[11px] text-red-600">{palletItemError}</div> : null}
                </td>
                <td>—</td>
                <td>
                  <input
                    className="border rounded p-2 w-full"
                    placeholder="Pallet SSCC prefix"
                    value={palletSsccPrefix}
                    onChange={(e) => setPalletSsccPrefix(e.target.value)}
                  />
                </td>
                <td>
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
          <div className="grid md:grid-cols-3 gap-2">
            <input
              className="border rounded p-2"
              placeholder="Company prefix (opt)"
              value={form.companyPrefixValue || ''}
              onChange={(e) => setForm({ ...form, companyPrefixValue: e.target.value })}
            />
          </div>
        </div>
        <div className="border rounded p-3 space-y-2">
          <div className="font-semibold text-sm">Allowed L4 configuration</div>
          <div className="text-xs text-slate-600">Governed seçim. Sadece APPROVED + ACTIVE L4 config’ler market/env/prefix eşleşmesiyle listelenir.</div>
          <div className="text-xs text-slate-500">Market + Environment + (GLN veya GS1 prefix) dolduğunda otomatik tarar.</div>
          <div className="grid md:grid-cols-3 gap-2">
            <select className="border rounded p-2" aria-label="Filter market" value={filters.market} onChange={(e) => setFilters({ ...filters, market: e.target.value })}>
              <option value="">Market</option>
              {TARGET_MARKETS.map((market) => (
                <option key={market.value} value={market.value}>{market.label}</option>
              ))}
            </select>
            <select className="border rounded p-2" aria-label="Filter environment" value={filters.environment} onChange={(e) => setFilters({ ...filters, environment: e.target.value })}>
              <option value="">Environment</option>
              {PRODUCT_ENVIRONMENTS.map((env) => (
                <option key={env} value={env}>{env}</option>
              ))}
            </select>
            <input className="border rounded p-2" placeholder="Message standard" value={filters.messageStandard} onChange={(e) => setFilters({ ...filters, messageStandard: e.target.value })} />
          </div>
          <div className="grid md:grid-cols-3 gap-2">
            <input className="border rounded p-2" placeholder="GS1 prefix (allowed prefixes)" value={filters.gs1CompanyPrefix} onChange={(e) => setFilters({ ...filters, gs1CompanyPrefix: e.target.value })} />
            <input className="border rounded p-2" placeholder="GLN" value={filters.gln} onChange={(e) => setFilters({ ...filters, gln: e.target.value })} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!canAutoFind || allowedMut.isPending}
              onClick={triggerAllowedLookup}
            >
              {allowedMut.isPending ? 'Loading allowed configs…' : 'Find allowed L4 configs'}
            </button>
            <div className="text-xs text-slate-500">Use this to refresh governed L4 matches after changing Market, Environment, GLN, or GS1 prefix.</div>
          </div>
          <button className="text-xs text-slate-500 underline" onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}>
            {showAdvancedFilters ? 'Hide advanced filters' : 'Show advanced filters'}
          </button>
          {showAdvancedFilters && (
            <div className="grid md:grid-cols-3 gap-2">
              <select className="border rounded p-2" value={filters.regulatoryScope} onChange={(e) => setFilters({ ...filters, regulatoryScope: e.target.value })}>
                <option value="">Regulatory scope</option>
                <option value="TR_ITS">TR_ITS</option>
                <option value="EU_FMD">EU_FMD</option>
                <option value="DSCSA">DSCSA</option>
                <option value="ANVISA">ANVISA</option>
              </select>
              <input className="border rounded p-2" placeholder="Packaging level" value={filters.packagingLevel} onChange={(e) => setFilters({ ...filters, packagingLevel: e.target.value })} />
            </div>
          )}
          {allowedError && <div className="text-red-600 text-xs">{allowedError}</div>}
          {allowedChecked && !allowedError && !allowed.length && (
            <div className="text-xs text-slate-500">
              No allowed L4 configs found. Check Market/Environment ve GLN ya da GS1 prefix, APPROVED + ACTIVE L4 ile eşleşmeli.
            </div>
          )}
          <div className="grid md:grid-cols-2 gap-2">
            <select
              className="border rounded p-2"
              aria-label="Allowed L4 config"
              value={form.l4ConfigId}
              onChange={(e) => {
                const value = e.target.value;
                const match = allowed.find((item) => (item.id ?? item.l4SystemId) === value);
                setForm({
                  ...form,
                  l4ConfigId: value,
                  l4SystemId: match?.l4SystemId,
                  l4ConfigVersion: match?.configVersion,
                });
              }}
            >
              <option value="">Select allowed L4 config</option>
              {allowed.map((item) => {
                const id = item.id ?? item.l4SystemId;
                const label = `${item.partnerName} (${item.l4SystemId}) v${item.configVersion ?? '—'}`;
                return <option key={id} value={id}>{label}</option>;
              })}
            </select>
            <div className="text-xs text-slate-600">
              {selected ? `Scope ${selected.marketRegion || '—'} | Env ${selected.environment || '—'} | Status ${selected.approvalStatus || '—'}` : 'Select a governed L4 config to continue.'}
            </div>
          </div>
        </div>
        <button
          className="btn btn-primary"
          disabled={!form.ownerId || !form.productCode || !form.name || !form.market || !form.l4ConfigId || createMut.isLoading || Boolean(unitGtinError || bundleGtinError || caseGtinError || hasNdcError)}
          onClick={() => {
            const errors = [
              unitGtinError,
              bundleGtinError,
              caseGtinError,
              ...PACKAGING_LEVELS.map((level) => ndcErrors[level]),
            ].filter(Boolean) as string[];
            if (errors.length) {
              setCreateError(errors.join(' | '));
              return;
            }
            setCreateError(null);
            createMut.mutate();
          }}
        >
          Create
        </button>
        {createError && <div className="text-red-600">{createError}</div>}
        {unitGtinError && <div className="text-xs text-red-600">Unit GTIN: {unitGtinError}</div>}
        {bundleGtinError && <div className="text-xs text-red-600">Bundle GTIN: {bundleGtinError}</div>}
        {caseGtinError && <div className="text-xs text-red-600">Case GTIN: {caseGtinError}</div>}
        {PACKAGING_LEVELS.filter((level) => ndcErrors[level]).map((level) => (
          <div key={level} className="text-xs text-red-600">{level} NDC: {ndcErrors[level]}</div>
        ))}
      </div>
      <div className="card">
        <table className="w-full text-sm">
          <thead><tr><th className="text-left">Name</th><th className="text-left">Product Code</th><th className="text-left">Status</th><th className="text-left">Config Version</th><th className="text-left">Created</th></tr></thead>
          <tbody>
            {isLoading && <tr><td className="py-2" colSpan={5}>Loading…</td></tr>}
            {!isLoading && products?.map((p: Product) => (
              <tr key={p.id} className="border-t">
                <td className="py-2"><Link className="text-blue-600" to={`/products/${p.id}`}>{p.name || p.productName}</Link></td>
                <td>{p.productCode || p.gtin || p.materialNumber}</td>
                <td>{p.status}</td>
                <td>{p.l4ConfigVersion ?? '—'}</td>
                <td>{p.createdAt ? p.createdAt.slice(0, 10) : '—'}</td>
              </tr>
            ))}
            {!isLoading && !products?.length && <tr><td className="py-2" colSpan={5}>No products</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
