import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import BuyerIntakeForm from '../components/BuyerIntakeForm';
import {
  BEST_CONTACT_OPTIONS,
  BUYER_EXPERIENCE_OPTIONS,
  BUYER_TIMELINE_OPTIONS,
  CASH_AVAILABLE_OPTIONS,
  FINANCING_PLAN_OPTIONS,
  PURCHASE_BUDGET_OPTIONS,
  STORE_TYPE_OPTIONS,
  TRAVEL_RADIUS_OPTIONS,
  formatBuyerIntakeCopySummary,
  type BestContactOption,
  type BuyerExperienceOption,
  type BuyerTimelineOption,
  type CashAvailableOption,
  type FinancingPlanOption,
  type PurchaseBudgetOption,
  type StoreTypeOption,
  type TravelRadiusOption,
} from '../../shared/schemas/buyerMandate';

interface BuyerIntakePageProps {
  onNavigate: (path: string) => void;
  isAdmin: boolean;
  userEmail: string | null;
}

interface IntakeFormState {
  fullName: string;
  phone: string;
  email: string;
  cityArea: string;
  travelRadius: TravelRadiusOption;
  storeType: StoreTypeOption;
  experience: BuyerExperienceOption;
  purchaseBudget: PurchaseBudgetOption;
  cashAvailable: CashAvailableOption;
  financingPlan: FinancingPlanOption;
  timeline: BuyerTimelineOption;
  bestContact: BestContactOption;
  mustHavesNotes: string;
  companyWebsite: string;
}

interface IntakeSubmitConfirmation {
  mandateId: string;
  geocodedDisplayName: string;
  stateCode: string;
  emailAlertSent: boolean;
  buyerReceiptSent: boolean;
  crmForwarded: boolean;
}

const INITIAL_FORM_STATE: IntakeFormState = {
  fullName: '',
  phone: '',
  email: '',
  cityArea: '',
  travelRadius: 'Within 30 miles',
  storeType: 'Either — show me both',
  experience: 'First laundromat',
  purchaseBudget: '$300k–$500k',
  cashAvailable: '$100k–$200k',
  financingPlan: 'SBA loan',
  timeline: 'Within 1–3 months',
  bestContact: 'Phone call',
  mustHavesNotes: '',
  companyWebsite: '',
};

const PROCESS_STEPS = [
  {
    number: '1',
    title: 'Send the intake',
    detail: 'Share your target area, budget, cash down, and financing plan in 2 minutes.',
  },
  {
    number: '2',
    title: 'Talk it through',
    detail: 'Nick reviews your criteria directly and confirms lease, SBA, and return targets.',
  },
  {
    number: '3',
    title: 'Sign the NDA, see real stores',
    detail: 'Receive blind teasers and NDA access to verified off-market and pocket listings first.',
  },
] as const;

