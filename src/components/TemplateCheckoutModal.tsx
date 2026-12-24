import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ExternalLink,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  PRICING_TIERS,
  isTemplateTierId,
  type PricingTierId,
} from '../config/pricing';
import { LEGAL_COPY } from '../config/brand-constants';
import { BrandedPrice } from './BrandedPrice';

export interface TemplateCheckoutModalProps {
  tierId: PricingTierId | null;
  defaultEmail?: string | null;
  onClose: () => void;
  onNavigate?: (path: string) => void;
  /** Set when the buyer started checkout on /templates so non-template tiers
   * (Pro, Buyer Bundle) also return to /templates after Stripe checkout. */
  returnContext?: 'templates';
}

export default function TemplateCheckoutModal({
  tierId,
  defaultEmail = null,
  onClose,
  onNavigate,
  returnContext,
}: TemplateCheckoutModalProps) {
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState(defaultEmail ?? '');
  const [requestId, setRequestId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<
    | { kind: 'checkout'; orderId: string; tierName: string; priceDisplay: string; url: string }
    | { kind: 'billing_portal'; url: string; reason: string }
    | null
  >(null);

  useEffect(() => {
    if (!tierId) return;
    setRequestId(`tpl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    setError(null);
    setOutcome(null);
    if (defaultEmail) {
      setBuyerEmail((prev) => (prev ? prev : defaultEmail));
    }
  }, [tierId, defaultEmail]);

  useEffect(() => {
    if (!tierId) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [tierId, onClose]);

  if (!tierId) return null;
  const tier = PRICING_TIERS[tierId];
  const isTemplate = isTemplateTierId(tierId);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!tierId || submitting) return;

    const trimmedName = buyerName.trim();
    const trimmedEmail = buyerEmail.trim();
    if (!trimmedName) {
      setError('Enter your full name for your receipt and PDF license.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter a valid email address so we can deliver your instant download links and receipt.');
      return;
    }

    setSubmitting(true);
    setError(null);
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
          tierId,
          buyerName: trimmedName,
          buyerEmail: trimmedEmail,
          address: '',
          stripeCustomerId: storedCustomerId,
          clientRequestId: requestId || undefined,
          ...(returnContext ? { returnContext } : {}),
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        action?: 'checkout' | 'billing_portal';
        url?: string;
        orderId?: string;
        customerId?: string;
        reason?: string;
        error?: string;
      };

      if (!resp.ok || !data.url) {
        setError(
          data.error ||
            'Stripe checkout is currently unavailable on this environment. Please try again shortly.'
        );
        return;
      }

      if (data.customerId) {
        try {
          window.localStorage.setItem('wbh_stripe_customer_id', data.customerId);
        } catch {
          // Ignore storage error
        }
      }

      if (data.action === 'billing_portal') {
        setOutcome({
          kind: 'billing_portal',
          url: data.url,
          reason:
            data.reason ||
            'You already have an active WashBizHub subscription on this email. Manage billing in Stripe Portal.',
        });
        return;
      }

      setOutcome({
        kind: 'checkout',
        orderId: data.orderId || 'WBH-STRIPE',
        tierName: tier.name,
        priceDisplay: tier.priceDisplay,
        url: data.url,
      });
    } catch {
      setError('Could not reach Stripe checkout. Check your internet connection and retry.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-checkout-modal-title"
      data-testid="template-checkout-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
    >
      <div
        className="fixed inset-0 bg-[#040914]/80 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-xl bg-[#0A1628] border border-slate-700 text-white shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
              {tier.billingLabel}
            </div>
            <h2
              id="template-checkout-modal-title"
              className="text-lg font-extrabold text-white leading-snug"
            >
              {tier.name} —{' '}
              <BrandedPrice className="font-mono tabular-nums">{tier.priceDisplay}</BrandedPrice>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close template checkout dialog"
            className="min-w-[36px] min-h-[36px] rounded-md border border-slate-700 bg-[#0F172A] text-slate-300 hover:text-white flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {outcome?.kind === 'checkout' ? (
            <div className="space-y-4">
              <div className="rounded-lg bg-emerald-950/50 border border-emerald-500/45 p-4 text-xs text-emerald-100 space-y-1.5">
                <div className="font-bold text-sm flex items-center gap-2 text-emerald-300">
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Stripe Checkout Ready ({outcome.orderId})</span>
                </div>
                <p className="text-slate-200 leading-relaxed">
                  Server-verified price: <strong>{outcome.tierName}</strong> ({outcome.priceDisplay}).
                  {isTemplate
                    ? ' You will return directly to /templates with instant PDF downloads unlocked plus an emailed backup receipt.'
                    : ' Your account and all 3 Operator Templates unlock immediately after confirmation.'}
                </p>
              </div>
              <a
                href={outcome.url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-sm font-extrabold flex items-center justify-center gap-2 transition-colors"
              >
                <span>Proceed to Secure Stripe Checkout</span>
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
              <div className="flex items-center justify-between text-xs text-slate-400">
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('/refund-policy');
                    }}
                    className="underline underline-offset-4 hover:text-white"
                  >
                    30-Day Refund Policy
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="hover:text-white ml-auto"
                >
                  Close
                </button>
              </div>
            </div>
          ) : outcome?.kind === 'billing_portal' ? (
            <div className="space-y-4">
              <div className="rounded-lg bg-sky-950/60 border border-sky-500/40 p-4 text-xs text-sky-100 space-y-1.5">
                <div className="font-bold text-sm">Active Subscription Detected</div>
                <p>{outcome.reason}</p>
              </div>
              <a
                href={outcome.url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-sm font-extrabold flex items-center justify-center gap-2"
              >
                <span>Open Stripe Billing Portal</span>
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
              {/* Included summary */}
              <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-3.5 space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
                  Included With This Order
                </div>
                <ul className="space-y-1.5 text-xs text-slate-300">
                  {tier.features.slice(0, 3).map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check
                        className="w-3.5 h-3.5 text-[#C8A661] mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {error && (
                <div
                  role="alert"
                  data-testid="template-checkout-error"
                  className="rounded-lg bg-red-950/60 border border-red-500/45 p-3 text-xs text-red-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="tpl-checkout-name"
                  className="block text-xs font-semibold text-slate-300 mb-1"
                >
                  Full Name *
                </label>
                <input
                  id="tpl-checkout-name"
                  type="text"
                  required
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                />
              </div>

              <div>
                <label
                  htmlFor="tpl-checkout-email"
                  className="block text-xs font-semibold text-slate-300 mb-1"
                >
                  Email Address (Instant PDF Links &amp; Receipt) *
                </label>
                <input
                  id="tpl-checkout-email"
                  type="email"
                  required
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  placeholder="operator@domain.com"
                  className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                />
              </div>

              <button
                type="submit"
                data-testid="template-checkout-submit"
                disabled={submitting}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Preparing Secure Stripe Session...</span>
                  </>
                ) : (
                  <>
                    <span>Continue to Stripe — {tier.priceDisplay}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </button>

              <p className="text-[11px] text-slate-400 text-center leading-relaxed">
                {LEGAL_COPY.refundGuarantee} Server-verified Stripe pricing.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
