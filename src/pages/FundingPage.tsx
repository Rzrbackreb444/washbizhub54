import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  DollarSign,
  FileText,
  Landmark,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import Header from '../components/Header';
import { BrandedPrice } from '../components/BrandedPrice';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import DirectAnswerBox from '../components/DirectAnswerBox';
import FacilityEngineeringSuite from '../components/FacilityEngineeringSuite';
import {
  DAVID_ALLEN_CAPITAL_LINK,
  MYPARTNER_AFFILIATE_LINK,
} from '../data/funding-types';
import { PARTNER_LINKS } from '../data/equipment-database-2025';
import { SEO_METADATA } from '../config/seoMetadata';
import { FUNDING_AEO_FAQS } from '../lib/seo-schemas';
import { useActiveDeal } from '../context/ActiveDealContext';
import {
  FUNDING_CREDIT_TIERS,
  FUNDING_PURPOSES,
  fundingInquirySchema,
  resolveFundingPartnerDealValue,
  type FundingCreditTier,
  type FundingPurpose,
} from '../../shared/schemas/fundingInquiry';
import { recordFundingPartnerClickBeacon } from '../lib/site-analytics';
import { parseFundingQueryParams } from '../utils/fundingPrefill';

export interface FundingPageProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
  emailVerified?: boolean;
  userRole?: string | null;
}

interface PartnerCardSpec {
  id: string;
  name: string;
  badge: string;
  summary: string;
  highlights: string[];
  ctaLabel: string;
  outboundUrl?: string;
  introMode?: 'direct_apply' | 'warm_desk_sla';
  slaNote?: string;
  defaultPurpose: FundingPurpose;
}

const SBA_ACQUISITION_PARTNERS: readonly PartnerCardSpec[] = [
  {
    id: 'south-end-capital',
    name: 'South End Capital',
    badge: 'Direct Partner Portal',
    summary:
      'Fast SBA 7(a), SBA 504, and commercial real estate & business acquisition capital built for cash-flowing laundromat transactions.',
    highlights: [
      'SBA 7(a) business-only & 25-yr real estate included loans',
      'Streamlined soft-pull pre-qualification & fast term sheets',
      'Direct referral link pre-tagged to WashBizHub underwriting',
    ],
    ctaLabel: 'Apply with South End Capital',
    outboundUrl: 'https://southendcapital.com/?rp=RP020811',
    defaultPurpose: 'Acquisition',
  },
  {
    id: 'rok-financial',
    name: 'MyPartner / ROK Financial',
    badge: 'Direct Partner Portal',
    summary:
      'Commercial acquisition financing, SBA 7(a) & 504 placement, equipment loans, and revolving business lines of credit across a multi-lender marketplace.',
    highlights: [
      'Compare SBA, term loans & equipment financing in one soft-pull flow',
      'Business lines of credit for card upgrades & working reserves',
      'Direct WashBizHub MyPartner.io referral portal',
    ],
    ctaLabel: 'Apply via MyPartner Portal',
    outboundUrl: MYPARTNER_AFFILIATE_LINK,
    defaultPurpose: 'Acquisition',
  },
  {
    id: 'preferred-funding-group',
    name: 'Preferred Funding Group',
    badge: 'Direct Application',
    summary:
      'Flexible laundromat acquisition financing and credit-line capital designed for buyers bridging down payments, seller-carry structures, or credit builds.',
    highlights: [
      'Alternative acquisition capital when bank timelines are tight',
      'Flexible structures for first-time buyers and turnaround mats',
      'Direct laundromat financing application form',
    ],
    ctaLabel: 'Apply with Preferred Funding',
    outboundUrl: PARTNER_LINKS.preferredFunding,
    defaultPurpose: 'Acquisition',
  },
];