export default function BuyerIntakePage({
  onNavigate,
  isAdmin,
  userEmail,
}: BuyerIntakePageProps) {
  const [form, setForm] = useState<IntakeFormState>(() => ({
    ...INITIAL_FORM_STATE,
    email: userEmail ?? '',
  }));
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmation, setConfirmation] = useState<IntakeSubmitConfirmation | null>(null);

  const summaryText = useMemo(() => formatBuyerIntakeCopySummary(form), [form]);

  function updateField<K extends keyof IntakeFormState>(key: K, value: IntakeFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errorMessage) setErrorMessage(null);
  }

  async function handleCopyAnswers() {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    } catch {
      setErrorMessage('Could not access clipboard in this browser. Please select and copy manually.');
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    if (form.fullName.trim().length < 2) {
      setErrorMessage('Please enter your Full Name so Nick knows who to contact.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setErrorMessage('Please enter a valid Email address so we can send blind teasers and your NDA.');
      return;
    }
    if (form.bestContact !== 'Email' && form.phone.replace(/\D/g, '').length < 7) {
      setErrorMessage(
        'Please add a phone number for call/text contact, or choose Email as your best contact method.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/buyers/intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        mandateId?: string;
        geocoded?: { displayName?: string; stateCode?: string };
        emailAlertSent?: boolean;
        buyerReceiptSent?: boolean;
        crmForwarded?: boolean;
      };

      if (!resp.ok || !data.ok || !data.mandateId) {
        setErrorMessage(
          data.error ||
            'Unable to submit your buyer intake right now. Please try again or call (833) 473-9487 ext. 1008.'
        );
        return;
      }

      setConfirmation({
        mandateId: data.mandateId,
        geocodedDisplayName: data.geocoded?.displayName || form.cityArea || 'United States',
        stateCode: data.geocoded?.stateCode || 'US',
        emailAlertSent: Boolean(data.emailAlertSent),
        buyerReceiptSent: Boolean(data.buyerReceiptSent),
        crmForwarded: Boolean(data.crmForwarded),
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setErrorMessage(
        'Network error submitting your intake. You can click "Copy My Answers" and email n.kremers@grandstageexits.com or call (833) 473-9487 ext. 1008.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-slate-900">
      <Header
        activePath="/buy"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      {/* Institutional Dark-Navy Editorial Hero + 3-Step Strip */}
      <section className="bg-[#0A1628] text-white border-b border-[#1E3354]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-9 space-y-7">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#C8A661] font-semibold">
                Grand Stage Exits · WashBizHub Buyer Representation
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-[1.12]">
                Laundromat Buyer Intake &amp; Auto-Match Portal
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                Register your acquisition criteria directly with Nick Kremers. Your mandate is saved
                privately, geocoded for radius auto-matching against incoming seller valuations, and
                never shared publicly.
              </p>
            </div>

            {/* Exact Grand Stage Exits Broker Card */}
            <aside
              aria-label="Broker contact card"
              className="w-full lg:w-[340px] shrink-0 rounded-xl bg-[#0F1E36] border border-[#C8A661]/45 p-4 space-y-2.5 shadow-lg"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#C8A661]">
                    Grand Stage Exits
                  </div>
                  <div className="text-base font-extrabold text-white mt-0.5">Nick Kremers</div>
                  <div className="text-xs text-slate-300">
                    Business Broker — Laundromat Specialist
                  </div>
                </div>
                <ShieldCheck className="w-5 h-5 text-[#C8A661] shrink-0 mt-0.5" aria-hidden="true" />
              </div>
              <div className="pt-2 border-t border-[#1E3354] space-y-1.5 text-xs">
                <a
                  href="mailto:n.kremers@grandstageexits.com"
                  className="flex items-center gap-2 text-slate-200 hover:text-[#E5C989] transition-colors font-mono"
                >
                  <Mail className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                  <span>n.kremers@grandstageexits.com</span>
                </a>
                <a
                  href="tel:+1-833-473-9487;ext=1008"
                  className="flex items-center gap-2 text-slate-200 hover:text-[#E5C989] transition-colors font-mono tabular-nums"
                >
                  <Phone className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                  <span>(833) 473-9487 ext. 1008</span>
                </a>
              </div>
            </aside>
          </div>

          {/* Exact 3-Step Visual Header */}
          <div className="pt-5 border-t border-[#1E3354]">
            <div className="text-xs font-semibold text-[#E5C989] tracking-wide mb-3">
              1. Send the intake · 2. Talk it through · 3. Sign the NDA, see real stores
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {PROCESS_STEPS.map((step) => (
                <div
                  key={step.number}
                  className="rounded-lg bg-[#0F1E36]/85 border border-[#1E3354] px-4 py-3 flex items-start gap-3"
                >
                  <span className="w-6 h-6 rounded-md bg-[#C8A661] text-[#0A1628] text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                    {step.number}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white">{step.title}</div>
                    <p className="text-xs text-slate-400 leading-relaxed mt-0.5">{step.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {typeof window !== 'undefined' &&
        window.location.pathname.toLowerCase().startsWith('/buyer-intake') ? (
          <div className="max-w-3xl mx-auto">
            <BuyerIntakeForm sourceRoute="/buyer-intake" />
          </div>
        ) : confirmation ? (
          <div className="max-w-3xl mx-auto rounded-xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-[#0A1628] px-6 py-5 border-b-2 border-[#C8A661] flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" aria-hidden="true" />
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#C8A661]">
                  Buyer Mandate Registered · Ref {confirmation.mandateId}
                </div>
                <h2 className="text-xl font-extrabold text-white mt-0.5">
                  Your Buyer Intake Has Been Sent to Nick Kremers
                </h2>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <p className="text-sm text-slate-700 leading-relaxed">
                Your acquisition criteria for{' '}
                <strong className="text-slate-950">{confirmation.geocodedDisplayName}</strong> (
                <strong className="text-slate-950">{form.purchaseBudget}</strong> ·{' '}
                {form.travelRadius}) are now stored in the Grand Stage Exits private buyer registry
                and matched automatically against incoming seller valuations in your corridor.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <div className="text-slate-500 font-medium">Target Market Indexed</div>
                  <div className="font-bold text-slate-900 mt-1 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#9A7A3A] shrink-0" aria-hidden="true" />
                    <span>{confirmation.geocodedDisplayName}</span>
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <div className="text-slate-500 font-medium">Preferred Follow-Up</div>
                  <div className="font-bold text-slate-900 mt-1">{form.bestContact}</div>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <div className="text-slate-500 font-medium">Grand Stage Exits Desk</div>
                  <a
                    href="tel:+1-833-473-9487;ext=1008"
                    className="inline-block font-bold text-slate-900 hover:text-[#9A7A3A] mt-1 tabular-nums"
                  >
                    (833) 473-9487 ext. 1008
                  </a>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleCopyAnswers}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 text-xs font-bold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                      Answers Copied
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-4 h-4 text-slate-500" aria-hidden="true" />
                      Copy My Answers
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/deal-analyzer')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0A1628] text-white hover:bg-[#132642] text-xs font-bold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                >
                  <span>Model SBA Financing in Deal Analyzer</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmation(null);
                    setForm({ ...INITIAL_FORM_STATE, email: userEmail ?? '' });
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline underline-offset-4 ml-auto"
                >
                  Submit Another Criteria
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
            {/* Main 12-Field Buyer Intake Form */}
            <form
              onSubmit={handleSubmit}
              noValidate
              className="lg:col-span-8 rounded-xl bg-white border border-slate-200 shadow-sm overflow-hidden"
            >
              {/* Honey-pot anti-spam field */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="buyer-company-website">Website</label>
                <input
                  id="buyer-company-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.companyWebsite}
                  onChange={(e) => updateField('companyWebsite', e.target.value)}
                />
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mx-6 mt-6 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800 font-medium"
                >
                  {errorMessage}
                </div>
              )}

              {/* Section 1: About You */}
              <div className="p-6 border-b border-slate-200 space-y-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-base font-extrabold text-[#0A1628] tracking-tight">
                    About You
                  </h2>
                  <span className="text-xs text-slate-500">Required fields marked *</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="buyer-full-name"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Full Name <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="buyer-full-name"
                      name="fullName"
                      type="text"
                      required
                      autoComplete="name"
                      placeholder="e.g. Jordan Ellis"
                      value={form.fullName}
                      onChange={(e) => updateField('fullName', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="buyer-phone"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Phone{' '}
                      {form.bestContact !== 'Email' && <span className="text-red-600">*</span>}
                    </label>
                    <input
                      id="buyer-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="(555) 234-5678"
                      value={form.phone}
                      onChange={(e) => updateField('phone', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50 tabular-nums"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="buyer-email"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Email <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="buyer-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="you@domain.com"
                      value={form.email}
                      onChange={(e) => updateField('email', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: What You're Looking For */}
              <div className="p-6 border-b border-slate-200 space-y-4">
                <h2 className="text-base font-extrabold text-[#0A1628] tracking-tight">
                  What You&rsquo;re Looking For
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="buyer-city-area"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      City / Area to Buy In
                    </label>
                    <input
                      id="buyer-city-area"
                      name="cityArea"
                      type="text"
                      placeholder="e.g. Fayetteville, AR or Dallas–Fort Worth, TX"
                      value={form.cityArea}
                      onChange={(e) => updateField('cityArea', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="buyer-travel-radius"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Travel Radius
                    </label>
                    <select
                      id="buyer-travel-radius"
                      name="travelRadius"
                      value={form.travelRadius}
                      onChange={(e) =>
                        updateField('travelRadius', e.target.value as TravelRadiusOption)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50"
                    >
                      {TRAVEL_RADIUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="buyer-store-type"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Store Type
                    </label>
                    <select
                      id="buyer-store-type"
                      name="storeType"
                      value={form.storeType}
                      onChange={(e) =>
                        updateField('storeType', e.target.value as StoreTypeOption)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50"
                    >
                      {STORE_TYPE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="buyer-experience"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Experience
                    </label>
                    <select
                      id="buyer-experience"
                      name="experience"
                      value={form.experience}
                      onChange={(e) =>
                        updateField('experience', e.target.value as BuyerExperienceOption)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50"
                    >
                      {BUYER_EXPERIENCE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 3: Budget & Timing */}
              <div className="p-6 space-y-4">
                <h2 className="text-base font-extrabold text-[#0A1628] tracking-tight">
                  Budget &amp; Timing
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="buyer-purchase-budget"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Purchase Budget
                    </label>
                    <select
                      id="buyer-purchase-budget"
                      name="purchaseBudget"
                      value={form.purchaseBudget}
                      onChange={(e) =>
                        updateField('purchaseBudget', e.target.value as PurchaseBudgetOption)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50"
                    >
                      {PURCHASE_BUDGET_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="buyer-cash-available"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Cash Available to Put Down
                    </label>
                    <select
                      id="buyer-cash-available"
                      name="cashAvailable"
                      value={form.cashAvailable}
                      onChange={(e) =>
                        updateField('cashAvailable', e.target.value as CashAvailableOption)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50"
                    >
                      {CASH_AVAILABLE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="buyer-financing-plan"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Financing Plan
                    </label>
                    <select
                      id="buyer-financing-plan"
                      name="financingPlan"
                      value={form.financingPlan}
                      onChange={(e) =>
                        updateField('financingPlan', e.target.value as FinancingPlanOption)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50"
                    >
                      {FINANCING_PLAN_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="buyer-timeline"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Timeline
                    </label>
                    <select
                      id="buyer-timeline"
                      name="timeline"
                      value={form.timeline}
                      onChange={(e) =>
                        updateField('timeline', e.target.value as BuyerTimelineOption)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50"
                    >
                      {BUYER_TIMELINE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <span className="block text-xs font-bold text-slate-700 mb-1.5">
                      Best Way to Reach You
                    </span>
                    <div className="grid grid-cols-3 gap-2.5">
                      {BEST_CONTACT_OPTIONS.map((opt) => {
                        const selected = form.bestContact === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => updateField('bestContact', opt)}
                            aria-pressed={selected}
                            className={`px-3 py-2.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                              selected
                                ? 'bg-[#0A1628] text-white border-[#0A1628]'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="buyer-must-haves"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Must-Haves / Notes
                    </label>
                    <textarea
                      id="buyer-must-haves"
                      name="mustHavesNotes"
                      rows={4}
                      placeholder="Lease length minimum, real estate preference, card vs. coin systems, wash-dry-fold interest, parking requirements, or deal-breakers..."
                      value={form.mustHavesNotes}
                      onChange={(e) => updateField('mustHavesNotes', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A1628] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/50"
                    />
                  </div>
                </div>

                {/* Action Bar: Send Intake to Nick + Copy My Answers */}
                <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#0A1628] hover:bg-[#132642] disabled:opacity-60 text-white font-extrabold text-sm shadow-sm transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                  >
                    <span>{submitting ? 'Sending Intake...' : 'Send Intake to Nick →'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyAnswers}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                  >
                    {copied ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                        <span>Copied to Clipboard</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4 text-slate-500" aria-hidden="true" />
                        <span>Copy My Answers</span>
                      </>
                    )}
                  </button>

                  <div className="sm:ml-auto flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span>Confidential broker-only intake</span>
                  </div>
                </div>
              </div>
            </form>

            {/* Right Column: Underwriting Readiness & Confidentiality Notes */}
            <aside className="lg:col-span-4 space-y-4">
              <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-3 shadow-sm">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.14em] text-[#9A7A3A] font-bold">
                  <Building2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Why Buyers Start Here</span>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">
                  The strongest laundromat deals rarely reach public listing portals. When an owner
                  requests a confidential valuation on WashBizHub or Grand Stage Exits, we match
                  their store&rsquo;s corridor and price band directly against active buyer mandates
                  on file.
                </p>
                <div className="pt-2 border-t border-slate-100 space-y-2 text-xs text-slate-600">
                  <div>
                    <strong className="text-slate-900">SBA 7(a) &amp; 504 Ready:</strong> We verify
                    1.25x DSCR, lease term, and utility-to-gross ratios before you spend diligence
                    dollars.
                  </div>
                  <div>
                    <strong className="text-slate-900">Strict Confidentiality:</strong> Your contact
                    details are restricted to Nick Kremers&rsquo; broker desk and never sold to lead
                    aggregators.
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#0A1628] text-white border border-[#1E3354] p-5 space-y-3">
                <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#C8A661] font-bold">
                  Already Evaluating a Store?
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Run a CLEANBI™ location grade or test SBA 7(a) debt coverage and equipment
                  valuation in Deal Simulator Pro before submitting your LOI.
                </p>
                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('/deal-analyzer')}
                    className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#0F1E36] hover:bg-[#172C4D] border border-[#243B61] text-xs font-bold text-white transition-colors"
                  >
                    <span>Open Deal Simulator Pro</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/laundromat-valuation-calculator')}
                    className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#0F1E36] hover:bg-[#172C4D] border border-[#243B61] text-xs font-bold text-white transition-colors"
                  >
                    <span>Open BOV Valuation Studio</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {isAdmin && (
                <div className="rounded-xl bg-amber-50 border border-amber-300/80 p-4 space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider font-bold text-amber-900">
                    Broker Admin Shortcut
                  </div>
                  <p className="text-xs text-amber-900/90">
                    Review incoming buyer mandates, view auto-matched seller deals, and send blind
                    teasers in 1 click.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/broker/crm?tab=buyer-mandates')}
                    className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0A1628] underline underline-offset-4 hover:text-amber-900"
                  >
                    <span>Open Buyer Mandates &amp; Auto-Matches</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </aside>
          </div>
        )}
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
