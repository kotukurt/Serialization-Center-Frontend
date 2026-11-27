import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getDashboardOverview, type DashboardOverview } from '../../api/dashboard';
import { StatusBadge, cardCls, errorText, fmtTime } from '../production/productionUi';

/**
 * Dashboard v2: live, read-only view on the data model v2 (work orders, serial pools, shipments and
 * L4 exchange, QA release queue, returns, investigations, recent regulated activity). All figures
 * are computed by the backend; this page only presents them and refreshes every 10 seconds.
 */
const REFRESH_MS = 10_000;
const nf = new Intl.NumberFormat('en-US');
const n = (v?: number | null) => nf.format(v || 0);
const sum = (o: Record<string, number>, keys: string[]) => keys.reduce((a, k) => a + (o[k] || 0), 0);

function Tile({ label, value, sub, to, tone }: { label: string; value: string; sub?: string; to?: string; tone?: 'danger' | 'warning' }) {
  const color = tone === 'danger' ? 'text-red-700' : tone === 'warning' ? 'text-amber-700' : 'text-slate-900';
  const body = (
    <div className={`${cardCls} h-full space-y-1 ${to ? 'hover:border-blue-400' : ''}`}>
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`text-3xl font-semibold ${color}`}>{value}</div>
      {sub && <div className="text-xs text-slate-600">{sub}</div>}
    </div>
  );
  return to ? <Link to={to} aria-label={label}>{body}</Link> : body;
}

function Bar({ parts, total }: { parts: Array<{ v: number; cls: string; title: string }>; total: number }) {
  const t = Math.max(total, parts.reduce((a, p) => a + p.v, 0), 1);
  return (
    <div className="flex h-2 w-full overflow-hidden rounded bg-slate-100">
      {parts.map((p) => p.v > 0 && <div key={p.title} title={`${p.title}: ${p.v}`} className={p.cls} style={{ width: `${(p.v / t) * 100}%` }} />)}
    </div>
  );
}

