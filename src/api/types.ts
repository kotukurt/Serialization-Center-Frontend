import { z } from 'zod';

// ------------ Products (Master Data) ------------
export const ProductStatusSchema = z.enum(['DRAFT', 'APPROVED', 'REJECTED', 'PENDING', 'RETIRED']);

/** Electronic-signature manifestation shown with a signed record (21 CFR 11.50). */
export const SignatureViewSchema = z.object({
  signerFullName: z.string(),
  signerUsername: z.string().optional().nullable(),
  meaning: z.string(),
  reason: z.string().optional().nullable(),
  signedAt: z.string(),
});
export type SignatureView = z.infer<typeof SignatureViewSchema>;
export type ProductStatus = z.infer<typeof ProductStatusSchema>;

export const PackagingLevelTypeSchema = z.enum(['UNIT', 'BUNDLE', 'CASE', 'PALLET']);
export type PackagingLevelType = z.infer<typeof PackagingLevelTypeSchema>;

export const ProductLevelSchema = z.object({
  id: z.string().optional().nullable(),
  levelType: PackagingLevelTypeSchema,
  packageQuantity: z.number().int().optional().nullable(),
  ssccPrefix: z.string().optional().nullable(),
  bundleGtin: z.string().optional().nullable(),
  caseGtin: z.string().optional().nullable(),
  ndcInput: z.string().optional().nullable(),
  ndc11: z.string().optional().nullable(),
  createdAt: z.string().optional().nullable(),
  updatedAt: z.string().optional().nullable(),
}).passthrough();

export const RegulatoryScopeSchema = z.enum(['DSCSA', 'EU_FMD', 'TR_ITS', 'ANVISA']);
export type RegulatoryScope = z.infer<typeof RegulatoryScopeSchema>;

export const ProductSchema = z.object({
  id: z.string(),
  ownerId: z.string().optional().nullable(),
  productCode: z.string().optional().nullable(),
  name: z.string().optional().nullable(),
  productName: z.string().optional().nullable(),
  gtin: z.string().optional().nullable(),
  materialNumber: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  manufacturer: z.string().optional().nullable(),
  countryOfOrigin: z.string().optional().nullable(),
  storageCondition: z.string().optional().nullable(),
  temperatureRange: z.string().optional().nullable(),
  coldChainRequired: z.boolean().optional().nullable(),
  lightSensitive: z.boolean().optional().nullable(),
  doNotFreeze: z.boolean().optional().nullable(),
  market: z.string().optional().nullable(),
  productEnvironment: z.string().optional().nullable(),
  caseGtin: z.string().optional().nullable(),
  itemsPerBundle: z.number().int().optional().nullable(),
  itemsPerCase: z.number().int().optional().nullable(),
  casesPerPallet: z.number().int().optional().nullable(),
  companyPrefixValue: z.string().optional().nullable(),
  levels: z.array(ProductLevelSchema).optional().nullable(),
  l4ConfigId: z.string().optional().nullable(),
  l4SystemId: z.string().optional().nullable(),
  l4ConfigVersion: z.number().int().optional().nullable(),
  l4OverrideApplied: z.boolean().optional().nullable(),
  l4OverrideRef: z.string().optional().nullable(),
  l4OverrideReason: z.string().optional().nullable(),
  l4OverrideByUserId: z.string().optional().nullable(),
  l4OverrideAt: z.string().optional().nullable(),
  l4OverrideConfigId: z.string().optional().nullable(),
  l4OverrideSystemId: z.string().optional().nullable(),
  l4OverrideConfigVersion: z.number().int().optional().nullable(),
  status: ProductStatusSchema,
  version: z.number().int().optional().nullable(),
  markets: z.array(z.string()).optional().nullable(),
  approvedBy: z.string().optional().nullable(),
  approvedAt: z.string().optional().nullable(),
  approvalSignature: SignatureViewSchema.optional().nullable(),
  rejectionReason: z.string().optional().nullable(),
  rejectionSignature: SignatureViewSchema.optional().nullable(),
  createdAt: z.string().optional().nullable(),
  updatedAt: z.string().optional().nullable(),
  auditRef: z.string().optional().nullable(),
  correlationId: z.string().optional().nullable(),
});
export type Product = z.infer<typeof ProductSchema>;

export const ProductCreateSchema = z.object({
  ownerId: z.string(),
  productCode: z.string(),
  gtin: z.string().optional(),
  market: z.string(),
  productEnvironment: z.string().optional(),
  name: z.string(),
  description: z.string().optional(),
  manufacturer: z.string().optional(),
  countryOfOrigin: z.string().optional(),
  storageCondition: z.string().optional(),
  temperatureRange: z.string().optional(),
  coldChainRequired: z.boolean().optional(),
  lightSensitive: z.boolean().optional(),
  doNotFreeze: z.boolean().optional(),
  caseGtin: z.string().optional(),
  itemsPerBundle: z.number().int().optional(),
  itemsPerCase: z.number().int().optional(),
  casesPerPallet: z.number().int().optional(),
  companyPrefixValue: z.string().optional(),
  levels: z.array(ProductLevelSchema).optional(),
  l4ConfigId: z.string(),
  l4SystemId: z.string().optional(),
  l4ConfigVersion: z.number().int().optional(),
});
export type ProductCreate = z.infer<typeof ProductCreateSchema>;

export const ProductUpdateSchema = ProductCreateSchema.partial().extend({
  changeReason: z.string().optional(),
  changeControlRef: z.string().optional(),
});
export type ProductUpdate = z.infer<typeof ProductUpdateSchema>;

