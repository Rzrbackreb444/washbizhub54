import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildRevenueToRentEfficiencyMetrics,
  type StoreRentEfficiencyMetric,
} from '../engines/portfolio-analytics';
import { buildPortfolioChartSignature } from '../engines/portfolio-dashboard-metrics';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';

interface RevenueToRentEfficiencyChartProps {
  locations: LocationRecord[];
  equipment: EquipmentRecord[];
  totalLocationsCount?: number;
  isFiltered?: boolean;
  onResetFilters?: () => void;
}

type EfficiencyViewMode = 'comparison' | 'rent_per_machine';

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function barColorForVerdict(metric: StoreRentEfficiencyMetric): string {
  if (metric.efficiencyVerdict === 'over_leased' || metric.efficiencyVerdict === 'no_equipment') {
    return '#B45309';
  }
  if (metric.efficiencyVerdict === 'watch') {
    return '#C8A661';
  }
  return '#2BB5B2';
}

function fmtCompactRent(value: number): string {
  if (value >= 1_000) {
    const k = Math.round((value / 1_000) * 10) / 10;
    return `$${Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `$${Math.round(value)}`;
}

function wrapStoreLabel(name: string, maxCharsPerLine = 14): string[] {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length > 2) {
    return [lines[0], lines.slice(1).join(' ')];
  }
  return lines;
}

function WrappedStoreXAxisTick({
  x = 0,
  y = 0,
  payload,
}: {
  x?: number;
  y?: number;
  payload?: { value?: string };
}) {
  const lines = wrapStoreLabel(payload?.value ?? '');
  return (
    <g transform={`translate(${x},${y})`}>
      {lines.map((line, i) => (
        <text
          key={`${line}-${i}`}
          x={0}
          y={14 + i * 13}
          textAnchor="middle"
          fill="#334155"
          fontSize={11}
          fontWeight={500}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

export default function RevenueToRentEfficiencyChart({
  locations,
  equipment,
  totalLocationsCount,
  isFiltered = false,
  onResetFilters,
}: RevenueToRentEfficiencyChartProps) {
  const [viewMode, setViewMode] = useState<EfficiencyViewMode>('comparison');

  const metrics = useMemo(
    () => buildRevenueToRentEfficiencyMetrics(locations, equipment),
    [locations, equipment]
  );

  const chartSignature = useMemo(
    () => buildPortfolioChartSignature(locations, equipment),
    [locations, equipment]
  );

  const isSubsetFiltered =
    isFiltered ||
    (typeof totalLocationsCount === 'number' && totalLocationsCount > locations.length);

  const underperformingCount = useMemo(
    () =>
      metrics.filter(
        (m) =>
          m.efficiencyVerdict === 'over_leased' || m.efficiencyVerdict === 'no_equipment'
      ).length,
    [metrics]
  );

  return (
    <section
      data-testid="revenue-to-rent-efficiency-chart"
      aria-label="Revenue-to-Rent Efficiency Analytics"
      className="border border-slate-200 rounded-lg bg-white overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
            <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Portfolio Economics</span>
          </div>
          <h2 className="text-base font-semibold text-[#0A1628] mt-0.5">
            Revenue-to-Rent Efficiency
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Compare monthly lease obligations against installed machine capacity to flag high-rent-burden stores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isSubsetFiltered && typeof totalLocationsCount === 'number' && totalLocationsCount > 0 && (
            <span
              data-testid="efficiency-filtered-indicator"
              className="px-2.5 py-1 rounded text-xs font-mono tabular-nums font-medium bg-slate-100 border border-slate-200 text-[#0A1628] whitespace-nowrap"
            >
              {locations.length} of {totalLocationsCount} stores
            </span>
          )}
          {underperformingCount > 0 && (
            <span className="px-2.5 py-1 rounded text-xs font-semibold bg-amber-50 border border-amber-200 text-amber-800 whitespace-nowrap">
              {underperformingCount} store{underperformingCount === 1 ? '' : 's'} flagged for review
            </span>
          )}

          <div
            role="tablist"
            aria-label="Chart metric view"
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'comparison'}
              onClick={() => setViewMode('comparison')}
              className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                viewMode === 'comparison'
                  ? 'bg-[#0A1628] text-white'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              Rent vs. Machines
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'rent_per_machine'}
              onClick={() => setViewMode('rent_per_machine')}
              className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                viewMode === 'rent_per_machine'
                  ? 'bg-[#0A1628] text-white'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              Rent / Machine
            </button>
          </div>
        </div>
      </div>

      {metrics.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500 space-y-2.5">
          <p>
            {isSubsetFiltered && typeof totalLocationsCount === 'number' && totalLocationsCount > 0
              ? 'No saved locations match your active search or status filter.'
              : 'Add or import store locations and assign floor equipment to visualize Revenue-to-Rent Efficiency across your portfolio.'}
          </p>
          {isSubsetFiltered && onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center px-3 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="p-5 space-y-5">
          <div className="w-full overflow-x-auto pb-1">
            <div
              className="h-[320px] min-w-full"
              style={{
                minWidth: metrics.length > 5 ? `${metrics.length * 124}px` : '100%',
              }}
            >
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                {viewMode === 'comparison' ? (
                  <BarChart
                    key={`efficiency-comparison-${chartSignature}`}
                    data={metrics}
                    margin={{ top: 26, right: 20, left: 8, bottom: 12 }}
                    barCategoryGap="22%"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="storeName"
                      interval={0}
                      height={46}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                      tick={<WrappedStoreXAxisTick />}
                    />
                    <YAxis
                      yAxisId="rent"
                      domain={[0, (dataMax: number) => Math.ceil((dataMax * 1.18) / 500) * 500]}
                      tickFormatter={(v) => fmtCompactRent(Number(v))}
                      tick={{
                        fontSize: 11,
                        fill: '#0A1628',
                        fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                      }}
                      axisLine={false}
                      tickLine={false}
                      width={62}
                    />
                    <YAxis
                      yAxisId="machines"
                      orientation="right"
                      allowDecimals={false}
                      domain={[0, (dataMax: number) => Math.ceil(dataMax * 1.2)]}
                      tick={{
                        fontSize: 11,
                        fill: '#2BB5B2',
                        fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                      }}
                      axisLine={false}
                      tickLine={false}
                      width={44}
                    />
                    <Tooltip
                      formatter={(value: unknown, name: unknown) => {
                        const label = String(name ?? '');
                        if (label.includes('Rent')) {
                          return [fmtUsd(Number(value ?? 0)), label];
                        }
                        return [`${Number(value ?? 0)} machines`, label];
                      }}
                      labelFormatter={(_, payload) =>
                        payload?.[0]?.payload?.storeName ?? ''
                      }
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#CBD5E1',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                    <Bar
                      yAxisId="rent"
                      dataKey="monthlyRent"
                      name="Monthly Rent ($)"
                      fill="#0A1628"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={44}
                    >
                      <LabelList
                        dataKey="monthlyRent"
                        position="top"
                        formatter={(v: unknown) => fmtCompactRent(Number(v ?? 0))}
                        style={{
                          fill: '#0A1628',
                          fontSize: 10,
                          fontWeight: 700,
                          fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                        }}
                      />
                    </Bar>
                    <Bar
                      yAxisId="machines"
                      dataKey="machineCount"
                      name="Total Machine Count"
                      fill="#2BB5B2"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={44}
                    >
                      <LabelList
                        dataKey="machineCount"
                        position="top"
                        style={{
                          fill: '#0F766E',
                          fontSize: 10,
                          fontWeight: 700,
                          fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                        }}
                      />
                    </Bar>
                  </BarChart>
                ) : (
                  <BarChart
                    key={`efficiency-rent-per-machine-${chartSignature}`}
                    data={metrics}
                    margin={{ top: 26, right: 20, left: 8, bottom: 12 }}
                    barCategoryGap="24%"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="storeName"
                      interval={0}
                      height={46}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                      tick={<WrappedStoreXAxisTick />}
                    />
                    <YAxis
                      domain={[0, (dataMax: number) => Math.ceil((dataMax * 1.18) / 25) * 25]}
                      tickFormatter={(v) => `$${Math.round(Number(v))}`}
                      tick={{
                        fontSize: 11,
                        fill: '#0A1628',
                        fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                      }}
                      axisLine={false}
                      tickLine={false}
                      width={64}
                    />
                    <Tooltip
                      formatter={(value: unknown) => [
                        `${fmtUsd(Number(value ?? 0))} / machine`,
                        'Monthly Rent per Machine',
                      ]}
                      labelFormatter={(_, payload) =>
                        payload?.[0]?.payload?.storeName ?? ''
                      }
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#CBD5E1',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="rentPerMachine"
                      name="Rent / Machine ($)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={52}
                    >
                      {metrics.map((entry) => (
                        <Cell key={entry.locationId} fill={barColorForVerdict(entry)} />
                      ))}
                      <LabelList
                        dataKey="rentPerMachine"
                        position="top"
                        formatter={(v: unknown) => `$${Math.round(Number(v ?? 0))}`}
                        style={{
                          fill: '#0A1628',
                          fontSize: 11,
                          fontWeight: 700,
                          fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                        }}
                      />
                    </Bar>
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          <div className="border border-slate-200 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                  <th className="py-2.5 px-3">Store</th>
                  <th className="py-2.5 px-3 text-right">Monthly Rent</th>
                  <th className="py-2.5 px-3 text-right">Machines</th>
                  <th className="py-2.5 px-3 text-right">Rent / Machine</th>
                  <th className="py-2.5 px-3 text-right">Efficiency Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {metrics.map((m) => (
                  <tr key={m.locationId} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-semibold text-[#0A1628]">{m.storeName}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0A1628]">
                      {fmtUsd(m.monthlyRent)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {m.machineCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0A1628]">
                      {m.machineCount > 0 ? `${fmtUsd(m.rentPerMachine)}/unit` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold ${
                          m.efficiencyVerdict === 'efficient'
                            ? 'bg-emerald-50 text-emerald-700'
                            : m.efficiencyVerdict === 'watch'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {m.verdictLabel}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
