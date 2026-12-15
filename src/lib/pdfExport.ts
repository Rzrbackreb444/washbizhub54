/**
 * 1-Click Lender-Ready 3-Page Branded PDF Underwriting Packet Generator
 *
 * Pure TypeScript PDF 1.4 binary builder (zero external runtime dependencies):
 *  - Page 1: Executive Deal Summary & CLEANBI™ Scorecard
 *  - Page 2: Demographics, Utility Benchmarks & Competitor Table
 *  - Page 3: SBA 7(a) DSCR, Cash-Flow Guardrails & 45-Point Due-Diligence Checklist
 *
 * Every numeric field is normalized via finite guards so optional or missing
 * Census, EIA, Water-Bill, or Competitor inputs never produce `NaN` or `undefined`.
 */

import type { DealSimulatorProInput, DealSimulatorProOutput } from '../engines/deal-simulator-pro';
import type { BuyerSellerPricingResult, SyncedCleanbiLocation } from '../engines/active-deal-pricing';
import type {
  CensusDemographicsResult,
  ConfidenceScoreBreakdown,
  UtilityRatesResult,
  WaterBillAuditResult,
} from '../../shared/schemas/underwritingIntel';

export interface UnderwritingPdfAccessInput {
  isAdmin?: boolean;
  isProOrBroker?: boolean;
  hasPurchasedMemoOrBundle?: boolean;
  cleanbiCredits?: number;
  creditRunActive?: boolean;
}

/**
 * Determines whether the active user can generate & download the 3-page PDF packet directly.
 * Unlocks for: verified Admin, active Pro/Broker subscribers, purchased Acquisition Memo ($129)
 * or Buyer Bundle ($249), or active Credit Pack holders / paid Credit Pack runs.
 */
export function hasUnderwritingPdfAccess(input: UnderwritingPdfAccessInput): boolean {
  if (input.isAdmin) return true;
  if (input.isProOrBroker) return true;
  if (input.hasPurchasedMemoOrBundle) return true;
  if (input.creditRunActive) return true;
  if (typeof input.cleanbiCredits === 'number' && Number.isFinite(input.cleanbiCredits) && input.cleanbiCredits > 0) {
    return true;
  }
  return false;
}

export interface PdfCompetitorRow {
  name: string;
  address: string;
  distanceMiles: number;
  rating: number | null;
  reviewCount: number | null;
}

export interface UnderwritingPdfPayloadInput {
  propertyAddress?: string | null;
  generatedDateIso?: string;
  syncedLocation?: SyncedCleanbiLocation | null;
  simProInput?: Partial<DealSimulatorProInput> | null;
  simProOutput?: Partial<DealSimulatorProOutput> | null;
  pricing?: Partial<BuyerSellerPricingResult> | null;
  utilityRates?: UtilityRatesResult | null;
  censusDemographics?: CensusDemographicsResult | null;
  waterAudit?: WaterBillAuditResult | null;
  confidenceBreakdown?: Partial<ConfidenceScoreBreakdown> | null;
  competitors?: readonly PdfCompetitorRow[];
  workingCapitalReserve?: number | null;
}

export interface UnderwritingPdfScoreFactor {
  code: string;
  label: string;
  maxPoints: number;
  estimatedPoints: number;
  note: string;
}

export interface UnderwritingPdfPayload {
  generatedDateDisplay: string;
  fileSlug: string;
  brandingHeader: string;
  brandingFooter: string;
  disclaimer: string;
  // Page 1 — Executive Summary & CLEANBI
  propertyAddress: string;
  cleanbiGrade: string;
  cleanbiScore: number;
  cleanbiLabel: string;
  dataConfidencePercent: number;
  dataConfidenceSummary: string;
  valuationLow: number;
  valuationMid: number;
  valuationHigh: number;
  valuationMethodLabel: string;
  openingOffer: number;
  targetOffer: number;
  walkAwayOffer: number;
  scoreFactors: UnderwritingPdfScoreFactor[];
  executiveVerdict: string;
  // Page 2 — Demographics, Utilities & Competitors
  renterDensityPercent: number;
  medianHouseholdIncome: number;
  totalHouseholds: number | null;
  censusSourceLabel: string;
  eiaStateCode: string;
  eiaElectricRateCentsKwh: number | null;
  eiaGasRateDollarsMcf: number | null;
  eiaSourceLabel: string;
  waterAuditIncluded: boolean;
  waterBilledGallonsMonthly: number;
  waterEstWashTurnsMonthly: number;
  waterImpliedMonthlyRevenue: number;
  waterClaimedMonthlyRevenue: number;
  waterVariancePercent: number;
  /** null when no live competitor scan ran and no rival pins were captured (never shown as 0) */
  competitorsWithin1_5Miles: number | null;
  competitors: PdfCompetitorRow[];
  // Page 3 — SBA 7(a) DSCR, Cash-Flow & 45-Point Checklist
  askingPrice: number;
  annualGrossRevenue: number;
  annualSde: number;
  annualEbitda: number;
  activeValuationMode: 'sde' | 'ebitda';
  dscrRatio: number;
  dscrPassLabel: string;
  rentToRevenuePercent: number;
  rentGuardrailStatus: string;
  utilityToRevenuePercent: number;
  monthlyDebtService: number;
  year1NetCashFlow: number;
  cashOnCashPercent: number;
  downPayment: number;
  sbaGuaranteeFee: number;
  closingCosts: number;
  workingCapitalReserve: number;
  trueCashToClose: number;
  checklistGroups: Array<{ title: string; items: string[] }>;
}

export const BRANDING_HEADER =
  'WashBizHub.com | Underwriting & Funding | Prepared by Nick Kremers / WashBizHub Intelligence';

export const BRANDING_FOOTER =
  'WashBizHub.com · Underwriting & Funding · Prepared by Nick Kremers / WashBizHub Intelligence';

export const PDF_DISCLAIMER =
  'Informational-Only Underwriting Notice: Estimates rely on operator inputs, U.S. Census ACS, U.S. EIA tariffs, and public map data. Independently verify 24 mos IRS Form 4506-C tax returns, municipal water bills, and lease terms. Formal listing agreements, LOIs, and final offers routed through Grand Stage Exits require managing principal review and signature.';

/**
 * Institutional 45-point commercial laundromat acquisition due-diligence checklist
 * structured in 5 nine-point pillars (5 x 9 = 45 points).
 */
