import { z } from 'zod';
import { apiClient, postWithIdempotency } from './apiClient';
import {
  AggregationEventSchema,
  AvailableSsccSchema,
  SnPoolSchema,
  SnReplenishJobSchema,
  SnJobMode,
  SnJobGroupSchema,
  SnIdentifierSchema,
  DecommissionRequest,
  DecommissionResponseSchema,
  ExternalSystemCreate,
  ExternalSystemSchema,
  ExternalSystemUpdate,
  AllowedExternalSystemSchema,
  HuNodeSchema,
  OperationsHuTreeSchema,
  MappingProfileCreate,
  MappingProfileSchema,
  ProductCreate,
  ProductSchema,
  ProductUpdate,
  ReplaceItemResponse,
  ReplaceItemResponseSchema,
  SampleItemRequest,
  SampleItemResponse,
  SampleItemResponseSchema,
  ReplaceItemRequest,
  ShipmentCreate,
  ShipmentCompleteResponse,
  ShipmentCompleteResponseSchema,
  ShipmentOrderCloseResponse,
  ShipmentOrderCloseResponseSchema,
  ShipmentOrderDraft,
  ShipmentOrderDraftCreate,
  ShipmentOrderDraftSchema,
  ShipmentOrderScanResponse,
  ShipmentOrderScanResponseSchema,
  ShipmentRequeueResponse,
  ShipmentRequeueResponseSchema,
  ShipmentSchema,
  WorkOrderCreate,
  WorkOrderSchema,
  PackagingLineSchema,
  ExternalSystem,
  AllowedExternalSystem,
  Product,
  MappingProfile,
  WorkOrder,
  Company,
  CompanyCreate,
  CompanyUpdate,
  PackagingLine,
  CompanySchema,
  TradingPartner,
  TradingPartnerCreate,
  TradingPartnerSchema,
  TradingPartnerUpdate,
  AuthorizationBasis,
  AuthorizationBasisSchema,
  PartnerAuthorizationRequest,
  AiModule,
  AiModuleSchema,
  DeviationDraft,
  DeviationDraftSchema,
  CreateDeviationDraftPayload,
  HuNode,
  AggregationEvent,
  Shipment,
  AvailableSscc,
  ProductStatus,
  SnPool,
  SnReplenishJob,
  SnJobGroup,
  SnIdentifier,
  SnIdentifierFacets,
  SnIdentifierFacetsSchema,
  PrintLabelLevel,
  PrintJob,
  PrintJobStatus,
  ReconciliationRun,
  ReconciliationRunSchema,
  PrintJobCreateResponse,
  VerificationResult,
  VerificationResultSchema,
  ScanVerificationResult,
  ScanVerificationResultSchema,
  SerialSummary,
  SerialSummarySchema,
  PrintJobDispatchResponse,
  PrintJobDispatchResponseSchema,
  PrintJobCreatePayload,
  PrintJobCreateResponseSchema,
  OperationScanAction,
  OperationScanResponse,
  OperationScanResponseSchema,
  WorkOrderVerifyPayload,
  WorkOrderVerifyDeviationPayload,
  VerifyDeviationResponseSchema,
  VerifyDeviationResponse,
} from './types';
import type { ESignPayload } from '../shared/esign/useESignModal';

// -------- Products --------
export async function listProducts(): Promise<Product[]> {
  const res = await apiClient.get('/master-data/products');
  return ProductSchema.array().parse(res.data);
}

export async function listPackagingLines(options?: { includeInactive?: boolean }): Promise<PackagingLine[]> {
  const params = new URLSearchParams();
  if (options?.includeInactive) {
    params.set('includeInactive', 'true');
  }
  const query = params.toString();
  const res = await apiClient.get(`/settings/packaging-lines${query ? `?${query}` : ''}`);
  return PackagingLineSchema.array().parse(res.data);
}

export async function getProduct(id: string): Promise<Product> {
  const res = await apiClient.get(`/master-data/products/${id}`);
  return ProductSchema.parse(res.data);
}

export async function createProduct(payload: ProductCreate): Promise<Product> {
  const res = await apiClient.post('/master-data/products', payload);
  return ProductSchema.parse(res.data);
}

export async function updateProduct(id: string, payload: ProductUpdate): Promise<Product> {
  const res = await apiClient.patch(`/master-data/products/${id}`, payload);
  return ProductSchema.parse(res.data);
}

export async function setProductStatus(id: string, payload: { status: ProductStatus; reason?: string; esign?: Record<string, string> }): Promise<Product> {
  const res = await apiClient.post(
    `/master-data/products/${id}/status`,
    { status: payload.status, rejectionReason: payload.reason ?? undefined },
    { headers: payload.esign }
  );
  return ProductSchema.parse(res.data);
}

