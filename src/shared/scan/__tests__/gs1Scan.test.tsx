import { describe, expect, it } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GS, gs1ScanKeyDown } from '../gs1Scan';

function Field() {
  const [v, setV] = useState('');
  return <><textarea aria-label="Scanned codes" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={gs1ScanKeyDown(setV)} /><output aria-label="value">{JSON.stringify(v)}</output></>;
}

describe('GS1 scan fields (keyboard-wedge scanners)', () => {
  it('writes the GS separator when the scanner sends Ctrl+], so lot and serial stay apart', async () => {
    render(<Field />);
    const f = screen.getByLabelText('Scanned codes');
    await userEvent.type(f, '01003699810020151728113010BF26K01');
    await userEvent.keyboard('{Control>}]{/Control}');
    await userEvent.type(f, '21599606986786');
    expect((f as HTMLTextAreaElement).value).toBe(`01003699810020151728113010BF26K01${GS}21599606986786`);
  });

  it('keeps the character order when the scanner types faster than React renders', async () => {
    render(<Field />);
    const f = screen.getByLabelText('Scanned codes');
    f.focus();
    // A scanner burst: no pause between keystrokes (delay: null), the GS in the middle.
    const fast = userEvent.setup({ delay: null });
    await fast.keyboard('01003699810020151728113010BF26K01{Control>}]{/Control}21824956675886{Enter}');
    expect((f as HTMLTextAreaElement).value).toBe(`01003699810020151728113010BF26K01${GS}21824956675886\n`);
  });

  it('leaves AltGr+] (Ctrl+Alt, a literal "]" on a Turkish Q keyboard) as typed', async () => {
    render(<Field />);
    const f = screen.getByLabelText('Scanned codes');
    await userEvent.keyboard('{Control>}{Alt>}]{/Alt}{/Control}');
    expect((f as HTMLTextAreaElement).value).not.toContain(GS);
  });
});
