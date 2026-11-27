import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DashboardPage } from '../DashboardPage';

const api = vi.hoisted(() => ({ getDashboardOverview: vi.fn() }));
vi.mock('../../../api/dashboard', () => api);
const v1 = vi.hoisted(() => ({ listWorkOrders: vi.fn(), listShipments: vi.fn(), listSnPools: vi.fn() }));
vi.mock('../../../api/client', () => v1);

const overview = {
  generatedAt: '2026-11-27T08:00:00Z',
  workOrders: {
    byStatus: { IN_PROGRESS: 1, CLOSED: 1, QA_RELEASED: 2 },
    active: [{ id: 'w1', orderNumber: 'WO-DEMO-1', status: 'IN_PROGRESS', targetQuantity: 48, productName: 'Bluefin 20 mg', lotNumber: 'L1', lineCode: 'LINE-1', reserved: 10, printing: 6, commissioned: 30, rejected: 2, containersClosed: 4 }],
  },
  pools: [{ id: 'p1', identifierType: 'SGTIN', level: 'UNIT', gtin: '00369991001015', isActive: true, source: 'L4', productName: 'Bluefin 20 mg', available: 500, reserved: 10, total: 600 }],
  shipments: { byStatus: { PICKING: 1, SHIPPED: 3 }, recent: [{ id: 's1', shipmentNumber: 'SH-1', shipmentType: 'SALE', status: 'SHIPPED', createdAt: '', shippedAt: '2026-11-27T07:00:00Z', partnerName: 'Keystone', l4Status: 'ACKNOWLEDGED' }] },
  l4: { accepted: 3, failed: 1, rejected: 0, pending: 0 },
  qaQueue: [{ id: 'w2', orderNumber: 'WO-2', closedAt: '', lastReviewBalanced: true }],
  returns: { open: 1, itemsOpen: 2 },
  investigations: { open: 1, illegitimate: 0, holds: 3 },
  activity: [{ action: 'WORK_ORDER_QA_RELEASED', at: '2026-11-27T07:30:00Z', username: 'qa1', signed: true }],
};

beforeEach(() => { api.getDashboardOverview.mockReset(); Object.values(v1).forEach((f) => f.mockReset()); });

describe('Dashboard v2', () => {
  it('shows the backend overview with links to the v2 screens and makes no v1 calls', async () => {
    api.getDashboardOverview.mockResolvedValue(overview);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><DashboardPage /></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByRole('link', { name: 'WO-DEMO-1' })).toHaveAttribute('href', '/production/work-orders/w1');
    expect(screen.getByText('30 / 48 commissioned · 2 rejected · 10 reserved')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: 'Awaiting QA release' })).getByText('1')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: 'Serials available' })).getByText('500')).toBeInTheDocument();
    expect(screen.getByText('0 pending · 1 failed · 0 rejected')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'SH-1' })).toHaveAttribute('href', '/shipping/shipments/s1');
    expect(screen.getByText('3 items on hold')).toBeInTheDocument();
    expect(screen.getByText('signed')).toBeInTheDocument();
    Object.values(v1).forEach((f) => expect(f).not.toHaveBeenCalled());
  });

  it('shows the error instead of crashing when the overview fails', async () => {
    api.getDashboardOverview.mockRejectedValue(new Error('Network down'));
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><DashboardPage /></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByText(/Network down/)).toBeInTheDocument();
  });
});