export function DashboardPage() {
  const q = useQuery({ queryKey: ['v2', 'dashboard'], queryFn: getDashboardOverview, refetchInterval: REFRESH_MS, refetchIntervalInBackground: false });
  const d: DashboardOverview | undefined = q.data;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Dashboard</h1>
          <p className="text-sm text-slate-600">Live view of production, serial pools, shipments and compliance</p>
        </div>
        <div className="text-xs text-slate-500" aria-live="polite">
          {q.isFetching ? 'Refreshing…' : d ? `Updated ${new Date(d.generatedAt).toLocaleTimeString()}` : ''}
          {q.isError && <span className="ml-2 text-red-700">{errorText(q.error)}</span>}
        </div>
      </div>

      {!d && !q.isError && <div className="text-sm text-slate-500">Loading…</div>}
      {d && (
        <>
          <div className="grid gap-3 md:grid-cols-4 xl:grid-cols-8">
            <Tile label="Work orders in production" to="/production/work-orders"
              value={n(sum(d.workOrders.byStatus, ['READY', 'IN_PROGRESS', 'PAUSED', 'COMPLETED']))}
              sub={`${n(d.workOrders.byStatus.WAITING_SERIALS)} waiting for serials · ${n(d.workOrders.byStatus.QA_RELEASED)} released`} />
            <Tile label="Awaiting QA release" to="/quality/release" value={n(d.qaQueue.length)}
              sub={d.qaQueue.length ? `${d.qaQueue.filter((x) => x.lastReviewBalanced).length} reviewed and balanced` : 'Queue empty'} tone={d.qaQueue.length ? 'warning' : undefined} />
            <Tile label="Serials available" to="/production/serial-pools" value={n(d.pools.filter((p) => p.isActive).reduce((a, p) => a + p.available, 0))}
              sub={`${n(d.pools.reduce((a, p) => a + p.reserved, 0))} reserved for orders`} />
            <Tile label="Shipments in progress" to="/shipping/shipments" value={n(sum(d.shipments.byStatus, ['DRAFT', 'PICKING', 'PACKED']))}
              sub={`${n(d.shipments.byStatus.SHIPPED)} shipped`} />
            <Tile label="EPCIS accepted by L4" value={n(d.l4.accepted)}
              sub={`${n(d.l4.pending)} pending · ${n(d.l4.failed)} failed · ${n(d.l4.rejected)} rejected`} tone={d.l4.failed || d.l4.rejected ? 'danger' : undefined} />
            <Tile label="Open returns" to="/returns" value={n(d.returns.open)} sub={`${n(d.returns.itemsOpen)} items awaiting disposition`} />
            <Tile label="Open investigations" to="/investigations" value={n(d.investigations.open)}
              sub={`${n(d.investigations.holds)} items on hold`} tone={d.investigations.illegitimate ? 'danger' : d.investigations.open ? 'warning' : undefined} />
            <Tile label="Illegitimate product" to="/investigations" value={n(d.investigations.illegitimate)} sub="Open DSCSA cases" tone={d.investigations.illegitimate ? 'danger' : undefined} />
          </div>

          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <div className={`${cardCls} space-y-2`}>
              <div className="flex items-center justify-between"><div className="font-semibold text-sm">Work orders</div>
                <div className="flex gap-3 text-xs text-slate-500">
                  <span><span className="inline-block h-2 w-2 rounded-sm bg-emerald-500" /> commissioned</span>
                  <span><span className="inline-block h-2 w-2 rounded-sm bg-blue-400" /> printing</span>
                  <span><span className="inline-block h-2 w-2 rounded-sm bg-red-400" /> rejected</span>
                </div>
              </div>
              <table className="w-full text-sm" aria-label="Work orders">
                <thead><tr className="text-left text-xs text-slate-500"><th className="px-2 py-1">Order</th><th className="px-2 py-1">Product / lot</th><th className="px-2 py-1">Line</th><th className="px-2 py-1">Status</th><th className="px-2 py-1 w-1/3">Units</th><th className="px-2 py-1">Containers</th></tr></thead>
                <tbody>
                  {d.workOrders.active.map((w) => (
                    <tr key={w.id} className="border-t">
                      <td className="px-2 py-1 whitespace-nowrap"><Link className="text-blue-700 underline" to={`/production/work-orders/${w.id}`}>{w.orderNumber}</Link></td>
                      <td className="px-2 py-1"><div>{w.productName}</div><div className="text-xs text-slate-500">Lot {w.lotNumber}</div></td>
                      <td className="px-2 py-1 text-xs whitespace-nowrap">{w.lineCode || '—'}</td>
                      <td className="px-2 py-1"><StatusBadge status={w.status} /></td>
                      <td className="px-2 py-1">
                        <Bar total={w.targetQuantity} parts={[
                          { v: w.commissioned, cls: 'bg-emerald-500', title: 'Commissioned' },
                          { v: w.printing, cls: 'bg-blue-400', title: 'Printing' },
                          { v: w.rejected, cls: 'bg-red-400', title: 'Rejected' },
                        ]} />
                        <div className="text-xs text-slate-600 mt-0.5">{n(w.commissioned)} / {n(w.targetQuantity)} commissioned{w.rejected ? ` · ${n(w.rejected)} rejected` : ''}{w.reserved ? ` · ${n(w.reserved)} reserved` : ''}</div>
                      </td>
                      <td className="px-2 py-1 text-xs whitespace-nowrap">{n(w.containersClosed)} closed</td>
                    </tr>
                  ))}
                  {!d.workOrders.active.length && <tr><td colSpan={6} className="px-2 py-2 text-slate-500">No work orders yet.</td></tr>}
                </tbody>
              </table>
            </div>

            <div className={`${cardCls} space-y-2`}>
              <div className="font-semibold text-sm">Serial pools</div>
              <table className="w-full text-sm" aria-label="Serial pools">
                <tbody>
                  {d.pools.map((p) => (
                    <tr key={p.id} className="border-t">
                      <td className="px-2 py-1">
                        <Link className="text-blue-700 underline" to={`/production/serial-pools/${p.id}`}>{p.identifierType} · {p.level}</Link>
                        <div className="text-xs text-slate-500">{p.productName || 'Logistic units'}{p.gtin ? ` · ${p.gtin}` : ''} · {p.source}{p.isActive ? '' : ' · inactive'}</div>
                      </td>
                      <td className="px-2 py-1 w-2/5">
                        <Bar total={p.total} parts={[
                          { v: p.available, cls: 'bg-emerald-500', title: 'Available' },
                          { v: p.reserved, cls: 'bg-amber-400', title: 'Reserved' },
                        ]} />
                        <div className="text-xs text-slate-600 mt-0.5">{n(p.available)} available · {n(p.reserved)} reserved · {n(p.total)} total</div>
                      </td>
                    </tr>
                  ))}
                  {!d.pools.length && <tr><td className="px-2 py-2 text-slate-500">No serial pools yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <div className={`${cardCls} space-y-2`}>
              <div className="font-semibold text-sm">Recent shipments</div>
              <table className="w-full text-sm" aria-label="Recent shipments">
                <thead><tr className="text-left text-xs text-slate-500"><th className="px-2 py-1">Shipment</th><th className="px-2 py-1">To</th><th className="px-2 py-1">Status</th><th className="px-2 py-1">EPCIS to L4</th><th className="px-2 py-1">When</th></tr></thead>
                <tbody>
                  {d.shipments.recent.map((s) => (
                    <tr key={s.id} className="border-t">
                      <td className="px-2 py-1 whitespace-nowrap"><Link className="text-blue-700 underline" to={`/shipping/shipments/${s.id}`}>{s.shipmentNumber}</Link><div className="text-xs text-slate-500">{s.shipmentType.replace(/_/g, ' ').toLowerCase()}</div></td>
                      <td className="px-2 py-1">{s.partnerName}</td>
                      <td className="px-2 py-1"><StatusBadge status={s.status} /></td>
                      <td className="px-2 py-1">{s.l4Status ? <StatusBadge status={s.l4Status} /> : <span className="text-xs text-slate-400">—</span>}</td>
                      <td className="px-2 py-1 text-xs">{fmtTime(s.shippedAt || s.createdAt)}</td>
                    </tr>
                  ))}
                  {!d.shipments.recent.length && <tr><td colSpan={5} className="px-2 py-2 text-slate-500">No shipments yet.</td></tr>}
                </tbody>
              </table>
            </div>

            <div className={`${cardCls} space-y-2`}>
              <div className="font-semibold text-sm">Recent activity (audit trail)</div>
              <ul className="text-sm divide-y" aria-label="Recent activity">
                {d.activity.map((a, i) => (
                  <li key={`${a.at}-${i}`} className="py-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs">{a.action}{a.signed && <span className="ml-1 rounded bg-indigo-50 px-1 text-indigo-700">signed</span>}</span>
                    <span className="text-xs text-slate-500 whitespace-nowrap">{a.username || 'system'} · {fmtTime(a.at)}</span>
                  </li>
                ))}
                {!d.activity.length && <li className="py-2 text-slate-500">No activity yet.</li>}
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
