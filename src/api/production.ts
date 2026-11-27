/**
 * Data model v2 API (service port step 2): locations, lots, work orders, serial pools.
 *
 * The backend is authoritative: lifecycle rules, tenant scope, signatures and audit are
 * enforced by the API and the database. These helpers only move data; screens offer the
 * next steps the API returns in `allowedTransitions`.
 */
import { apiClient } from './apiClient';
import { createIdempotencyKey } from './idempotency';
import type { ESignPayload } from '../shared/esign/useESignModal';
import { esignHeaders } from '../shared/esign/useESignModal';

export type LocationType = 'MANUFACTURING_SITE' | 'PACKAGING_SITE' | 'WAREHOUSE' | 'DISTRIBUTION_CENTER' | 'OTHER';
export const LOCATION_TYPES: LocationType[] = ['MANUFACTURING_SITE', 'PACKAGING_SITE', 'WAREHOUSE', 'DISTRIBUTION_CENTER', 'OTHER'];

export interface Location {
  id: string;
  tenantKey: string;
  companyId: string;
  companyName?: string;
  name: string;
  locationType: LocationType;
  gln: string;
  sgln?: string | null;
  street?: string | null;
  city?: string | null;
  stateProvince?: string | null;
  postalCode?: string | null;
  countryCode: string;
  isActive: boolean;
  inUse?: boolean;
}

export interface LocationCreate {
  companyId: string;
  name: string;
  locationType: LocationType;
  gln: string;
  sgln?: string;
  street?: string;
  city?: string;
  stateProvince?: string;
  postalCode?: string;
  countryCode: string;
}

export type LotStatus = 'OPEN' | 'RELEASED' | 'BLOCKED' | 'RECALLED' | 'WITHDRAWN';

export interface LotHistoryEntry {
  fromStatus: string | null;
  toStatus: string;
  reason?: string | null;
  occurredAt: string;
  correlationId?: string | null;
  actor: string;
  signerFullName?: string | null;
  signatureMeaning?: string | null;
  signedAt?: string | null;
}

export interface LotTransition { toStatus: LotStatus; requiresReason: boolean; meanings: string[] }

export interface Lot {
  id: string;
  productId: string;
  productName?: string;
  gtin?: string;
  lotNumber: string;
  expiryDate: string;
  manufacturingDate?: string | null;
  status: LotStatus;
  statusReason?: string | null;
  expired?: boolean;
  inUse?: boolean;
  createdAt?: string;
  createdBy?: string | null;
  history?: LotHistoryEntry[];
  allowedTransitions?: LotTransition[];
}

export interface LotCreate { productId: string; lotNumber: string; expiryDate: string; manufacturingDate?: string }

export type Market = 'US_DSCSA' | 'EU_FMD' | 'TR_ITS';
export const MARKETS: Market[] = ['US_DSCSA', 'EU_FMD', 'TR_ITS'];

export interface WorkOrderTransition {
  toStatus: string;
  requiresReason: boolean;
  requiresEsignature: boolean;
  signatureMeanings: string[] | null;
  signerRoles: string[] | null;
}

export interface WorkOrderV2 {
  id: string;
  orderNumber: string;
  productId: string;
  productName?: string;
  gtin?: string;
  lotId: string;
  lotNumber?: string;
  lotStatus?: string;
  expiryDate?: string;
  market: Market;
  targetQuantity: number;
  status: string;
  locationId?: string | null;
  locationName?: string | null;
  packagingLineId?: string | null;
  lineCode?: string | null;
  l4ConfigId?: string | null;
  l4SystemId?: string | null;
  reservedUnits: number;
  createdAt?: string;
  serials?: Array<{ level: string; identifierType: string; status: string; count: number }>;
  history?: Array<{
    fromStatus: string | null;
    toStatus: string;
    reasonCode?: string | null;
    occurredAt: string;
    correlationId?: string | null;
    actor: string;
    signerFullName?: string | null;
    signatureMeaning?: string | null;
  }>;
  allowedTransitions?: WorkOrderTransition[];
}

