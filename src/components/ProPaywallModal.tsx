import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  Lock,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { PRICING_TIERS, type PricingTierId } from '../config/pricing';
import { BrandedPrice } from './BrandedPrice';
import { signInWithGoogle } from '../lib/firebase';
import { saveStoredEntitlement } from '../lib/journey-paywall';
import { useFocusTrap } from '../lib/useFocusTrap';

export type UnlockModalTierId =
  | 'acquisition_memo'
  | 'buyer_bundle'
  | 'pro_monthly'
  | 'pro_annual'
  | 'broker_elite'
  | 'broker_elite_annual'
  | 'service_guy_pro'
  | 'service_guy_pro_annual';

export type PaywallPreset = 'operator' | 'deal' | 'service_guy';

export interface VerifiedSubscriptionPayload {
  email: string;
  tierId: 'pro_monthly' | 'broker_elite';
  status: string;
  serviceGuyTierId?: 'service_guy_pro' | 'service_guy_pro_annual' | null;
}

interface ProPaywallModalProps {
  open: boolean;
  onClose: () => void;
  featureLabel: string;
  initialTier?: UnlockModalTierId;
  preset?: PaywallPreset;
  syncedAddress?: string;
  onVerifiedSubscription?: (payload: VerifiedSubscriptionPayload) => void;
}

