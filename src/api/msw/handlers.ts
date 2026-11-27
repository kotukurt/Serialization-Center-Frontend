import { http, HttpResponse } from 'msw';
import { auditChannel } from '../../shared/audit/auditChannel';
import { parseSgtin } from '../../shared/gs1';
import {
  AggregationEvent,
  AvailableSscc,
  ExternalSystem,
  HuNode,
  MappingProfile,
  Product,
  Shipment,
  ShipmentOrderDraft,
  WorkOrder,
  SnPool,
  SnReplenishJob,
  SnJobGroup,
  SnJobItem,
} from '../types';

const iso = (d: Date | number) => new Date(d).toISOString();
const compactIsoStamp = (value: string) => value.replaceAll('-', '').replaceAll(':', '').replace('T', '').replace('Z', '').replace('.', '');
const correlation = () => `corr-${Math.floor(Math.random() * 100000)}`;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const findExternalSystem = (id: string) => externalSystems.find((e) => e.id === id || e.l4SystemId === id);
const normalizeMockNdc = (value?: string | null) => {
  const raw = String(value || '').trim();
  if (!raw) return { ndcInput: undefined, ndc11: undefined };
  const cleanInput = raw.replace(/[^0-9-]/g, '');
  const segments = cleanInput.split('-');
  if (segments.length !== 3) return { ndcInput: raw, ndc11: undefined };
  const [seg1, seg2, seg3] = segments;
  if (seg1.length === 4 && seg2.length === 4 && seg3.length === 2) return { ndcInput: raw, ndc11: `0${seg1}-${seg2}-${seg3}` };
  if (seg1.length === 5 && seg2.length === 3 && seg3.length === 2) return { ndcInput: raw, ndc11: `${seg1}-0${seg2}-${seg3}` };
  if (seg1.length === 5 && seg2.length === 4 && seg3.length === 1) return { ndcInput: raw, ndc11: `${seg1}-${seg2}-0${seg3}` };
  if (seg1.length === 5 && seg2.length === 4 && seg3.length === 2) return { ndcInput: raw, ndc11: `${seg1}-${seg2}-${seg3}` };
  return { ndcInput: raw, ndc11: undefined };
};
const enrichLevelsWithMockNdc = (levels: any[] | null | undefined) =>
  (Array.isArray(levels) ? levels : []).map((level) => ({
    ...level,
    ...normalizeMockNdc(level?.ndcInput),
  }));
let mockSessionId = 1;
let mockExpired = false;
let mockMustChangePassword = false;
let mockResetToken = 'reset-token-dev';
let auditAvailable = true;
const callbackIdempotency = new Map<string, any>();
const deviationDraftIdempotency = new Map<string, any>();

const aiModules = [
  {
    key: 'deviation-copilot',
    title: 'Deviation Copilot',
    route: '/ai/deviation-copilot',
    readiness: 'FOUNDATION_READY',
    visibility: 'ADMIN_ONLY',
    advisoryOnly: true,
    requiresHumanApproval: true,
    summary: 'Best-fit first module because deviation-adjacent controls, audit, reconciliation, and e-sign foundations already exist.',
    currentEvidence: [
      'Deviation verification workflow already exists in work-order quality flow.',
      'Audit trail and correlation primitives are already present.',
      'Reconciliation and print-job evidence can be used as advisory context.',
    ],
    minimumBackendCapabilities: [
      'Admin-only catalog and detail endpoints.',
      'Future draft-generation endpoint must remain advisory-only.',
      'Prompt/model/output trace persistence should be added in a later phase.',
    ],
    nextSteps: [
      'Add draft deviation record storage.',
      'Bind accepted output to QA review and e-sign.',
      'Persist prompt and model provenance before production rollout.',
    ],
  },
  {
    key: 'reporting-exception-triage-routing',
    title: 'Reporting Exception Triage & Routing',
    route: '/ai/reporting-exception-triage-routing',
    readiness: 'FOUNDATION_READY',
    visibility: 'ADMIN_ONLY',
    advisoryOnly: true,
    requiresHumanApproval: true,
    summary: 'Existing reporting requeue and external-system governance make this a strong second module.',
    currentEvidence: [
      'Shipment reporting requeue already exists.',
      'External-system configurations already have approval lifecycle and audit.',
      'Operational retry decisions already follow fail-closed rules.',
    ],
    minimumBackendCapabilities: [
      'Admin-only triage metadata endpoints.',
      'Normalized incident classification storage in a later phase.',
      'Recommendations must never auto-trigger requeue.',
    ],
    nextSteps: [
      'Introduce reporting incident normalization.',
      'Store recommended fix and confidence as advisory metadata.',
      'Keep manual execution path unchanged.',
    ],
  },
  {
    key: 'gs1-label-quality-preflight-copilot',
    title: 'GS1 / Label Quality Preflight Copilot',
    route: '/ai/gs1-label-quality-preflight-copilot',
    readiness: 'RULES_FIRST',
    visibility: 'ADMIN_ONLY',
    advisoryOnly: true,
    requiresHumanApproval: true,
    summary: 'Strong candidate because GS1 validation and label mapping infrastructure already exist; first release should remain rules-first.',
    currentEvidence: [
      'GS1 deterministic validation utilities are already present.',
      'Label mappings and printer bindings already exist.',
      'Print payload validation already rejects malformed content.',
    ],
    minimumBackendCapabilities: [
      'Catalog and detail endpoints are ready.',
      'Future preflight endpoint should wrap deterministic validators first.',
      'AI should explain findings, not replace validation rules.',
    ],
    nextSteps: [
      'Add preflight API before print dispatch.',
      'Parse template bodies for semantic validation.',
      'Support controlled override workflow for warnings.',
    ],
  },
  {
    key: 'sop-assistant-approved-documents-only',
    title: 'SOP Assistant (approved documents only)',
    route: '/ai/sop-assistant-approved-documents-only',
    readiness: 'DOCUMENT_CONTROL_REQUIRED',
    visibility: 'ADMIN_ONLY',
    advisoryOnly: true,
    requiresHumanApproval: true,
    summary: 'Viable as a narrow approved-document retrieval module; future customer SOP folder ingestion can be added once document control is formalized.',
    currentEvidence: [
      'Runbooks and validation documents already exist in the repo.',
      'Operational pages exist where contextual guidance can be surfaced.',
      'No approved-document registry exists yet.',
    ],
    minimumBackendCapabilities: [
      'Catalog and detail endpoints are ready.',
      'Future approved-document registry and ingestion job are required.',
      'Only approved folder/document sources should be exposed to retrieval.',
    ],
    nextSteps: [
      'Define approved document root and metadata contract.',
      'Expose approved-only retrieval API.',
      'Add document version acceptance and training linkage later.',
    ],
  },
  {
    key: 'kpi-oee-narrative-layer',
    title: 'KPI / OEE narrative layer',
    route: '/ai/kpi-oee-narrative-layer',
    readiness: 'DATA_FOUNDATION_REQUIRED',
    visibility: 'ADMIN_ONLY',
    advisoryOnly: true,
    requiresHumanApproval: false,
    summary: 'Useful later, but current observability is not durable enough for trustworthy KPI or OEE narratives.',
    currentEvidence: [
      'Operations UI already has dashboard-style context.',
      'Current observability is mostly in-memory and logger-based.',
      'No durable KPI or OEE mart exists yet.',
    ],
    minimumBackendCapabilities: [
      'Catalog and detail endpoints are ready.',
      'Durable metrics warehouse is required before meaningful narratives.',
      'Trend and anomaly features should come from validated data products.',
    ],
    nextSteps: [
      'Design a durable metrics model.',
      'Materialize KPI/OEE aggregates.',
      'Only then add narrative summarization.',
    ],
  },
  {
    key: 'predictive-maintenance-printer-camera-assets',
    title: 'Predictive Maintenance for printer/camera assets',
    route: '/ai/predictive-maintenance-printer-camera-assets',
    readiness: 'TELEMETRY_REQUIRED',
    visibility: 'ADMIN_ONLY',
    advisoryOnly: true,
    requiresHumanApproval: false,
    summary: 'Not a near-term fit because the repo does not yet persist telemetry history required for credible prediction.',
    currentEvidence: [
      'Printer device records currently focus on configuration and status.',
      'Print jobs store outcomes, but not long-term equipment telemetry.',
      'No camera quality trend store or maintenance event model exists.',
    ],
    minimumBackendCapabilities: [
      'Catalog and detail endpoints are ready.',
      'Device telemetry ingestion is required before any predictive model.',
      'Maintenance event history must exist before advisories can be trusted.',
    ],
    nextSteps: [
      'Collect printer and camera telemetry streams.',
      'Persist maintenance and quality trend history.',
      'Defer predictive logic until data quality is proven.',
    ],
  },
];

let deviationDrafts: any[] = [
  {
    id: 'draft-1',
    title: 'Deviation draft for PO-CSV-001',
    summary: 'Advisory draft generated for a print verification mismatch with reconciliation evidence attached.',
    status: 'DRAFT',
    correlationId: 'corr-ai-draft-1',
    createdAt: iso(Date.now() - 20 * 60 * 1000),
    updatedAt: iso(Date.now() - 20 * 60 * 1000),
    createdByUserId: 'u1',
    workOrder: {
      id: 'WO-CSV',
      poNumber: 'PO-CSV-001',
      batchNumber: 'BATCH-001',
      status: 'PROVISIONED',
      reportingStatus: 'NOT_READY',
      productName: 'Antidol 500mg Film Tablet (OQ)',
    },
    draftPayload: {
      title: 'Deviation draft for PO-CSV-001',
      summary: 'Advisory draft generated for work order PO-CSV-001. Reconciliation evidence is available and one print workflow needs QA review.',
      advisoryBoundary: 'AI output is draft-only. Human QA review and existing e-sign controls remain mandatory.',
      observedSignals: ['Work order status is PROVISIONED.', 'Latest reconciliation snapshot hash is hash-seed-1.'],
      suspectedImpact: ['Printed evidence may require QA confirmation.'],
      recommendedActions: ['Review print history.', 'Confirm reconciliation snapshot.', 'Keep final approval behind QA and e-sign.'],
      sourceMetrics: { printJobCount: 1, failedPrintJobs: 0, pendingPrintJobs: 1, auditEventCount: 2, hasReconciliation: true },
    },
    provenance: {
      recommendationRunId: 'run-1',
      moduleKey: 'deviation-copilot',
      provider: 'INTERNAL_RULE_ENGINE',
      modelName: 'deviation-copilot-bootstrap',
      promptVersion: 1,
      promptTemplate: { id: 'prompt-1', templateName: 'deviation-draft-bootstrap', templateVersion: 1 },
      model: { id: 'model-1', provider: 'INTERNAL_RULE_ENGINE', modelName: 'deviation-copilot-bootstrap', modelVersion: '2026-03-10' },
      inputHash: 'input-hash-seed',
      outputHash: 'output-hash-seed',
      evidenceRefs: [{ type: 'WORK_ORDER', id: 'WO-CSV', ref: 'PO-CSV-001' }],
      createdAt: iso(Date.now() - 20 * 60 * 1000),
    },
  },
];

let products: Product[] = [
  {
    id: 'P-1',
    ownerId: 'COMP-1',
    productCode: '08681111111117',
    name: 'Antidol 500mg Film Tablet (OQ)',
    description: 'OQ test product',
    manufacturer: 'PharmaGen Inc.',
    countryOfOrigin: 'TR',
    market: 'TR',
    productEnvironment: 'production',
    l4ConfigId: 'L4CFG-1',
    l4SystemId: 'TR_TRACELINK_OQ',
    l4ConfigVersion: 3,
    levels: [
      { levelType: 'UNIT', packageQuantity: 1, ndcInput: '12345-6789-01', ndc11: '12345-6789-01' },
      { levelType: 'CASE', packageQuantity: 12, caseGtin: '18681111111114', ndcInput: '12345-6789-02', ndc11: '12345-6789-02' },
    ],
    status: 'APPROVED',
    createdAt: iso(Date.now() - 86400000 * 12),
    updatedAt: iso(Date.now() - 3600000),
  },
  {
    id: 'P-2',
    ownerId: 'COMP-1',
    productCode: '08680000000001',
    name: 'Demo Product Beta',
    description: 'Awaiting approval',
    manufacturer: 'PharmaGen Inc.',
    countryOfOrigin: 'TR',
    market: 'TR',
    productEnvironment: 'production',
    l4ConfigId: 'L4CFG-2',
    l4SystemId: 'TR_TRACELINK_OQ',
    l4ConfigVersion: 2,
    levels: [
      { levelType: 'UNIT', packageQuantity: 1, ndcInput: '54321-6789-01', ndc11: '54321-6789-01' },
      { levelType: 'CASE', packageQuantity: 10, caseGtin: '18680000000008', ndcInput: '54321-6789-02', ndc11: '54321-6789-02' },
    ],
    status: 'PENDING',
    createdAt: iso(Date.now() - 86400000 * 5),
    updatedAt: iso(Date.now() - 7200000),
  },
];
const seedProducts = clone(products);

let externalSystems: ExternalSystem[] = [
  {
    id: 'L4CFG-1',
    l4SystemId: 'TR_TRACELINK_OQ',
    partnerName: 'TraceLink',
    marketRegion: 'TR',
    environment: 'production',
    configVersion: 3,
    approvalStatus: 'APPROVED',
    validationStatus: 'VALIDATED',
    regulatoryScope: ['TR_ITS'],
    changeControlRef: 'CC-2025-001',
    approvedByUserId: 'qa-1',
    approvedAt: iso(Date.now() - 86400000 * 3),
    effectiveFrom: iso(Date.now() - 86400000 * 2),
    isActive: true,
    endpointUrl: 'https://example.invalid/oq',
    senderGln: '8680000000000',
    receiverGln: '0891234567890',
    allowedPrefixes: '8680001,8680002',
    messageStandard: 'SNX_V3',
    plantLocationId: 'PLANT_01',
    createdAt: iso(Date.now() - 86400000 * 10),
    updatedAt: iso(Date.now() - 3600000),
  },
  {
    id: 'L4CFG-2',
    l4SystemId: 'TR_TRACELINK_OQ',
    partnerName: 'TraceLink',
    marketRegion: 'TR',
    environment: 'production',
    configVersion: 2,
    approvalStatus: 'PENDING_QA',
    validationStatus: 'NEEDS_REVALIDATION',
    regulatoryScope: ['TR_ITS'],
    changeControlRef: 'CC-2024-088',
    effectiveFrom: iso(Date.now() + 86400000 * 3),
    isActive: false,
    endpointUrl: 'https://example.invalid/oq-v2',
    senderGln: '8680000000000',
    receiverGln: '0891234567890',
    allowedPrefixes: '8680001,8680002',
    messageStandard: 'SNX_V3',
    plantLocationId: 'PLANT_01',
    createdAt: iso(Date.now() - 86400000 * 20),
    updatedAt: iso(Date.now() - 7200000),
  },
];
const seedExternalSystems = clone(externalSystems);

let mappingProfiles: MappingProfile[] = [
  { id: 'MP-1', name: 'US-DSCSA', version: 2, status: 'active', createdAt: iso(Date.now() - 86400000 * 20), updatedAt: iso(Date.now() - 3600000), description: 'Active DSCSA mapping' },
  { id: 'MP-2', name: 'US-DSCSA', version: 1, status: 'retired', createdAt: iso(Date.now() - 86400000 * 40), updatedAt: iso(Date.now() - 86400000 * 10), description: 'Previous active' },
  { id: 'MP-3', name: 'EU-FMD', version: 1, status: 'draft', createdAt: iso(Date.now() - 86400000 * 2), updatedAt: iso(Date.now() - 86400000 * 2), description: 'Initial EU draft' },
];
const seedMappingProfiles = clone(mappingProfiles);

let companies = [
  {
    id: 'COMP-1',
    companyCode: 'PHARMAGEN',
    companyPrefix: 'PHARMAGEN',
    companyName: 'PharmaGen Inc.',
    corporateGln: '8681111111111',
    companyGln: '8681111111111',
    gln: '8681111111111',
    address: '123 Innovation Drive, Biotech City, TR',
    marketRegion: 'TR',
    fdaFeiNumber: 'FEI-1234567',
    ndcLabelerCode: 'NDC-98765',
    isActive: true,
    createdAt: iso(Date.now() - 86400000 * 50),
    updatedAt: iso(Date.now() - 86400000 * 3),
  },
];
const seedCompanies = clone(companies);

let tradingPartners = [
  {
    id: 'TP-1',
    companyName: 'Anatolia Distribution',
    name: 'Anatolia Distribution',
    companyPrefix: 'ANATOLIA',
    corporateGln: '8682222222222',
    companyGln: '8682222222222',
    gln: '8682222222222',
    type: 'DISTRIBUTOR',
    address: 'Istanbul, TR',
    isActive: true,
    createdAt: iso(Date.now() - 86400000 * 30),
    updatedAt: iso(Date.now() - 86400000 * 1),
  },
];
const seedTradingPartners = clone(tradingPartners);

