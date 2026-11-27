import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider, useAuth } from '../../../app/providers/AuthProvider';
import { apiClient } from '../../../api/apiClient';
import { server } from '../../../api/msw/server';
import { resetMswData } from '../../../api/msw/handlers';

function Shell() {
  const { login, logout } = useAuth();
  return (
    <div>
      <button onClick={() => login('qa', 'secret')}>login-btn</button>
      <button onClick={() => logout()}>logout-btn</button>
    </div>
  );
}

describe('Session UI Phase 2', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    process.env.VITE_IDLE_MS = '2000';
    process.env.VITE_IDLE_WARNING_MS = '1000';
  });

  beforeAll(() => server.listen());
  afterEach(() => {
    server.resetHandlers();
    resetMswData();
    vi.useRealTimers();
  });
  afterAll(() => server.close());

  const renderWithProvider = () =>
    render(
      <MemoryRouter>
        <AuthProvider>
          <Shell />
        </AuthProvider>
      </MemoryRouter>
    );

  it('shows idle warning and extend resets timer', async () => {
    renderWithProvider();
    await user.click(screen.getByText('login-btn'));
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(await screen.findByText(/Session expiring/i)).toBeInTheDocument();
    await user.click(screen.getByText(/Extend session/i));
    await waitFor(() => expect(screen.queryByText(/Session expiring/i)).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(screen.queryByText(/Session expiring/i)).not.toBeInTheDocument();
  });

  it('logout clears session and timers', async () => {
    renderWithProvider();
    await user.click(screen.getByText('login-btn'));
    await user.click(screen.getByText('logout-btn'));
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(screen.queryByText(/Session expiring/i)).not.toBeInTheDocument();
  });

  it('expired refresh triggers redirect', async () => {
    renderWithProvider();
    const originalLocation = window.location;
    const originalHref = window.location.href;
    Object.defineProperty(window, 'location', {
      value: { href: originalHref },
      writable: true,
    });
    await apiClient.post('/auth/logout');
    await apiClient.post('/auth/refresh').catch(() => {});
    await waitFor(() => expect(window.location.href.endsWith('/login')).toBe(true));
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: false,
    });
  });
});
