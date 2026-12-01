import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Mail,
  Phone,
  Save,
  UserPlus,
  X,
} from 'lucide-react';
import {
  BUYER_CRM_STAGES,
  BUYER_EXPERIENCE_LEVELS,
  BUYER_FINANCING_TYPES,
  BUYER_LEAD_SOURCES,
  BUYER_TIMELINES,
  createBuyerLeadInputSchema,
  type BuyerCrmStage,
  type BuyerExperienceLevel,
  type BuyerFinancingType,
  type BuyerLead,
  type BuyerLeadTimeline,
  type CreateBuyerLeadInput,
} from '../../../shared/schemas/buyerLead';

export interface BuyerFormDrawerProps {
  open: boolean;
  mode: 'create' | 'edit';
  buyer: BuyerLead | null;
  saving: boolean;
  serverError: string | null;
  onClose: () => void;
  onSubmit: (payload: CreateBuyerLeadInput) => Promise<void>;
}

interface FormState {
  fullName: string;
  email: string;
  phone: string;
  targetStatesText: string;
  minBudget: string;
  maxBudget: string;
  liquidCapital: string;
  financingType: BuyerFinancingType;
  preApproved: boolean;
  experienceLevel: BuyerExperienceLevel;
  timeline: BuyerLeadTimeline;
  stage: BuyerCrmStage;
  source: string;
  criteriaNotes: string;
  brokerNotes: string;
}

function buildInitialState(buyer: BuyerLead | null): FormState {
  if (!buyer) {
    return {
      fullName: '',
      email: '',
      phone: '',
      targetStatesText: '',
      minBudget: '',
      maxBudget: '',
      liquidCapital: '',
      financingType: 'SBA 7(a)',
      preApproved: false,
      experienceLevel: 'First-Time Buyer',
      timeline: '1-3 Months',
      stage: 'New',
      source: 'Manual Entry',
      criteriaNotes: '',
      brokerNotes: '',
    };
  }
  return {
    fullName: buyer.fullName,
    email: buyer.email,
    phone: buyer.phone,
    targetStatesText: buyer.targetStates.join(', '),
    minBudget: buyer.minBudget !== null ? String(buyer.minBudget) : '',
    maxBudget: buyer.maxBudget !== null ? String(buyer.maxBudget) : '',
    liquidCapital: buyer.liquidCapital !== null ? String(buyer.liquidCapital) : '',
    financingType: buyer.financingType,
    preApproved: buyer.preApproved,
    experienceLevel: buyer.experienceLevel,
    timeline: buyer.timeline,
    stage: buyer.stage,
    source: buyer.source || 'Website Intake',
    criteriaNotes: buyer.criteriaNotes,
    brokerNotes: buyer.brokerNotes,
  };
}

function sanitizeTelHref(phone: string): string {
  const digits = phone.replace(/[^0-9+]/g, '');
  return digits ? `tel:${digits}` : '';
}

