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
 */
export function gs1ScanKeyDown(setValue: (value: string) => void) {
  return (e: KeyboardEvent<ScanField>) => {
    if (!e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key !== ']' && e.code !== 'BracketRight') return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    setValue(el.value.slice(0, start) + GS + el.value.slice(end));
    requestAnimationFrame(() => { try { el.setSelectionRange(start + 1, start + 1); } catch { /* field gone */ } });
  };
}
