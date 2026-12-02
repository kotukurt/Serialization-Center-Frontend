import { describe, expect, it } from 'vitest';
import { GS, scannedAIs, splitPackScans } from '../gs1Scan';

describe('packing scans: item codes vs attribute-only lines', () => {
  it('skips the (17)(10) symbol of a case label and keeps its (01)(21) symbol (lines read by a Xenon)', () => {
    const r = splitPackScans('1728113010BF26K01\n011036998100201221333495411192');
    expect(r.skipped).toEqual(['1728113010BF26K01']);
    expect(r.codes).toEqual(['011036998100201221333495411192']);
  });

  it('keeps SSCC, HRI and raw unit codes with a GS separator', () => {
    const unit = `01003699810020151728113010BF26K01${GS}21824956675886`;
    const r = splitPackScans(`(00)003699810055701185\n(01)10369981002012(21)355025762789\n${unit}\n]d2${unit}`);
    expect(r.skipped).toEqual([]);
    expect(r.codes).toHaveLength(4);
  });

  it('sends lines it cannot parse, so the backend gives its own answer', () => {
    expect(scannedAIs('hello')).toBeNull();
    expect(splitPackScans('hello').codes).toEqual(['hello']);
  });

  it('reads the AIs of raw and HRI lines', () => {
    expect(scannedAIs('1728113010BF26K01')).toEqual(['17', '10']);
    expect(scannedAIs('(17)281130(10)BF26K01')).toEqual(['17', '10']);
    expect(scannedAIs(`010036998100201510BF26K01${GS}21ABC`)).toEqual(['01', '10', '21']);
  });
});
