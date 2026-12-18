import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FileText,
  Landmark,
  Loader2,
  Wrench,
  X,
} from 'lucide-react';
import { brokerDealReviewSchema } from '../../shared/schemas/brokerDealReview';
import { buildFundingDeepLink } from '../utils/fundingPrefill';
import { GRAND_STAGE_COMPLIANCE_NOTICE } from '../config/brand-constants';

export interface ContextualDealActionBarProps {
  address: string;
  cleanbiGrade?: string | null;
  cleanbiScore?: number | null;
  askingPrice?: number | null;
  estimatedRetoolCapex?: number | null;
  userEmail?: string | null;
  onNavigate: (path: string) => void;
}

function fmtUsd(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 'TBD';
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

export default function ContextualDealActionBar({
  address,
  cleanbiGrade,
  cleanbiScore,
  askingPrice,
  estimatedRetoolCapex,
  userEmail,
  onNavigate,
}: ContextualDealActionBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(userEmail ?? '');
  const [phone, setPhone] = useState('');
  const [priceInput, setPriceInput] = useState(
    typeof askingPrice === 'number' && Number.isFinite(askingPrice) && askingPrice > 0
      ? String(Math.round(askingPrice))
      : ''
  );
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedLeadId, setSubmittedLeadId] = useState<string | null>(null);

  useEffect(() => {
    if (userEmail) {
      setEmail((prev) => (prev ? prev : userEmail));
    }
  }, [userEmail]);

  useEffect(() => {
    if (typeof askingPrice === 'number' && Number.isFinite(askingPrice) && askingPrice > 0) {
      setPriceInput(String(Math.round(askingPrice)));
    }
  }, [askingPrice]);

  useEffect(() => {
    if (!drawerOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setDrawerOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const safeAddress = address.trim();
  if (!safeAddress) return null;

  const sbaAmount =
    typeof askingPrice === 'number' && Number.isFinite(askingPrice) && askingPrice >= 5_000
      ? Math.round(askingPrice)
      : null;

  const retoolAmount =
    typeof estimatedRetoolCapex === 'number' &&
    Number.isFinite(estimatedRetoolCapex) &&
    estimatedRetoolCapex >= 5_000
      ? Math.round(estimatedRetoolCapex)
      : 150_000;

  const acquisitionFundingUrl = buildFundingDeepLink({
    address: safeAddress,
    price: sbaAmount,
    type: 'acquisition',
  });

  const equipmentFundingUrl = buildFundingDeepLink({
    address: safeAddress,
    price: retoolAmount,
    type: 'equipment',
  });

  async function handleSubmitReview(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const parsedPrice = Number(String(priceInput).replace(/[^0-9.]/g, '')) || 0;
    const candidate = {
      name,
      email,
      phone,
      askingPrice: Math.max(0, Math.round(parsedPrice)),
      address: safeAddress,
      cleanbiGrade: cleanbiGrade || '',
      cleanbiScore:
        typeof cleanbiScore === 'number' && Number.isFinite(cleanbiScore)
          ? Math.max(0, Math.min(100, Math.round(cleanbiScore)))
          : 0,
      notes,
      source: 'deal_analyzer_review' as const,
    };

    const validated = brokerDealReviewSchema.safeParse(candidate);
    if (!validated.success) {
      setSubmitError(validated.error.issues[0]?.message || 'Please check all required fields.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/broker/deal-review-lead', {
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
        setSubmitError(
          data.error ||
            'Could not submit your deal review request. Please retry or email nick@washbizhub.com.'
        );
        return;
      }
      setSubmittedLeadId(data.leadId || 'submitted');
      setNotes('');
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Network error submitting deal review request. Please retry.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-label="Contextual Next Move Deal Actions"
      data-testid="contextual-deal-action-bar"
      className="rounded-xl bg-[#0A1628] border border-[#C8A661]/40 p-4 sm:p-5 text-white space-y-4 shadow-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
        <div className="min-w-0">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
            Next Move · Pre-Populated From Active Deal
          </div>
          <div className="text-xs sm:text-sm font-bold text-white truncate mt-0.5">
            {safeAddress}
            {cleanbiGrade ? (
              <span className="ml-2 text-[#2BB5B2] font-mono">
                CLEANBI™ {cleanbiGrade}
                {typeof cleanbiScore === 'number' && cleanbiScore > 0
                  ? ` (${Math.round(cleanbiScore)}/100)`
                  : ''}
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-300 shrink-0">
          <span>Ask: {fmtUsd(sbaAmount)}</span>
          <span aria-hidden="true" className="text-slate-600">
            |
          </span>
          <span>Est. Retool: {fmtUsd(retoolAmount)}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* Card 1: SBA 7(a) or Acquisition Financing */}
        <article className="rounded-lg bg-white text-[#0A1628] border border-slate-200 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase text-[#1D3461]">
              <Landmark className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              <span>Acquisition Capital</span>
            </div>
            <h3 className="text-sm font-extrabold text-[#0A1628] leading-snug">
              Need SBA 7(a) or Acquisition Financing?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Pre-fill our commercial funding intake with this address and target acquisition stack ({fmtUsd(sbaAmount)}).
            </p>
          </div>
          <button
            type="button"
            data-testid="next-move-sba-btn"
            onClick={() => onNavigate(acquisitionFundingUrl)}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <span>Pre-Fill SBA Funding Intake</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
          </button>
        </article>

        {/* Card 2: Dexter / Continental Retool */}
        <article className="rounded-lg bg-white text-[#0A1628] border border-slate-200 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase text-[#1D3461]">
              <Wrench className="w-3.5 h-3.5 text-[#2BB5B2] shrink-0" aria-hidden="true" />
              <span>Equipment &amp; Retool</span>
            </div>
            <h3 className="text-sm font-extrabold text-[#0A1628] leading-snug">
              Planning a Dexter / Continental Retool?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Jump to nationwide distributor quotes and manufacturer equipment financing pre-filled for {fmtUsd(retoolAmount)}.
            </p>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              data-testid="next-move-retool-btn"
              onClick={() => onNavigate('/equipment')}
              className="w-full min-h-[42px] px-3.5 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>Launch Equipment Retool Builder</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate(equipmentFundingUrl)}
              className="w-full text-center text-[11px] font-semibold text-slate-600 hover:text-[#0A1628] underline underline-offset-4 cursor-pointer"
            >
              Pre-fill equipment financing intake →
            </button>
          </div>
        </article>

        {/* Card 3: Second Set of Eyes Before LOI */}
        <article className="rounded-lg bg-[#132542] text-white border border-[#C8A661]/60 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase text-[#E5C989]">
              <Eye className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              <span>Broker Desk Review</span>
            </div>
            <h3 className="text-sm font-extrabold text-white leading-snug">
              Want a Second Set of Eyes Before Submitting an LOI?
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Send this address, grade, and asking price straight to Nick Kremers for a confidential pre-LOI sanity check.
            </p>
          </div>
          <button
            type="button"
            data-testid="next-move-broker-review-btn"
            onClick={() => {
              setSubmitError(null);
              setSubmittedLeadId(null);
              setDrawerOpen(true);
            }}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>Request Broker Deal Review</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </article>
      </div>

      {/* Tighter Paid Conversion Strip: Acquisition Memo / Operator Pro / Excel Workbooks */}
      <div
        data-testid="next-move-upgrade-strip"
        className="rounded-lg bg-[#0F1E36] border border-[#2BB5B2]/35 px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="text-[11px] font-mono uppercase tracking-wider font-bold text-[#2BB5B2]">
            First-Time Buyer Fast Track · Lender-Ready Deliverables
          </div>
          <p className="text-xs text-slate-200 leading-relaxed">
            Turn this free underwriting run into a{' '}
            <strong className="text-white">100-pt Acquisition Memo ($129)</strong>, unlock unlimited
            grades with <strong className="text-[#E5C989]">Operator Pro</strong>, or grab editable
            SBA Excel models.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="next-move-upgrade-memo-btn"
            onClick={() => onNavigate('/pricing#acquisition-memo')}
            className="min-h-[42px] px-3.5 py-2 rounded-md bg-[#2BB5B2] hover:bg-[#239c99] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Unlock $129 Acquisition Memo</span>
          </button>
          <button
            type="button"
            data-testid="next-move-workbooks-btn"
            onClick={() => onNavigate('/templates')}
            className="min-h-[42px] px-3.5 py-2 rounded-md border border-slate-600 bg-[#0A1628] hover:border-[#C8A661] text-slate-100 hover:text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
            <span>Excel Workbooks ($39–$99)</span>
          </button>
        </div>
      </div>

      {/* Inline "Request Broker Deal Review" Slide-Over Drawer */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="broker-deal-review-drawer-title"
          data-testid="broker-deal-review-drawer"
          className="fixed inset-0 z-50 flex justify-end"
        >
          <div
            className="fixed inset-0 bg-[#040914]/80 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />

          <div className="relative z-10 w-full max-w-md h-full bg-[#0A1628] text-white border-l border-slate-700 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                  Confidential Pre-LOI Review
                </div>
                <h2
                  id="broker-deal-review-drawer-title"
                  className="text-lg font-extrabold text-white"
                >
                  Request Broker Deal Review
                </h2>
                <p className="text-xs text-slate-300 truncate">{safeAddress}</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close broker deal review drawer"
                className="min-h-[38px] min-w-[38px] rounded-md border border-slate-700 bg-[#0F172A] text-slate-300 hover:text-white flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {submittedLeadId ? (
                <div
                  data-testid="broker-deal-review-success"
                  className="rounded-lg bg-emerald-950/50 border border-emerald-500/45 p-5 space-y-4 text-center"
                >
                  <CheckCircle2
                    className="w-10 h-10 text-emerald-400 mx-auto"
                    aria-hidden="true"
                  />
                  <div className="space-y-1.5">
                    <h3 className="text-base font-extrabold text-white">
                      Deal Review Request Received
                    </h3>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      Your underwriting snapshot for <strong className="text-white">{safeAddress}</strong> has been logged to our broker desk and emailed to{' '}
                      <strong className="text-[#E5C989]">nick@washbizhub.com</strong>.
                    </p>
                    <p className="text-[11px] font-mono text-emerald-300">
                      Reference: {submittedLeadId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="min-h-[42px] px-5 py-2 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold"
                  >
                    Return to Deal Analysis
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => void handleSubmitReview(e)}
                  className="space-y-4"
                  noValidate
                >
                  <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-3 text-xs space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                      Attached Deal Context
                    </div>
                    <div className="font-semibold text-white">{safeAddress}</div>
                    <div className="text-[11px] font-mono text-[#2BB5B2]">
                      CLEANBI™ {cleanbiGrade || 'Graded'}
                      {typeof cleanbiScore === 'number' && cleanbiScore > 0
                        ? ` (${Math.round(cleanbiScore)}/100)`
                        : ''}
                    </div>
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      data-testid="broker-deal-review-error"
                      className="rounded-lg bg-red-950/60 border border-red-500/45 p-3 text-xs text-red-200 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-300">Full Name *</span>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Jordan Mercer"
                      className="w-full min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-300">Email *</span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="buyer@domain.com"
                      className="w-full min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-300">Phone *</span>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(555) 234-5678"
                      className="w-full min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-300">Asking Price ($) *</span>
                    <input
                      type="number"
                      min={0}
                      max={50000000}
                      step={5000}
                      required
                      value={priceInput}
                      onChange={(e) => setPriceInput(e.target.value)}
                      placeholder="385000"
                      className="w-full min-h-[42px] px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm font-mono tabular-nums text-white placeholder:text-slate-500"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-300">
                      Optional Notes (Lease terms, seller claims, LOI timeline)
                    </span>
                    <textarea
                      rows={4}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Share lease years remaining, equipment age, or any seller P&L red flags you want reviewed before submitting your LOI..."
                      className="w-full p-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                  </label>

                  <button
                    type="submit"
                    data-testid="broker-deal-review-submit"
                    disabled={submitting}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    <span>
                      {submitting ? 'Sending to Broker Desk...' : 'Send for Pre-LOI Broker Review'}
                    </span>
                  </button>

                  <p className="rounded-lg border border-slate-700/80 bg-[#0F172A] px-3 py-2.5 text-[11px] leading-relaxed text-slate-300">
                    {GRAND_STAGE_COMPLIANCE_NOTICE}
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
