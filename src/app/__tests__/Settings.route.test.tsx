import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppRouter } from '../router';

vi.mock('../providers/AuthProvider', () => ({
  useAuth: () => ({ user: { appRole: 'ADMIN' }, mustChangePassword: false }),
}));

vi.mock('../providers/RbacProvider', () => ({
  useRbac: () => ({ can: () => true }),
}));

describe('/settings route', () => {
  it('renders Settings hub instead of redirecting to /config', async () => {
    render(
      <MemoryRouter initialEntries={['/settings']}>
        <AppRouter />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByText('L4 External')).toBeInTheDocument();
    expect(screen.getByText('Company')).toBeInTheDocument();
    expect(screen.getByText('Role Management')).toBeInTheDocument();
    expect(screen.getByText('User Management')).toBeInTheDocument();
  });
});