// -------- External Systems --------
export async function listExternalSystems(): Promise<ExternalSystem[]> {
  const res = await apiClient.get('/settings/external-systems');
  return ExternalSystemSchema.array().parse(res.data);
}

export async function getExternalSystem(id: string): Promise<ExternalSystem> {
  const res = await apiClient.get(`/settings/external-systems/${id}`);
  return ExternalSystemSchema.parse(res.data);
}

export async function createExternalSystem(payload: ExternalSystemCreate): Promise<ExternalSystem> {
  const res = await apiClient.post('/settings/external-systems', payload);
  return ExternalSystemSchema.parse(res.data);
}

export async function updateExternalSystem(id: string, payload: ExternalSystemUpdate): Promise<ExternalSystem> {
  const res = await apiClient.patch(`/settings/external-systems/${id}`, payload);
  return ExternalSystemSchema.parse(res.data);
}

export async function submitExternalSystem(id: string, payload: { reason?: string }, headers: Record<string, string>) {
  const res = await postWithIdempotency(`/settings/external-systems/${id}/submit`, payload, headers);
  return ExternalSystemSchema.parse(res.data);
}

export async function approveExternalSystem(
  id: string,
  // NF-01: the signature travels in the X-ESign-* headers (QA only); the body carries no password.
  payload: { reason: string; changeControlRef: string; effectiveFrom?: string; checksum?: string },
  headers: Record<string, string>
) {
  const res = await postWithIdempotency(`/settings/external-systems/${id}/approve`, payload, headers);
  return ExternalSystemSchema.parse(res.data);
}

export async function rejectExternalSystem(
  id: string,
  payload: { reason: string },
  headers: Record<string, string>
) {
  const res = await postWithIdempotency(`/settings/external-systems/${id}/reject`, payload, headers);
  return ExternalSystemSchema.parse(res.data);
}

export async function supersedeExternalSystem(
  id: string,
  payload: ExternalSystemCreate & { reason?: string },
  headers: Record<string, string>
) {
  const res = await postWithIdempotency(`/settings/external-systems/${id}/supersede`, payload, headers);
  return ExternalSystemSchema.parse(res.data);
}

export async function activateExternalSystem(id: string, payload: { reason?: string }, headers: Record<string, string>) {
  const res = await postWithIdempotency(`/settings/external-systems/${id}/activate`, payload, headers);
  return ExternalSystemSchema.parse(res.data);
}

export async function deactivateExternalSystem(id: string, payload: { reason?: string }, headers: Record<string, string>) {
  const res = await postWithIdempotency(`/settings/external-systems/${id}/deactivate`, payload, headers);
  return ExternalSystemSchema.parse(res.data);
}

export async function listAllowedExternalSystems(params: {
  market?: string;
  regulatoryScope?: string;
  gs1CompanyPrefix?: string;
  gln?: string;
  packagingLevel?: string;
  environment?: string;
  messageStandard?: string;
  purpose?: string;
}): Promise<AllowedExternalSystem[]> {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value) search.set(key, value);
  });
  const query = search.toString();
  const url = query ? `/settings/external-systems/allowed?${query}` : '/settings/external-systems/allowed';
  const res = await apiClient.get(url);
  return AllowedExternalSystemSchema.array().parse(res.data);
}

export async function deleteExternalSystem(id: string): Promise<void> {
  await apiClient.delete(`/settings/external-systems/${id}`);
}

// Not in Swagger, kept for UI test button compatibility if backend supports
export async function testExternalSystem(id: string): Promise<ExternalSystem> {
  const res = await apiClient.post(`/settings/external-systems/${id}/test`, {});
  return ExternalSystemSchema.parse(res.data);
}

// -------- Mapping Profiles --------
export async function listMappingProfiles(): Promise<MappingProfile[]> {
  const res = await apiClient.get('/settings/mapping-profiles');
  return MappingProfileSchema.array().parse(res.data);
}

export async function createMappingProfile(payload: MappingProfileCreate): Promise<MappingProfile> {
  const res = await apiClient.post('/settings/mapping-profiles', payload);
  return MappingProfileSchema.parse(res.data);
}

export async function activateMappingProfile(id: string): Promise<MappingProfile[]> {
  const res = await apiClient.post(`/settings/mapping-profiles/${id}/activate`, {});
  return MappingProfileSchema.array().parse(res.data);
}

