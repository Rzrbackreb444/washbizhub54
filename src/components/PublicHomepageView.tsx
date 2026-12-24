import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  Coins,
  Columns3,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  Lock,
  Mail,
  Quote,
  ShieldCheck,
  X,
} from 'lucide-react';
import PlacesAddressInput from './PlacesAddressInput';
import WasherLoader from './WasherLoader';
import { BrandedPrice } from './BrandedPrice';
import ThreeDoorSelectorBand from './ThreeDoorSelectorBand';
import HeroUnderwritingWorkbench, {
  HERO_OFFER_REDUCER_FLAGS,
} from './HeroUnderwritingWorkbench';
import GrandStageIntakeLink from './GrandStageIntakeLink';
import PublicMegaMenuHeader from './PublicMegaMenuHeader';
import GlobalPublicFooter from './GlobalPublicFooter';
import type { VerifiedSubscriptionPayload } from './ProPaywallModal';
import DataConfidencePill from './DataConfidencePill';
import LiveIntelBadgesStrip from './LiveIntelBadgesStrip';
import DealAdvisorPanel from './DealAdvisorPanel';
import UnderwritingProgressDeck from './UnderwritingProgressDeck';
import ContextualDealActionBar from './ContextualDealActionBar';
import ZeroParalysisPricingSection from './ZeroParalysisPricingSection';
import {
  GatedActionPlanCard,
  PlainEnglishMetricGrid,
  PlainEnglishVerdictBox,
} from './PlainEnglishCallout';
import CompetitorIntelligencePanel from './CompetitorIntelligencePanel';
import { translateCleanbiResult } from '../engines/plain-english-translator';
import { analyzeCompetitorIntelligence } from '../engines/competitor-intelligence';
import {
  isKnownExampleAddress,
  normalizeBovAddressKey,
} from '../engines/bov-valuation-engine';

import { lazyWithRetry } from '../utils/lazyWithRetry';

const LaundromatCompetitorMap = lazyWithRetry(() => import('./LaundromatCompetitorMap'));
const ProPaywallModal = lazyWithRetry(() => import('./ProPaywallModal'));
const StoreComparisonDrawer = lazyWithRetry(() => import('./StoreComparisonDrawer'));
const PdfPacketUnlockModal = lazyWithRetry(() => import('./PdfPacketUnlockModal'));
import {
  buildUnderwritingPdfPayload,
  downloadUnderwritingPacketPdf,
  hasUnderwritingPdfAccess,
} from '../lib/pdfExport';
import type { ComparedStoreRecord } from '../utils/comparedStores';
import { useActiveDeal } from '../context/ActiveDealContext';
import { useCredits } from '../context/CreditsContext';
import type { LatLngPoint, NearbyLaundromat, ResolvedPlaceSelection } from '../lib/google-maps';
import type { CleanbiLiveLookupResponse } from '../types/cleanbi-live';
import heroLaundryPhoto from '../assets/images/hero_modern_laundromat_1795800244776.webp';
import {
  buildFunnelHandoffUrl,
  readFunnelHandoffSession,
  saveFunnelHandoffSession,
  type PreviewTrapId,
} from '../lib/funnel-handoff';
import {
  HOMEPAGE_FAQS,
  LARRY_LARSEN_ENDORSEMENT,
  LEGAL_COPY,
  PROVEN_CASE_STUDIES,
  SCORE_NAME,
  type ProvenCaseStudy,
} from '../config/brand-constants';
import {
  isTemplateTierId,
  PRICING_TIERS,
  type PricingTierId,
} from '../config/pricing';
import {
  evaluateAddressFreeGrade,
  type FreeGradeResult,
} from '../engines/cleanbi-free-grade';
import {
  evaluateCleanbiGate,
  readLocalCleanbiQuota,
  TOTAL_FREE_GRADE_LIMIT,
  writeLocalCleanbiQuota,
  type CleanbiGateDecision,
  type LocalCleanbiQuotaState,
} from '../engines/cleanbi-gate';
import { buildDealBookingUrl } from '../engines/store-comparison-engine';
import {
  evaluateProAccess,
  FREE_HOMEPAGE_ASKING_PRICE_CAP,
} from '../engines/pro-access-gate';
import {
  incrementReportsRunCount,
  persistCleanbiFreeAccount,
  persistEmailLog,
  persistEmailSequence,
  subscribeReportsRunCount,
  trackFunnelEvent,
  type EmailLogInput,
} from '../lib/funnel-and-email';

interface PublicHomepageViewProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
  emailVerified?: boolean;
  userRole?: string | null;
  getIdToken?: () => Promise<string | null>;
}

