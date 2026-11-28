import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Flame,
  Mail,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  BUYER_BUDGET_TIERS,
  BUYER_HELP_CHIPS,
  BUYER_LIQUID_CASH_TIERS,
  BUYER_TIMELINE_PILLS,
  buildLeadMailtoUrl,
  extractStatesFromLocation,
  isHotBuyer,
  type BuyerTimeline,
  type EmailDeliveryStatus,
  type ServiceInterest,
  type StoreArchetype,
} from '../engines/broker-underwriting';
import { db, WORKSPACE_SCOPE } from '../lib/firebase';
import { persistEmailLog, type EmailLogInput } from '../lib/funnel-and-email';
import {
  ADMIN_ALERT_EMAIL,
  LEGAL_COPY,
  LOGO_ASSETS,
  VERIFIED_METRICS,
} from '../config/brand-constants';

interface PublicBuyerIntakeViewProps {
  onOpenBrokerDesk: () => void;
  onOpenHomepage: () => void;
  onOpenPublicSellers: () => void;
}

interface BuyerIntakeDispatchPayload {
  buyerId: string;
  name: string;
  email: string;
  phone: string;
  contact: string;
  targetLocation: string;
  targetStates: string[];
  minBudget: number;
  maxBudget: number;
  budgetLabel: string;
  liquidCapital: number;
  liquidCashLabel: string;
  timeline: BuyerTimeline;
  hotBuyer: boolean;
  serviceInterests: ServiceInterest[];
  notes: string;
}

interface SubmittedBuyerResult {
  buyerId: string;
  name: string;
  targetLocation: string;
  targetStates: string[];
  budgetLabel: string;
  liquidCashLabel: string;
  timelineLabel: string;
  hotBuyer: boolean;
  emailDeliveryStatus: EmailDeliveryStatus;
  emailDeliveryError: string;
  webhookStatus: 'sent' | 'failed' | 'skipped';
  webhookError: string;
  dispatchPayload: BuyerIntakeDispatchPayload;
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.trim());
}