export async function retireMappingProfile(id: string): Promise<MappingProfile[]> {
  const res = await apiClient.post(`/settings/mapping-profiles/${id}/retire`, {});
  return MappingProfileSchema.array().parse(res.data);
}

// -------- Company Settings --------
export async function listCompanies(): Promise<Company[]> {
  const res = await apiClient.get('/admin/company');
  return CompanySchema.array().parse(res.data);
}

export async function createCompany(payload: CompanyCreate): Promise<Company> {
  const res = await apiClient.post('/admin/company', payload);
  return CompanySchema.parse(res.data);
}

export async function updateCompany(id: string, payload: CompanyUpdate): Promise<Company> {
  const res = await apiClient.patch(`/admin/company/${id}`, payload);
  return CompanySchema.parse(res.data);
}

/** Companies are never deleted: deactivation needs a reason and the record is retained. */
export async function deleteCompany(id: string, reason: string): Promise<Company> {
  const res = await apiClient.delete(`/admin/company/${id}`, { data: { reason } });
  return CompanySchema.parse(res.data);
}

export async function reactivateCompany(id: string, reason: string): Promise<Company> {
  const res = await apiClient.post(`/admin/company/${id}/reactivate`, { reason });
  return CompanySchema.parse(res.data);
}

export async function listTradingPartners(): Promise<TradingPartner[]> {
  const res = await apiClient.get('/admin/trading-partners');
  return TradingPartnerSchema.array().parse(res.data);
}

export async function createTradingPartner(payload: TradingPartnerCreate): Promise<TradingPartner> {
  const res = await apiClient.post('/admin/trading-partners', payload);
  return TradingPartnerSchema.parse(res.data);
}

export async function updateTradingPartner(id: string, payload: TradingPartnerUpdate): Promise<TradingPartner> {
  const res = await apiClient.patch(`/admin/trading-partners/${id}`, payload);
  return TradingPartnerSchema.parse(res.data);
}

/** Deactivates (never deletes) and suspends the partner's authorization. */
export async function deleteTradingPartner(id: string, reason: string): Promise<TradingPartner> {
  const res = await apiClient.delete(`/admin/trading-partners/${id}`, { data: { reason } });
  return TradingPartnerSchema.parse(res.data);
}

export async function reactivateTradingPartner(id: string, reason: string): Promise<TradingPartner> {
  const res = await apiClient.post(`/admin/trading-partners/${id}/reactivate`, { reason });
  return TradingPartnerSchema.parse(res.data);
}

export async function listAuthorizationBases(): Promise<AuthorizationBasis[]> {
  const res = await apiClient.get('/admin/trading-partners/authorization-bases');
  return AuthorizationBasisSchema.array().parse(res.data);
}

/** AUTHORIZE / REVOKE need QA e-signature headers (X-ESign-*); SUSPEND needs a reason. */
export async function changePartnerAuthorization(
  id: string,
  payload: PartnerAuthorizationRequest,
  headers: Record<string, string> = {},
): Promise<TradingPartner> {
  const res = await apiClient.post(`/admin/trading-partners/${id}/authorization`, payload, { headers });
  return TradingPartnerSchema.parse(res.data);
}

// -------- AI Modules --------
export async function listAiModules(): Promise<AiModule[]> {
  const res = await apiClient.get('/admin/ai/modules');
  return AiModuleSchema.array().parse(res.data);
}

export async function getAiModule(key: string): Promise<AiModule> {
  const res = await apiClient.get(`/admin/ai/modules/${key}`);
  return AiModuleSchema.parse(res.data);
}

export async function listDeviationDrafts(workOrderId?: string): Promise<DeviationDraft[]> {
  const query = workOrderId ? `?workOrderId=${encodeURIComponent(workOrderId)}` : '';
  const res = await apiClient.get(`/admin/ai/deviation-drafts${query}`);
  return DeviationDraftSchema.array().parse(res.data);
}

export async function getDeviationDraft(id: string): Promise<DeviationDraft> {
  const res = await apiClient.get(`/admin/ai/deviation-drafts/${id}`);
  return DeviationDraftSchema.parse(res.data);
}

export async function createDeviationDraftFromWorkOrder(
  workOrderId: string,
  payload: CreateDeviationDraftPayload,
  headers: Record<string, string>,
): Promise<DeviationDraft> {
  const res = await postWithIdempotency(`/admin/ai/deviation-drafts/from-work-order/${workOrderId}`, payload, headers);
  return DeviationDraftSchema.parse(res.data);
}

