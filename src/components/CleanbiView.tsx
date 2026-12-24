import { useEffect, useMemo, useState } from 'react';
import {
  calculateProjections,
  formatCurrency,
  type LaundryProjection,
  type ResidentialProjection,
} from '../engines/cleanbi-projection-calculator';
import {
  getMarketTierFromIncome,
  inferStoreSize,
  VEND_PRICING_BY_TIER,
  type AddressType,
} from '../engines/cleanbi-benchmarks';
import { getGradeInfo } from '../engines/cleanbi-grades';
import PlacesAddressInput from './PlacesAddressInput';
import LaundromatCompetitorMap from './LaundromatCompetitorMap';
import { CleanbiRadialDial } from './DealVisualCharts';
import PrecisionSlider, { type PrecisionSliderTone } from './PrecisionSlider';
import DataConfidencePill from './DataConfidencePill';
import LiveIntelBadgesStrip from './LiveIntelBadgesStrip';
import DealAdvisorPanel from './DealAdvisorPanel';
import UnderwritingProgressDeck from './UnderwritingProgressDeck';
import { InstitutionalEmptyState } from './InstitutionalStates';
import { useActiveDeal } from '../context/ActiveDealContext';
import { useCredits } from '../context/CreditsContext';
import { auth } from '../lib/firebase';
import { Columns3, FileDown, Info, Lock, SlidersHorizontal } from 'lucide-react';
import StoreComparisonDrawer from './StoreComparisonDrawer';
import ContextualDealActionBar from './ContextualDealActionBar';
import PdfPacketUnlockModal from './PdfPacketUnlockModal';
import CleanbiScoreInfoTooltip from './CleanbiScoreInfoTooltip';
import CleanbiMethodologyModal, { CleanbiCalculationBreakdown } from './CleanbiMethodologyModal';
import {
  GatedActionPlanCard,
  PlainEnglishMetricGrid,
  PlainEnglishVerdictBox,
} from './PlainEnglishCallout';
import CompetitorIntelligencePanel from './CompetitorIntelligencePanel';
import { useJourneyEntitlements } from '../hooks/useJourneyEntitlements';
import BillingNoticeBanner from './BillingNoticeBanner';
import { translateCleanbiResult } from '../engines/plain-english-translator';
import { analyzeCompetitorIntelligence } from '../engines/competitor-intelligence';
import { computeCleanbiScoreBreakdown } from '../engines/cleanbi-scoring-breakdown';
import {
  buildUnderwritingPdfPayload,
  downloadUnderwritingPacketPdf,
  hasUnderwritingPdfAccess,
} from '../lib/pdfExport';
import AnalysisExportModal from './AnalysisExportModal';
import type { AnalysisExportDocument } from '../lib/analysisExportEngine';
import type { ComparedStoreRecord } from '../utils/comparedStores';
import type {
  LatLngPoint,
  NearbyLaundromat,
  ResolvedPlaceSelection,
} from '../lib/google-maps';
import type { CleanbiLiveLookupResponse } from '../types/cleanbi-live';

const ADDRESS_TYPE_OPTIONS: { value: AddressType; label: string }[] = [
  { value: 'operating_laundromat', label: 'Operating Laundromat' },
  { value: 'prospective_commercial', label: 'Prospective Commercial Site' },
  { value: 'residential', label: 'Residential Property' },
];

