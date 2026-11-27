import { z } from 'zod';

export const AuditValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.record(z.unknown()),
  z.array(z.unknown()),
]);

export const AuditEventSchema = z
  .object({
    id: z.union([z.string(), z.number()]).optional(),
    action: z.string().optional().nullable(),
    entityId: z.string().optional().nullable(),
    poNumber: z.string().optional().nullable(),
    performedBy: z.string().optional().nullable(),
    reason: z.string().optional().nullable(),
    meaning: z.string().optional().nullable(),
    signatureMeaning: z.string().optional().nullable(),
    isSigned: z.boolean().optional().nullable(),
    oldValue: AuditValueSchema.optional(),
    newValue: AuditValueSchema.optional(),
    before: AuditValueSchema.optional(),
    after: AuditValueSchema.optional(),
    correlationId: z.string().optional().nullable(),
    idempotencyKey: z.string().optional().nullable(),
    idempotentReplay: z.boolean().optional().nullable(),
    requestHash: z.string().optional().nullable(),
    auditRef: z.string().optional().nullable(),
    requestId: z.string().optional().nullable(),
    result: z.string().optional().nullable(),
    status: z.string().optional().nullable(),
    entityType: z.string().optional().nullable(),
    workOrderId: z.string().optional().nullable(),
    printJobNo: z.string().optional().nullable(),
    sscc: z.string().optional().nullable(),
    sgtin: z.string().optional().nullable(),
    roleAtTime: z.string().optional().nullable(),
    displayName: z.string().optional().nullable(),
    userId: z.string().optional().nullable(),
    stationId: z.string().optional().nullable(),
    ip: z.string().optional().nullable(),
    beforeHash: z.string().optional().nullable(),
    afterHash: z.string().optional().nullable(),
    rawPayload: z.unknown().optional(),
    createdAt: z.string().optional().nullable(),
    timestamp: z.string().optional().nullable(),
  })
  .passthrough();

export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const AuditListResponseSchema = z
  .object({
    items: z.array(AuditEventSchema),
    page: z.number().int().nonnegative(),
    pageSize: z.number().int().positive(),
    total: z.number().int().nonnegative(),
  })
  .passthrough();

export type AuditListResponse = z.infer<typeof AuditListResponseSchema>;

export type AuditFilters = {
  from?: string;
  to?: string;
  action?: string;
  actions?: string[];
  category?: string[];
  entityType?: string;
  entityId?: string;
  poNumber?: string;
  performedBy?: string;
  correlationId?: string;
  result?: string;
  hideAuthNoise?: boolean;
  page?: number;
  pageSize?: number;
};