// ------------ External Systems (Settings) ------------
export const ExternalSystemSchema = z.object({
  id: z.string().optional(),
  l4SystemId: z.string(),
  providerKey: z.string().optional().nullable(),
  environment: z.string().optional().nullable(),
  systemPurpose: z.string().optional().nullable(),
  configVersion: z.number().int().optional().nullable(),
  approvalStatus: z.enum(['DRAFT', 'PENDING_QA', 'APPROVED', 'REJECTED', 'SUPERSEDED']).optional().nullable(),
  validationStatus: z.enum(['VALIDATED', 'NEEDS_REVALIDATION']).optional().nullable(),
  regulatoryScope: z.array(RegulatoryScopeSchema).optional().nullable(),
  changeControlRef: z.string().optional().nullable(),
  approvedByUserId: z.string().optional().nullable(),
  approvedAt: z.string().optional().nullable(),
  effectiveFrom: z.string().optional().nullable(),
  supersededByConfigId: z.string().optional().nullable(),
  partnerName: z.string(),
  marketRegion: z.string().optional().nullable(),
  endpointUrl: z.string().optional().nullable(),
  endpoints: z.record(z.string()).optional().nullable(),
  protocolType: z.string().optional().nullable(),
  authType: z.string().optional().nullable(),
  credentialRef: z.string().optional().nullable(),
  secretsRef: z.string().optional().nullable(),
  vendorConfig: z.record(z.unknown()).optional().nullable(),
  securityConfig: z.record(z.unknown()).optional().nullable(),
  operationalConfig: z.record(z.unknown()).optional().nullable(),
  senderGln: z.string().optional().nullable(),
  receiverGln: z.string().optional().nullable(),
  allowedPrefixes: z.string().optional().nullable(),
  messageStandard: z.string().optional().nullable(),
  plantLocationId: z.string().optional().nullable(),
  isActive: z.boolean().optional().nullable(),
  updatedAt: z.string().optional().nullable(),
  createdAt: z.string().optional().nullable(),
  auditRef: z.string().optional().nullable(),
  correlationId: z.string().optional().nullable(),
});
export type ExternalSystem = z.infer<typeof ExternalSystemSchema>;

export const ExternalSystemCreateSchema = ExternalSystemSchema;
export type ExternalSystemCreate = z.infer<typeof ExternalSystemCreateSchema>;

export const ExternalSystemUpdateSchema = ExternalSystemSchema.partial();
export type ExternalSystemUpdate = z.infer<typeof ExternalSystemUpdateSchema>;

export const AllowedMatchSummarySchema = z.object({
  licensed: z.boolean(),
  approved: z.boolean(),
  active: z.boolean(),
  validated: z.boolean().optional(),
  effective: z.boolean(),
  environment: z.boolean(),
  purpose: z.boolean(),
  market: z.boolean(),
  regulatoryScope: z.boolean(),
  gs1CompanyPrefix: z.boolean(),
  gln: z.boolean(),
  packagingLevel: z.boolean(),
  messageStandard: z.boolean(),
});

export const AllowedExternalSystemSchema = ExternalSystemSchema.extend({
  matchSummary: AllowedMatchSummarySchema.optional(),
});
export type AllowedExternalSystem = z.infer<typeof AllowedExternalSystemSchema>;

export const RegulatedActionResponseSchema = z.object({
  auditRef: z.string().optional(),
  correlationId: z.string().optional(),
});
export type RegulatedActionResponse = z.infer<typeof RegulatedActionResponseSchema>;

