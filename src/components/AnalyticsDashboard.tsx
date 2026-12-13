import { useMemo, useState } from 'react';
import { BarChart3, Plus } from 'lucide-react';
import {
  Invoice,
  InvoiceStatusBadge,
  calculateInvoiceTotals,
  calculatePaidAmounts,
  formatFullCurrency,
  formatShortCurrency,
  getInvoiceStatusBadge,
} from '../types/shop';

interface AnalyticsDashboardProps {
  invoices: Invoice[];
  onCreateNew: () => void;
  onOpenInvoice: (invoice: Invoice) => void;
}

interface StatusSlice {
  status: InvoiceStatusBadge;
  count: number;
  revenue: number;
  color: string;
  share: number;
}

interface ItemStat {
  name: string;
  units: number;
  revenue: number;
  orders: number;
}

interface DailyRevenuePoint {
  date: string;
  invoiced: number;
  collected: number;
  count: number;
}

const STATUS_META: Array<{ status: InvoiceStatusBadge; color: string }> = [
  { status: 'Delivered', color: '#22C55E' },
  { status: 'Paid in Full', color: '#F5B942' },
  { status: 'Deposit Paid', color: '#A855F7' },
  { status: 'Unpaid', color: '#F43F5E' },
];

export function AnalyticsDashboard({
  invoices,
  onCreateNew,
  onOpenInvoice,
}: AnalyticsDashboardProps) {
  const [itemMetric, setItemMetric] = useState<'units' | 'revenue'>('units');
  const [hoveredStatus, setHoveredStatus] = useState<InvoiceStatusBadge | null>(null);
  const [hoveredDateIdx, setHoveredDateIdx] = useState<number | null>(null);

  const analytics = useMemo(() => {
    let totalRevenue = 0;
    let totalCollected = 0;
    let totalOutstanding = 0;
    let totalUnits = 0;

    const statusCounts: Record<InvoiceStatusBadge, { count: number; revenue: number }> = {
      Delivered: { count: 0, revenue: 0 },
      'Paid in Full': { count: 0, revenue: 0 },
      'Deposit Paid': { count: 0, revenue: 0 },
      Unpaid: { count: 0, revenue: 0 },
    };

    const itemMap = new Map<string, ItemStat>();
    const dateMap = new Map<string, DailyRevenuePoint>();
    const customerMap = new Map<
      string,
      { name: string; orders: number; total: number; collected: number; latestInvoice: Invoice }
    >();

    for (const inv of invoices) {
      const { total } = calculateInvoiceTotals(inv.items);
      const { received, outstanding } = calculatePaidAmounts(inv);
      const status = getInvoiceStatusBadge(inv.payment);

      totalRevenue += total;
      totalCollected += received;
      totalOutstanding += outstanding;
      statusCounts[status].count += 1;
      statusCounts[status].revenue += total;

      // Aggregate popular items
      const seenInOrder = new Set<string>();
      for (const line of inv.items) {
        const cleanName = line.name.trim() || 'Custom Item';
        const qty = Math.max(0, line.quantity);
        const lineRev = qty * Math.max(0, line.unitPrice);
        totalUnits += qty;

        const existing = itemMap.get(cleanName) || {
          name: cleanName,
          units: 0,
          revenue: 0,
          orders: 0,
        };
        existing.units += qty;
        existing.revenue += lineRev;
        if (!seenInOrder.has(cleanName)) {
          existing.orders += 1;
          seenInOrder.add(cleanName);
        }
        itemMap.set(cleanName, existing);
      }

      // Aggregate by date
      const dateKey = inv.date || inv.createdAt.slice(0, 10);
      const existingDay = dateMap.get(dateKey) || {
        date: dateKey,
        invoiced: 0,
        collected: 0,
        count: 0,
      };
      existingDay.invoiced += total;
      existingDay.collected += received;
      existingDay.count += 1;
      dateMap.set(dateKey, existingDay);

      // Aggregate top customers
      const custKey = (inv.customerName.trim() || 'Unnamed Customer').toLowerCase();
      const existingCust = customerMap.get(custKey);
      if (existingCust) {
        existingCust.orders += 1;
        existingCust.total += total;
        existingCust.collected += received;
        if (inv.updatedAt > existingCust.latestInvoice.updatedAt) {
          existingCust.latestInvoice = inv;
        }
      } else {
        customerMap.set(custKey, {
          name: inv.customerName.trim() || 'Unnamed Customer',
          orders: 1,
          total,
          collected: received,
          latestInvoice: inv,
        });
      }
    }

    const orderCount = invoices.length;
    const avgOrderValue = orderCount > 0 ? totalRevenue / orderCount : 0;
    const collectionRate = totalRevenue > 0 ? (totalCollected / totalRevenue) * 100 : 0;

    const statusSlices: StatusSlice[] = STATUS_META.map(({ status, color }) => ({
      status,
      color,
      count: statusCounts[status].count,
      revenue: statusCounts[status].revenue,
      share: orderCount > 0 ? (statusCounts[status].count / orderCount) * 100 : 0,
    }));

    const popularItems = Array.from(itemMap.values());
    const dailyRevenue = Array.from(dateMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-12);
    const topCustomers = Array.from(customerMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);

    return {
      totalRevenue,
      totalCollected,
      totalOutstanding,
      totalUnits,
      orderCount,
      avgOrderValue,
      collectionRate,
      statusSlices,
      popularItems,
      dailyRevenue,
      topCustomers,
    };
  }, [invoices]);

  const sortedItems = useMemo(() => {
    return [...analytics.popularItems]
      .sort((a, b) =>
        itemMetric === 'units'
          ? b.units - a.units || b.revenue - a.revenue
          : b.revenue - a.revenue || b.units - a.units,
      )
      .slice(0, 8);
  }, [analytics.popularItems, itemMetric]);

  if (invoices.length === 0) {
    return (
      <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] px-6 py-16 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#2B2145] bg-[#09070F] text-[#C084FC]">
          <BarChart3 className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-pixel text-base text-[#F4F1FA]">No analytics data yet</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-[#9E94B8]">
          Save at least one invoice to unlock revenue charts, average order value, most popular items sold, and order status breakdowns.
        </p>
        <button
          type="button"
          onClick={onCreateNew}
          className="mt-6 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#A855F7] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9333EA]"
        >
          <Plus className="h-4 w-4" />
          Create First Invoice
        </button>
      </section>
    );
  }

  // Donut chart geometry
  const donutRadius = 64;
  const donutStroke = 20;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let accumulatedFraction = 0;
  const activeSlice = hoveredStatus
    ? analytics.statusSlices.find((s) => s.status === hoveredStatus) || null
    : null;

  // Bar chart scale
  const maxItemValue = Math.max(
    1,
    ...sortedItems.map((it) => (itemMetric === 'units' ? it.units : it.revenue)),
  );

  // Revenue timeline geometry
  const maxDailyRev = Math.max(1, ...analytics.dailyRevenue.map((d) => d.invoiced));
  const chartW = 640;
  const chartH = 220;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const hoveredDay =
    hoveredDateIdx !== null ? analytics.dailyRevenue[hoveredDateIdx] || null : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-pixel text-lg tracking-wide text-[#F4F1FA]">Shop Analytics</h2>
          <p className="mt-1 text-xs text-[#9E94B8]">
            Live metrics calculated from {analytics.orderCount} saved invoice
            {analytics.orderCount === 1 ? '' : 's'} in browser storage
          </p>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5">
          <div className="text-xs font-medium text-[#9E94B8]">Total Revenue</div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#F5B942] tabular-nums">
            {formatFullCurrency(analytics.totalRevenue)}
          </div>
          <div className="mt-1 font-mono text-xs text-[#C084FC] tabular-nums">
            {formatShortCurrency(analytics.totalRevenue)} invoiced ·{' '}
            {formatShortCurrency(analytics.totalCollected)} collected
          </div>
        </div>

        <div className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5">
          <div className="text-xs font-medium text-[#9E94B8]">Average Order Value</div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#F4F1FA] tabular-nums">
            {formatFullCurrency(analytics.avgOrderValue)}
          </div>
          <div className="mt-1 font-mono text-xs text-[#9E94B8] tabular-nums">
            {formatShortCurrency(analytics.avgOrderValue)} per invoice
          </div>
        </div>

        <div className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5">
          <div className="text-xs font-medium text-[#9E94B8]">Orders &amp; Units Sold</div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#F4F1FA] tabular-nums">
            {analytics.orderCount}{' '}
            <span className="text-base font-normal text-[#9E94B8]">orders</span>
          </div>
          <div className="mt-1 font-mono text-xs text-[#9E94B8] tabular-nums">
            {analytics.totalUnits.toLocaleString()} total items sold
          </div>
        </div>

        <div className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5">
          <div className="text-xs font-medium text-[#9E94B8]">Collection Rate</div>
          <div className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {analytics.collectionRate.toFixed(1)}%
          </div>
          <div className="mt-1 font-mono text-xs text-[#9E94B8] tabular-nums">
            {formatShortCurrency(analytics.totalOutstanding)} outstanding balance
          </div>
        </div>
      </div>

      {/* Primary Charts Row: Status Breakdown (Donut) + Popular Items Sold (Bar Chart) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Orders by Status Donut Chart */}
        <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6 lg:col-span-5">
          <h3 className="text-sm font-semibold text-[#F4F1FA]">Orders by Status</h3>
          <p className="mt-1 text-xs text-[#9E94B8]">
            Hover any segment to inspect order count and share
          </p>

          <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
            <div className="relative flex shrink-0 items-center justify-center">
              <svg
                width="176"
                height="176"
                viewBox="0 0 176 176"
                role="img"
                aria-label="Orders breakdown by status"
              >
                <circle
                  cx="88"
                  cy="88"
                  r={donutRadius}
                  fill="none"
                  stroke="#1D1631"
                  strokeWidth={donutStroke}
                />
                {analytics.statusSlices.map((slice) => {
                  if (slice.count === 0) return null;
                  const fraction = slice.count / analytics.orderCount;
                  const dashLen = fraction * donutCircumference;
                  const dashOffset = -accumulatedFraction * donutCircumference;
                  accumulatedFraction += fraction;
                  const isHovered = hoveredStatus === slice.status;

                  return (
                    <circle
                      key={slice.status}
                      cx="88"
                      cy="88"
                      r={donutRadius}
                      fill="none"
                      stroke={slice.color}
                      strokeWidth={isHovered ? donutStroke + 4 : donutStroke}
                      strokeDasharray={`${dashLen} ${donutCircumference - dashLen}`}
                      strokeDashoffset={dashOffset}
                      transform="rotate(-90 88 88)"
                      className="cursor-pointer transition-all duration-150"
                      opacity={hoveredStatus && !isHovered ? 0.35 : 1}
                      onMouseEnter={() => setHoveredStatus(slice.status)}
                      onMouseLeave={() => setHoveredStatus(null)}
                    />
                  );
                })}
              </svg>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-2xl font-bold text-[#F4F1FA] tabular-nums">
                  {activeSlice ? activeSlice.count : analytics.orderCount}
                </span>
                <span className="max-w-[92px] truncate text-[11px] font-medium text-[#9E94B8]">
                  {activeSlice ? activeSlice.status : 'Total Orders'}
                </span>
              </div>
            </div>

            <div className="w-full space-y-2.5">
              {analytics.statusSlices.map((slice) => {
                const isHovered = hoveredStatus === slice.status;
                return (
                  <div
                    key={slice.status}
                    onMouseEnter={() => setHoveredStatus(slice.status)}
                    onMouseLeave={() => setHoveredStatus(null)}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs transition-colors ${
                      isHovered
                        ? 'border-[#A855F7]/70 bg-[#1A142B]'
                        : 'border-[#231B38] bg-[#09070F]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-xs"
                        style={{ backgroundColor: slice.color }}
                      />
                      <span className="truncate font-medium text-[#F4F1FA]">{slice.status}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 font-mono tabular-nums">
                      <span className="text-[#9E94B8]">{slice.share.toFixed(0)}%</span>
                      <span className="font-semibold text-[#F4F1FA]">{slice.count}</span>
                      <span className="w-14 text-right text-[#F5B942]">
                        {formatShortCurrency(slice.revenue)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Most Popular Items Sold (Horizontal Bar Chart) */}
        <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#F4F1FA]">Most Popular Items Sold</h3>
              <p className="mt-1 text-xs text-[#9E94B8]">
                Top items ranked by {itemMetric === 'units' ? 'total units sold' : 'gross revenue'}
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-[#09070F] p-1">
              <button
                type="button"
                onClick={() => setItemMetric('units')}
                className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  itemMetric === 'units'
                    ? 'bg-[#A855F7] text-white'
                    : 'text-[#9E94B8] hover:text-white'
                }`}
              >
                By Units
              </button>
              <button
                type="button"
                onClick={() => setItemMetric('revenue')}
                className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  itemMetric === 'revenue'
                    ? 'bg-[#A855F7] text-white'
                    : 'text-[#9E94B8] hover:text-white'
                }`}
              >
                By Revenue
              </button>
            </div>
          </div>

          {sortedItems.length === 0 ? (
            <div className="mt-6 rounded-lg border border-dashed border-[#2B2145] bg-[#09070F]/60 py-10 text-center text-xs text-[#9E94B8]">
              Saved invoices do not have line items yet.
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {sortedItems.map((item, idx) => {
                const rawVal = itemMetric === 'units' ? item.units : item.revenue;
                const pct = Math.max(4, (rawVal / maxItemValue) * 100);
                return (
                  <div key={item.name} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3 text-xs">
                      <span className="truncate font-medium text-[#F4F1FA]">
                        <span className="mr-1.5 font-mono text-[#9E94B8]">0{idx + 1}.</span>
                        {item.name}
                      </span>
                      <span className="shrink-0 font-mono tabular-nums">
                        <span className="font-semibold text-[#F4F1FA]">
                          {item.units} unit{item.units === 1 ? '' : 's'}
                        </span>
                        <span className="mx-1.5 text-[#685E82]">·</span>
                        <span className="text-[#F5B942]">
                          {formatShortCurrency(item.revenue)}
                        </span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#09070F]">
                      <svg className="h-full w-full" preserveAspectRatio="none">
                        <defs>
                          <linearGradient id={`bar-grad-${idx}`} x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor="#A855F7" />
                            <stop offset="100%" stopColor="#F5B942" />
                          </linearGradient>
                        </defs>
                        <rect
                          x="0"
                          y="0"
                          width={`${pct}%`}
                          height="100%"
                          rx="5"
                          fill={`url(#bar-grad-${idx})`}
                        />
                      </svg>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Row: Revenue Over Time (SVG Grouped Bar Chart) + Top Customers */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#F4F1FA]">Revenue by Date</h3>
              <p className="mt-1 text-xs text-[#9E94B8]">
                {hoveredDay
                  ? `${hoveredDay.date} · ${hoveredDay.count} order${hoveredDay.count === 1 ? '' : 's'} · Invoiced ${formatFullCurrency(hoveredDay.invoiced)} · Collected ${formatFullCurrency(hoveredDay.collected)}`
                  : 'Invoiced (purple) vs. Collected (gold) across recent dates'}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#9E94B8]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#A855F7]" />
                Invoiced
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#F5B942]" />
                Collected
              </span>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="h-auto w-full min-w-[440px]"
              role="img"
              aria-label="Revenue by date chart"
            >
              {/* Horizontal gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                const y = padT + plotH * (1 - tick);
                const val = maxDailyRev * tick;
                return (
                  <g key={tick}>
                    <line
                      x1={padL}
                      x2={chartW - padR}
                      y1={y}
                      y2={y}
                      stroke="#231B38"
                      strokeDasharray={tick === 0 ? undefined : '4 4'}
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      fill="#9E94B8"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {formatShortCurrency(val)}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {analytics.dailyRevenue.map((day, idx) => {
                const groupW = plotW / Math.max(1, analytics.dailyRevenue.length);
                const barW = Math.min(22, Math.max(8, groupW * 0.34));
                const centerX = padL + groupW * idx + groupW / 2;
                const invH = (day.invoiced / maxDailyRev) * plotH;
                const colH = (day.collected / maxDailyRev) * plotH;
                const isHover = hoveredDateIdx === idx;

                return (
                  <g
                    key={day.date}
                    onMouseEnter={() => setHoveredDateIdx(idx)}
                    onMouseLeave={() => setHoveredDateIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={padL + groupW * idx}
                      y={padT}
                      width={groupW}
                      height={plotH}
                      fill={isHover ? 'rgba(168, 85, 247, 0.08)' : 'transparent'}
                    />
                    <rect
                      x={centerX - barW - 2}
                      y={padT + plotH - invH}
                      width={barW}
                      height={Math.max(2, invH)}
                      rx="3"
                      fill="#A855F7"
                      opacity={hoveredDateIdx !== null && !isHover ? 0.45 : 0.95}
                    />
                    <rect
                      x={centerX + 2}
                      y={padT + plotH - colH}
                      width={barW}
                      height={Math.max(day.collected > 0 ? 2 : 0, colH)}
                      rx="3"
                      fill="#F5B942"
                      opacity={hoveredDateIdx !== null && !isHover ? 0.45 : 0.95}
                    />
                    <text
                      x={centerX}
                      y={chartH - 10}
                      textAnchor="middle"
                      fill={isHover ? '#F4F1FA' : '#9E94B8'}
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {day.date.slice(5)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Top Customers Table */}
        <section className="rounded-xl border border-[#2B2145] bg-[#120E1E] p-5 sm:p-6 lg:col-span-5">
          <h3 className="text-sm font-semibold text-[#F4F1FA]">Top Customers (IGN)</h3>
          <p className="mt-1 text-xs text-[#9E94B8]">
            Click a customer to open their most recent invoice
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#2B2145] text-[#9E94B8]">
                  <th className="py-2 pr-2 font-medium">Customer</th>
                  <th className="px-2 py-2 text-right font-medium">Orders</th>
                  <th className="py-2 pl-2 text-right font-medium">Total Spent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D1631]">
                {analytics.topCustomers.map((cust) => (
                  <tr
                    key={cust.name}
                    onClick={() => onOpenInvoice(cust.latestInvoice)}
                    className="cursor-pointer transition-colors hover:bg-[#1A142B]/70"
                  >
                    <td className="py-2.5 pr-2 font-medium text-[#F4F1FA]">{cust.name}</td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#D1C9E6] tabular-nums">
                      {cust.orders}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums">
                      <div className="font-semibold text-[#F5B942]">
                        {formatShortCurrency(cust.total)}
                      </div>
                      <div className="text-[11px] text-[#9E94B8]">
                        {formatFullCurrency(cust.total)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
