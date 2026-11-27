import { useState } from 'react';
import { ESignModal } from './ESignModal';

export interface ESignPayload { user: string; password: string; reason: string; meaning: string; tempPassword?: string; }

export interface ESignContext {
  action: string;
  user?: string;
  requireTempPassword?: boolean;
  correlationId?: string;
  lockUser?: boolean;
  /** Restricts the selectable meanings (e.g. ['Rejected'] for a rejection). */
  meanings?: string[];
}

export function useESignModal() {
  const [open, setOpen] = useState(false);
  const [defaultUser, setDefaultUser] = useState('');
  const [showTempPassword, setShowTempPassword] = useState(false);
  const [lockUser, setLockUser] = useState(false);
  const [correlationId, setCorrelationId] = useState('');
  const [action, setAction] = useState('');
  const [meanings, setMeanings] = useState<string[] | undefined>(undefined);
  const [resolver, setResolver] = useState<(v: ESignPayload | null) => void>(() => () => {});

  const openESign = (ctx: ESignContext) => new Promise<ESignPayload | null>((resolve) => {
    setResolver(() => resolve);
    setDefaultUser(ctx.user || '');
    setShowTempPassword(Boolean(ctx.requireTempPassword));
    setCorrelationId(ctx.correlationId || '');
    setLockUser(Boolean(ctx.lockUser));
    setAction(ctx.action || '');
    setMeanings(ctx.meanings);
    setOpen(true);
  });

  const onClose = (value: ESignPayload | null) => {
    resolver(value);
    setOpen(false);
  };

  const modal = (
    <ESignModal
      open={open}
      defaultUser={defaultUser}
      lockUser={lockUser}
      showTempPassword={showTempPassword}
      correlationId={correlationId}
      action={action}
      meanings={meanings}
      onSubmit={(v) => onClose(v)}
      onCancel={() => onClose(null)}
    />
  );

  return { openESign, modal };
}

/** Standard X-ESign-* request headers for a signed action. */
export function esignHeaders(sig: ESignPayload): Record<string, string> {
  return {
    'X-ESign-Reason': sig.reason,
    'X-ESign-Meaning': sig.meaning,
    'X-ESign-User': sig.user,
    'X-ESign-Password': sig.password,
  };
}
