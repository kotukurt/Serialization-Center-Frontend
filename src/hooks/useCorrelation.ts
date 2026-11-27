import { useExecutionContext } from '../app/providers/TenantProvider';

export function useCorrelation() {
  const { correlationId } = useExecutionContext();
  return correlationId;
}