// ------------ Company & Trading Partners (Settings) ------------
export const CompanySchema = z.object({
  id: z.string(),
  companyCode: z.string(),
  companyPrefix: z.string().optional().nullable(),
  companyName: z.string(),
  corporateGln: z.string().optional().nullable(),
  companyGln: z.string().optional().nullable(),
  gln: z.string(),
  address: z.string().optional().nullable(),
  marketRegion: z.string().optional().nullable(),
  fdaFeiNumber: z.string().optional().nullable(),
  ndcLabelerCode: z.string().optional().nullable(),
  countryCode: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  deactivationReason: z.string().optional().nullable(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type Company = z.infer<typeof CompanySchema>;

export const CompanyCreateSchema = z.object({
  companyName: z.string(),
  companyPrefix: z.string(),
  corporateGln: z.string(),
  companyGln: z.string(),
  countryCode: z.string(),
  address: z.string().optional(),
});
export type CompanyCreate = z.infer<typeof CompanyCreateSchema>;

export const CompanyUpdateSchema = z.object({
  companyName: z.string().optional(),
  companyPrefix: z.string().optional(),
  corporateGln: z.string().optional(),
  companyGln: z.string().optional(),
  countryCode: z.string().optional(),
  address: z.string().optional(),
});
export type CompanyUpdate = z.infer<typeof CompanyUpdateSchema>;

export const PackagingLineSchema = z.object({
  id: z.string(),
  lineCode: z.string(),
  lineName: z.string(),
  siteId: z.string(),
  siteName: z.string().optional().nullable(),
  isActive: z.boolean(),
  createdAt: z.string().optional().nullable(),
  updatedAt: z.string().optional().nullable(),
});
export type PackagingLine = z.infer<typeof PackagingLineSchema>;

export const TradingPartnerTypeSchema = z.enum(['WHOLESALER', 'DISTRIBUTOR', 'WAREHOUSE', 'PHARMACY', 'HOSPITAL', 'MANUFACTURER', 'REPACKAGER']);
export type TradingPartnerType = z.infer<typeof TradingPartnerTypeSchema>;

/** DSCSA §582 / EU GDP §5 authorization state of a trading partner (backend authoritative). */
export const PartnerAuthorizationSchema = z.object({
  status: z.enum(['PENDING', 'AUTHORIZED', 'SUSPENDED', 'REVOKED']),
  statusReason: z.string().optional().nullable(),
  basis: z.string().optional().nullable(),
  licenseType: z.string().optional().nullable(),
  licenseNumber: z.string().optional().nullable(),
  licenseState: z.string().optional().nullable(),
  licenseExpiresOn: z.string().optional().nullable(),
  licenseIssuingAuthority: z.string().optional().nullable(),
  verificationSource: z.string().optional().nullable(),
  verificationReference: z.string().optional().nullable(),
  registryVerified: z.boolean().optional().nullable(),
  nextReviewDueOn: z.string().optional().nullable(),
  reviewOverdue: z.boolean().optional().nullable(),
  verifiedAt: z.string().optional().nullable(),
  signature: SignatureViewSchema.optional().nullable(),
});
export type PartnerAuthorization = z.infer<typeof PartnerAuthorizationSchema>;

export const AuthorizationBasisSchema = z.object({
  jurisdiction: z.string(),
  partnerType: z.string(),
  basis: z.string(),
  registryRequirement: z.string().optional().nullable(),
  legalReference: z.string(),
});
export type AuthorizationBasis = z.infer<typeof AuthorizationBasisSchema>;

export const TradingPartnerSchema = z.object({
  id: z.string(),
  companyName: z.string().optional().nullable(),
  name: z.string(),
  companyPrefix: z.string().optional().nullable(),
  corporateGln: z.string().optional().nullable(),
  companyGln: z.string().optional().nullable(),
  gln: z.string(),
  type: TradingPartnerTypeSchema,
  partnerType: z.string().optional().nullable(),
  countryCode: z.string().optional().nullable(),
  stateProvince: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  deactivationReason: z.string().optional().nullable(),
  authorization: PartnerAuthorizationSchema.optional().nullable(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type TradingPartner = z.infer<typeof TradingPartnerSchema>;

export const TradingPartnerCreateSchema = z.object({
  companyName: z.string(),
  companyPrefix: z.string().optional(),
  corporateGln: z.string(),
  companyGln: z.string(),
  type: TradingPartnerTypeSchema,
  countryCode: z.string(),
  stateProvince: z.string().optional(),
  address: z.string().optional(),
  // Product owner (MAH company) that designated this partner, e.g. its 3PL for CMO transfers.
  designatedByCompanyId: z.string().optional(),
});

export const PartnerAuthorizationRequestSchema = z.object({
  action: z.enum(['AUTHORIZE', 'SUSPEND', 'REVOKE']),
  authorizationBasis: z.string().optional(),
  licenseNumber: z.string().optional(),
  licenseState: z.string().optional(),
  licenseExpiresOn: z.string().optional(),
  licenseIssuingAuthority: z.string().optional(),
  verificationSource: z.string().optional(),
  verificationReference: z.string().optional(),
  registryVerified: z.boolean().optional(),
  nextReviewDueOn: z.string().optional(),
  reason: z.string().optional(),
});
export type PartnerAuthorizationRequest = z.infer<typeof PartnerAuthorizationRequestSchema>;
export type TradingPartnerCreate = z.infer<typeof TradingPartnerCreateSchema>;

export const TradingPartnerUpdateSchema = TradingPartnerCreateSchema.partial();
export type TradingPartnerUpdate = z.infer<typeof TradingPartnerUpdateSchema>;

// ------------ Mapping Profiles ------------
export const MappingProfileStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'RETIRED']);
export type MappingProfileStatus = z.infer<typeof MappingProfileStatusSchema>;

export const MappingProfileSchema = z.object({
  id: z.string(),
  tenantKey: z.string().optional().nullable(),
  externalSystemId: z.string().optional().nullable(),
  connectorKey: z.string(),
  messageType: z.string(),
  engine: z.string().optional().nullable(),
  sourceSchema: z.string().optional().nullable(),
  targetSchema: z.string().optional().nullable(),
  definitionRef: z.string().optional().nullable(),
  version: z.number().int(),
  status: MappingProfileStatusSchema,
  createdAt: z.string().optional().nullable(),
  updatedAt: z.string().optional().nullable(),
});
export type MappingProfile = z.infer<typeof MappingProfileSchema>;

export const MappingProfileCreateSchema = z.object({
  tenantKey: z.string().optional(),
  externalSystemId: z.string().optional(),
  connectorKey: z.string(),
  messageType: z.string(),
  engine: z.string().optional(),
  sourceSchema: z.string().optional(),
  targetSchema: z.string().optional(),
  definitionRef: z.string().optional(),
  config: z.record(z.unknown()),
});
export type MappingProfileCreate = z.infer<typeof MappingProfileCreateSchema>;

// ------------ Work Orders ------------
export const PrintJobStatusSchema = z.enum(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED']);
export type PrintJobStatus = z.infer<typeof PrintJobStatusSchema>;

export const PrintTargetSchema = z.enum(['DOWNLOAD_CSV', 'PRINTER_API', 'SFTP_SERVER']);
export type PrintTarget = z.infer<typeof PrintTargetSchema>;

export const PrintLabelLevelSchema = z.enum(['UNIT', 'CASE', 'PALLET']);
export type PrintLabelLevel = z.infer<typeof PrintLabelLevelSchema>;

export const PrintJobSchema = z.object({
  id: z.string(),
  jobNo: z.string(),
  quantityRequested: z.number().int(),
  targetDevice: PrintTargetSchema,
  labelLevel: PrintLabelLevelSchema.optional().nullable(),
  templateId: z.string().optional().nullable(),
  status: PrintJobStatusSchema,
  snapshotHash: z.string().optional().nullable(),
  correlationId: z.string().optional().nullable(),
  idempotencyKey: z.string().optional().nullable(),
  externalJobRef: z.string().optional().nullable(),
  stationId: z.string().optional().nullable(),
  verifiedAt: z.string().optional().nullable(),
  verifiedBy: z.string().optional().nullable(),
  verificationMeta: z.record(z.unknown()).optional().nullable(),
  errorMessage: z.string().optional().nullable(),
  dispatchResponse: z.record(z.unknown()).optional().nullable(),
  dispatchPayload: z.record(z.unknown()).optional().nullable(),
  createdBy: z.string().optional().nullable(),
  createdAt: z.string().optional().nullable(),
});
export type PrintJob = z.infer<typeof PrintJobSchema>;

export const PrintJobDispatchResponseSchema = z.object({
  success: z.boolean(),
  jobNo: z.string(),
  status: z.string(),
  externalJobRef: z.string().optional().nullable(),
  snapshotHash: z.string().optional().nullable(),
  correlationId: z.string().optional().nullable(),
});
export type PrintJobDispatchResponse = z.infer<typeof PrintJobDispatchResponseSchema>;

export const VerificationResultSchema = z.object({
  success: z.boolean(),
  counts: z.object({
    ok: z.number().int(),
    duplicate: z.number().int(),
    notFound: z.number().int(),
    wrongOrder: z.number().int(),
  }),
  results: z.array(
    z.object({
      input: z.string(),
      serialNumber: z.string(),
      status: z.string(),
      reason: z.string().optional().nullable(),
      codeType: z.enum(['SSCC', 'SGTIN', 'UNKNOWN']).optional().nullable(),
      processedAt: z.string().optional().nullable(),
    }),
  ),
});
export type VerificationResult = z.infer<typeof VerificationResultSchema>;

export const ScanVerificationResultSchema = z.object({
  success: z.boolean(),
  counts: z.object({
    ok: z.number().int(),
    duplicate: z.number().int(),
    unknown: z.number().int(),
    rejected: z.number().int(),
  }),
  results: z.array(
    z.object({
      serialNumber: z.string(),
      outcome: z.enum(['OK', 'DUPLICATE', 'UNKNOWN', 'REJECTED']),
      code: z.string(),
      message: z.string().optional().nullable(),
      guidance: z.string().optional().nullable(),
      lastSeenAt: z.string().optional().nullable(),
      processedAt: z.string().optional().nullable(),
      correlationId: z.string().optional().nullable(),
      auditRef: z.string().optional().nullable(),
    }),
  ),
  correlationId: z.string().optional().nullable(),
  auditRef: z.string().optional().nullable(),
});
export type ScanVerificationResult = z.infer<typeof ScanVerificationResultSchema>;

export const SerialSummarySchema = z.object({
  summary: z.array(z.object({ status: z.string(), count: z.coerce.number().int() })),
  summaryByLevel: z.array(z.object({ level: z.string(), status: z.string(), count: z.coerce.number().int() })).optional(),
  rows: z.array(z.object({
    serial: z.string(),
    status: z.string(),
    level: z.string().optional().nullable(),
    identifierValue: z.string().optional().nullable(),
    processedAt: z.string().optional().nullable(),
    correlationId: z.string().optional().nullable(),
    auditRef: z.string().optional().nullable(),
  })).optional(),
});
export type SerialSummary = z.infer<typeof SerialSummarySchema>;

export const WorkOrderStatusSchema = z.enum([
  'PLANNED',
  'WAITING_SERIALS',
  'READY_TO_ASSIGN',
  'PROVISIONED',
  'IN_PROGRESS_PAUSED',
  'QA_RELEASED',
  'IN_PROGRESS',
  'ABORTED',
  'COMPLETED',
  'CLOSED',
  'CANCELLED',
  'REPORTED',
]);
export type WorkOrderStatus = z.infer<typeof WorkOrderStatusSchema>;

export const ReportingStatusSchema = z.enum(['NOT_READY', 'READY_FOR_REPORTING', 'FINALIZED', 'REPORTED']);
export type ReportingStatus = z.infer<typeof ReportingStatusSchema>;

export const ReportingLifecycleStateSchema = z.enum([
  'IN_EXECUTION',
  'PENDING_QA_RELEASE',
  'READY_FOR_REPORTING',
  'REPORTED',
  'NOT_APPLICABLE',
]);
export type ReportingLifecycleState = z.infer<typeof ReportingLifecycleStateSchema>;

export const OperationScanActionSchema = z.enum(['VERIFY', 'AGGREGATE', 'DISAGGREGATE', 'DECOMMISSION']);
export type OperationScanAction = z.infer<typeof OperationScanActionSchema>;

export const OperationScanResponseSchema = z.object({
  success: z.boolean().optional(),
  message: z.string().optional().nullable(),
  status: z.string().optional().nullable(),
  parent: z.string().nullable().optional(),
  previousParent: z.string().nullable().optional(),
  deduped: z.boolean().optional(),
  labelDispatch: z.object({
    attempted: z.boolean().optional(),
    dispatched: z.boolean().optional(),
    externalJobRef: z.string().optional().nullable(),
    mode: z.string().optional().nullable(),
    stationId: z.string().optional().nullable(),
    templateId: z.string().optional().nullable(),
    parent: z.string().optional().nullable(),
    reason: z.string().optional().nullable(),
    error: z.string().optional().nullable(),
  }).optional(),
}).passthrough();
export type OperationScanResponse = z.infer<typeof OperationScanResponseSchema>;

export const WorkOrderSchema = z.object({
  id: z.string(),
  poNumber: z.string(),
  status: WorkOrderStatusSchema,
  batchNumber: z.string(),
  expiryDate: z.string(),
  productionDate: z.string().optional().nullable(),
  targetQuantity: z.number(),
  producedQuantity: z.number().optional().nullable(),
  productMaster: ProductSchema,
  tenantKey: z.string().optional().nullable(),
  targetMarketRegion: z.string().optional().nullable(),
  lineId: z.string().optional().nullable(),
  siteId: z.string().optional().nullable(),
  closedAt: z.string().optional().nullable(),
  closedById: z.string().optional().nullable(),
  closedByName: z.string().optional().nullable(),
  qaReleasedAt: z.string().optional().nullable(),
  qaReleasedById: z.string().optional().nullable(),
  qaReleaseReason: z.string().optional().nullable(),
  qaReleaseMeaning: z.string().optional().nullable(),
  qaReleaseCorrelationId: z.string().optional().nullable(),
  reportingStatus: ReportingStatusSchema.optional().nullable(),
  reportingLifecycleState: ReportingLifecycleStateSchema.optional().nullable(),
  reservedShipmentQuantity: z.number().optional().nullable(),
  availableShipmentQuantity: z.number().optional().nullable(),
  shipmentFullyAllocated: z.boolean().optional().nullable(),
  createdAt: z.string().optional().nullable(),
  printJobs: z.array(PrintJobSchema).optional().default([]),
});
export type WorkOrder = z.infer<typeof WorkOrderSchema>;

export const ReconciliationSnapshotSchema = z.object({
  poNumber: z.string(),
  batchNumber: z.string(),
  expiryDate: z.string(),
  productionDate: z.string().nullable().optional(),
  statusCounts: z.array(z.object({ status: z.string(), count: z.number() })),
  levelCounts: z.array(z.object({ level: z.string(), count: z.number() })),
  totals: z.object({ targetQuantity: z.number(), producedQuantity: z.number(), serials: z.number() }),
  discrepancies: z.object({
    missing: z.number(),
    overage: z.number(),
    looseUnits: z.number().optional(),
    discrepancyQty: z.number().optional(),
  }),
  executionSummary: z.object({
    plannedQty: z.number(),
    allocatedSerials: z.number(),
    printedSerials: z.number(),
    goodSerials: z.number(),
    rejectedSerials: z.number(),
    packedSerials: z.number(),
    bundlesCreated: z.number(),
    casesCreated: z.number(),
    palletsCreated: z.number(),
    partialBundles: z.number(),
    partialCases: z.number(),
    partialPallets: z.number(),
    looseUnits: z.number(),
    decommissionedUnits: z.number(),
    finalGoodQty: z.number(),
    discrepancyQty: z.number(),
  }).optional(),
  qaRelease: z.object({
    at: z.string().nullable(),
    by: z.string().nullable(),
    correlationId: z.string().nullable(),
    meaning: z.string().nullable().optional(),
    reason: z.string().nullable().optional(),
    signed: z.boolean().optional(),
  }),
});
export type ReconciliationSnapshot = z.infer<typeof ReconciliationSnapshotSchema>;

export const ReconciliationRunSchema = z.object({
  snapshot: ReconciliationSnapshotSchema,
  snapshotHash: z.string(),
  correlationId: z.string().optional().nullable(),
  createdAt: z.string().optional().nullable(),
  pdfBlobHash: z.string().optional().nullable(),
  pdfSha256: z.string().optional().nullable(),
  pdfRef: z.string().optional().nullable(),
  auditRef: z.string().optional().nullable(),
});
export type ReconciliationRun = z.infer<typeof ReconciliationRunSchema>;

export const WorkOrderVerifyPayloadSchema = z.object({
  productionOrderId: z.string(),
  gtin: z.string(),
  serialNumbers: z.array(z.string().min(1)),
  deviceId: z.string().optional().nullable(),
  location: z.string().optional().nullable(),
});
export type WorkOrderVerifyPayload = z.infer<typeof WorkOrderVerifyPayloadSchema>;

export const WorkOrderVerifyDeviationPayloadSchema = WorkOrderVerifyPayloadSchema.extend({
  reason: z.string().min(1),
});
export type WorkOrderVerifyDeviationPayload = z.infer<typeof WorkOrderVerifyDeviationPayloadSchema>;

export const VerifyDeviationResponseSchema = z.object({
  success: z.boolean().optional().nullable(),
  auditRef: z.string().optional().nullable(),
  correlationId: z.string().optional().nullable(),
  idempotencyKey: z.string().optional().nullable(),
  result: VerificationResultSchema.optional().nullable(),
});
export type VerifyDeviationResponse = z.infer<typeof VerifyDeviationResponseSchema>;

export const PrintJobCreatePayloadSchema = z.object({
  productionOrderId: z.string(),
  targetDevice: PrintTargetSchema,
  labelLevel: PrintLabelLevelSchema.optional().nullable(),
  quantity: z.number().int().positive().optional().nullable(),
  templateId: z.string().optional().nullable(),
});
export type PrintJobCreatePayload = z.infer<typeof PrintJobCreatePayloadSchema>;

export const PrintJobCreateResponseSchema = z.object({
  job: PrintJobSchema,
  snapshotHash: z.string().optional().nullable(),
  correlationId: z.string().optional().nullable(),
  csv: z.string().optional().nullable(),
});
export type PrintJobCreateResponse = z.infer<typeof PrintJobCreateResponseSchema>;

export const WorkOrderCreateSchema = z.object({
  poNumber: z.string(),
  productId: z.string().uuid(),
  batchNumber: z.string(),
  expiryDate: z.string(),
  productionDate: z.string(),
  targetQuantity: z.number().int().positive(),
  lineId: z.string().min(1),
  siteId: z.string().optional(),
  targetMarket: z.string(),
});
export type WorkOrderCreate = z.infer<typeof WorkOrderCreateSchema>;

// ------------ Aggregation ------------
export const HuChildSchema = z.object({ sgtin: z.string(), label: z.string().optional() });
export type HuChild = z.infer<typeof HuChildSchema>;

export const HuNodeSchema = z.object({
  sscc: z.string(),
  children: z.array(HuChildSchema),
  archived: z.boolean().optional(),
  hash: z.string().optional(),
});
export type HuNode = z.infer<typeof HuNodeSchema>;

export const AggregationEventSchema = z.object({
  timestamp: z.string(),
  correlationId: z.string(),
  operator: z.string(),
  action: z.string(),
  beforeHash: z.string(),
  afterHash: z.string(),
});
export type AggregationEvent = z.infer<typeof AggregationEventSchema>;

// ------------ Operations HU Tree ------------
export const OperationsHuNodeSchema: z.ZodType<{
  id: string;
  value: string;
  level: string;
  identifierType: string;
  status: string;
  parentId: string | null;
  children: any[];
}> = z.lazy(() =>
  z.object({
    id: z.string(),
    value: z.string(),
    level: z.string(),
    identifierType: z.string(),
    status: z.string(),
    parentId: z.string().nullable(),
    children: z.array(OperationsHuNodeSchema),
  }),
);
export type OperationsHuNode = z.infer<typeof OperationsHuNodeSchema>;

export const OperationsHuEventSchema = z.object({
  parent: z.string(),
  children: z.array(z.string()),
  eventType: z.string(),
  eventTime: z.any(),
  userId: z.string(),
  reason: z.string().nullable(),
});
export type OperationsHuEvent = z.infer<typeof OperationsHuEventSchema>;

export const OperationsHuTreeSchema = z.object({
  poNumber: z.string(),
  orderId: z.string(),
  tree: z.array(OperationsHuNodeSchema),
  events: z.array(OperationsHuEventSchema),
});
export type OperationsHuTree = z.infer<typeof OperationsHuTreeSchema>;

// ------------ Shipments ------------
export const ShipmentTransmissionMetaSchema = z
  .object({
    attempts: z.number().int().optional(),
    lastAttemptAt: z.string().optional(),
    lastError: z.string().optional(),
    sentAt: z.string().optional(),
    acknowledgedAt: z.string().optional(),
    externalRef: z.string().optional(),
    messageId: z.string().optional(),
  })
  .passthrough();
export type ShipmentTransmissionMeta = z.infer<typeof ShipmentTransmissionMetaSchema>;

export const ShipmentItemViewSchema = z.object({
  ssccId: z.string(),
  sscc18: z.string().optional().nullable(),
  elementString: z.string().optional().nullable(),
  hri: z.string().optional().nullable(),
  level: z.string().optional().nullable(),
  status: z.string().optional().nullable(),
});
export type ShipmentItemView = z.infer<typeof ShipmentItemViewSchema>;

export const ShipmentDestinationViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  gln: z.string(),
  type: z.string().optional().nullable(),
});
export type ShipmentDestinationView = z.infer<typeof ShipmentDestinationViewSchema>;

export const ShipmentSchema = z.object({
  id: z.string(),
  shipmentDate: z.string().optional().nullable(),
  trackingNumber: z.string().optional().nullable(),
  destination: ShipmentDestinationViewSchema.nullable(),
  destinationId: z.string(),
  readPointGln: z.string().optional().nullable(),
  ownerGln: z.string().optional().nullable(),
  status: z.string().optional().nullable(),
  l4TransmissionStatus: z.string().optional().nullable(),
  l4TransmissionMeta: ShipmentTransmissionMetaSchema.optional().nullable(),
  governmentReportingStatus: z.string().optional().nullable(),
  governmentReportingMeta: ShipmentTransmissionMetaSchema.optional().nullable(),
  createdById: z.string().optional().nullable(),
  createdAt: z.string().optional().nullable(),
  itemCount: z.number().int().optional(),
  items: z.array(ShipmentItemViewSchema).optional(),
  idempotentReplay: z.boolean().optional(),
  correlationId: z.string().optional().nullable(),
});
export type Shipment = z.infer<typeof ShipmentSchema>;

export const AvailableSsccSchema = z.object({
  sscc18: z.string(),
  elementString: z.string().optional(),
  hri: z.string().optional(),
  level: z.string().optional().nullable(),
  status: z.string().optional().nullable(),
  ownerGln: z.string().optional().nullable(),
});
export type AvailableSscc = z.infer<typeof AvailableSsccSchema>;

// ------------ AI Modules ------------
export const AiModuleReadinessSchema = z.enum([
  'FOUNDATION_READY',
  'RULES_FIRST',
  'DOCUMENT_CONTROL_REQUIRED',
  'DATA_FOUNDATION_REQUIRED',
  'TELEMETRY_REQUIRED',
]);
export type AiModuleReadiness = z.infer<typeof AiModuleReadinessSchema>;

export const AiModuleVisibilitySchema = z.enum(['ADMIN_ONLY']);
export type AiModuleVisibility = z.infer<typeof AiModuleVisibilitySchema>;

export const AiModuleSchema = z.object({
  key: z.string(),
  title: z.string(),
  route: z.string(),
  readiness: AiModuleReadinessSchema,
  visibility: AiModuleVisibilitySchema,
  advisoryOnly: z.boolean(),
  requiresHumanApproval: z.boolean(),
  summary: z.string(),
  currentEvidence: z.array(z.string()),
  minimumBackendCapabilities: z.array(z.string()),
  nextSteps: z.array(z.string()),
});
export type AiModule = z.infer<typeof AiModuleSchema>;

export const DeviationDraftProvenanceSchema = z.object({
  recommendationRunId: z.string(),
  moduleKey: z.string(),
  provider: z.string(),
  modelName: z.string(),
  promptVersion: z.number().int(),
  promptTemplate: z.object({
    id: z.string(),
    templateName: z.string(),
    templateVersion: z.number().int(),
  }).nullable(),
  model: z.object({
    id: z.string(),
    provider: z.string(),
    modelName: z.string(),
    modelVersion: z.string(),
  }).nullable(),
  inputHash: z.string(),
  outputHash: z.string(),
  evidenceRefs: z.array(z.record(z.unknown())),
  createdAt: z.string().nullable().optional(),
});
export type DeviationDraftProvenance = z.infer<typeof DeviationDraftProvenanceSchema>;

export const DeviationDraftSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  status: z.string(),
  correlationId: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
  createdByUserId: z.string(),
  workOrder: z.object({
    id: z.string(),
    poNumber: z.string().optional().nullable(),
    batchNumber: z.string().optional().nullable(),
    status: z.string().optional().nullable(),
    reportingStatus: z.string().optional().nullable(),
    productName: z.string().optional().nullable(),
  }),
  draftPayload: z.record(z.unknown()),
  provenance: DeviationDraftProvenanceSchema.nullable(),
});
export type DeviationDraft = z.infer<typeof DeviationDraftSchema>;

export const CreateDeviationDraftPayloadSchema = z.object({
  observation: z.string().optional(),
  includeReconciliation: z.boolean().optional(),
  includePrintHistory: z.boolean().optional(),
  includeAuditSignals: z.boolean().optional(),
});
export type CreateDeviationDraftPayload = z.infer<typeof CreateDeviationDraftPayloadSchema>;

export const ShipmentCreateSchema = z.object({
  destinationId: z.string().uuid(),
  readPointGln: z.string().min(13).max(13),
  ssccList: z.array(z.string()).min(1),
  password: z.string().min(1),
  trackingNumber: z.string().optional(),
});
export type ShipmentCreate = z.infer<typeof ShipmentCreateSchema>;

export const ShipmentRequeueResponseSchema = z.object({
  ok: z.boolean(),
  channel: z.enum(['L4', 'GOV']),
  status: z.string(),
});
export type ShipmentRequeueResponse = z.infer<typeof ShipmentRequeueResponseSchema>;

export const ShipmentCompleteResponseSchema = z.object({
  id: z.string(),
  status: z.string(),
});
export type ShipmentCompleteResponse = z.infer<typeof ShipmentCompleteResponseSchema>;

export const ShipmentOrderDraftLineSchema = z.object({
  id: z.string(),
  sourceWorkOrderId: z.string(),
  productId: z.string().nullable().optional(),
  productName: z.string().nullable().optional(),
  productCode: z.string().nullable().optional(),
  gtin: z.string().nullable().optional(),
  poNumber: z.string(),
  batchNumber: z.string(),
  itemUom: z.string(),
  targetQuantity: z.number(),
  requestedQuantity: z.number(),
  fulfilledQuantity: z.number(),
  remainingQuantity: z.number(),
  lineStatus: z.string(),
});
export type ShipmentOrderDraftLine = z.infer<typeof ShipmentOrderDraftLineSchema>;

export const ShipmentOrderDraftSchema = z.object({
  id: z.string(),
  shipmentOrderNo: z.string(),
  destination: ShipmentDestinationViewSchema.nullable(),
  destinationId: z.string(),
  readPointGln: z.string(),
  trackingNumber: z.string().nullable().optional(),
  invoiceNumber: z.string().nullable().optional(),
  shipToBusinessGln: z.string().nullable().optional(),
  shipToDestinationGln: z.string().nullable().optional(),
  customerCorporateGln: z.string().nullable().optional(),
  customerShipFromGln: z.string().nullable().optional(),
  planningMode: z.string(),
  status: z.string(),
  totalRequestedQuantity: z.number(),
  totalFulfilledQuantity: z.number(),
  createdById: z.string().nullable().optional(),
  reportingShipmentId: z.string().nullable().optional(),
  closedAt: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
  lineCount: z.number(),
  lines: z.array(ShipmentOrderDraftLineSchema),
  summary: z.object({
    poNumbers: z.array(z.string()),
    batches: z.array(z.string()),
    productNames: z.array(z.string()),
    remainingQuantity: z.number(),
    destinationName: z.string().optional(),
  }),
});
export type ShipmentOrderDraft = z.infer<typeof ShipmentOrderDraftSchema>;

export const ShipmentOrderDraftCreateSchema = z.object({
  shipmentOrderNo: z.string().min(1),
  destinationId: z.string().uuid(),
  invoiceNumber: z.string().min(1),
  shipToBusinessGln: z.string().min(13).max(13),
  shipToDestinationGln: z.string().min(13).max(13),
  customerCorporateGln: z.string().min(13).max(13),
  customerShipFromGln: z.string().min(13).max(13),
  trackingNumber: z.string().optional(),
  lines: z.array(z.object({
    sourceWorkOrderId: z.string(),
    productId: z.string().optional(),
    productName: z.string().optional(),
    productCode: z.string().optional(),
    gtin: z.string().optional(),
    poNumber: z.string(),
    batchNumber: z.string(),
    itemUom: z.string().optional(),
    targetQuantity: z.number().optional(),
    requestedQuantity: z.number().positive(),
  })).min(1),
});
export type ShipmentOrderDraftCreate = z.infer<typeof ShipmentOrderDraftCreateSchema>;

export const ShipmentOrderScanResponseSchema = z.object({
  success: z.boolean(),
  accepted: z.boolean(),
  deduped: z.boolean(),
  message: z.string(),
  shipmentOrderId: z.string(),
  shipmentOrderNo: z.string().optional(),
  shipmentOrderLineId: z.string().optional(),
  barcodeData: z.string(),
  normalizedIdentifierValue: z.string(),
  scannedLevel: z.string().optional(),
  quantityDelta: z.number().optional(),
  remainingQuantity: z.number().optional(),
  line: z.object({
    id: z.string(),
    poNumber: z.string(),
    batchNumber: z.string(),
    productName: z.string().nullable().optional(),
    requestedQuantity: z.number(),
    fulfilledQuantity: z.number(),
    remainingQuantity: z.number(),
    lineStatus: z.string(),
  }).optional(),
  order: ShipmentOrderDraftSchema.optional(),
});
export type ShipmentOrderScanResponse = z.infer<typeof ShipmentOrderScanResponseSchema>;

export const ShipmentOrderCloseResponseSchema = z.object({
  shipmentOrder: ShipmentOrderDraftSchema,
  reportingShipment: ShipmentSchema,
  idempotentReplay: z.boolean().optional(),
});
export type ShipmentOrderCloseResponse = z.infer<typeof ShipmentOrderCloseResponseSchema>;

// ------------ Rework ------------
export const DecommissionRequestSchema = z.object({ serialNumber: z.string(), reason: z.string(), password: z.string() });
export type DecommissionRequest = z.infer<typeof DecommissionRequestSchema>;

export const DecommissionResponseSchema = z.object({
  id: z.string(),
  status: z.string(),
  reasonCode: z.string().optional().nullable(),
}).passthrough();
export type DecommissionResponse = z.infer<typeof DecommissionResponseSchema>;

export const ReplaceItemRequestSchema = z.object({ oldSerialNumber: z.string(), newSerialNumber: z.string(), reason: z.string(), password: z.string() });
export type ReplaceItemRequest = z.infer<typeof ReplaceItemRequestSchema>;

export const ReplaceItemResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  decommissionedSscc: z.string(),
  newSscc: z.string(),
});
export type ReplaceItemResponse = z.infer<typeof ReplaceItemResponseSchema>;

