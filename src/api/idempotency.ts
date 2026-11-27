export function createIdempotencyKey(actionName?: string) {
  const action = String(actionName || 'action').trim().replace(/\s+/g, '-').toLowerCase();
  return `${action}-${crypto.randomUUID()}`;
}

export function createRegulatedActionContext(args: {
  actionName: string;
  refreshCorrelationId: () => string;
}) {
  const correlationId = args.refreshCorrelationId();
  const idempotencyKey = createIdempotencyKey(args.actionName);
  return { correlationId, idempotencyKey };
}