export const FORTY_FIVE_POINT_CHECKLIST: ReadonlyArray<{ title: string; items: string[] }> = [
  {
    title: '1. Revenue & Financial Verification (Pts 1-9)',
    items: [
      '1. Pull 24 mos IRS Form 4506-C tax transcripts',
      '2. Cross-check 24 mos business bank deposit totals',
      '3. Audit 12-24 mos metered municipal water bills',
      '4. Reconcile card/app processor batch reports',
      '5. Verify WDF/commercial accounts & retention',
      '6. Inspect POS cash drop logs vs coin collection',
      '7. Confirm true payroll, FICA & workers comp',
      '8. Recast non-recurring owner add-backs only',
      '9. Confirm vending, soap & ATM net income',
    ],
  },
  {
    title: '2. Lease & Landlord Control (Pts 10-18)',
    items: [
      '10. Verify >=10 yrs remaining term + options',
      '11. Confirm transferable assignment clause',
      '12. Calculate base rent + NNN/CAM/tax <=20% rev',
      '13. Review annual escalation caps (<=3% target)',
      '14. Audit demolition or relocation clauses',
      '15. Confirm exclusive-use laundromat covenant',
      '16. Inspect HVAC, roof & sewer line responsibility',
      '17. Verify personal guarantee burn-off terms',
      '18. Confirm signage & 24/7 operating hour rights',
    ],
  },
  {
    title: '3. Fleet & Mechanical Engineering (Pts 19-27)',
    items: [
      '19. Record brand, model & serial age per machine',
      '20. Inspect washer bearings, trunnions & drain valves',
      '21. Test every dryer igniter, sail switch & drum',
      '22. Verify 1.5-2.0 lb dryer per 1 lb washer ratio',
      '23. Audit tankless/boiler BTU output & age',
      '24. Inspect lint traps, roof vents & make-up air',
      '25. Check main electrical panel amps & breakers',
      '26. Inspect floor drains, grease/lint interceptors',
      '27. Price 5-year retool CapEx before LOI',
    ],
  },
  {
    title: '4. Market, Access & Competition (Pts 28-36)',
    items: [
      '28. Verify 1-1.5 mi Census renter density share',
      '29. Confirm median household income vs vend tier',
      '30. Secret-shop all rivals within 3-mile radius',
      '31. Compare rival 40-80 lb washer vend prices',
      '32. Audit peak Sat/Sun parking (>=1 per 350 sf)',
      '33. Conduct Fri/Sat evening lighting & safety check',
      '34. Verify street sightline & ingress/egress flow',
      '35. Check municipal permits for planned new mats',
      '36. Review Google reviews for rival pain points',
    ],
  },
  {
    title: '5. SBA Financing, Legal & Closing (Pts 37-45)',
    items: [
      '37. Confirm >=1.25x SBA 7(a) DSCR on tax returns',
      '38. Budget True Cash to Close + $20k reserve',
      '39. Run UCC-1 & equipment lien searches',
      '40. Obtain tax clearance & bulk-sales affidavit',
      '41. Bind commercial GL, property & bailee policy',
      '42. Execute 5-yr / 5-mi seller non-compete',
      '43. Include 2-week post-close transition training',
      '44. Transfer utility accounts & merchant gateways',
      '45. Complete final coin-box & machine walkthrough',
    ],
  },
];

