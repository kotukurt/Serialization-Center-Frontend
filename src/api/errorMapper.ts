type ApiErrorShape = {
  response?: {
    status?: number;
    data?: {
      code?: string;
      message?: string | string[];
    };
  };
  message?: string;
};

export function mapApiError(error: unknown): string {
  const e = (error || {}) as ApiErrorShape;
  const status = e.response?.status;
  const code = e.response?.data?.code;
  const raw = e.response?.data?.message;
  const rawMessage = Array.isArray(raw) ? raw.join(' · ') : (typeof raw === 'string' ? raw : '');

  if (status === 409) {
    if (rawMessage && rawMessage.trim()) return rawMessage;
    return 'State mismatch / idempotency mismatch / prerequisite missing';
  }
  // A failed or refused e-signature (ESIGN_INVALID, ESIGN_LOCKED, signer role / tenant) is also
  // a 403; show its own message so a mistyped password is not reported as a missing role.
  if (status === 403 && typeof code === 'string' && code.startsWith('ESIGN_')) {
    return rawMessage && rawMessage.trim() ? rawMessage : 'Electronic signature refused';
  }
  if (status === 403) return 'Insufficient role';
  if (code === 'AUDIT_UNAVAILABLE' || /AUDIT_UNAVAILABLE|Audit unavailable/i.test(rawMessage)) {
    return 'Audit unavailable (fail-closed)';
  }

  if (Array.isArray(raw)) return raw.join(' · ');
  if (typeof raw === 'string' && raw.trim()) return raw;
  if (typeof e.message === 'string' && e.message.trim()) return e.message;
  return 'Request failed. Please try again.';
}
