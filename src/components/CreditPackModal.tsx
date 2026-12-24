import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Coins,
  ExternalLink,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  buildCreditPackPaymentLinkUrl,
  CREDIT_PACKS,
  CREDIT_PACK_ORDER,
  type CreditPackId,
} from '../config/pricing';
import { signInWithGoogle } from '../lib/firebase';
import { BrandedPrice } from './BrandedPrice';

export interface CreditPackModalProps {
  open: boolean;
  onClose: () => void;
  credits: number;
  unlimited: boolean;
  isSignedIn: boolean;
  userUid?: string | null;
  userEmail: string | null;
  contextNote?: string | null;
  checkoutLoadingPackId: CreditPackId | null;
  checkoutError: string | null;
  onPurchasePack: (packId: CreditPackId) => Promise<void>;
  onNavigatePricing?: () => void;
}

export default function CreditPackModal({
  open,
  onClose,
  credits,
  unlimited,
  isSignedIn,
  userUid = null,
  userEmail,
  contextNote,
  checkoutLoadingPackId,
  checkoutError,
  onPurchasePack,
  onNavigatePricing,
}: CreditPackModalProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [showQrPay, setShowQrPay] = useState(false);
  const qrPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showQrPay) return;
    qrPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [showQrPay]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSignInClick() {
    setSignInError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setSignInError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="credit-pack-modal-title"
      data-testid="credit-pack-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[94dvh] flex flex-col rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        {/* Industrial Navy & Copper Header (Pinned for Mobile Scroll) */}
        <div className="bg-[#0A1628] text-white px-4 sm:px-6 py-4 sm:py-5 border-b border-[#C8A661]/35 flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C8A661]">
              <Coins className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">CLEANBI™ Credit Packs · Never Expire</span>
            </div>
            <h2
              id="credit-pack-modal-title"
              className="text-base sm:text-xl font-extrabold tracking-tight text-white leading-snug"
            >
              Unlock Full Address &amp; 1-Click Competitor Underwriting
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              {contextNote ||
                'Grade any U.S. laundromat or nearby rival straight from the map with full 1/3/5-mile saturation, live Census tracts, and EIA commercial utility rates.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CLEANBI Credit Pack modal"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0 -mr-1.5 -mt-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Account Balance Status Strip */}
        <div className="px-4 sm:px-6 py-2.5 sm:py-3 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-slate-700 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#2BB5B2] shrink-0" aria-hidden="true" />
            {isSignedIn ? (
              <span className="truncate">
                Signed in as <strong className="text-[#0A1628]">{userEmail}</strong>
              </span>
            ) : (
              <span>Sign in with Google to link purchased credits to your WashBizHub account.</span>
            )}
          </div>
          <div className="font-mono font-bold tabular-nums text-[#0A1628] bg-white border border-slate-200 px-2.5 py-1 rounded shrink-0">
            Balance: {unlimited ? '∞ Unlimited' : `${credits} ${credits === 1 ? 'Credit' : 'Credits'}`}
          </div>
        </div>

        {/* Scrollable Credit Pack Grid */}
        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto overscroll-contain flex-1 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {!isSignedIn && (
            <div className="rounded-lg border border-[#C8A661]/45 bg-[#0A1628]/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-[#0A1628] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  <span>Account required before Stripe checkout</span>
                </div>
                <p className="text-xs text-slate-600">
                  Your credit balance syncs securely across devices via Firebase Auth.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignInClick()}
                disabled={signingIn}
                className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap transition-colors shrink-0"
              >
                {signingIn ? 'Opening Google Sign-In...' : 'Sign In with Google'}
              </button>
            </div>
          )}

          {(signInError || checkoutError) && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            >
              {signInError || checkoutError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {CREDIT_PACK_ORDER.map((packId) => {
              const pack = CREDIT_PACKS[packId];
              const isFeatured = packId === 'pack_15';
              const isLoading = checkoutLoadingPackId === packId;

              return (
                <article
                  key={pack.id}
                  data-testid={`credit-pack-card-${pack.id}`}
                  className={`rounded-lg p-4 sm:p-5 border flex flex-col justify-between transition-shadow ${
                    isFeatured
                      ? 'bg-[#0A1628] text-white border-[#C8A661]/70 shadow-md'
                      : 'bg-white text-[#0A1628] border-slate-200'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 min-h-[22px]">
                      <span
                        className={`text-xs font-bold uppercase tracking-wide whitespace-nowrap ${
                          isFeatured ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                        }`}
                      >
                        {pack.shortName}
                      </span>
                      {pack.badge && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#C8A661]/20 border border-[#C8A661]/50 text-[10px] font-bold uppercase tracking-wide text-[#E5C989] whitespace-nowrap">
                          <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{pack.badge}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <div className="text-3xl font-extrabold font-mono tabular-nums">
                        <BrandedPrice>{pack.priceDisplay}</BrandedPrice>
                      </div>
                      <div
                        className={`text-xs font-mono tabular-nums ${
                          isFeatured ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {pack.perGradeDisplay}
                      </div>
                    </div>

                    <p
                      className={`text-xs leading-relaxed ${
                        isFeatured ? 'text-slate-200' : 'text-slate-600'
                      }`}
                    >
                      {pack.tagline}
                    </p>

                    <ul className="space-y-1.5 pt-2.5 border-t border-slate-200/20 text-xs">
                      {pack.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check
                            className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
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

                  <div className="mt-5 space-y-2">
                    <button
                      type="button"
                      disabled={Boolean(checkoutLoadingPackId)}
                      onClick={() => {
                        if (!isSignedIn) {
                          void handleSignInClick();
                          return;
                        }
                        void onPurchasePack(pack.id);
                      }}
                      className={`w-full min-h-[44px] px-4 py-2.5 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60 ${
                        isFeatured
                          ? 'bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628]'
                          : 'bg-[#0A1628] hover:bg-[#1D3461] text-white'
                      }`}
                    >
                      {isLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                          <span>Redirecting to Stripe...</span>
                        </>
                      ) : (
                        <>
                          <span>
                            {isSignedIn
                              ? pack.ctaLabel
                              : `Sign In & Buy ${pack.shortName} — ${pack.priceDisplay}`}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        </>
                      )}
                    </button>

                    {isSignedIn ? (
                      <a
                        href={buildCreditPackPaymentLinkUrl(pack.id, {
                          uid: userUid,
                          email: userEmail,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`credit-pack-payment-link-${pack.id}`}
                        className={`w-full min-h-[36px] px-3 py-1.5 rounded-md border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                          isFeatured
                            ? 'border-white/15 text-slate-200 hover:bg-white/10 hover:text-white'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-[#0A1628]'
                        }`}
                      >
                        <span>Express Stripe Link ({pack.priceDisplay})</span>
                        <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleSignInClick()}
                        data-testid={`credit-pack-payment-link-${pack.id}`}
                        className={`w-full min-h-[36px] px-3 py-1.5 rounded-md border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                          isFeatured
                            ? 'border-white/15 text-slate-200 hover:bg-white/10 hover:text-white'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-[#0A1628]'
                        }`}
                      >
                        <span>Sign In for Express Stripe Link ({pack.priceDisplay})</span>
                        <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Collapsible Scan-to-Pay QR Option for 15-Grade Pack */}
          {CREDIT_PACKS.pack_15.qrImageUrl && (
            <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowQrPay((prev) => !prev)}
                aria-expanded={showQrPay}
                data-testid="credit-pack-modal-qr-toggle"
                className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[#0A1628] hover:bg-slate-100/80 transition-colors"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <QrCode className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    Scan to Pay on Phone · 15-Grade Pack ($119 Stripe QR)
                  </span>
                </span>
                <span className="text-[11px] font-bold text-[#2BB5B2] whitespace-nowrap shrink-0">
                  {showQrPay ? 'Hide QR' : 'Show QR'}
                </span>
              </button>

              {showQrPay && (
                <div
                  ref={qrPanelRef}
                  data-testid="credit-pack-modal-qr-panel"
                  className="px-4 pb-4 pt-2 border-t border-slate-200 flex flex-col sm:flex-row items-center gap-4 bg-white"
                >
                  <div className="w-32 sm:w-36 shrink-0 rounded-xl overflow-hidden border border-slate-200 bg-white shadow-xs">
                    <img
                      src={CREDIT_PACKS.pack_15.qrImageUrl}
                      alt="Scan to pay for the 15-Grade CLEANBI Credit Pack ($119) via Stripe"
                      className="w-full h-auto block object-contain"
                      loading="lazy"
                    />
                  </div>
                  <div className="space-y-2 text-center sm:text-left min-w-0">
                    <div className="text-xs font-bold text-[#0A1628]">
                      Instant Mobile Checkout — 15 CLEANBI™ Credits ($119)
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Point your phone camera at this Stripe QR code to pay with Card, Link, or Cash App Pay. Enter your WashBizHub account email at checkout and your 15 credits sync automatically via Stripe webhook.
                    </p>
                    <a
                      href={buildCreditPackPaymentLinkUrl('pack_15', {
                        uid: userUid,
                        email: userEmail,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628] hover:text-[#C8A661] underline underline-offset-4"
                    >
                      <span>Open 15-Grade Stripe Payment Link</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Underwriting 15+ stores/month? Pro ($149/mo) unlocks unlimited CLEANBI™ grades &amp; $3.5M simulator ceiling.
            </span>
            {onNavigatePricing && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigatePricing();
                }}
                className="min-h-[40px] sm:min-h-0 inline-flex items-center font-bold text-[#0A1628] hover:text-[#C8A661] underline underline-offset-4 whitespace-nowrap shrink-0 text-left sm:text-right"
              >
                Compare All Plans →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
