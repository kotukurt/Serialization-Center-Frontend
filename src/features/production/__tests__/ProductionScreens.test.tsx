import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LotDetailPage } from '../LotDetailPage';
import { ProductionWorkOrderDetailPage } from '../ProductionWorkOrderDetailPage';
import { SerialPoolDetailPage } from '../SerialPoolDetailPage';

const auth = vi.hoisted(() => ({ role: 'QA', name: 'oq.qa1' }));
vi.mock('../../../app/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'u1', name: auth.name, role: auth.role, appRole: 'QA' } }),
}));
vi.mock('../../../app/providers/NotificationProvider', () => ({ useNotifications: () => ({ notify: vi.fn() }) }));

const api = vi.hoisted(() => ({
  getLot: vi.fn(), changeLotStatus: vi.fn(),
  getWorkOrderV2: vi.fn(), transitionWorkOrderV2: vi.fn(), reserveSerials: vi.fn(), assignWorkOrderLine: vi.fn(),
  listSerialPools: vi.fn(), listLineChoices: vi.fn(),
  getSerialPool: vi.fn(), replenishPool: vi.fn(), setSerialPoolActive: vi.fn(), newReplenishmentKey: vi.fn(),
  listPrintJobs: vi.fn(), listLinePrinters: vi.fn(), createPrintJob: vi.fn(), completePrintJob: vi.fn(), newPrintKey: vi.fn(), destroyRejectedLabels: vi.fn(),
  listContainers: vi.fn(), nextContainer: vi.fn(), getContainer: vi.fn(), getClosurePreview: vi.fn(), packCodes: vi.fn(), closeContainer: vi.fn(),
  reprintContainerLabel: vi.fn(), reopenContainer: vi.fn(), unpackItem: vi.fn(), decommissionItem: vi.fn(), listDecommissionReasons: vi.fn(), newContainerKey: vi.fn(), releaseUnusedContainers: vi.fn(),
}));
vi.mock('../../../api/production', () => api);

function renderAt(path: string, route: string, element: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path={route} element={element} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const lot = {
  id: 'lot-1', productId: 'p1', productName: 'Oqtamab', gtin: '00312345000011', lotNumber: 'OQ24A', expiryDate: '2028-10-31', status: 'OPEN',
  history: [{ fromStatus: null, toStatus: 'OPEN', occurredAt: '2026-11-24T10:00:00Z', actor: 'oq.super' }],
  allowedTransitions: [
    { toStatus: 'RELEASED', requiresReason: false, meanings: ['RELEASE', 'APPROVAL'] },
    { toStatus: 'BLOCKED', requiresReason: true, meanings: ['APPROVAL', 'RESPONSIBILITY'] },
  ],
};

const wo = (status: string, allowedTransitions: unknown[]) => ({
  id: 'wo-1', orderNumber: 'WO-OQ-001', productId: 'p1', productName: 'Oqtamab', gtin: '00312345000011', lotId: 'lot-1', lotNumber: 'OQ24A',
  market: 'US_DSCSA', targetQuantity: 64, status, reservedUnits: 72, serials: [], history: [], allowedTransitions,
});

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.listSerialPools.mockResolvedValue([]);
  api.listLineChoices.mockResolvedValue([]);
  api.listPrintJobs.mockResolvedValue([]);
  api.listLinePrinters.mockResolvedValue([]);
  api.listContainers.mockResolvedValue({ containers: [], free: [] });
  api.listDecommissionReasons.mockResolvedValue([]);
});

