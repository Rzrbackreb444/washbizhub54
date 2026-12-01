import { Mail, ShieldCheck, Trash2 } from 'lucide-react';
import {
  BRAND_NAME,
  OPERATOR_NAME,
  POLICY_EFFECTIVE_DATE,
  SCORE_NAME,
  SITE_DOMAIN,
  SUPPORT_EMAIL,
} from '../config/brand-constants';
import CompliancePageShell from './CompliancePageShell';

interface PrivacyPolicyViewProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

const SUBPROCESSORS = [
  {
    provider: 'Firebase / Google Cloud Platform',
    role: 'Authentication, Firestore database hosting, and cloud runtime infrastructure',
    dataProcessed: 'Account identifiers, saved underwriting snapshots, and intake records',
  },
  {
    provider: 'Google Maps Platform (Places & Geocoding API)',
    role: 'Address autocomplete, geocoding, and competitor proximity mapping',
    dataProcessed: 'U.S. property addresses submitted for CLEANBI™ location grades',
  },
  {
    provider: 'Stripe, Inc.',
    role: 'PCI-DSS payment processing, invoicing, and self-serve subscription billing',
    dataProcessed: 'Payment method details, billing address, purchase history, and subscription status',
  },
  {
    provider: 'Resend',
    role: 'Transactional email delivery',
    dataProcessed: 'Recipient email address for underwriting receipts, memo delivery, and account notices',
  },
] as const;

