import { beforeEach, describe, expect, it, vi } from 'vitest';

// Configuration records feed regulated label printing: a failed backend call must surface as an
// error, never be answered from browser-local data (fallback store removed 2026-11-27).
const client = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../../api/apiClient', () => ({ apiClient: client }));

import { createPackagingLine, createPrinterDevice, listPackagingLinesConfig, listPrintersDevices } from '../configApi';

const down = { response: { status: 503, data: { message: 'Service unavailable' } } };

beforeEach(() => { Object.values(client).forEach((f) => f.mockReset()); });

describe('configuration API without a local fallback', () => {
  it('reports a failed create instead of storing the record in the browser', async () => {
    client.post.mockRejectedValue(down);
    await expect(createPrinterDevice({ name: 'P', locationLine: 'LINE-1', type: 'PRINTER', connectionConfig: {} } as any)).rejects.toBe(down);
    await expect(createPackagingLine({ lineCode: 'L', lineName: 'L', siteId: 'S' } as any)).rejects.toBe(down);
    expect(window.localStorage.getItem('zt_config_printers')).toBeNull();
    expect(window.localStorage.getItem('zt_config_packaging_lines')).toBeNull();
  });

  it('reports a failed list instead of showing seeded demo devices', async () => {
    client.get.mockRejectedValue(down);
    await expect(listPrintersDevices()).rejects.toBe(down);
    await expect(listPackagingLinesConfig()).rejects.toBe(down);
  });

  it('returns backend data when the call succeeds', async () => {
    client.get.mockResolvedValue({ data: [{ id: 'p1', name: 'ZPL' }] });
    await expect(listPrintersDevices()).resolves.toEqual({ items: [{ id: 'p1', name: 'ZPL' }], source: 'backend' });
  });
});
