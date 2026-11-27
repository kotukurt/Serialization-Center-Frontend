/** QA release on data model v2 (service port step 6): reconciliation review and release as two signed steps. */
import { apiClient } from './apiClient';
import type { ESignPayload } from '../shared/esign/useESignModal';
import { esignHeaders } from '../shared/esign/useESignModal';

export interface ReconciliationSnapshot {
  orderNumber: string;
  targetQuantity: number;
  serials: Record<string, Record<string, number>>;
  unitLabels: { issued: number; in_supply_chain: number; rejected: number; destroyed: number; decommissioned: number; open: number };
  containers: { closed: number; open: number; unverified: number };
  reservedUnused: number;
  printJobsOpen: number;
  blocking: string[];
  balanced: boolean;
}
export interface ReconciliationView {
  workOrder: { id: string; orderNumber: string; status: string; closedAt?: string | null; closedByName?: string | null; qaReleasedAt?: string | null; releasedByName?: string | null };
  live: ReconciliationSnapshot;
  liveHash: string;
  runs: Array<{ id: string; snapshot: ReconciliationSnapshot; snapshotHash: string; createdAt: string; reviewedByName: string; meaning: string; signatureReason: string; signedAt: string }>;
  reviewCurrent: boolean;
  canReview: boolean;
  canRelease: boolean;
  canRevoke: boolean;
}
export interface ReleaseQueueRow {
  id: string; orderNumber: string; status: string; targetQuantity: number; closedAt?: string | null; qaReleasedAt?: string | null;
  productName: string; lotNumber: string; closedByName?: string | null; releasedByName?: string | null; lastReviewAt?: string | null; lastReviewBalanced?: boolean | null;
}

export const listReleaseQueue = async (status?: string): Promise<ReleaseQueueRow[]> => (await apiClient.get('/quality/work-orders', { params: status ? { status } : {} })).data;
export const getReconciliation = async (id: string): Promise<ReconciliationView> => (await apiClient.get(`/quality/work-orders/${id}/reconciliation`)).data;
export const reviewReconciliation = async (id: string, sig: ESignPayload): Promise<ReconciliationView> =>
  (await apiClient.post(`/quality/work-orders/${id}/reconciliation`, {}, { headers: esignHeaders(sig) })).data;
export const qaRelease = async (id: string, sig: ESignPayload): Promise<ReconciliationView> =>
  (await apiClient.post(`/quality/work-orders/${id}/release`, {}, { headers: esignHeaders(sig) })).data;
export const revokeRelease = async (id: string, reasonCode: string, sig: ESignPayload): Promise<ReconciliationView> =>
  (await apiClient.post(`/quality/work-orders/${id}/revoke-release`, { reasonCode, comment: sig.reason }, { headers: esignHeaders(sig) })).data;
export async function downloadReconciliationPdf(id: string, runId: string) {
  const res = await apiClient.get(`/quality/work-orders/${id}/reconciliation/${runId}/pdf`, { responseType: 'blob' });
  const name = /filename="([^"]+)"/.exec(String(res.headers?.['content-disposition'] || ''))?.[1] || 'Reconciliation.pdf';
  const href = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
