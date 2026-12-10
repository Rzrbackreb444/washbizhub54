import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Droplets,
  Lock,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import {
  MAX_WORKING_CAPITAL_DOLLARS,
  MIN_WORKING_CAPITAL_DOLLARS,
  type SbaUnderwritingGuardrails,
} from '../engines/sba-guardrails';
import { ClickableMetric } from './MetricInspector';

interface SbaGuardrailsPanelProps {
  guardrails: SbaUnderwritingGuardrails;
  workingCapitalReserve: number;
  onChangeWorkingCapitalReserve?: (nextAmount: number) => void;
  monthlyWaterSewerBill?: number;
  monthlyGasElectricBill?: number;
  onChangeUtilityBills?: (patch: {
    monthlyWaterSewerBill?: number;
    monthlyGasElectricBill?: number;
  }) => void;
  compact?: boolean;
  isProLocked?: boolean;
  onRequestUpgrade?: (
    featureLabel: string,
    preferredTier?: 'pro_monthly' | 'broker_elite'
  ) => void;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function SbaGuardrailsPanel({
  guardrails,
  workingCapitalReserve,
  onChangeWorkingCapitalReserve,
  monthlyWaterSewerBill,
  monthlyGasElectricBill,
  onChangeUtilityBills,
  compact = false,
  isProLocked = false,
  onRequestUpgrade,
}: SbaGuardrailsPanelProps) {
  const { rentToRevenue, utilityReality, trueCashToClose, leaseHardStop } = guardrails;

  const rentStatusColor =
    rentToRevenue.tone === 'green'
      ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
      : rentToRevenue.tone === 'yellow'
        ? 'text-amber-900 bg-amber-50 border-amber-200'
        : 'text-red-900 bg-red-50 border-red-200';

  const rentBarColor =
    rentToRevenue.tone === 'green'
      ? 'bg-emerald-600'
      : rentToRevenue.tone === 'yellow'
        ? 'bg-amber-500'
        : 'bg-red-600';

  const utilityStatusColor =
    utilityReality.tone === 'green'
      ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
      : utilityReality.tone === 'yellow'
        ? 'text-amber-900 bg-amber-50 border-amber-200'
        : 'text-red-900 bg-red-50 border-red-200';

  return (
    <section
      aria-label="Bank-Grade SBA Underwriting Guardrails"
      className={`bg-white border border-slate-200 rounded-lg ${
        compact ? 'p-4 sm:p-5 space-y-3.5' : 'p-5 space-y-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-sm font-bold text-[#1B365D]">
            Bank-Grade SBA Underwriting Guardrails
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Live lender compliance checks synced across underwriting, deal dossiers, and PDF exports.
          </p>
        </div>
        <span className="text-[11px] font-mono text-slate-500 tabular-nums">
          6 Live Doctrine &amp; SBA Checks
        </span>
      </div>

      {/* High-Contrast SBA 10-Year Lease-Horizon Hard Stop Banner when Triggered */}
      {leaseHardStop.triggered && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md bg-red-50 border border-red-300 px-3.5 py-2.5 text-xs text-red-950"
        >
          <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <div className="font-bold text-red-900">{leaseHardStop.badgeLabel}</div>
            <div className="text-[11px] text-red-800">{leaseHardStop.detail}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* 1. Rent-to-Revenue Ratio Guardrail */}
        <div className="rounded-md border border-slate-200 bg-[#F9FBFD] p-3.5 flex flex-col justify-between gap-2.5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
                <Building2 className="w-3.5 h-3.5 text-[#2BB3A3] shrink-0" aria-hidden="true" />
                <span>Rent-to-Revenue Ratio</span>
              </div>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded border ${rentStatusColor}`}
              >
                {rentToRevenue.badgeLabel}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <ClickableMetric
                metricKey="rent_to_revenue"
                surface="light"
                className="font-mono text-xl font-extrabold tabular-nums text-[#0A1628]"
                value={`${rentToRevenue.ratioPercent.toFixed(1)}%`}
              />
              <span className="text-[11px] font-mono text-slate-500">
                Target ≤ 20% · Max 25%
              </span>
            </div>

            <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                style={{ width: `${Math.min(100, (rentToRevenue.ratioPercent / 35) * 100)}%` }}
                className={`h-full transition-all ${rentBarColor}`}
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-600 leading-relaxed">{rentToRevenue.detail}</p>
        </div>

        {/* 2. Utility / Water-Bill Reality Check */}
        <div className="rounded-md border border-slate-200 bg-[#F9FBFD] p-3.5 flex flex-col justify-between gap-2.5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
                <Droplets className="w-3.5 h-3.5 text-[#2BB3A3] shrink-0" aria-hidden="true" />
                <span>Utility / Water-Bill Reality Check</span>
              </div>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded border ${utilityStatusColor}`}
              >
                {utilityReality.badgeLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <ClickableMetric
                  metricKey="utility_variance"
                  surface="light"
                  className="font-mono text-xl font-extrabold tabular-nums text-[#0A1628]"
                  value={`${utilityReality.utilityToRevenuePercent.toFixed(1)}%`}
                />
                <span className="text-xs font-mono font-medium text-slate-500">
                  ({fmtUsd(utilityReality.monthlyUtilitiesTotal)}/mo)
                </span>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-600">
                Implied: {fmtUsd(utilityReality.impliedMonthlyGross)}/mo
              </span>
            </div>

            {onChangeUtilityBills &&
              typeof monthlyWaterSewerBill === 'number' &&
              typeof monthlyGasElectricBill === 'number' && (
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Water &amp; Sewer ($/mo)
                    </label>
                    {isProLocked ? (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestUpgrade?.('Water-Bill Reality Check Calibration', 'pro_monthly')
                        }
                        className="w-full min-h-[40px] lg:min-h-[32px] px-2.5 py-1.5 lg:px-2 lg:py-1 rounded border border-[#C8A661]/50 bg-amber-50/50 text-left text-xs font-mono tabular-nums text-slate-600 inline-flex items-center justify-between"
                      >
                        <span>{fmtUsd(monthlyWaterSewerBill)}</span>
                        <Lock className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                      </button>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        max={40_000}
                        step={100}
                        aria-label="Monthly Water and Sewer bill"
                        value={monthlyWaterSewerBill}
                        onChange={(e) =>
                          onChangeUtilityBills({
                            monthlyWaterSewerBill: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full min-h-[40px] lg:min-h-[32px] px-2.5 py-1.5 lg:px-2 lg:py-1 text-xs font-mono tabular-nums text-[#1B365D] bg-white border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-[#2BB3A3]"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      Gas &amp; Electric ($/mo)
                    </label>
                    {isProLocked ? (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestUpgrade?.('Water-Bill Reality Check Calibration', 'pro_monthly')
                        }
                        className="w-full min-h-[40px] lg:min-h-[32px] px-2.5 py-1.5 lg:px-2 lg:py-1 rounded border border-[#C8A661]/50 bg-amber-50/50 text-left text-xs font-mono tabular-nums text-slate-600 inline-flex items-center justify-between"
                      >
                        <span>{fmtUsd(monthlyGasElectricBill)}</span>
                        <Lock className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                      </button>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        max={40_000}
                        step={100}
                        aria-label="Monthly Gas and Electric bill"
                        value={monthlyGasElectricBill}
                        onChange={(e) =>
                          onChangeUtilityBills({
                            monthlyGasElectricBill: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full min-h-[40px] lg:min-h-[32px] px-2.5 py-1.5 lg:px-2 lg:py-1 text-xs font-mono tabular-nums text-[#1B365D] bg-white border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-[#2BB3A3]"
                      />
                    )}
                  </div>
                </div>
              )}
          </div>

          <p className="text-[11px] text-slate-600 leading-relaxed">{utilityReality.detail}</p>
        </div>

        {/* 3. True Cash to Close Breakdown */}
        <div className="rounded-md border border-slate-200 bg-[#F9FBFD] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
              <Wallet className="w-3.5 h-3.5 text-[#2BB3A3] shrink-0" aria-hidden="true" />
              <span>True Cash to Close Breakdown</span>
            </div>
            <ClickableMetric
              metricKey="true_cash_to_close"
              surface="light"
              className="font-mono text-base font-extrabold tabular-nums text-[#0A1628]"
              value={fmtUsd(trueCashToClose.totalTrueCashToClose)}
            />
          </div>

          <dl className="space-y-1.5 text-xs border-t border-slate-200/80 pt-2">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600">Down Payment (Equity Injection)</dt>
              <dd className="font-mono font-semibold tabular-nums text-slate-900">
                {fmtUsd(trueCashToClose.downPayment)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600">
                SBA Guarantee Fee (3.0% of {trueCashToClose.sbaGuaranteedSharePercent}% guar.)
              </dt>
              <dd className="font-mono font-semibold tabular-nums text-slate-900">
                {fmtUsd(trueCashToClose.sbaGuaranteeFee)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600">Est. Closing Costs (2.0% of loan, min $8k)</dt>
              <dd className="font-mono font-semibold tabular-nums text-slate-900">
                {fmtUsd(trueCashToClose.estimatedClosingCosts)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-600">Initial Working Capital ($10k–$25k)</dt>
              <dd className="font-mono font-semibold tabular-nums text-slate-900">
                {fmtUsd(trueCashToClose.initialWorkingCapital)}
              </dd>
            </div>
          </dl>

          {onChangeWorkingCapitalReserve && (
            <div className="pt-1 border-t border-slate-200/70">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <label htmlFor={compact ? 'wc-slider-compact' : 'wc-slider-full'}>
                  Adjust Initial Working Capital
                </label>
                <span className="font-mono font-semibold tabular-nums text-[#1B365D]">
                  {fmtUsd(workingCapitalReserve)}
                </span>
              </div>
              <input
                id={compact ? 'wc-slider-compact' : 'wc-slider-full'}
                type="range"
                min={MIN_WORKING_CAPITAL_DOLLARS}
                max={MAX_WORKING_CAPITAL_DOLLARS}
                step={1_000}
                value={workingCapitalReserve}
                onChange={(e) => onChangeWorkingCapitalReserve(Number(e.target.value))}
                className="w-full accent-[#1B365D] cursor-pointer mt-1"
              />
            </div>
          )}
        </div>

        {/* 4. SBA 10-Year Lease-Horizon Hard Stop */}
        <div
          className={`rounded-md border p-3.5 flex flex-col justify-between gap-2.5 ${
            leaseHardStop.triggered
              ? 'bg-red-50/80 border-red-300'
              : 'bg-[#F9FBFD] border-slate-200'
          }`}
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
                {leaseHardStop.triggered ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-emerald-700 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span>SBA 10-Year Lease-Horizon Check</span>
              </div>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                  leaseHardStop.triggered
                    ? 'bg-red-700 text-white border-red-800'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {leaseHardStop.badgeLabel}
              </span>
            </div>

            <div className="font-mono text-lg font-extrabold tabular-nums text-[#0A1628]">
              <ClickableMetric
                metricKey="lease_horizon"
                surface="light"
                className="font-mono text-lg font-extrabold tabular-nums text-[#0A1628]"
                value={
                  leaseHardStop.realEstateIncluded
                    ? 'Owner-Occupied (25-Yr SBA)'
                    : `${leaseHardStop.remainingLeaseYears} yrs remaining (incl. options)`
                }
              />
            </div>
          </div>

          <p
            className={`text-[11px] leading-relaxed ${
              leaseHardStop.triggered ? 'text-red-900 font-medium' : 'text-slate-600'
            }`}
          >
            {leaseHardStop.detail}
          </p>
        </div>

        {/* 5. SBA SOP 50 10 8.1 (Effective October 1, 2026) */}
        <div
          className={`rounded-md border p-3.5 flex flex-col justify-between gap-2.5 ${
            guardrails.sbaSop501081.tone === 'red'
              ? 'bg-red-50/80 border-red-300'
              : guardrails.sbaSop501081.tone === 'yellow'
                ? 'bg-amber-50/70 border-amber-200'
                : 'bg-[#F9FBFD] border-slate-200'
          }`}
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
                {guardrails.sbaSop501081.compliant ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" aria-hidden="true" />
                )}
                <span>SBA SOP 50 10 8.1 (Eff. Oct 1, 2026)</span>
              </div>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                  guardrails.sbaSop501081.tone === 'green'
                    ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                    : guardrails.sbaSop501081.tone === 'yellow'
                      ? 'text-amber-900 bg-amber-50 border-amber-200'
                      : 'text-red-900 bg-red-50 border-red-200'
                }`}
              >
                {guardrails.sbaSop501081.badgeLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono tabular-nums">
              <span className="text-base font-extrabold text-[#0A1628]">
                {guardrails.sbaSop501081.downPaymentPercent.toFixed(0)}% Equity ·{' '}
                {guardrails.sbaSop501081.dscr.toFixed(2)}x DSCR
              </span>
              <span className="text-[11px] text-slate-500">Floor: 10% · 1.25x</span>
            </div>
          </div>

          <p className="text-[11px] text-slate-600 leading-relaxed">
            {guardrails.sbaSop501081.detail}
          </p>
        </div>

        {/* 6. Recast Net & Payback Test */}
        <div
          className={`rounded-md border p-3.5 flex flex-col justify-between gap-2.5 ${
            guardrails.recastPayback.tone === 'red'
              ? 'bg-red-50/80 border-red-300'
              : guardrails.recastPayback.tone === 'yellow'
                ? 'bg-amber-50/70 border-amber-200'
                : 'bg-[#F9FBFD] border-slate-200'
          }`}
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
                <Wallet className="w-3.5 h-3.5 text-[#2BB3A3] shrink-0" aria-hidden="true" />
                <span>Recast Net &amp; Payback Test</span>
              </div>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                  guardrails.recastPayback.tone === 'green'
                    ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                    : guardrails.recastPayback.tone === 'yellow'
                      ? 'text-amber-900 bg-amber-50 border-amber-200'
                      : 'text-red-900 bg-red-50 border-red-200'
                }`}
              >
                {guardrails.recastPayback.badgeLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono tabular-nums">
              <span className="text-base font-extrabold text-[#0A1628]">
                {guardrails.recastPayback.paybackYears !== null
                  ? `${guardrails.recastPayback.paybackYears.toFixed(1)} yrs payback`
                  : 'N/A'}
              </span>
              <span className="text-[11px] text-slate-500">
                {guardrails.recastPayback.realEstateIncluded
                  ? 'vs. Owned Real Estate'
                  : `vs. ${guardrails.recastPayback.guaranteedLeaseYears} yrs lease`}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-slate-600 leading-relaxed">
            {guardrails.recastPayback.detail}
          </p>
        </div>
      </div>

      {/* Critical CLEANBI Red-Flag Caps (Laundromat Doctrine Enforcement) */}
      {guardrails.cleanbiCaps.capsTriggered.length > 0 && (
        <div
          role="status"
          className="rounded-md bg-amber-50/90 border border-amber-300 px-3.5 py-3 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>Doctrine CLEANBI™ Red-Flag Cap Active</span>
            </div>
            <span className="font-mono text-xs font-extrabold tabular-nums text-amber-950">
              Effective Score Capped at {guardrails.cleanbiCaps.cappedScore}/100 (Grade{' '}
              {guardrails.cleanbiCaps.effectiveGrade})
            </span>
          </div>
          <ul className="space-y-1 text-[11px] text-amber-900">
            {guardrails.cleanbiCaps.capsTriggered.map((cap) => (
              <li key={cap.id} className="flex flex-wrap items-baseline justify-between gap-2">
                <span>
                  <strong className="font-semibold">{cap.ruleLabel}:</strong> {cap.explanation}
                </span>
                <span className="font-mono font-bold shrink-0">{cap.actualValueLabel}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