function isValidPhone(val: string): boolean {
  const digits = val.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export default function PublicBuyerIntakeView({
  onOpenBrokerDesk,
  onOpenHomepage,
  onOpenPublicSellers,
}: PublicBuyerIntakeViewProps) {
  const [targetLocation, setTargetLocation] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const [budgetTierId, setBudgetTierId] = useState<string>('250k_500k');
  const [liquidCashTierId, setLiquidCashTierId] = useState<string>('100k_250k');
  const [timeline, setTimeline] = useState<BuyerTimeline>('1_3_months');
  const [serviceInterests, setServiceInterests] = useState<ServiceInterest[]>(['financing']);
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [retryingEmail, setRetryingEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedBuyerResult | null>(null);

  const selectedBudget = useMemo(
    () => BUYER_BUDGET_TIERS.find((t) => t.id === budgetTierId) ?? BUYER_BUDGET_TIERS[1],
    [budgetTierId]
  );

  const selectedLiquid = useMemo(
    () => BUYER_LIQUID_CASH_TIERS.find((t) => t.id === liquidCashTierId) ?? BUYER_LIQUID_CASH_TIERS[2],
    [liquidCashTierId]
  );

  const selectedTimelineLabel = useMemo(
    () => BUYER_TIMELINE_PILLS.find((t) => t.value === timeline)?.label ?? '1–3 Months',
    [timeline]
  );

  const parsedStates = useMemo(
    () => extractStatesFromLocation(targetLocation),
    [targetLocation]
  );

  const previewHotBuyer = useMemo(
    () => isHotBuyer({ liquidCapital: selectedLiquid.liquidCapital, timeline }),
    [selectedLiquid.liquidCapital, timeline]
  );

  function toggleInterest(val: ServiceInterest) {
    setServiceInterests((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]
    );
  }

  async function dispatchBuyerEmail(payload: BuyerIntakeDispatchPayload): Promise<{
    status: EmailDeliveryStatus;
    errorMessage: string;
    webhookStatus: 'sent' | 'failed' | 'skipped';
    webhookError: string;
  }> {
    try {
      const resp = await fetch('/api/email/buyer-intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        adminDelivered?: boolean;
        dispatched?: boolean;
        error?: string;
        errorMessage?: string;
        logs?: EmailLogInput[];
        webhookResult?: { status?: 'sent' | 'failed' | 'skipped'; errorMessage?: string };
      };

      if (Array.isArray(data.logs) && data.logs.length > 0) {
        await Promise.all(data.logs.map((logItem) => persistEmailLog(logItem)));
      }

      const delivered = Boolean(resp.ok && (data.adminDelivered ?? data.dispatched));
      const errMsg = delivered
        ? ''
        : data.errorMessage ||
          data.error ||
          `Email dispatch returned HTTP ${resp.status}.`;

      return {
        status: delivered ? 'sent' : 'failed',
        errorMessage: errMsg.slice(0, 600),
        webhookStatus: data.webhookResult?.status ?? 'skipped',
        webhookError: data.webhookResult?.errorMessage ?? '',
      };
    } catch (err) {
      return {
        status: 'failed',
        errorMessage:
          err instanceof Error
            ? `Email service unreachable: ${err.message}`.slice(0, 600)
            : 'Email service unreachable.',
        webhookStatus: 'skipped',
        webhookError: '',
      };
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedLocation = targetLocation.trim();
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    const trimmedEmail = email.trim();

    if (trimmedLocation.length < 2) {
      setError('Enter your target purchase city, state, or radius (e.g. Dallas, TX or 50 mi around Tampa, FL).');
      return;
    }
    if (trimmedName.length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (!isValidPhone(trimmedPhone)) {
      setError('Enter a valid 10-digit mobile number.');
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const buyerId = `pub-buyer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const targetStates = extractStatesFromLocation(trimmedLocation);
      const hotBuyer = isHotBuyer({
        liquidCapital: selectedLiquid.liquidCapital,
        timeline,
      });
      const contactLine = `${trimmedEmail} · ${trimmedPhone}`.slice(0, 200);
      const defaultArchetypes: StoreArchetype[] = ['modernized_high_spin', 'zombie_mat'];

      const dispatchPayload: BuyerIntakeDispatchPayload = {
        buyerId,
        name: trimmedName.slice(0, 120),
        email: trimmedEmail.slice(0, 160),
        phone: trimmedPhone.slice(0, 40),
        contact: contactLine,
        targetLocation: trimmedLocation.slice(0, 140),
        targetStates,
        minBudget: selectedBudget.minBudget,
        maxBudget: selectedBudget.maxBudget,
        budgetLabel: selectedBudget.label,
        liquidCapital: selectedLiquid.liquidCapital,
        liquidCashLabel: selectedLiquid.label,
        timeline,
        hotBuyer,
        serviceInterests,
        notes: notes.trim().slice(0, 2000),
      };

      // 1. Dispatch email + optional webhook first so we persist the honest delivery status
      const delivery = await dispatchBuyerEmail(dispatchPayload);

      // 2. Persist buyer lead directly to Firestore (WashBizHub Only)
      await setDoc(doc(db, 'verified_buyers', buyerId), {
        id: buyerId,
        workspaceScope: WORKSPACE_SCOPE,
        name: dispatchPayload.name,
        contact: dispatchPayload.contact,
        email: dispatchPayload.email,
        phone: dispatchPayload.phone,
        targetLocation: dispatchPayload.targetLocation,
        targetStates: dispatchPayload.targetStates,
        minBudget: dispatchPayload.minBudget,
        maxBudget: dispatchPayload.maxBudget,
        budgetTier: dispatchPayload.budgetLabel,
        liquidCapital: dispatchPayload.liquidCapital,
        liquidCashTier: dispatchPayload.liquidCashLabel,
        qualification: 'unverified',
        pipelineStatus: 'new',
        timeline: dispatchPayload.timeline,
        hotBuyer: dispatchPayload.hotBuyer,
        serviceInterests: dispatchPayload.serviceInterests,
        preferredArchetypes: defaultArchetypes,
        crmSyncStatus: 'washbizhub_only',
        gseDealId: '',
        source: 'public_intake',
        emailDeliveryStatus: delivery.status,
        emailDeliveryError: delivery.errorMessage,
        notes: dispatchPayload.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSubmitted({
        buyerId,
        name: dispatchPayload.name,
        targetLocation: dispatchPayload.targetLocation,
        targetStates: dispatchPayload.targetStates,
        budgetLabel: dispatchPayload.budgetLabel,
        liquidCashLabel: dispatchPayload.liquidCashLabel,
        timelineLabel: selectedTimelineLabel,
        hotBuyer,
        emailDeliveryStatus: delivery.status,
        emailDeliveryError: delivery.errorMessage,
        webhookStatus: delivery.webhookStatus,
        webhookError: delivery.webhookError,
        dispatchPayload,
      });
    } catch (err) {
      console.error('Public buyer intake submission failed:', err);
      setError(
        err instanceof Error
          ? `Could not save your buyer criteria: ${err.message}`
          : 'Could not save your buyer criteria. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetryEmail() {
    if (!submitted || retryingEmail) return;
    setRetryingEmail(true);
    try {
      const delivery = await dispatchBuyerEmail(submitted.dispatchPayload);
      setSubmitted((prev) =>
        prev
          ? {
              ...prev,
              emailDeliveryStatus: delivery.status,
              emailDeliveryError: delivery.errorMessage,
              webhookStatus: delivery.webhookStatus,
              webhookError: delivery.webhookError,
            }
          : null
      );
    } finally {
      setRetryingEmail(false);
    }
  }

  const mailtoFallbackHref = useMemo(() => {
    if (!submitted) return '';
    const p = submitted.dispatchPayload;
    return buildLeadMailtoUrl({
      to: ADMIN_ALERT_EMAIL,
      subject: `${p.hotBuyer ? '[HOT BUYER] ' : '[WashBizHub Buyer] '}${p.name} — ${p.targetLocation}`,
      body: [
        `WashBizHub Laundromat Buyer Inquiry (${p.buyerId})`,
        `Name: ${p.name}`,
        `Mobile: ${p.phone}`,
        `Email: ${p.email}`,
        `Target Location: ${p.targetLocation} (States: ${p.targetStates.join(', ')})`,
        `Target Budget: ${p.budgetLabel}`,
        `Liquid Cash: ${p.liquidCashLabel}`,
        `Buying Timeline: ${submitted.timelineLabel}`,
        `Hot Buyer: ${p.hotBuyer ? 'Yes' : 'No'}`,
        `Help Needed: ${p.serviceInterests.join(', ') || 'None'}`,
        `Notes: ${p.notes || 'None'}`,
      ].join('\n'),
    });
  }, [submitted]);

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#1B365D] flex flex-col">
      {/* Clean Single-Line Header */}
      <header className="sticky top-0 z-40 h-14 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-5xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={onOpenHomepage}
            className="h-10 w-36 sm:h-11 sm:w-48 overflow-hidden flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB3A3] rounded"
            aria-label="WashBizHub Home"
          >
            <img
              src={LOGO_ASSETS.horizontal}
              alt="WashBizHub"
              className="w-full h-full object-contain object-left scale-[1.35] origin-left"
            />
          </button>

          <nav aria-label="Buyer intake navigation" className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm font-medium">
            <button
              type="button"
              onClick={onOpenHomepage}
              className="hidden sm:inline-flex items-center gap-1 text-slate-600 hover:text-[#1B365D] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Home</span>
            </button>
            <button
              type="button"
              onClick={onOpenPublicSellers}
              className="text-[#1B365D] hover:text-[#2BB3A3] whitespace-nowrap shrink-0"
            >
              Sell a Store
            </button>
            <button
              type="button"
              onClick={onOpenBrokerDesk}
              className="px-3 py-1.5 rounded-md bg-[#1B365D] hover:bg-[#132948] text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Broker Desk
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {submitted ? (
          <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-6">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-7 h-7 text-[#2BB3A3] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-[#1B365D]">
                    Buyer Criteria Logged — {submitted.name}
                  </h1>
                  {submitted.hotBuyer && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold">
                      <Flame className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                      Priority Hot Buyer
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-600">
                  Saved to the private WashBizHub Buyer Roster (<span className="font-mono text-xs">{submitted.buyerId}</span>) and tagged <strong className="text-[#1B365D]">WashBizHub Only</strong> for instant seller cross-matching.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-lg bg-[#F4F7FA] border border-slate-200 text-sm">
              <div>
                <div className="text-xs text-slate-500">Target Purchase Location</div>
                <div className="font-semibold text-[#1B365D]">
                  {submitted.targetLocation}{' '}
                  <span className="font-mono text-xs text-slate-500">
                    ({submitted.targetStates.join(', ')})
                  </span>
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Budget &amp; Liquid Cash</div>
                <div className="font-semibold text-[#1B365D]">
                  {submitted.budgetLabel} · {submitted.liquidCashLabel} liquid
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Buying Timeline</div>
                <div className="font-semibold text-[#1B365D]">{submitted.timelineLabel}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">CRM Sync Status</div>
                <div className="font-semibold text-[#1B365D]">WashBizHub Only</div>
              </div>
            </div>

            {/* Honest Email Delivery Status Box */}
            {submitted.emailDeliveryStatus === 'sent' ? (
              <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 text-sm flex items-start gap-2.5">
                <Mail className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="font-semibold">Instant Broker Alert Delivered</div>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    Alert dispatched to {ADMIN_ALERT_EMAIL} and confirmation sent to your inbox.
                  </p>
                </div>
              </div>
            ) : (
              <div
                role="alert"
                className="p-4 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 space-y-3"
              >
                <div className="flex items-start gap-2.5 text-sm">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1">
                    <div className="font-semibold">
                      Lead Saved in Database — Automated Email Alert Failed
                    </div>
                    <p className="text-xs text-amber-900">
                      {submitted.emailDeliveryError ||
                        'Live Resend email delivery is currently unavailable on the server.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleRetryEmail()}
                    disabled={retryingEmail}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#1B365D] hover:bg-[#132948] disabled:opacity-60 text-white text-xs font-semibold"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${retryingEmail ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{retryingEmail ? 'Retrying Email...' : 'Retry Email'}</span>
                  </button>
                  <a
                    href={mailtoFallbackHref}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-md bg-white hover:bg-slate-50 border border-amber-400 text-amber-950 text-xs font-semibold"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Send Directly via Email App (mailto)</span>
                  </a>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setSubmitted(null);
                  setTargetLocation('');
                  setNotes('');
                }}
                className="text-sm font-semibold text-[#1B365D] hover:text-[#2BB3A3]"
              >
                Submit Another Market Request
              </button>
              <div className="flex items-center gap-3">
                <a
                  href={mailtoFallbackHref}
                  className="text-xs font-medium text-slate-500 hover:text-[#1B365D] underline underline-offset-4"
                >
                  Email Broker Desk Directly
                </a>
                <button
                  type="button"
                  onClick={onOpenHomepage}
                  className="min-h-[40px] px-4 py-2 rounded-md bg-[#2BB3A3] hover:bg-[#23998b] text-white text-sm font-semibold"
                >
                  Score a Store Address Free
                </button>
              </div>
            </div>
          </section>
        ) : (
          <div className="space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#2BB3A3]">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>60-Second Laundromat Buyer &amp; Location Access</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#1B365D]">
                Get Matched to Off-Market Laundromats
              </h1>
              <p className="text-sm sm:text-base text-slate-600">
                Tell us where you want to buy, your budget, and your timeline. Your mandate stays private inside WashBizHub and auto-matches against confidential seller inventory.
              </p>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              noValidate
              className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 sm:p-8 space-y-7"
            >
              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm font-medium"
                >
                  {error}
                </div>
              )}

              {/* 1. Full-width Target Purchase Location(s) */}
              <div className="space-y-2">
                <label
                  htmlFor="buyer-target-location"
                  className="block text-sm font-bold text-[#1B365D]"
                >
                  Target Purchase Location(s) *
                </label>
                <div className="relative">
                  <MapPin
                    className="w-4 h-4 text-[#2BB3A3] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="buyer-target-location"
                    type="text"
                    required
                    value={targetLocation}
                    onChange={(e) => setTargetLocation(e.target.value)}
                    placeholder="City, State, or Radius — e.g. Dallas-Fort Worth, TX (within 40 mi) or Nationwide"
                    className="w-full min-h-[48px] pl-10 pr-4 py-2.5 text-sm sm:text-base text-[#1B365D] bg-[#F4F7FA]/60 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3] focus:border-[#2BB3A3] focus:bg-white"
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Enter any metro, multiple states, or &ldquo;Nationwide&rdquo;.</span>
                  {targetLocation.trim().length > 1 && (
                    <span className="font-mono text-[#1B365D]">
                      Matched states: <strong>{parsedStates.join(', ')}</strong>
                    </span>
                  )}
                </div>
              </div>

              {/* 2. Contact Row: Full Name, Mobile Number, Email Address */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="buyer-full-name"
                    className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                  >
                    Full Name *
                  </label>
                  <input
                    id="buyer-full-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jordan Mercer"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="buyer-mobile"
                    className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                  >
                    Mobile Number *
                  </label>
                  <input
                    id="buyer-mobile"
                    type="tel"
                    required
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(214) 555-0199"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="buyer-email"
                    className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                  >
                    Email Address *
                  </label>
                  <input
                    id="buyer-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jordan@example.com"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                  />
                </div>
              </div>

              {/* 3. Target Purchase Budget Pill Selector */}
              <fieldset className="space-y-2.5">
                <legend className="text-sm font-bold text-[#1B365D]">
                  Target Purchase Budget *
                </legend>
                <div className="flex flex-wrap gap-2">
                  {BUYER_BUDGET_TIERS.map((tier) => {
                    const active = tier.id === budgetTierId;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setBudgetTierId(tier.id)}
                        className={`min-h-[42px] px-4 py-2 rounded-full text-sm font-semibold border transition-all ${
                          active
                            ? 'bg-[#1B365D] text-white border-[#1B365D] shadow-sm'
                            : 'bg-[#F4F7FA] text-[#1B365D] border-slate-300 hover:border-[#2BB3A3] hover:bg-white'
                        }`}
                      >
                        {tier.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {/* 4. Liquid Cash Available Pill Selector */}
              <fieldset className="space-y-2.5">
                <legend className="text-sm font-bold text-[#1B365D]">
                  Liquid Cash Available (Down Payment / Retool) *
                </legend>
                <div className="flex flex-wrap gap-2">
                  {BUYER_LIQUID_CASH_TIERS.map((tier) => {
                    const active = tier.id === liquidCashTierId;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setLiquidCashTierId(tier.id)}
                        className={`min-h-[42px] px-4 py-2 rounded-full text-sm font-semibold border transition-all ${
                          active
                            ? 'bg-[#2BB3A3] text-white border-[#2BB3A3] shadow-sm'
                            : 'bg-[#F4F7FA] text-[#1B365D] border-slate-300 hover:border-[#2BB3A3] hover:bg-white'
                        }`}
                      >
                        {tier.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {/* 5. Buying Timeline Pill Selector */}
              <fieldset className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <legend className="text-sm font-bold text-[#1B365D]">
                    Buying Timeline *
                  </legend>
                  {previewHotBuyer && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                      <Flame className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                      Priority Hot Buyer Match Queue
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {BUYER_TIMELINE_PILLS.map((opt) => {
                    const active = opt.value === timeline;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setTimeline(opt.value)}
                        className={`min-h-[42px] px-4 py-2 rounded-full text-sm font-semibold border transition-all ${
                          active
                            ? 'bg-[#1B365D] text-white border-[#1B365D] shadow-sm'
                            : 'bg-[#F4F7FA] text-[#1B365D] border-slate-300 hover:border-[#2BB3A3] hover:bg-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {/* 6. Optional Multi-Select Help Chips */}
              <fieldset className="space-y-2.5">
                <legend className="text-sm font-bold text-[#1B365D]">
                  What else can WashBizHub help with?{' '}
                  <span className="font-normal text-slate-500">(Optional)</span>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {BUYER_HELP_CHIPS.map((chip) => {
                    const active = serviceInterests.includes(chip.value);
                    return (
                      <button
                        key={chip.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleInterest(chip.value)}
                        className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-all ${
                          active
                            ? 'bg-[#2BB3A3]/15 text-[#1B365D] border-[#2BB3A3] ring-1 ring-[#2BB3A3]'
                            : 'bg-white text-slate-600 border-slate-300 hover:border-[#1B365D]'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {/* 7. Additional Details / Notes */}
              <div className="space-y-1.5">
                <label
                  htmlFor="buyer-notes"
                  className="block text-sm font-bold text-[#1B365D]"
                >
                  Additional Details / Notes{' '}
                  <span className="font-normal text-slate-500">(Optional)</span>
                </label>
                <textarea
                  id="buyer-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferred sq ft, real estate included, semi-absentee vs. turnaround, SBA pre-qualification status..."
                  className="w-full px-3.5 py-2.5 text-sm text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                />
              </div>

              {/* Submit */}
              <div className="pt-2 space-y-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[50px] px-6 py-3 rounded-lg bg-[#1B365D] hover:bg-[#132948] disabled:opacity-60 text-white text-base font-bold shadow-sm transition-colors"
                >
                  {submitting
                    ? 'Saving & Dispatching Alert...'
                    : 'Join Private Laundromat Buyer Roster'}
                </button>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    Saved strictly as <strong>WashBizHub Only</strong>. Zero spam, zero public posting.
                  </span>
                  <button
                    type="button"
                    onClick={onOpenPublicSellers}
                    className="inline-flex items-center gap-1 font-semibold text-[#2BB3A3] hover:text-[#1B365D]"
                  >
                    <Store className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Looking to sell a store instead? Go to /sellers →</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}
      </main>

      <footer className="bg-white border-t border-slate-200 py-6">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {VERIFIED_METRICS.facebookCommunityMembers} community operators ·{' '}
            {VERIFIED_METRICS.laundromatsMapped} laundromats mapped.
          </span>
          <span className="font-medium text-slate-600">{LEGAL_COPY.trademarkFooter}</span>
        </div>
      </footer>
    </div>
  );
}
