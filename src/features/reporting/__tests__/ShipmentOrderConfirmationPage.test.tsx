import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../../../api/msw/server';
import { resetMswData } from '../../../api/msw/handlers';
import { ShipmentOrderConfirmationPage } from '../ShipmentOrderConfirmationPage';

function renderPage(initialEntry = '/reporting/shipment-order-confirmation') {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ShipmentOrderConfirmationPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  resetMswData();
});
afterAll(() => server.close());

describe('ShipmentOrderConfirmationPage', () => {
  it('focuses the requested shipment order from query params and exposes shipment detail link', async () => {
    server.use(
      http.get('/api/operations/shipments/orders', () => HttpResponse.json([
        {
          id: 'SHO-closed-1',
          shipmentOrderNo: 'SHO-20260318-0099',
          destinationId: 'TP-1',
          destination: { id: 'TP-1', name: 'Dest Partner 1', gln: '8681111111111', type: 'MAH' },
          readPointGln: '8680000000001',
          invoiceNumber: 'INV-9001',
          shipToBusinessGln: '8681111111111',
          shipToDestinationGln: '8681111111111',
          customerCorporateGln: '8680000000001',
          customerShipFromGln: '8680000000001',
          planningMode: 'FULL_SHIPMENT',
          status: 'CLOSED',
          totalRequestedQuantity: 120,
          totalFulfilledQuantity: 120,
          createdById: 'qa-1',
          reportingShipmentId: 'SHP-9001',
          closedAt: '2026-03-15T08:45:00.000Z',
          createdAt: '2026-03-15T07:45:00.000Z',
          updatedAt: '2026-03-15T08:45:00.000Z',
          lineCount: 1,
          lines: [
            {
              id: 'SHO-closed-1-L1',
              sourceWorkOrderId: 'WO-1',
              productId: 'P-1',
              productName: 'Antidol 500mg Film Tablet (OQ)',
              productCode: 'MAT-001',
              gtin: '08681111111117',
              poNumber: 'PO-1001',
              batchNumber: 'BATCH-001',
              itemUom: 'BOX',
              targetQuantity: 120,
              requestedQuantity: 120,
              fulfilledQuantity: 120,
              remainingQuantity: 0,
              lineStatus: 'FULFILLED',
            },
          ],
          summary: {
            poNumbers: ['PO-1001'],
            batches: ['BATCH-001'],
            productNames: ['Antidol 500mg Film Tablet (OQ)'],
            remainingQuantity: 0,
            destinationName: 'Dest Partner 1',
          },
        },
      ]))
    );

    renderPage('/reporting/shipment-order-confirmation?shipmentOrderNo=SHO-20260318-0099&reportingShipmentId=SHP-9001');

    expect(await screen.findByText('Focused Shipment Confirmation')).toBeInTheDocument();
    expect(screen.getByText('Shipment Order: SHO-20260318-0099')).toBeInTheDocument();
    expect(screen.getByText('Reporting Shipment: SHP-9001')).toBeInTheDocument();
    expect(screen.getByDisplayValue('SHO-20260318-0099')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open shipment detail' })).toHaveAttribute('href', '/shipments/SHP-9001');
  });
});