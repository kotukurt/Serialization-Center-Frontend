/** Dashboard v2: one read-only, tenant-scoped overview computed by the backend (data model v2). */
import { apiClient } from './apiClient';

export interface DashboardWorkOrder {
  id: string; orderNumber: string; status: string; targetQuantity: number; productName: string; lotNumber: string; lineCode: string | null;
  reserved: number; printing: number; commissioned: number; rejected: number; containersClosed: number;
}
export interface DashboardPool {
  id: string; identifierType: string; level: string; gtin: string | null; isActive: boolean; source: string; productName: string | null;
  available: number; reserved: number; total: number;
}
export interface DashboardShipment {
  id: string; shipmentNumber: string; shipmentType: string; status: string; createdAt: string; shippedAt: string | null; partnerName: string; l4Status: string | null;
}
export interface DashboardOverview {
  generatedAt: string;
  workOrders: { byStatus: Record<string, number>; active: DashboardWorkOrder[] };
  pools: DashboardPool[];
  shipments: { byStatus: Record<string, number>; recent: DashboardShipment[] };
  l4: { accepted: number; failed: number; rejected: number; pending: number };
  qaQueue: Array<{ id: string; orderNumber: string; closedAt: string; lastReviewBalanced: boolean | null }>;
  returns: { open: number; itemsOpen: number };
  investigations: { open: number; illegitimate: number; holds: number };
  activity: Array<{ action: string; at: string; username: string | null; signed: boolean }>;
}

export const getDashboardOverview = async (): Promise<DashboardOverview> => (await apiClient.get('/dashboard/overview')).data;
