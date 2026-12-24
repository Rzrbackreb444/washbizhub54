import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Bookmark,
  BookmarkCheck,
  Building2,
  Calculator,
  Check,
  Columns3,
  Film,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Unlock,
  X,
} from 'lucide-react';
import Header from '../Header';
import GlobalPublicFooter from '../GlobalPublicFooter';
import NdaSignatureModal from './NdaSignatureModal';
import SmartMatchMandateModal from './SmartMatchMandateModal';
import ListingDetailDrawer from './ListingDetailDrawer';
import ListingCompareDrawer from './ListingCompareDrawer';
import PublishListingModal from './PublishListingModal';
import ListingBillboardShowcase from './ListingBillboardShowcase';
import DealScoutPanel from './DealScoutPanel';
import SideBySideStoreComparisonModal from '../SideBySideStoreComparisonModal';
import {
  BILLBOARD_EXAMPLE_TEMPLATES,
  EXAMPLE_BILLBOARD_LISTING,
  VERIFIED_COMMUNITY_LISTINGS,
} from '../../config/marketplace-catalog';
import {
  ARCHETYPE_LABELS,
  DEFAULT_MARKETPLACE_FILTERS,
  filterAndRankMarketplaceListings,
  hasDisclosedFinancials,
  MANDATE_GOAL_LABELS,
  type BuyerSmartMandate,
  type MarketplaceArchetype,
  type MarketplaceFilterState,
  type MarketplaceListing,
  type MarketplaceSortBy,
} from '../../engines/marketplace-matching';
import {
  fetchPublishedMarketplaceListings,
  loadLocalMandate,
  loadLocalNdaUnlocks,
  loadLocalShortlist,
  saveLocalMandate,
  saveLocalShortlist,
  type StoredNdaUnlock,
} from '../../lib/marketplace-firestore';