function safeNum(value: number | null | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function safeStr(value: string | null | undefined, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function toGradeFromScore(score: number): { grade: string; label: string } {
  if (score >= 85) return { grade: 'A', label: 'Excellent — Institutional Target' };
  if (score >= 70) return { grade: 'B', label: 'Good — Strong Cash-Flow Corridor' };
  if (score >= 55) return { grade: 'C', label: 'Workable — Price Must Reflect Risk' };
  return { grade: 'Pass', label: 'Below Threshold — Walk Away / Heavy Haircut' };
}

function fmtUsd(amount: number): string {
  const safe = Math.round(safeNum(amount, 0));
  const sign = safe < 0 ? '-' : '';
  return `${sign}$${Math.abs(safe).toLocaleString('en-US')}`;
}

function fmtPct(value: number, decimals = 1): string {
  return `${safeNum(value, 0).toFixed(decimals)}%`;
}

/**
 * Builds a complete, NaN-free, undefined-free payload for the 3-page branded PDF packet.
 */
export function buildUnderwritingPdfPayload(
  input: UnderwritingPdfPayloadInput
): UnderwritingPdfPayload {
  const nowDate = input.generatedDateIso ? new Date(input.generatedDateIso) : new Date();
  const validDate = Number.isNaN(nowDate.getTime()) ? new Date() : nowDate;
  const generatedDateDisplay = validDate.toISOString().slice(0, 10);

  const propertyAddress = safeStr(
    input.propertyAddress ||
      input.syncedLocation?.address ||
      input.simProInput?.propertyLabel,
    'Subject Laundromat Property (Address Pending)'
  );

  const fileSlug =
    propertyAddress
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'washbizhub-deal';

  const cleanbiScore = Math.max(
    0,
    Math.min(100, Math.round(safeNum(input.syncedLocation?.score, 78)))
  );
  const derivedGrade = toGradeFromScore(cleanbiScore);
  const cleanbiGrade = safeStr(input.syncedLocation?.grade, derivedGrade.grade);
  const cleanbiLabel = derivedGrade.label;

  const dataConfidencePercent = Math.max(
    0,
    Math.min(100, Math.round(safeNum(input.confidenceBreakdown?.totalPct, 62)))
  );
  const dataConfidenceSummary = safeStr(
    input.confidenceBreakdown?.tier,
    dataConfidencePercent >= 80
      ? 'High Confidence (Verified Intel)'
      : dataConfidencePercent >= 55
        ? 'Moderate Confidence (Verify Tax & Water Bills)'
        : 'Preliminary Model (Add Live Intel & Water Audit)'
  );

  const monthlyGross = Math.max(
    0,
    safeNum(
      input.simProOutput?.monthlyGross,
      safeNum(input.simProInput?.monthlyGrossRevenue, 22_000)
    )
  );
  const annualGrossRevenue = Math.round(monthlyGross * 12);

  const askingPrice = Math.max(
    0,
    Math.round(safeNum(input.simProInput?.askingPrice, 385_000))
  );

  const annualSde = Math.max(
    0,
    Math.round(
      safeNum(
        input.pricing?.verifiedAnnualSde,
        safeNum(input.simProOutput?.annualSde, annualGrossRevenue * 0.34)
      )
    )
  );
  const annualEbitda = Math.max(
    0,
    Math.round(
      safeNum(
        input.pricing?.verifiedAnnualEbitda,
        safeNum(input.simProOutput?.annualEbitda, Math.max(0, annualSde - 65_000))
      )
    )
  );

  const activeValuationMode: 'sde' | 'ebitda' =
    input.pricing?.activeValuationMode === 'ebitda' || askingPrice >= 1_000_000
      ? 'ebitda'
      : 'sde';

  const adjustedMultiple = Math.max(
    1.5,
    safeNum(input.pricing?.adjustedMultiple, cleanbiScore >= 85 ? 4.2 : cleanbiScore >= 70 ? 3.8 : 3.2)
  );

  const computedMid = Math.round(
    safeNum(
      input.pricing?.recommendedAskingPrice,
      annualSde > 0 ? annualSde * adjustedMultiple : askingPrice
    )
  );
  const valuationMid = Math.max(25_000, computedMid);
  const pdfLowCandidates = [
    input.pricing?.defensibleMarketRangeLow,
    input.pricing?.targetNegotiationPrice,
  ].filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
  const valuationLow = Math.max(
    15_000,
    Math.round(
      pdfLowCandidates.length > 0
        ? Math.min(...pdfLowCandidates, valuationMid * 0.93)
        : valuationMid * 0.86
    )
  );
  const valuationHigh = Math.max(
    valuationMid,
    Math.round(safeNum(input.pricing?.defensibleMarketRangeHigh, valuationMid * 1.14))
  );
  const valuationMethodLabel =
    activeValuationMode === 'ebitda'
      ? `EBITDA Multiple (${safeNum(input.pricing?.adjustedEbitdaMultiple, adjustedMultiple).toFixed(2)}x)`
      : `SDE Multiple (${adjustedMultiple.toFixed(2)}x)`;

  const maxSbaOffer = Math.round(
    safeNum(input.pricing?.maxSbaBankableOffer, valuationMid * 0.95)
  );

  const openingOffer = Math.max(15_000, Math.round(Math.min(valuationLow, maxSbaOffer * 0.92)));
  const targetOffer = Math.max(openingOffer, Math.round(Math.min(valuationMid, maxSbaOffer)));
  const walkAwayOffer = Math.max(targetOffer, Math.round(Math.min(valuationHigh, maxSbaOffer * 1.05)));

  const renterDensityPercent = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        safeNum(
          input.censusDemographics?.renterOccupiedPct,
          safeNum(input.syncedLocation?.renterDensityPercent, 48)
        )
      )
    )
  );
  const medianHouseholdIncome = Math.max(
    0,
    Math.round(
      safeNum(
        input.censusDemographics?.medianHouseholdIncome,
        safeNum(input.syncedLocation?.medianHouseholdIncome, 62_000)
      )
    )
  );
  const totalHouseholds =
    typeof input.censusDemographics?.totalHousingUnits === 'number' &&
    Number.isFinite(input.censusDemographics.totalHousingUnits)
      ? Math.round(input.censusDemographics.totalHousingUnits)
      : null;

  const censusSourceLabel = input.censusDemographics
    ? `U.S. Census ACS ${safeStr(input.censusDemographics.vintage, '5-Yr')} (Tract ${safeStr(input.censusDemographics.tractFips, 'ACS')})`
    : 'Baseline Corridor Estimate (Run Live Intel for Census Tract)';

  const eiaStateCode = safeStr(input.utilityRates?.state, 'US');
  const eiaElectricRateCentsKwh =
    typeof input.utilityRates?.electricCentsPerKwh === 'number' &&
    Number.isFinite(input.utilityRates.electricCentsPerKwh)
      ? Number(input.utilityRates.electricCentsPerKwh.toFixed(2))
      : null;
  const eiaGasRateDollarsMcf =
    typeof input.utilityRates?.gasDollarsPerMcf === 'number' &&
    Number.isFinite(input.utilityRates.gasDollarsPerMcf)
      ? Number(input.utilityRates.gasDollarsPerMcf.toFixed(2))
      : null;
  const eiaSourceLabel = input.utilityRates
    ? `U.S. EIA Commercial Tariff (${eiaStateCode} · ${safeStr(input.utilityRates.period, 'Latest')})`
    : 'National Commercial Utility Baseline';

  const syncedRivalCount = input.syncedLocation?.competitorsWithin1_5Miles;
  const competitorsWithin1_5Miles: number | null =
    typeof syncedRivalCount === 'number' && Number.isFinite(syncedRivalCount)
      ? Math.max(0, Math.round(syncedRivalCount))
      : input.competitors && input.competitors.length > 0
        ? input.competitors.length
        : null;

  // 7-Factor CLEANBI 100-Point Allocation
  const scoreRatio = cleanbiScore / 100;
  const scoreFactors: UnderwritingPdfScoreFactor[] = [
    {
      code: 'C',
      label: 'Community & Renter Base',
      maxPoints: 20,
      estimatedPoints: Math.min(20, Math.round(20 * Math.min(1, renterDensityPercent / 58))),
      note: `${renterDensityPercent}% renters · ${fmtUsd(medianHouseholdIncome)} median HHI`,
    },
    {
      code: 'B',
      label: 'Building & Street Visibility',
      maxPoints: 18,
      estimatedPoints: Math.round(18 * scoreRatio),
      note: 'Verify drive-by signage & exterior lighting',
    },
    {
      code: 'E',
      label: 'Equipment Mix & Age',
      maxPoints: 15,
      estimatedPoints: Math.round(15 * scoreRatio),
      note: 'Audit 200G high-spin ratio & 5-yr retool CapEx',
    },
    {
      code: 'N',
      label: 'Numbers & SBA Coverage',
      maxPoints: 15,
      estimatedPoints: Math.round(15 * scoreRatio),
      note: `${fmtUsd(annualSde)} est. annual SDE`,
    },
    {
      code: 'L',
      label: 'Lease Control (10+ Yrs)',
      maxPoints: 12,
      estimatedPoints: Math.round(12 * scoreRatio),
      note: 'Confirm transferable renewal options <=20% rent',
    },
    {
      code: 'A',
      label: 'Access & Front-Door Parking',
      maxPoints: 12,
      estimatedPoints: Math.round(12 * scoreRatio),
      note: 'Target >=1 parking space per 350 sq ft',
    },
    {
      code: 'I',
      label: 'Improving Corridor & Rivals',
      maxPoints: 8,
      // Unscanned competition gets the middle score, never the "few rivals" score
      estimatedPoints:
        competitorsWithin1_5Miles === null
          ? 5
          : Math.max(
              2,
              Math.min(8, competitorsWithin1_5Miles <= 2 ? 7 : competitorsWithin1_5Miles <= 4 ? 5 : 3)
            ),
      note:
        competitorsWithin1_5Miles === null
          ? 'Rivals not scanned yet; run the live CLEANBI competitor map'
          : `${competitorsWithin1_5Miles} rivals within 1.5 miles`,
    },
  ];

  // Water-Bill Revenue Audit math
  const waterBilledGallonsMonthly = Math.max(
    0,
    Math.round(safeNum(input.waterAudit?.monthlyGallons, 0))
  );
  const waterAuditIncluded = Boolean(input.waterAudit && waterBilledGallonsMonthly > 0);
  const waterEstWashTurnsMonthly = waterAuditIncluded
    ? Math.max(0, Math.round(safeNum(input.waterAudit?.impliedMonthlyTurns, 0)))
    : 0;
  const waterImpliedMonthlyRevenue = waterAuditIncluded
    ? Math.max(0, Math.round(safeNum(input.waterAudit?.impliedMonthlyRevenue, 0)))
    : 0;
  const waterClaimedMonthlyRevenue = Math.round(
    safeNum(input.waterAudit?.statedMonthlyRevenue, monthlyGross)
  );
  const waterVariancePercent = waterAuditIncluded
    ? Number(
        safeNum(
          input.waterAudit?.variancePct,
          waterClaimedMonthlyRevenue > 0
            ? ((waterImpliedMonthlyRevenue - waterClaimedMonthlyRevenue) /
                waterClaimedMonthlyRevenue) *
                100
            : 0
        ).toFixed(1)
      )
    : 0;

  // SBA 7(a) & Cash-Flow Guardrails
  const dscrRatio = Number(
    safeNum(
      input.pricing?.effectiveDscr,
      safeNum(input.simProOutput?.activeDscr, 1.32)
    ).toFixed(2)
  );
  const dscrPassLabel =
    dscrRatio >= 1.25
      ? 'PASS (Meets 1.25x SBA 7(a) Minimum)'
      : dscrRatio >= 1.15
        ? 'WATCH (1.15x-1.24x — Negotiate Price or Seller Carry)'
        : 'FAIL (<1.15x — Below SBA Bankable Floor)';

  const monthlyRent = Math.max(0, safeNum(input.simProInput?.monthlyRent, monthlyGross * 0.16));
  const rentToRevenuePercent =
    monthlyGross > 0
      ? Number(((monthlyRent / monthlyGross) * 100).toFixed(1))
      : 0;
  const rentGuardrailStatus =
    rentToRevenuePercent <= 20
      ? 'HEALTHY (<=20% Target)'
      : rentToRevenuePercent <= 25
        ? 'TIGHT (20.1%-25% Watch)'
        : 'DANGER (>25% Compression)';

  const combinedInputUtilities =
    typeof input.simProInput?.monthlyWaterSewerBill === 'number' ||
    typeof input.simProInput?.monthlyGasElectricBill === 'number'
      ? safeNum(input.simProInput?.monthlyWaterSewerBill, 0) +
        safeNum(input.simProInput?.monthlyGasElectricBill, 0)
      : null;
  const monthlyUtilities = Math.max(
    0,
    safeNum(combinedInputUtilities, monthlyGross * 0.205)
  );
  const utilityToRevenuePercent =
    monthlyGross > 0
      ? Number(((monthlyUtilities / monthlyGross) * 100).toFixed(1))
      : 0;

  const fallbackAnnualDebt =
    input.simProOutput?.scenarios?.asIs?.annualDebtService ??
    input.simProOutput?.capitalStack?.totalYear1AnnualDebtService;
  const monthlyDebtService = Math.max(
    0,
    Math.round(
      safeNum(
        input.pricing?.effectiveMonthlyDebtService,
        typeof fallbackAnnualDebt === 'number' && Number.isFinite(fallbackAnnualDebt)
          ? fallbackAnnualDebt / 12
          : 4_250
      )
    )
  );
  const year1NetCashFlow = Math.round(
    safeNum(
      input.pricing?.effectiveYear1NetCashFlow,
      safeNum(input.simProOutput?.activeYear1NetCashFlow, annualSde - monthlyDebtService * 12)
    )
  );
  const cashOnCashPercent = Number(
    safeNum(
      input.pricing?.effectiveCashOnCashPercent,
      safeNum(input.simProOutput?.activeCashOnCashPercent, 24.5)
    ).toFixed(1)
  );

  const downPaymentPct = Math.max(
    5,
    Math.min(100, safeNum(input.simProInput?.downPaymentPercent, 15))
  );
  const downPayment = Math.round(askingPrice * (downPaymentPct / 100));
  const financedAmount = Math.max(0, askingPrice - downPayment);
  const sbaGuaranteeFee = Math.round(financedAmount * 0.75 * 0.03);
  const closingCosts = Math.max(8_000, Math.round(askingPrice * 0.02));
  const workingCapitalReserve = Math.max(
    0,
    Math.round(safeNum(input.workingCapitalReserve, 20_000))
  );
  const trueCashToClose = downPayment + sbaGuaranteeFee + closingCosts + workingCapitalReserve;

  const executiveVerdict =
    dscrRatio >= 1.25 && cleanbiScore >= 70
      ? `Bankable Target: Grade ${cleanbiGrade} (${cleanbiScore}/100) with ${dscrRatio.toFixed(2)}x DSCR. Open at ${fmtUsd(openingOffer)} and cap walk-away at ${fmtUsd(walkAwayOffer)} pending 4506-C and water-bill verification.`
      : `Discipline Required: Grade ${cleanbiGrade} (${cleanbiScore}/100) with ${dscrRatio.toFixed(2)}x DSCR. Re-price toward ${fmtUsd(targetOffer)} or add seller carryback before issuing a binding LOI.`;

  const competitors: PdfCompetitorRow[] = (input.competitors ?? [])
    .slice(0, 6)
    .map((c) => ({
      name: safeStr(c.name, 'Nearby Laundromat').slice(0, 42),
      address: safeStr(c.address, 'Address unavailable').slice(0, 48),
      distanceMiles: Number(Math.max(0, safeNum(c.distanceMiles, 0)).toFixed(2)),
      rating:
        typeof c.rating === 'number' && Number.isFinite(c.rating)
          ? Number(c.rating.toFixed(1))
          : null,
      reviewCount:
        typeof c.reviewCount === 'number' && Number.isFinite(c.reviewCount)
          ? Math.max(0, Math.round(c.reviewCount))
          : null,
    }));

  return {
    generatedDateDisplay,
    fileSlug,
    brandingHeader: BRANDING_HEADER,
    brandingFooter: BRANDING_FOOTER,
    disclaimer: PDF_DISCLAIMER,
    propertyAddress,
    cleanbiGrade,
    cleanbiScore,
    cleanbiLabel,
    dataConfidencePercent,
    dataConfidenceSummary,
    valuationLow,
    valuationMid,
    valuationHigh,
    valuationMethodLabel,
    openingOffer,
    targetOffer,
    walkAwayOffer,
    scoreFactors,
    executiveVerdict,
    renterDensityPercent,
    medianHouseholdIncome,
    totalHouseholds,
    censusSourceLabel,
    eiaStateCode,
    eiaElectricRateCentsKwh,
    eiaGasRateDollarsMcf,
    eiaSourceLabel,
    waterAuditIncluded,
    waterBilledGallonsMonthly,
    waterEstWashTurnsMonthly,
    waterImpliedMonthlyRevenue,
    waterClaimedMonthlyRevenue,
    waterVariancePercent,
    competitorsWithin1_5Miles,
    competitors,
    askingPrice,
    annualGrossRevenue,
    annualSde,
    annualEbitda,
    activeValuationMode,
    dscrRatio,
    dscrPassLabel,
    rentToRevenuePercent,
    rentGuardrailStatus,
    utilityToRevenuePercent,
    monthlyDebtService,
    year1NetCashFlow,
    cashOnCashPercent,
    downPayment,
    sbaGuaranteeFee,
    closingCosts,
    workingCapitalReserve,
    trueCashToClose,
    checklistGroups: FORTY_FIVE_POINT_CHECKLIST.map((g) => ({
      title: g.title,
      items: [...g.items],
    })),
  };
}