export default function ProPaywallModal({
  open,
  onClose,
  featureLabel,
  initialTier,
  preset = 'operator',
  syncedAddress,
  onVerifiedSubscription,
}: ProPaywallModalProps) {
  const [annualBilling, setAnnualBilling] = useState(false);

  const resolveDefaultTier = (): UnlockModalTierId => {
    if (initialTier) return initialTier;
    if (preset === 'deal') return 'acquisition_memo';
    if (preset === 'service_guy') return 'service_guy_pro';
    return 'pro_monthly';
  };

  const [selectedTier, setSelectedTier] = useState<UnlockModalTierId>(resolveDefaultTier);
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const [verifyEmail, setVerifyEmail] = useState('');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Focus trap + Escape-to-close + focus restore (shared a11y hook).
  const dialogRef = useFocusTrap<HTMLDivElement>(open, onClose);

  useEffect(() => {
    if (open) {
      const target = initialTier
        ? initialTier
        : preset === 'deal'
          ? 'acquisition_memo'
          : preset === 'service_guy'
            ? 'service_guy_pro'
            : 'pro_monthly';
      setSelectedTier(target);
      setAnnualBilling(
        target === 'pro_annual' ||
          target === 'broker_elite_annual' ||
          target === 'service_guy_pro_annual'
      );
      setCheckoutError(null);
      setVerifyError(null);
      setVerifyMessage(null);
    }
  }, [open, initialTier, preset]);

  if (!open) return null;

  const displayedTierIds: UnlockModalTierId[] =
    preset === 'deal'
      ? ['acquisition_memo', 'buyer_bundle', annualBilling ? 'pro_annual' : 'pro_monthly']
      : preset === 'service_guy'
        ? [
            annualBilling ? 'service_guy_pro_annual' : 'service_guy_pro',
            annualBilling ? 'pro_annual' : 'pro_monthly',
          ]
        : [
            annualBilling ? 'pro_annual' : 'pro_monthly',
            annualBilling ? 'broker_elite_annual' : 'broker_elite',
          ];

  function toggleAnnual(nextAnnual: boolean) {
    setAnnualBilling(nextAnnual);
    if (selectedTier === 'pro_monthly' && nextAnnual) setSelectedTier('pro_annual');
    if (selectedTier === 'pro_annual' && !nextAnnual) setSelectedTier('pro_monthly');
    if (selectedTier === 'broker_elite' && nextAnnual) setSelectedTier('broker_elite_annual');
    if (selectedTier === 'broker_elite_annual' && !nextAnnual) setSelectedTier('broker_elite');
    if (selectedTier === 'service_guy_pro' && nextAnnual) setSelectedTier('service_guy_pro_annual');
    if (selectedTier === 'service_guy_pro_annual' && !nextAnnual) setSelectedTier('service_guy_pro');
  }

  const activeTierObj = PRICING_TIERS[selectedTier as PricingTierId];

  const headerEyebrow =
    preset === 'service_guy'
      ? 'Service Guy AI Pro — Door 3 Diagnostics'
      : preset === 'deal'
        ? 'Institutional Deal Deliverables — Door 1'
        : 'Operator Pro & Broker Elite — Full Suite Access';

  const headerSubtitle =
    preset === 'service_guy'
      ? 'Unlock unlimited fault-code procedures, Gemini Vision photo OCR, voice symptom triage, predictive fleet health, and branded repair quotes/invoices — with 100% upgrade credit toward Operator Pro.'
      : preset === 'deal'
        ? 'Unlock this single deal once ($129 Acquisition Memo with 100% 30-day upgrade credit or $249 SBA Closing Bundle) — or unlock unlimited deals, Store Command, and Service Guy AI with Operator Pro.'
        : 'Unlock unlimited CLEANBI™ underwriting, Deal Simulator Pro ($3.5M + 25-yr SBA), Store Command Center (unlimited Utility OCR, Sensitivity & P&D Optimizer), and unlimited Service Guy AI.';

  async function handleStartStripeCheckout(e: FormEvent) {
    e.preventDefault();
    setCheckoutError(null);
    const trimmedName = buyerName.trim();
    const trimmedEmail = buyerEmail.trim();
    if (!trimmedName || !trimmedEmail.includes('@')) {
      setCheckoutError('Enter your full name and a valid email address to continue to Stripe Checkout.');
      return;
    }

    setCheckoutSubmitting(true);
    try {
      const resp = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tierId: selectedTier,
          buyerName: trimmedName,
          buyerEmail: trimmedEmail,
          address: syncedAddress || '',
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        url?: string;
        error?: string;
      };
      if (!resp.ok || !data.url) {
        setCheckoutError(
          data.error || 'Could not initialize Stripe Checkout. Please try again.'
        );
        return;
      }
      window.location.href = data.url;
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : 'Network error starting Stripe Checkout.'
      );
    } finally {
      setCheckoutSubmitting(false);
    }
  }

  async function handleVerifyExistingSubscription(e: FormEvent) {
    e.preventDefault();
    setVerifyMessage(null);
    setVerifyError(null);
    const email = verifyEmail.trim();
    if (!email || !email.includes('@')) {
      setVerifyError('Enter the email address used for your WashBizHub subscription.');
      return;
    }
    setVerifyLoading(true);
    try {
      const resp = await fetch('/api/stripe/check-entitlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        hasActivePro?: boolean;
        hasServiceGuyPro?: boolean;
        tierId?: 'pro_monthly' | 'pro_annual' | 'broker_elite' | 'broker_elite_annual' | null;
        serviceGuyTierId?: 'service_guy_pro' | 'service_guy_pro_annual' | null;
        status?: string | null;
        billingState?: 'active' | 'trialing' | 'past_due' | 'canceled' | 'refunded' | 'none';
        cancelAtPeriodEnd?: boolean;
        currentPeriodEndIso?: string | null;
        message?: string;
        error?: string;
      };
      if (!resp.ok) {
        setVerifyError(data.error || 'Subscription lookup failed.');
        return;
      }

      const qualifiesForModal =
        preset === 'service_guy'
          ? Boolean(data.hasServiceGuyPro || data.hasActivePro)
          : Boolean(data.hasActivePro);

      if (qualifiesForModal) {
        saveStoredEntitlement({
          email,
          tierId: data.tierId ?? null,
          serviceGuyTierId: data.serviceGuyTierId ?? null,
          hasActivePro: Boolean(data.hasActivePro),
          hasServiceGuyPro: Boolean(data.hasServiceGuyPro || data.hasActivePro),
          status: data.status || 'active',
          billingState: data.billingState || 'active',
          cancelAtPeriodEnd: Boolean(data.cancelAtPeriodEnd),
          currentPeriodEndIso: data.currentPeriodEndIso ?? null,
        });
        if (onVerifiedSubscription && data.hasActivePro) {
          const normalizedTier: 'pro_monthly' | 'broker_elite' =
            data.tierId === 'broker_elite' || data.tierId === 'broker_elite_annual'
              ? 'broker_elite'
              : 'pro_monthly';
          onVerifiedSubscription({
            email,
            tierId: normalizedTier,
            status: data.status || 'active',
            serviceGuyTierId: data.serviceGuyTierId ?? null,
          });
        }
        onClose();
        return;
      }

      if (data.billingState === 'past_due') {
        setVerifyMessage(
          'Your Stripe subscription is currently past due. Update your payment method on /refund-policy#manage-billing to restore instant access.'
        );
        return;
      }
      if (data.billingState === 'canceled') {
        setVerifyMessage(
          'Your previous WashBizHub subscription is canceled in Stripe. Choose a plan above to reactivate anytime.'
        );
        return;
      }
      if (data.billingState === 'refunded') {
        setVerifyMessage(
          'Your previous order was refunded in Stripe. Choose a plan above if you would like to unlock access again.'
        );
        return;
      }

      setVerifyMessage(
        data.message ||
          (preset === 'service_guy'
            ? 'No active Service Guy AI Pro ($49/mo), Operator Pro ($149/mo), or Broker Elite ($399/mo) subscription was found for that email.'
            : 'No active Operator Pro ($149/mo) or Broker / Elite ($399/mo) Stripe subscription was found for that email.')
      );
    } catch (err) {
      setVerifyError(
        err instanceof Error ? err.message : 'Could not reach subscription verification service.'
      );
    } finally {
      setVerifyLoading(false);
    }
  }

  async function handleBrokerGoogleSignIn() {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithGoogle();
      onClose();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.'
      );
    } finally {
      setAuthLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-paywall-title"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start justify-center"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="bg-white border border-slate-200 rounded-lg max-w-3xl w-full max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden my-auto outline-none"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#0A1628] text-white flex items-start justify-between gap-4 border-b border-white/10 shrink-0">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8A661]">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{headerEyebrow}</span>
            </div>
            <h2 id="pro-paywall-title" className="text-lg font-bold leading-snug">
              Unlock {featureLabel}
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">{headerSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upgrade modal"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded text-slate-300 hover:text-white hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto">
          {/* Billing Cadence Switch for Subscription Options */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Select your unlock option:
            </span>
            <div className="inline-flex items-center gap-1 bg-slate-100 rounded-md p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() => toggleAnnual(false)}
                className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                  !annualBilling
                    ? 'bg-[#1B365D] text-white'
                    : 'text-slate-600 hover:text-[#1B365D]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => toggleAnnual(true)}
                className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                  annualBilling
                    ? 'bg-[#1B365D] text-white'
                    : 'text-slate-600 hover:text-[#1B365D]'
                }`}
              >
                Annual · Save 20%
              </button>
            </div>
          </div>

          {/* Plan Selector */}
          <div
            className={`grid grid-cols-1 gap-3 ${
              displayedTierIds.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
            }`}
          >
            {displayedTierIds.map((id) => {
              const tier = PRICING_TIERS[id];
              const active = selectedTier === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedTier(id)}
                  className={`text-left p-4 rounded-lg border-2 transition-colors flex flex-col justify-between ${
                    active
                      ? 'border-[#1B365D] bg-[#F4F7FA]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-bold text-[#1B365D]">
                        {tier.name.replace(' (Annual)', '')}
                      </span>
                      <span className="font-mono text-base font-extrabold tabular-nums text-[#0A1628] shrink-0">
                        <BrandedPrice>{tier.priceDisplay}</BrandedPrice>
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{tier.billingLabel}</p>
                    {tier.upgradeCreditBadge && (
                      <div className="mt-2 px-2 py-1 rounded bg-[#2BB3A3]/10 border border-[#2BB3A3]/30 text-[10px] font-semibold text-[#0F766E] flex items-start gap-1">
                        <Sparkles className="w-3 h-3 shrink-0 mt-0.5 text-[#C8A661]" aria-hidden="true" />
                        <span>{tier.upgradeCreditBadge}</span>
                      </div>
                    )}
                    <ul className="mt-2.5 space-y-1 text-xs text-slate-700">
                      {tier.features.slice(0, 4).map((feat) => (
                        <li key={feat} className="flex items-start gap-1.5">
                          <Check
                            className="w-3.5 h-3.5 text-[#2BB3A3] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Stripe Checkout Launch Form */}
          <form onSubmit={(e) => void handleStartStripeCheckout(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="pro-checkout-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Full Name
                </label>
                <input
                  id="pro-checkout-name"
                  type="text"
                  required
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                />
              </div>
              <div>
                <label
                  htmlFor="pro-checkout-email"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Work or Personal Email
                </label>
                <input
                  id="pro-checkout-email"
                  type="email"
                  required
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                />
              </div>
            </div>

            {checkoutError && (
              <p
                role="alert"
                className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2"
              >
                {checkoutError}
              </p>
            )}

            <button
              type="submit"
              disabled={checkoutSubmitting}
              className="w-full min-h-[44px] px-5 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <span>
                {checkoutSubmitting
                  ? 'Opening Secure Stripe Checkout...'
                  : activeTierObj.ctaLabel}
              </span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <p className="text-[11px] text-slate-500 text-center">
              Cancel anytime · 30-day money-back guarantee · Instant unlock after Stripe checkout.
            </p>
          </form>

          {/* Existing Subscriber Check + Authorized Google Sign-In */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <form
              onSubmit={(e) => void handleVerifyExistingSubscription(e)}
              className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end"
            >
              <div className="flex-1">
                <label
                  htmlFor="verify-pro-email"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Already subscribed? Verify active WashBizHub email
                </label>
                <input
                  id="verify-pro-email"
                  type="email"
                  value={verifyEmail}
                  onChange={(e) => setVerifyEmail(e.target.value)}
                  placeholder="subscriber@example.com"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                />
              </div>
              <button
                type="submit"
                disabled={verifyLoading}
                className="min-h-[42px] sm:min-h-[38px] px-3.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1B365D] whitespace-nowrap"
              >
                {verifyLoading ? 'Verifying...' : 'Verify Access'}
              </button>
            </form>

            {verifyMessage && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                {verifyMessage}
              </p>
            )}
            {verifyError && (
              <p role="alert" className="text-xs text-red-700">
                {verifyError}
              </p>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-600 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#1B365D]" aria-hidden="true" />
                <span>WashBizHub Broker / Admin account?</span>
              </span>
              <button
                type="button"
                disabled={authLoading}
                onClick={() => void handleBrokerGoogleSignIn()}
                className="min-h-[42px] sm:min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#1B365D] hover:bg-[#142947] text-white font-semibold whitespace-nowrap transition-colors"
              >
                {authLoading ? 'Signing in...' : 'Sign In with Google'}
              </button>
            </div>
            {authError && (
              <p role="alert" className="text-xs text-red-700">
                {authError}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
