import { useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  Columns3,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeComparisonWinners,
  MAX_COMPARED_STORES,
  type ComparedStoreRecord,
  type ComparisonMetricKey,
} from '../utils/comparedStores';

export interface StoreComparisonDrawerProps {
  open: boolean;
  onClose: () => void;
  stores: readonly ComparedStoreRecord[];
  activeAddress?: string | null;
  onSelectStore?: (store: ComparedStoreRecord) => void;
  onReturnToOriginalSubject?: () => void;
  onRemoveStore?: (storeId: string) => void;
  onClearAll?: () => void;
}

function fmtUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

function fmtCompactUsd(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(value / 1_000)}k`;
}

export default function StoreComparisonDrawer({
  open,
  onClose,
  stores,
  activeAddress,
  onSelectStore,
  onReturnToOriginalSubject,
  onRemoveStore,
  onClearAll,
}: StoreComparisonDrawerProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const winners = useMemo(() => computeComparisonWinners(stores), [stores]);

  if (!open) return null;

  const normalizedActive = (activeAddress ?? '').trim().toLowerCase();

  function isWinner(metric: ComparisonMetricKey, storeId: string): boolean {
    return winners[metric]?.winnerIds.includes(storeId) ?? false;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-comparison-drawer-title"
      data-testid="store-comparison-drawer"
      className="fixed inset-0 z-50 flex justify-end"
    >
      <div
        className="fixed inset-0 bg-[#040914]/75 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-5xl h-full bg-white text-[#0A1628] shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden">
        {/* Top Industrial Navy Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#0A1628] text-white border-b border-[#C8A661]/40 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
              <Columns3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                Side-by-Side Underwriting Comparison ({stores.length}/{MAX_COMPARED_STORES})
              </span>
            </div>
            <h2
              id="store-comparison-drawer-title"
              className="text-base sm:text-lg font-extrabold tracking-tight text-white truncate mt-0.5"
            >
              Subject Store vs. Analyzed Competitors
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onReturnToOriginalSubject && stores.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onReturnToOriginalSubject();
                  onClose();
                }}
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to Subject Store</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close store comparison drawer"
              className="min-h-[40px] min-w-[40px] rounded-md border border-slate-700 bg-[#0F172A] hover:bg-[#162542] text-slate-200 hover:text-white flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Sub-bar legend */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#F4F7FA] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 shrink-0">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
              <Award className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>Best metric per row highlighted</span>
            </span>
            <span className="text-slate-400" aria-hidden="true">
              &middot;
            </span>
            <span>Session stores up to {MAX_COMPARED_STORES} properties</span>
          </div>
          {onClearAll && stores.length > 1 && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs font-semibold text-slate-500 hover:text-red-700 inline-flex items-center gap-1 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Session List</span>
            </button>
          )}
        </div>

        {/* Scrollable Comparison Matrix */}
        <div className="flex-1 overflow-auto p-4 sm:p-6">
          {stores.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center space-y-2">
              <h3 className="text-sm font-bold text-[#0A1628]">
                No stores queued for side-by-side comparison yet
              </h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                Grade your primary subject address, then click{' '}
                <strong className="text-[#0A1628]">Analyze Competitor &rarr;</strong> on any nearby
                pin on the map to stack up to 4 stores side by side.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {stores.length > 1 && (
                <div className="sm:hidden text-[11px] font-mono uppercase tracking-wider text-slate-500 flex items-center justify-between">
                  <span>Showing {stores.length} stores</span>
                  <span>Swipe table &rarr;</span>
                </div>
              )}
            <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white shadow-sm">
              <table className="w-full min-w-[560px] sm:min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#0A1628] text-white">
                    <th className="py-3 px-2.5 sm:py-3.5 sm:px-4 font-semibold text-[10px] sm:text-[11px] uppercase tracking-wider text-slate-300 w-32 sm:w-48 sticky left-0 bg-[#0A1628] z-10 border-r border-slate-800">
                      Underwriting Metric
                    </th>
                    {stores.map((store, idx) => {
                      const isCurrent =
                        normalizedActive.length > 0 &&
                        store.address.trim().toLowerCase() === normalizedActive;
                      return (
                        <th
                          key={store.id}
                          className="py-3 px-3 sm:py-3.5 sm:px-4 align-top min-w-[185px] border-r last:border-r-0 border-slate-800"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1 min-w-0">
                              <div className="text-[10px] font-mono uppercase tracking-wider font-bold text-[#C8A661]">
                                {store.isPrimarySubject
                                  ? 'Subject Store'
                                  : `Competitor #${idx}`}
                                {isCurrent ? ' · Active' : ''}
                              </div>
                              <div className="text-xs font-bold text-white leading-snug line-clamp-2">
                                {store.storeName || store.address}
                              </div>
                              {store.storeName && (
                                <div className="text-[11px] font-normal text-slate-300 truncate">
                                  {store.address}
                                </div>
                              )}
                            </div>
                            {!store.isPrimarySubject && onRemoveStore && (
                              <button
                                type="button"
                                onClick={() => onRemoveStore(store.id)}
                                aria-label={`Remove ${store.address} from comparison`}
                                className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 shrink-0"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                          {onSelectStore && !isCurrent && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectStore(store);
                                onClose();
                              }}
                              className="mt-2.5 w-full min-h-[32px] px-2.5 py-1 rounded bg-white/10 hover:bg-[#C8A661] hover:text-[#0A1628] text-white text-[11px] font-bold transition-colors"
                            >
                              Load in Analyzer
                            </button>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-200">
                  {/* Row 1: CLEANBI Grade & Score */}
                  <tr>
                    <th className="py-3 px-4 font-semibold text-[#0A1628] bg-slate-50 sticky left-0 z-10 border-r border-slate-200">
                      CLEANBI™ Grade &amp; Score
                    </th>
                    {stores.map((store) => {
                      const win = isWinner('cleanbiScore', store.id);
                      return (
                        <td
                          key={store.id}
                          className={`py-3 px-4 font-mono tabular-nums border-r last:border-r-0 border-slate-100 ${
                            win ? 'bg-emerald-50/80 text-emerald-950 font-bold' : 'text-[#0A1628]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-extrabold">
                              Grade {store.cleanbiGrade} ({store.cleanbiScore}/100)
                            </span>
                            {win && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold uppercase tracking-wide text-emerald-700">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Best
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* Row 2: 1.5-mi Renter Density */}
                  <tr>
                    <th className="py-3 px-4 font-semibold text-[#0A1628] bg-slate-50 sticky left-0 z-10 border-r border-slate-200">
                      1.5-mi Renter Density
                    </th>
                    {stores.map((store) => {
                      const win = isWinner('renterDensityPercent', store.id);
                      return (
                        <td
                          key={store.id}
                          className={`py-3 px-4 font-mono tabular-nums border-r last:border-r-0 border-slate-100 ${
                            win ? 'bg-emerald-50/80 text-emerald-950 font-bold' : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span>{store.renterDensityPercent}%</span>
                            {win && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold uppercase text-emerald-700">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Best
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* Row 3: Median Household Income */}
                  <tr>
                    <th className="py-3 px-4 font-semibold text-[#0A1628] bg-slate-50 sticky left-0 z-10 border-r border-slate-200">
                      Median Household Income
                    </th>
                    {stores.map((store) => {
                      const win = isWinner('medianHouseholdIncome', store.id);
                      return (
                        <td
                          key={store.id}
                          className={`py-3 px-4 font-mono tabular-nums border-r last:border-r-0 border-slate-100 ${
                            win ? 'bg-amber-50/80 text-[#0A1628] font-bold' : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span>{fmtUsd(store.medianHouseholdIncome)}</span>
                            {win && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold uppercase text-[#8A6928]">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Highest
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* Row 4: Nearby Rival Count (1.5 mi) */}
                  <tr>
                    <th className="py-3 px-4 font-semibold text-[#0A1628] bg-slate-50 sticky left-0 z-10 border-r border-slate-200">
                      Nearby Rival Count (1.5 mi)
                    </th>
                    {stores.map((store) => {
                      const win = isWinner('competitorsWithin1_5Miles', store.id);
                      return (
                        <td
                          key={store.id}
                          className={`py-3 px-4 font-mono tabular-nums border-r last:border-r-0 border-slate-100 ${
                            win ? 'bg-emerald-50/80 text-emerald-950 font-bold' : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span>
                              {store.competitorsWithin1_5Miles === null
                                ? 'Not scanned'
                                : `${store.competitorsWithin1_5Miles} ${store.competitorsWithin1_5Miles === 1 ? 'rival' : 'rivals'}`}
                            </span>
                            {win && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold uppercase text-emerald-700">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Lowest
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* Row 5: Google Rating / Review Count */}
                  <tr>
                    <th className="py-3 px-4 font-semibold text-[#0A1628] bg-slate-50 sticky left-0 z-10 border-r border-slate-200">
                      Google Rating / Reviews
                    </th>
                    {stores.map((store) => {
                      const win = isWinner('googleRating', store.id);
                      return (
                        <td
                          key={store.id}
                          className={`py-3 px-4 font-mono tabular-nums border-r last:border-r-0 border-slate-100 ${
                            win ? 'bg-amber-50/80 text-[#0A1628] font-bold' : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            {store.googleRating !== null ? (
                              <span className="inline-flex items-center gap-1">
                                <Star
                                  className="w-3 h-3 text-[#C8A661] fill-[#C8A661]"
                                  aria-hidden="true"
                                />
                                {store.googleRating.toFixed(1)} ({store.googleReviewCount ?? 0})
                              </span>
                            ) : (
                              <span className="text-slate-400 font-sans">N/A (Subject / Unrated)</span>
                            )}
                            {win && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold uppercase text-[#8A6928]">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Best
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* Row 6: Local EIA Commercial Electric Rate */}
                  <tr>
                    <th className="py-3 px-4 font-semibold text-[#0A1628] bg-slate-50 sticky left-0 z-10 border-r border-slate-200">
                      EIA Commercial Electric
                    </th>
                    {stores.map((store) => {
                      const win = isWinner('electricRateCentsKwh', store.id);
                      return (
                        <td
                          key={store.id}
                          className={`py-3 px-4 font-mono tabular-nums border-r last:border-r-0 border-slate-100 ${
                            win ? 'bg-emerald-50/80 text-emerald-950 font-bold' : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            {store.electricRateCentsKwh !== null ? (
                              <span>
                                ${(store.electricRateCentsKwh / 100).toFixed(3)}/kWh
                                {store.utilityStateCode ? ` (${store.utilityStateCode})` : ''}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-sans">Pending EIA pull</span>
                            )}
                            {win && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold uppercase text-emerald-700">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Lowest
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* Row 7: Local EIA Commercial Gas Rate */}
                  <tr>
                    <th className="py-3 px-4 font-semibold text-[#0A1628] bg-slate-50 sticky left-0 z-10 border-r border-slate-200">
                      EIA Commercial Gas
                    </th>
                    {stores.map((store) => {
                      const win = isWinner('gasRateDollarsMcf', store.id);
                      return (
                        <td
                          key={store.id}
                          className={`py-3 px-4 font-mono tabular-nums border-r last:border-r-0 border-slate-100 ${
                            win ? 'bg-emerald-50/80 text-emerald-950 font-bold' : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            {store.gasRateDollarsMcf !== null ? (
                              <span>${store.gasRateDollarsMcf.toFixed(2)}/Mcf</span>
                            ) : (
                              <span className="text-slate-400 font-sans">Pending EIA pull</span>
                            )}
                            {win && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold uppercase text-emerald-700">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Lowest
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* Row 8: Est. Monthly Water/Utility Benchmark */}
                  <tr>
                    <th className="py-3 px-4 font-semibold text-[#0A1628] bg-slate-50 sticky left-0 z-10 border-r border-slate-200">
                      Est. Monthly Utility Benchmark
                    </th>
                    {stores.map((store) => {
                      const win = isWinner('monthlyUtilityBenchmark', store.id);
                      return (
                        <td
                          key={store.id}
                          className={`py-3 px-4 font-mono tabular-nums border-r last:border-r-0 border-slate-100 ${
                            win ? 'bg-emerald-50/80 text-emerald-950 font-bold' : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            {store.monthlyUtilityBenchmark !== null ? (
                              <span>{fmtUsd(store.monthlyUtilityBenchmark)} / mo</span>
                            ) : (
                              <span className="text-slate-400 font-sans">Est. pending</span>
                            )}
                            {win && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold uppercase text-emerald-700">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Leanest
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* Row 9: Implied Valuation Band (Low / Mid / High) */}
                  <tr>
                    <th className="py-3 px-4 font-semibold text-[#0A1628] bg-slate-50 sticky left-0 z-10 border-r border-slate-200">
                      Implied Valuation Band (L / M / H)
                    </th>
                    {stores.map((store) => {
                      const win = isWinner('valuationMid', store.id);
                      return (
                        <td
                          key={store.id}
                          className={`py-3 px-4 font-mono tabular-nums border-r last:border-r-0 border-slate-100 ${
                            win ? 'bg-amber-50/85 text-[#0A1628] font-bold' : 'text-[#0A1628]'
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-extrabold">
                                Mid {fmtUsd(store.valuationMid)}
                              </span>
                              {win && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold uppercase text-[#8A6928]">
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                  Top Band
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Low {fmtCompactUsd(store.valuationLow)} &middot; High{' '}
                              {fmtCompactUsd(store.valuationHigh)}
                            </div>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
            </div>
          )}
        </div>

        {/* Mobile Bottom Action Bar */}
        {onReturnToOriginalSubject && stores.length > 0 && (
          <div className="sm:hidden px-4 py-3 border-t border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onReturnToOriginalSubject();
                onClose();
              }}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-md bg-[#C8A661] text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Original Subject Store</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
