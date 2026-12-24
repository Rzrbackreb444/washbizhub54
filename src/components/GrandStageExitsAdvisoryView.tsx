import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  Lock,
  Mail,
  MapPin,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Table2,
  TrendingUp,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import Header from './Header';
import GlobalPublicFooter from './GlobalPublicFooter';
import DealPacketDropzone from './DealPacketDropzone';
import BovPlainEnglishVerdict from './BovPlainEnglishVerdict';
import BuyerIntakeForm from './BuyerIntakeForm';
import BizBuySellBenchmarksCard from './BizBuySellBenchmarksCard';
import {
  EXIT_STRATEGY_GUIDE_SLUGS,
  GSE_CONTACT,
} from '../config/grand-stage-exits';
import { SEEDED_BLOG_POSTS } from '../config/blog-seed';
import { db, trackAnalyticsEvent, WORKSPACE_SCOPE } from '../lib/firebase';
import { extractCityAndStateFromAddress } from '../engines/broker-underwriting';
import { readBovHandoffSession, saveBovHandoffSession } from './BovValuationCalculatorView';
import {
  buildBrokerInquiryBovSnapshot,
  buildSellPageBovInput,
  hasSellerEnteredBovFinancials,
  PARTIAL_BOV_SNAPSHOT_DISCLOSURE,
  readBovEnrichmentSession,
  saveBovEnrichmentSession,
} from '../lib/bovBrokerSnapshot';
import { readDealPacketSession, saveDealPacketSession } from '../lib/dealPacketSession';
import {
  buildGseCrmIntakeUrl,
  buildGseCrmParamsFromBov,
  buildGseCrmSummaryText,
  copyTextToClipboard,
} from '../lib/gseCrmHandoff';
import { downloadBovDossierPdf } from '../lib/bovPdfExport';
import { downloadBovCsvLazy, downloadBovExcelWorkbookLazy } from '../lib/bovExportsLazy';
import {
  evaluateBovValuation,
  type BovValuationInput,
} from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';
import type {
  BrokerInquiryBovSnapshot,
  BrokerInquiryPropertyType,
  BrokerInquiryTimeline,
} from '../../shared/schemas/brokerInquiry';
import heroCommercialWashersImg from '../assets/images/hero_commercial_washers_arch_1796730065001.webp';
import pillarValuationFloorImg from '../assets/images/gse_pillar_valuation_floor_1796730064462.webp';
import pillarExitStorefrontImg from '../assets/images/gse_pillar_exit_storefront_1796730066054.webp';
import pillarDiscreetPlazaImg from '../assets/images/gse_pillar_discreet_plaza_1796730066189.webp';

export interface GrandStageExitsAdvisoryViewProps {
  activePath: string;
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

const TIMELINE_OPTIONS: readonly { value: BrokerInquiryTimeline; label: string }[] = [
  { value: 'ready_now', label: 'Ready Now' },
  { value: '3_6_months', label: '3–6 Months' },
  { value: '6_12_plus_months', label: '6–12+ Months' },
  { value: 'confidential_valuation', label: 'Just Want a Confidential Valuation' },
];

const FEATURED_DEMAND_STATES = ['TX', 'FL', 'CA', 'IL', 'AR', 'GA', 'NC', 'NY', 'OH', 'AZ'] as const;

interface StateDemandTelemetry {
  stateCode: string;
  stateName: string;
  focusMetro: string;
  medianMultipleRange: string;
  sbaEligibleDemandSharePct: number;
  avgDaysToLoi: number;
  hotMetros: string[];
  liveSessionUnderwrites: number;
  isModeledBenchmark?: boolean;
  updatedAt: string;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function fmtCompactUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  return fmtUsd(value);
}

function parseCurrency(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.trim());
}

