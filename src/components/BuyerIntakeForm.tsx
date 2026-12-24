import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import {
  NATIVE_BUYER_BUDGET_RANGES,
  NATIVE_BUYER_CASH_DOWN_RANGES,
  NATIVE_BUYER_EXPERIENCE_OPTIONS,
  NATIVE_BUYER_FINANCING_LABELS,
  NATIVE_BUYER_FINANCING_TYPES,
  NATIVE_BUYER_TIMELINES,
  nativeBuyerIntakeSchema,
  type NativeBuyerBudgetRange,
  type NativeBuyerCashDownRange,
  type NativeBuyerExperience,
  type NativeBuyerFinancingType,
  type NativeBuyerTimeline,
} from '../../shared/schemas/nativeBuyerIntake';
import { BROKER_DISCLOSURE_SHORT } from '../config/grand-stage-exits';

export interface BuyerIntakeFormProps {
  sourceRoute?: string;
  compact?: boolean;
  defaultMarket?: string;
  defaultBudget?: number;
  className?: string;
}

interface FormFieldErrors {
  fullName?: string;
  email?: string;
  phone?: string;
  targetMarket?: string;
  budgetRange?: string;
  cashDownAvailable?: string;
  financingType?: string;
  timeline?: string;
  storeExperience?: string;
  notes?: string;
  confidentialityAck?: string;
}

interface SubmissionSuccess {
  inquiryId: string;
  fullName: string;
  targetMarket: string;
  budgetDisplay: string;
  cashDownAvailable: string;
  financingType: NativeBuyerFinancingType;
  timeline: string;
  storeExperience: string;
}

function mapDefaultBudgetToRange(amount?: number): NativeBuyerBudgetRange {
  if (!amount || !Number.isFinite(amount) || amount <= 0) return '$300k–$500k';
  if (amount < 150_000) return 'Under $150k';
  if (amount <= 300_000) return '$150k–$300k';
  if (amount <= 500_000) return '$300k–$500k';
  if (amount <= 750_000) return '$500k–$750k';
  if (amount <= 1_000_000) return '$750k–$1,000,000';
  return 'Over $1,000,000';
}

