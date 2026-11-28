import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Lock,
  Mail,
  RefreshCw,
  Sparkles,
  Users,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  SELLER_HELP_CHIPS,
  SELLER_TIMELINE_PILLS,
  buildLeadMailtoUrl,
  extractCityAndStateFromAddress,
  isMotivatedSeller,
  type EmailDeliveryStatus,
  type SellerInterest,
  type SellerTimeline,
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
import PlacesAddressInput from './PlacesAddressInput';

interface PublicSellerIntakeViewProps {
  onOpenBrokerDesk: () => void;
  onOpenHomepage: () => void;
  onOpenPublicBuyers: () => void;
}

interface SellerIntakeDispatchPayload {
  dealId: string;
  sellerName: string;
  sellerEmail: string;
  sellerPhone: string;
  storeAddress: string;
  city: string;
  state: string;
  askingPrice: number;
  needValuation: boolean;
  monthlyGross: number;
  monthlyRent: number;
  leaseYearsRemaining: number;
  realEstateIncluded: boolean;
  washerCount: number;
  dryerCount: number;
  avgEquipmentAgeYears: number;
  sellingTimeline: SellerTimeline;
  motivatedSeller: boolean;
  sellerInterests: SellerInterest[];
  notes: string;
}

interface SubmittedSellerResult {
  dealId: string;
  sellerName: string;
  storeAddress: string;
  city: string;
  state: string;
  askingDisplay: string;
  timelineLabel: string;
  motivatedSeller: boolean;
  emailDeliveryStatus: EmailDeliveryStatus;
  emailDeliveryError: string;
  webhookStatus: 'sent' | 'failed' | 'skipped';
  webhookError: string;
  dispatchPayload: SellerIntakeDispatchPayload;
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.trim());
}

