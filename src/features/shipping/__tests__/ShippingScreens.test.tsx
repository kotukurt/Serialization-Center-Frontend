import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ShipmentDetailPage } from '../ShipmentDetailPage';

const auth = vi.hoisted(() => ({ role: 'ProductionSupervisor', name: 'oq.super' }));
vi.mock('../../../app/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'u1', name: auth.name, role: auth.role, appRole: 'OPERATOR' } }),
}));
vi.mock('../../../app/providers/NotificationProvider', () => ({ useNotifications: () => ({ notify: vi.fn() }) }));
const api = vi.hoisted(() => ({
  getShipment: vi.fn(), pickContainers: vi.fn(), packShipment: vi.fn(), backToPicking: vi.fn(), cancelShipment: vi.fn(),
  issueTiTs: vi.fn(), shipShipment: vi.fn(), downloadTiPdf: vi.fn(), downloadEpcis: vi.fn(),
}));
vi.mock('../../../api/shipping', () => api);

const shipment = (o: Record<string, unknown> = {}) => ({
  id: 's1', shipmentNumber: 'SH-OQ-SALE', shipmentType: 'SALE', status: 'PACKED', createdAt: '2026-11-25T08:00:00Z', partnerName: 'Keystone', shipToName: 'DC',
  shipFromName: 'Edison', l4ConfigId: 'l4', l4SystemId: 'BLUEFIN-L4', l4PartnerName: 'Bluefin', containers: 1,
  contents: [{ id: 'c1', code: '(01)10369991001012(21)C1', level: 'CASE', status: 'CLOSED', units: 6, addedAt: '2026-11-25T08:00:00Z', addedByName: 'oq.op1' }],
  unitSummary: { '00369991001015|OQ24A': 6 }, tiDocuments: [], epcisDocument: null, transmissions: [], ...o,
});
const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <MemoryRouter initialEntries={['/shipping/shipments/s1']}><Routes><Route path="/shipping/shipments/:id" element={<ShipmentDetailPage />} /></Routes></MemoryRouter>
  </QueryClientProvider>,
);

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

describe('Shipment detail (port step 5)', () => {
  it('a sale ships only with its TI/TS; the supervisor attests the TS with an e-signature (meaning Attested only, signer locked)', async () => {
    auth.role = 'ProductionSupervisor'; auth.name = 'oq.super';
    api.getShipment.mockResolvedValue(shipment());
    api.issueTiTs.mockResolvedValue(shipment({ tiDocuments: [{ id: 't1', status: 'ISSUED', transactionDate: '2026-11-25', documentHash: 'ab', products: [], attestedByName: 'oq.super', meaning: 'ATTESTATION', signedAt: '2026-11-25T08:01:00Z' }] }));
    renderPage();
    expect(await screen.findByRole('button', { name: 'Ship' })).toBeDisabled();
    expect(screen.getByText('A sale ships only with its TI/TS.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Issue TI and attest TS…' }));
    expect((screen.getByLabelText('Signed by') as HTMLInputElement).value).toBe('oq.super');
    expect(Array.from((screen.getByLabelText('Meaning') as HTMLSelectElement).options).map((o) => o.value)).toEqual(['Attested']);
    await userEvent.type(screen.getByLabelText('Your password'), 'pw');
    await userEvent.type(screen.getByLabelText('Reason'), 'TI/TS reviewed');
    await userEvent.click(screen.getByRole('button', { name: 'Sign' }));
    await waitFor(() => expect(api.issueTiTs).toHaveBeenCalledWith('s1', expect.objectContaining({ user: 'oq.super', meaning: 'Attested', reason: 'TI/TS reviewed' })));
    expect(await screen.findByRole('button', { name: 'Ship' })).toBeEnabled();
  });

  it('when the L4 does not take the document the error is shown and Ship resends the same document', async () => {
    auth.role = 'ProductionSupervisor'; auth.name = 'oq.super';
    const failed = shipment({ shipmentType: 'TRANSFER_ON_BEHALF_OF_OWNER', ownerName: 'Bluefin', epcisDocument: { id: 'd1', instanceId: 'SH-1-EPCIS-1', documentHash: 'ff', eventCount: 18, createdAt: '' },
      transmissions: [{ id: 'x', status: 'FAILED', attempts: 1, lastError: 'L4 simulator temporarily unavailable', createdAt: '', payloadHash: 'ff', l4SystemId: 'BLUEFIN-L4' }] });
    api.getShipment.mockResolvedValue(failed);
    api.shipShipment.mockRejectedValueOnce({ response: { status: 502, data: { code: 'L4_EPCIS_UNAVAILABLE', message: 'L4 did not take the EPCIS document' } } })
      .mockResolvedValueOnce(shipment({ status: 'SHIPPED' }));
    renderPage();
    expect(await screen.findByText(/L4 simulator temporarily unavailable/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ship (resend the same EPCIS document)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('L4_EPCIS_UNAVAILABLE');
    await userEvent.click(screen.getByRole('button', { name: 'Ship (resend the same EPCIS document)' }));
    await waitFor(() => expect(api.shipShipment).toHaveBeenCalledTimes(2));
  });

  it('an operator picks scanned containers while picking; no TI/TS, ship or cancel', async () => {
    auth.role = 'Operator'; auth.name = 'oq.op1';
    api.getShipment.mockResolvedValue(shipment({ status: 'PICKING', contents: [] }));
    api.pickContainers.mockResolvedValue({ added: ['(00)1'], shipment: shipment({ status: 'PICKING' }) });
    renderPage();
    await userEvent.type(await screen.findByLabelText('Scanned containers'), '(00)003699900000000018');
    await userEvent.click(screen.getByRole('button', { name: 'Pick' }));
    await waitFor(() => expect(api.pickContainers).toHaveBeenCalledWith('s1', ['(00)003699900000000018']));
    expect(screen.queryByRole('button', { name: /Issue TI/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Ship/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancel shipment/ })).not.toBeInTheDocument();
  });
});