export const SampleItemRequestSchema = z.object({ serialNumber: z.string(), reason: z.string(), password: z.string() });
export type SampleItemRequest = z.infer<typeof SampleItemRequestSchema>;

export const SampleItemResponseSchema = z.object({
  id: z.string(),
  status: z.string(),
  reasonCode: z.string(),
  sampled: z.boolean(),
});
export type SampleItemResponse = z.infer<typeof SampleItemResponseSchema>;

export const ReworkResultSchema = z.object({
  status: z.enum(['OK', 'FAILED']),
  correlationId: z.string(),
  message: z.string().optional(),
  auditRef: z.string().optional(),
  before: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
  after: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
  requeueLog: z.string().optional(),
});
export type ReworkResult = z.infer<typeof ReworkResultSchema>;

// ------------ SN Management ------------
export const SnLevelSchema = z.enum(['UNIT', 'BUNDLE', 'CASE', 'PALLET']);
export type SnLevel = z.infer<typeof SnLevelSchema>;
export const SnIdentifierTypeSchema = z.enum(['GTIN', 'SSCC', 'SGTIN']);
export type SnIdentifierType = z.infer<typeof SnIdentifierTypeSchema>;
export const SnIdentifierStatusSchema = z.enum([
  'AVAILABLE',
  'RESERVED',
  'ISSUED_FOR_PRINT',
  'PRINTED',
  'VERIFIED',
  'COMMISSIONED',
  'AGGREGATED',
  'SHIPPED',
  'REJECTED',
  'BLOCKED',
  'DESTROYED',
  'RETURNED',
  'RECOMMISSIONED',
  'PENDING',
  'DECOMMISSIONED',
  'CLOSED',
]);
export type SnIdentifierStatus = z.infer<typeof SnIdentifierStatusSchema>;

