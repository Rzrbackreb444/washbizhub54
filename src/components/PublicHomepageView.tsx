import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ExternalLink,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import PlacesAddressInput from './PlacesAddressInput';
import LaundromatCompetitorMap from './LaundromatCompetitorMap';
import { DscrGaugeDial, ExpenseWaterfallBar } from './DealVisualCharts';
import type { ExpenseWaterfallSegment } from '../engines/deal-simulator-pro';
import type { LatLngPoint, ResolvedPlaceSelection } from '../lib/google-maps';
import type { CleanbiLiveLookupResponse } from '../types/cleanbi-live';
import modernStorefrontHeroPhoto from '../assets/images/nick_sold_storefront_hero_1795836870211.jpg';
import heroLaundryPhoto from '../assets/images/hero_modern_laundromat_1795800244776.jpg';
import doctrineBookPhoto from '../assets/images/laundromat_doctrine_book_1795800254515.jpg';
import {
  BRAND_NAME,
  FOUNDER_GENERATIONS,
  HOMEPAGE_FAQS,
  LARRY_LARSEN_ENDORSEMENT,
  LEGAL_COPY,
  LOGO_ASSETS,
  SCORE_NAME,
  VERIFIED_METRICS,
} from '../config/brand-constants';
import {
  PRICE_LADDER_ORDER,
  PRICING_TIERS,
  PRO_COMPARISON_LINE,
  type PricingTierId,
} from '../config/pricing';
import {
  calculateDealSimulator,
  DEFAULT_SIMULATOR_INPUT,
  evaluateAddressFreeGrade,
  type DealSimulatorInput,
  type FreeGradeResult,
} from '../engines/cleanbi-free-grade';
import {
  incrementReportsRunCount,
  persistEmailLog,
  persistEmailSequence,
  subscribeReportsRunCount,
  trackFunnelEvent,
  type EmailLogInput,
} from '../lib/funnel-and-email';

