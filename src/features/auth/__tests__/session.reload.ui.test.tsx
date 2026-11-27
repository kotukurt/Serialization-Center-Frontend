import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '../../../app/providers/AuthProvider';
import { ProtectedRoute } from '../../../app/providers/ProtectedRoute';
import { RbacProvider } from '../../../app/providers/RbacProvider';
import { __testing } from '../../../api/apiClient';
import { server } from '../../../api/msw/server';
import { resetMswData } from '../../../api/msw/handlers';

function Home() {
  const { user } = useAuth();
  return <div>Home of {user?.name} ({user?.role})</div>;
}
function Login() {
  const { login } = useAuth();
  return <button onClick={() => login('qa', 'secret')}>login-btn</button>;
}
const app = () => render(
  <MemoryRouter initialEntries={['/']}>
    <AuthProvider>
      <RbacProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<ProtectedRoute />}><Route index element={<Home />} /></Route>
        </Routes>
      </RbacProvider>
    </AuthProvider>
  </MemoryRouter>,
);

describe('Session after a page reload (owner decision 2026-11-25)', () => {
  beforeAll(() => server.listen());
  beforeEach(() => {
    process.env.VITE_IDLE_MS = '2000';
    process.env.VITE_IDLE_WARNING_MS = '1000';
    window.localStorage.clear();
  });
  afterEach(() => { server.resetHandlers(); resetMswData(); });
  afterAll(() => server.close());

  it('restores the signed-in user from the refresh cookie instead of sending them to the login page', async () => {
    server.use(http.post('*/api/auth/refresh', () => HttpResponse.json({
      accessToken: 'restored-access', user: { id: 'u7', username: 'oq.super', roles: ['PRODUCTION_SUPERVISOR'], tenant: 'cmo-oq' },
    })));
    app();
    expect(screen.getByRole('status')).toHaveTextContent('Restoring your session');
    expect(await screen.findByText('Home of oq.super (ProductionSupervisor)')).toBeInTheDocument();
    expect(__testing.getAccessToken()).toBe('restored-access');
  });

  it('goes to the login page when there is no valid session', async () => {
    server.use(http.post('*/api/auth/refresh', () => HttpResponse.json({ message: 'Refresh token missing' }, { status: 401 })));
    app();
    expect(await screen.findByText('login-btn')).toBeInTheDocument();
    expect(__testing.getAccessToken()).toBeNull();
  });

  it('never writes the access token to web storage', async () => {
    server.use(http.post('*/api/auth/refresh', () => HttpResponse.json({ message: 'none' }, { status: 401 })));
    window.localStorage.setItem('access_token', 'old-copy-from-an-earlier-build');
    app();
    await userEvent.click(await screen.findByText('login-btn'));
    await screen.findByText(/Home of qa/);
    expect(__testing.getAccessToken()).toBeTruthy();
    const stored = [...Object.values(window.localStorage), ...Object.values(window.sessionStorage)].join(' ');
    expect(stored).not.toContain(String(__testing.getAccessToken()));
    expect(window.localStorage.getItem('access_token')).toBeNull();
  });

  it('activity keeps the session; the warning appears only after the idle time without activity', async () => {
    server.use(http.post('*/api/auth/refresh', () => HttpResponse.json({ message: 'none' }, { status: 401 })));
    app();
    await userEvent.click(await screen.findByText('login-btn'));
    await screen.findByText(/Home of qa/);
    for (let i = 0; i < 4; i += 1) {
      await new Promise((r) => setTimeout(r, 400));
      fireEvent.keyDown(window, { key: 'a' });
    }
    expect(screen.queryByText(/Session expiring/i)).not.toBeInTheDocument(); // 1.6 s, never idle for 1 s
    expect(await screen.findByText(/Session expiring/i, undefined, { timeout: 2500 })).toBeInTheDocument();
  });
});
