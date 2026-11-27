import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar } from '../Sidebar';

vi.mock('../../providers/AuthProvider', () => ({
  useAuth: () => ({ user: { appRole: 'ADMIN' } }),
}));

describe('Sidebar IA', () => {
  it('expands and collapses grouped navigation on heading click', () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );

    const settingsToggle = screen.getByRole('button', { name: /settings/i });
    expect(settingsToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'L4 External' })).not.toBeInTheDocument();

    fireEvent.click(settingsToggle);

    expect(settingsToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'L4 External' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Company' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Role Management' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'User Management' })).toBeInTheDocument();

    fireEvent.click(settingsToggle);

    expect(settingsToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'L4 External' })).not.toBeInTheDocument();
  });
});