// ============================================================================
// Pure TypeScript PDF 1.4 Binary Writer (Letter 612 x 792 pt, 3 Branded Pages)
// ============================================================================

type PdfFontKey = 'F1' | 'F2' | 'F3'; // F1 = Helvetica, F2 = Helvetica-Bold, F3 = Courier

function sanitizePdfAscii(text: string): string {
  // Replace common Unicode punctuation with clean WinAnsi / ASCII equivalents
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u00B7/g, '|')
    .replace(/\u2122/g, '(TM)')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function escapePdfString(text: string): string {
  return sanitizePdfAscii(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizePdfAscii(text).replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word.slice(0, maxChars);
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word.slice(0, maxChars);
    }
  }
  if (current) lines.push(current);
  return lines;
}

class PdfPageCanvas {
  private ops: string[] = [];

  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    fillRgb?: [number, number, number],
    strokeRgb?: [number, number, number],
    lineWidth = 0.75
  ) {
    this.ops.push('q');
    if (fillRgb) {
      this.ops.push(`${fillRgb[0].toFixed(3)} ${fillRgb[1].toFixed(3)} ${fillRgb[2].toFixed(3)} rg`);
    }
    if (strokeRgb) {
      this.ops.push(`${lineWidth.toFixed(2)} w`);
      this.ops.push(
        `${strokeRgb[0].toFixed(3)} ${strokeRgb[1].toFixed(3)} ${strokeRgb[2].toFixed(3)} RG`
      );
    }
    this.ops.push(`${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re`);
    if (fillRgb && strokeRgb) this.ops.push('B');
    else if (fillRgb) this.ops.push('f');
    else if (strokeRgb) this.ops.push('S');
    this.ops.push('Q');
  }

  line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    rgb: [number, number, number],
    width = 0.75
  ) {
    this.ops.push(
      `q ${width.toFixed(2)} w ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S Q`
    );
  }

  text(
    x: number,
    y: number,
    content: string,
    opts?: {
      font?: PdfFontKey;
      size?: number;
      rgb?: [number, number, number];
    }
  ) {
    const font = opts?.font ?? 'F1';
    const size = opts?.size ?? 9.5;
    const rgb = opts?.rgb ?? [0.08, 0.12, 0.2];
    this.ops.push(
      `BT /${font} ${size.toFixed(1)} Tf ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${escapePdfString(content)}) Tj ET`
    );
  }

  toStream(): string {
    return this.ops.join('\n');
  }
}

