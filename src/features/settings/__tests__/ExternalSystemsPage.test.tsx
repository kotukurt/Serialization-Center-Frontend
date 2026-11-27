import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '../../../api/msw/server';
import { resetMswData } from '../../../api/msw/handlers';
import { ExternalSystemsPage } from '../ExternalSystemsPage';

vi.mock('../../../app/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'admin-1', name: 'Admin', role: 'SystemAdmin' } }),
}));

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ExternalSystemsPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  resetMswData();
});
afterAll(() => server.close());

describe('ExternalSystemsPage', () => {
  it('shows lifecycle status and active flag', async () => {
    renderPage();
    await screen.findByText(/Configured systems/i);
    expect(await screen.findByText(/Status: APPROVED/i)).toBeInTheDocument();
    expect(screen.getByText(/Active: Yes/i)).toBeInTheDocument();
  });

  it('shows immutable notice for approved configs', async () => {
    renderPage();
    const notices = await screen.findAllByText(/Approved configs are immutable/i);
    expect(notices.length).toBeGreaterThan(0);
  });

  it('renders view link for system details', async () => {
    renderPage();
    const viewLinks = await screen.findAllByRole('link', { name: 'View' });
    expect(viewLinks.some((link) => link.getAttribute('href') === '/settings/external-systems/L4CFG-1')).toBe(true);
  });
});
