import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../api/apiClient';
import { useAuth } from './AuthProvider';

type FeatureFlags = Record<string, boolean>;

const defaultFlags: FeatureFlags = {
  auditImmutable: true,
  signatureMeaningRequired: true,
  fsmEnforce: true,
  tenantGuard: true,
  shadowMode: false,
  canary: false,
};

const FeatureFlagContext = createContext<FeatureFlags>(defaultFlags);

export function FeatureFlagProvider({ children }: { children: React.ReactNode }) {
  const [flags, setFlags] = useState<FeatureFlags>(defaultFlags);
  const { user, mustChangePassword } = useAuth();
  // /admin/settings is admin-only in the API; other roles (and a session that must first change the
  // password) use the defaults instead of provoking a 403.
  const canRead = user?.appRole === 'ADMIN' && !mustChangePassword;

  useEffect(() => {
    let mounted = true;
    if (!canRead) { setFlags(defaultFlags); return () => { mounted = false; }; }

    const load = async () => {
      try {
        const res = await apiClient.get('/admin/settings');
        const raw = res?.data || {};
        const normalized: FeatureFlags = {
          auditImmutable: Boolean(raw.auditImmutable ?? raw.audit_immutable ?? defaultFlags.auditImmutable),
          signatureMeaningRequired: Boolean(
            raw.signatureMeaningRequired ?? raw.signature_meaning_required ?? defaultFlags.signatureMeaningRequired,
          ),
          fsmEnforce: Boolean(raw.fsmEnforce ?? raw.fsm_enforce ?? defaultFlags.fsmEnforce),
          tenantGuard: Boolean(raw.tenantGuard ?? raw.tenant_guard ?? defaultFlags.tenantGuard),
          shadowMode: Boolean(raw.shadowMode ?? raw.shadow_mode ?? defaultFlags.shadowMode),
          canary: Boolean(raw.canary ?? defaultFlags.canary),
        };
        if (mounted) setFlags(normalized);
      } catch {
        if (mounted) setFlags(defaultFlags);
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [canRead]);

  const value = useMemo(() => flags, [flags]);
  return <FeatureFlagContext.Provider value={value}>{children}</FeatureFlagContext.Provider>;
}

export function useFlag(name: string) {
  const flags = useContext(FeatureFlagContext);
  return flags[name] === true;
}

export function useFeatureFlags() {
  return useContext(FeatureFlagContext);
}