// WashBizHub Brand Palette (normalized 0..1 RGB)
const NAVY: [number, number, number] = [10 / 255, 22 / 255, 40 / 255];
const NAVY_MID: [number, number, number] = [27 / 255, 54 / 255, 93 / 255];
const COPPER: [number, number, number] = [200 / 255, 166 / 255, 97 / 255];
const TEAL: [number, number, number] = [43 / 255, 181 / 255, 178 / 255];
const EMERALD: [number, number, number] = [16 / 255, 128 / 255, 86 / 255];
const SLATE_DARK: [number, number, number] = [30 / 255, 41 / 255, 59 / 255];
const SLATE_MUTED: [number, number, number] = [100 / 255, 116 / 255, 139 / 255];
const BORDER_LIGHT: [number, number, number] = [203 / 255, 213 / 255, 225 / 255];
const BG_SOFT: [number, number, number] = [244 / 255, 247 / 255, 250 / 255];
const WHITE: [number, number, number] = [1, 1, 1];

function drawPageChrome(
  page: PdfPageCanvas,
  payload: UnderwritingPdfPayload,
  pageNumber: number,
  pageTitle: string
) {
  // Top dark navy header bar
  page.rect(0, 728, 612, 64, NAVY);
  page.rect(0, 725, 612, 3, COPPER);
  page.text(36, 766, 'WASHBIZHUB.COM  |  LENDER-READY UNDERWRITING PACKET', {
    font: 'F2',
    size: 11,
    rgb: COPPER,
  });
  page.text(36, 748, pageTitle, { font: 'F2', size: 13.5, rgb: WHITE });
  page.text(36, 735, `Subject: ${payload.propertyAddress.slice(0, 74)}`, {
    font: 'F1',
    size: 8.5,
    rgb: [0.82, 0.87, 0.94],
  });
  page.text(490, 766, `Date: ${payload.generatedDateDisplay}`, {
    font: 'F3',
    size: 8.5,
    rgb: [0.82, 0.87, 0.94],
  });
  page.text(510, 748, `Page ${pageNumber} of 3`, {
    font: 'F2',
    size: 9.5,
    rgb: TEAL,
  });

  // Bottom branding & disclaimer footer
  page.line(36, 62, 576, 62, BORDER_LIGHT, 0.8);
  page.text(36, 50, payload.brandingFooter, {
    font: 'F2',
    size: 7.5,
    rgb: NAVY_MID,
  });
  const disclaimerLines = wrapText(payload.disclaimer, 108).slice(0, 4);
  disclaimerLines.forEach((line, idx) => {
    page.text(36, 40 - idx * 7.8, line, {
      font: 'F1',
      size: 6.5,
      rgb: SLATE_MUTED,
    });
  });
}

