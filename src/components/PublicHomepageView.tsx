import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Coins,
  Columns3,
  Droplets,
  ExternalLink,
  Eye,
  FileDown,
  Lock,
  Mail,
  Play,
  ShieldCheck,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import PlacesAddressInput from './PlacesAddressInput';
import { DscrGaugeDial, ExpenseWaterfallBar } from './DealVisualCharts';
import PrecisionSlider, { type PrecisionSliderTone } from './PrecisionSlider';
import LivePricingBandBar from './LivePricingBandBar';
import DealLeversPanel from './DealLeversPanel';
import SbaGuardrailsPanel from './SbaGuardrailsPanel';
import EquipmentValuationPanel from './EquipmentValuationPanel';
import PublicMegaMenuHeader from './PublicMegaMenuHeader';
import GlobalPublicFooter from './GlobalPublicFooter';
import type { VerifiedSubscriptionPayload } from './ProPaywallModal';
import DataConfidencePill from './DataConfidencePill';
import LiveIntelBadgesStrip from './LiveIntelBadgesStrip';
import DealAdvisorPanel from './DealAdvisorPanel';
import UnderwritingProgressDeck from './UnderwritingProgressDeck';
import { InstitutionalEmptyState } from './InstitutionalStates';
import ContextualDealActionBar from './ContextualDealActionBar';