let packagingLines = [
  {
    id: 'LINE-CFG-01',
    lineCode: 'LINE-01',
    lineName: 'Primary Packaging Line',
    siteId: 'PLANT-01',
    siteName: 'Gebze Plant',
    isActive: true,
    createdAt: iso(Date.now() - 86400000 * 20),
    updatedAt: iso(Date.now() - 86400000),
  },
  {
    id: 'LINE-CFG-02',
    lineCode: 'LINE-02',
    lineName: 'Secondary Packaging Line',
    siteId: 'PLANT-01',
    siteName: 'Gebze Plant',
    isActive: true,
    createdAt: iso(Date.now() - 86400000 * 10),
    updatedAt: iso(Date.now() - 86400000 * 2),
  },
];
const seedPackagingLines = clone(packagingLines);

const baseProductForOrders = products[0];
let workOrders: WorkOrder[] = [
  {
    id: 'WO-409',
    poNumber: 'PO-CSV-409',
    status: 'PROVISIONED',
    batchNumber: 'BATCH-409',
    expiryDate: iso(Date.now() + 86400000 * 90),
    productionDate: iso(Date.now() - 86400000 * 3),
    targetQuantity: 2,
    producedQuantity: null,
    productMaster: {
      id: baseProductForOrders.id,
      productName: baseProductForOrders.name,
      materialNumber: baseProductForOrders.productCode,
      gtin: baseProductForOrders.productCode,
      status: 'APPROVED',
    } as any,
    tenantKey: 'tenant-001',
    targetMarketRegion: 'TR',
    lineId: 'LINE-01',
    siteId: 'PLANT-01',
    createdAt: iso(Date.now() - 1800000),
    closedAt: null,
    closedById: null,
    closedByName: null,
    qaReleasedAt: null,
    qaReleasedById: null,
    qaReleaseReason: null,
    qaReleaseMeaning: null,
    qaReleaseCorrelationId: null,
    reportingStatus: 'NOT_READY',
    printJobs: [],
  },
  {
    id: 'WO-CSV',
    poNumber: 'PO-CSV-001',
    status: 'PROVISIONED',
    batchNumber: 'BATCH-001',
    expiryDate: iso(Date.now() + 86400000 * 120),
    productionDate: iso(Date.now() - 86400000 * 5),
    targetQuantity: 3,
    producedQuantity: null,
    productMaster: {
      id: baseProductForOrders.id,
      productName: baseProductForOrders.name,
      materialNumber: baseProductForOrders.productCode,
      gtin: baseProductForOrders.productCode,
      status: 'APPROVED',
    } as any,
    tenantKey: 'tenant-001',
    targetMarketRegion: 'TR',
    lineId: 'LINE-01',
    siteId: 'PLANT-01',
    createdAt: iso(Date.now() - 3600000),
    closedAt: null,
    closedById: null,
    closedByName: null,
    qaReleasedAt: null,
    qaReleasedById: null,
    qaReleaseReason: null,
    qaReleaseMeaning: null,
    qaReleaseCorrelationId: null,
    reportingStatus: 'NOT_READY',
    printJobs: [
      {
        id: 'job-l2-1',
        jobNo: 'PJ-L2-1',
        quantityRequested: 2,
        targetDevice: 'PRINTER_API',
        labelLevel: 'UNIT',
        templateId: null,
        status: 'PENDING',
        snapshotHash: 'seed-hash',
        correlationId: correlation(),
        idempotencyKey: null,
        externalJobRef: null,
        stationId: 'L2-01',
        verifiedAt: null,
        verifiedBy: null,
        verificationMeta: null,
        errorMessage: null,
        dispatchResponse: null,
        dispatchPayload: null,
        createdBy: 'qa-user',
        createdAt: iso(Date.now() - 600000),
      } as any,
    ],
  },
];
const seedWorkOrders = clone(workOrders);
const printJobIdempotency = new Map<string, any>();
let reconciliationRun: any = null;

let shipmentOrderDrafts: ShipmentOrderDraft[] = [
  {
    id: 'SHO-1',
    shipmentOrderNo: 'SHO-20260318-0001',
    destinationId: 'TP-1',
    destination: { id: 'TP-1', name: 'Dest Partner 1', gln: '8681111111111', type: 'MAH' },
    readPointGln: '8680000000001',
    trackingNumber: null,
    invoiceNumber: 'INV-1001',
    shipToBusinessGln: '8681111111111',
    shipToDestinationGln: '8681111111111',
    customerCorporateGln: '8680000000001',
    customerShipFromGln: '8680000000001',
    planningMode: 'FULL_SHIPMENT',
    status: 'READY_FOR_EXECUTION',
    totalRequestedQuantity: 120,
    totalFulfilledQuantity: 0,
    createdById: 'mock-user',
    reportingShipmentId: null,
    closedAt: null,
    createdAt: iso(Date.now() - 7200000),
    updatedAt: iso(Date.now() - 3600000),
    lineCount: 1,
    lines: [
      {
        id: 'SHO-1-L1',
        sourceWorkOrderId: workOrders[0]?.id || 'WO-1',
        productId: workOrders[0]?.productMaster?.id || null,
        productName: workOrders[0]?.productMaster?.productName || 'Antidol 500mg Film Tablet (OQ)',
        productCode: workOrders[0]?.productMaster?.materialNumber || workOrders[0]?.productMaster?.productCode || 'MAT-001',
        gtin: workOrders[0]?.productMaster?.gtin || '08681111111117',
        poNumber: workOrders[0]?.poNumber || 'PO-1001',
        batchNumber: workOrders[0]?.batchNumber || 'BATCH-001',
        itemUom: 'BOX',
        targetQuantity: 120,
        requestedQuantity: 120,
        fulfilledQuantity: 0,
        remainingQuantity: 120,
        lineStatus: 'PLANNED',
      },
    ],
    summary: {
      poNumbers: [workOrders[0]?.poNumber || 'PO-1001'],
      batches: [workOrders[0]?.batchNumber || 'BATCH-001'],
      productNames: [workOrders[0]?.productMaster?.productName || 'Antidol 500mg Film Tablet (OQ)'],
      remainingQuantity: 120,
      destinationName: 'Dest Partner 1',
    },
  },
];
const seedShipmentOrderDrafts = clone(shipmentOrderDrafts);

function getMockWorkOrderShipmentAvailability(order: WorkOrder) {
  const shippableBaseQuantity = Number(order.producedQuantity || order.targetQuantity || 0);
  const reservedShipmentQuantity = shipmentOrderDrafts.reduce((sum, shipmentOrder) => {
    if (String(shipmentOrder.status || '').toUpperCase() === 'CANCELED') {
      return sum;
    }
    return sum + shipmentOrder.lines.reduce((lineSum, line) => {
      if (line.sourceWorkOrderId !== order.id) {
        return lineSum;
      }
      if (String(line.lineStatus || '').toUpperCase() === 'CANCELED') {
        return lineSum;
      }
      return lineSum + Number(line.requestedQuantity || 0);
    }, 0);
  }, 0);
  const availableShipmentQuantity = Math.max(shippableBaseQuantity - reservedShipmentQuantity, 0);
  return {
    reservedShipmentQuantity,
    availableShipmentQuantity,
    shipmentFullyAllocated: availableShipmentQuantity <= 0 && reservedShipmentQuantity > 0,
  };
}

function attachMockWorkOrderShipmentAvailability(order: WorkOrder): WorkOrder {
  return {
    ...order,
    ...getMockWorkOrderShipmentAvailability(order),
  };
}

let shipments: Shipment[] = [
  {
    id: 'SHP-1001',
    destinationId: 'TP-1',
    destination: { id: 'TP-1', name: 'Dest Partner 1', gln: '8681111111111', type: 'MAH' },
    readPointGln: '8681111111111',
    ownerGln: '8681111111111',
    status: 'CREATED',
    l4TransmissionStatus: 'PENDING',
    governmentReportingStatus: 'PENDING',
    l4TransmissionMeta: { attempts: 0, lastAttemptAt: iso(Date.now() - 600000) },
    governmentReportingMeta: { attempts: 0, lastAttemptAt: null },
    itemCount: 1,
    items: [{ ssccId: 'sscc-1001', sscc18: '123456789012345675', level: 'CASE', status: 'SHIPPED' }],
  },
  {
    id: 'SHP-1002',
    destinationId: 'TP-2',
    destination: { id: 'TP-2', name: 'Dest Partner 2', gln: '8682222222222', type: 'MAH' },
    readPointGln: '8682222222222',
    ownerGln: '8682222222222',
    status: 'CREATED',
    l4TransmissionStatus: 'FAIL',
    governmentReportingStatus: 'PENDING',
    l4TransmissionMeta: { attempts: 2, lastAttemptAt: iso(Date.now() - 300000), backoffMs: 120000 },
    governmentReportingMeta: { attempts: 0, lastAttemptAt: null },
    itemCount: 1,
    items: [{ ssccId: 'sscc-1002', sscc18: '123456789012345683', level: 'CASE', status: 'SHIPPED' }],
  },
    {
      id: 'SHP-409',
      destinationId: 'TP-409',
      destination: { id: 'TP-409', name: 'Dest Partner 409', gln: '8684094094094', type: 'MAH' },
      readPointGln: '8684094094094',
      ownerGln: '8684094094094',
      status: 'CREATED',
      l4TransmissionStatus: 'FAIL',
      governmentReportingStatus: 'PENDING',
      l4TransmissionMeta: { attempts: 1, lastAttemptAt: iso(Date.now() - 120000), backoffMs: 60000 },
      governmentReportingMeta: { attempts: 0, lastAttemptAt: null },
      itemCount: 1,
      items: [{ ssccId: 'sscc-409', sscc18: '123456789012345691', level: 'CASE', status: 'SHIPPED' }],
    },
  {
    id: 'SHP-RETRY',
    destinationId: 'TP-3',
    destination: { id: 'TP-3', name: 'Dest Partner 3', gln: '8683333333333', type: 'MAH' },
    readPointGln: '8683333333333',
    ownerGln: '8683333333333',
    status: 'CREATED',
    l4TransmissionStatus: 'FAIL',
    governmentReportingStatus: 'FAIL',
    l4TransmissionMeta: { attempts: 1, lastAttemptAt: iso(Date.now() - 120000), backoffMs: 30000 },
    governmentReportingMeta: { attempts: 1, lastAttemptAt: iso(Date.now() - 120000), backoffMs: 30000 },
    itemCount: 1,
    items: [{ ssccId: 'sscc-retry', sscc18: '123456789012345709', level: 'CASE', status: 'SHIPPED' }],
  },
];
const seedShipments = clone(shipments);

let availableSscc: AvailableSscc[] = [
  { sscc18: '123456789012345675', elementString: '(00)123456789012345675', hri: '(00)123456789012345675', level: 'CASE', status: 'AGGREGATED', ownerGln: '8681111111111' },
  { sscc18: '123456789012345683', elementString: '(00)123456789012345683', hri: '(00)123456789012345683', level: 'CASE', status: 'CLOSED', ownerGln: '8682222222222' },
  { sscc18: '123456789012345709', elementString: '(00)123456789012345709', hri: '(00)123456789012345709', level: 'PALLET', status: 'AGGREGATED', ownerGln: '8683333333333' },
];
const seedAvailableSscc = clone(availableSscc);

let snPools: SnPool[] = [
  {
    id: 'POOL-UNIT',
    tenantId: 'tenant-001',
    productId: 'P-1',
    productName: 'Antidol 500mg Film Tablet (OQ)',
    gtin: '08681111111117',
    market: 'TR',
    level: 'UNIT',
    poolFree: 1200,
    poolReserved: 200,
    minThreshold: 500,
    refillBatchQty: 2000,
    providerKey: 'L4CFG-1',
    l4SystemId: 'TR_TRACELINK_OQ',
    l4ConfigVersion: 3,
    lastReplenishAt: iso(Date.now() - 3600000),
    createdAt: iso(Date.now() - 86400000 * 5),
    updatedAt: iso(Date.now() - 600000),
  },
  {
    id: 'POOL-CASE',
    tenantId: 'tenant-001',
    productId: 'P-1',
    productName: 'Antidol 500mg Film Tablet (OQ)',
    gtin: '08681111111117',
    market: 'TR',
    level: 'CASE',
    poolFree: 30,
    poolReserved: 5,
    minThreshold: 50,
    refillBatchQty: 200,
    providerKey: 'L4CFG-1',
    l4SystemId: 'TR_TRACELINK_OQ',
    l4ConfigVersion: 3,
    lastReplenishAt: iso(Date.now() - 7200000),
    createdAt: iso(Date.now() - 86400000 * 10),
    updatedAt: iso(Date.now() - 600000),
  },
];
const seedSnPools = clone(snPools);

let snJobGroups: SnJobGroup[] = [
  {
    id: 'SNG-1',
    tenantId: 'tenant-001',
    productId: 'P-1',
    productName: 'Antidol 500mg Film Tablet (OQ)',
    gtin: '08681111111117',
    market: 'TR',
    mode: 'AUTO_THRESHOLD',
    reason: 'Auto threshold replenish',
    bufferPct: 15,
    providerOverride: null,
    requestedQty: 1000,
    requestedBy: 'system',
    correlationId: 'corr-1',
    idempotencyKey: 'idem-auto-1',
    l4SystemId: 'TR_TRACELINK_OQ',
    l4ConfigVersion: 3,
    responseSummary: 'Dispatched to L4',
    status: 'IN_PROGRESS',
    items: [
      {
        id: 'SNG-1-UNIT',
        groupId: 'SNG-1',
        providerKey: 'L4CFG-1',
        level: 'UNIT',
        requestedQty: 1000,
        status: 'IN_PROGRESS',
        l4SystemId: 'TR_TRACELINK_OQ',
        l4ConfigVersion: 3,
        l4RequestId: 'req-1',
        responseSummary: 'Queued at L4',
        errorMessage: null,
        retryCount: 0,
        startedAt: iso(Date.now() - 300000),
        finishedAt: null,
        createdAt: iso(Date.now() - 7200000),
        updatedAt: iso(Date.now() - 300000),
      },
    ],
    createdAt: iso(Date.now() - 7200000),
    updatedAt: iso(Date.now() - 300000),
  },
  {
    id: 'SNG-2',
    tenantId: 'tenant-001',
    productId: 'P-1',
    productName: 'Antidol 500mg Film Tablet (OQ)',
    gtin: '08681111111117',
    market: 'TR',
    mode: 'PO_GATING',
    reason: 'PO gating auto job',
    bufferPct: 20,
    providerOverride: null,
    requestedQty: 200,
    requestedBy: 'qa',
    correlationId: 'corr-2',
    idempotencyKey: 'idem-po-1',
    l4SystemId: 'TR_TRACELINK_OQ',
    l4ConfigVersion: 3,
    responseSummary: 'L4 timeout',
    status: 'FAILED',
    items: [
      {
        id: 'SNG-2-CASE',
        groupId: 'SNG-2',
        providerKey: 'L4CFG-1',
        level: 'CASE',
        requestedQty: 200,
        status: 'FAILED',
        l4SystemId: 'TR_TRACELINK_OQ',
        l4ConfigVersion: 3,
        l4RequestId: 'req-2',
        responseSummary: null,
        errorMessage: 'L4 endpoint timeout',
        retryCount: 1,
        startedAt: iso(Date.now() - 1200000),
        finishedAt: null,
        createdAt: iso(Date.now() - 86400000),
        updatedAt: iso(Date.now() - 600000),
      },
    ],
    createdAt: iso(Date.now() - 86400000),
    updatedAt: iso(Date.now() - 600000),
  },
];
const seedSnJobGroups = clone(snJobGroups);
const seenIdempotencyKeys = new Set<string>();

let huTree: HuNode[] = [
  { sscc: 'SSCC-OLD', archived: false, hash: 'h-sscc-old', children: [{ sgtin: 'SGTIN-1' }, { sgtin: 'SGTIN-2' }, { sgtin: 'SGTIN-3' }] },
  { sscc: 'SSCC-NEW', archived: false, hash: 'h-sscc-new', children: [{ sgtin: 'SGTIN-10' }] },
  { sscc: 'SSCC-409', archived: false, hash: 'h-sscc-409', children: [{ sgtin: 'C-1' }] },
  { sscc: 'SSCC-AUDIT', archived: false, hash: 'h-sscc-audit', children: [{ sgtin: 'A-1' }] },
];
const seedHuTree = clone(huTree);

type OpsHuNode = {
  id: string;
  value: string;
  level: string;
  identifierType: string;
  status: string;
  parentId: string | null;
  children: OpsHuNode[];
};

const CHILD_LEVEL_BY_PARENT_LEVEL: Record<string, string> = {
  BUNDLE: 'UNIT',
  CASE: 'BUNDLE',
  PALLET: 'CASE',
};

function findOpsHuNodeById(nodes: OpsHuNode[], targetId: string): OpsHuNode | null {
  for (const node of nodes) {
    if (node.id === targetId) return node;
    const nestedMatch = findOpsHuNodeById(node.children || [], targetId);
    if (nestedMatch) return nestedMatch;
  }
  return null;
}

function removeOpsHuNodeById(nodes: OpsHuNode[], targetId: string): OpsHuNode | null {
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    if (node.id === targetId) {
      nodes.splice(index, 1);
      return node;
    }
    const removed = removeOpsHuNodeById(node.children || [], targetId);
    if (removed) return removed;
  }
  return null;
}

