import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar } from '../Sidebar';

vi.mock('../../providers/AuthProvider', () => ({
  useAuth: () => ({ user: { appRole: 'QA' } }),
}));

describe('Sidebar AI visibility', () => {
  it('does not render AI navigation for non-admin users', () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: /AI Modules/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Deviation Copilot')).not.toBeInTheDocument();
  });

  it('keeps admin-only children hidden for non-admin users even if settings is expanded', () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );

    const settingsToggle = screen.getByRole('button', { name: /settings/i });
    fireEvent.click(settingsToggle);

    // QA signs L4 configuration approvals (NF-01), so the L4 page is open to QA; role management stays admin-only.
    expect(screen.getByRole('link', { name: 'L4 External' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Role Management' })).not.toBeInTheDocument();
    expect(screen.getByText('Role Management')).toBeInTheDocument();
  });
});