function isValidPhone(val: string): boolean {
  const digits = val.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

function parseNonNegNumber(val: string): number {
  const cleaned = val.replace(/[$,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export default function PublicSellerIntakeView({
  onOpenBrokerDesk,
  onOpenHomepage,
  onOpenPublicBuyers,
}: PublicSellerIntakeViewProps) {
  const [storeAddress, setStoreAddress] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [sellerPhone, setSellerPhone] = useState('');
  const [sellerEmail, setSellerEmail] = useState('');

  const [askingPriceText, setAskingPriceText] = useState('');
  const [needValuation, setNeedValuation] = useState(false);
  const [monthlyGrossText, setMonthlyGrossText] = useState('');
  const [monthlyRentText, setMonthlyRentText] = useState('');
  const [leaseYearsText, setLeaseYearsText] = useState('');
  const [realEstateIncluded, setRealEstateIncluded] = useState(false);

  const [washerCountText, setWasherCountText] = useState('');
  const [dryerCountText, setDryerCountText] = useState('');
  const [avgAgeText, setAvgAgeText] = useState('');

  const [sellingTimeline, setSellingTimeline] = useState<SellerTimeline>('3_6_months');
  const [sellerInterests, setSellerInterests] = useState<SellerInterest[]>([
    'confidential_listing',
  ]);
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [retryingEmail, setRetryingEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedSellerResult | null>(null);

  const selectedTimelineLabel = useMemo(
    () =>
      SELLER_TIMELINE_PILLS.find((t) => t.value === sellingTimeline)?.label ?? '3–6 Months',
    [sellingTimeline]
  );

  const previewMotivated = useMemo(
    () => isMotivatedSeller(sellingTimeline),
    [sellingTimeline]
  );

  function toggleInterest(val: SellerInterest) {
    setSellerInterests((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]
    );
  }

  async function dispatchSellerEmail(payload: SellerIntakeDispatchPayload): Promise<{
    status: EmailDeliveryStatus;
    errorMessage: string;
    webhookStatus: 'sent' | 'failed' | 'skipped';
    webhookError: string;
  }> {
    try {
      const resp = await fetch('/api/email/seller-intake', {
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

    const trimmedAddress = storeAddress.trim();
    const trimmedName = sellerName.trim();
    const trimmedPhone = sellerPhone.trim();
    const trimmedEmail = sellerEmail.trim();

    if (trimmedAddress.length < 3) {
      setError('Enter your store street address or city/state market.');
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

    const askingPrice = needValuation ? 0 : parseNonNegNumber(askingPriceText);
    if (!needValuation && askingPrice <= 0) {
      setError('Enter an asking price or check "Need Valuation / BOV".');
      return;
    }

    const monthlyGross = parseNonNegNumber(monthlyGrossText);
    const monthlyRent = parseNonNegNumber(monthlyRentText);
    const leaseYearsRemaining = Math.min(99, parseNonNegNumber(leaseYearsText));
    const washerCount = Math.min(500, Math.round(parseNonNegNumber(washerCountText)));
    const dryerCount = Math.min(500, Math.round(parseNonNegNumber(dryerCountText)));
    const avgEquipmentAgeYears = Math.min(50, parseNonNegNumber(avgAgeText));

    setSubmitting(true);
    try {
      const dealId = `pub-seller-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const { city, state } = extractCityAndStateFromAddress(trimmedAddress);
      const motivatedSeller = isMotivatedSeller(sellingTimeline);

      const annualGross = Math.round(monthlyGross * 12);
      const estimatedAnnualSde = Math.max(
        0,
        Math.round(annualGross * 0.34 - Math.max(0, monthlyRent * 12 - annualGross * 0.2))
      );
      const totalMachines = washerCount + dryerCount;

      const archetype: StoreArchetype = realEstateIncluded
        ? 'real_estate_included'
        : avgEquipmentAgeYears >= 12
          ? 'zombie_mat'
          : 'modernized_high_spin';

      const codeName = `Confidential ${city} ${
        realEstateIncluded ? 'Store + Real Estate' : 'Laundromat'
      }`.slice(0, 140);

      const dispatchPayload: SellerIntakeDispatchPayload = {
        dealId,
        sellerName: trimmedName.slice(0, 120),
        sellerEmail: trimmedEmail.slice(0, 160),
        sellerPhone: trimmedPhone.slice(0, 40),
        storeAddress: trimmedAddress.slice(0, 220),
        city,
        state,
        askingPrice,
        needValuation,
        monthlyGross,
        monthlyRent,
        leaseYearsRemaining,
        realEstateIncluded,
        washerCount,
        dryerCount,
        avgEquipmentAgeYears,
        sellingTimeline,
        motivatedSeller,
        sellerInterests,
        notes: notes.trim().slice(0, 2000),
      };

      // 1. Dispatch email + optional webhook first to capture honest delivery status
      const delivery = await dispatchSellerEmail(dispatchPayload);

      // 2. Save directly into /broker Seller Deals (WashBizHub Only)
      await setDoc(doc(db, 'seller_deals', dealId), {
        id: dealId,
        workspaceScope: WORKSPACE_SCOPE,
        codeName,
        city,
        state,
        address: dispatchPayload.storeAddress,
        archetype,
        stage: 'fb_lead',
        crmSyncStatus: 'washbizhub_only',
        gseDealId: '',
        askingPrice,
        needValuation,
        annualGross,
        annualSde: estimatedAnnualSde,
        monthlyRent,
        leaseYearsRemaining,
        machineCount: totalMachines,
        washerCount,
        dryerCount,
        avgEquipmentAgeYears,
        realEstateIncluded,
        sqFt: Math.max(1200, totalMachines * 55),
        cleanbiScore: 75,
        coBrokerName: '',
        sellerName: dispatchPayload.sellerName,
        sellerEmail: dispatchPayload.sellerEmail,
        sellerPhone: dispatchPayload.sellerPhone,
        sellingTimeline,
        sellerInterests,
        motivatedSeller,
        source: 'public_intake',
        emailDeliveryStatus: delivery.status,
        emailDeliveryError: delivery.errorMessage,
        notes: dispatchPayload.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSubmitted({
        dealId,
        sellerName: dispatchPayload.sellerName,
        storeAddress: dispatchPayload.storeAddress,
        city,
        state,
        askingDisplay: needValuation
          ? 'Need Valuation / BOV'
          : `$${askingPrice.toLocaleString()}`,
        timelineLabel: selectedTimelineLabel,
        motivatedSeller,
        emailDeliveryStatus: delivery.status,
        emailDeliveryError: delivery.errorMessage,
        webhookStatus: delivery.webhookStatus,
        webhookError: delivery.webhookError,
        dispatchPayload,
      });
    } catch (err) {
      console.error('Public seller intake submission failed:', err);
      setError(
        err instanceof Error
          ? `Could not submit your confidential seller intake: ${err.message}`
          : 'Could not submit your confidential seller intake. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetryEmail() {
    if (!submitted || retryingEmail) return;
    setRetryingEmail(true);
    try {
      const delivery = await dispatchSellerEmail(submitted.dispatchPayload);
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
      subject: `${p.motivatedSeller ? '[MOTIVATED SELLER] ' : '[WashBizHub Seller] '}${p.city}, ${p.state} — ${submitted.askingDisplay}`,
      body: [
        `WashBizHub Confidential Seller & Valuation Intake (${p.dealId})`,
        `Seller: ${p.sellerName}`,
        `Mobile: ${p.sellerPhone}`,
        `Email: ${p.sellerEmail}`,
        `Store Address / Market: ${p.storeAddress}`,
        `Asking Price: ${submitted.askingDisplay}`,
        `Monthly Gross: $${p.monthlyGross.toLocaleString()}/mo`,
        `Monthly Base + NNN Rent: $${p.monthlyRent.toLocaleString()}/mo`,
        `Remaining Lease: ${p.leaseYearsRemaining} yrs | Real Estate Included: ${p.realEstateIncluded ? 'Yes' : 'No'}`,
        `Equipment: ${p.washerCount} washers / ${p.dryerCount} dryers (${p.avgEquipmentAgeYears} yrs avg age)`,
        `Timeline: ${submitted.timelineLabel}`,
        `Interests: ${p.sellerInterests.join(', ') || 'None'}`,
        `Notes: ${p.notes || 'None'}`,
      ].join('\n'),
    });
  }, [submitted]);

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#1B365D] flex flex-col">
      {/* Single-Line Non-Wrapping Header */}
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

          <nav aria-label="Seller intake navigation" className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm font-medium">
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
              onClick={onOpenPublicBuyers}
              className="text-[#1B365D] hover:text-[#2BB3A3] whitespace-nowrap shrink-0"
            >
              Buyer List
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
                    Confidential Seller Intake Logged
                  </h1>
                  {submitted.motivatedSeller && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      Motivated Seller Priority
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-600">
                  Logged privately inside WashBizHub Seller Deals (<span className="font-mono text-xs">{submitted.dealId}</span>) as <strong className="text-[#1B365D]">WashBizHub Only</strong>. Zero public listing — NDA-gated buyer matching only.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-lg bg-[#F4F7FA] border border-slate-200 text-sm">
              <div>
                <div className="text-xs text-slate-500">Store Location</div>
                <div className="font-semibold text-[#1B365D]">{submitted.storeAddress}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Target Price / Valuation</div>
                <div className="font-semibold text-[#1B365D]">{submitted.askingDisplay}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Selling Timeline</div>
                <div className="font-semibold text-[#1B365D]">{submitted.timelineLabel}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Privacy &amp; CRM Tag</div>
                <div className="font-semibold text-[#1B365D]">Confidential · WashBizHub Only</div>
              </div>
            </div>

            {submitted.emailDeliveryStatus === 'sent' ? (
              <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 text-sm flex items-start gap-2.5">
                <Mail className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="font-semibold">Instant Broker Desk Alert Delivered</div>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    Confidential alert sent to {ADMIN_ALERT_EMAIL} and receipt delivered to your inbox.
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
                      Seller Deal Saved in Database — Automated Email Alert Failed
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
                  setStoreAddress('');
                  setNotes('');
                }}
                className="text-sm font-semibold text-[#1B365D] hover:text-[#2BB3A3]"
              >
                Submit Another Store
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
                  Back to WashBizHub
                </button>
              </div>
            </div>
          </section>
        ) : (
          <div className="space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#2BB3A3]">
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>Confidential Seller &amp; Valuation Intake</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#1B365D]">
                Sell Your Laundromat Confidentially
              </h1>
              <p className="text-sm sm:text-base text-slate-600">
                Request a confidential Broker Opinion of Value (BOV), plan a 6–18 month exit prep lift, or cross-match discreetly with Proof-of-Funds buyers already searching your market.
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

              {/* 1. Store Address or Market (Places Autocomplete with text fallback) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="seller-store-address"
                  className="block text-sm font-bold text-[#1B365D]"
                >
                  Store Address or Market *
                </label>
                <PlacesAddressInput
                  id="seller-store-address"
                  value={storeAddress}
                  onChange={setStoreAddress}
                  onSelectPlace={(place) => setStoreAddress(place.formattedAddress)}
                  showPinIcon
                  placeholder="2100 Ross Ave, Dallas, TX 75201 (or City, State if confidential)"
                  className="w-full min-h-[48px] pl-10 pr-4 py-2.5 text-sm sm:text-base text-[#1B365D] bg-[#F4F7FA]/60 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3] focus:bg-white"
                />
                <p className="text-xs text-slate-500">
                  Never shown publicly. Used only for private CLEANBI™ underwriting and NDA buyer matching.
                </p>
              </div>

              {/* 2. Contact Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="seller-full-name"
                    className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                  >
                    Full Name *
                  </label>
                  <input
                    id="seller-full-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={sellerName}
                    onChange={(e) => setSellerName(e.target.value)}
                    placeholder="Pat Alvarez"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="seller-mobile"
                    className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                  >
                    Mobile Number *
                  </label>
                  <input
                    id="seller-mobile"
                    type="tel"
                    required
                    autoComplete="tel"
                    value={sellerPhone}
                    onChange={(e) => setSellerPhone(e.target.value)}
                    placeholder="(214) 555-0192"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="seller-email"
                    className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                  >
                    Email Address *
                  </label>
                  <input
                    id="seller-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={sellerEmail}
                    onChange={(e) => setSellerEmail(e.target.value)}
                    placeholder="owner@example.com"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                  />
                </div>
              </div>

              {/* 3. Asking Price + Need Valuation / BOV Toggle + Core Financials */}
              <div className="space-y-4 pt-2 border-t border-slate-100">
                <div className="flex flex-col sm:flex-row sm:items-end gap-4">
                  <div className="flex-1">
                    <label
                      htmlFor="seller-asking-price"
                      className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                    >
                      Asking Price ($) {needValuation ? '(Optional — Valuation Requested)' : '*'}
                    </label>
                    <input
                      id="seller-asking-price"
                      type="text"
                      inputMode="numeric"
                      disabled={needValuation}
                      value={needValuation ? '' : askingPriceText}
                      onChange={(e) => setAskingPriceText(e.target.value)}
                      placeholder={needValuation ? 'Broker Opinion of Value (BOV) requested' : '450,000'}
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono text-[#1B365D] border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                    />
                  </div>
                  <button
                    type="button"
                    aria-pressed={needValuation}
                    onClick={() => setNeedValuation((prev) => !prev)}
                    className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                      needValuation
                        ? 'bg-[#2BB3A3] text-white border-[#2BB3A3]'
                        : 'bg-[#F4F7FA] text-[#1B365D] border-slate-300 hover:border-[#2BB3A3]'
                    }`}
                  >
                    {needValuation ? '✓ Need Valuation / BOV' : 'Need Valuation / BOV'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="seller-monthly-gross"
                      className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                    >
                      Monthly Gross Revenue ($)
                    </label>
                    <input
                      id="seller-monthly-gross"
                      type="text"
                      inputMode="numeric"
                      value={monthlyGrossText}
                      onChange={(e) => setMonthlyGrossText(e.target.value)}
                      placeholder="28,500"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="seller-monthly-rent"
                      className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                    >
                      Monthly Base + NNN Rent ($)
                    </label>
                    <input
                      id="seller-monthly-rent"
                      type="text"
                      inputMode="numeric"
                      value={monthlyRentText}
                      onChange={(e) => setMonthlyRentText(e.target.value)}
                      placeholder="4,600"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="seller-lease-years"
                      className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                    >
                      Remaining Lease Years
                    </label>
                    <input
                      id="seller-lease-years"
                      type="text"
                      inputMode="decimal"
                      value={leaseYearsText}
                      onChange={(e) => setLeaseYearsText(e.target.value)}
                      placeholder="10"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                    />
                  </div>
                </div>

                {/* Real Estate Included Toggle + Equipment Mix */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
                  <div>
                    <label
                      htmlFor="seller-washers"
                      className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                    >
                      Washers
                    </label>
                    <input
                      id="seller-washers"
                      type="text"
                      inputMode="numeric"
                      value={washerCountText}
                      onChange={(e) => setWasherCountText(e.target.value)}
                      placeholder="28"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="seller-dryers"
                      className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                    >
                      Dryer Pockets
                    </label>
                    <input
                      id="seller-dryers"
                      type="text"
                      inputMode="numeric"
                      value={dryerCountText}
                      onChange={(e) => setDryerCountText(e.target.value)}
                      placeholder="24"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="seller-equip-age"
                      className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5"
                    >
                      Avg Age (Yrs)
                    </label>
                    <input
                      id="seller-equip-age"
                      type="text"
                      inputMode="decimal"
                      value={avgAgeText}
                      onChange={(e) => setAvgAgeText(e.target.value)}
                      placeholder="7"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono text-[#1B365D] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                    />
                  </div>
                  <button
                    type="button"
                    aria-pressed={realEstateIncluded}
                    onClick={() => setRealEstateIncluded((prev) => !prev)}
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold border transition-colors flex items-center justify-center gap-1.5 ${
                      realEstateIncluded
                        ? 'bg-[#1B365D] text-white border-[#1B365D]'
                        : 'bg-[#F4F7FA] text-[#1B365D] border-slate-300 hover:border-[#2BB3A3]'
                    }`}
                  >
                    <Building2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{realEstateIncluded ? 'Real Estate Included' : 'Real Estate?'}</span>
                  </button>
                </div>
              </div>

              {/* 4. Selling Timeline Pill Selector */}
              <fieldset className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <legend className="text-sm font-bold text-[#1B365D]">
                    Selling Timeline *
                  </legend>
                  {previewMotivated && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      Fast-Track Verified Buyer Matching
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {SELLER_TIMELINE_PILLS.map((opt) => {
                    const active = opt.value === sellingTimeline;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSellingTimeline(opt.value)}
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

              {/* 5. Optional Multi-Select Help Chips */}
              <fieldset className="space-y-2.5">
                <legend className="text-sm font-bold text-[#1B365D]">
                  Confidential Support Requested{' '}
                  <span className="font-normal text-slate-500">(Optional)</span>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {SELLER_HELP_CHIPS.map((chip) => {
                    const active = sellerInterests.includes(chip.value);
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

              {/* 6. Notes */}
              <div className="space-y-1.5">
                <label
                  htmlFor="seller-notes"
                  className="block text-sm font-bold text-[#1B365D]"
                >
                  Additional Details / Notes{' '}
                  <span className="font-normal text-slate-500">(Optional)</span>
                </label>
                <textarea
                  id="seller-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Equipment brand (Speed Queen, Dexter, Huebsch), WDF revenue, landlord options, reason for selling..."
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
                    ? 'Saving Confidential Deal & Alerting Desk...'
                    : 'Request Confidential Valuation & Buyer Match'}
                </button>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    Saved privately as <strong>WashBizHub Only</strong>. Never posted on public listing sites.
                  </span>
                  <button
                    type="button"
                    onClick={onOpenPublicBuyers}
                    className="inline-flex items-center gap-1 font-semibold text-[#2BB3A3] hover:text-[#1B365D]"
                  >
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Looking to buy instead? Join /buyers →</span>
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