function buildPage1(payload: UnderwritingPdfPayload): string {
  const p = new PdfPageCanvas();
  drawPageChrome(p, payload, 1, 'Page 1: Executive Deal Summary & CLEANBI(TM) Scorecard');

  // Top Scorecard Strip (3 Cards)
  // Card 1: CLEANBI Grade
  p.rect(36, 628, 174, 82, NAVY, COPPER, 1.2);
  p.text(48, 694, 'CLEANBI(TM) LOCATION GRADE', { font: 'F2', size: 8, rgb: COPPER });
  p.text(48, 660, `${payload.cleanbiGrade}   ${payload.cleanbiScore}/100`, {
    font: 'F2',
    size: 22,
    rgb: WHITE,
  });
  p.text(48, 640, payload.cleanbiLabel.slice(0, 34), {
    font: 'F1',
    size: 7.8,
    rgb: [0.8, 0.9, 0.9],
  });

  // Card 2: Implied Mid Valuation
  p.rect(219, 628, 174, 82, BG_SOFT, BORDER_LIGHT);
  p.text(231, 694, 'IMPLIED FAIR MARKET VALUE', { font: 'F2', size: 8, rgb: SLATE_MUTED });
  p.text(231, 662, fmtUsd(payload.valuationMid), { font: 'F2', size: 19, rgb: NAVY });
  p.text(
    231,
    646,
    `Low ${fmtUsd(payload.valuationLow)} | High ${fmtUsd(payload.valuationHigh)}`,
    { font: 'F3', size: 7.5, rgb: SLATE_DARK }
  );
  p.text(231, 635, payload.valuationMethodLabel.slice(0, 34), {
    font: 'F1',
    size: 7.5,
    rgb: SLATE_MUTED,
  });

  // Card 3: Data Confidence
  p.rect(402, 628, 174, 82, BG_SOFT, BORDER_LIGHT);
  p.text(414, 694, 'DATA CONFIDENCE SCORE', { font: 'F2', size: 8, rgb: SLATE_MUTED });
  p.text(414, 662, `${payload.dataConfidencePercent}%`, {
    font: 'F2',
    size: 20,
    rgb: payload.dataConfidencePercent >= 75 ? EMERALD : NAVY_MID,
  });
  p.text(414, 643, payload.dataConfidenceSummary.slice(0, 34), {
    font: 'F1',
    size: 7.5,
    rgb: SLATE_DARK,
  });

  // Executive Verdict Box
  p.rect(36, 566, 540, 50, [0.98, 0.96, 0.91], COPPER, 0.9);
  p.text(48, 602, 'EXECUTIVE UNDERWRITING VERDICT', { font: 'F2', size: 8.5, rgb: NAVY });
  wrapText(payload.executiveVerdict, 95)
    .slice(0, 2)
    .forEach((line, idx) => {
      p.text(48, 588 - idx * 12, line, { font: 'F1', size: 9, rgb: SLATE_DARK });
    });

  // Buyer Negotiation Offer Ladder (Opening / Target / Walk-Away)
  p.text(36, 544, 'RECOMMENDED BUYER OFFER LADDER & VALUATION BANDS', {
    font: 'F2',
    size: 10,
    rgb: NAVY,
  });
  p.line(36, 539, 576, 539, COPPER, 1);

  const ladder = [
    {
      title: 'OPENING OFFER (ANCHOR)',
      amount: fmtUsd(payload.openingOffer),
      sub: 'Pricing discipline / retool buffer',
      bg: [0.92, 0.98, 0.95] as [number, number, number],
      accent: EMERALD,
    },
    {
      title: 'TARGET OFFER (SBA 1.25x)',
      amount: fmtUsd(payload.targetOffer),
      sub: 'Bankable debt-coverage sweet spot',
      bg: BG_SOFT,
      accent: NAVY_MID,
    },
    {
      title: 'WALK-AWAY CEILING',
      amount: fmtUsd(payload.walkAwayOffer),
      sub: 'Do not exceed without verified upside',
      bg: [0.99, 0.95, 0.94] as [number, number, number],
      accent: [0.68, 0.22, 0.18] as [number, number, number],
    },
  ];

  ladder.forEach((card, i) => {
    const x = 36 + i * 184;
    p.rect(x, 466, 172, 64, card.bg, BORDER_LIGHT);
    p.text(x + 12, 514, card.title, { font: 'F2', size: 7.5, rgb: card.accent });
    p.text(x + 12, 492, card.amount, { font: 'F2', size: 16, rgb: NAVY });
    p.text(x + 12, 476, card.sub, { font: 'F1', size: 7.5, rgb: SLATE_MUTED });
  });
  p.text(
    36,
    454,
    'Compliance: Formal listing agreements, LOIs, and final offers routed through Grand Stage Exits require managing principal review and signature.',
    { font: 'F1', size: 7.0, rgb: SLATE_MUTED }
  );

  // 7-Factor 100-Point CLEANBI Scorecard Breakdown Table
  p.text(36, 440, '7-FACTOR CLEANBI(TM) 100-POINT SCORECARD BREAKDOWN', {
    font: 'F2',
    size: 10,
    rgb: NAVY,
  });
  p.line(36, 435, 576, 435, COPPER, 1);

  // Table header
  p.rect(36, 412, 540, 20, NAVY);
  p.text(44, 419, 'Code', { font: 'F2', size: 8, rgb: WHITE });
  p.text(80, 419, 'Underwriting Factor', { font: 'F2', size: 8, rgb: WHITE });
  p.text(252, 419, 'Score', { font: 'F2', size: 8, rgb: WHITE });
  p.text(318, 419, 'Field Audit Guidance', { font: 'F2', size: 8, rgb: WHITE });

  payload.scoreFactors.forEach((factor, idx) => {
    const rowY = 384 - idx * 28;
    p.rect(36, rowY, 540, 26, idx % 2 === 0 ? WHITE : BG_SOFT, BORDER_LIGHT, 0.4);
    p.text(48, rowY + 9, factor.code, { font: 'F2', size: 9, rgb: NAVY_MID });
    p.text(80, rowY + 9, factor.label, { font: 'F2', size: 8.5, rgb: SLATE_DARK });
    p.text(252, rowY + 9, `${factor.estimatedPoints} / ${factor.maxPoints}`, {
      font: 'F3',
      size: 8.5,
      rgb: NAVY,
    });
    p.text(318, rowY + 9, factor.note.slice(0, 48), {
      font: 'F1',
      size: 8,
      rgb: SLATE_MUTED,
    });
  });

  // Bottom Key Snapshot Bar on Page 1
  p.rect(36, 98, 540, 72, BG_SOFT, BORDER_LIGHT);
  p.text(48, 154, 'DEAL FINANCIAL SNAPSHOT', { font: 'F2', size: 8.5, rgb: NAVY });
  const snapPairs = [
    ['Asking Price:', fmtUsd(payload.askingPrice)],
    ['Est. Annual Gross:', fmtUsd(payload.annualGrossRevenue)],
    ['Est. Annual SDE:', fmtUsd(payload.annualSde)],
    ['SBA 7(a) DSCR:', `${payload.dscrRatio.toFixed(2)}x`],
    ['Rent-to-Revenue:', fmtPct(payload.rentToRevenuePercent)],
    ['True Cash to Close:', fmtUsd(payload.trueCashToClose)],
  ];
  snapPairs.forEach(([label, val], idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 48 + col * 176;
    const y = 134 - row * 22;
    p.text(x, y, label, { font: 'F1', size: 8, rgb: SLATE_MUTED });
    p.text(x + 86, y, val, { font: 'F3', size: 8.5, rgb: NAVY });
  });

  return p.toStream();
}

