import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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

describe('AuditTrail correlation view', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('clicking correlation opens correlation filtered timeline view', async () => {
    vi.mocked(listAuditEvents).mockResolvedValue({
      items: [
        {
          id: 'evt-1',
          action: 'QA_RELEASE',
          timestamp: '2026-02-20T10:00:00.000Z',
          correlationId: 'corr-123',
          performedBy: 'qa-user',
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

    const viewButton = await screen.findByTestId('correlation-view-button');
    await userEvent.click(viewButton);

    expect(await screen.findByTestId('correlation-timeline')).toBeInTheDocument();
    await waitFor(() => {
      const raw = localStorage.getItem('auditTrail.filters.v2');
      expect(raw).toBeTruthy();
      const persisted = JSON.parse(String(raw));
      expect(persisted.filters.correlationId).toBe('corr-123');
    });
  });
});
