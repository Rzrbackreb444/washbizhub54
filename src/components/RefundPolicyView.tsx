import { useState } from 'react';
import { ArrowLeft, CreditCard, ExternalLink, Mail, ShieldCheck } from 'lucide-react';
import {
  LEGAL_COPY,
  LOGO_ASSETS,
  SUPPORT_EMAIL,
} from '../config/brand-constants';

interface RefundPolicyViewProps {
  onNavigate: (path: string) => void;
}

export default function RefundPolicyView({ onNavigate }: RefundPolicyViewProps) {
  const [portalEmail, setPortalEmail] = useState('');
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalUrl, setPortalUrl] = useState<string | null>(null);
  const [portalError, setPortalError] = useState<string | null>(null);

  async function handleOpenBillingPortal(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (portalLoading) return;
    const trimmed = portalEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setPortalError('Enter the email address used during checkout.');
      return;
    }

    setPortalLoading(true);
    setPortalError(null);
    setPortalUrl(null);
    try {
      const resp = await fetch('/api/billing/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        url?: string;
        error?: string;
      };
      if (!resp.ok || !data.url) {
        setPortalError(
          data.error ||
            'Unable to open Stripe Billing Portal. Email support for immediate help.'
        );
        return;
      }
      setPortalUrl(data.url);
    } catch {
      setPortalError('Could not reach the billing portal service. Try again shortly.');
    } finally {
      setPortalLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0A1628] flex flex-col">
      <header className="bg-white border-b border-slate-200 h-14">
        <div className="max-w-4xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="h-10 w-40 overflow-hidden flex items-center shrink-0"
            aria-label="WashBizHub Home"
          >
            <img
              src={LOGO_ASSETS.horizontal}
              alt="WashBizHub"
              className="w-full h-full object-contain object-left scale-[1.42] origin-left"
            />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="text-xs font-semibold text-[#1D3461] hover:text-[#0A1628] flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to WashBizHub</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
            Clear Guarantee &amp; Billing Control
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628]">
            30-Day Money-Back Guarantee &amp; Refund Policy
          </h1>
          <p className="text-sm text-slate-600">
            Plain-language terms for every WashBizHub underwriting report, Acquisition Memo, Buyer Bundle, and subscription plan.
          </p>
        </div>

        <section className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-6 text-sm text-slate-700 leading-relaxed">
          <div className="flex items-start gap-3 p-4 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900">
            <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="font-medium">{LEGAL_COPY.refundGuarantee}</p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-bold text-[#0A1628]">
              1. Paid Underwriting Reports ($49, $129, $249)
            </h2>
            <p>
              If a Full CLEANBI™ Report, Acquisition Memo, or Buyer Bundle is not useful for evaluating your laundromat deal, email{' '}
              <span className="font-mono font-medium text-[#0A1628]">{SUPPORT_EMAIL}</span> within 30 calendar days of purchase with your order reference number. We issue a 100% refund back to your original payment method—no forms, no retention runaround.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-bold text-[#0A1628]">
              2. Pro ($149/mo) &amp; Broker/Elite ($399/mo) Subscriptions
            </h2>
            <p>
              Monthly subscriptions renew automatically until cancelled and include a 30-day money-back guarantee on your initial charge. You can cancel anytime prior to your next billing date to stop future charges immediately.
            </p>
          </div>

          <div id="manage-billing" className="pt-4 border-t border-slate-200 space-y-4">
            <h2 className="text-base font-bold text-[#0A1628]">
              3. Self-Service Stripe Billing Portal &amp; Direct Support
            </h2>
            <p>
              Subscribers can update payment methods, download invoices, switch tiers, or cancel in one click through Stripe Billing Portal.
            </p>

            <form
              onSubmit={(e) => void handleOpenBillingPortal(e)}
              className="p-4 rounded-md bg-[#F8FAFC] border border-slate-200 space-y-3"
            >
              <label
                htmlFor="portal-email-input"
                className="block text-xs font-semibold text-[#0A1628]"
              >
                Account Email for Stripe Billing Portal
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id="portal-email-input"
                  type="email"
                  required
                  value={portalEmail}
                  onChange={(e) => {
                    setPortalEmail(e.target.value);
                    if (portalError) setPortalError(null);
                  }}
                  placeholder="you@example.com"
                  className="flex-1 min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                />
                <button
                  type="submit"
                  disabled={portalLoading}
                  className="min-h-[40px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <CreditCard className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                  <span>{portalLoading ? 'Opening Portal...' : 'Open Billing Portal'}</span>
                </button>
              </div>
              {portalError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2"
                >
                  {portalError}
                </p>
              )}
              {portalUrl && (
                <div className="p-3 rounded bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
                  <span className="font-medium">Your secure Stripe Billing Portal session is ready.</span>
                  <a
                    href={portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-[#0A1628] underline underline-offset-4 inline-flex items-center gap-1"
                  >
                    <span>Launch Billing Portal</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>
              )}
            </form>

            <div className="pt-1">
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                  'WashBizHub Billing / Refund Request'
                )}`}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-semibold"
              >
                <Mail className="w-4 h-4 text-[#1D3461]" aria-hidden="true" />
                <span>Email Billing Support ({SUPPORT_EMAIL})</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 py-6">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-xs text-slate-500 space-y-1">
          <p className="font-medium text-slate-700">{LEGAL_COPY.trademarkFooter}</p>
          <p>{LEGAL_COPY.notFinancialAdvice}</p>
        </div>
      </footer>
    </div>
  );
}