export default function PrivacyPolicyView({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: PrivacyPolicyViewProps) {
  return (
    <CompliancePageShell
      activePath="/privacy"
      eyebrow="Privacy Policy"
      title="How WashBizHub collects, uses, and protects your data"
      subtitle="Plain-English disclosures prepared for WashBizHub operators, Google OAuth verification, and Stripe payment compliance."
      effectiveDate={POLICY_EFFECTIVE_DATE}
      onNavigate={onNavigate}
      isAdmin={isAdmin}
      userEmail={userEmail}
    >
      <article className="bg-[#0D1B30] border border-[#1E3354] rounded-lg divide-y divide-[#1E3354] text-sm text-slate-300 leading-relaxed">
        {/* Section 01: Operator Identity */}
        <section className="p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-bold text-white">01. Operator Identity &amp; Scope</h2>
          <p>
            <strong className="text-white">{BRAND_NAME}</strong> (accessible at{' '}
            <span className="font-mono text-slate-200">{SITE_DOMAIN}</span>) is owned and operated by{' '}
            <strong className="text-white">{OPERATOR_NAME}</strong>. This Privacy Policy explains what information we collect when you use {SCORE_NAME}™ location grading, the Deal Simulator, paid Acquisition Memos, brokerage intake forms, or subscription plans, how we use that information, and how you can access or delete it.
          </p>
          <p>
            For any privacy question, data export, or account deletion request, contact the operator directly at{' '}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-mono text-[#2BB5B2] hover:text-white underline underline-offset-4"
            >
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </section>

        {/* Section 02: Information We Collect */}
        <section className="p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-white">02. Information We Collect</h2>
          <p>
            We collect only the information strictly necessary to deliver underwriting tools, fulfill paid reports, protect free-tier quotas, and coordinate optional brokerage introductions:
          </p>
          <div className="space-y-4 pt-1">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Google Sign-In &amp; Firebase Authentication Data
              </h3>
              <p className="mt-1">
                When you choose to sign in with Google via Firebase Authentication, we request only the minimum basic identity scopes:{' '}
                <span className="font-mono text-xs text-[#C8A661]">openid</span>,{' '}
                <span className="font-mono text-xs text-[#C8A661]">userinfo.email</span>, and{' '}
                <span className="font-mono text-xs text-[#C8A661]">userinfo.profile</span>. From those scopes, we receive your full name, verified email address, and profile photo URL solely to authenticate your account, enforce subscription entitlements, and personalize your workspace. We do not request access to Gmail, Google Drive, Google Calendar, Contacts, or any other private Google Workspace content.
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white">
                Property Address &amp; Deal Simulator Inputs
              </h3>
              <p className="mt-1">
                When you enter a U.S. street address into {SCORE_NAME}™, the address is geocoded and evaluated via the Google Maps / Places API alongside U.S. Census demographic benchmarks to produce your location grade and competitor count. Financial sliders entered into the Deal Simulator (asking price, gross revenue, rent, utility bills, equipment schedule, down payment, and SBA rate) are processed to calculate DSCR, cash flow, and valuation bands.
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white">
                Brokerage Intake Forms (/buy-a-laundromat &amp; /sell-your-laundromat)
              </h3>
              <p className="mt-1">
                If you voluntarily submit the Buyer List form (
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
                ) or the Confidential Seller Valuation form (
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
                ), we collect the contact details, capital criteria, target geography, and confidential store financial details you provide so we can evaluate and match your request.
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white">
                Billing &amp; Payment Information
              </h3>
              <p className="mt-1">
                All one-time report purchases ($49, $129, $249) and recurring subscriptions ($149/mo Pro, $399/mo Broker/Elite) are processed exclusively by <strong className="text-white">Stripe</strong>. {BRAND_NAME} never sees, receives, or stores raw credit card numbers, CVV security codes, or bank account credentials on our servers. We store only Stripe customer/subscription identifiers, receipt email, and active plan status.
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white">
                Usage &amp; Anti-Abuse Logs
              </h3>
              <p className="mt-1">
                To enforce our free-tier {SCORE_NAME}™ lookup quota (1 anonymous lookup plus 2 email-gated lookups) and prevent automated scraping or denial-of-service abuse, our server logs hashed/rate-limited IP address counters alongside browser <span className="font-mono text-xs text-slate-200">localStorage</span> state. These anti-abuse records are never used for cross-site ad tracking.
              </p>
            </div>
          </div>
        </section>

        {/* Section 03: How We Use Data */}
        <section className="p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-bold text-white">03. How We Use Information</h2>
          <ul className="list-disc pl-5 space-y-2 text-slate-300">
            <li>
              Generate and display {SCORE_NAME}™ location grades, demographic summaries, competitor radius maps, and Deal Simulator financial projections.
            </li>
            <li>
              Deliver purchased Full {SCORE_NAME}™ Reports, Acquisition Memos, Buyer Bundles, and PDF underwriting exports.
            </li>
            <li>
              Coordinate confidential brokerage matching between verified buyers (<span className="font-mono text-xs">/buy-a-laundromat</span>) and store owners (<span className="font-mono text-xs">/sell-your-laundromat</span>) when explicitly submitted.
            </li>
            <li>
              Send transactional receipts, report delivery links, account notices, and support replies via <strong className="text-white">Resend</strong>.
            </li>
            <li>
              Maintain security, enforce free-tier rate limits, prevent fraudulent transactions, and comply with legal or tax record-keeping obligations.
            </li>
          </ul>
        </section>

        {/* Section 04: Google API Services User Data Policy Disclosure */}
        <section className="p-6 sm:p-8 space-y-3">
          <h2 className="text-lg font-bold text-white">
            04. Google API Services User Data Policy Disclosure
          </h2>
          <div className="p-4 sm:p-5 rounded-md bg-[#0A1628] border border-[#2BB5B2]/40 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#2BB5B2]">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Limited Use &amp; Zero Data-Sale Commitment</span>
            </div>
            <p className="text-slate-200">
              {BRAND_NAME}&apos;s use and transfer to any other app of information received from Google APIs strictly adheres to the{' '}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#C8A661] hover:text-white underline underline-offset-4 font-semibold"
              >
                Google API Services User Data Policy
              </a>
              , including the <strong className="text-white">Limited Use requirements</strong>.
            </p>
            <p className="text-slate-300">
              We <strong className="text-white">never sell, rent, or broker user data</strong> to third parties, data brokers, or advertising networks. Google account data is used strictly to authenticate your session, save your underwriting snapshots, and manage your requested reports or subscriptions.
            </p>
          </div>
        </section>

        {/* Section 05: Data Sharing & Subprocessors */}
        <section className="p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-white">
            05. Data Sharing &amp; Infrastructure Subprocessors
          </h2>
          <p>
            We share personal information only with essential infrastructure subprocessors bound by confidentiality and security obligations strictly to operate {BRAND_NAME}:
          </p>
          <div className="overflow-x-auto border border-[#1E3354] rounded-md">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#0A1628] border-b border-[#1E3354] text-slate-300">
                  <th className="py-3 px-4 font-semibold">Subprocessor</th>
                  <th className="py-3 px-4 font-semibold">Infrastructure Role</th>
                  <th className="py-3 px-4 font-semibold">Data Handled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3354]">
                {SUBPROCESSORS.map((row) => (
                  <tr key={row.provider} className="align-top">
                    <td className="py-3 px-4 font-semibold text-white whitespace-nowrap">
                      {row.provider}
                    </td>
                    <td className="py-3 px-4 text-slate-300">{row.role}</td>
                    <td className="py-3 px-4 text-slate-400">{row.dataProcessed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-400">
            We may also disclose information if required by valid subpoena, court order, or applicable U.S. law, or with your explicit consent when you request an optional equipment or lender referral.
          </p>
        </section>

        {/* Section 06: Data Retention & Deletion */}
        <section className="p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-white">06. Data Retention &amp; Account Deletion</h2>
          <p>
            We retain account records, saved simulator snapshots, and brokerage intake submissions only as long as needed to provide your requested services, maintain active subscriptions, and satisfy tax/accounting retention rules for completed Stripe transactions. Anti-abuse IP quota logs are purged or rotated automatically on a rolling schedule.
          </p>
          <div className="p-4 rounded-md bg-[#0A1628] border border-[#1E3354] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Trash2 className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                <span>Request Account or Data Deletion</span>
              </div>
              <p className="text-xs text-slate-300">
                Email{' '}
                <span className="font-mono text-white">{SUPPORT_EMAIL}</span> from your account email at any time. All eligible account data and Firestore records are permanently deleted within{' '}
                <strong className="text-white font-mono">7 business days</strong>.
              </p>
            </div>
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                'WashBizHub Data / Account Deletion Request'
              )}`}
              className="min-h-[40px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Email Deletion Request</span>
            </a>
          </div>
        </section>

        {/* Section 07: Effective Date & Updates */}
        <section className="p-6 sm:p-8 space-y-2">
          <h2 className="text-lg font-bold text-white">07. Effective Date &amp; Policy Updates</h2>
          <p>
            This Privacy Policy is effective as of{' '}
            <strong className="text-white">{POLICY_EFFECTIVE_DATE}</strong>. If we make material changes to how we collect or process user data, we will update the effective date at the top of this page and notify active account holders via email before the changes take effect.
          </p>
        </section>
      </article>
    </CompliancePageShell>
  );
}