export default function BuyerFormDrawer({
  open,
  mode,
  buyer,
  saving,
  serverError,
  onClose,
  onSubmit,
}: BuyerFormDrawerProps) {
  const [form, setForm] = useState<FormState>(() => buildInitialState(buyer));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(buildInitialState(mode === 'edit' ? buyer : null));
      setFieldErrors({});
      setCopiedEmail(false);
    }
  }, [open, mode, buyer]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleCopyEmail = async () => {
    const email = form.email.trim();
    if (!email) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(email);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = email;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(ta);
        setCopiedEmail(copied);
        if (copied) {
          window.setTimeout(() => setCopiedEmail(false), 1800);
        }
      } catch {
        setCopiedEmail(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});

    const parsed = createBuyerLeadInputSchema.safeParse({
      fullName: form.fullName,
      email: form.email,
      phone: form.phone,
      targetStates: form.targetStatesText,
      minBudget: form.minBudget.trim() === '' ? null : form.minBudget,
      maxBudget: form.maxBudget.trim() === '' ? null : form.maxBudget,
      liquidCapital: form.liquidCapital.trim() === '' ? null : form.liquidCapital,
      financingType: form.financingType,
      preApproved: form.preApproved,
      experienceLevel: form.experienceLevel,
      timeline: form.timeline,
      stage: form.stage,
      source: form.source.trim() || 'Manual Entry',
      criteriaNotes: form.criteriaNotes,
      brokerNotes: form.brokerNotes,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    await onSubmit(parsed.data);
  };

  const trimmedEmail = form.email.trim();
  const telHref = sanitizeTelHref(form.phone);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="buyer-drawer-title"
      data-testid="buyer-form-drawer"
    >
      {/* Backdrop click target */}
      <div
        className="flex-1"
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />

      <div className="w-full max-w-xl bg-[#0B1220] border-l border-slate-800 text-slate-100 h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-[#0F172A] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#C8A661]">
              {mode === 'create' ? (
                <UserPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{mode === 'create' ? 'New Prospective Buyer' : 'Buyer Profile & Notes'}</span>
            </div>
            <h2
              id="buyer-drawer-title"
              className="mt-1 text-lg font-bold text-white truncate"
            >
              {mode === 'create' ? 'Add Buyer to Brokerage CRM' : form.fullName || 'Edit Buyer'}
            </h2>
            {mode === 'edit' && buyer && (
              <p className="text-xs text-slate-400 font-mono mt-0.5 truncate">
                ID: {buyer.id} · Updated {new Date(buyer.updatedAt).toLocaleDateString()}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close buyer drawer"
            className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Quick 1-click contact bar */}
        {(trimmedEmail || telHref) && (
          <div className="px-5 py-2.5 border-b border-slate-800/80 bg-[#0D1627] flex flex-wrap items-center gap-2">
            {trimmedEmail && (
              <a
                href={`mailto:${encodeURIComponent(trimmedEmail)}?subject=${encodeURIComponent(
                  'WashBizHub Off-Market Laundromat Opportunities'
                )}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Email Buyer</span>
              </a>
            )}
            {telHref && (
              <a
                href={telHref}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition-colors"
              >
                <Phone className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Call {form.phone}</span>
              </a>
            )}
            {trimmedEmail && (
              <button
                type="button"
                onClick={handleCopyEmail}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors"
              >
                {copiedEmail ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span className="text-emerald-300">Email Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    <span>Copy Email</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {/* Scrollable Form Body */}
        <form
          id="buyer-crm-drawer-form"
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 overflow-y-auto px-5 py-5 space-y-5"
        >
          {(serverError || fieldErrors.form) && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-md border border-red-500/40 bg-red-950/50 text-xs text-red-200"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{serverError || fieldErrors.form}</span>
            </div>
          )}

          {/* Contact & Attribution */}
          <fieldset className="space-y-3.5">
            <legend className="text-xs font-semibold uppercase tracking-wider text-slate-400 pb-1 border-b border-slate-800 w-full">
              Contact & Lead Source
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="buyer-fullName"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Full Name <span className="text-[#C8A661]">*</span>
                </label>
                <input
                  id="buyer-fullName"
                  type="text"
                  value={form.fullName}
                  onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                  placeholder="Jordan Mercer"
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                {fieldErrors.fullName && (
                  <p className="mt-1 text-xs text-red-400">{fieldErrors.fullName}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="buyer-email"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Email Address <span className="text-[#C8A661]">*</span>
                </label>
                <input
                  id="buyer-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="buyer@example.com"
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                {fieldErrors.email && (
                  <p className="mt-1 text-xs text-red-400">{fieldErrors.email}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="buyer-phone"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Phone Number
                </label>
                <input
                  id="buyer-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="(214) 555-0199"
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                {fieldErrors.phone && (
                  <p className="mt-1 text-xs text-red-400">{fieldErrors.phone}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="buyer-source"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Lead Source
                </label>
                <select
                  id="buyer-source"
                  value={
                    (BUYER_LEAD_SOURCES as readonly string[]).includes(form.source)
                      ? form.source
                      : 'Other'
                  }
                  onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                >
                  {BUYER_LEAD_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </fieldset>

          {/* Financial Capacity & Underwriting Readiness */}
          <fieldset className="space-y-3.5">
            <legend className="text-xs font-semibold uppercase tracking-wider text-slate-400 pb-1 border-b border-slate-800 w-full">
              Financial Capacity & Qualification
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="buyer-minBudget"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Min Budget ($)
                </label>
                <input
                  id="buyer-minBudget"
                  type="number"
                  min={0}
                  step={5000}
                  value={form.minBudget}
                  onChange={(e) => setForm((f) => ({ ...f, minBudget: e.target.value }))}
                  placeholder="250000"
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                {fieldErrors.minBudget && (
                  <p className="mt-1 text-xs text-red-400">{fieldErrors.minBudget}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="buyer-maxBudget"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Max Budget ($)
                </label>
                <input
                  id="buyer-maxBudget"
                  type="number"
                  min={0}
                  step={5000}
                  value={form.maxBudget}
                  onChange={(e) => setForm((f) => ({ ...f, maxBudget: e.target.value }))}
                  placeholder="750000"
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                {fieldErrors.maxBudget && (
                  <p className="mt-1 text-xs text-red-400">{fieldErrors.maxBudget}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="buyer-liquidCapital"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Liquid Capital ($)
                </label>
                <input
                  id="buyer-liquidCapital"
                  type="number"
                  min={0}
                  step={5000}
                  value={form.liquidCapital}
                  onChange={(e) => setForm((f) => ({ ...f, liquidCapital: e.target.value }))}
                  placeholder="150000"
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
                {fieldErrors.liquidCapital && (
                  <p className="mt-1 text-xs text-red-400">{fieldErrors.liquidCapital}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="buyer-financingType"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Financing Type
                </label>
                <select
                  id="buyer-financingType"
                  value={form.financingType}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      financingType: e.target.value as BuyerFinancingType,
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                >
                  {BUYER_FINANCING_TYPES.map((ft) => (
                    <option key={ft} value={ft}>
                      {ft}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="buyer-experienceLevel"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Experience Level
                </label>
                <select
                  id="buyer-experienceLevel"
                  value={form.experienceLevel}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      experienceLevel: e.target.value as BuyerExperienceLevel,
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                >
                  {BUYER_EXPERIENCE_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="buyer-timeline"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Acquisition Timeline
                </label>
                <select
                  id="buyer-timeline"
                  value={form.timeline}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      timeline: e.target.value as BuyerLeadTimeline,
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                >
                  {BUYER_TIMELINES.map((tl) => (
                    <option key={tl} value={tl}>
                      {tl}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="buyer-stage"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Pipeline Stage
                </label>
                <select
                  id="buyer-stage"
                  value={form.stage}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, stage: e.target.value as BuyerCrmStage }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                >
                  {BUYER_CRM_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2.5 p-3 rounded-md border border-slate-800 bg-slate-900/70 cursor-pointer hover:border-slate-700">
              <input
                type="checkbox"
                checked={form.preApproved}
                onChange={(e) => setForm((f) => ({ ...f, preApproved: e.target.checked }))}
                className="w-4 h-4 rounded border-slate-600 accent-[#C8A661]"
              />
              <div>
                <div className="text-sm font-medium text-white">
                  Lender Pre-Approved / Proof of Funds Verified
                </div>
                <div className="text-xs text-slate-400">
                  Marks buyer as pre-approved for priority off-market deal flow & seller matching.
                </div>
              </div>
            </label>
          </fieldset>

          {/* Target Geography & Deal Criteria */}
          <fieldset className="space-y-3.5">
            <legend className="text-xs font-semibold uppercase tracking-wider text-slate-400 pb-1 border-b border-slate-800 w-full">
              Target Markets & Notes
            </legend>

            <div>
              <label
                htmlFor="buyer-targetStates"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Target Cities / States / Regions (comma-separated)
              </label>
              <input
                id="buyer-targetStates"
                type="text"
                value={form.targetStatesText}
                onChange={(e) => setForm((f) => ({ ...f, targetStatesText: e.target.value }))}
                placeholder="Dallas TX, Fort Worth TX, OK"
                className="w-full min-h-[40px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
              {fieldErrors.targetStates && (
                <p className="mt-1 text-xs text-red-400">{fieldErrors.targetStates}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="buyer-criteriaNotes"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Deal Criteria Notes (store size, WDF, card vs coin, real estate)
              </label>
              <textarea
                id="buyer-criteriaNotes"
                rows={3}
                value={form.criteriaNotes}
                onChange={(e) => setForm((f) => ({ ...f, criteriaNotes: e.target.value }))}
                placeholder="Seeking 2,500+ sq ft high-spin store with WDF upside and 10+ year lease..."
                className="w-full px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
              {fieldErrors.criteriaNotes && (
                <p className="mt-1 text-xs text-red-400">{fieldErrors.criteriaNotes}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="buyer-brokerNotes"
                className="block text-xs font-medium text-[#C8A661] mb-1"
              >
                Private Broker Notes (Internal Only — Nick)
              </label>
              <textarea
                id="buyer-brokerNotes"
                rows={3}
                value={form.brokerNotes}
                onChange={(e) => setForm((f) => ({ ...f, brokerNotes: e.target.value }))}
                placeholder="Call recap, POF letter status, SBA lender intro, matched listings..."
                className="w-full px-3 py-2 rounded-md bg-slate-900/90 border border-[#C8A661]/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
              {fieldErrors.brokerNotes && (
                <p className="mt-1 text-xs text-red-400">{fieldErrors.brokerNotes}</p>
              )}
            </div>
          </fieldset>
        </form>

        {/* Drawer Footer */}
        <div className="px-5 py-4 border-t border-slate-800 bg-[#0F172A] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[40px] px-4 py-2 rounded-md border border-slate-700 bg-slate-900 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="buyer-crm-drawer-form"
            disabled={saving}
            data-testid="buyer-drawer-submit"
            className="min-h-[40px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#D5B574] text-[#0A1628] text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 transition-colors"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>
              {saving
                ? 'Saving...'
                : mode === 'create'
                  ? 'Add Buyer'
                  : 'Save Changes'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
