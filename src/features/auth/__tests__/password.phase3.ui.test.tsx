import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { AuthProvider, useAuth } from '../../../app/providers/AuthProvider';
import { ProtectedRoute } from '../../../app/providers/ProtectedRoute';
import { ChangePasswordPage } from '../ChangePasswordPage';
import { AdminUsersPage } from '../../admin/AdminUsersPage';
import { server } from '../../../api/msw/server';
import * as apiModule from '../../../api/apiClient';

vi.mock('../../../shared/esign/useESignModal', () => ({
  useESignModal: () => ({
    openESign: vi.fn().mockResolvedValue({
      user: 'qa',
      password: 'AdminStrong1!',
      tempPassword: 'TempStrong1!',
      reason: 'Reset reason',
      meaning: 'Approved',
    }),
    modal: null,
  }),
}));

function Home() {
  return <div>Home</div>;
}

function Shell({ username, password }: { username: string; password: string }) {
  const { login } = useAuth();
  return <button onClick={() => login(username, password)}>login-btn</button>;
}

describe('Phase 3 Password UI', () => {
  const user = userEvent.setup();

  beforeAll(() => server.listen());
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());

  it('mustChangePassword redirects to change-password and blocks routes', async () => {
    render(
      <MemoryRouter initialEntries={['/']}> 
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Shell username="mustchange" password="secret" />} />
            <Route path="/change-password" element={<ChangePasswordPage />} />
            <Route element={<ProtectedRoute roles={['Operator', 'QA', 'SystemAdmin', 'SystemOwner']} />}>
              <Route index element={<Home />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(await screen.findByText('login-btn'));
    expect(await screen.findByText(/Change Password/i)).toBeInTheDocument();
    expect(screen.queryByText('Home')).not.toBeInTheDocument();
  });

  it('shows policy error from backend', async () => {
    server.use(
      http.post('/api/auth/change-password', () => HttpResponse.json({ code: 'PASSWORD_POLICY_REJECTED', message: 'Policy fail' }, { status: 400 }))
    );

    render(
      <MemoryRouter initialEntries={['/change-password']}>
        <AuthProvider>
          <Routes>
            <Route path="/change-password" element={<ChangePasswordPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await user.type(screen.getByPlaceholderText('Current'), 'OldStrong1!');
    await user.type(screen.getByPlaceholderText('New'), 'weak');
    await user.type(screen.getByPlaceholderText('Confirm'), 'weak');
    await user.click(screen.getByText('Update Password'));
    expect(await screen.findByText(/PASSWORD_POLICY_REJECTED|Policy fail/i)).toBeInTheDocument();
  });

  it('admin reset uses e-sign and correlation header', async () => {
    const getSpy = vi.spyOn(apiModule.apiClient, 'get');
    getSpy.mockResolvedValue({
      data: [{ id: 'admin1', username: 'admin1', role: 'ADMIN', isActive: true }],
    } as any);
    const patchSpy = vi.spyOn(apiModule.apiClient, 'patch');
    patchSpy.mockResolvedValue({ data: { ok: true, token: 'dev-token' } } as any);

    render(
      <MemoryRouter initialEntries={['/settings/user-management']}>
        <AuthProvider>
          <Routes>
            <Route path="/settings/user-management" element={<AdminUsersPage title="User Management" />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(await screen.findByText('Reset Password'));

    await waitFor(() => expect(patchSpy).toHaveBeenCalled());
    const headersArg = (patchSpy.mock.calls[0][2] as { headers?: Record<string, string> })?.headers || {};
    expect(headersArg['X-Correlation-Id']).toBeTruthy();
    getSpy.mockRestore();
    patchSpy.mockRestore();
  });

  it('shows deactivate action and calls explicit deactivate endpoint', async () => {
    const getSpy = vi.spyOn(apiModule.apiClient, 'get');
    getSpy.mockResolvedValue({
      data: [{ id: 'admin1', username: 'admin1', role: 'ADMIN', isActive: true }],
    } as any);
    const postSpy = vi.spyOn(apiModule, 'postWithIdempotency');
    postSpy.mockResolvedValue({ data: { message: 'User admin1 deactivated.' } } as any);

    render(
      <MemoryRouter initialEntries={['/settings/user-management']}>
        <AuthProvider>
          <Routes>
            <Route path="/settings/user-management" element={<AdminUsersPage title="User Management" />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(await screen.findByText('Deactivate'));

    await waitFor(() => expect(postSpy).toHaveBeenCalled());
    expect(postSpy.mock.calls[0]?.[0]).toBe('/admin/users/admin1/deactivate');
    getSpy.mockRestore();
    postSpy.mockRestore();
  });

  it('successful password change clears mustChangePassword', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Shell username="mustchange" password="secret" />} />
            <Route path="/change-password" element={<ChangePasswordPage />} />
            <Route element={<ProtectedRoute roles={['Operator', 'QA', 'SystemAdmin', 'SystemOwner']} />}>
              <Route path="/" element={<Home />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(screen.getByText('login-btn'));
    await user.type(await screen.findByPlaceholderText('New'), 'StrongPass1!');
    await user.type(screen.getByPlaceholderText('Confirm'), 'StrongPass1!');
    await user.click(screen.getByText('Update Password'));
    expect(await screen.findByText('Home')).toBeInTheDocument();
  });
});
