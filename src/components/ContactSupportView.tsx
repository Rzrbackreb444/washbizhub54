import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Loader2,
  Mail,
  Megaphone,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import {
  BRAND_NAME,
  GRAND_STAGE_COMPLIANCE_NOTICE,
  OPERATOR_NAME,
  POLICY_EFFECTIVE_DATE,
  SITE_DOMAIN,
  SUPPORT_EMAIL,
} from '../config/brand-constants';
import { brokerDealReviewSchema } from '../../shared/schemas/brokerDealReview';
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
    href: '/advertise',
    title: 'Advertise in Our Facebook Groups (/advertise)',
    description:
      'Sponsor 117,000+ laundromat owners & buyers with cover image takeovers, pinned featured posts, and category exclusivity.',
    icon: Megaphone,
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

  // Broker / Elite Desk Inquiry form state
  const [deskName, setDeskName] = useState('');
  const [deskEmail, setDeskEmail] = useState(userEmail ?? '');
  const [deskPhone, setDeskPhone] = useState('');
  const [deskTargetState, setDeskTargetState] = useState('');
  const [deskAddress, setDeskAddress] = useState('');
  const [deskBudget, setDeskBudget] = useState('');
  const [deskTimeline, setDeskTimeline] = useState('1–3 Months');
  const [deskCleanbiGrade, setDeskCleanbiGrade] = useState('');
  const [deskCleanbiScore, setDeskCleanbiScore] = useState<number>(0);
  const [deskNotes, setDeskNotes] = useState('');
  const [prefilledSourceLabel, setPrefilledSourceLabel] = useState<string | null>(null);
  const [deskSubmitting, setDeskSubmitting] = useState(false);
  const [deskError, setDeskError] = useState<string | null>(null);
  const [deskLeadId, setDeskLeadId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const hasBookingContext =
      params.get('booking') === '1' ||
      params.has('address') ||
      params.has('grade') ||
      params.has('dscr') ||
      params.has('waterVariance') ||
      params.has('notes');

    if (!hasBookingContext) return;

    const sourceRaw = params.get('source') ?? '';
    const sourceLabels: Record<string, string> = {
      cleanbi_grade_card: 'CLEANBI™ Grade Card',
      water_audit_calculator: 'Water Bill Revenue Audit',
      utility_bill_scanner: 'Utility Bill Revenue Verifier',
      store_comparison_modal: 'Side-by-Side Store Comparison',
    };
    const resolvedSource = sourceLabels[sourceRaw] ?? 'WashBizHub Underwriting Tool';

    const address = params.get('address')?.trim() ?? '';
    const grade = params.get('grade')?.trim() ?? '';
    const scoreNum = Number(params.get('score'));
    const budgetNum = Number(params.get('budget'));
    const dscr = params.get('dscr')?.trim() ?? '';
    const rentRatio = params.get('rentRatio')?.trim() ?? '';
    const statedRev = Number(params.get('statedRev'));
    const impliedRev = Number(params.get('impliedRev'));
    const waterVariance = params.get('waterVariance')?.trim() ?? '';
    const waterStatus = params.get('waterStatus')?.trim() ?? '';
    const explicitNotes = params.get('notes')?.trim() ?? '';

    if (address) {
      setDeskAddress(address);
    }
    if (grade) {
      setDeskCleanbiGrade(
        Number.isFinite(scoreNum) && scoreNum > 0
          ? `Grade ${grade} (${Math.round(scoreNum)}/100)`
          : `Grade ${grade}`
      );
    }
    if (Number.isFinite(scoreNum) && scoreNum > 0) {
      setDeskCleanbiScore(Math.round(scoreNum));
    }
    if (Number.isFinite(budgetNum) && budgetNum > 0) {
      setDeskBudget(
        new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: 'USD',
          maximumFractionDigits: 0,
        }).format(budgetNum)
      );
    }

    const fmtCurrency = (val: number) =>
      new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
      }).format(val);

    const briefingLines: string[] = [`Pre-filled from ${resolvedSource}:`];
    if (dscr) briefingLines.push(`- Est. SBA 7(a) DSCR: ${dscr}x`);
    if (rentRatio) briefingLines.push(`- Rent-to-Revenue Ratio: ${rentRatio}%`);
    if (Number.isFinite(statedRev) && statedRev > 0) {
      briefingLines.push(`- Stated Monthly Gross: ${fmtCurrency(statedRev)}/mo`);
    }
    if (Number.isFinite(impliedRev) && impliedRev > 0) {
      briefingLines.push(`- Water-Implied Monthly Gross: ${fmtCurrency(impliedRev)}/mo`);
    }
    if (waterVariance) {
      briefingLines.push(
        `- Water Audit Variance: ${Number(waterVariance) > 0 ? `+${waterVariance}%` : `${waterVariance}%`}${waterStatus ? ` (${waterStatus})` : ''}`
      );
    }
    if (explicitNotes) {
      briefingLines.push(`- Context: ${explicitNotes}`);
    }
    if (briefingLines.length > 1) {
      setDeskNotes(briefingLines.join('\n'));
    }

    setPrefilledSourceLabel(resolvedSource);

    if (params.get('booking') === '1' || window.location.hash === '#broker-desk') {
      window.setTimeout(() => {
        document.getElementById('broker-desk')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
  }, []);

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

  async function handleBrokerDeskInquiry(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (deskSubmitting) return;
    setDeskError(null);

    const parsedBudget = Number(deskBudget.replace(/[^0-9.]/g, '')) || 0;
    const candidate = {
      name: deskName,
      email: deskEmail,
      phone: deskPhone,
      askingPrice: Math.max(0, Math.round(parsedBudget)),
      address: deskAddress.trim() || deskTargetState.trim(),
      targetState: deskTargetState.trim(),
      timeline: deskTimeline.trim(),
      cleanbiGrade: deskCleanbiGrade.trim(),
      cleanbiScore: deskCleanbiScore,
      notes: deskNotes,
      source: 'broker_elite_inquiry' as const,
    };

    const validated = brokerDealReviewSchema.safeParse(candidate);
    if (!validated.success) {
      setDeskError(validated.error.issues[0]?.message || 'Please complete all required fields.');
      return;
    }

    setDeskSubmitting(true);
    try {
      const resp = await fetch('/api/broker/elite-inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validated.data),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        leadId?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setDeskError(
          data.error ||
            `Could not route inquiry right now. Please email ${SUPPORT_EMAIL} directly.`
        );
        return;
      }
      setDeskLeadId(data.leadId || 'logged');
      setDeskNotes('');
    } catch (err) {
      setDeskError(
        err instanceof Error
          ? err.message
          : `Network error sending inquiry. Please email ${SUPPORT_EMAIL}.`
      );
    } finally {
      setDeskSubmitting(false);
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

        {/* Broker / Elite Deal Desk & Grand Stage Exits Inquiry Form */}
        <section
          id="broker-desk"
          className="bg-[#0D1B30] border border-[#1E3354] rounded-lg p-6 sm:p-8 space-y-5 scroll-mt-24"
        >
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#C8A661]">
              Broker / Elite Desk &amp; Grand Stage Exits Deal Routing
            </div>
            <h2 className="text-lg font-bold text-white">
              Submit a Broker / Elite Deal Desk Inquiry
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Request co-broker underwriting support, multi-store portfolio valuation, white-label lender packs, or confidential deal routing through Grand Stage Exits.
            </p>
          </div>

          {prefilledSourceLabel && !deskLeadId && (
            <div
              data-testid="prefilled-booking-banner"
              className="rounded-lg bg-[#1B7A78]/15 border border-[#2BB5B2]/45 px-4 py-3 text-xs text-slate-100 flex items-start gap-2.5"
            >
              <Calendar className="w-4 h-4 text-[#2BB5B2] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                <div className="font-bold text-white">
                  Deal briefing pre-filled from {prefilledSourceLabel}
                </div>
                <p className="text-slate-300">
                  Your property details and underwriting numbers are attached below. Add your name, email, and phone to lock in a 1-on-1 deal review call.
                </p>
              </div>
            </div>
          )}

          {deskLeadId ? (
            <div className="rounded-lg bg-emerald-950/45 border border-emerald-500/40 p-5 space-y-3">
              <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Broker / Elite Desk Inquiry Logged</span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                Your deal inquiry has been routed to the WashBizHub &amp; Grand Stage Exits brokerage desk (Reference: <span className="font-mono text-emerald-300">{deskLeadId}</span>). Expect a response within 1 business day.
              </p>
              <button
                type="button"
                onClick={() => setDeskLeadId(null)}
                className="text-xs font-semibold text-[#C8A661] hover:underline"
              >
                Submit another inquiry
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleBrokerDeskInquiry(e)} className="space-y-4" noValidate>
              {deskError && (
                <div
                  role="alert"
                  className="rounded-lg bg-red-950/60 border border-red-500/45 p-3 text-xs text-red-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{deskError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <label htmlFor="contact-desk-name" className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">Full Name *</span>
                  <input
                    type="text"
                    required
                    id="contact-desk-name"
                    value={deskName}
                    onChange={(e) => setDeskName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full min-h-[42px] px-3 rounded-lg bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </label>
                <label htmlFor="contact-desk-email" className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">Work Email *</span>
                  <input
                    type="email"
                    required
                    id="contact-desk-email"
                    value={deskEmail}
                    onChange={(e) => setDeskEmail(e.target.value)}
                    placeholder="broker@firm.com"
                    className="w-full min-h-[42px] px-3 rounded-lg bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </label>
                <label htmlFor="contact-desk-phone" className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">Phone *</span>
                  <input
                    type="tel"
                    required
                    id="contact-desk-phone"
                    value={deskPhone}
                    onChange={(e) => setDeskPhone(e.target.value)}
                    placeholder="(555) 234-5678"
                    className="w-full min-h-[42px] px-3 rounded-lg bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <label htmlFor="contact-desk-address" className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">Property Address or Market *</span>
                  <input
                    type="text"
                    required
                    id="contact-desk-address"
                    value={deskAddress}
                    onChange={(e) => setDeskAddress(e.target.value)}
                    placeholder="Street address, City, ST ZIP"
                    className="w-full min-h-[42px] px-3 rounded-lg bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </label>
                <label htmlFor="contact-desk-target-state" className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">Target State</span>
                  <input
                    type="text"
                    id="contact-desk-target-state"
                    value={deskTargetState}
                    onChange={(e) => setDeskTargetState(e.target.value)}
                    placeholder="TX, FL, Southeast US"
                    className="w-full min-h-[42px] px-3 rounded-lg bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </label>
                <label htmlFor="contact-desk-budget" className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">Deal Budget / Asking ($)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    id="contact-desk-budget"
                    value={deskBudget}
                    onChange={(e) => setDeskBudget(e.target.value)}
                    placeholder="650,000"
                    className="w-full min-h-[42px] px-3 rounded-lg bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm font-mono text-white placeholder:text-slate-500"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label htmlFor="contact-desk-timeline" className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">Target Timeline</span>
                  <select
                    id="contact-desk-timeline"
                    value={deskTimeline}
                    onChange={(e) => setDeskTimeline(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-lg bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white"
                  >
                    <option value="Immediate (0–30 Days)">Immediate (0–30 Days)</option>
                    <option value="1–3 Months">1–3 Months</option>
                    <option value="3–6 Months">3–6 Months</option>
                    <option value="6–12 Months">6–12 Months</option>
                  </select>
                </label>
                <label htmlFor="contact-desk-cleanbi-grade" className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-300">
                    CLEANBI™ Grade (If Already Graded)
                  </span>
                  <input
                    type="text"
                    id="contact-desk-cleanbi-grade"
                    value={deskCleanbiGrade}
                    onChange={(e) => setDeskCleanbiGrade(e.target.value)}
                    placeholder="e.g. A (89/100) or B"
                    className="w-full min-h-[42px] px-3 rounded-lg bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </label>
              </div>

              <label htmlFor="contact-desk-notes" className="block space-y-1">
                <span className="text-xs font-semibold text-slate-300">
                  Deal Context / Co-Broker Notes
                </span>
                <textarea
                  rows={3}
                  id="contact-desk-notes"
                    value={deskNotes}
                  onChange={(e) => setDeskNotes(e.target.value)}
                  placeholder="Share store count, SBA financing goals, white-label lender pack needs, or Grand Stage Exits deal routing details..."
                  className="w-full p-3 rounded-lg bg-[#0A1628] border border-[#1E3354] focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                />
              </label>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-slate-400">
                  Routed securely to the WashBizHub &amp; Grand Stage Exits brokerage desk.
                </span>
                <button
                  type="submit"
                  disabled={deskSubmitting}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  {deskSubmitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>
                    {deskSubmitting ? 'Routing Inquiry...' : 'Route to Broker / Elite Desk'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <p className="rounded-lg border border-[#1E3354] bg-[#0A1628] px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-300">
                {GRAND_STAGE_COMPLIANCE_NOTICE}
              </p>
            </form>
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
