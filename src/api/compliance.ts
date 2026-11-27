/** Returns, VRS, holds and investigations on data model v2 (service port step 7). */
import { apiClient } from './apiClient';
import type { ESignPayload } from '../shared/esign/useESignModal';
import { esignHeaders } from '../shared/esign/useESignModal';

export interface ReturnRow { id: string; returnNumber: string; status: string; reasonCode: string; createdAt: string; closedAt?: string | null; shipmentNumber: string; partnerName: string; items: number; pending: number }
export interface ReturnItem {
  id: string; code: string; scannedCode: string; disposition: string; dispositionAt?: string | null; dispositionByName?: string | null;
  identifierId: string; identifierType: string; level: string; status: string; verificationStatus: string; children: number;
  vrs?: { verified: boolean; reason: string; at: string } | null; lastScan?: string | null; investigationId?: string | null;
}
export interface ReturnView extends Omit<ReturnRow, 'items' | 'pending'> {
  shipmentId: string; receivedAtName: string; createdByName: string; closedByName?: string | null; notes?: string | null; items: ReturnItem[];
}
export interface ReturnOptions {
  shipments: Array<{ id: string; shipmentNumber: string; shipmentType: string; shippedAt: string; partnerName: string }>;
  locations: Array<{ id: string; name: string }>;
  decommissionReasons: Array<{ market: string; code: string; requiresEsignature: boolean }>;
}
export interface InvestigationRow { id: string; caseNumber: string; classification: string; status: string; triggerSource: string; summary: string; openedAt: string; determinedAt?: string | null; closedAt?: string | null; openedByName: string; activeHolds: number }
export interface InvestigationView extends InvestigationRow {
  determinationReason?: string | null; determinedByName?: string | null; closedByName?: string | null;
  fdaForm3911Ref?: string | null; fdaNotifiedAt?: string | null; partnersNotifiedAt?: string | null;
  fdaNotifiedWithin24h: boolean | null; partnersNotifiedWithin24h: boolean | null;
  holds: Array<{ id: string; code: string; level: string; status: string; reason: string; placedAt: string; placedByName: string; releasedAt?: string | null; releasedByName?: string | null }>;
  verifications: Array<{ id: string; gtin: string; serialNumber: string; lotNumber: string; expiryDate: string; verified: boolean | null; responseDetail?: { reason?: string } | null; receivedAt: string; scannedData?: string | null }>;
}

const sigOpts = (sig?: ESignPayload | null) => (sig ? { headers: esignHeaders(sig) } : undefined);

export const getReturnOptions = async (): Promise<ReturnOptions> => (await apiClient.get('/returns/options')).data;
export const listReturns = async (): Promise<ReturnRow[]> => (await apiClient.get('/returns')).data;
export const getReturn = async (id: string): Promise<ReturnView> => (await apiClient.get(`/returns/${id}`)).data;
export const createReturn = async (p: { shipmentId: string; reasonCode: string; receivedLocationId: string; notes?: string }): Promise<ReturnView> => (await apiClient.post('/returns', p)).data;
export const receiveReturnItem = async (id: string, code: string): Promise<ReturnView> => (await apiClient.post(`/returns/${id}/items`, { code })).data;
export const verifyReturnItem = async (id: string, itemId: string, data: string, grade: string): Promise<ReturnView> =>
  (await apiClient.post(`/returns/${id}/items/${itemId}/verify`, { data, grade }, { timeout: 30000 })).data;
export const reinstateReturnItem = async (id: string, itemId: string, sig: ESignPayload): Promise<ReturnView> => (await apiClient.post(`/returns/${id}/items/${itemId}/reinstate`, {}, sigOpts(sig))).data;
export const decommissionReturnItem = async (id: string, itemId: string, reasonCode: string, sig?: ESignPayload | null): Promise<ReturnView> =>
  (await apiClient.post(`/returns/${id}/items/${itemId}/decommission`, { reasonCode }, sigOpts(sig))).data;
export const closeReturn = async (id: string): Promise<ReturnView> => (await apiClient.post(`/returns/${id}/close`, {})).data;

export const listInvestigations = async (): Promise<InvestigationRow[]> => (await apiClient.get('/investigations')).data;
export const getInvestigation = async (id: string): Promise<InvestigationView> => (await apiClient.get(`/investigations/${id}`)).data;
export const openInvestigation = async (p: { summary: string; triggerSource: string; codes?: string[] }): Promise<InvestigationView> => (await apiClient.post('/investigations', p)).data;
export const addHolds = async (id: string, codes: string[], reason: string): Promise<InvestigationView> => (await apiClient.post(`/investigations/${id}/holds`, { codes, reason })).data;
export const determineInvestigation = async (id: string, classification: 'CLEARED' | 'ILLEGITIMATE', reason: string, sig: ESignPayload): Promise<InvestigationView> =>
  (await apiClient.post(`/investigations/${id}/determine`, { classification, reason }, sigOpts(sig))).data;
export const recordNotifications = async (id: string, p: { fdaForm3911Ref?: string; fdaNotifiedAt?: string; partnersNotifiedAt?: string }): Promise<InvestigationView> =>
  (await apiClient.post(`/investigations/${id}/notifications`, p)).data;
export const releaseHolds = async (id: string, sig: ESignPayload): Promise<InvestigationView> => (await apiClient.post(`/investigations/${id}/release-holds`, {}, sigOpts(sig))).data;
export const decommissionHeld = async (id: string, sig: ESignPayload): Promise<InvestigationView> =>
  (await apiClient.post(`/investigations/${id}/decommission-held`, { reasonCode: 'ILLEGITIMATE' }, sigOpts(sig))).data;
export const closeInvestigation = async (id: string, sig: ESignPayload): Promise<InvestigationView> => (await apiClient.post(`/investigations/${id}/close`, {}, sigOpts(sig))).data;
