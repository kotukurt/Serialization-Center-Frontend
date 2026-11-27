/**
 * Shipping on data model v2 (service port step 5): shipments, TI/TS record + PDF summary,
 * EPCIS 1.2 XML sent synchronously to the MAH's L4. The backend and database decide what is
 * allowed; these helpers only move data.
 */
import { apiClient } from './apiClient';
import type { ESignPayload } from '../shared/esign/useESignModal';
import { esignHeaders } from '../shared/esign/useESignModal';

export type ShipmentStatus = 'PICKING' | 'PACKED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
export type ShipmentType = 'SALE' | 'TRANSFER_ON_BEHALF_OF_OWNER';

export interface ShipmentRow {
  id: string; shipmentNumber: string; shipmentType: ShipmentType; status: ShipmentStatus;
  createdAt: string; shippedAt?: string | null; partnerName: string; shipToName: string; containers: number;
}
export interface ShipmentDetail extends ShipmentRow {
  tradingPartnerId: string; shipFromName: string; shipToGln?: string; shipFromGln?: string; ownerName?: string | null;
  l4ConfigId: string; l4SystemId?: string; l4PartnerName?: string; carrier?: string | null; customerPoNumber?: string | null; invoiceNumber?: string | null;
  createdByName?: string; shippedByName?: string | null; cancelledByName?: string | null; cancelReason?: string | null; packedAt?: string | null;
  contents: Array<{ id: string; code: string; level: string; status: string; units: number; closureType?: string | null; addedAt: string; addedByName: string }>;
  unitSummary: Record<string, number>;
  tiDocuments: Array<{ id: string; status: string; transactionDate: string; documentHash: string; products: Array<{ gtin: string; ndc?: string; name?: string; lot: string; expiry?: string; quantity: number }>; attestedByName: string; meaning: string; signedAt: string }>;
  epcisDocument: { id: string; instanceId: string; documentHash: string; eventCount: number; createdAt: string } | null;
  transmissions: Array<{ id: string; status: string; attempts: number; lastError?: string | null; ackPayload?: Record<string, unknown> | null; createdAt: string; sentAt?: string | null; acknowledgedAt?: string | null; payloadHash: string; l4SystemId?: string }>;
}
export interface ShippingOptions {
  partners: Array<{ id: string; name: string; partnerType: string; designatedByCompanyId?: string | null; shipTo: Array<{ id: string; name: string; gln?: string; countryCode?: string }> }>;
  locations: Array<{ id: string; name: string; gln?: string; locationType: string; companyName: string }>;
  companies: Array<{ id: string; name: string }>;
  l4Configs: Array<{ id: string; l4SystemId: string; partnerName: string; configVersion: number }>;
}
export interface ShipmentCreate {
  shipmentNumber?: string; shipmentType: ShipmentType; ownerCompanyId?: string; tradingPartnerId: string; shipToLocationId: string;
  shipFromLocationId: string; l4ConfigId: string; carrier?: string; customerPoNumber?: string; invoiceNumber?: string;
}

export const getShippingOptions = async (): Promise<ShippingOptions> => (await apiClient.get('/shipping/options')).data;
export const listShipments = async (status?: string): Promise<ShipmentRow[]> => (await apiClient.get('/shipping/shipments', { params: status ? { status } : {} })).data;
export const getShipment = async (id: string): Promise<ShipmentDetail> => (await apiClient.get(`/shipping/shipments/${id}`)).data;
export const createShipment = async (p: ShipmentCreate): Promise<ShipmentDetail> => (await apiClient.post('/shipping/shipments', p)).data;
export const pickContainers = async (id: string, codes: string[]): Promise<{ added: string[]; shipment: ShipmentDetail }> =>
  (await apiClient.post(`/shipping/shipments/${id}/contents`, { codes })).data;
export const packShipment = async (id: string): Promise<ShipmentDetail> => (await apiClient.post(`/shipping/shipments/${id}/pack`, {})).data;
export const backToPicking = async (id: string): Promise<ShipmentDetail> => (await apiClient.post(`/shipping/shipments/${id}/back-to-picking`, {})).data;
export const cancelShipment = async (id: string, reasonCode: string, comment: string): Promise<ShipmentDetail> =>
  (await apiClient.post(`/shipping/shipments/${id}/cancel`, { reasonCode, ...(comment ? { comment } : {}) })).data;
/** TS attestation: the signature (meaning Attested) is the signed-in user's. */
export const issueTiTs = async (id: string, sig: ESignPayload): Promise<ShipmentDetail> =>
  (await apiClient.post(`/shipping/shipments/${id}/ti-ts`, {}, { headers: esignHeaders(sig) })).data;
/** Synchronous EPCIS exchange with the L4; may take a while. */
export const shipShipment = async (id: string): Promise<ShipmentDetail> => (await apiClient.post(`/shipping/shipments/${id}/ship`, {}, { timeout: 60000 })).data;

async function download(url: string, fallbackName: string) {
  const res = await apiClient.get(url, { responseType: 'blob' });
  const name = /filename="([^"]+)"/.exec(String(res.headers?.['content-disposition'] || ''))?.[1] || fallbackName;
  const href = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
export const downloadTiPdf = (id: string, docId: string) => download(`/shipping/shipments/${id}/ti-ts/${docId}/pdf`, 'TI-TS.pdf');
export const downloadEpcis = (id: string) => download(`/shipping/shipments/${id}/epcis`, 'epcis.xml');
