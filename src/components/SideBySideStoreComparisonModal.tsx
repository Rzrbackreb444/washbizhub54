import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Award,
  Calendar,
  Check,
  Columns3,
  FileDown,
  FileText,
  X,
} from 'lucide-react';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import type { MarketplaceListing } from '../engines/marketplace-matching';
import {
  BILLBOARD_EXAMPLE_TEMPLATES,
  VERIFIED_COMMUNITY_LISTINGS,
} from '../config/marketplace-catalog';
import {
  buildDealBookingUrl,
  compareTwoStores,
  normalizeListingToComparable,
  normalizeLocationToComparable,
  type ComparableStoreOption,
} from '../engines/store-comparison-engine';
import AnalysisExportModal from './AnalysisExportModal';
import type { AnalysisExportDocument } from '../lib/analysisExportEngine';

export interface SideBySideStoreComparisonModalProps {
  open: boolean;
  onClose: () => void;
  savedLocations?: readonly LocationRecord[];
  equipment?: readonly EquipmentRecord[];
  marketplaceListings?: readonly MarketplaceListing[];
  initialLeftId?: string | null;
  initialRightId?: string | null;
  onNavigate?: (path: string) => void;
}

function getStatusText(
  metric: 'cleanbi' | 'dscr' | 'rentRatio',
  status: 'good' | 'watch' | 'risk' | 'neutral' | undefined
): string {
  if (status === 'neutral' || !status) return 'Pending verification';
  if (metric === 'cleanbi') {
    if (status === 'good') return 'Strong location score';
    if (status === 'watch') return 'Value-add corridor';
    return 'Capped / high risk';
  }
  if (metric === 'dscr') {
    if (status === 'good') return 'Meets 1.25x SBA floor';
    if (status === 'watch') return 'Borderline (1.15x–1.24x)';
    return 'Below 1.25x SBA floor';
  }
  if (status === 'good') return 'Within ≤20% target';
  if (status === 'watch') return 'Elevated (20%–25%)';
  return 'Above 25% red-flag cap';
}

function getStatusColorClass(status: 'good' | 'watch' | 'risk' | 'neutral' | undefined): string {
  if (status === 'good') return 'text-emerald-700';
  if (status === 'watch') return 'text-amber-700';
  if (status === 'risk') return 'text-red-700';
  return 'text-slate-500';
}

