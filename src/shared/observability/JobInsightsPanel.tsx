import { useQuery } from '@tanstack/react-query';
import { fetchJobInsights } from './jobInsights.api';

export function JobInsightsPanel() {
  const { data } = useQuery({ queryKey: ['job-insights'], queryFn: fetchJobInsights });
  if (!data) return null;
  return (
    <div className="grid md:grid-cols-4 gap-2 text-sm">
      <div className="card">Queue length: {data.queueLength ?? '—'}</div>
      <div className="card">Lock contention: {data.lockContention ?? '—'}</div>
      <div className="card">Failed jobs: {data.failedJobs ?? '—'}</div>
      <div className="card">Retry storm score: {data.retryStormScore ?? '—'}</div>
    </div>
  );
}
