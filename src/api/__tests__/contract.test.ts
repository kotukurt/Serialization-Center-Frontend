import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient, __testing } from '../apiClient';
import { verifyWorkOrderSerialsDeviation } from '../client';

const { isRegulatedOperation } = __testing;

describe('regulated-operation idempotency matcher', () => {
  it.each([
    ['post', '/work-orders'], // create work order (previously missed)
    ['post', '/work-orders/abc/qa-release'],
    ['patch', '/work-orders/abc/line-assignment'],
    ['post', '/serialization/orders'],
    ['post', '/serialization/orders/PO-1/provision'],
    ['post', '/operations/rework/replace'],
    ['post', '/shipments'],
    ['post', '/work-orders?dryRun=true'],
  ])('%s %s requires an Idempotency-Key', (method, url) => {
    expect(isRegulatedOperation({ method, url })).toBe(true);
  });

  it.each([
    ['get', '/work-orders'],
    ['post', '/work-orders-archive'],
    ['post', '/auth/login'],
    ['post', '/settings/packaging-lines'],
  ])('%s %s is not treated as regulated', (method, url) => {
    expect(isRegulatedOperation({ method, url })).toBe(false);
  });
});

describe('verifyWorkOrderSerialsDeviation', () => {
  afterEach(() => vi.restoreAllMocks());

  it('posts to the backend route /work-orders/:id/verify-deviation', async () => {
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValue({ data: { success: true }, headers: {} } as never);

    await verifyWorkOrderSerialsDeviation({
      productionOrderId: 'order-123',
      gtin: '08680001000012',
      serialNumbers: ['SN1'],
      reason: 'label smudged',
    });

    expect(post).toHaveBeenCalledTimes(1);
    const [url, body, config] = post.mock.calls[0];
    expect(url).toBe('/work-orders/order-123/verify-deviation');
    expect(body).toMatchObject({ productionOrderId: 'order-123', reason: 'label smudged' });
    expect((config as { headers: Record<string, string> }).headers['Idempotency-Key']).toBeTruthy();
  });
});
