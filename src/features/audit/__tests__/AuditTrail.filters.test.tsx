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

describe('AuditTrail filters', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('defaults Hide AUTH noise to ON and persists filter state', async () => {
    vi.mocked(listAuditEvents).mockResolvedValue({
      items: [
        { id: '1', action: 'LOGIN_SUCCESS', timestamp: '2026-02-20T10:00:00.000Z' },
        { id: '2', action: 'QA_RELEASE', timestamp: '2026-02-20T10:05:00.000Z' },
      ],
      page: 1,
      pageSize: 25,
      total: 2,
    });

    renderWithQueryClient(
      <MemoryRouter initialEntries={['/audit']}>
        <AuditTrailPage />
      </MemoryRouter>,
    );

    const toggle = await screen.findByRole('checkbox', { name: 'Hide AUTH noise' });
    expect(toggle).toBeChecked();
    const rows = await screen.findAllByTestId('audit-row');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('QA_RELEASE');
    expect(rows[0]).not.toHaveTextContent('LOGIN_SUCCESS');

    await waitFor(() => {
      const raw = localStorage.getItem('auditTrail.filters.v2');
      expect(raw).toBeTruthy();
      const persisted = JSON.parse(String(raw));
      expect(persisted.filters.hideAuthNoise).toBe(true);
    });

    await userEvent.click(toggle);

    await waitFor(() => {
      const raw = localStorage.getItem('auditTrail.filters.v2');
      expect(raw).toBeTruthy();
      const persisted = JSON.parse(String(raw));
      expect(persisted.filters.hideAuthNoise).toBe(false);
    });
  });
});
