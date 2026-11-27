import { useState } from 'react';

export function useConcurrencyGuard(refetch: () => Promise<unknown>) {
  const [banner, setBanner] = useState<string | null>(null);
  const handleError = async (error: any) => {
    if (error?.response?.status === 409) {
      setBanner('Updated by another user. Refreshing…');
      await refetch();
      setBanner('Data refreshed');
      setTimeout(() => setBanner(null), 4000);
      return true;
    }
    return false;
  };
  return { banner, handleError };
}