interface PublicHomepageViewProps {
  onNavigate: (path: string) => void;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function gradeAccentClasses(grade: FreeGradeResult['grade']): string {
  if (grade.startsWith('A')) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (grade.startsWith('B')) return 'bg-sky-50 text-[#1D3461] border-sky-200';
  return 'bg-amber-50 text-amber-900 border-amber-200';
}

const SAMPLE_PREVIEW_ADDRESS = '2100 Ross Ave, Dallas, TX 75201';
const SAMPLE_PREVIEW_RESULT = evaluateAddressFreeGrade(SAMPLE_PREVIEW_ADDRESS);

export default function PublicHomepageView({ onNavigate }: PublicHomepageViewProps) {
  const heroInputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLElement | null>(null);

  const [heroAddress, setHeroAddress] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('address') ?? '';
  });
  const [heroSelectedPlace, setHeroSelectedPlace] = useState<ResolvedPlaceSelection | null>(null);
  const [heroError, setHeroError] = useState<string | null>(null);
  const [footerAddress, setFooterAddress] = useState<string>('');
  const [footerSelectedPlace, setFooterSelectedPlace] = useState<ResolvedPlaceSelection | null>(null);
  const [footerError, setFooterError] = useState<string | null>(null);

  const [gradeResult, setGradeResult] = useState<FreeGradeResult | null>(null);
  const [liveLookup, setLiveLookup] = useState<CleanbiLiveLookupResponse | null>(null);
  const [gradeLoading, setGradeLoading] = useState(false);
  const [gradedLocation, setGradedLocation] = useState<LatLngPoint | null>(null);
  const [liveCompetitorCount, setLiveCompetitorCount] = useState<number | null>(null);
  const [reportsRunCount, setReportsRunCount] = useState<number | null>(null);

  // Stripe return banner (?checkout=success&order=...&tier=...)
  const [stripeReturnBanner, setStripeReturnBanner] = useState<{
    status: 'success' | 'cancelled';
    orderId: string;
    tierName: string;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('checkout');
    const orderId = params.get('order') ?? '';
    const tierKey = (params.get('tier') ?? '') as PricingTierId;
    if (status === 'success') {
      return {
        status: 'success',
        orderId,
        tierName: PRICING_TIERS[tierKey]?.name || 'WashBizHub Order',
      };
    }
    if (status === 'cancelled') {
      return {
        status: 'cancelled',
        orderId,
        tierName: PRICING_TIERS[tierKey]?.name || 'WashBizHub Order',
      };
    }
    return null;
  });

  // Free Grade Drip Email Enrollment
  const [dripEmail, setDripEmail] = useState('');
  const [dripStatus, setDripStatus] = useState<{
    state: 'idle' | 'submitting' | 'sent' | 'failed';
    message: string;
  }>({ state: 'idle', message: '' });

  // Simulator State — initialized directly with real non-zero default numbers
  const [simInput, setSimInput] = useState<DealSimulatorInput>(DEFAULT_SIMULATOR_INPUT);
  const simOutput = useMemo(() => calculateDealSimulator(simInput), [simInput]);

  // FAQ disclosure state (first item open by default for scanability)
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  // Paid Tier Checkout Modal State (server-priced Stripe Checkout + duplicate-subscription guard)
  const [checkoutTierId, setCheckoutTierId] = useState<PricingTierId | null>(null);
  const [checkoutName, setCheckoutName] = useState('');
  const [checkoutEmail, setCheckoutEmail] = useState('');
  const [checkoutAddress, setCheckoutAddress] = useState('');
  const [checkoutRequestId, setCheckoutRequestId] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutOutcome, setCheckoutOutcome] = useState<
    | {
        kind: 'checkout';
        orderId: string;
        tierName: string;
        priceDisplay: string;
        url: string;
      }
    | {
        kind: 'billing_portal';
        tierName: string;
        url: string;
        reason: string;
      }
    | null
  >(null);

  useEffect(() => {
    const unsub = subscribeReportsRunCount((count) => setReportsRunCount(count));
    return () => unsub();
  }, []);

  useEffect(() => {
    const scriptId = 'wbh-faq-jsonld';
    let scriptEl = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = scriptId;
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: HOMEPAGE_FAQS.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, []);

  function focusHeroAddressInput() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => {
      heroInputRef.current?.focus();
    }, 250);
  }

  async function runFreeGrade(
    rawInput: string,
    source: 'hero' | 'footer',
    explicitLocation?: LatLngPoint | null
  ) {
    const trimmed = rawInput.trim();
    if (trimmed.length < 4) {
      const msg = 'Enter a U.S. street address, city, or ZIP code to generate your free CLEANBI™ grade.';
      if (source === 'hero') setHeroError(msg);
      else setFooterError(msg);
      return;
    }

    if (gradeLoading) return;

    setHeroError(null);
    setFooterError(null);
    setHeroAddress(trimmed);
    setDripStatus({ state: 'idle', message: '' });
    setLiveCompetitorCount(null);
    setGradeLoading(true);

    const matchedPlace =
      explicitLocation !== undefined
        ? explicitLocation
        : source === 'hero' && heroSelectedPlace?.formattedAddress === trimmed
          ? heroSelectedPlace.location
          : source === 'footer' && footerSelectedPlace?.formattedAddress === trimmed
            ? footerSelectedPlace.location
            : null;
    setGradedLocation(matchedPlace);

    let finalGrade = evaluateAddressFreeGrade(trimmed);
    let lookupPayload: CleanbiLiveLookupResponse | null = null;

    try {
      const resp = await fetch('/api/cleanbi/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: trimmed }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as CleanbiLiveLookupResponse;
        lookupPayload = data;
        if (data.gradeResult) {
          finalGrade = data.gradeResult;
        }
        if (data.coordinates) {
          setGradedLocation(data.coordinates);
        }
        if (data.enrichmentMode === 'live_google_maps' && data.radiusCounts) {
          setLiveCompetitorCount(data.gradeResult.competitorsWithin1_5Miles);
        }
      }
    } catch {
      // Preserve clean baseline CLEANBI™ grade if server lookup is temporarily unreachable
    } finally {
      setGradeLoading(false);
    }

    setLiveLookup(lookupPayload);
    setGradeResult(finalGrade);

    void trackFunnelEvent({
      eventType: 'home_address_submitted',
      address: finalGrade.normalizedAddress,
      grade: finalGrade.grade,
    });
    void trackFunnelEvent({
      eventType: 'free_grade_viewed',
      address: finalGrade.normalizedAddress,
      grade: finalGrade.grade,
    });
    void incrementReportsRunCount();

    window.setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }

  async function handleStartFreeGradeDrip(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!gradeResult) return;
    const trimmed = dripEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setDripStatus({ state: 'failed', message: 'Enter a valid email address.' });
      return;
    }

    setDripStatus({ state: 'submitting', message: '' });
    try {
      const resp = await fetch('/api/email/free-grade-drip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmed,
          address: gradeResult.normalizedAddress,
          grade: gradeResult.grade,
          score: gradeResult.score,
          renterDensityPercent: gradeResult.renterDensityPercent,
          competitorsWithin1_5Miles: gradeResult.competitorsWithin1_5Miles,
        }),
      });
      const data = (await resp.json()) as {
        day0Log?: EmailLogInput;
        queuedLogs?: EmailLogInput[];
        resendConfigured?: boolean;
        error?: string;
      };

      if (!resp.ok || !data.day0Log) {
        setDripStatus({
          state: 'failed',
          message: data.error || 'Could not schedule the grade summary email right now.',
        });
        return;
      }

      await persistEmailLog(data.day0Log);
      if (Array.isArray(data.queuedLogs)) {
        await Promise.all(data.queuedLogs.map((q) => persistEmailLog(q)));
      }
      await persistEmailSequence({
        recipientEmail: trimmed,
        address: gradeResult.normalizedAddress,
        grade: gradeResult.grade,
        score: gradeResult.score,
        day0Status: data.day0Log.status,
      });

      if (data.day0Log.status === 'sent') {
        setDripStatus({
          state: 'sent',
          message: `Grade ${gradeResult.grade} summary sent to ${trimmed}. Day 2 checklist and Day 5 Memo guide are scheduled (one-click unsubscribe included).`,
        });
      } else {
        setDripStatus({
          state: 'failed',
          message: `Sequence logged for ${trimmed}, but live delivery failed: ${data.day0Log.errorMessage}`,
        });
      }
    } catch {
      setDripStatus({
        state: 'failed',
        message: 'Could not reach the email automation service. Try again shortly.',
      });
    }
  }

  function openCheckout(tierId: PricingTierId, prefillAddress?: string) {
    if (checkoutSubmitting) return;

    void trackFunnelEvent({
      eventType: 'price_ladder_clicked',
      tierId,
      address: prefillAddress || gradeResult?.normalizedAddress || heroAddress,
      grade: gradeResult?.grade || '',
    });

    if (tierId === 'free_grade') {
      focusHeroAddressInput();
      return;
    }

    setCheckoutTierId(tierId);
    setCheckoutAddress(prefillAddress || gradeResult?.normalizedAddress || heroAddress);
    setCheckoutRequestId(
      `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    );
    setCheckoutError(null);
    setCheckoutOutcome(null);

    void trackFunnelEvent({
      eventType: 'checkout_started',
      tierId,
      address: prefillAddress || gradeResult?.normalizedAddress || heroAddress,
      grade: gradeResult?.grade || '',
    });
  }

  async function handleCompleteOrder(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!checkoutTierId || checkoutSubmitting) return;

    const trimmedName = checkoutName.trim();
    const trimmedEmail = checkoutEmail.trim();
    const trimmedAddr = checkoutAddress.trim();

    if (!trimmedName) {
      setCheckoutError('Enter your name for the underwriting report and receipt.');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setCheckoutError('Enter a valid email address to receive your report and itemized receipt.');
      return;
    }

    const tier = PRICING_TIERS[checkoutTierId];
    setCheckoutError(null);
    setCheckoutSubmitting(true);

    try {
      const storedCustomerId = (() => {
        try {
          return window.localStorage.getItem('wbh_stripe_customer_id') || undefined;
        } catch {
          return undefined;
        }
      })();

      const resp = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tierId: checkoutTierId,
          buyerEmail: trimmedEmail,
          buyerName: trimmedName,
          address: trimmedAddr,
          stripeCustomerId: storedCustomerId,
          clientRequestId: checkoutRequestId || undefined,
        }),
      });

      const data = (await resp.json()) as {
        ok?: boolean;
        action?: 'checkout' | 'billing_portal';
        url?: string;
        orderId?: string;
        customerId?: string;
        reason?: string;
        error?: string;
      };

      if (!resp.ok || !data.url) {
        setCheckoutError(
          data.error ||
            'Stripe checkout is unavailable right now. Please try again or contact support.'
        );
        return;
      }

      if (data.customerId) {
        try {
          window.localStorage.setItem('wbh_stripe_customer_id', data.customerId);
        } catch {
          // Ignore storage quota errors
        }
      }

      if (data.action === 'billing_portal') {
        setCheckoutOutcome({
          kind: 'billing_portal',
          tierName: tier.name,
          url: data.url,
          reason:
            data.reason ||
            'An active subscription already exists for this email. Manage or upgrade in your Stripe Billing Portal.',
        });
        return;
      }

      setCheckoutOutcome({
        kind: 'checkout',
        orderId: data.orderId || 'WBH-STRIPE',
        tierName: tier.name,
        priceDisplay: tier.priceDisplay,
        url: data.url,
      });
    } catch {
      setCheckoutError('Could not reach Stripe checkout. Check your connection and try again.');
    } finally {
      setCheckoutSubmitting(false);
    }
  }

  const activeCheckoutTier = checkoutTierId ? PRICING_TIERS[checkoutTierId] : null;

  return (
    <div className="min-h-screen bg-white text-[#0A1628] pb-16 md:pb-0">
      {/* Single-Line Non-Wrapping Navigation */}
      <header className="sticky top-0 z-40 h-14 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="h-11 w-36 sm:h-12 sm:w-56 overflow-hidden flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB5B2] rounded"
            aria-label={`${BRAND_NAME} Home`}
          >
            <img
              src={LOGO_ASSETS.horizontal}
              alt="WashBizHub — Strategy, Funding, Growth"
              className="w-full h-full object-contain object-left scale-[1.35] sm:scale-[1.42] origin-left"
            />
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#1D3461]"
          >
            <a
              href="#simulator"
              className="whitespace-nowrap shrink-0 hover:text-[#0A1628] transition-colors"
            >
              Analyze &amp; Value
            </a>
            <button
              type="button"
              onClick={() => onNavigate('/buyers')}
              className="whitespace-nowrap shrink-0 hover:text-[#0A1628] transition-colors"
            >
              Buyer List
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/sellers')}
              className="whitespace-nowrap shrink-0 hover:text-[#0A1628] transition-colors"
            >
              Sell a Store
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/broker')}
              className="whitespace-nowrap shrink-0 hover:text-[#0A1628] transition-colors"
            >
              Broker Desk
            </button>
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/sellers')}
              className="md:hidden text-xs font-medium text-[#1D3461] hover:text-[#0A1628] whitespace-nowrap shrink-0"
            >
              Sell a Store
            </button>
            <button
              type="button"
              onClick={focusHeroAddressInput}
              className="min-h-[36px] sm:min-h-[38px] px-3 sm:px-4 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
            >
              Score free
            </button>
          </div>
        </div>
      </header>

      <main>
        {stripeReturnBanner && (
          <div
            role="status"
            className={`border-b ${
              stripeReturnBanner.status === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {stripeReturnBanner.status === 'success'
                    ? `Payment received for ${stripeReturnBanner.tierName}${
                        stripeReturnBanner.orderId ? ` (${stripeReturnBanner.orderId})` : ''
                      }. Your itemized receipt and Billing Portal link are being sent to your email.`
                    : `Checkout cancelled for ${stripeReturnBanner.tierName}. No charge was made.`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStripeReturnBanner(null)}
                aria-label="Dismiss payment status banner"
                className="p-1 text-slate-500 hover:text-[#0A1628]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* SECTION 1: HERO */}
        <section
          aria-labelledby="hero-heading"
          className="bg-white border-b border-slate-200/80"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="space-y-4">
                <h1
                  id="hero-heading"
                  className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#0A1628] leading-[1.08]"
                >
                  Underwrite the location before you offer.
                </h1>
                <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                  Paste any U.S. address. Get a free A–C grade on renter density, competition and income in about 30 seconds. Built by a third-generation laundromat family.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runFreeGrade(heroAddress, 'hero');
                }}
                noValidate
                className="space-y-2.5 max-w-xl"
              >
                <label htmlFor="hero-address-input" className="sr-only">
                  Enter any U.S. laundromat street address, city, or ZIP code
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <PlacesAddressInput
                    id="hero-address-input"
                    inputRef={heroInputRef}
                    value={heroAddress}
                    onChange={(nextVal) => {
                      setHeroAddress(nextVal);
                      setHeroSelectedPlace(null);
                      if (heroError) setHeroError(null);
                    }}
                    onSelectPlace={(place) => {
                      setHeroSelectedPlace(place);
                      runFreeGrade(place.formattedAddress, 'hero', place.location);
                    }}
                    showPinIcon
                    placeholder="2100 Ross Ave, Dallas, TX 75201"
                    className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 text-sm sm:text-base text-[#0A1628] bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2] focus:border-[#2BB5B2]"
                  />
                  <button
                    type="submit"
                    disabled={gradeLoading}
                    className="min-h-[48px] px-6 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] disabled:opacity-70 text-[#0A1628] text-sm sm:text-base font-bold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A1628]"
                  >
                    {gradeLoading ? 'Grading...' : 'Get my free grade'}
                  </button>
                </div>

                {heroError && (
                  <p
                    role="alert"
                    className="text-xs sm:text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
                  >
                    {heroError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-slate-600 pt-1">
                  <span className="font-medium text-[#0A1628]">No signup. No credit card.</span>
                  <span aria-hidden="true" className="text-slate-300">
                    &middot;
                  </span>
                  <span className="tabular-nums text-[#1D3461]">
                    {reportsRunCount === null
                      ? 'Syncing live CLEANBI™ counter...'
                      : reportsRunCount === 0
                        ? 'Live CLEANBI™ report engine ready'
                        : `${reportsRunCount.toLocaleString()} live CLEANBI™ ${
                            reportsRunCount === 1 ? 'grade' : 'grades'
                          } run`}
                  </span>
                </div>
              </form>
            </div>

            {/* Right Founder / Product Visual Showcase */}
            <div className="lg:col-span-5">
              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] overflow-hidden shadow-sm">
                <div className="aspect-video w-full overflow-hidden bg-slate-100">
                  <img
                    src={modernStorefrontHeroPhoto}
                    alt="Modern brick and cedar commercial laundromat storefront at golden hour with a SOLD window sign featuring Nick Kremers, Nick in a navy suit handing storefront keys to the new owner outside the entrance doors, and a clear warm view through the glass into stainless-steel washers and dryers"
                    className="w-full h-full object-cover object-center"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="p-5 bg-white border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                        Sample {SCORE_NAME}™ Grade Preview
                      </div>
                      <div className="text-sm font-semibold text-[#0A1628] mt-0.5 truncate">
                        {SAMPLE_PREVIEW_RESULT.normalizedAddress}
                      </div>
                    </div>
                    <div
                      className={`px-3 py-1.5 rounded-md border font-mono text-lg font-bold tabular-nums shrink-0 ${gradeAccentClasses(
                        SAMPLE_PREVIEW_RESULT.grade
                      )}`}
                    >
                      {SAMPLE_PREVIEW_RESULT.grade} &middot; {SAMPLE_PREVIEW_RESULT.score}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <div className="text-slate-500">Renter Density</div>
                      <div className="font-mono font-semibold text-[#0A1628] tabular-nums mt-0.5">
                        {SAMPLE_PREVIEW_RESULT.renterDensityPercent}%
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Median Income</div>
                      <div className="font-mono font-semibold text-[#0A1628] tabular-nums mt-0.5">
                        {fmtUsd(SAMPLE_PREVIEW_RESULT.medianHouseholdIncome)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">1.5 mi Rivals</div>
                      <div className="font-mono font-semibold text-[#0A1628] tabular-nums mt-0.5">
                        {SAMPLE_PREVIEW_RESULT.competitorsWithin1_5Miles}{' '}
                        {SAMPLE_PREVIEW_RESULT.competitorsWithin1_5Miles === 1 ? 'store' : 'stores'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* INSTANT FREE GRADE RESULTS PANEL (renders upon address submit) */}
        {gradeResult && (
          <section
            ref={resultsRef}
            aria-label="CLEANBI Free Grade Result"
            className="bg-[#F8FAFC] border-b border-slate-200"
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
              <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-6">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 border-b border-slate-200 pb-6">
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                      Instant {SCORE_NAME}™ Location Grade
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-[#0A1628]">
                      {gradeResult.normalizedAddress}
                    </h2>
                    <p className="text-sm text-slate-600 max-w-2xl">{gradeResult.marketSignal}</p>
                  </div>
                  <div
                    className={`px-4 py-3 rounded-lg border text-center shrink-0 ${gradeAccentClasses(
                      gradeResult.grade
                    )}`}
                  >
                    <div className="text-xs font-semibold uppercase tracking-wide">Grade</div>
                    <div className="text-3xl font-extrabold font-mono tabular-nums leading-tight">
                      {gradeResult.grade}
                    </div>
                    <div className="text-xs font-mono tabular-nums mt-0.5">
                      {gradeResult.score}/100
                    </div>
                  </div>
                </div>

                {/* Key Metrics Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-4 rounded-md bg-[#F8FAFC] border border-slate-200">
                    <div className="text-xs text-slate-500">Renter Density</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {gradeResult.renterDensityPercent}%
                    </div>
                  </div>
                  <div className="p-4 rounded-md bg-[#F8FAFC] border border-slate-200">
                    <div className="text-xs text-slate-500">Median Household Income</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {fmtUsd(gradeResult.medianHouseholdIncome)}
                    </div>
                  </div>
                  <div className="p-4 rounded-md bg-[#F8FAFC] border border-slate-200">
                    <div className="text-xs text-slate-500">
                      Competitors (1.5 mi)
                      {liveCompetitorCount !== null && (
                        <span className="ml-1 text-[10px] font-semibold text-[#2BB5B2]">
                          Live
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {liveCompetitorCount !== null
                        ? liveCompetitorCount
                        : gradeResult.competitorsWithin1_5Miles}
                    </div>
                  </div>
                  <div className="p-4 rounded-md bg-[#F8FAFC] border border-slate-200">
                    <div className="text-xs text-slate-500">Est. 1-Mile Population</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {gradeResult.estimatedPopulation1Mile.toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Server-verified 1/3/5-mile Google Maps competitor enrichment */}
                {liveLookup && (
                  <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#0A1628]">
                        {liveLookup.enrichmentMode === 'live_google_maps'
                          ? 'Live Google Maps Competitor Audit (1 / 3 / 5 Miles)'
                          : 'CLEANBI™ Location Data Status'}
                      </span>
                      {liveLookup.coordinates && (
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {liveLookup.coordinates.lat.toFixed(5)}, {liveLookup.coordinates.lng.toFixed(5)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">{liveLookup.statusMessage}</p>

                    {liveLookup.radiusCounts && (
                      <div className="grid grid-cols-3 gap-3 pt-1">
                        <div className="bg-white border border-slate-200 rounded px-3 py-2">
                          <div className="text-[11px] text-slate-500">Within 1 Mile</div>
                          <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                            {liveLookup.radiusCounts.within1Mile}
                          </div>
                        </div>
                        <div className="bg-white border border-slate-200 rounded px-3 py-2">
                          <div className="text-[11px] text-slate-500">Within 3 Miles</div>
                          <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                            {liveLookup.radiusCounts.within3Miles}
                          </div>
                        </div>
                        <div className="bg-white border border-slate-200 rounded px-3 py-2">
                          <div className="text-[11px] text-slate-500">Within 5 Miles</div>
                          <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                            {liveLookup.radiusCounts.within5Miles}
                          </div>
                        </div>
                      </div>
                    )}

                    {liveLookup.competitors.length > 0 && (
                      <div className="overflow-x-auto border border-slate-200 rounded bg-white">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                              <th className="py-2 px-3">Nearby Laundromat</th>
                              <th className="py-2 px-3">Distance</th>
                              <th className="py-2 px-3">Google Rating</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {liveLookup.competitors.slice(0, 6).map((comp) => (
                              <tr key={comp.placeId}>
                                <td className="py-2 px-3">
                                  <div className="font-medium text-[#0A1628]">{comp.name}</div>
                                  {comp.formattedAddress && (
                                    <div className="text-[11px] text-slate-500 truncate max-w-xs">
                                      {comp.formattedAddress}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums text-[#1D3461] whitespace-nowrap">
                                  {comp.distanceMiles.toFixed(2)} mi
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                  {comp.rating !== null
                                    ? `${comp.rating.toFixed(1)} (${comp.userRatingCount ?? 0})`
                                    : 'Unrated'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Live Interactive Google Maps Subject & Competitor Map */}
                <LaundromatCompetitorMap
                  address={gradeResult.normalizedAddress}
                  resolvedLocation={gradedLocation}
                  radiusMiles={3}
                  title={`Live ${SCORE_NAME}™ Location & Competitor Map`}
                  onCompetitorsLoaded={(items) => setLiveCompetitorCount(items.length)}
                />

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* What to Verify Next */}
                  <div className="lg:col-span-7 space-y-3">
                    <h3 className="text-sm font-bold text-[#0A1628]">
                      What to verify next on this deal
                    </h3>
                    <ul className="space-y-2 text-sm text-slate-700">
                      {gradeResult.verifyNext.map((item) => (
                        <li key={item} className="flex items-start gap-2.5">
                          <Check
                            className="w-4 h-4 text-[#2BB5B2] mt-0.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Optional Free Grade Drip Email Follow-Up */}
                    <form
                      onSubmit={(e) => void handleStartFreeGradeDrip(e)}
                      className="pt-4 border-t border-slate-200 space-y-2"
                    >
                      <label
                        htmlFor="drip-email-input"
                        className="block text-xs font-semibold text-[#1D3461]"
                      >
                        Optional: Email me this grade + 3-part underwriting checklist (Day 0, Day 2, Day 5)
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="drip-email-input"
                          type="email"
                          value={dripEmail}
                          onChange={(e) => setDripEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="flex-1 min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                        />
                        <button
                          type="submit"
                          disabled={dripStatus.state === 'submitting'}
                          className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5"
                        >
                          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {dripStatus.state === 'submitting' ? 'Sending...' : 'Email Summary'}
                          </span>
                        </button>
                      </div>
                      {dripStatus.message && (
                        <p
                          role="status"
                          className={`text-xs ${
                            dripStatus.state === 'sent' ? 'text-emerald-700' : 'text-amber-800'
                          }`}
                        >
                          {dripStatus.message}
                        </p>
                      )}
                    </form>
                  </div>

                  {/* ONE Dominant NextCTA: $49 Full CLEANBI Report */}
                  <div className="lg:col-span-5 rounded-lg border border-[#0A1628]/15 bg-[#0A1628] text-white p-6 space-y-4">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold uppercase tracking-wide text-[#C8A661]">
                        Recommended Next Step
                      </div>
                      <h3 className="text-lg font-bold">
                        {PRICING_TIERS.full_cleanbi.name} — {PRICING_TIERS.full_cleanbi.priceDisplay}
                      </h3>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Prefilled for <span className="text-white font-medium">{gradeResult.normalizedAddress}</span>. Unlocks the full 100-point factor breakdown, 1/3/5-mile competitor saturation map, and target rent-to-revenue ceiling.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCheckout('full_cleanbi', gradeResult.normalizedAddress)}
                      className="w-full min-h-[46px] px-5 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                    >
                      <span>Unlock Full {SCORE_NAME}™ Report — $49</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <p className="text-[11px] text-slate-300">
                      One-time report · Backed by our 30-day money-back guarantee.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* SECTION 2: PROOF STRIP */}
        <section aria-label="Verified platform reach" className="bg-[#0A1628] text-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs sm:text-sm font-medium text-slate-100 text-center">
            <span>
              <strong className="text-[#C8A661] font-mono tabular-nums">
                {VERIFIED_METRICS.facebookCommunityMembers}
              </strong>{' '}
              in our Facebook community
            </span>
            <span aria-hidden="true" className="text-slate-500 hidden sm:inline">
              &middot;
            </span>
            <span>
              <strong className="text-[#2BB5B2] font-mono tabular-nums">
                {VERIFIED_METRICS.laundromatsMapped}
              </strong>{' '}
              laundromats mapped
            </span>
            <span aria-hidden="true" className="text-slate-500 hidden sm:inline">
              &middot;
            </span>
            <span>
              From the authors of <em className="not-italic font-semibold text-white">{VERIFIED_METRICS.bookTitle}</em>
            </span>
          </div>
        </section>

        {/* SECTION 3: HOW IT WORKS */}
        <section className="bg-white border-b border-slate-200/80">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
            <div className="max-w-2xl space-y-2 mb-10">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                How It Works
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628]">
                Three steps from listing address to clear next move.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  step: '01',
                  title: 'Enter address',
                  body: 'Paste any U.S. laundromat street address or ZIP code—whether from a broker packet, Facebook group, or drive-by.',
                },
                {
                  step: '02',
                  title: 'Get grade',
                  body: `Receive an instant A–C ${SCORE_NAME}™ grade weighing renter density, household income, and nearby competitor saturation.`,
                },
                {
                  step: '03',
                  title: 'Know what to verify next',
                  body: 'Get a concrete checklist of water bills, lease horizons, and CapEx flags to inspect before signing an LOI.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="p-6 rounded-lg border border-slate-200 bg-[#F8FAFC] space-y-3"
                >
                  <div className="text-xs font-mono font-semibold text-[#C8A661]">
                    STEP {item.step}
                  </div>
                  <h3 className="text-lg font-bold text-[#0A1628]">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 4: DEAL SIMULATOR */}
        <section
          id="simulator"
          aria-labelledby="simulator-heading"
          className="bg-[#F8FAFC] border-b border-slate-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                Interactive Deal Underwriting
              </div>
              <h2
                id="simulator-heading"
                className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628]"
              >
                CLEANBI tells you where. The Simulator tells you whether.
              </h2>
              <p className="text-sm sm:text-base text-slate-600">
                Adjust asking price, gross revenue, rent, and debt terms to test DSCR, Year-1 cash flow, and cash-on-cash return before making an offer.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Controls */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                <div>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1.5">
                    <label htmlFor="sim-price">Asking Price</label>
                    <span className="font-mono font-semibold text-[#0A1628] tabular-nums">
                      {fmtUsd(simInput.askingPrice)}
                    </span>
                  </div>
                  <input
                    id="sim-price"
                    type="range"
                    min={100000}
                    max={1200000}
                    step={5000}
                    value={simInput.askingPrice}
                    onChange={(e) =>
                      setSimInput((prev) => ({ ...prev, askingPrice: Number(e.target.value) }))
                    }
                    className="w-full accent-[#0A1628]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1.5">
                    <label htmlFor="sim-gross">Verified Annual Gross Revenue</label>
                    <span className="font-mono font-semibold text-[#0A1628] tabular-nums">
                      {fmtUsd(simInput.annualGrossRevenue)}
                    </span>
                  </div>
                  <input
                    id="sim-gross"
                    type="range"
                    min={80000}
                    max={800000}
                    step={4000}
                    value={simInput.annualGrossRevenue}
                    onChange={(e) =>
                      setSimInput((prev) => ({
                        ...prev,
                        annualGrossRevenue: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-[#0A1628]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1.5">
                    <label htmlFor="sim-rent">Monthly Base + NNN Rent</label>
                    <span className="font-mono font-semibold text-[#0A1628] tabular-nums">
                      {fmtUsd(simInput.monthlyRent)}/mo
                    </span>
                  </div>
                  <input
                    id="sim-rent"
                    type="range"
                    min={1500}
                    max={15000}
                    step={100}
                    value={simInput.monthlyRent}
                    onChange={(e) =>
                      setSimInput((prev) => ({ ...prev, monthlyRent: Number(e.target.value) }))
                    }
                    className="w-full accent-[#0A1628]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div>
                    <label
                      htmlFor="sim-down"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Down Payment (%)
                    </label>
                    <input
                      id="sim-down"
                      type="number"
                      min={10}
                      max={100}
                      value={simInput.downPaymentPercent}
                      onChange={(e) =>
                        setSimInput((prev) => ({
                          ...prev,
                          downPaymentPercent: Number(e.target.value || 0),
                        }))
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sim-rate"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      SBA Interest Rate (%)
                    </label>
                    <input
                      id="sim-rate"
                      type="number"
                      min={4}
                      max={16}
                      step={0.25}
                      value={simInput.interestRatePercent}
                      onChange={(e) =>
                        setSimInput((prev) => ({
                          ...prev,
                          interestRatePercent: Number(e.target.value || 0),
                        }))
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                    />
                  </div>
                </div>
              </div>

              {/* Right Live Output Ledger (Always Real Non-Zero Numbers) */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center border-b border-slate-200 pb-5">
                  <div className="sm:col-span-5 flex justify-center">
                    <DscrGaugeDial dscr={simOutput.dscr} compact />
                  </div>
                  <div className="sm:col-span-7 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-medium text-slate-500">
                          Underwriting Signal
                        </div>
                        <div className="text-lg font-bold text-[#1B365D] mt-0.5">
                          {simOutput.verdict === 'strong_buy'
                            ? 'Bankable Deal Economics'
                            : simOutput.verdict === 'negotiate'
                              ? 'Negotiate Price or Lease Terms'
                              : 'Pass or Reprice Below Asking'}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs text-slate-500">Ask Multiple</div>
                        <div className="text-lg font-bold font-mono tabular-nums text-[#1B365D]">
                          {simOutput.askingMultiple.toFixed(2)}x SDE
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 rounded-md bg-[#F4F7FA] border border-slate-200">
                        <div className="text-[11px] text-slate-500">Est. Annual SDE</div>
                        <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-[#1B365D]">
                          {fmtUsd(simOutput.estimatedAnnualSde)}
                        </div>
                      </div>
                      <div className="p-3 rounded-md bg-[#F4F7FA] border border-slate-200">
                        <div className="text-[11px] text-slate-500">Year-1 Net Cash Flow</div>
                        <div
                          className={`mt-0.5 text-base font-bold font-mono tabular-nums ${
                            simOutput.yearOneNetCashFlow >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {fmtUsd(simOutput.yearOneNetCashFlow)}
                        </div>
                      </div>
                      <div className="p-3 rounded-md bg-[#F4F7FA] border border-slate-200">
                        <div className="text-[11px] text-slate-500">Cash-on-Cash Return</div>
                        <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-[#2BB3A3]">
                          {simOutput.cashOnCashPercent.toFixed(1)}%
                        </div>
                      </div>
                      <div className="p-3 rounded-md bg-[#F4F7FA] border border-slate-200">
                        <div className="text-[11px] text-slate-500">
                          Cash to Close ({simInput.downPaymentPercent}%)
                        </div>
                        <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-[#1B365D]">
                          {fmtUsd(simOutput.downPaymentDollars)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Compact Monthly Revenue-to-SDE Waterfall */}
                {(() => {
                  const monthlyGross = Math.round(simInput.annualGrossRevenue / 12);
                  const monthlySde = Math.round(simOutput.estimatedAnnualSde / 12);
                  const monthlyDebt = Math.round(simOutput.annualDebtService / 12);
                  const monthlyNet = monthlySde - monthlyDebt;
                  const monthlyUtil = Math.round(monthlyGross * 0.17);
                  const monthlyMaintPayroll = Math.max(
                    0,
                    monthlyGross - simInput.monthlyRent - monthlyUtil - monthlySde
                  );
                  const pct = (v: number) =>
                    monthlyGross > 0 ? Number(((Math.max(0, v) / monthlyGross) * 100).toFixed(1)) : 0;
                  const segs: ExpenseWaterfallSegment[] = [
                    { id: 'rent', label: 'Base + NNN Rent', monthlyAmount: simInput.monthlyRent, percentOfGross: pct(simInput.monthlyRent), color: '#1B365D' },
                    { id: 'utilities', label: 'Utilities (~17%)', monthlyAmount: monthlyUtil, percentOfGross: pct(monthlyUtil), color: '#2E5B9A' },
                    { id: 'payroll', label: 'Payroll & Maint.', monthlyAmount: monthlyMaintPayroll, percentOfGross: pct(monthlyMaintPayroll), color: '#64748B' },
                    { id: 'debt_service', label: 'Debt Service', monthlyAmount: monthlyDebt, percentOfGross: pct(monthlyDebt), color: '#C8A661' },
                    {
                      id: 'net_cash_flow',
                      label: 'Net Cash Flow',
                      monthlyAmount: monthlyNet,
                      percentOfGross: monthlyGross > 0 ? Number(((monthlyNet / monthlyGross) * 100).toFixed(1)) : 0,
                      color: monthlyNet >= 0 ? '#2BB3A3' : '#DC2626',
                    },
                  ];
                  return (
                    <ExpenseWaterfallBar
                      monthlyGross={monthlyGross}
                      monthlySde={monthlySde}
                      segments={segs}
                      compact
                    />
                  );
                })()}

                {/* Direct Launch into Full Deal Simulator Pro */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      const qs = new URLSearchParams({
                        price: String(simInput.askingPrice),
                        gross: String(simInput.annualGrossRevenue),
                        rent: String(simInput.monthlyRent),
                        down: String(simInput.downPaymentPercent),
                        rate: String(simInput.interestRatePercent),
                      });
                      onNavigate(`/simulator?${qs.toString()}`);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-md bg-[#1B365D] hover:bg-[#132948] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <span>Launch Deal Simulator Pro (Capital Stack, Retool &amp; PDF)</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openCheckout('acquisition_memo')}
                    className="text-xs font-semibold text-[#1B365D] hover:text-[#2BB3A3] underline underline-offset-4 text-left sm:text-right"
                  >
                    Full $129 Acquisition Memo
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5: 3-GENERATIONS FOUNDER STORY */}
        <section className="bg-white border-b border-slate-200/80">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-[#C8A661]">
                  Three Generations · Operator-First, Zero Broker Bias
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628]">
                  Built by a family who ran stores before software ever existed.
                </h2>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  Most listing packages are written to close a commission, not protect a buyer. WashBizHub puts operator-grade location intelligence directly in your hands—built on three generations of real laundromat ownership.
                </p>
              </div>
              <div className="lg:col-span-5">
                <figure className="rounded-lg border border-slate-200 bg-[#F8FAFC] overflow-hidden shadow-sm">
                  <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                    <img
                      src={heroLaundryPhoto}
                      alt="Modern high-spin commercial laundromat interior evaluated with CLEANBI"
                      className="w-full h-full object-cover object-center"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <figcaption className="px-4 py-2.5 bg-white border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0A1628]">Operator-Grade Floor Standard</span>
                    <span className="text-slate-500">High-spin extraction · Verified TPD</span>
                  </figcaption>
                </figure>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {FOUNDER_GENERATIONS.map((founder) => (
                <article
                  key={founder.name}
                  className="p-6 rounded-lg border border-slate-200 bg-[#F8FAFC] flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                      {founder.generation}
                    </div>
                    <h3 className="text-lg font-bold text-[#0A1628]">{founder.name}</h3>
                    <div className="text-xs font-medium text-[#1D3461]">{founder.role}</div>
                    <p className="text-sm text-slate-600 leading-relaxed pt-1">
                      {founder.summary}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 6: PRICE LADDER */}
        <section
          id="pricing"
          aria-labelledby="pricing-heading"
          className="bg-[#F8FAFC] border-b border-slate-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                Transparent Pricing
              </div>
              <h2
                id="pricing-heading"
                className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628]"
              >
                Start free. Pay only when the deal earns it.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {PRICE_LADDER_ORDER.map((tierId) => {
                const tier = PRICING_TIERS[tierId];
                const isPopular = tierId === 'acquisition_memo';
                return (
                  <div
                    key={tier.id}
                    className={`rounded-lg p-6 flex flex-col justify-between border ${
                      isPopular
                        ? 'bg-[#0A1628] text-white border-[#0A1628]'
                        : 'bg-white text-[#0A1628] border-slate-200'
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2 min-h-[22px]">
                        <h3 className="text-base font-bold">{tier.name}</h3>
                        {tier.highlightLabel && (
                          <span
                            className={`text-[11px] font-bold uppercase tracking-wide ${
                              isPopular ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                            }`}
                          >
                            {tier.highlightLabel}
                          </span>
                        )}
                      </div>

                      <div>
                        <div className="text-3xl font-extrabold font-mono tabular-nums">
                          {tier.priceDisplay}
                        </div>
                        <div
                          className={`text-xs mt-0.5 ${
                            isPopular ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {tier.billingLabel}
                        </div>
                      </div>

                      <p
                        className={`text-xs leading-relaxed ${
                          isPopular ? 'text-slate-200' : 'text-slate-600'
                        }`}
                      >
                        {tier.summary}
                      </p>

                      <ul className="space-y-2 pt-2 border-t border-slate-200/20 text-xs">
                        {tier.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2">
                            <Check
                              className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                                isPopular ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                              }`}
                              aria-hidden="true"
                            />
                            <span className={isPopular ? 'text-slate-100' : 'text-slate-700'}>
                              {feat}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={() => openCheckout(tier.id)}
                      className={`mt-6 w-full min-h-[42px] px-4 py-2 rounded-md text-xs font-bold transition-colors ${
                        isPopular
                          ? 'bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628]'
                          : 'bg-[#0A1628] hover:bg-[#1D3461] text-white'
                      }`}
                    >
                      {tier.ctaLabel}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200 text-sm text-slate-700">
              <p>
                {PRO_COMPARISON_LINE}{' '}
                <button
                  type="button"
                  onClick={() => openCheckout('pro_monthly')}
                  className="font-semibold text-[#1D3461] hover:text-[#0A1628] underline underline-offset-4"
                >
                  Start Pro ({PRICING_TIERS.pro_monthly.priceDisplay})
                </button>
              </p>
              <button
                type="button"
                onClick={() => openCheckout('broker_elite')}
                className="text-xs font-medium text-slate-500 hover:text-[#0A1628] whitespace-nowrap shrink-0 underline underline-offset-4"
              >
                Brokers &amp; multi-store teams: {PRICING_TIERS.broker_elite.name} ({PRICING_TIERS.broker_elite.priceDisplay})
              </button>
            </div>
          </div>
        </section>

        {/* SECTION 7: ENDORSEMENT & THE LAUNDROMAT DOCTRINE */}
        <section className="bg-white border-b border-slate-200/80">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#C8A661]">
                Industry Endorsement &amp; Authoritative Playbook
              </div>
              <blockquote className="text-xl sm:text-2xl font-semibold text-[#0A1628] leading-snug">
                &ldquo;{LARRY_LARSEN_ENDORSEMENT.quote}&rdquo;
              </blockquote>
              <div className="space-y-0.5">
                <div className="text-base font-bold text-[#0A1628]">
                  {LARRY_LARSEN_ENDORSEMENT.author}
                </div>
                <div className="text-sm text-slate-600">
                  {LARRY_LARSEN_ENDORSEMENT.attribution}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] overflow-hidden">
                <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                  <img
                    src={doctrineBookPhoto}
                    alt="The Laundromat Doctrine hardcover book co-authored by Nick Kremers and Larry Larsen"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 bg-white border-t border-slate-200 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#1D3461]">
                    <BookOpen className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                    <span>{VERIFIED_METRICS.bookTitle}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    The complete underwriting, due-diligence, lease-negotiation, and turnaround methodology behind the {SCORE_NAME}™ scoring system.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 8: FAQ */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="bg-[#F8FAFC] border-b border-slate-200"
        >
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                Straight Answers
              </div>
              <h2
                id="faq-heading"
                className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628]"
              >
                Frequently Asked Questions
              </h2>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
              {HOMEPAGE_FAQS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={item.question}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                    >
                      <span className="text-sm sm:text-base font-semibold text-[#0A1628]">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 9: FINAL CTA BAND */}
        <section
          aria-labelledby="final-cta-heading"
          className="bg-[#0A1628] text-white"
        >
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center space-y-6">
            <div className="space-y-2">
              <h2
                id="final-cta-heading"
                className="text-2xl sm:text-3xl font-extrabold tracking-tight"
              >
                Check the location in 30 seconds before you tour it.
              </h2>
              <p className="text-sm sm:text-base text-slate-300">
                Paste any U.S. address for a free A–C {SCORE_NAME}™ grade. No signup. No credit card.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runFreeGrade(footerAddress, 'footer');
              }}
              noValidate
              className="max-w-xl mx-auto space-y-2.5 text-left"
            >
              <label htmlFor="footer-address-input" className="sr-only">
                Property address to grade
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <PlacesAddressInput
                  id="footer-address-input"
                  value={footerAddress}
                  onChange={(nextVal) => {
                    setFooterAddress(nextVal);
                    setFooterSelectedPlace(null);
                    if (footerError) setFooterError(null);
                  }}
                  onSelectPlace={(place) => {
                    setFooterSelectedPlace(place);
                    runFreeGrade(place.formattedAddress, 'footer', place.location);
                  }}
                  placeholder="Enter any U.S. street address or ZIP..."
                  className="w-full min-h-[48px] px-4 py-2.5 text-sm sm:text-base text-[#0A1628] bg-white rounded-md border border-transparent focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                />
                <button
                  type="submit"
                  disabled={gradeLoading}
                  className="min-h-[48px] px-6 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] disabled:opacity-70 text-[#0A1628] text-sm sm:text-base font-bold whitespace-nowrap shrink-0 transition-colors"
                >
                  {gradeLoading ? 'Grading...' : 'Get my free grade'}
                </button>
              </div>
              {footerError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-amber-200 bg-white/10 border border-amber-400/30 rounded-md px-3 py-2"
                >
                  {footerError}
                </p>
              )}
            </form>

            <div className="pt-4 border-t border-white/15">
              <button
                type="button"
                onClick={() => onNavigate('/buyers')}
                className="text-xs sm:text-sm text-slate-200 hover:text-[#C8A661] underline underline-offset-4 transition-colors"
              >
                Need equipment, parts or financing? Get quotes in 60 seconds.
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Executive Footer */}
      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="h-11 w-44 overflow-hidden flex items-center">
              <img
                src={LOGO_ASSETS.horizontal}
                alt="WashBizHub"
                className="w-full h-full object-contain object-left scale-[1.42] origin-left"
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-600">
              <button
                type="button"
                onClick={() => onNavigate('/buyers')}
                className="hover:text-[#0A1628]"
              >
                Buyer List
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/sellers')}
                className="hover:text-[#0A1628]"
              >
                Sell a Store
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/refund-policy')}
                className="hover:text-[#0A1628]"
              >
                30-Day Refund Policy
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/broker')}
                className="hover:text-[#0A1628]"
              >
                Broker Login
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-500">
            <p className="font-medium text-slate-700">{LEGAL_COPY.trademarkFooter}</p>
            <p>{LEGAL_COPY.notFinancialAdvice}</p>
          </div>
        </div>
      </footer>

      {/* Mobile Sticky Bottom Bar (height 56px -> aggregate sticky <= 14% of mobile viewport) */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white border-t border-slate-200 px-4 flex items-center justify-between gap-3">
        <span className="text-xs font-semibold text-[#0A1628] truncate">
          Free {SCORE_NAME}™ Grade
        </span>
        <button
          type="button"
          onClick={focusHeroAddressInput}
          className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#C8A661] text-[#0A1628] text-xs font-bold whitespace-nowrap shrink-0"
        >
          Get my free grade
        </button>
      </div>

      {/* Paid Report / Plan Order & Automated Receipt Modal */}
      {activeCheckoutTier && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-modal-title"
          className="fixed inset-0 z-50 bg-[#0A1628]/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                  {activeCheckoutTier.billingLabel}
                </div>
                <h2 id="checkout-modal-title" className="text-lg font-bold text-[#0A1628] mt-0.5">
                  {activeCheckoutTier.name} — {activeCheckoutTier.priceDisplay}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutTierId(null)}
                aria-label="Close checkout dialog"
                className="p-1.5 text-slate-400 hover:text-[#0A1628] rounded"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {checkoutOutcome?.kind === 'checkout' ? (
              <div className="space-y-4">
                <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 space-y-1">
                  <div className="font-bold flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Secure Stripe Checkout Ready ({checkoutOutcome.orderId})</span>
                  </div>
                  <p className="text-xs">
                    Server-verified price: {checkoutOutcome.tierName} ({checkoutOutcome.priceDisplay}). Statement descriptor: WASHBIZHUB.
                  </p>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Your itemized receipt (with 30-day refund policy and 1-click Billing Portal link) is dispatched automatically upon Stripe payment confirmation.
                </p>
                <a
                  href={checkoutOutcome.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <span>Proceed to Stripe Checkout</span>
                  <ExternalLink className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                </a>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutTierId(null);
                      onNavigate('/refund-policy');
                    }}
                    className="text-xs font-semibold text-[#1D3461] underline underline-offset-4"
                  >
                    View 30-Day Refund Policy
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckoutTierId(null)}
                    className="text-xs font-medium text-slate-500 hover:text-[#0A1628]"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : checkoutOutcome?.kind === 'billing_portal' ? (
              <div className="space-y-4">
                <div className="p-4 rounded-md bg-sky-50 border border-sky-200 text-sm text-[#0A1628] space-y-1">
                  <div className="font-bold flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#2BB5B2] shrink-0" aria-hidden="true" />
                    <span>Duplicate-Subscription Protection Triggered</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {checkoutOutcome.reason}
                  </p>
                </div>
                <a
                  href={checkoutOutcome.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <span>Open Stripe Billing Portal</span>
                  <ExternalLink className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => setCheckoutTierId(null)}
                  className="w-full text-xs font-medium text-slate-500 hover:text-[#0A1628]"
                >
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleCompleteOrder(e)} className="space-y-4">
                {checkoutError && (
                  <p
                    role="alert"
                    className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
                  >
                    {checkoutError}
                  </p>
                )}

                <div>
                  <label
                    htmlFor="checkout-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Full Name *
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    required
                    value={checkoutName}
                    onChange={(e) => setCheckoutName(e.target.value)}
                    placeholder="Jordan Mercer"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="checkout-email"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Email for Report &amp; Receipt *
                  </label>
                  <input
                    id="checkout-email"
                    type="email"
                    required
                    value={checkoutEmail}
                    onChange={(e) => setCheckoutEmail(e.target.value)}
                    placeholder="jordan@example.com"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="checkout-address"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Target Property Address
                  </label>
                  <input
                    id="checkout-address"
                    type="text"
                    value={checkoutAddress}
                    onChange={(e) => setCheckoutAddress(e.target.value)}
                    placeholder="2100 Ross Ave, Dallas, TX 75201"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                  />
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {LEGAL_COPY.refundGuarantee} Priced strictly server-side via Stripe Checkout with duplicate-subscription protection.
                </p>

                <button
                  type="submit"
                  disabled={checkoutSubmitting}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {checkoutSubmitting
                    ? 'Preparing Secure Stripe Session...'
                    : `Continue to Stripe — ${activeCheckoutTier.priceDisplay}`}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