export const SnPoolSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  gtin: z.string(),
  level: SnLevelSchema,
  poolFree: z.number().int(),
  poolReserved: z.number().int(),
  minThreshold: z.number().int(),
  refillBatchQty: z.number().int(),
  market: z.string().optional().nullable(),
  productId: z.string().optional().nullable(),
  productName: z.string().optional().nullable(),
  providerKey: z.string().nullable().optional(),
  l4SystemId: z.string().nullable().optional(),
  l4ConfigVersion: z.number().int().nullable().optional(),
  identifierType: SnIdentifierTypeSchema.optional().nullable(),
  lastReplenishAt: z.string().nullable().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type SnPool = z.infer<typeof SnPoolSchema>;

export const SnIdentifierSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  identifierValue: z.string(),
  gtin: z.string().nullable().optional(),
  level: SnLevelSchema,
  identifierType: SnIdentifierTypeSchema,
  jobId: z.string().nullable().optional(),
  poId: z.string().nullable().optional(),
  l4SystemId: z.string().nullable().optional(),
  idempotencyKey: z.string().nullable().optional(),
  correlationId: z.string().nullable().optional(),
  providerKey: z.string().nullable().optional(),
  status: SnIdentifierStatusSchema.optional().nullable(),
  createdAt: z.string().optional(),
});
export type SnIdentifier = z.infer<typeof SnIdentifierSchema>;

