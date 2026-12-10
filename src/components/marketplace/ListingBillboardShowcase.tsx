import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Calculator,
  Film,
  Images,
  Lock,
  MapPin,
  Pause,
  Play,
  Store,
} from 'lucide-react';
import {
  BILLBOARD_EXAMPLE_TEMPLATES,
  type BillboardExampleTemplate,
} from '../../config/marketplace-catalog';
import {
  computeImpliedMultiple,
  getTotalMachineCount,
  type MarketplaceListing,
} from '../../engines/marketplace-matching';

export interface ListingBillboardShowcaseProps {
  variant?: 'full' | 'compact';
  onListStore: () => void;
  onPreviewDealRoom: (listing: MarketplaceListing) => void;
  onAnalyzeExample: (listing: MarketplaceListing) => void;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function ListingBillboardShowcase({
  variant = 'full',
  onListStore,
  onPreviewDealRoom,
  onAnalyzeExample,
}: ListingBillboardShowcaseProps) {
  const [activeKey, setActiveKey] = useState<BillboardExampleTemplate['key']>('turnkey_card');
  const [mediaMode, setMediaMode] = useState<'photos' | 'video'>('photos');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [tourPlaying, setTourPlaying] = useState(false);

  const template =
    BILLBOARD_EXAMPLE_TEMPLATES.find((t) => t.key === activeKey) ??
    BILLBOARD_EXAMPLE_TEMPLATES[0];
  const { listing, photoExamples } = template;
  const activePhoto = photoExamples[photoIndex] ?? photoExamples[0];
  const chapters = listing.walkthroughChapters;
  const activeChapter = chapters[chapterIndex] ?? chapters[0];
  const multiple = computeImpliedMultiple(listing.askingPrice, listing.annualSde);
  const totalMachines = getTotalMachineCount(listing);

  useEffect(() => {
    setPhotoIndex(0);
    setChapterIndex(0);
    setTourPlaying(false);
  }, [activeKey]);

  useEffect(() => {
    if (!tourPlaying || mediaMode !== 'video' || chapters.length === 0) return;
    const timer = window.setInterval(() => {
      setChapterIndex((prev) => (prev + 1) % chapters.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [tourPlaying, mediaMode, chapters.length]);

  if (variant === 'compact') {
    return (
      <section
        data-testid="marketplace-billboard-compact"
        aria-label="Feature Your Laundromat Billboard Slot"
        className="rounded-2xl bg-[#0A1628] text-white border border-slate-800 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-md"
      >
        <div className="space-y-2 max-w-2xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#C8A661] font-semibold">
            Open Billboard Slot · Feature Your Laundromat Here
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white [text-wrap:balance]">
            Put Your Price, NDA-Protected Location &amp; Floor Video in Front of Vetted Buyers.
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Your exact street address and P&amp;L stay hidden behind a 24-month Mutual NDA while
            verified buyers underwrite your store directly in Deal Simulator Pro.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            data-testid="billboard-compact-list-btn"
            onClick={onListStore}
            className="h-11 px-5 rounded-lg bg-gradient-to-b from-[#D8BA74] to-[#B79144] hover:from-[#E1C482] hover:to-[#C39D4E] text-[#0A1628] text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-[0_2px_6px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.48)] transition-all cursor-pointer"
          >
            <Store className="w-4 h-4" aria-hidden="true" />
            <span>List Your Laundromat Now</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="billboard-compact-preview-btn"
            onClick={() => onPreviewDealRoom(listing)}
            className="h-11 px-4 rounded-lg border border-slate-700 bg-[#13223A] hover:border-[#C8A661] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>Preview Example Listing</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      data-testid="marketplace-billboard-showcase"
      aria-label="Example Laundromat Listing Billboard"
      className="rounded-2xl bg-white border border-slate-200/90 shadow-[0_6px_28px_rgba(10,22,40,0.06)] overflow-hidden"
    >
      {/* Top Billboard Header Strip */}
      <div className="px-5 sm:px-7 py-4 bg-[#0A1628] text-white border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#C8A661] font-semibold">
            Example Listing Billboard · Your Store Featured Here
          </div>
          <p className="text-xs sm:text-sm text-slate-300">
            Preview how your laundromat presents on WashBizHub — zero fake inventory, just your
            real price, NDA-locked location, photos, and walkthrough video.
          </p>
        </div>

        {/* Example Format Switcher */}
        <div
          role="tablist"
          aria-label="Example billboard formats"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#0F1D34] p-1 border border-slate-800 shrink-0"
        >
          {BILLBOARD_EXAMPLE_TEMPLATES.map((item) => {
            const active = item.key === activeKey;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`billboard-template-tab-${item.key}`}
                onClick={() => setActiveKey(item.key)}
                className={`h-8 px-3 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#C8A661] text-[#0A1628] shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                {item.tabLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Billboard Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* LEFT (7 Cols): YOUR PHOTOS & WALKTHROUGH VIDEO HERE */}
        <div className="lg:col-span-7 p-5 sm:p-7 bg-[#F8FAFC] border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-semibold">
              {template.mediaPrompt}
            </span>

            <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-lg bg-white p-1 border border-slate-200 shadow-xs gap-1">
              <button
                type="button"
                data-testid="billboard-media-photos-tab"
                onClick={() => {
                  setMediaMode('photos');
                  setTourPlaying(false);
                }}
                className={`min-h-8 px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                  mediaMode === 'photos'
                    ? 'bg-[#0A1628] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                <Images className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Photos ({photoExamples.length})</span>
              </button>
              <button
                type="button"
                data-testid="billboard-media-video-tab"
                onClick={() => setMediaMode('video')}
                className={`min-h-8 px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                  mediaMode === 'video'
                    ? 'bg-[#0A1628] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                <Film className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                <span>Video Tour</span>
              </button>
            </div>
          </div>

          {mediaMode === 'photos' ? (
            <div className="space-y-3">
              <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
                <img
                  src={activePhoto.src}
                  alt={activePhoto.slotLabel}
                  className="w-full h-full object-cover transition-opacity duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A1628]/85 via-[#0A1628]/15 to-[#0A1628]/25 pointer-events-none" />

                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                  <span className="px-2.5 py-1 rounded-md bg-[#0A1628]/85 backdrop-blur-sm text-[11px] font-semibold text-white inline-flex items-center gap-1.5 border border-white/15">
                    <Lock className="w-3 h-3 text-[#C8A661]" aria-hidden="true" />
                    <span>Example Slot · NDA Protects Exact Location</span>
                  </span>
                </div>

                <div className="absolute bottom-3 left-4 right-4 text-white space-y-0.5 pointer-events-none">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#E5C989]">
                    {activePhoto.slotLabel}
                  </div>
                  <p className="text-xs sm:text-[13px] text-slate-100 leading-snug">
                    {activePhoto.caption}
                  </p>
                </div>
              </div>

              {/* 4 Clickable Photo Slot Examples */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {photoExamples.map((photo, idx) => {
                  const selected = idx === photoIndex;
                  return (
                    <button
                      key={photo.slotLabel}
                      type="button"
                      onClick={() => setPhotoIndex(idx)}
                      className={`group text-left rounded-lg overflow-hidden border transition-all cursor-pointer bg-white ${
                        selected
                          ? 'border-[#C8A661] ring-2 ring-[#C8A661]/30'
                          : 'border-slate-200 opacity-80 hover:opacity-100'
                      }`}
                    >
                      <div className="aspect-[16/10] w-full bg-slate-100 overflow-hidden">
                        <img
                          src={photo.src}
                          alt={photo.slotLabel}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="px-2 py-1.5 text-[10px] sm:text-[11px] font-semibold text-slate-700 truncate">
                        {photo.slotLabel.replace(/^Photo \d+ · /, '').split(' & ')[0].split(' ')[0] === 'Main'
                          ? 'Floor'
                          : photo.slotLabel.replace(/^Photo \d+ · /, '').split(' ')[0]}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-[#0A1628] border border-slate-800 text-white">
                {activeChapter && (
                  <>
                    <img
                      src={listing.images[activeChapter.photoIndex] ?? listing.images[0]}
                      alt={activeChapter.title}
                      className={`w-full h-full object-cover transition-transform duration-[4200ms] ease-linear ${
                        tourPlaying ? 'scale-105' : 'scale-100'
                      }`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0A1628]/95 via-[#0A1628]/35 to-[#0A1628]/25" />
                    <div className="absolute bottom-4 left-4 right-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                      <div className="space-y-1 max-w-lg">
                        <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#C8A661]">
                          Example Tour · {activeChapter.timestampLabel} ·{' '}
                          {activeChapter.metricsCallout}
                        </div>
                        <div className="text-sm sm:text-base font-bold text-white">
                          {activeChapter.title}
                        </div>
                        <p className="text-xs text-slate-200 leading-relaxed">
                          {activeChapter.caption}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTourPlaying((p) => !p)}
                        className="h-10 px-4 rounded-lg bg-gradient-to-b from-[#D5B56E] to-[#B89246] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 shadow-md cursor-pointer"
                      >
                        {tourPlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Pause Preview</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Play Example Tour</span>
                          </>
                        )}
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {chapters.map((ch, idx) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setChapterIndex(idx);
                      setTourPlaying(false);
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      idx === chapterIndex
                        ? 'bg-[#0A1628] border-[#0A1628] text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <div
                      className={`text-[10px] font-mono ${
                        idx === chapterIndex ? 'text-[#E5C989]' : 'text-[#9A742B]'
                      }`}
                    >
                      {ch.timestampLabel}
                    </div>
                    <div className="text-xs font-semibold line-clamp-1 mt-0.5">{ch.title}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT (5 Cols): YOUR PRICE HERE · YOUR LOCATION HERE · LIST NOW CTA */}
        <div className="lg:col-span-5 p-5 sm:p-7 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            {/* Slot Header */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#9A742B] font-semibold">
                {template.slotTag}
              </div>
              <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0A1628] leading-snug [text-wrap:balance]">
                {listing.headline}
              </h3>
            </div>

            {/* Slot 1: Your Location Here */}
            <div className="rounded-xl bg-[#F8FAFC] border border-dashed border-slate-300 p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#9A742B] font-bold flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{template.locationPrompt}</span>
                </span>
                <span className="text-[10px] font-mono text-slate-500">NDA Vault</span>
              </div>
              <div className="text-sm font-bold text-[#0A1628]">
                Your Metro &amp; Corridor ·{' '}
                <span className="font-normal text-slate-600">
                  e.g. Suburban Retail Plaza or Signalized Corner
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Exact street address, shopping center name, and lease terms stay private until a
                buyer executes a 24-month Mutual NDA.
              </p>
            </div>

            {/* Slot 2: Your Price & Financials Here */}
            <div className="rounded-xl bg-[#F8FAFC] border border-dashed border-slate-300 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#9A742B] font-bold">
                  {template.pricePrompt}
                </span>
                <span className="text-[10px] font-mono text-slate-500">Example Benchmarks</span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                    Your Price
                  </div>
                  <div className="text-base sm:text-lg font-mono font-bold tabular-nums text-[#0A1628] mt-0.5">
                    {fmtUsd(listing.askingPrice)}
                  </div>
                  <div className="text-[10px] text-slate-500">Example asking</div>
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                    Annual SDE
                  </div>
                  <div className="text-base sm:text-lg font-mono font-bold tabular-nums text-emerald-800 mt-0.5">
                    {fmtUsd(listing.annualSde)}
                  </div>
                  <div className="text-[10px] text-slate-500">Example net</div>
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                    Multiple
                  </div>
                  <div className="text-base sm:text-lg font-mono font-semibold tabular-nums text-slate-800 mt-0.5">
                    {multiple.toFixed(2)}x
                  </div>
                  <div className="text-[10px] text-slate-500">Auto-computed</div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200/80 text-xs text-slate-600">
                Example specs: {totalMachines} machines · {listing.sqFt.toLocaleString()} sq ft ·{' '}
                {listing.realEstateIncluded
                  ? 'Fee-simple deed ($0 rent)'
                  : `${listing.leaseYearsRemaining}-yr lease · ${fmtUsd(listing.monthlyRent)}/mo`}
              </div>
            </div>
          </div>

          {/* Primary + Interactive Preview Actions */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              data-testid="billboard-claim-slot-btn"
              onClick={onListStore}
              className="w-full h-12 px-5 rounded-lg bg-gradient-to-b from-[#D8BA74] to-[#B79144] hover:from-[#E1C482] hover:to-[#C39D4E] text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-[0_2px_6px_rgba(10,22,40,0.18),inset_0_1px_0_rgba(255,255,255,0.5)] active:translate-y-[0.5px] transition-all cursor-pointer"
            >
              <Store className="w-4 h-4" aria-hidden="true" />
              <span>Claim This Billboard — List Your Laundromat</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="billboard-preview-drawer-btn"
                onClick={() => onPreviewDealRoom(listing)}
                className="h-10 px-3.5 rounded-lg bg-[#0A1628] hover:bg-[#13223A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>Preview Deal Room &amp; NDA</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              </button>

              <button
                type="button"
                data-testid="billboard-analyze-example-btn"
                onClick={() => onAnalyzeExample(listing)}
                className="h-10 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5 text-[#9A742B]" aria-hidden="true" />
                <span>Test Example in Analyzer</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