export default function CleanbiView() {
  // NO INVENTED FIGURES: this view starts BLANK. The old build seeded a Dallas
  // address, score 82, 2,400 sq ft, $64,000 income, 48 machines and a $420,000
  // property value and rendered a grade/projections from them on first paint.
  // Now the grade and projections stay gated until a live lookup returns or
  // the user enters values / sets a score themselves (tagged Manual override).
  // The Dallas address survives ONLY as the explicit sample-recon action in
  // the empty state below, which runs a real lookup when clicked.
  const [siteAddressInput, setSiteAddressInput] = useState<string>('');
  const [activeSiteAddress, setActiveSiteAddress] = useState<string>('');
  const [activeSiteLocation, setActiveSiteLocation] = useState<LatLngPoint | null>(null);
  const [selectedSitePlace, setSelectedSitePlace] = useState<ResolvedPlaceSelection | null>(null);
  const [siteLookup, setSiteLookup] = useState<CleanbiLiveLookupResponse | null>(null);
  const [lookupLoading, setLookupLoading] = useState<boolean>(false);
  const [lookupCompleting, setLookupCompleting] = useState<boolean>(false);
  const [addressType, setAddressType] = useState<AddressType>('operating_laundromat');
  const [cleanbiScore, setCleanbiScore] = useState<number | null>(null);
  const [scoreManualOverride, setScoreManualOverride] = useState<boolean>(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lastLookupAddress, setLastLookupAddress] = useState<string>('');
  const [isAdjustingScore, setIsAdjustingScore] = useState<boolean>(false);
  const [sqFt, setSqFt] = useState<number>(0);
  const [medianIncome, setMedianIncome] = useState<number>(0);
  const [existingMachines, setExistingMachines] = useState<string>('');
  const [existingRevenue, setExistingRevenue] = useState<string>('');
  const [propertyValue, setPropertyValue] = useState<string>('');
  const [originalSubjectStore, setOriginalSubjectStore] = useState<{
    address: string;
    location: LatLngPoint | null;
  } | null>(null);
  const [analyzingCompetitorId, setAnalyzingCompetitorId] = useState<string | null>(null);
  const [pdfUnlockModalOpen, setPdfUnlockModalOpen] = useState<boolean>(false);
  const [methodologyModalOpen, setMethodologyModalOpen] = useState<boolean>(false);
  const [analysisExportOpen, setAnalysisExportOpen] = useState<boolean>(false);
  const [pdfDownloadNotice, setPdfDownloadNotice] = useState<string | null>(null);
  const [lastCreditRunActive, setLastCreditRunActive] = useState<boolean>(false);

  const {
    credits: cleanbiCredits,
    unlimited: hasUnlimitedCredits,
    userEmail: creditsUserEmail,
    openCreditPackModal,
    setCreditsFromServer,
  } = useCredits();

  const {
    syncedLocation,
    canonicalMarket,
    simProInput,
    simProOutput,
    pricing,
    workingCapitalReserve,
    waterAudit,
    utilityRates,
    censusDemographics,
    intelStatus,
    confidenceBreakdown,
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
    setMachineMixVerified,
    setFinancialsVerified,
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

  const {
    hasDealDeliverables,
    hasOperatorPro,
    isAdmin: isJourneyAdmin,
    billingNotice,
  } = useJourneyEntitlements();

  const competitorMatrixUnlocked = Boolean(
    hasUnlimitedCredits || isJourneyAdmin || hasOperatorPro || hasDealDeliverables || cleanbiCredits > 0 || lastCreditRunActive
  );

  const canDownloadPdf = hasUnderwritingPdfAccess({
    isAdmin: hasUnlimitedCredits || isJourneyAdmin,
    isProOrBroker: hasUnlimitedCredits || hasOperatorPro,
    hasPurchasedMemoOrBundle: hasDealDeliverables,
    cleanbiCredits,
    creditRunActive: lastCreditRunActive,
  });

  function navigateAppPath(path: string) {
    if (typeof window === 'undefined') return;
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleDownloadUnderwritingPdf() {
    if (!canDownloadPdf) {
      setPdfUnlockModalOpen(true);
      return;
    }
    const payload = buildUnderwritingPdfPayload({
      propertyAddress: activeSiteAddress,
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
      competitors: (siteLookup?.competitors ?? []).map((c) => ({
        name: c.name,
        address: c.formattedAddress,
        distanceMiles: c.distanceMiles,
        rating: c.rating,
        reviewCount: c.userRatingCount,
      })),
    });
    if (!payload.packetReady) {
      setPdfDownloadNotice(
        `Enter this store's required numbers in Valuation / Deal Simulator before downloading the packet (Missing: ${payload.missingRequiredInputs.join(', ')}).`
      );
      window.setTimeout(() => setPdfDownloadNotice(null), 7000);
      return;
    }
    const filename = downloadUnderwritingPacketPdf(payload);
    setPdfDownloadNotice(`Downloaded ${filename}`);
    window.setTimeout(() => setPdfDownloadNotice(null), 5000);
  }

  useEffect(() => {
    if (censusDemographics?.medianHouseholdIncome) {
      setMedianIncome(censusDemographics.medianHouseholdIncome);
    }
  }, [censusDemographics?.medianHouseholdIncome]);

  async function runServerCleanbiLookup(
    address: string,
    explicitLocation?: LatLngPoint | null,
    options?: {
      isCompetitorSwitch?: boolean;
      competitorId?: string;
      competitorMeta?: {
        storeName?: string | null;
        googleRating?: number | null;
        googleReviewCount?: number | null;
      };
    }
  ) {
    const trimmed = address.trim();
    if (!trimmed) return;
    setLastLookupAddress(trimmed);
    setLookupError(null);
    if (options?.competitorId) {
      setAnalyzingCompetitorId(options.competitorId);
    }
    if (!options?.isCompetitorSwitch) {
      setOriginalSubjectStore(null);
    }
    setLookupCompleting(false);
    setLookupLoading(true);
    let resolvedCoords: LatLngPoint | null = explicitLocation ?? null;
    let syncedViaGrade = false;
    let succeeded = false;
    let gatedByCredits = false;
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (auth.currentUser) {
        try {
          const token = await auth.currentUser.getIdToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        } catch {
          // Optional auth header
        }
      }

      const resp = await fetch('/api/cleanbi/grade', {
        method: 'POST',
        headers,
        body: JSON.stringify({ address: trimmed }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as CleanbiLiveLookupResponse & {
          gated?: boolean;
          reason?: string;
          creditDeducted?: boolean;
          creditsRemaining?: number | null;
        };
        if (typeof data.creditsRemaining === 'number') {
          setCreditsFromServer(data.creditsRemaining);
        }
        if (data.creditDeducted) {
          setLastCreditRunActive(true);
        }
        if (data.gated) {
          gatedByCredits = true;
          openCreditPackModal(
            `Unlock a CLEANBI™ Credit Pack to grade "${trimmed}" without losing your current deal.`
          );
          return;
        }
        setActiveSiteAddress(trimmed);
        setSiteAddressInput(trimmed);
        if (explicitLocation !== undefined) {
          setActiveSiteLocation(explicitLocation);
        }
        setSiteLookup(data);
        succeeded = true;
        if (data.coordinates) {
          resolvedCoords = data.coordinates;
          setActiveSiteLocation(data.coordinates);
        }
        if (data.gradeResult) {
          setCleanbiScore(data.gradeResult.score);
          setMedianIncome(data.gradeResult.medianHouseholdIncome);
          syncCleanbiResult(data.gradeResult, data, resolvedCoords, {
            isCompetitor: Boolean(options?.isCompetitorSwitch),
            storeName: options?.competitorMeta?.storeName ?? null,
            googleRating: options?.competitorMeta?.googleRating ?? null,
            googleReviewCount: options?.competitorMeta?.googleReviewCount ?? null,
          });
          syncedViaGrade = true;
        }
      }
    } catch {
      // Surfaced below via lookupError — a failed lookup must never silently
      // leave a stale or default grade standing (Fix: silent lookup failure).
    } finally {
      setLookupLoading(false);
      setAnalyzingCompetitorId(null);
      if (succeeded) {
        setLookupCompleting(true);
        window.setTimeout(() => setLookupCompleting(false), 400);
      }
    }

    if (succeeded) {
      setLookupError(null);
      setScoreManualOverride(false);
    } else if (!gatedByCredits) {
      setLookupError(
        `Live lookup failed for "${trimmed}". No grade was updated — check the address and retry.`
      );
    }

    if (succeeded && !syncedViaGrade) {
      void fetchLiveLocationIntel({
        address: trimmed,
        coordinates: resolvedCoords,
      });
    }
  }

  function handleAnalyzeCompetitor(competitor: NearbyLaundromat) {
    const targetAddress = competitor.address?.trim() || competitor.name;
    if (!targetAddress) return;
    if (!originalSubjectStore && activeSiteAddress) {
      setOriginalSubjectStore({
        address: activeSiteAddress,
        location: activeSiteLocation,
      });
    }
    void runServerCleanbiLookup(targetAddress, competitor.location, {
      isCompetitorSwitch: true,
      competitorId: competitor.id,
      competitorMeta: {
        storeName: competitor.name,
        googleRating: competitor.rating,
        googleReviewCount: competitor.userRatingCount,
      },
    });
  }

  function handleReturnToOriginalSubject() {
    const savedAddress = originalSubjectStore?.address || primarySubjectStore?.address;
    const savedLoc = originalSubjectStore?.location ?? primarySubjectStore?.coordinates ?? null;
    if (!savedAddress) return;
    setOriginalSubjectStore(null);
    void runServerCleanbiLookup(savedAddress, savedLoc);
  }

  function handleSelectComparedStore(store: ComparedStoreRecord) {
    setActiveSiteAddress(store.address);
    setSiteAddressInput(store.address);
    setActiveSiteLocation(store.coordinates);
    setCleanbiScore(store.cleanbiScore);
    setScoreManualOverride(false);
    if (store.medianHouseholdIncome !== null) {
      setMedianIncome(store.medianHouseholdIncome);
    }
    if (store.gradeResultSnapshot) {
      syncCleanbiResult(store.gradeResultSnapshot, store.liveLookupSnapshot ?? null, store.coordinates, {
        isCompetitor: !store.isPrimarySubject,
        storeName: store.storeName,
        googleRating: store.googleRating,
        googleReviewCount: store.googleReviewCount,
      });
    } else {
      void runServerCleanbiLookup(store.address, store.coordinates, {
        isCompetitorSwitch: !store.isPrimarySubject,
      });
    }
  }

  const hasScoreData = cleanbiScore !== null;
  const cleanbiScoreValue = cleanbiScore ?? 0;
  const gradeInfo = useMemo(() => getGradeInfo(cleanbiScoreValue), [cleanbiScoreValue]);
  const marketTier = useMemo(() => getMarketTierFromIncome(medianIncome), [medianIncome]);
  const inferredSize = useMemo(
    () => inferStoreSize(sqFt, existingMachines ? Number(existingMachines) : undefined),
    [sqFt, existingMachines]
  );

  const scoreBreakdown = useMemo(
    () =>
      computeCleanbiScoreBreakdown({
        displayedScore: cleanbiScoreValue,
        renterDensityPercent:
          siteLookup?.gradeResult?.renterDensityPercent ??
          (typeof censusDemographics?.renterOccupiedPct === 'number'
            ? Math.round(censusDemographics.renterOccupiedPct)
            : null),
        medianHouseholdIncome:
          siteLookup?.gradeResult?.medianHouseholdIncome ?? medianIncome,
        radiusCounts: siteLookup?.radiusCounts ?? null,
        competitorsWithin1_5Miles:
          siteLookup?.gradeResult?.competitorsWithin1_5Miles ?? null,
        estimatedPopulation1Mile:
          siteLookup?.gradeResult?.estimatedPopulation1Mile ?? null,
        avgHouseholdSize:
          siteLookup?.censusDemographics?.avgHouseholdSize ??
          censusDemographics?.avgHouseholdSize ??
          null,
        liveSources: siteLookup?.liveSources ?? {
          googleMaps: Boolean(siteLookup?.radiusCounts),
          censusAcs: Boolean(censusDemographics?.source === 'census_acs_live'),
        },
        hasLiveLookup: Boolean(siteLookup),
      }),
    [cleanbiScoreValue, siteLookup, censusDemographics, medianIncome]
  );

  const projection = useMemo(() => {
    const parsedMachines = existingMachines.trim() ? Number(existingMachines) : undefined;
    const parsedRev = existingRevenue.trim() ? Number(existingRevenue) : undefined;
    const parsedPropVal = propertyValue.trim() ? Number(propertyValue) : undefined;

    return calculateProjections({
      addressType,
      confidenceScore: cleanbiScoreValue,
      medianIncome,
      isOperatingLaundromat: addressType === 'operating_laundromat',
      existingMachineCount: parsedMachines && parsedMachines > 0 ? parsedMachines : undefined,
      existingRevenue: parsedRev && parsedRev > 0 ? parsedRev : undefined,
      sqFt: sqFt > 0 ? sqFt : undefined,
      propertyValue: parsedPropVal && parsedPropVal > 0 ? parsedPropVal : undefined,
    });
  }, [addressType, cleanbiScoreValue, medianIncome, existingMachines, existingRevenue, sqFt, propertyValue]);

  const tierPricing = VEND_PRICING_BY_TIER[marketTier];
  const isLaundry = projection.isBusinessProjection;
  const laundryProj = isLaundry ? (projection as LaundryProjection) : null;
  const resProj = !isLaundry ? (projection as ResidentialProjection) : null;

  return (
    <div className="space-y-8">
      <BillingNoticeBanner notice={billingNotice} />
      <div className="border-b border-slate-200 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0A1628]">
            CLEANBI Site Prospector & Valuation Engine
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Benchmark-backed revenue, EBITDA, valuation multiple, and live Google Maps competitor mapping calibrated to store size and household income.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="cleanbi-open-methodology-btn"
            onClick={() => setMethodologyModalOpen(true)}
            className="min-h-[40px] px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#1D8F8C]" aria-hidden="true" />
            <span>Score Formula &amp; Weights</span>
          </button>
          {comparedStores.length >= 2 && (
            <button
              type="button"
              data-testid="cleanbi-compare-stores-btn"
              onClick={() => setComparisonDrawerOpen(true)}
              className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#2BB5B2] hover:bg-[#239c99] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Compare Stores ({comparedStores.length})</span>
            </button>
          )}
          <button
            type="button"
            data-testid="cleanbi-download-pdf-btn"
            onClick={handleDownloadUnderwritingPdf}
            className="min-h-[40px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white border border-[#C8A661]/55 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            {canDownloadPdf ? (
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

      {/* Live Google Maps Address Search & Nearby Laundromat Competitor Map */}
      <section className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = siteAddressInput.trim();
            if (!trimmed) return;
            const matchedLoc =
              selectedSitePlace?.formattedAddress === trimmed
                ? selectedSitePlace.location
                : null;
            void runServerCleanbiLookup(trimmed, matchedLoc);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <label htmlFor="cleanbi-prospector-address" className="sr-only">
            Search U.S. deal address to map nearby laundromats
          </label>
          <PlacesAddressInput
            id="cleanbi-prospector-address"
            value={siteAddressInput}
            onChange={(val) => {
              setSiteAddressInput(val);
              setSelectedSitePlace(null);
            }}
            onSelectPlace={(place) => {
              setSelectedSitePlace(place);
              void runServerCleanbiLookup(place.formattedAddress, place.location);
            }}
            showPinIcon
            placeholder="Search any U.S. laundromat address or market..."
            className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm text-[#0A1628] bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
          />
          <button
            type="submit"
            disabled={lookupLoading}
            className="min-h-[42px] px-5 py-2 rounded-md bg-[#0A1628] hover:bg-[#132542] disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0"
          >
            {lookupLoading ? 'Running CLEANBI™...' : 'Map Site & Competitors'}
          </button>
        </form>

        {lookupError && !lookupLoading && (
          <div
            role="alert"
            data-testid="cleanbi-lookup-error"
            className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
          >
            <p className="text-xs font-semibold text-red-900">{lookupError}</p>
            <button
              type="button"
              data-testid="cleanbi-lookup-retry-btn"
              onClick={() => {
                if (lastLookupAddress) {
                  void runServerCleanbiLookup(lastLookupAddress, null);
                }
              }}
              className="min-h-[34px] px-3.5 py-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
            >
              Retry Lookup
            </button>
          </div>
        )}

        {(lookupLoading || lookupCompleting) && (
          <UnderwritingProgressDeck
            active={lookupLoading}
            completing={lookupCompleting}
            address={activeSiteAddress}
            mode="cleanbi"
            signals={{
              mapsDone: Boolean(siteLookup),
              censusDone: Boolean(censusDemographics),
              eiaDone: Boolean(utilityRates),
            }}
          />
        )}

        {!siteLookup && !lookupLoading && !lookupCompleting && (
          <InstitutionalEmptyState
            schematic="radar"
            layout="horizontal"
            compact
            eyebrow="CLEANBI™ Live Site Reconnaissance Ready"
            title="Pin any U.S. storefront to audit rivals, renter density & real exit upside"
            description="Search any laundromat or prospective retail strip above to pull real-time Google Maps competitors, U.S. Census tract demographics, and EIA commercial utility tariffs."
            framework={{
              what: 'Measures 1 / 3 / 5-mile self-serve saturation (excluding dry cleaners), Census renter share, median income, and live state utility costs.',
              why: 'Location fundamentals dictate your vend-price ceiling and buyer multiple—an A/B trade area vs. an oversaturated C block can swing asking price by $75k–$250k+.',
              where: 'Feeds straight into the live CLEANBI™ radial dial and financial simulator below so every adjustment reflects real market physics.',
              how: 'Enter an address above or run the live Dallas sample store below to watch all 4 underwriting engines execute.',
            }}
            primaryAction={{
              label: 'Run Sample Site Recon (Dallas, TX)',
              onClick: () => {
                setSiteAddressInput('2100 Ross Ave, Dallas, TX 75201');
                void runServerCleanbiLookup('2100 Ross Ave, Dallas, TX 75201', null);
              },
            }}
          />
        )}

        {siteLookup && (
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#0A1628]">
                {siteLookup.enrichmentMode === 'live_google_maps'
                  ? 'Live Google Maps 1 / 3 / 5-Mile Competitor Audit'
                  : 'Server CLEANBI™ Lookup Status'}
              </span>
              {siteLookup.coordinates && (
                <span className="font-mono text-slate-500 tabular-nums">
                  {siteLookup.coordinates.lat.toFixed(5)}, {siteLookup.coordinates.lng.toFixed(5)}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">{siteLookup.statusMessage}</p>
            {siteLookup.radiusCounts && (
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">1-Mile Radius</div>
                  <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                    {siteLookup.radiusCounts.within1Mile}
                  </div>
                </div>
                <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">3-Mile Radius</div>
                  <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                    {siteLookup.radiusCounts.within3Miles}
                  </div>
                </div>
                <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">5-Mile Radius</div>
                  <div className="font-mono text-base font-bold text-[#0A1628] tabular-nums">
                    {siteLookup.radiusCounts.within5Miles}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <LiveIntelBadgesStrip
          utilityRates={utilityRates}
          censusDemographics={censusDemographics}
          status={intelStatus}
          onRetry={() => {
            void fetchLiveLocationIntel({
              address: activeSiteAddress,
              coordinates: activeSiteLocation,
              forceRefresh: true,
              utilityOnly: Boolean(censusDemographics && !intelStatus.censusError),
            });
          }}
          onApplyBillRates={({ electricCentsPerKwh, gasDollarsPerMcf }) => {
            setCustomUtilityRates({
              electricCentsPerKwh,
              gasDollarsPerMcf,
              state: activeSiteAddress,
            });
          }}
          onResetToEia={resetUtilityRatesToLive}
        />

        <LaundromatCompetitorMap
          address={activeSiteAddress}
          resolvedLocation={activeSiteLocation}
          radiusMiles={1.5}
          title="Broker CLEANBI™ Site & Competitor Radar"
          onAnalyzeCompetitor={handleAnalyzeCompetitor}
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
      </section>

      {/* Input & Grade Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Mobile-Only Sticky Live CLEANBI Dial Dock right above the Composite Score Slider */}
        {hasScoreData && (
        <div className="lg:hidden sticky top-[56px] z-20 border border-[#2BB5B2]/30 rounded-lg bg-[#1B365D]/95 backdrop-blur-sm text-white px-4 py-3 shadow-md flex items-center justify-between gap-2">
          <CleanbiRadialDial
            score={cleanbiScoreValue}
            grade={gradeInfo.grade}
            label={gradeInfo.label}
            color={gradeInfo.color}
            isLiveAdjusting={isAdjustingScore}
          />
          <CleanbiScoreInfoTooltip
            variant="site_score"
            score={cleanbiScoreValue}
            siteBreakdown={scoreBreakdown}
            surfaceTone="dark"
            onOpenMethodologyModal={() => setMethodologyModalOpen(true)}
            testId="cleanbi-mobile-score-info-trigger"
          />
        </div>
        )}

        {/* Controls Panel */}
        <section className="lg:col-span-5 lg:sticky lg:top-20 border border-slate-200 rounded-lg bg-white p-6 space-y-5">
          <h2 className="text-sm font-semibold text-[#0A1628]">Site Parameters</h2>

          <div>
            <label htmlFor="cb-type" className="block text-xs font-medium text-slate-700 mb-1.5">
              Property Classification
            </label>
            <select
              id="cb-type"
              value={addressType}
              onChange={(e) => setAddressType(e.target.value as AddressType)}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
            >
              {ADDRESS_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {(() => {
            const scoreTone: PrecisionSliderTone =
              cleanbiScoreValue >= 85
                ? 'emerald'
                : cleanbiScoreValue >= 70
                  ? 'teal'
                  : cleanbiScoreValue >= 55
                    ? 'amber'
                    : 'red';
            const applyManualScore = (v: number) => {
              setCleanbiScore(v);
              setScoreManualOverride(true);
            };
            return (
              <>
              <PrecisionSlider
                id="cb-score"
                label="CLEANBI Composite Score"
                value={cleanbiScoreValue}
                min={15}
                max={100}
                step={1}
                accentTone={scoreTone}
                formatValue={(v) =>
                  cleanbiScore === null ? 'Not set — run a lookup' : `${v} / 100`
                }
                formatTooltip={(v) => `${v}/100 · Grade ${gradeInfo.grade}`}
                onDragStateChange={setIsAdjustingScore}
                onChange={applyManualScore}
                markers={[
                  {
                    value: 55,
                    label: '55 · C',
                    tone: 'amber',
                    onClick: () => applyManualScore(55),
                  },
                  {
                    value: 70,
                    label: '70 · B',
                    tone: 'teal',
                    onClick: () => applyManualScore(70),
                  },
                  {
                    value: 85,
                    label: '85 · A',
                    tone: 'emerald',
                    onClick: () => applyManualScore(85),
                  },
                ]}
                helperLeft="Needs Work (<55)"
                helperRight="Top Tier (85–100)"
              />
              {scoreManualOverride && cleanbiScore !== null && (
                <p
                  data-testid="cleanbi-score-manual-override"
                  className="text-[11px] font-semibold text-amber-700"
                >
                  Manual override — this score was set by you, not returned by a live
                  CLEANBI™ lookup.
                </p>
              )}
              </>
            );
          })()}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="cb-sqft" className="block text-xs font-medium text-slate-700 mb-1.5">
                Store Sq Ft
              </label>
              <input
                id="cb-sqft"
                type="number"
                min={500}
                max={12000}
                step={100}
                value={sqFt || ''}
                placeholder="e.g. 2400"
                onChange={(e) => setSqFt(Number(e.target.value) || 0)}
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>

            <div>
              <label htmlFor="cb-income" className="block text-xs font-medium text-slate-700 mb-1.5">
                Median Income ($)
              </label>
              <input
                id="cb-income"
                type="number"
                min={20000}
                max={200000}
                step={2500}
                value={medianIncome || ''}
                placeholder="e.g. 64000"
                onChange={(e) => setMedianIncome(Number(e.target.value) || 0)}
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>
          </div>

          {addressType !== 'residential' ? (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="cb-machines" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Machine Count (optional)
                </label>
                <input
                  id="cb-machines"
                  type="number"
                  min={0}
                  max={200}
                  value={existingMachines}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExistingMachines(val);
                    const count = Number(val);
                    if (val.trim() && Number.isFinite(count) && count > 0) {
                      const approxWashers = Math.max(4, Math.round(count * 0.52));
                      updateSimProInput({ washerCount: approxWashers });
                      setMachineMixVerified(true);
                    } else {
                      setMachineMixVerified(false);
                    }
                  }}
                  placeholder="Auto from sq ft"
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>

              <div>
                <label htmlFor="cb-rev" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Actual Annual Rev ($)
                </label>
                <input
                  id="cb-rev"
                  type="number"
                  min={0}
                  step={5000}
                  value={existingRevenue}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExistingRevenue(val);
                    const annualRev = Number(val);
                    if (val.trim() && Number.isFinite(annualRev) && annualRev > 0) {
                      updateSimProInput({ monthlyGrossRevenue: Math.round(annualRev / 12) });
                      setFinancialsVerified(true);
                    } else {
                      setFinancialsVerified(false);
                    }
                  }}
                  placeholder="Optional override"
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                />
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="cb-propval" className="block text-xs font-medium text-slate-700 mb-1.5">
                Estimated Property Value ($)
              </label>
              <input
                id="cb-propval"
                type="number"
                min={50000}
                step={10000}
                value={propertyValue}
                onChange={(e) => setPropertyValue(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
              />
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 text-xs text-slate-500 flex flex-wrap gap-x-2 gap-y-1">
            <span>Profile: {inferredSize}</span>
            <span aria-hidden="true">·</span>
            <span>Market Tier: {marketTier}</span>
            <span aria-hidden="true">·</span>
            <span>
              Confidence:{' '}
              {hasScoreData ? projection.confidenceLevel.replace('_', ' ') : '—'}
            </span>
          </div>
        </section>

        {/* Results Column — gated: no grade, projections or valuation render
            until a live lookup returns or the user sets a score themselves. */}
        <section className="lg:col-span-7 space-y-6">
          {!hasScoreData ? (
            <InstitutionalEmptyState
              schematic="radar"
              layout="horizontal"
              compact
              eyebrow="No CLEANBI™ Grade Yet"
              title="Run a live lookup to grade this site"
              description="Enter an address above and run the lookup, or set a score with the slider to model a site manually (it will be tagged as a manual override). No grade or projection is shown until real data exists."
              testId="cleanbi-no-data-empty-state"
            />
          ) : (
          <>
          {/* Grade Summary Bar with Radial Score Dial (Dial visible here on desktop beside slider; mobile uses sticky dock above) */}
          <div className="border border-slate-200 rounded-lg bg-[#1B365D] text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-2">
              <div className="hidden lg:flex lg:items-start lg:gap-2">
                <CleanbiRadialDial
                  score={cleanbiScoreValue}
                  grade={gradeInfo.grade}
                  label={gradeInfo.label}
                  color={gradeInfo.color}
                  isLiveAdjusting={isAdjustingScore}
                />
                <div className="pt-0.5">
                  <CleanbiScoreInfoTooltip
                    variant="site_score"
                    score={cleanbiScoreValue}
                    siteBreakdown={scoreBreakdown}
                    surfaceTone="dark"
                    onOpenMethodologyModal={() => setMethodologyModalOpen(true)}
                    testId="cleanbi-view-score-info-trigger"
                  />
                </div>
              </div>
              <p className="text-xs text-white/80 max-w-xl">{gradeInfo.description}</p>
            </div>
            <div className="shrink-0 text-left sm:text-right border-t sm:border-t-0 sm:border-l border-white/15 pt-3 sm:pt-0 sm:pl-5 space-y-2.5">
              <div className="flex flex-wrap items-center sm:justify-end gap-2">
                <DataConfidencePill
                  breakdown={confidenceBreakdown}
                  onJumpToTarget={(targetTab) => {
                    window.location.href = `/laundromat-valuation-calculator?focusSection=${encodeURIComponent(targetTab)}`;
                  }}
                />
                <button
                  type="button"
                  data-testid="cleanbi-export-analysis-btn"
                  onClick={() => setAnalysisExportOpen(true)}
                  className="min-h-[34px] px-3 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Export Analysis</span>
                </button>
              </div>
              {scoreManualOverride && (
                <div
                  data-testid="cleanbi-grade-manual-override"
                  className="inline-block rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-extrabold text-[#0A1628]"
                >
                  MANUAL OVERRIDE
                </div>
              )}
              <div>
                <div className="text-xs text-white/60">Opportunity Rating</div>
                <div className="text-sm font-bold text-[#C8A661] mt-0.5">
                  {gradeInfo.opportunity}
                </div>
                <div className="text-[11px] font-mono text-[#2BB3A3] mt-1">
                  {marketTier} Market Tier
                </div>
              </div>
            </div>
          </div>

          {/* Transparent 0–100 CLEANBI™ Scoring Logic & Factor Weights Breakdown */}
          <section
            aria-label="CLEANBI Score Calculation Breakdown"
            data-testid="cleanbi-view-breakdown-section"
            className="border border-slate-200 rounded-lg bg-white overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#0A1628]">
                  How This 0–100 CLEANBI™ Score Is Calculated
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Transparent factor weights across Census demographics, Google Places competitor
                  saturation, and 1-mile catchment density.
                </p>
              </div>
              <button
                type="button"
                data-testid="cleanbi-expand-methodology-modal-btn"
                onClick={() => setMethodologyModalOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A1628] hover:text-[#1D8F8C] underline underline-offset-4 decoration-[#C8A661] whitespace-nowrap shrink-0"
              >
                <Info className="w-3.5 h-3.5 text-[#1D8F8C]" aria-hidden="true" />
                <span>Open Full Formula Modal</span>
              </button>
            </div>
            <div className="p-5">
              <CleanbiCalculationBreakdown
                breakdown={scoreBreakdown}
                addressLabel={activeSiteAddress}
                onResetToComputedScore={() => {
                  setCleanbiScore(scoreBreakdown.computedScore);
                  setScoreManualOverride(false);
                }}
              />
            </div>
          </section>

          {/* Plain-English Translation & Competitor Intelligence (Master Algorithms v4.0) */}
          {(() => {
            const rivalCount =
              siteLookup?.gradeResult?.competitorsWithin1_5Miles ??
              syncedLocation?.competitorsWithin1_5Miles ??
              3;
            const renterPct =
              censusDemographics?.renterOccupiedPct ??
              syncedLocation?.renterDensityPercent ??
              58;
            const compIntel = analyzeCompetitorIntelligence({
              address: activeSiteAddress,
              competitorsWithin1_5Miles: rivalCount,
              liveCompetitors: siteLookup?.competitors ?? null,
              radiusCounts: siteLookup?.radiusCounts ?? null,
              renterDensityPercent: renterPct,
              medianHouseholdIncome: medianIncome,
            });
            const matchesCanonical =
              canonicalMarket &&
              canonicalMarket.address.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() ===
                activeSiteAddress.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
            const canonicalScoreVal = matchesCanonical ? canonicalMarket.cleanbiScore : cleanbiScoreValue;
            const canonicalGradeVal = matchesCanonical ? canonicalMarket.cleanbiGrade : gradeInfo.grade;
            const canonicalRivalVal =
              matchesCanonical && canonicalMarket.competitorsWithin1_5Miles !== null
                ? canonicalMarket.competitorsWithin1_5Miles
                : rivalCount;
            const syncedSdeForAddress =
              syncedLocation?.address &&
              syncedLocation.address.trim().toLowerCase() === activeSiteAddress.trim().toLowerCase() &&
              pricing.verifiedAnnualSde > 0
                ? pricing.verifiedAnnualSde
                : null;
            const plainCleanbi = translateCleanbiResult({
              address: activeSiteAddress,
              score: canonicalScoreVal,
              grade: canonicalGradeVal,
              renterDensityPercent: renterPct,
              medianHouseholdIncome: medianIncome,
              competitorsWithin1_5Miles: canonicalRivalVal,
              avgRivalRating: compIntel.freePreview.avgGoogleRating,
              topComplaintTheme: compIntel.freePreview.topComplaintTheme,
              syncedAnnualSde: syncedSdeForAddress,
              canonicalMultipleBandLabel: matchesCanonical
                ? canonicalMarket.multipleBandLabel
                : undefined,
              impliedMultiple: matchesCanonical ? canonicalMarket.impliedMultiple : undefined,
              liveProvidersCount: matchesCanonical ? canonicalMarket.liveProvidersCount : undefined,
              totalProvidersChecked: matchesCanonical
                ? canonicalMarket.totalProvidersChecked
                : undefined,
              dataTimestampIso: matchesCanonical ? canonicalMarket.dataTimestampIso : undefined,
              sourceCoverageNote: matchesCanonical
                ? canonicalMarket.sourceCoverageNote
                : undefined,
            });

            return (
              <div className="space-y-5">
                <PlainEnglishVerdictBox
                  eyebrow="What This CLEANBI™ Grade Means in Plain English"
                  verdictLabel={plainCleanbi.verdictLabel}
                  tone={plainCleanbi.tone}
                  verdictText={plainCleanbi.plainEnglishVerdict}
                  exactNextMove={plainCleanbi.exactNextMove}
                  testId="cleanbi-view-plain-english-verdict"
                />

                <PlainEnglishMetricGrid
                  title="Plain-English Translation of Every Location Factor"
                  subtitle="Why each metric matters, what risk or upside it creates, and the exact move to make next."
                  metrics={plainCleanbi.metrics}
                  testId="cleanbi-view-plain-english-grid"
                />

                <CompetitorIntelligencePanel
                  input={{
                    address: activeSiteAddress,
                    competitorsWithin1_5Miles: rivalCount,
                    liveCompetitors: siteLookup?.competitors ?? null,
                    radiusCounts: siteLookup?.radiusCounts ?? null,
                    renterDensityPercent: renterPct,
                    medianHouseholdIncome: medianIncome,
                  }}
                  unlocked={competitorMatrixUnlocked}
                  onUnlockSingleReport={() =>
                    openCreditPackModal(
                      `Unlock the full 1/3/5-mile Competitor Vulnerability Matrix for ${activeSiteAddress}.`
                    )
                  }
                  onUnlockMemo={() => navigateAppPath('/pricing#acquisition-memo')}
                  onUnlockPro={() => navigateAppPath('/pricing#pro')}
                  testId="cleanbi-view-competitor-intelligence"
                />

                <GatedActionPlanCard
                  unlocked={Boolean(hasUnlimitedCredits || isJourneyAdmin || hasOperatorPro || hasDealDeliverables)}
                  summary={plainCleanbi}
                  propertyLabel={activeSiteAddress}
                  onUnlockMemo={() => navigateAppPath('/pricing#acquisition-memo')}
                  onUnlockBundle={() => navigateAppPath('/pricing#buyer-bundle')}
                  onUnlockPro={() => navigateAppPath('/pricing#pro')}
                  testId="cleanbi-view-gated-action-plan"
                />
              </div>
            );
          })()}

          {/* Executive Deal Advisor Verdict & Low/Mid/High Valuation Bands */}
          <DealAdvisorPanel
            overrides={{
              propertyLabel: activeSiteAddress,
              cleanbiScore: cleanbiScoreValue,
              cleanbiGrade: gradeInfo.grade,
            }}
          />

          {laundryProj && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
                <div className="p-5 space-y-2.5">
                  <div className="text-xs font-medium text-slate-500">Projected Annual Revenue</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#1B365D]">
                    {formatCurrency(laundryProj.annualRevenue.avg)}
                  </div>
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden relative">
                      <div className="h-full bg-[#2BB3A3] rounded-full" style={{ width: '68%' }} />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>Low {formatCurrency(laundryProj.annualRevenue.low)}</span>
                      <span>High {formatCurrency(laundryProj.annualRevenue.high)}</span>
                    </div>
                  </div>
                </div>

                <div className="p-5 space-y-2.5">
                  <div className="text-xs font-medium text-slate-500">
                    Valuation ({laundryProj.valuation.method})
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#C8A661]">
                    {formatCurrency(laundryProj.valuation.avg)}
                  </div>
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden relative">
                      <div className="h-full bg-[#1B365D] rounded-full" style={{ width: '64%' }} />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>Low {formatCurrency(laundryProj.valuation.low)}</span>
                      <span>High {formatCurrency(laundryProj.valuation.high)}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
                <div className="p-4">
                  <div className="text-xs text-slate-500">Est. EBITDA</div>
                  <div className="mt-1 text-base font-semibold font-mono tabular-nums text-emerald-700">
                    {formatCurrency(laundryProj.ebitda.avg)}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs text-slate-500">ROI Potential</div>
                  <div className="mt-1 text-base font-semibold font-mono tabular-nums text-[#0A1628]">
                    {laundryProj.roiPotential.avg}%
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs text-slate-500">Blended TPD</div>
                  <div className="mt-1 text-base font-semibold font-mono tabular-nums text-[#0A1628]">
                    {laundryProj.tpd.avg}x / day
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs text-slate-500">Machine Mix</div>
                  <div className="mt-1 text-base font-semibold font-mono tabular-nums text-[#0A1628]">
                    {laundryProj.washerCount.typical}W / {laundryProj.dryerCount.typical}D
                  </div>
                </div>
              </div>

              {/* Tier Vend Pricing Benchmarks */}
              <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#0A1628]">
                    Recommended Vend Pricing ({marketTier} market tier)
                  </h3>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    Avg vend {formatCurrency(laundryProj.avgVendPrice)}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-sm">
                  {[
                    ['Top Load', tierPricing.topLoadWasher.typical],
                    ['20 lb Front', tierPricing.frontLoad20lb.typical],
                    ['40 lb Front', tierPricing.frontLoad40lb.typical],
                    ['60 lb Front', tierPricing.frontLoad60lb.typical],
                    ['80 lb Front', tierPricing.frontLoad80lb.typical],
                  ].map(([label, price]) => (
                    <div key={String(label)} className="p-3.5">
                      <div className="text-xs text-slate-500">{label}</div>
                      <div className="mt-1 font-mono font-semibold tabular-nums text-[#0A1628]">
                        ${Number(price).toFixed(2)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {resProj && (
            <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
              <div className="p-5">
                <div className="text-xs text-slate-500">Estimated Property Value</div>
                <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                  {formatCurrency(resProj.estimatedValue.avg)}
                </div>
              </div>
              <div className="p-5">
                <div className="text-xs text-slate-500">Annual Rent Potential</div>
                <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-emerald-700">
                  {formatCurrency(resProj.annualRentPotential.avg)}
                </div>
              </div>
              <div className="p-5">
                <div className="text-xs text-slate-500">Cap Rate / Cash-on-Cash</div>
                <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                  {resProj.capRate.avg}% / {resProj.cashOnCashReturn.avg}%
                </div>
              </div>
            </div>
          )}

          <p className="text-xs text-slate-500">{projection.disclaimer}</p>
          </>
          )}
        </section>
      </div>

      {/* Unit 10: Contextual 3-Card Next Move Action Bar — rendered only when a
          real asking price or projection exists (no invented $385,000 ask). */}
      {(laundryProj?.valuation.avg || simProInput.askingPrice) ? (
        <ContextualDealActionBar
          address={activeSiteAddress}
          cleanbiGrade={gradeInfo.grade}
          cleanbiScore={cleanbiScore}
          askingPrice={laundryProj?.valuation.avg || simProInput.askingPrice}
          estimatedRetoolCapex={
            pricing.equipmentValuation.fiveYearRetoolCapexLiability || null
          }
          userEmail={creditsUserEmail}
          onNavigate={navigateAppPath}
        />
      ) : null}

      {/* Side-by-Side Subject vs. Competitor Comparison Drawer */}
      <StoreComparisonDrawer
        open={comparisonDrawerOpen}
        onClose={() => setComparisonDrawerOpen(false)}
        stores={comparedStores}
        activeAddress={activeSiteAddress}
        onSelectStore={handleSelectComparedStore}
        onReturnToOriginalSubject={
          primarySubjectStore ? handleReturnToOriginalSubject : undefined
        }
        onRemoveStore={removeComparedStore}
        onClearAll={clearComparedStores}
      />

      {/* Free-Tier PDF Unlock Modal */}
      <PdfPacketUnlockModal
        open={pdfUnlockModalOpen}
        onClose={() => setPdfUnlockModalOpen(false)}
        propertyAddress={activeSiteAddress}
        onChooseCreditPack={() =>
          openCreditPackModal(
            `Unlock a 5-Grade Credit Pack ($49) to download the 3-page PDF packet for ${activeSiteAddress}.`
          )
        }
        onChooseAcquisitionMemo={() => navigateAppPath('/pricing#acquisition-memo')}
        onChooseProPlan={() => navigateAppPath('/pricing#pro')}
      />

      {/* CLEANBI™ Scoring Formula & Factor Weights Modal */}
      <CleanbiMethodologyModal
        open={methodologyModalOpen}
        onClose={() => setMethodologyModalOpen(false)}
        breakdown={scoreBreakdown}
        addressLabel={activeSiteAddress}
        onResetToComputedScore={() => {
                  setCleanbiScore(scoreBreakdown.computedScore);
                  setScoreManualOverride(false);
                }}
      />

      {/* Branded Analysis Export Studio Modal — Synced to Canonical Engine (Zero Invented Financials) */}
      <AnalysisExportModal
        open={analysisExportOpen}
        onClose={() => setAnalysisExportOpen(false)}
        document={(() => {
          const normActive = activeSiteAddress.trim().toLowerCase();
          const normBov = (
            canonicalBovInput?.locationQuery ||
            canonicalBovResult?.locationLabel ||
            ''
          )
            .trim()
            .toLowerCase();
          const canonicalMatchesSite = Boolean(
            canonicalBovResult &&
              normActive &&
              normBov &&
              (normBov === normActive ||
                normBov.includes(normActive) ||
                normActive.includes(normBov))
          );
          const syncedBov = canonicalMatchesSite && canonicalBovResult?.valuationReady
            ? canonicalBovResult
            : null;
          const syncedScore = syncedBov
            ? syncedBov.canonicalMarket.cleanbiScore
            : canonicalMarket?.cleanbiScore ?? cleanbiScoreValue;
          const syncedGrade = syncedBov
            ? syncedBov.canonicalMarket.cleanbiGrade
            : canonicalMarket?.cleanbiGrade ?? gradeInfo.grade;
          const syncedConfidencePct = syncedBov
            ? syncedBov.explainableConfidence.scorePct
            : confidenceBreakdown.totalPct;
          const syncedConfidenceSub = syncedBov
            ? `${syncedBov.explainableConfidence.tierLabel} — ${syncedBov.explainableConfidence.plainEnglishSummary}`
            : confidenceBreakdown.tier;
          const exampleBanner = isExample ? ' [EXAMPLE STORE]' : '';

          return {
            theme: 'cleanbi',
            kicker: `CLEANBI™ Location Intelligence Report${exampleBanner}`,
            title: activeSiteAddress,
            subtitle: syncedBov
              ? `${syncedBov.underwritingModeLabel} · ${marketTier} market tier · ${gradeInfo.opportunity}`
              : `${marketTier} market tier · Location Intelligence Only (Store Financials Not Provided)`,
            filenameSlug: `cleanbi-analysis-${activeSiteAddress}`,
            heroScore: {
              value: `${syncedScore}/100`,
              caption: `Grade ${syncedGrade}`,
              sublabel: syncedBov
                ? `${syncedBov.canonicalMarket.multipleBandLabel} · ${
                    syncedBov.canonicalMarket.competitorsWithin1_5Miles !== null
                      ? `${syncedBov.canonicalMarket.competitorsWithin1_5Miles} rivals (1.5 mi)`
                      : 'Rivals unverified'
                  }`
                : gradeInfo.label,
              tone:
                syncedScore >= 80
                  ? 'positive'
                  : syncedScore >= 65
                    ? 'warning'
                    : 'danger',
            },
            verdict: {
              label: `CLEANBI™ Verdict — Grade ${syncedGrade} (${gradeInfo.opportunity})${exampleBanner}`,
              summary: syncedBov
                ? syncedBov.explainableConfidence.plainEnglishSummary
                : `${gradeInfo.description} Financial valuation is withheld until this store's real gross revenue, SDE, and rent/building inputs are entered.`,
              nextMove: syncedBov
                ? syncedBov.waterPhysicsAudit
                  ? 'Review canonical valuation and underwriting dossier before issuing LOI.'
                  : 'Water bills not provided — verification owed before firming offer price.'
                : 'Enter this store’s actual gross revenue, SDE (before or after rent), and monthly rent or building mode in the Valuation Calculator.',
              tone:
                syncedScore >= 80
                  ? 'positive'
                  : syncedScore >= 65
                    ? 'warning'
                    : 'danger',
            },
            kpis: [
              {
                label: 'CLEANBI Score',
                value: `${syncedScore} / 100`,
                subtext: `Grade ${syncedGrade} · ${marketTier}`,
                tone:
                  syncedScore >= 80
                    ? 'positive'
                    : syncedScore >= 65
                      ? 'warning'
                      : 'danger',
              },
              {
                label: 'Median Income',
                value:
                  syncedBov?.canonicalMarket.medianHouseholdIncome != null
                    ? formatCurrency(syncedBov.canonicalMarket.medianHouseholdIncome)
                    : medianIncome > 0
                      ? formatCurrency(medianIncome)
                      : 'Not provided',
                subtext: 'Catchment household band',
              },
              {
                label: syncedBov ? 'Canonical Valuation' : 'Store Valuation',
                value: syncedBov
                  ? formatCurrency(syncedBov.asIsTarget)
                  : 'Not provided',
                subtext: syncedBov
                  ? `${formatCurrency(syncedBov.asIsLow)} – ${formatCurrency(syncedBov.asIsHigh)} (${syncedBov.canonicalMarket.multipleBandLabel})`
                  : 'Enter store numbers in Valuation Calculator',
                tone: syncedBov ? 'positive' : 'warning',
              },
              {
                label: 'Confidence',
                value: `${syncedConfidencePct}%`,
                subtext: syncedConfidenceSub,
              },
            ],
            bars: scoreBreakdown.factors.map((factor) => {
              const span = Math.max(1, factor.maxPoints - factor.minPoints);
              const pct = ((factor.pointsEarned - factor.minPoints) / span) * 100;
              return {
                label: `${factor.label} (${factor.variableWeightPct}% wt)`,
                valueLabel: `${factor.pointsEarned >= 0 ? '+' : ''}${factor.pointsEarned} / ${factor.maxPoints} pts`,
                percent: Math.max(0, Math.min(100, pct)),
                note: `${factor.currentReading} · ${factor.activeTierCondition}`,
                tone:
                  pct >= 70 ? 'positive' : pct >= 40 ? 'warning' : 'danger',
              };
            }),
            sections: syncedBov
              ? [
                  {
                    type: 'table' as const,
                    title: '1. What We Used (Exact Entered Inputs & Live Sources)',
                    subtitle: `Mode: ${syncedBov.underwritingModeLabel} · Water Audit: ${syncedBov.waterAuditStatusLabel}`,
                    columns: ['Input / Signal', 'Value Used', 'Source', 'Date'],
                    rows: syncedBov.explainableConfidence.whatWeUsed.map((item) => [
                      item.label,
                      item.value,
                      item.source,
                      item.date,
                    ]),
                  },
                  {
                    type: 'table' as const,
                    title: '2. What Would Make This Stronger',
                    subtitle: syncedBov.explainableConfidence.plainEnglishSummary,
                    columns: ['Missing Optional Proof', 'Confidence Lift', 'Why It Matters'],
                    rows:
                      syncedBov.explainableConfidence.whatWouldMakeThisStronger.length > 0
                        ? syncedBov.explainableConfidence.whatWouldMakeThisStronger.map((item) => [
                            item.label,
                            `+${item.impactPct}%`,
                            item.plainEnglishWhy,
                          ])
                        : [['All optional proofs provided', '+0%', 'No missing optional verification items.']],
                  },
                ]
              : [
                  {
                    type: 'table' as const,
                    title: 'Financial Valuation Status — Not Provided',
                    subtitle:
                      'WashBizHub never invents store gross revenue, SDE, asking price, or water gallons from square footage alone.',
                    columns: ['Required Input', 'Current Status', 'Action Required'],
                    rows: [
                      ['Annual Gross Revenue', 'Not provided', 'Enter seller gross in Valuation Calculator'],
                      ['Seller SDE + Rent Basis', 'Not provided', 'Enter SDE and specify before-rent vs after-rent'],
                      ['Monthly Rent / Building Mode', 'Not provided', 'Enter lease rent or choose Clean Exit Building mode'],
                      ['Water / Sewer Bills', 'Not provided — verification owed', 'Optional (+12% confidence when entered)'],
                    ],
                  },
                ],
            footerNote: syncedBov
              ? `Synced to Canonical Engine (${syncedBov.canonicalMarket.dataTimestampIso.slice(0, 10)}) · Zero invented figures.`
              : 'Location intelligence report only — store financial valuation requires user-entered revenue, SDE, and lease/building inputs.',
          } satisfies AnalysisExportDocument;
        })()}
      />
    </div>
  );
}
