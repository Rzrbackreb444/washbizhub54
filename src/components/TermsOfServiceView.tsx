import { AlertTriangle, CreditCard, Scale } from 'lucide-react';
import {
  BRAND_NAME,
  OPERATOR_NAME,
  POLICY_EFFECTIVE_DATE,
  SCORE_NAME,
  SITE_DOMAIN,
  SUPPORT_EMAIL,
} from '../config/brand-constants';
import CompliancePageShell from './CompliancePageShell';

interface TermsOfServiceViewProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

export default function TermsOfServiceView({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: TermsOfServiceViewProps) {
  return (
    <CompliancePageShell
      activePath="/tos"
      eyebrow="Terms of Service"
      title="Terms governing use of WashBizHub underwriting tools and subscriptions"
      subtitle="Clear operating rules covering analytical disclaimers, Stripe subscriptions, acceptable use, partner referrals, and governing law."
      effectiveDate={POLICY_EFFECTIVE_DATE}
      onNavigate={onNavigate}
      isAdmin={isAdmin}
      userEmail={userEmail}
    >
      <article className="bg-[#0D1B30] border border-[#1E3354] rounded-lg divide-y divide-[#1E3354] text-sm text-slate-300 leading-relaxed">
        {/* Section 01: Agreement & Operator */}
        <section className="p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-bold text-white">01. Agreement &amp; Operator</h2>
          <p>
            These Terms of Service (&ldquo;Terms&rdquo;) form a binding agreement between you and{' '}
            <strong className="text-white">{BRAND_NAME}</strong> ({SITE_DOMAIN}), operated by{' '}
            <strong className="text-white">{OPERATOR_NAME}</strong>, effective{' '}
            <strong className="text-white">{POLICY_EFFECTIVE_DATE}</strong>. By accessing {SITE_DOMAIN}, running a {SCORE_NAME}™ grade, using the Deal Simulator, submitting a buyer or seller intake form, or purchasing a report or subscription, you agree to these Terms and our{' '}
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/privacy');
              }}
              className="text-[#2BB5B2] hover:text-white underline underline-offset-4"
            >
              Privacy Policy
            </a>
            .
          </p>
        </section>

        {/* Section 02: Informational Underwriting Disclaimer */}
        <section className="p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-bold text-white">
            02. Informational Underwriting Disclaimer
          </h2>
          <div className="p-4 sm:p-5 rounded-md bg-[#0A1628] border border-[#C8A661]/45 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#C8A661]">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Analytical Decision Support Only — Not Professional Advice</span>
            </div>
            <p className="text-slate-200">
              All {SCORE_NAME}™ location scores, Deal Simulator projections, DSCR stress tests, brand-specific equipment depreciation estimates, asset-floor calculations, and Acquisition Memos are{' '}
              <strong className="text-white">analytical modeling tools for informational purposes only</strong>.
            </p>
            <p className="text-slate-300">
              Outputs from {BRAND_NAME} are <strong className="text-white">not</strong> certified business or real estate appraisals, formal SBA 7(a)/504 lending commitments, legal advice, accounting or tax advice, or guarantees of future store revenue. Before signing any Letter of Intent (LOI), lease assignment, or purchase agreement, you remain solely responsible for verifying municipal water/utility bills, federal tax returns, bank statements, lease documents, and equipment condition with qualified CPAs, commercial lenders, and legal counsel.
            </p>
          </div>
        </section>

        {/* Section 03: Accounts, Free Tier & Subscriptions */}
        <section className="p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-white">
            03. Accounts, Free Tier, One-Time Reports &amp; Subscriptions
          </h2>
          <p>
            {BRAND_NAME} provides transparent tiered access billed securely through <strong className="text-white">Stripe</strong>:
          </p>
          <div className="overflow-x-auto border border-[#1E3354] rounded-md">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#0A1628] border-b border-[#1E3354] text-slate-300">
                  <th className="py-3 px-4 font-semibold">Tier / Product</th>
                  <th className="py-3 px-4 font-semibold">Pricing</th>
                  <th className="py-3 px-4 font-semibold">Access &amp; Billing Terms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3354]">
                <tr>
                  <td className="py-3 px-4 font-semibold text-white">Free Tier</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[#2BB5B2]">$0</td>
                  <td className="py-3 px-4 text-slate-300">
                    1 anonymous {SCORE_NAME}™ grade + 2 additional email-gated grades, plus basic Homepage Deal Simulator (up to $750,000 asking price).
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-white">One-Time Underwriting Reports</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-white">$49 / $129 / $249</td>
                  <td className="py-3 px-4 text-slate-300">
                    Single charge per deal for Full {SCORE_NAME}™ Report ($49), Acquisition Memo ($129), or Buyer Bundle ($249). Covered by our 30-day money-back guarantee.
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-white">Pro Subscription</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[#C8A661]">$149 / month</td>
                  <td className="py-3 px-4 text-slate-300">
                    Unlimited {SCORE_NAME}™ grades, full Deal Simulator Pro ($3.5M ceiling, EBITDA mode, 25-yr RE amortization, Equipment Depreciation Engine), and 5 Acquisition Memos/month. Auto-renews monthly via Stripe.
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-white">Broker / Elite Subscription</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[#C8A661]">$399 / month</td>
                  <td className="py-3 px-4 text-slate-300">
                    Unlimited Acquisition Memos, client-ready white-label PDFs, and commercial brokerage underwriting license. Auto-renews monthly via Stripe.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <p className="text-slate-300">
              Recurring subscriptions may be updated or cancelled anytime with one click in the Stripe Billing Portal. Review our full guarantee terms on the{' '}
              <a
                href="/refund-policy"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/refund-policy');
                }}
                className="text-[#2BB5B2] hover:text-white underline underline-offset-4 font-semibold"
              >
                30-Day Refund Policy
              </a>{' '}
              page.
            </p>
            <a
              href="/refund-policy#manage-billing"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/refund-policy#manage-billing');
              }}
              className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-[#1E3354] bg-[#0A1628] hover:border-[#C8A661] text-white font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <CreditCard className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>Manage Billing in Stripe Portal</span>
            </a>
          </div>
        </section>

        {/* Section 04: Acceptable Use */}
        <section className="p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-bold text-white">04. Acceptable Use &amp; License Limits</h2>
          <p>You agree not to misuse {BRAND_NAME} or its APIs. Specifically, you may not:</p>
          <ul className="list-disc pl-5 space-y-2 text-slate-300">
            <li>
              Use bots, crawlers, scripts, or automated scraping tools to harvest {SCORE_NAME}™ scores, competitor databases, or underwriting endpoints.
            </li>
            <li>
              Resell, redistribute, or white-label raw {BRAND_NAME} reports, PDFs, or scoring outputs to commercial clients without holding an active{' '}
              <strong className="text-white">Broker / Elite ($399/mo)</strong> subscription license.
            </li>
            <li>
              Circumvent or attempt to bypass IP rate limits, email-verification gates, free-tier lookup counters, or subscription paywalls using disposable emails, proxies, or forged headers.
            </li>
            <li>
              Reverse-engineer, interfere with, or probe the security of {BRAND_NAME} servers, Firebase rules, or Stripe checkout endpoints.
            </li>
          </ul>
          <p className="text-xs text-slate-400">
            We reserve the right to suspend or terminate accounts that violate these restrictions without refund for abusive activity.
          </p>
        </section>

        {/* Section 05: Brokerage & Referral Disclosures */}
        <section className="p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-bold text-white">05. Brokerage &amp; Partner Referral Disclosures</h2>
          <p>
            Submissions through our free Buyer List (
            <a
              href="/buy-a-laundromat"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/buy-a-laundromat');
              }}
              className="text-[#2BB5B2] hover:text-white underline underline-offset-4"
            >
              /buy-a-laundromat
            </a>
            ), Confidential Seller Intake (
            <a
              href="/sell-your-laundromat"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/sell-your-laundromat');
              }}
              className="text-[#2BB5B2] hover:text-white underline underline-offset-4"
            >
              /sell-your-laundromat
            </a>
            ), and optional referrals to commercial equipment distributors (such as{' '}
            <strong className="text-white">AAdvantage Laundry Systems</strong>) or commercial SBA lenders are{' '}
            <strong className="text-white">100% optional introductions</strong>.
          </p>
          <p>
            {BRAND_NAME} may receive a referral, marketing, or co-brokerage fee if you choose to transact with an equipment distributor, financing partner, or brokerage affiliate. Partner introductions never obligate you to purchase equipment or financing, and every third-party transaction is governed strictly by your separate written agreement with that provider.
          </p>
        </section>

        {/* Section 06: Intellectual Property */}
        <section className="p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-bold text-white">06. Intellectual Property</h2>
          <p>
            {BRAND_NAME}™, {SCORE_NAME}™, the Deal Simulator algorithms, scoring weights, software source code, visual designs, and written editorial playbooks are the proprietary property of {OPERATOR_NAME} / {BRAND_NAME}. Paid users receive a limited, non-exclusive license to use generated reports for their own acquisition underwriting (or for client advisory under an active Broker / Elite plan).
          </p>
        </section>

        {/* Section 07: Limitation of Liability & Governing Law */}
        <section className="p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-white">
            07. Limitation of Liability &amp; Governing Law
          </h2>
          <p>
            THE PLATFORM, SCORES, PROJECTIONS, AND REPORTS ARE PROVIDED &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo; WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, OR ACCURACY OF THIRD-PARTY MARKET DATA.
          </p>
          <p>
            TO THE MAXIMUM EXTENT PERMITTED BY LAW, NEITHER {BRAND_NAME.toUpperCase()} NOR {OPERATOR_NAME.toUpperCase()} SHALL BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR LOST-PROFIT DAMAGES ARISING FROM YOUR INVESTMENT, ACQUISITION, LEASE, OR EQUIPMENT DECISIONS. OUR TOTAL AGGREGATE LIABILITY FOR ANY CLAIM RELATING TO THE SERVICE SHALL NOT EXCEED THE TOTAL FEES YOU PAID TO {BRAND_NAME.toUpperCase()} IN THE TWELVE (12) MONTHS IMMEDIATELY PRECEDING THE CLAIM.
          </p>
          <div className="p-4 rounded-md bg-[#0A1628] border border-[#1E3354] flex items-start gap-3">
            <Scale className="w-4 h-4 text-[#C8A661] mt-0.5 shrink-0" aria-hidden="true" />
            <p className="text-xs text-slate-300">
              <strong className="text-white">Governing Law &amp; Venue:</strong> These Terms and any dispute arising from your use of {BRAND_NAME} are governed by the laws of the{' '}
              <strong className="text-white">State of Arkansas, United States of America</strong>, without regard to conflict-of-law principles. Any legal action shall be brought exclusively in the state or federal courts located in Arkansas. Questions regarding these Terms may be directed to{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-mono text-[#2BB5B2] hover:text-white underline underline-offset-4"
              >
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
          </div>
        </section>
      </article>
    </CompliancePageShell>
  );
}