// -------- Work Orders --------
export async function listWorkOrders(filters?: { lineId?: string; executionEligible?: boolean }): Promise<WorkOrder[]> {
  const params = new URLSearchParams();
  if (filters?.lineId) {
    params.set('lineId', filters.lineId);
  }
  if (filters?.executionEligible) {
    params.set('executionEligible', 'true');
  }
  const query = params.toString();
  const res = await apiClient.get(`/work-orders${query ? `?${query}` : ''}`);
  return WorkOrderSchema.array().parse(res.data);
}

export async function listClosedPendingQaWorkOrders(): Promise<WorkOrder[]> {
  const res = await apiClient.get('/work-orders/reporting/closed-pending-qa');
  return WorkOrderSchema.array().parse(res.data);
}

export async function getWorkOrder(id: string): Promise<WorkOrder> {
  const res = await apiClient.get(`/work-orders/${id}`);
  return WorkOrderSchema.parse(res.data);
}

export async function createWorkOrder(payload: WorkOrderCreate): Promise<WorkOrder> {
  const res = await apiClient.post('/work-orders', payload);
  return WorkOrderSchema.parse(res.data?.order || res.data);
}

export async function reassignWorkOrderLine(
  id: string,
  payload: { lineId: string },
  headers: Record<string, string>,
): Promise<WorkOrder> {
  const res = await apiClient.patch(`/work-orders/${id}/line-assignment`, payload, { headers });
  return WorkOrderSchema.parse(res.data);
}

export async function createPrintJob(
  payload: PrintJobCreatePayload,
  options?: { idempotencyKey?: string; headers?: Record<string, string> },
): Promise<PrintJobCreateResponse> {
  const idempotencyKey = options?.idempotencyKey || options?.headers?.['Idempotency-Key'] || crypto.randomUUID();
  const headers = { ...options?.headers, 'Idempotency-Key': idempotencyKey } as Record<string, string>;
  const res = await apiClient.post('/work-orders/print-job', payload, { headers });
  return PrintJobCreateResponseSchema.parse(res.data);
}

export async function createPrintJobCsv(
  payload: { productionOrderId: string; labelLevel?: PrintLabelLevel; quantity?: number },
  options?: { idempotencyKey?: string; headers?: Record<string, string> },
): Promise<{
  jobNo: string;
  snapshotHash: string;
  outputHash: string;
  correlationId: string;
  csvText: string;
  csvUrl: string;
  idempotencyKey: string;
}> {
  const idempotency = options?.idempotencyKey || options?.headers?.['Idempotency-Key'] || crypto.randomUUID();
  const headers = { ...options?.headers, 'Idempotency-Key': idempotency } as Record<string, string>;
  let res: any;
  try {
    res = await apiClient.post('/work-orders/print-job', { ...payload, targetDevice: 'DOWNLOAD_CSV' }, {
      headers,
      responseType: 'blob',
    });
  } catch (error: any) {
    const blob = error?.response?.data;
    if (blob && typeof Blob !== 'undefined' && blob instanceof Blob) {
      try {
        const text = await blob.text();
        if (text) {
          try {
            error.response.data = JSON.parse(text);
          } catch {
            error.response.data = { message: text };
          }
        }
      } catch {
        // Keep original error shape
      }
    }
    throw error;
  }
  const blob: any = res.data;
  const csvText = typeof blob?.text === 'function' ? await blob.text() : String(res.data || '');
  const hasObjectUrl = typeof URL !== 'undefined' && typeof (URL as any).createObjectURL === 'function';
  const csvUrl = hasObjectUrl && blob ? (URL as any).createObjectURL(blob) : '';
  const responseIdempotencyKey = (res.headers['idempotency-key'] as string | undefined) || headers['Idempotency-Key'];
  return {
    jobNo: (res.headers['x-job-no'] as string | undefined) || '',
    snapshotHash: (res.headers['x-snapshot-hash'] as string | undefined) || '',
    outputHash: (res.headers['x-output-hash'] as string | undefined) || (res.headers['x-snapshot-hash'] as string | undefined) || '',
    correlationId: (res.headers['x-correlation-id'] as string | undefined) || '',
    csvText,
    csvUrl,
    idempotencyKey: responseIdempotencyKey,
  };
}

export async function executeOperationScan(
  payload: {
    poNumber: string;
    action: OperationScanAction;
    barcodeData: string;
    parentBarcode?: string;
  },
  options?: { idempotencyKey?: string; headers?: Record<string, string> },
): Promise<OperationScanResponse> {
  const idempotencyKey = options?.idempotencyKey || options?.headers?.['Idempotency-Key'] || crypto.randomUUID();
  const headers = { ...options?.headers, 'Idempotency-Key': idempotencyKey } as Record<string, string>;
  const res = await apiClient.post('/operations/scan', payload, { headers });
  return OperationScanResponseSchema.parse(res.data);
}

