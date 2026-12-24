import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  FileDown,
  FileSpreadsheet,
  Mail,
  PieChart as PieChartIcon,
  Send,
  Table2,
  TrendingUp,
} from 'lucide-react';
import {
  pctOfBase,
  type BovValuationInput,
  type BovValuationResult,
} from '../engines/bov-valuation-engine';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';

export interface BovVisualChartsProps {
  input: BovValuationInput;
  result: BovValuationResult;
  packet?: ParsedDealPacket | null;
  onDownloadExcel: () => void;
  onDownloadCsv: () => void;
  onDownloadPdf: () => void;
  onShareWithNick: () => void;
  onEmailBovToAnyone?: () => void;
  lastExportMessage?: string | null;
  hideActionBar?: boolean;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const SEASONAL_WEIGHTS = [
  0.085, 0.079, 0.084, 0.087, 0.082, 0.085, 0.084, 0.083, 0.085, 0.081, 0.081, 0.084,
];

function fmtUsd(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(val));
}

function fmtK(val: number): string {
  if (Math.abs(val) >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (Math.abs(val) >= 1_000) return `$${Math.round(val / 1_000)}k`;
  return `$${Math.round(val)}`;
}

const DONUT_COLORS = ['#0A1628', '#1B7A78', '#C8A661', '#64748B', '#10B981'];

export default function BovVisualCharts({
  input,
  result,
  packet = null,
  onDownloadExcel,
  onDownloadCsv,
  onDownloadPdf,
  onShareWithNick,
  onEmailBovToAnyone,
  lastExportMessage = null,
  hideActionBar = false,
}: BovVisualChartsProps) {
  // Chart 1: Monthly Revenue vs. Expenses & Net Cash Flow
  const monthlyChartData = useMemo(() => {
    if (packet && packet.monthlyPnl.rows.length > 0) {
      return packet.monthlyPnl.rows.map((r) => ({
        month: r.month.slice(0, 3),
        revenue: Math.round(r.revenue),
        expenses: Math.round(r.totalExpenses),
        net: Math.round(r.netIncome),
      }));
    }

    // ZERO-INVENTION: no revenue floor — $0 entered gross renders $0 months,
    // never an invented $12,000/yr curve next to zeroed form inputs.
    const gross = Math.max(0, input.annualGrossRevenue);
    const totalExp = Math.max(0, gross - input.sellerReportedSde);
    return MONTH_SHORT.map((m, idx) => {
      const w = SEASONAL_WEIGHTS[idx];
      const rev = Math.round(gross * w);
      const exp = Math.round(totalExp * (0.5 / 12 + 0.5 * w));
      return {
        month: m,
        revenue: rev,
        expenses: exp,
        net: Math.max(0, rev - exp),
      };
    });
  }, [packet, input.annualGrossRevenue, input.sellerReportedSde]);

  // Chart 2: Expense Ratio Breakdown Donut vs. Laundromat Doctrine Benchmarks
  const expenseDonutData = useMemo(() => {
    // Percent slices go through pctOfBase (0 on zero gross, capped 999.9):
    // raw SDE-over-gross division printed 13800000.0% for SDE $138k on $1 gross.
    const gross = Math.max(0, input.annualGrossRevenue);
    const rent = input.dealStructure === 'business_and_real_estate' ? 0 : input.annualRent;
    const utilities = input.annualUtilities;
    const payroll = input.attendantPayrollAnnual;
    const repairsAndOther =
      packet && packet.monthlyPnl.annualizedTotals.totalExpenses > 0
        ? Math.max(
            0,
            packet.monthlyPnl.annualizedTotals.repairs +
              packet.monthlyPnl.annualizedTotals.insurance +
              packet.monthlyPnl.annualizedTotals.security +
              packet.monthlyPnl.annualizedTotals.internet +
              packet.monthlyPnl.annualizedTotals.otherExpenses
          )
        : Math.max(0, gross - input.sellerReportedSde - rent - utilities - payroll);
    const netSde = Math.max(0, input.sellerReportedSde);

    return [
      {
        name: 'Rent / NNN',
        value: Math.round(rent),
        pct: Number(pctOfBase(rent, gross).toFixed(1)),
        benchmark: 'Target ≤ 20%',
        color: DONUT_COLORS[0],
      },
      {
        name: 'Utilities',
        value: Math.round(utilities),
        pct: Number(pctOfBase(utilities, gross).toFixed(1)),
        benchmark: 'Doctrine 14–25%',
        color: DONUT_COLORS[1],
      },
      {
        name: 'Payroll',
        value: Math.round(payroll),
        pct: Number(pctOfBase(payroll, gross).toFixed(1)),
        benchmark: 'Typical 10–18%',
        color: DONUT_COLORS[2],
      },
      {
        name: 'Repairs & Ops',
        value: Math.round(repairsAndOther),
        pct: Number(pctOfBase(repairsAndOther, gross).toFixed(1)),
        benchmark: '6% CapEx Reserve',
        color: DONUT_COLORS[3],
      },
      {
        name: 'Seller Net (SDE)',
        value: Math.round(netSde),
        pct: Number(pctOfBase(netSde, gross).toFixed(1)),
        benchmark: 'Strong ≥ 32%',
        color: DONUT_COLORS[4],
      },
    ].filter((slice) => slice.value > 0);
  }, [input, packet]);

  // Chart 3: Valuation Bridge Waterfall (As-Is → Lease Lift → Vend/WDF Lift → Exit-Optimized vs Replacement Cost)
  const bridgeData = useMemo(() => {
    const leaseLever = result.upsideSimulator.levers.find((l) => l.id === 'lease_extension');
    const vendLever = result.upsideSimulator.levers.find((l) => l.id === 'vend_optimization');
    const wdfLever = result.upsideSimulator.levers.find((l) => l.id === 'wdf_scale');

    const leaseLift = leaseLever?.applicable ? leaseLever.exitPriceLiftUsd : 0;
    const opsLift =
      (vendLever?.applicable ? vendLever.exitPriceLiftUsd : 0) +
      (wdfLever?.applicable ? wdfLever.exitPriceLiftUsd : 0);

    const bars: Array<{ label: string; value: number; fill: string; note: string }> = [
      {
        label: 'As-Is BOV',
        value: result.asIsTarget,
        fill: '#0A1628',
        note: `${result.impliedMultiple.toFixed(2)}x Recast SDE`,
      },
      {
        label: 'Max SBA Loan',
        value: result.dscrMathAudit.loanAmountUsd,
        fill: '#1D3461',
        note: `${Math.max(0, Math.round(100 - result.dscrMathAudit.downPaymentPct))}% LTV${result.dscrMathAudit.sbaStatutoryCapApplied ? ' · $5M Cap' : ''} · ${result.dscrMathAudit.dscr.toFixed(2)}x DSCR`,
      },
    ];

    if (leaseLift > 0) {
      bars.push({
        label: '+Lease Fix',
        value: result.asIsTarget + leaseLift,
        fill: '#C8A661',
        note: `+${fmtK(leaseLift)} SBA unlock`,
      });
    }

    if (opsLift > 0) {
      bars.push({
        label: '+Vend/WDF',
        value: Math.min(result.exitOptimizedTarget, result.asIsTarget + leaseLift + opsLift),
        fill: '#1B7A78',
        note: `+${fmtK(opsLift)} pricing/WDF lift`,
      });
    }

    bars.push({
      label: 'Exit Target',
      value: result.exitOptimizedTarget,
      fill: '#059669',
      note: `${result.exitOptimizedMultiple.toFixed(2)}x Optimized`,
    });

    const replacementCost = packet?.equipmentSchedule.totalReplacementCost ?? 0;
    if (replacementCost > 0) {
      bars.push({
        label: 'New Build',
        value: Math.round(replacementCost),
        fill: '#64748B',
        note: 'Turnkey replacement quote',
      });
    }

    return bars;
  }, [result, packet]);

  const isParsedPnl = Boolean(packet && packet.monthlyPnl.rows.length > 0);

  return (
    <section
      data-testid="bov-visual-charts-section"
      aria-labelledby="bov-charts-heading"
      className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
    >
      {/* Top Bar + Optional 1-Click Export Action Bar */}
      <div className="px-5 py-4 bg-[#F8FAFC] border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#9E7C38]">
            {hideActionBar
              ? 'Interactive Financial & Valuation Charts'
              : 'Interactive Underwriting Charts & Institutional Workbook Export'}
          </div>
          <h3 id="bov-charts-heading" className="text-base sm:text-lg font-extrabold text-[#0A1628]">
            Cash Flow Trends, Expense Ratios &amp; Valuation Bridge
          </h3>
        </div>

        {/* 1-Click Action Bar */}
        {!hideActionBar && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="bov-export-xlsx-btn"
              onClick={onDownloadExcel}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
              <span>Download Excel Workbook (.xlsx)</span>
            </button>

            <button
              type="button"
              data-testid="bov-export-csv-btn"
              onClick={onDownloadCsv}
              className="min-h-[40px] px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Table2 className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              data-testid="bov-export-pdf-bar-btn"
              onClick={onDownloadPdf}
              className="min-h-[40px] px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              <span>Branded PDF</span>
            </button>

            {onEmailBovToAnyone && (
              <button
                type="button"
                data-testid="bov-email-anyone-btn"
                onClick={onEmailBovToAnyone}
                className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#1B7A78] hover:bg-[#14615F] text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Email BOV to Anyone</span>
              </button>
            )}

            <button
              type="button"
              data-testid="bov-share-nick-btn"
              onClick={onShareWithNick}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Share Packet to Nick</span>
            </button>
          </div>
        )}
      </div>

      {!hideActionBar && lastExportMessage && (
        <div className="px-5 py-2 bg-emerald-50 border-b border-emerald-200 text-xs font-semibold text-emerald-900">
          {lastExportMessage}
        </div>
      )}

      {/* 3 Interactive Charts Grid */}
      <div className="p-5 sm:p-6 grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* CHART 1: Monthly Revenue vs. Expenses & Net Cash Flow (5 cols) */}
        <div className="xl:col-span-5 rounded-xl border border-slate-200 bg-[#F8FAFC]/60 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-[#0A1628] flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                <span>Monthly Revenue, Expenses &amp; Net Cash Flow</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isParsedPnl
                  ? `Extracted ${packet!.monthlyPnl.monthsReported}-month P&L${packet!.monthlyPnl.isPartialYear ? ` (${packet!.monthlyPnl.missingMonths.join(', ')} blank)` : ''}`
                  : 'Seasonalized 12-month operating curve from your BOV inputs'}
              </p>
            </div>
          </div>

          <div className="h-56 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthlyChartData} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis tickFormatter={fmtK} tick={{ fontSize: 10, fill: '#475569' }} />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    fmtUsd(Number(value) || 0),
                    String(name),
                  ]}
                  contentStyle={{
                    borderRadius: 8,
                    borderColor: '#CBD5E1',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="revenue" name="Gross Revenue" fill="#0A1628" radius={[3, 3, 0, 0]} maxBarSize={22} />
                <Bar dataKey="expenses" name="Operating Exp." fill="#94A3B8" radius={[3, 3, 0, 0]} maxBarSize={22} />
                <Line
                  type="monotone"
                  dataKey="net"
                  name="Net Cash Flow"
                  stroke="#059669"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#059669' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* CHART 2: Expense Ratio Breakdown Donut vs. Doctrine Benchmarks (3 cols) */}
        <div className="xl:col-span-3 rounded-xl border border-slate-200 bg-[#F8FAFC]/60 p-4 space-y-3">
          <div>
            <div className="text-xs font-extrabold text-[#0A1628] flex items-center gap-1.5">
              <PieChartIcon className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>Expense Ratio vs. Doctrine</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Share of gross revenue per category
            </p>
          </div>

          <div className="h-40 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={expenseDonutData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={38}
                  outerRadius={62}
                  paddingAngle={2}
                >
                  {expenseDonutData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    fmtUsd(Number(value) || 0),
                    String(name),
                  ]}
                  contentStyle={{
                    borderRadius: 8,
                    borderColor: '#CBD5E1',
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-1 text-[11px]">
            {expenseDonutData.map((slice) => (
              <div key={slice.name} className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: slice.color }}
                  />
                  <span className="font-semibold text-[#0A1628] truncate">{slice.name}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                  <span className="font-bold text-[#0A1628]">{slice.pct}%</span>
                  <span className="text-[10px] text-slate-500 hidden sm:inline">
                    {slice.benchmark}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CHART 3: Valuation Bridge Waterfall vs. Replacement Cost (4 cols) */}
        <div className="xl:col-span-4 rounded-xl border border-slate-200 bg-[#F8FAFC]/60 p-4 space-y-3">
          <div>
            <div className="text-xs font-extrabold text-[#0A1628] flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>Valuation Bridge &amp; Replacement Cost</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              As-Is Value → Pre-Listing Fixes → Exit Target
              {packet?.equipmentSchedule.totalReplacementCost ? ' vs. New Build' : ''}
            </p>
          </div>

          <div className="h-56 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bridgeData} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis tickFormatter={fmtK} tick={{ fontSize: 10, fill: '#475569' }} />
                <Tooltip
                  formatter={(value: unknown) => [fmtUsd(Number(value) || 0), 'Valuation']}
                  contentStyle={{
                    borderRadius: 8,
                    borderColor: '#CBD5E1',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={36}>
                  {bridgeData.map((entry) => (
                    <Cell key={entry.label} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 4-Tab Excel Workbook Contents Preview Strip */}
      <div className="px-5 py-3 bg-[#0A1628] text-slate-200 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-bold text-[#C8A661] uppercase tracking-wider">
            4-Tab .XLSX Workbook Includes:
          </span>
          <span>1. Executive BOV Summary</span>
          <span>2. Monthly P&amp;L &amp; Recast SDE</span>
          <span>3. Equipment &amp; Replacement Cost</span>
          <span>4. 10-API Market &amp; Utility Audit</span>
        </div>
      </div>
    </section>
  );
}