export interface WorkOrderCreateV2 {
  orderNumber: string;
  productId: string;
  lotId: string;
  market: Market;
  targetQuantity: number;
  locationId?: string;
  packagingLineId?: string;
  l4ConfigId?: string;
}

export type PoolSource = 'INTERNAL_RANDOM' | 'INTERNAL_SEQUENTIAL' | 'L4';

export interface SerialPool {
  id: string;
  identifierType: 'SGTIN' | 'SSCC';
  level: 'UNIT' | 'BUNDLE' | 'CASE' | 'PALLET';
  productId?: string | null;
  productName?: string | null;
  gtin?: string | null;
  companyPrefixId?: string | null;
  companyPrefix?: string | null;
  source: PoolSource;
  externalSystemId?: string | null;
  l4SystemId?: string | null;
  minThreshold: number;
  refillQuantity: number;
  isActive: boolean;
  available: number;
  reserved?: number;
  total: number;
  belowThreshold?: boolean;
  replenishments?: Replenishment[];
}

export interface Replenishment {
  id: string;
  requestedQuantity: number;
  receivedQuantity?: number | null;
  status: 'REQUESTED' | 'RECEIVED' | 'PARTIAL' | 'FAILED';
  correlationId?: string | null;
  externalRequestId?: string | null;
  errorMessage?: string | null;
  requestedAt: string;
  completedAt?: string | null;
  requestedBy?: string | null;
  recorded?: number;
}

export interface SerialPoolCreate {
  identifierType: 'SGTIN' | 'SSCC';
  level: 'UNIT' | 'BUNDLE' | 'CASE' | 'PALLET';
  productId?: string;
  companyPrefixId?: string;
  source: PoolSource;
  externalSystemId?: string;
  minThreshold?: number;
  refillQuantity?: number;
}

export interface PoolOptions {
  products: Array<{ id: string; productName: string; gtin: string; materialNumber?: string; status: string }>;
  companyPrefixes: Array<{ id: string; prefix: string; companyName: string }>;
  l4Configs: Array<{ id: string; l4SystemId: string; partnerName: string; marketRegion: string; configVersion: number }>;
}

// ------------------------------------------------------------------ locations
export async function listLocations(opts: { companyId?: string; includeInactive?: boolean } = {}): Promise<Location[]> {
  const params = new URLSearchParams();
  if (opts.companyId) params.set('companyId', opts.companyId);
  if (opts.includeInactive) params.set('includeInactive', 'true');
  const q = params.toString();
  return (await apiClient.get(`/master-data/locations${q ? `?${q}` : ''}`)).data;
}

export async function createLocation(payload: LocationCreate): Promise<Location> {
  return (await apiClient.post('/master-data/locations', payload)).data;
}

export async function setLocationActive(id: string, active: boolean, reason: string): Promise<Location> {
  return (await apiClient.post(`/master-data/locations/${id}/${active ? 'reactivate' : 'deactivate'}`, { reason })).data;
}

// ----------------------------------------------------------------------- lots
export async function listLots(opts: { productId?: string; status?: string } = {}): Promise<Lot[]> {
  const params = new URLSearchParams();
  if (opts.productId) params.set('productId', opts.productId);
  if (opts.status) params.set('status', opts.status);
  const q = params.toString();
  return (await apiClient.get(`/production/lots${q ? `?${q}` : ''}`)).data;
}

export async function getLot(id: string): Promise<Lot> {
  return (await apiClient.get(`/production/lots/${id}`)).data;
}

export async function createLot(payload: LotCreate): Promise<Lot> {
  return (await apiClient.post('/production/lots', payload)).data;
}

/** QA disposition; the signature reason is also the disposition reason. */
export async function changeLotStatus(id: string, status: LotStatus, sig: ESignPayload): Promise<Lot> {
  return (await apiClient.post(`/production/lots/${id}/status`, { status, reason: sig.reason }, { headers: esignHeaders(sig) })).data;
}

