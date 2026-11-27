import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '../../../api/msw/server';
import { resetMswData } from '../../../api/msw/handlers';
import { ProductsPage } from '../ProductsPage';

const allowedConfigMock = [
  {
    id: 'L4CFG-1',
    partnerName: 'Mock L4',
    l4SystemId: 'TL',
    configVersion: 3,
    marketRegion: 'TR',
    environment: 'PROD',
    approvalStatus: 'APPROVED',
  },
];

vi.mock('../../../app/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'qa-1', name: 'QA', role: 'QA' } }),
}));

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ProductsPage autoLookupMode="manual" />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { ...view, user, qc };
}

async function waitForInitialQueries() {
  await screen.findByText('Create product');
  const ownerSelect = screen.getByLabelText('Owner');
  await waitFor(() => expect(ownerSelect.querySelectorAll('option').length).toBeGreaterThan(1));
  await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
}

async function fillRequiredProductFields() {
  await waitForInitialQueries();
  fireEvent.change(screen.getByLabelText('Owner'), { target: { value: 'COMP-1' } });
  fireEvent.change(screen.getByPlaceholderText(/Product Code/i), { target: { value: '08689999999999' } });
  fireEvent.change(screen.getByPlaceholderText('Name'), { target: { value: 'New Product' } });
  fireEvent.change(screen.getByLabelText('Market'), { target: { value: 'TR_ITS' } });
  fireEvent.change(screen.getByLabelText('Environment'), { target: { value: 'PROD' } });
  fireEvent.change(screen.getByPlaceholderText('GLN'), { target: { value: '1234567890123' } });
}

async function selectAllowedConfig(user: ReturnType<typeof userEvent.setup>, expectedValue = 'L4CFG-1') {
  const refreshButton = await screen.findByRole('button', { name: /Find allowed L4 configs/i });
  await act(async () => {
    await user.click(refreshButton);
  });
  const select = await screen.findByLabelText('Allowed L4 config');
  await waitFor(() => expect(select.querySelectorAll('option').length).toBeGreaterThan(1));
  await act(async () => {
    await user.selectOptions(select, expectedValue);
  });
  await waitFor(() => expect(select).toHaveValue(expectedValue));
}

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  resetMswData();
});
afterAll(() => server.close());

describe('ProductsPage', () => {
  it('disables create until L4 config selected', async () => {
    server.use(
      http.get('/api/settings/external-systems/allowed', () => HttpResponse.json(allowedConfigMock))
    );
    const { user } = renderPage();
    const createBtn = screen.getByText('Create');
    expect(createBtn).toBeDisabled();
    await fillRequiredProductFields();
    expect(createBtn).toBeDisabled();
    await selectAllowedConfig(user);
    await waitFor(() => expect(createBtn).toBeEnabled());
  });

  it('creates product with allowed config', async () => {
    server.use(
      http.get('/api/settings/external-systems/allowed', () => HttpResponse.json(allowedConfigMock))
    );
    const { user } = renderPage();
    await fillRequiredProductFields();
    const createBtn = screen.getByText('Create');
    fireEvent.change(screen.getByPlaceholderText('Unit NDC'), { target: { value: '12345-6789-01' } });
    await selectAllowedConfig(user);
    await act(async () => {
      await user.click(createBtn);
    });

    await screen.findByRole('link', { name: 'New Product' });
    await waitFor(() => expect(screen.getByLabelText('Allowed L4 config')).toHaveValue(''));
    await waitFor(() => expect(screen.getByPlaceholderText('Unit NDC')).toHaveValue(''));
  });

  it('blocks create when an NDC value is invalid', async () => {
    server.use(
      http.get('/api/settings/external-systems/allowed', () => HttpResponse.json(allowedConfigMock))
    );
    const { user } = renderPage();
    await fillRequiredProductFields();
    await selectAllowedConfig(user);
    fireEvent.change(screen.getByPlaceholderText('Unit NDC'), { target: { value: '12-34' } });

    await waitFor(() => expect(screen.getByText('Create')).toBeDisabled());
    await screen.findByText(/UNIT NDC:/i);
  });

  it('shows allowed config summary when selected', async () => {
    server.use(
      http.get('/api/settings/external-systems/allowed', () => HttpResponse.json(allowedConfigMock))
    );
    const { user } = renderPage();
    await waitForInitialQueries();
    fireEvent.change(screen.getByLabelText('Filter market'), { target: { value: 'TR_ITS' } });
    fireEvent.change(screen.getByLabelText('Filter environment'), { target: { value: 'PROD' } });
    fireEvent.change(screen.getByPlaceholderText('GLN'), { target: { value: '1234567890123' } });
    await selectAllowedConfig(user);
    await screen.findByText(/Scope TR/i);
  });

  it('shows error when allowed lookup fails', async () => {
    server.use(
      http.get('/api/settings/external-systems/allowed', () => HttpResponse.json({ message: 'fail' }, { status: 500 }))
    );
    const { user } = renderPage();
    await waitForInitialQueries();
    fireEvent.change(screen.getByLabelText('Filter market'), { target: { value: 'TR_ITS' } });
    fireEvent.change(screen.getByLabelText('Filter environment'), { target: { value: 'PROD' } });
    fireEvent.change(screen.getByPlaceholderText('GLN'), { target: { value: '1234567890123' } });
    await act(async () => {
      await user.click(await screen.findByRole('button', { name: /Find allowed L4 configs/i }));
    });
    await waitFor(() => expect(screen.getByText(/Failed to load allowed L4 configs/i)).toBeInTheDocument());
  });
});
