import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  Coins,
  ExternalLink,
  Loader2,
  Minus,
  QrCode,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import PublicMegaMenuHeader from './PublicMegaMenuHeader';
import GlobalPublicFooter from './GlobalPublicFooter';
import { useActiveDeal } from '../context/ActiveDealContext';
import { useCredits } from '../context/CreditsContext';
import { LEGAL_COPY, SCORE_NAME } from '../config/brand-constants';
import {
  ALL_PRICING_TIERS_ORDER,
  buildCreditPackPaymentLinkUrl,
  CREDIT_PACK_ORDER,
  CREDIT_PACKS,
  isTemplateTierId,
  PRICING_COMPARISON_MATRIX,
  PRICING_TIERS,
  TEMPLATE_PRICING_ORDER,
  type PricingTierId,
} from '../config/pricing';

interface PricingPageViewProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

export default function PricingPageView({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: PricingPageViewProps) {
  const { syncedLocation, simProInput } = useActiveDeal();
  const {
    credits: cleanbiCredits,
    unlimited: hasUnlimitedCredits,
    isSignedIn: isCreditsSignedIn,
    userUid: creditsUserUid,
    userEmail: creditsUserEmail,
    openCreditPackModal,
    startCreditPackCheckout,
    checkoutLoadingPackId,
    checkoutError: creditPackError,
  } = useCredits();

  const [checkoutTierId, setCheckoutTierId] = useState<PricingTierId | null>(null);
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState(userEmail ?? '');
  const [address, setAddress] = useState(
    syncedLocation?.address || simProInput.propertyLabel || ''
  );
  const [requestId, setRequestId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutOutcome, setCheckoutOutcome] = useState<
    | { kind: 'checkout'; orderId: string; tierName: string; priceDisplay: string; url: string }
    | { kind: 'billing_portal'; url: string; reason: string }
    | null
  >(null);

  const oneTimeTiers: PricingTierId[] = [
    'free_grade',
    'full_cleanbi',
    'acquisition_memo',
    'buyer_bundle',
  ];
  const subscriptionTiers: PricingTierId[] = ['pro_monthly', 'broker_elite'];

  function openCheckout(tierId: PricingTierId) {
    if (tierId === 'free_grade') {
      onNavigate('/?focus=cleanbi');
      return;
    }
    setCheckoutTierId(tierId);
    setAddress(syncedLocation?.address || simProInput.propertyLabel || '');
    setRequestId(`pricing-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    setCheckoutError(null);
    setCheckoutOutcome(null);
  }

  async function handleCheckoutSubmit(e: FormEvent) {
    e.preventDefault();
    if (!checkoutTierId || submitting) return;
    const trimmedName = buyerName.trim();
    const trimmedEmail = buyerEmail.trim();
    if (!trimmedName || !trimmedEmail.includes('@')) {
      setCheckoutError('Enter your full name and a valid email address for your receipt and report.');
      return;
    }
    setSubmitting(true);
    setCheckoutError(null);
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
          buyerName: trimmedName,
          buyerEmail: trimmedEmail,
          address: address.trim(),
          stripeCustomerId: storedCustomerId,
          clientRequestId: requestId || undefined,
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
        setCheckoutError(data.error || 'Stripe checkout is currently unavailable. Please try again.');
        return;
      }
      if (data.customerId) {
        try {
          window.localStorage.setItem('wbh_stripe_customer_id', data.customerId);
        } catch {
          // Ignore storage error
        }
      }
      const tier = PRICING_TIERS[checkoutTierId];
      if (data.action === 'billing_portal') {
        setCheckoutOutcome({
          kind: 'billing_portal',
          url: data.url,
          reason:
            data.reason ||
            'An active subscription already exists on this email. Manage or upgrade in Stripe Billing Portal.',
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
      setSubmitting(false);
    }
  }

  const activeTier = checkoutTierId ? PRICING_TIERS[checkoutTierId] : null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0A1628] flex flex-col">
      <PublicMegaMenuHeader
        activePath="/pricing"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1">
        {/* Hero Header */}
        <section className="bg-white border-b border-slate-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-5">
            <div className="max-w-3xl space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                Single-Source Transparent Pricing · Reports, Subscriptions &amp; PDF Workbooks
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0A1628] leading-tight text-balance">
                Start with a free {SCORE_NAME}™ grade. Upgrade only when a deal earns deeper underwriting.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Pay once per store for a Full Report, Acquisition Memo, or SBA Buyer Bundle—or unlock unlimited {SCORE_NAME}™ grades and the $3.5M institutional Deal Simulator Pro with Pro or Broker / Elite.
              </p>
            </div>

            {isAdmin && (
              <div
                role="status"
                className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2 font-medium">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>
                    <strong>Admin Full Access Active</strong> ({userEmail}): All {SCORE_NAME}™ lookups, Deal Simulator Pro ($3.5M + EBITDA + 25-yr RE), and Broker Desk tools are unlocked with zero paywall friction.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/laundromat-valuation-calculator')}
                  className="font-bold text-emerald-900 underline underline-offset-4 whitespace-nowrap"
                >
                  Open Deal Simulator Pro →
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600 pt-1">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#0A1628]">
                <ShieldCheck className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                <span>30-day money-back guarantee on every paid report &amp; subscription</span>
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex flex-wrap items-center gap-x-1">
                <button
                  type="button"
                  onClick={() => onNavigate('/buy-a-laundromat')}
                  className="min-h-[40px] lg:min-h-0 py-1.5 lg:py-0 inline-flex items-center font-semibold text-[#1B365D] hover:text-[#2BB5B2] underline underline-offset-2"
                >
                  Buyer List
                </button>
                <span>&amp;</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/sell-your-laundromat')}
                  className="min-h-[40px] lg:min-h-0 py-1.5 lg:py-0 inline-flex items-center font-semibold text-[#1B365D] hover:text-[#2BB5B2] underline underline-offset-2"
                >
                  Seller Valuation
                </button>
                <span>are 100% free</span>
              </span>
            </div>
          </div>
        </section>

        {/* Tier Row 1: Pay-Per-Deal & Free Tier (4 Cards) */}
        <section aria-labelledby="one-time-pricing-heading" className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 id="one-time-pricing-heading" className="text-xl font-bold text-[#0A1628]">
                Single-Deal Underwriting Reports
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                Start free on any address. Upgrade a specific listing before you tour or submit an LOI.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {oneTimeTiers.map((tierId) => {
              const tier = PRICING_TIERS[tierId];
              const isPopular = tierId === 'acquisition_memo';
              return (
                <article
                  key={tier.id}
                  className={`rounded-lg p-6 flex flex-col justify-between border ${
                    isPopular
                      ? 'bg-[#0A1628] text-white border-[#0A1628] shadow-md'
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

                    <ul className="space-y-2 pt-3 border-t border-slate-200/20 text-xs">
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
                </article>
              );
            })}
          </div>
        </section>

        {/* Tier Row 1.5: One-Time CLEANBI™ Credit Packs (5-Grade $49 & 15-Grade $119 — Never Expire) */}
        <section
          id="credit-packs"
          aria-labelledby="credit-packs-heading"
          data-testid="pricing-credit-packs-section"
          className="max-w-6xl mx-auto px-4 sm:px-6 pb-12 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#C8A661]">
                <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pay-As-You-Go · One-Time Purchase · Never Expire</span>
              </div>
              <h2 id="credit-packs-heading" className="text-xl font-bold text-[#0A1628] mt-0.5">
                CLEANBI™ Credit Packs for Multi-Store &amp; Competitor Sweeps
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                Grade any subject store and 1-click underwrite nearby rivals straight from the competitor map without a monthly commitment.
              </p>
            </div>
            <div className="text-xs font-mono font-bold tabular-nums px-3 py-1.5 rounded-md bg-white border border-slate-200 text-[#0A1628] self-start sm:self-auto">
              Your Balance: {hasUnlimitedCredits ? '∞ Unlimited' : `${cleanbiCredits} ${cleanbiCredits === 1 ? 'Credit' : 'Credits'}`}
            </div>
          </div>

          {creditPackError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800"
            >
              {creditPackError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {CREDIT_PACK_ORDER.map((packId) => {
              const pack = CREDIT_PACKS[packId];
              const isFeatured = packId === 'pack_15';
              const isBusy = checkoutLoadingPackId === packId;

              return (
                <article
                  key={pack.id}
                  data-testid={`pricing-credit-pack-${pack.id}`}
                  className={`rounded-lg p-6 sm:p-7 flex flex-col justify-between border ${
                    isFeatured
                      ? 'bg-[#0A1628] text-white border-[#C8A661]/65 shadow-md'
                      : 'bg-white text-[#0A1628] border-slate-200 shadow-xs'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[11px] font-bold uppercase tracking-wide whitespace-nowrap ${
                              isFeatured ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                            }`}
                          >
                            {pack.credits} CLEANBI™ Credits
                          </span>
                          {pack.badge && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#C8A661]/20 border border-[#C8A661]/50 text-[10px] font-bold uppercase tracking-wide text-[#E5C989] whitespace-nowrap">
                              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{pack.badge}</span>
                            </span>
                          )}
                        </div>
                        <h3 className="text-lg sm:text-xl font-extrabold mt-1">{pack.name}</h3>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-3xl font-extrabold font-mono tabular-nums leading-none">
                          {pack.priceDisplay}
                        </div>
                        <div
                          className={`text-xs font-mono tabular-nums mt-1 whitespace-nowrap ${
                            isFeatured ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {pack.perGradeDisplay} · one-time
                        </div>
                      </div>
                    </div>

                    <p
                      className={`text-sm leading-relaxed ${
                        isFeatured ? 'text-slate-200' : 'text-slate-600'
                      }`}
                    >
                      {pack.tagline}
                    </p>

                    <ul className="space-y-2 pt-3 border-t border-slate-200/20 text-xs">
                      {pack.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              isFeatured ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className={isFeatured ? 'text-slate-100' : 'text-slate-700'}>
                            {feat}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={Boolean(checkoutLoadingPackId)}
                        onClick={() => {
                          if (!isCreditsSignedIn) {
                            openCreditPackModal(
                              `Sign in with Google to purchase the ${pack.name} (${pack.priceDisplay}) and link ${pack.credits} credits to your account.`
                            );
                            return;
                          }
                          void startCreditPackCheckout(pack.id, '/pricing#credit-packs');
                        }}
                        className={`w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-md text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${
                          isFeatured
                            ? 'bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628]'
                            : 'bg-[#0A1628] hover:bg-[#1D3461] text-white'
                        }`}
                      >
                        {isBusy ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            <span>Opening Stripe Checkout...</span>
                          </>
                        ) : (
                          <>
                            <span>{pack.ctaLabel}</span>
                            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                          </>
                        )}
                      </button>

                      <a
                        href={buildCreditPackPaymentLinkUrl(pack.id, {
                          uid: creditsUserUid,
                          email: creditsUserEmail || userEmail,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`pricing-payment-link-${pack.id}`}
                        className={`w-full sm:w-auto min-h-[40px] px-3.5 py-2 rounded-md border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                          isFeatured
                            ? 'border-white/20 text-slate-100 hover:bg-white/10'
                            : 'border-slate-200 text-[#0A1628] hover:bg-slate-50'
                        }`}
                      >
                        <span>Direct Stripe Link</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    </div>
                    <div className={`text-xs ${isFeatured ? 'text-slate-300' : 'text-slate-500'}`}>
                      Instant Stripe Checkout · Card, Link &amp; Cash App Pay · Credits never expire
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Mobile & Desktop Express QR Checkout Card (15-Grade Pack — $119) */}
          {CREDIT_PACKS.pack_15.qrImageUrl && (
            <div
              data-testid="pricing-credit-pack-qr-card"
              className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-5"
            >
              <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5 min-w-0 text-center sm:text-left">
                <div className="w-28 sm:w-32 shrink-0 rounded-xl overflow-hidden border border-slate-200 bg-white shadow-xs">
                  <img
                    src={CREDIT_PACKS.pack_15.qrImageUrl}
                    alt="Scan to pay for the 15-Grade CLEANBI Credit Pack ($119) via Stripe"
                    className="w-full h-auto block object-contain"
                    loading="lazy"
                  />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C8A661]">
                    <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Scan to Pay · Instant Mobile Checkout</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold text-[#0A1628]">
                    15-Grade CLEANBI™ Credit Pack ($119) — Express QR &amp; Payment Link
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-xl">
                    Scan with your phone camera to check out in seconds using Card, Link, or Cash App Pay. Use your WashBizHub email at Stripe Checkout so all 15 non-expiring credits sync automatically via webhook.
                  </p>
                </div>
              </div>
              <a
                href={buildCreditPackPaymentLinkUrl('pack_15', {
                  uid: creditsUserUid,
                  email: creditsUserEmail || userEmail,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <span>Open 15-Grade Stripe Link</span>
                <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          )}
        </section>

        {/* Tier Row 2: Institutional Monthly Subscriptions (Pro $149/mo & Broker / Elite $399/mo) */}
        <section aria-labelledby="subscription-pricing-heading" className="max-w-6xl mx-auto px-4 sm:px-6 pb-12 space-y-6">
          <div>
            <h2 id="subscription-pricing-heading" className="text-xl font-bold text-[#0A1628]">
              Unlimited Pro &amp; Broker / Elite Subscriptions
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Built for active buyers comparing multiple stores, multi-unit operators, and commercial laundromat brokers.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {subscriptionTiers.map((tierId) => {
              const tier = PRICING_TIERS[tierId];
              const isElite = tierId === 'broker_elite';
              return (
                <article
                  key={tier.id}
                  className={`rounded-lg p-6 sm:p-7 flex flex-col justify-between border ${
                    isElite
                      ? 'bg-[#0A1628] text-white border-[#C8A661]/50'
                      : 'bg-white text-[#0A1628] border-[#1B365D]/30 shadow-xs'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <div>
                        {tier.highlightLabel && (
                          <div
                            className={`text-[11px] font-bold uppercase tracking-wide ${
                              isElite ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                            }`}
                          >
                            {tier.highlightLabel}
                          </div>
                        )}
                        <h3 className="text-xl font-extrabold mt-0.5">{tier.name}</h3>
                      </div>
                      <div className="text-right">
                        <div className="text-3xl font-extrabold font-mono tabular-nums">
                          {tier.priceDisplay}
                        </div>
                        <div
                          className={`text-xs ${isElite ? 'text-slate-300' : 'text-slate-500'}`}
                        >
                          {tier.billingLabel}
                        </div>
                      </div>
                    </div>

                    <p
                      className={`text-sm leading-relaxed ${
                        isElite ? 'text-slate-200' : 'text-slate-600'
                      }`}
                    >
                      {tier.summary}
                    </p>

                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-slate-200/20 text-xs">
                      {tier.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              isElite ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className={isElite ? 'text-slate-100' : 'text-slate-700'}>
                            {feat}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openCheckout(tier.id)}
                      className={`min-h-[44px] px-6 py-2.5 rounded-md text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors ${
                        isElite
                          ? 'bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628]'
                          : 'bg-[#1B365D] hover:bg-[#0A1628] text-white'
                      }`}
                    >
                      <span>{tier.ctaLabel}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span className={`text-xs ${isElite ? 'text-slate-300' : 'text-slate-500'}`}>
                      1-click cancel via Stripe Billing Portal
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Tier Row 3: Commercial Operator Templates & Workbooks (One-Time PDFs + Vault Bundle) */}
        <section
          id="templates-pricing"
          aria-labelledby="templates-pricing-heading"
          className="max-w-6xl mx-auto px-4 sm:px-6 pb-14 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-[#C8A661]">
                WashBizHub Professional Series · One-Time PDF Downloads
              </div>
              <h2 id="templates-pricing-heading" className="text-xl font-bold text-[#0A1628] mt-0.5">
                Lender-Ready Operator Templates &amp; Workbooks
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                Buy any workbook a la carte ($39–$49), save $28 with the Complete Vault ($99), or unlock all 3 free inside Buyer Bundle ($249), Pro ($149/mo), or Broker / Elite ($399/mo).
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/templates')}
              className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-[#0A1628]/25 hover:border-[#0A1628] text-xs font-bold text-[#0A1628] whitespace-nowrap self-start sm:self-auto transition-colors"
            >
              Look Inside Every Workbook on /templates →
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {TEMPLATE_PRICING_ORDER.map((tierId) => {
              const tier = PRICING_TIERS[tierId];
              const isVault = tierId === 'template_operator_vault';
              return (
                <article
                  key={tier.id}
                  data-testid={`pricing-template-${tier.id}`}
                  className={`rounded-lg p-6 flex flex-col justify-between border ${
                    isVault
                      ? 'bg-[#0A1628] text-white border-[#C8A661] shadow-md'
                      : 'bg-white text-[#0A1628] border-slate-200'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          isVault
                            ? 'text-[#C8A661]'
                            : tier.highlightLabel
                              ? 'text-[#2BB5B2]'
                              : 'text-slate-500'
                        }`}
                      >
                        {tier.highlightLabel ?? 'PDF Workbook'}
                      </div>
                      <h3 className="text-base font-bold leading-snug lg:min-h-[44px]">
                        {tier.name}
                      </h3>
                    </div>

                    <div>
                      <div className="text-3xl font-extrabold font-mono tabular-nums">
                        {tier.priceDisplay}
                      </div>
                      <div
                        className={`text-xs mt-0.5 ${
                          isVault ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {tier.billingLabel}
                      </div>
                    </div>

                    <p
                      className={`text-xs leading-relaxed ${
                        isVault ? 'text-slate-200' : 'text-slate-600'
                      }`}
                    >
                      {tier.summary}
                    </p>

                    <ul className="space-y-2 pt-3 border-t border-slate-200/20 text-xs">
                      {tier.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check
                            className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                              isVault ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className={isVault ? 'text-slate-100' : 'text-slate-700'}>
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
                      isVault
                        ? 'bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628]'
                        : 'bg-[#0A1628] hover:bg-[#1D3461] text-white'
                    }`}
                  >
                    {tier.ctaLabel}
                  </button>
                </article>
              );
            })}
          </div>
        </section>

        {/* Feature Comparison Matrix */}
        <section aria-labelledby="comparison-matrix-heading" className="bg-white border-y border-slate-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 space-y-6">
            <div className="space-y-1.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                Side-by-Side Breakdown
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="comparison-matrix-heading" className="text-2xl font-bold text-[#0A1628]">
                  Feature Comparison Matrix
                </h2>
                <span className="md:hidden text-[11px] font-medium text-slate-500">
                  Swipe table horizontally to compare all 6 tiers →
                </span>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full min-w-[780px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#0A1628] text-white border-b border-slate-200">
                    <th className="py-3.5 px-4 font-semibold w-64">Capability</th>
                    {ALL_PRICING_TIERS_ORDER.map((id) => {
                      const t = PRICING_TIERS[id];
                      return (
                        <th key={id} className="py-3.5 px-3 text-center font-semibold">
                          <div className="whitespace-nowrap">{t.name}</div>
                          <div className="font-mono text-[11px] text-[#C8A661] tabular-nums mt-0.5">
                            {t.priceDisplay}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {PRICING_COMPARISON_MATRIX.map((row) => (
                    <tr key={row.feature} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 font-medium text-[#0A1628]">
                        <div>{row.feature}</div>
                        <div className="text-[10px] text-slate-400">{row.category}</div>
                      </td>
                      {ALL_PRICING_TIERS_ORDER.map((tierId) => {
                        const val = row.values[tierId];
                        return (
                          <td
                            key={tierId}
                            className={`py-3 px-3 text-center font-mono tabular-nums ${
                              tierId === 'acquisition_memo' || tierId === 'pro_monthly'
                                ? 'bg-[#F4F7FA]/60'
                                : ''
                            }`}
                          >
                            {val === true ? (
                              <Check
                                className="w-4 h-4 text-[#2BB3A3] mx-auto"
                                aria-label="Included"
                              />
                            ) : val === false ? (
                              <Minus
                                className="w-4 h-4 text-slate-300 mx-auto"
                                aria-label="Not included"
                              />
                            ) : (
                              <span className="text-[11px] font-semibold text-[#1B365D]">
                                {val}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 30-Day Money-Back Guarantee Callout */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
          <div className="rounded-lg bg-[#0A1628] text-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start gap-4 max-w-2xl">
              <div className="w-10 h-10 rounded-md bg-white/10 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-[#C8A661]" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-bold">30-Day Money-Back Guarantee</h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {LEGAL_COPY.refundGuarantee} Every Stripe checkout includes clear statement descriptors, itemized email receipts, and 1-click self-service cancellation via Stripe Billing Portal.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('/refund-policy')}
                className="min-h-[40px] px-4 py-2 rounded-md border border-white/25 hover:bg-white/10 text-xs font-semibold text-white whitespace-nowrap"
              >
                Read Refund Policy
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/?focus=cleanbi')}
                className="min-h-[40px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold whitespace-nowrap"
              >
                Run Free CLEANBI™ Grade
              </button>
            </div>
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />

      {/* Stripe Checkout Modal */}
      {activeTier && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pricing-checkout-title"
          className="fixed inset-0 z-50 bg-[#0A1628]/65 overflow-y-auto flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full max-h-[92dvh] overflow-y-auto p-6 space-y-5 shadow-xl my-auto">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                  {activeTier.billingLabel}
                </div>
                <h2 id="pricing-checkout-title" className="text-lg font-bold text-[#0A1628] mt-0.5">
                  {activeTier.name} — {activeTier.priceDisplay}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutTierId(null)}
                aria-label="Close checkout dialog"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-[#0A1628] rounded"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {checkoutOutcome?.kind === 'checkout' ? (
              <div className="space-y-4">
                <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 space-y-1">
                  <div className="font-bold flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Stripe Checkout Ready ({checkoutOutcome.orderId})</span>
                  </div>
                  <p className="text-xs">
                    Server-verified price: {checkoutOutcome.tierName} ({checkoutOutcome.priceDisplay}).
                  </p>
                </div>
                <a
                  href={checkoutOutcome.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <span>Proceed to Stripe Checkout</span>
                  <ExternalLink className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                </a>
              </div>
            ) : checkoutOutcome?.kind === 'billing_portal' ? (
              <div className="space-y-4">
                <div className="p-4 rounded-md bg-sky-50 border border-sky-200 text-xs text-[#0A1628] space-y-1">
                  <div className="font-bold">Duplicate-Subscription Protection</div>
                  <p>{checkoutOutcome.reason}</p>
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
              </div>
            ) : (
              <form onSubmit={(e) => void handleCheckoutSubmit(e)} className="space-y-4">
                <div>
                  <label htmlFor="pricing-buyer-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="pricing-buyer-name"
                    type="text"
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="Jordan Ellis"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                  />
                </div>
                <div>
                  <label htmlFor="pricing-buyer-email" className="block text-xs font-semibold text-slate-700 mb-1">
                    Email Address (Report &amp; Receipt Delivery)
                  </label>
                  <input
                    id="pricing-buyer-email"
                    type="email"
                    required
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                  />
                </div>
                {!activeTier.isRecurring && !isTemplateTierId(activeTier.id) && (
                  <div>
                    <label htmlFor="pricing-property-address" className="block text-xs font-semibold text-slate-700 mb-1">
                      Subject Property Address (Optional)
                    </label>
                    <input
                      id="pricing-property-address"
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="2100 Ross Ave, Dallas, TX 75201"
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                    />
                  </div>
                )}

                {checkoutError && (
                  <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                    {checkoutError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] disabled:opacity-60 text-[#0A1628] text-sm font-bold flex items-center justify-center gap-2"
                >
                  <span>
                    {submitting
                      ? 'Opening Secure Stripe Checkout...'
                      : `Continue to Stripe — ${activeTier.priceDisplay}`}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <p className="text-[11px] text-slate-500 text-center">
                  30-day money-back guarantee · Server-verified Stripe pricing.
                </p>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
