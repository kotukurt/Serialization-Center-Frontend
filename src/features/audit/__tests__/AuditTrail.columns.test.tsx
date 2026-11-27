import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuditTrailPage } from '../AuditTrailPage';
import { listAuditEvents } from '../auditApi';

vi.mock('../../../app/providers/TenantProvider', () => ({
  useExecutionContext: () => ({ correlationId: 'ctx-correlation' }),
}));

vi.mock('../../../app/providers/NotificationProvider', () => ({
  useNotifications: () => ({ notify: vi.fn() }),
}));

vi.mock('../../../api/errorMapper', () => ({
  mapApiError: () => 'error',
}));

vi.mock('../auditApi', () => ({
  listAuditEvents: vi.fn(),
  deriveActionOptions: (items: Array<{ action?: string | null }>) =>
    Array.from(new Set(items.map((item) => String(item.action || '')).filter(Boolean))),
}));

function renderWithQueryClient(ui: Parameters<typeof render>[0]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('AuditTrail columns', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('renders key evidence columns and replay badge', async () => {
    const nowIso = new Date().toISOString();

    vi.mocked(listAuditEvents).mockResolvedValue({
      items: [
        {
          id: 'evt-replay',
          action: 'SHIPMENT_REPORT',
          timestamp: nowIso,
          correlationId: 'corr-replay',
          idempotencyKey: 'idem-replay',
          idempotentReplay: true,
          entityId: 'shp-1',
          performedBy: 'system',
        },
      ],
      page: 1,
      pageSize: 25,
      total: 1,
    });

    renderWithQueryClient(
      <MemoryRouter initialEntries={['/audit']}>
        <AuditTrailPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('columnheader', { name: 'Timestamp' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Action' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Entity' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Result' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'CorrelationId' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Idempotency' })).toBeInTheDocument();
    expect(await screen.findByTestId('audit-row')).toBeInTheDocument();
    expect(await screen.findByTestId('replay-badge')).toBeInTheDocument();
  });
});