const LaundromatCompetitorMap = lazy(() => import('./LaundromatCompetitorMap'));
const ProPaywallModal = lazy(() => import('./ProPaywallModal'));
const TemplatePreviewModal = lazy(() => import('./TemplatePreviewModal'));
const DoctrineBookShowcase = lazy(() => import('./DoctrineBookShowcase'));
const StoreComparisonDrawer = lazy(() => import('./StoreComparisonDrawer'));
const PdfPacketUnlockModal = lazy(() => import('./PdfPacketUnlockModal'));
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
import heroLaundryPhoto from '../assets/images/hero_modern_laundromat_1795800244776.jpg';
import {
  FOUNDER_GENERATIONS,
  HOMEPAGE_FAQS,
  LEGAL_COPY,
  SCORE_NAME,
  VERIFIED_METRICS,
} from '../config/brand-constants';
import {
  isTemplateTierId,
  PRICE_LADDER_ORDER,
  PRICING_TIERS,
  PRO_COMPARISON_LINE,
  type PricingTierId,
} from '../config/pricing';
import {
  getPublicOperatorWorkbooks,
  OPERATOR_VAULT_BUNDLE,
  type OperatorWorkbook,
} from '../config/operator-workbooks';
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
import {
  evaluateProAccess,
  FREE_HOMEPAGE_ASKING_PRICE_CAP,
  PRO_MAX_ASKING_PRICE,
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
import ListingBillboardShowcase from './marketplace/ListingBillboardShowcase';
import { VERIFIED_COMMUNITY_LISTINGS } from '../config/marketplace-catalog';
import { fetchPublishedMarketplaceListings } from '../lib/marketplace-firestore';
import {
  ARCHETYPE_LABELS,
  buildSimProPrefillFromListing,
  computeImpliedMultiple,
  getTotalMachineCount,
  hasDisclosedFinancials,
  type MarketplaceListing,
} from '../engines/marketplace-matching';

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

const SAMPLE_PREVIEW_ADDRESS = '2100 Ross Ave, Dallas, TX 75201';
const SAMPLE_PREVIEW_RESULT = evaluateAddressFreeGrade(SAMPLE_PREVIEW_ADDRESS);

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
  const [isAdjustingDeal, setIsAdjustingDeal] = useState(false);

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

  // Stripe return banner (?checkout=success&order=...&tier=...)
  const [stripeReturnBanner, setStripeReturnBanner] = useState<{
    status: 'success' | 'cancelled';
    orderId: string;
    tierName: string;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('checkout');
    const orderId = params.get('order') ?? '';
    const tierKey = (params.get('tier') ?? '') as PricingTierId;
    if (status === 'success') {
      return {
        status: 'success',
        orderId,
        tierName: PRICING_TIERS[tierKey]?.name || 'WashBizHub Order',
      };
    }
    if (status === 'cancelled') {
      return {
        status: 'cancelled',
        orderId,
        tierName: PRICING_TIERS[tierKey]?.name || 'WashBizHub Order',
      };
    }
    return null;
  });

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
    levers,
    viewPerspective,
    equipmentInput,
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
    updateLevers,
    setViewPerspective,
    updateEquipmentInput,
    updateEquipmentTier,
    setWorkingCapitalReserve,
    setValuationMode,
    toggleValueAddChip,
    applyRecommendedPrice,
  } = useActiveDeal();

  const [pdfUnlockOpen, setPdfUnlockOpen] = useState(false);
  const [pdfDownloadNotice, setPdfDownloadNotice] = useState<string | null>(null);
  const [lastCreditRunActive, setLastCreditRunActive] = useState(false);
  const [liveMarketplaceListings, setLiveMarketplaceListings] = useState<MarketplaceListing[]>(
    () => [...VERIFIED_COMMUNITY_LISTINGS]
  );

  useEffect(() => {
    let cancelled = false;
    fetchPublishedMarketplaceListings().then((fetched) => {
      if (!cancelled && fetched.length > 0) {
        const seen = new Set<string>();
        const merged: MarketplaceListing[] = [];
        for (const item of [...fetched, ...VERIFIED_COMMUNITY_LISTINGS]) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        setLiveMarketplaceListings(merged);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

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
      confidenceBreakdown,
      workingCapitalReserve,
      competitors: (liveLookup?.competitors ?? []).map((c) => ({
        name: c.name,
        address: c.formattedAddress,
        distanceMiles: c.distanceMiles,
        rating: c.rating,
        reviewCount: c.userRatingCount,
      })),
    });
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
    onNavigate(`/laundromat-valuation-calculator?focusSection=${encodeURIComponent(targetTab)}`);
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

  useEffect(() => {
    const scriptId = 'wbh-faq-jsonld';
    let scriptEl = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = scriptId;
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: HOMEPAGE_FAQS.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, []);

  function focusHeroAddressInput() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => {
      heroInputRef.current?.focus();
    }, 250);
  }

  function applyWhatIfEquityMove(tier: 'vend' | 'lease' | 'double_down') {
    const baseGross = simProInput.monthlyGrossRevenue;
    if (tier === 'vend') {
      const nextChips = levers.valueAddChips.includes('vend_price_lift')
        ? levers.valueAddChips
        : [...levers.valueAddChips, 'vend_price_lift' as const];
      updateSimProInput({
        monthlyGrossRevenue: Math.min(250_000, baseGross + 600),
      });
      updateLevers({ valueAddChips: nextChips });
    } else if (tier === 'lease') {
      const targetRent = Math.min(simProInput.monthlyRent, Math.round(baseGross * 0.2));
      updateSimProInput({ monthlyRent: Math.max(1_000, targetRent) });
      updateLevers({ leaseTerm: '10_plus' });
    } else {
      const mergedChips = Array.from(
        new Set([...levers.valueAddChips, 'vend_price_lift' as const, 'wdf' as const, 'dexter_retool' as const])
      );
      updateSimProInput({
        monthlyGrossRevenue: Math.min(250_000, baseGross + 4_800),
      });
      updateLevers({
        equipmentAge: '0_5',
        leaseTerm: '10_plus',
        booksVerification: 'card_verified',
        valueAddChips: mergedChips,
      });
    }
    const el = document.getElementById('simulator');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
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

  const [previewWorkbook, setPreviewWorkbook] = useState<OperatorWorkbook | null>(null);
  const publicWorkbooks = useMemo(() => getPublicOperatorWorkbooks(), []);

  const activeCheckoutTier = checkoutTierId ? PRICING_TIERS[checkoutTierId] : null;
  const activeCheckoutIsTemplate = activeCheckoutTier ? isTemplateTierId(activeCheckoutTier.id) : false;
  const fullCleanbiBreakdownUnlocked =
    proAccess.unlocked || Boolean(gradeGateDecision?.fullBreakdownUnlocked);
  const homepageAskingMax = proAccess.unlocked
    ? PRO_MAX_ASKING_PRICE
    : FREE_HOMEPAGE_ASKING_PRICE_CAP;

  function handleHomepageAskingSlider(nextVal: number) {
    if (!proAccess.unlocked && nextVal > FREE_HOMEPAGE_ASKING_PRICE_CAP) {
      updateSimProInput({ askingPrice: FREE_HOMEPAGE_ASKING_PRICE_CAP });
      openProUpgradeModal('$1M–$3.5M Institutional Asking Price Ceiling', 'pro_monthly');
      return;
    }
    updateSimProInput({ askingPrice: nextVal });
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
            className={`border-b ${
              stripeReturnBanner.status === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {stripeReturnBanner.status === 'success'
                    ? `Payment received for ${stripeReturnBanner.tierName}${
                        stripeReturnBanner.orderId ? ` (${stripeReturnBanner.orderId})` : ''
                      }. Your itemized receipt and Billing Portal link are being sent to your email.`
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

        {/* SECTION 1: HERO */}
        <section
          aria-labelledby="hero-heading"
          className="bg-white border-b border-slate-200/80"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="space-y-4">
                <h1
                  id="hero-heading"
                  className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#0A1628] leading-[1.08] text-balance"
                >
                  Underwrite the location before you offer.
                </h1>
                <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                  Paste any U.S. address. Get a free A–C grade on renter density, competition and income in about 30 seconds. Built by a third-generation laundromat family.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runFreeGrade(heroAddress, 'hero');
                }}
                noValidate
                className="space-y-2.5 max-w-xl"
              >
                <label htmlFor="hero-address-input" className="sr-only">
                  Enter any U.S. laundromat street address, city, or ZIP code
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <PlacesAddressInput
                    id="hero-address-input"
                    inputRef={heroInputRef}
                    value={heroAddress}
                    onChange={(nextVal) => {
                      setHeroAddress(nextVal);
                      setHeroSelectedPlace(null);
                      if (heroError) setHeroError(null);
                    }}
                    onSelectPlace={(place) => {
                      setHeroSelectedPlace(place);
                      runFreeGrade(place.formattedAddress, 'hero', place.location);
                    }}
                    showPinIcon
                    placeholder="2100 Ross Ave, Dallas, TX 75201"
                    className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 text-sm sm:text-base text-[#0A1628] bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2] focus:border-[#2BB5B2]"
                  />
                  <button
                    type="submit"
                    disabled={gradeLoading}
                    className="min-h-[48px] px-6 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] disabled:opacity-70 text-[#0A1628] text-sm sm:text-base font-bold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A1628]"
                  >
                    {gradeLoading ? 'Grading...' : 'Get my free grade'}
                  </button>
                </div>

                {heroError && (
                  <p
                    role="alert"
                    className="text-xs sm:text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
                  >
                    {heroError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-slate-600 pt-1">
                  <span className="font-medium text-[#0A1628]">No signup. No credit card.</span>
                  <span aria-hidden="true" className="text-slate-300">
                    &middot;
                  </span>
                  <span className="tabular-nums text-[#1D3461]">
                    {reportsRunCount === null
                      ? 'Syncing live CLEANBI™ counter...'
                      : reportsRunCount === 0
                        ? 'Live CLEANBI™ report engine ready'
                        : `${reportsRunCount.toLocaleString()} live CLEANBI™ ${
                            reportsRunCount === 1 ? 'grade' : 'grades'
                          } run`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 pt-0.5">
                  <span>Try a live market:</span>
                  {[
                    { label: 'Dallas, TX', address: '2100 Ross Ave, Dallas, TX 75201' },
                    { label: 'Chicago, IL', address: '233 S Wacker Dr, Chicago, IL 60606' },
                    { label: 'Austin, TX', address: '4210 S Congress Ave, Austin, TX 78745' },
                  ].map((sample, idx) => (
                    <span key={sample.label} className="inline-flex items-center gap-2.5">
                      {idx > 0 && (
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={gradeLoading}
                        onClick={() => void runFreeGrade(sample.address, 'hero')}
                        className="font-medium text-[#1D3461] hover:text-[#0A1628] underline decoration-slate-300 hover:decoration-[#C8A661] underline-offset-4 disabled:opacity-50 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] rounded"
                      >
                        {sample.label}
                      </button>
                    </span>
                  ))}
                </div>
              </form>
            </div>

            {/* Right Founder / Product Visual Showcase */}
            <div className="lg:col-span-5">
              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] overflow-hidden shadow-sm">
                <div className="aspect-video w-full overflow-hidden bg-slate-100">
                  <img
                    src="/assets/aistudio/935559381_29699609143006676_6839380620542975880_n_9653a227.jpg"
                    alt="Illuminated brick commercial LAUNDROMAT storefront at dusk with a SOLD BY NICK KREMERS WashBizHub window sign, Nick Kremers handing storefront keys to the new owner outside the glass windows showing stainless-steel washers inside"
                    className="w-full h-full object-cover object-center"
                  />
                </div>
                <div className="p-5 bg-white border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                        Sample {SCORE_NAME}™ Grade Preview
                      </div>
                      <div className="text-sm font-semibold text-[#0A1628] mt-0.5 truncate">
                        {SAMPLE_PREVIEW_RESULT.normalizedAddress}
                      </div>
                    </div>
                    <div
                      className={`px-3 py-1.5 rounded-md border font-mono text-lg font-bold tabular-nums shrink-0 ${gradeAccentClasses(
                        SAMPLE_PREVIEW_RESULT.grade
                      )}`}
                    >
                      {SAMPLE_PREVIEW_RESULT.grade} &middot; {SAMPLE_PREVIEW_RESULT.score}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <div className="text-slate-500">Renter Density</div>
                      <div className="font-mono font-semibold text-[#0A1628] tabular-nums no-underline mt-0.5">
                        {SAMPLE_PREVIEW_RESULT.renterDensityPercent}%
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Median Income</div>
                      <div
                        data-testid="sample-card-median-income"
                        className="font-mono font-semibold text-[#0A1628] tabular-nums no-underline mt-0.5"
                      >
                        {fmtUsd(SAMPLE_PREVIEW_RESULT.medianHouseholdIncome)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">1.5 mi Rivals</div>
                      <div className="font-mono font-semibold text-[#0A1628] tabular-nums no-underline mt-0.5">
                        {SAMPLE_PREVIEW_RESULT.competitorsWithin1_5Miles}{' '}
                        {SAMPLE_PREVIEW_RESULT.competitorsWithin1_5Miles === 1 ? 'store' : 'stores'}
                      </div>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-500">
                      Underwriting Accuracy
                    </span>
                    <DataConfidencePill
                      breakdown={confidenceBreakdown}
                      onJumpToTarget={handleConfidenceJump}
                      sampleBadge
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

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

        {/* ULTRA-VISIBLE LAUNDROMAT MARKETPLACE SPOTLIGHT (ZERO FAKE FILLER LISTINGS) */}
        {!gradeResult && !gradeLoading && !gradeCompleting && (
          <section
            aria-label="WashBizHub Laundromat Marketplace Spotlight"
            data-testid="homepage-marketplace-spotlight"
            className="bg-white border-b border-slate-200/80"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
                <div className="max-w-2xl space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A86B2D]">
                    {liveMarketplaceListings.length > 0
                      ? 'WashBizHub Marketplace · Verified Active Inventory'
                      : 'WashBizHub Marketplace · Direct Seller Billboard'}
                  </p>
                  <h2
                    className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628]"
                    style={{ textWrap: 'balance' }}
                  >
                    {liveMarketplaceListings.length > 0
                      ? 'Inspect verified laundromats, sign instant NDAs, and underwrite fair value in one click'
                      : 'List your laundromat in front of verified SBA & cash buyers — without leaking your address'}
                  </h2>
                  <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                    {liveMarketplaceListings.length > 0
                      ? 'Browse verified listings without pre-baked scores—then launch any listing straight into Deal Simulator Pro, set up Smart Match alerts, or list your own store confidentially.'
                      : 'No fake placeholder deals. Below is our live Listing Billboard showing how your asking price, NDA-locked location, floor photos, and walkthrough video appear to qualified buyers.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    data-testid="homepage-explore-marketplace-cta"
                    onClick={() => onNavigate('/marketplace')}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold text-white bg-gradient-to-b from-[#C98A42] to-[#A66A26] border border-[#965C1D] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_2px_6px_rgba(166,106,38,0.28)] hover:from-[#D4944B] hover:to-[#B2732B] active:translate-y-px transition-all cursor-pointer"
                  >
                    {liveMarketplaceListings.length > 0
                      ? `Explore ${liveMarketplaceListings.length} Verified Listing${
                          liveMarketplaceListings.length === 1 ? '' : 's'
                        }`
                      : 'Open Marketplace & Smart Match'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-testid="homepage-list-store-cta"
                    onClick={() => onNavigate('/sell-your-laundromat')}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold text-[#0A1628] bg-gradient-to-b from-white to-slate-50 border border-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(15,23,42,0.06)] hover:border-slate-400 hover:bg-slate-50 active:translate-y-px transition-all cursor-pointer"
                  >
                    List Confidentially
                  </button>
                </div>
              </div>

              {liveMarketplaceListings.length === 0 ? (
                <ListingBillboardShowcase
                  variant="full"
                  onListStore={() => onNavigate('/sell-your-laundromat')}
                  onPreviewDealRoom={() => onNavigate('/marketplace?preview=billboard')}
                  onAnalyzeExample={(listing) => {
                    updateSimProInput(buildSimProPrefillFromListing(listing, null));
                    onNavigate('/laundromat-valuation-calculator');
                  }}
                />
              ) : (
                <div className="space-y-8">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {liveMarketplaceListings.slice(0, 3).map((listing) => {
                      const disclosed = hasDisclosedFinancials(listing);
                      const multiple = computeImpliedMultiple(listing.askingPrice, listing.annualSde);
                      const totalMachines = getTotalMachineCount(listing);
                      const askingLabel = listing.askingPriceNote
                        ? `${fmtUsd(listing.askingPrice)} ${listing.askingPriceNote}`
                        : fmtUsd(listing.askingPrice);
                      return (
                        <article
                          key={listing.id}
                          data-testid={`homepage-spotlight-card-${listing.id}`}
                          className="group bg-white rounded-xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:shadow-[0_12px_32px_rgba(10,22,40,0.08)] hover:border-slate-300 transition-all overflow-hidden flex flex-col"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate(`/marketplace?listing=${encodeURIComponent(listing.id)}`)
                            }
                            className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C98A42]"
                            aria-label={`Inspect ${listing.headline} in WashBizHub Marketplace`}
                          >
                            <img
                              src={listing.images[0]}
                              alt={`${listing.headline} — ${listing.city}, ${listing.state}`}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                            />
                            <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0A1628]/80 via-[#0A1628]/25 to-transparent pointer-events-none" />
                            <div className="absolute top-3 left-3 flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#0A1628]/85 text-white backdrop-blur-sm border border-white/10">
                                {listing.ndaRequired ? (
                                  <>
                                    <Lock className="w-3 h-3 text-[#E2B47A]" />
                                    NDA Protected Vault
                                  </>
                                ) : (
                                  <>
                                    <Unlock className="w-3 h-3 text-[#2BB5B2]" />
                                    {listing.sellerDirectPhone ? 'Seller Direct' : 'Open Address'}
                                  </>
                                )}
                              </span>
                            </div>
                            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white text-xs">
                              <span className="font-medium tracking-tight">
                                {listing.city}, {listing.state}
                                {listing.zipCode ? ` ${listing.zipCode}` : ''}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-white/90">
                                <Play className="w-3 h-3 fill-current" />
                                {listing.videoDurationLabel || 'Photo Tour'}
                              </span>
                            </div>
                          </button>

                          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                                {ARCHETYPE_LABELS[listing.archetype]} · {totalMachines} Machines
                              </p>
                              <h3 className="text-[16px] font-semibold text-[#0A1628] leading-snug line-clamp-2">
                                {listing.headline}
                              </h3>
                            </div>

                            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100">
                              <div>
                                <div className="text-[11px] text-slate-500">Asking</div>
                                <div className="font-mono font-semibold text-sm text-[#0A1628] tabular-nums whitespace-nowrap">
                                  {askingLabel}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-500">
                                  {disclosed ? 'Annual SDE' : 'Financials'}
                                </div>
                                <div
                                  className={
                                    disclosed
                                      ? 'font-mono font-semibold text-sm text-[#0F766E] tabular-nums'
                                      : 'font-semibold text-[13px] text-slate-700'
                                  }
                                >
                                  {disclosed ? fmtUsd(listing.annualSde) : 'Ask Seller'}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-500">
                                  {disclosed ? 'Multiple' : 'Tenure'}
                                </div>
                                <div
                                  className={
                                    disclosed
                                      ? 'font-mono font-semibold text-sm text-[#0A1628] tabular-nums'
                                      : 'font-semibold text-[13px] text-slate-700'
                                  }
                                >
                                  {disclosed
                                    ? `${multiple.toFixed(2)}x`
                                    : listing.tenureLabel || `${totalMachines} Units`}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                onNavigate(`/marketplace?listing=${encodeURIComponent(listing.id)}`)
                              }
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-semibold text-[#0A1628] bg-slate-50 hover:bg-slate-100 border border-slate-200/90 transition-colors cursor-pointer"
                            >
                              Inspect 10 Photos &amp; Seller Details
                              <ArrowUpRight className="w-3.5 h-3.5 text-[#A86B2D]" />
                            </button>
                          </div>
                        </article>
                      );
                    })}

                    {/* Balanced Companion Slot when < 3 listings so 1440px desktop has zero empty columns */}
                    {liveMarketplaceListings.length < 3 && (
                      <div
                        data-testid="homepage-spotlight-billboard-slot"
                        className={`${
                          liveMarketplaceListings.length === 1 ? 'md:col-span-2' : 'md:col-span-1'
                        } rounded-xl bg-[#0A1628] text-white border border-slate-800 p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-md`}
                      >
                        <div className="space-y-4">
                          <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#C8A661] font-semibold">
                            Open Billboard Slot · Feature Your Laundromat Next
                          </div>
                          <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white leading-snug [text-wrap:balance]">
                            Put Your Asking Price, NDA-Protected Location &amp; Floor Video in Front
                            of Qualified Buyers.
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-xl">
                            Zero fake filler deals on WashBizHub. List seller-direct with your phone
                            number, or protect your exact address, lease, and water bills inside our
                            24-month Mutual NDA vault while buyers underwrite in Deal Simulator Pro.
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs text-slate-200">
                            <div className="rounded-lg bg-[#112038] border border-slate-800 p-3.5">
                              <div className="font-mono text-[10px] uppercase tracking-wider text-[#E5C989]">
                                01. Flexible Privacy
                              </div>
                              <div className="font-semibold text-white mt-1">
                                NDA Vault or Seller-Direct Phone
                              </div>
                            </div>
                            <div className="rounded-lg bg-[#112038] border border-slate-800 p-3.5">
                              <div className="font-mono text-[10px] uppercase tracking-wider text-[#E5C989]">
                                02. Full Media Stage
                              </div>
                              <div className="font-semibold text-white mt-1">
                                Floor Photos &amp; Guided Video Tour
                              </div>
                            </div>
                            <div className="rounded-lg bg-[#112038] border border-slate-800 p-3.5">
                              <div className="font-mono text-[10px] uppercase tracking-wider text-[#E5C989]">
                                03. Live Underwriting
                              </div>
                              <div className="font-semibold text-white mt-1">
                                1-Click SBA &amp; Cash Modeling
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800/90">
                          <button
                            type="button"
                            onClick={() => onNavigate('/sell-your-laundromat')}
                            className="h-11 px-5 rounded-lg bg-gradient-to-b from-[#D8BA74] to-[#B79144] hover:from-[#E1C482] hover:to-[#C39D4E] text-[#0A1628] text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-[0_2px_6px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.48)] transition-all cursor-pointer whitespace-nowrap"
                          >
                            <span>List Your Laundromat Confidentially</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate('/marketplace?preview=billboard')}
                            className="h-11 px-4 rounded-lg border border-slate-700 bg-[#13223A] hover:border-[#C8A661] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <span>Preview NDA Example Format</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {liveMarketplaceListings.length >= 3 && (
                    <ListingBillboardShowcase
                      variant="compact"
                      onListStore={() => onNavigate('/sell-your-laundromat')}
                      onPreviewDealRoom={() => onNavigate('/marketplace?preview=billboard')}
                      onAnalyzeExample={(listing) => {
                        updateSimProInput(buildSimProPrefillFromListing(listing, null));
                        onNavigate('/laundromat-valuation-calculator');
                      }}
                    />
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* PRE-SCAN ALWAYS EXIT-READY BRIEFING (What / Why / Where / How + Interactive What-If Equity Ladder) */}
        {!gradeResult && !gradeLoading && !gradeCompleting && (
          <section
            aria-label="Always Exit-Ready Laundromat Equity Briefing"
            data-testid="homepage-prescan-briefing"
            className="bg-[#F8FAFC] border-b border-slate-200"
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
              <InstitutionalEmptyState
                schematic="radar"
                layout="horizontal"
                eyebrow="Always Exit-Ready Intelligence · Pre-Scan Briefing"
                title="Every laundromat is always potentially for sale — know your real asking price and what moves it"
                description="Paste any U.S. store address above to launch a live 4-engine underwriting scan, or test a real What-If equity move on the live DSCR gauge below."
                framework={{
                  what: 'Runs Google Maps 1/3/5-mi self-serve rival recon, U.S. Census ACS renter & income tracts, and live EIA state commercial electric & gas tariffs.',
                  why: 'Laundromats trade at 3.5x–5.0x SDE. Every +$500/mo in verified bottom-line profit adds ~$25,000 in asking price—and fixing lease term + equipment lifts your multiple too.',
                  where: 'Hidden equity leaks hide in rent >20% of gross, underpriced 60–80lb washers, sub-10-year leases, and unverified cash-only books.',
                  how: 'Scan your address (or a target store) to establish your baseline, then verify water bills & fleet mix to push confidence from 45% to 96% SBA lender-ready.',
                }}
                whatIfScenarios={[
                  {
                    exitEquityLift: '+$25k–$35k Asking Price',
                    bottomLineImpact: '+$600/mo pure SDE',
                    move: 'What if I raise vend $0.50 across high-capacity 40–80lb washers? Zero new overhead flows 100% to net profit.',
                    onTry: () => applyWhatIfEquityMove('vend'),
                  },
                  {
                    exitEquityLift: '+$95k+ Asking Price',
                    bottomLineImpact: '+0.70x Exit Multiple',
                    move: 'What if I lock a 10+ yr lease option & cap rent at ≤20% of gross? Unlocks 10-year SBA 7(a) buyer financing.',
                    onTry: () => applyWhatIfEquityMove('lease'),
                  },
                  {
                    exitEquityLift: '+$250k+ Retirement Exit',
                    bottomLineImpact: '+$4,800/mo · 4.6x+ SDE',
                    move: 'What if I double down: 200G high-extract retool + card-verified pay + Wash-Dry-Fold + 10+ yr lease?',
                    onTry: () => applyWhatIfEquityMove('double_down'),
                  },
                ]}
                primaryAction={{
                  label: 'Scan Live Sample Store (Dallas, TX)',
                  onClick: () => {
                    setHeroAddress('2100 Ross Ave, Dallas, TX 75201');
                    void runFreeGrade('2100 Ross Ave, Dallas, TX 75201', 'hero');
                  },
                }}
                secondaryAction={{
                  label: 'Enter Your Store Address',
                  onClick: focusHeroAddressInput,
                }}
              />
            </div>
          </section>
        )}

        {/* INSTANT FREE GRADE RESULTS PANEL (renders upon address submit) */}
        {gradeResult && (
          <section
            ref={resultsRef}
            aria-label="CLEANBI Free Grade Result"
            className="bg-[#F8FAFC] border-b border-slate-200"
          >
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
              <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-6">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 border-b border-slate-200 pb-6">
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                      Instant {SCORE_NAME}™ Location Grade
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-[#0A1628]">
                      {gradeResult.normalizedAddress}
                    </h2>
                    <p className="text-sm text-slate-600 max-w-2xl">{gradeResult.marketSignal}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <DataConfidencePill
                      breakdown={confidenceBreakdown}
                      onJumpToTarget={handleConfidenceJump}
                    />
                    <div
                      className={`px-4 py-3 rounded-lg border text-center shrink-0 ${gradeAccentClasses(
                        gradeResult.grade
                      )}`}
                    >
                      <div className="text-xs font-semibold uppercase tracking-wide">Grade</div>
                      <div className="text-3xl font-extrabold font-mono tabular-nums leading-tight">
                        {gradeResult.grade}
                      </div>
                      <div className="text-xs font-mono tabular-nums mt-0.5">
                        {gradeResult.score}/100
                      </div>
                    </div>
                  </div>
                </div>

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

                {/* Key Metrics Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-4 rounded-md bg-[#F8FAFC] border border-slate-200">
                    <div className="text-xs text-slate-500">Renter Density</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {censusDemographics
                        ? `${censusDemographics.renterOccupiedPct.toFixed(1)}%`
                        : `${gradeResult.renterDensityPercent}%`}
                    </div>
                  </div>
                  <div className="p-4 rounded-md bg-[#F8FAFC] border border-slate-200">
                    <div className="text-xs text-slate-500">Median Household Income</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {fmtUsd(
                        censusDemographics
                          ? censusDemographics.medianHouseholdIncome
                          : gradeResult.medianHouseholdIncome
                      )}
                    </div>
                  </div>
                  <div className="p-4 rounded-md bg-[#F8FAFC] border border-slate-200">
                    <div className="text-xs text-slate-500">
                      Competitors (1.5 mi)
                      {liveCompetitorCount !== null && (
                        <span className="ml-1 text-[10px] font-semibold text-[#2BB5B2]">
                          Live
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {liveCompetitorCount !== null
                        ? liveCompetitorCount
                        : gradeResult.competitorsWithin1_5Miles}
                    </div>
                  </div>
                  <div className="p-4 rounded-md bg-[#F8FAFC] border border-slate-200">
                    <div className="text-xs text-slate-500">Est. 1-Mile Population</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0A1628]">
                      {gradeResult.estimatedPopulation1Mile.toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Executive Deal Advisor Verdict & Low/Mid/High Valuation Bands */}
                <DealAdvisorPanel
                  overrides={{
                    propertyLabel: gradeResult.normalizedAddress,
                    cleanbiScore: gradeResult.score,
                    cleanbiGrade: gradeResult.grade,
                  }}
                />

                {/* Live Sync Confirmation Strip — Jump Directly to Simulator / Pro / Broker Dossier */}
                <div className="rounded-md border border-[#1B365D]/15 bg-[#F4F7FA] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-700">
                    <span className="font-bold text-[#1B365D]">Synced to Active Deal Engine:</span>{' '}
                    CLEANBI™ {gradeResult.grade} ({gradeResult.score}/100), renter density, and regional benchmarks are loaded in the Deal Simulator &amp; Pricing Band below.
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0 text-xs font-semibold">
                    <a
                      href="#simulator"
                      className="min-h-[40px] md:min-h-0 inline-flex items-center text-[#1B365D] hover:text-[#2BB3A3] underline underline-offset-4 whitespace-nowrap"
                    >
                      Model in Simulator ↓
                    </a>
                    <button
                      type="button"
                      onClick={() => onNavigate('/laundromat-valuation-calculator')}
                      className="min-h-[40px] md:min-h-0 text-[#1B365D] hover:text-[#2BB3A3] inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>Deal Simulator Pro</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/broker?tab=deal-dossier')}
                      className="min-h-[40px] md:min-h-0 text-[#1B365D] hover:text-[#2BB3A3] inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>Open in /broker Dossier</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* CLEANBI Quota Status Strip */}
                {gradeGateDecision && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-white border border-slate-200 rounded-md px-3.5 py-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#0A1628]">
                      {fullCleanbiBreakdownUnlocked ? (
                        <ShieldCheck className="w-3.5 h-3.5 text-[#2BB3A3] shrink-0" aria-hidden="true" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                      )}
                      <span>{gradeGateDecision.statusBanner}</span>
                    </span>
                    {!fullCleanbiBreakdownUnlocked && (
                      <button
                        type="button"
                        onClick={() => onNavigate('/pricing')}
                        className="min-h-[40px] md:min-h-0 inline-flex items-center font-semibold text-[#1B365D] hover:text-[#2BB3A3] underline underline-offset-2 whitespace-nowrap"
                      >
                        Compare All Plans
                      </button>
                    )}
                  </div>
                )}

                {/* Gated vs Unlocked 100-Point Breakdown & 1/3/5-Mile Competitor Map */}
                {fullCleanbiBreakdownUnlocked ? (
                  <>
                    {/* Server-verified 1/3/5-mile Google Maps competitor enrichment */}
                    {liveLookup && (
                      <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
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
                            <div className="bg-white border border-slate-200 rounded px-3 py-2">
                              <div className="text-[11px] text-slate-500">Within 1 Mile</div>
                              <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                                {liveLookup.radiusCounts.within1Mile}
                              </div>
                            </div>
                            <div className="bg-white border border-slate-200 rounded px-3 py-2">
                              <div className="text-[11px] text-slate-500">Within 3 Miles</div>
                              <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                                {liveLookup.radiusCounts.within3Miles}
                              </div>
                            </div>
                            <div className="bg-white border border-slate-200 rounded px-3 py-2">
                              <div className="text-[11px] text-slate-500">Within 5 Miles</div>
                              <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                                {liveLookup.radiusCounts.within5Miles}
                              </div>
                            </div>
                          </div>
                        )}

                        {liveLookup.competitors.length > 0 && (
                          <div className="overflow-x-auto border border-slate-200 rounded bg-white">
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
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0A1628] hover:bg-[#1B365D] disabled:opacity-55 text-[#E5C989] text-[11px] font-bold transition-colors"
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

                    {/* Live Interactive Google Maps Subject & Competitor Map */}
                    <Suspense
                      fallback={
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-xs text-slate-500">
                          Loading interactive competitor map...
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
                    className="rounded-lg border border-[#C8A661]/55 bg-[#0A1628] text-white p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1.5 max-w-2xl">
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#C8A661]">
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
                            className="px-3 py-2 rounded bg-white/5 border border-white/15"
                          >
                            <Lock className="w-3.5 h-3.5 text-[#C8A661] mx-auto" aria-hidden="true" />
                            <div className="text-[10px] text-slate-300 mt-1 whitespace-nowrap">
                              {rad}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => openCreditPackModal()}
                        className="min-h-[40px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>5-Grade Credit Pack ($49)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openCheckout('full_cleanbi', gradeResult.normalizedAddress)}
                        className="min-h-[40px] px-4 py-2 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-bold whitespace-nowrap transition-colors"
                      >
                        $49 Single Report
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openCheckout('acquisition_memo', gradeResult.normalizedAddress)
                        }
                        className="min-h-[40px] px-4 py-2 rounded-md bg-[#2BB3A3] hover:bg-[#239a8c] text-[#0A1628] text-xs font-bold whitespace-nowrap transition-colors"
                      >
                        $129 Acquisition Memo
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openProUpgradeModal(
                            'Unlimited CLEANBI™ Breakdowns & 1/3/5-Mi Map',
                            'pro_monthly'
                          )
                        }
                        className="min-h-[40px] px-4 py-2 rounded-md border border-white/25 hover:bg-white/10 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                      >
                        Pro ($149/mo Unlimited)
                      </button>
                    </div>
                  </div>
                )}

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

                  {/* ONE Dominant NextCTA: $49 Full CLEANBI Report */}
                  <div className="lg:col-span-5 rounded-lg border border-[#0A1628]/15 bg-[#0A1628] text-white p-6 space-y-4">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold uppercase tracking-wide text-[#C8A661]">
                        Recommended Next Step
                      </div>
                      <h3 className="text-lg font-bold">
                        {PRICING_TIERS.full_cleanbi.name} — {PRICING_TIERS.full_cleanbi.priceDisplay}
                      </h3>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Prefilled for <span className="text-white font-medium">{gradeResult.normalizedAddress}</span>. Unlocks the full 100-point factor breakdown, 1/3/5-mile competitor saturation map, and target rent-to-revenue ceiling.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCheckout('full_cleanbi', gradeResult.normalizedAddress)}
                      className="w-full min-h-[46px] px-5 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                    >
                      <span>Unlock Full {SCORE_NAME}™ Report — $49</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <p className="text-[11px] text-slate-300">
                      One-time report · Backed by our 30-day money-back guarantee.
                    </p>
                  </div>
                </div>

                {/* Unit 10: 1-Click Lender-Ready PDF Strip + Contextual 3-Card Next Move Bar */}
                <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    Need a lender-ready deal packet for <strong className="text-[#0A1628]">{gradeResult.normalizedAddress}</strong>?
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

                <ContextualDealActionBar
                  address={gradeResult.normalizedAddress}
                  cleanbiGrade={gradeResult.grade}
                  cleanbiScore={gradeResult.score}
                  askingPrice={simProInput.askingPrice}
                  estimatedRetoolCapex={
                    pricing.equipmentValuation.fiveYearRetoolCapexLiability || 150_000
                  }
                  userEmail={userEmail}
                  onNavigate={onNavigate}
                />
              </div>
            </div>
          </section>
        )}

        {/* SECTION 2: PROOF STRIP */}
        <section aria-label="Verified platform reach" className="bg-[#0A1628] text-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs sm:text-sm font-medium text-slate-100 text-center">
            <span>
              <strong className="text-[#C8A661] font-mono tabular-nums">
                {VERIFIED_METRICS.facebookCommunityMembers}
              </strong>{' '}
              in our Facebook community
            </span>
            <span aria-hidden="true" className="text-slate-500 hidden sm:inline">
              &middot;
            </span>
            <span>
              <strong className="text-[#2BB5B2] font-mono tabular-nums">
                {VERIFIED_METRICS.laundromatsMapped}
              </strong>{' '}
              laundromats mapped
            </span>
            <span aria-hidden="true" className="text-slate-500 hidden sm:inline">
              &middot;
            </span>
            <span>
              From the authors of <em className="not-italic font-semibold text-white">{VERIFIED_METRICS.bookTitle}</em>
            </span>
          </div>
        </section>

        {/* SECTION 3: HOW IT WORKS */}
        <section className="bg-white border-b border-slate-200/80">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
            <div className="max-w-2xl space-y-2 mb-10">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                How It Works
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628]">
                Three steps from listing address to clear next move.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  step: '01',
                  title: 'Enter address',
                  body: 'Paste any U.S. laundromat street address or ZIP code—whether from a broker packet, Facebook group, or drive-by.',
                },
                {
                  step: '02',
                  title: 'Get grade',
                  body: `Receive an instant A–C ${SCORE_NAME}™ grade weighing renter density, household income, and nearby competitor saturation.`,
                },
                {
                  step: '03',
                  title: 'Know what to verify next',
                  body: 'Get a concrete checklist of water bills, lease horizons, and CapEx flags to inspect before signing an LOI.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="p-6 rounded-lg border border-slate-200 bg-[#F8FAFC] space-y-3"
                >
                  <div className="text-xs font-mono font-semibold text-[#C8A661]">
                    STEP {item.step}
                  </div>
                  <h3 className="text-lg font-bold text-[#0A1628]">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 4: DEAL SIMULATOR */}
        <section
          id="simulator"
          aria-labelledby="simulator-heading"
          className="bg-[#F8FAFC] border-b border-slate-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-6">
            <div className="max-w-3xl space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                {isAdmin
                  ? 'Interactive Deal Underwriting · Admin 3-Way Perspective Sync'
                  : 'Interactive Buyer Underwriting · SBA DSCR & Cash-Flow Sync'}
              </div>
              <h2
                id="simulator-heading"
                className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628] text-balance"
              >
                CLEANBI tells you where. The Simulator tells you whether.
              </h2>
              <p className="text-sm sm:text-base text-slate-600">
                {isAdmin
                  ? 'Toggle between Seller Mode, Buyer Mode, and private Broker Split while adjusting real-world deal levers, brand equipment depreciation, and SBA underwriting guardrails live.'
                  : 'Adjust purchase price, gross revenue, rent, down payment, and SBA rate to verify your Max SBA-Bankable Offer, Target Offer Price, True Cash to Close, and Year-1 Net Cash Flow live.'}
              </p>
            </div>

            {/* Pinned Live Pricing Band (Public strictly locked to Buyer Mode; Admin gets 3-Way Toggle) */}
            <LivePricingBandBar
              compact
              askingPrice={simProInput.askingPrice}
              onChangeAskingPrice={handleHomepageAskingSlider}
              onSnapPrice={applyRecommendedPrice}
              onChangeValuationMode={setValuationMode}
              pricing={pricing}
              syncedLocation={syncedLocation}
              propertyLabel={simProInput.propertyLabel}
              isInstitutionalLocked={!proAccess.unlocked}
              isAdmin={isAdmin}
              viewPerspective={viewPerspective}
              onChangeViewPerspective={setViewPerspective}
              onRequestUpgrade={openProUpgradeModal}
            />

            {/* Real-World Deal Levers (Visible Locked Pro Levers for Free Users; Unlocked for Pro/Admin) */}
            <DealLeversPanel
              compact
              levers={levers}
              syncedLocation={syncedLocation}
              managerSalaryAnnual={simProInput.managerSalaryAnnual}
              onChangeManagerSalary={(nextSalary) =>
                updateSimProInput({ managerSalaryAnnual: nextSalary })
              }
              onUpdateLevers={updateLevers}
              onToggleChip={toggleValueAddChip}
              isProLocked={!proAccess.unlocked}
              onRequestUpgrade={openProUpgradeModal}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
              {/* Mobile-Only Sticky Live DSCR Gauge Dock (stays pinned right above sliders as you drag) */}
              <div className="lg:hidden sticky top-[62px] z-20 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm">
                <DscrGaugeDial
                  dscr={pricing.effectiveDscr}
                  layout="horizontal-compact"
                  isLiveAdjusting={isAdjustingDeal}
                  sbaTargetPrice={pricing.maxSbaBankableOffer}
                  currentAskingPrice={simProInput.askingPrice}
                  onSnapToSba={() =>
                    handleHomepageAskingSlider(
                      Math.min(
                        homepageAskingMax,
                        Math.max(100_000, pricing.maxSbaBankableOffer)
                      )
                    )
                  }
                  subtitle={`Yr-1 CF ${fmtUsd(pricing.effectiveYear1NetCashFlow)} · Debt ${fmtUsd(pricing.effectiveMonthlyDebtService)}/mo`}
                />
              </div>

              {/* Left Controls: Sliders directly paired with the Live DSCR Gauge */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <span className="text-xs font-bold uppercase tracking-wide text-[#1B365D]">
                    {proAccess.unlocked ? 'Institutional Deal Inputs' : 'Free Deal Simulator (5 Core Levers)'}
                  </span>
                  {proAccess.unlocked ? (
                    <span className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isAdmin ? 'Admin Unlocked' : 'Pro Active'}</span>
                    </span>
                  ) : (
                    <span className="text-[11px] font-mono text-slate-500">
                      $750k Free Cap
                    </span>
                  )}
                </div>

                {(() => {
                  const dscrTone: PrecisionSliderTone =
                    pricing.effectiveDscr >= 1.25
                      ? 'emerald'
                      : pricing.effectiveDscr >= 1.15
                        ? 'amber'
                        : 'red';
                  const rentToRevPct =
                    simProInput.monthlyGrossRevenue > 0
                      ? (simProInput.monthlyRent / simProInput.monthlyGrossRevenue) * 100
                      : 0;
                  const rentTone: PrecisionSliderTone =
                    levers.valueAddChips.includes('real_estate_included')
                      ? 'teal'
                      : rentToRevPct <= 20
                        ? 'emerald'
                        : rentToRevPct <= 25
                          ? 'amber'
                          : 'red';
                  const idealRentCap = Math.min(
                    25_000,
                    Math.max(1500, Math.round((simProInput.monthlyGrossRevenue * 0.2) / 100) * 100)
                  );
                  const sbaMarkerVal = Math.round(pricing.maxSbaBankableOffer / 5_000) * 5_000;
                  const showSbaMarker =
                    sbaMarkerVal >= 100_000 && sbaMarkerVal <= homepageAskingMax;

                  return (
                    <>
                      <PrecisionSlider
                        id="sim-price"
                        label={
                          proAccess.unlocked
                            ? 'Asking Price (up to $3.5M)'
                            : 'Asking Price (Free up to $750k)'
                        }
                        value={Math.min(homepageAskingMax, simProInput.askingPrice)}
                        min={100_000}
                        max={homepageAskingMax}
                        step={proAccess.unlocked ? 10_000 : 5_000}
                        accentTone={dscrTone}
                        formatValue={(v) => fmtUsd(v)}
                        formatTooltip={(v) =>
                          `${fmtUsd(v)} · ${pricing.effectiveDscr.toFixed(2)}x DSCR`
                        }
                        onDragStateChange={setIsAdjustingDeal}
                        onChange={(v) => handleHomepageAskingSlider(v)}
                        markers={
                          showSbaMarker
                            ? [
                                {
                                  value: sbaMarkerVal,
                                  label: `1.25x SBA Max (${fmtUsd(pricing.maxSbaBankableOffer)})`,
                                  tone: 'emerald',
                                  onClick: () =>
                                    handleHomepageAskingSlider(
                                      Math.min(
                                        homepageAskingMax,
                                        Math.max(100_000, pricing.maxSbaBankableOffer)
                                      )
                                    ),
                                },
                              ]
                            : undefined
                        }
                        helperLeft="$100k"
                        helperCenter={
                          proAccess.unlocked ? '$1.0M (Auto-EBITDA)' : undefined
                        }
                        helperRight={
                          proAccess.unlocked ? (
                            '$3.5M'
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                openProUpgradeModal(
                                  '$1M–$3.5M Institutional Ceiling & EBITDA Mode',
                                  'pro_monthly'
                                )
                              }
                              className="min-h-[40px] lg:min-h-0 py-1 lg:py-0 inline-flex items-center gap-1 font-sans font-bold text-[#9A7A3A] hover:text-[#1B365D] underline underline-offset-2 text-right"
                            >
                              <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                              <span>$750k Cap · Unlock $3.5M (Pro)</span>
                            </button>
                          )
                        }
                      />

                      <PrecisionSlider
                        id="sim-gross"
                        label="Verified Annual Gross Revenue (up to $2.5M)"
                        value={Math.min(2_500_000, simProInput.monthlyGrossRevenue * 12)}
                        min={84_000}
                        max={2_500_000}
                        step={5_000}
                        accentTone="navy"
                        formatValue={(v) => fmtUsd(v)}
                        formatTooltip={(v) => `${fmtUsd(v)}/yr (${fmtUsd(Math.round(v / 12))}/mo)`}
                        onDragStateChange={setIsAdjustingDeal}
                        onChange={(v) =>
                          updateSimProInput({
                            monthlyGrossRevenue: Math.round(v / 12),
                          })
                        }
                        helperLeft="$84k/yr"
                        helperCenter="$1.25M/yr"
                        helperRight="$2.5M/yr"
                      />

                      <PrecisionSlider
                        id="sim-rent"
                        label={
                          <>
                            Monthly Base + NNN Rent
                            {proAccess.unlocked &&
                              levers.valueAddChips.includes('real_estate_included') && (
                                <span className="ml-1.5 text-[11px] font-semibold text-[#2BB3A3]">
                                  ($0 · 25-Yr SBA RE)
                                </span>
                              )}
                          </>
                        }
                        value={Math.min(25_000, simProInput.monthlyRent)}
                        min={1500}
                        max={25_000}
                        step={100}
                        disabled={levers.valueAddChips.includes('real_estate_included')}
                        accentTone={rentTone}
                        formatValue={(v) =>
                          levers.valueAddChips.includes('real_estate_included')
                            ? '$0/mo'
                            : `${fmtUsd(v)}/mo`
                        }
                        formatTooltip={(v) =>
                          `${fmtUsd(v)}/mo · ${rentToRevPct.toFixed(1)}% of rev`
                        }
                        statusHint={
                          !levers.valueAddChips.includes('real_estate_included') ? (
                            <span
                              className={`text-[10px] font-mono tabular-nums font-semibold ${
                                rentToRevPct <= 20
                                  ? 'text-emerald-700'
                                  : rentToRevPct <= 25
                                    ? 'text-amber-700'
                                    : 'text-red-700'
                              }`}
                            >
                              {rentToRevPct.toFixed(1)}% rev
                            </span>
                          ) : undefined
                        }
                        onDragStateChange={setIsAdjustingDeal}
                        onChange={(v) => updateSimProInput({ monthlyRent: v })}
                        markers={
                          !levers.valueAddChips.includes('real_estate_included')
                            ? [
                                {
                                  value: idealRentCap,
                                  label: `20% Ideal Rent Cap (${fmtUsd(idealRentCap)}/mo)`,
                                  tone: 'emerald',
                                  onClick: () => updateSimProInput({ monthlyRent: idealRentCap }),
                                },
                              ]
                            : undefined
                        }
                        helperLeft="$1.5k/mo"
                        helperRight="$25k/mo"
                      />
                    </>
                  );
                })()}

                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div>
                    <label
                      htmlFor="sim-down"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Down Payment (%)
                    </label>
                    <input
                      id="sim-down"
                      type="number"
                      min={10}
                      max={100}
                      value={simProInput.downPaymentPercent}
                      onChange={(e) =>
                        updateSimProInput({
                          downPaymentPercent: Math.min(100, Math.max(5, Number(e.target.value || 0))),
                        })
                      }
                      className="w-full min-h-[44px] lg:min-h-[38px] px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sim-rate"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      SBA Interest Rate (%)
                    </label>
                    <input
                      id="sim-rate"
                      type="number"
                      min={4}
                      max={16}
                      step={0.25}
                      value={simProInput.sbaRatePercent}
                      onChange={(e) =>
                        updateSimProInput({
                          sbaRatePercent: Math.min(18, Math.max(3, Number(e.target.value || 0))),
                        })
                      }
                      className="w-full min-h-[44px] lg:min-h-[38px] px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                    />
                  </div>
                </div>
              </div>

              {/* Right Live Output Ledger (Sticky beside sliders on desktop so gauge & metrics stay locked in view) */}
              <div className="lg:col-span-7 lg:sticky lg:top-20 bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center border-b border-slate-200 pb-5">
                  <div className="hidden lg:flex sm:col-span-5 justify-center">
                    <DscrGaugeDial
                      dscr={pricing.effectiveDscr}
                      compact
                      isLiveAdjusting={isAdjustingDeal}
                      sbaTargetPrice={pricing.maxSbaBankableOffer}
                      currentAskingPrice={simProInput.askingPrice}
                      onSnapToSba={() =>
                        handleHomepageAskingSlider(
                          Math.min(
                            homepageAskingMax,
                            Math.max(100_000, pricing.maxSbaBankableOffer)
                          )
                        )
                      }
                    />
                  </div>
                  <div className="sm:col-span-12 lg:col-span-7 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-medium text-slate-500">
                          Underwriting Signal
                        </div>
                        <div className="text-lg font-bold text-[#1B365D] mt-0.5">
                          {pricing.pricingVerdictLabel}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs text-slate-500">
                          {pricing.activeValuationMode === 'ebitda'
                            ? 'Institutional EBITDA'
                            : 'Adjusted Multiple'}
                        </div>
                        <div className="text-lg font-bold font-mono tabular-nums text-[#1B365D]">
                          {pricing.activeValuationMode === 'ebitda' && pricing.adjustedEbitdaMultiple > 0
                            ? `${pricing.adjustedEbitdaMultiple.toFixed(2)}x EBITDA`
                            : `${pricing.adjustedMultiple.toFixed(2)}x SDE`}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-500">
                          {pricing.activeValuationMode === 'ebitda'
                            ? `${pricing.adjustedMultiple.toFixed(2)}x SDE`
                            : pricing.adjustedEbitdaMultiple > 0
                              ? `${pricing.adjustedEbitdaMultiple.toFixed(2)}x EBITDA`
                              : 'EBITDA ≤ $0'}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 rounded-md bg-[#F4F7FA] border border-slate-200">
                        <div className="text-[11px] text-slate-500">Est. Annual SDE / EBITDA</div>
                        <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-[#1B365D]">
                          {fmtUsd(pricing.verifiedAnnualSde)}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          EBITDA {fmtUsd(pricing.verifiedAnnualEbitda)}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          −{fmtUsd(pricing.managerSalaryAnnual)}/yr mgr
                        </div>
                      </div>
                      <div className="p-3 rounded-md bg-[#F4F7FA] border border-slate-200">
                        <div className="text-[11px] text-slate-500">
                          Year-1 Net CF ({pricing.effectiveSbaTermYears}-yr SBA)
                        </div>
                        <div
                          className={`mt-0.5 text-base font-bold font-mono tabular-nums ${
                            pricing.effectiveYear1NetCashFlow >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {fmtUsd(pricing.effectiveYear1NetCashFlow)}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-600">
                          Debt {fmtUsd(pricing.effectiveMonthlyDebtService)}/mo
                        </div>
                      </div>
                      <div className="p-3 rounded-md bg-[#F4F7FA] border border-slate-200">
                        <div className="text-[11px] text-slate-500">Cash-on-Cash Return</div>
                        <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-[#2BB3A3]">
                          {pricing.effectiveCashOnCashPercent.toFixed(1)}%
                        </div>
                      </div>
                      <div className="p-3 rounded-md bg-[#F4F7FA] border border-slate-200">
                        <div className="text-[11px] text-slate-500">
                          True Cash to Close (Incl. SBA Fee &amp; WC)
                        </div>
                        <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-[#1B365D]">
                          {fmtUsd(pricing.effectiveTrueCashToClose)}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-500">
                          5-Yr Equity {fmtUsd(pricing.effectiveFiveYearEquity)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Compact Monthly Revenue-to-SDE Waterfall */}
                <ExpenseWaterfallBar
                  monthlyGross={simProOutput.monthlyGross}
                  monthlySde={Math.round(pricing.verifiedAnnualSde / 12)}
                  segments={simProOutput.monthlyWaterfall}
                  compact
                />

                {/* Visible Pro Institutional Modules Strip (Water-Bill Reality Check, 25-Yr RE / EBITDA, 1-Click PDF) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
                  {[
                    {
                      title: 'Water-Bill Reality Check',
                      desc: 'Audit coin-op P&L vs metered water.',
                      icon: Droplets,
                      feature: 'Water-Bill Reality Check',
                    },
                    {
                      title: 'EBITDA & 25-Yr RE SBA',
                      desc: '$1M–$3.5M ceiling & 25-yr amort.',
                      icon: Sparkles,
                      feature: 'EBITDA Mode & 25-Year Real Estate Amortization',
                    },
                    {
                      title: '1-Click Underwriting PDF',
                      desc: 'Branded lender-ready deal packet.',
                      icon: FileDown,
                      feature: '1-Click Branded Underwriting Sheet PDF Export',
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => {
                          if (item.title === '1-Click Underwriting PDF') {
                            handleOneClickUnderwritingPdf();
                            return;
                          }
                          if (proAccess.unlocked) {
                            onNavigate('/laundromat-valuation-calculator');
                          } else {
                            openProUpgradeModal(item.feature, 'pro_monthly');
                          }
                        }}
                        className={`text-left p-3 rounded-md border transition-colors ${
                          proAccess.unlocked ||
                          (item.title === '1-Click Underwriting PDF' && canDownloadUnderwritingPdf)
                            ? 'bg-[#F4F7FA] border-slate-200 hover:border-[#2BB3A3]'
                            : 'bg-slate-50 border-[#C8A661]/45 hover:border-[#C8A661]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <Icon className="w-3.5 h-3.5 text-[#1B365D] shrink-0" aria-hidden="true" />
                          {proAccess.unlocked ||
                          (item.title === '1-Click Underwriting PDF' &&
                            canDownloadUnderwritingPdf) ? (
                            <span className="text-[10px] font-bold text-[#2BB3A3]">
                              {item.title === '1-Click Underwriting PDF' ? 'Download' : 'Open'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#9A7A3A]">
                              <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                              <span>
                                {item.title === '1-Click Underwriting PDF' ? 'Unlock' : 'Pro'}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 text-xs font-bold text-[#0A1628] leading-snug">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                          {item.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Direct Launch into Full Deal Simulator Pro, Acquisition Memo, or /broker Dossier */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onNavigate('/laundromat-valuation-calculator')}
                    className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-md bg-[#1B365D] hover:bg-[#132948] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-normal sm:whitespace-nowrap text-center"
                  >
                    <span>Launch Deal Simulator Pro (Capital Stack, Retool &amp; PDF)</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#2BB3A3] shrink-0" aria-hidden="true" />
                  </button>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        openCheckout(
                          'acquisition_memo',
                          syncedLocation?.address || simProInput.propertyLabel
                        )
                      }
                      className="min-h-[40px] lg:min-h-0 inline-flex items-center text-xs font-semibold text-[#1B365D] hover:text-[#2BB3A3] underline underline-offset-4 whitespace-nowrap"
                    >
                      Full $129 Acquisition Memo
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/broker?tab=deal-dossier')}
                      className="min-h-[40px] lg:min-h-0 text-xs font-semibold text-[#1B365D] hover:text-[#2BB3A3] inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>Open in /broker Dossier</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Four Bank-Grade SBA Underwriting Guardrails (Synced Live Everywhere) */}
            <SbaGuardrailsPanel
              compact
              guardrails={pricing.guardrails}
              workingCapitalReserve={workingCapitalReserve}
              onChangeWorkingCapitalReserve={setWorkingCapitalReserve}
              monthlyWaterSewerBill={simProInput.monthlyWaterSewerBill}
              monthlyGasElectricBill={simProInput.monthlyGasElectricBill}
              onChangeUtilityBills={(patch) => updateSimProInput(patch)}
              isProLocked={!proAccess.unlocked}
              onRequestUpgrade={openProUpgradeModal}
            />

            {/* Brand-Specific Equipment Depreciation & Asset-Floor Engine */}
            <EquipmentValuationPanel
              compact
              equipmentInput={equipmentInput}
              equipmentValuation={pricing.equipmentValuation}
              assetFloorTriggered={pricing.assetFloorTriggered}
              assetFloorBanner={pricing.assetFloorBanner}
              cashFlowBusinessValuation={pricing.cashFlowBusinessValuation}
              equipmentAgeBand={levers.equipmentAge}
              onUpdateEquipmentInput={updateEquipmentInput}
              onUpdateEquipmentTier={updateEquipmentTier}
              onSelectEquipmentAgeBand={(band) => updateLevers({ equipmentAge: band })}
              isProLocked={!proAccess.unlocked}
              onRequestUpgrade={openProUpgradeModal}
            />
          </div>
        </section>

        {/* SECTION 5: 3-GENERATIONS FOUNDER STORY */}
        <section className="bg-white border-b border-slate-200/80">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-[#C8A661]">
                  Three Generations · Operator-First, Zero Broker Bias
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628]">
                  Built by a family who ran stores before software ever existed.
                </h2>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  Most listing packages are written to close a commission, not protect a buyer. WashBizHub puts operator-grade location intelligence directly in your hands—built on three generations of real laundromat ownership.
                </p>
              </div>
              <div className="lg:col-span-5">
                <figure className="rounded-lg border border-slate-200 bg-[#F8FAFC] overflow-hidden shadow-sm">
                  <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                    <img
                      src={heroLaundryPhoto}
                      alt="Modern high-spin commercial laundromat interior evaluated with CLEANBI"
                      width={1440}
                      height={900}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover object-center"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <figcaption className="px-4 py-2.5 bg-white border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0A1628]">Operator-Grade Floor Standard</span>
                    <span className="text-slate-500">High-spin extraction · Verified TPD</span>
                  </figcaption>
                </figure>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {FOUNDER_GENERATIONS.map((founder) => (
                <article
                  key={founder.name}
                  className="p-6 rounded-lg border border-slate-200 bg-[#F8FAFC] flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                      {founder.generation}
                    </div>
                    <h3 className="text-lg font-bold text-[#0A1628]">{founder.name}</h3>
                    <div className="text-xs font-medium text-[#1D3461]">{founder.role}</div>
                    <p className="text-sm text-slate-600 leading-relaxed pt-1">
                      {founder.summary}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 5.5: LENDER-READY TEMPLATES & OPERATOR WORKBOOKS SHOWCASE */}
        <section
          id="templates"
          aria-labelledby="homepage-templates-heading"
          className="bg-[#07101F] text-white border-b border-slate-800"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <div className="text-xs font-mono font-bold uppercase tracking-wider text-[#C8A661]">
                  WashBizHub Professional Series · Instant PDF Downloads
                </div>
                <h2
                  id="homepage-templates-heading"
                  className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white"
                >
                  Lender-Ready Laundromat Templates &amp; Operator Workbooks
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Walk into SBA 7(a) credit committees, lease negotiations, and equipment distributor meetings with publication-grade workbooks built from <em className="not-italic font-semibold text-white">The Laundromat Doctrine</em>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/templates')}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#C8A661]/60 hover:bg-[#C8A661]/15 text-[#E5C989] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap self-start lg:self-auto transition-colors"
              >
                <span>Explore Full Template Storefront</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* 3 Individual Workbooks */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {publicWorkbooks.map((workbook) => {
                const singleTierId = workbook.pricingTierId ?? 'template_business_plan';
                return (
                  <article
                    key={workbook.id}
                    data-testid={`homepage-template-${workbook.id}`}
                    className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/55 p-5 flex flex-col justify-between gap-5 transition-colors"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-[#2BB5B2] font-bold uppercase">
                          {workbook.category}
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          {workbook.pageCount} pp · {workbook.sectionCount} sec
                        </span>
                      </div>

                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-base font-extrabold text-white leading-snug">
                          {workbook.title}
                        </h3>
                        <span className="text-xl font-extrabold font-mono tabular-nums text-[#C8A661] shrink-0">
                          {workbook.priceDisplay}
                        </span>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed">
                        {workbook.summary}
                      </p>

                      <ul className="space-y-1.5 pt-2 border-t border-slate-800 text-xs text-slate-300">
                        {workbook.highlights.slice(0, 2).map((bullet) => (
                          <li key={bullet} className="flex items-start gap-2">
                            <Check
                              className="w-3.5 h-3.5 text-[#C8A661] mt-0.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => setPreviewWorkbook(workbook)}
                        className="min-h-[40px] px-3 py-2 rounded-lg bg-[#0A1628] border border-slate-700 hover:border-slate-500 text-xs font-bold text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                        <span>Look Inside</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openCheckout(singleTierId)}
                        className="min-h-[40px] px-3 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1 transition-colors"
                      >
                        <span>Buy {workbook.priceDisplay}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Complete Operator Template Vault Banner ($99 · Save $28) */}
            <div className="rounded-xl bg-[#0A1628] border-2 border-[#C8A661]/80 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-1.5 max-w-2xl">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                  Best Value Bundle · Save ${OPERATOR_VAULT_BUNDLE.savingsDollars} vs. Individual ({OPERATOR_VAULT_BUNDLE.totalPages} Pages · {OPERATOR_VAULT_BUNDLE.totalSections} Sections)
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-white">
                  {OPERATOR_VAULT_BUNDLE.title} — All 3 Workbooks for {OPERATOR_VAULT_BUNDLE.priceDisplay}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Get the Fillable Business Plan Master ($49), Startup Budget Calculator ($39), and Equipment Planning Worksheet ($39) together in one instant download—or unlock all 3 free with Buyer Bundle ($249) or Pro ($149/mo).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  data-testid="homepage-buy-vault-btn"
                  onClick={() => openCheckout('template_operator_vault')}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-sm font-extrabold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
                >
                  <span>Get Complete Vault — $99</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/templates')}
                  className="min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-bold text-slate-200 hover:text-white whitespace-nowrap transition-colors"
                >
                  Compare All Options
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 6: PRICE LADDER */}
        <section
          id="pricing"
          aria-labelledby="pricing-heading"
          className="bg-[#F8FAFC] border-b border-slate-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                Transparent Pricing
              </div>
              <h2
                id="pricing-heading"
                className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628]"
              >
                Start free. Pay only when the deal earns it.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {PRICE_LADDER_ORDER.map((tierId) => {
                const tier = PRICING_TIERS[tierId];
                const isPopular = tierId === 'acquisition_memo';
                return (
                  <div
                    key={tier.id}
                    className={`rounded-lg p-6 flex flex-col justify-between border ${
                      isPopular
                        ? 'bg-[#0A1628] text-white border-[#0A1628]'
                        : 'bg-white text-[#0A1628] border-slate-200'
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2 min-h-[22px]">
                        <h3 className="text-base font-bold">{tier.name}</h3>
                        {tier.highlightLabel && (
                          <span
                            className={`text-[11px] font-bold uppercase tracking-wide ${
                              isPopular ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                            }`}
                          >
                            {tier.highlightLabel}
                          </span>
                        )}
                      </div>

                      <div>
                        <div className="text-3xl font-extrabold font-mono tabular-nums">
                          {tier.priceDisplay}
                        </div>
                        <div
                          className={`text-xs mt-0.5 ${
                            isPopular ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {tier.billingLabel}
                        </div>
                      </div>

                      <p
                        className={`text-xs leading-relaxed ${
                          isPopular ? 'text-slate-200' : 'text-slate-600'
                        }`}
                      >
                        {tier.summary}
                      </p>

                      <ul className="space-y-2 pt-2 border-t border-slate-200/20 text-xs">
                        {tier.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2">
                            <Check
                              className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                                isPopular ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                              }`}
                              aria-hidden="true"
                            />
                            <span className={isPopular ? 'text-slate-100' : 'text-slate-700'}>
                              {feat}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={() => openCheckout(tier.id)}
                      className={`mt-6 w-full min-h-[42px] px-4 py-2 rounded-md text-xs font-bold transition-colors ${
                        isPopular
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

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200 text-sm text-slate-700">
              <p className="leading-relaxed">
                {PRO_COMPARISON_LINE}{' '}
                <button
                  type="button"
                  onClick={() => openCheckout('pro_monthly')}
                  className="min-h-[40px] lg:min-h-0 inline-flex items-center font-semibold text-[#1D3461] hover:text-[#0A1628] underline underline-offset-4"
                >
                  Start Pro ({PRICING_TIERS.pro_monthly.priceDisplay})
                </button>
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('/pricing')}
                  className="min-h-[40px] lg:min-h-0 inline-flex items-center text-xs font-bold text-[#1B365D] hover:text-[#2BB3A3] whitespace-nowrap underline underline-offset-4"
                >
                  Compare all 6 tiers &amp; feature matrix →
                </button>
                <button
                  type="button"
                  onClick={() => openCheckout('broker_elite')}
                  className="min-h-[40px] lg:min-h-0 inline-flex items-center text-xs font-medium text-slate-500 hover:text-[#0A1628] whitespace-nowrap underline underline-offset-4"
                >
                  Brokers: {PRICING_TIERS.broker_elite.name} ({PRICING_TIERS.broker_elite.priceDisplay})
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 7: ENDORSEMENT & THE LAUNDROMAT DOCTRINE (REVISED & EXPANDED EDITION) */}
        <Suspense fallback={null}>
          <DoctrineBookShowcase
            onScoreFree={focusHeroAddressInput}
            onNavigate={onNavigate}
          />
        </Suspense>

        {/* SECTION 8: FAQ */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="bg-[#F8FAFC] border-b border-slate-200"
        >
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#2BB5B2]">
                Straight Answers
              </div>
              <h2
                id="faq-heading"
                className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628]"
              >
                Frequently Asked Questions
              </h2>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
              {HOMEPAGE_FAQS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={item.question}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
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
        </section>

        {/* SECTION 9: FINAL CTA BAND */}
        <section
          aria-labelledby="final-cta-heading"
          className="bg-[#0A1628] text-white"
        >
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center space-y-6">
            <div className="space-y-2">
              <h2
                id="final-cta-heading"
                className="text-2xl sm:text-3xl font-extrabold tracking-tight"
              >
                Check the location in 30 seconds before you tour it.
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
                  className="w-full min-h-[48px] px-4 py-2.5 text-sm sm:text-base text-[#0A1628] bg-white rounded-md border border-transparent focus:outline-none focus:ring-2 focus:ring-[#2BB5B2]"
                />
                <button
                  type="submit"
                  disabled={gradeLoading}
                  className="min-h-[48px] px-6 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] disabled:opacity-70 text-[#0A1628] text-sm sm:text-base font-bold whitespace-nowrap shrink-0 transition-colors"
                >
                  {gradeLoading ? 'Grading...' : 'Get my free grade'}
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

            <div className="pt-4 border-t border-white/15">
              <button
                type="button"
                onClick={() => onNavigate('/buy-a-laundromat')}
                className="min-h-[44px] lg:min-h-0 inline-flex items-center text-xs sm:text-sm text-slate-200 hover:text-[#C8A661] underline underline-offset-4 transition-colors"
              >
                Need equipment, parts or financing? Get quotes in 60 seconds.
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Global Dark/Industrial Footer with Compliance & Trust Links */}
      <GlobalPublicFooter onNavigate={onNavigate} extraBottomPaddingMobile />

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
                  {activeCheckoutTier.name} — {activeCheckoutTier.priceDisplay}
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
                        CLEANBI™ {syncedLocation.grade} ({syncedLocation.score}/100) ·{' '}
                        {syncedLocation.address}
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
                            {tier.priceDisplay}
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

      {/* Look Inside Operator Workbook Preview Modal */}
      {previewWorkbook && (
        <Suspense fallback={null}>
          <TemplatePreviewModal
            workbook={previewWorkbook}
            onClose={() => setPreviewWorkbook(null)}
            onBuyTier={(tierId) => openCheckout(tierId)}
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
