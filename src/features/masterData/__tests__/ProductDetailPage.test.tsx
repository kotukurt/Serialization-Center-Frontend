import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '../../../api/msw/server';
import { resetMswData } from '../../../api/msw/handlers';
import { ProductDetailPage } from '../ProductDetailPage';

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
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/products/${id}`]}>
        <Routes>
          <Route path="/products/:id" element={<ProductDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { ...view, user, qc };
}

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  mockOpenESign.mockReset();
  resetMswData();
});
afterAll(() => server.close());

describe('ProductDetailPage', () => {
  it('returns to the products list from the back button', async () => {
    const qc = new QueryClient({
      defaultOptions: {
        queries: { retry: false, refetchOnWindowFocus: false },
        mutations: { retry: false },
      },
    });
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/products', '/products/P-2']}>
          <Routes>
            <Route path="/products" element={<div>Products List</div>} />
            <Route path="/products/:id" element={<ProductDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await screen.findByRole('heading', { name: /Product Demo Product Beta/i });
    await user.click(screen.getByRole('button', { name: 'Back' }));

    await waitFor(() => expect(screen.getByText('Products List')).toBeInTheDocument());
  });

  it('approves product with e-sign', async () => {
    mockOpenESign.mockResolvedValue({ user: 'qa', password: 'pw', reason: 'ok', meaning: 'approve' });
    const { user } = renderPage('P-2');
    const approveBtn = await screen.findByText('Approve');
    await user.click(approveBtn);
    await waitFor(() => expect(mockOpenESign).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Status: APPROVED')).toBeInTheDocument());
  });

  it('rejects product with reason', async () => {
    mockOpenESign.mockResolvedValue({ user: 'qa', password: 'pw', reason: 'reject', meaning: 'reject' });
    const { user } = renderPage('P-2');
    const rejectBtn = await screen.findByText('Reject');
    const reasonInput = await screen.findByPlaceholderText('Reason for rejection');
    fireEvent.change(reasonInput, { target: { value: 'not valid' } });
    expect(rejectBtn).toBeEnabled();
    await user.click(rejectBtn);
    await waitFor(() => expect(mockOpenESign).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Status: REJECTED')).toBeInTheDocument());
    await waitFor(() => expect(reasonInput).toHaveValue(''));
  });

  it('requires a reason before rejecting', async () => {
    const { user } = renderPage('P-2');
    const rejectBtn = await screen.findByText('Reject');
    expect(rejectBtn).toBeDisabled();
    expect(screen.getByText(/reason to enable rejection/i)).toBeInTheDocument();
    await user.click(rejectBtn);
    expect(mockOpenESign).not.toHaveBeenCalled();
  });

  it('loads and updates per-level NDC fields', async () => {
    let patchBody: any = null;
    server.use(
      http.patch('/api/master-data/products/:id', async ({ request }) => {
        patchBody = await request.json();
        return HttpResponse.json({
          id: 'P-2',
          name: 'Demo Product Beta',
          status: 'PENDING',
          levels: patchBody.levels,
          updatedAt: new Date().toISOString(),
        });
      })
    );

    const { user } = renderPage('P-2');
    await screen.findByRole('heading', { name: /Product Demo Product Beta/i });
    await user.click(screen.getByRole('button', { name: 'Edit' }));

    const unitNdc = await screen.findByPlaceholderText('Unit NDC');
    expect(unitNdc).toHaveValue('54321-6789-01');
    fireEvent.change(unitNdc, { target: { value: '12345-6789-01' } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(patchBody).not.toBeNull());
    expect(patchBody.levels).toEqual(expect.arrayContaining([
      expect.objectContaining({ levelType: 'UNIT', ndcInput: '12345-6789-01' }),
    ]));
  });
});
