import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { Layout } from '../Layout';
import { AuditGuardProvider } from '../../providers/AuditGuardProvider';
import { TenantProvider } from '../../providers/TenantProvider';
import { auditChannel } from '../../../shared/audit/auditChannel';
import { apiClient } from '../../../api/apiClient';

vi.mock('../Topbar', () => ({ Topbar: () => <div>Topbar</div> }));
vi.mock('../Sidebar', () => ({ Sidebar: () => <div>Sidebar</div> }));
vi.mock('../EnvironmentBanner', () => ({ EnvironmentBanner: () => null }));
vi.mock('../../../components/FooterBuildInfo', () => ({ FooterBuildInfo: () => <span>build</span> }));

describe('Fail-closed banner', () => {
  beforeEach(() => {
    auditChannel.setAvailable(false);
  });

  afterEach(() => {
    auditChannel.setAvailable(true);
    vi.restoreAllMocks();
  });

  it('shows correlation and retry, then clears on healthy retry', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { ok: true } } as any);

    render(
      <MemoryRouter>
        <TenantProvider>
          <AuditGuardProvider>
            <Layout>
              <div>content</div>
            </Layout>
          </AuditGuardProvider>
        </TenantProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Audit subsystem unavailable/)).toBeInTheDocument();
    expect(screen.getByText(/Correlation:/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.queryByText(/Audit subsystem unavailable/)).not.toBeInTheDocument();
    });
  });
});
