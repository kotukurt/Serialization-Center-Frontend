interface Props { label: string; tone?: 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'closed'; }
export function Badge({ label, tone = 'info' }: Props) {
  const toneMap: Record<string, string> = {
    info: 'bg-blue-100 text-blue-800',
    success: 'bg-green-100 text-green-800',
    warning: 'bg-amber-100 text-amber-800',
    danger: 'bg-red-100 text-red-800',
    neutral: 'bg-slate-100 text-slate-800',
    closed: 'bg-cyan-100 text-cyan-800',
  };
  return <span className={`px-2 py-1 rounded-md text-xs font-semibold ${toneMap[tone]}`}>{label}</span>;
}