let opsHuTree: OpsHuNode[] = [
  {
    id: 'hu-1',
    value: 'SSCC-NEW',
    level: 'CASE',
    identifierType: 'SSCC',
    status: 'AGGREGATED',
    parentId: null,
    children: [
      {
        id: 'hu-1-1',
        value: '(01)08681111111117(21)SER-1001',
        level: 'UNIT',
        identifierType: 'SGTIN',
        status: 'AGGREGATED',
        parentId: 'hu-1',
        children: [],
      },
    ],
  },
];
const seedOpsHuTree = clone(opsHuTree);

let opsHuEvents = [
  {
    parent: 'SSCC-NEW',
    children: ['(01)08681111111117(21)SER-1001'],
    eventType: 'ADD',
    eventTime: iso(Date.now() - 60000),
    userId: 'operator-1',
    reason: 'SCAN_AGGREGATE',
  },
];
const seedOpsHuEvents = clone(opsHuEvents);

let aggEvents: AggregationEvent[] = [
  { timestamp: iso(Date.now() - 3600000), correlationId: 'corr-initial', operator: 'system', action: 'seed', beforeHash: 'h0', afterHash: 'h1' },
];
const seedAggEvents = clone(aggEvents);

type MockAuditEvent = {
  id: string;
  action: string;
  entityId?: string | null;
  poNumber?: string | null;
  performedBy?: string | null;
  reason?: string | null;
  signatureMeaning?: string | null;
  isSigned?: boolean;
  oldValue?: unknown;
  newValue?: unknown;
  correlationId?: string | null;
  auditRef?: string | null;
  createdAt: string;
};

let auditEvents: MockAuditEvent[] = [
  {
    id: 'AUD-1',
    action: 'SCAN_VERIFY',
    entityId: 'SER-1001',
    poNumber: 'PO-CSV-001',
    performedBy: 'operator-1',
    reason: 'Scan action=VERIFY result=SUCCESS',
    isSigned: false,
    oldValue: { status: 'PRINTED' },
    newValue: { status: 'VERIFIED' },
    correlationId: 'corr-audit-1',
    auditRef: 'AUD-REF-1',
    createdAt: iso(Date.now() - 60 * 60 * 1000),
  },
  {
    id: 'AUD-2',
    action: 'QA_RELEASE',
    entityId: 'WO-CSV',
    poNumber: 'PO-CSV-001',
    performedBy: 'qa-user',
    reason: 'Batch QA release',
    signatureMeaning: 'I approve QA release',
    isSigned: true,
    oldValue: { status: 'IN_PROGRESS' },
    newValue: { status: 'QA_RELEASED' },
    correlationId: 'corr-audit-2',
    auditRef: 'AUD-REF-2',
    createdAt: iso(Date.now() - 40 * 60 * 1000),
  },
  {
    id: 'AUD-3',
    action: 'FINALIZE_REPORT',
    entityId: 'WO-CSV',
    poNumber: 'PO-CSV-001',
    performedBy: 'qa-user',
    reason: 'Finalize reporting',
    signatureMeaning: 'I approve final report',
    isSigned: true,
    oldValue: { reportingStatus: 'READY_FOR_REPORTING' },
    newValue: { reportingStatus: 'REPORTED' },
    correlationId: 'corr-audit-3',
    auditRef: 'AUD-REF-3',
    createdAt: iso(Date.now() - 20 * 60 * 1000),
  },
];
const seedAuditEvents = clone(auditEvents);

const labelMappings = [
  {
    id: 'map-1',
    companyId: 'company-1',
    templateId: 'LW_UNIT_V1',
    templateFormat: 'NICELABEL',
    templateBody: null,
    packagingLevel: 'UNIT',
    outputPayloadType: 'CSV',
    fieldPreview: ['GTIN', 'Serial', 'Lot', 'Expiry'],
    tenant: 'tenant-001',
    lineId: 'LINE-01',
    printerId: '11111111-1111-4111-8111-111111111111',
    createdAt: iso(Date.now() - 86400000),
    updatedAt: iso(Date.now() - 3600000),
  },
  {
    id: 'map-2',
    companyId: 'company-1',
    templateId: 'LW_CASE_V1',
    templateFormat: 'NICELABEL',
    templateBody: null,
    packagingLevel: 'CASE',
    outputPayloadType: 'CSV',
    fieldPreview: ['GTIN', 'SSCC', 'Lot', 'Expiry', 'GS1'],
    tenant: 'tenant-001',
    lineId: 'LINE-01',
    printerId: '11111111-1111-4111-8111-111111111111',
    createdAt: iso(Date.now() - 86400000),
    updatedAt: iso(Date.now() - 3600000),
  },
  {
    id: 'map-3',
    companyId: 'company-1',
    templateId: 'LW_PALLET_V1',
    templateFormat: 'NICELABEL',
    templateBody: null,
    packagingLevel: 'PALLET',
    outputPayloadType: 'CSV',
    fieldPreview: ['SSCC', 'GS1'],
    tenant: 'tenant-001',
    lineId: 'LINE-01',
    printerId: '11111111-1111-4111-8111-111111111111',
    createdAt: iso(Date.now() - 86400000),
    updatedAt: iso(Date.now() - 3600000),
  },
];

const makeHash = (input: string) => {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return `h-${hash.toString(16)}`;
};

const validatePrintVerificationBody = (body: any): string | null => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'Invalid callback body: object expected.';
  }
  const allowedRoot = new Set(['stationId', 'operatorId', 'timestamp', 'codes']);
  for (const key of Object.keys(body)) {
    if (!allowedRoot.has(key)) {
      return `Invalid callback body field: ${key}`;
    }
  }
  if (body.stationId !== undefined && typeof body.stationId !== 'string') {
    return 'stationId must be a string.';
  }
  if (body.operatorId !== undefined && typeof body.operatorId !== 'string') {
    return 'operatorId must be a string.';
  }
  if (body.timestamp !== undefined) {
    if (typeof body.timestamp !== 'string' || Number.isNaN(Date.parse(body.timestamp))) {
      return 'timestamp must be a valid ISO date string.';
    }
  }
  if (!Array.isArray(body.codes) || body.codes.length === 0) {
    return 'codes must be a non-empty array.';
  }
  const allowedCode = new Set(['value', 'result', 'errorCode', 'readFailureReason', 'imageRef', 'attemptCount']);
  for (const code of body.codes) {
    if (!code || typeof code !== 'object' || Array.isArray(code)) {
      return 'Each code item must be an object.';
    }
    for (const key of Object.keys(code)) {
      if (!allowedCode.has(key)) {
        return `Invalid code field: ${key}`;
      }
    }
    if (typeof code.value !== 'string' || !code.value.trim()) {
      return 'code.value must be a non-empty string.';
    }
    if (code.result !== 'OK' && code.result !== 'FAIL') {
      return 'code.result must be OK or FAIL.';
    }
    if (code.errorCode !== undefined && typeof code.errorCode !== 'string') {
      return 'code.errorCode must be a string.';
    }
    if (code.readFailureReason !== undefined && typeof code.readFailureReason !== 'string') {
      return 'code.readFailureReason must be a string.';
    }
    if (code.imageRef !== undefined && typeof code.imageRef !== 'string') {
      return 'code.imageRef must be a string.';
    }
    if (code.attemptCount !== undefined && (!Number.isInteger(code.attemptCount) || code.attemptCount < 0)) {
      return 'code.attemptCount must be an integer >= 0.';
    }
  }
  return null;
};

const stableSerials = [
  '00330123456789',
  '00330123456780',
  '00330123456781',
  '00330123456782',
  '00330123456783',
  '00330123456784',
  '00330123456785',
  '00330123456786',
];

type SerialState = { status: 'PRINTED' | 'VERIFIED' | 'COMMISSIONED'; processedAt: string; correlationId?: string; auditRef?: string };
let serialStateByOrder: Record<string, Record<string, SerialState>> = {};
let serialOwner: Record<string, string> = {};
let serialCursorByOrder: Record<string, number> = {};
const csvStore = new Map<string, { csv: string; snapshotHash: string; correlationId: string; orderId: string }>();
const frozenSerialsByJob = new Map<string, { orderId: string; serials: string[] }>();
let lastPrintJobRequestMeta: { idempotencyKey?: string | null; correlationId?: string | null; targetDevice?: string | null; body?: any } = {};

export function resetMswData() {
  products = clone(seedProducts);
  externalSystems = clone(seedExternalSystems);
  mappingProfiles = clone(seedMappingProfiles);
  companies = clone(seedCompanies);
  tradingPartners = clone(seedTradingPartners);
  packagingLines = clone(seedPackagingLines);
  workOrders = clone(seedWorkOrders);
  shipments = clone(seedShipments);
  shipmentOrderDrafts = clone(seedShipmentOrderDrafts);
  availableSscc = clone(seedAvailableSscc);
  snPools = clone(seedSnPools);
  snJobGroups = clone(seedSnJobGroups);
  seenIdempotencyKeys.clear();
  printJobIdempotency.clear();
  callbackIdempotency.clear();
  reconciliationRun = null;
  huTree = clone(seedHuTree);
  aggEvents = clone(seedAggEvents);
  opsHuTree = clone(seedOpsHuTree);
  opsHuEvents = clone(seedOpsHuEvents);
  auditEvents = clone(seedAuditEvents);
  mockExpired = false;
  mockMustChangePassword = false;
  auditAvailable = true;
  auditChannel.setAvailable(true);
  serialStateByOrder = {};
  serialOwner = {};
  serialCursorByOrder = {};
  csvStore.clear();
  frozenSerialsByJob.clear();
  lastPrintJobRequestMeta = {};
  deviationDraftIdempotency.clear();
}

export function setAuditAvailable(flag: boolean) {
  auditAvailable = flag;
  auditChannel.setAvailable(flag);
}

export function getLastPrintJobRequestMeta() {
  return lastPrintJobRequestMeta;
}