export default function GrandStageExitsAdvisoryView({
  activePath,
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: GrandStageExitsAdvisoryViewProps) {
  const formSectionRef = useRef<HTMLElement | null>(null);

  const [syncedBov, setSyncedBov] = useState<Partial<BovValuationInput> | null>(() =>
    readBovHandoffSession()
  );
  const [syncedEnrichment, setSyncedEnrichment] = useState<BovEnrichmentResponse | null>(() =>
    readBovEnrichmentSession()
  );
  const [dealPacket, setDealPacket] = useState<ParsedDealPacket | null>(() =>
    readDealPacketSession()
  );
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [copiedCrmSummary, setCopiedCrmSummary] = useState(false);

  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(userEmail ?? '');
  const [storeLocation, setStoreLocation] = useState(() => syncedBov?.locationQuery ?? '');
  // Never seed a seller's own financials with the Dallas example figures
  // ($384,000 / $138,000) — with no synced valuation the fields start empty.
  const [annualGross, setAnnualGross] = useState<number>(
    () => syncedBov?.annualGrossRevenue ?? 0
  );
  const [annualCashFlow, setAnnualCashFlow] = useState<number>(
    () => syncedBov?.sellerReportedSde ?? 0
  );
  const [propertyType, setPropertyType] = useState<BrokerInquiryPropertyType>(() =>
    syncedBov?.dealStructure === 'business_and_real_estate'
      ? 'store_plus_real_estate'
      : 'leased_store'
  );
  const [exitTimeline, setExitTimeline] = useState<BrokerInquiryTimeline>('3_6_months');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    inquiryId: string;
    webhookStatus: string;
    bovSnapshot: BrokerInquiryBovSnapshot | null;
  } | null>(null);

  const [manualDemandState, setManualDemandState] = useState<string | null>(null);
  const [demandTelemetry, setDemandTelemetry] = useState<StateDemandTelemetry | null>(null);
  const [platformAuditsCount, setPlatformAuditsCount] = useState<number | null>(null);

  useEffect(() => {
    if (userEmail && !email) {
      setEmail(userEmail);
    }
  }, [userEmail, email]);

  // Read live WashBizHub platform underwriting audit counter from Firestore public_metrics/cleanbi_reports
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const snap = await getDoc(doc(db, 'public_metrics', 'cleanbi_reports'));
        if (!active || !snap.exists()) return;
        const val = Number(snap.data().count ?? 0);
        if (Number.isFinite(val) && val > 0) {
          setPlatformAuditsCount(val);
        }
      } catch {
        // Non-blocking public metric fallback
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Resolve target state & city for live buyer-demand telemetry
  const resolvedDemandMarket = useMemo(() => {
    if (manualDemandState) {
      return { state: manualDemandState, city: '' };
    }
    const candidateLocation =
      storeLocation.trim() ||
      syncedEnrichment?.formattedAddress ||
      syncedBov?.locationQuery ||
      'Dallas, TX';
    const parsed = extractCityAndStateFromAddress(candidateLocation);
    const validState = /^[A-Z]{2}$/.test(parsed.state) ? parsed.state : 'TX';
    return { state: validState, city: parsed.city || '' };
  }, [manualDemandState, storeLocation, syncedEnrichment?.formattedAddress, syncedBov?.locationQuery]);

  // Fetch live state/metro buyer-demand telemetry from /api/bov/demand-telemetry
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ state: resolvedDemandMarket.state });
      if (resolvedDemandMarket.city) {
        params.set('city', resolvedDemandMarket.city);
      }
      fetch(`/api/bov/demand-telemetry?${params.toString()}`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? (res.json() as Promise<StateDemandTelemetry>) : null))
        .then((data) => {
          if (data && !controller.signal.aborted) {
            setDemandTelemetry(data);
          }
        })
        .catch(() => {
          // Graceful non-blocking telemetry fallback
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [resolvedDemandMarket.state, resolvedDemandMarket.city]);

  // Compute live BOV snapshot from current form + synced BOV & 10-API enrichment session.
  // The base is a BLANK input (buildSellPageBovInput) — never the Dallas example
  // the Dallas example default input — so no invented address, rent, utilities, payroll,
  // machine count, or pre-confirmed flags can attach to a real seller.
  const liveBovEvaluation = useMemo(() => {
    const merged = buildSellPageBovInput({
      syncedBov,
      storeLocation,
      annualGross,
      annualCashFlow,
      propertyType,
    });
    return {
      input: merged,
      result: evaluateBovValuation(merged, syncedEnrichment),
    };
  }, [syncedBov, syncedEnrichment, storeLocation, annualGross, annualCashFlow, propertyType]);

  // A BOV snapshot card / attachment is only meaningful once the seller has
  // entered gross/SDE themselves or a real (non-example) BOV session is synced.
  const hasRealBovSession = Boolean(syncedBov) && syncedBov?.isExample !== true;
  const showBovSnapshotCard = hasSellerEnteredBovFinancials(liveBovEvaluation.input) || hasRealBovSession;
  const bovInputsArePartial = !hasSellerEnteredBovFinancials(liveBovEvaluation.input);

  const crmBovParams = useMemo(
    () =>
      buildGseCrmParamsFromBov(liveBovEvaluation.input, liveBovEvaluation.result, {
        source: activePath === '/broker' ? 'broker_advisory' : 'sell_advisory',
      }),
    [liveBovEvaluation.input, liveBovEvaluation.result, activePath]
  );

  const dynamicCrmIntakeUrl = useMemo(
    () => buildGseCrmIntakeUrl(crmBovParams),
    [crmBovParams]
  );

  async function handleCopyCrmSummary() {
    const ok = await copyTextToClipboard(buildGseCrmSummaryText(crmBovParams));
    if (ok) {
      setCopiedCrmSummary(true);
      window.setTimeout(() => setCopiedCrmSummary(false), 2600);
    }
  }

  function handleSyncFromBovSession() {
    const latest = readBovHandoffSession();
    const latestEnrich = readBovEnrichmentSession();
    if (latestEnrich) setSyncedEnrichment(latestEnrich);
    if (!latest) {
      onNavigate('/laundromat-valuation-calculator');
      return;
    }
    setSyncedBov(latest);
    if (latest.locationQuery) setStoreLocation(latest.locationQuery);
    if (typeof latest.annualGrossRevenue === 'number') setAnnualGross(latest.annualGrossRevenue);
    if (typeof latest.sellerReportedSde === 'number') setAnnualCashFlow(latest.sellerReportedSde);
    if (latest.dealStructure) {
      setPropertyType(
        latest.dealStructure === 'business_and_real_estate'
          ? 'store_plus_real_estate'
          : 'leased_store'
      );
    }
    scrollToForm();
  }

  function handleLaunchBovCalculator() {
    saveBovHandoffSession({
      ...liveBovEvaluation.input,
      locationQuery: storeLocation.trim() || liveBovEvaluation.input.locationQuery,
      annualGrossRevenue: annualGross,
      sellerReportedSde: annualCashFlow,
      dealStructure:
        propertyType === 'store_plus_real_estate' ? 'business_and_real_estate' : 'business_only',
    });
    onNavigate('/laundromat-valuation-calculator');
  }

  function scrollToForm() {
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleSellPacketParsed(packet: ParsedDealPacket) {
    setDealPacket(packet);
    saveDealPacketSession(packet);

    const nextBov: Partial<BovValuationInput> = {
      ...(syncedBov ?? {}),
      ...packet.bovInputPatch,
    };
    setSyncedBov(nextBov);
    saveBovHandoffSession(nextBov);

    if (nextBov.locationQuery) setStoreLocation(nextBov.locationQuery);
    if (typeof nextBov.annualGrossRevenue === 'number') setAnnualGross(nextBov.annualGrossRevenue);
    if (typeof nextBov.sellerReportedSde === 'number') setAnnualCashFlow(nextBov.sellerReportedSde);

    const summaryFlags = packet.discrepancies
      .slice(0, 3)
      .map((d) => `${d.title}`)
      .join(' | ');
    if (summaryFlags) {
      setNotes((prev) =>
        prev.trim()
          ? prev
          : `AI Deal Packet Audit (${packet.filesProcessed.length} files): ${summaryFlags}`
      );
    }

    // Silently trigger 10-API address enrichment for the parsed property
    if (nextBov.locationQuery && nextBov.locationQuery.trim().length >= 4) {
      try {
        const res = await fetch('/api/bov/enrich', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            address: nextBov.locationQuery.trim(),
            sellerContext: {
              annualGrossRevenue: nextBov.annualGrossRevenue,
              sellerReportedSde: nextBov.sellerReportedSde,
              annualRent: nextBov.annualRent,
              annualUtilities: nextBov.annualUtilities,
              leaseTermBand: nextBov.leaseTermBand,
            },
          }),
        });
        if (res.ok) {
          const enrichData = (await res.json()) as BovEnrichmentResponse;
          setSyncedEnrichment(enrichData);
          saveBovEnrichmentSession(enrichData);
        }
      } catch {
        // Graceful non-blocking enrichment fallback
      }
    }

    trackAnalyticsEvent('gse_sell_deal_packet_parsed', {
      filesCount: packet.filesProcessed.length,
      discrepanciesCount: packet.discrepancies.length,
    });
  }

  function handleClearSellPacket() {
    setDealPacket(null);
    saveDealPacketSession(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const trimmedName = ownerName.trim();
    const trimmedPhone = phone.trim();
    const trimmedEmail = email.trim();
    const trimmedLocation = storeLocation.trim();
    const trimmedNotes = notes.trim();

    if (trimmedName.length < 2) {
      setFormError('Please enter your name so Nick knows who to contact.');
      return;
    }
    if (trimmedPhone.replace(/\D/g, '').length < 7) {
      setFormError('Please enter a valid phone number for confidential call or text.');
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (trimmedLocation.length < 2) {
      setFormError('Please enter your store city/state or street address.');
      return;
    }

    setSubmitting(true);
    const inquiryId = `gse_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    // With only contact fields filled in, no BOV snapshot is attached at all —
    // a snapshot computed from blank/partial inputs would present invented
    // example figures as this seller's own valuation.
    const bovSnapshot = showBovSnapshotCard
      ? buildBrokerInquiryBovSnapshot(liveBovEvaluation.input, liveBovEvaluation.result, syncedEnrichment, {
          partialInputs: bovInputsArePartial,
        })
      : null;

    try {
      // 1. Persist confidential inquiry directly to Firestore `broker_inquiries`
      await setDoc(doc(db, 'broker_inquiries', inquiryId), {
        id: inquiryId,
        workspaceScope: WORKSPACE_SCOPE,
        ownerName: trimmedName.slice(0, 120),
        phone: trimmedPhone.slice(0, 40),
        email: trimmedEmail.slice(0, 160),
        storeLocation: trimmedLocation.slice(0, 220),
        annualGross: Math.max(0, Math.min(100_000_000, Math.round(annualGross))),
        annualCashFlow: Math.max(0, Math.min(100_000_000, Math.round(annualCashFlow))),
        propertyType,
        exitTimeline,
        notes: trimmedNotes.slice(0, 2000),
        sourceRoute: (activePath || '/sell').slice(0, 120),
        bovSnapshot,
        createdAt: serverTimestamp(),
      });

      // 2. Dispatch admin email notification + optional GRAND_STAGE_EXITS_CRM_WEBHOOK_URL forwarding
      let webhookStatus = 'queued';
      try {
        const apiRes = await fetch('/api/broker/inquiry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            inquiryId,
            ownerName: trimmedName.slice(0, 120),
            phone: trimmedPhone.slice(0, 40),
            email: trimmedEmail.slice(0, 160),
            storeLocation: trimmedLocation.slice(0, 220),
            annualGross: Math.max(0, Math.min(100_000_000, Math.round(annualGross))),
            annualCashFlow: Math.max(0, Math.min(100_000_000, Math.round(annualCashFlow))),
            propertyType,
            exitTimeline,
            notes: trimmedNotes.slice(0, 2000),
            sourceRoute: (activePath || '/sell').slice(0, 120),
            bovSnapshot,
          }),
        });
        if (apiRes.ok) {
          const data = (await apiRes.json()) as { webhookStatus?: string };
          webhookStatus = data.webhookStatus ?? 'sent';
        }
      } catch {
        // Non-blocking: Firestore record already persisted
      }

      trackAnalyticsEvent('grand_stage_exits_inquiry_submitted', {
        sourceRoute: activePath || '/sell',
        propertyType,
        exitTimeline,
        asIsTarget: bovSnapshot?.asIsTarget ?? 0,
      });

      setConfirmation({
        inquiryId,
        webhookStatus,
        bovSnapshot,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to submit your confidential inquiry right now. Call the Grand Stage Exits Desk at (833) 473-9487 ext. 1008.';
      setFormError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0A1628] text-white">
      <Header
        activePath={activePath}
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1">
        {/* HERO SECTION: GRAND STAGE EXITS COMMERCIAL LAUNDRY ADVISORY */}
        <section
          aria-labelledby="gse-advisory-heading"
          className="relative bg-[#0F1E36] border-b border-[#C59B5F]/40 overflow-hidden"
        >
          {/* Architectural Stainless-Steel Commercial Washer Backdrop */}
          <div className="absolute inset-0">
            <img
              src={heroCommercialWashersImg}
              alt="Modern stainless-steel commercial laundromat interior"
              width={1600}
              height={900}
              loading="eager"
              {...({ fetchpriority: 'high' } as Record<string, string>)}
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center opacity-35"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#0F1E36]/85 via-[#0F1E36]/82 to-[#0F1E36]" />
          </div>

          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
            {/* Subtle Gold Architectural Frame */}
            <div className="rounded-xl border border-[#C59B5F]/45 bg-[#0F1E36]/75 backdrop-blur-sm p-6 sm:p-10 lg:p-12 space-y-6 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-bold uppercase tracking-[0.2em] text-[#C59B5F]">
                  GRAND STAGE EXITS · COMMERCIAL LAUNDRY ADVISORY
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/broker/crm')}
                    className="px-3 py-1.5 rounded-md border border-[#C59B5F]/50 bg-[#0A1628]/80 hover:bg-[#C59B5F] hover:text-[#0A1628] text-xs font-bold text-[#E5C989] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Open Admin Broker CRM</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="max-w-3xl space-y-4">
                <h1
                  id="gse-advisory-heading"
                  className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] text-white text-balance"
                >
                  Valuation &amp; Exit Strategy for Established Laundromat Owners.
                </h1>
                <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
                  Line-item SDE/EBITDA recasts (switching to EBITDA above $1M), 1.25x SBA 7(a) DSCR checks, and discreet off-market outreach to NDA-signed, proof-of-funds buyers—without alerting your staff, customers, or landlord.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href={dynamicCrmIntakeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="gse-official-crm-intake-cta"
                  className="min-h-[46px] px-6 py-3 rounded-lg bg-[#C59B5F] hover:bg-[#d5ae72] text-[#0A1628] text-sm font-extrabold inline-flex items-center gap-2 transition-colors whitespace-nowrap shadow-sm"
                >
                  <span>Start Official Grand Stage Exits Seller Intake →</span>
                  <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>

                <button
                  type="button"
                  data-testid="gse-copy-crm-summary-hero"
                  onClick={handleCopyCrmSummary}
                  className="min-h-[46px] px-4 py-3 rounded-lg border border-slate-500/80 hover:border-[#C59B5F] bg-[#0A1628]/80 hover:bg-[#0A1628] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedCrmSummary ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>BOV Summary Copied</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-4 h-4 text-[#C59B5F] shrink-0" aria-hidden="true" />
                      <span>Copy BOV Summary for CRM</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  data-testid="gse-hero-request-valuation"
                  onClick={scrollToForm}
                  className="min-h-[46px] px-5 py-3 rounded-lg border border-[#C59B5F]/65 hover:border-[#C59B5F] bg-[#0A1628]/80 hover:bg-[#0A1628] text-[#E5C989] text-sm font-extrabold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Lock className="w-4 h-4 text-[#C59B5F] shrink-0" aria-hidden="true" />
                  <span>Request Confidential Valuation</span>
                </button>

                <button
                  type="button"
                  data-testid="gse-hero-launch-bov"
                  onClick={handleLaunchBovCalculator}
                  className="min-h-[46px] px-5 py-3 rounded-lg border border-slate-600/80 hover:border-[#C59B5F] bg-[#0A1628]/60 hover:bg-[#0A1628] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Calculator className="w-4 h-4 text-[#C59B5F] shrink-0" aria-hidden="true" />
                  <span>Run Instant BOV Calculator</span>
                </button>
              </div>

              {/* Verified Broker Desk Strip */}
              <div className="pt-3 border-t border-[#C59B5F]/25 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
                <span className="font-bold text-white">
                  {GSE_CONTACT.brokerName} · {GSE_CONTACT.brokerRoleLine}
                </span>
                <span className="text-slate-600 hidden sm:inline">|</span>
                <a
                  href={GSE_CONTACT.deskPhoneHref}
                  className="inline-flex items-center gap-1.5 text-[#E5C989] hover:text-white font-mono font-bold tabular-nums"
                >
                  <PhoneCall className="w-3.5 h-3.5 text-[#C59B5F]" aria-hidden="true" />
                  <span>Grand Stage Exits Desk: {GSE_CONTACT.deskPhoneDisplay}</span>
                </a>
                <span className="text-slate-600">|</span>
                <span className="text-slate-400">{GSE_CONTACT.tagline}</span>
              </div>
            </div>
          </div>
        </section>

        {/* VERIFIED 2025/2026 BIZBUYSELL MARKET BENCHMARKS + NATIVE CONFIDENTIAL BUYER INTAKE */}
        <section
          aria-label="2026 Laundromat Market Benchmarks and Confidential Buyer Intake"
          className="bg-[#0A1628] border-b border-[#C59B5F]/30 py-12 sm:py-14"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <BizBuySellBenchmarksCard
              variant="dark"
              showFlyerPreview
              crmIntakeUrl={dynamicCrmIntakeUrl}
            />
            <BuyerIntakeForm sourceRoute={activePath} compact />
          </div>
        </section>

        {/* 3-PILLAR ADVISORY ARCHITECTURE (Dark Navy #0F1E36 + Brushed Gold #C59B5F) */}
        <section
          aria-labelledby="gse-pillars-heading"
          className="bg-[#0F1E36] border-b border-[#C59B5F]/30 py-14 sm:py-18"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#C59B5F]/35 pb-5">
              <div className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#C59B5F]">
                  Checkable Valuation &amp; Exit Mechanics
                </div>
                <h2
                  id="gse-pillars-heading"
                  className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white"
                >
                  How Your Numbers Are Built and Your Privacy Is Protected
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 max-w-md">
                Same published rules as our valuation calculator: &le;20% rent ratio, 18–25% utility check, 10-year transferable lease rule, and 1.25x SBA DSCR.
              </p>
            </div>

            <div className="divide-y divide-[#C59B5F]/30 rounded-xl border border-[#C59B5F]/40 bg-[#0B172B] overflow-hidden">
              {/* PILLAR 01 | MARKET VALUATION */}
              <article className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-4">
                  <div className="aspect-[4/3] rounded-lg overflow-hidden border border-[#C59B5F]/45 bg-[#081121]">
                    <img
                      src={pillarValuationFloorImg}
                      alt="Modern stainless-steel high-spin commercial washers inside an established laundromat"
                      width={800}
                      height={600}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                </div>
                <div className="md:col-span-8 space-y-3">
                  <div className="text-sm sm:text-base font-extrabold tracking-wide">
                    <span className="font-mono text-[#C59B5F]">01</span>
                    <span className="text-[#C59B5F]/60 mx-2">|</span>
                    <span className="text-white uppercase">Market Valuation</span>
                  </div>
                  <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                    SDE &amp; EBITDA multiples, municipal water/utility-to-gross audits, and real estate vs. leasehold pricing—benchmarked against live Census demographics, EIA utility tariffs, and SBA 7(a) 1.25x DSCR limits.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      data-testid="gse-pillar-bov-btn"
                      onClick={syncedBov ? handleSyncFromBovSession : handleLaunchBovCalculator}
                      className="px-4 py-2 rounded-lg bg-[#C59B5F]/15 hover:bg-[#C59B5F] border border-[#C59B5F]/60 text-[#E5C989] hover:text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {syncedBov
                          ? 'Import Your Saved BOV Valuation Into Inquiry'
                          : 'Launch BOV Valuation Calculator'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    {syncedBov && (
                      <button
                        type="button"
                        onClick={handleLaunchBovCalculator}
                        className="text-xs font-semibold text-slate-300 hover:text-white underline cursor-pointer whitespace-nowrap"
                      >
                        Edit Numbers in BOV Tool
                      </button>
                    )}
                  </div>
                </div>
              </article>

              {/* PILLAR 02 | EXIT POSITIONING */}
              <article className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-4">
                  <div className="aspect-[4/3] rounded-lg overflow-hidden border border-[#C59B5F]/45 bg-[#081121]">
                    <img
                      src={pillarExitStorefrontImg}
                      alt="Illuminated modern neighborhood coin laundry storefront at dusk"
                      width={800}
                      height={600}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                </div>
                <div className="md:col-span-8 space-y-3">
                  <div className="text-sm sm:text-base font-extrabold tracking-wide">
                    <span className="font-mono text-[#C59B5F]">02</span>
                    <span className="text-[#C59B5F]/60 mx-2">|</span>
                    <span className="text-white uppercase">Exit Positioning</span>
                  </div>
                  <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                    Lease term alignment (10+ yr SBA 7(a) readiness), clean add-back documentation, and targeted 90-day pre-listing improvements that routinely add{' '}
                    <strong className="text-[#E5C989] font-mono tabular-nums">$50k–$175k+</strong>{' '}
                    to your net exit value before a single buyer tours your floor.
                  </p>
                  <div className="text-xs text-slate-400">
                    Lease extension negotiation · 24-month water-bill verification · Card telemetry &amp; dryer uptime checklist
                  </div>
                </div>
              </article>

              {/* PILLAR 03 | DISCREET EXECUTION */}
              <article className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-4">
                  <div className="aspect-[4/3] rounded-lg overflow-hidden border border-[#C59B5F]/45 bg-[#081121]">
                    <img
                      src={pillarDiscreetPlazaImg}
                      alt="Established freestanding neighborhood laundromat retail plaza"
                      width={800}
                      height={600}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                </div>
                <div className="md:col-span-8 space-y-3">
                  <div className="text-sm sm:text-base font-extrabold tracking-wide">
                    <span className="font-mono text-[#C59B5F]">03</span>
                    <span className="text-[#C59B5F]/60 mx-2">|</span>
                    <span className="text-white uppercase">Discreet Execution</span>
                  </div>
                  <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                    Confidential off-market and selective buyer matching with pre-qualified SBA and cash buyers—strict Mutual NDA gating, zero public address leaks, and zero employee or customer disruption.
                  </p>
                  <div className="text-xs text-slate-400">
                    Proof-of-funds verified buyers · After-hours private tours · Full LOI-to-closing coordination
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* WHAT HAPPENS AFTER YOU SUBMIT — 4-STEP PROCESS & TIMELINE */}
        <section
          aria-labelledby="gse-process-heading"
          className="bg-[#0B172B] border-b border-[#C59B5F]/30 py-14 sm:py-16"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#C59B5F]/30 pb-5">
              <div className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#C59B5F]">
                  What Happens After You Submit
                </div>
                <h2
                  id="gse-process-heading"
                  className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white"
                >
                  Four Steps From Private Inquiry to Closing
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 max-w-md">
                No public listing goes live without your written sign-off, and no buyer receives your street address before signing a Mutual NDA and showing Proof of Funds.
              </p>
            </div>

            <ol className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  step: '01',
                  timing: 'Day 0 · 5 Minutes',
                  title: 'Confidential Intake',
                  detail: (
                    <>
                      Submit city/state, rough gross, SDE, and lease status below or upload a P&amp;L. Your store name and street address stay private—zero contact with staff or landlord.
                    </>
                  ),
                },
                {
                  step: '02',
                  timing: 'Within 24–48 Hours',
                  title: 'Line-Item Recast & Call With Nick',
                  detail: (
                    <>
                      Nicholas Kremers reviews your rent ratio (&le;20% target), utility ratio (18–25% check), 10-yr lease control, and equipment age, then walks through your As-Is vs. Exit-Optimized BOV by phone.
                    </>
                  ),
                },
                {
                  step: '03',
                  timing: 'Days 3–14',
                  title: 'Blind Teaser & NDA + POF Gate',
                  detail: (
                    <>
                      If you choose to sell, we market a blind profile across{' '}
                      <a
                        href="https://www.facebook.com/groups/thelaundromat/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#E5C989] underline underline-offset-2 hover:text-white"
                      >
                        Laundromats For Sale | WashBizHub (84k)
                      </a>
                      ,{' '}
                      <a
                        href="https://www.facebook.com/groups/laundromatforsale/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#E5C989] underline underline-offset-2 hover:text-white"
                      >
                        Marketplace USA (~33k)
                      </a>
                      ,{' '}
                      <a
                        href="https://www.facebook.com/groups/laundromatbuysell/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#E5C989] underline underline-offset-2 hover:text-white"
                      >
                        Growth Strategies
                      </a>
                      , and active buyer mandates. Mutual NDA + Proof of Funds required before address release.
                    </>
                  ),
                },
                {
                  step: '04',
                  timing: 'Weeks 3–10',
                  title: 'After-Hours Tours & 1.25x DSCR Close',
                  detail: (
                    <>
                      Scheduled off-hours walkthroughs, lender-ready SDE/EBITDA package (switching to EBITDA above $1M), SBA 7(a) 1.25x DSCR underwriting, and LOI-to-closing coordination.
                    </>
                  ),
                },
              ].map((item) => (
                <li
                  key={item.step}
                  className="rounded-xl bg-[#0F1E36] border border-slate-700/80 p-5 flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="font-extrabold text-[#C59B5F]">STEP {item.step}</span>
                      <span className="text-slate-400">{item.timing}</span>
                    </div>
                    <h3 className="text-base font-extrabold text-white leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* OPERATOR & BROKER CREDIBILITY BLOCK — WHO CALLS YOU */}
        <section
          aria-labelledby="nick-kremers-heading"
          className="bg-[#0A1628] border-b border-[#C59B5F]/30 py-14 sm:py-16"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="rounded-xl bg-[#0F1E36] border border-[#C59B5F]/50 p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center shadow-xl">
              {/* Executive Broker Emblem + Identity */}
              <div className="lg:col-span-7 flex flex-col sm:flex-row items-start sm:items-center gap-6">
                <div
                  aria-hidden="true"
                  className="w-24 h-24 rounded-full bg-gradient-to-br from-[#162B4D] to-[#081121] border-2 border-[#C59B5F] ring-4 ring-[#C59B5F]/20 flex flex-col items-center justify-center shrink-0 shadow-lg"
                >
                  <span className="text-2xl font-extrabold tracking-tight text-[#E5C989] font-serif">
                    NK
                  </span>
                  <span className="text-[9px] font-mono uppercase tracking-[0.2em] text-[#C59B5F] mt-0.5">
                    Broker
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#C59B5F]">
                    Who Calls You · {GSE_CONTACT.brokerRoleLine}
                  </div>
                  <h2
                    id="nick-kremers-heading"
                    className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white"
                  >
                    Nick Kremers
                  </h2>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    Third-Generation Laundromat Operator, Founder of WashBizHub, Co-Author of{' '}
                    <em className="text-white font-semibold">The Laundromat Doctrine</em> (312-page field manual) with Lawrence &ldquo;Laundromat Larry&rdquo; Larsen, and Commercial Business Broker, Laundromat Specialty at Grand Stage Exits.
                  </p>
                  <div className="text-xs font-mono text-[#E5C989] pt-0.5 tabular-nums">
                    Grand Stage Exits Desk: {GSE_CONTACT.deskPhoneDisplay} | {GSE_CONTACT.tagline}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300 pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[#C59B5F]" aria-hidden="true" />
                      <span>3 Generations of Bare-Concrete Buildouts</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-[#C59B5F]" aria-hidden="true" />
                      <span>Endorsed by Laundromat Larry Larsen</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Direct Contact Action Column */}
              <div className="lg:col-span-5 rounded-xl bg-[#081121] border border-slate-700/80 p-5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#C59B5F]">
                  Grand Stage Exits Desk · {GSE_CONTACT.tagline}
                </div>

                <a
                  href={dynamicCrmIntakeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C59B5F] hover:bg-[#d5ae72] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>Start Official Grand Stage Exits Seller Intake →</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </a>

                <button
                  type="button"
                  data-testid="gse-copy-crm-summary-desk"
                  onClick={handleCopyCrmSummary}
                  className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0F1E36] hover:bg-slate-800 border border-slate-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedCrmSummary ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>BOV Summary Copied for CRM</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-3.5 h-3.5 text-[#C59B5F] shrink-0" aria-hidden="true" />
                      <span>Copy BOV Summary for CRM</span>
                    </>
                  )}
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <a
                    href={GSE_CONTACT.deskPhoneHref}
                    className="min-h-[42px] px-3 py-2 rounded-lg bg-[#0F1E36] hover:bg-slate-800 border border-[#C59B5F]/50 text-[#E5C989] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <PhoneCall className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums">{GSE_CONTACT.deskPhoneDisplay}</span>
                  </a>
                  <a
                    href="mailto:nick@washbizhub.com?subject=Confidential%20Laundromat%20Valuation%20Inquiry"
                    className="min-h-[42px] px-3 py-2 rounded-lg border border-slate-700 hover:border-[#C59B5F]/60 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#C59B5F] shrink-0" aria-hidden="true" />
                    <span>nick@washbizhub.com</span>
                  </a>
                </div>

                <button
                  type="button"
                  onClick={scrollToForm}
                  className="w-full py-1.5 text-xs font-bold text-[#E5C989] hover:text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span>Or Submit Confidential Exit Inquiry Below</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* AI DEAL PACKET VAULT & SPREADSHEET EXPORTER SECTION (DARK NAVY / GOLD) */}
        <section
          aria-label="AI Deal Packet Vault and Plain-English Valuation Audit"
          className="bg-[#0A1628] border-b border-[#C59B5F]/35 py-12 sm:py-14"
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <DealPacketDropzone
              packet={dealPacket}
              onPacketParsed={(pkt) => {
                void handleSellPacketParsed(pkt);
              }}
              onClearPacket={handleClearSellPacket}
              variant="dark"
            />

            {dealPacket && (
              <>
                <BovPlainEnglishVerdict
                  input={liveBovEvaluation.input}
                  result={liveBovEvaluation.result}
                  packet={dealPacket}
                  onRequestBrokerReview={scrollToForm}
                  variant="dark"
                />

                <div className="rounded-xl bg-[#0F1E36] border border-[#C59B5F]/45 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-extrabold text-white">
                      Export Your 4-Tab Excel Underwriting Workbook or Full BOV Report
                    </div>
                    <div className="text-[11px] text-slate-300">
                      Includes Executive BOV Summary, Monthly P&amp;L &amp; Recast SDE, Equipment Replacement Cost, and 10-API Market Audit.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid="sell-export-xlsx-btn"
                      onClick={async () => {
                        setExportNotice('Preparing Excel workbook...');
                        const fn = await downloadBovExcelWorkbookLazy(
                          liveBovEvaluation.input,
                          liveBovEvaluation.result,
                          syncedEnrichment,
                          dealPacket
                        );
                        setExportNotice(`Downloaded ${fn}`);
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#C59B5F] hover:bg-[#d5ae72] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Download Excel (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const fn = await downloadBovCsvLazy(
                          liveBovEvaluation.input,
                          liveBovEvaluation.result,
                          syncedEnrichment,
                          dealPacket
                        );
                        setExportNotice(`Downloaded ${fn}`);
                      }}
                      className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-600 hover:border-[#C59B5F] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Table2 className="w-3.5 h-3.5 text-[#C59B5F]" aria-hidden="true" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const fn = downloadBovDossierPdf(
                          liveBovEvaluation.input,
                          liveBovEvaluation.result,
                          syncedEnrichment
                        );
                        setExportNotice(`Downloaded ${fn}`);
                      }}
                      className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-600 hover:border-[#C59B5F] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <FileDown className="w-3.5 h-3.5 text-[#C59B5F]" aria-hidden="true" />
                      <span>PDF</span>
                    </button>
                  </div>
                </div>
                {exportNotice && (
                  <div className="text-xs font-semibold text-emerald-300">{exportNotice}</div>
                )}
              </>
            )}
          </div>
        </section>

        {/* CONFIDENTIAL VALUATION & LISTING REQUEST FORM (AUTO-SYNCED WITH BOV) */}
        <section
          id="confidential-exit-form"
          ref={formSectionRef}
          aria-labelledby="gse-inquiry-heading"
          className="bg-[#F4F7FA] text-[#0A1628] py-14 sm:py-18"
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left 4 cols: Confidentiality Guarantee + Live Auto-Synced BOV Snapshot */}
              <div className="lg:col-span-4 space-y-5">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#9E7C38]">
                    <Lock className="w-3.5 h-3.5 text-[#C59B5F]" aria-hidden="true" />
                    <span>Strict NDA Confidentiality</span>
                  </div>
                  <h2
                    id="gse-inquiry-heading"
                    className="text-2xl font-extrabold tracking-tight text-[#0A1628]"
                  >
                    Confidential Valuation &amp; Listing Request
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Every submission goes directly to Nick Kremers&rsquo; private brokerage desk—never shared with public listing portals, landlords, or employees.
                  </p>
                </div>

                {/* Straight-Answer Broker Relationship & Commission Disclosure (Decision Point) */}
                <div
                  data-testid="gse-broker-transparency-box"
                  className="rounded-xl bg-white border border-slate-200 p-4 space-y-1.5 shadow-sm"
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#0A1628]">
                    Straight Answer: Broker &amp; Commission Disclosure
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    WashBizHub is independently owned by Nick Kremers, who is also an independently contracted broker with Grand Stage Exits. The BOV and valuation math are free and use the same published rules on every deal; Nick only earns a brokerage commission if you choose to list and close through Grand Stage Exits.
                  </p>
                </div>

                {/* What happens after you submit + who pays */}
                <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2 shadow-sm">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#0A1628]">
                    What happens after you submit
                  </div>
                  <ol className="text-xs text-slate-600 leading-relaxed space-y-1.5 list-none">
                    <li><strong className="text-slate-800">1. Confidential valuation</strong> — free broker opinion of value, no obligation.</li>
                    <li><strong className="text-slate-800">2. NDA data room</strong> — financials shared only with proof-of-funds-verified buyers under NDA; staff and customers never know.</li>
                    <li><strong className="text-slate-800">3. Matched buyers</strong> — shown to qualified buyers from our 84,000-member owner community and buyer registry.</li>
                    <li><strong className="text-slate-800">4. You decide</strong> — accept, counter, or walk. No pressure, ever.</li>
                  </ol>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    You&rsquo;ll hear from Nicholas Kremers, Grand Stage Exits desk: (833) 473-9487 ext. 1008.
                    Confidential, no obligation.
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    <strong className="text-slate-800">Who pays the broker?</strong> If we sell your store
                    through Grand Stage Exits, commission is paid at closing — nothing upfront. The valuation
                    is free either way, and you&rsquo;re never obligated to list.
                  </p>
                </div>

                {/* BOV Snapshot Preview Card (Auto-Attached to Submission only once the seller has entered figures or synced a real BOV session) */}
                {showBovSnapshotCard ? (
                <div className="rounded-xl bg-[#0F1E36] text-white border border-[#C59B5F]/50 p-5 space-y-3.5 shadow-md">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#C59B5F]">
                      {syncedBov ? 'Auto-Synced BOV Snapshot' : 'Your BOV Estimate — Attached When Submitted'}
                    </span>
                    <button
                      type="button"
                      onClick={handleSyncFromBovSession}
                      className="text-[11px] font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>{syncedBov ? 'Re-sync' : 'BOV Tool'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="rounded-lg bg-[#081121] border border-slate-700/80 p-3">
                      <div className="text-[10px] text-slate-400 uppercase">As-Is Target</div>
                      <div className="text-base font-extrabold font-mono text-white tabular-nums mt-0.5">
                        {fmtUsd(liveBovEvaluation.result.asIsTarget)}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {liveBovEvaluation.result.impliedMultiple.toFixed(2)}x SDE
                      </div>
                    </div>
                    <div className="rounded-lg bg-emerald-950/40 border border-emerald-500/35 p-3">
                      <div className="text-[10px] text-emerald-300 uppercase">Exit-Optimized</div>
                      <div className="text-base font-extrabold font-mono text-emerald-300 tabular-nums mt-0.5">
                        {fmtUsd(liveBovEvaluation.result.exitOptimizedTarget)}
                      </div>
                      <div className="text-[10px] font-mono text-emerald-200 tabular-nums">
                        SBA {liveBovEvaluation.result.sbaBankabilityScore}/100
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-300 pt-1 border-t border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span>CLEANBI™ Grade {liveBovEvaluation.result.cleanbiGrade}</span>
                      <span className="font-mono text-[#E5C989] tabular-nums">
                        {fmtCompactUsd(liveBovEvaluation.result.asIsLow)} –{' '}
                        {fmtCompactUsd(liveBovEvaluation.result.asIsHigh)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400">Buyer Pool Reach</span>
                      <span className="font-mono font-bold text-emerald-300 tabular-nums">
                        ~{liveBovEvaluation.result.buyerPoolReach.asIsBuyerPoolPct}% → ~
                        {liveBovEvaluation.result.buyerPoolReach.exitOptimizedBuyerPoolPct}% SBA
                      </span>
                    </div>
                  </div>
                  {bovInputsArePartial && (
                    <p className="text-[10px] text-amber-200/90 leading-snug">{PARTIAL_BOV_SNAPSHOT_DISCLOSURE}</p>
                  )}
                </div>
                ) : (
                <div className="rounded-xl bg-[#0F1E36] text-white border border-slate-700 p-5 space-y-2 shadow-md">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#C59B5F]">
                    No BOV Estimate Attached Yet
                  </span>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Enter your annual gross and cash flow (SDE) in the form, or run the BOV calculator first — your estimate attaches to your inquiry only from figures you actually enter. We never attach sample-store numbers to your store.
                  </p>
                </div>
                )}

                {/* STATE & METRO BUYER-DEMAND BENCHMARKS (modeled — not live buyer counts) */}
                <div
                  data-testid="gse-live-demand-telemetry"
                  className="rounded-xl bg-white border border-slate-200 shadow-sm p-5 space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#9E7C38]">
                      <Activity className="w-3.5 h-3.5 text-[#C59B5F]" aria-hidden="true" />
                      <span>Buyer-Demand Benchmarks (Model)</span>
                    </div>
                    <select
                      aria-label="Select state market demand benchmarks"
                      value={demandTelemetry?.stateCode || resolvedDemandMarket.state}
                      onChange={(e) => setManualDemandState(e.target.value)}
                      className="h-7 px-2 rounded border border-slate-300 bg-[#F8FAFC] text-xs font-mono font-bold text-[#0A1628] cursor-pointer"
                    >
                      {FEATURED_DEMAND_STATES.map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                      {!FEATURED_DEMAND_STATES.includes(
                        (demandTelemetry?.stateCode || resolvedDemandMarket.state) as (typeof FEATURED_DEMAND_STATES)[number]
                      ) && (
                        <option value={demandTelemetry?.stateCode || resolvedDemandMarket.state}>
                          {demandTelemetry?.stateCode || resolvedDemandMarket.state}
                        </option>
                      )}
                    </select>
                  </div>

                  <div className="space-y-0.5">
                    <div className="text-sm font-extrabold text-[#0A1628] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
                      <span>
                        {demandTelemetry?.stateName || `${resolvedDemandMarket.state} Market`} ·{' '}
                        {demandTelemetry?.focusMetro || 'Primary Metro'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug">
                      State market model built from typical closed-sale ranges and SBA lending patterns. These are benchmarks, not a live count of buyers. Where no state model has loaded, the figures shown are national model defaults, not your market's live data.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="col-span-2 rounded-lg bg-[#F8FAFC] border border-slate-200 p-2.5">
                      <div className="text-[10px] font-semibold uppercase text-slate-500">
                        Typical Clearing Multiple (model)
                      </div>
                      <div className="font-mono font-extrabold text-base text-[#0A1628] tabular-nums mt-0.5">
                        {demandTelemetry?.medianMultipleRange ?? '3.6x – 4.6x SDE (national model default)'}
                      </div>
                    </div>

                    <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-2.5">
                      <div className="text-[10px] font-semibold uppercase text-slate-500">
                        SBA-Financed Share (model)
                      </div>
                      <div className="font-mono font-extrabold text-base text-emerald-700 tabular-nums mt-0.5">
                        {demandTelemetry?.sbaEligibleDemandSharePct ?? 84}%{demandTelemetry ? '' : ' (national model default)'}
                      </div>
                    </div>

                    <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-2.5">
                      <div className="text-[10px] font-semibold uppercase text-slate-500">
                        Avg Days to LOI (model)
                      </div>
                      <div className="font-mono font-extrabold text-base text-[#0A1628] tabular-nums mt-0.5">
                        {demandTelemetry?.avgDaysToLoi ?? 34} days{demandTelemetry ? '' : ' (national model default)'}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200 space-y-1 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Active Metro Corridors</span>
                      <span className="font-semibold text-[#1D3461] text-right truncate max-w-[60%]">
                        {(demandTelemetry?.hotMetros ?? ['Dallas–Fort Worth', 'Houston', 'Austin']).slice(0, 3).join(' · ')}{demandTelemetry ? '' : ' (national model default)'}
                      </span>
                    </div>
                    {platformAuditsCount !== null && (
                      <div className="flex items-center justify-between pt-1 text-[10px] text-slate-500">
                        <span>WashBizHub National Underwrites</span>
                        <span className="font-mono font-bold text-[#0A1628] tabular-nums">
                          {platformAuditsCount.toLocaleString()} live audits
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right 8 cols: Clean Validated Form OR Immediate Confirmation Card */}
              <div className="lg:col-span-8">
                {confirmation ? (
                  <div
                    data-testid="gse-inquiry-confirmation"
                    className="rounded-xl bg-[#0F1E36] text-white border border-[#C59B5F]/60 p-6 sm:p-8 space-y-6 shadow-xl"
                  >
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className="w-7 h-7 text-emerald-400 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                          Confidential Inquiry Logged · Ref {confirmation.inquiryId}
                        </div>
                        <h3 className="text-2xl font-extrabold text-white">
                          Your Exit Inquiry Is With Nick Kremers.
                        </h3>
                        <p className="text-sm text-slate-300 leading-relaxed">
                          We have saved your store metrics and attached your BOV/CLEANBI telemetry snapshot privately. Nick reviews every commercial laundry valuation personally within one business day.
                        </p>
                      </div>
                    </div>

                    {confirmation.bovSnapshot && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg bg-[#081121] border border-slate-700/80 p-4 text-xs">
                        <div>
                          <div className="text-slate-400">As-Is BOV Target</div>
                          <div className="font-mono font-extrabold text-white text-base tabular-nums mt-0.5">
                            {fmtUsd(confirmation.bovSnapshot.asIsTarget)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">Exit-Optimized Target</div>
                          <div className="font-mono font-extrabold text-emerald-300 text-base tabular-nums mt-0.5">
                            {fmtUsd(confirmation.bovSnapshot.exitOptimizedTarget)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">SBA Bankability</div>
                          <div className="font-bold text-[#E5C989] mt-0.5">
                            {confirmation.bovSnapshot.sbaBankabilityStatus}
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="rounded-lg bg-[#0B172B] border border-[#C59B5F]/45 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="text-xs font-bold uppercase tracking-wider text-[#C59B5F]">
                          Need Faster Review? Call Grand Stage Exits Desk
                        </div>
                        <div className="text-lg font-extrabold font-mono text-white tabular-nums">
                          {GSE_CONTACT.deskPhoneDisplay}
                        </div>
                        <div className="text-xs text-slate-300">
                          Grand Stage Exits Desk or Email at nick@washbizhub.com
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <a
                          href={GSE_CONTACT.deskPhoneHref}
                          className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C59B5F] hover:bg-[#d5ae72] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Call Grand Stage Exits Desk</span>
                        </a>
                      </div>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSubmit}
                    data-testid="gse-confidential-inquiry-form"
                    className="rounded-xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5"
                  >
                    {formError && (
                      <div
                        role="alert"
                        className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-800"
                      >
                        {formError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="gse-owner-name"
                          className="block text-xs font-bold text-[#0A1628]"
                        >
                          Owner Name *
                        </label>
                        <input
                          id="gse-owner-name"
                          type="text"
                          required
                          autoComplete="name"
                          value={ownerName}
                          onChange={(e) => setOwnerName(e.target.value)}
                          placeholder="Full name"
                          className="w-full h-11 px-3.5 rounded-lg border border-slate-300 focus:border-[#0F1E36] focus:ring-2 focus:ring-[#C59B5F]/40 text-sm text-[#0A1628]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="gse-phone"
                          className="block text-xs font-bold text-[#0A1628]"
                        >
                          Best Phone (for Call/Text) *
                        </label>
                        <input
                          id="gse-phone"
                          type="tel"
                          required
                          autoComplete="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="(555) 234-5678"
                          className="w-full h-11 px-3.5 rounded-lg border border-slate-300 focus:border-[#0F1E36] focus:ring-2 focus:ring-[#C59B5F]/40 text-sm text-[#0A1628]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="gse-email"
                          className="block text-xs font-bold text-[#0A1628]"
                        >
                          Email Address *
                        </label>
                        <input
                          id="gse-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@store.com"
                          className="w-full h-11 px-3.5 rounded-lg border border-slate-300 focus:border-[#0F1E36] focus:ring-2 focus:ring-[#C59B5F]/40 text-sm text-[#0A1628]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="gse-store-location"
                          className="block text-xs font-bold text-[#0A1628]"
                        >
                          Store City/State or Street Address *
                        </label>
                        <input
                          id="gse-store-location"
                          type="text"
                          required
                          value={storeLocation}
                          onChange={(e) => setStoreLocation(e.target.value)}
                          placeholder="e.g., Dallas, TX or exact address"
                          className="w-full h-11 px-3.5 rounded-lg border border-slate-300 focus:border-[#0F1E36] focus:ring-2 focus:ring-[#C59B5F]/40 text-sm text-[#0A1628]"
                        />
                      </div>
                    </div>

                    {/* Annual Gross & Annual Cash Flow (Auto-Populated From BOV Session) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="gse-annual-gross"
                          className="block text-xs font-bold text-[#0A1628]"
                        >
                          Approx. Annual Gross Revenue ($)
                        </label>
                        <input
                          id="gse-annual-gross"
                          type="text"
                          inputMode="numeric"
                          value={annualGross.toLocaleString('en-US')}
                          onChange={(e) => setAnnualGross(parseCurrency(e.target.value))}
                          className="w-full h-11 px-3.5 rounded-lg border border-slate-300 focus:border-[#0F1E36] focus:ring-2 focus:ring-[#C59B5F]/40 font-mono text-sm font-bold text-[#0A1628] tabular-nums"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="gse-annual-cashflow"
                          className="block text-xs font-bold text-[#0A1628]"
                        >
                          Approx. Annual Cash Flow / SDE ($)
                        </label>
                        <input
                          id="gse-annual-cashflow"
                          type="text"
                          inputMode="numeric"
                          value={annualCashFlow.toLocaleString('en-US')}
                          onChange={(e) => setAnnualCashFlow(parseCurrency(e.target.value))}
                          className="w-full h-11 px-3.5 rounded-lg border border-slate-300 focus:border-[#0F1E36] focus:ring-2 focus:ring-[#C59B5F]/40 font-mono text-sm font-bold text-[#0A1628] tabular-nums"
                        />
                      </div>
                    </div>

                    {/* Property Type Selector */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-[#0A1628]">Property Structure</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {[
                          { value: 'leased_store' as const, label: 'Leased Store (Business Only)' },
                          {
                            value: 'store_plus_real_estate' as const,
                            label: 'Store + Real Estate Owned',
                          },
                        ].map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setPropertyType(opt.value)}
                            className={`min-h-[44px] px-4 py-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                              propertyType === opt.value
                                ? 'bg-[#0F1E36] text-[#E5C989] border-[#0F1E36]'
                                : 'bg-[#F8FAFC] text-slate-700 border-slate-300 hover:border-[#0F1E36]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Target Exit Timeline */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-[#0A1628]">Target Exit Timeline</div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {TIMELINE_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setExitTimeline(opt.value)}
                            className={`min-h-[42px] px-2.5 py-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                              exitTimeline === opt.value
                                ? 'bg-[#0F1E36] text-[#E5C989] border-[#0F1E36]'
                                : 'bg-[#F8FAFC] text-slate-700 border-slate-300 hover:border-[#0F1E36]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Confidential Notes */}
                    <div className="space-y-1.5">
                      <label htmlFor="gse-notes" className="block text-xs font-bold text-[#0A1628]">
                        Confidential Notes (Optional)
                      </label>
                      <textarea
                        id="gse-notes"
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Lease renewal timing, equipment age, WDF revenue, or preferred time to speak privately..."
                        className="w-full p-3.5 rounded-lg border border-slate-300 focus:border-[#0F1E36] focus:ring-2 focus:ring-[#C59B5F]/40 text-sm text-[#0A1628]"
                      />
                    </div>

                    <div className="pt-1 space-y-3">
                      <button
                        type="submit"
                        disabled={submitting}
                        data-testid="gse-submit-inquiry-btn"
                        className="w-full min-h-[48px] px-6 py-3 rounded-lg bg-[#0F1E36] hover:bg-[#162B4D] disabled:opacity-60 text-[#E5C989] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4 text-[#C59B5F]" aria-hidden="true" />
                        <span>
                          {submitting
                            ? 'Encrypting & Sending to Nick Kremers...'
                            : 'Submit Confidential Valuation & Exit Request'}
                        </span>
                        <ArrowRight className="w-4 h-4 text-[#C59B5F]" aria-hidden="true" />
                      </button>

                      <p className="text-[11px] text-slate-500 text-center">
                        100% confidential. No obligation, no public listing, and zero contact with your landlord or staff.
                      </p>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* EXIT STRATEGY & CONFIDENTIAL LISTING PLAYBOOKS (LINKS TO /insights/:slug) */}
        <section
          aria-labelledby="gse-exit-guides-heading"
          className="bg-[#0F1E36] border-t border-[#C59B5F]/35 py-12 sm:py-16"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#C59B5F]/30 pb-4">
              <div className="space-y-1">
                <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#C59B5F]">
                  Seller Intelligence Library · Grand Stage Exits
                </div>
                <h2
                  id="gse-exit-guides-heading"
                  className="text-2xl font-extrabold tracking-tight text-white"
                >
                  2026 Exit Strategy &amp; Confidential Listing Guides
                </h2>
              </div>
              <a
                href="/insights"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/insights');
                }}
                className="text-xs font-bold text-[#E5C989] hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Explore All Insights &amp; Playbooks</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SEEDED_BLOG_POSTS.filter((post) =>
                (EXIT_STRATEGY_GUIDE_SLUGS as readonly string[]).includes(post.slug)
              ).map((guide, index) => (
                <a
                  key={guide.slug}
                  href={`/insights/${guide.slug}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(`/insights/${guide.slug}`);
                  }}
                  data-testid={`gse-exit-guide-${guide.slug}`}
                  className="group rounded-xl bg-[#0B172B] border border-[#C59B5F]/35 hover:border-[#C59B5F] p-5 flex flex-col justify-between gap-3 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-[#C59B5F] font-bold uppercase tracking-wider">
                        Playbook 0{index + 1} · {guide.category}
                      </span>
                      <span className="text-slate-400">{guide.readTimeMinutes} min read</span>
                    </div>
                    <h3 className="text-base font-extrabold text-white group-hover:text-[#E5C989] transition-colors leading-snug">
                      {guide.title}
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                      {guide.excerpt}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs font-bold text-[#E5C989]">
                    <span>Read Complete Guide</span>
                    <ArrowRight
                      className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform"
                      aria-hidden="true"
                    />
                  </div>
                </a>
              ))}
            </div>
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