export async function closePackaging(
  payload: { poNumber: string; targetLevel?: 'BUNDLE' | 'CASE' | 'PALLET'; parentBarcode?: string },
  headers: Record<string, string>,
) {
  const res = await apiClient.post('/operations/close-packaging', payload, { headers });
  return res.data;
}

export async function openAggregationParent(
  payload: { poNumber: string; targetLevel: 'BUNDLE' | 'CASE' | 'PALLET'; parentBarcode?: string },
  headers?: Record<string, string>,
) {
  const res = await apiClient.post('/operations/parents/open', payload, { headers });
  return res.data;
}

export async function addChildToAggregationParent(
  parentId: string,
  payload: { barcodeData: string },
  headers?: Record<string, string>,
) {
  const res = await apiClient.post(`/operations/parents/${parentId}/children`, payload, { headers });
  return res.data;
}

export async function removeChildFromAggregationParent(
  parentId: string,
  childId: string,
  headers?: Record<string, string>,
) {
  const res = await apiClient.delete(`/operations/parents/${parentId}/children/${childId}`, { headers });
  return res.data;
}

export async function closeAggregationParent(
  parentId: string,
  payload?: { reasonCode?: string },
  headers?: Record<string, string>,
) {
  const res = await apiClient.post(`/operations/parents/${parentId}/close`, payload || {}, { headers });
  return res.data;
}

export async function dispatchPrintJob(
  jobNo: string,
  payload?: Record<string, unknown>,
  headers?: Record<string, string>,
): Promise<PrintJobDispatchResponse> {
  const res = await apiClient.post(`/work-orders/print-job/${jobNo}/dispatch`, payload || {}, { headers });
  return PrintJobDispatchResponseSchema.parse(res.data);
}

export async function verifyWorkOrderSerials(
  payload: WorkOrderVerifyPayload,
  options?: { idempotencyKey?: string; headers?: Record<string, string> },
): Promise<VerificationResult> {
  const idempotencyKey = options?.idempotencyKey || options?.headers?.['Idempotency-Key'] || crypto.randomUUID();
  const headers = { ...options?.headers, 'Idempotency-Key': idempotencyKey } as Record<string, string>;
  const res = await apiClient.post('/work-orders/verify', payload, { headers });
  return VerificationResultSchema.parse(res.data);
}

export async function verifyWorkOrderSerialsDeviation(
  payload: WorkOrderVerifyDeviationPayload,
  options?: { idempotencyKey?: string; headers?: Record<string, string> },
): Promise<VerifyDeviationResponse> {
  const idempotencyKey = options?.idempotencyKey || options?.headers?.['Idempotency-Key'] || crypto.randomUUID();
  const headers = { ...options?.headers, 'Idempotency-Key': idempotencyKey } as Record<string, string>;
  // Backend route: POST /work-orders/:id/verify-deviation (QA_MANAGER, e-signed).
  const res = await apiClient.post(
    `/work-orders/${encodeURIComponent(payload.productionOrderId)}/verify-deviation`,
    payload,
    { headers },
  );
  const parsed = VerifyDeviationResponseSchema.parse(res.data);
  return {
    ...parsed,
    idempotencyKey: parsed.idempotencyKey ?? (res.headers['idempotency-key'] as string | undefined),
  };
}

export async function getDebugSerials(orderId: string) {
  const res = await apiClient.get(`/work-orders/${orderId}/debug-serials`);
  return SerialSummarySchema.parse(res.data) as SerialSummary;
}

export async function getIntegrationPrintJob(jobNo: string) {
  const res = await apiClient.get(`/integration/print-jobs/${jobNo}`, { responseType: 'blob' });
  const blob: any = res.data;
  const csvText = typeof blob?.text === 'function' ? await blob.text() : String(res.data || '');
  const hasObjectUrl = typeof URL !== 'undefined' && typeof (URL as any).createObjectURL === 'function';
  const csvUrl = hasObjectUrl && blob ? (URL as any).createObjectURL(blob) : '';
  return {
    jobNo,
    csvText,
    csvUrl,
    snapshotHash: (res.headers['x-snapshot-hash'] as string | undefined) || '',
    correlationId: (res.headers['x-correlation-id'] as string | undefined) || '',
  };
}

export async function provisionWorkOrder(id: string, headers?: Record<string, string>) {
  const res = await apiClient.post(`/work-orders/${id}/provision`, {}, { headers });
  return res.data;
}

