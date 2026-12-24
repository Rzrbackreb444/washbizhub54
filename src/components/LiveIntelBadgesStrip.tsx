import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Flame,
  Home,
  Info,
  Pencil,
  RefreshCw,
  RotateCcw,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  CensusDemographicsResult,
  UtilityFeedMetricSource,
  UtilityRatesResult,
} from '../../shared/schemas/underwritingIntel';
import type { LiveIntelFetchStatus } from '../context/ActiveDealContext';

export interface LiveIntelBadgesStripProps {
  utilityRates: UtilityRatesResult | null;
  censusDemographics: CensusDemographicsResult | null;
  status: LiveIntelFetchStatus;
  onRetry?: () => void;
  onApplyBillRates?: (rates: { electricCentsPerKwh: number; gasDollarsPerMcf: number }) => void;
  onResetToEia?: () => void;
  variant?: 'dark' | 'light';
}

function fmtCurrency(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

function resolveMetricBadge(
  metricSource: UtilityFeedMetricSource | undefined,
  overallSource: UtilityRatesResult['source'],
  stateCode: string
): { label: string; colorClass: string } {
  const effective: UtilityFeedMetricSource =
    metricSource ??
    (overallSource === 'eia_partial_live' ? 'eia_live' : overallSource);

  switch (effective) {
    case 'eia_live':
      return { label: `EIA Live · ${stateCode}`, colorClass: 'text-emerald-400' };
    case 'eia_cached_stale':
      return { label: `EIA Cached · ${stateCode}`, colorClass: 'text-teal-300' };
    case 'user_bill_override':
      return { label: `Your Bill · ${stateCode}`, colorClass: 'text-sky-300' };
    case 'eia_published_baseline':
    default:
      return { label: `EIA Benchmark · ${stateCode}`, colorClass: 'text-[#C8A661]' };
  }
}

function formatUtilityPeriodLabel(
  period: string,
  metricSource: UtilityFeedMetricSource | undefined,
  overallSource: UtilityRatesResult['source']
): string {
  const effective =
    metricSource ??
    (overallSource === 'eia_partial_live' ? 'eia_live' : overallSource);
  if (effective === 'user_bill_override') {
    return 'Actual seller bill override';
  }
  if (/^\d{4}-\d{2}$/.test(period)) {
    return `Period ${period}`;
  }
  return period;
}

function MetricCellSkeleton({ hint }: { hint: string }) {
  return (
    <div className="space-y-1.5 pt-0.5" role="status" aria-live="polite">
      <div className="h-6 w-28 rounded wbh-skeleton-dark" aria-hidden="true" />
      <p className="text-[11px] text-slate-400 leading-snug">{hint}</p>
    </div>
  );
}

export default function LiveIntelBadgesStrip({
  utilityRates,
  censusDemographics,
  status,
  onRetry,
  onApplyBillRates,
  onResetToEia,
  variant = 'dark',
}: LiveIntelBadgesStripProps) {
  const [editingBill, setEditingBill] = useState(false);
  const [electricInput, setElectricInput] = useState('');
  const [gasInput, setGasInput] = useState('');
  const [billValidationError, setBillValidationError] = useState<string | null>(null);

  const isDark = variant === 'dark';
  const hasAnySignal =
    Boolean(utilityRates) ||
    Boolean(censusDemographics) ||
    status.utilityLoading ||
    status.censusLoading ||
    Boolean(status.utilityError) ||
    Boolean(status.censusError);

  if (!hasAnySignal) return null;

  const isLoadingAny = status.utilityLoading || status.censusLoading;
  const isFallbackUtility =
    utilityRates?.source === 'eia_published_baseline' ||
    utilityRates?.source === 'eia_partial_live' ||
    utilityRates?.source === 'eia_cached_stale';
  const isUserBillOverride = utilityRates?.source === 'user_bill_override';

  const showRefreshButton = Boolean(
    onRetry && (status.utilityError || status.censusError || isFallbackUtility)
  );

  const openBillEditor = () => {
    setElectricInput(
      utilityRates ? utilityRates.electricCentsPerKwh.toFixed(2) : '12.50'
    );
    setGasInput(utilityRates ? utilityRates.gasDollarsPerMcf.toFixed(2) : '11.00');
    setBillValidationError(null);
    setEditingBill(true);
  };

  const handleBillSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsedElec = Number(electricInput);
    const parsedGas = Number(gasInput);
    if (!Number.isFinite(parsedElec) || parsedElec <= 0 || parsedElec > 200) {
      setBillValidationError('Enter a valid commercial electric rate between 0.1 and 200 ¢/kWh.');
      return;
    }
    if (!Number.isFinite(parsedGas) || parsedGas <= 0 || parsedGas > 200) {
      setBillValidationError('Enter a valid commercial natural gas rate between 0.1 and 200 $/Mcf.');
      return;
    }
    setBillValidationError(null);
    onApplyBillRates?.({
      electricCentsPerKwh: parsedElec,
      gasDollarsPerMcf: parsedGas,
    });
    setEditingBill(false);
  };

  const electricBadge = utilityRates
    ? resolveMetricBadge(utilityRates.electricSource, utilityRates.source, utilityRates.state)
    : null;
  const gasBadge = utilityRates
    ? resolveMetricBadge(utilityRates.gasSource, utilityRates.source, utilityRates.state)
    : null;

  const containerCls = isDark
    ? 'rounded-lg bg-[#0A1628] border border-slate-800 text-white overflow-hidden'
    : 'rounded-lg bg-slate-950 border border-slate-800 text-white overflow-hidden';

  return (
    <section
      aria-label="Live EIA Commercial Utilities and U.S. Census Tract Demographics"
      data-testid="live-intel-badges-strip"
      className={containerCls}
    >
      {/* Subtle top shimmer sweep while any federal feed is still hydrating */}
      {(isLoadingAny || status.utilityAutoRetrying) && (
        <div className="h-0.5 w-full bg-slate-800 overflow-hidden" aria-hidden="true">
          <div className="h-full w-1/2 bg-[#C8A661] animate-[wbh-shimmer-slide_1.4s_ease-in-out_infinite]" />
        </div>
      )}

      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 pb-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="font-semibold text-[#C8A661]">
              {isLoadingAny ? 'Querying Live Federal Feeds' : 'Live Federal Underwriting Feeds'}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-400">
              {isLoadingAny
                ? 'Pulling real state utility tariffs & Census tract density to verify margin & pricing power'
                : 'U.S. EIA API v2 Commercial Rates & U.S. Census ACS 5-Year Tract Data'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onApplyBillRates && !editingBill && (
              <button
                type="button"
                onClick={openBillEditor}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 rounded border border-slate-700/90 hover:border-[#2BB5B2] text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
              >
                <Pencil className="w-3 h-3 text-[#2BB5B2]" aria-hidden="true" />
                <span>{isUserBillOverride ? 'Edit Bill Rates' : 'Enter Bill Rate'}</span>
              </button>
            )}

            {isUserBillOverride && onResetToEia && !editingBill && (
              <button
                type="button"
                onClick={onResetToEia}
                disabled={isLoadingAny}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 rounded border border-slate-700/90 hover:border-[#C8A661] text-xs font-medium text-slate-300 hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Reset to EIA</span>
              </button>
            )}

            {showRefreshButton && (
              <button
                type="button"
                onClick={onRetry}
                disabled={isLoadingAny}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded border border-slate-700 hover:border-[#C8A661] text-xs font-semibold text-slate-200 hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoadingAny || status.utilityAutoRetrying ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {status.utilityError || status.censusError
                    ? 'Retry Live Pull'
                    : 'Refresh Live EIA'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Optional Inline Operator Bill Override Form */}
        {editingBill && onApplyBillRates && (
          <form
            onSubmit={handleBillSubmit}
            className="rounded-md bg-slate-900/90 border border-slate-700/90 p-3 space-y-2.5"
            aria-label="Enter actual commercial utility bill rates"
          >
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[140px]">
                <label
                  htmlFor="wbh-bill-electric"
                  className="block text-[11px] font-medium text-slate-300 mb-1"
                >
                  Actual Electric (¢/kWh)
                </label>
                <input
                  id="wbh-bill-electric"
                  type="number"
                  step="0.01"
                  min="0.1"
                  max="200"
                  required
                  value={electricInput}
                  onChange={(e) => setElectricInput(e.target.value)}
                  className="w-full h-9 rounded bg-slate-950 border border-slate-700 px-2.5 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#2BB5B2]"
                />
              </div>

              <div className="flex-1 min-w-[140px]">
                <label
                  htmlFor="wbh-bill-gas"
                  className="block text-[11px] font-medium text-slate-300 mb-1"
                >
                  Actual Gas ($/Mcf)
                </label>
                <input
                  id="wbh-bill-gas"
                  type="number"
                  step="0.01"
                  min="0.1"
                  max="200"
                  required
                  value={gasInput}
                  onChange={(e) => setGasInput(e.target.value)}
                  className="w-full h-9 rounded bg-slate-950 border border-slate-700 px-2.5 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#2BB5B2]"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded bg-[#C8A661] hover:bg-[#d6b674] text-[#0A1628] text-xs font-bold transition-colors whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Apply Bill Rates</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingBill(false);
                    setBillValidationError(null);
                  }}
                  aria-label="Cancel bill rate entry"
                  className="inline-flex items-center justify-center h-9 w-9 rounded border border-slate-700 hover:border-slate-500 text-slate-300 hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {billValidationError && (
              <p className="text-xs text-amber-300">{billValidationError}</p>
            )}
          </form>
        )}

        {/* 4 Single-Elevation Tabular Federal Feed Cells (hairline dividers, zero nested card boxes) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
          {/* 1. Commercial Electric */}
          <div className="py-3 first:pt-0 sm:py-0 sm:pr-4 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-400">
                <Zap className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Commercial Electric</span>
              </span>
              {electricBadge && (
                <span
                  className={`font-mono text-[11px] font-semibold whitespace-nowrap ${electricBadge.colorClass}`}
                >
                  {electricBadge.label}
                </span>
              )}
            </div>
            {status.utilityLoading && !utilityRates ? (
              <MetricCellSkeleton hint="Pulling state ¢/kWh tariff — shapes washer power & HVAC margin" />
            ) : utilityRates ? (
              <>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {utilityRates.electricCentsPerKwh.toFixed(2)}{' '}
                  <span className="text-xs font-medium text-slate-400">¢/kWh</span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                  {formatUtilityPeriodLabel(
                    utilityRates.electricPeriod ?? utilityRates.period,
                    utilityRates.electricSource,
                    utilityRates.source
                  )}
                </div>
              </>
            ) : (
              <div className="text-xs text-amber-300 font-medium leading-snug pt-0.5">
                EIA feed unavailable
              </div>
            )}
          </div>

          {/* 2. Commercial Natural Gas */}
          <div className="py-3 sm:py-0 sm:px-4 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-400">
                <Flame className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Commercial Gas</span>
              </span>
              {gasBadge && (
                <span
                  className={`font-mono text-[11px] font-semibold whitespace-nowrap ${gasBadge.colorClass}`}
                >
                  {gasBadge.label}
                </span>
              )}
            </div>
            {status.utilityLoading && !utilityRates ? (
              <MetricCellSkeleton hint="Pulling $/Mcf gas rate — sizes 200G high-extract dryer savings" />
            ) : utilityRates ? (
              <>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  ${utilityRates.gasDollarsPerMcf.toFixed(2)}{' '}
                  <span className="text-xs font-medium text-slate-400">/Mcf</span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                  {formatUtilityPeriodLabel(
                    utilityRates.gasPeriod ?? utilityRates.period,
                    utilityRates.gasSource,
                    utilityRates.source
                  )}
                </div>
              </>
            ) : (
              <div className="text-xs text-amber-300 font-medium leading-snug pt-0.5">
                EIA feed unavailable
              </div>
            )}
          </div>

          {/* 3. Tract Renter Occupied % */}
          <div className="py-3 sm:py-0 sm:px-4 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-400">
                <Home className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                <span>Tract Renter Share</span>
              </span>
              {censusDemographics && (
                <span className="font-mono text-[11px] font-semibold text-emerald-400 whitespace-nowrap">
                  ACS Live
                </span>
              )}
            </div>
            {status.censusLoading ? (
              <MetricCellSkeleton hint="Pulling tract renter % — #1 driver of daily turns & exit multiple" />
            ) : censusDemographics ? (
              <>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {censusDemographics.renterOccupiedPct.toFixed(1)}%
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                  Tract {censusDemographics.tractFips} ·{' '}
                  {censusDemographics.totalHousingUnits.toLocaleString('en-US')} units
                </div>
              </>
            ) : (
              <div className="text-xs text-amber-300 font-medium leading-snug pt-0.5">
                Live Census tract unavailable
              </div>
            )}
          </div>

          {/* 4. Median Household Income */}
          <div className="py-3 last:pb-0 sm:py-0 sm:pl-4 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-400">
                <Users className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                <span>Median Income</span>
              </span>
              {censusDemographics && (
                <span className="font-mono text-[11px] font-semibold text-emerald-400 whitespace-nowrap">
                  {censusDemographics.vintage.replace('ACS 5-Year ', 'ACS ')}
                </span>
              )}
            </div>
            {status.censusLoading ? (
              <MetricCellSkeleton hint="Pulling tract income — sets Wash-Dry-Fold & vend ceiling" />
            ) : censusDemographics ? (
              <>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {fmtCurrency(censusDemographics.medianHouseholdIncome)}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  Avg HH Size {censusDemographics.avgHouseholdSize.toFixed(2)}
                </div>
              </>
            ) : (
              <div className="text-xs text-amber-300 font-medium leading-snug pt-0.5">
                Live Census tract unavailable
              </div>
            )}
          </div>
        </div>

        {/* Transparent Informational Note when EIA Benchmark / Cached / Partial Fallback is active */}
        {utilityRates?.fallbackNote && !status.utilityError && (
          <div className="border-t border-slate-800/90 pt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
            <div className="flex items-start gap-2 min-w-0">
              <Info
                className="w-3.5 h-3.5 text-[#C8A661] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span className="leading-snug">{utilityRates.fallbackNote}</span>
            </div>
            {status.utilityAutoRetrying && (
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#C8A661] whitespace-nowrap shrink-0">
                <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
                <span>Auto-retrying live EIA…</span>
              </span>
            )}
          </div>
        )}

        {/* Explicit Informational / Fallback Details (suppresses raw upstream HTTP 403/5xx strings) */}
        {(status.utilityError || status.censusError) && (
          <div className="border-t border-slate-800 pt-3 text-xs text-amber-200 space-y-1.5">
            {status.utilityError && (
              <div className="flex items-start gap-2" data-testid="eia-utility-fallback-notice">
                <AlertTriangle
                  className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-semibold text-amber-100">EIA Rates:</strong>{' '}
                  {/HTTP\s*(401|403|429|5\d\d)|EIA API responded|EIA_API_KEY|forbidden|access denied/i.test(
                    status.utilityError
                  )
                    ? 'Live federal EIA utility feed is temporarily unavailable — using published state commercial benchmarks. You can enter your actual utility bill rate above.'
                    : status.utilityError}
                </span>
              </div>
            )}
            {status.censusError && (
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-semibold text-amber-100">Census ACS:</strong>{' '}
                  {status.censusError}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