const WORKING_CAPITAL_EQUIPMENT_PARTNERS: readonly PartnerCardSpec[] = [
  {
    id: 'david-allen-capital',
    name: 'David Allen Capital (DAC)',
    badge: 'Direct Partner Portal',
    summary:
      'Rapid business funding and working capital lines for existing operators covering lease deposits, store refreshes, or urgent boiler & HVAC repairs.',
    highlights: [
      'Fast 24–72 hour approval based on store monthly gross deposits',
      'Bridge capital for WDF expansion or utility deposit reserves',
      'Direct WashBizHub partner portal — zero bank bottlenecks',
    ],
    ctaLabel: 'Apply with David Allen Capital',
    outboundUrl: DAVID_ALLEN_CAPITAL_LINK,
    defaultPurpose: 'Working Capital',
  },
  {
    id: 'equipment-financing-mypartner',
    name: 'Commercial Equipment Financing',
    badge: 'Up to 100% Financing',
    summary:
      'Dedicated washer-extractor, stack dryer, and card-system equipment loans with 24–84 month terms and Section 179 bonus depreciation eligibility.',
    highlights: [
      'Finance commercial washers, dryers, changers & payment systems',
      'Machines serve as collateral with fast 24–48 hour approvals',
      'Preserve cash reserves while modernizing store efficiency',
    ],
    ctaLabel: 'Check Equipment Financing Offers',
    outboundUrl: MYPARTNER_AFFILIATE_LINK,
    defaultPurpose: 'Equipment',
  },
  {
    id: 'advance-funds-network',
    name: 'Advance Funds Network',
    badge: 'Warm-Desk Priority Intro (24h SLA)',
    summary:
      'Short-term expansion, bridge capital, and rapid liquidity programs built for multi-store operators seizing time-sensitive opportunities.',
    highlights: [
      'Short-term bridge liquidity for multi-store acquisitions',
      'Rapid underwriting for remodel & cosmetic storefront upgrades',
      'Warm-Desk Priority Intro (24h SLA) — personally routed to underwriting',
    ],
    ctaLabel: 'Request Warm-Desk Priority Intro',
    introMode: 'warm_desk_sla',
    slaNote: 'Warm-Desk Priority Intro (24h SLA) · Direct handoff via Nick Kremers',
    defaultPurpose: 'Working Capital',
  },
];

function fmtUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

