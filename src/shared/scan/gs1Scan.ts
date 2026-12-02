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
