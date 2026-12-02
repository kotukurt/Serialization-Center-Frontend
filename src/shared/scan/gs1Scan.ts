import type { KeyboardEvent } from 'react';

/** GS1 group separator (ASCII 29), the FNC1 field separator inside GS1 DataMatrix / GS1-128 data. */
export const GS = '\u001d';

type ScanField = HTMLInputElement | HTMLTextAreaElement;

/**
 * Keyboard-wedge scanners (e.g. Honeywell Xenon with Control + ASCII mode in Windows mode) send the
 * GS separator as Ctrl+]. Browsers never type that key combination into a field, so the separator
 * would be lost and a variable-length field such as the lot (10) would run into the serial (21).
 * This handler writes the GS character at the cursor instead. Ctrl+Alt (AltGr) is left alone: on a
 * Turkish Q keyboard a literal "]" is typed with AltGr. The backend parses GS-separated raw scans.
 *
 * The GS is written into the field synchronously, with the cursor after it, and announced as an
 * ordinary input event. A scanner types faster than React re-renders: moving the cursor later (on
 * the next frame) let the following characters land in the wrong place, so nothing here is deferred.
 */
const FIXED_AI: Record<string, number> = { '00': 18, '01': 14, '02': 14, '11': 6, '12': 6, '13': 6, '15': 6, '16': 6, '17': 6, '20': 2 };
const VARIABLE_AI = new Set(['10', '21', '22', '37', '30', '240', '241', '250', '251', '400', '401', '402', '403', '410', '411', '412', '413', '414', '415', '416', '420', '421', '710', '711', '712', '713', '714']);

/** The AIs of one scanned line (raw with GS / symbology prefix, or HRI "(01)…"); null when it does not parse. */
export function scannedAIs(line: string): string[] | null {
  let s = line.trim().replace(/^\](d2|C1|Q3|e0)/, '');
  if (!s) return null;
  if (s.startsWith('(')) {
    const ais = [...s.matchAll(/\((\d{2,4})\)/g)].map((m) => m[1]);
    return ais.length ? ais : null;
  }
  const ais: string[] = [];
  while (s.length) {
    const two = s.slice(0, 2);
    if (FIXED_AI[two]) { ais.push(two); s = s.slice(2 + FIXED_AI[two]); }
    else {
      const ai = [s.slice(0, 2), s.slice(0, 3), s.slice(0, 4)].find((a) => VARIABLE_AI.has(a));
      if (!ai) return null;
      ais.push(ai);
      const end = s.indexOf(GS, ai.length);
      s = end < 0 ? '' : s.slice(end);
    }
    if (s.startsWith(GS)) s = s.slice(1);
  }
  return ais.length ? ais : null;
}

/**
 * Splits a packing scan into the lines that identify an item (SSCC (00), or GTIN (01) + serial (21))
 * and the lines that only carry attributes. A case label printed as two GS1-128 symbols has one with
 * (17)(10) only; a scanner easily reads it by accident. Those lines are skipped with a notice; lines
 * that do not parse are sent unchanged so the backend gives its own answer.
 */
export function splitPackScans(text: string): { codes: string[]; skipped: string[] } {
  const codes: string[] = []; const skipped: string[] = [];
  for (const line of text.split(/[\r\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const ais = scannedAIs(line);
    if (ais && !ais.includes('00') && !(ais.includes('01') && ais.includes('21'))) skipped.push(line);
    else codes.push(line);
  }
  return { codes, skipped };
}

export function gs1ScanKeyDown(setValue: (value: string) => void) {
  return (e: KeyboardEvent<ScanField>) => {
    if (!e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key !== ']' && e.code !== 'BracketRight') return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    if (typeof el.setRangeText === 'function') {
      el.setRangeText(GS, start, end, 'end');
      // React's onChange reads the field's value from this event; the state follows the DOM.
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      setValue(el.value.slice(0, start) + GS + el.value.slice(end));
    }
  };
}