export default function FundingPage({
  onNavigate,
  isAdmin = false,
  userEmail = null,
  emailVerified = false,
  userRole = null,
}: FundingPageProps) {
  const {
    syncedLocation,
    simProInput,
    pricing,
    canonicalBovResult,
    isExample,
    exampleLabel,
    financialsConfirmed,
  } = useActiveDeal();

  const queryPrefill = useMemo(
    () =>
      parseFundingQueryParams(
        typeof window !== 'undefined' ? window.location.search : ''
      ),
    []
  );

  const canonicalTarget =
    canonicalBovResult?.valuationReady && canonicalBovResult.asIsTarget > 0
      ? Math.round(canonicalBovResult.asIsTarget)
      : 0;
  const canonicalSbaSupport =
    canonicalBovResult?.valuationReady &&
    canonicalBovResult.dscrMathAudit.dscrSupportablePurchasePriceUsd > 0
      ? Math.round(canonicalBovResult.dscrMathAudit.dscrSupportablePurchasePriceUsd)
      : 0;

  const activeAskingPrice = Math.max(
    0,
    Math.round(
      queryPrefill.price ??
        (simProInput.askingPrice > 0 ? simProInput.askingPrice : canonicalTarget)
    )
  );
  // CANONICAL ONLY: the funding strip must never fall back to the analyzer's
  // maxSbaBankableOffer — that fallback is what put the invented $541,031 on this
  // strip while the calculator's canonical SBA support was $271,000. When no
  // canonical BOV result exists, the strip shows no SBA figure (0) rather than
  // substituting a number from a different engine.
  const activeMaxSbaLoan = Math.max(0, Math.round(canonicalSbaSupport));

  const hasActiveDeal = Boolean(
    queryPrefill.hasPrefill ||
      (canonicalBovResult?.valuationReady && canonicalTarget > 0) ||
      (isExample && activeAskingPrice > 0) ||
      (financialsConfirmed && (activeAskingPrice > 0 || activeMaxSbaLoan > 0)) ||
      (Boolean(syncedLocation?.address) && (activeAskingPrice > 0 || activeMaxSbaLoan > 0))
  );

  const activePropertyLabel =
    queryPrefill.address ||
    (canonicalBovResult?.valuationReady ? canonicalBovResult.locationLabel : '') ||
    syncedLocation?.address ||
    simProInput.propertyLabel?.trim() ||
    'Active Deal Model';
  const activeRetoolCapex = Math.max(
    0,
    Math.round(
      queryPrefill.purpose === 'Equipment' && queryPrefill.price
        ? queryPrefill.price
        : pricing.equipmentValuation.fiveYearRetoolCapexLiability || 0
    )
  );

  // Modal state (auto-pre-filled when deep-linked via /funding?address=...&price=...&type=...)
  const [modalOpen, setModalOpen] = useState<boolean>(queryPrefill.hasPrefill);
  const [partnerTag, setPartnerTag] = useState<string>(
    queryPrefill.hasPrefill ? queryPrefill.partnerTag : 'General Lender Match'
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState(userEmail ?? '');
  const [phone, setPhone] = useState('');
  const [targetAmount, setTargetAmount] = useState<string>(
    queryPrefill.price ? String(queryPrefill.price) : ''
  );
  const [purpose, setPurpose] = useState<FundingPurpose>(
    queryPrefill.purpose ?? 'Acquisition'
  );
  const [creditTier, setCreditTier] = useState<FundingCreditTier>('720+ (Excellent)');
  const [notes, setNotes] = useState<string>(
    queryPrefill.address
      ? `Deal Analyzer Pre-Fill — Property: ${queryPrefill.address}${
          queryPrefill.purpose === 'Equipment'
            ? ' (Dexter / Continental Retool & Equipment Financing)'
            : ' (SBA 7(a) / Acquisition Financing)'
        }`
      : ''
  );

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] = useState<{
    inquiryId: string;
    partnerTag: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (userEmail) {
      setEmail((prev) => (prev ? prev : userEmail));
    }
  }, [userEmail]);

  useEffect(() => {
    if (!modalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setModalOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    const timer = window.setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
    return () => window.clearTimeout(timer);
  }, []);

  const suggestedTargetAmount = useMemo(() => {
    if (purpose === 'Retool' || purpose === 'Equipment') {
      return activeRetoolCapex >= 5_000 ? activeRetoolCapex : 150_000;
    }
    if (purpose === 'Working Capital') {
      return 75_000;
    }
    if (activeMaxSbaLoan >= 5_000) return activeMaxSbaLoan;
    if (activeAskingPrice >= 5_000) return Math.round(activeAskingPrice * 0.85);
    return 350_000;
  }, [purpose, activeMaxSbaLoan, activeAskingPrice, activeRetoolCapex]);

  function openInquiryModal(
    selectedPartner: string,
    defaultPurpose: FundingPurpose = 'Acquisition',
    overrideAmount?: number,
    overrideNotes?: string
  ) {
    setPartnerTag(selectedPartner);
    setPurpose(defaultPurpose);
    setSubmitError(null);
    setSubmittedRecord(null);

    // NO INVENTED FIGURES: the target amount is pre-filled ONLY from a real
    // figure — an explicit override, the active deal's computed retool CapEx,
    // its canonical SBA support, or 85% of its real asking price. When no such
    // figure exists the field starts EMPTY; typical amounts live only in the
    // input's placeholder/helper text (suggestedTargetAmount), never as a value.
    const realPrefillAmount =
      overrideAmount && overrideAmount >= 5_000
        ? Math.round(overrideAmount)
        : defaultPurpose === 'Retool' || defaultPurpose === 'Equipment'
          ? activeRetoolCapex >= 5_000
            ? activeRetoolCapex
            : null
          : defaultPurpose === 'Working Capital'
            ? null
            : activeMaxSbaLoan >= 5_000
              ? activeMaxSbaLoan
              : activeAskingPrice >= 5_000
                ? Math.round(activeAskingPrice * 0.85)
                : null;

    setTargetAmount(realPrefillAmount ? String(realPrefillAmount) : '');
    if (overrideNotes !== undefined) {
      setNotes(overrideNotes);
    }
    setModalOpen(true);
  }

  async function handleSubmitInquiry(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const numericAmount = Number(String(targetAmount).replace(/[^0-9.]/g, ''));
    const candidatePayload = {
      partnerTag,
      name,
      email,
      phone,
      targetAmount: numericAmount,
      purpose,
      creditTier,
      notes,
      propertyLabel: hasActiveDeal ? activePropertyLabel : '',
      activeAskingPrice: hasActiveDeal ? activeAskingPrice : undefined,
      activeMaxSbaLoan: hasActiveDeal ? activeMaxSbaLoan : undefined,
      activeRetoolCapex: hasActiveDeal ? activeRetoolCapex : undefined,
    };

    const validated = fundingInquirySchema.safeParse(candidatePayload);
    if (!validated.success) {
      setSubmitError(validated.error.issues[0]?.message || 'Please check all required fields.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/funding/inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validated.data),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        inquiryId?: string;
        partnerTag?: string;
        message?: string;
        error?: string;
      };

      if (!resp.ok || !data.ok) {
        setSubmitError(
          data.error ||
            'Unable to submit your funding inquiry right now. Please retry or email nick@washbizhub.com.'
        );
        return;
      }

      setSubmittedRecord({
        inquiryId: data.inquiryId || 'submitted',
        partnerTag: data.partnerTag || partnerTag,
        message:
          data.message ||
          `Your ${partnerTag} request has been logged and routed for direct introduction.`,
      });
      setNotes('');
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Network error while submitting your inquiry. Please check your connection and retry.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleDirectApplyClick(partner: PartnerCardSpec) {
    const dealValue = resolveFundingPartnerDealValue({
      hasActiveDeal,
      defaultPurpose: partner.defaultPurpose,
      activeAskingPrice,
      activeMaxSbaLoan,
      activeRetoolCapex,
    });
    const source =
      typeof window !== 'undefined' ? window.location.pathname || '/funding' : '/funding';
    recordFundingPartnerClickBeacon({
      partnerId: partner.id,
      dealValue,
      source,
    });
  }

  function renderPartnerCard(partner: PartnerCardSpec) {
    const isWarmDeskSla = partner.introMode === 'warm_desk_sla' || !partner.outboundUrl;

    return (
      <article
        key={partner.id}
        data-testid={`partner-card-${partner.id}`}
        className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/55 p-5 flex flex-col justify-between gap-5 transition-colors shadow-lg"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="text-lg font-extrabold text-white tracking-tight leading-snug">
              {partner.name}
            </h3>
            <span
              data-testid={`partner-badge-${partner.id}`}
              className={
                isWarmDeskSla
                  ? 'px-2 py-0.5 rounded border border-emerald-400/45 bg-emerald-500/15 text-emerald-200 text-[10px] font-mono font-bold uppercase whitespace-nowrap shrink-0'
                  : 'px-2 py-0.5 rounded border border-[#C8A661]/40 bg-[#C8A661]/10 text-[#E5C989] text-[10px] font-mono font-bold uppercase whitespace-nowrap shrink-0'
              }
            >
              {partner.badge}
            </span>
          </div>

          <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed">
            {partner.summary}
          </p>

          <ul className="space-y-1.5 pt-1">
            {partner.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2 text-xs text-slate-400">
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[#C8A661] mt-1.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="pt-2 border-t border-slate-800/90 space-y-2">
          {partner.outboundUrl ? (
            <>
              <a
                href={partner.outboundUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={`partner-cta-${partner.id}`}
                onClick={() => handleDirectApplyClick(partner)}
                onAuxClick={(e) => {
                  if (e.button === 1) handleDirectApplyClick(partner);
                }}
                className="w-full min-h-[42px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs sm:text-[13px] font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <span>{partner.ctaLabel}</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => openInquiryModal(partner.name, partner.defaultPurpose)}
                className="w-full py-1 text-[11px] font-medium text-slate-400 hover:text-[#E5C989] transition-colors cursor-pointer"
              >
                Prefer a warm intro from Nick? Request desk match →
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                data-testid={`partner-cta-${partner.id}`}
                onClick={() => openInquiryModal(partner.name, partner.defaultPurpose)}
                className="w-full min-h-[42px] px-4 py-2.5 rounded-lg bg-[#162542] hover:bg-[#1e3257] border border-[#C8A661] text-white text-xs sm:text-[13px] font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <Clock className="w-4 h-4 text-[#E5C989] shrink-0" aria-hidden="true" />
                <span>{partner.ctaLabel}</span>
              </button>
              <div
                data-testid={`partner-sla-note-${partner.id}`}
                className="w-full py-1 text-center text-[11px] font-medium text-emerald-300/90"
              >
                {partner.slaNote || 'Warm-Desk Priority Intro (24h SLA) · Direct lender handoff'}
              </div>
            </>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#07101F] text-white">
      <Header
        activePath="/funding"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
        {/* Deal-Aware Context Bar (from ActiveDealContext) */}
        {hasActiveDeal && (
          <section
            aria-label="Active Deal Financing Context"
            data-testid="funding-deal-context-bar"
            className="rounded-xl bg-[#0A1628] border border-[#C8A661]/55 px-4 sm:px-5 py-4 shadow-lg"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Active Deal Synced</span>
                  {!queryPrefill.hasPrefill && isExample && (
                    <span className="rounded bg-amber-300 px-1.5 py-0.5 text-[9px] font-extrabold text-[#0A1628]">
                      {exampleLabel || 'EXAMPLE STORE'}
                    </span>
                  )}
                </div>
                <div className="text-sm font-bold text-white truncate">
                  {activePropertyLabel}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-5 shrink-0">
                {activeAskingPrice > 0 && (
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Asking Price
                  </div>
                  <div
                    data-testid="funding-active-asking-price"
                    className="text-[13px] sm:text-base font-extrabold font-mono tabular-nums text-white truncate"
                  >
                    {fmtUsd(activeAskingPrice)}
                  </div>
                </div>
                )}
                {activeMaxSbaLoan > 0 && (
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    SBA 1.25x Support
                  </div>
                  <div
                    data-testid="funding-active-sba-support"
                    className="text-[13px] sm:text-base font-extrabold font-mono tabular-nums text-[#E5C989] truncate"
                  >
                    {fmtUsd(activeMaxSbaLoan)}
                  </div>
                </div>
                )}
                {activeRetoolCapex > 0 && (
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Est. Retool CapEx
                  </div>
                  <div className="text-[13px] sm:text-base font-extrabold font-mono tabular-nums text-slate-200 truncate">
                    {fmtUsd(activeRetoolCapex)}
                  </div>
                </div>
                )}
              </div>

              <button
                type="button"
                data-testid="funding-back-to-analyzer"
                onClick={() => onNavigate('/laundromat-valuation-calculator')}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-700 hover:border-[#C8A661] bg-[#0F172A] hover:bg-[#16233B] text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Valuation Calculator</span>
              </button>
            </div>
          </section>
        )}

        {/* Hero Section */}
        <section className="rounded-2xl bg-gradient-to-br from-[#0A1628] via-[#0F172A] to-[#0A1628] border border-slate-800 p-6 sm:p-8 lg:p-10 space-y-6 shadow-xl">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-3xl">
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                <Landmark className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Commercial Laundromat Funding Hub</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                SBA 7(a) Acquisitions, Working Capital &amp; Commercial Equipment Financing
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                Direct relationships vetted for commercial laundromat acquisitions, store retools, and operator working capital. Apply straight through partner portals or submit one underwriting brief to get matched with the right lender.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0">
              <button
                type="button"
                data-testid="funding-match-lender-btn"
                onClick={() => openInquiryModal('General Lender Match', 'Acquisition')}
                className="min-h-[46px] px-5 py-3 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors shadow-md cursor-pointer"
              >
                <DollarSign className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Match Me With a Lender</span>
              </button>
              <a
                href="#mechanical-sizing"
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#16233B] border border-slate-700 hover:border-[#C8A661] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
              >
                <Wrench className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                <span>Mechanical &amp; Utility Sizing Suite</span>
              </a>
              <div className="inline-flex items-center justify-center gap-1.5 text-[11px] text-slate-400 font-mono">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Direct Partner Portals · SBA 7(a) &amp; Working Capital</span>
              </div>
            </div>
          </div>
        </section>

        {/* AEO Direct Answer Box for Google Featured Snippets & AI Engines */}
        {SEO_METADATA.funding.directAnswer && (
          <DirectAnswerBox
            tone="dark"
            heading={SEO_METADATA.funding.directAnswerHeading}
            summary={SEO_METADATA.funding.directAnswer}
          />
        )}

        {/* Section 1: SBA 7(a) & Acquisition Financing */}
        <section aria-labelledby="section-sba-acquisition" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-2 border-b border-slate-800">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>01 · Acquisitions &amp; Real Estate</span>
              </div>
              <h2 id="section-sba-acquisition" className="text-xl sm:text-2xl font-extrabold text-white">
                SBA 7(a) &amp; Acquisition Financing
              </h2>
            </div>
            <p className="text-xs text-slate-400 max-w-md">
              10-year business-only loans and 25-year real-estate-included SBA stacks anchored to 1.25x DSCR.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {SBA_ACQUISITION_PARTNERS.map(renderPartnerCard)}
          </div>
        </section>

        {/* Section 2: Working Capital, Bridge & Equipment Financing */}
        <section aria-labelledby="section-working-capital" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-2 border-b border-slate-800">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                <Banknote className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>02 · Liquidity, Bridge &amp; Equipment Financing</span>
              </div>
              <h2 id="section-working-capital" className="text-xl sm:text-2xl font-extrabold text-white">
                Working Capital &amp; Commercial Equipment Financing
              </h2>
            </div>
            <p className="text-xs text-slate-400 max-w-md">
              Fast working liquidity, 24–84 month washer/dryer equipment loans, and bridge capital without 60-day bank delays.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {WORKING_CAPITAL_EQUIPMENT_PARTNERS.map(renderPartnerCard)}
          </div>
        </section>

        {/* Section 3: Pre-Buildout & Retool Mechanical Engineering Suite */}
        <section
          id="mechanical-sizing"
          aria-labelledby="section-mechanical-sizing"
          className="space-y-4 scroll-mt-24"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-2 border-b border-slate-800">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>03 · Pre-Buildout &amp; Retool Engineering</span>
              </div>
              <h2 id="section-mechanical-sizing" className="text-xl sm:text-2xl font-extrabold text-white">
                Mechanical Sizing: Water Heaters, Exhaust, Gas &amp; Concrete Specs
              </h2>
            </div>
            <p className="text-xs text-slate-400 max-w-md">
              Verify tankless BTU load, dryer make-up air, slab thickness, and agitator replacement ROI before finalizing equipment quotes.
            </p>
          </div>
          <FacilityEngineeringSuite
            compactHeader
            onNavigate={onNavigate}
            isAdmin={isAdmin}
            userEmail={userEmail}
            emailVerified={emailVerified}
            userRole={userRole}
            onRequestEquipmentQuote={() =>
              openInquiryModal('Equipment Financing Desk', 'Retool')
            }
          />
        </section>

        {/* Cross-Sell: Lender-Ready SBA Business Plan & Operator Template Vault */}
        <section
          aria-labelledby="funding-templates-cross-sell"
          className="rounded-xl bg-[#0A1628] border border-[#C8A661]/55 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-xl"
        >
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Walk Into Underwriting Prepared · Instant PDF Workbooks</span>
            </div>
            <h2
              id="funding-templates-cross-sell"
              className="text-lg sm:text-xl font-extrabold text-white"
            >
              Need an SBA 7(a) Business Plan, Startup Budget, or Equipment Floor Plan?
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Lenders approve clean packages faster. Download the fillable <strong className="text-white">Business Plan &amp; Loan Proposal Master (<BrandedPrice>$49</BrandedPrice>)</strong> or get all 3 operator workbooks (53 pages) inside the <strong className="text-[#E5C989]">Complete Operator Template Vault (<BrandedPrice>$99</BrandedPrice> — Save $28)</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              data-testid="funding-templates-cta"
              onClick={() => onNavigate('/templates')}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <span>Explore SBA Templates (<BrandedPrice>$39–$99</BrandedPrice>)</span>
              <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* Visible Funding & Equipment FAQs Matching FAQPage JSON-LD 1:1 */}
        <section
          aria-labelledby="funding-faq-heading"
          className="rounded-2xl bg-[#0A1628] border border-slate-800 p-6 sm:p-8 space-y-5"
        >
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
              SBA 7(a) &amp; Commercial Equipment FAQ
            </div>
            <h2 id="funding-faq-heading" className="text-xl sm:text-2xl font-extrabold text-white">
              Laundromat Financing &amp; Retool Funding Questions
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {FUNDING_AEO_FAQS.map((faq) => (
              <article
                key={faq.question}
                className="rounded-xl bg-[#0F172A] border border-slate-800 p-5 space-y-2"
              >
                <h3 className="text-sm font-bold text-white leading-snug">{faq.question}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{faq.answer}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />

      {/* Quick "Match Me With a Lender" Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="funding-modal-title"
          data-testid="funding-inquiry-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
        >
          <div
            className="fixed inset-0 bg-[#040914]/80 backdrop-blur-sm"
            onClick={() => setModalOpen(false)}
            aria-hidden="true"
          />

          <div className="relative z-10 w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl bg-[#0A1628] border border-slate-700 shadow-2xl text-white">
            <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3 sticky top-0 bg-[#0A1628] z-10">
              <div className="space-y-1 min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-[#C8A661]/50 bg-[#C8A661]/15 text-[#E5C989] text-[10px] font-mono font-bold uppercase">
                  <span>Partner Tag: {partnerTag}</span>
                </div>
                <h2 id="funding-modal-title" className="text-lg font-extrabold text-white">
                  {partnerTag === 'Equipment Financing Desk'
                    ? 'Request Commercial Equipment Financing'
                    : partnerTag === 'Advance Funds Network'
                      ? 'Warm-Desk Priority Intro (24h SLA)'
                      : 'Match Me With a Commercial Lender'}
                </h2>
                {partnerTag === 'Advance Funds Network' && (
                  <p className="text-[11px] text-emerald-300 flex items-center gap-1.5 pt-0.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Warm-Desk Priority Intro (24h SLA) — routed directly to underwriting within 24 hours.
                    </span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close funding inquiry modal"
                className="min-h-[36px] min-w-[36px] rounded-md border border-slate-700 bg-[#0F172A] text-slate-300 hover:text-white flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5">
              {submittedRecord ? (
                <div
                  data-testid="funding-inquiry-success"
                  className="rounded-lg bg-emerald-950/40 border border-emerald-500/45 p-5 space-y-4 text-center"
                >
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" aria-hidden="true" />
                  <div className="space-y-1.5">
                    <h3 className="text-base font-extrabold text-white">
                      Inquiry Routed ({submittedRecord.partnerTag})
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {submittedRecord.message}
                    </p>
                    <p className="text-[11px] font-mono text-emerald-300">
                      Reference ID: {submittedRecord.inquiryId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[40px] px-5 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold"
                  >
                    Done
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleSubmitInquiry(e)} className="space-y-4" noValidate>
                  {hasActiveDeal && (
                    <div className="rounded-lg bg-[#0F172A] border border-slate-800 px-3.5 py-2.5 text-[11px] text-slate-300 flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate">
                        Deal Context: <strong className="text-white">{activePropertyLabel}</strong>
                      </span>
                      {activeMaxSbaLoan > 0 && (
                        <span className="font-mono text-[#E5C989] shrink-0">
                          SBA Max {fmtUsd(activeMaxSbaLoan)}
                        </span>
                      )}
                    </div>
                  )}

                  {submitError && (
                    <div
                      role="alert"
                      data-testid="funding-inquiry-error"
                      className="rounded-lg bg-red-950/60 border border-red-500/45 p-3 text-xs text-red-200 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-300">Full Name *</span>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-300">Email *</span>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="operator@domain.com"
                        className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-300">Phone *</span>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(555) 234-5678"
                        className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-300">
                        Target Funding Amount ($) *
                      </span>
                      <input
                        type="number"
                        min={5000}
                        max={50000000}
                        step={5000}
                        required
                        value={targetAmount}
                        onChange={(e) => setTargetAmount(e.target.value)}
                        placeholder={String(suggestedTargetAmount)}
                        className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm font-mono text-white placeholder:text-slate-500"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-300">Purpose *</span>
                      <select
                        value={purpose}
                        onChange={(e) => setPurpose(e.target.value as FundingPurpose)}
                        className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white"
                      >
                        {FUNDING_PURPOSES.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-300">Credit Tier *</span>
                      <select
                        value={creditTier}
                        onChange={(e) => setCreditTier(e.target.value as FundingCreditTier)}
                        className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white"
                      >
                        {FUNDING_CREDIT_TIERS.map((tier) => (
                          <option key={tier} value={tier}>
                            {tier}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-300">
                      Deal Details / Notes (Optional)
                    </span>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="City/state, liquid down payment available, real estate included, or equipment brand preference..."
                      className="w-full p-3 rounded-lg bg-[#0F172A] border border-slate-700 focus:border-[#C8A661] focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                  </label>

                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      data-testid="funding-inquiry-submit"
                      disabled={submitting}
                      className="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-60 text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                      <span>
                        {submitting
                          ? 'Sending Request...'
                          : partnerTag === 'Equipment Financing Desk'
                            ? 'Submit Equipment Financing Request'
                            : partnerTag === 'Advance Funds Network'
                              ? 'Request Warm-Desk Priority Intro'
                              : 'Submit Lender Request'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