export interface MarketplaceViewProps {
  onNavigate: (path: string) => void;
  onAnalyzeListing: (listing: MarketplaceListing, unlockedAddress?: string | null) => void;
  onGradeExactAddress: (exactAddress: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

const ARCHETYPE_TABS: Array<{ id: 'all' | MarketplaceArchetype; label: string }> = [
  { id: 'all', label: 'All Stores' },
  { id: 'modernized_high_spin', label: 'High-Spin Modern' },
  { id: 'real_estate_included', label: 'With Real Estate' },
  { id: 'wdf_commercial', label: 'WDF & Commercial' },
  { id: 'unattended_card', label: 'Card / Remote' },
  { id: 'value_add_retool', label: 'Value-Add Retool' },
];

export default function MarketplaceView({
  onNavigate,
  onAnalyzeListing,
  onGradeExactAddress,
  isAdmin = false,
  userEmail = null,
}: MarketplaceViewProps) {
  const [liveListings, setLiveListings] = useState<MarketplaceListing[]>([]);
  const [filters, setFilters] = useState<MarketplaceFilterState>(DEFAULT_MARKETPLACE_FILTERS);
  const [sortBy, setSortBy] = useState<MarketplaceSortBy>('featured');
  const [activeMandate, setActiveMandate] = useState<BuyerSmartMandate | null>(() =>
    loadLocalMandate()
  );
  const [mandateAlertBanner, setMandateAlertBanner] = useState<string | null>(null);
  const [publishAlertBanner, setPublishAlertBanner] = useState<string | null>(null);

  const [ndaUnlocks, setNdaUnlocks] = useState<Record<string, StoredNdaUnlock>>(() =>
    loadLocalNdaUnlocks()
  );
  const [shortlistIds, setShortlistIds] = useState<string[]>(() => loadLocalShortlist());
  const [compareIds, setCompareIds] = useState<string[]>([]);

  // Active Modals / Drawers
  const [selectedListingId, setSelectedListingId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const id = params.get('listing')?.trim();
    return id && /^[a-zA-Z0-9_-]{3,80}$/.test(id) ? id : null;
  });
  const [previewListing, setPreviewListing] = useState<MarketplaceListing | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('preview') === 'billboard' ? EXAMPLE_BILLBOARD_LISTING : null;
  });
  const [ndaTargetListing, setNdaTargetListing] = useState<MarketplaceListing | null>(null);
  const [smartMatchModalOpen, setSmartMatchModalOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [twoStoreCompareOpen, setTwoStoreCompareOpen] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);

  // Load real verified published listings from Firestore and merge with verified community listings
  useEffect(() => {
    let cancelled = false;
    fetchPublishedMarketplaceListings().then((fetched) => {
      if (!cancelled && fetched.length > 0) {
        setLiveListings(fetched);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const allListings = useMemo(() => {
    const seen = new Set<string>();
    const merged: MarketplaceListing[] = [];
    for (const item of [...liveListings, ...VERIFIED_COMMUNITY_LISTINGS]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged;
  }, [liveListings]);

  const rankedListings = useMemo(
    () =>
      filterAndRankMarketplaceListings(
        allListings,
        filters,
        activeMandate,
        sortBy,
        shortlistIds
      ),
    [allListings, filters, activeMandate, sortBy, shortlistIds]
  );

  const selectedEntry = useMemo(() => {
    if (previewListing) {
      return { listing: previewListing, match: null };
    }
    if (!selectedListingId) return null;
    const fromRanked = rankedListings.find((r) => r.listing.id === selectedListingId);
    if (fromRanked) return fromRanked;
    const found =
      allListings.find((l) => l.id === selectedListingId) ??
      BILLBOARD_EXAMPLE_TEMPLATES.find((t) => t.listing.id === selectedListingId)?.listing;
    return found ? { listing: found, match: null } : null;
  }, [previewListing, rankedListings, allListings, selectedListingId]);

  const comparedListings = useMemo(
    () =>
      compareIds
        .map((id) => allListings.find((l) => l.id === id))
        .filter((l): l is MarketplaceListing => Boolean(l)),
    [compareIds, allListings]
  );

  function toggleShortlist(listingId: string) {
    setShortlistIds((prev) => {
      const next = prev.includes(listingId)
        ? prev.filter((id) => id !== listingId)
        : [...prev, listingId];
      saveLocalShortlist(next);
      return next;
    });
  }

  function toggleCompare(listingId: string) {
    setCompareIds((prev) => {
      if (prev.includes(listingId)) return prev.filter((id) => id !== listingId);
      if (prev.length >= 3) return [...prev.slice(1), listingId];
      return [...prev, listingId];
    });
  }

  function handleApplyMandate(mandate: BuyerSmartMandate, alertRegistered: boolean) {
    setActiveMandate(mandate);
    setSortBy('smart_match');
    if (alertRegistered) {
      setMandateAlertBanner(
        `Smart Match active (${mandate.targetStates.join(', ')} · up to ${fmtUsd(
          mandate.maxPrice
        )}) — direct broker alerts are turned on.`
      );
    }
  }

  function clearMandate() {
    setActiveMandate(null);
    saveLocalMandate(null);
    setMandateAlertBanner(null);
    if (sortBy === 'smart_match') setSortBy('featured');
  }

  function handleNdaUnlocked(unlock: StoredNdaUnlock) {
    setNdaUnlocks((prev) => ({ ...prev, [unlock.listingId]: unlock }));
    setNdaTargetListing(null);
    setSelectedListingId(unlock.listingId);
  }

  const totalInventoryVolume = useMemo(
    () => allListings.reduce((sum, l) => sum + l.askingPrice, 0),
    [allListings]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FB] text-slate-900">
      <Header
        activePath="/marketplace"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      {/* Editorial Industrial Hero */}
      <section className="relative bg-[#0A1628] text-white border-b border-slate-800/90 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(200,166,97,0.14),transparent_58%)]"
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-end">
            <div className="lg:col-span-8 space-y-5">
              <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#C8A661] font-semibold">
                WashBizHub Off-Market Alerts &amp; Confidential Deal Flow
              </div>
              <h1 className="text-3xl sm:text-4xl lg:text-[46px] font-extrabold tracking-tight leading-[1.08] text-white [text-wrap:balance]">
                {allListings.length >= 3
                  ? 'Confidential Laundromats for Sale — Test Every Number Live.'
                  : 'Register for Off-Market Laundromat Alerts — Zero Fake Listings.'}
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
                {allListings.length >= 3
                  ? 'Execute a Mutual NDA to unlock street addresses, lease abstracts, and trailing P&Ls, or push any store into Deal Simulator Pro to test 1.25x SBA DSCR, rent ratio, and SDE-to-EBITDA math yourself.'
                  : 'Most laundromats we handle trade privately under Mutual NDA before ever hitting a public board—and we never pad this page with invented stores. Register your target state, budget, and financing criteria for direct off-market alerts, or inspect the active public listing below.'}
              </p>

              {/* High-Craft Tactile Action Bar */}
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-testid="hero-smart-match-cta"
                  onClick={() => setSmartMatchModalOpen(true)}
                  className="h-11 px-5 rounded-lg bg-gradient-to-b from-[#D8BA74] to-[#B79144] hover:from-[#E1C482] hover:to-[#C39D4E] text-[#0A1628] text-sm font-extrabold inline-flex items-center gap-2 shadow-[0_2px_6px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.48)] active:translate-y-[0.5px] transition-all cursor-pointer"
                >
                  <BellRing className="w-4 h-4" aria-hidden="true" />
                  <span>Register for Off-Market Alerts</span>
                </button>

                <button
                  type="button"
                  data-testid="marketplace-two-store-compare-btn"
                  onClick={() => setTwoStoreCompareOpen(true)}
                  className="h-11 px-4 rounded-lg bg-[#13223A] hover:bg-[#1B2F4F] border border-[#1B7A78]/70 hover:border-[#2BB5B2] text-white text-sm font-bold inline-flex items-center gap-2 shadow-[0_1px_2px_rgba(0,0,0,0.3)] active:translate-y-[0.5px] transition-all cursor-pointer whitespace-nowrap"
                >
                  <Columns3 className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                  <span>Compare 2 Deals Side-by-Side</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('/sell-your-laundromat')}
                  className="h-11 px-5 rounded-lg bg-[#13223A] hover:bg-[#1B2F4F] border border-slate-700 hover:border-[#C8A661]/70 text-white text-sm font-bold inline-flex items-center gap-2 shadow-[0_1px_2px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.08)] active:translate-y-[0.5px] transition-all cursor-pointer"
                >
                  <Store className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                  <span>List Your Laundromat Confidentially</span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    data-testid="admin-publish-listing-btn"
                    onClick={() => setPublishModalOpen(true)}
                    className="h-11 px-4 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Publish Listing</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right Editorial Market Ledger */}
            <div className="lg:col-span-4 rounded-xl bg-[#0F1D34]/90 border border-slate-800 p-5 space-y-4 shadow-lg">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-slate-400">
                    Active Public Board
                  </div>
                  <div className="text-2xl font-mono font-bold tabular-nums text-white mt-0.5">
                    {allListings.length > 0
                      ? `${allListings.length} Store${allListings.length === 1 ? '' : 's'}`
                      : 'Off-Market'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-slate-400">
                    {allListings.length >= 3 ? 'Listed Volume' : 'Distribution Reach'}
                  </div>
                  <div className="text-2xl font-mono font-bold tabular-nums text-[#E5C989] mt-0.5">
                    {allListings.length >= 3
                      ? totalInventoryVolume >= 1_000_000
                        ? `$${(totalInventoryVolume / 1_000_000).toFixed(1)}M`
                        : fmtUsd(totalInventoryVolume)
                      : '84k + 33k'}
                  </div>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-800/90 space-y-2 text-xs text-slate-300">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                  <span>Mutual NDA + Proof of Funds required before address unlock</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                  <span>Check 1.25x SBA DSCR, &le;20% rent ratio &amp; SDE&rarr;EBITDA live</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Sticky Filter & Sort Toolbar (Only shown when real live listings exist) */}
      {allListings.length > 0 && (
      <section className="sticky top-16 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 space-y-3">
          {/* Top Row: Search + Quick Toggles + Sort */}
          <div className="flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="marketplace-search-input"
                value={filters.searchQuery}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))
                }
                placeholder="Search city, state, equipment brand (Dexter, Speed Queen), or keyword..."
                className="w-full h-10 pl-10 pr-4 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C8A661] focus:border-[#0A1628]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Maximum Asking Price"
                value={filters.maxPrice ?? ''}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    maxPrice: e.target.value ? Number(e.target.value) : null,
                  }))
                }
                className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              >
                <option value="">Any Price</option>
                <option value="400000">Under $400k</option>
                <option value="750000">Under $750k</option>
                <option value="1250000">Under $1.25M</option>
                <option value="2000000">Under $2M</option>
              </select>

              <button
                type="button"
                onClick={() =>
                  setFilters((prev) => ({ ...prev, realEstateOnly: !prev.realEstateOnly }))
                }
                className={`h-10 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                  filters.realEstateOnly
                    ? 'bg-[#0A1628] border-[#0A1628] text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500'
                }`}
              >
                Real Estate
              </button>

              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, sbaOnly: !prev.sbaOnly }))}
                className={`h-10 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                  filters.sbaOnly
                    ? 'bg-[#0A1628] border-[#0A1628] text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500'
                }`}
              >
                SBA Eligible
              </button>

              <button
                type="button"
                onClick={() =>
                  setFilters((prev) => ({ ...prev, shortlistOnly: !prev.shortlistOnly }))
                }
                className={`h-10 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  filters.shortlistOnly
                    ? 'bg-[#0A1628] border-[#0A1628] text-[#E5C989]'
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Saved ({shortlistIds.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setTwoStoreCompareOpen(true)}
                className="h-10 px-3 rounded-lg border border-[#1B7A78]/50 bg-[#1B7A78]/10 hover:bg-[#1B7A78]/20 text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Columns3 className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                <span>Compare 2</span>
              </button>

              <select
                aria-label="Sort Marketplace Listings"
                data-testid="marketplace-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as MarketplaceSortBy)}
                className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              >
                <option value="featured">Sort: Featured</option>
                {activeMandate && <option value="smart_match">Sort: Best Smart Match</option>}
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="sde_desc">Highest Cash Flow (SDE)</option>
                <option value="multiple_asc">Lowest SDE Multiple</option>
              </select>
            </div>
          </div>

          {/* Bottom Row: Archetype Segmented Tabs */}
          <div className="flex items-center justify-between gap-4 overflow-x-auto pb-0.5">
            <div className="flex items-center gap-1.5 shrink-0">
              {ARCHETYPE_TABS.map((tab) => {
                const active = filters.archetype === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`archetype-tab-${tab.id}`}
                    onClick={() => setFilters((prev) => ({ ...prev, archetype: tab.id }))}
                    className={`h-8 px-3 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#0A1628] text-white shadow-sm'
                        : 'text-slate-600 hover:text-[#0A1628] hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 shrink-0 font-mono tabular-nums">
              <span>
                Showing {rankedListings.length} of {allListings.length}
              </span>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
        {publishAlertBanner && (
          <div
            role="status"
            className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>{publishAlertBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setPublishAlertBanner(null)}
              aria-label="Dismiss publish alert notice"
              className="text-emerald-700 hover:text-emerald-950"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Live Deal Scout Opportunity Radar & Automated Alert Engine */}
        <DealScoutPanel
          listings={allListings}
          activeMandate={activeMandate}
          defaultEmail={userEmail}
          onInspectListing={(listing) => setSelectedListingId(listing.id)}
          onAnalyzeListing={(listing) => {
            const unlocked = !listing.ndaRequired || Boolean(ndaUnlocks[listing.id]);
            const unlockedAddress = unlocked
              ? listing.publicAddress || listing.confidentialVault.exactStreetAddress
              : null;
            onAnalyzeListing(listing, unlockedAddress);
          }}
          onSyncMandate={handleApplyMandate}
          onOpenFullMandateBuilder={() => setSmartMatchModalOpen(true)}
        />

        {/* Active Smart Match Strip */}
        {activeMandate && (
          <div
            data-testid="active-smart-match-strip"
            className="rounded-xl bg-[#0A1628] text-white px-5 py-4 border border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-3 shadow-sm"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#C8A661]">
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Active Smart Match Mandate</span>
              </div>
              <div className="text-xs sm:text-sm text-slate-200">
                <strong className="text-white">{activeMandate.targetStates.join(', ')}</strong> ·{' '}
                {fmtUsd(activeMandate.minPrice)}–{fmtUsd(activeMandate.maxPrice)} ·{' '}
                {MANDATE_GOAL_LABELS[activeMandate.primaryGoal]} · Min{' '}
                {fmtUsd(activeMandate.minAnnualSde)} SDE
              </div>
              {mandateAlertBanner && (
                <div className="text-xs text-emerald-300 flex items-center gap-1.5 pt-0.5">
                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{mandateAlertBanner}</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSmartMatchModalOpen(true)}
                className="h-9 px-3.5 rounded-lg bg-[#162640] hover:bg-[#1E3354] border border-slate-700 text-xs font-semibold text-white transition-colors"
              >
                Edit Mandate
              </button>
              <button
                type="button"
                onClick={clearMandate}
                className="h-9 px-3 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Main Marketplace Display: Real Verified Listings OR Flagship Listing Billboard Showcase */}
        {allListings.length === 0 ? (
          <ListingBillboardShowcase
            variant="full"
            onListStore={() => onNavigate('/sell-your-laundromat')}
            onPreviewDealRoom={(listing) => setPreviewListing(listing)}
            onAnalyzeExample={(listing) => onAnalyzeListing(listing, null)}
          />
        ) : rankedListings.length === 0 ? (
          <div className="rounded-xl bg-white border border-slate-200 p-10 text-center space-y-4">
            <h2 className="text-lg font-bold text-[#0A1628]">
              No current listings match those exact filters
            </h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Broaden your filter selection or register your 4-pillar Smart Match mandate so our
              brokerage desk alerts you the moment a matching off-market store arrives.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_MARKETPLACE_FILTERS)}
                className="h-10 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
              >
                Reset Filters
              </button>
              <button
                type="button"
                onClick={() => setSmartMatchModalOpen(true)}
                className="h-10 px-5 rounded-lg bg-gradient-to-b from-[#D5B56E] to-[#B89246] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
              >
                <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create Off-Market Smart Match Alert</span>
              </button>
            </div>
          </div>
        ) : (
          <div
            data-testid="marketplace-listings-grid"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7"
          >
            {rankedListings.map(({ listing, match, impliedMultiple, rentToRevenuePct, totalMachines }) => {
              const unlocked = !listing.ndaRequired || Boolean(ndaUnlocks[listing.id]);
              const isSaved = shortlistIds.includes(listing.id);
              const isCompared = compareIds.includes(listing.id);
              const disclosed = hasDisclosedFinancials(listing);
              const askingLabel = listing.askingPriceNote
                ? `${fmtUsd(listing.askingPrice)} ${listing.askingPriceNote}`
                : fmtUsd(listing.askingPrice);
              const unlockedAddress = unlocked
                ? listing.publicAddress || listing.confidentialVault.exactStreetAddress
                : null;

              return (
                <article
                  key={listing.id}
                  data-testid={`marketplace-card-${listing.id}`}
                  className="group bg-white rounded-xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_3px_rgba(15,23,42,0.06)] hover:shadow-[0_12px_28px_rgba(10,22,40,0.09)] transition-all duration-200 flex flex-col overflow-hidden"
                >
                  {/* 4:3 Architectural Image Stage */}
                  <div className="relative aspect-[4/3] w-full bg-slate-900 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setSelectedListingId(listing.id)}
                      className="block w-full h-full text-left focus-visible:outline-none"
                      aria-label={`Inspect ${listing.codeName}`}
                    >
                      <img
                        src={listing.images[0]}
                        alt={listing.headline}
                        width={800}
                        height={600}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-out"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0A1628]/70 via-transparent to-[#0A1628]/15" />
                    </button>

                    {/* Top-left: Single clean status marker (zero pill clutter) */}
                    <div className="absolute top-3 left-3 flex items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded-md bg-[#0A1628]/85 backdrop-blur-sm text-[11px] font-semibold text-white inline-flex items-center gap-1.5 border border-white/10">
                        {unlocked ? (
                          <>
                            <Unlock className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                            <span>
                              {listing.ndaRequired
                                ? 'NDA Unlocked'
                                : listing.sellerDirectPhone
                                  ? 'Seller Direct'
                                  : 'Open Address'}
                            </span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                            <span>NDA Vault</span>
                          </>
                        )}
                      </span>
                    </div>

                    {/* Top-right: Shortlist button */}
                    <button
                      type="button"
                      onClick={() => toggleShortlist(listing.id)}
                      aria-label={isSaved ? 'Remove from saved listings' : 'Save listing'}
                      className={`absolute top-3 right-3 w-9 h-9 rounded-lg backdrop-blur-sm border flex items-center justify-center transition-colors ${
                        isSaved
                          ? 'bg-[#C8A661] border-[#E5C989] text-[#0A1628]'
                          : 'bg-[#0A1628]/75 border-white/15 text-white hover:bg-[#0A1628]'
                      }`}
                    >
                      {isSaved ? (
                        <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Bookmark className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>

                    {/* Bottom overlay: Video tour cue + Smart Match score (only if mandate active) */}
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/95 bg-[#0A1628]/75 backdrop-blur-sm px-2.5 py-1 rounded-md border border-white/10">
                        <Film className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                        <span>{listing.videoDurationLabel}</span>
                      </span>

                      {match && (
                        <span
                          data-testid={`match-score-${listing.id}`}
                          className="px-2.5 py-1 rounded-md bg-[#C8A661] text-[#0A1628] text-[11px] font-mono font-extrabold tabular-nums shadow-sm"
                        >
                          {match.score}% Match
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Body (Consistent Field Order & Generous Spacing) */}
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      {/* Unboxed Metadata Line */}
                      <div className="text-[11px] font-medium text-slate-500 flex items-center justify-between gap-2">
                        <span className="truncate">
                          {listing.city}, {listing.state}
                          {listing.zipCode ? ` ${listing.zipCode}` : ''} ·{' '}
                          {ARCHETYPE_LABELS[listing.archetype]}
                        </span>
                        {listing.realEstateIncluded && (
                          <span className="font-semibold text-[#0A1628] shrink-0">
                            + Real Estate
                          </span>
                        )}
                      </div>

                      {/* Listing Title & Headline */}
                      <div>
                        <button
                          type="button"
                          onClick={() => setSelectedListingId(listing.id)}
                          className="text-left block w-full group/title"
                        >
                          <h2 className="text-base font-bold text-[#0A1628] group-hover/title:text-[#9A742B] transition-colors leading-snug">
                            {listing.codeName}
                          </h2>
                          <p className="text-xs text-slate-600 line-clamp-2 mt-1 leading-relaxed">
                            {listing.headline}
                          </p>
                        </button>
                      </div>

                      {/* Aligned 3-Column Financial Baseline (Zero CLEANBI Scores & Zero Fake Numbers) */}
                      <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2">
                        <div>
                          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                            Asking
                          </div>
                          <div className="text-[14px] font-mono font-bold tabular-nums text-[#0A1628] mt-0.5 whitespace-nowrap">
                            {askingLabel}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                            {disclosed ? 'Annual SDE' : 'Financials'}
                          </div>
                          <div
                            className={`mt-0.5 ${
                              disclosed
                                ? 'text-[14px] font-mono font-bold tabular-nums text-emerald-800'
                                : 'text-[13px] font-semibold text-slate-700'
                            }`}
                          >
                            {disclosed ? fmtUsd(listing.annualSde) : 'Ask Seller'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                            {disclosed ? 'Multiple' : 'Tenure'}
                          </div>
                          <div
                            className={`mt-0.5 ${
                              disclosed
                                ? 'text-[14px] font-mono font-semibold tabular-nums text-slate-700'
                                : 'text-[13px] font-semibold text-slate-700'
                            }`}
                          >
                            {disclosed
                              ? `${impliedMultiple.toFixed(2)}x`
                              : listing.tenureLabel || `${totalMachines} Units`}
                          </div>
                        </div>
                      </div>

                      {/* Crisp Unboxed Operational Facts */}
                      <div className="text-xs text-slate-600 pt-1">
                        {totalMachines} machines ({listing.washerCount}W / {listing.dryerCount}D) ·{' '}
                        {listing.sqFt.toLocaleString()} sq ft ·{' '}
                        {listing.realEstateIncluded
                          ? 'Fee-simple deed'
                          : listing.monthlyRent > 0 && listing.leaseYearsRemaining > 0
                            ? `${rentToRevenuePct.toFixed(1)}% rent · ${listing.leaseYearsRemaining}yr lease`
                            : listing.sellerDirectPhone
                              ? `Call ${listing.sellerDirectPhone}`
                              : 'Verify lease w/ seller'}
                      </div>
                    </div>

                    {/* Card Footer: Tactile Shaded Buttons + Compare Checkbox */}
                    <div className="space-y-2.5 pt-2 border-t border-slate-100">
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          data-testid={`card-inspect-${listing.id}`}
                          onClick={() => setSelectedListingId(listing.id)}
                          className="h-10 px-3 rounded-lg bg-[#0A1628] hover:bg-[#13223A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_1px_2px_rgba(10,22,40,0.28),inset_0_1px_0_rgba(255,255,255,0.14)] active:translate-y-[0.5px] transition-all"
                        >
                          <span>{unlocked ? 'View Deal Room' : 'Tour & Unlock'}</span>
                        </button>

                        <button
                          type="button"
                          data-testid={`card-analyze-${listing.id}`}
                          onClick={() => onAnalyzeListing(listing, unlockedAddress)}
                          className="h-10 px-3 rounded-lg bg-gradient-to-b from-[#F9F4E8] to-[#EFE4C9] hover:from-[#F4EBD3] hover:to-[#E7D6AE] border border-[#C8A661]/70 text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-[0_1px_2px_rgba(10,22,40,0.08),inset_0_1px_0_rgba(255,255,255,0.8)] active:translate-y-[0.5px] transition-all"
                        >
                          <Calculator className="w-3.5 h-3.5 text-[#8A6721]" aria-hidden="true" />
                          <span>Analyze</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer hover:text-[#0A1628]">
                          <input
                            type="checkbox"
                            checked={isCompared}
                            onChange={() => toggleCompare(listing.id)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-[#0A1628] focus:ring-[#C8A661]"
                          />
                          <span>Compare side-by-side</span>
                        </label>
                        <span>{listing.paymentSystem}</span>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}

            {/* Balanced Grid Companion Slot when < 3 listings so 1440px desktop has zero empty columns */}
            {rankedListings.length > 0 && rankedListings.length < 3 && (
              <div
                data-testid="marketplace-grid-billboard-slot"
                className={`${
                  rankedListings.length === 1 ? 'md:col-span-1 lg:col-span-2' : 'col-span-1'
                } rounded-xl bg-[#0A1628] text-white border border-slate-800 p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-md`}
              >
                <div className="space-y-4">
                  <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#C8A661] font-semibold">
                    Open Seller Slot · Zero Fake Filler Policy
                  </div>
                  <h2 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-white leading-snug [text-wrap:balance]">
                    Selling a Laundromat? Feature Your Store Directly Beside Active Verified Deals.
                  </h2>
                  <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
                    List seller-direct with your phone number like our community listings, or keep
                    your street address, water bills, and P&amp;L locked inside a 24-month electronic
                    Mutual NDA vault for vetted SBA and cash buyers.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs text-slate-200">
                    <div className="rounded-lg bg-[#112038] border border-slate-800 p-3.5">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[#E5C989]">
                        01. Flexible Privacy
                      </div>
                      <div className="font-semibold text-white mt-1">
                        NDA Vault or Seller-Direct Phone
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#112038] border border-slate-800 p-3.5">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[#E5C989]">
                        02. Full Media Stage
                      </div>
                      <div className="font-semibold text-white mt-1">
                        Floor Photos &amp; Guided Video Tour
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#112038] border border-slate-800 p-3.5">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[#E5C989]">
                        03. Live Underwriting
                      </div>
                      <div className="font-semibold text-white mt-1">
                        1-Click SBA &amp; Cash Modeling
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800/90">
                  <button
                    type="button"
                    data-testid="billboard-compact-list-btn"
                    onClick={() => onNavigate('/sell-your-laundromat')}
                    className="h-11 px-5 rounded-lg bg-gradient-to-b from-[#D8BA74] to-[#B79144] hover:from-[#E1C482] hover:to-[#C39D4E] text-[#0A1628] text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-[0_2px_6px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.48)] transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Store className="w-4 h-4" aria-hidden="true" />
                    <span>List Your Laundromat Now</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-testid="billboard-compact-preview-btn"
                    onClick={() => setPreviewListing(EXAMPLE_BILLBOARD_LISTING)}
                    className="h-11 px-4 rounded-lg border border-slate-700 bg-[#13223A] hover:border-[#C8A661] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Preview NDA Example Format</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {allListings.length >= 3 && (
          <ListingBillboardShowcase
            variant="compact"
            onListStore={() => onNavigate('/sell-your-laundromat')}
            onPreviewDealRoom={(listing) => setPreviewListing(listing)}
            onAnalyzeExample={(listing) => onAnalyzeListing(listing, null)}
          />
        )}

        {/* Dual-Path Conversion Bridge: Sellers Benchmarking Value & Off-Market Buyer Mandates */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4">
          {/* Seller Path */}
          <div className="rounded-2xl bg-white border border-slate-200 p-7 sm:p-8 flex flex-col justify-between gap-6 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
            <div className="space-y-3">
              <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#9A742B] font-semibold">
                For Current Laundromat Owners
              </div>
              <h2 className="text-2xl font-extrabold tracking-tight text-[#0A1628] [text-wrap:balance]">
                Benchmark Your Store&apos;s Fair Market Value — Then List Confidentially.
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Compare your store&apos;s gross revenue, lease term, and equipment age against
                active marketplace comps in Deal Simulator Pro. When you&apos;re ready, put your
                listing behind our Mutual NDA vault in front of verified SBA &amp; cash buyers.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/laundromat-valuation-calculator')}
                className="h-11 px-5 rounded-lg bg-[#0A1628] hover:bg-[#13223A] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-[0_1px_2px_rgba(10,22,40,0.3),inset_0_1px_0_rgba(255,255,255,0.14)] transition-all"
              >
                <Calculator className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <span>Find My Fair Market Value</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/sell-your-laundromat')}
                className="h-11 px-5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <span>Submit Confidential Listing</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Smart Match Off-Market Path */}
          <div className="rounded-2xl bg-[#0A1628] text-white border border-slate-800 p-7 sm:p-8 flex flex-col justify-between gap-6 shadow-md">
            <div className="space-y-3">
              <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#C8A661] font-semibold">
                Smart Match Off-Market Alerts
              </div>
              <h2 className="text-2xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                Don&apos;t See Your Exact Target Yet? Tell Us What, Where, Why &amp; How.
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Many of the strongest laundromat acquisitions trade quietly before public
                syndication. Register your target markets, price range, investment goal, and
                financing readiness to be alerted directly by our brokerage desk when a match
                arrives.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setSmartMatchModalOpen(true)}
                className="h-11 px-5 rounded-lg bg-gradient-to-b from-[#D8BA74] to-[#B79144] hover:from-[#E1C482] hover:to-[#C39D4E] text-[#0A1628] text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-[0_2px_6px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.48)] transition-all"
              >
                <BellRing className="w-4 h-4" aria-hidden="true" />
                <span>Register Smart Match Mandate</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/funding')}
                className="h-11 px-4 rounded-lg border border-slate-700 bg-[#13223A] hover:border-[#C8A661] text-slate-200 hover:text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Building2 className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <span>SBA Pre-Qualification</span>
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Floating Comparison Tray (when >= 1 listing pinned) */}
      {comparedListings.length > 0 && (
        <div
          data-testid="marketplace-compare-tray"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl rounded-xl bg-[#0A1628]/95 backdrop-blur-md text-white border border-[#C8A661]/50 shadow-2xl px-4 py-3 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Columns3 className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">
                {comparedListings.length} of 3 selected to compare
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                {comparedListings.map((l) => l.codeName).join(' · ')}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCompareIds([])}
              aria-label="Clear comparison tray"
              className="w-8 h-8 rounded-md border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="open-compare-modal-btn"
              onClick={() => setCompareOpen(true)}
              className="h-9 px-4 rounded-lg bg-gradient-to-b from-[#D5B56E] to-[#B89246] text-[#0A1628] text-xs font-extrabold shadow-sm"
            >
              Compare Now
            </button>
          </div>
        </div>
      )}

      {/* Listing Detail Drawer */}
      {selectedEntry && selectedEntry.listing && (
        <ListingDetailDrawer
          listing={selectedEntry.listing}
          match={selectedEntry.match}
          ndaUnlock={ndaUnlocks[selectedEntry.listing.id] ?? null}
          isShortlisted={shortlistIds.includes(selectedEntry.listing.id)}
          isCompared={compareIds.includes(selectedEntry.listing.id)}
          onClose={() => {
            setSelectedListingId(null);
            setPreviewListing(null);
          }}
          onRequestNda={() => setNdaTargetListing(selectedEntry.listing)}
          onAnalyzeListing={onAnalyzeListing}
          onGradeExactAddress={onGradeExactAddress}
          onToggleShortlist={toggleShortlist}
          onToggleCompare={toggleCompare}
        />
      )}

      {/* Mutual NDA Execution Modal */}
      {ndaTargetListing && (
        <NdaSignatureModal
          listing={ndaTargetListing}
          defaultEmail={userEmail}
          onClose={() => setNdaTargetListing(null)}
          onUnlocked={handleNdaUnlocked}
        />
      )}

      {/* 4-Pillar Smart Match Mandate Modal */}
      {smartMatchModalOpen && (
        <SmartMatchMandateModal
          initialMandate={activeMandate}
          defaultEmail={userEmail}
          matchedCountPreview={rankedListings.length}
          onClose={() => setSmartMatchModalOpen(false)}
          onApplyMandate={handleApplyMandate}
        />
      )}

      {/* Side-by-Side Comparison Modal (Multi-Listing Tray) */}
      {compareOpen && comparedListings.length > 0 && (
        <ListingCompareDrawer
          listings={comparedListings}
          ndaUnlocks={ndaUnlocks}
          onRemove={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
          onClearAll={() => {
            setCompareIds([]);
            setCompareOpen(false);
          }}
          onClose={() => setCompareOpen(false)}
          onAnalyzeListing={onAnalyzeListing}
          onInspectListing={(l) => setSelectedListingId(l.id)}
          onNavigate={onNavigate}
        />
      )}

      {/* Interactive Two-Store Comparison Modal (CLEANBI Grade, SBA DSCR & Rent Ratio) */}
      <SideBySideStoreComparisonModal
        open={twoStoreCompareOpen}
        onClose={() => setTwoStoreCompareOpen(false)}
        marketplaceListings={allListings}
        initialLeftId={compareIds[0] ? `mkt:${compareIds[0]}` : null}
        initialRightId={compareIds[1] ? `mkt:${compareIds[1]}` : null}
        onNavigate={onNavigate}
      />

      {/* Broker Admin Publish New Listing Modal */}
      {publishModalOpen && isAdmin && (
        <PublishListingModal
          onClose={() => setPublishModalOpen(false)}
          onPublished={(created, dealScoutSummary) => {
            setLiveListings((prev) => [created, ...prev]);
            if (dealScoutSummary) setPublishAlertBanner(dealScoutSummary);
          }}
        />
      )}

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
