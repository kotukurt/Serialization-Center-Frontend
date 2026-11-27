import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '../../../api/msw/server';
import { resetMswData } from '../../../api/msw/handlers';
import { ExternalSystemDetailPage } from '../ExternalSystemDetailPage';

vi.mock('../../../app/providers/TenantProvider', () => ({
  useExecutionContext: () => ({
    tenantId: 'tenant-001',
    correlationId: 'corr-test',
    refreshCorrelationId: () => 'corr-test',
  }),
}));

const mockOpenESign = vi.fn();
vi.mock('../../../shared/esign/useESignModal', () => ({
  useESignModal: () => ({ openESign: mockOpenESign, modal: null }),
}));
vi.mock('../../../app/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'qa-1', name: 'QA', role: 'QA' } }),
}));

function renderPage(id: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/settings/external-systems/${id}`]}>
        <Routes>
          <Route path="/settings/external-systems/:id" element={<ExternalSystemDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  mockOpenESign.mockReset();
  resetMswData();
});
afterAll(() => server.close());

describe('ExternalSystemDetailPage', () => {
  it('returns to the external systems list from the back button', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/settings/external-systems', '/settings/external-systems/L4CFG-1']}>
          <Routes>
            <Route path="/settings/external-systems" element={<div>External Systems List</div>} />
            <Route path="/settings/external-systems/:id" element={<ExternalSystemDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await screen.findByRole('heading', { name: /External System TR_TRACELINK_OQ/i });
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));

    await waitFor(() => expect(screen.getByText('External Systems List')).toBeInTheDocument());
  });

  it('shows lifecycle metadata', async () => {
    renderPage('L4CFG-1');
    expect(await screen.findByText(/Approval: APPROVED/)).toBeInTheDocument();
    expect(screen.getByText(/Config Version: 3/)).toBeInTheDocument();
  });

  it('approves pending config with QA e-sign', async () => {
    mockOpenESign.mockResolvedValue({ user: 'qa', password: 'pw', reason: 'ok', meaning: 'approve' });
    renderPage('L4CFG-2');
    await screen.findByText(/Approval: PENDING_QA/);
    await userEvent.type(screen.getByPlaceholderText('Change control ref'), 'CC-NEW');
    await userEvent.type(screen.getByPlaceholderText('Approval reason'), 'QA review complete');
    await userEvent.click(screen.getByText('Approve'));
    await waitFor(() => expect(screen.getByText(/Approval: APPROVED/)).toBeInTheDocument());
  });

  it('rejects pending config with QA e-sign', async () => {
    mockOpenESign.mockResolvedValue({ user: 'qa', password: 'pw', reason: 'no', meaning: 'reject' });
    renderPage('L4CFG-2');
    await screen.findByText(/Approval: PENDING_QA/);
    await userEvent.type(screen.getByPlaceholderText('Reject reason'), 'Needs update');
    await userEvent.click(screen.getByText('Reject'));
    await waitFor(() => expect(screen.getByText(/Approval: REJECTED/)).toBeInTheDocument());
  });
});
