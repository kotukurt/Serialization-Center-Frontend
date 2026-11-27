import { describe, expect, it } from 'vitest';
import { mapApiError } from '../errorMapper';

describe('mapApiError', () => {
  it('reports a refused e-signature with its own message, not as a missing role', () => {
    expect(mapApiError({ response: { status: 403, data: { code: 'ESIGN_INVALID', message: 'Invalid electronic signature.' } } }))
      .toBe('Invalid electronic signature.');
  });
  it('keeps "Insufficient role" for other 403 responses', () => {
    expect(mapApiError({ response: { status: 403, data: { message: 'Insufficient role' } } })).toBe('Insufficient role');
  });
});