// ---------------------------------------------------------------- work orders
export async function listWorkOrdersV2(opts: { status?: string; productId?: string } = {}): Promise<WorkOrderV2[]> {
  const params = new URLSearchParams();
  if (opts.status) params.set('status', opts.status);
  if (opts.productId) params.set('productId', opts.productId);
  const q = params.toString();
  return (await apiClient.get(`/production/work-orders${q ? `?${q}` : ''}`)).data;
}

export async function getWorkOrderV2(id: string): Promise<WorkOrderV2> {
  return (await apiClient.get(`/production/work-orders/${id}`)).data;
}

export async function createWorkOrderV2(payload: WorkOrderCreateV2): Promise<WorkOrderV2> {
  return (await apiClient.post('/production/work-orders', payload)).data;
}

export async function assignWorkOrderLine(id: string, payload: { packagingLineId?: string | null; locationId?: string | null; reason: string }): Promise<WorkOrderV2> {
  return (await apiClient.patch(`/production/work-orders/${id}/line-assignment`, payload)).data;
}

export async function reserveSerials(id: string, poolId: string, quantity: number): Promise<WorkOrderV2> {
  return (await apiClient.post(`/production/work-orders/${id}/reservations`, { poolId, quantity })).data;
}

/** Signed transitions (close / cancel / abort) pass the signature; the signature reason is the transition reason. */
export async function transitionWorkOrderV2(id: string, status: string, sig?: ESignPayload | null): Promise<WorkOrderV2> {
  return (await apiClient.post(
    `/production/work-orders/${id}/transition`,
    sig ? { status, reason: sig.reason } : { status },
    sig ? { headers: esignHeaders(sig) } : undefined,
  )).data;
}

// ---------------------------------------------------------------- serial pools
export async function listSerialPools(): Promise<SerialPool[]> {
  return (await apiClient.get('/production/serial-pools')).data;
}

export async function getSerialPool(id: string): Promise<SerialPool> {
  return (await apiClient.get(`/production/serial-pools/${id}`)).data;
}

export async function getPoolOptions(): Promise<PoolOptions> {
  return (await apiClient.get('/production/serial-pools/options')).data;
}

export async function createSerialPool(payload: SerialPoolCreate): Promise<SerialPool> {
  return (await apiClient.post('/production/serial-pools', payload)).data;
}

export async function setSerialPoolActive(id: string, active: boolean, reason: string): Promise<SerialPool> {
  return (await apiClient.post(`/production/serial-pools/${id}/${active ? 'activate' : 'deactivate'}`, { reason })).data;
}

export const newReplenishmentKey = () => createIdempotencyKey('replenish');

/**
 * Synchronous replenishment. The caller keeps `idempotencyKey` for one user request and
 * reuses it on retry, so a repeated click or a retry after a timeout returns the same
 * request instead of ordering serial numbers twice.
 */
export async function replenishPool(id: string, quantity: number, idempotencyKey: string): Promise<Replenishment> {
  return (await apiClient.post(`/production/serial-pools/${id}/replenish`, { quantity }, { headers: { 'Idempotency-Key': idempotencyKey }, timeout: 60000 })).data;
}

// -------------------------------------------------- choices from other modules
/** Companies of the tenant (id + name only) for the location form. */
export async function listCompanyChoices(): Promise<Array<{ id: string; name: string; isActive: boolean }>> {
  const rows: any[] = (await apiClient.get('/admin/company')).data || [];
  return rows.map((c) => ({ id: c.id, name: c.companyName || c.name || c.companyCode, isActive: c.isActive !== false }));
}

/** Packaging lines of the tenant (NF-02: tenant-scoped) for the work-order form. */
export async function listLineChoices(): Promise<Array<{ id: string; lineCode: string; lineName: string; locationId?: string | null }>> {
  return (await apiClient.get('/settings/packaging-lines')).data || [];
}

