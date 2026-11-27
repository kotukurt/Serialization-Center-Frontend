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

vi.mock('../../features/masterData/ProductsPage', () => ({
  ProductsPage: () => <h1>Products Route OK</h1>,
}));

vi.mock('../../features/production/SerialPoolsPage', () => ({
  SerialPoolsPage: () => <h1>Serial Pools Route OK</h1>,
}));

vi.mock('../../features/shipping/ShipmentsPage', () => ({
  ShipmentsPage: () => <h1>Shipments Route OK</h1>,
}));

vi.mock('../../features/production/ProductionWorkOrdersPage', () => ({
  ProductionWorkOrdersPage: () => <h1>Work Orders Route OK</h1>,
}));

vi.mock('../../features/reporting/SerializationReportPage', () => ({
  SerializationReportPage: () => <h1>Serialization Order Confirmation Route OK</h1>,
}));

vi.mock('../../features/reporting/ShipmentOrderConfirmationPage', () => ({
  ShipmentOrderConfirmationPage: () => <h1>Shipment Order Confirmation Route OK</h1>,
}));

describe('Router smoke', () => {
  it('has Product route', async () => {
    render(
      <MemoryRouter initialEntries={['/products']}>
        <AppRouter />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Products Route OK' })).toBeInTheDocument();
  });

  it('old SN Management link goes to the v2 serial pools (v1 page retired)', async () => {
    render(
      <MemoryRouter initialEntries={['/sn-management']}>
        <AppRouter />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Serial Pools Route OK' })).toBeInTheDocument();
  });

  it.each(['/operations', '/rework'])('retired %s goes to the v2 work orders', async (path) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppRouter />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Work Orders Route OK' })).toBeInTheDocument();
  });

  it.each(['/warehouse/shipment-orders/planning', '/shipments'])('retired %s goes to the v2 shipments (port step 5)', async (path) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppRouter />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Shipments Route OK' })).toBeInTheDocument();
  });

  it('has Serialization Order Confirmation route', async () => {
    render(
      <MemoryRouter initialEntries={['/reporting/serialization-order-confirmation']}>
        <AppRouter />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Serialization Order Confirmation' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('deferred to the backlog');
  });

  it('has Shipment Order Confirmation route', async () => {
    render(
      <MemoryRouter initialEntries={['/reporting/shipment-order-confirmation']}>
        <AppRouter />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Shipment Order Confirmation' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shipments (EPCIS and TI/TS)' })).toHaveAttribute('href', '/shipping/shipments');
  });
});
