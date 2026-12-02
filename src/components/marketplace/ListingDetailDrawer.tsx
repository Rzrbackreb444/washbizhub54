import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Building2,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  FileText,
  Film,
  Images,
  Lock,
  Mail,
  MapPin,
  Pause,
  Phone,
  Play,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import {
  ARCHETYPE_LABELS,
  computeImpliedMultiple,
  computeRentToRevenuePct,
  getTotalMachineCount,
  hasDisclosedFinancials,
  sanitizeTelHref,
  sanitizeVideoEmbedUrl,
  type MarketplaceConfidentialVault,
  type MarketplaceListing,
  type SmartMatchEvaluation,
} from '../../engines/marketplace-matching';
import {
  fetchConfidentialVaultForListing,
  type StoredNdaUnlock,
} from '../../lib/marketplace-firestore';
import { isBillboardExampleListing } from '../../config/marketplace-catalog';

export interface ListingDetailDrawerProps {
  listing: MarketplaceListing;
  match: SmartMatchEvaluation | null;
  ndaUnlock: StoredNdaUnlock | null;
  isShortlisted: boolean;
  isCompared: boolean;
  onClose: () => void;
  onRequestNda: () => void;
  onAnalyzeListing: (listing: MarketplaceListing, unlockedAddress?: string | null) => void;
  onGradeExactAddress: (exactAddress: string) => void;
  onToggleShortlist: (listingId: string) => void;
  onToggleCompare: (listingId: string) => void;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function ListingDetailDrawer({
  listing,
  match,
  ndaUnlock,
  isShortlisted,
  isCompared,
  onClose,
  onRequestNda,
  onAnalyzeListing,
  onGradeExactAddress,
  onToggleShortlist,
  onToggleCompare,
}: ListingDetailDrawerProps) {
  const [mediaTab, setMediaTab] = useState<'photos' | 'video'>('photos');
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [activeChapterIndex, setActiveChapterIndex] = useState(0);
  const [tourPlaying, setTourPlaying] = useState(false);
  const [liveVault, setLiveVault] = useState<MarketplaceConfidentialVault | null>(null);
  const [demoVaultUnlocked, setDemoVaultUnlocked] = useState(false);

  const isExampleBillboard = isBillboardExampleListing(listing.id);
  const isUnlocked = isExampleBillboard
    ? demoVaultUnlocked
    : !listing.ndaRequired || Boolean(ndaUnlock);
  const sanitizedVideo = useMemo(
    () => sanitizeVideoEmbedUrl(listing.videoUrl),
    [listing.videoUrl]
  );
  const hasChapters = listing.walkthroughChapters.length > 0;
  const hasVideoExperience = Boolean(sanitizedVideo || hasChapters);

  // If this is a live Firestore listing and NDA is unlocked, pull the real confidential subcollection
  useEffect(() => {
    if (!isUnlocked || listing.source !== 'firestore_live') return;
    let cancelled = false;
    fetchConfidentialVaultForListing(listing.id).then((vault) => {
      if (!cancelled && vault) {
        setLiveVault(vault);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isUnlocked, listing.id, listing.source]);

  // Auto-advance guided walkthrough chapters when playing
  useEffect(() => {
    if (!tourPlaying || mediaTab !== 'video' || !hasChapters) return;
    const timer = window.setInterval(() => {
      setActiveChapterIndex((prev) => (prev + 1) % listing.walkthroughChapters.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [tourPlaying, mediaTab, hasChapters, listing.walkthroughChapters.length]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const effectiveVault = liveVault ?? listing.confidentialVault;
  const unlockedAddress =
    isUnlocked && !isExampleBillboard
      ? listing.publicAddress || effectiveVault.exactStreetAddress
      : null;
  const disclosed = hasDisclosedFinancials(listing);
  const askingLabel = listing.askingPriceNote
    ? `${fmtUsd(listing.askingPrice)} ${listing.askingPriceNote}`
    : fmtUsd(listing.askingPrice);
  const rawSellerPhone = listing.sellerDirectPhone || effectiveVault.brokerDirectPhone || '';
  const sellerTelHref = sanitizeTelHref(rawSellerPhone);
  const hasBrokerEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
    (effectiveVault.brokerDirectEmail || '').trim()
  );
  const impliedMultiple = computeImpliedMultiple(listing.askingPrice, listing.annualSde);
  const rentToRev = computeRentToRevenuePct(listing.monthlyRent, listing.annualGross);
  const totalMachines = getTotalMachineCount(listing);
  const currentChapter = listing.walkthroughChapters[activeChapterIndex] ?? null;
  const activePhotoSrc =
    listing.images[activePhotoIndex] ?? listing.images[0] ?? '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="listing-detail-title"
      data-testid="marketplace-listing-drawer"
      className="fixed inset-0 z-50 flex justify-end bg-[#040914]/75 backdrop-blur-sm"
    >
      {/* Backdrop click target */}
      <div className="flex-1" onClick={onClose} aria-hidden="true" />

      {/* Slide-over Deal Room */}
      <div className="relative w-full max-w-3xl h-full bg-white text-slate-900 shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden">
        {/* Sticky Top Header */}
        <div className="px-5 sm:px-7 py-4 bg-[#0A1628] text-white border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-[11px] font-mono uppercase tracking-[0.15em] text-[#C8A661] truncate">
              {isExampleBillboard
                ? `Example Listing Billboard · ${ARCHETYPE_LABELS[listing.archetype]}`
                : `${ARCHETYPE_LABELS[listing.archetype]} · ${listing.metroArea}`}
            </div>
            <h2
              id="listing-detail-title"
              className="text-lg sm:text-xl font-bold tracking-tight text-white truncate"
            >
              {listing.codeName}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isExampleBillboard && (
              <>
                <button
                  type="button"
                  onClick={() => onToggleShortlist(listing.id)}
                  aria-label={isShortlisted ? 'Remove from shortlist' : 'Save to shortlist'}
                  className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    isShortlisted
                      ? 'bg-[#C8A661]/20 border-[#C8A661] text-[#E5C989]'
                      : 'bg-[#0F172A] border-slate-700 text-slate-200 hover:border-[#C8A661]'
                  }`}
                >
                  {isShortlisted ? (
                    <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">{isShortlisted ? 'Saved' : 'Save'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleCompare(listing.id)}
                  className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    isCompared
                      ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                      : 'bg-[#0F172A] border-slate-700 text-slate-200 hover:border-[#C8A661]'
                  }`}
                >
                  <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{isCompared ? 'Comparing' : 'Compare'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close listing details"
              data-testid="listing-drawer-close"
              className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-700 bg-[#0F172A] text-slate-300 hover:text-white hover:border-[#C8A661] flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6 space-y-7">
          {/* Media Stage: Photos + Video Walkthrough Toggle */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 p-1 border border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMediaTab('photos');
                    setTourPlaying(false);
                  }}
                  className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                    mediaTab === 'photos'
                      ? 'bg-white text-[#0A1628] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Images className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Photos ({listing.images.length})</span>
                </button>
                {hasVideoExperience && (
                  <button
                    type="button"
                    data-testid="drawer-video-tab"
                    onClick={() => setMediaTab('video')}
                    className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                      mediaTab === 'video'
                        ? 'bg-[#0A1628] text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                    <span>{listing.videoDurationLabel || 'Video Tour'}</span>
                  </button>
                )}
              </div>

              <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
                {listing.ndaRequired
                  ? isUnlocked
                    ? 'NDA Executed · Vault Open'
                    : 'Confidential · NDA Required'
                  : listing.sellerDirectPhone
                    ? `Seller Direct · ${listing.sellerDirectPhone}`
                    : 'Open-Address Listing'}
              </span>
            </div>

            {mediaTab === 'photos' ? (
              <div className="space-y-2.5">
                <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
                  {activePhotoSrc && (
                    <img
                      src={activePhotoSrc}
                      alt={`${listing.codeName} interior view ${activePhotoIndex + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                  {listing.images.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setActivePhotoIndex(
                            (prev) => (prev - 1 + listing.images.length) % listing.images.length
                          )
                        }
                        aria-label="Previous photo"
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#0A1628]/80 hover:bg-[#0A1628] text-white flex items-center justify-center shadow-md transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActivePhotoIndex((prev) => (prev + 1) % listing.images.length)
                        }
                        aria-label="Next photo"
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#0A1628]/80 hover:bg-[#0A1628] text-white flex items-center justify-center shadow-md transition-colors"
                      >
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>

                {listing.images.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {listing.images.map((src, idx) => (
                      <button
                        key={`${src}-${idx}`}
                        type="button"
                        onClick={() => setActivePhotoIndex(idx)}
                        className={`relative w-20 h-14 rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                          idx === activePhotoIndex
                            ? 'border-[#C8A661] ring-2 ring-[#C8A661]/30'
                            : 'border-slate-200 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img src={src} alt="" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div
                data-testid="drawer-video-player"
                className="rounded-xl overflow-hidden bg-[#0A1628] border border-slate-800 text-white"
              >
                {sanitizedVideo ? (
                  <div className="aspect-video w-full bg-black">
                    {sanitizedVideo.kind === 'iframe' ? (
                      <iframe
                        src={sanitizedVideo.src}
                        title={`${listing.codeName} video walkthrough`}
                        className="w-full h-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    ) : (
                      <video
                        src={sanitizedVideo.src}
                        controls
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                ) : currentChapter ? (
                  <div>
                    <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-950">
                      <img
                        src={listing.images[currentChapter.photoIndex] ?? listing.images[0]}
                        alt={currentChapter.title}
                        className={`w-full h-full object-cover transition-transform duration-[4500ms] ease-linear ${
                          tourPlaying ? 'scale-105' : 'scale-100'
                        }`}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0A1628]/95 via-[#0A1628]/25 to-transparent" />
                      <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-4">
                        <div className="space-y-1 max-w-xl">
                          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#C8A661]">
                            Chapter {activeChapterIndex + 1} of {listing.walkthroughChapters.length}{' '}
                            · {currentChapter.timestampLabel} · {currentChapter.metricsCallout}
                          </div>
                          <div className="text-base sm:text-lg font-bold text-white">
                            {currentChapter.title}
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed">
                            {currentChapter.caption}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTourPlaying((p) => !p)}
                          aria-label={tourPlaying ? 'Pause walkthrough' : 'Play walkthrough'}
                          className="h-11 px-4 rounded-lg bg-gradient-to-b from-[#D5B56E] to-[#B89246] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 shadow-[0_2px_6px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.45)]"
                        >
                          {tourPlaying ? (
                            <>
                              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Pause</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Play Tour</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Chapter Strip */}
                    <div
                      className={`grid grid-cols-1 ${
                        listing.walkthroughChapters.length === 4
                          ? 'sm:grid-cols-2 lg:grid-cols-4'
                          : 'sm:grid-cols-3'
                      } border-t border-slate-800 divide-y sm:divide-y-0 sm:divide-x divide-slate-800`}
                    >
                      {listing.walkthroughChapters.map((ch, idx) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            setActiveChapterIndex(idx);
                            setTourPlaying(false);
                          }}
                          className={`p-3 text-left transition-colors ${
                            idx === activeChapterIndex
                              ? 'bg-[#13223A] text-white'
                              : 'bg-[#0A1628] text-slate-400 hover:text-white'
                          }`}
                        >
                          <div className="text-[10px] font-mono text-[#C8A661]">
                            {ch.timestampLabel}
                          </div>
                          <div className="text-xs font-semibold line-clamp-1 mt-0.5">{ch.title}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Headline + Smart Match Explanation (if active) */}
          <div className="space-y-3">
            <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0A1628] [text-wrap:balance]">
              {listing.headline}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">{listing.summary}</p>

            {match && (
              <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="text-xs font-semibold text-[#0A1628]">
                  Smart Match Alignment:{' '}
                  <span className="font-mono font-bold text-[#9A742B]">
                    {match.score}% ({match.tier})
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  {match.reasons.slice(0, 2).join(' · ')}
                </div>
              </div>
            )}
          </div>

          {/* Primary Underwriting & NDA Action Card (Zero CLEANBI Score Displayed Here) */}
          <div className="rounded-xl bg-[#0A1628] text-white p-5 border border-slate-800 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-slate-800">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  Asking Price
                </div>
                <div className="text-xl font-mono font-bold tabular-nums text-white mt-0.5">
                  {askingLabel}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  {disclosed ? 'Annual SDE' : 'Cash Flow / P&L'}
                </div>
                <div
                  className={`mt-0.5 ${
                    disclosed
                      ? 'text-xl font-mono font-bold tabular-nums text-[#E5C989]'
                      : 'text-sm font-semibold text-[#E5C989] pt-1'
                  }`}
                >
                  {disclosed ? fmtUsd(listing.annualSde) : 'Verify w/ Seller'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  Annual Gross
                </div>
                <div
                  className={`mt-0.5 ${
                    disclosed
                      ? 'text-lg font-mono font-semibold tabular-nums text-slate-100'
                      : 'text-sm font-semibold text-slate-200 pt-1'
                  }`}
                >
                  {disclosed ? fmtUsd(listing.annualGross) : 'Verify w/ Seller'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  {disclosed ? 'Implied Multiple' : 'Owner Tenure'}
                </div>
                <div
                  className={`mt-0.5 ${
                    disclosed
                      ? 'text-lg font-mono font-semibold tabular-nums text-slate-100'
                      : 'text-sm font-semibold text-slate-200 pt-1'
                  }`}
                >
                  {disclosed
                    ? `${impliedMultiple.toFixed(2)}x SDE`
                    : listing.tenureLabel || `${totalMachines} Machines`}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                data-testid="drawer-analyze-financials"
                onClick={() => onAnalyzeListing(listing, unlockedAddress)}
                className="flex-1 h-11 px-4 rounded-lg bg-gradient-to-b from-[#D5B56E] to-[#B89246] hover:from-[#DEC17D] hover:to-[#C49D51] text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-[0_1px_2px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.45)] active:translate-y-[0.5px] transition-all"
              >
                <Calculator className="w-4 h-4" aria-hidden="true" />
                <span>
                  {disclosed ? 'Analyze Financials & Fair Value' : 'Model What-If Deal Numbers'}
                </span>
              </button>

              {isExampleBillboard ? (
                <button
                  type="button"
                  data-testid="drawer-unlock-nda"
                  onClick={() => setDemoVaultUnlocked((prev) => !prev)}
                  className="flex-1 h-11 px-4 rounded-lg bg-[#162640] hover:bg-[#1E3354] border border-[#C8A661]/60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_1px_2px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.1)] transition-all"
                >
                  {isUnlocked ? (
                    <>
                      <Lock className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      <span>Re-Lock Example NDA Vault</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      <span>Preview NDA Vault Unlock</span>
                    </>
                  )}
                </button>
              ) : !isUnlocked ? (
                <button
                  type="button"
                  data-testid="drawer-unlock-nda"
                  onClick={onRequestNda}
                  className="flex-1 h-11 px-4 rounded-lg bg-[#162640] hover:bg-[#1E3354] border border-[#C8A661]/60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_1px_2px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.1)] transition-all"
                >
                  <Lock className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                  <span>Sign Mutual NDA to Unlock Vault</span>
                </button>
              ) : !listing.ndaRequired && sellerTelHref ? (
                <a
                  href={sellerTelHref}
                  data-testid="drawer-call-seller"
                  className="flex-1 h-11 px-4 rounded-lg bg-white hover:bg-slate-100 text-[#0A1628] text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  <Phone className="w-4 h-4 text-[#9A742B]" aria-hidden="true" />
                  <span>Call Seller: {rawSellerPhone}</span>
                </a>
              ) : unlockedAddress ? (
                <button
                  type="button"
                  data-testid="drawer-grade-address"
                  onClick={() => onGradeExactAddress(unlockedAddress)}
                  className="flex-1 h-11 px-4 rounded-lg bg-white hover:bg-slate-100 text-[#0A1628] text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  <MapPin className="w-4 h-4 text-[#9A742B]" aria-hidden="true" />
                  <span>Grade Exact Address (CLEANBI™)</span>
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              WashBizHub never invents revenue or pre-bakes Marketplace grades — click{' '}
              <strong className="text-slate-200">
                {disclosed ? 'Analyze Financials & Fair Value' : 'Model What-If Deal Numbers'}
              </strong>{' '}
              to stress-test rent, utility turns, and equipment floor value in Deal Simulator Pro.
            </p>
          </div>

          {/* Operational & Facility Specifications */}
          <div className="space-y-3">
            <h4 className="text-xs font-mono uppercase tracking-[0.14em] text-slate-500 font-semibold">
              Facility &amp; Operating Specifications
            </h4>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {[
                {
                  label: 'Occupancy Cost',
                  value: listing.realEstateIncluded
                    ? '$0 / mo (RE Included)'
                    : listing.monthlyRent > 0
                      ? `${fmtUsd(listing.monthlyRent)} / mo (${rentToRev.toFixed(1)}%)`
                      : 'Verify Rent w/ Seller',
                },
                {
                  label: 'Lease Control',
                  value: listing.realEstateIncluded
                    ? 'Fee-Simple Ownership'
                    : listing.leaseYearsRemaining > 0
                      ? `${listing.leaseYearsRemaining} Yrs Remaining`
                      : 'Verify Lease w/ Seller',
                },
                {
                  label: 'Machine Fleet',
                  value: `${totalMachines} Total (${listing.washerCount}W / ${listing.dryerCount}D)`,
                },
                {
                  label: 'Floor Area',
                  value: `${listing.sqFt.toLocaleString()} sq ft`,
                },
                {
                  label: 'Payment System',
                  value: listing.paymentSystem,
                },
                {
                  label: 'Equipment Brands',
                  value:
                    listing.avgEquipmentAgeYears > 0
                      ? `${listing.avgEquipmentAgeYears} yrs · ${listing.equipmentBrands.join(', ')}`
                      : listing.equipmentBrands.join(' · '),
                },
                {
                  label: 'WDF / Bonus Space',
                  value:
                    listing.wdfMonthlyRevenue > 0
                      ? `${fmtUsd(listing.wdfMonthlyRevenue)} / mo`
                      : 'Self-Serve + Flex Upside',
                },
                {
                  label: 'Operating Model',
                  value:
                    listing.hoursWeeklyOwner > 0
                      ? `${listing.attendedMode} (~${listing.hoursWeeklyOwner} hrs/wk)`
                      : `${listing.attendedMode}${listing.tenureLabel ? ` · ${listing.tenureLabel}` : ''}`,
                },
                {
                  label: 'Financing Pathways',
                  value: [
                    listing.sbaEligible ? 'SBA Eligible' : null,
                    listing.sellerFinancingAvailable ? 'Seller Carry' : null,
                    listing.realEstateIncluded ? '25-Yr RE' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || (listing.askingPriceNote ? `Cash / ${listing.askingPriceNote}` : 'Cash / Conventional'),
                },
              ].map((spec) => (
                <div key={spec.label} className="bg-white p-3.5">
                  <dt className="text-[11px] font-medium text-slate-500">{spec.label}</dt>
                  <dd className="text-xs sm:text-[13px] font-semibold text-[#0A1628] mt-1 font-mono tabular-nums">
                    {spec.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Investment Highlights */}
          {listing.highlights.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-mono uppercase tracking-[0.14em] text-slate-500 font-semibold">
                Verified Listing Highlights
              </h4>
              <ul className="space-y-2">
                {listing.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2.5 text-sm text-slate-700">
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* CONFIDENTIAL DATA VAULT (NDA-GATED) */}
          <section
            data-testid="confidential-vault-section"
            className={`rounded-xl border p-5 space-y-4 ${
              isUnlocked
                ? 'bg-emerald-50/40 border-emerald-200'
                : 'bg-[#F8FAFC] border-slate-200'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                {isUnlocked ? (
                  <Unlock className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                ) : (
                  <Lock className="w-4 h-4 text-[#9A742B]" aria-hidden="true" />
                )}
                <h4 className="text-sm font-bold text-[#0A1628]">
                  Confidential Data Vault
                </h4>
              </div>
              {ndaUnlock ? (
                <span className="text-[11px] font-mono text-emerald-800 font-semibold">
                  Executed NDA {ndaUnlock.ndaReceiptId} · {ndaUnlock.signedAtIso.slice(0, 10)}
                </span>
              ) : !listing.ndaRequired ? (
                <span className="text-[11px] font-mono text-slate-600">
                  Open-Address Listing — Full Details Visible
                </span>
              ) : (
                <span className="text-[11px] font-mono text-[#9A742B] font-semibold">
                  Protected Under 24-Mo Mutual NDA
                </span>
              )}
            </div>

            {isUnlocked ? (
              <div
                data-testid="confidential-vault-unlocked"
                className="space-y-3.5 text-xs sm:text-[13px]"
              >
                <div className="rounded-lg bg-white border border-emerald-200 p-3.5 space-y-1">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-800 font-bold flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Exact Street Address &amp; Parcel</span>
                  </div>
                  <div className="text-sm font-bold text-[#0A1628]">
                    {effectiveVault.exactStreetAddress}
                  </div>
                  <div className="text-xs text-slate-600">{effectiveVault.plazaOrParcelName}</div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-lg bg-white border border-slate-200 p-3.5 space-y-1">
                    <div className="text-[11px] font-bold text-[#0A1628] flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#9A742B]" aria-hidden="true" />
                      <span>Verified 24-Month P&amp;L Notes</span>
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {effectiveVault.verifiedPnlSummary}
                    </p>
                  </div>

                  <div className="rounded-lg bg-white border border-slate-200 p-3.5 space-y-1">
                    <div className="text-[11px] font-bold text-[#0A1628] flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[#9A742B]" aria-hidden="true" />
                      <span>Lease &amp; Real Estate Abstract</span>
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {effectiveVault.leaseAbstract}
                    </p>
                  </div>

                  <div className="rounded-lg bg-white border border-slate-200 p-3.5 space-y-1">
                    <div className="text-[11px] font-bold text-[#0A1628]">
                      Utilities &amp; Water-Bill Audit
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {effectiveVault.monthlyUtilitiesBreakdown}
                    </p>
                    <p className="text-slate-500 text-[11px] leading-relaxed pt-1">
                      {effectiveVault.waterAuditNotes}
                    </p>
                  </div>

                  <div className="rounded-lg bg-white border border-slate-200 p-3.5 space-y-1">
                    <div className="text-[11px] font-bold text-[#0A1628]">
                      Equipment Serial &amp; Fleet Manifest
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {effectiveVault.equipmentSerialSummary}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-[#0A1628] text-white p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono text-[#C8A661] uppercase">
                      {sellerTelHref && !hasBrokerEmail
                        ? 'Direct Seller Contact (Serious Buyers)'
                        : 'Direct Listing Desk Contact'}
                    </div>
                    <div className="text-xs font-semibold text-white mt-0.5">
                      {[
                        effectiveVault.brokerContactName,
                        rawSellerPhone || null,
                        hasBrokerEmail ? effectiveVault.brokerDirectEmail : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {sellerTelHref && (
                      <a
                        href={sellerTelHref}
                        className="h-9 px-3.5 rounded-md bg-gradient-to-b from-[#D5B56E] to-[#B89246] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm"
                      >
                        <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Call {rawSellerPhone}</span>
                      </a>
                    )}
                    {hasBrokerEmail && (
                      <a
                        href={`mailto:${effectiveVault.brokerDirectEmail}?subject=${encodeURIComponent(
                          `Walkthrough & Diligence Request — ${listing.codeName} (${ndaUnlock?.ndaReceiptId || 'Open Listing'})`
                        )}`}
                        className="h-9 px-3.5 rounded-md bg-gradient-to-b from-[#D5B56E] to-[#B89246] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm"
                      >
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Request Private Walkthrough</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div data-testid="confidential-vault-locked" className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  To protect the seller&apos;s staff, landlord relationship, and ongoing retail
                  operations, execute a 30-second electronic Mutual NDA to immediately reveal:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700">
                  {[
                    'Exact Street Address & Shopping Center Name',
                    '24-Month POS & Tax-Verified P&L Notes',
                    'Municipal Water & Utility Bill Audit Trail',
                    'Transferable Lease & Renewal Option Abstract',
                    'Full Washer/Dryer Capacity & Serial Manifest',
                    'Direct Broker Walkthrough & LOI Desk Access',
                  ].map((item) => (
                    <div
                      key={item}
                      className="flex items-center gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2"
                    >
                      <ShieldCheck
                        className="w-3.5 h-3.5 text-[#9A742B] shrink-0"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
                {isExampleBillboard ? (
                  <button
                    type="button"
                    onClick={() => setDemoVaultUnlocked(true)}
                    className="h-10 px-5 rounded-lg bg-[#0A1628] hover:bg-[#13223A] text-white text-xs font-bold inline-flex items-center gap-2 shadow-[0_1px_2px_rgba(10,22,40,0.28),inset_0_1px_0_rgba(255,255,255,0.12)] transition-all"
                  >
                    <Unlock className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                    <span>Preview Unlocked NDA Vault (Example)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRequestNda}
                    className="h-10 px-5 rounded-lg bg-[#0A1628] hover:bg-[#13223A] text-white text-xs font-bold inline-flex items-center gap-2 shadow-[0_1px_2px_rgba(10,22,40,0.28),inset_0_1px_0_rgba(255,255,255,0.12)] transition-all"
                  >
                    <Lock className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                    <span>Execute Instant Mutual NDA</span>
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