export async function ensurePackagingReservationsWorkOrder(id: string, headers?: Record<string, string>) {
  const res = await apiClient.post(`/work-orders/${id}/ensure-packaging-reservations`, {}, { headers });
  return res.data;
}

export async function postAdhocScan(payload: { code: string; stationId: string; mode?: string }, headers?: Record<string, string>) {
  const res = await apiClient.post('/operations/scan', { ...payload, mode: payload.mode || 'ADHOC' }, { headers });
  return res.data;
}

export async function commissionSerial(
  payload: { serialNumber: string; gtin: string },
  headers?: Record<string, string>,
) {
  const res = await apiClient.post('/operations/commissioning', payload, { headers });
  return res.data;
}

export async function aggregateChildren(
  payload: { orderId: string; childSerials: string[]; targetLevel: 'BUNDLE' | 'CASE' | 'PALLET' },
  headers?: Record<string, string>,
) {
  const res = await apiClient.post('/operations/aggregation', payload, { headers });
  return res.data;
}

export async function scanWorkOrderSerials(
  payload: {
    productionOrderId: string;
    stationId: string;
    mode?: string;
    codes: Array<{ value: string; codeType?: string }>;
  },
  options?: { idempotencyKey?: string; headers?: Record<string, string> },
): Promise<ScanVerificationResult> {
  const idempotencyKey = options?.idempotencyKey || options?.headers?.['Idempotency-Key'] || crypto.randomUUID();
  const headers = { ...options?.headers, 'Idempotency-Key': idempotencyKey } as Record<string, string>;
  const res = await apiClient.post('/operations/scan', { ...payload, mode: payload.mode || 'MANUAL_SCANNER' }, { headers });
  return ScanVerificationResultSchema.parse(res.data);
}

export async function reconcileWorkOrder(id: string, headers?: Record<string, string>): Promise<ReconciliationRun> {
  const res = await apiClient.post(`/work-orders/${id}/reconcile`, {}, { headers });
  return ReconciliationRunSchema.parse(res.data);
}

export async function getReconciliation(id: string): Promise<ReconciliationRun> {
  const res = await apiClient.get(`/work-orders/${id}/reconcile`);
  return ReconciliationRunSchema.parse(res.data);
}

export async function downloadReconciliationPdf(id: string): Promise<{ url: string; blob: Blob }> {
  const res = await apiClient.get(`/work-orders/${id}/reconcile.pdf`, { responseType: 'blob' });
  const blob: any = res.data;
  const hasObjectUrl = typeof URL !== 'undefined' && typeof (URL as any).createObjectURL === 'function';
  const url = hasObjectUrl && blob ? (URL as any).createObjectURL(blob) : '';
  return { url, blob };
}

export async function downloadEndOfBatchRecordPdf(id: string): Promise<{ url: string; blob: Blob }> {
  const res = await apiClient.get(`/work-orders/${id}/end-of-batch-record.pdf`, { responseType: 'blob' });
  const blob: any = res.data;
  const hasObjectUrl = typeof URL !== 'undefined' && typeof (URL as any).createObjectURL === 'function';
  const url = hasObjectUrl && blob ? (URL as any).createObjectURL(blob) : '';
  return { url, blob };
}

export async function downloadEndOfBatchRecordCsv(id: string): Promise<{ url: string; blob: Blob }> {
  const res = await apiClient.get(`/work-orders/${id}/end-of-batch-record.csv`, { responseType: 'blob' });
  const blob: any = res.data;
  const hasObjectUrl = typeof URL !== 'undefined' && typeof (URL as any).createObjectURL === 'function';
  const url = hasObjectUrl && blob ? (URL as any).createObjectURL(blob) : '';
  return { url, blob };
}

export async function qaReleaseWorkOrder(id: string, headers: Record<string, string>) {
  const res = await apiClient.post(`/work-orders/${id}/qa-release`, {}, { headers });
  return WorkOrderSchema.parse(res.data);
}

export async function startWorkOrder(id: string, headers?: Record<string, string>) {
  const res = await apiClient.post(`/work-orders/${id}/start`, {}, { headers });
  return WorkOrderSchema.parse(res.data);
}

export async function pauseWorkOrder(id: string, headers?: Record<string, string>) {
  const res = await apiClient.post(`/work-orders/${id}/pause`, {}, { headers });
  return WorkOrderSchema.parse(res.data);
}

export async function resumeWorkOrder(id: string, headers?: Record<string, string>) {
  const res = await apiClient.post(`/work-orders/${id}/resume`, {}, { headers });
  return WorkOrderSchema.parse(res.data);
}

