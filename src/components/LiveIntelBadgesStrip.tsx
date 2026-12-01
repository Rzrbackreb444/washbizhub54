import { AlertTriangle, Flame, Home, RefreshCw, Users, Zap } from 'lucide-react';
import type {
  CensusDemographicsResult,
  UtilityRatesResult,
} from '../../shared/schemas/underwritingIntel';
import type { LiveIntelFetchStatus } from '../context/ActiveDealContext';

export interface LiveIntelBadgesStripProps {
  utilityRates: UtilityRatesResult | null;
  censusDemographics: CensusDemographicsResult | null;
  status: LiveIntelFetchStatus;
  onRetry?: () => void;
  variant?: 'dark' | 'light';
}

function fmtCurrency(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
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
  variant = 'dark',
}: LiveIntelBadgesStripProps) {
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
      {isLoadingAny && (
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

          {onRetry && (status.utilityError || status.censusError) && (
            <button
              type="button"
              onClick={onRetry}
              disabled={isLoadingAny}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded border border-slate-700 hover:border-[#C8A661] text-xs font-semibold text-slate-200 hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoadingAny ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Retry Live Pull</span>
            </button>
          )}
        </div>

        {/* 4 Single-Elevation Tabular Federal Feed Cells (hairline dividers, zero nested card boxes) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
          {/* 1. Commercial Electric */}
          <div className="py-3 first:pt-0 sm:py-0 sm:pr-4 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-400">
                <Zap className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Commercial Electric</span>
              </span>
              {utilityRates && (
                <span className="font-mono text-[11px] font-semibold text-emerald-400 whitespace-nowrap">
                  EIA · {utilityRates.state}
                </span>
              )}
            </div>
            {status.utilityLoading ? (
              <MetricCellSkeleton hint="Pulling state ¢/kWh tariff — shapes washer power & HVAC margin" />
            ) : utilityRates ? (
              <>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {utilityRates.electricCentsPerKwh.toFixed(2)}{' '}
                  <span className="text-xs font-medium text-slate-400">¢/kWh</span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  Period {utilityRates.period}
                </div>
              </>
            ) : (
              <div className="text-xs text-amber-300 font-medium leading-snug pt-0.5">
                Live EIA feed unavailable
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
              {utilityRates && (
                <span className="font-mono text-[11px] font-semibold text-emerald-400 whitespace-nowrap">
                  EIA · {utilityRates.state}
                </span>
              )}
            </div>
            {status.utilityLoading ? (
              <MetricCellSkeleton hint="Pulling $/Mcf gas rate — sizes 200G high-extract dryer savings" />
            ) : utilityRates ? (
              <>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  ${utilityRates.gasDollarsPerMcf.toFixed(2)}{' '}
                  <span className="text-xs font-medium text-slate-400">/Mcf</span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  Period {utilityRates.period}
                </div>
              </>
            ) : (
              <div className="text-xs text-amber-300 font-medium leading-snug pt-0.5">
                Live EIA feed unavailable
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

        {/* Explicit Fail-Loud Error Details (never silently fabricated) */}
        {(status.utilityError || status.censusError) && (
          <div className="border-t border-slate-800 pt-3 text-xs text-amber-200 space-y-1.5">
            {status.utilityError && (
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>
                  <strong className="font-semibold text-amber-100">EIA Rates:</strong>{' '}
                  {status.utilityError}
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