/**
 * APPROVED products of the tenant (id, name, GTIN) from the production options endpoint, so
 * supervisors can fill lot / pool / work-order forms without access to the product master.
 */
export async function listProductChoices(): Promise<Array<{ id: string; productName: string; gtin: string; status?: string }>> {
  return (await getPoolOptions()).products || [];
}

// ------------------------------------------------------------- labeling (step 3)
export interface PrintJob {
  id: string;
  jobNumber: string;
  labelLevel: string;
  target: string;
  quantityRequested: number;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  snapshotHash?: string | null;
  templateId?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  completedAt?: string | null;
  createdByName?: string;
  printerName?: string | null;
  labelStatus?: Record<string, number> | null;
  labels?: Array<{ status: string; verificationStatus: string; count: number }>;
}

export interface LinePrinter { id: string; name: string; status: string; locationLine: string; configured: boolean; hasDeviceKey: boolean }

export async function listPrintJobs(workOrderId: string): Promise<PrintJob[]> {
  return (await apiClient.get(`/labeling/work-orders/${workOrderId}/print-jobs`)).data;
}

export async function listLinePrinters(workOrderId: string): Promise<LinePrinter[]> {
  return (await apiClient.get(`/labeling/work-orders/${workOrderId}/printers`)).data;
}

export const newPrintKey = () => createIdempotencyKey('print');

/** Prints unit labels; the caller keeps `idempotencyKey` for one request so a retry never prints twice. */
export async function createPrintJob(workOrderId: string, quantity: number, printerDeviceId: string, idempotencyKey: string): Promise<PrintJob> {
  return (await apiClient.post(`/labeling/work-orders/${workOrderId}/print-jobs`, { quantity, printerDeviceId },
    { headers: { 'Idempotency-Key': idempotencyKey }, timeout: 60000 })).data;
}

export async function completePrintJob(id: string, reason?: string): Promise<PrintJob> {
  return (await apiClient.post(`/labeling/print-jobs/${id}/complete`, reason ? { reason } : {})).data;
}

/** S3-D3: QA destroys all rejected labels of an ended job with one signature (meaning Approved). */
export async function destroyRejectedLabels(jobId: string, sig: ESignPayload): Promise<PrintJob & { destroyed: number }> {
  return (await apiClient.post(`/labeling/print-jobs/${jobId}/destroy-rejected`, { reasonCode: 'PRINT_DEFECT', comment: sig.reason }, { headers: esignHeaders(sig) })).data;
}

// ------------------------------------------------------- aggregation (step 4)
export interface ContainerRow {
  id: string;
  code: string;
  identifierType: 'SGTIN' | 'SSCC';
  level: 'BUNDLE' | 'CASE' | 'PALLET';
  status: string;
  verificationStatus: string;
  closureType?: 'FULL' | 'PARTIAL' | 'MIXED' | null;
  closureSeq: number;
  closedChildCount?: number | null;
  standardChildCount?: number | null;
  containerClosedAt?: string | null;
  parentId?: string | null;
  parentCode?: string | null;
  childCount?: number;
  label?: string | null;
  labelJobStatus?: string | null;
}
export interface ContainerChild { id: string; code: string; level: string; status: string; verificationStatus: string; closureType?: string | null; closedChildCount?: number | null }
export interface ContainerDetail extends ContainerRow {
  orderNumber?: string;
  children: ContainerChild[];
  labels: Array<{ id: string; closureSeq: number; labelKind: string; elementString: string; contentHash: string; isReprint: boolean; reprintReason?: string | null; printedAt: string; printedByName: string; jobNumber?: string; jobStatus?: string; jobError?: string | null }>;
  events: Array<{ action: string; children: number; reasonCode?: string | null; signed: boolean; closureSeq?: number | null; closureType?: string | null; occurredAt: string; actorName?: string }>;
  scans: Array<{ result: string; printGrade?: string | null; closureSeq?: number | null; stationId?: string | null; reason?: string | null; scannedAt: string }>;
}
export interface ClosurePreview { closureType: string | null; childCount: number | null; standardCount: number | null; needsSignature: boolean; blocked?: { code: string; message: string } }
export interface ClosureResult { container: ContainerDetail; replayed?: boolean; printJob: { id: string; jobNumber: string; elementString: string; dispatched: boolean; error?: string | null } }
export interface DecommissionReason { market: string; code: string; description?: string | null; requiresEsignature: boolean; reversible: boolean }