export async function abortWorkOrder(id: string, headers: Record<string, string>) {
  const res = await apiClient.post(`/work-orders/${id}/abort`, {}, { headers });
  return WorkOrderSchema.parse(res.data);
}

export async function cancelWorkOrder(id: string, headers: Record<string, string>) {
  const res = await apiClient.post(`/work-orders/${id}/cancel`, {}, { headers });
  return WorkOrderSchema.parse(res.data);
}

export async function finalizeWorkOrder(poNumber: string, headers?: Record<string, string>) {
  const res = await apiClient.post(`/serialization/orders/${poNumber}/finalize`, {}, { headers });
  return WorkOrderSchema.parse(res.data);
}

export async function closeWorkOrder(id: string, headers?: Record<string, string>): Promise<WorkOrder> {
  const res = await apiClient.post(`/serialization/orders/${id}/close`, {}, { headers });
  return WorkOrderSchema.parse(res.data);
}

// -------- Aggregation --------
export async function fetchHuTree(): Promise<HuNode[]> {
  const res = await apiClient.get('/aggregation/tree');
  return HuNodeSchema.array().parse(res.data);
}

export async function fetchOperationsHuTree(poNumber: string) {
  const res = await apiClient.get(`/operations/hu-tree/${poNumber}`);
  return OperationsHuTreeSchema.parse(res.data);
}

export async function fetchAggregationEvents(): Promise<AggregationEvent[]> {
  const res = await apiClient.get('/aggregation/events');
  return AggregationEventSchema.array().parse(res.data);
}

export async function addToParent(parentSscc: string, sgtins: string[]) {
  const res = await apiClient.post('/aggregation/add', { parentSscc, sgtins });
  return HuNodeSchema.parse(res.data);
}

export async function removeFromParent(parentSscc: string, sgtins: string[], headers: Record<string, string>) {
  const res = await postWithIdempotency('/aggregation/remove', { parentSscc, sgtins }, headers);
  return HuNodeSchema.parse(res.data);
}

const zodRepackResponse = z.object({ newSscc: z.string(), node: HuNodeSchema });

export async function repack(oldSscc: string, keepSgtins: string[], headers: Record<string, string>) {
  const res = await postWithIdempotency('/aggregation/repack', { oldSscc, keepSgtins }, headers);
  return zodRepackResponse.parse(res.data);
}

export async function moveChildren(fromSscc: string, toSscc: string, sgtins: string[], headers: Record<string, string>) {
  const res = await postWithIdempotency('/aggregation/move', { fromSscc, toSscc, sgtins }, headers);
  return z.object({ from: HuNodeSchema, to: HuNodeSchema }).parse(res.data);
}

// -------- Shipments --------
export async function listShipments(): Promise<Shipment[]> {
  const res = await apiClient.get('/operations/shipments');
  return ShipmentSchema.array().parse(res.data);
}

export async function getShipment(id: string): Promise<Shipment> {
  const res = await apiClient.get(`/operations/shipments/${id}`);
  return ShipmentSchema.parse(res.data);
}

export async function listShipmentDestinations(): Promise<TradingPartner[]> {
  const res = await apiClient.get('/operations/shipments/destinations');
  return TradingPartnerSchema.array().parse(res.data);
}

export async function listAvailableSscc(poNumber: string): Promise<AvailableSscc[]> {
  const query = new URLSearchParams({ poNumber }).toString();
  const res = await apiClient.get(`/operations/shipments/available-sscc?${query}`);
  return AvailableSsccSchema.array().parse(res.data);
}

export async function createShipment(payload: ShipmentCreate, headers?: Record<string, string>): Promise<Shipment> {
  const res = await postWithIdempotency<Shipment>('/operations/shipments', payload, headers || {});
  return ShipmentSchema.parse(res.data);
}

export async function requeueShipment(id: string, channel: 'L4' | 'GOV', headers: Record<string, string>): Promise<ShipmentRequeueResponse> {
  const res = await postWithIdempotency<ShipmentRequeueResponse>(`/operations/shipments/${id}/reporting/requeue`, { channel }, headers);
  return ShipmentRequeueResponseSchema.parse(res.data);
}

export async function completeShipment(id: string, headers: Record<string, string>): Promise<ShipmentCompleteResponse> {
  const res = await postWithIdempotency<ShipmentCompleteResponse>(`/operations/shipments/${id}/complete`, {}, headers);
  return ShipmentCompleteResponseSchema.parse(res.data);
}