interface PendingGradeRequest {
  address: string;
  source: 'hero' | 'footer';
  explicitLocation?: LatLngPoint | null;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function gradeAccentClasses(grade: FreeGradeResult['grade']): string {
  if (grade.startsWith('A')) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (grade.startsWith('B')) return 'bg-sky-50 text-[#1D3461] border-sky-200';
  return 'bg-amber-50 text-amber-900 border-amber-200';
}

export default function PublicHomepageView({
  onNavigate,
  isAdmin = false,
  userEmail = null,
  emailVerified = false,
  userRole = null,
  getIdToken,
}: PublicHomepageViewProps) {
  const heroInputRef = useRef<HTMLInputElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const resultsRef = useRef<HTMLElement | null>(null);

  const [heroAddress, setHeroAddress] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('address') ?? '';
  });
  const [heroSelectedPlace, setHeroSelectedPlace] = useState<ResolvedPlaceSelection | null>(null);
  const [heroError, setHeroError] = useState<string | null>(null);
  const [footerAddress, setFooterAddress] = useState<string>('');
  const [footerSelectedPlace, setFooterSelectedPlace] = useState<ResolvedPlaceSelection | null>(null);
  const [footerError, setFooterError] = useState<string | null>(null);

  const [gradeResult, setGradeResult] = useState<FreeGradeResult | null>(null);
  const [liveLookup, setLiveLookup] = useState<CleanbiLiveLookupResponse | null>(null);
  const [gradeGateDecision, setGradeGateDecision] = useState<CleanbiGateDecision | null>(null);
  const [gradeLoading, setGradeLoading] = useState(false);
  const [gradeCompleting, setGradeCompleting] = useState(false);
  const [gradingAddress, setGradingAddress] = useState('');
  const [gradedLocation, setGradedLocation] = useState<LatLngPoint | null>(null);
  const [liveCompetitorCount, setLiveCompetitorCount] = useState<number | null>(null);
  const [reportsRunCount, setReportsRunCount] = useState<number | null>(null);

  // 1-Click Competitor Underwriting & CLEANBI™ Credit Packs
  const {
    credits: cleanbiCredits,
    unlimited: hasUnlimitedCredits,
    setCreditsFromServer,
    openCreditPackModal,
    creditSyncNotice,
    clearCreditSyncNotice,
  } = useCredits();
  const [originalSubjectStore, setOriginalSubjectStore] = useState<{
    address: string;
    gradeResult: FreeGradeResult;
    liveLookup: CleanbiLiveLookupResponse | null;
    location: LatLngPoint | null;
  } | null>(null);
  const [analyzingCompetitorId, setAnalyzingCompetitorId] = useState<string | null>(null);

  // CLEANBI™ 1-Free -> 2-Email-Gated -> Hard-Paywall Quota State
  const [quotaState, setQuotaState] = useState<LocalCleanbiQuotaState>(() =>
    readLocalCleanbiQuota()
  );
  const [pendingGrade, setPendingGrade] = useState<PendingGradeRequest | null>(null);
  const [emailGateOpen, setEmailGateOpen] = useState(false);
  const [emailGateInput, setEmailGateInput] = useState('');
  const [emailGateSubmitting, setEmailGateSubmitting] = useState(false);
  const [emailGateError, setEmailGateError] = useState<string | null>(null);
  const [hardPaywallOpen, setHardPaywallOpen] = useState(false);

  // Deal Simulator Pro / Broker Subscription Paywall Modal
  const [proPaywallOpen, setProPaywallOpen] = useState(false);
  const [proPaywallFeature, setProPaywallFeature] = useState(
    'Deal Simulator Pro Institutional Suite'
  );
  const [proPaywallTier, setProPaywallTier] = useState<'pro_monthly' | 'broker_elite'>(
    'pro_monthly'
  );
  const [verifiedSub, setVerifiedSub] = useState<VerifiedSubscriptionPayload | null>(null);

  const proAccess = useMemo(
    () =>
      evaluateProAccess({
        email: userEmail,
        emailVerified,
        isAuthorizedAdmin: isAdmin,
        role: userRole,
        subscriptionTierId: verifiedSub?.tierId ?? null,
        subscriptionStatus: verifiedSub?.status ?? null,
      }),
    [userEmail, emailVerified, isAdmin, userRole, verifiedSub]
  );

  // Progressive disclosure for heavy secondary CLEANBI grade breakdowns
  const [showFullGradeBreakdown, setShowFullGradeBreakdown] = useState(false);

  // Stripe return banner (?checkout=success&session_id=cs_...&order=...&tier=...)
  // Never trusts client URL params to claim payment succeeded until verified server-side.
  const [stripeReturnBanner, setStripeReturnBanner] = useState<{
    status: 'verifying' | 'success' | 'cancelled' | 'refunded' | 'unverified';
    orderId: string;
    tierName: string;
    sessionId: string;
    detail?: string;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('checkout');
    const orderId = params.get('order') ?? '';
    const sessionId = params.get('session_id') ?? '';
    const tierKey = (params.get('tier') ?? '') as PricingTierId;
    if (status === 'success') {
      return {
        status: sessionId.startsWith('cs_') ? 'verifying' : 'unverified',
        orderId,
        sessionId,
        tierName: PRICING_TIERS[tierKey]?.name || 'WashBizHub Order',
      };
    }
    if (status === 'cancelled') {
      return {
        status: 'cancelled',
        orderId,
        sessionId,
        tierName: PRICING_TIERS[tierKey]?.name || 'WashBizHub Order',
      };
    }
    return null;
  });

  useEffect(() => {
    if (!stripeReturnBanner || stripeReturnBanner.status !== 'verifying' || !stripeReturnBanner.sessionId) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/stripe/verify-session?session_id=${encodeURIComponent(stripeReturnBanner.sessionId)}`,
          { cache: 'no-store' }
        );
        const data = (await res.json().catch(() => ({}))) as {
          verified?: boolean;
          refunded?: boolean;
          tierId?: string;
          orderId?: string;
          upgradeCreditCents?: number;
          error?: string;
        };
        if (cancelled) return;
        const resolvedTier =
          (data.tierId && PRICING_TIERS[data.tierId as PricingTierId]?.name) ||
          stripeReturnBanner.tierName;
        const resolvedOrder = data.orderId || stripeReturnBanner.orderId;
        if (data.refunded) {
          setStripeReturnBanner({
            status: 'refunded',
            orderId: resolvedOrder,
            sessionId: stripeReturnBanner.sessionId,
            tierName: resolvedTier,
            detail: 'This checkout session was refunded and paid access has been revoked.',
          });
          return;
        }
        if (res.ok && data.verified) {
          const creditText =
            typeof data.upgradeCreditCents === 'number' && data.upgradeCreditCents > 0
              ? ` Your $${Math.round(data.upgradeCreditCents / 100)} upgrade credit was applied automatically.`
              : '';
          setStripeReturnBanner({
            status: 'success',
            orderId: resolvedOrder,
            sessionId: stripeReturnBanner.sessionId,
            tierName: resolvedTier,
            detail: creditText,
          });
          return;
        }
        setStripeReturnBanner({
          status: 'unverified',
          orderId: resolvedOrder,
          sessionId: stripeReturnBanner.sessionId,
          tierName: resolvedTier,
          detail:
            data.error ||
            'Payment is still settling with Stripe. Access unlocks automatically once payment is confirmed.',
        });
      } catch {
        if (!cancelled) {
          setStripeReturnBanner((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'unverified',
                  detail:
                    'Could not reach Stripe verification yet. Reload or check your email receipt in a moment.',
                }
              : null
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [stripeReturnBanner?.status, stripeReturnBanner?.sessionId]);

  // Free Grade Drip Email Enrollment
  const [dripEmail, setDripEmail] = useState('');
  const [dripStatus, setDripStatus] = useState<{
    state: 'idle' | 'submitting' | 'sent' | 'failed';
    message: string;
  }>({ state: 'idle', message: '' });

  // Unified Active Deal Context (Single Source of Truth synced across Homepage, Pro Simulator, Memo & /broker Dossier)
  const {
    syncedLocation,
    simProInput,
    workingCapitalReserve,
    utilityRates,
    censusDemographics,
    waterAudit,
    intelStatus,
    confidenceBreakdown,
    pricing,
    simProOutput,
    comparedStores,
    primarySubjectStore,
    comparisonDrawerOpen,
    setComparisonDrawerOpen,
    removeComparedStore,
    clearComparedStores,
    syncCleanbiResult,
    fetchLiveLocationIntel,
    setCustomUtilityRates,
    resetUtilityRatesToLive,
    updateSimProInput,
    canonicalMarket,
    canonicalBovInput,
    canonicalBovResult,
    underwritingMode,
    isExample,
    exampleLabel,
    financialsConfirmed,
    waterAuditAddressKey,
    sellerMinimumPrice,
    noSellerFinancing,
  } = useActiveDeal();

  const [pdfUnlockOpen, setPdfUnlockOpen] = useState(false);
  const [pdfDownloadNotice, setPdfDownloadNotice] = useState<string | null>(null);
  const [lastCreditRunActive, setLastCreditRunActive] = useState(false);

  const hasPurchasedMemoOrBundle = Boolean(
    stripeReturnBanner?.status === 'success' &&
      (stripeReturnBanner.tierName.toLowerCase().includes('memo') ||
        stripeReturnBanner.tierName.toLowerCase().includes('bundle'))
  );

  const canDownloadUnderwritingPdf = hasUnderwritingPdfAccess({
    isAdmin: isAdmin || hasUnlimitedCredits,
    isProOrBroker: proAccess.unlocked || hasUnlimitedCredits,
    hasPurchasedMemoOrBundle,
    cleanbiCredits,
    creditRunActive: lastCreditRunActive,
  });

  function handleOneClickUnderwritingPdf() {
    if (!canDownloadUnderwritingPdf) {
      setPdfUnlockOpen(true);
      return;
    }
    const payload = buildUnderwritingPdfPayload({
      propertyAddress:
        gradeResult?.normalizedAddress || syncedLocation?.address || simProInput.propertyLabel,
      syncedLocation,
      simProInput,
      simProOutput,
      pricing,
      utilityRates,
      censusDemographics,
      waterAudit,
      waterAuditAddressKey,
      confidenceBreakdown,
      workingCapitalReserve,
      canonicalMarket,
      canonicalBovInput,
      canonicalBovResult,
      underwritingMode,
      isExample,
      exampleLabel,
      financialsConfirmed,
      sellerMinimumPrice,
      noSellerFinancing,
      competitors: (liveLookup?.competitors ?? []).map((c) => ({
        name: c.name,
        address: c.formattedAddress,
        distanceMiles: c.distanceMiles,
        rating: c.rating,
        reviewCount: c.userRatingCount,
      })),
    });
    if (!payload.packetReady) {
      setPdfDownloadNotice(
        `Enter this store's required numbers before downloading the underwriting packet (Missing: ${payload.missingRequiredInputs.join(', ')}).`
      );
      window.setTimeout(() => setPdfDownloadNotice(null), 7000);
      return;
    }
    const filename = downloadUnderwritingPacketPdf(payload);
    setPdfDownloadNotice(`Downloaded 3-page lender packet: ${filename}`);
    window.setTimeout(() => setPdfDownloadNotice(null), 5000);
  }

  function handleConfidenceJump(targetTab: string) {
    if (targetTab === 'location_intel') {
      heroInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      heroInputRef.current?.focus();
      return;
    }
    onNavigate(`/deal-analyzer?focusSection=${encodeURIComponent(targetTab)}`);
  }

  // FAQ disclosure state (first item open by default for scanability)
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  // Paid Tier Checkout Modal State (server-priced Stripe Checkout + duplicate-subscription guard)
  const [checkoutTierId, setCheckoutTierId] = useState<PricingTierId | null>(null);
  const [checkoutName, setCheckoutName] = useState('');
  const [checkoutEmail, setCheckoutEmail] = useState('');
  const [checkoutAddress, setCheckoutAddress] = useState('');
  const [checkoutRequestId, setCheckoutRequestId] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutOutcome, setCheckoutOutcome] = useState<
    | {
        kind: 'checkout';
        orderId: string;
        tierName: string;
        priceDisplay: string;
        url: string;
      }
    | {
        kind: 'billing_portal';
        tierName: string;
        url: string;
        reason: string;
      }
    | null
  >(null);

  useEffect(() => {
    const unsub = subscribeReportsRunCount((count) => setReportsRunCount(count));
    return () => unsub();
  }, []);

  // Auto-focus hero address input when arriving from /?focus=cleanbi
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('focus') === 'cleanbi') {
      window.setTimeout(() => {
        heroInputRef.current?.focus();
      }, 150);
    }
  }, []);

  // Hydrate server IP + email CLEANBI quota on mount (blocks incognito bypass)
  useEffect(() => {
    let cancelled = false;
    async function hydrateQuota() {
      const local = readLocalCleanbiQuota();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (getIdToken) {
        try {
          const token = await getIdToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        } catch {
          // Optional auth header
        }
      }
      try {
        const resp = await fetch('/api/cleanbi/quota-status', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            registeredEmail: local.registeredEmail || undefined,
            clientAnonymousUsed: local.anonymousGradesUsed,
            clientEmailUsed: local.emailAccountGradesUsed,
          }),
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          ok?: boolean;
          quota?: {
            anonymousGradesUsed: number;
            registeredEmail: string | null;
            emailAccountGradesUsed: number;
          };
        };
        if (!cancelled && data.quota) {
          const merged: LocalCleanbiQuotaState = {
            anonymousGradesUsed: Math.max(
              local.anonymousGradesUsed,
              data.quota.anonymousGradesUsed
            ),
            registeredEmail: data.quota.registeredEmail || local.registeredEmail,
            emailAccountGradesUsed: Math.max(
              local.emailAccountGradesUsed,
              data.quota.emailAccountGradesUsed
            ),
            gradedAddresses: local.gradedAddresses,
          };
          setQuotaState(merged);
          writeLocalCleanbiQuota(merged);
        }
      } catch {
        // Keep local quota state if network unavailable
      }
    }
    void hydrateQuota();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, userEmail, getIdToken]);

  // Auto-check Stripe Pro/Broker entitlement for signed-in non-admin users
  useEffect(() => {
    if (isAdmin || !userEmail || verifiedSub) return;
    let cancelled = false;
    fetch('/api/stripe/check-entitlement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: userEmail }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            hasActivePro?: boolean;
            tierId?: 'pro_monthly' | 'broker_elite' | null;
            status?: string | null;
          } | null
        ) => {
          if (!cancelled && data?.hasActivePro && data.tierId) {
            setVerifiedSub({
              email: userEmail,
              tierId: data.tierId,
              status: data.status || 'active',
            });
          }
        }
      )
      .catch(() => {
        // Fail closed until verified
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, userEmail, verifiedSub]);

  // Keep Homepage Asking Price within $750,000 cap for non-Pro / non-Admin users
  useEffect(() => {
    if (!proAccess.unlocked && simProInput.askingPrice > FREE_HOMEPAGE_ASKING_PRICE_CAP) {
      updateSimProInput({ askingPrice: FREE_HOMEPAGE_ASKING_PRICE_CAP });
    }
  }, [proAccess.unlocked, simProInput.askingPrice, updateSimProInput]);


  function focusHeroAddressInput() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => {
      heroInputRef.current?.focus();
    }, 250);
  }

  function openProUpgradeModal(
    featureLabel: string,
    preferredTier: 'pro_monthly' | 'broker_elite' = 'pro_monthly'
  ) {
    setProPaywallFeature(featureLabel);
    setProPaywallTier(preferredTier);
    setProPaywallOpen(true);
  }

  async function runFreeGrade(
    rawInput: string,
    source: 'hero' | 'footer',
    explicitLocation?: LatLngPoint | null,
    overrideRegisteredEmail?: string | null,
    options?: {
      preserveOriginalSubject?: boolean;
      fromCompetitor?: boolean;
      competitorMeta?: {
        storeName?: string | null;
        googleRating?: number | null;
        googleReviewCount?: number | null;
      };
    }
  ) {
    const trimmed = rawInput.trim();
    if (trimmed.length < 4) {
      const msg = 'Enter a U.S. street address, city, or ZIP code to generate your free CLEANBI™ grade.';
      if (source === 'hero') setHeroError(msg);
      else setFooterError(msg);
      return;
    }

    if (gradeLoading) return;

    setHeroError(null);
    setFooterError(null);
    if (!options?.preserveOriginalSubject) {
      setOriginalSubjectStore(null);
    }
    setHeroAddress(trimmed);
    setGradingAddress(trimmed);
    setDripStatus({ state: 'idle', message: '' });
    setLiveCompetitorCount(null);
    setGradeCompleting(false);
    setGradeLoading(true);
    window.setTimeout(() => {
      progressRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);

    const matchedPlace =
      explicitLocation !== undefined
        ? explicitLocation
        : source === 'hero' && heroSelectedPlace?.formattedAddress === trimmed
          ? heroSelectedPlace.location
          : source === 'footer' && footerSelectedPlace?.formattedAddress === trimmed
            ? footerSelectedPlace.location
            : null;
    setGradedLocation(matchedPlace);

    const currentQuota = readLocalCleanbiQuota();
    const effectiveRegisteredEmail =
      overrideRegisteredEmail !== undefined
        ? overrideRegisteredEmail
        : quotaState.registeredEmail || currentQuota.registeredEmail;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (getIdToken) {
      try {
        const token = await getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        // Non-blocking optional auth token
      }
    }

    let finalGrade: FreeGradeResult | null = null;
    let lookupPayload: CleanbiLiveLookupResponse | null = null;
    let resolvedDecision: CleanbiGateDecision | null = null;

    try {
      const resp = await fetch('/api/cleanbi/grade', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          address: trimmed,
          registeredEmail: effectiveRegisteredEmail || undefined,
          clientAnonymousUsed: Math.max(
            quotaState.anonymousGradesUsed,
            currentQuota.anonymousGradesUsed
          ),
          clientEmailUsed: Math.max(
            quotaState.emailAccountGradesUsed,
            currentQuota.emailAccountGradesUsed
          ),
          proSubscriberEmail: verifiedSub?.email || undefined,
        }),
      });

      if (resp.ok) {
        const data = (await resp.json()) as CleanbiLiveLookupResponse & {
          gated?: boolean;
          reason?: string;
          creditDeducted?: boolean;
          creditsRemaining?: number | null;
          gateDecision?: CleanbiGateDecision;
          quota?: {
            anonymousGradesUsed: number;
            registeredEmail: string | null;
            emailAccountGradesUsed: number;
          };
        };

        if (typeof data.creditsRemaining === 'number') {
          setCreditsFromServer(data.creditsRemaining);
        }
        if (data.creditDeducted) {
          setLastCreditRunActive(true);
        }

        if (data.quota) {
          const nextQuota: LocalCleanbiQuotaState = {
            anonymousGradesUsed: Math.max(
              currentQuota.anonymousGradesUsed,
              data.quota.anonymousGradesUsed
            ),
            registeredEmail: data.quota.registeredEmail || effectiveRegisteredEmail || null,
            emailAccountGradesUsed: Math.max(
              currentQuota.emailAccountGradesUsed,
              data.quota.emailAccountGradesUsed
            ),
            gradedAddresses: data.gated
              ? currentQuota.gradedAddresses
              : Array.from(new Set([...currentQuota.gradedAddresses, trimmed])).slice(-20),
          };
          setQuotaState(nextQuota);
          writeLocalCleanbiQuota(nextQuota);
        }

        if (data.gated && data.gateDecision) {
          setGradeLoading(false);
          setPendingGrade({ address: trimmed, source, explicitLocation });
          setGradeGateDecision(data.gateDecision);
          if (data.gateDecision.showEmailCaptureModal) {
            setEmailGateError(null);
            setEmailGateOpen(true);
          } else if (data.reason === 'insufficient_credits' || options?.fromCompetitor) {
            openCreditPackModal(
              `You need 1 CLEANBI™ Credit to analyze ${trimmed} without losing your current deal. Buy a 5-Grade ($49) or 15-Grade ($119) Credit Pack below.`
            );
          } else {
            setHardPaywallOpen(true);
          }
          return;
        }

        lookupPayload = data;
        resolvedDecision = data.gateDecision ?? null;
        if (data.gradeResult) {
          finalGrade = data.gradeResult;
        }
        if (data.coordinates) {
          setGradedLocation(data.coordinates);
        }
        if (data.enrichmentMode === 'live_google_maps' && data.gradeResult) {
          setLiveCompetitorCount(data.gradeResult.competitorsWithin1_5Miles);
        }
      }
    } catch {
      // Offline / transient network fallback still enforces CLEANBI 1-free -> 2-email -> hard-paywall
      const localDecision = evaluateCleanbiGate({
        isAdmin,
        hasProSubscription: proAccess.unlocked && !isAdmin,
        anonymousGradesUsed: Math.max(
          quotaState.anonymousGradesUsed,
          currentQuota.anonymousGradesUsed
        ),
        registeredEmail: effectiveRegisteredEmail,
        emailAccountGradesUsed: Math.max(
          quotaState.emailAccountGradesUsed,
          currentQuota.emailAccountGradesUsed
        ),
      });
      if (!localDecision.allowed) {
        setGradeLoading(false);
        setPendingGrade({ address: trimmed, source, explicitLocation });
        setGradeGateDecision(localDecision);
        if (localDecision.showEmailCaptureModal) {
          setEmailGateError(null);
          setEmailGateOpen(true);
        } else {
          setHardPaywallOpen(true);
        }
        return;
      }
      resolvedDecision = localDecision;
      if (!proAccess.unlocked) {
        const nextQuota: LocalCleanbiQuotaState = {
          anonymousGradesUsed: effectiveRegisteredEmail
            ? Math.max(1, currentQuota.anonymousGradesUsed)
            : currentQuota.anonymousGradesUsed + 1,
          registeredEmail: effectiveRegisteredEmail || null,
          emailAccountGradesUsed: effectiveRegisteredEmail
            ? Math.min(TOTAL_FREE_GRADE_LIMIT, currentQuota.emailAccountGradesUsed + 1)
            : currentQuota.emailAccountGradesUsed,
          gradedAddresses: Array.from(new Set([...currentQuota.gradedAddresses, trimmed])).slice(-20),
        };
        setQuotaState(nextQuota);
        writeLocalCleanbiQuota(nextQuota);
      }
    } finally {
      setGradeLoading(false);
    }

    const gradeOutput = finalGrade ?? evaluateAddressFreeGrade(trimmed);
    setLiveLookup(lookupPayload);
    setGradeGateDecision(resolvedDecision);
    setGradeCompleting(true);
    await new Promise((resolve) => window.setTimeout(resolve, 450));
    setGradeCompleting(false);
    setGradeResult(gradeOutput);
    syncCleanbiResult(gradeOutput, lookupPayload, lookupPayload?.coordinates ?? matchedPlace, {
      isCompetitor: Boolean(options?.fromCompetitor),
      storeName: options?.competitorMeta?.storeName ?? null,
      googleRating: options?.competitorMeta?.googleRating ?? null,
      googleReviewCount: options?.competitorMeta?.googleReviewCount ?? null,
    });

    void trackFunnelEvent({
      eventType: 'home_address_submitted',
      address: gradeOutput.normalizedAddress,
      grade: gradeOutput.grade,
    });
    void trackFunnelEvent({
      eventType: 'free_grade_viewed',
      address: gradeOutput.normalizedAddress,
      grade: gradeOutput.grade,
    });
    void incrementReportsRunCount();

    window.setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }

  async function handleAnalyzeCompetitor(competitor: NearbyLaundromat) {
    if (gradeLoading) return;
    if (!originalSubjectStore && gradeResult) {
      setOriginalSubjectStore({
        address: gradeResult.normalizedAddress,
        gradeResult,
        liveLookup,
        location: gradedLocation ?? liveLookup?.coordinates ?? null,
      });
    }
    const targetAddress = competitor.address || competitor.name;
    setAnalyzingCompetitorId(competitor.id);
    try {
      await runFreeGrade(targetAddress, 'hero', competitor.location, undefined, {
        preserveOriginalSubject: true,
        fromCompetitor: true,
        competitorMeta: {
          storeName: competitor.name,
          googleRating: competitor.rating,
          googleReviewCount: competitor.userRatingCount,
        },
      });
    } finally {
      setAnalyzingCompetitorId(null);
    }
  }

  function handleReturnToOriginalSubject() {
    if (originalSubjectStore) {
      const restored = originalSubjectStore;
      setOriginalSubjectStore(null);
      setHeroAddress(restored.address);
      setGradeResult(restored.gradeResult);
      setLiveLookup(restored.liveLookup);
      setGradedLocation(restored.location);
      syncCleanbiResult(restored.gradeResult, restored.liveLookup, restored.location);
      window.setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
      return;
    }
    if (primarySubjectStore) {
      handleSelectComparedStore(primarySubjectStore);
    }
  }

  function handleSelectComparedStore(store: ComparedStoreRecord) {
    setHeroAddress(store.address);
    setGradedLocation(store.coordinates);
    if (store.gradeResultSnapshot) {
      setGradeResult(store.gradeResultSnapshot);
      setLiveLookup(store.liveLookupSnapshot ?? null);
      syncCleanbiResult(
        store.gradeResultSnapshot,
        store.liveLookupSnapshot ?? null,
        store.coordinates,
        {
          isCompetitor: !store.isPrimarySubject,
          storeName: store.storeName,
          googleRating: store.googleRating,
          googleReviewCount: store.googleReviewCount,
        }
      );
    } else {
      void runFreeGrade(store.address, 'hero', store.coordinates, undefined, {
        preserveOriginalSubject: !store.isPrimarySubject,
        fromCompetitor: !store.isPrimarySubject,
      });
    }
    window.setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }

  async function handleUnlockEmailGrades(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (emailGateSubmitting) return;
    const normalized = emailGateInput.trim().toLowerCase();
    if (!normalized || !normalized.includes('@') || !normalized.includes('.')) {
      setEmailGateError('Enter a valid email address to unlock 2 additional free CLEANBI™ grades.');
      return;
    }

    setEmailGateError(null);
    setEmailGateSubmitting(true);
    try {
      const resp = await fetch('/api/cleanbi/unlock-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normalized,
          address: gradeResult?.normalizedAddress || pendingGrade?.address || heroAddress || '',
          grade: gradeResult?.grade,
          score: gradeResult?.score,
          renterDensityPercent: gradeResult?.renterDensityPercent,
          competitorsWithin1_5Miles:
            liveCompetitorCount !== null
              ? liveCompetitorCount
              : gradeResult?.competitorsWithin1_5Miles,
          clientAnonymousUsed: Math.max(1, quotaState.anonymousGradesUsed),
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        registeredEmail?: string;
        quota?: {
          anonymousGradesUsed: number;
          registeredEmail: string | null;
          emailAccountGradesUsed: number;
        };
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setEmailGateError(data.error || 'Could not unlock free account grades. Try again.');
        return;
      }

      // Persist free account lead record to Firestore
      void persistCleanbiFreeAccount({
        email: normalized,
        lastAddress: pendingGrade?.address || heroAddress || '',
        gradesUsed: data.quota?.emailAccountGradesUsed ?? Math.max(1, quotaState.anonymousGradesUsed),
        simulatorSnapshotSummary: `Ask ${fmtUsd(simProInput.askingPrice)} | Rev ${fmtUsd(simProInput.monthlyGrossRevenue * 12)}`,
      });

      const nextQuota: LocalCleanbiQuotaState = {
        anonymousGradesUsed: data.quota?.anonymousGradesUsed ?? Math.max(1, quotaState.anonymousGradesUsed),
        registeredEmail: normalized,
        emailAccountGradesUsed:
          data.quota?.emailAccountGradesUsed ?? Math.max(1, quotaState.anonymousGradesUsed),
        gradedAddresses: quotaState.gradedAddresses,
      };
      setQuotaState(nextQuota);
      writeLocalCleanbiQuota(nextQuota);
      setEmailGateOpen(false);

      const pending = pendingGrade;
      setPendingGrade(null);
      if (pending) {
        void runFreeGrade(
          pending.address,
          pending.source,
          pending.explicitLocation,
          normalized
        );
      }
    } catch {
      setEmailGateError('Network error while unlocking grades. Please try again.');
    } finally {
      setEmailGateSubmitting(false);
    }
  }

  async function handleStartFreeGradeDrip(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!gradeResult) return;
    const trimmed = dripEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setDripStatus({ state: 'failed', message: 'Enter a valid email address.' });
      return;
    }

    setDripStatus({ state: 'submitting', message: '' });
    try {
      const resp = await fetch('/api/email/free-grade-drip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmed,
          address: gradeResult.normalizedAddress,
          grade: gradeResult.grade,
          score: gradeResult.score,
          renterDensityPercent: gradeResult.renterDensityPercent,
          competitorsWithin1_5Miles: gradeResult.competitorsWithin1_5Miles,
        }),
      });
      const data = (await resp.json()) as {
        day0Log?: EmailLogInput;
        queuedLogs?: EmailLogInput[];
        resendConfigured?: boolean;
        error?: string;
      };

      if (!data.day0Log) {
        setDripStatus({
          state: 'failed',
          message: data.error || 'Could not schedule the grade summary email right now.',
        });
        return;
      }

      await persistEmailLog(data.day0Log);
      if (Array.isArray(data.queuedLogs)) {
        await Promise.all(data.queuedLogs.map((q) => persistEmailLog(q)));
      }
      await persistEmailSequence({
        recipientEmail: trimmed,
        address: gradeResult.normalizedAddress,
        grade: gradeResult.grade,
        score: gradeResult.score,
        day0Status: data.day0Log.status,
      });

      if (resp.ok && data.day0Log.status === 'sent') {
        setDripStatus({
          state: 'sent',
          message: `Grade ${gradeResult.grade} summary sent to ${trimmed}. Day 2 SBA checklist, Day 4 P&L audit, and Day 7 advisory notes are scheduled (one-click unsubscribe included).`,
        });
      } else {
        setDripStatus({
          state: 'failed',
          message: `Sequence logged for ${trimmed}, but live delivery failed: ${data.day0Log.errorMessage || data.error || 'Resend delivery unavailable.'}`,
        });
      }
    } catch {
      setDripStatus({
        state: 'failed',
        message: 'Could not reach the email automation service. Try again shortly.',
      });
    }
  }

  function openCheckout(tierId: PricingTierId, prefillAddress?: string) {
    if (checkoutSubmitting) return;

    const resolvedAddress =
      prefillAddress || gradeResult?.normalizedAddress || syncedLocation?.address || heroAddress;

    void trackFunnelEvent({
      eventType: 'price_ladder_clicked',
      tierId,
      address: resolvedAddress,
      grade: gradeResult?.grade || syncedLocation?.grade || '',
    });

    if (tierId === 'free_grade') {
      focusHeroAddressInput();
      return;
    }

    setCheckoutTierId(tierId);
    setCheckoutAddress(resolvedAddress);
    setCheckoutRequestId(
      `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    );
    setCheckoutError(null);
    setCheckoutOutcome(null);

    void trackFunnelEvent({
      eventType: 'checkout_started',
      tierId,
      address: resolvedAddress,
      grade: gradeResult?.grade || syncedLocation?.grade || '',
    });
  }

  async function handleCompleteOrder(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!checkoutTierId || checkoutSubmitting) return;

    const trimmedName = checkoutName.trim();
    const trimmedEmail = checkoutEmail.trim();
    const trimmedAddr = checkoutAddress.trim();

    if (!trimmedName) {
      setCheckoutError('Enter your name for the underwriting report and receipt.');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setCheckoutError('Enter a valid email address to receive your report and itemized receipt.');
      return;
    }

    const tier = PRICING_TIERS[checkoutTierId];
    setCheckoutError(null);
    setCheckoutSubmitting(true);

    try {
      const storedCustomerId = (() => {
        try {
          return window.localStorage.getItem('wbh_stripe_customer_id') || undefined;
        } catch {
          return undefined;
        }
      })();

      const resp = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tierId: checkoutTierId,
          buyerEmail: trimmedEmail,
          buyerName: trimmedName,
          address: trimmedAddr,
          stripeCustomerId: storedCustomerId,
          clientRequestId: checkoutRequestId || undefined,
        }),
      });

      const data = (await resp.json()) as {
        ok?: boolean;
        action?: 'checkout' | 'billing_portal';
        url?: string;
        orderId?: string;
        customerId?: string;
        reason?: string;
        error?: string;
      };

      if (!resp.ok || !data.url) {
        setCheckoutError(
          data.error ||
            'Stripe checkout is unavailable right now. Please try again or contact support.'
        );
        return;
      }

      if (data.customerId) {
        try {
          window.localStorage.setItem('wbh_stripe_customer_id', data.customerId);
        } catch {
          // Ignore storage quota errors
        }
      }

      if (data.action === 'billing_portal') {
        setCheckoutOutcome({
          kind: 'billing_portal',
          tierName: tier.name,
          url: data.url,
          reason:
            data.reason ||
            'An active subscription already exists for this email. Manage or upgrade in your Stripe Billing Portal.',
        });
        return;
      }

      setCheckoutOutcome({
        kind: 'checkout',
        orderId: data.orderId || 'WBH-STRIPE',
        tierName: tier.name,
        priceDisplay: tier.priceDisplay,
        url: data.url,
      });
    } catch {
      setCheckoutError('Could not reach Stripe checkout. Check your connection and try again.');
    } finally {
      setCheckoutSubmitting(false);
    }
  }

  const [previewAuditState, setPreviewAuditState] = useState<{
    flaggedIds: PreviewTrapId[];
    totalDeduction: number;
    adjustedOffer: number;
    riskScore: number;
  }>(() => {
    const saved = readFunnelHandoffSession();
    const initialFlags: PreviewTrapId[] =
      saved.previewFlags && saved.previewFlags.length > 0
        ? saved.previewFlags
        : [];
    const selected = HERO_OFFER_REDUCER_FLAGS.filter((f) => initialFlags.includes(f.id));
    const totalDeduction = selected.reduce((sum, f) => sum + f.deduction, 0);
    const riskScore = Math.min(
      100,
      selected.reduce((sum, f) => sum + f.riskPoints, 0)
    );
    return {
      flaggedIds: initialFlags,
      totalDeduction,
      adjustedOffer: Math.max(0, simProInput.askingPrice - totalDeduction),
      riskScore,
    };
  });

  function handleToggleHeroOfferFlag(flagId: PreviewTrapId) {
    setPreviewAuditState((prev) => {
      const nextFlags = prev.flaggedIds.includes(flagId)
        ? prev.flaggedIds.filter((id) => id !== flagId)
        : [...prev.flaggedIds, flagId];
      const selected = HERO_OFFER_REDUCER_FLAGS.filter((f) => nextFlags.includes(f.id));
      const totalDeduction = selected.reduce((sum, f) => sum + f.deduction, 0);
      const riskScore = Math.min(
        100,
        selected.reduce((sum, f) => sum + f.riskPoints, 0)
      );
      return {
        flaggedIds: nextFlags,
        totalDeduction,
        adjustedOffer: Math.max(0, simProInput.askingPrice - totalDeduction),
        riskScore,
      };
    });
  }

  const activeDealAddress =
    gradeResult?.normalizedAddress ||
    syncedLocation?.address ||
    heroAddress.trim() ||
    simProInput.propertyLabel ||
    '';

  useEffect(() => {
    saveFunnelHandoffSession({
      address: activeDealAddress || undefined,
      askingPrice: simProInput.askingPrice,
      annualGrossRevenue: simProInput.monthlyGrossRevenue * 12,
      monthlyRent: simProInput.monthlyRent,
      downPaymentPercent: simProInput.downPaymentPercent,
      sbaRatePercent: simProInput.sbaRatePercent,
      capexDeduction: previewAuditState.totalDeduction,
      riskScore: previewAuditState.riskScore,
      flaggedCount: previewAuditState.flaggedIds.length,
      previewFlags: previewAuditState.flaggedIds,
    });
  }, [
    activeDealAddress,
    simProInput.askingPrice,
    simProInput.monthlyGrossRevenue,
    simProInput.monthlyRent,
    simProInput.downPaymentPercent,
    simProInput.sbaRatePercent,
    previewAuditState.totalDeduction,
    previewAuditState.riskScore,
    previewAuditState.flaggedIds,
  ]);

  const activeCheckoutTier = checkoutTierId ? PRICING_TIERS[checkoutTierId] : null;
  const activeCheckoutIsTemplate = activeCheckoutTier ? isTemplateTierId(activeCheckoutTier.id) : false;
  const fullCleanbiBreakdownUnlocked =
    proAccess.unlocked || Boolean(gradeGateDecision?.fullBreakdownUnlocked);
  // Homepage Deal Simulator Lite strictly caps asking price at $750,000; full $3.5M institutional mode lives on /deal-analyzer
  const homepageAskingMax = FREE_HOMEPAGE_ASKING_PRICE_CAP;

  function handleHomepageAskingSlider(nextVal: number) {
    const clamped = Math.min(homepageAskingMax, Math.max(100_000, nextVal));
    updateSimProInput({ askingPrice: clamped });
  }

  function buildDealAnalyzerHandoffUrl(): string {
    return buildFunnelHandoffUrl('/deal-analyzer', {
      address: activeDealAddress || undefined,
      askingPrice: simProInput.askingPrice,
      annualGrossRevenue: simProInput.monthlyGrossRevenue * 12,
      monthlyRent: simProInput.monthlyRent,
      downPaymentPercent: simProInput.downPaymentPercent,
      sbaRatePercent: simProInput.sbaRatePercent,
      capexDeduction:
        previewAuditState.totalDeduction > 0 ? previewAuditState.totalDeduction : undefined,
      previewFlags: previewAuditState.flaggedIds,
    });
  }

  function buildDueDiligenceHandoffUrl(): string {
    return buildFunnelHandoffUrl('/due-diligence', {
      address: activeDealAddress || undefined,
      askingPrice: simProInput.askingPrice,
      annualGrossRevenue: simProInput.monthlyGrossRevenue * 12,
      monthlyRent: simProInput.monthlyRent,
      downPaymentPercent: simProInput.downPaymentPercent,
      sbaRatePercent: simProInput.sbaRatePercent,
      capexDeduction:
        previewAuditState.totalDeduction > 0 ? previewAuditState.totalDeduction : undefined,
      previewFlags: previewAuditState.flaggedIds,
    });
  }

  function handleLoadCaseStudyIntoSimulator(study: ProvenCaseStudy) {
    const annualGrossRevenue = study.simPrefill.monthlyGrossRevenue * 12;
    const capexDeduction =
      study.simPrefill.capexDeduction > 0 ? study.simPrefill.capexDeduction : undefined;

    updateSimProInput({
      askingPrice: study.simPrefill.askingPrice,
      monthlyGrossRevenue: study.simPrefill.monthlyGrossRevenue,
      monthlyRent: study.simPrefill.monthlyRent,
      downPaymentPercent: study.simPrefill.downPaymentPercent,
      sbaRatePercent: study.simPrefill.sbaRatePercent,
    });

    saveFunnelHandoffSession({
      address: study.address,
      askingPrice: study.simPrefill.askingPrice,
      annualGrossRevenue,
      monthlyRent: study.simPrefill.monthlyRent,
      downPaymentPercent: study.simPrefill.downPaymentPercent,
      sbaRatePercent: study.simPrefill.sbaRatePercent,
      capexDeduction,
    });

    void trackFunnelEvent({
      eventType: 'price_ladder_clicked',
      address: study.address,
      grade: study.cleanbiGrade,
    });

    onNavigate(
      buildFunnelHandoffUrl('/deal-analyzer', {
        address: study.address,
        askingPrice: study.simPrefill.askingPrice,
        annualGrossRevenue,
        monthlyRent: study.simPrefill.monthlyRent,
        downPaymentPercent: study.simPrefill.downPaymentPercent,
        sbaRatePercent: study.simPrefill.sbaRatePercent,
        capexDeduction,
      })
    );
  }

  return (
    <div className="min-h-screen bg-white text-[#0A1628] pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      {/* Single-Line Non-Wrapping Mega Menu Navigation */}
      <PublicMegaMenuHeader
        activePath="/"
        onNavigate={onNavigate}
        onScoreFree={focusHeroAddressInput}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main>
        {stripeReturnBanner && (
          <div
            role="status"
            data-testid="stripe-return-banner"
            className={`border-b ${
              stripeReturnBanner.status === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : stripeReturnBanner.status === 'refunded'
                  ? 'bg-rose-50 border-rose-200 text-rose-950'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {stripeReturnBanner.status === 'verifying'
                    ? `Verifying Stripe payment for ${stripeReturnBanner.tierName}…`
                    : stripeReturnBanner.status === 'success'
                      ? `Payment verified for ${stripeReturnBanner.tierName}${
                          stripeReturnBanner.orderId ? ` (${stripeReturnBanner.orderId})` : ''
                        }.${stripeReturnBanner.detail || ''} Your itemized receipt and Billing Portal link are being sent to your email.`
                      : stripeReturnBanner.status === 'refunded'
                        ? stripeReturnBanner.detail ||
                          `Order refunded for ${stripeReturnBanner.tierName}. Paid access has been revoked.`
                        : stripeReturnBanner.status === 'unverified'
                          ? stripeReturnBanner.detail ||
                            `We could not verify a completed payment for ${stripeReturnBanner.tierName} from this link. If you were charged, sign in with your checkout email to sync entitlements.`
                          : `Checkout cancelled for ${stripeReturnBanner.tierName}. No charge was made.`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStripeReturnBanner(null)}
                aria-label="Dismiss payment status banner"
                className="p-1 text-slate-500 hover:text-[#0A1628]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {creditSyncNotice && (
          <div
            role="status"
            data-testid="homepage-credit-sync-banner"
            className="border-b bg-[#0A1628] border-[#C8A661]/45 text-white"
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                <span>{creditSyncNotice}</span>
              </div>
              <button
                type="button"
                onClick={clearCreditSyncNotice}
                aria-label="Dismiss credits notification"
                className="p-1 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* SECTION 1: INTERACTIVE ABOVE-THE-FOLD UNDERWRITING WORKBENCH */}
        <HeroUnderwritingWorkbench
          heroInputRef={heroInputRef}
          heroAddress={heroAddress}
          heroError={heroError}
          gradeLoading={gradeLoading}
          gradeResult={gradeResult}
          liveLookup={liveLookup}
          reportsRunCount={reportsRunCount}
          confidenceBreakdown={confidenceBreakdown}
          simProInput={simProInput}
          pricing={pricing}
          homepageAskingMax={homepageAskingMax}
          activeDealAddress={activeDealAddress}
          flaggedIds={previewAuditState.flaggedIds}
          onAddressChange={(nextVal) => {
            setHeroAddress(nextVal);
            setHeroSelectedPlace(null);
            if (heroError) setHeroError(null);
          }}
          onSelectPlace={(place) => {
            setHeroSelectedPlace(place);
            void runFreeGrade(place.formattedAddress, 'hero', place.location);
          }}
          onRunGrade={(address, explicitLocation) => {
            void runFreeGrade(address, 'hero', explicitLocation);
          }}
          onAskingPriceChange={handleHomepageAskingSlider}
          onUpdateSimInput={updateSimProInput}
          onToggleOfferFlag={handleToggleHeroOfferFlag}
          onJumpConfidence={handleConfidenceJump}
          onOpenDueDiligence={() => onNavigate(buildDueDiligenceHandoffUrl())}
          onOpenDealAnalyzer={() => onNavigate(buildDealAnalyzerHandoffUrl())}
          onOpenBovCalculator={() => onNavigate('/laundromat-valuation-calculator')}
          onOpenSellAdvisory={() => onNavigate('/sell')}
        />

        {/* LIVE UNDERWRITING PIPELINE PROGRESS DECK (visible while APIs & scoring run) */}
        {(gradeLoading || gradeCompleting) && (
          <div
            ref={progressRef}
            className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-2"
          >
            <UnderwritingProgressDeck
              active={gradeLoading}
              completing={gradeCompleting}
              address={gradingAddress || heroAddress}
              mode="cleanbi"
              signals={{
                mapsDone: Boolean(liveLookup),
                censusDone: Boolean(censusDemographics),
                eiaDone: Boolean(utilityRates),
              }}
            />
          </div>
        )}

        {/* INSTANT FREE GRADE RESULTS PANEL (renders upon address submit) */}
        {gradeResult && (() => {
          const gradeAddrKey = normalizeBovAddressKey(gradeResult.normalizedAddress);
          const canonicalMatches =
            Boolean(canonicalMarket?.address) &&
            (normalizeBovAddressKey(canonicalMarket?.address ?? '') === gradeAddrKey ||
              gradeAddrKey.includes(normalizeBovAddressKey(canonicalMarket?.address ?? '').slice(0, 14)));
          const displayGrade = canonicalMatches && canonicalMarket ? canonicalMarket.cleanbiGrade : gradeResult.grade;
          const displayScore = canonicalMatches && canonicalMarket ? canonicalMarket.cleanbiScore : gradeResult.score;
          const displayRivals =
            canonicalMatches && canonicalMarket && canonicalMarket.competitorsWithin1_5Miles !== null
              ? canonicalMarket.competitorsWithin1_5Miles
              : liveCompetitorCount !== null
                ? liveCompetitorCount
                : gradeResult.competitorsWithin1_5Miles;
          const displayMultipleBand =
            canonicalMatches && canonicalMarket ? canonicalMarket.multipleBandLabel : null;
          const displayLiveCount =
            canonicalMatches && canonicalMarket ? canonicalMarket.liveProvidersCount : null;
          const displayTotalCount =
            canonicalMatches && canonicalMarket ? canonicalMarket.totalProvidersChecked : null;
          const displayTimestamp =
            canonicalMatches && canonicalMarket ? canonicalMarket.dataTimestampIso : null;
          const displayCoverageNote =
            canonicalMatches && canonicalMarket ? canonicalMarket.sourceCoverageNote : null;
          const displayIsExample = isKnownExampleAddress(gradeResult.normalizedAddress);
          const activeRenterPct =
            (gradeResult.renterIsLive ?? gradeResult.dataBasis === 'live') || !censusDemographics
              ? gradeResult.renterDensityPercent
              : censusDemographics.renterOccupiedPct;
          const activeIncome =
            (gradeResult.incomeIsLive ?? gradeResult.dataBasis === 'live') ||
            !censusDemographics ||
            !(censusDemographics.medianHouseholdIncome > 0)
              ? gradeResult.medianHouseholdIncome
              : censusDemographics.medianHouseholdIncome;
          const compIntelPreview = analyzeCompetitorIntelligence({
            address: gradeResult.normalizedAddress,
            competitorsWithin1_5Miles: displayRivals,
            liveCompetitors: liveLookup?.competitors ?? null,
            radiusCounts: liveLookup?.radiusCounts ?? null,
            renterDensityPercent: activeRenterPct,
            medianHouseholdIncome: activeIncome,
          });
          const cleanbiPlain = translateCleanbiResult({
            address: gradeResult.normalizedAddress,
            score: displayScore,
            grade: displayGrade,
            renterDensityPercent: activeRenterPct,
            medianHouseholdIncome: activeIncome,
            competitorsWithin1_5Miles: displayRivals,
            avgRivalRating: compIntelPreview.freePreview.avgGoogleRating,
            topComplaintTheme: compIntelPreview.freePreview.topComplaintTheme,
            canonicalMultipleBandLabel: displayMultipleBand,
            liveProvidersCount: displayLiveCount,
            totalProvidersChecked: displayTotalCount,
            dataTimestampIso: displayTimestamp,
            sourceCoverageNote: displayCoverageNote,
            isExample: displayIsExample,
          });
          const actionPlanUnlocked = Boolean(
            fullCleanbiBreakdownUnlocked || hasPurchasedMemoOrBundle || isAdmin
          );

          return (
          <section
            ref={resultsRef}
            aria-label="CLEANBI Free Grade Result"
            className="bg-[#F8FAFC] border-b border-slate-200"
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12">
              <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs p-6 sm:p-8 space-y-7">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 border-b border-slate-200 pb-6">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-[#1B7A78]">
                      <span>Instant {SCORE_NAME}™ Location Grade</span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      {displayIsExample ? (
                        <span className="font-bold text-amber-800">
                          Example store
                        </span>
                      ) : (
                        <span className="font-medium text-slate-500">
                          Synced with Valuation Engine
                        </span>
                      )}
                      {displayLiveCount !== null && displayTotalCount !== null && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono text-[11px] font-medium text-slate-500 tabular-nums">
                            {displayLiveCount}/{displayTotalCount} sources live
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0A1628]">
                      {gradeResult.normalizedAddress}
                    </h2>
                    <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
                      {displayCoverageNote || gradeResult.marketSignal}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 shrink-0">
                    <DataConfidencePill
                      breakdown={confidenceBreakdown}
                      onJumpToTarget={handleConfidenceJump}
                    />
                    <div
                      className={`px-4 py-2.5 rounded-xl border text-center shrink-0 min-w-[104px] ${gradeAccentClasses(
                        displayGrade as FreeGradeResult['grade']
                      )}`}
                    >
                      <div className="text-[11px] font-semibold">
                        Location Grade
                      </div>
                      <div className="text-3xl font-extrabold font-mono tabular-nums leading-tight">
                        {displayGrade}
                      </div>
                      <div className="text-xs font-mono tabular-nums mt-0.5">
                        {displayScore}/100
                      </div>
                    </div>
                  </div>
                </div>

                {/* Key Metrics Strip — clean hairline-divided executive grid */}
                <dl className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200/80 rounded-xl overflow-hidden border border-slate-200/80">
                  <div className="p-4 bg-[#F8FAFC]">
                    <dt className="text-xs text-slate-500">
                      Renter Density
                      {!(gradeResult.renterIsLive ?? gradeResult.dataBasis === 'live') && !censusDemographics && (
                        <span className="ml-1 text-[10px] text-slate-400">(state avg)</span>
                      )}
                    </dt>
                    <dd className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {(gradeResult.renterIsLive ?? gradeResult.dataBasis === 'live')
                        ? `${gradeResult.renterDensityPercent}%`
                        : censusDemographics
                          ? `${censusDemographics.renterOccupiedPct.toFixed(1)}%`
                          : `${gradeResult.renterDensityPercent}%`}
                    </dd>
                  </div>
                  <div className="p-4 bg-[#F8FAFC]">
                    <dt className="text-xs text-slate-500">
                      Median Household Income
                      {!(gradeResult.incomeIsLive ?? gradeResult.dataBasis === 'live') &&
                        !(censusDemographics && censusDemographics.medianHouseholdIncome > 0) && (
                          <span className="ml-1 text-[10px] text-slate-400">(state avg)</span>
                        )}
                    </dt>
                    <dd className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {fmtUsd(
                        (gradeResult.incomeIsLive ?? gradeResult.dataBasis === 'live')
                          ? gradeResult.medianHouseholdIncome
                          : censusDemographics && censusDemographics.medianHouseholdIncome > 0
                            ? censusDemographics.medianHouseholdIncome
                            : gradeResult.medianHouseholdIncome
                      )}
                    </dd>
                  </div>
                  <div className="p-4 bg-[#F8FAFC]">
                    <dt className="text-xs text-slate-500">
                      Competitors (1.5 mi)
                      {displayRivals !== null && (
                        <span className="ml-1 text-[10px] font-semibold text-[#1B7A78]">
                          Live
                        </span>
                      )}
                    </dt>
                    <dd className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {displayRivals !== null ? displayRivals : 'N/A'}
                    </dd>
                  </div>
                  <div className="p-4 bg-[#F8FAFC]">
                    <dt className="text-xs text-slate-500">
                      1-Mile Population
                      {gradeResult.estimatedPopulation1Mile !== null && (
                        <span className="ml-1 text-[10px] font-semibold text-[#1B7A78]">
                          Census
                        </span>
                      )}
                    </dt>
                    <dd className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {gradeResult.estimatedPopulation1Mile !== null
                        ? gradeResult.estimatedPopulation1Mile.toLocaleString()
                        : 'N/A'}
                    </dd>
                  </div>
                </dl>

                {/* Primary Plain-English Verdict (always visible) */}
                <PlainEnglishVerdictBox
                  eyebrow="What This CLEANBI™ Grade Means in Plain English"
                  verdictLabel={cleanbiPlain.verdictLabel}
                  tone={cleanbiPlain.tone}
                  verdictText={cleanbiPlain.plainEnglishVerdict}
                  exactNextMove={cleanbiPlain.exactNextMove}
                  testId="homepage-cleanbi-plain-english"
                />

                {/* Progressive Disclosure: Full Location, Utility & Competitor Deep-Dive */}
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] overflow-hidden">
                  <button
                    type="button"
                    data-testid="homepage-toggle-full-breakdown"
                    aria-expanded={showFullGradeBreakdown}
                    onClick={() => setShowFullGradeBreakdown((prev) => !prev)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-100/70 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-bold text-[#0A1628]">
                        {showFullGradeBreakdown
                          ? 'Hide full location, utility & competitor breakdown'
                          : 'Explore full location, utility & competitor breakdown'}
                      </div>
                      <p className="text-xs text-slate-500">
                        Federal EIA utility rates · 7-factor plain-English audit · 1/3/5-mile competitor map · deal advisor &amp; action plan
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B365D] shrink-0 whitespace-nowrap">
                      <span>{showFullGradeBreakdown ? 'Collapse' : 'Expand'}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#C8A661] transition-transform duration-200 ${
                          showFullGradeBreakdown ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {showFullGradeBreakdown && (
                    <div className="border-t border-slate-200 bg-white p-5 sm:p-6 space-y-6">
                      {/* Live Federal EIA Commercial Utility Rates & U.S. Census ACS Tract Demographics */}
                      <LiveIntelBadgesStrip
                        utilityRates={utilityRates}
                        censusDemographics={censusDemographics}
                        status={intelStatus}
                        onRetry={() => {
                          void fetchLiveLocationIntel({
                            address: gradeResult.normalizedAddress,
                            coordinates:
                              liveLookup?.coordinates ?? syncedLocation?.coordinates ?? null,
                            forceRefresh: true,
                            utilityOnly: Boolean(censusDemographics && !intelStatus.censusError),
                          });
                        }}
                        onApplyBillRates={({ electricCentsPerKwh, gasDollarsPerMcf }) => {
                          setCustomUtilityRates({
                            electricCentsPerKwh,
                            gasDollarsPerMcf,
                            state: gradeResult.normalizedAddress,
                          });
                        }}
                        onResetToEia={resetUtilityRatesToLive}
                      />

                      <PlainEnglishMetricGrid
                        title="Plain-English Breakdown of Every Location Metric"
                        subtitle="No Wall Street jargon—why each factor matters, the risk or upside it creates, and your exact next move."
                        metrics={cleanbiPlain.metrics}
                        testId="homepage-cleanbi-metric-grid"
                      />

                      <CompetitorIntelligencePanel
                        input={{
                          address: gradeResult.normalizedAddress,
                          competitorsWithin1_5Miles: displayRivals,
                          liveCompetitors: liveLookup?.competitors ?? null,
                          radiusCounts: liveLookup?.radiusCounts ?? null,
                          renterDensityPercent: activeRenterPct,
                          medianHouseholdIncome: activeIncome,
                        }}
                        unlocked={fullCleanbiBreakdownUnlocked}
                        onUnlockSingleReport={() =>
                          openCheckout('full_cleanbi', gradeResult.normalizedAddress)
                        }
                        onUnlockMemo={() =>
                          openCheckout('acquisition_memo', gradeResult.normalizedAddress)
                        }
                        onUnlockPro={() =>
                          openProUpgradeModal(
                            'Unlimited Competitor Vulnerability Matrix & Operator Pro',
                            'pro_monthly'
                          )
                        }
                        testId="homepage-competitor-intelligence"
                      />

                      <GatedActionPlanCard
                        unlocked={actionPlanUnlocked}
                        summary={cleanbiPlain}
                        propertyLabel={gradeResult.normalizedAddress}
                        onUnlockMemo={() =>
                          openCheckout('acquisition_memo', gradeResult.normalizedAddress)
                        }
                        onUnlockBundle={() =>
                          openCheckout('buyer_bundle', gradeResult.normalizedAddress)
                        }
                        onUnlockPro={() =>
                          openProUpgradeModal(
                            'Plain-English 5-Point Action Plan & Operator Pro',
                            'pro_monthly'
                          )
                        }
                        testId="homepage-cleanbi-action-plan"
                      />

                      {/* Executive Deal Advisor Verdict & Low/Mid/High Valuation Bands */}
                      <DealAdvisorPanel
                        overrides={{
                          propertyLabel: gradeResult.normalizedAddress,
                          cleanbiScore: displayScore,
                          cleanbiGrade: displayGrade as FreeGradeResult['grade'],
                        }}
                      />

                      {/* Live Sync Confirmation Strip — Jump Directly to Simulator / Pro / Broker Dossier */}
                      <div className="rounded-lg border border-[#1B365D]/15 bg-[#F4F7FA] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-xs text-slate-700">
                          <span className="font-bold text-[#1B365D]">Synced to Active Deal Engine:</span>{' '}
                          CLEANBI™ {displayGrade} ({displayScore}/100)
                          {displayRivals !== null ? ` · ${displayRivals} rivals (1.5 mi)` : ''}
                          {displayMultipleBand ? ` · ${displayMultipleBand} SDE band` : ''} loaded in the calculator &amp; dossier.
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0 text-xs font-semibold">
                          <button
                            type="button"
                            onClick={() => onNavigate('/laundromat-valuation-calculator')}
                            className="min-h-[40px] md:min-h-0 text-[#1B365D] hover:text-[#1B7A78] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <span>Open Valuation Calculator</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate('/broker?tab=deal-dossier')}
                            className="min-h-[40px] md:min-h-0 text-[#1B365D] hover:text-[#1B7A78] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <span>Open in /broker Dossier</span>
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {/* CLEANBI Quota Status Strip */}
                      {gradeGateDecision && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#0A1628]">
                            {fullCleanbiBreakdownUnlocked ? (
                              <ShieldCheck className="w-3.5 h-3.5 text-[#1B7A78] shrink-0" aria-hidden="true" />
                            ) : (
                              <Lock className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                            )}
                            <span>{gradeGateDecision.statusBanner}</span>
                          </span>
                          {!fullCleanbiBreakdownUnlocked && (
                            <button
                              type="button"
                              onClick={() => onNavigate('/pricing')}
                              className="min-h-[40px] md:min-h-0 inline-flex items-center font-semibold text-[#1B365D] hover:text-[#1B7A78] underline underline-offset-2 whitespace-nowrap cursor-pointer"
                            >
                              Compare All Plans
                            </button>
                          )}
                        </div>
                      )}

                      {/* Gated vs Unlocked 100-Point Breakdown & 1/3/5-Mile Competitor Map */}
                      {fullCleanbiBreakdownUnlocked ? (
                        <>
                          {liveLookup && (
                            <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-[#0A1628]">
                                  {liveLookup.enrichmentMode === 'live_google_maps'
                                    ? 'Live Google Maps Competitor Audit (1 / 3 / 5 Miles)'
                                    : 'CLEANBI™ Location Data Status'}
                                </span>
                                {liveLookup.coordinates && (
                                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                    {liveLookup.coordinates.lat.toFixed(5)}, {liveLookup.coordinates.lng.toFixed(5)}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600">{liveLookup.statusMessage}</p>

                              {liveLookup.radiusCounts && (
                                <div className="grid grid-cols-3 gap-3 pt-1">
                                  <div className="bg-white border border-slate-200 rounded-md px-3 py-2">
                                    <div className="text-[11px] text-slate-500">Within 1 Mile</div>
                                    <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                                      {liveLookup.radiusCounts.within1Mile}
                                    </div>
                                  </div>
                                  <div className="bg-white border border-slate-200 rounded-md px-3 py-2">
                                    <div className="text-[11px] text-slate-500">Within 3 Miles</div>
                                    <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                                      {liveLookup.radiusCounts.within3Miles}
                                    </div>
                                  </div>
                                  <div className="bg-white border border-slate-200 rounded-md px-3 py-2">
                                    <div className="text-[11px] text-slate-500">Within 5 Miles</div>
                                    <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                                      {liveLookup.radiusCounts.within5Miles}
                                    </div>
                                  </div>
                                </div>
                              )}

                              {liveLookup.competitors.length > 0 && (
                                <div className="overflow-x-auto border border-slate-200 rounded-md bg-white">
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                                        <th className="py-2 px-3">Nearby Laundromat</th>
                                        <th className="py-2 px-3">Distance</th>
                                        <th className="py-2 px-3">Google Rating</th>
                                        <th className="py-2 px-3 text-right">Underwrite</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {liveLookup.competitors.slice(0, 6).map((comp) => (
                                        <tr key={comp.placeId}>
                                          <td className="py-2 px-3">
                                            <div className="font-medium text-[#0A1628]">{comp.name}</div>
                                            {comp.formattedAddress && (
                                              <div className="text-[11px] text-slate-500 truncate max-w-xs">
                                                {comp.formattedAddress}
                                              </div>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 font-mono tabular-nums text-[#1D3461] whitespace-nowrap">
                                            {comp.distanceMiles.toFixed(2)} mi
                                          </td>
                                          <td className="py-2 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                            {comp.rating !== null
                                              ? `${comp.rating.toFixed(1)} (${comp.userRatingCount ?? 0})`
                                              : 'Unrated'}
                                          </td>
                                          <td className="py-2 px-3 text-right whitespace-nowrap">
                                            <button
                                              type="button"
                                              disabled={gradeLoading}
                                              onClick={() =>
                                                void handleAnalyzeCompetitor({
                                                  id: comp.placeId,
                                                  name: comp.name,
                                                  address: comp.formattedAddress,
                                                  location: { lat: comp.lat, lng: comp.lng },
                                                  rating: comp.rating,
                                                  userRatingCount: comp.userRatingCount,
                                                  distanceMiles: comp.distanceMiles,
                                                  businessStatus: comp.businessStatus || null,
                                                  googleMapsURI: null,
                                                })
                                              }
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0A1628] hover:bg-[#1B365D] disabled:opacity-55 text-[#E5C989] text-[11px] font-bold transition-colors cursor-pointer"
                                            >
                                              <span>
                                                {analyzingCompetitorId === comp.placeId
                                                  ? 'Grading...'
                                                  : 'Analyze →'}
                                              </span>
                                            </button>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          )}

                          <Suspense
                            fallback={
                              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-xs text-slate-500 flex flex-col items-center gap-2 text-center">
                                <WasherLoader size="medium" announce={false} />
                                <span>Loading interactive competitor map...</span>
                              </div>
                            }
                          >
                            <LaundromatCompetitorMap
                              address={gradeResult.normalizedAddress}
                              resolvedLocation={gradedLocation}
                              radiusMiles={3}
                              title={`Live ${SCORE_NAME}™ Location & Competitor Map`}
                              onCompetitorsLoaded={(items) => setLiveCompetitorCount(items.length)}
                              onAnalyzeCompetitor={(comp) => void handleAnalyzeCompetitor(comp)}
                              analyzingCompetitorId={analyzingCompetitorId}
                              creditActionLabel={
                                hasUnlimitedCredits
                                  ? 'Analyze Competitor →'
                                  : cleanbiCredits > 0
                                    ? 'Grade This Store (1 Credit)'
                                    : 'Analyze Competitor →'
                              }
                              originalSubjectAddress={originalSubjectStore?.address ?? null}
                              onReturnToOriginalSubject={handleReturnToOriginalSubject}
                              comparedCount={comparedStores.length}
                              onOpenComparisonDrawer={() => setComparisonDrawerOpen(true)}
                            />
                          </Suspense>
                        </>
                      ) : (
                        <div
                          role="region"
                          aria-label="Locked 100-Point CLEANBI Breakdown and 1/3/5-Mile Competitor Map"
                          className="rounded-xl border border-[#C8A661]/45 bg-[#0A1628] text-white p-5 sm:p-6 space-y-4"
                        >
                          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                            <div className="space-y-1.5 max-w-2xl">
                              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5C989]">
                                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Full 100-Point Factor Breakdown &amp; 1 / 3 / 5-Mile Map Locked</span>
                              </div>
                              <h3 className="text-base sm:text-lg font-bold text-white">
                                Unlock full competitor saturation map &amp; 100-point CLEANBI™ underwriting breakdown
                              </h3>
                              <p className="text-xs text-slate-300 leading-relaxed">
                                Your free grade shows the A–C score, renter density, median income, and 1.5-mile competitor count. Unlock the interactive 1 / 3 / 5-mile competitor map, rated rival table, target rent ceiling, and 100-point factor breakdown for{' '}
                                <strong className="text-white">{gradeResult.normalizedAddress}</strong>.
                              </p>
                            </div>
                            <div className="grid grid-cols-3 gap-2 shrink-0 text-center font-mono">
                              {['1-Mi Map', '3-Mi Map', '5-Mi Map'].map((rad) => (
                                <div
                                  key={rad}
                                  className="px-3 py-2 rounded-md bg-white/5 border border-white/15"
                                >
                                  <Lock className="w-3.5 h-3.5 text-[#C8A661] mx-auto" aria-hidden="true" />
                                  <div className="text-[10px] text-slate-300 mt-1 whitespace-nowrap">
                                    {rad}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => openCreditPackModal()}
                                className="min-h-[40px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                              >
                                <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>5-Grade Credit Pack ($49)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openProUpgradeModal(
                                    'Unlimited CLEANBI™ Breakdowns & 1/3/5-Mi Map',
                                    'pro_monthly'
                                  )
                                }
                                className="min-h-[40px] px-4 py-2 rounded-md border border-white/25 hover:bg-white/10 text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                              >
                                Operator Pro ($149/mo)
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => onNavigate('/due-diligence')}
                              className="text-xs font-semibold text-[#2BB5B2] hover:text-white underline underline-offset-4 whitespace-nowrap transition-colors cursor-pointer"
                            >
                              Open 19-Point Field Audit →
                            </button>
                          </div>
                        </div>
                      )}

                      <ContextualDealActionBar
                        address={gradeResult.normalizedAddress}
                        cleanbiGrade={displayGrade as FreeGradeResult['grade']}
                        cleanbiScore={displayScore}
                        askingPrice={simProInput.askingPrice}
                        estimatedRetoolCapex={
                          pricing.equipmentValuation.fiveYearRetoolCapexLiability || null
                        }
                        userEmail={userEmail}
                        onNavigate={onNavigate}
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* What to Verify Next */}
                  <div className="lg:col-span-7 space-y-3">
                    <h3 className="text-sm font-bold text-[#0A1628]">
                      What to verify next on this deal
                    </h3>
                    <ul className="space-y-2 text-sm text-slate-700">
                      {gradeResult.verifyNext.map((item) => (
                        <li key={item} className="flex items-start gap-2.5">
                          <Check
                            className="w-4 h-4 text-[#2BB5B2] mt-0.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Optional Free Grade Drip Email Follow-Up */}
                    <form
                      onSubmit={(e) => void handleStartFreeGradeDrip(e)}
                      className="pt-4 border-t border-slate-200 space-y-2"
                    >
                      <label
                        htmlFor="drip-email-input"
                        className="block text-xs font-semibold text-[#1D3461]"
                      >
                        Optional: Email me this grade + 3-part underwriting checklist (Day 0, Day 2, Day 5)
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="drip-email-input"
                          type="email"
                          value={dripEmail}
                          onChange={(e) => setDripEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="flex-1 min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                        />
                        <button
                          type="submit"
                          disabled={dripStatus.state === 'submitting'}
                          className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0A1628] whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5"
                        >
                          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {dripStatus.state === 'submitting' ? 'Sending...' : 'Email Summary'}
                          </span>
                        </button>
                      </div>
                      {dripStatus.message && (
                        <p
                          role="status"
                          className={`text-xs ${
                            dripStatus.state === 'sent' ? 'text-emerald-700' : 'text-amber-800'
                          }`}
                        >
                          {dripStatus.message}
                        </p>
                      )}
                    </form>
                  </div>

                  {/* Consolidated Next-Step Conversion Card: Clear Primary CTA + Compact Secondary Options */}
                  <div
                    data-testid="cleanbi-card-conversion-box"
                    className="lg:col-span-5 rounded-lg border border-[#0A1628]/15 bg-[#0A1628] text-white p-6 space-y-4"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-semibold uppercase tracking-wide text-[#C8A661]">
                        Next Step for Grade {displayGrade} ({displayScore}/100)
                      </div>
                      <h3 className="text-lg font-bold">
                        {PRICING_TIERS.full_cleanbi.name} —{' '}
                        <BrandedPrice>{PRICING_TIERS.full_cleanbi.priceDisplay}</BrandedPrice>
                      </h3>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Prefilled for <span className="text-white font-medium">{gradeResult.normalizedAddress}</span>. Unlocks the 100-point factor breakdown, 1/3/5-mile rival map, and rent-to-revenue ceiling.
                      </p>
                    </div>
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        data-testid="cleanbi-card-upgrade-49-btn"
                        onClick={() => openCheckout('full_cleanbi', gradeResult.normalizedAddress)}
                        className="w-full min-h-[46px] px-5 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <span>Unlock Full {SCORE_NAME}™ Report — $49</span>
                        <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </button>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          data-testid="cleanbi-card-upgrade-memo-btn"
                          onClick={() => openCheckout('acquisition_memo', gradeResult.normalizedAddress)}
                          className="min-h-[38px] px-3 py-2 rounded-md border border-slate-700 bg-[#11223D] hover:border-[#C8A661]/60 text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <span>$129 Acquisition Memo</span>
                        </button>
                        <button
                          type="button"
                          data-testid="cleanbi-card-upgrade-pro-btn"
                          onClick={() => onNavigate('/pricing')}
                          className="min-h-[38px] px-3 py-2 rounded-md border border-slate-700 bg-[#0F1B30] hover:border-slate-500 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <span>All Plans &amp; Pro ($149/mo)</span>
                        </button>
                      </div>

                      {(() => {
                        const cleanbiBookingHref = buildDealBookingUrl({
                          source: 'cleanbi_grade_card',
                          address: gradeResult.normalizedAddress,
                          cleanbiGrade: displayGrade,
                          cleanbiScore: displayScore,
                          askingPrice: simProInput.askingPrice > 0 ? simProInput.askingPrice : null,
                        });
                        return (
                          <div className="pt-1 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-400">Want broker feedback?</span>
                            <a
                              href={cleanbiBookingHref}
                              data-testid="cleanbi-card-booking-link"
                              onClick={(e) => {
                                e.preventDefault();
                                onNavigate(cleanbiBookingHref);
                              }}
                              className="inline-flex items-center gap-1.5 font-semibold text-[#2BB5B2] hover:text-white underline underline-offset-4 transition-colors whitespace-nowrap"
                            >
                              <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>Book Deal Review Call</span>
                            </a>
                          </div>
                        );
                      })()}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      30-day money-back guarantee · Paid Memo credits 100% toward Operator Pro ($149/mo) within 30 days.
                    </p>
                  </div>
                </div>

                {/* Unit 10: 1-Click Lender-Ready PDF Strip + Contextual Templates Link */}
                <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5 text-xs text-slate-600">
                    <div>
                      Need a lender-ready deal packet for <strong className="text-[#0A1628]">{gradeResult.normalizedAddress}</strong>?
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('/templates')}
                      className="inline-flex items-center gap-1 font-semibold text-[#1B365D] hover:text-[#1B7A78] underline underline-offset-4 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                      <span>Download SBA Business Plan &amp; Budget Workbooks ($39–$99 Vault) →</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {comparedStores.length >= 2 && (
                      <button
                        type="button"
                        data-testid="home-compare-stores-btn"
                        onClick={() => setComparisonDrawerOpen(true)}
                        className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#2BB5B2] hover:bg-[#239c99] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Compare Stores ({comparedStores.length})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="home-one-click-pdf-btn"
                      onClick={handleOneClickUnderwritingPdf}
                      className="min-h-[40px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white border border-[#C8A661]/55 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      {canDownloadUnderwritingPdf ? (
                        <FileDown className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                      )}
                      <span>1-Click Underwriting PDF</span>
                    </button>
                  </div>
                </div>

                {pdfDownloadNotice && (
                  <div
                    role="status"
                    className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900"
                  >
                    {pdfDownloadNotice}
                  </div>
                )}
              </div>
            </div>
          </section>
          );
        })()}

        {/* SECTION 2: FOUR DOORS (Buy · Sell · Run · Fix) */}
        <ThreeDoorSelectorBand onNavigate={onNavigate} />

        {/* SECTION 3: 3 DEAL VERDICTS (Houston / Phoenix / DFW) */}
        <section
          id="case-studies"
          aria-labelledby="case-studies-heading"
          data-testid="homepage-case-studies"
          className="bg-[#F8FAFC] border-b border-slate-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 space-y-9">
            <div className="max-w-3xl space-y-2.5">
              <h2
                id="case-studies-heading"
                className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0A1628]"
              >
                How three asking prices hold up
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Illustrative examples — anonymized deal patterns, not verified closed deals. See how asking prices look once CLEANBI™ red-flag caps, SBA 1.25x DSCR math, and competitor weaknesses are applied—then load any example straight into the calculator.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {PROVEN_CASE_STUDIES.map((study) => {
                const verdictTextColor =
                  study.tone === 'danger'
                    ? 'text-rose-700'
                    : study.tone === 'amber'
                      ? 'text-amber-700'
                      : 'text-emerald-700';
                const gradeAccentBorder =
                  study.tone === 'danger'
                    ? 'border-l-rose-500'
                    : study.tone === 'amber'
                      ? 'border-l-amber-500'
                      : 'border-l-emerald-600';

                return (
                  <article
                    key={study.id}
                    data-testid={`case-study-card-${study.id}`}
                    className="wbh-hover-elevate-card rounded-2xl border border-slate-200/90 bg-white p-6 flex flex-col justify-between gap-6 shadow-xs"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              data-testid={`case-study-example-tag-${study.id}`}
                              className="rounded bg-amber-300 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#0A1628]"
                            >
                              Example
                            </span>
                            <div className={`text-xs font-semibold ${verdictTextColor}`}>
                              {study.verdictBadge}
                            </div>
                          </div>
                          <h3 className="text-lg font-extrabold text-[#0A1628] leading-snug">
                            {study.marketTitle}
                          </h3>
                          <div className="text-xs font-mono font-semibold text-slate-500 tabular-nums">
                            {study.askingPriceLabel}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className={`font-mono text-base font-extrabold tabular-nums ${verdictTextColor}`}>
                            {study.cleanbiGrade} · {study.cleanbiScore}
                          </div>
                          <div className="text-[11px] text-slate-400">CLEANBI™</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-[#1D3461] tabular-nums border-y border-slate-100 py-3">
                        {study.keyMetrics.map((metric, idx) => (
                          <span key={metric} className="inline-flex items-center gap-2 whitespace-nowrap">
                            {idx > 0 && (
                              <span aria-hidden="true" className="text-slate-300">
                                &middot;
                              </span>
                            )}
                            <span className="font-semibold">{metric}</span>
                          </span>
                        ))}
                      </div>

                      <div className={`border-l-2 pl-3.5 space-y-1 ${gradeAccentBorder}`}>
                        <div className="text-[11px] font-semibold text-slate-500">
                          Plain-English Verdict
                        </div>
                        <p className="text-xs sm:text-sm text-slate-800 leading-relaxed font-medium">
                          {study.plainEnglishVerdict}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        data-testid={`case-study-load-${study.id}`}
                        onClick={() => handleLoadCaseStudyIntoSimulator(study)}
                        className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:border-[#0A1628] hover:bg-slate-50 text-[#0A1628] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                      >
                        <span>Run these numbers yourself</span>
                        <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </button>
                      <GrandStageIntakeLink
                        source="comp_card"
                        tone="light"
                        align="center"
                        address={study.address}
                        rev={study.simPrefill.monthlyGrossRevenue * 12}
                        cleanbi={study.cleanbiScore}
                        dscr={
                          study.keyMetrics
                            .find((m) => m.startsWith('DSCR '))
                            ?.replace(/[^0-9.]/g, '') ?? undefined
                        }
                        lease={
                          study.keyMetrics.some((m) => m.includes('15-Yr'))
                            ? '15+'
                            : undefined
                        }
                        testId={`comp-card-grand-stage-${study.id}`}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 4: COMPACT OPERATOR PROOF BAR (Sole homepage mention of "Three generations") */}
        <section
          id="operator-proof"
          aria-labelledby="operator-proof-heading"
          data-testid="compact-operator-proof-bar"
          className="bg-white border-b border-slate-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
            <div className="rounded-2xl border border-slate-200/90 bg-[#F8FAFC] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
              <div className="lg:col-span-3">
                <div className="aspect-[16/10] lg:aspect-[4/3] w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  <img
                    src={heroLaundryPhoto}
                    alt="Modern high-spin commercial laundromat floor standard"
                    width={640}
                    height={480}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-center"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>

              <div className="lg:col-span-5 space-y-2.5">
                <h2
                  id="operator-proof-heading"
                  className="text-xl sm:text-2xl font-bold tracking-tight text-[#0A1628]"
                >
                  Three generations on the laundromat floor
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Built from bare-concrete buildouts, hands-on machine rebuilds, and real store
                  ownership—with confidential brokerage executed by Nick Kremers at Grand Stage Exits.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    data-testid="operator-proof-about-link"
                    onClick={() => onNavigate('/about')}
                    className="text-xs sm:text-sm font-bold text-[#1B365D] hover:text-[#1B7A78] inline-flex items-center gap-1.5 underline decoration-slate-300 hover:decoration-[#1B7A78] underline-offset-4 transition-colors cursor-pointer"
                  >
                    <span>Read the full story &amp; Grand Stage Exits bio</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <blockquote className="lg:col-span-4 lg:border-l lg:border-slate-200 lg:pl-7 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9E7C38]">
                  <Quote className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Endorsed by Laundromat Larry</span>
                </div>
                <p className="text-xs sm:text-sm font-medium text-[#0A1628] leading-relaxed">
                  &ldquo;{LARRY_LARSEN_ENDORSEMENT.quote}&rdquo;
                </p>
                <footer className="text-xs text-slate-500">
                  — <strong className="text-slate-700">{LARRY_LARSEN_ENDORSEMENT.author}</strong>,{' '}
                  {LARRY_LARSEN_ENDORSEMENT.attribution}
                </footer>
              </blockquote>
            </div>
          </div>
        </section>

        {/* SECTION 5: PRICING (Free Scout, Operator Pro, Broker Elite + Service Guy AI Pro) */}
        <section
          id="pricing"
          aria-labelledby="pricing-heading"
          className="bg-[#F8FAFC]"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16 space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <h2
                id="pricing-heading"
                className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0A1628]"
              >
                Start free. Pay only when a deal is worth it.
              </h2>
              <p className="text-sm text-slate-600">
                Free Scout ($0), Operator Pro ($149/mo), Broker Elite ($399/mo), or standalone Service Guy AI Pro ($49/mo).
              </p>
            </div>

            <ZeroParalysisPricingSection
              onSelectTier={(tierId) => openCheckout(tierId)}
              onStartFree={focusHeroAddressInput}
              compactHeading
            />

            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#0A1628]">
                <ShieldCheck className="w-4 h-4 text-[#1B7A78] shrink-0" aria-hidden="true" />
                <span>30-day no-questions-asked money-back guarantee · Secured by Stripe</span>
              </span>
              <button
                type="button"
                onClick={() => onNavigate('/pricing')}
                className="min-h-[40px] lg:min-h-0 inline-flex items-center font-bold text-[#1B365D] hover:text-[#1B7A78] underline underline-offset-4 cursor-pointer"
              >
                View full comparison matrix &amp; credit packs →
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/templates')}
                className="min-h-[40px] lg:min-h-0 inline-flex items-center font-bold text-[#1B365D] hover:text-[#1B7A78] underline underline-offset-4 cursor-pointer"
              >
                Lender-ready workbooks ($39–$99 Vault) →
              </button>
            </div>

            {/* Compact FAQ Accordion */}
            <div id="faq" className="max-w-4xl mx-auto pt-6 space-y-5">
              <div className="space-y-1">
                <h2
                  id="faq-heading"
                  className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0A1628]"
                >
                  Questions people ask first
                </h2>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white overflow-hidden">
                {HOMEPAGE_FAQS.map((item, idx) => {
                  const isOpen = openFaqIdx === idx;
                  return (
                    <div key={item.question}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                        className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors cursor-pointer"
                      >
                        <span className="text-sm sm:text-base font-semibold text-[#0A1628]">
                          {item.question}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      {isOpen && (
                        <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed">
                          {item.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Final Dark Address Bar Band */}
          <div className="bg-[#0A1628] text-white border-t border-slate-800">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 py-14 text-center space-y-5">
              <div className="space-y-2">
                <h2
                  id="final-cta-heading"
                  className="text-3xl sm:text-4xl font-bold tracking-tight"
                >
                  Grade the location before you tour it.
                </h2>
                <p className="text-sm sm:text-base text-slate-300">
                  Paste any U.S. address for a free A–C {SCORE_NAME}™ grade. No signup. No credit card.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runFreeGrade(footerAddress, 'footer');
                }}
                noValidate
                className="max-w-xl mx-auto space-y-2.5 text-left"
              >
                <label htmlFor="footer-address-input" className="sr-only">
                  Property address to grade
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <PlacesAddressInput
                    id="footer-address-input"
                    value={footerAddress}
                    onChange={(nextVal) => {
                      setFooterAddress(nextVal);
                      setFooterSelectedPlace(null);
                      if (footerError) setFooterError(null);
                    }}
                    onSelectPlace={(place) => {
                      setFooterSelectedPlace(place);
                      runFreeGrade(place.formattedAddress, 'footer', place.location);
                    }}
                    placeholder="Enter any U.S. street address or ZIP..."
                    className="w-full min-h-[48px] px-4 py-2.5 text-sm sm:text-base text-[#0A1628] bg-white rounded-lg border border-transparent focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                  />
                  <button
                    type="submit"
                    disabled={gradeLoading}
                    className="min-h-[48px] px-6 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#b8954d] disabled:opacity-70 text-[#0A1628] text-sm sm:text-base font-extrabold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    {gradeLoading ? 'Grading...' : 'Get Free Grade'}
                  </button>
                </div>
                {footerError && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-amber-200 bg-white/10 border border-amber-400/30 rounded-md px-3 py-2"
                  >
                    {footerError}
                  </p>
                )}
              </form>

              <div className="pt-4 border-t border-white/15 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/due-diligence')}
                  className="min-h-[44px] lg:min-h-0 inline-flex items-center text-xs sm:text-sm text-slate-200 hover:text-[#C8A661] underline underline-offset-4 transition-colors cursor-pointer"
                >
                  Run the 19-Point Due-Diligence Auditor
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/funding')}
                  className="min-h-[44px] lg:min-h-0 inline-flex items-center text-xs sm:text-sm text-slate-200 hover:text-[#C8A661] underline underline-offset-4 transition-colors cursor-pointer"
                >
                  Need equipment, parts or SBA financing? Get quotes in 60 seconds.
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Global Dark/Industrial Footer with Compliance, Trust & Broker Disclosure intact */}
      <GlobalPublicFooter onNavigate={onNavigate} extraBottomPaddingMobile hideMappedStoresStat />

      {/* Mobile Sticky Bottom Bar (compact <= 14% mobile viewport + safe-area inset) */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-40 min-h-[52px] pb-[env(safe-area-inset-bottom)] bg-white/95 backdrop-blur-xs border-t border-slate-200 px-4 py-1 flex items-center justify-between gap-3">
        <span className="text-xs font-semibold text-[#0A1628] truncate">
          Free {SCORE_NAME}™ Grade
        </span>
        <button
          type="button"
          onClick={focusHeroAddressInput}
          className="min-h-[40px] px-4 py-1.5 rounded-md bg-[#C8A661] text-[#0A1628] text-xs font-bold whitespace-nowrap shrink-0"
        >
          Get my free grade
        </button>
      </div>

      {/* Paid Report / Plan Order & Automated Receipt Modal */}
      {activeCheckoutTier && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-modal-title"
          className="fixed inset-0 z-50 bg-[#0A1628]/60 overflow-y-auto flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full max-h-[92dvh] overflow-y-auto p-6 space-y-5 shadow-xl my-auto">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                  {activeCheckoutTier.billingLabel}
                </div>
                <h2 id="checkout-modal-title" className="text-lg font-bold text-[#0A1628] mt-0.5">
                  {activeCheckoutTier.name} —{' '}
                  <BrandedPrice>{activeCheckoutTier.priceDisplay}</BrandedPrice>
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutTierId(null)}
                aria-label="Close checkout dialog"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-[#0A1628] rounded"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {checkoutOutcome?.kind === 'checkout' ? (
              <div className="space-y-4">
                <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 space-y-1">
                  <div className="font-bold flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Secure Stripe Checkout Ready ({checkoutOutcome.orderId})</span>
                  </div>
                  <p className="text-xs">
                    Server-verified price: {checkoutOutcome.tierName} ({checkoutOutcome.priceDisplay}). Statement descriptor: WASHBIZHUB.
                  </p>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Your itemized receipt (with 30-day refund policy and 1-click Billing Portal link) is dispatched automatically upon Stripe payment confirmation.
                </p>
                <a
                  href={checkoutOutcome.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <span>Proceed to Stripe Checkout</span>
                  <ExternalLink className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                </a>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutTierId(null);
                      onNavigate('/refund-policy');
                    }}
                    className="text-xs font-semibold text-[#1D3461] underline underline-offset-4"
                  >
                    View 30-Day Refund Policy
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckoutTierId(null)}
                    className="text-xs font-medium text-slate-500 hover:text-[#0A1628]"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : checkoutOutcome?.kind === 'billing_portal' ? (
              <div className="space-y-4">
                <div className="p-4 rounded-md bg-sky-50 border border-sky-200 text-sm text-[#0A1628] space-y-1">
                  <div className="font-bold flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#2BB5B2] shrink-0" aria-hidden="true" />
                    <span>Duplicate-Subscription Protection Triggered</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {checkoutOutcome.reason}
                  </p>
                </div>
                <a
                  href={checkoutOutcome.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <span>Open Stripe Billing Portal</span>
                  <ExternalLink className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => setCheckoutTierId(null)}
                  className="w-full text-xs font-medium text-slate-500 hover:text-[#0A1628]"
                >
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleCompleteOrder(e)} className="space-y-4">
                {!activeCheckoutIsTemplate && (syncedLocation || activeCheckoutTier.id === 'acquisition_memo') && (
                  <div className="rounded-md bg-[#0A1628] text-white p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-1.5">
                      <span className="font-semibold text-[#2BB5B2]">
                        Synced Active Deal Snapshot ({pricing.activeValuationMode.toUpperCase()} Mode)
                      </span>
                      <span className="font-mono font-bold text-[#C8A661] tabular-nums">
                        {pricing.activeValuationMode === 'ebitda' && pricing.adjustedEbitdaMultiple > 0
                          ? `${pricing.adjustedEbitdaMultiple.toFixed(2)}x EBITDA`
                          : `${pricing.adjustedMultiple.toFixed(2)}x SDE`}
                      </span>
                    </div>
                    {syncedLocation && (
                      <div className="text-[11px] text-slate-200 truncate">
                        {syncedLocation.score > 0
                          ? `CLEANBI™ ${syncedLocation.grade} (${syncedLocation.score}/100)`
                          : 'CLEANBI™ Grade pending full inputs'}{' '}
                        · {syncedLocation.address}
                      </div>
                    )}
                    <div className="text-[11px] font-mono tabular-nums text-slate-300">
                      SDE {fmtUsd(pricing.verifiedAnnualSde)}/yr · EBITDA{' '}
                      {fmtUsd(pricing.verifiedAnnualEbitda)}/yr (−{fmtUsd(pricing.managerSalaryAnnual)} Mgr)
                      {pricing.realEstateAmortizationActive
                        ? ` · RE ${fmtUsd(pricing.realEstateAddonDollars)} (25-Yr SBA)`
                        : ''}
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-0.5 font-mono tabular-nums text-[11px]">
                      <div>
                        <div className="text-[10px] text-slate-400 font-sans">Target</div>
                        <div className="font-bold text-[#2BB5B2]">
                          {fmtUsd(pricing.targetNegotiationPrice)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400 font-sans">Max SBA</div>
                        <div className="font-bold text-white">
                          {fmtUsd(pricing.maxSbaBankableOffer)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400 font-sans">BOV Ask</div>
                        <div className="font-bold text-[#C8A661]">
                          {fmtUsd(pricing.recommendedAskingPrice)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {checkoutError && (
                  <p
                    role="alert"
                    className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
                  >
                    {checkoutError}
                  </p>
                )}

                <div>
                  <label
                    htmlFor="checkout-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Full Name *
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    required
                    value={checkoutName}
                    onChange={(e) => setCheckoutName(e.target.value)}
                    placeholder="Jordan Mercer"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="checkout-email"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Email for Report &amp; Receipt *
                  </label>
                  <input
                    id="checkout-email"
                    type="email"
                    required
                    value={checkoutEmail}
                    onChange={(e) => setCheckoutEmail(e.target.value)}
                    placeholder="jordan@example.com"
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                  />
                </div>

                {!activeCheckoutIsTemplate && (
                  <div>
                    <label
                      htmlFor="checkout-address"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Target Property Address
                    </label>
                    <input
                      id="checkout-address"
                      type="text"
                      value={checkoutAddress}
                      onChange={(e) => setCheckoutAddress(e.target.value)}
                      placeholder="2100 Ross Ave, Dallas, TX 75201"
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                    />
                  </div>
                )}

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {LEGAL_COPY.refundGuarantee} Priced strictly server-side via Stripe Checkout with duplicate-subscription protection.
                </p>

                <button
                  type="submit"
                  disabled={checkoutSubmitting}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {checkoutSubmitting
                    ? 'Preparing Secure Stripe Session...'
                    : `Continue to Stripe — ${activeCheckoutTier.priceDisplay}`}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* CLEANBI™ Grade #2 & #3 Email Gate Modal */}
      {emailGateOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cleanbi-email-gate-title"
          className="fixed inset-0 z-50 bg-[#0A1628]/70 backdrop-blur-xs overflow-y-auto flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full max-h-[92dvh] overflow-y-auto shadow-2xl my-auto">
            <div className="px-5 py-4 bg-[#0A1628] text-white flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                  Unlock 2 More Free CLEANBI™ Grades
                </div>
                <h2 id="cleanbi-email-gate-title" className="text-lg font-bold mt-0.5">
                  Continue Grading Free With Your Email
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEmailGateOpen(false)}
                aria-label="Close email unlock dialog"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white rounded"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleUnlockEmailGrades(e)} className="p-5 sm:p-6 space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                You have used your 1 free anonymous CLEANBI™ lookup. Enter your email to unlock{' '}
                <strong className="text-[#0A1628]">2 additional free grades</strong> (3 total) and save Deal Simulator snapshots.
              </p>

              {pendingGrade?.address && (
                <div className="rounded-md bg-[#F4F7FA] border border-slate-200 px-3 py-2 text-xs text-[#1B365D]">
                  <span className="text-slate-500">Queued address: </span>
                  <strong className="font-semibold">{pendingGrade.address}</strong>
                </div>
              )}

              <div>
                <label
                  htmlFor="cleanbi-unlock-email"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Work or Personal Email *
                </label>
                <input
                  id="cleanbi-unlock-email"
                  type="email"
                  required
                  autoFocus
                  value={emailGateInput}
                  onChange={(e) => setEmailGateInput(e.target.value)}
                  placeholder="buyer@example.com"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                />
              </div>

              {emailGateError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2"
                >
                  {emailGateError}
                </p>
              )}

              <button
                type="submit"
                disabled={emailGateSubmitting}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] disabled:opacity-60 text-[#0A1628] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>
                  {emailGateSubmitting
                    ? 'Unlocking +2 Free Grades...'
                    : 'Unlock 2 Free Grades & Grade Address'}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>No credit card required.</span>
                <button
                  type="button"
                  onClick={() => {
                    setEmailGateOpen(false);
                    openProUpgradeModal('Unlimited CLEANBI™ Grades & Deal Simulator Pro', 'pro_monthly');
                  }}
                  className="font-semibold text-[#1B365D] hover:underline"
                >
                  Already Pro or Admin?
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CLEANBI™ Grade #4+ Hard Paywall Upgrade Modal */}
      {hardPaywallOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cleanbi-hard-paywall-title"
          className="fixed inset-0 z-50 bg-[#0A1628]/75 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start justify-center"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[92dvh] overflow-y-auto shadow-2xl my-auto">
            <div className="px-5 py-4 bg-[#0A1628] text-white flex items-start justify-between gap-4 border-b border-white/10">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#C8A661]">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>3 of 3 Free CLEANBI™ Grades Used</span>
                </div>
                <h2 id="cleanbi-hard-paywall-title" className="text-lg sm:text-xl font-bold">
                  Upgrade to Underwrite More Locations
                </h2>
                <p className="text-xs text-slate-300">
                  {pendingGrade?.address
                    ? `Unlock full underwriting for ${pendingGrade.address} or get unlimited CLEANBI™ grading with Pro.`
                    : 'Choose a single-deal report or upgrade to Pro ($149/mo) for unlimited CLEANBI™ grades and full Deal Simulator Pro access.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHardPaywallOpen(false)}
                aria-label="Close upgrade paywall"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 rounded shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    'full_cleanbi',
                    'acquisition_memo',
                    'buyer_bundle',
                    'pro_monthly',
                  ] as const
                ).map((tierId) => {
                  const tier = PRICING_TIERS[tierId];
                  const isFeatured = tierId === 'acquisition_memo' || tierId === 'pro_monthly';
                  return (
                    <div
                      key={tier.id}
                      className={`p-4 rounded-lg border flex flex-col justify-between gap-3 ${
                        tierId === 'acquisition_memo'
                          ? 'bg-[#0A1628] text-white border-[#0A1628]'
                          : 'bg-[#F8FAFC] text-[#0A1628] border-slate-200'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold">{tier.name}</span>
                          <span
                            className={`font-mono text-base font-extrabold tabular-nums ${
                              tierId === 'acquisition_memo' ? 'text-[#C8A661]' : 'text-[#0A1628]'
                            }`}
                          >
                            <BrandedPrice>{tier.priceDisplay}</BrandedPrice>
                          </span>
                        </div>
                        <p
                          className={`text-xs leading-snug ${
                            tierId === 'acquisition_memo' ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          {tier.summary}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setHardPaywallOpen(false);
                          openCheckout(tier.id, pendingGrade?.address || heroAddress);
                        }}
                        className={`w-full min-h-[38px] px-3.5 py-2 rounded-md text-xs font-bold transition-colors ${
                          isFeatured
                            ? 'bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628]'
                            : 'bg-[#0A1628] hover:bg-[#1D3461] text-white'
                        }`}
                      >
                        {tier.ctaLabel}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setHardPaywallOpen(false);
                    onNavigate('/pricing');
                  }}
                  className="font-bold text-[#1B365D] hover:text-[#2BB3A3] underline underline-offset-4"
                >
                  View all 6 tiers &amp; comparison matrix →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHardPaywallOpen(false);
                    openProUpgradeModal('Subscriber / Admin Verification', 'pro_monthly');
                  }}
                  className="font-semibold text-slate-600 hover:text-[#0A1628] underline underline-offset-4"
                >
                  Already Pro or Admin? Sign in / Verify
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Deal Simulator Pro / Broker Subscription Paywall Modal */}
      {proPaywallOpen && (
        <Suspense fallback={null}>
          <ProPaywallModal
            open={proPaywallOpen}
            onClose={() => setProPaywallOpen(false)}
            featureLabel={proPaywallFeature}
            initialTier={proPaywallTier}
            syncedAddress={syncedLocation?.address || simProInput.propertyLabel}
            onVerifiedSubscription={(sub) => setVerifiedSub(sub)}
          />
        </Suspense>
      )}

      {/* Unit 10: Floating Compact Compare Stores Trigger when >=2 properties analyzed */}
      {comparedStores.length >= 2 && !comparisonDrawerOpen && (
        <div className="fixed bottom-4 right-4 z-40">
          <button
            type="button"
            data-testid="floating-compare-stores-btn"
            onClick={() => setComparisonDrawerOpen(true)}
            className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0A1628] hover:bg-[#132542] text-white border border-[#C8A661] shadow-xl text-xs font-extrabold inline-flex items-center gap-2 transition-colors"
          >
            <Columns3 className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
            <span>Compare Stores ({comparedStores.length})</span>
          </button>
        </div>
      )}

      {/* Side-by-Side Subject vs. Competitor Comparison Drawer */}
      {comparisonDrawerOpen && (
        <Suspense fallback={null}>
          <StoreComparisonDrawer
            open={comparisonDrawerOpen}
            onClose={() => setComparisonDrawerOpen(false)}
            stores={comparedStores}
            activeAddress={gradeResult?.normalizedAddress || syncedLocation?.address || null}
            onSelectStore={handleSelectComparedStore}
            onReturnToOriginalSubject={
              originalSubjectStore || primarySubjectStore
                ? handleReturnToOriginalSubject
                : undefined
            }
            onRemoveStore={removeComparedStore}
            onClearAll={clearComparedStores}
          />
        </Suspense>
      )}

      {/* Free-Tier 1-Click PDF Unlock Modal */}
      {pdfUnlockOpen && (
        <Suspense fallback={null}>
          <PdfPacketUnlockModal
            open={pdfUnlockOpen}
            onClose={() => setPdfUnlockOpen(false)}
            propertyAddress={
              gradeResult?.normalizedAddress || syncedLocation?.address || simProInput.propertyLabel
            }
            onChooseCreditPack={() =>
              openCreditPackModal(
                'Buy a 5-Grade Credit Pack ($49) to unlock instant 3-page lender-ready underwriting PDFs.'
              )
            }
            onChooseAcquisitionMemo={() =>
              openCheckout(
                'acquisition_memo',
                gradeResult?.normalizedAddress || syncedLocation?.address || ''
              )
            }
            onChooseProPlan={() =>
              openProUpgradeModal('1-Click Branded Underwriting Sheet PDF Export', 'pro_monthly')
            }
          />
        </Suspense>
      )}
    </div>
  );
}