export default function BuyerIntakeForm({
  sourceRoute,
  compact = false,
  defaultMarket = '',
  defaultBudget,
  className = '',
}: BuyerIntakeFormProps) {
  const resolvedSourceRoute =
    sourceRoute ||
    (typeof window !== 'undefined' ? window.location.pathname || '/buyer-intake' : '/buyer-intake');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [targetMarket, setTargetMarket] = useState(defaultMarket);
  const [budgetRange, setBudgetRange] = useState<NativeBuyerBudgetRange>(() =>
    mapDefaultBudgetToRange(defaultBudget)
  );
  const [cashDownAvailable, setCashDownAvailable] =
    useState<NativeBuyerCashDownRange>('$100k–$200k');
  const [financingType, setFinancingType] = useState<NativeBuyerFinancingType>('sba_7a');
  const [timeline, setTimeline] = useState<NativeBuyerTimeline>('Within 1–3 months');
  const [storeExperience, setStoreExperience] =
    useState<NativeBuyerExperience>('First laundromat');
  const [notes, setNotes] = useState('');
  const [confidentialityAck, setConfidentialityAck] = useState(true);
  const [website, setWebsite] = useState('');

  const [fieldErrors, setFieldErrors] = useState<FormFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<SubmissionSuccess | null>(null);

  function clearFieldError(field: keyof FormFieldErrors) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitError(null);
    setFieldErrors({});

    const payload = {
      fullName: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      targetMarket: targetMarket.trim(),
      budgetRange,
      cashDownAvailable,
      financingType,
      timeline,
      storeExperience,
      notes: notes.trim(),
      confidentialityAck: confidentialityAck ? (true as const) : (false as unknown as true),
      sourceRoute: resolvedSourceRoute,
      website,
    };

    const parsed = nativeBuyerIntakeSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: FormFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FormFieldErrors | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setSubmitError(
        parsed.error.issues[0]?.message || 'Please review the highlighted fields before submitting.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/intake/buyer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });

      const body = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        inquiryId?: string;
        error?: string;
        fieldErrors?: Array<{ path: string; message: string }>;
      } | null;

      if (!resp.ok || !body?.ok) {
        if (Array.isArray(body?.fieldErrors) && body.fieldErrors.length > 0) {
          const serverErrors: FormFieldErrors = {};
          for (const errItem of body.fieldErrors) {
            const key = errItem.path.split('.')[0] as keyof FormFieldErrors;
            if (key && !serverErrors[key]) {
              serverErrors[key] = errItem.message;
            }
          }
          setFieldErrors(serverErrors);
        }
        setSubmitError(
          body?.error ||
            `We could not complete your buyer intake right now (HTTP ${resp.status}). Please retry or email nick@washbizhub.com.`
        );
        return;
      }

      setSuccess({
        inquiryId: body.inquiryId || 'CONFIRMED',
        fullName: parsed.data.fullName,
        targetMarket: parsed.data.targetMarket,
        budgetDisplay: parsed.data.budgetRange || `$${Math.round(parsed.data.targetBudget).toLocaleString('en-US')}`,
        cashDownAvailable: parsed.data.cashDownAvailable || cashDownAvailable,
        financingType: parsed.data.financingType,
        timeline: parsed.data.timeline || timeline,
        storeExperience: parsed.data.storeExperience || storeExperience,
      });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? `Network error submitting buyer intake: ${err.message}`
          : 'Network error submitting buyer intake. Please retry.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleReset() {
    setSuccess(null);
    setSubmitError(null);
    setFieldErrors({});
    setFullName('');
    setEmail('');
    setPhone('');
    setTargetMarket(defaultMarket);
    setBudgetRange(mapDefaultBudgetToRange(defaultBudget));
    setCashDownAvailable('$100k–$200k');
    setFinancingType('sba_7a');
    setTimeline('Within 1–3 months');
    setStoreExperience('First laundromat');
    setNotes('');
    setConfidentialityAck(true);
    setWebsite('');
  }

  if (success) {
    return (
      <div
        data-testid="native-buyer-intake-success"
        className={`rounded-xl bg-[#0F1E36] border border-[#2BB5B2]/45 ${
          compact ? 'p-5 sm:p-6' : 'p-6 sm:p-8'
        } text-white space-y-5 shadow-xl ${className}`}
      >
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#E5C989]">
              Confidential Buyer Mandate Logged
            </div>
            <h3 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
              Thank you, {success.fullName}. Nick&rsquo;s desk has your criteria.
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Your buy-box is stored securely on WashBizHub under Grand Stage Exits confidentiality
              and routed to Nick Kremers for off-market and SBA-ready store matching.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-lg bg-[#081121] border border-slate-800 p-4 text-xs">
          <div>
            <dt className="text-slate-400">Reference ID</dt>
            <dd className="font-mono font-bold text-[#E5C989] mt-0.5 break-all">
              {success.inquiryId}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Target Area</dt>
            <dd className="font-semibold text-white mt-0.5">{success.targetMarket}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Budget &amp; Cash Down</dt>
            <dd className="font-semibold text-white mt-0.5 tabular-nums">
              {success.budgetDisplay} · {success.cashDownAvailable}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Financing &amp; Timeline</dt>
            <dd className="font-semibold text-white mt-0.5">
              {NATIVE_BUYER_FINANCING_LABELS[success.financingType]} · {success.timeline}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-slate-400">{BROKER_DISCLOSURE_SHORT}</p>
          <button
            type="button"
            onClick={handleReset}
            className="text-xs font-semibold text-[#E5C989] hover:text-white underline underline-offset-4 cursor-pointer"
          >
            Submit another buy-box inquiry
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      data-testid="native-buyer-intake-form"
      className={`rounded-xl bg-[#0F1E36] border border-[#C8A661]/35 ${
        compact ? 'p-5 sm:p-6' : 'p-6 sm:p-8'
      } text-white space-y-5 shadow-xl ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-[#C8A661]">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Grand Stage Exits · Confidential Buyer Intake</span>
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
            Register Your Laundromat Acquisition Criteria
          </h3>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
            Share your target area, budget, cash down, and financing plan. Qualified buyers receive
            off-market and pre-underwritten SBA-ready deals directly from Nick Kremers&rsquo; desk.
            Required: Name, Email or Phone, and Target Area.
          </p>
        </div>
      </div>

      {/* Hidden anti-bot honeypot field */}
      <div
        aria-hidden="true"
        className="absolute -left-[9999px] top-auto w-px h-px overflow-hidden"
      >
        <label htmlFor="buyer-intake-website-hp">Website</label>
        <input
          id="buyer-intake-website-hp"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      {submitError && (
        <div
          role="alert"
          data-testid="native-buyer-intake-error"
          className="rounded-lg bg-red-950/55 border border-red-500/45 px-3.5 py-3 flex items-start gap-2.5 text-xs text-red-200"
        >
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Full Name */}
        <div className="space-y-1.5">
          <label htmlFor="buyer-full-name" className="block text-xs font-semibold text-slate-200">
            Full Name <span className="text-[#C8A661]">*</span>
          </label>
          <input
            id="buyer-full-name"
            name="fullName"
            type="text"
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            placeholder="Jordan Ellis"
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              clearFieldError('fullName');
            }}
            aria-invalid={Boolean(fieldErrors.fullName)}
            className="w-full min-h-[42px] rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C8A661] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/30 px-3 py-2 text-sm text-white placeholder:text-slate-500"
          />
          {fieldErrors.fullName && (
            <p className="text-[11px] text-red-300">{fieldErrors.fullName}</p>
          )}
        </div>

        {/* Target Market / Area */}
        <div className="space-y-1.5">
          <label htmlFor="buyer-target-market" className="block text-xs font-semibold text-slate-200">
            Target Area (City + State or Metro) <span className="text-[#C8A661]">*</span>
          </label>
          <input
            id="buyer-target-market"
            name="targetMarket"
            type="text"
            required
            minLength={2}
            maxLength={180}
            placeholder="Dallas-Fort Worth, TX or within 40 miles of Phoenix, AZ"
            value={targetMarket}
            onChange={(e) => {
              setTargetMarket(e.target.value);
              clearFieldError('targetMarket');
            }}
            aria-invalid={Boolean(fieldErrors.targetMarket)}
            className="w-full min-h-[42px] rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C8A661] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/30 px-3 py-2 text-sm text-white placeholder:text-slate-500"
          />
          {fieldErrors.targetMarket && (
            <p className="text-[11px] text-red-300">{fieldErrors.targetMarket}</p>
          )}
        </div>

        {/* Email */}
        <div className="space-y-1.5">
          <label htmlFor="buyer-email" className="block text-xs font-semibold text-slate-200">
            Email Address <span className="text-slate-400 font-normal">(Email or Phone required)</span>
          </label>
          <input
            id="buyer-email"
            name="email"
            type="email"
            maxLength={160}
            autoComplete="email"
            placeholder="jordan@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearFieldError('email');
            }}
            aria-invalid={Boolean(fieldErrors.email)}
            className="w-full min-h-[42px] rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C8A661] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/30 px-3 py-2 text-sm text-white placeholder:text-slate-500"
          />
          {fieldErrors.email && <p className="text-[11px] text-red-300">{fieldErrors.email}</p>}
        </div>

        {/* Phone */}
        <div className="space-y-1.5">
          <label htmlFor="buyer-phone" className="block text-xs font-semibold text-slate-200">
            Direct Phone <span className="text-slate-400 font-normal">(Email or Phone required)</span>
          </label>
          <input
            id="buyer-phone"
            name="phone"
            type="tel"
            maxLength={40}
            autoComplete="tel"
            placeholder="(512) 555-0194"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              clearFieldError('phone');
              clearFieldError('email');
            }}
            aria-invalid={Boolean(fieldErrors.phone)}
            className="w-full min-h-[42px] rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C8A661] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/30 px-3 py-2 text-sm text-white placeholder:text-slate-500"
          />
          {fieldErrors.phone && <p className="text-[11px] text-red-300">{fieldErrors.phone}</p>}
        </div>

        {/* Budget Range */}
        <div className="space-y-1.5">
          <label htmlFor="buyer-budget-range" className="block text-xs font-semibold text-slate-200">
            Target Budget Range
          </label>
          <select
            id="buyer-budget-range"
            name="budgetRange"
            value={budgetRange}
            onChange={(e) => {
              setBudgetRange(e.target.value as NativeBuyerBudgetRange);
              clearFieldError('budgetRange');
            }}
            className="w-full min-h-[42px] rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C8A661] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/30 px-3 py-2 text-sm text-white"
          >
            {NATIVE_BUYER_BUDGET_RANGES.map((opt) => (
              <option key={opt} value={opt} className="bg-[#0A1628] text-white">
                {opt}
              </option>
            ))}
          </select>
        </div>

        {/* Cash Down Available */}
        <div className="space-y-1.5">
          <label htmlFor="buyer-cash-down" className="block text-xs font-semibold text-slate-200">
            Cash Down Available
          </label>
          <select
            id="buyer-cash-down"
            name="cashDownAvailable"
            value={cashDownAvailable}
            onChange={(e) => {
              setCashDownAvailable(e.target.value as NativeBuyerCashDownRange);
              clearFieldError('cashDownAvailable');
            }}
            className="w-full min-h-[42px] rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C8A661] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/30 px-3 py-2 text-sm text-white"
          >
            {NATIVE_BUYER_CASH_DOWN_RANGES.map((opt) => (
              <option key={opt} value={opt} className="bg-[#0A1628] text-white">
                {opt}
              </option>
            ))}
          </select>
        </div>

        {/* Financing Type */}
        <div className="space-y-1.5">
          <label
            htmlFor="buyer-financing-type"
            className="block text-xs font-semibold text-slate-200"
          >
            Financing Type
          </label>
          <select
            id="buyer-financing-type"
            name="financingType"
            value={financingType}
            onChange={(e) => {
              setFinancingType(e.target.value as NativeBuyerFinancingType);
              clearFieldError('financingType');
            }}
            aria-invalid={Boolean(fieldErrors.financingType)}
            className="w-full min-h-[42px] rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C8A661] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/30 px-3 py-2 text-sm text-white"
          >
            {NATIVE_BUYER_FINANCING_TYPES.map((typeKey) => (
              <option key={typeKey} value={typeKey} className="bg-[#0A1628] text-white">
                {NATIVE_BUYER_FINANCING_LABELS[typeKey]}
              </option>
            ))}
          </select>
          {fieldErrors.financingType && (
            <p className="text-[11px] text-red-300">{fieldErrors.financingType}</p>
          )}
        </div>

        {/* Timeline */}
        <div className="space-y-1.5">
          <label htmlFor="buyer-timeline" className="block text-xs font-semibold text-slate-200">
            Acquisition Timeline
          </label>
          <select
            id="buyer-timeline"
            name="timeline"
            value={timeline}
            onChange={(e) => {
              setTimeline(e.target.value as NativeBuyerTimeline);
              clearFieldError('timeline');
            }}
            className="w-full min-h-[42px] rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C8A661] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/30 px-3 py-2 text-sm text-white"
          >
            {NATIVE_BUYER_TIMELINES.map((opt) => (
              <option key={opt} value={opt} className="bg-[#0A1628] text-white">
                {opt}
              </option>
            ))}
          </select>
        </div>

        {/* First Store vs Additional Store */}
        <div className="space-y-1.5 md:col-span-2">
          <label htmlFor="buyer-store-experience" className="block text-xs font-semibold text-slate-200">
            First Store vs. Additional Store
          </label>
          <select
            id="buyer-store-experience"
            name="storeExperience"
            value={storeExperience}
            onChange={(e) => {
              setStoreExperience(e.target.value as NativeBuyerExperience);
              clearFieldError('storeExperience');
            }}
            className="w-full min-h-[42px] rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C8A661] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/30 px-3 py-2 text-sm text-white"
          >
            {NATIVE_BUYER_EXPERIENCE_OPTIONS.map((opt) => (
              <option key={opt} value={opt} className="bg-[#0A1628] text-white">
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Notes */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="buyer-notes" className="block text-xs font-semibold text-slate-200">
            Acquisition Notes, Store Size, or Must-Haves (Optional)
          </label>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {notes.length}/2000
          </span>
        </div>
        <textarea
          id="buyer-notes"
          name="notes"
          rows={compact ? 3 : 4}
          maxLength={2000}
          placeholder="Minimum lease runway, preferred equipment age, semi-absentee vs. WDF expansion, real estate preference..."
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            clearFieldError('notes');
          }}
          aria-invalid={Boolean(fieldErrors.notes)}
          className="w-full rounded-lg bg-[#081121] border border-slate-700 focus:border-[#C8A661] focus:outline-none focus:ring-2 focus:ring-[#C8A661]/30 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 resize-y"
        />
        {fieldErrors.notes && <p className="text-[11px] text-red-300">{fieldErrors.notes}</p>}
      </div>

      {/* Confidentiality Acknowledgement */}
      <div className="space-y-1.5">
        <label className="flex items-start gap-2.5 rounded-lg bg-[#081121] border border-slate-800 p-3 cursor-pointer">
          <input
            id="buyer-confidentiality-ack"
            name="confidentialityAck"
            type="checkbox"
            checked={confidentialityAck}
            onChange={(e) => {
              setConfidentialityAck(e.target.checked);
              clearFieldError('confidentialityAck');
            }}
            aria-invalid={Boolean(fieldErrors.confidentialityAck)}
            className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-[#0A1628] text-[#C8A661] focus:ring-[#C8A661]"
          />
          <span className="text-xs text-slate-300 leading-relaxed">
            I acknowledge that all buyer inquiries and off-market store teasers are handled under{' '}
            <strong className="text-white">Grand Stage Exits</strong> confidentiality protocols and
            will not be shared with third parties without executed NDA clearance.
          </span>
        </label>
        {fieldErrors.confidentialityAck && (
          <p className="text-[11px] text-red-300">{fieldErrors.confidentialityAck}</p>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-[#2BB5B2] shrink-0" aria-hidden="true" />
          <span>{BROKER_DISCLOSURE_SHORT}</span>
        </div>

        <button
          type="submit"
          disabled={submitting}
          data-testid="native-buyer-intake-submit"
          className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#D6B573] disabled:opacity-60 disabled:cursor-not-allowed text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Submitting confidential intake...</span>
            </>
          ) : (
            <>
              <span>Submit Confidential Buyer Intake</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </>
          )}
        </button>
      </div>
    </form>
  );
}