function buildPage2(payload: UnderwritingPdfPayload): string {
  const p = new PdfPageCanvas();
  drawPageChrome(p, payload, 2, 'Page 2: Demographics, Utility Benchmarks & Competitor Table');

  // Section 1: U.S. Census Tract Demographics
  p.text(36, 700, '1. U.S. CENSUS TRACT DEMOGRAPHICS (1.5-MILE TRADE CORRIDOR)', {
    font: 'F2',
    size: 10,
    rgb: NAVY,
  });
  p.line(36, 695, 576, 695, COPPER, 1);

  const demoCards = [
    {
      label: 'RENTER DENSITY',
      value: `${payload.renterDensityPercent}%`,
      note: payload.renterDensityPercent >= 45 ? 'Strong core self-serve demand' : 'Consider WDF / Pickup upside',
    },
    {
      label: 'MEDIAN HOUSEHOLD INCOME',
      value: fmtUsd(payload.medianHouseholdIncome),
      note: payload.medianHouseholdIncome <= 70_000 ? 'Classic self-serve sweet spot' : 'Premium vend & WDF corridor',
    },
    {
      label: 'HOUSEHOLDS / RIVAL COUNT',
      value: `${payload.totalHouseholds ? payload.totalHouseholds.toLocaleString('en-US') : 'Tract'} / ${
        payload.competitorsWithin1_5Miles === null ? 'Rivals not scanned' : `${payload.competitorsWithin1_5Miles} Rivals`
      }`,
      note: 'Self-serve rivals inside 1.5 miles',
    },
  ];
  demoCards.forEach((c, i) => {
    const x = 36 + i * 184;
    p.rect(x, 622, 172, 64, BG_SOFT, BORDER_LIGHT);
    p.text(x + 10, 670, c.label, { font: 'F2', size: 7.5, rgb: SLATE_MUTED });
    p.text(x + 10, 648, c.value, { font: 'F2', size: 13.5, rgb: NAVY });
    p.text(x + 10, 632, c.note.slice(0, 32), { font: 'F1', size: 7.3, rgb: SLATE_MUTED });
  });
  p.text(36, 608, `Source: ${payload.censusSourceLabel}`, {
    font: 'F1',
    size: 7.5,
    rgb: SLATE_MUTED,
  });

  // Section 2: U.S. EIA Commercial Utility Benchmarks
  p.text(36, 582, '2. U.S. EIA COMMERCIAL ELECTRICITY & NATURAL GAS BENCHMARKS', {
    font: 'F2',
    size: 10,
    rgb: NAVY,
  });
  p.line(36, 577, 576, 577, COPPER, 1);

  const elecText =
    payload.eiaElectricRateCentsKwh !== null
      ? `$${(payload.eiaElectricRateCentsKwh / 100).toFixed(3)} / kWh (${payload.eiaElectricRateCentsKwh.toFixed(2)} c/kWh)`
      : 'National Avg (~$0.128 / kWh)';
  const gasText =
    payload.eiaGasRateDollarsMcf !== null
      ? `$${payload.eiaGasRateDollarsMcf.toFixed(2)} / Mcf`
      : 'National Avg (~$10.20 / Mcf)';

  p.rect(36, 514, 264, 54, BG_SOFT, BORDER_LIGHT);
  p.text(48, 552, `COMMERCIAL ELECTRIC (${payload.eiaStateCode})`, {
    font: 'F2',
    size: 7.5,
    rgb: SLATE_MUTED,
  });
  p.text(48, 532, elecText, { font: 'F3', size: 11, rgb: NAVY });
  p.text(48, 520, 'Verify 3-phase demand charges on trailing utility bills', {
    font: 'F1',
    size: 7.2,
    rgb: SLATE_MUTED,
  });

  p.rect(312, 514, 264, 54, BG_SOFT, BORDER_LIGHT);
  p.text(324, 552, `COMMERCIAL NATURAL GAS (${payload.eiaStateCode})`, {
    font: 'F2',
    size: 7.5,
    rgb: SLATE_MUTED,
  });
  p.text(324, 532, gasText, { font: 'F3', size: 11, rgb: NAVY });
  p.text(324, 520, 'Drives dryer & 199k BTU tankless water heater cost', {
    font: 'F1',
    size: 7.2,
    rgb: SLATE_MUTED,
  });
  p.text(36, 500, `Source: ${payload.eiaSourceLabel}`, {
    font: 'F1',
    size: 7.5,
    rgb: SLATE_MUTED,
  });

  // Section 3: Water-Bill P&L Revenue Audit Math
  p.text(36, 474, '3. WATER-BILL REVENUE AUDIT MATH (COIN-OP P&L REALITY CHECK)', {
    font: 'F2',
    size: 10,
    rgb: NAVY,
  });
  p.line(36, 469, 576, 469, COPPER, 1);

  p.rect(36, 388, 540, 74, WHITE, BORDER_LIGHT);
  if (payload.waterAuditIncluded) {
    p.text(48, 446, 'WATER-BILL VERIFICATION ACTIVE (6% Restroom / Loss Deduction Applied)', {
      font: 'F2',
      size: 8.5,
      rgb: EMERALD,
    });
    const auditRows = [
      ['Metered Monthly Gallons:', `${payload.waterBilledGallonsMonthly.toLocaleString('en-US')} gal/mo`],
      ['Implied Monthly Wash Turns:', `${payload.waterEstWashTurnsMonthly.toLocaleString('en-US')} turns/mo`],
      ['Water-Implied Monthly Revenue:', fmtUsd(payload.waterImpliedMonthlyRevenue)],
      ['Seller Claimed Monthly Revenue:', fmtUsd(payload.waterClaimedMonthlyRevenue)],
      ['Audit Variance vs Claimed:', `${payload.waterVariancePercent >= 0 ? '+' : ''}${payload.waterVariancePercent.toFixed(1)}%`],
    ];
    auditRows.forEach(([label, val], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 48 + col * 265;
      const y = 428 - row * 14;
      p.text(x, y, label, { font: 'F1', size: 8, rgb: SLATE_MUTED });
      p.text(x + 150, y, val, { font: 'F3', size: 8.5, rgb: NAVY });
    });
  } else {
    p.text(48, 444, 'WATER-BILL AUDIT PROTOCOL (Enter 12-24 Mos Metered CCF / kGal Before Closing)', {
      font: 'F2',
      size: 8.5,
      rgb: NAVY_MID,
    });
    p.text(
      48,
      426,
      'Formula: (Billed Monthly Gallons x 0.94) / Weighted Gal per Cycle (19-28 gal) = Verified Wash Turns',
      { font: 'F3', size: 7.8, rgb: SLATE_DARK }
    );
    p.text(
      48,
      412,
      `Modeled Store Gross: ${fmtUsd(payload.waterClaimedMonthlyRevenue)}/mo | Utility Benchmark: ${fmtPct(payload.utilityToRevenuePercent)} of revenue (18%-25% healthy band)`,
      { font: 'F1', size: 8, rgb: SLATE_MUTED }
    );
    p.text(
      48,
      398,
      'Rule: If metered water-implied revenue trails seller claims by >15%, re-price or demand tax proof.',
      { font: 'F1', size: 8, rgb: SLATE_DARK }
    );
  }

  // Section 4: Top Nearby Competitors Table
  p.text(36, 360, '4. TOP NEARBY SELF-SERVE COMPETITORS (GOOGLE PLACES RECON)', {
    font: 'F2',
    size: 10,
    rgb: NAVY,
  });
  p.line(36, 355, 576, 355, COPPER, 1);

  p.rect(36, 332, 540, 20, NAVY);
  p.text(44, 339, 'Competitor Name', { font: 'F2', size: 8, rgb: WHITE });
  p.text(220, 339, 'Street Address', { font: 'F2', size: 8, rgb: WHITE });
  p.text(444, 339, 'Dist.', { font: 'F2', size: 8, rgb: WHITE });
  p.text(496, 339, 'Google Rating', { font: 'F2', size: 8, rgb: WHITE });

  if (payload.competitors.length === 0) {
    p.rect(36, 286, 540, 44, BG_SOFT, BORDER_LIGHT);
    p.text(
      48,
      310,
      payload.competitorsWithin1_5Miles === null
        ? 'Competitors have not been scanned for this address yet.'
        : `No individual rival pins captured in current session (${payload.competitorsWithin1_5Miles} counted within 1.5 mi).`,
      { font: 'F2', size: 8.5, rgb: NAVY }
    );
    p.text(
      48,
      296,
      'Run the live CLEANBI(TM) Competitor Map on WashBizHub.com to secret-shop nearby rivals.',
      { font: 'F1', size: 8, rgb: SLATE_MUTED }
    );
  } else {
    payload.competitors.slice(0, 6).forEach((comp, idx) => {
      const rowY = 304 - idx * 28;
      p.rect(36, rowY, 540, 26, idx % 2 === 0 ? WHITE : BG_SOFT, BORDER_LIGHT, 0.4);
      p.text(44, rowY + 9, comp.name.slice(0, 30), { font: 'F2', size: 8, rgb: NAVY });
      p.text(220, rowY + 9, comp.address.slice(0, 40), { font: 'F1', size: 7.6, rgb: SLATE_MUTED });
      p.text(444, rowY + 9, `${comp.distanceMiles.toFixed(2)} mi`, {
        font: 'F3',
        size: 8,
        rgb: NAVY_MID,
      });
      const ratingStr =
        comp.rating !== null
          ? `${comp.rating.toFixed(1)}* (${comp.reviewCount ?? 0})`
          : 'Unrated';
      p.text(496, rowY + 9, ratingStr, { font: 'F3', size: 8, rgb: SLATE_DARK });
    });
  }

  return p.toStream();
}

