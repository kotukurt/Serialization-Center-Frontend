import { z } from 'zod';

const digitsOnly = (value: string) => value.replace(/\D/g, '');

export function gtinCheckDigit(body13: string): number {
  const digits = digitsOnly(body13).split('').map((d) => parseInt(d, 10));
  if (digits.length !== 13) throw new Error('GTIN body must be 13 digits');
  let sum = 0;
  for (let i = digits.length - 1, alt = true; i >= 0; i--, alt = !alt) {
    const d = digits[i];
    sum += alt ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10;
}

export function validateGtin14(raw: string) {
  const numeric = digitsOnly(raw);
  if (numeric.length !== 14) return { valid: false, reason: 'GTIN must be 14 digits (including check digit)' };
  const body = numeric.slice(0, 13);
  const expected = gtinCheckDigit(body);
  const provided = Number(numeric[13]);
  if (Number.isNaN(provided) || provided !== expected) {
    return { valid: false, reason: 'GTIN check digit mismatch', expectedCheckDigit: expected };
  }
  return { valid: true, normalized: numeric } as const;
}

export function ssccCheckDigit(body17: string): number {
  const digits = digitsOnly(body17).split('').map((d) => parseInt(d, 10));
  if (digits.length !== 17) throw new Error('SSCC body must be 17 digits');
  let sum = 0;
  for (let i = digits.length - 1, alt = true; i >= 0; i--, alt = !alt) {
    const d = digits[i];
    sum += alt ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10;
}

export function validateSscc(raw: string) {
  const numeric = digitsOnly(raw);
  if (numeric.length !== 18) return { valid: false, reason: 'SSCC must be 18 digits' };
  const body = numeric.slice(0, 17);
  const expected = ssccCheckDigit(body);
  const provided = Number(numeric[17]);
  if (Number.isNaN(provided) || provided !== expected) {
    return { valid: false, reason: 'SSCC check digit mismatch' };
  }
  return { valid: true, normalized: numeric } as const;
}

export function parseSgtin(raw: string) {
  const trimmed = raw.trim();
  const ai01 = trimmed.match(/\(01\)\s*(\d{14})/);
  const ai21 = trimmed.match(/\(21\)\s*([^\s()]+)/);
  const ai10 = trimmed.match(/\(10\)\s*([^\s()]+)/);
  const ai17 = trimmed.match(/\(17\)\s*(\d{6})/);
  if (ai01 && ai21) {
    const gtin = ai01[1];
    const serial = ai21[1];
    const lot = ai10?.[1];
    const expiry = ai17?.[1];
    const gtinCheck = validateGtin14(gtin);
    if (!gtinCheck.valid) {
      return { valid: false, reason: gtinCheck.reason } as const;
    }
    if (!lot || !expiry) {
      return { valid: false, reason: 'SGTIN requires AI(10) lot and AI(17) expiry' } as const;
    }
    return {
      valid: true,
      gtin,
      serial,
      lot,
      expiryYYMMDD: expiry,
      normalized: `(01)${gtin}(21)${serial}(10)${lot}(17)${expiry}`,
    } as const;
  }
  const compact = trimmed.replace(/\s+/g, '');
  const compactMatch = compact.match(
    /^01(\d{14})21([^\s]+?)(?:10([^\s]+)17(\d{6})|17(\d{6})10([^\s]+))$/,
  );
  if (compactMatch) {
    const gtin = compactMatch[1];
    const serial = compactMatch[2];
    const lot = compactMatch[3] || compactMatch[6];
    const expiry = compactMatch[4] || compactMatch[5];
    const gtinCheck = validateGtin14(gtin);
    if (!gtinCheck.valid) {
      return { valid: false, reason: gtinCheck.reason } as const;
    }
    if (!lot || !expiry) {
      return { valid: false, reason: 'SGTIN requires AI(10) lot and AI(17) expiry' } as const;
    }
    return {
      valid: true,
      gtin,
      serial,
      lot,
      expiryYYMMDD: expiry,
      normalized: `(01)${gtin}(21)${serial}(10)${lot}(17)${expiry}`,
    } as const;
  }
  return { valid: false, reason: 'SGTIN requires AI(01), AI(21), AI(10), and AI(17)' } as const;
}

export type ParsedScan = { codeType: 'SSCC' | 'SGTIN' | 'UNKNOWN'; value: string; normalized: string; error?: string };

export function parseScanLine(raw: string): ParsedScan {
  const trimmed = raw.trim();
  if (!trimmed) return { codeType: 'UNKNOWN', value: '', normalized: '', error: 'Empty line' };
  const sscc = validateSscc(trimmed);
  if (sscc.valid) return { codeType: 'SSCC', value: sscc.normalized!, normalized: sscc.normalized! };
  const sgtin = parseSgtin(trimmed);
  const looksLikeSgtin = /(01).*(21)/.test(trimmed) || trimmed.startsWith('01');
  if (sgtin.valid) return { codeType: 'SGTIN', value: sgtin.normalized!, normalized: sgtin.normalized! };
  if (looksLikeSgtin) return { codeType: 'UNKNOWN', value: trimmed, normalized: trimmed, error: sgtin.reason };
  return { codeType: 'UNKNOWN', value: trimmed, normalized: trimmed };
}

export const VerifyInputSchema = z.object({
  stationId: z.string().min(1, 'Station required'),
  codes: z.array(z.object({ value: z.string().min(1), codeType: z.enum(['SSCC', 'SGTIN', 'UNKNOWN']) })).min(1, 'At least one code required'),
});