export async function createShipmentOrderDraft(payload: ShipmentOrderDraftCreate, headers: Record<string, string>): Promise<ShipmentOrderDraft> {
  const res = await postWithIdempotency<ShipmentOrderDraft>('/operations/shipments/orders', payload, headers);
  return ShipmentOrderDraftSchema.parse(res.data);
}

export async function listShipmentOrders(): Promise<ShipmentOrderDraft[]> {
  const res = await apiClient.get('/operations/shipments/orders');
  return ShipmentOrderDraftSchema.array().parse(res.data);
}

export async function executeShipmentOrderScan(id: string, payload: { barcodeData: string }, headers: Record<string, string>): Promise<ShipmentOrderScanResponse> {
  const res = await postWithIdempotency<ShipmentOrderScanResponse>(`/operations/shipments/orders/${id}/scan`, payload, headers);
  return ShipmentOrderScanResponseSchema.parse(res.data);
}

export async function closeShipmentOrder(id: string, payload: { password: string }, headers: Record<string, string>): Promise<ShipmentOrderCloseResponse> {
  const res = await postWithIdempotency<ShipmentOrderCloseResponse>(`/operations/shipments/orders/${id}/close`, payload, headers);
  return ShipmentOrderCloseResponseSchema.parse(res.data);
}

// -------- Rework --------
export async function decommissionItem(payload: DecommissionRequest, headers: Record<string, string>) {
  const res = await postWithIdempotency('/operations/rework/decommission', payload, headers);
  return DecommissionResponseSchema.parse(res.data);
}

export async function replaceItem(payload: ReplaceItemRequest, headers: Record<string, string>): Promise<ReplaceItemResponse> {
  const res = await postWithIdempotency('/operations/rework/replace-item', payload, headers);
  return ReplaceItemResponseSchema.parse(res.data);
}

export async function sampleItem(payload: SampleItemRequest, headers: Record<string, string>): Promise<SampleItemResponse> {
  const res = await postWithIdempotency('/operations/rework/sample', payload, headers);
  return SampleItemResponseSchema.parse(res.data);
}

// -------- SN Management --------
export async function listSnPools(): Promise<SnPool[]> {
  const res = await apiClient.get('/sn-management/pools');
  return SnPoolSchema.array().parse(res.data);
}

export async function listSnJobGroups(): Promise<SnJobGroup[]> {
  const res = await apiClient.get('/sn-management/job-groups');
  return SnJobGroupSchema.array().parse(res.data);
}

export async function listSnReplenishJobs(): Promise<SnReplenishJob[]> {
  const res = await apiClient.get('/sn-management/jobs');
  return SnReplenishJobSchema.array().parse(res.data);
}

export async function listSnIdentifiers(params: {
  gtin?: string;
  level?: string;
  poId?: string;
  status?: string;
  identifierType?: string;
  limit?: number;
} = {}): Promise<SnIdentifier[]> {
  const search = new URLSearchParams();
  if (params.gtin) search.set('gtin', params.gtin);
  if (params.level) search.set('level', params.level);
  if (params.poId) search.set('poId', params.poId);
  if (params.status) search.set('status', params.status);
  if (params.identifierType) search.set('identifierType', params.identifierType);
  if (params.limit) search.set('limit', String(params.limit));
  const query = search.toString();
  const url = query ? `/sn-management/identifiers?${query}` : '/sn-management/identifiers';
  const res = await apiClient.get(url);
  return SnIdentifierSchema.array().parse(res.data);
}

export async function listSnIdentifierFacets(params: { gtin?: string; level?: string } = {}): Promise<SnIdentifierFacets> {
  const search = new URLSearchParams();
  if (params.gtin) search.set('gtin', params.gtin);
  if (params.level) search.set('level', params.level);
  const query = search.toString();
  const url = query ? `/sn-management/identifiers/facets?${query}` : '/sn-management/identifiers/facets';
  const res = await apiClient.get(url);
  return SnIdentifierFacetsSchema.parse(res.data);
}

export async function createManualSnJobGroup(
  payload: {
    productId: string;
    gtin?: string;
    market: string;
    level: string;
    requestedQty: number;
    reason: string;
    bufferPct?: number | null;
    providerOverride?: string | null;
    runtimeEnv?: string;
    l4SystemId?: string | null;
    l4ConfigVersion?: number | null;
    overrideGtin?: string | null;
    overrideReason?: string | null;
    overrideEsign?: ESignPayload | null;
  },
  headers: Record<string, string>
): Promise<SnJobGroup> {
  const res = await postWithIdempotency('/sn-management/job-groups/manual', payload, headers);
  return SnJobGroupSchema.parse(res.data);
}
