import { Calculator, Calendar, Lock, Trash2, Unlock, X } from 'lucide-react';
import {
  ARCHETYPE_LABELS,
  computeImpliedMultiple,
  computeRentToRevenuePct,
  getTotalMachineCount,
  hasDisclosedFinancials,
  type MarketplaceListing,
} from '../../engines/marketplace-matching';
import {
  buildDealBookingUrl,
  normalizeListingToComparable,
} from '../../engines/store-comparison-engine';
import type { StoredNdaUnlock } from '../../lib/marketplace-firestore';

export interface ListingCompareDrawerProps {
  listings: MarketplaceListing[];
  ndaUnlocks: Record<string, StoredNdaUnlock>;
  onRemove: (listingId: string) => void;
  onClearAll: () => void;
  onClose: () => void;
  onAnalyzeListing: (listing: MarketplaceListing, unlockedAddress?: string | null) => void;
  onInspectListing: (listing: MarketplaceListing) => void;
  onNavigate?: (path: string) => void;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function ListingCompareDrawer({
  listings,
  ndaUnlocks,
  onRemove,
  onClearAll,
  onClose,
  onAnalyzeListing,
  onInspectListing,
  onNavigate,
}: ListingCompareDrawerProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-modal-title"
      data-testid="marketplace-compare-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#040914]/80 backdrop-blur-sm overflow-y-auto"
    >
      <div className="w-full max-w-5xl bg-white text-slate-900 rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-[#0A1628] text-white px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.15em] text-[#C8A661]">
              Side-by-Side Acquisition Matrix
            </div>
            <h2 id="compare-modal-title" className="text-lg sm:text-xl font-bold text-white">
              Compare Selected Laundromats ({listings.length} of 3)
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClearAll}
              className="h-9 px-3 rounded-lg border border-slate-700 bg-[#0F172A] hover:border-red-400/60 text-xs font-semibold text-slate-300 hover:text-red-200 inline-flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close comparison"
              className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-700 bg-[#0F172A] text-slate-300 hover:text-white flex items-center justify-center"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Comparison Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F8FAFC]">
                <th className="p-4 w-44 text-[11px] font-mono uppercase tracking-wider text-slate-500 align-bottom">
                  Underwriting Metric
                </th>
                {listings.map((item) => {
                  const unlocked = !item.ndaRequired || Boolean(ndaUnlocks[item.id]);
                  return (
                    <th key={item.id} className="p-4 align-top border-l border-slate-200">
                      <div className="space-y-2">
                        <div className="relative aspect-[16/10] w-full rounded-lg overflow-hidden bg-slate-100">
                          <img
                            src={item.images[0]}
                            alt={item.codeName}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => onRemove(item.id)}
                            aria-label={`Remove ${item.codeName}`}
                            className="absolute top-2 right-2 w-7 h-7 rounded-full bg-[#0A1628]/80 text-white hover:bg-red-600 flex items-center justify-center transition-colors"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onInspectListing(item);
                          }}
                          className="text-left block group"
                        >
                          <div className="text-sm font-bold text-[#0A1628] group-hover:text-[#9A742B] transition-colors">
                            {item.codeName}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                            {unlocked ? (
                              <Unlock className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                            ) : (
                              <Lock className="w-3 h-3 text-[#9A742B]" aria-hidden="true" />
                            )}
                            <span>
                              {item.city}, {item.state}
                            </span>
                          </div>
                        </button>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs sm:text-[13px]">
              {[
                {
                  label: 'CLEANBI™ Grade',
                  render: (l: MarketplaceListing) => {
                    const normalized = normalizeListingToComparable(l);
                    return (
                      <span className="font-mono font-bold text-[#0A1628] tabular-nums">
                        Grade {normalized.cleanbiGrade ?? '—'} ({normalized.cleanbiScore ?? '—'}/100)
                      </span>
                    );
                  },
                },
                {
                  label: 'Est. SBA 7(a) DSCR',
                  render: (l: MarketplaceListing) => {
                    const normalized = normalizeListingToComparable(l);
                    if (normalized.sbaDscr === null) {
                      return <span className="text-slate-500">Verify w/ Seller</span>;
                    }
                    const tone =
                      normalized.sbaDscr >= 1.25
                        ? 'text-emerald-800'
                        : normalized.sbaDscr >= 1.15
                          ? 'text-amber-800'
                          : 'text-red-700';
                    const statusLabel =
                      normalized.sbaDscr >= 1.25
                        ? 'Meets 1.25x'
                        : normalized.sbaDscr >= 1.15
                          ? 'Borderline'
                          : 'Below 1.25x';
                    return (
                      <span className={`font-mono font-bold tabular-nums ${tone}`}>
                        {normalized.sbaDscr.toFixed(2)}x · {statusLabel}
                      </span>
                    );
                  },
                },
                {
                  label: 'Asking Price',
                  render: (l: MarketplaceListing) => (
                    <span className="font-mono font-bold text-[#0A1628] tabular-nums">
                      {l.askingPriceNote
                        ? `${fmtUsd(l.askingPrice)} ${l.askingPriceNote}`
                        : fmtUsd(l.askingPrice)}
                    </span>
                  ),
                },
                {
                  label: 'Annual Gross',
                  render: (l: MarketplaceListing) =>
                    hasDisclosedFinancials(l) ? (
                      <span className="font-mono tabular-nums">{fmtUsd(l.annualGross)}</span>
                    ) : (
                      <span className="text-slate-500">Verify w/ Seller</span>
                    ),
                },
                {
                  label: 'Annual SDE',
                  render: (l: MarketplaceListing) =>
                    hasDisclosedFinancials(l) ? (
                      <span className="font-mono font-bold text-emerald-800 tabular-nums">
                        {fmtUsd(l.annualSde)}
                      </span>
                    ) : (
                      <span className="text-slate-500">Verify w/ Seller</span>
                    ),
                },
                {
                  label: 'Implied Multiple',
                  render: (l: MarketplaceListing) =>
                    hasDisclosedFinancials(l) ? (
                      <span className="font-mono font-semibold tabular-nums">
                        {computeImpliedMultiple(l.askingPrice, l.annualSde).toFixed(2)}x SDE
                      </span>
                    ) : (
                      <span className="text-slate-600">{l.tenureLabel || 'Seller Direct'}</span>
                    ),
                },
                {
                  label: 'Rent / Occupancy %',
                  render: (l: MarketplaceListing) =>
                    l.realEstateIncluded ? (
                      <span className="font-semibold text-emerald-700">$0 (Real Estate Included)</span>
                    ) : l.monthlyRent > 0 ? (
                      <span className="font-mono tabular-nums">
                        {fmtUsd(l.monthlyRent)}/mo ({computeRentToRevenuePct(l.monthlyRent, l.annualGross).toFixed(1)}%)
                      </span>
                    ) : (
                      <span className="text-slate-500">Verify w/ Seller</span>
                    ),
                },
                {
                  label: 'Lease Control',
                  render: (l: MarketplaceListing) =>
                    l.realEstateIncluded
                      ? 'Fee-Simple Deed'
                      : l.leaseYearsRemaining > 0
                        ? `${l.leaseYearsRemaining} Years`
                        : 'Verify w/ Seller',
                },
                {
                  label: 'Fleet & Floor Area',
                  render: (l: MarketplaceListing) => (
                    <span className="font-mono tabular-nums">
                      {getTotalMachineCount(l)} machines · {l.sqFt.toLocaleString()} sq ft
                    </span>
                  ),
                },
                {
                  label: 'Archetype & Pay',
                  render: (l: MarketplaceListing) =>
                    `${ARCHETYPE_LABELS[l.archetype]} · ${l.paymentSystem}`,
                },
                {
                  label: 'WDF Monthly Rev',
                  render: (l: MarketplaceListing) =>
                    l.wdfMonthlyRevenue > 0 ? fmtUsd(l.wdfMonthlyRevenue) : 'None (Upside)',
                },
                {
                  label: 'Financing Fit',
                  render: (l: MarketplaceListing) =>
                    [
                      l.sbaEligible ? 'SBA Eligible' : null,
                      l.sellerFinancingAvailable ? 'Seller Carry' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Conventional / Cash',
                },
              ].map((row) => (
                <tr key={row.label} className="hover:bg-slate-50/70">
                  <td className="p-3.5 font-semibold text-slate-600 bg-[#F8FAFC]/60">
                    {row.label}
                  </td>
                  {listings.map((item) => (
                    <td key={item.id} className="p-3.5 border-l border-slate-200 text-slate-800">
                      {row.render(item)}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="bg-[#F8FAFC]">
                <td className="p-4 text-[11px] font-mono uppercase tracking-wider text-slate-500">
                  Independent Analysis
                </td>
                {listings.map((item) => {
                  const unlocked = !item.ndaRequired || Boolean(ndaUnlocks[item.id]);
                  const addr = unlocked
                    ? item.publicAddress || item.confidentialVault.exactStreetAddress
                    : null;
                  const normalized = normalizeListingToComparable(item);
                  const bookingHref = buildDealBookingUrl({
                    source: 'store_comparison_modal',
                    address: addr || `${item.codeName} (${item.city}, ${item.state})`,
                    cleanbiGrade: normalized.cleanbiGrade,
                    cleanbiScore: normalized.cleanbiScore,
                    askingPrice: item.askingPrice,
                    dscr: normalized.sbaDscr,
                    rentRatioPercent: normalized.rentToRevenuePercent,
                  });
                  return (
                    <td key={item.id} className="p-4 border-l border-slate-200 space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onAnalyzeListing(item, addr);
                        }}
                        className="w-full h-10 px-3 rounded-lg bg-gradient-to-b from-[#D5B56E] to-[#B89246] hover:from-[#DEC17D] hover:to-[#C49D51] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-[0_1px_2px_rgba(10,22,40,0.22),inset_0_1px_0_rgba(255,255,255,0.45)] transition-all whitespace-nowrap"
                      >
                        <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Analyze Fair Value</span>
                      </button>
                      <a
                        href={bookingHref}
                        onClick={(e) => {
                          if (!onNavigate) return;
                          e.preventDefault();
                          onClose();
                          onNavigate(bookingHref);
                        }}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Calendar className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                        <span>Book Deal Review</span>
                      </a>
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
