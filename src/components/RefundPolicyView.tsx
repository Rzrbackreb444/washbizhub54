import { useState } from 'react';
import { Clock, CreditCard, ExternalLink, Mail, ShieldCheck } from 'lucide-react';
import {
  BRAND_NAME,
  POLICY_EFFECTIVE_DATE,
  SCORE_NAME,
  SUPPORT_EMAIL,
} from '../config/brand-constants';
import { auth } from '../lib/firebase';
import CompliancePageShell from './CompliancePageShell';

interface RefundPolicyViewProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

export default function RefundPolicyView({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: RefundPolicyViewProps) {
  const [portalEmail, setPortalEmail] = useState(userEmail ?? '');
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalUrl, setPortalUrl] = useState<string | null>(null);
  const [portalMessage, setPortalMessage] = useState<string | null>(null);
  const [portalError, setPortalError] = useState<string | null>(null);

  async function handleOpenBillingPortal(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (portalLoading) return;
    const trimmed = portalEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setPortalError('Enter the email address used during Stripe checkout.');
      return;
    }

    setPortalLoading(true);
    setPortalError(null);
    setPortalUrl(null);
    setPortalMessage(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const idToken = await auth.currentUser?.getIdToken().catch(() => null);
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
      const resp = await fetch('/api/billing/portal', {
        method: 'POST',
        headers,
        body: JSON.stringify({ email: trimmed }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        deliveryMethod?: 'direct' | 'email';
        url?: string;
        message?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setPortalError(
          data.error ||
            `Unable to open Stripe Billing Portal. Email ${SUPPORT_EMAIL} for immediate help.`
        );
        return;
      }
      if (data.url) {
        setPortalUrl(data.url);
      } else {
        setPortalMessage(
          data.message ||
            'If an active WashBizHub billing profile matches that email address, a secure Stripe Billing Portal link has been sent to your inbox.'
        );
      }
    } catch {
      setPortalError(
        `Could not reach the billing portal service. Email ${SUPPORT_EMAIL} and we will assist within 1 business day.`
      );
    } finally {
      setPortalLoading(false);
    }
  }

  return (
    <CompliancePageShell
      activePath="/refund-policy"
      eyebrow="30-Day Money-Back Guarantee & Billing Policy"
      title="30-Day Money-Back Guarantee & Stripe Billing Control"
      subtitle="Straightforward refund protection on every one-time report and first-month subscription, with 1-click self-serve cancellation via Stripe."
      effectiveDate={POLICY_EFFECTIVE_DATE}
      onNavigate={onNavigate}
      isAdmin={isAdmin}
      userEmail={userEmail}
    >
      <div className="space-y-6">
        {/* Guarantee Summary Strip */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-[#0D1B30] border border-[#1E3354] rounded-lg p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#2BB5B2]">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Guarantee Window</span>
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-white">30 Days</div>
            <p className="text-xs text-slate-400">
              30-day no-questions-asked 100% money-back guarantee on one-time reports and first-month subscriptions.
            </p>
          </div>

          <div className="bg-[#0D1B30] border border-[#1E3354] rounded-lg p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#C8A661]">
              <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Refund Turnaround</span>
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-white">
              3 Business Days
            </div>
            <p className="text-xs text-slate-400">
              Processed back to your original Stripe payment method upon email request.
            </p>
          </div>

          <div className="bg-[#0D1B30] border border-[#1E3354] rounded-lg p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
              <CreditCard className="w-4 h-4 text-[#2BB5B2] shrink-0" aria-hidden="true" />
              <span>Self-Serve Cancellation</span>
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-white">Anytime</div>
            <p className="text-xs text-slate-400">
              Update cards, download invoices, or cancel directly in the Stripe Billing Portal.
            </p>
          </div>
        </section>

        {/* Detailed Policy Sections */}
        <article className="bg-[#0D1B30] border border-[#1E3354] rounded-lg divide-y divide-[#1E3354] text-sm text-slate-300 leading-relaxed">
          <section className="p-6 sm:p-8 space-y-3">
            <h2 className="text-lg font-bold text-white">
              01. One-Time Underwriting Reports ($49, $129, $249)
            </h2>
            <p>
              Every one-time purchase — including the <strong className="text-white">Full {SCORE_NAME}™ Report ($49)</strong>,{' '}
              <strong className="text-white">Acquisition Memo ($129)</strong>, and{' '}
              <strong className="text-white">Buyer Bundle ($249)</strong> — is backed by an unconditional{' '}
              <strong className="text-white">30-day no-questions-asked money-back guarantee</strong>. If you are not 100% satisfied for any reason, request a full refund within 30 calendar days of purchase.
            </p>
          </section>

          <section className="p-6 sm:p-8 space-y-3">
            <h2 className="text-lg font-bold text-white">
              02. First-Month Guarantee on Pro ($149/mo) &amp; Broker/Elite ($399/mo) Subscriptions
            </h2>
            <p>
              Your initial month on <strong className="text-white">Pro ($149/mo)</strong> or{' '}
              <strong className="text-white">Broker / Elite ($399/mo)</strong> is fully covered by our{' '}
              <strong className="text-white">30-day no-questions-asked money-back guarantee</strong>. Monthly subscriptions renew automatically via Stripe unless cancelled prior to the next billing date. You can cancel anytime to stop future renewals immediately, retaining access through the end of your current paid billing period.
            </p>
          </section>

          <section className="p-6 sm:p-8 space-y-4">
            <h2 className="text-lg font-bold text-white">
              03. How to Request a Refund (Processed Within 3 Business Days)
            </h2>
            <p>
              No cancellation hoops, phone calls, or multi-step forms. To request a refund:
            </p>
            <ol className="list-decimal pl-5 space-y-1.5 text-slate-300">
              <li>
                Send an email to{' '}
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                    'WashBizHub Refund Request'
                  )}`}
                  className="font-mono font-semibold text-[#2BB5B2] hover:text-white underline underline-offset-4"
                >
                  {SUPPORT_EMAIL}
                </a>{' '}
                using the email address associated with your Stripe receipt.
              </li>
              <li>
                Include your Stripe receipt number or the property address / plan name purchased.
              </li>
              <li>
                We confirm and issue your full refund in Stripe within{' '}
                <strong className="text-white font-mono">3 business days</strong> (your bank or card issuer typically posts the credit within 5–10 business days after Stripe issues it).
              </li>
            </ol>
            <div className="pt-1">
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                  'WashBizHub Refund Request'
                )}`}
                className="min-h-[40px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-2 transition-colors"
              >
                <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Request Refund via Email ({SUPPORT_EMAIL})</span>
              </a>
            </div>
          </section>

          <section id="manage-billing" className="p-6 sm:p-8 space-y-4">
            <h2 className="text-lg font-bold text-white">
              04. Manage or Cancel Subscription via Stripe Billing Portal
            </h2>
            <p>
              Active {BRAND_NAME} subscribers can update payment methods, download itemized Stripe PDF invoices, switch between Pro and Broker/Elite, or cancel in one click through the secure Stripe Customer Billing Portal.
            </p>

            <form
              onSubmit={(e) => void handleOpenBillingPortal(e)}
              className="p-4 sm:p-5 rounded-md bg-[#0A1628] border border-[#1E3354] space-y-3"
              noValidate
            >
              <label
                htmlFor="portal-email-input"
                className="block text-xs font-semibold text-slate-200"
              >
                Checkout Email Address for Stripe Billing Portal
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
                  className="flex-1 min-h-[42px] px-3.5 py-2 text-sm bg-[#07101F] text-white placeholder:text-slate-500 border border-[#1E3354] rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                />
                <button
                  type="submit"
                  disabled={portalLoading}
                  className="min-h-[42px] px-4 py-2 rounded-md bg-[#2BB5B2] hover:bg-[#249e9b] disabled:opacity-60 text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                >
                  <CreditCard className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{portalLoading ? 'Opening Portal...' : 'Open Stripe Billing Portal'}</span>
                </button>
              </div>
              {portalError && (
                <p
                  role="alert"
                  className="text-xs text-red-200 bg-red-950/60 border border-red-500/40 rounded px-3 py-2"
                >
                  {portalError}
                </p>
              )}
              {portalUrl && (
                <div className="p-3 rounded bg-emerald-950/60 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100">
                  <span className="font-medium">
                    Your secure Stripe Billing Portal session is ready.
                  </span>
                  <a
                    href={portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-[#C8A661] hover:text-white underline underline-offset-4 inline-flex items-center gap-1"
                  >
                    <span>Launch Stripe Billing Portal</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>
              )}
              {portalMessage && !portalUrl && (
                <div
                  role="status"
                  className="p-3 rounded bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-100 leading-relaxed"
                >
                  {portalMessage}
                </div>
              )}
            </form>
          </section>
        </article>
      </div>
    </CompliancePageShell>
  );
}
