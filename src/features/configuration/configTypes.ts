export type DeviceType = 'PRINTER' | 'L2' | 'DOWNLOAD';

export type DeviceStatus = 'ACTIVE' | 'INACTIVE' | 'DEGRADED';

export type PrinterDevice = {
  id: string;
  name: string;
  locationLine: string;
  type: DeviceType;
  connectionConfig: Record<string, string>;
  status?: DeviceStatus;
  createdAt: string;
  updatedAt: string;
};

export type PackagingLine = {
  id: string;
  lineCode: string;
  lineName: string;
  siteId: string;
  siteName?: string | null;
  // Packaging-site location (GLN) of the line; work orders on the line run at this site.
  locationId?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PayloadType = 'CSV' | 'JSON' | 'RAW_ZPL';

export type PackagingLevel = 'UNIT' | 'BUNDLE' | 'CASE' | 'PALLET' | 'PARTIAL_CASE';

export type TemplateFormat = 'ZPL' | 'NICELABEL' | 'BARTENDER';

export type MappingField = 'GTIN' | 'Serial' | 'Lot' | 'Expiry' | 'SSCC' | 'GS1';

export type LabelMapping = {
  id: string;
  companyId: string;
  templateId: string;
  templateFormat: TemplateFormat;
  templateBody?: string | null;
  packagingLevel: PackagingLevel;
  outputPayloadType: PayloadType;
  fieldPreview: MappingField[];
  tenant: string;
  productId?: string;
  lineId?: string;
  printerId?: string;
  createdAt: string;
  updatedAt: string;
};