export const SnIdentifierFacetCountSchema = z.object({
  count: z.number().int(),
});

export const SnIdentifierFacetsSchema = z.object({
  total: z.number().int(),
  identifierTypeCounts: z.array(
    SnIdentifierFacetCountSchema.extend({ identifierType: z.string() }),
  ),
  statusCounts: z.array(
    SnIdentifierFacetCountSchema.extend({ status: z.string() }),
  ),
  poCounts: z.array(
    SnIdentifierFacetCountSchema.extend({ poId: z.string() }),
  ),
});
export type SnIdentifierFacets = z.infer<typeof SnIdentifierFacetsSchema>;

export const SnJobStatusSchema = z.enum(['QUEUED', 'IN_PROGRESS', 'SUCCESS', 'FAILED', 'PARTIAL']);
export type SnJobStatus = z.infer<typeof SnJobStatusSchema>;

export const SnJobModeSchema = z.enum(['AUTO_THRESHOLD', 'PO_GATING', 'MANUAL']);
export type SnJobMode = z.infer<typeof SnJobModeSchema>;

export const SnJobItemSchema = z.object({
  id: z.string(),
  groupId: z.string(),
  providerKey: z.string().nullable().optional(),
  gtin: z.string().nullable().optional(),
  sscc: z.string().nullable().optional(),
  level: SnLevelSchema,
  requestedQty: z.number().int(),
  status: SnJobStatusSchema,
  l4SystemId: z.string().nullable().optional(),
  l4ConfigVersion: z.number().int().nullable().optional(),
  l4RequestId: z.string().nullable().optional(),
  responseSummary: z.string().nullable().optional(),
  errorMessage: z.string().nullable().optional(),
  retryCount: z.number().int().optional(),
  startedAt: z.string().nullable().optional(),
  finishedAt: z.string().nullable().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type SnJobItem = z.infer<typeof SnJobItemSchema>;

export const SnReplenishJobSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  groupId: z.string(),
  gtin: z.string().nullable().optional(),
  sscc: z.string().nullable().optional(),
  level: SnLevelSchema,
  requestedQty: z.number().int(),
  status: SnJobStatusSchema,
  mode: SnJobModeSchema,
  poId: z.string().nullable().optional(),
  bufferPct: z.number().int().nullable().optional(),
  idempotencyKey: z.string(),
  requestedBy: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
  providerKey: z.string().nullable().optional(),
  l4SystemId: z.string().nullable().optional(),
  l4ConfigVersion: z.number().int().nullable().optional(),
  l4ConfigId: z.string().nullable().optional(),
  l4RequestId: z.string().nullable().optional(),
  correlationId: z.string().nullable().optional(),
  responsePayload: z.record(z.unknown()).nullable().optional(),
  errorMessage: z.string().nullable().optional(),
  retryCount: z.number().int(),
  maxAttempts: z.number().int(),
  nextRunAt: z.string().nullable().optional(),
  startedAt: z.string().nullable().optional(),
  finishedAt: z.string().nullable().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type SnReplenishJob = z.infer<typeof SnReplenishJobSchema>;

export const SnJobGroupSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  productId: z.string().optional().nullable(),
  productName: z.string().optional().nullable(),
  gtin: z.string().optional().nullable(),
  sscc: z.string().optional().nullable(),
  market: z.string().optional().nullable(),
  mode: SnJobModeSchema,
  reason: z.string().optional().nullable(),
  bufferPct: z.number().int().nullable().optional(),
  providerOverride: z.string().nullable().optional(),
  requestedQty: z.number().int().optional().nullable(),
  requestedBy: z.string().optional().nullable(),
  correlationId: z.string().optional().nullable(),
  idempotencyKey: z.string().optional().nullable(),
  l4SystemId: z.string().nullable().optional(),
  l4ConfigVersion: z.number().int().nullable().optional(),
  responseSummary: z.string().nullable().optional(),
  status: SnJobStatusSchema.optional().nullable(),
  items: z.array(SnJobItemSchema).default([]),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type SnJobGroup = z.infer<typeof SnJobGroupSchema>;