export default function SideBySideStoreComparisonModal({
  open,
  onClose,
  savedLocations = [],
  equipment = [],
  marketplaceListings,
  initialLeftId,
  initialRightId,
  onNavigate,
}: SideBySideStoreComparisonModalProps) {
  const equipmentCountsByLocation = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of equipment) {
      counts.set(item.locationId, (counts.get(item.locationId) ?? 0) + 1);
    }
    return counts;
  }, [equipment]);

  const savedOptions = useMemo<ComparableStoreOption[]>(
    () =>
      savedLocations.map((loc) =>
        normalizeLocationToComparable(loc, equipmentCountsByLocation.get(loc.id) ?? null)
      ),
    [savedLocations, equipmentCountsByLocation]
  );

  const listingOptions = useMemo<ComparableStoreOption[]>(() => {
    const baseListings: MarketplaceListing[] =
      marketplaceListings && marketplaceListings.length > 0
        ? [...marketplaceListings]
        : [...VERIFIED_COMMUNITY_LISTINGS];

    // Ensure buyers always have at least two deals to compare even with 0–1 saved/live stores
    if (savedLocations.length + baseListings.length < 2) {
      const seen = new Set(baseListings.map((l) => l.id));
      for (const tpl of BILLBOARD_EXAMPLE_TEMPLATES) {
        if (!seen.has(tpl.listing.id)) {
          seen.add(tpl.listing.id);
          baseListings.push(tpl.listing);
        }
      }
    }
    return baseListings.map(normalizeListingToComparable);
  }, [marketplaceListings, savedLocations.length]);

  const allOptions = useMemo(
    () => [...savedOptions, ...listingOptions],
    [savedOptions, listingOptions]
  );

  const defaultLeftId = useMemo(() => {
    if (initialLeftId && allOptions.some((o) => o.id === initialLeftId)) return initialLeftId;
    return allOptions[0]?.id ?? '';
  }, [initialLeftId, allOptions]);

  const defaultRightId = useMemo(() => {
    if (
      initialRightId &&
      initialRightId !== defaultLeftId &&
      allOptions.some((o) => o.id === initialRightId)
    ) {
      return initialRightId;
    }
    return allOptions.find((o) => o.id !== defaultLeftId)?.id ?? defaultLeftId;
  }, [initialRightId, allOptions, defaultLeftId]);

  const [leftId, setLeftId] = useState<string>(defaultLeftId);
  const [rightId, setRightId] = useState<string>(defaultRightId);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    setLeftId(defaultLeftId);
    setRightId(defaultRightId);
  }, [open, defaultLeftId, defaultRightId]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const storeA = useMemo(
    () => allOptions.find((o) => o.id === leftId) ?? allOptions[0] ?? null,
    [allOptions, leftId]
  );
  const storeB = useMemo(
    () => allOptions.find((o) => o.id === rightId) ?? allOptions[1] ?? allOptions[0] ?? null,
    [allOptions, rightId]
  );

  const comparison = useMemo(() => {
    if (!storeA || !storeB) return null;
    return compareTwoStores(storeA, storeB);
  }, [storeA, storeB]);

  if (!open) return null;

  const navigate = (path: string) => {
    onClose();
    if (onNavigate) {
      onNavigate(path);
      return;
    }
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSwap = () => {
    setLeftId(rightId);
    setRightId(leftId);
  };

  const winningStore =
    comparison && storeA && storeB
      ? comparison.winner === 'B'
        ? storeB
        : storeA
      : storeA;

  const bookingHref =
    storeA && storeB && comparison
      ? buildDealBookingUrl({
          source: 'store_comparison_modal',
          address: winningStore?.locationLabel || storeA.locationLabel,
          cleanbiGrade: winningStore?.cleanbiGrade,
          cleanbiScore: winningStore?.cleanbiScore,
          askingPrice: winningStore?.askingOrEstimatedValue,
          dscr: winningStore?.sbaDscr,
          rentRatioPercent: winningStore?.rentToRevenuePercent,
          comparisonSummary: `Side-by-side comparison: ${storeA.name} (CLEANBI ${storeA.cleanbiGrade} ${storeA.cleanbiScore}, DSCR ${storeA.sbaDscr !== null ? `${storeA.sbaDscr.toFixed(2)}x` : 'N/A'}, Rent ${storeA.rentToRevenuePercent !== null ? `${storeA.rentToRevenuePercent.toFixed(1)}%` : 'N/A'}) vs. ${storeB.name} (CLEANBI ${storeB.cleanbiGrade} ${storeB.cleanbiScore}, DSCR ${storeB.sbaDscr !== null ? `${storeB.sbaDscr.toFixed(2)}x` : 'N/A'}, Rent ${storeB.rentToRevenuePercent !== null ? `${storeB.rentToRevenuePercent.toFixed(1)}%` : 'N/A'}). ${comparison.verdictHeadline}.`,
        })
      : '/contact#broker-desk';

  const cleanbiRow = comparison?.rows.find((r) => r.key === 'cleanbi');
  const dscrRow = comparison?.rows.find((r) => r.key === 'dscr');
  const rentRow = comparison?.rows.find((r) => r.key === 'rentRatio');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="side-by-side-store-comparison-title"
      data-testid="side-by-side-store-comparison-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#040914]/80 backdrop-blur-sm overflow-y-auto"
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-4xl max-h-[92vh] bg-white text-[#0A1628] rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-[#0A1628] text-white border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#C8A661] font-semibold">
              <Columns3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Head-to-Head Underwriting</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="text-slate-300 font-normal">
                {savedOptions.length} saved · {listingOptions.length} marketplace
              </span>
            </div>
            <h2
              id="side-by-side-store-comparison-title"
              className="mt-0.5 text-base sm:text-lg font-bold tracking-tight text-white truncate"
            >
              Side-by-Side Store &amp; Listing Comparison
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close side-by-side store comparison"
            className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-700 bg-[#0F172A] hover:bg-[#162542] text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Store A / Store B Selector Bar */}
        <div className="px-5 sm:px-6 py-3.5 bg-[#F8FAFC] border-b border-slate-200 shrink-0">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2.5 items-end">
            <div className="min-w-0">
              <label
                htmlFor="compare-store-a-select"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Store A
              </label>
              <select
                id="compare-store-a-select"
                data-testid="compare-store-a-select"
                value={leftId}
                onChange={(e) => setLeftId(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#1B7A78] cursor-pointer"
              >
                {savedOptions.length > 0 && (
                  <optgroup label="Saved Portfolio Locations">
                    {savedOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name} — {opt.locationLabel}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Verified Marketplace Listings">
                  {listingOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name} ({opt.locationLabel})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <button
              type="button"
              onClick={handleSwap}
              aria-label="Swap Store A and Store B"
              title="Swap Store A and Store B"
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 hover:text-[#0A1628] inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="md:hidden">Swap Stores</span>
            </button>

            <div className="min-w-0">
              <label
                htmlFor="compare-store-b-select"
                className="block text-xs font-semibold text-slate-600 mb-1"
              >
                Store B
              </label>
              <select
                id="compare-store-b-select"
                data-testid="compare-store-b-select"
                value={rightId}
                onChange={(e) => setRightId(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#1B7A78] cursor-pointer"
              >
                {savedOptions.length > 0 && (
                  <optgroup label="Saved Portfolio Locations">
                    {savedOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name} — {opt.locationLabel}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Verified Marketplace Listings">
                  {listingOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name} ({opt.locationLabel})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>
        </div>

        {/* Scrollable Comparison Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {storeA && storeB && comparison ? (
            <>
              {/* Underwriting Verdict Strip */}
              <div
                data-testid="store-comparison-verdict"
                className="rounded-lg border border-slate-200 bg-[#F4F7FA] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Award className="w-4 h-4 text-[#1B7A78] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#0A1628]">
                      {comparison.verdictHeadline}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">{comparison.verdictDetail}</p>
                  </div>
                </div>
                <div className="text-xs font-mono tabular-nums font-semibold text-slate-600 shrink-0">
                  Scorecard: A ({comparison.winCountA}) vs. B ({comparison.winCountB})
                </div>
              </div>

              {/* Core 3-Metric Head-to-Head Summary: CLEANBI Grade, SBA DSCR, Rent Ratio */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {[
                  {
                    key: 'cleanbi' as const,
                    title: 'CLEANBI™ Grade',
                    row: cleanbiRow,
                    displayA: `Grade ${storeA.cleanbiGrade} · ${storeA.cleanbiScore}/100`,
                    displayB: `Grade ${storeB.cleanbiGrade} · ${storeB.cleanbiScore}/100`,
                  },
                  {
                    key: 'dscr' as const,
                    title: 'SBA 7(a) DSCR',
                    row: dscrRow,
                    displayA: storeA.sbaDscr !== null ? `${storeA.sbaDscr.toFixed(2)}x` : 'Verify',
                    displayB: storeB.sbaDscr !== null ? `${storeB.sbaDscr.toFixed(2)}x` : 'Verify',
                  },
                  {
                    key: 'rentRatio' as const,
                    title: 'Rent-to-Revenue Ratio',
                    row: rentRow,
                    displayA: storeA.realEstateIncluded
                      ? '0.0% (Owned)'
                      : storeA.rentToRevenuePercent !== null
                        ? `${storeA.rentToRevenuePercent.toFixed(1)}%`
                        : 'Verify',
                    displayB: storeB.realEstateIncluded
                      ? '0.0% (Owned)'
                      : storeB.rentToRevenuePercent !== null
                        ? `${storeB.rentToRevenuePercent.toFixed(1)}%`
                        : 'Verify',
                  },
                ].map((metric) => (
                  <div
                    key={metric.key}
                    data-testid={`comparison-headline-${metric.key}`}
                    className="rounded-lg border border-slate-200 bg-white p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <span className="text-xs font-bold text-[#0A1628]">{metric.title}</span>
                      {metric.row?.deltaSummary && (
                        <span className="text-[11px] font-mono tabular-nums font-semibold text-[#1B7A78]">
                          {metric.row.deltaSummary}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 text-[11px] text-slate-500">
                          <span className="truncate font-medium">Store A</span>
                          {metric.row?.winner === 'A' && (
                            <Check className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden="true" />
                          )}
                        </div>
                        <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#0A1628]">
                          {metric.displayA}
                        </div>
                        <div className={`text-[11px] mt-0.5 ${getStatusColorClass(metric.row?.statusA)}`}>
                          {getStatusText(metric.key, metric.row?.statusA)}
                        </div>
                      </div>
                      <div className="min-w-0 border-l border-slate-100 pl-3">
                        <div className="flex items-center gap-1 text-[11px] text-slate-500">
                          <span className="truncate font-medium">Store B</span>
                          {metric.row?.winner === 'B' && (
                            <Check className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden="true" />
                          )}
                        </div>
                        <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#0A1628]">
                          {metric.displayB}
                        </div>
                        <div className={`text-[11px] mt-0.5 ${getStatusColorClass(metric.row?.statusB)}`}>
                          {getStatusText(metric.key, metric.row?.statusB)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Full Side-by-Side Matrix */}
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-[#0A1628] text-white border-b border-slate-800">
                      <th className="py-3 px-4 font-semibold text-slate-300 w-52">
                        Underwriting Metric
                      </th>
                      <th className="py-3 px-4 border-l border-slate-800">
                        <div className="text-[11px] text-[#C8A661] font-semibold">
                          Store A · {storeA.sourceLabel}
                        </div>
                        <div className="text-xs font-bold text-white truncate mt-0.5">
                          {storeA.name}
                        </div>
                        <div className="text-[11px] font-normal text-slate-300 truncate">
                          {storeA.locationLabel}
                        </div>
                      </th>
                      <th className="py-3 px-4 border-l border-slate-800">
                        <div className="text-[11px] text-[#2BB5B2] font-semibold">
                          Store B · {storeB.sourceLabel}
                        </div>
                        <div className="text-xs font-bold text-white truncate mt-0.5">
                          {storeB.name}
                        </div>
                        <div className="text-[11px] font-normal text-slate-300 truncate">
                          {storeB.locationLabel}
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {comparison.rows.map((row) => (
                      <tr key={row.key} className="hover:bg-slate-50/70">
                        <th className="py-3 px-4 bg-[#F8FAFC] font-semibold text-[#0A1628]">
                          <div>{row.label}</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            {row.benchmarkHint}
                          </div>
                        </th>
                        <td
                          className={`py-3 px-4 font-mono tabular-nums border-l border-slate-200 ${
                            row.winner === 'A'
                              ? 'bg-emerald-50/75 text-emerald-950 font-bold'
                              : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span>{row.valueA}</span>
                            {row.winner === 'A' && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-sans font-semibold text-emerald-700 whitespace-nowrap">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Edge
                              </span>
                            )}
                          </div>
                        </td>
                        <td
                          className={`py-3 px-4 font-mono tabular-nums border-l border-slate-200 ${
                            row.winner === 'B'
                              ? 'bg-emerald-50/75 text-emerald-950 font-bold'
                              : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span>{row.valueB}</span>
                            {row.winner === 'B' && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-sans font-semibold text-emerald-700 whitespace-nowrap">
                                <Check className="w-3 h-3" aria-hidden="true" />
                                Edge
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[#0A1628]">
                Add at least two locations or listings to run a comparison.
              </p>
            </div>
          )}
        </div>

        {/* Footer CTAs with Custom Pre-Filled Booking Link + Upgrade CTA */}
        <div className="px-5 sm:px-6 py-3.5 bg-[#F8FAFC] border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="text-xs text-slate-600">
            Standard SBA 7(a) DSCR modeled at 20% down, 10.25% rate (10-yr business / 25-yr real estate).
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {storeA && storeB && comparison && (
              <button
                type="button"
                data-testid="store-comparison-export-analysis-btn"
                onClick={() => setExportModalOpen(true)}
                className="min-h-[42px] sm:min-h-[38px] px-3.5 py-2 rounded-md border border-[#1B7A78]/50 bg-[#1B7A78]/10 hover:bg-[#1B7A78]/20 text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
                <span>Export Analysis</span>
              </button>
            )}
            <a
              href={bookingHref}
              data-testid="store-comparison-booking-link"
              onClick={(e) => {
                e.preventDefault();
                navigate(bookingHref);
              }}
              className="min-h-[42px] sm:min-h-[38px] px-3.5 py-2 rounded-md border border-[#0A1628]/25 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Calendar className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
              <span>Book Pre-Filled Deal Call</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </a>
            <button
              type="button"
              data-testid="store-comparison-memo-btn"
              onClick={() => navigate('/pricing#acquisition-memo')}
              className="min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Unlock $129 Acquisition Memo</span>
            </button>
          </div>
        </div>
      </div>

      <AnalysisExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        document={
          storeA && storeB && comparison
            ? ({
                theme: 'store_comparison',
                kicker: 'Head-to-Head Underwriting Comparison',
                title: `${storeA.name} vs. ${storeB.name}`,
                subtitle: `${storeA.locationLabel} compared against ${storeB.locationLabel} across CLEANBI™ grade, SBA 7(a) DSCR, and rent load.`,
                filenameSlug: `store-comparison-${storeA.name}-vs-${storeB.name}`,
                heroScore: {
                  value:
                    comparison.winner === 'tie'
                      ? 'TIE'
                      : comparison.winner === 'A'
                        ? 'STORE A'
                        : 'STORE B',
                  caption: 'Underwriting Edge',
                  sublabel: winningStore?.name,
                  tone: 'positive',
                },
                verdict: {
                  label: comparison.verdictHeadline,
                  summary: comparison.verdictDetail,
                  nextMove:
                    'Use this side-by-side matrix during seller negotiations or attach it to your SBA lender pre-qualification call.',
                  tone: comparison.winner === 'tie' ? 'neutral' : 'positive',
                },
                kpis: [
                  {
                    label: `${storeA.name} CLEANBI`,
                    value: `${storeA.cleanbiGrade} (${storeA.cleanbiScore})`,
                    subtext: storeA.sourceLabel,
                    tone: cleanbiRow?.winner === 'A' ? 'positive' : 'neutral',
                  },
                  {
                    label: `${storeB.name} CLEANBI`,
                    value: `${storeB.cleanbiGrade} (${storeB.cleanbiScore})`,
                    subtext: storeB.sourceLabel,
                    tone: cleanbiRow?.winner === 'B' ? 'positive' : 'neutral',
                  },
                  {
                    label: 'SBA 7(a) DSCR',
                    value: `${storeA.sbaDscr !== null ? `${storeA.sbaDscr.toFixed(2)}x` : 'N/A'} vs ${storeB.sbaDscr !== null ? `${storeB.sbaDscr.toFixed(2)}x` : 'N/A'}`,
                    subtext: '1.25x lender floor',
                    tone: dscrRow?.winner !== 'tie' ? 'positive' : 'neutral',
                  },
                  {
                    label: 'Rent Ratio',
                    value: `${storeA.rentToRevenuePercent !== null ? `${storeA.rentToRevenuePercent.toFixed(1)}%` : 'N/A'} vs ${storeB.rentToRevenuePercent !== null ? `${storeB.rentToRevenuePercent.toFixed(1)}%` : 'N/A'}`,
                    subtext: 'Target <=20% of gross',
                    tone: rentRow?.winner !== 'tie' ? 'positive' : 'neutral',
                  },
                ],
                sections: [
                  {
                    type: 'table',
                    title: 'Full Head-to-Head Underwriting Matrix',
                    columns: ['Underwriting Metric', storeA.name, storeB.name, 'Edge'],
                    rows: comparison.rows.map((row) => [
                      `${row.label} (${row.benchmarkHint})`,
                      row.valueA,
                      row.valueB,
                      row.winner === 'A'
                        ? storeA.name
                        : row.winner === 'B'
                          ? storeB.name
                          : 'Even',
                    ]),
                  },
                ],
              } satisfies AnalysisExportDocument)
            : null
        }
      />
    </div>
  );
}
