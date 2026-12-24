import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileDown,
  Lock,
  PhoneCall,
  ShieldCheck,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, trackAnalyticsEvent, WORKSPACE_SCOPE } from '../lib/firebase';
import {
  extractCityAndStateFromAddress,
  isMotivatedSeller,
  SELLER_TIMELINE_PILLS,
  type SellerInterest,
  type SellerTimeline,
  type StoreArchetype,
} from '../engines/broker-underwriting';
import {
  equipmentAgeBandToYears,
  leaseBandToYears,
  type BovValuationInput,
  type BovValuationResult,
} from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { BrokerInquiryTimeline } from '../../shared/schemas/brokerInquiry';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';
import { buildBrokerInquiryBovSnapshot, resolveEnrichmentSqFt } from '../lib/bovBrokerSnapshot';
import { downloadBovDossierPdf } from '../lib/bovPdfExport';
import { downloadBovExcelWorkbookLazy } from '../lib/bovExportsLazy';

export interface ConfidentialBovModalProps {
  open: boolean;
  onClose: () => void;
  bovInput: BovValuationInput;
  bovResult: BovValuationResult;
  enrichment?: BovEnrichmentResponse | null;
  dealPacket?: ParsedDealPacket | null;
  sourceTag?: string;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.trim());
}

