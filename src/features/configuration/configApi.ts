import { apiClient } from '../../api/apiClient';
import { LabelMapping, PackagingLine, PrinterDevice } from './configTypes';

/*
 * Configuration of printers / line devices, packaging lines and label mappings. Backend only:
 * these records feed regulated label printing, so a failed call is reported to the user and never
 * replaced by browser-local data (the former local fallback store was removed 2026-11-27).
 */
const PRINTER_ENDPOINTS = ['/settings/printers-devices', '/config/printers'];
const MAPPING_ENDPOINTS = ['/settings/label-mappings', '/config/label-mappings'];
const PACKAGING_LINE_ENDPOINTS = ['/settings/packaging-lines'];
const COMPANY_ENDPOINTS = ['/admin/company'];

// One-time cleanup of the retired local fallback store (it never held authoritative data).
if (typeof window !== 'undefined') {
  try { ['zt_config_printers', 'zt_config_mappings', 'zt_config_packaging_lines'].forEach((k) => window.localStorage.removeItem(k)); } catch { /* storage unavailable */ }
}

type Source = 'backend';

async function tryGet<T>(candidates: string[]): Promise<T> {
  let lastError: any = null;
  for (const endpoint of candidates) {
    try {
      const res = await apiClient.get(endpoint);
      return res.data as T;
    } catch (error: any) {
      const status = Number(error?.response?.status || 0);
      if ([404, 405].includes(status)) {
        lastError = error;
        continue;
      }
      throw error;
    }
  }
  throw lastError || new Error('No endpoint');
}

function buildQuery(params?: Record<string, string | undefined>) {
  if (!params) return '';
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value) search.set(key, value);
  });
  const query = search.toString();
  return query ? `?${query}` : '';
}

async function tryPost<T>(candidates: string[], payload: unknown): Promise<T> {
  let lastError: any = null;
  for (const endpoint of candidates) {
    try {
      const res = await apiClient.post(endpoint, payload);
      return res.data as T;
    } catch (error: any) {
      const status = Number(error?.response?.status || 0);
      if ([404, 405].includes(status)) {
        lastError = error;
        continue;
      }
      throw error;
    }
  }
  throw lastError || new Error('No endpoint');
}

async function tryPatch<T>(candidates: string[], id: string, payload: unknown): Promise<T> {
  let lastError: any = null;
  for (const endpoint of candidates) {
    try {
      const res = await apiClient.patch(`${endpoint}/${id}`, payload);
      return res.data as T;
    } catch (error: any) {
      const status = Number(error?.response?.status || 0);
      if ([404, 405].includes(status)) {
        lastError = error;
        continue;
      }
      throw error;
    }
  }
  throw lastError || new Error('No endpoint');
}

async function tryDelete(candidates: string[], id: string): Promise<void> {
  let lastError: any = null;
  for (const endpoint of candidates) {
    try {
      await apiClient.delete(`${endpoint}/${id}`);
      return;
    } catch (error: any) {
      const status = Number(error?.response?.status || 0);
      if ([404, 405].includes(status)) {
        lastError = error;
        continue;
      }
      throw error;
    }
  }
  throw lastError || new Error('No endpoint');
}

export async function listPrintersDevices(): Promise<{ items: PrinterDevice[]; source: Source }> {
  const data = await tryGet<PrinterDevice[]>(PRINTER_ENDPOINTS);
  return { items: Array.isArray(data) ? data : [], source: 'backend' };
}

export async function createPrinterDevice(payload: Omit<PrinterDevice, 'id' | 'createdAt' | 'updatedAt'>): Promise<{ item: PrinterDevice; source: Source }> {
  return { item: await tryPost<PrinterDevice>(PRINTER_ENDPOINTS, payload), source: 'backend' };
}

export async function updatePrinterDevice(id: string, payload: Partial<PrinterDevice>): Promise<{ item: PrinterDevice; source: Source }> {
  return { item: await tryPatch<PrinterDevice>(PRINTER_ENDPOINTS, id, payload), source: 'backend' };
}

export async function deletePrinterDevice(id: string): Promise<{ source: Source }> {
  await tryDelete(PRINTER_ENDPOINTS, id);
  return { source: 'backend' };
}

export async function testPrinterDevice(id: string): Promise<{ ok: boolean; status?: number; message?: string }> {
  const endpoint = `${PRINTER_ENDPOINTS[0]}/${id}/test`;
  const res = await apiClient.post(endpoint, {});
  return res.data as { ok: boolean; status?: number; message?: string };
}

export async function listPackagingLinesConfig(options?: { includeInactive?: boolean }): Promise<{ items: PackagingLine[]; source: Source }> {
  const query = buildQuery({ includeInactive: options?.includeInactive ? 'true' : undefined });
  const data = await tryGet<PackagingLine[]>(PACKAGING_LINE_ENDPOINTS.map((endpoint) => `${endpoint}${query}`));
  return { items: Array.isArray(data) ? data : [], source: 'backend' };
}

export async function createPackagingLine(payload: Omit<PackagingLine, 'id' | 'createdAt' | 'updatedAt' | 'isActive'>): Promise<{ item: PackagingLine; source: Source }> {
  return { item: await tryPost<PackagingLine>(PACKAGING_LINE_ENDPOINTS, payload), source: 'backend' };
}

export async function updatePackagingLine(id: string, payload: Partial<PackagingLine>): Promise<{ item: PackagingLine; source: Source }> {
  return { item: await tryPatch<PackagingLine>(PACKAGING_LINE_ENDPOINTS, id, payload), source: 'backend' };
}

export async function deletePackagingLine(id: string): Promise<{ source: Source }> {
  await tryDelete(PACKAGING_LINE_ENDPOINTS, id);
  return { source: 'backend' };
}

export async function listLabelMappings(filters?: {
  companyId?: string;
  packagingLevel?: string;
  templateFormat?: string;
  lineId?: string;
  productId?: string;
  printerId?: string;
}): Promise<{ items: LabelMapping[]; source: Source }> {
  const query = buildQuery({
    companyId: filters?.companyId,
    packagingLevel: filters?.packagingLevel,
    templateFormat: filters?.templateFormat,
    lineId: filters?.lineId,
    productId: filters?.productId,
    printerId: filters?.printerId,
  });
  const data = await tryGet<LabelMapping[]>(MAPPING_ENDPOINTS.map((endpoint) => `${endpoint}${query}`));
  return { items: Array.isArray(data) ? data : [], source: 'backend' };
}

export async function listCompanies(): Promise<Array<{ id: string; companyName: string; companyCode: string; gln: string }>> {
  const res = await apiClient.get(COMPANY_ENDPOINTS[0]);
  return Array.isArray(res.data) ? res.data : [];
}

export async function createLabelMapping(payload: Omit<LabelMapping, 'id' | 'createdAt' | 'updatedAt'>): Promise<{ item: LabelMapping; source: Source }> {
  return { item: await tryPost<LabelMapping>(MAPPING_ENDPOINTS, payload), source: 'backend' };
}

export async function updateLabelMapping(id: string, payload: Partial<LabelMapping>): Promise<{ item: LabelMapping; source: Source }> {
  return { item: await tryPatch<LabelMapping>(MAPPING_ENDPOINTS, id, payload), source: 'backend' };
}

export async function deleteLabelMapping(id: string): Promise<{ source: Source }> {
  await tryDelete(MAPPING_ENDPOINTS, id);
  return { source: 'backend' };
}
