import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

describe('AuditTrail drawer', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('opens detail drawer on row click and renders correlation copy button', async () => {
    vi.mocked(listAuditEvents).mockResolvedValue({
      items: [
        {
          id: 'evt-1',
          action: 'QA_RELEASE',
          timestamp: '2026-02-20T10:00:00.000Z',
          correlationId: 'corr-evt-1',
          idempotencyKey: 'idem-evt-1',
          performedBy: 'qa-user',
          isSigned: true,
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

    const row = await screen.findByTestId('audit-row');
    await userEvent.click(row);

    expect(await screen.findByTestId('audit-detail-drawer')).toBeInTheDocument();
    expect(screen.getAllByText('corr-evt-1').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('copy-button').length).toBeGreaterThan(0);
  });
});
