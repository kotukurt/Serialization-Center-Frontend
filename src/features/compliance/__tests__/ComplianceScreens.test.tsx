import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReturnDetailPage } from '../ReturnDetailPage';
import { InvestigationDetailPage } from '../InvestigationDetailPage';

const auth = vi.hoisted(() => ({ role: 'QA', name: 'oq.qa1' }));
vi.mock('../../../app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'u1', name: auth.name, role: auth.role, appRole: 'QA' } }) }));
vi.mock('../../../app/providers/NotificationProvider', () => ({ useNotifications: () => ({ notify: vi.fn() }) }));
const api = vi.hoisted(() => ({
  getReturn: vi.fn(), getReturnOptions: vi.fn(), receiveReturnItem: vi.fn(), verifyReturnItem: vi.fn(), reinstateReturnItem: vi.fn(), decommissionReturnItem: vi.fn(), closeReturn: vi.fn(),
  getInvestigation: vi.fn(), addHolds: vi.fn(), determineInvestigation: vi.fn(), recordNotifications: vi.fn(), releaseHolds: vi.fn(), decommissionHeld: vi.fn(), closeInvestigation: vi.fn(),
}));
vi.mock('../../../api/compliance', () => api);

const at = (path: string, route: string, el: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <MemoryRouter initialEntries={[path]}><Routes><Route path={route} element={el} /></Routes></MemoryRouter>
  </QueryClientProvider>,
);
const item = (o: Record<string, unknown> = {}) => ({ id: 'i1', code: '(01)10369991001012(21)C1', scannedCode: 'x', disposition: 'PENDING', identifierId: 'k1', identifierType: 'SGTIN', level: 'CASE', status: 'RETURNED', verificationStatus: 'NOT_VERIFIED', children: 6, ...o });
const ret = (items: unknown[]) => ({ id: 'r1', returnNumber: 'RT-1', status: 'OPEN', reasonCode: 'SALEABLE_RETURN', createdAt: '', shipmentNumber: 'SH-1', partnerName: 'Harbor', shipmentId: 's1', receivedAtName: 'Edison', createdByName: 'oq.op1', items });
const signAs = async (reason: string) => {
  await userEvent.type(screen.getByLabelText('Your password'), 'pw');
  await userEvent.type(screen.getByLabelText('Reason'), reason);
  await userEvent.click(screen.getByRole('button', { name: 'Sign' }));
};

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); api.getReturnOptions.mockResolvedValue({ shipments: [], locations: [], decommissionReasons: [{ market: 'US_DSCSA', code: 'DAMAGED', requiresEsignature: false }] }); });

describe('Return detail (port step 7)', () => {
  it('the receiving check sends the scanned data and the verifier grade; QA reinstates a verified item with an Approved signature', async () => {
    auth.role = 'QA'; auth.name = 'oq.qa1';
    api.getReturn.mockResolvedValue(ret([item()]));
    api.verifyReturnItem.mockResolvedValue(ret([item({ lastScan: 'PASS', vrs: { verified: true, reason: 'Product identifier verified', at: '' } })]));
    api.reinstateReturnItem.mockResolvedValue(ret([item({ disposition: 'REINSTATED', status: 'CLOSED' })]));
    at('/returns/r1', '/returns/:id', <ReturnDetailPage />);
    await userEvent.type(await screen.findByLabelText('Scan data (01)10369991001012(21)C1'), '(01)10369991001012(17)281031(10)OQ24A(21)C1');
    await userEvent.selectOptions(screen.getByLabelText('Grade (01)10369991001012(21)C1'), 'B');
    await userEvent.click(screen.getByRole('button', { name: 'Check (scan + VRS)' }));
    await waitFor(() => expect(api.verifyReturnItem).toHaveBeenCalledWith('r1', 'i1', '(01)10369991001012(17)281031(10)OQ24A(21)C1', 'B'));
    expect(await screen.findByText('VRS verified')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reinstate…' }));
    expect(Array.from((screen.getByLabelText('Meaning') as HTMLSelectElement).options).map((o) => o.value)).toEqual(['Approved']);
    await signAs('Saleable return verified');
    await waitFor(() => expect(api.reinstateReturnItem).toHaveBeenCalledWith('r1', 'i1', expect.objectContaining({ user: 'oq.qa1', meaning: 'Approved' })));
  });

  it('an operator checks items but cannot reinstate or decommission; a failed VRS shows the reason and the investigation link', async () => {
    auth.role = 'Operator'; auth.name = 'oq.op1';
    api.getReturn.mockResolvedValue(ret([item({ disposition: 'QUARANTINED', lastScan: 'FAIL', vrs: { verified: false, reason: 'Lot OQ24X does not match the manufacturer record', at: '' }, investigationId: 'inv1' })]));
    at('/returns/r1', '/returns/:id', <ReturnDetailPage />);
    expect(await screen.findByText(/VRS not verified: Lot OQ24X/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'investigation' })).toHaveAttribute('href', '/investigations/inv1');
    expect(screen.queryByRole('button', { name: 'Reinstate…' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Decommission' })).not.toBeInTheDocument();
  });
});

describe('Investigation detail (port step 7)', () => {
  const inv = (o: Record<string, unknown> = {}) => ({
    id: 'inv1', caseNumber: 'INV-1', classification: 'SUSPECT', status: 'QUARANTINED', triggerSource: 'VERIFICATION', summary: 'Returned item failed VRS', openedAt: '', openedByName: 'oq.op1', activeHolds: 1,
    fdaNotifiedWithin24h: null, partnersNotifiedWithin24h: null, verifications: [],
    holds: [{ id: 'h1', code: '(01)1(21)C2', level: 'CASE', status: 'RETURNED', reason: 'VRS', placedAt: '', placedByName: 'oq.op1' }], ...o,
  });
  it('QA determines ILLEGITIMATE with a Rejected signature and a recorded basis; then 3911 / notification fields and decommissioning appear', async () => {
    auth.role = 'QA'; auth.name = 'oq.qa1';
    api.getInvestigation.mockResolvedValue(inv());
    api.determineInvestigation.mockResolvedValue(inv({ status: 'DETERMINED', classification: 'ILLEGITIMATE', determinedAt: '2026-11-27T08:00:00Z', determinedByName: 'oq.qa1' }));
    at('/investigations/inv1', '/investigations/:id', <InvestigationDetailPage />);
    expect(await screen.findByRole('button', { name: 'Illegitimate…' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Determination basis'), 'Lot does not exist for this serial');
    await userEvent.click(screen.getByRole('button', { name: 'Illegitimate…' }));
    expect(Array.from((screen.getByLabelText('Meaning') as HTMLSelectElement).options).map((o) => o.value)).toEqual(['Rejected']);
    await signAs('Illegitimate');
    await waitFor(() => expect(api.determineInvestigation).toHaveBeenCalledWith('inv1', 'ILLEGITIMATE', 'Lot does not exist for this serial', expect.objectContaining({ meaning: 'Rejected' })));
    expect(await screen.findByLabelText('FDA 3911 reference')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Decommission held items…' })).toBeInTheDocument();
  });

  it('a supervisor can add holds but not determine or close', async () => {
    auth.role = 'ProductionSupervisor'; auth.name = 'oq.super';
    api.getInvestigation.mockResolvedValue(inv());
    at('/investigations/inv1', '/investigations/:id', <InvestigationDetailPage />);
    expect(await screen.findByRole('button', { name: 'Hold' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cleared|Illegitimate|Close investigation/ })).not.toBeInTheDocument();
  });
});