describe('Lot QA disposition', () => {
  it('QA signs a block with password re-entry and reason; the signer is the signed-in user', async () => {
    auth.role = 'QA'; auth.name = 'oq.qa1';
    api.getLot.mockResolvedValue(lot);
    api.changeLotStatus.mockResolvedValue({ ...lot, status: 'BLOCKED', allowedTransitions: [] });
    renderAt('/production/lots/lot-1', '/production/lots/:id', <LotDetailPage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Block lot' }));
    const signedBy = screen.getByLabelText('Signed by') as HTMLInputElement;
    expect(signedBy.value).toBe('oq.qa1');
    expect(signedBy.readOnly).toBe(true);
    const meaning = screen.getByLabelText('Meaning') as HTMLSelectElement;
    expect(Array.from(meaning.options).map((o) => o.value)).toEqual(['Approved', 'Responsibility']);

    const signBtn = screen.getByRole('button', { name: 'Sign' });
    expect(signBtn).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Your password'), 'pw');
    expect(signBtn).toBeDisabled(); // reason still missing
    await userEvent.type(screen.getByLabelText('Reason'), 'Deviation DEV-1');
    await userEvent.click(signBtn);

    await waitFor(() => expect(api.changeLotStatus).toHaveBeenCalledWith('lot-1', 'BLOCKED',
      expect.objectContaining({ user: 'oq.qa1', password: 'pw', reason: 'Deviation DEV-1', meaning: 'Approved' })));
  });

  it('cancelling the signature sends nothing', async () => {
    auth.role = 'QA';
    api.getLot.mockResolvedValue(lot);
    renderAt('/production/lots/lot-1', '/production/lots/:id', <LotDetailPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Release lot' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.changeLotStatus).not.toHaveBeenCalled();
  });

  it('a supervisor sees no disposition buttons', async () => {
    auth.role = 'ProductionSupervisor'; auth.name = 'oq.super';
    api.getLot.mockResolvedValue(lot);
    renderAt('/production/lots/lot-1', '/production/lots/:id', <LotDetailPage />);
    await screen.findByText(/signed by a QA manager/);
    expect(screen.queryByRole('button', { name: 'Release lot' })).not.toBeInTheDocument();
  });
});

describe('Work-order lifecycle', () => {
  const closeT = { toStatus: 'CLOSED', requiresReason: false, requiresEsignature: true, signatureMeanings: ['RESPONSIBILITY'], signerRoles: ['PRODUCTION_SUPERVISOR'] };
  const readyT = { toStatus: 'READY', requiresReason: false, requiresEsignature: false, signatureMeanings: null, signerRoles: null };
  const cancelT = { toStatus: 'CANCELLED', requiresReason: true, requiresEsignature: true, signatureMeanings: ['RESPONSIBILITY', 'APPROVAL'], signerRoles: ['PRODUCTION_SUPERVISOR', 'QA_MANAGER'] };

  it('close is e-signed by the supervisor (Responsibility)', async () => {
    auth.role = 'ProductionSupervisor'; auth.name = 'oq.super';
    api.getWorkOrderV2.mockResolvedValue(wo('COMPLETED', [closeT]));
    api.transitionWorkOrderV2.mockResolvedValue(wo('CLOSED', []));
    renderAt('/production/work-orders/wo-1', '/production/work-orders/:id', <ProductionWorkOrderDetailPage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Close order (e-sign)' }));
    expect((screen.getByLabelText('Meaning') as HTMLSelectElement).value).toBe('Responsibility');
    await userEvent.type(screen.getByLabelText('Your password'), 'pw');
    await userEvent.type(screen.getByLabelText('Reason'), 'Batch record reviewed');
    await userEvent.click(screen.getByRole('button', { name: 'Sign' }));
    await waitFor(() => expect(api.transitionWorkOrderV2).toHaveBeenCalledWith('wo-1', 'CLOSED',
      expect.objectContaining({ user: 'oq.super', meaning: 'Responsibility', reason: 'Batch record reviewed' })));
  });

  it('an operator is not offered the signed close or cancel; unsigned steps go without a signature', async () => {
    auth.role = 'Operator'; auth.name = 'oq.op1';
    api.getWorkOrderV2.mockResolvedValue(wo('PLANNED', [readyT, cancelT, closeT]));
    api.transitionWorkOrderV2.mockResolvedValue(wo('READY', []));
    renderAt('/production/work-orders/wo-1', '/production/work-orders/:id', <ProductionWorkOrderDetailPage />);

    const lifecycle = (await screen.findByText('Lifecycle')).parentElement as HTMLElement;
    expect(within(lifecycle).queryByRole('button', { name: /Cancel order/ })).not.toBeInTheDocument();
    expect(within(lifecycle).queryByRole('button', { name: /Close order/ })).not.toBeInTheDocument();
    await userEvent.click(within(lifecycle).getByRole('button', { name: 'Set READY' }));
    await waitFor(() => expect(api.transitionWorkOrderV2).toHaveBeenCalledWith('wo-1', 'READY', null));
  });
});

describe('Pool replenishment', () => {
  it('reuses the same Idempotency-Key when a failed request is repeated', async () => {
    auth.role = 'ProductionSupervisor'; auth.name = 'oq.super';
    api.getSerialPool.mockResolvedValue({ id: 'pool-1', identifierType: 'SGTIN', level: 'UNIT', gtin: '00312345000011', source: 'L4', minThreshold: 20, refillQuantity: 72, isActive: true, available: 0, total: 0, replenishments: [] });
    api.newReplenishmentKey.mockReturnValueOnce('replenish-key-1').mockReturnValueOnce('replenish-key-2');
    api.replenishPool.mockRejectedValueOnce({ response: { status: 504, data: { message: 'timeout' } } })
      .mockResolvedValueOnce({ id: 'r1', status: 'RECEIVED', requestedQuantity: 72, receivedQuantity: 72, requestedAt: '2026-11-24T10:00:00Z' });
    renderAt('/production/serial-pools/pool-1', '/production/serial-pools/:id', <SerialPoolDetailPage />);

    await userEvent.type(await screen.findByLabelText('Quantity'), '72');
    await userEvent.click(screen.getByRole('button', { name: 'Request' }));
    await screen.findByText(/repeats the same request/);
    await userEvent.click(screen.getByRole('button', { name: 'Repeat request' }));
    await waitFor(() => expect(api.replenishPool).toHaveBeenCalledTimes(2));
    expect(api.replenishPool.mock.calls.map((c) => c[2])).toEqual(['replenish-key-1', 'replenish-key-1']);
  });
});

describe('Unit label printing panel', () => {
  const running = () => wo('IN_PROGRESS', []);
  const printer = { id: 'prn-1', name: 'ZPL-1', status: 'ACTIVE', locationLine: 'LINE-1', configured: true, hasDeviceKey: true };

  it('keeps the Idempotency-Key when a failed print request is repeated', async () => {
    auth.role = 'Operator'; auth.name = 'oq.op1';
    api.getWorkOrderV2.mockResolvedValue(running());
    api.listLinePrinters.mockResolvedValue([printer]);
    api.newPrintKey.mockReturnValueOnce('print-key-1').mockReturnValueOnce('print-key-2');
    api.createPrintJob.mockRejectedValueOnce({ response: { status: 504, data: { message: 'timeout' } } })
      .mockResolvedValueOnce({ id: 'j1', jobNumber: 'WO-OQ-001-U001', quantityRequested: 10, printerName: 'ZPL-1', status: 'PROCESSING', createdAt: '2026-11-25T00:00:00Z' });
    renderAt('/production/work-orders/wo-1', '/production/work-orders/:id', <ProductionWorkOrderDetailPage />);

    await screen.findByRole('option', { name: 'ZPL-1' });
    await userEvent.selectOptions(screen.getByLabelText('Printer'), 'prn-1');
    await userEvent.type(screen.getByLabelText('Labels'), '10');
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    await screen.findByText(/repeats the same request/);
    await userEvent.click(screen.getByRole('button', { name: 'Repeat print request' }));
    await waitFor(() => expect(api.createPrintJob).toHaveBeenCalledTimes(2));
    expect(api.createPrintJob.mock.calls.map((c) => c[3])).toEqual(['print-key-1', 'print-key-1']);
  });

  it('ending a job with unread labels asks for a reason and sends it', async () => {
    auth.role = 'ProductionSupervisor'; auth.name = 'oq.super';
    api.getWorkOrderV2.mockResolvedValue(running());
    api.listPrintJobs.mockResolvedValue([{ id: 'j1', jobNumber: 'WO-OQ-001-U001', labelLevel: 'UNIT', target: 'PRINTER', quantityRequested: 72, status: 'PROCESSING', createdAt: '2026-11-25T00:00:00Z', labelStatus: { COMMISSIONED: 70, ISSUED_FOR_PRINT: 2 } }]);
    api.completePrintJob.mockResolvedValue({ id: 'j1', jobNumber: 'WO-OQ-001-U001', status: 'COMPLETED' });
    renderAt('/production/work-orders/wo-1', '/production/work-orders/:id', <ProductionWorkOrderDetailPage />);

    await userEvent.click(await screen.findByRole('button', { name: 'End job' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/2 labels without a passed scan will be rejected/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Confirm' })).toBeDisabled();
    await userEvent.type(within(dialog).getByRole('textbox'), 'Labels lost at the reject station');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(api.completePrintJob).toHaveBeenCalledWith('j1', 'Labels lost at the reject station'));
  });
});

describe('Packing and containers panel (step 4)', () => {
  const running = () => wo('IN_PROGRESS', []);
  const printer = { id: 'prn-1', name: 'ZPL-1', status: 'ACTIVE', locationLine: 'LINE-1', configured: true, hasDeviceKey: true };
  const shipperRow = { id: 'c-1', code: '(00)003699910000000018', identifierType: 'SSCC', level: 'CASE', status: 'RESERVED', verificationStatus: 'NOT_VERIFIED', closureSeq: 0, childCount: 4 };
  const shipper = {
    ...shipperRow, children: [1, 2, 3, 4].map((n) => ({ id: `u${n}`, code: `(01)00369991001015(21)S${n}`, level: 'UNIT', status: 'AGGREGATED', verificationStatus: 'VERIFIED' })),
    labels: [], events: [], scans: [],
  };

  it('a partial closure asks for a reason code and the signed-in supervisor signature; a retry keeps the Idempotency-Key', async () => {
    auth.role = 'ProductionSupervisor'; auth.name = 'oq.super';
    api.getWorkOrderV2.mockResolvedValue(running());
    api.listLinePrinters.mockResolvedValue([printer]);
    api.listContainers.mockResolvedValue({ containers: [shipperRow], free: [] });
    api.getContainer.mockResolvedValue(shipper);
    api.getClosurePreview.mockResolvedValue({ closureType: 'PARTIAL', childCount: 4, standardCount: 6, needsSignature: true });
    api.newContainerKey.mockReturnValueOnce('close-key-1').mockReturnValueOnce('close-key-2');
    api.closeContainer.mockRejectedValueOnce({ response: { status: 504, data: { message: 'timeout' } } })
      .mockResolvedValueOnce({ container: { ...shipper, closureType: 'PARTIAL' }, printJob: { id: 'j2', jobNumber: 'WO-OQ-001-C012', elementString: '(00)…', dispatched: true } });
    renderAt('/production/work-orders/wo-1', '/production/work-orders/:id', <ProductionWorkOrderDetailPage />);

    await userEvent.click(await screen.findByText('(00)003699910000000018'));
    await screen.findByText(/needs a reason code and your e-signature/);
    await screen.findAllByRole('option', { name: 'ZPL-1' });
    await userEvent.selectOptions(screen.getByLabelText('Label printer'), 'prn-1');
    await userEvent.click(screen.getByRole('button', { name: 'Close and print label' }));

    let dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/PARTIAL 4 of 6/)).toBeInTheDocument();
    await userEvent.selectOptions(within(dialog).getByLabelText('Reason code'), 'END_OF_BATCH');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    const signedBy = screen.getByLabelText('Signed by') as HTMLInputElement;
    expect(signedBy.value).toBe('oq.super');
    expect(signedBy.readOnly).toBe(true);
    await userEvent.type(screen.getByLabelText('Your password'), 'pw');
    await userEvent.type(screen.getByLabelText('Reason'), 'End of batch: 4 units left');
    await userEvent.click(screen.getByRole('button', { name: 'Sign' }));
    await waitFor(() => expect(api.closeContainer).toHaveBeenCalledTimes(1));
    expect(api.closeContainer.mock.calls[0].slice(0, 3)).toEqual(['c-1', 'prn-1', 'close-key-1']);
    expect(api.closeContainer.mock.calls[0][3]).toEqual({ reasonCode: 'END_OF_BATCH', sig: expect.objectContaining({ user: 'oq.super', password: 'pw', reason: 'End of batch: 4 units left' }) });

    // Retry after the timeout: same key, new signature (the first request may not have reached the server).
    await userEvent.click(await screen.findByRole('button', { name: 'Repeat close request' }));
    dialog = screen.getByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText('Reason code'), 'END_OF_BATCH');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    await userEvent.type(screen.getByLabelText('Your password'), 'pw');
    await userEvent.type(screen.getByLabelText('Reason'), 'retry');
    await userEvent.click(screen.getByRole('button', { name: 'Sign' }));
    await waitFor(() => expect(api.closeContainer).toHaveBeenCalledTimes(2));
    expect(api.closeContainer.mock.calls[1][2]).toBe('close-key-1');
  });

  it('an operator cannot close a partial container: the close is disabled and a supervisor / QA is named', async () => {
    auth.role = 'Operator'; auth.name = 'oq.op1';
    api.getWorkOrderV2.mockResolvedValue(running());
    api.listLinePrinters.mockResolvedValue([printer]);
    api.listContainers.mockResolvedValue({ containers: [shipperRow], free: [] });
    api.getContainer.mockResolvedValue(shipper);
    api.getClosurePreview.mockResolvedValue({ closureType: 'PARTIAL', childCount: 4, standardCount: 6, needsSignature: true });
    renderAt('/production/work-orders/wo-1', '/production/work-orders/:id', <ProductionWorkOrderDetailPage />);

    await userEvent.click(await screen.findByText('(00)003699910000000018'));
    await screen.findByText(/a supervisor or QA manager must close it/);
    await screen.findAllByRole('option', { name: 'ZPL-1' });
    await userEvent.selectOptions(screen.getByLabelText('Label printer'), 'prn-1');
    expect(screen.getByRole('button', { name: 'Close and print label' })).toBeDisabled();
    expect(api.closeContainer).not.toHaveBeenCalled();
  });

  it('an operator packs scanned codes and closes a full case without a signature; no reopen offered', async () => {
    auth.role = 'Operator'; auth.name = 'oq.op1';
    const caseRow = { ...shipperRow, id: 'c-2', code: '(01)10369991001012(21)C0001', identifierType: 'SGTIN', childCount: 0 };
    api.getWorkOrderV2.mockResolvedValue(running());
    api.listLinePrinters.mockResolvedValue([printer]);
    api.listContainers.mockResolvedValue({ containers: [], free: [{ level: 'CASE', identifierType: 'SGTIN', count: 3 }] });
    api.nextContainer.mockResolvedValue(caseRow);
    api.getContainer.mockResolvedValueOnce({ ...caseRow, children: [], labels: [], events: [], scans: [] })
      .mockResolvedValue({ ...caseRow, childCount: 6, children: shipper.children, labels: [], events: [], scans: [] });
    api.packCodes.mockResolvedValue({ packed: ['a', 'b'], alreadyPacked: [], container: shipper });
    api.getClosurePreview.mockResolvedValue({ closureType: 'FULL', childCount: 6, standardCount: 6, needsSignature: false });
    api.newContainerKey.mockReturnValue('k-full');
    api.closeContainer.mockResolvedValue({ container: { ...caseRow, closureType: 'FULL' }, printJob: { id: 'j3', jobNumber: 'WO-OQ-001-C001', elementString: '(01)…', dispatched: true } });
    renderAt('/production/work-orders/wo-1', '/production/work-orders/:id', <ProductionWorkOrderDetailPage />);

    await screen.findByRole('option', { name: 'CASE · SGTIN (3 free)' });
    await userEvent.selectOptions(screen.getByLabelText('Container type'), 'CASE:SGTIN');
    await userEvent.click(screen.getByRole('button', { name: 'Start container' }));
    await userEvent.type(await screen.findByLabelText('Scanned codes'), '(01)00369991001015(21)S1{enter}(01)00369991001015(21)S2');
    await userEvent.click(screen.getByRole('button', { name: 'Pack' }));
    await waitFor(() => expect(api.packCodes).toHaveBeenCalledWith('c-2', ['(01)00369991001015(21)S1', '(01)00369991001015(21)S2']));

    await screen.findByText(/Closing now gives FULL 6 of 6\./);
    await screen.findAllByRole('option', { name: 'ZPL-1' });
    await userEvent.selectOptions(screen.getByLabelText('Label printer'), 'prn-1');
    await userEvent.click(screen.getByRole('button', { name: 'Close and print label' }));
    await waitFor(() => expect(api.closeContainer).toHaveBeenCalledWith('c-2', 'prn-1', 'k-full', null));
    expect(screen.queryByRole('button', { name: /Reopen/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Signed by')).not.toBeInTheDocument();
  });

  it('QA destroys the rejected labels of an ended job with one signature (Approved only)', async () => {
    auth.role = 'QA'; auth.name = 'oq.qa1';
    api.getWorkOrderV2.mockResolvedValue(running());
    api.listPrintJobs.mockResolvedValue([{ id: 'j1', jobNumber: 'WO-OQ-001-U001', labelLevel: 'UNIT', target: 'PRINTER', quantityRequested: 72, status: 'COMPLETED', createdAt: '2026-11-25T00:00:00Z', labelStatus: { COMMISSIONED: 68, REJECTED: 4 } }]);
    api.destroyRejectedLabels.mockResolvedValue({ id: 'j1', jobNumber: 'WO-OQ-001-U001', status: 'COMPLETED', destroyed: 4 });
    renderAt('/production/work-orders/wo-1', '/production/work-orders/:id', <ProductionWorkOrderDetailPage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Destroy rejected…' }));
    const meaning = screen.getByLabelText('Meaning') as HTMLSelectElement;
    expect(Array.from(meaning.options).map((o) => o.value)).toEqual(['Approved']);
    expect((screen.getByLabelText('Signed by') as HTMLInputElement).value).toBe('oq.qa1');
    await userEvent.type(screen.getByLabelText('Your password'), 'pw');
    await userEvent.type(screen.getByLabelText('Reason'), 'Rejected labels destroyed at line clearance');
    await userEvent.click(screen.getByRole('button', { name: 'Sign' }));
    await waitFor(() => expect(api.destroyRejectedLabels).toHaveBeenCalledWith('j1', expect.objectContaining({ user: 'oq.qa1', meaning: 'Approved' })));
  });
});

describe('Line clearance (AG-D2)', () => {
  it('a supervisor returns the unused container serials to the pool with a reason code; an operator is not offered it', async () => {
    auth.role = 'ProductionSupervisor'; auth.name = 'oq.super';
    api.getWorkOrderV2.mockResolvedValue(wo('IN_PROGRESS', []));
    api.listContainers.mockResolvedValue({ containers: [], free: [{ level: 'CASE', identifierType: 'SGTIN', count: 2 }, { level: 'PALLET', identifierType: 'SSCC', count: 1 }] });
    api.releaseUnusedContainers.mockResolvedValue({ released: 3, codes: [] });
    const { unmount } = renderAt('/production/work-orders/wo-1', '/production/work-orders/:id', <ProductionWorkOrderDetailPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Return unused serials/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/never-printed serial numbers of this order to the pool \(3 containers\)/)).toBeInTheDocument();
    await userEvent.selectOptions(within(dialog).getByLabelText('Reason code'), 'LINE_CLEARANCE');
    await userEvent.type(within(dialog).getByLabelText('Comment'), 'End of packaging');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(api.releaseUnusedContainers).toHaveBeenCalledWith('wo-1', 'LINE_CLEARANCE', 'End of packaging'));
    unmount();

    auth.role = 'Operator'; auth.name = 'oq.op1';
    renderAt('/production/work-orders/wo-1', '/production/work-orders/:id', <ProductionWorkOrderDetailPage />);
    await screen.findByRole('option', { name: 'CASE · SGTIN (2 free)' });
    expect(screen.queryByRole('button', { name: /Return unused serials/ })).not.toBeInTheDocument();
  });
});