function buildPage3(payload: UnderwritingPdfPayload): string {
  const p = new PdfPageCanvas();
  drawPageChrome(p, payload, 3, 'Page 3: SBA 7(a) DSCR, Cash-Flow Guardrails & 45-Point Checklist');

  // Section 1: SBA 7(a) DSCR & Guardrails
  p.text(36, 700, '1. SBA 7(a) DSCR COVERAGE & CASH-FLOW GUARDRAILS', {
    font: 'F2',
    size: 10,
    rgb: NAVY,
  });
  p.line(36, 695, 576, 695, COPPER, 1);

  // Left Box: P&L & Coverage
  p.rect(36, 560, 264, 126, BG_SOFT, BORDER_LIGHT);
  p.text(48, 670, 'DEAL EARNINGS & SBA 1.25x CHECK', { font: 'F2', size: 8, rgb: NAVY_MID });
  const leftMetrics = [
    ['Asking Price:', fmtUsd(payload.askingPrice)],
    ['Annual Gross Revenue:', fmtUsd(payload.annualGrossRevenue)],
    ['Annual SDE:', fmtUsd(payload.annualSde)],
    ['Annual EBITDA:', fmtUsd(payload.annualEbitda)],
    ['Monthly Debt Service:', `${fmtUsd(payload.monthlyDebtService)} / mo`],
    ['Year-1 Net Cash Flow:', `${fmtUsd(payload.year1NetCashFlow)} / yr`],
    ['SBA 7(a) DSCR Ratio:', `${payload.dscrRatio.toFixed(2)}x`],
    ['Rent-to-Revenue:', `${fmtPct(payload.rentToRevenuePercent)} (${payload.rentGuardrailStatus.split(' ')[0]})`],
  ];
  leftMetrics.forEach(([lbl, val], idx) => {
    const y = 652 - idx * 12.2;
    p.text(48, y, lbl, { font: 'F1', size: 7.8, rgb: SLATE_MUTED });
    p.text(176, y, val, { font: 'F3', size: 8, rgb: NAVY });
  });

  // Right Box: True Cash to Close
  p.rect(312, 560, 264, 126, NAVY, COPPER, 1);
  p.text(324, 670, 'TRUE CASH TO CLOSE BREAKDOWN', { font: 'F2', size: 8, rgb: COPPER });
  const rightMetrics = [
    ['Buyer Down Payment:', fmtUsd(payload.downPayment)],
    ['SBA Guarantee Fee (~3%):', fmtUsd(payload.sbaGuaranteeFee)],
    ['Escrow / Legal / Closing:', fmtUsd(payload.closingCosts)],
    ['Coin Float & Working Cap.:', fmtUsd(payload.workingCapitalReserve)],
  ];
  rightMetrics.forEach(([lbl, val], idx) => {
    const y = 648 - idx * 16;
    p.text(324, y, lbl, { font: 'F1', size: 8.2, rgb: [0.82, 0.87, 0.94] });
    p.text(486, y, val, { font: 'F3', size: 8.8, rgb: WHITE });
  });
  p.line(324, 594, 564, 594, COPPER, 0.8);
  p.text(324, 578, 'TOTAL TRUE CASH TO CLOSE:', { font: 'F2', size: 8.5, rgb: COPPER });
  p.text(478, 578, fmtUsd(payload.trueCashToClose), { font: 'F2', size: 11, rgb: WHITE });
  p.text(324, 565, `Est. Cash-on-Cash Return: ${fmtPct(payload.cashOnCashPercent)} | ${payload.dscrPassLabel.slice(0, 28)}`, {
    font: 'F1',
    size: 7.2,
    rgb: TEAL,
  });

  // Section 2: 45-Point Due-Diligence Checklist (3 Columns x 2 Rows = 5 Pillars neatly laid out)
  p.text(36, 540, '2. INSTITUTIONAL 45-POINT LAUNDROMAT DUE-DILIGENCE CHECKLIST', {
    font: 'F2',
    size: 10,
    rgb: NAVY,
  });
  p.line(36, 535, 576, 535, COPPER, 1);

  // Top row of checklist: Pillars 1, 2, 3 (each 176pt wide)
  const topGroups = payload.checklistGroups.slice(0, 3);
  topGroups.forEach((group, colIdx) => {
    const x = 36 + colIdx * 182;
    p.rect(x, 326, 176, 200, WHITE, BORDER_LIGHT, 0.5);
    p.rect(x, 508, 176, 18, NAVY_MID);
    p.text(x + 6, 514, group.title.slice(0, 32), { font: 'F2', size: 7.1, rgb: WHITE });
    group.items.forEach((item, rowIdx) => {
      const y = 493 - rowIdx * 19.5;
      p.text(x + 6, y, `[ ] ${item.slice(0, 36)}`, {
        font: 'F1',
        size: 6.7,
        rgb: SLATE_DARK,
      });
    });
  });

  // Bottom row of checklist: Pillars 4 & 5 (each 266pt wide)
  const bottomGroups = payload.checklistGroups.slice(3, 5);
  bottomGroups.forEach((group, colIdx) => {
    const x = 36 + colIdx * 274;
    p.rect(x, 114, 266, 200, WHITE, BORDER_LIGHT, 0.5);
    p.rect(x, 296, 266, 18, NAVY_MID);
    p.text(x + 8, 302, group.title.slice(0, 48), { font: 'F2', size: 7.5, rgb: WHITE });
    group.items.forEach((item, rowIdx) => {
      const y = 281 - rowIdx * 19.5;
      p.text(x + 8, y, `[ ] ${item.slice(0, 56)}`, {
        font: 'F1',
        size: 7.0,
        rgb: SLATE_DARK,
      });
    });
  });

  // Bottom Next Steps CTA Strip
  p.rect(36, 76, 540, 28, BG_SOFT, COPPER, 0.7);
  p.text(
    48,
    87,
    'Ready for SBA 7(a) Lender Matching, Dexter/Continental Retool Quotes, or a Second Set of Eyes? Visit washbizhub.com/funding or email nick@washbizhub.com',
    { font: 'F2', size: 7.3, rgb: NAVY }
  );

  return p.toStream();
}

/**
 * Generates a valid, binary PDF 1.4 document (`Uint8Array`) containing all 3 branded pages.
 */
export function generateUnderwritingPacketPdfBytes(
  payload: UnderwritingPdfPayload
): Uint8Array {
  const encoder = new TextEncoder();
  const pageStreams = [buildPage1(payload), buildPage2(payload), buildPage3(payload)];

  // PDF Object Table:
  // 1: Catalog
  // 2: Pages (kids: 6, 7, 8)
  // 3: Font F1 (Helvetica)
  // 4: Font F2 (Helvetica-Bold)
  // 5: Font F3 (Courier)
  // 6, 7, 8: Page objects
  // 9, 10, 11: Content stream objects
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [6 0 R 7 0 R 8 0 R] /Count 3 >>\nendobj\n',
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
  ];

  pageStreams.forEach((_, idx) => {
    const pageObjId = 6 + idx;
    const contentObjId = 9 + idx;
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
  });

  pageStreams.forEach((stream, idx) => {
    const contentObjId = 9 + idx;
    const byteLength = encoder.encode(stream).length;
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${byteLength} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  const chunks: Uint8Array[] = [];
  let offset = 0;

  const pushStr = (str: string) => {
    const bytes = encoder.encode(str);
    chunks.push(bytes);
    offset += bytes.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const offsets: number[] = [0]; // object 0
  for (const obj of objects) {
    offsets.push(offset);
    pushStr(obj);
  }

  const xrefOffset = offset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of chunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  return output;
}

/**
 * Generates and downloads the 3-page branded underwriting PDF directly in the browser.
 * Returns the filename downloaded.
 */
export function downloadUnderwritingPacketPdf(payload: UnderwritingPdfPayload): string {
  const bytes = generateUnderwritingPacketPdfBytes(payload);
  const filename = `WashBizHub-Underwriting-Packet-${payload.fileSlug}-${payload.generatedDateDisplay}.pdf`;

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  return filename;
}