function isValidPhone(val: string): boolean {
  const digits = val.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export default function ConfidentialBovModal({
  open,
  onClose,
  bovInput,
  bovResult,
  enrichment = null,
  dealPacket = null,
  sourceTag = 'bov_valuation_calculator',
}: ConfidentialBovModalProps) {
  const [sellerName, setSellerName] = useState('');
  const [sellerEmail, setSellerEmail] = useState('');
  const [sellerPhone, setSellerPhone] = useState('');
  const [storeAddress, setStoreAddress] = useState(bovInput.locationQuery);
  const [timeline, setTimeline] = useState<SellerTimeline>('3_6_months');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedDealId, setSubmittedDealId] = useState<string | null>(null);
  const [submittedEmailStatus, setSubmittedEmailStatus] = useState<'sent' | 'failed' | 'pending'>('pending');

  useEffect(() => {
    if (open) {
      setStoreAddress(bovInput.locationQuery || bovResult.locationLabel);
      setError(null);
    }
  }, [open, bovInput.locationQuery, bovResult.locationLabel]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedName = sellerName.trim();
    const trimmedEmail = sellerEmail.trim();
    const trimmedPhone = sellerPhone.trim();
    const trimmedAddress = storeAddress.trim() || bovResult.locationLabel;

    if (trimmedName.length < 2) {
      setError('Please enter your name so Nicholas Kremers knows who to reach.');
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      setError('Please enter a valid email address for your confidential BOV summary.');
      return;
    }
    if (!isValidPhone(trimmedPhone)) {
      setError('Please enter a valid 10-digit mobile number for a confidential callback.');
      return;
    }

    setSubmitting(true);
    try {
      const dealId = `gse-bov-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const { city, state } = extractCityAndStateFromAddress(trimmedAddress);
      const safeState = /^[A-Z]{2}$/.test(state) ? state : 'TX';
      const safeCity = (city || 'Metro Market').slice(0, 100);
      const motivated = isMotivatedSeller(timeline);

      const leaseYears = leaseBandToYears(bovInput.leaseTermBand);
      const avgAge = equipmentAgeBandToYears(bovInput.equipmentAgeBand);
      const realEstateIncluded = bovInput.dealStructure === 'business_and_real_estate';
      const totalMachines = Math.min(500, Math.max(10, bovResult.estimatedMachineCount));
      const washerCount = Math.round(totalMachines * 0.55);
      const dryerCount = Math.max(0, totalMachines - washerCount);

      const archetype: StoreArchetype = realEstateIncluded
        ? 'real_estate_included'
        : avgAge >= 12
          ? 'zombie_mat'
          : 'modernized_high_spin';

      const sellerInterests: SellerInterest[] = [
        'confidential_listing',
        'exit_strategy_6_18m',
      ];

      const topActionsSummary = bovResult.exitRoadmap
        .map((s) => `#${s.priority} ${s.title} (+${fmtUsd(s.estimatedEquityLift)})`)
        .join(' | ');

      const packetSummary = dealPacket
        ? `Deal Packet Audited (${dealPacket.filesProcessed.length} files${dealPacket.equipmentSchedule.totalReplacementCost > 0 ? `, Replacement Cost ${fmtUsd(dealPacket.equipmentSchedule.totalReplacementCost)}` : ''}): ${dealPacket.discrepancies
            .slice(0, 3)
            .map((d) => `[${d.severity.toUpperCase()}] ${d.title}`)
            .join('; ')}.`
        : '';

      const compiledNotes = [
        `[${sourceTag}] As-Is BOV: ${fmtUsd(bovResult.asIsLow)}-${fmtUsd(bovResult.asIsHigh)} (Target ${fmtUsd(bovResult.asIsTarget)} @ ${bovResult.impliedMultiple.toFixed(2)}x).`,
        `Exit-Optimized: ${fmtUsd(bovResult.exitOptimizedTarget)} (+${fmtUsd(bovResult.totalEquityUplift)}).`,
        `Normalized SDE: ${fmtUsd(bovResult.sdeBreakdown.normalizedSde)} | SBA Bankability: ${bovResult.sbaBankabilityStatus} (${bovResult.sbaBankabilityScore}/100).`,
        packetSummary,
        `Top Exit Steps: ${topActionsSummary}.`,
        notes.trim() ? `Owner Note: ${notes.trim()}` : '',
      ]
        .filter(Boolean)
        .join(' ')
        .slice(0, 2000);

      const monthlyRent = realEstateIncluded ? 0 : Math.round(bovInput.annualRent / 12);
      const bovSnapshot = buildBrokerInquiryBovSnapshot(bovInput, bovResult, enrichment);
      const mappedTimeline: BrokerInquiryTimeline =
        timeline === 'immediate_30d'
          ? 'ready_now'
          : timeline === '3_6_months'
            ? '3_6_months'
            : timeline === '6_18_months'
              ? '6_12_plus_months'
              : 'confidential_valuation';
      const propertyType = realEstateIncluded ? 'store_plus_real_estate' : 'leased_store';

      // 1. Persist full 10-API telemetry snapshot + BOV gauge + red flags into Firestore `broker_inquiries`
      await setDoc(doc(db, 'broker_inquiries', dealId), {
        id: dealId,
        workspaceScope: WORKSPACE_SCOPE,
        ownerName: trimmedName.slice(0, 120),
        phone: trimmedPhone.slice(0, 40),
        email: trimmedEmail.slice(0, 160),
        storeLocation: trimmedAddress.slice(0, 220),
        annualGross: Math.max(0, Math.min(100_000_000, Math.round(bovInput.annualGrossRevenue))),
        annualCashFlow: Math.max(0, Math.min(100_000_000, Math.round(bovInput.sellerReportedSde))),
        propertyType,
        exitTimeline: mappedTimeline,
        notes: compiledNotes,
        sourceRoute: `/${sourceTag}`.slice(0, 120),
        bovSnapshot,
        createdAt: serverTimestamp(),
      });

      // 2. Dispatch formatted Resend admin brief to nick@washbizhub.com + seller confirmation receipt
      let emailDeliveryStatus: 'sent' | 'failed' | 'pending' = 'pending';
      let emailDeliveryError = '';
      try {
        const brokerResp = await fetch('/api/broker/inquiry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            inquiryId: dealId,
            ownerName: trimmedName.slice(0, 120),
            phone: trimmedPhone.slice(0, 40),
            email: trimmedEmail.slice(0, 160),
            storeLocation: trimmedAddress.slice(0, 220),
            annualGross: Math.max(0, Math.min(100_000_000, Math.round(bovInput.annualGrossRevenue))),
            annualCashFlow: Math.max(0, Math.min(100_000_000, Math.round(bovInput.sellerReportedSde))),
            propertyType,
            exitTimeline: mappedTimeline,
            notes: compiledNotes,
            sourceRoute: `/${sourceTag}`.slice(0, 120),
            bovSnapshot,
          }),
        });
        const bData = (await brokerResp.json().catch(() => ({}))) as {
          ok?: boolean;
          emailStatus?: string;
          error?: string;
        };
        const delivered = Boolean(brokerResp.ok && bData.ok && bData.emailStatus === 'sent');
        emailDeliveryStatus = delivered ? 'sent' : 'failed';
        emailDeliveryError = delivered
          ? ''
          : (bData.error || bData.emailStatus || `HTTP ${brokerResp.status}`).slice(0, 600);
      } catch (emailErr) {
        emailDeliveryStatus = 'failed';
        emailDeliveryError =
          emailErr instanceof Error ? emailErr.message.slice(0, 600) : 'Email dispatch unreachable';
      }

      // 3. Also persist strictly schema-compliant lead into Firestore `seller_deals` for Broker CRM pipeline
      await setDoc(doc(db, 'seller_deals', dealId), {
        id: dealId,
        workspaceScope: WORKSPACE_SCOPE,
        codeName: `Confidential BOV - ${safeCity} ${realEstateIncluded ? 'Store + RE' : 'Laundromat'}`.slice(0, 140),
        city: safeCity,
        state: safeState,
        address: trimmedAddress.slice(0, 220),
        archetype,
        stage: 'fb_lead',
        crmSyncStatus: 'washbizhub_only',
        gseDealId: '',
        askingPrice: Math.max(0, Math.min(100_000_000, Math.round(bovResult.asIsTarget))),
        needValuation: true,
        annualGross: Math.max(0, Math.min(100_000_000, Math.round(bovInput.annualGrossRevenue))),
        annualSde: Math.max(0, Math.min(100_000_000, Math.round(bovResult.sdeBreakdown.normalizedSde))),
        monthlyRent: Math.max(0, Math.min(1_000_000, monthlyRent)),
        leaseYearsRemaining: Math.max(0, Math.min(99, leaseYears)),
        machineCount: totalMachines,
        washerCount,
        dryerCount,
        avgEquipmentAgeYears: Math.max(0, Math.min(50, avgAge)),
        realEstateIncluded,
        // Only a real enrichment building value is persisted; when enrichment
        // has none, sqFt is null — never a machine-count-derived estimate.
        sqFt: resolveEnrichmentSqFt(enrichment),
        cleanbiScore: Math.max(0, Math.min(100, Math.round(bovResult.cleanbiScore))),
        coBrokerName: 'Grand Stage Exits',
        sellerName: trimmedName.slice(0, 120),
        sellerEmail: trimmedEmail.slice(0, 160),
        sellerPhone: trimmedPhone.slice(0, 40),
        sellingTimeline: timeline,
        sellerInterests,
        motivatedSeller: motivated,
        source: 'public_intake',
        emailDeliveryStatus,
        emailDeliveryError,
        notes: compiledNotes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      trackAnalyticsEvent('gse_confidential_bov_submitted', {
        source: sourceTag,
        as_is_target: bovResult.asIsTarget,
        exit_optimized_target: bovResult.exitOptimizedTarget,
        timeline,
      });

      setSubmittedEmailStatus(emailDeliveryStatus);
      setSubmittedDealId(dealId);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not save your confidential request. Please check your connection and try again.';
      setError(`Unable to submit request: ${msg}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confidential-bov-modal-title"
      data-testid="confidential-bov-modal"
      className="fixed inset-0 z-50 bg-[#0A1628]/75 backdrop-blur-xs overflow-y-auto flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[92dvh] overflow-y-auto shadow-2xl my-auto">
        {/* Top Institutional Header */}
        <div className="bg-[#0A1628] text-white px-5 sm:px-6 py-4 flex items-start justify-between gap-4 border-b border-slate-800">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#C8A661]">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Grand Stage Exits · Strict Owner Confidentiality</span>
            </div>
            <h2 id="confidential-bov-modal-title" className="text-lg font-extrabold leading-snug">
              Request Confidential 15-Min Exit Strategy Call
            </h2>
            <p className="text-xs text-slate-300">
              Direct private review with Nicholas Kremers — zero obligation, never shared with staff, landlords, or public listing boards.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close confidential BOV dialog"
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Pre-filled Store BOV Snapshot Bar */}
        <div className="px-5 sm:px-6 py-3 bg-[#F8FAFC] border-b border-slate-200 grid grid-cols-3 gap-3 text-xs">
          <div>
            <div className="text-[11px] text-slate-500">As-Is Target BOV</div>
            <div className="font-mono font-extrabold text-[#0A1628] tabular-nums">
              {fmtUsd(bovResult.asIsTarget)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Exit-Optimized</div>
            <div className="font-mono font-extrabold text-emerald-700 tabular-nums">
              {fmtUsd(bovResult.exitOptimizedTarget)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Normalized SDE</div>
            <div className="font-mono font-extrabold text-[#1D3461] tabular-nums">
              {fmtUsd(bovResult.sdeBreakdown.normalizedSde)}/yr
            </div>
          </div>
        </div>

        {submittedDealId ? (
          <div className="p-6 space-y-5">
            {submittedEmailStatus === 'failed' ? (
            <div className="rounded-lg bg-amber-50 border border-amber-300 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <div className="text-sm font-extrabold text-amber-950">
                  Request Saved — Alert Email Needs a Follow-Up
                </div>
                <p className="text-xs text-amber-900 leading-relaxed">
                  Your confidential BOV review request was saved (Ref:{' '}
                  <span className="font-mono font-bold">{submittedDealId}</span>), but the alert email to Nicholas Kremers hiccuped and may not have arrived — so we can&apos;t promise the usual 1-business-day response on this one. Please call the Grand Stage Exits Desk at{' '}
                  <a href="tel:+1-833-473-9487;ext=1008" className="font-bold underline">(833) 473-9487 ext. 1008</a>{' '}
                  and mention your reference so your request is picked up right away.
                </p>
              </div>
            </div>
            ) : (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <div className="text-sm font-extrabold text-emerald-950">
                  Confidential BOV Review Request Logged
                </div>
                <p className="text-xs text-emerald-900 leading-relaxed">
                  Your store&apos;s valuation model, multiple ledger, and top 3 exit priorities have been securely routed to Nicholas Kremers at Grand Stage Exits (Ref:{' '}
                  <span className="font-mono font-bold">{submittedDealId}</span>). Expect a private response within 1 business day.
                </p>
              </div>
            </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => void downloadBovExcelWorkbookLazy(bovInput, bovResult, enrichment, dealPacket)}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <FileDown className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <span>Download 4-Tab Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => downloadBovDossierPdf(bovInput, bovResult, enrichment)}
                className="min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-300 hover:border-[#0A1628] text-[#0A1628] text-xs sm:text-sm font-bold cursor-pointer"
              >
                Download PDF
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-300 hover:border-slate-400 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="bov-lead-name" className="block text-xs font-bold text-[#0A1628] mb-1">
                  Your Full Name *
                </label>
                <input
                  id="bov-lead-name"
                  type="text"
                  required
                  value={sellerName}
                  onChange={(e) => setSellerName(e.target.value)}
                  placeholder="e.g., Robert Alvarez"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                />
              </div>
              <div>
                <label htmlFor="bov-lead-phone" className="block text-xs font-bold text-[#0A1628] mb-1">
                  Direct Mobile Phone *
                </label>
                <input
                  id="bov-lead-phone"
                  type="tel"
                  required
                  value={sellerPhone}
                  onChange={(e) => setSellerPhone(e.target.value)}
                  placeholder="(555) 234-5678"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="bov-lead-email" className="block text-xs font-bold text-[#0A1628] mb-1">
                  Private Email Address *
                </label>
                <input
                  id="bov-lead-email"
                  type="email"
                  required
                  value={sellerEmail}
                  onChange={(e) => setSellerEmail(e.target.value)}
                  placeholder="owner@domain.com"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                />
              </div>
              <div>
                <label htmlFor="bov-lead-address" className="block text-xs font-bold text-[#0A1628] mb-1">
                  Store Address or City/State
                </label>
                <input
                  id="bov-lead-address"
                  type="text"
                  value={storeAddress}
                  onChange={(e) => setStoreAddress(e.target.value)}
                  placeholder="City, State or Street Address"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold text-[#0A1628] mb-1.5">
                Target Exit / Planning Horizon
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {SELLER_TIMELINE_PILLS.map((pill) => {
                  const active = timeline === pill.value;
                  return (
                    <button
                      key={pill.value}
                      type="button"
                      onClick={() => setTimeline(pill.value)}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0A1628] text-white border-[#0A1628]'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-[#C8A661]'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="bov-lead-notes" className="block text-xs font-bold text-[#0A1628] mb-1">
                Anything specific you want Nick to review? (Optional)
              </label>
              <textarea
                id="bov-lead-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Lease expires in 6 years, considering card readers before selling next spring..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#b8954d] disabled:opacity-70 text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <PhoneCall className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {submitting
                  ? 'Sending Confidential Request...'
                  : 'Request Confidential 15-Min Exit Strategy Call'}
              </span>
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
              <span>NDA-first advisory · Pre-filled with your BOV numbers · Zero broker spam</span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
