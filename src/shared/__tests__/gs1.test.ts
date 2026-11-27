import { describe, it, expect } from 'vitest';
import { parseSgtin, parseScanLine, validateGtin14 } from '../gs1';

describe('gs1 parsing', () => {
  it('parses SGTIN with AI(01)(21)(10)(17)', () => {
    const input = '(01)08681111111117(21)00330123456789(10)LOT123(17)270101';
    const result = parseSgtin(input);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.gtin).toBe('08681111111117');
      expect(result.serial).toBe('00330123456789');
      expect(result.lot).toBe('LOT123');
      expect(result.expiryYYMMDD).toBe('270101');
      expect(result.normalized).toBe(input);
    }
  });

  it('parses compact SGTIN with lot then expiry', () => {
    const input = '0108681111111117210033012345678910LOT12317270101';
    const result = parseSgtin(input);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.gtin).toBe('08681111111117');
      expect(result.serial).toBe('00330123456789');
      expect(result.lot).toBe('LOT123');
      expect(result.expiryYYMMDD).toBe('270101');
    }
  });

  it('rejects GTIN check digit mismatch', () => {
    const result = validateGtin14('08681111111112');
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('GTIN check digit mismatch');
    }
  });

  it('flags SGTIN missing lot/expiry in parseScanLine', () => {
    const parsed = parseScanLine('(01)08681111111117(21)00330123456789');
    expect(parsed.codeType).toBe('UNKNOWN');
    expect(parsed.error).toMatch(/AI\(10\) lot and AI\(17\) expiry/);
  });
});
