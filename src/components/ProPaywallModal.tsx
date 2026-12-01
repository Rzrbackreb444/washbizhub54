import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PRICING_TIERS } from '../config/pricing';
import { signInWithGoogle } from '../lib/firebase';

export interface VerifiedSubscriptionPayload {
  email: string;
  tierId: 'pro_monthly' | 'broker_elite';
  status: string;
}

interface ProPaywallModalProps {
  open: boolean;
  onClose: () => void;
  featureLabel: string;
  initialTier?: 'pro_monthly' | 'broker_elite';
  syncedAddress?: string;
  onVerifiedSubscription: (payload: VerifiedSubscriptionPayload) => void;
}

export default function ProPaywallModal({
  open,
  onClose,
  featureLabel,
  initialTier = 'pro_monthly',
  syncedAddress,
  onVerifiedSubscription,
}: ProPaywallModalProps) {
  const [selectedTier, setSelectedTier] = useState<'pro_monthly' | 'broker_elite'>(initialTier);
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

  useEffect(() => {
    if (open) {
      setSelectedTier(initialTier);
    }
  }, [open, initialTier]);

  if (!open) return null;

  const proTier = PRICING_TIERS.pro_monthly;
  const eliteTier = PRICING_TIERS.broker_elite;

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
      setVerifyError('Enter the email address used for your Pro or Broker / Elite subscription.');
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
        tierId?: 'pro_monthly' | 'broker_elite' | null;
        status?: string | null;
        message?: string;
        error?: string;
      };
      if (!resp.ok) {
        setVerifyError(data.error || 'Subscription lookup failed.');
        return;
      }
      if (data.hasActivePro && data.tierId) {
        onVerifiedSubscription({
          email,
          tierId: data.tierId,
          status: data.status || 'active',
        });
        onClose();
        return;
      }
      setVerifyMessage(
        data.message ||
          'No active Pro ($149/mo) or Broker / Elite ($399/mo) Stripe subscription was found for that email.'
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
      <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-[#0A1628] text-white flex items-start justify-between gap-4 border-b border-white/10 shrink-0">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8A661]">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Deal Simulator Pro — Institutional Access</span>
            </div>
            <h2 id="pro-paywall-title" className="text-lg font-bold leading-snug">
              Unlock {featureLabel}
            </h2>
            <p className="text-xs text-slate-300">
              Upgrade to Pro ($149/mo) or Broker / Elite ($399/mo) for full institutional underwriting, EBITDA mode, $1M–$3.5M deals, 25-year SBA Real Estate amortization, Water-Bill audits, and branded PDF exports.
            </p>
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
          {/* Plan Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[proTier, eliteTier].map((tier) => {
              const id = tier.id as 'pro_monthly' | 'broker_elite';
              const active = selectedTier === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedTier(id)}
                  className={`text-left p-4 rounded-lg border-2 transition-colors ${
                    active
                      ? 'border-[#1B365D] bg-[#F4F7FA]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold text-[#1B365D]">{tier.name}</span>
                    <span className="font-mono text-base font-extrabold tabular-nums text-[#0A1628]">
                      {tier.priceDisplay}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">{tier.billingLabel}</p>
                  <ul className="mt-2.5 space-y-1 text-xs text-slate-700">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-1.5">
                        <Check
                          className="w-3.5 h-3.5 text-[#2BB3A3] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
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
                  placeholder="Jordan Ellis"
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
                  : selectedTier === 'pro_monthly'
                    ? 'Upgrade to Pro — $149/mo'
                    : 'Upgrade to Broker / Elite — $399/mo'}
              </span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <p className="text-[11px] text-slate-500 text-center">
              Cancel anytime · 30-day money-back guarantee · Instant unlock after checkout.
            </p>
          </form>

          {/* Existing Pro Subscriber Check + Authorized Broker Google Sign-In */}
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
                  Already subscribed? Verify active Pro / Elite email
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
                {authLoading ? 'Signing in...' : 'Broker Sign-In with Google'}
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