export const handlers = [
  // Products (master-data)
  http.get('/api/master-data/products', () => HttpResponse.json(products)),
  http.get('/api/master-data/products/:id', ({ params }) => {
    const p = products.find((x) => x.id === params.id);
    return p ? HttpResponse.json(p) : HttpResponse.json({ message: 'Not found' }, { status: 404 });
  }),
  http.post('/api/master-data/products', async ({ request }) => {
    const body: any = await request.json();
    if (!body.l4ConfigId) {
      return HttpResponse.json({ code: 'L4_REQUIRED', message: 'L4 config required' }, { status: 422 });
    }
    const l4Match = externalSystems.find((e) => e.id === body.l4ConfigId);
    const newProduct: Product = {
      id: `P-${products.length + 1}`,
      ownerId: body.ownerId,
      productCode: body.productCode,
      gtin: body.gtin,
      name: body.name,
      description: body.description,
      manufacturer: body.manufacturer,
      countryOfOrigin: body.countryOfOrigin,
      market: body.market,
      productEnvironment: body.productEnvironment,
      caseGtin: body.caseGtin,
      itemsPerBundle: body.itemsPerBundle,
      itemsPerCase: body.itemsPerCase,
      casesPerPallet: body.casesPerPallet,
      companyPrefixValue: body.companyPrefixValue,
      levels: enrichLevelsWithMockNdc(body.levels),
      l4ConfigId: body.l4ConfigId,
      l4SystemId: l4Match?.l4SystemId,
      l4ConfigVersion: l4Match?.configVersion,
      status: 'PENDING',
      createdAt: iso(Date.now()),
      updatedAt: iso(Date.now()),
    };
    products = [...products, newProduct];
    return HttpResponse.json(newProduct, { status: 201 });
  }),
  http.patch('/api/master-data/products/:id', async ({ params, request }) => {
    const body: any = await request.json();
    const found = products.find((p) => p.id === params.id);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    Object.assign(found, body, {
      levels: body.levels ? enrichLevelsWithMockNdc(body.levels) : found.levels,
      updatedAt: iso(Date.now()),
    });
    return HttpResponse.json(found);
  }),
  http.post('/api/master-data/products/:id/status', async ({ params, request }) => {
    const found = products.find((p) => p.id === params.id);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const body: any = await request.json();
    found.status = body.status || 'PENDING';
    found.updatedAt = iso(Date.now());
    return HttpResponse.json(found);
  }),
  http.post('/api/master-data/products/:id/l4-override', async ({ params, request }) => {
    const found = products.find((p) => p.id === params.id);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const body: any = await request.json();
    if (!body.l4ConfigId || !body.reason || !body.qaPassword || !body.signatureMeaning) {
      return HttpResponse.json({ code: 'INVALID_OVERRIDE', message: 'Override requires l4ConfigId, qaPassword, reason, signatureMeaning' }, { status: 422 });
    }
    const l4Match = externalSystems.find((e) => e.id === body.l4ConfigId);
    if (!l4Match || l4Match.approvalStatus !== 'APPROVED' || !l4Match.isActive) {
      return HttpResponse.json({ code: 'L4_NOT_ALLOWED', message: 'L4 config not allowed' }, { status: 409 });
    }
    found.l4OverrideApplied = true;
    found.l4OverrideRef = body.overrideRef;
    found.l4OverrideReason = body.reason;
    found.l4OverrideByUserId = 'qa-1';
    found.l4OverrideAt = iso(Date.now());
    found.l4OverrideConfigId = body.l4ConfigId;
    found.l4OverrideSystemId = l4Match.l4SystemId;
    found.l4OverrideConfigVersion = l4Match.configVersion;
    found.auditRef = `AUD-${Math.floor(Math.random() * 100000)}`;
    found.correlationId = correlation();
    return HttpResponse.json(found);
  }),

  // Audit Evidence
  http.get('/api/admin/audit/events', ({ request }) => {
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const pageSize = Math.max(1, Number(url.searchParams.get('pageSize') || 20));
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const action = (url.searchParams.get('action') || '').trim().toUpperCase();
    const entityId = (url.searchParams.get('entityId') || '').trim();
    const poNumber = (url.searchParams.get('poNumber') || '').trim();
    const performedBy = (url.searchParams.get('performedBy') || '').trim().toLowerCase();
    const correlationId = (url.searchParams.get('correlationId') || '').trim();

    let filtered = [...auditEvents];
    if (from) {
      const fromDate = new Date(from).getTime();
      filtered = filtered.filter((item) => new Date(item.createdAt).getTime() >= fromDate);
    }
    if (to) {
      const toDate = new Date(to).getTime() + 24 * 60 * 60 * 1000 - 1;
      filtered = filtered.filter((item) => new Date(item.createdAt).getTime() <= toDate);
    }
    if (action) {
      filtered = filtered.filter((item) => String(item.action || '').toUpperCase().includes(action));
    }
    if (entityId) {
      filtered = filtered.filter((item) => String(item.entityId || '').includes(entityId));
    }
    if (poNumber) {
      filtered = filtered.filter((item) => String(item.poNumber || '').includes(poNumber));
    }
    if (performedBy) {
      filtered = filtered.filter((item) => String(item.performedBy || '').toLowerCase().includes(performedBy));
    }
    if (correlationId) {
      filtered = filtered.filter((item) => String(item.correlationId || '').includes(correlationId));
    }

    filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const total = filtered.length;
    const start = (page - 1) * pageSize;
    const items = filtered.slice(start, start + pageSize);
    return HttpResponse.json({ items, page, pageSize, total });
  }),

  http.get('/api/admin/ai/modules', () => HttpResponse.json(aiModules)),
  http.get('/api/admin/ai/modules/:key', ({ params }) => {
    const found = aiModules.find((item) => item.key === params.key);
    return found ? HttpResponse.json(found) : HttpResponse.json({ message: 'Not found' }, { status: 404 });
  }),
  http.get('/api/admin/ai/deviation-drafts', ({ request }) => {
    const url = new URL(request.url);
    const workOrderId = url.searchParams.get('workOrderId');
    const items = workOrderId
      ? deviationDrafts.filter((item) => item.workOrder.id === workOrderId)
      : deviationDrafts;
    return HttpResponse.json(items);
  }),
  http.get('/api/admin/ai/deviation-drafts/:id', ({ params }) => {
    const found = deviationDrafts.find((item) => item.id === params.id);
    return found ? HttpResponse.json(found) : HttpResponse.json({ message: 'Not found' }, { status: 404 });
  }),
  http.post('/api/admin/ai/deviation-drafts/from-work-order/:workOrderId', async ({ params, request }) => {
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');
    if (!idempotencyKey) return HttpResponse.json({ message: 'Idempotency-Key required' }, { status: 400 });
    const existing = deviationDraftIdempotency.get(idempotencyKey);
    if (existing) return HttpResponse.json(existing);
    const workOrder = workOrders.find((item) => item.id === params.workOrderId);
    if (!workOrder) return HttpResponse.json({ message: 'Work order not found' }, { status: 404 });
    const body: any = await request.json();
    const createdAt = iso(Date.now());
    const created = {
      id: `draft-${deviationDrafts.length + 1}`,
      title: `Deviation draft for ${workOrder.poNumber}`,
      summary: `Advisory deviation draft generated for ${workOrder.poNumber}. ${body.observation ? `Observation: ${body.observation}` : 'No extra observation provided.'}`,
      status: 'DRAFT',
      correlationId: request.headers.get('x-correlation-id') || correlation(),
      createdAt,
      updatedAt: createdAt,
      createdByUserId: 'u1',
      workOrder: {
        id: workOrder.id,
        poNumber: workOrder.poNumber,
        batchNumber: workOrder.batchNumber,
        status: workOrder.status,
        reportingStatus: workOrder.reportingStatus,
        productName: workOrder.productMaster?.productName || workOrder.productMaster?.name || null,
      },
      draftPayload: {
        title: `Deviation draft for ${workOrder.poNumber}`,
        summary: `Advisory deviation draft generated for work order ${workOrder.poNumber}.`,
        advisoryBoundary: 'AI output is draft-only. Human QA review and existing e-sign controls remain mandatory.',
        observedSignals: [
          `Work order status is ${workOrder.status}.`,
          body.observation ? `Operator observation: ${body.observation}` : 'No operator observation provided.',
        ],
        suspectedImpact: ['Printed, reconciliation, and audit evidence should be reviewed before approval.'],
        recommendedActions: ['Review print history.', 'Review reconciliation.', 'Keep final approval behind QA and e-sign.'],
        sourceMetrics: {
          printJobCount: workOrder.printJobs?.length || 0,
          failedPrintJobs: (workOrder.printJobs || []).filter((job: any) => job.status === 'FAILED').length,
          pendingPrintJobs: (workOrder.printJobs || []).filter((job: any) => job.status === 'PENDING').length,
          auditEventCount: 2,
          hasReconciliation: body.includeReconciliation !== false,
        },
      },
      provenance: {
        recommendationRunId: `run-${deviationDrafts.length + 1}`,
        moduleKey: 'deviation-copilot',
        provider: 'INTERNAL_RULE_ENGINE',
        modelName: 'deviation-copilot-bootstrap',
        promptVersion: 1,
        promptTemplate: { id: 'prompt-1', templateName: 'deviation-draft-bootstrap', templateVersion: 1 },
        model: { id: 'model-1', provider: 'INTERNAL_RULE_ENGINE', modelName: 'deviation-copilot-bootstrap', modelVersion: '2026-03-10' },
        inputHash: `input-hash-${deviationDrafts.length + 1}`,
        outputHash: `output-hash-${deviationDrafts.length + 1}`,
        evidenceRefs: [{ type: 'WORK_ORDER', id: workOrder.id, ref: workOrder.poNumber }],
        createdAt,
      },
    };
    deviationDrafts = [created, ...deviationDrafts];
    deviationDraftIdempotency.set(idempotencyKey, created);
    return HttpResponse.json(created, { status: 201 });
  }),

  // Work Orders
  http.get('/api/settings/packaging-lines', ({ request }) => {
    const url = new URL(request.url);
    const includeInactive = url.searchParams.get('includeInactive') === 'true';
    const items = includeInactive ? packagingLines : packagingLines.filter((line) => line.isActive !== false);
    return HttpResponse.json(items);
  }),
  http.post('/api/settings/packaging-lines', async ({ request }) => {
    const body: any = await request.json();
    const lineCode = String(body?.lineCode || '').trim();
    const lineName = String(body?.lineName || '').trim();
    const siteId = String(body?.siteId || '').trim();
    const siteName = String(body?.siteName || '').trim() || null;
    if (!lineCode || !lineName || !siteId) {
      return HttpResponse.json({ message: 'lineCode, lineName and siteId are required' }, { status: 400 });
    }
    if (packagingLines.some((line) => line.lineCode === lineCode)) {
      return HttpResponse.json({ message: `Packaging line already exists: ${lineCode}` }, { status: 400 });
    }
    const item = {
      id: `LINE-CFG-${packagingLines.length + 1}`,
      lineCode,
      lineName,
      siteId,
      siteName,
      isActive: true,
      createdAt: iso(Date.now()),
      updatedAt: iso(Date.now()),
    };
    packagingLines = [item, ...packagingLines];
    return HttpResponse.json(item, { status: 201 });
  }),
  http.patch('/api/settings/packaging-lines/:id', async ({ params, request }) => {
    const existing = packagingLines.find((line) => line.id === params.id);
    if (!existing) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const body: any = await request.json();
    if (body?.lineCode && packagingLines.some((line) => line.id !== existing.id && line.lineCode === String(body.lineCode).trim())) {
      return HttpResponse.json({ message: `Packaging line already exists: ${String(body.lineCode).trim()}` }, { status: 400 });
    }
    const next = {
      ...existing,
      lineCode: body?.lineCode ? String(body.lineCode).trim() : existing.lineCode,
      lineName: body?.lineName ? String(body.lineName).trim() : existing.lineName,
      siteId: body?.siteId ? String(body.siteId).trim() : existing.siteId,
      siteName: body?.siteName === undefined ? existing.siteName : String(body.siteName || '').trim() || null,
      updatedAt: iso(Date.now()),
    };
    packagingLines = packagingLines.map((line) => (line.id === existing.id ? next : line));
    return HttpResponse.json(next);
  }),
  http.delete('/api/settings/packaging-lines/:id', ({ params }) => {
    const existing = packagingLines.find((line) => line.id === params.id);
    if (!existing) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    packagingLines = packagingLines.map((line) => (line.id === existing.id ? { ...line, isActive: false, updatedAt: iso(Date.now()) } : line));
    return new HttpResponse(null, { status: 204 });
  }),
  http.get('/api/work-orders', ({ request }) => {
    const url = new URL(request.url);
    const lineId = url.searchParams.get('lineId');
    const executionEligible = url.searchParams.get('executionEligible') === 'true';
    const executionStatuses = new Set(['PLANNED', 'WAITING_SERIALS', 'READY_TO_ASSIGN', 'PROVISIONED', 'IN_PROGRESS', 'IN_PROGRESS_PAUSED']);
    const items = workOrders.filter((order) => {
      if (lineId && order.lineId !== lineId) return false;
      if (executionEligible && !executionStatuses.has(String(order.status || ''))) return false;
      return true;
    });
    return HttpResponse.json(items.map((order) => attachMockWorkOrderShipmentAvailability(order)));
  }),
  http.patch('/api/work-orders/:id/line-assignment', async ({ params, request }) => {
    const order = workOrders.find((item) => item.id === params.id);
    if (!order) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (!['PLANNED', 'WAITING_SERIALS'].includes(String(order.status || ''))) {
      return HttpResponse.json({ message: `Line reassignment allowed only before provisioning. Current status: ${order.status}` }, { status: 409 });
    }
    const esignUser = request.headers.get('x-esign-user') || request.headers.get('X-ESign-User');
    const esignPassword = request.headers.get('x-esign-password') || request.headers.get('X-ESign-Password');
    const esignReason = request.headers.get('x-esign-reason') || request.headers.get('X-ESign-Reason');
    const esignMeaning = request.headers.get('x-esign-meaning') || request.headers.get('X-ESign-Meaning');
    if (!esignUser || !esignPassword || !esignReason || !esignMeaning) {
      return HttpResponse.json({ message: 'Electronic signature required' }, { status: 400 });
    }
    const body: any = await request.json();
    const targetLine = packagingLines.find((line) => line.lineCode === String(body?.lineId || '').trim() && line.isActive !== false);
    if (!targetLine) {
      return HttpResponse.json({ message: `Active packaging line not found: ${String(body?.lineId || '').trim()}` }, { status: 400 });
    }
    order.lineId = targetLine.lineCode;
    order.siteId = targetLine.siteId;
    return HttpResponse.json(order);
  }),
  http.get('/api/work-orders/reporting/closed-pending-qa', () => {
    const reportingOrders = workOrders.filter((order) => order.status === 'CLOSED' && !order.qaReleasedAt);
    return HttpResponse.json(reportingOrders);
  }),
  http.get('/api/work-orders/:id', ({ params }) => {
    const found = workOrders.find((w) => w.id === params.id);
    return found ? HttpResponse.json(attachMockWorkOrderShipmentAvailability(found)) : HttpResponse.json({ message: 'Not found' }, { status: 404 });
  }),
  http.post('/api/work-orders/print-job', async ({ request }) => {
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');
    const correlationHeader = request.headers.get('x-correlation-id');
    const body: any = await request.json();
    lastPrintJobRequestMeta = { idempotencyKey, correlationId: correlationHeader, targetDevice: body?.targetDevice, body };
    if (!auditAvailable) {
      return HttpResponse.json({ code: 'AUDIT_DOWN', message: 'Audit unavailable' }, { status: 503 });
    }
    if (!idempotencyKey) return HttpResponse.json({ message: 'Idempotency-Key required' }, { status: 400 });

    const requestHash = makeHash(JSON.stringify({
      productionOrderId: body.productionOrderId,
      targetDevice: body.targetDevice,
      labelLevel: body.labelLevel,
      quantity: body.quantity,
      templateId: body.templateId,
    }));
    const cached = printJobIdempotency.get(idempotencyKey);
    if (cached) {
      if (cached.requestHash !== requestHash) {
        return HttpResponse.json({ message: 'Idempotency-Key reuse mismatch' }, { status: 400 });
      }
      const resp = cached.response;
      if (body.targetDevice === 'DOWNLOAD_CSV') {
        return HttpResponse.text(resp.csv, {
          headers: {
            'Content-Type': 'text/csv',
            'X-Job-No': resp.job.jobNo,
            'X-Snapshot-Hash': resp.snapshotHash,
            'X-Correlation-Id': resp.correlationId,
            'Idempotency-Key': idempotencyKey,
          },
        });
      }
      return HttpResponse.json(resp);
    }

    const order = workOrders.find((w) => w.id === body.productionOrderId);
    if (!order) return HttpResponse.json({ message: 'Work order not found' }, { status: 404 });
    if (!['PROVISIONED', 'QA_RELEASED', 'IN_PROGRESS'].includes(order.status)) {
      return HttpResponse.json({ code: 'INVALID_STATE', message: `Print CSV invalid in state ${order.status}` }, { status: 400 });
    }
    const hasPendingSameTarget = (order.printJobs || []).some((j: any) => j.targetDevice === (body.targetDevice || 'DOWNLOAD_CSV') && j.status === 'PENDING');
    if (hasPendingSameTarget) {
      return HttpResponse.json({ code: 'PRINT_JOB_CONFLICT', message: 'Existing pending print job for this order/target' }, { status: 409 });
    }
    const level = body.labelLevel || 'UNIT';
    const quantity = Number(body.quantity || order.targetQuantity || stableSerials.length);
    const cursor = serialCursorByOrder[order.id] ?? 0;
    const selectedSerials = level === 'UNIT' ? stableSerials.slice(cursor, cursor + quantity) : [];
    serialCursorByOrder[order.id] = cursor + selectedSerials.length;
    selectedSerials.forEach((sn) => {
      serialOwner[sn] = order.id;
    });
    const generatedParentLabels = level === 'UNIT'
      ? []
      : Array.from({ length: quantity }, (_, index) => {
          const seed = `${order.poNumber}-${level}-${cursor + index + 1}`;
          const suffix = String(100000 + cursor + index + 1).padStart(6, '0');
          return {
            sscc: `00${makeHash(seed).replace(/[^0-9]/g, '').slice(0, 10)}${suffix}`.slice(0, 18),
            gtin: level === 'CASE' ? (order.productMaster.caseGtin || order.productMaster.gtin) : '',
          };
        });
    const jobNo = `PJ-MSW-${(order.printJobs || []).length + 1}`;
    const snapshotHash = makeHash([
      order.poNumber,
      order.batchNumber,
      order.expiryDate,
      level,
      body.targetDevice,
      ...selectedSerials,
      ...generatedParentLabels.map((item) => item.sscc),
    ].join('|'));
    const now = iso(Date.now());
    const correlationId = correlationHeader || correlation();
    const job = {
      id: `job-${jobNo}`,
      jobNo,
      quantityRequested: level === 'UNIT' ? selectedSerials.length : generatedParentLabels.length,
      targetDevice: body.targetDevice || 'DOWNLOAD_CSV',
      labelLevel: level,
      templateId: body.templateId || null,
      status: 'PENDING',
      snapshotHash,
      correlationId,
      idempotencyKey,
      createdBy: 'qa-user',
      createdAt: now,
    } as any;
    order.printJobs = [...(order.printJobs || []), job];
    frozenSerialsByJob.set(jobNo, { orderId: order.id, serials: [...selectedSerials] });
    const csvRows = (level === 'UNIT' ? selectedSerials.map((sn) => ({
      gtin: order.productMaster.gtin,
      sgtin: `(01)${order.productMaster.gtin}(21)${sn}`,
      sscc: '',
    })) : generatedParentLabels.map((item) => ({
      gtin: item.gtin,
      sgtin: '',
      sscc: item.sscc,
    })))
      .map((item) => {
        const labelType = body.labelType || 'MANUAL_PRINT';
        return `${item.gtin};${item.sgtin};${item.sscc};${order.batchNumber};${order.expiryDate};${level};${labelType}`;
      })
      .join('\n');
    const csv = `GTIN;SGTIN;SSCC;LOT;EXP;level;labelType\n${csvRows}`;
    csvStore.set(jobNo, { csv, snapshotHash, correlationId, orderId: order.id });
    const response = { job, csv, snapshotHash, correlationId };
    printJobIdempotency.set(idempotencyKey, { requestHash, response });
    if (body.targetDevice === 'DOWNLOAD_CSV') {
      return HttpResponse.text(csv, {
        headers: {
          'Content-Type': 'text/csv',
          'X-Job-No': job.jobNo,
          'X-Snapshot-Hash': snapshotHash,
          'X-Correlation-Id': correlationId,
          'Idempotency-Key': idempotencyKey,
        },
      });
    }
    return HttpResponse.json(response);
  }),
  http.post('/api/work-orders/print-job/:jobNo/dispatch', async ({ params, request }) => {
    if (!auditAvailable) {
      return HttpResponse.json({ code: 'AUDIT_DOWN', message: 'Audit unavailable' }, { status: 503 });
    }
    const correlationId = request.headers.get('x-correlation-id') || correlation();
    let body: any = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    const job = workOrders.flatMap((w) => w.printJobs || []).find((j) => j.jobNo === params.jobNo);
    if (!job) return HttpResponse.json({ message: 'Print job not found' }, { status: 404 });
    const orderForJob = workOrders.find((w) => (w.printJobs || []).some((j) => j.jobNo === params.jobNo));
    const requestedTargetDevice = body?.targetDevice || job.targetDevice;
    if (requestedTargetDevice !== job.targetDevice) {
      return HttpResponse.json({ code: 'INVALID_TARGET_DEVICE', message: `Dispatch target mismatch for job ${job.jobNo}` }, { status: 400 });
    }
    if (job.status !== 'PENDING' && job.status !== 'PROCESSING') {
      return HttpResponse.json({ code: 'INVALID_STATE', message: `Cannot dispatch from status ${job.status}` }, { status: 400 });
    }
    if (orderForJob?.id === 'WO-409') {
      job.status = 'FAILED';
      job.errorMessage = 'Print CSV conflict while dispatching';
      return HttpResponse.json({ code: 'PRINT_CONFLICT', message: job.errorMessage }, { status: 409 });
    }
    if (requestedTargetDevice === 'DOWNLOAD_CSV') {
      job.status = 'COMPLETED';
      const frozen = frozenSerialsByJob.get(job.jobNo);
      if (frozen) {
        const now = iso(Date.now());
        serialStateByOrder[frozen.orderId] = serialStateByOrder[frozen.orderId] || {};
        frozen.serials.forEach((sn) => {
          serialStateByOrder[frozen.orderId][sn] = { status: 'PRINTED', processedAt: now };
          serialOwner[sn] = frozen.orderId;
        });
      }
    } else {
      job.status = 'PROCESSING';
      job.externalJobRef = job.externalJobRef || `L2-${job.jobNo}`;
      const frozen = frozenSerialsByJob.get(job.jobNo);
      if (frozen) {
        const now = iso(Date.now());
        serialStateByOrder[frozen.orderId] = serialStateByOrder[frozen.orderId] || {};
        frozen.serials.forEach((sn) => {
          serialStateByOrder[frozen.orderId][sn] = { status: 'PRINTED', processedAt: now, correlationId, auditRef: `AUD-PRINT-${job.jobNo}` };
          serialOwner[sn] = frozen.orderId;
        });
      }
    }
    return HttpResponse.json({ success: true, jobNo: job.jobNo, status: job.status, externalJobRef: job.externalJobRef, snapshotHash: job.snapshotHash, correlationId: job.correlationId });
  }),

  http.get('/api/integration/print-jobs/:jobNo', ({ params }) => {
    const stored = csvStore.get(params.jobNo as string);
    if (!stored) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    return HttpResponse.text(stored.csv, {
      headers: {
        'Content-Type': 'text/csv',
        'X-Snapshot-Hash': stored.snapshotHash,
        'X-Correlation-Id': stored.correlationId,
      },
    });
  }),

  http.post('/api/integration/print-jobs/:jobNo/verification', async ({ params, request }) => {
    const key = request.headers.get('x-integration-key');
    if (!key) return HttpResponse.json({ message: 'Integration key required' }, { status: 401 });
    if (key !== 'DEV_INTEGRATION_KEY_2026') return HttpResponse.json({ message: 'Invalid integration key' }, { status: 401 });
    const idempotencyKey = request.headers.get('idempotency-key');
    if (!idempotencyKey) return HttpResponse.json({ message: 'Idempotency-Key required' }, { status: 400 });
    const job = workOrders.flatMap((w) => w.printJobs || []).find((j) => j.jobNo === params.jobNo);
    if (!job) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const body: any = await request.json();
    const bodyError = validatePrintVerificationBody(body);
    if (bodyError) return HttpResponse.json({ message: bodyError }, { status: 400 });
    const codes = Array.isArray(body.codes) ? body.codes : [];
    const requestHash = makeHash(JSON.stringify({ jobNo: params.jobNo, codes }));
    const cached = callbackIdempotency.get(idempotencyKey);
    if (cached) {
      if (cached.requestHash !== requestHash) return HttpResponse.json({ message: 'Idempotency-Key reuse mismatch' }, { status: 400 });
      return HttpResponse.json(cached.response);
    }
    let ok = 0;
    let fail = 0;
    const orderForJob = workOrders.find((w) => (w.printJobs || []).some((pj) => pj.jobNo === params.jobNo));
    const results = codes.map((c: any) => {
      const result = (c?.result || 'FAIL').toString().toUpperCase();
      if (result === 'OK') ok += 1; else fail += 1;
      return { value: c?.value || '', result };
    });
    if (orderForJob) {
      const now = iso(Date.now());
      serialStateByOrder[orderForJob.id] = serialStateByOrder[orderForJob.id] || {};
      results.filter((r) => r.result === 'OK').forEach((r) => {
        serialStateByOrder[orderForJob.id][r.value] = { status: 'VERIFIED', processedAt: now };
        serialOwner[r.value] = orderForJob.id;
      });
    }
    job.status = fail > 0 ? 'FAILED' : 'COMPLETED';
    job.verificationMeta = { totals: { ok, fail, received: codes.length }, results } as any;
    job.verifiedAt = iso(Date.now());
    job.verifiedBy = body?.operatorId || 'l2-operator';
    const response = { received: true, jobNo: job.jobNo, status: job.status, ok, fail };
    callbackIdempotency.set(idempotencyKey, { requestHash, response });
    return HttpResponse.json(response);
  }),

  http.post('/api/work-orders/:id/qa-release', async ({ params, request }) => {
    if (!auditAvailable) return HttpResponse.json({ code: 'AUDIT_DOWN', message: 'Audit unavailable' }, { status: 503 });
    const order = workOrders.find((w) => w.id === params.id);
    if (!order) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (order.status === 'QA_RELEASED') return HttpResponse.json(order);
    if (order.status !== 'CLOSED') {
      return HttpResponse.json({ code: 'ORDER_NOT_CLOSED', message: 'Order must be CLOSED before QA release' }, { status: 409 });
    }
    if (process.env.NODE_ENV === 'production') {
      const requireHeaders = ['x-esign-user', 'x-esign-password', 'x-esign-meaning', 'x-esign-reason'];
      const missing = requireHeaders.find((h) => !request.headers.get(h));
      if (missing) return HttpResponse.json({ message: 'Electronic signature required' }, { status: 400 });
    }
    order.status = 'QA_RELEASED';
    order.qaReleasedAt = iso(Date.now());
    order.qaReleasedById = 'qa-user';
    order.qaReleaseReason = request.headers.get('x-esign-reason');
    order.qaReleaseMeaning = request.headers.get('x-esign-meaning');
    order.qaReleaseCorrelationId = request.headers.get('x-correlation-id') || correlation();
    order.reportingStatus = 'READY_FOR_REPORTING';
    return HttpResponse.json(order);
  }),

  http.post('/api/serialization/orders/:id/close', ({ params, request }) => {
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');
    if (!idempotencyKey) return HttpResponse.json({ message: 'Idempotency-Key required' }, { status: 400 });
    const order = workOrders.find((w) => w.id === params.id);
    if (!order) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (order.status !== 'IN_PROGRESS') {
      return HttpResponse.json({ code: 'INVALID_CLOSE_STATE', message: 'Order close only allowed from IN_PROGRESS' }, { status: 409 });
    }
    order.status = 'CLOSED';
    order.closedAt = iso(Date.now());
    order.closedById = 'operator-1';
    order.closedByName = 'operator-1';
    return HttpResponse.json(order);
  }),

  http.post('/api/work-orders/:id/provision', ({ params, request }) => {
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');
    if (!idempotencyKey) return HttpResponse.json({ message: 'Idempotency-Key required' }, { status: 400 });
    const order = workOrders.find((w) => w.id === params.id);
    if (!order) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    order.status = 'PROVISIONED';
    return HttpResponse.json(order);
  }),

  http.post('/api/work-orders/:id/ensure-packaging-reservations', ({ params, request }) => {
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');
    if (!idempotencyKey) return HttpResponse.json({ message: 'Idempotency-Key required' }, { status: 400 });
    const order = workOrders.find((w) => w.id === params.id);
    if (!order) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    return HttpResponse.json({ success: true, poNumber: order.poNumber });
  }),

  http.post('/api/serialization/orders/:poNumber/finalize', ({ params }) => {
    const order = workOrders.find((w) => w.poNumber === params.poNumber);
    if (!order) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (order.status !== 'QA_RELEASED') {
      return HttpResponse.json({ code: 'QA_REQUIRED', message: 'QA release required before finalize' }, { status: 409 });
    }
    order.reportingStatus = 'REPORTED';
    order.status = 'CLOSED';
    return HttpResponse.json(order);
  }),

  http.post('/api/work-orders/verify', async ({ request }) => {
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');
    if (!idempotencyKey) return HttpResponse.json({ message: 'Idempotency-Key required' }, { status: 400 });
    const body: any = await request.json();
    const serialInputs = Array.isArray(body.serialNumbers)
      ? body.serialNumbers
      : body.serialNumber
      ? [body.serialNumber]
      : [];
    const codes: { value: string; codeType?: string }[] = Array.isArray(body.codes)
      ? body.codes
      : serialInputs.map((value: string) => ({ value, codeType: 'SGTIN' }));
    if (!codes.length) return HttpResponse.json({ message: 'serialNumbers required' }, { status: 400 });
    if (body.productionOrderId === 'WO-409') {
      return HttpResponse.json({ code: 'CONFLICT', message: 'Work order snapshot has changed' }, { status: 409 });
    }
    const orderId = String(body.productionOrderId || '');
    const hasPrinted = Object.values(serialStateByOrder[orderId] || {}).some((entry) => entry.status === 'PRINTED');
    if (!hasPrinted) {
      return HttpResponse.json({ code: 'NOT_PRINTED', message: 'Serials must be PRINTED before VERIFY' }, { status: 409 });
    }
    const normalizedPayload = codes
      .map((c) => {
        const raw = String(c?.value || '').trim();
        if (!raw) return null;
        const parsed = parseSgtin(raw);
        if (parsed.valid) {
          return { input: raw, serial: parsed.serial, codeType: 'SGTIN' };
        }
        return { input: raw, serial: raw, codeType: (c?.codeType || 'UNKNOWN').toUpperCase() };
      })
      .filter(Boolean) as { input: string; serial: string; codeType: string }[];
    const requestHash = makeHash(
      JSON.stringify({ codes: normalizedPayload.map((c) => c.serial).sort(), orderId: body.productionOrderId, gtin: body.gtin }),
    );
    const cached = printJobIdempotency.get(idempotencyKey);
    if (cached && cached.kind === 'verify') {
      if (cached.requestHash !== requestHash) return HttpResponse.json({ message: 'Idempotency-Key reuse mismatch' }, { status: 400 });
      return HttpResponse.json(cached.response);
    }

    const summary = { ok: 0, duplicate: 0, notFound: 0, wrongOrder: 0 };
    const seenInPayload = new Set<string>();
    const results = normalizedPayload.map((c) => {
      const serial = c.serial;
      if (seenInPayload.has(serial)) {
        summary.duplicate += 1;
        return { input: c.input, serialNumber: serial, status: 'FAIL', reason: 'DUPLICATE', codeType: c.codeType };
      }
      seenInPayload.add(serial);

      const owner = serialOwner[serial];
      const currentState = serialStateByOrder[owner || orderId]?.[serial];
      if (!owner) {
        summary.notFound += 1;
        return { input: c.input, serialNumber: serial, status: 'FAIL', reason: 'NOT_FOUND', codeType: c.codeType };
      }
      if (owner !== orderId) {
        summary.wrongOrder += 1;
        return { input: c.input, serialNumber: serial, status: 'FAIL', reason: 'WRONG_ORDER', codeType: c.codeType };
      }
      if (currentState && currentState.status === 'VERIFIED') {
        summary.duplicate += 1;
        return { input: c.input, serialNumber: serial, status: 'FAIL', reason: 'DUPLICATE', processedAt: currentState.processedAt, codeType: c.codeType };
      }
      const processedAt = iso(Date.now());
      serialStateByOrder[orderId] = serialStateByOrder[orderId] || {};
      serialStateByOrder[orderId][serial] = { status: 'VERIFIED', processedAt };
      summary.ok += 1;
      return { input: serial, serialNumber: serial, status: 'OK', reason: null, processedAt, codeType: c.codeType };
    });

    const response = { success: summary.notFound + summary.wrongOrder + summary.duplicate === 0, counts: summary, results };
    printJobIdempotency.set(idempotencyKey, { kind: 'verify', requestHash, response });
    return HttpResponse.json(response);
  }),

  // Mirrors the backend route POST /api/work-orders/:id/verify-deviation.
  http.post('/api/work-orders/:id/verify-deviation', async ({ request }) => {
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');
    if (!idempotencyKey) return HttpResponse.json({ message: 'Idempotency-Key required' }, { status: 400 });
    const body: any = await request.json();
    const serialInputs = Array.isArray(body.serialNumbers)
      ? body.serialNumbers
      : body.serialNumber
      ? [body.serialNumber]
      : [];
    if (!serialInputs.length) return HttpResponse.json({ message: 'serialNumbers required' }, { status: 400 });
    if (!body.reason) return HttpResponse.json({ message: 'Reason is required' }, { status: 400 });
    const orderId = String(body.productionOrderId || '');
    const hasPrinted = Object.values(serialStateByOrder[orderId] || {}).some((entry) => entry.status === 'PRINTED');
    if (!hasPrinted) {
      return HttpResponse.json({ code: 'NOT_PRINTED', message: 'Serials must be PRINTED before VERIFY' }, { status: 409 });
    }
    const normalizedPayload = serialInputs
      .map((value: string) => {
        const parsed = parseSgtin(String(value || ''));
        if (parsed.valid) return { input: value, serial: parsed.serial, codeType: 'SGTIN' };
        return { input: value, serial: String(value || ''), codeType: 'UNKNOWN' };
      })
      .filter((item) => item.serial.trim().length > 0);
    const correlationId = request.headers.get('x-correlation-id') || correlation();
    const auditRef = `AUD-DEVIATE-${Math.floor(Math.random() * 100000)}`;
    const requestHash = makeHash(
      JSON.stringify({ codes: normalizedPayload.map((c) => c.serial).sort(), orderId, reason: body.reason }),
    );
    const cached = printJobIdempotency.get(idempotencyKey);
    if (cached && cached.kind === 'verify-deviation') {
      if (cached.requestHash !== requestHash) return HttpResponse.json({ message: 'Idempotency-Key reuse mismatch' }, { status: 400 });
      return HttpResponse.json(cached.response);
    }

    const summary = { ok: 0, duplicate: 0, notFound: 0, wrongOrder: 0 };
    const seenInPayload = new Set<string>();
    const results = normalizedPayload.map((c) => {
      const serial = c.serial;
      if (seenInPayload.has(serial)) {
        summary.duplicate += 1;
        return { input: c.input, serialNumber: serial, status: 'FAIL', reason: 'DUPLICATE', codeType: c.codeType };
      }
      seenInPayload.add(serial);
      const owner = serialOwner[serial];
      const currentState = serialStateByOrder[owner || orderId]?.[serial];
      if (!owner) {
        summary.notFound += 1;
        return { input: c.input, serialNumber: serial, status: 'FAIL', reason: 'NOT_FOUND', codeType: c.codeType };
      }
      if (owner !== orderId) {
        summary.wrongOrder += 1;
        return { input: c.input, serialNumber: serial, status: 'FAIL', reason: 'WRONG_ORDER', codeType: c.codeType };
      }
      if (currentState && currentState.status === 'VERIFIED') {
        summary.duplicate += 1;
        return { input: c.input, serialNumber: serial, status: 'FAIL', reason: 'DUPLICATE', processedAt: currentState.processedAt, codeType: c.codeType };
      }
      const processedAt = iso(Date.now());
      serialStateByOrder[orderId] = serialStateByOrder[orderId] || {};
      serialStateByOrder[orderId][serial] = { status: 'VERIFIED', processedAt, correlationId, auditRef };
      summary.ok += 1;
      return { input: serial, serialNumber: serial, status: 'OK', reason: null, processedAt, codeType: c.codeType };
    });

    const resultPayload = { success: summary.notFound + summary.wrongOrder + summary.duplicate === 0, counts: summary, results };
    const response = { success: true, auditRef, correlationId, idempotencyKey, result: resultPayload };
    printJobIdempotency.set(idempotencyKey, { kind: 'verify-deviation', requestHash, response });
    return HttpResponse.json(response, { headers: { 'Idempotency-Key': idempotencyKey, 'X-Correlation-Id': correlationId } });
  }),
  http.get('/api/work-orders/:id/debug-serials', ({ params }) => {
    const ledger = serialStateByOrder[params.id as string] || {};
    const counts = { VERIFIED: 0, PRINTED: 0 } as Record<string, number>;
    Object.values(ledger).forEach((entry) => {
      counts[entry.status] = (counts[entry.status] || 0) + 1;
    });
    const rows = Object.entries(ledger)
      .map(([serial, entry]) => ({
        serial,
        status: entry.status,
        processedAt: entry.processedAt,
        correlationId: entry.correlationId || null,
        auditRef: entry.auditRef || null,
      }))
      .sort((a, b) => (b.processedAt || '').localeCompare(a.processedAt || ''));
    return HttpResponse.json({ summary: [
      { status: 'VERIFIED', count: (counts.VERIFIED || 0).toString() },
      { status: 'PRINTED', count: (counts.PRINTED || 0).toString() },
    ], rows });
  }),

  http.post('/api/work-orders/:id/reconcile', ({ params }) => {
    if (!auditAvailable) return HttpResponse.json({ code: 'AUDIT_DOWN', message: 'Audit unavailable' }, { status: 503 });
    const order = workOrders.find((w) => w.id === params.id);
    if (!order) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const statusCounts = [{ status: 'PRINTED', count: order.targetQuantity || 0 }];
    const levelCounts = [{ level: 'UNIT', count: order.targetQuantity || 0 }];
    const snapshot = {
      poNumber: order.poNumber,
      batchNumber: order.batchNumber,
      expiryDate: order.expiryDate,
      productionDate: order.productionDate,
      statusCounts,
      levelCounts,
      totals: { targetQuantity: order.targetQuantity, producedQuantity: order.targetQuantity, serials: order.targetQuantity },
      discrepancies: { missing: 0, overage: 0 },
      qaRelease: { at: order.qaReleasedAt, by: order.qaReleasedById, correlationId: order.qaReleaseCorrelationId },
    } as any;
    const snapshotHash = makeHash(JSON.stringify(snapshot));
    reconciliationRun = {
      snapshot,
      snapshotHash,
      correlationId: correlation(),
      createdAt: iso(Date.now()),
      pdfBlobHash: `blob-${snapshotHash}`,
      pdfSha256: makeHash(`pdf-${snapshotHash}`),
      pdfRef: `recon-${snapshotHash}`,
      auditRef: `AUD-RECON-${Math.floor(Math.random() * 100000)}`,
    };
    return HttpResponse.json(reconciliationRun);
  }),

  http.post('/api/operations/scan', async ({ request }) => {
    const body: any = await request.json();
    const now = iso(Date.now());
    const correlationId = request.headers.get('x-correlation-id') || correlation();
    const auditRef = `AUD-SCAN-${Math.floor(Math.random() * 100000)}`;

    if (body?.productionOrderId && Array.isArray(body?.codes)) {
      const orderId = String(body.productionOrderId);
      const order = workOrders.find((w) => w.id === orderId);
      if (!order) return HttpResponse.json({ message: 'Work order not found' }, { status: 404 });

      const normalized = body.codes
        .map((item: any) => {
          if (typeof item === 'string') return { value: item.trim(), codeType: 'UNKNOWN' };
          return { value: String(item?.value || '').trim(), codeType: String(item?.codeType || 'UNKNOWN').toUpperCase() };
        })
        .filter((item: any) => item.value);
      if (!normalized.length) return HttpResponse.json({ message: 'codes required' }, { status: 400 });

      const counts = { ok: 0, duplicate: 0, unknown: 0, rejected: 0 };
      const seenInPayload = new Set<string>();

      const results = normalized.map((item: any) => {
        const serial = item.value;
        if (seenInPayload.has(serial)) {
          counts.duplicate += 1;
          return {
            serialNumber: serial,
            outcome: 'DUPLICATE',
            code: 'DUPLICATE',
            lastSeenAt: now,
            message: 'Duplicate serial in same scan submission',
            correlationId,
            auditRef,
          };
        }
        seenInPayload.add(serial);

        const owner = serialOwner[serial];
        const currentState = serialStateByOrder[owner || orderId]?.[serial];

        if (!owner) {
          counts.unknown += 1;
          return {
            serialNumber: serial,
            outcome: 'UNKNOWN',
            code: 'UNKNOWN',
            message: 'Not in order',
            guidance: 'Not in order. Check selected work order and retry.',
            correlationId,
            auditRef,
          };
        }

        if (owner !== orderId) {
          counts.rejected += 1;
          return {
            serialNumber: serial,
            outcome: 'REJECTED',
            code: 'REJECTED',
            message: 'Serial belongs to a different order',
            correlationId,
            auditRef,
          };
        }

        if (currentState?.status === 'VERIFIED') {
          counts.duplicate += 1;
          return {
            serialNumber: serial,
            outcome: 'DUPLICATE',
            code: 'DUPLICATE',
            lastSeenAt: currentState.processedAt,
            message: 'Serial already verified',
            correlationId,
            auditRef,
          };
        }

        counts.ok += 1;
        const processedAt = iso(Date.now());
        serialStateByOrder[orderId] = serialStateByOrder[orderId] || {};
        serialStateByOrder[orderId][serial] = { status: 'VERIFIED', processedAt, correlationId, auditRef };
        serialOwner[serial] = orderId;
        return {
          serialNumber: serial,
          outcome: 'OK',
          code: 'OK',
          processedAt,
          message: 'Verified',
          correlationId,
          auditRef,
        };
      });

      return HttpResponse.json({
        success: counts.duplicate + counts.unknown + counts.rejected === 0,
        counts,
        results,
        correlationId,
        auditRef,
      });
    }

    return HttpResponse.json({ received: true, code: body.code, mode: body.mode || 'ADHOC', processedAt: now });
  }),

  http.post('/api/operations/commissioning', async ({ request }) => {
    if (!auditAvailable) {
      return HttpResponse.json({ code: 'AUDIT_DOWN', message: 'Audit unavailable' }, { status: 503 });
    }
    const body: any = await request.json();
    const serialNumber = String(body?.serialNumber || '').trim();
    const gtin = String(body?.gtin || '').trim();
    if (!serialNumber || !gtin) {
      return HttpResponse.json({ code: 'INVALID_PAYLOAD', message: 'serialNumber and gtin are required' }, { status: 400 });
    }
    const orderId = serialOwner[serialNumber];
    if (!orderId) {
      return HttpResponse.json({ code: 'UNKNOWN', message: 'Serial not found in order context' }, { status: 404 });
    }
    const currentState = serialStateByOrder[orderId]?.[serialNumber];
    if (!currentState || currentState.status !== 'VERIFIED') {
      return HttpResponse.json({ code: 'NOT_VERIFIED', message: 'Serial must be VERIFIED before commissioning' }, { status: 409 });
    }
    const correlationId = request.headers.get('x-correlation-id') || correlation();
    const auditRef = `AUD-COMM-${Math.floor(Math.random() * 100000)}`;
    const processedAt = iso(Date.now());
    serialStateByOrder[orderId] = serialStateByOrder[orderId] || {};
    serialStateByOrder[orderId][serialNumber] = { status: 'COMMISSIONED', processedAt, correlationId, auditRef };
    return HttpResponse.json({
      success: true,
      serialNumber,
      status: 'COMMISSIONED',
      processedAt,
      correlationId,
      auditRef,
    });
  }),

  http.post('/api/operations/aggregation', async ({ request }) => {
    if (!auditAvailable) {
      return HttpResponse.json({ code: 'AUDIT_DOWN', message: 'Audit unavailable' }, { status: 503 });
    }
    const body: any = await request.json();
    const orderId = String(body?.orderId || '').trim();
    const targetLevel = String(body?.targetLevel || '').toUpperCase();
    const childSerials = Array.isArray(body?.childSerials) ? body.childSerials.map((x: any) => String(x || '').trim()).filter(Boolean) : [];
    if (!orderId || !['BUNDLE', 'CASE', 'PALLET'].includes(targetLevel) || !childSerials.length) {
      return HttpResponse.json({ code: 'INVALID_PAYLOAD', message: 'orderId, targetLevel and childSerials are required' }, { status: 400 });
    }

    if (targetLevel === 'BUNDLE') {
      const notCommissioned = childSerials.find((serial) => {
        const owner = serialOwner[serial];
        const state = serialStateByOrder[orderId]?.[serial];
        return owner !== orderId || state?.status !== 'COMMISSIONED';
      });
      if (notCommissioned) {
        return HttpResponse.json({ code: 'REJECTED', message: `Child ${notCommissioned} is not commissioned for this order` }, { status: 409 });
      }
    } else {
      const missingParent = childSerials.find((serial) => !huTree.find((node) => node.sscc === serial));
      if (missingParent) {
        return HttpResponse.json({ code: 'UNKNOWN_PARENT', message: `Child SSCC ${missingParent} not found` }, { status: 404 });
      }
    }

    const parentSscc = `${targetLevel}-${Math.floor(Math.random() * 100000)}`;
    const newNode: HuNode = {
      sscc: parentSscc,
      archived: false,
      hash: `h-${parentSscc}`,
      children: childSerials.map((serial) => ({ sgtin: serial })),
    };
    huTree.push(newNode);
    aggEvents.push({
      timestamp: iso(Date.now()),
      correlationId: request.headers.get('x-correlation-id') || correlation(),
      operator: 'msw',
      action: `AGGREGATE_${targetLevel}`,
      beforeHash: 'n/a',
      afterHash: newNode.hash || `h-${Date.now()}`,
    });

    return HttpResponse.json({
      success: true,
      orderId,
      targetLevel,
      parentSscc,
      children: childSerials,
    });
  }),

  http.post('/api/operations/close-packaging', async ({ request }) => {
    const body: any = await request.json();
    if (!body?.poNumber) {
      return HttpResponse.json({ message: 'poNumber is required' }, { status: 400 });
    }
    const parent = opsHuTree[0]?.value || 'SSCC-NEW';
    return HttpResponse.json({
      success: true,
      message: 'Partial case closed',
      parent,
      status: 'AGGREGATED',
      targetLevel: body?.targetLevel || 'CASE',
      childCount: 1,
    });
  }),

  http.post('/api/operations/parents/open', async ({ request }) => {
    const body: any = await request.json();
    const poNumber = String(body?.poNumber || '').trim();
    const targetLevel = String(body?.targetLevel || '').toUpperCase();
    const parentBarcode = String(body?.parentBarcode || '').trim();
    if (!poNumber || !['BUNDLE', 'CASE', 'PALLET'].includes(targetLevel)) {
      return HttpResponse.json({ message: 'poNumber and targetLevel are required' }, { status: 400 });
    }

    const existing = opsHuTree.find((node) => node.level === targetLevel && (!parentBarcode || node.value === parentBarcode));
    if (existing) {
      return HttpResponse.json({
        success: true,
        parentId: existing.id,
        parent: existing.value,
        targetLevel,
        status: existing.status,
        message: `${targetLevel} parent ready`,
      });
    }

    const sequence = Math.floor(Math.random() * 100000);
    const newNode: OpsHuNode = {
      id: `hu-${targetLevel.toLowerCase()}-${sequence}`,
      value: parentBarcode || `${targetLevel}-${sequence}`,
      level: targetLevel,
      identifierType: targetLevel === 'CASE' || targetLevel === 'PALLET' ? 'SSCC' : 'SGTIN',
      status: 'RESERVED',
      parentId: null,
      children: [],
    };

    opsHuTree.push(newNode);
    opsHuEvents.unshift({
      parent: newNode.value,
      children: [],
      eventType: 'OPEN',
      eventTime: iso(Date.now()),
      userId: 'operator-1',
      reason: 'MANUAL_PARENT_OPEN',
    });

    return HttpResponse.json({
      success: true,
      parentId: newNode.id,
      parent: newNode.value,
      targetLevel,
      status: newNode.status,
      message: `${targetLevel} parent ready`,
    });
  }),

  http.post('/api/operations/parents/:parentId/children', async ({ params, request }) => {
    const body: any = await request.json();
    const parentId = String(params.parentId || '').trim();
    const barcodeData = String(body?.barcodeData || '').trim();
    const parent = findOpsHuNodeById(opsHuTree, parentId);
    if (!parent) return HttpResponse.json({ message: 'Parent identifier not found.' }, { status: 404 });
    if (!barcodeData) return HttpResponse.json({ message: 'barcodeData is required' }, { status: 400 });

    const existing = (parent.children || []).find((child) => child.value === barcodeData);
    if (existing) {
      return HttpResponse.json({
        success: true,
        parentId: parent.id,
        parent: parent.value,
        child: existing.value,
        status: 'AGGREGATED',
        deduped: true,
        message: 'Child already linked to parent.',
      });
    }

    const childLevel = CHILD_LEVEL_BY_PARENT_LEVEL[String(parent.level || '').toUpperCase()] || 'UNIT';
    const childIdentifierType = childLevel === 'CASE' || childLevel === 'PALLET' ? 'SSCC' : 'SGTIN';
    const childNode: OpsHuNode = {
      id: `hu-child-${Math.floor(Math.random() * 100000)}`,
      value: barcodeData,
      level: childLevel,
      identifierType: childIdentifierType,
      status: 'AGGREGATED',
      parentId: parent.id,
      children: [],
    };

    parent.status = 'AGGREGATED';
    parent.children.push(childNode);
    opsHuEvents.unshift({
      parent: parent.value,
      children: [childNode.value],
      eventType: 'ADD',
      eventTime: iso(Date.now()),
      userId: 'operator-1',
      reason: 'MANUAL_PARENT_ADD_CHILD',
    });

    return HttpResponse.json({
      success: true,
      parentId: parent.id,
      parent: parent.value,
      child: childNode.value,
      status: 'AGGREGATED',
      deduped: false,
      message: 'Child linked to parent.',
    });
  }),

  http.delete('/api/operations/parents/:parentId/children/:childId', ({ params }) => {
    const parentId = String(params.parentId || '').trim();
    const childId = String(params.childId || '').trim();
    const parent = findOpsHuNodeById(opsHuTree, parentId);
    if (!parent) return HttpResponse.json({ message: 'Parent identifier not found.' }, { status: 404 });
    const child = removeOpsHuNodeById(parent.children || [], childId);
    if (!child) return HttpResponse.json({ message: 'Child identifier not found.' }, { status: 404 });

    opsHuEvents.unshift({
      parent: parent.value,
      children: [child.value],
      eventType: 'DELETE',
      eventTime: iso(Date.now()),
      userId: 'operator-1',
      reason: 'MANUAL_PARENT_REMOVE_CHILD',
    });

    return HttpResponse.json({
      success: true,
      parentId: parent.id,
      parent: parent.value,
      child: child.value,
      status: 'REMOVED',
      message: 'Child removed from parent.',
    });
  }),

  http.post('/api/operations/parents/:parentId/close', ({ params, request }) => {
    const parentId = String(params.parentId || '').trim();
    const parent = findOpsHuNodeById(opsHuTree, parentId);
    if (!parent) return HttpResponse.json({ message: 'Parent identifier not found.' }, { status: 404 });
    if (!(parent.children || []).length) {
      return HttpResponse.json({ message: 'Parent cannot be closed without children.' }, { status: 400 });
    }

    parent.status = 'AGGREGATED';
    opsHuEvents.unshift({
      parent: parent.value,
      children: parent.children.map((child) => child.value),
      eventType: 'CLOSE',
      eventTime: iso(Date.now()),
      userId: 'operator-1',
      reason: request.headers.get('x-esign-reason') || 'MANUAL_PARENT_CLOSE',
    });

    return HttpResponse.json({
      success: true,
      parentId: parent.id,
      parent: parent.value,
      targetLevel: parent.level,
      status: parent.status,
      childCount: parent.children.length,
      closeMode: 'PARTIAL',
      message: 'Parent closed.',
    });
  }),

  http.get('/api/operations/hu-tree/:poNumber', ({ params }) => {
    const poNumber = String(params.poNumber || '');
    return HttpResponse.json({
      poNumber,
      orderId: 'WO-CSV',
      tree: opsHuTree,
      events: opsHuEvents,
    });
  }),

  http.get('/api/work-orders/:id/reconcile', () => {
    if (!reconciliationRun) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    return HttpResponse.json(reconciliationRun);
  }),

  http.get('/api/work-orders/:id/reconcile.pdf', () => {
    if (!reconciliationRun) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const pdf = '%PDF-1.3\n% Mock reconciliation PDF';
    return new HttpResponse(pdf, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'X-Snapshot-Hash': reconciliationRun.snapshotHash,
      },
    });
  }),

  // External Systems
  http.get('/api/settings/external-systems/allowed', ({ request }) => {
    const url = new URL(request.url);
    const params = Object.fromEntries(url.searchParams.entries());
    const matches = externalSystems.filter((e) => e.approvalStatus === 'APPROVED' && e.isActive).filter((e) => {
      if (params.market && e.marketRegion !== params.market) return false;
      if (params.environment && e.environment !== params.environment) return false;
      if (params.messageStandard && e.messageStandard !== params.messageStandard) return false;
      if (params.regulatoryScope && !e.regulatoryScope?.includes(params.regulatoryScope as any)) return false;
      if (params.gln && e.receiverGln !== params.gln && e.senderGln !== params.gln) return false;
      return true;
    }).map((e) => ({
      ...e,
      matchSummary: {
        licensed: true,
        approved: e.approvalStatus === 'APPROVED',
        active: !!e.isActive,
        validated: e.validationStatus === 'VALIDATED',
        effective: !e.effectiveFrom || new Date(e.effectiveFrom) <= new Date(),
        environment: !params.environment || e.environment === params.environment,
        purpose: !params.purpose || e.systemPurpose === params.purpose,
        market: !params.market || e.marketRegion === params.market,
        regulatoryScope: !params.regulatoryScope || e.regulatoryScope?.includes(params.regulatoryScope as any),
        gs1CompanyPrefix: true,
        gln: !params.gln || e.receiverGln === params.gln || e.senderGln === params.gln,
        packagingLevel: true,
        messageStandard: !params.messageStandard || e.messageStandard === params.messageStandard,
      },
    }));
    return HttpResponse.json(matches);
  }),
  http.get('/api/settings/external-systems', () => HttpResponse.json(externalSystems)),
  http.get('/api/settings/external-systems/:id', ({ params }) => {
    const found = findExternalSystem(params.id as string);
    return found ? HttpResponse.json(found) : HttpResponse.json({ message: 'Not found' }, { status: 404 });
  }),
  http.post('/api/settings/external-systems', async ({ request }) => {
    const body: any = await request.json();
    const created: ExternalSystem = {
      ...body,
      id: `L4CFG-${externalSystems.length + 1}`,
      configVersion: 1,
      approvalStatus: 'DRAFT',
      validationStatus: 'NEEDS_REVALIDATION',
      isActive: false,
      createdAt: iso(Date.now()),
      updatedAt: iso(Date.now()),
    };
    externalSystems = [...externalSystems, created];
    return HttpResponse.json(created, { status: 201 });
  }),
  http.patch('/api/settings/external-systems/:id', async ({ params, request }) => {
    const body: any = await request.json();
    const found = findExternalSystem(params.id as string);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (found.approvalStatus === 'APPROVED' || found.approvalStatus === 'PENDING_QA') {
      return HttpResponse.json({ code: 'IMMUTABLE', message: 'Approved configs are immutable' }, { status: 409 });
    }
    Object.assign(found, body, { updatedAt: iso(Date.now()) });
    return HttpResponse.json(found);
  }),
  http.delete('/api/settings/external-systems/:id', ({ params }) => {
    externalSystems = externalSystems.filter((e) => e.l4SystemId !== params.id && e.id !== params.id);
    return HttpResponse.json({}, { status: 204 });
  }),
  http.post('/api/settings/external-systems/:id/test', ({ params }) => {
    const found = findExternalSystem(params.id as string);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    return HttpResponse.json(found);
  }),
  http.post('/api/settings/external-systems/:id/submit', async ({ params, request }) => {
    const found = findExternalSystem(params.id as string);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (found.approvalStatus !== 'DRAFT' && found.approvalStatus !== 'REJECTED') {
      return HttpResponse.json({ code: 'INVALID_STATE', message: 'Submit not allowed' }, { status: 409 });
    }
    await request.json();
    found.approvalStatus = 'PENDING_QA';
    found.updatedAt = iso(Date.now());
    found.auditRef = `AUD-${Math.floor(Math.random() * 100000)}`;
    found.correlationId = correlation();
    return HttpResponse.json(found);
  }),
  http.post('/api/settings/external-systems/:id/approve', async ({ params, request }) => {
    const found = findExternalSystem(params.id as string);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (found.approvalStatus !== 'PENDING_QA') {
      return HttpResponse.json({ code: 'INVALID_STATE', message: 'Approve not allowed' }, { status: 409 });
    }
    const body: any = await request.json();
    // NF-01 contract: QA signature in X-ESign-* headers (meaning Approved), not in the body.
    if (!request.headers.get('x-esign-user') || !request.headers.get('x-esign-password') || !/^approv/i.test(request.headers.get('x-esign-meaning') || '')) {
      return HttpResponse.json({ code: 'ESIGN_REQUIRED', message: 'Electronic signature required: user, password, meaning and reason.' }, { status: 400 });
    }
    if (!body.changeControlRef || !body.reason) {
      return HttpResponse.json({ code: 'CHANGE_CONTROL_REQUIRED', message: 'Change control required' }, { status: 422 });
    }
    found.approvalStatus = 'APPROVED';
    found.validationStatus = body.validationStatus || 'VALIDATED';
    found.changeControlRef = body.changeControlRef;
    found.effectiveFrom = body.effectiveFrom || iso(Date.now());
    found.approvedByUserId = 'qa-1';
    found.approvedAt = iso(Date.now());
    found.isActive = true;
    found.updatedAt = iso(Date.now());
    found.auditRef = `AUD-${Math.floor(Math.random() * 100000)}`;
    found.correlationId = correlation();
    return HttpResponse.json(found);
  }),
  http.post('/api/settings/external-systems/:id/reject', async ({ params, request }) => {
    const found = findExternalSystem(params.id as string);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (found.approvalStatus !== 'PENDING_QA') {
      return HttpResponse.json({ code: 'INVALID_STATE', message: 'Reject not allowed' }, { status: 409 });
    }
    const body: any = await request.json();
    if (!request.headers.get('x-esign-user') || !request.headers.get('x-esign-password') || !/^reject/i.test(request.headers.get('x-esign-meaning') || '')) {
      return HttpResponse.json({ code: 'ESIGN_REQUIRED', message: 'Electronic signature required: user, password, meaning and reason.' }, { status: 400 });
    }
    if (!body.reason) {
      return HttpResponse.json({ code: 'INVALID_REJECT', message: 'Reject requires a reason' }, { status: 422 });
    }
    found.approvalStatus = 'REJECTED';
    found.isActive = false;
    found.updatedAt = iso(Date.now());
    found.auditRef = `AUD-${Math.floor(Math.random() * 100000)}`;
    found.correlationId = correlation();
    return HttpResponse.json(found);
  }),
  http.post('/api/settings/external-systems/:id/supersede', async ({ params, request }) => {
    const found = findExternalSystem(params.id as string);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (found.approvalStatus !== 'APPROVED') {
      return HttpResponse.json({ code: 'INVALID_STATE', message: 'Supersede not allowed' }, { status: 409 });
    }
    const body: any = await request.json();
    const nextVersion = (found.configVersion || 1) + 1;
    const newConfig: ExternalSystem = {
      ...found,
      ...body,
      id: `L4CFG-${externalSystems.length + 1}`,
      configVersion: nextVersion,
      approvalStatus: 'DRAFT',
      validationStatus: 'NEEDS_REVALIDATION',
      isActive: false,
      approvedByUserId: undefined,
      approvedAt: undefined,
      supersededByConfigId: undefined,
      createdAt: iso(Date.now()),
      updatedAt: iso(Date.now()),
    };
    found.approvalStatus = 'SUPERSEDED';
    found.supersededByConfigId = newConfig.id;
    found.isActive = false;
    found.updatedAt = iso(Date.now());
    found.auditRef = `AUD-${Math.floor(Math.random() * 100000)}`;
    found.correlationId = correlation();
    externalSystems = [...externalSystems, newConfig];
    return HttpResponse.json(newConfig);
  }),
  http.post('/api/settings/external-systems/:id/activate', ({ params }) => {
    const found = findExternalSystem(params.id as string);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (found.approvalStatus !== 'APPROVED') {
      return HttpResponse.json({ code: 'INVALID_STATE', message: 'Activate not allowed' }, { status: 409 });
    }
    found.isActive = true;
    found.updatedAt = iso(Date.now());
    found.auditRef = `AUD-${Math.floor(Math.random() * 100000)}`;
    found.correlationId = correlation();
    return HttpResponse.json(found);
  }),
  http.post('/api/settings/external-systems/:id/deactivate', ({ params }) => {
    const found = findExternalSystem(params.id as string);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (found.approvalStatus !== 'APPROVED') {
      return HttpResponse.json({ code: 'INVALID_STATE', message: 'Deactivate not allowed' }, { status: 409 });
    }
    found.isActive = false;
    found.updatedAt = iso(Date.now());
    found.auditRef = `AUD-${Math.floor(Math.random() * 100000)}`;
    found.correlationId = correlation();
    return HttpResponse.json(found);
  }),

  // Mapping Profiles
  http.get('/api/settings/mapping-profiles', () => HttpResponse.json(mappingProfiles)),
  http.post('/api/settings/mapping-profiles', async ({ request }) => {
    const body: any = await request.json();
    const currentMaxVersion = Math.max(0, ...mappingProfiles.filter((m) => m.name === body.name).map((m) => m.version));
    const draft: MappingProfile = {
      id: `MP-${mappingProfiles.length + 1}`,
      name: body.name,
      description: body.description,
      version: currentMaxVersion + 1,
      status: 'draft',
      createdAt: iso(Date.now()),
      updatedAt: iso(Date.now()),
    };
    mappingProfiles = [...mappingProfiles, draft];
    return HttpResponse.json(draft, { status: 201 });
  }),
  http.post('/api/settings/mapping-profiles/:id/activate', ({ params }) => {
    const target = mappingProfiles.find((m) => m.id === params.id);
    if (!target) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    mappingProfiles = mappingProfiles.map((m) => (m.name === target.name ? { ...m, status: m.id === target.id ? 'active' : 'retired', updatedAt: iso(Date.now()) } : m));
    return HttpResponse.json(mappingProfiles);
  }),
  http.post('/api/settings/mapping-profiles/:id/retire', ({ params }) => {
    mappingProfiles = mappingProfiles.map((m) => (m.id === params.id ? { ...m, status: 'retired', updatedAt: iso(Date.now()) } : m));
    return HttpResponse.json(mappingProfiles);
  }),

  http.get('/api/settings/label-mappings', ({ request }) => {
    const url = new URL(request.url);
    const companyId = url.searchParams.get('companyId');
    const packagingLevel = url.searchParams.get('packagingLevel');
    const templateFormat = url.searchParams.get('templateFormat');
    const lineId = url.searchParams.get('lineId');
    const productId = url.searchParams.get('productId');
    const printerId = url.searchParams.get('printerId');
    const items = labelMappings.filter((item) => {
      if (companyId && item.companyId !== companyId) return false;
      if (packagingLevel && item.packagingLevel !== packagingLevel) return false;
      if (templateFormat && item.templateFormat !== templateFormat) return false;
      if (lineId && item.lineId !== lineId) return false;
      if (productId && item.productId !== productId) return false;
      if (printerId && item.printerId !== printerId) return false;
      return true;
    });
    return HttpResponse.json(items);
  }),
  http.get('/api/config/label-mappings', ({ request }) => {
    const url = new URL(request.url);
    const companyId = url.searchParams.get('companyId');
    const packagingLevel = url.searchParams.get('packagingLevel');
    const templateFormat = url.searchParams.get('templateFormat');
    const lineId = url.searchParams.get('lineId');
    const productId = url.searchParams.get('productId');
    const printerId = url.searchParams.get('printerId');
    const items = labelMappings.filter((item) => {
      if (companyId && item.companyId !== companyId) return false;
      if (packagingLevel && item.packagingLevel !== packagingLevel) return false;
      if (templateFormat && item.templateFormat !== templateFormat) return false;
      if (lineId && item.lineId !== lineId) return false;
      if (productId && item.productId !== productId) return false;
      if (printerId && item.printerId !== printerId) return false;
      return true;
    });
    return HttpResponse.json(items);
  }),

  // Company Settings
  http.get('/api/admin/company', () => HttpResponse.json(companies)),
  http.post('/api/admin/company', async ({ request }) => {
    const body: any = await request.json();
    const created = {
      id: `COMP-${companies.length + 1}`,
      companyCode: body.companyPrefix,
      companyPrefix: body.companyPrefix,
      companyName: body.companyName,
      corporateGln: body.corporateGln,
      companyGln: body.companyGln,
      gln: body.companyGln,
      address: body.address,
      isActive: true,
      createdAt: iso(Date.now()),
      updatedAt: iso(Date.now()),
    };
    companies = [...companies, created];
    return HttpResponse.json(created, { status: 201 });
  }),
  http.patch('/api/admin/company/:id', async ({ params, request }) => {
    const body: any = await request.json();
    const found = companies.find((c) => c.id === params.id);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    Object.assign(found, body, {
      companyCode: body.companyPrefix ?? found.companyCode,
      companyPrefix: body.companyPrefix ?? found.companyPrefix,
      companyGln: body.companyGln ?? found.companyGln,
      gln: body.companyGln ?? found.gln,
      corporateGln: body.corporateGln ?? found.corporateGln,
      updatedAt: iso(Date.now()),
    });
    return HttpResponse.json(found);
  }),
  http.delete('/api/admin/company/:id', ({ params }) => {
    companies = companies.map((company) => company.id === params.id ? { ...company, isActive: false, updatedAt: iso(Date.now()) } : company);
    return HttpResponse.json({}, { status: 204 });
  }),

  // Trading Partners
  http.get('/api/admin/trading-partners', () => HttpResponse.json(tradingPartners)),
  http.post('/api/admin/trading-partners', async ({ request }) => {
    const body: any = await request.json();
    const created = {
      id: `TP-${tradingPartners.length + 1}`,
      companyName: body.companyName,
      name: body.companyName,
      companyPrefix: body.companyPrefix,
      corporateGln: body.corporateGln,
      companyGln: body.companyGln,
      gln: body.companyGln,
      type: body.type,
      address: body.address,
      isActive: true,
      createdAt: iso(Date.now()),
      updatedAt: iso(Date.now()),
    };
    tradingPartners = [...tradingPartners, created];
    return HttpResponse.json(created, { status: 201 });
  }),
  http.patch('/api/admin/trading-partners/:id', async ({ params, request }) => {
    const body: any = await request.json();
    const found = tradingPartners.find((partner) => partner.id === params.id);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    Object.assign(found, body, {
      companyName: body.companyName ?? found.companyName,
      name: body.companyName ?? found.name,
      companyPrefix: body.companyPrefix ?? found.companyPrefix,
      corporateGln: body.corporateGln ?? found.corporateGln,
      companyGln: body.companyGln ?? found.companyGln,
      gln: body.companyGln ?? found.gln,
      updatedAt: iso(Date.now()),
    });
    return HttpResponse.json(found);
  }),
  http.delete('/api/admin/trading-partners/:id', ({ params }) => {
    tradingPartners = tradingPartners.map((partner) => partner.id === params.id ? { ...partner, isActive: false, updatedAt: iso(Date.now()) } : partner);
    return HttpResponse.json({}, { status: 204 });
  }),
  // Shipments
  http.get('/api/operations/shipments', () => HttpResponse.json(shipments)),
  http.get('/api/operations/shipments/destinations', () => HttpResponse.json(tradingPartners)),
  http.get('/api/operations/shipments/available-sscc', () => HttpResponse.json(availableSscc)),
  http.get('/api/operations/shipments/orders', () => HttpResponse.json(shipmentOrderDrafts)),
  http.get('/api/operations/shipments/orders/:id', ({ params }) => {
    const found = shipmentOrderDrafts.find((order) => order.id === params.id);
    return found ? HttpResponse.json(found) : HttpResponse.json({ message: 'Not found' }, { status: 404 });
  }),
  http.get('/api/operations/shipments/:id', ({ params }) => {
    const found = shipments.find((s) => s.id === params.id);
    return found ? HttpResponse.json(found) : HttpResponse.json({ message: 'Not found' }, { status: 404 });
  }),
  http.post('/api/operations/shipments/orders', async ({ request }) => {
    const body: any = await request.json();
    const destination = tradingPartners.find((tp) => tp.id === body.destinationId) || null;
    const draftLines = Array.isArray(body.lines)
      ? body.lines.map((line: any, index: number) => ({
          id: `SHO-L-${Date.now()}-${index}`,
          sourceWorkOrderId: line.sourceWorkOrderId,
          productId: line.productId || null,
          productName: line.productName || null,
          productCode: line.productCode || null,
          gtin: line.gtin || null,
          poNumber: line.poNumber,
          batchNumber: line.batchNumber,
          itemUom: line.itemUom || 'BOX',
          targetQuantity: Number(line.targetQuantity || line.requestedQuantity || 0),
          requestedQuantity: Number(line.requestedQuantity || 0),
          fulfilledQuantity: 0,
          remainingQuantity: Number(line.requestedQuantity || 0),
          lineStatus: 'PLANNED',
        }))
      : [];
    const requestedByWorkOrderId = new Map<string, number>();
    for (const line of draftLines) {
      const sourceWorkOrderId = String(line.sourceWorkOrderId || '').trim();
      requestedByWorkOrderId.set(sourceWorkOrderId, Number(requestedByWorkOrderId.get(sourceWorkOrderId) || 0) + Number(line.requestedQuantity || 0));
    }
    for (const [sourceWorkOrderId, requestedQuantity] of requestedByWorkOrderId.entries()) {
      const workOrder = workOrders.find((item) => item.id === sourceWorkOrderId);
      if (!workOrder) {
        return HttpResponse.json({ message: `sourceWorkOrderId ${sourceWorkOrderId} was not found` }, { status: 400 });
      }
      const availability = getMockWorkOrderShipmentAvailability(workOrder);
      if (requestedQuantity > availability.availableShipmentQuantity) {
        return HttpResponse.json({ message: `Requested quantity ${requestedQuantity} exceeds available shipment quantity ${availability.availableShipmentQuantity} for sourceWorkOrderId ${sourceWorkOrderId}` }, { status: 400 });
      }
    }
    const lines = draftLines.map((line) => {
      const workOrder = workOrders.find((item) => item.id === line.sourceWorkOrderId);
      const availability = workOrder ? getMockWorkOrderShipmentAvailability(workOrder) : null;
      return {
        ...line,
        targetQuantity: availability ? availability.availableShipmentQuantity : line.targetQuantity,
      };
    });
    const requestedShipmentOrderNo = String(body.shipmentOrderNo || '').trim();
    if (!requestedShipmentOrderNo) {
      return HttpResponse.json({ message: 'shipmentOrderNo is required' }, { status: 400 });
    }
    if (shipmentOrderDrafts.some((order) => order.shipmentOrderNo === requestedShipmentOrderNo)) {
      return HttpResponse.json({ message: 'shipmentOrderNo already exists' }, { status: 409 });
    }
    const planningMode = lines.every((line) => line.requestedQuantity >= line.targetQuantity)
      ? 'FULL_SHIPMENT'
      : lines.some((line) => line.requestedQuantity >= line.targetQuantity)
      ? 'MIXED_SHIPMENT'
      : 'PARTIAL_SHIPMENT';
    const created: ShipmentOrderDraft = {
      id: `SHO-${shipmentOrderDrafts.length + 1}`,
      shipmentOrderNo: requestedShipmentOrderNo,
      destinationId: body.destinationId,
      destination: destination
        ? {
            id: destination.id,
            name: destination.name,
            gln: destination.gln,
            type: destination.type,
          }
        : null,
      readPointGln: body.customerShipFromGln,
      trackingNumber: body.trackingNumber || null,
      invoiceNumber: body.invoiceNumber,
      shipToBusinessGln: body.shipToBusinessGln,
      shipToDestinationGln: body.shipToDestinationGln,
      customerCorporateGln: body.customerCorporateGln,
      customerShipFromGln: body.customerShipFromGln,
      planningMode,
      status: 'READY_FOR_EXECUTION',
      totalRequestedQuantity: lines.reduce((sum, line) => sum + Number(line.requestedQuantity || 0), 0),
      totalFulfilledQuantity: 0,
      createdById: 'mock-user',
      reportingShipmentId: null,
      closedAt: null,
      createdAt: iso(Date.now()),
      updatedAt: iso(Date.now()),
      lineCount: lines.length,
      lines,
      summary: {
        poNumbers: lines.map((line) => line.poNumber),
        batches: lines.map((line) => line.batchNumber),
        productNames: lines.map((line) => line.productName || ''),
        remainingQuantity: lines.reduce((sum, line) => sum + Number(line.remainingQuantity || 0), 0),
        destinationName: destination?.name,
      },
    };
    shipmentOrderDrafts = [created, ...shipmentOrderDrafts];
    return HttpResponse.json(created, { status: 201 });
  }),
  http.post('/api/operations/shipments', async ({ request }) => {
    const body: any = await request.json();
    const destination = tradingPartners.find((tp) => tp.id === body.destinationId) || null;
    const newShipment: Shipment = {
      id: `SHP-${shipments.length + 1000}`,
      destinationId: body.destinationId,
      destination: destination
        ? {
            id: destination.id,
            name: destination.name,
            gln: destination.gln,
            type: destination.type,
          }
        : null,
      readPointGln: body.readPointGln,
      ownerGln: destination?.gln || '8680000000000',
      status: 'CREATED',
      l4TransmissionStatus: 'PENDING',
      governmentReportingStatus: 'PENDING',
      l4TransmissionMeta: { attempts: 0, lastAttemptAt: null },
      governmentReportingMeta: { attempts: 0, lastAttemptAt: null },
      itemCount: Array.isArray(body.ssccList) ? body.ssccList.length : 0,
      items: Array.isArray(body.ssccList)
        ? body.ssccList.map((sscc: string, idx: number) => ({
            ssccId: `sscc-${Date.now()}-${idx}`,
            sscc18: sscc,
            elementString: `(00)${sscc}`,
            hri: `(00)${sscc}`,
            level: 'CASE',
            status: 'SHIPPED',
          }))
        : [],
    };
    shipments = [...shipments, newShipment];
    return HttpResponse.json(newShipment, { status: 201 });
  }),
  http.post('/api/operations/shipments/:id/reporting/requeue', async ({ params, request }) => {
    const found = shipments.find((s) => s.id === params.id);
    if (!found) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    if (found.id === 'SHP-409') return HttpResponse.json({ code: 'CONFLICT' }, { status: 409 });
    const body: any = await request.json();
    const channel = body?.channel === 'GOV' ? 'GOV' : 'L4';
    if (channel === 'L4') {
      found.l4TransmissionStatus = 'PENDING';
      found.l4TransmissionMeta = { attempts: 0, lastAttemptAt: null, backoffMs: 0 } as any;
    } else {
      found.governmentReportingStatus = 'PENDING';
      found.governmentReportingMeta = { attempts: 0, lastAttemptAt: null, backoffMs: 0 } as any;
    }
    return HttpResponse.json({ ok: true, channel, status: 'PENDING' });
  }),

  // SN Management
  http.get('/api/sn-management/pools', () => HttpResponse.json(snPools)),
  http.get('/api/sn-management/job-groups', () => HttpResponse.json(snJobGroups)),
  http.get('/api/sn-management/jobs', () => {
    const flat: SnReplenishJob[] = snJobGroups.flatMap((group) =>
      group.items.map((item) => ({
        id: `${group.id}-${item.level}`,
        tenantId: group.tenantId,
        groupId: group.id,
        gtin: group.gtin || '',
        level: item.level,
        requestedQty: item.requestedQty,
        status: item.status,
        mode: group.mode,
        poId: null,
        bufferPct: group.bufferPct,
        idempotencyKey: group.idempotencyKey || '',
        requestedBy: group.requestedBy,
        reason: group.reason,
        providerKey: item.providerKey,
        l4SystemId: item.l4SystemId,
        l4ConfigVersion: item.l4ConfigVersion,
        l4ConfigId: group.providerOverride || undefined,
        l4RequestId: item.l4RequestId || undefined,
        correlationId: group.correlationId,
        responsePayload: undefined,
        errorMessage: item.errorMessage,
        retryCount: item.retryCount || 0,
        maxAttempts: 5,
        nextRunAt: null,
        startedAt: item.startedAt,
        finishedAt: item.finishedAt,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      }))
    );
    return HttpResponse.json(flat);
  }),
  http.post('/api/sn-management/job-groups/manual', async ({ request, headers }) => {
    const idem = headers.get('Idempotency-Key') || headers.get('idempotency-key');
    if (idem && seenIdempotencyKeys.has(idem)) {
      return HttpResponse.json({ code: 'IDEMPOTENCY_CONFLICT', message: 'Duplicate manual replenish request' }, { status: 409 });
    }
    const corr = headers.get('x-correlation-id') || `corr-${Date.now()}`;
    const esignUser = headers.get('x-esign-user');
    const esignReason = headers.get('x-esign-reason');
    const esignMeaning = headers.get('x-esign-meaning');
    const body: any = await request.json();

    // Fail-closed simulation
    if (body.reason === 'audit-down') {
      return HttpResponse.json({ code: 'AUDIT_UNAVAILABLE', message: 'Audit offline' }, { status: 503 });
    }

    if (idem) seenIdempotencyKeys.add(idem);

    const requiresEsign = Boolean(body.providerOverride || body.bufferPct != null || body.runtimeEnv === 'PROD');
    if (requiresEsign && (!esignUser || !esignReason || !esignMeaning)) {
      return HttpResponse.json({ code: 'ESIGN_REQUIRED', message: 'Electronic signature required' }, { status: 403 });
    }

    const groupId = `SNG-${snJobGroups.length + 1}`;
    const itemId = `${groupId}-${body.level}`;
    const createdItem: SnJobItem = {
      id: itemId,
      groupId,
      providerKey: body.providerOverride || 'L4CFG-1',
      level: body.level,
      requestedQty: body.requestedQty,
      status: 'QUEUED',
      l4SystemId: 'TR_TRACELINK_OQ',
      l4ConfigVersion: 3,
      l4RequestId: `req-${Date.now()}`,
      responseSummary: 'Queued',
      errorMessage: null,
      retryCount: 0,
      startedAt: null,
      finishedAt: null,
      createdAt: iso(Date.now()),
      updatedAt: iso(Date.now()),
    };

    const createdGroup: SnJobGroup = {
      id: groupId,
      tenantId: 'tenant-001',
      productId: body.productId,
      productName: products.find((p) => p.id === body.productId)?.productName,
      gtin: products.find((p) => p.id === body.productId)?.gtin,
      market: body.market,
      mode: 'MANUAL',
      reason: body.reason,
      bufferPct: body.bufferPct ?? null,
      providerOverride: body.providerOverride ?? null,
      requestedQty: body.requestedQty,
      requestedBy: esignUser || 'qa',
      correlationId: corr,
      idempotencyKey: idem || `idem-${Date.now()}`,
      l4SystemId: 'TR_TRACELINK_OQ',
      l4ConfigVersion: 3,
      responseSummary: 'Enqueued for worker dispatch',
      status: 'QUEUED',
      items: [createdItem],
      createdAt: iso(Date.now()),
      updatedAt: iso(Date.now()),
    };
    snJobGroups = [createdGroup, ...snJobGroups];

    const pool = snPools.find((p) => p.productId === body.productId && p.level === body.level);
    if (pool) {
      pool.poolReserved += createdGroup.requestedQty || 0;
      pool.updatedAt = iso(Date.now());
    }
    return HttpResponse.json(createdGroup, { status: 201 });
  }),

  // Aggregation
  http.get('/api/aggregation/tree', () => HttpResponse.json(huTree)),
  http.get('/api/aggregation/events', () => HttpResponse.json(aggEvents)),
  http.post('/api/aggregation/add', async ({ request }) => {
    const body: any = await request.json();
    const { parentSscc, sgtins } = body;
    if (sgtins.some((s: string, idx: number) => sgtins.indexOf(s) !== idx)) {
      return HttpResponse.json({ code: 'DUPLICATE_SGTIN', message: 'Duplicate in payload' }, { status: 400 });
    }
    const parent = huTree.find((h) => h.sscc === parentSscc);
    if (!parent) return HttpResponse.json({ message: 'Parent not found' }, { status: 404 });
    parent.children.push(...sgtins.map((s: string) => ({ sgtin: s })));
    aggEvents.push({ timestamp: iso(Date.now()), correlationId: correlation(), operator: 'msw', action: 'ADD', beforeHash: parent.hash || 'b1', afterHash: `h-${Date.now()}` });
    return HttpResponse.json(parent);
  }),
  http.post('/api/aggregation/remove', async ({ request }) => {
    const body: any = await request.json();
    const { parentSscc, sgtins } = body;
    if (parentSscc === 'SSCC-409') {
      return HttpResponse.json({ code: 'CONFLICT', message: 'Concurrent update' }, { status: 409 });
    }
    const parent = huTree.find((h) => h.sscc === parentSscc);
    if (!parent) return HttpResponse.json({ message: 'Parent not found' }, { status: 404 });
    parent.children = parent.children.filter((c) => !sgtins.includes(c.sgtin));
    aggEvents.push({ timestamp: iso(Date.now()), correlationId: correlation(), operator: 'msw', action: 'REMOVE', beforeHash: parent.hash || 'b2', afterHash: `h-${Date.now()}` });
    return HttpResponse.json(parent);
  }),
  http.post('/api/aggregation/repack', async ({ request }) => {
    const body: any = await request.json();
    const { oldSscc, keepSgtins } = body;
    if (oldSscc === 'SSCC-409') return HttpResponse.json({ code: 'CONFLICT' }, { status: 409 });
    if (keepSgtins.includes('DUP')) return HttpResponse.json({ code: 'DUPLICATE_SGTIN', message: 'Duplicate sgtin' }, { status: 400 });
    if (oldSscc === 'SSCC-AUDIT') return HttpResponse.json({ code: 'AUDIT_UNAVAILABLE', message: 'Audit offline' }, { status: 503 });
    const parent = huTree.find((h) => h.sscc === oldSscc);
    if (!parent) return HttpResponse.json({ message: 'Parent not found' }, { status: 404 });
    const newSscc = `SSCC-NEW-${Math.floor(Math.random() * 1000)}`;
    const kept = parent.children.filter((c) => keepSgtins.includes(c.sgtin));
    parent.archived = true;
    parent.children = kept;
    const newNode = { sscc: newSscc, archived: false, children: kept, hash: `h-${newSscc}` } as HuNode;
    huTree.push(newNode);
    aggEvents.push({ timestamp: iso(Date.now()), correlationId: correlation(), operator: 'msw', action: 'REPACK', beforeHash: parent.hash || 'b3', afterHash: newNode.hash || 'a3' });
    return HttpResponse.json({ newSscc, node: newNode });
  }),
  http.post('/api/aggregation/move', async ({ request }) => {
    const body: any = await request.json();
    const { fromSscc, toSscc, sgtins } = body;
    if (fromSscc === 'SSCC-409') {
      return HttpResponse.json({ code: 'CONFLICT', message: 'Concurrent update' }, { status: 409 });
    }
    const from = huTree.find((h) => h.sscc === fromSscc);
    const to = huTree.find((h) => h.sscc === toSscc);
    if (!from || !to) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    to.children.push(...from.children.filter((c) => sgtins.includes(c.sgtin)));
    from.children = from.children.filter((c) => !sgtins.includes(c.sgtin));
    aggEvents.push({ timestamp: iso(Date.now()), correlationId: correlation(), operator: 'msw', action: 'MOVE', beforeHash: from.hash || 'b4', afterHash: `h-${Date.now()}` });
    return HttpResponse.json({ from, to });
  }),

  // Rework
  http.post('/api/rework/decommission', async ({ request }) => {
    const body: any = await request.json();
    const esignUser = request.headers.get('x-esign-user');
    const esignReason = request.headers.get('x-esign-reason');
    const esignMeaning = request.headers.get('x-esign-meaning');
    const esignPassword = request.headers.get('x-esign-password');
    if (!esignUser || !esignReason || !esignMeaning || !esignPassword) {
      return HttpResponse.json({ status: 'FAILED', correlationId: correlation(), message: 'E-sign required' }, { status: 403 });
    }
    if (body.sgtin === 'DUP') return HttpResponse.json({ status: 'FAILED', correlationId: correlation(), message: 'Duplicate SGTIN' }, { status: 400 });
    return HttpResponse.json({
      status: 'OK',
      correlationId: correlation(),
      message: 'Decommissioned',
      auditRef: `AUD-RW-${Math.floor(Math.random() * 100000)}`,
      before: { identifier: body.sgtin, state: 'VERIFIED' },
      after: { identifier: body.sgtin, state: 'DECOMMISSIONED' },
    });
  }),
  http.post('/api/operations/rework/decommission', async ({ request }) => {
    const body: any = await request.json();
    const esignUser = request.headers.get('x-esign-user');
    const esignReason = request.headers.get('x-esign-reason');
    const esignMeaning = request.headers.get('x-esign-meaning');
    const esignPassword = request.headers.get('x-esign-password');
    if (!esignUser || !esignReason || !esignMeaning || !esignPassword) {
      return HttpResponse.json({ status: 'FAILED', correlationId: correlation(), message: 'E-sign required' }, { status: 403 });
    }
    if (body.sgtin === 'DUP') return HttpResponse.json({ status: 'FAILED', correlationId: correlation(), message: 'Duplicate SGTIN' }, { status: 400 });
    return HttpResponse.json({
      status: 'OK',
      correlationId: correlation(),
      message: 'Decommissioned',
      auditRef: `AUD-RW-${Math.floor(Math.random() * 100000)}`,
      before: { identifier: body.sgtin, state: 'VERIFIED' },
      after: { identifier: body.sgtin, state: 'DECOMMISSIONED' },
    });
  }),
  http.post('/api/rework/replace-item', async ({ request }) => {
    const body: any = await request.json();
    const esignUser = request.headers.get('x-esign-user');
    const esignReason = request.headers.get('x-esign-reason');
    const esignMeaning = request.headers.get('x-esign-meaning');
    const esignPassword = request.headers.get('x-esign-password');
    if (!esignUser || !esignReason || !esignMeaning || !esignPassword) {
      return HttpResponse.json({ status: 'FAILED', correlationId: correlation(), message: 'E-sign required' }, { status: 403 });
    }
    if (body.oldSgtin === 'SSCC-409') return HttpResponse.json({ status: 'FAILED', correlationId: correlation(), message: 'Conflict' }, { status: 409 });
    return HttpResponse.json({
      status: 'OK',
      correlationId: correlation(),
      message: 'Replaced',
      auditRef: `AUD-RW-${Math.floor(Math.random() * 100000)}`,
      before: { identifier: body.oldSgtin, state: 'VERIFIED' },
      after: { identifier: body.newSgtin, state: 'VERIFIED' },
    });
  }),
  http.post('/api/operations/rework/replace-item', async ({ request }) => {
    const body: any = await request.json();
    const esignUser = request.headers.get('x-esign-user');
    const esignReason = request.headers.get('x-esign-reason');
    const esignMeaning = request.headers.get('x-esign-meaning');
    const esignPassword = request.headers.get('x-esign-password');
    if (!esignUser || !esignReason || !esignMeaning || !esignPassword) {
      return HttpResponse.json({ status: 'FAILED', correlationId: correlation(), message: 'E-sign required' }, { status: 403 });
    }
    if (body.oldSgtin === 'SSCC-409') return HttpResponse.json({ status: 'FAILED', correlationId: correlation(), message: 'Conflict' }, { status: 409 });
    return HttpResponse.json({
      status: 'OK',
      correlationId: correlation(),
      message: 'Replaced',
      auditRef: `AUD-RW-${Math.floor(Math.random() * 100000)}`,
      before: { identifier: body.oldSgtin, state: 'VERIFIED' },
      after: { identifier: body.newSgtin, state: 'VERIFIED' },
    });
  }),

  // Auth/session
  http.post('*/api/auth/login', async ({ request }) => {
    const body: any = await request.json();
    if (!body?.username || !body?.password) return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
    const username = String(body.username || '');
    const normalized = username.trim().toLowerCase();
    const role =
      normalized === 'admin' || normalized === 'systemadmin'
        ? 'ADMIN'
        : normalized === 'owner' || normalized === 'systemowner'
          ? 'SYSTEM_OWNER'
          : 'QA_MANAGER';
    const csrf = `csrf-${Date.now()}`;
    const rt = `sess-${mockSessionId++}.secret-${Date.now()}`;
    mockExpired = false;
    mockMustChangePassword = body.username === 'mustchange';
    return HttpResponse.json(
      { accessToken: 'fake-access', user: { id: 'u1', username: body.username, roles: [role], mustChangePassword: mockMustChangePassword }, csrfToken: csrf, sessionId: `sess-${mockSessionId}` },
      {
        headers: {
          'Set-Cookie': [`rt=${rt}; Path=/api/auth; HttpOnly`, `csrf_token=${csrf}; Path=/api/auth`],
        },
      }
    );
  }),
  http.get('*/api/auth/password-policy', async () => {
    return HttpResponse.json({ minLength: 12, regex: '^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^A-Za-z0-9]).*$', historyCount: 10, expireDays: 0 });
  }),
  http.post('*/api/auth/change-password', async () => {
    mockMustChangePassword = false;
    return HttpResponse.json({ message: 'Password updated.' });
  }),
  http.post('*/api/auth/reset-password/request', async () => {
    return HttpResponse.json({ ok: true, token: mockResetToken });
  }),
  http.post('*/api/auth/reset-password/consume', async () => {
    mockMustChangePassword = false;
    return HttpResponse.json({ message: 'Password reset completed.' });
  }),
  http.post('*/api/auth/session/ping', async () => {
    if (mockExpired) return HttpResponse.json({ message: 'expired' }, { status: 419 });
    return HttpResponse.json({ ok: true });
  }),
  http.post('*/api/auth/logout', async () => {
    mockExpired = true;
    return HttpResponse.json({ ok: true });
  }),
  http.post('*/api/auth/refresh', async () => {
    if (mockExpired) return HttpResponse.json({ message: 'expired' }, { status: 419 });
    if (mockMustChangePassword) return HttpResponse.json({ message: 'Password change required' }, { status: 403 });
    const csrf = `csrf-${Date.now()}`;
    const rt = `sess-${mockSessionId++}.secret-${Date.now()}`;
    return HttpResponse.json({ accessToken: 'new-access', csrfToken: csrf }, { headers: { 'Set-Cookie': [`rt=${rt}; Path=/api/auth; HttpOnly`, `csrf_token=${csrf}; Path=/api/auth`] } });
  }),
  http.get('/api/admin/users', () => HttpResponse.json([{ id: 'u1', username: 'qa', role: 'QA_MANAGER', isActive: true }])),
  http.post('/api/admin/users/:id/reset-password', async () => HttpResponse.json({ ok: true, token: mockResetToken })),
  http.post('/api/admin/users/:id/deactivate', ({ params }) => HttpResponse.json({ message: `User ${params.id} deactivated.` })),
  http.post('/api/admin/users/:id/activate', ({ params }) => HttpResponse.json({ message: `User ${params.id} reactivated.` })),
];