export async function listContainers(workOrderId: string): Promise<{ containers: ContainerRow[]; free: Array<{ level: string; identifierType: string; count: number }> }> {
  return (await apiClient.get(`/aggregation/work-orders/${workOrderId}/containers`)).data;
}
export async function nextContainer(workOrderId: string, level: string, identifierType: string): Promise<ContainerRow> {
  return (await apiClient.get(`/aggregation/work-orders/${workOrderId}/containers/next`, { params: { level, identifierType } })).data;
}
export async function getContainer(id: string): Promise<ContainerDetail> {
  return (await apiClient.get(`/aggregation/containers/${id}`)).data;
}
export async function getClosurePreview(id: string): Promise<ClosurePreview> {
  return (await apiClient.get(`/aggregation/containers/${id}/closure-preview`)).data;
}
export async function packCodes(id: string, codes: string[]): Promise<{ packed: string[]; alreadyPacked: string[]; container: ContainerDetail }> {
  return (await apiClient.post(`/aggregation/containers/${id}/pack`, { codes })).data;
}
export const newContainerKey = () => createIdempotencyKey('container');
/** Closes the container and prints its closure label; PARTIAL / MIXED pass a reason code and the signature. */
export async function closeContainer(id: string, printerDeviceId: string, idempotencyKey: string, signed?: { reasonCode: string; sig: ESignPayload } | null): Promise<ClosureResult> {
  return (await apiClient.post(`/aggregation/containers/${id}/close`,
    { printerDeviceId, ...(signed ? { reasonCode: signed.reasonCode, comment: signed.sig.reason } : {}) },
    { headers: { 'Idempotency-Key': idempotencyKey, ...(signed ? esignHeaders(signed.sig) : {}) }, timeout: 60000 })).data;
}
export async function reprintContainerLabel(id: string, printerDeviceId: string, reason: string, idempotencyKey: string): Promise<ClosureResult> {
  return (await apiClient.post(`/aggregation/containers/${id}/reprint`, { printerDeviceId, reason }, { headers: { 'Idempotency-Key': idempotencyKey }, timeout: 60000 })).data;
}
export async function reopenContainer(id: string, reasonCode: string, sig: ESignPayload): Promise<ContainerDetail> {
  return (await apiClient.post(`/aggregation/containers/${id}/reopen`, { reasonCode, comment: sig.reason }, { headers: esignHeaders(sig) })).data;
}
export async function unpackItem(id: string, reasonCode: string, comment?: string): Promise<ContainerDetail> {
  return (await apiClient.post(`/aggregation/identifiers/${id}/unpack`, { reasonCode, ...(comment ? { comment } : {}) })).data;
}
export async function decommissionItem(id: string, reasonCode: string, comment: string, sig?: ESignPayload | null): Promise<ContainerDetail> {
  return (await apiClient.post(`/aggregation/identifiers/${id}/decommission`, { reasonCode, comment }, sig ? { headers: esignHeaders(sig) } : undefined)).data;
}
export async function listDecommissionReasons(market: string): Promise<DecommissionReason[]> {
  return (await apiClient.get('/aggregation/decommission-reasons', { params: { market } })).data;
}
/** Line clearance (AG-D2): unused, never-printed case / pallet serials of the order go back to their pool. */
export async function releaseUnusedContainers(workOrderId: string, reasonCode: string, comment: string): Promise<{ released: number; codes: string[] }> {
  return (await apiClient.post(`/aggregation/work-orders/${workOrderId}/release-unused-containers`, { reasonCode, ...(comment ? { comment } : {}) })).data;
}
