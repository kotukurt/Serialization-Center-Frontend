import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar } from '../Sidebar';

vi.mock('../../providers/AuthProvider', () => ({
  useAuth: () => ({ user: { appRole: 'ADMIN' } }),
}));

describe('Sidebar order', () => {
  it('renders top-level labels in exact order and keeps groups collapsed by default', () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );

    const topLevelItems = screen.getByRole('navigation').querySelector(':scope > div');
    const labels = Array.from(topLevelItems?.children || []).map((item) => {
      const interactive = item.querySelector('a, button');
      return interactive?.textContent?.replace(/[+-]$/, '').trim() || '';
    });

    expect(labels).toEqual([
      'Dashboard',
      'Product',
      'Lots',
      'SN Management',
      'Work Orders',
      'QA Release',
      'Shipments',
      'Returns',
      'Investigations',
      'Audit Trail',
      'Configuration',
      'Settings',
      'AI Modules',
    ]);

    expect(screen.queryByRole('link', { name: 'Printers & Devices' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'L4 External' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Deviation Copilot' })).not.toBeInTheDocument();
  });
});
