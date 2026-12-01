import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  CreditCard,
  Mail,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import {
  BRAND_NAME,
  OPERATOR_NAME,
  POLICY_EFFECTIVE_DATE,
  SITE_DOMAIN,
  SUPPORT_EMAIL,
} from '../config/brand-constants';
import CompliancePageShell from './CompliancePageShell';

interface ContactSupportViewProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

const QUICK_LINKS = [
  {
    href: '/buy-a-laundromat',
    title: 'Join the Buyer List',
    description:
      'Register your target geography, capital range, and SBA readiness for off-market laundromat introductions (100% free).',
    icon: Users,
    accent: 'text-[#2BB5B2]',
  },
  {
    href: '/sell-your-laundromat',
    title: 'Sell a Laundromat',
    description:
      'Request a confidential operator valuation and discreet buyer matching for your store without public listing exposure.',
    icon: Store,
    accent: 'text-[#C8A661]',
  },
  {
    href: '/pricing',
    title: 'Underwriting Plans & Pricing (/pricing)',
    description:
      'Compare Free CLEANBI™ grades, $49–$249 single-deal reports, $149/mo Pro, and $399/mo Broker/Elite subscriptions.',
    icon: CreditCard,
    accent: 'text-[#2BB5B2]',
  },
  {
    href: '/refund-policy',
    title: '30-Day Refund Policy & Billing Portal',
    description:
      'Launch the Stripe Customer Billing Portal to download invoices, manage plans, or initiate a 30-day refund.',
    icon: ShieldCheck,
    accent: 'text-[#C8A661]',
  },
] as const;

export default function ContactSupportView({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: ContactSupportViewProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  async function handleCopyEmail() {
    setCopyError(null);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(SUPPORT_EMAIL);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = SUPPORT_EMAIL;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!ok) throw new Error('Copy command rejected');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        setCopied(false);
        setCopyError(`Clipboard blocked by browser. Email ${SUPPORT_EMAIL} directly.`);
      }
    }
  }

  return (
    <CompliancePageShell
      activePath="/contact"
      eyebrow="Contact & Operator Support"
      title="Direct support from the WashBizHub underwriting & brokerage desk"
      subtitle="Reach Nicholas Kremers directly for CLEANBI™ report assistance, Stripe billing, privacy/data deletion requests, or confidential laundromat brokerage inquiries."
      effectiveDate={POLICY_EFFECTIVE_DATE}
      onNavigate={onNavigate}
      isAdmin={isAdmin}
      userEmail={userEmail}
    >
      <div className="space-y-8">
        {/* Primary Direct Contact Card */}
        <section className="bg-[#0D1B30] border border-[#1E3354] rounded-lg p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3">
            <div className="text-xs font-semibold text-[#2BB5B2]">
              Primary Support, Billing &amp; Brokerage Desk
            </div>
            <div className="text-2xl sm:text-3xl font-bold font-mono text-white break-all">
              {SUPPORT_EMAIL}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>
                  Response SLA: <strong className="text-white">Within 1 business day</strong>
                </span>
              </span>
              <span aria-hidden="true" className="text-slate-600 hidden sm:inline">
                ·
              </span>
              <span>
                Operator: <strong className="text-white">{OPERATOR_NAME}</strong> ({SITE_DOMAIN})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                `${BRAND_NAME} Support Inquiry`
              )}`}
              className="min-h-[42px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
            >
              <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Email {SUPPORT_EMAIL}</span>
            </a>
            <button
              type="button"
              onClick={() => void handleCopyEmail()}
              className="min-h-[42px] px-3.5 py-2 rounded-md border border-[#1E3354] bg-[#0A1628] hover:border-slate-500 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Email</span>
                </>
              )}
            </button>
          </div>
          {copyError && (
            <p role="alert" className="w-full text-xs text-amber-300 mt-2 md:mt-0">
              {copyError}
            </p>
          )}
        </section>

        {/* Quick Links to Core Workflows */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-white">Direct Routing &amp; Self-Service Links</h2>
            <p className="text-xs text-slate-400">
              Jump straight to the intake form, pricing tier, or billing tool you need.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {QUICK_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => {
                    if (
                      e.defaultPrevented ||
                      e.button !== 0 ||
                      e.metaKey ||
                      e.ctrlKey ||
                      e.shiftKey ||
                      e.altKey
                    ) {
                      return;
                    }
                    e.preventDefault();
                    onNavigate(item.href);
                  }}
                  className="group bg-[#0D1B30] border border-[#1E3354] hover:border-[#2BB5B2]/70 rounded-lg p-5 flex flex-col justify-between gap-4 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Icon className={`w-4 h-4 ${item.accent} shrink-0`} aria-hidden="true" />
                      <ArrowRight
                        className="w-4 h-4 text-slate-500 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                        aria-hidden="true"
                      />
                    </div>
                    <h3 className="text-sm font-bold text-white">{item.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{item.description}</p>
                  </div>
                </a>
              );
            })}
          </div>
        </section>

        {/* Explicit Service SLAs Table */}
        <section className="bg-[#0D1B30] border border-[#1E3354] rounded-lg p-6 sm:p-8 space-y-4">
          <h2 className="text-base font-bold text-white">Published Support &amp; Compliance SLAs</h2>
          <div className="overflow-x-auto border border-[#1E3354] rounded-md">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#0A1628] border-b border-[#1E3354] text-slate-300">
                  <th className="py-3 px-4 font-semibold">Request Category</th>
                  <th className="py-3 px-4 font-semibold">Contact Channel</th>
                  <th className="py-3 px-4 font-semibold">Target SLA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3354] text-slate-300">
                <tr>
                  <td className="py-3 px-4 font-medium text-white">
                    General Support, CLEANBI™ &amp; Brokerage Inquiries
                  </td>
                  <td className="py-3 px-4 font-mono text-[#2BB5B2]">{SUPPORT_EMAIL}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-white">Within 1 business day</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-medium text-white">
                    30-Day Refund &amp; Stripe Billing Requests
                  </td>
                  <td className="py-3 px-4 font-mono text-[#2BB5B2]">{SUPPORT_EMAIL}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-white">
                    Processed within 3 business days
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-medium text-white">
                    Account &amp; Personal Data Deletion Requests
                  </td>
                  <td className="py-3 px-4 font-mono text-[#2BB5B2]">{SUPPORT_EMAIL}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-white">
                    Completed within 7 business days
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </CompliancePageShell>
  );
}
