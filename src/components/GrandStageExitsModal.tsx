import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  BUYER_BUDGET_TIERS,
  BUYER_LIQUID_CASH_TIERS,
  BUYER_TIMELINE_PILLS,
  extractStatesFromLocation,
  isHotBuyer,
  type BuyerTimeline,
  type EmailDeliveryStatus,
  type ServiceInterest,
  type StoreArchetype,
} from '../engines/broker-underwriting';
import { db, WORKSPACE_SCOPE } from '../lib/firebase';
import { persistEmailLog, type EmailLogInput } from '../lib/funnel-and-email';
import { GRAND_STAGE_COMPLIANCE_NOTICE } from '../config/brand-constants';

export interface GrandStageExitsModalProps {
  open: boolean;
  onClose: () => void;
  defaultLocation?: string;
  cleanbiGrade?: string;
  failedDealContext?: {
    propertyLabel?: string;
    askingPrice?: number;
    riskScore?: number;
    flaggedCount?: number;
    recommendedCapexDeduction?: number;
    topRedFlags?: string[];
  };
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.trim());
}

function isValidPhone(val: string): boolean {
  const digits = val.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export default function GrandStageExitsModal({
  open,
  onClose,
  defaultLocation = '',
  cleanbiGrade = '',
  failedDealContext,
}: GrandStageExitsModalProps) {
  const [targetLocation, setTargetLocation] = useState(defaultLocation);
  const [budgetTierId, setBudgetTierId] = useState<string>('250k_500k');
  const [liquidCashTierId, setLiquidCashTierId] = useState<string>('100k_250k');
  const [timeline, setTimeline] = useState<BuyerTimeline>('1_3_months');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{
    buyerId: string;
    targetLocation: string;
    budgetLabel: string;
    timelineLabel: string;
    emailDeliveryStatus: EmailDeliveryStatus;
  } | null>(null);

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

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedLocation = targetLocation.trim();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();

    if (trimmedLocation.length < 2) {
      setError('Enter your target state or metro (e.g., Texas, Dallas TX, or Southeast US).');
      return;
    }
    if (trimmedName.length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!isValidPhone(trimmedPhone)) {
      setError('Enter a valid 10-digit phone number.');
      return;
    }

    setSubmitting(true);
    try {
      const buyerId = `gse-walkaway-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const targetStates = extractStatesFromLocation(trimmedLocation);
      const hotBuyer = isHotBuyer({
        liquidCapital: selectedLiquid.liquidCapital,
        timeline,
      });

      const failedDealNotesParts: string[] = [
        'Source: Grand Stage Exits Off-Market Buyer Match (Due Diligence Walk-Away)',
      ];
      if (failedDealContext?.propertyLabel) {
        failedDealNotesParts.push(`Walked away from / auditing: ${failedDealContext.propertyLabel}`);
      }
      if (typeof failedDealContext?.riskScore === 'number' && failedDealContext.flaggedCount) {
        failedDealNotesParts.push(
          `Audit Risk Score: ${failedDealContext.riskScore}/100 (${failedDealContext.flaggedCount} red flags, $${(
            failedDealContext.recommendedCapexDeduction ?? 0
          ).toLocaleString()} est. CapEx deduction)`
        );
      }
      if (failedDealContext?.topRedFlags && failedDealContext.topRedFlags.length > 0) {
        failedDealNotesParts.push(`Top Flags: ${failedDealContext.topRedFlags.slice(0, 4).join('; ')}`);
      }
      if (notes.trim()) {
        failedDealNotesParts.push(`Buyer Criteria Notes: ${notes.trim()}`);
      }

      const combinedNotes = failedDealNotesParts.join(' | ').slice(0, 2000);
      const contactLine = `${trimmedEmail} · ${trimmedPhone}`.slice(0, 200);
      const serviceInterests: ServiceInterest[] = ['financing', 'consulting'];
      const defaultArchetypes: StoreArchetype[] = ['modernized_high_spin', 'zombie_mat'];

      const dispatchPayload = {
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
        cleanbiGrade: cleanbiGrade.trim().slice(0, 32),
        propertyAddress: (failedDealContext?.propertyLabel || trimmedLocation).slice(0, 240),
        source: 'grand_stage_exits_due_diligence',
        notes: combinedNotes,
      };

      let emailDeliveryStatus: EmailDeliveryStatus = 'failed';
      let emailDeliveryError = '';

      try {
        const resp = await fetch('/api/email/buyer-intake', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(dispatchPayload),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          adminDelivered?: boolean;
          dispatched?: boolean;
          error?: string;
          errorMessage?: string;
          logs?: EmailLogInput[];
        };
        if (Array.isArray(data.logs) && data.logs.length > 0) {
          await Promise.all(data.logs.map((logItem) => persistEmailLog(logItem)));
        }
        if (resp.ok && (data.adminDelivered || data.dispatched)) {
          emailDeliveryStatus = 'sent';
        } else {
          emailDeliveryError = data.errorMessage || data.error || `HTTP ${resp.status}`;
        }
      } catch (dispatchErr) {
        emailDeliveryError =
          dispatchErr instanceof Error ? dispatchErr.message : 'Email dispatch failed';
      }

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
        source: 'grand_stage_exits_due_diligence',
        emailDeliveryStatus,
        emailDeliveryError,
        notes: dispatchPayload.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSubmitted({
        buyerId,
        targetLocation: dispatchPayload.targetLocation,
        budgetLabel: dispatchPayload.budgetLabel,
        timelineLabel: selectedTimelineLabel,
        emailDeliveryStatus,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not submit buyer match criteria: ${err.message}`
          : 'Could not submit buyer match criteria. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/75 p-4 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gse-modal-title"
    >
      <div className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#0A1628] px-6 py-5 text-white">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C8A661]">
              Grand Stage Exits · Off-Market Buyer Match
            </p>
            <h2 id="gse-modal-title" className="mt-1 text-xl font-extrabold tracking-tight text-white">
              Walking Away From a Bad Deal?
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Share your target state, acquisition budget, and timeline. We match qualified buyers with vetted, off-market laundromats that pass lease and utility scrutiny.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {submitted ? (
            <div className="space-y-4 py-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-[#0A1628]">
                  {submitted.emailDeliveryStatus === 'failed'
                    ? 'Buyer Profile Saved — Alert Email Needs a Follow-Up'
                    : 'Off-Market Buyer Profile Logged'}
                </h3>
                {submitted.emailDeliveryStatus === 'failed' ? (
                  <p className="mt-1 text-sm text-slate-600">
                    Your criteria for{' '}
                    <span className="font-semibold text-[#0A1628]">{submitted.targetLocation}</span> ({submitted.budgetLabel} · {submitted.timelineLabel}) were saved, but the alert email to our desk hiccuped and may not have arrived. Please call the Grand Stage Exits Desk at{' '}
                    <a href="tel:+1-833-473-9487;ext=1008" className="font-semibold text-[#0A1628] underline">(833) 473-9487 ext. 1008</a>{' '}
                    and mention Reference ID <span className="font-mono font-semibold text-[#0A1628]">{submitted.buyerId}</span> so we pick it up right away.
                  </p>
                ) : (
                <p className="mt-1 text-sm text-slate-600">
                  Our Grand Stage Exits advisory desk received your criteria for{' '}
                  <span className="font-semibold text-[#0A1628]">{submitted.targetLocation}</span> ({submitted.budgetLabel} · {submitted.timelineLabel}).
                </p>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-left text-xs text-slate-600">
                <p className="font-bold text-[#0A1628]">What happens next:</p>
                <ul className="mt-1.5 space-y-1">
                  <li>· We match your target state and liquidity against private off-market seller mandates.</li>
                  <li>· You receive CLEANBI™ pre-screened opportunities with verified lease terms before public listing.</li>
                  <li>· Reference ID: <span className="font-mono text-[#0A1628]">{submitted.buyerId}</span></li>
                  {submitted.emailDeliveryStatus === 'failed' && (
                    <li>· Alert email failed — your profile is saved in our system; calling (833) 473-9487 ext. 1008 with your Reference ID is the fastest way to reach the desk.</li>
                  )}
                </ul>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0A1628] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#1B365D]"
              >
                Return to Due-Diligence Auditor
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {failedDealContext && (failedDealContext.flaggedCount ?? 0) > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      Current audit summary attached ({failedDealContext.flaggedCount} red flags · Risk Score {failedDealContext.riskScore}/100)
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-amber-900/80">
                    Walking away from an unbankable lease or inflated P&amp;L is the smartest capital decision you can make.
                  </p>
                </div>
              )}

              <div>
                <label htmlFor="gse-buyer-target-location" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Target State / Metro Market *
                </label>
                <div className="relative mt-1.5">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="gse-buyer-target-location"
                    type="text"
                    value={targetLocation}
                    onChange={(e) => setTargetLocation(e.target.value)}
                    placeholder="e.g. Dallas-Fort Worth, TX or Florida Gulf Coast"
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-[#0A1628] outline-none transition focus:border-[#0A1628] focus:ring-2 focus:ring-[#0A1628]/10"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="gse-buyer-budget-tier" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Target Purchase Budget *
                  </label>
                  <select
                    id="gse-buyer-budget-tier"
                    value={budgetTierId}
                    onChange={(e) => setBudgetTierId(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-[#0A1628] outline-none focus:border-[#0A1628]"
                  >
                    {BUYER_BUDGET_TIERS.map((tier) => (
                      <option key={tier.id} value={tier.id}>
                        {tier.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="gse-buyer-liquid-cash-tier" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Liquid Cash Available *
                  </label>
                  <select
                    id="gse-buyer-liquid-cash-tier"
                    value={liquidCashTierId}
                    onChange={(e) => setLiquidCashTierId(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-[#0A1628] outline-none focus:border-[#0A1628]"
                  >
                    {BUYER_LIQUID_CASH_TIERS.map((tier) => (
                      <option key={tier.id} value={tier.id}>
                        {tier.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span id="gse-buyer-timeline-label" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Acquisition Timeline *
                </span>
                <div role="group" aria-labelledby="gse-buyer-timeline-label" className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {BUYER_TIMELINE_PILLS.map((opt) => {
                    const active = timeline === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setTimeline(opt.value)}
                        className={`rounded-lg border px-2.5 py-2 text-xs font-bold transition ${
                          active
                            ? 'border-[#0A1628] bg-[#0A1628] text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="gse-buyer-full-name" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Full Name *
                  </label>
                  <input
                    id="gse-buyer-full-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Morgan"
                    required
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-[#0A1628] outline-none focus:border-[#0A1628]"
                  />
                </div>
                <div>
                  <label htmlFor="gse-buyer-email" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Email *
                  </label>
                  <input
                    id="gse-buyer-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    required
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-[#0A1628] outline-none focus:border-[#0A1628]"
                  />
                </div>
                <div>
                  <label htmlFor="gse-buyer-phone" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Mobile Phone *
                  </label>
                  <input
                    id="gse-buyer-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(555) 234-5678"
                    required
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-[#0A1628] outline-none focus:border-[#0A1628]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="gse-buyer-notes" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Deal Criteria or Why You Walked Away (Optional)
                </label>
                <textarea
                  id="gse-buyer-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder="e.g., Looking for 2,500+ sq ft zombie mat with 15-yr lease and SBA 7(a) eligibility..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0A1628] outline-none focus:border-[#0A1628]"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {error}
                </div>
              )}

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Confidential · Direct to Grand Stage Exits Advisory
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#C8A661] px-5 py-2.5 text-sm font-extrabold text-[#0A1628] shadow-sm transition hover:bg-[#b89550] disabled:opacity-60"
                >
                  {submitting ? 'Matching Criteria...' : 'Match Me With Vetted Stores'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
                {GRAND_STAGE_COMPLIANCE_NOTICE}
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
