import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { QaReleasePanel } from '../QaReleasePanel';

const auth = vi.hoisted(() => ({ role: 'QA', name: 'oq.qa1' }));
vi.mock('../../../app/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'u1', name: auth.name, role: auth.role, appRole: 'QA' } }),
}));
vi.mock('../../../app/providers/NotificationProvider', () => ({ useNotifications: () => ({ notify: vi.fn() }) }));
const api = vi.hoisted(() => ({ getReconciliation: vi.fn(), reviewReconciliation: vi.fn(), qaRelease: vi.fn(), revokeRelease: vi.fn(), downloadReconciliationPdf: vi.fn() }));
vi.mock('../../../api/quality', () => api);

const snap = (balanced: boolean) => ({
  orderNumber: 'WO-OQ-001', targetQuantity: 64, serials: { UNIT: { AGGREGATED: 64, DECOMMISSIONED: 4, DESTROYED: 4 } },
  unitLabels: { issued: 72, in_supply_chain: 64, rejected: 0, destroyed: 4, decommissioned: 4, open: 0 },
  containers: { closed: 14, open: 0, unverified: 0 }, reservedUnused: balanced ? 0 : 2, printJobsOpen: 0,
  blocking: balanced ? [] : ['RESERVED_SERIALS_NOT_RETURNED'], balanced,
});
const view = (o: Record<string, unknown> = {}) => ({
  workOrder: { id: 'wo-1', orderNumber: 'WO-OQ-001', status: 'CLOSED', closedByName: 'oq.super' }, live: snap(true), liveHash: 'h',
  runs: [], reviewCurrent: false, canReview: true, canRelease: false, canRevoke: false, ...o,
});
const renderPanel = (status = 'CLOSED') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <QaReleasePanel workOrderId="wo-1" status={status} />
  </QueryClientProvider>,
);
const signAs = async (reason: string) => {
  await userEvent.type(screen.getByLabelText('Your password'), 'pw');
  await userEvent.type(screen.getByLabelText('Reason'), reason);
  await userEvent.click(screen.getByRole('button', { name: 'Sign' }));
};

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

describe('QA release panel (port step 6)', () => {
  it('shows the exact balance; QA signs the review (Reviewed), then the release (Released) as a separate signature', async () => {
    auth.role = 'QA'; auth.name = 'oq.qa1';
    const reviewed = view({ runs: [{ id: 'r1', snapshot: snap(true), snapshotHash: 'h', createdAt: '', reviewedByName: 'oq.qa1', meaning: 'REVIEW', signatureReason: 'ok', signedAt: '2026-11-26T08:00:00Z' }], reviewCurrent: true, canRelease: true });
    api.getReconciliation.mockResolvedValueOnce(view()).mockResolvedValue(reviewed);
    api.reviewReconciliation.mockResolvedValue(reviewed);
    api.qaRelease.mockResolvedValue(view({ workOrder: { id: 'wo-1', orderNumber: 'WO-OQ-001', status: 'QA_RELEASED' }, canRevoke: true }));
    renderPanel();
    expect(await screen.findByRole('status')).toHaveTextContent('Balanced');
    expect(screen.getByRole('table', { name: 'Unit label balance' })).toHaveTextContent('Unit labels issued for print72');
    expect(screen.getByRole('button', { name: 'QA release…' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Review and sign reconciliation…' }));
    expect(Array.from((screen.getByLabelText('Meaning') as HTMLSelectElement).options).map((o) => o.value)).toEqual(['Reviewed']);
    expect((screen.getByLabelText('Signed by') as HTMLInputElement).value).toBe('oq.qa1');
    await signAs('Reconciliation checked');
    await waitFor(() => expect(api.reviewReconciliation).toHaveBeenCalledWith('wo-1', expect.objectContaining({ meaning: 'Reviewed', user: 'oq.qa1' })));

    await waitFor(() => expect(screen.getByRole('button', { name: 'QA release…' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'QA release…' }));
    expect(Array.from((screen.getByLabelText('Meaning') as HTMLSelectElement).options).map((o) => o.value)).toEqual(['Released']);
    await signAs('Batch released');
    await waitFor(() => expect(api.qaRelease).toHaveBeenCalledWith('wo-1', expect.objectContaining({ meaning: 'Released' })));
  });

  it('an unbalanced reconciliation says why; the release stays disabled', async () => {
    auth.role = 'QA'; auth.name = 'oq.qa1';
    api.getReconciliation.mockResolvedValue(view({ live: snap(false) }));
    renderPanel();
    expect(await screen.findByRole('status')).toHaveTextContent(/Not balanced: reserved serial numbers not returned/);
    expect(screen.getByRole('button', { name: 'QA release…' })).toBeDisabled();
  });

  it('QA revokes a release with a reason code and a Rejected signature; a supervisor sees no QA actions', async () => {
    auth.role = 'QA'; auth.name = 'oq.qa1';
    api.getReconciliation.mockResolvedValue(view({ workOrder: { id: 'wo-1', orderNumber: 'WO-OQ-001', status: 'QA_RELEASED' }, canReview: false, canRevoke: true }));
    api.revokeRelease.mockResolvedValue(view());
    const { unmount } = renderPanel('QA_RELEASED');
    await userEvent.selectOptions(await screen.findByLabelText('Revocation reason'), 'DEVIATION_UNDER_REVIEW');
    await userEvent.click(screen.getByRole('button', { name: 'Revoke release…' }));
    expect(Array.from((screen.getByLabelText('Meaning') as HTMLSelectElement).options).map((o) => o.value)).toEqual(['Rejected']);
    await signAs('Deviation DEV-7');
    await waitFor(() => expect(api.revokeRelease).toHaveBeenCalledWith('wo-1', 'DEVIATION_UNDER_REVIEW', expect.objectContaining({ meaning: 'Rejected' })));
    unmount();

    auth.role = 'ProductionSupervisor'; auth.name = 'oq.super';
    api.getReconciliation.mockResolvedValue(view());
    renderPanel();
    await screen.findByRole('status');
    expect(screen.queryByRole('button', { name: /Review and sign|QA release…|Revoke/ })).not.toBeInTheDocument();
  });
});
