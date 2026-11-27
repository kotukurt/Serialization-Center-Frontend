export type NdcValidationResult = {
  valid: boolean;
  reason?: string;
  normalized?: string;
};

export function validateNdc(value?: string | null): NdcValidationResult {
  const raw = String(value || '').trim();
  if (!raw) return { valid: true };
  const cleanInput = raw.replace(/[^0-9-]/g, '');
  const segments = cleanInput.split('-');
  if (segments.length !== 3) {
    return { valid: false, reason: 'Format must be hyphenated as labeler-product-package.' };
  }
  const [seg1, seg2, seg3] = segments;
  if (seg1.length === 4 && seg2.length === 4 && seg3.length === 2) {
    return { valid: true, normalized: `0${seg1}-${seg2}-${seg3}` };
  }
  if (seg1.length === 5 && seg2.length === 3 && seg3.length === 2) {
    return { valid: true, normalized: `${seg1}-0${seg2}-${seg3}` };
  }
  if (seg1.length === 5 && seg2.length === 4 && seg3.length === 1) {
    return { valid: true, normalized: `${seg1}-${seg2}-0${seg3}` };
  }
  if (seg1.length === 5 && seg2.length === 4 && seg3.length === 2) {
    return { valid: true, normalized: `${seg1}-${seg2}-${seg3}` };
  }
  return { valid: false, reason: 'Supported NDC layouts are 4-4-2, 5-3-2, 5-4-1, and 5-4-2.' };
}