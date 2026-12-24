/**
 * 1-Click Lender-Ready 3-Page Branded PDF Underwriting Packet Generator
 *
 * Pure TypeScript PDF 1.4 binary builder (zero external runtime dependencies):
 *  - Page 1: Mode Banner, Executive Deal Summary, CLEANBI™ Scorecard & Explainable Confidence
 *  - Page 2: Demographics, Utility Benchmarks, Metered Water-Bill Audit, Competitors & Evidence Lists
 *  - Page 3: SBA 7(a) DSCR, Cash-Flow Guardrails & 45-Point Due-Diligence Checklist
 *
 * Strict Zero-Invention Rule:
 *  - Never invent or estimate gross revenue, SDE, rent, asking price, water gallons, turns,
 *    or valuations when the user has not entered/confirmed numbers for THIS address.
 *  - Missing optional inputs show "Not provided" and reduce explainable confidence transparently.
 *  - Every numeric field is normalized via finite guards so outputs never contain `NaN` or `undefined`.
 */

import type { DealSimulatorProInput, DealSimulatorProOutput } from '../engines/deal-simulator-pro';
import type { BuyerSellerPricingResult, SyncedCleanbiLocation } from '../engines/active-deal-pricing';
import {
  formatBovUnderwritingModeLabel,
  normalizeBovAddressKey,
  resolveBovUnderwritingMode,
  type BovCanonicalMarketSnapshot,
  type BovExplainableConfidence,
  type BovUnderwritingMode,
  type BovValuationInput,
  type BovValuationResult,
} from '../engines/bov-valuation-engine';
import type {
  CensusDemographicsResult,
  ConfidenceScoreBreakdown,
  UtilityRatesResult,
  WaterBillAuditResult,
} from '../../shared/schemas/underwritingIntel';
import { DATA_CONFIDENCE_MAX_PCT } from '../../shared/utils/confidenceMeter';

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
  /** Canonical BOV engine inputs & outputs for 100% single-source-of-truth parity */
  bovInput?: BovValuationInput | null;
  bovResult?: BovValuationResult | null;
  canonicalBovInput?: BovValuationInput | null;
  canonicalBovResult?: BovValuationResult | null;
  canonicalMarket?: BovCanonicalMarketSnapshot | null;
  underwritingMode?: BovUnderwritingMode | null;
  isExample?: boolean;
  exampleLabel?: string | null;
  financialsConfirmed?: boolean;
  waterAuditAddressKey?: string | null;
  sellerMinimumPrice?: number | null;
  noSellerFinancing?: boolean;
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
  // Gating, Mode & Provenance
  packetReady: boolean;
  missingRequiredInputs: string[];
  isExample: boolean;
  exampleLabel: string | null;
  underwritingMode: BovUnderwritingMode;
  underwritingModeLabel: string;
  multipleBandLabel: string;
  businessBucketValue: number;
  buildingBucketValue: number;
  sellerMinimumPrice: number | null;
  noSellerFinancing: boolean;
  sourceDisagreementNote: string | null;
  explainableConfidence: BovExplainableConfidence;
  waterAuditStatusLabel: string;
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
  renterDensityPercent: number | null;
  medianHouseholdIncome: number | null;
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
  utilityToRevenuePercent: number | null;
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
  'Informational-Only Underwriting Notice: Calculations use ONLY user-entered store inputs plus cited public market feeds (U.S. Census ACS, U.S. EIA, map scan). Missing inputs are labeled Not provided — never invented. Independently verify 24 mos IRS Form 4506-C tax returns, municipal water bills, MAI appraisal (if RE), and lease terms. Formal listing agreements, LOIs, and final offers routed through Grand Stage Exits require managing principal review and signature.';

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
  if (score <= 0) return { grade: 'Pending', label: 'Run live location scan for CLEANBI grade' };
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

function buildStandaloneConfidence(args: {
  packetReady: boolean;
  propertyAddress: string;
  hasAddress: boolean;
  annualGrossRevenue: number;
  annualSde: number;
  monthlyRent: number;
  askingPrice: number;
  underwritingMode: BovUnderwritingMode;
  waterAuditIncluded: boolean;
  hasUtilities: boolean;
  hasPayroll: boolean;
  generatedDateDisplay: string;
  isExample: boolean;
}): BovExplainableConfidence {
  const {
    packetReady,
    propertyAddress,
    hasAddress,
    annualGrossRevenue,
    annualSde,
    monthlyRent,
    askingPrice,
    underwritingMode,
    waterAuditIncluded,
    hasUtilities,
    hasPayroll,
    generatedDateDisplay,
    isExample,
  } = args;

  const basePts = packetReady ? 50 : hasAddress ? 15 : 0;
  const srcLabel = isExample ? 'Sample Store (EXAMPLE)' : 'User-entered input';

  const usedItems: BovExplainableConfidence['whatWeUsed'] = [];
  if (hasAddress) {
    usedItems.push({ label: 'Property Address', value: propertyAddress, source: srcLabel, date: generatedDateDisplay });
  }
  usedItems.push({
    label: 'Underwriting Mode',
    value: formatBovUnderwritingModeLabel(underwritingMode),
    source: 'Selected mode',
    date: generatedDateDisplay,
  });
  if (annualGrossRevenue > 0) {
    usedItems.push({ label: 'Annual Gross Revenue', value: fmtUsd(annualGrossRevenue), source: srcLabel, date: generatedDateDisplay });
  }
  if (annualSde > 0) {
    usedItems.push({ label: 'Annual SDE', value: fmtUsd(annualSde), source: srcLabel, date: generatedDateDisplay });
  }
  if (monthlyRent > 0) {
    usedItems.push({
      label: 'Monthly / Annual Rent',
      value: `${fmtUsd(monthlyRent)}/mo (${fmtUsd(monthlyRent * 12)}/yr)`,
      source: srcLabel,
      date: generatedDateDisplay,
    });
  }
  if (askingPrice > 0) {
    usedItems.push({ label: 'Asking Price', value: fmtUsd(askingPrice), source: srcLabel, date: generatedDateDisplay });
  }
  if (waterAuditIncluded) {
    usedItems.push({ label: 'Metered Water Bills', value: 'Verified gallons entered', source: 'Municipal water bill', date: generatedDateDisplay });
  }
  if (hasUtilities) {
    usedItems.push({ label: 'Monthly Utilities', value: 'Entered utility bills', source: srcLabel, date: generatedDateDisplay });
  }
  if (hasPayroll) {
    usedItems.push({ label: 'Payroll / Staffing', value: 'Entered payroll cost', source: srcLabel, date: generatedDateDisplay });
  }

  let optPts = 0;
  const missing: BovExplainableConfidence['whatWouldMakeThisStronger'] = [];

  if (waterAuditIncluded) optPts += 12;
  else {
    missing.push({
      id: 'water_bills',
      label: 'Municipal water/sewer bills + metered gallons',
      impactPct: 12,
      plainEnglishWhy: 'Proves real wash turns so revenue cannot be inflated (+12%).',
      provided: false,
    });
  }

  missing.push({
    id: 'pnl_tax',
    label: 'P&L statements / 2-3 yrs IRS tax returns',
    impactPct: 10,
    plainEnglishWhy: 'Confirms bankable net cash flow for SBA 7(a) underwriting (+10%).',
    provided: false,
  });

  missing.push({
    id: 'lease_building_docs',
    label:
      underwritingMode === 'business_and_building_clean_exit'
        ? 'Building age, roof/HVAC, lot/parking & MAI appraisal'
        : 'Lease years remaining, renewal options & NNN terms',
    impactPct: 8,
    plainEnglishWhy:
      underwritingMode === 'business_and_building_clean_exit'
        ? 'Documents real estate value and deferred building CapEx (+8%).'
        : 'Confirms 10+ yr SBA lease eligibility and occupancy stability (+8%).',
    provided: false,
  });

  missing.push({
    id: 'machine_audit',
    label: 'Machine count, fleet age & serial plate audit',
    impactPct: 6,
    plainEnglishWhy: 'Replaces unknown equipment life with true replacement CapEx (+6%).',
    provided: false,
  });

  missing.push({
    id: 'card_app_revenue',
    label: 'Card / app processor deposits (Nayax, CCI, PayRange)',
    impactPct: 5,
    plainEnglishWhy: 'Third-party electronic deposit trail verifies coin/card mix (+5%).',
    provided: false,
  });

  if (hasUtilities || hasPayroll) optPts += 5;
  else {
    missing.push({
      id: 'utilities_payroll_hours',
      label: 'Utilities, payroll, owner hours & attended hours',
      impactPct: 5,
      plainEnglishWhy: 'Separates true store profit from unpaid owner labor and utility leaks (+5%).',
      provided: false,
    });
  }

  missing.push({
    id: 'vend_wdf_debt_photos',
    label: 'Vend prices/turns, WDF, debt payoff & store photos',
    impactPct: 4,
    plainEnglishWhy: 'Sharpens pricing upside, closing structure, and condition checks (+4%).',
    provided: false,
  });

  missing.sort((a, b) => b.impactPct - a.impactPct);
  // Canonical ceiling: this standalone fallback obeys the same 96% digital cap
  // as the valuation engine (DATA_CONFIDENCE_MAX_PCT) — 100% is reserved for a
  // physical site inspection and a certified bank appraisal.
  const scorePct = Math.max(0, Math.min(DATA_CONFIDENCE_MAX_PCT, basePts + optPts));
  const tierLabel: BovExplainableConfidence['tierLabel'] =
    scorePct >= 75 ? 'High' : scorePct >= 50 ? 'Medium' : 'Low';

  const topAdds = missing
    .slice(0, 4)
    .map((m) => `${m.label.split(',')[0].toLowerCase()} +${m.impactPct}%`)
    .join(', ');

  const plainEnglishSummary = !packetReady
    ? `Confidence is ${scorePct}% (${tierLabel}) because required store numbers (gross revenue, SDE, and rent/building terms) have not been entered for this address yet. Enter core numbers first to unlock a valuation.`
    : `Confidence is ${scorePct}% (${tierLabel}) because we have address + seller gross/SDE/rent, ${missing.length > 0 ? `but no ${missing.slice(0, 4).map((m) => m.label.toLowerCase()).join(', ')}.` : 'and full supporting verification.'}${topAdds ? ` Add ${topAdds} to raise confidence.` : ''}`;

  return {
    scorePct,
    maxReachablePct: DATA_CONFIDENCE_MAX_PCT,
    tierLabel,
    plainEnglishSummary,
    whatWeUsed: usedItems,
    whatWouldMakeThisStronger: missing,
  };
}

/**
 * Builds a complete, NaN-free, undefined-free, zero-invention payload for the 3-page branded PDF packet.
 */
export function buildUnderwritingPdfPayload(
  input: UnderwritingPdfPayloadInput
): UnderwritingPdfPayload {
  const nowDate = input.generatedDateIso ? new Date(input.generatedDateIso) : new Date();
  const validDate = Number.isNaN(nowDate.getTime()) ? new Date() : nowDate;
  const generatedDateDisplay = validDate.toISOString().slice(0, 10);

  const bovInput = input.bovInput ?? input.canonicalBovInput ?? null;
  const bovResult = input.bovResult ?? input.canonicalBovResult ?? null;
  const cm = bovResult?.canonicalMarket ?? input.canonicalMarket ?? null;

  const isExample = Boolean(bovResult?.isExample ?? input.isExample ?? false);
  const exampleLabel =
    bovResult?.exampleLabel ??
    input.exampleLabel ??
    (isExample ? 'EXAMPLE — Sample Store' : null);

  const underwritingMode: BovUnderwritingMode =
    bovResult?.underwritingMode ??
    input.underwritingMode ??
    (bovInput
      ? resolveBovUnderwritingMode(bovInput)
      : 'business_only');
  const underwritingModeLabel = formatBovUnderwritingModeLabel(underwritingMode);

  const rawAddress =
    input.propertyAddress ||
    bovResult?.locationLabel ||
    bovInput?.locationQuery ||
    input.syncedLocation?.address ||
    input.simProInput?.propertyLabel ||
    '';
  const hasAddress = rawAddress.trim().length >= 3;
  const propertyAddress = safeStr(
    rawAddress,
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
    Math.min(
      100,
      Math.round(
        safeNum(
          cm?.cleanbiScore,
          safeNum(input.syncedLocation?.score, 0)
        )
      )
    )
  );
  const derivedGrade = toGradeFromScore(cleanbiScore);
  const cleanbiGrade = safeStr(
    cm?.cleanbiGrade ?? input.syncedLocation?.grade,
    derivedGrade.grade
  );
  const cleanbiLabel = derivedGrade.label;

  // Revenue, SDE, Rent, Asking — STRICTLY ZERO INVENTED DEFAULTS
  const monthlyGrossFromSim = Math.max(
    0,
    safeNum(
      input.simProOutput?.monthlyGross,
      safeNum(input.simProInput?.monthlyGrossRevenue, 0)
    )
  );
  const annualGrossRevenue = bovInput
    ? Math.max(0, Math.round(safeNum(bovInput.annualGrossRevenue, 0)))
    : Math.round(monthlyGrossFromSim * 12);

  const rawMonthlyRent = bovInput
    ? Math.max(0, safeNum(bovInput.annualRent, 0) / 12)
    : Math.max(0, safeNum(input.simProInput?.monthlyRent, 0));

  const askingPrice =
    bovInput && underwritingMode === 'buyer_underwriting'
      ? Math.max(0, Math.round(safeNum(bovResult?.buyerAskingPrice ?? bovInput.buyerAskingPrice, 0)))
      : Math.max(
          0,
          Math.round(
            safeNum(
              bovResult?.buyerAskingPrice ?? bovInput?.buyerAskingPrice,
              safeNum(input.simProInput?.askingPrice, 0)
            )
          )
        );

  const sellerMinimumPrice =
    typeof (bovResult?.sellerMinimumPrice ?? bovInput?.sellerMinimumPrice ?? input.sellerMinimumPrice) === 'number' &&
    Number.isFinite(bovResult?.sellerMinimumPrice ?? bovInput?.sellerMinimumPrice ?? input.sellerMinimumPrice) &&
    (bovResult?.sellerMinimumPrice ?? bovInput?.sellerMinimumPrice ?? input.sellerMinimumPrice)! > 0
      ? Math.round((bovResult?.sellerMinimumPrice ?? bovInput?.sellerMinimumPrice ?? input.sellerMinimumPrice)!)
      : null;

  const noSellerFinancing = Boolean(
    bovResult?.noSellerFinancing ?? bovInput?.noSellerFinancing ?? input.noSellerFinancing ?? false
  );

  const rawAnnualSde = bovResult
    ? Math.max(0, Math.round(safeNum(bovResult.sdeBreakdown.normalizedSde, 0)))
    : Math.max(
        0,
        Math.round(
          safeNum(
            input.pricing?.verifiedAnnualSde,
            safeNum(input.simProOutput?.annualSde, 0)
          )
        )
      );

  const rawAnnualEbitda = bovResult
    ? Math.max(
        0,
        Math.round(
          bovResult.sdeBreakdown.normalizedSde -
            Math.max(0, bovResult.sdeBreakdown.ownerLaborReplacementDeduction)
        )
      )
    : Math.max(
        0,
        Math.round(
          safeNum(
            input.pricing?.verifiedAnnualEbitda,
            safeNum(input.simProOutput?.annualEbitda, 0)
          )
        )
      );

  // Readiness Gate: NEVER generate valuation, DSCR, offer ladder, or water audit until required inputs are entered for THIS address
  let packetReady = false;
  const missingRequiredInputs: string[] = [];

  if (bovResult) {
    packetReady = bovResult.valuationReady;
    missingRequiredInputs.push(...bovResult.readiness.missingFields);
  } else {
    if (!hasAddress) missingRequiredInputs.push('Property Address');
    if (annualGrossRevenue <= 0) missingRequiredInputs.push('Annual Gross Revenue');
    if (rawAnnualSde <= 0) missingRequiredInputs.push('Annual SDE / Cash Flow');
    if (underwritingMode !== 'business_and_building_clean_exit' && rawMonthlyRent <= 0) {
      missingRequiredInputs.push('Monthly / Annual Rent');
    }
    if (underwritingMode === 'buyer_underwriting' && askingPrice <= 0) {
      missingRequiredInputs.push('Asking Price (Buyer Underwriting Mode)');
    }
    if (!isExample && input.financialsConfirmed === false) {
      missingRequiredInputs.push('Confirmed Store Numbers for This Address');
    }
    packetReady = missingRequiredInputs.length === 0;
  }

  const activeValuationMode: 'sde' | 'ebitda' =
    input.pricing?.activeValuationMode === 'ebitda' || askingPrice >= 1_000_000
      ? 'ebitda'
      : 'sde';

  const annualSde = packetReady ? rawAnnualSde : 0;
  const annualEbitda = packetReady ? rawAnnualEbitda : 0;

  // Canonical multiple & valuation bands (zero when gated!)
  const adjustedMultiple = packetReady
    ? bovResult
      ? bovResult.impliedMultiple
      : safeNum(input.pricing?.adjustedMultiple, 0)
    : 0;

  const multipleBandLabel =
    cm?.multipleBandLabel ??
    (adjustedMultiple > 0
      ? `${Math.max(2.4, adjustedMultiple - 0.35).toFixed(1)}x-${Math.min(5.25, adjustedMultiple + 0.35).toFixed(1)}x`
      : 'Pending inputs');

  const businessBucketValue = packetReady
    ? bovResult
      ? Math.max(0, Math.round(bovResult.businessValueTarget))
      : Math.max(
          0,
          Math.round(
            safeNum(
              input.pricing?.recommendedAskingPrice,
              annualSde > 0 && adjustedMultiple > 0 ? annualSde * adjustedMultiple : 0
            )
          )
        )
    : 0;

  const buildingBucketValue = packetReady
    ? bovResult
      ? Math.max(0, Math.round(bovResult.realEstateValue))
      : underwritingMode === 'business_and_building_clean_exit'
        ? Math.max(0, Math.round(safeNum(input.simProInput?.realEstateValue, 0)))
        : 0
    : 0;

  const valuationMid = packetReady
    ? bovResult
      ? Math.max(0, Math.round(bovResult.asIsTarget))
      : businessBucketValue + buildingBucketValue
    : 0;

  const pdfLowCandidates = [
    input.pricing?.defensibleMarketRangeLow,
    input.pricing?.targetNegotiationPrice,
  ].filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);

  const valuationLow = packetReady
    ? bovResult
      ? Math.max(0, Math.round(bovResult.asIsLow))
      : valuationMid > 0
        ? Math.round(
            pdfLowCandidates.length > 0
              ? Math.min(...pdfLowCandidates, valuationMid * 0.93)
              : valuationMid * 0.9
          )
        : 0
    : 0;

  const valuationHigh = packetReady
    ? bovResult
      ? Math.max(valuationMid, Math.round(bovResult.asIsHigh))
      : valuationMid > 0
        ? Math.max(valuationMid, Math.round(safeNum(input.pricing?.defensibleMarketRangeHigh, valuationMid * 1.1)))
        : 0
    : 0;

  const valuationMethodLabel = !packetReady
    ? 'Awaiting store numbers'
    : underwritingMode === 'business_and_building_clean_exit'
      ? `Bus. ${adjustedMultiple.toFixed(2)}x SDE + Building RE`
      : activeValuationMode === 'ebitda'
        ? `EBITDA Multiple (${safeNum(input.pricing?.adjustedEbitdaMultiple, adjustedMultiple).toFixed(2)}x)`
        : `SDE Multiple (${adjustedMultiple.toFixed(2)}x | Band ${multipleBandLabel})`;

  const maxSbaOffer = packetReady
    ? bovResult
      ? Math.max(0, Math.round(bovResult.maxSbaSupportablePurchasePrice))
      : Math.max(0, Math.round(safeNum(input.pricing?.maxSbaBankableOffer, 0)))
    : 0;

  const openingOffer =
    packetReady && valuationLow > 0
      ? Math.round(maxSbaOffer > 0 ? Math.min(valuationLow, maxSbaOffer * 0.92) : valuationLow)
      : 0;
  const targetOffer =
    packetReady && valuationMid > 0
      ? Math.max(openingOffer, Math.round(maxSbaOffer > 0 ? Math.min(valuationMid, maxSbaOffer) : valuationMid))
      : 0;
  const walkAwayOffer =
    packetReady && valuationHigh > 0
      ? Math.max(targetOffer, Math.round(maxSbaOffer > 0 ? Math.min(valuationHigh, maxSbaOffer * 1.05) : valuationHigh))
      : 0;

  // Demographics — strictly null when not provided/fetched (never invent 48% or $62k!)
  const rawRenterPct =
    input.censusDemographics?.renterOccupiedPct ??
    cm?.renterDensityPercent ??
    bovResult?.renterDensityPercent ??
    input.syncedLocation?.renterDensityPercent ??
    null;
  const renterDensityPercent =
    typeof rawRenterPct === 'number' && Number.isFinite(rawRenterPct) && rawRenterPct > 0
      ? Math.max(0, Math.min(100, Math.round(rawRenterPct)))
      : null;

  const rawMedianHhi =
    input.censusDemographics?.medianHouseholdIncome ??
    cm?.medianHouseholdIncome ??
    bovResult?.medianHouseholdIncome ??
    input.syncedLocation?.medianHouseholdIncome ??
    null;
  const medianHouseholdIncome =
    typeof rawMedianHhi === 'number' && Number.isFinite(rawMedianHhi) && rawMedianHhi > 0
      ? Math.round(rawMedianHhi)
      : null;

  const totalHouseholds =
    typeof input.censusDemographics?.totalHousingUnits === 'number' &&
    Number.isFinite(input.censusDemographics.totalHousingUnits) &&
    input.censusDemographics.totalHousingUnits > 0
      ? Math.round(input.censusDemographics.totalHousingUnits)
      : null;

  const censusSourceLabel = input.censusDemographics
    ? `U.S. Census ACS ${safeStr(input.censusDemographics.vintage, '5-Yr')} (Tract ${safeStr(input.censusDemographics.tractFips, 'ACS')})`
    : renterDensityPercent !== null
      ? `Canonical CLEANBI Market Feed (${cm?.dataTimestampIso?.slice(0, 10) ?? generatedDateDisplay})`
      : 'Not provided — run live CLEANBI location scan for Census tract demographics';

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
    ? `U.S. EIA Commercial Tariff (${eiaStateCode} | ${safeStr(input.utilityRates.period, 'Latest')})`
    : 'Not provided — run live EIA utility feed or enter actual store bills';

  const syncedRivalCount = cm?.competitorsWithin1_5Miles ?? input.syncedLocation?.competitorsWithin1_5Miles;
  const competitorsWithin1_5Miles: number | null =
    typeof syncedRivalCount === 'number' && Number.isFinite(syncedRivalCount)
      ? Math.max(0, Math.round(syncedRivalCount))
      : input.competitors && input.competitors.length > 0
        ? input.competitors.length
        : null;

  // Water-Bill Audit: STRICTLY ONLY from actual metered water bills/gallons for THIS address
  const activeAddrKey = normalizeBovAddressKey(propertyAddress);
  const providedWaterKey = input.waterAuditAddressKey
    ? normalizeBovAddressKey(input.waterAuditAddressKey)
    : null;
  const waterMatchesAddress =
    !providedWaterKey || !activeAddrKey || providedWaterKey === activeAddrKey;

  let waterAuditIncluded = false;
  let waterBilledGallonsMonthly = 0;
  let waterEstWashTurnsMonthly = 0;
  let waterImpliedMonthlyRevenue = 0;
  let waterClaimedMonthlyRevenue = annualGrossRevenue > 0 ? Math.round(annualGrossRevenue / 12) : 0;
  let waterVariancePercent = 0;
  let waterAuditStatusLabel = 'Not provided — verification owed';

  if (bovResult && packetReady && bovResult.waterPhysicsAudit) {
    const wa = bovResult.waterPhysicsAudit;
    waterAuditIncluded = true;
    waterBilledGallonsMonthly = Math.max(0, Math.round(wa.monthlyGallons));
    waterEstWashTurnsMonthly = Math.max(0, Math.round(wa.verifiedTurnsPerDay * 30.4));
    waterImpliedMonthlyRevenue = Math.max(0, Math.round(wa.impliedAnnualGrossUsd / 12));
    waterClaimedMonthlyRevenue = Math.max(0, Math.round(annualGrossRevenue / 12));
    waterVariancePercent = Number(safeNum(wa.variancePct, 0).toFixed(1));
    waterAuditStatusLabel =
      wa.status === 'verified_match'
        ? 'Metered Water Audit: Verified Match'
        : wa.status === 'overstated_revenue_risk'
          ? 'Metered Water Audit: Overstated Revenue Risk'
          : 'Metered Water Audit: Review Variance';
  } else if (
    packetReady &&
    waterMatchesAddress &&
    input.waterAudit &&
    safeNum(input.waterAudit.monthlyGallons, 0) > 0
  ) {
    waterAuditIncluded = true;
    waterBilledGallonsMonthly = Math.max(0, Math.round(safeNum(input.waterAudit.monthlyGallons, 0)));
    waterEstWashTurnsMonthly = Math.max(0, Math.round(safeNum(input.waterAudit.impliedMonthlyTurns, 0)));
    waterImpliedMonthlyRevenue = Math.max(0, Math.round(safeNum(input.waterAudit.impliedMonthlyRevenue, 0)));
    waterClaimedMonthlyRevenue = Math.max(
      0,
      Math.round(safeNum(input.waterAudit.statedMonthlyRevenue, annualGrossRevenue / 12))
    );
    waterVariancePercent = Number(
      safeNum(
        input.waterAudit.variancePct,
        waterClaimedMonthlyRevenue > 0
          ? ((waterImpliedMonthlyRevenue - waterClaimedMonthlyRevenue) / waterClaimedMonthlyRevenue) * 100
          : 0
      ).toFixed(1)
    );
    waterAuditStatusLabel = `Metered Water Audit Active (${input.waterAudit.status || 'Verified'})`;
  }

  // Rent & Utility Guardrails (zero invented percentages!)
  const rentToRevenuePercent = bovResult
    ? bovResult.rentToRevenuePct
    : annualGrossRevenue > 0 && rawMonthlyRent > 0
      ? Number((((rawMonthlyRent * 12) / annualGrossRevenue) * 100).toFixed(1))
      : 0;

  const rentGuardrailStatus = !packetReady
    ? 'Not provided'
    : underwritingMode === 'business_and_building_clean_exit'
      ? 'OWNER-OCCUPIED (BUILDING SEPARATE)'
      : rentToRevenuePercent <= 0
        ? 'Not provided'
        : rentToRevenuePercent <= 20
          ? 'HEALTHY (<=20% Target)'
          : rentToRevenuePercent <= 25
            ? 'TIGHT (20.1%-25% Watch)'
            : 'DANGER (>25% High Rent Burden)';

  const combinedInputUtilities = bovInput
    ? safeNum(bovInput.annualUtilities, 0) > 0
      ? safeNum(bovInput.annualUtilities, 0) / 12
      : null
    : typeof input.simProInput?.monthlyWaterSewerBill === 'number' ||
        typeof input.simProInput?.monthlyGasElectricBill === 'number'
      ? safeNum(input.simProInput?.monthlyWaterSewerBill, 0) +
        safeNum(input.simProInput?.monthlyGasElectricBill, 0)
      : null;

  const hasUtilities = combinedInputUtilities !== null && combinedInputUtilities > 0;
  const utilityToRevenuePercent: number | null =
    bovResult && bovInput && bovInput.annualUtilities > 0
      ? bovResult.utilityToRevenuePct
      : annualGrossRevenue > 0 && hasUtilities
        ? Number((((combinedInputUtilities! * 12) / annualGrossRevenue) * 100).toFixed(1))
        : null;

  // SBA 7(a) DSCR & Cash-to-Close (strictly zero when gated or no price)
  const dscrRatio = !packetReady
    ? 0
    : bovResult
      ? Number(safeNum(bovResult.dscrAtTargetPrice, 0).toFixed(2))
      : Number(
          safeNum(
            input.pricing?.effectiveDscr,
            safeNum(input.simProOutput?.activeDscr, 0)
          ).toFixed(2)
        );

  const dscrPassLabel = !packetReady
    ? 'Pending Store Inputs'
    : dscrRatio <= 0
      ? 'Not modeled'
      : dscrRatio >= 1.25
        ? 'PASS (Meets 1.25x SBA 7(a) Minimum)'
        : dscrRatio >= 1.15
          ? 'WATCH (1.15x-1.24x — Negotiate Price)'
          : 'FAIL (<1.15x — Below SBA Bankable Floor)';

  const fallbackAnnualDebt =
    input.simProOutput?.scenarios?.asIs?.annualDebtService ??
    input.simProOutput?.capitalStack?.totalYear1AnnualDebtService;

  const dealBasisPrice =
    underwritingMode === 'buyer_underwriting' && askingPrice > 0
      ? askingPrice
      : targetOffer > 0
        ? targetOffer
        : valuationMid;

  const computedMonthlyDebtFromDscr =
    packetReady && annualSde > 0 && dscrRatio > 0
      ? Math.round(annualSde / dscrRatio / 12)
      : 0;

  const monthlyDebtService = !packetReady
    ? 0
    : Math.max(
        0,
        Math.round(
          safeNum(
            input.pricing?.effectiveMonthlyDebtService,
            typeof fallbackAnnualDebt === 'number' && Number.isFinite(fallbackAnnualDebt) && fallbackAnnualDebt > 0
              ? fallbackAnnualDebt / 12
              : computedMonthlyDebtFromDscr
          )
        )
      );

  const year1NetCashFlow = !packetReady
    ? 0
    : Math.round(
        safeNum(
          input.pricing?.effectiveYear1NetCashFlow,
          safeNum(
            input.simProOutput?.activeYear1NetCashFlow,
            annualSde > 0 ? annualSde - monthlyDebtService * 12 : 0
          )
        )
      );

  const downPaymentPct = Math.max(
    5,
    Math.min(100, safeNum(input.simProInput?.downPaymentPercent, 10))
  );
  const downPayment = packetReady && dealBasisPrice > 0 ? Math.round(dealBasisPrice * (downPaymentPct / 100)) : 0;
  const financedAmount = packetReady && dealBasisPrice > 0 ? Math.max(0, dealBasisPrice - downPayment) : 0;
  const sbaGuaranteeFee = packetReady && financedAmount > 0 ? Math.round(financedAmount * 0.75 * 0.03) : 0;
  const closingCosts = packetReady && dealBasisPrice > 0 ? Math.max(8_000, Math.round(dealBasisPrice * 0.02)) : 0;
  const workingCapitalReserve =
    packetReady && dealBasisPrice > 0
      ? Math.max(0, Math.round(safeNum(input.workingCapitalReserve, 20_000)))
      : 0;
  const trueCashToClose = packetReady
    ? downPayment + sbaGuaranteeFee + closingCosts + workingCapitalReserve
    : 0;

  const cashOnCashPercent = !packetReady
    ? 0
    : Number(
        safeNum(
          input.pricing?.effectiveCashOnCashPercent,
          safeNum(
            input.simProOutput?.activeCashOnCashPercent,
            trueCashToClose > 0 ? (year1NetCashFlow / trueCashToClose) * 100 : 0
          )
        ).toFixed(1)
      );

  // Explainable Confidence (100-pt layman rubric)
  const explainableConfidence: BovExplainableConfidence =
    bovResult?.explainableConfidence ??
    buildStandaloneConfidence({
      packetReady,
      propertyAddress,
      hasAddress,
      annualGrossRevenue,
      annualSde,
      monthlyRent: rawMonthlyRent,
      askingPrice,
      underwritingMode,
      waterAuditIncluded,
      hasUtilities,
      hasPayroll: safeNum(input.simProInput?.monthlyPayroll, 0) > 0,
      generatedDateDisplay,
      isExample,
    });

  const dataConfidencePercent = explainableConfidence.scorePct;
  const dataConfidenceSummary = `${explainableConfidence.tierLabel} Confidence (${dataConfidencePercent}%)`;

  const sourceDisagreementNote =
    cm?.sourceDisagreementNote ??
    (cm?.sourceCoverageNote && cm.sourceCoverageNote.toLowerCase().includes('disagree')
      ? cm.sourceCoverageNote
      : null);

  // 7-Factor CLEANBI Scorecard Breakdown (no fake SDE/renters when missing)
  const scoreRatio = cleanbiScore / 100;
  const scoreFactors: UnderwritingPdfScoreFactor[] = [
    {
      code: 'C',
      label: 'Community & Renter Base',
      maxPoints: 20,
      estimatedPoints:
        renterDensityPercent !== null
          ? Math.min(20, Math.round(20 * Math.min(1, renterDensityPercent / 58)))
          : Math.round(20 * scoreRatio),
      note:
        renterDensityPercent !== null && medianHouseholdIncome !== null
          ? `${renterDensityPercent}% renters | ${fmtUsd(medianHouseholdIncome)} median HHI`
          : 'Census tract pending live location scan',
    },
    {
      code: 'B',
      label: 'Building & Street Visibility',
      maxPoints: 18,
      estimatedPoints: Math.round(18 * scoreRatio),
      note: 'Verify drive-by signage, parking & exterior lighting',
    },
    {
      code: 'E',
      label: 'Equipment Mix & Age',
      maxPoints: 15,
      estimatedPoints: Math.round(15 * scoreRatio),
      note:
        bovInput?.totalMachines && bovInput.totalMachines > 0
          ? `${bovInput.totalMachines} machines entered; verify serial plates`
          : 'Machine audit Not provided — verify serial plates & CapEx',
    },
    {
      code: 'N',
      label: 'Numbers & SBA Coverage',
      maxPoints: 15,
      estimatedPoints: packetReady ? Math.round(15 * scoreRatio) : 0,
      note: packetReady
        ? `${fmtUsd(annualSde)} recast SDE (${dscrRatio > 0 ? `${dscrRatio.toFixed(2)}x DSCR` : 'verify financing'})`
        : 'Not provided — enter gross revenue & SDE',
    },
    {
      code: 'L',
      label: underwritingMode === 'business_and_building_clean_exit' ? 'Real Estate & Clean Exit' : 'Lease Control (10+ Yrs)',
      maxPoints: 12,
      estimatedPoints: Math.round(12 * scoreRatio),
      note:
        underwritingMode === 'business_and_building_clean_exit'
          ? 'Separate building NOI/MAI appraisal + Phase I ESA required'
          : rentToRevenuePercent > 25
            ? `FLAG: Rent burden ${rentToRevenuePercent.toFixed(1)}% (>25%); verify lease options`
            : 'Confirm transferable renewal options <=20% rent',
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
      estimatedPoints:
        competitorsWithin1_5Miles === null
          ? Math.round(8 * scoreRatio)
          : Math.max(
              2,
              Math.min(8, competitorsWithin1_5Miles <= 2 ? 7 : competitorsWithin1_5Miles <= 4 ? 5 : 3)
            ),
      note:
        competitorsWithin1_5Miles === null
          ? 'Rivals not scanned yet; run live CLEANBI competitor map'
          : `${competitorsWithin1_5Miles} rivals within 1.5 miles`,
    },
  ];

  // Executive Verdict — strictly mode-aware and zero-invention
  let executiveVerdict: string;
  if (!packetReady) {
    executiveVerdict = `ENTER THIS STORE'S NUMBERS TO VALUE IT: Valuation, DSCR, and offer ladder are locked until required inputs are entered (${missingRequiredInputs.join(', ')}). No default or example financials are substituted.`;
  } else if (underwritingMode === 'business_and_building_clean_exit') {
    const minNote = sellerMinimumPrice ? ` Seller minimum ${fmtUsd(sellerMinimumPrice)}${noSellerFinancing ? ' (no seller financing)' : ''}.` : '';
    executiveVerdict = `Clean Exit (Business + Building): Business Bucket ${fmtUsd(businessBucketValue)} (${adjustedMultiple.toFixed(2)}x SDE) + Building Bucket ${buildingBucketValue > 0 ? fmtUsd(buildingBucketValue) : 'Not provided (MAI appraisal owed)'} = ${fmtUsd(valuationMid)} combined.${minNote} Zero rent double-counting.`;
  } else if (rentToRevenuePercent > 25) {
    executiveVerdict = `High Rent Burden (${rentToRevenuePercent.toFixed(1)}%): CLEANBI ${cleanbiGrade} (${cleanbiScore}/100), Band ${multipleBandLabel} (${fmtUsd(valuationLow)}-${fmtUsd(valuationHigh)}). Confidence ${dataConfidencePercent}% (${explainableConfidence.tierLabel}) — verify water bills, tax returns & lease before binding LOI.`;
  } else if (dscrRatio >= 1.25 && cleanbiScore >= 70) {
    executiveVerdict = `Bankable Target: CLEANBI ${cleanbiGrade} (${cleanbiScore}/100), ${dscrRatio.toFixed(2)}x DSCR, Band ${multipleBandLabel} (${fmtUsd(valuationLow)}-${fmtUsd(valuationHigh)}). Confidence ${dataConfidencePercent}% — verify 4506-C tax returns and metered water bills.`;
  } else {
    executiveVerdict = `Discipline Required: CLEANBI ${cleanbiGrade} (${cleanbiScore}/100), ${dscrRatio.toFixed(2)}x DSCR, Band ${multipleBandLabel} (${fmtUsd(valuationLow)}-${fmtUsd(valuationHigh)}). Confidence ${dataConfidencePercent}% — verify water bills, P&L, and lease terms before issuing LOI.`;
  }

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
    packetReady,
    missingRequiredInputs,
    isExample,
    exampleLabel,
    underwritingMode,
    underwritingModeLabel,
    multipleBandLabel,
    businessBucketValue,
    buildingBucketValue,
    sellerMinimumPrice,
    noSellerFinancing,
    sourceDisagreementNote,
    explainableConfidence,
    waterAuditStatusLabel,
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
const ROSE: [number, number, number] = [178 / 255, 34 / 255, 52 / 255];
const AMBER_DARK: [number, number, number] = [146 / 255, 64 / 255, 14 / 255];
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
  page.rect(0, 724, 612, 68, NAVY);
  page.rect(0, 721, 612, 3, COPPER);
  const topLeftHeader = payload.isExample
    ? 'WASHBIZHUB.COM  |  EXAMPLE STORE (SAMPLE DATA) UNDERWRITING PACKET'
    : 'WASHBIZHUB.COM  |  LENDER-READY UNDERWRITING PACKET';
  page.text(36, 774, topLeftHeader, {
    font: 'F2',
    size: 10.2,
    rgb: COPPER,
  });
  page.text(36, 756, pageTitle, { font: 'F2', size: 12.5, rgb: WHITE });
  const addrPrefix = payload.isExample ? '[EXAMPLE] ' : '';
  page.text(36, 742, `Subject: ${`${addrPrefix}${payload.propertyAddress}`.slice(0, 72)}`, {
    font: 'F1',
    size: 8.2,
    rgb: [0.82, 0.87, 0.94],
  });
  page.text(36, 730, `MODE: ${payload.underwritingModeLabel.toUpperCase()}`, {
    font: 'F2',
    size: 7.8,
    rgb: TEAL,
  });

  page.text(476, 774, `Date: ${payload.generatedDateDisplay}`, {
    font: 'F3',
    size: 8.2,
    rgb: [0.82, 0.87, 0.94],
  });
  page.text(496, 756, `Page ${pageNumber} of 3`, {
    font: 'F2',
    size: 9.2,
    rgb: TEAL,
  });
  page.text(468, 730, `Confidence: ${payload.dataConfidencePercent}%`, {
    font: 'F3',
    size: 8.0,
    rgb: COPPER,
  });

  // Bottom branding & disclaimer footer
  page.line(36, 60, 576, 60, BORDER_LIGHT, 0.8);
  page.text(36, 49, payload.brandingFooter, {
    font: 'F2',
    size: 7.3,
    rgb: NAVY_MID,
  });
  const disclaimerLines = wrapText(payload.disclaimer, 112).slice(0, 4);
  disclaimerLines.forEach((line, idx) => {
    page.text(36, 39 - idx * 7.5, line, {
      font: 'F1',
      size: 6.3,
      rgb: SLATE_MUTED,
    });
  });
}

function buildPage1(payload: UnderwritingPdfPayload): string {
  const p = new PdfPageCanvas();
  drawPageChrome(p, payload, 1, 'Page 1: Executive Deal Summary & CLEANBI(TM) Scorecard');

  // Top Scorecard Strip (3 Cards)
  // Card 1: CLEANBI Grade
  p.rect(36, 630, 174, 80, NAVY, COPPER, 1.2);
  p.text(48, 695, 'CLEANBI(TM) LOCATION GRADE', { font: 'F2', size: 7.8, rgb: COPPER });
  p.text(48, 663, payload.cleanbiScore > 0 ? `${payload.cleanbiGrade}   ${payload.cleanbiScore}/100` : 'Pending Scan', {
    font: 'F2',
    size: payload.cleanbiScore > 0 ? 20 : 14,
    rgb: WHITE,
  });
  p.text(48, 642, payload.cleanbiLabel.slice(0, 34), {
    font: 'F1',
    size: 7.5,
    rgb: [0.8, 0.9, 0.9],
  });

  // Card 2: Implied Valuation (or Gated Message)
  p.rect(219, 630, 174, 80, BG_SOFT, BORDER_LIGHT);
  p.text(
    231,
    695,
    payload.underwritingMode === 'business_and_building_clean_exit'
      ? 'CLEAN EXIT COMBINED VALUE'
      : 'IMPLIED FAIR MARKET VALUE',
    { font: 'F2', size: 7.8, rgb: SLATE_MUTED }
  );
  if (payload.packetReady) {
    p.text(231, 664, fmtUsd(payload.valuationMid), { font: 'F2', size: 18, rgb: NAVY });
    p.text(
      231,
      648,
      `Range ${fmtUsd(payload.valuationLow)} - ${fmtUsd(payload.valuationHigh)}`,
      { font: 'F3', size: 7.4, rgb: SLATE_DARK }
    );
    p.text(231, 637, payload.valuationMethodLabel.slice(0, 34), {
      font: 'F1',
      size: 7.2,
      rgb: SLATE_MUTED,
    });
  } else {
    p.text(231, 666, 'Enter Store Numbers', { font: 'F2', size: 13.5, rgb: ROSE });
    p.text(231, 648, 'Valuation locked until', { font: 'F1', size: 7.5, rgb: SLATE_DARK });
    p.text(231, 637, 'core inputs are entered', { font: 'F1', size: 7.5, rgb: SLATE_MUTED });
  }

  // Card 3: Explainable Confidence
  p.rect(402, 630, 174, 80, BG_SOFT, BORDER_LIGHT);
  p.text(414, 695, 'EXPLAINABLE CONFIDENCE', { font: 'F2', size: 7.8, rgb: SLATE_MUTED });
  p.text(414, 664, `${payload.dataConfidencePercent}% (${payload.explainableConfidence.tierLabel})`, {
    font: 'F2',
    size: 16.5,
    rgb: payload.dataConfidencePercent >= 80 ? EMERALD : payload.dataConfidencePercent >= 50 ? NAVY_MID : ROSE,
  });
  p.text(414, 646, `Mode: ${payload.underwritingModeLabel.slice(0, 28)}`, {
    font: 'F1',
    size: 7.2,
    rgb: SLATE_DARK,
  });
  p.text(
    414,
    636,
    `${payload.explainableConfidence.whatWouldMakeThisStronger.length} optional box(es) open`,
    { font: 'F1', size: 7.1, rgb: SLATE_MUTED }
  );

  // Executive Verdict Box (with Source Spread warning if applicable)
  p.rect(36, 566, 540, 56, payload.packetReady ? [0.98, 0.96, 0.91] : [0.99, 0.94, 0.94], payload.packetReady ? COPPER : ROSE, 0.9);
  p.text(
    48,
    608,
    payload.packetReady ? 'EXECUTIVE UNDERWRITING VERDICT' : 'ACTION REQUIRED — ENTER THIS STORE\'S NUMBERS TO VALUE IT',
    { font: 'F2', size: 8.2, rgb: payload.packetReady ? NAVY : ROSE }
  );
  const verdictText = payload.sourceDisagreementNote
    ? `${payload.executiveVerdict} SOURCE SPREAD FLAG: ${payload.sourceDisagreementNote}`
    : payload.executiveVerdict;
  wrapText(verdictText, 98)
    .slice(0, 3)
    .forEach((line, idx) => {
      p.text(48, 595 - idx * 10.5, line, { font: 'F1', size: 8.3, rgb: SLATE_DARK });
    });

  // Middle Section: Mode-Specific Valuation Buckets / Offer Ladder / Missing Inputs Gate
  if (!payload.packetReady) {
    p.text(36, 546, 'MISSING REQUIRED STORE INPUTS (ZERO INVENTED DEFAULTS)', {
      font: 'F2',
      size: 9.5,
      rgb: ROSE,
    });
    p.line(36, 541, 576, 541, ROSE, 1);
    p.rect(36, 470, 540, 64, [0.99, 0.96, 0.96], ROSE, 0.8);
    p.text(48, 518, 'Required before valuing or generating SBA DSCR / offer bands:', {
      font: 'F2',
      size: 8.5,
      rgb: NAVY,
    });
    const missingLine = payload.missingRequiredInputs.join('  |  ') || 'Address, Gross Revenue, SDE, Rent/Building Mode';
    wrapText(missingLine, 94)
      .slice(0, 2)
      .forEach((line, idx) => {
        p.text(48, 502 - idx * 12, line, { font: 'F3', size: 8.2, rgb: ROSE });
      });
    p.text(48, 478, 'Optional diligence boxes (water bills, P&L, lease/building, machines) are never required and never guessed.', {
      font: 'F1',
      size: 7.5,
      rgb: SLATE_MUTED,
    });
  } else if (payload.underwritingMode === 'business_and_building_clean_exit') {
    p.text(36, 546, 'CLEAN EXIT BUCKET SEPARATION — BUSINESS VS. BUILDING (NO DOUBLE-COUNTING)', {
      font: 'F2',
      size: 9.2,
      rgb: NAVY,
    });
    p.line(36, 541, 576, 541, COPPER, 1);
    const cleanCards = [
      {
        title: '1. BUSINESS BUCKET (OPERATING)',
        amount: fmtUsd(payload.businessBucketValue),
        sub: `Band ${payload.multipleBandLabel} | After market rent`,
        bg: BG_SOFT,
        accent: NAVY_MID,
      },
      {
        title: '2. BUILDING BUCKET (REAL ESTATE)',
        amount: payload.buildingBucketValue > 0 ? fmtUsd(payload.buildingBucketValue) : 'Not provided',
        sub: 'MAI Appraisal & Phase I ESA required',
        bg: [0.92, 0.98, 0.95] as [number, number, number],
        accent: EMERALD,
      },
      {
        title: '3. SELLER EXIT TERMS',
        amount: payload.sellerMinimumPrice ? fmtUsd(payload.sellerMinimumPrice) : fmtUsd(payload.valuationMid),
        sub: payload.noSellerFinancing
          ? 'Min exit | No seller financing'
          : payload.sellerMinimumPrice
            ? 'Seller stated minimum exit price'
            : 'Combined Business + Building total',
        bg: [0.98, 0.96, 0.91] as [number, number, number],
        accent: AMBER_DARK,
      },
    ];
    cleanCards.forEach((card, i) => {
      const x = 36 + i * 184;
      p.rect(x, 470, 172, 64, card.bg, BORDER_LIGHT);
      p.text(x + 10, 518, card.title, { font: 'F2', size: 7.3, rgb: card.accent });
      p.text(x + 10, 496, card.amount, { font: 'F2', size: 15, rgb: NAVY });
      p.text(x + 10, 480, card.sub.slice(0, 34), { font: 'F1', size: 7.1, rgb: SLATE_MUTED });
    });
  } else {
    p.text(36, 546, 'RECOMMENDED OFFER LADDER & VALUATION BANDS', {
      font: 'F2',
      size: 9.5,
      rgb: NAVY,
    });
    p.line(36, 541, 576, 541, COPPER, 1);

    const ladder = [
      {
        title: 'OPENING OFFER (ANCHOR)',
        amount: fmtUsd(payload.openingOffer),
        sub: 'Pricing discipline / audit buffer',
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
        accent: ROSE,
      },
    ];

    ladder.forEach((card, i) => {
      const x = 36 + i * 184;
      p.rect(x, 470, 172, 64, card.bg, BORDER_LIGHT);
      p.text(x + 10, 518, card.title, { font: 'F2', size: 7.5, rgb: card.accent });
      p.text(x + 10, 496, card.amount, { font: 'F2', size: 15.5, rgb: NAVY });
      p.text(x + 10, 480, card.sub, { font: 'F1', size: 7.3, rgb: SLATE_MUTED });
    });
  }

  p.text(
    36,
    458,
    'Compliance: Formal listing agreements, LOIs, and final offers routed through Grand Stage Exits require managing principal review and signature.',
    { font: 'F1', size: 6.9, rgb: SLATE_MUTED }
  );

  // Explainable Confidence Plain-English Box (Page 1)
  p.rect(36, 392, 540, 60, [0.96, 0.98, 1.0], NAVY_MID, 0.8);
  p.text(
    48,
    439,
    `WHY CONFIDENCE IS ${payload.explainableConfidence.scorePct}% (${payload.explainableConfidence.tierLabel.toUpperCase()}) — PLAIN-ENGLISH EXPLANATION`,
    { font: 'F2', size: 7.8, rgb: NAVY }
  );
  wrapText(payload.explainableConfidence.plainEnglishSummary, 102)
    .slice(0, 3)
    .forEach((line, idx) => {
      p.text(48, 425 - idx * 10.5, line, { font: 'F1', size: 7.8, rgb: SLATE_DARK });
    });

  // 7-Factor 100-Point CLEANBI Scorecard Breakdown Table
  p.text(36, 376, '7-FACTOR CLEANBI(TM) 100-POINT SCORECARD BREAKDOWN', {
    font: 'F2',
    size: 9.2,
    rgb: NAVY,
  });
  p.line(36, 371, 576, 371, COPPER, 1);

  p.rect(36, 350, 540, 18, NAVY);
  p.text(44, 356, 'Code', { font: 'F2', size: 7.8, rgb: WHITE });
  p.text(80, 356, 'Underwriting Factor', { font: 'F2', size: 7.8, rgb: WHITE });
  p.text(252, 356, 'Score', { font: 'F2', size: 7.8, rgb: WHITE });
  p.text(314, 356, 'Audit Notes & Verification', { font: 'F2', size: 7.8, rgb: WHITE });

  payload.scoreFactors.forEach((factor, idx) => {
    const rowY = 326 - idx * 24;
    p.rect(36, rowY, 540, 22, idx % 2 === 0 ? WHITE : BG_SOFT, BORDER_LIGHT, 0.4);
    p.text(48, rowY + 7, factor.code, { font: 'F2', size: 8.5, rgb: NAVY_MID });
    p.text(80, rowY + 7, factor.label, { font: 'F2', size: 8, rgb: SLATE_DARK });
    p.text(252, rowY + 7, `${factor.estimatedPoints} / ${factor.maxPoints}`, {
      font: 'F3',
      size: 8,
      rgb: NAVY,
    });
    p.text(314, rowY + 7, factor.note.slice(0, 52), {
      font: 'F1',
      size: 7.5,
      rgb: SLATE_MUTED,
    });
  });

  // Bottom Deal Financial Snapshot Bar on Page 1
  p.rect(36, 74, 540, 74, BG_SOFT, BORDER_LIGHT);
  p.text(48, 134, `DEAL FINANCIAL SNAPSHOT (${payload.underwritingModeLabel.toUpperCase()})`, {
    font: 'F2',
    size: 8.2,
    rgb: NAVY,
  });
  const snapPairs = [
    [
      payload.underwritingMode === 'business_and_building_clean_exit' ? 'Seller Minimum:' : 'Asking Price:',
      payload.underwritingMode === 'business_and_building_clean_exit'
        ? payload.sellerMinimumPrice
          ? fmtUsd(payload.sellerMinimumPrice)
          : 'Not provided'
        : payload.askingPrice > 0
          ? fmtUsd(payload.askingPrice)
          : 'Not provided',
    ],
    ['Entered Gross:', payload.annualGrossRevenue > 0 ? fmtUsd(payload.annualGrossRevenue) : 'Not provided'],
    ['Recast SDE:', payload.packetReady && payload.annualSde > 0 ? fmtUsd(payload.annualSde) : 'Not provided'],
    ['SBA 7(a) DSCR:', payload.packetReady && payload.dscrRatio > 0 ? `${payload.dscrRatio.toFixed(2)}x` : 'Not provided'],
    [
      'Rent-to-Revenue:',
      payload.underwritingMode === 'business_and_building_clean_exit'
        ? 'RE Separate'
        : payload.rentToRevenuePercent > 0
          ? fmtPct(payload.rentToRevenuePercent)
          : 'Not provided',
    ],
    [
      'Water Audit:',
      payload.waterAuditIncluded
        ? `${payload.waterBilledGallonsMonthly.toLocaleString('en-US')} gal/mo`
        : 'Not provided',
    ],
  ];
  snapPairs.forEach(([label, val], idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 48 + col * 176;
    const y = 114 - row * 22;
    p.text(x, y, label, { font: 'F1', size: 7.8, rgb: SLATE_MUTED });
    p.text(x + 82, y, val, { font: 'F3', size: 8.2, rgb: NAVY });
  });

  return p.toStream();
}

function buildPage2(payload: UnderwritingPdfPayload): string {
  const p = new PdfPageCanvas();
  drawPageChrome(p, payload, 2, 'Page 2: Demographics, Utilities, Water Audit & Evidence Lists');

  // Section 1: U.S. Census Tract Demographics
  p.text(36, 702, '1. U.S. CENSUS TRACT DEMOGRAPHICS (1.5-MILE TRADE CORRIDOR)', {
    font: 'F2',
    size: 9.2,
    rgb: NAVY,
  });
  p.line(36, 697, 576, 697, COPPER, 1);

  const demoCards = [
    {
      label: 'RENTER DENSITY',
      value: payload.renterDensityPercent !== null ? `${payload.renterDensityPercent}%` : 'Not provided',
      note:
        payload.renterDensityPercent === null
          ? 'Run live CLEANBI scan'
          : payload.renterDensityPercent >= 45
            ? 'Strong core self-serve demand'
            : 'Consider WDF / Pickup upside',
    },
    {
      label: 'MEDIAN HOUSEHOLD INCOME',
      value: payload.medianHouseholdIncome !== null ? fmtUsd(payload.medianHouseholdIncome) : 'Not provided',
      note:
        payload.medianHouseholdIncome === null
          ? 'Run live CLEANBI scan'
          : payload.medianHouseholdIncome <= 70_000
            ? 'Classic self-serve sweet spot'
            : 'Premium vend & WDF corridor',
    },
    {
      label: 'HOUSEHOLDS / RIVAL COUNT',
      value: `${payload.totalHouseholds ? payload.totalHouseholds.toLocaleString('en-US') : 'Tract'} / ${
        payload.competitorsWithin1_5Miles === null ? 'Pending scan' : `${payload.competitorsWithin1_5Miles} Rivals`
      }`,
      note: 'Self-serve rivals inside 1.5 miles',
    },
  ];
  demoCards.forEach((c, i) => {
    const x = 36 + i * 184;
    p.rect(x, 636, 172, 54, BG_SOFT, BORDER_LIGHT);
    p.text(x + 10, 676, c.label, { font: 'F2', size: 7.2, rgb: SLATE_MUTED });
    p.text(x + 10, 657, c.value.slice(0, 22), { font: 'F2', size: 11.5, rgb: NAVY });
    p.text(x + 10, 643, c.note.slice(0, 32), { font: 'F1', size: 7.0, rgb: SLATE_MUTED });
  });
  p.text(36, 624, `Source: ${payload.censusSourceLabel}`, {
    font: 'F1',
    size: 7.2,
    rgb: SLATE_MUTED,
  });

  // Section 2: U.S. EIA Commercial Utility Benchmarks
  p.text(36, 604, '2. U.S. EIA COMMERCIAL UTILITY BENCHMARKS', {
    font: 'F2',
    size: 9.2,
    rgb: NAVY,
  });
  p.line(36, 599, 576, 599, COPPER, 1);

  const elecText =
    payload.eiaElectricRateCentsKwh !== null
      ? `$${(payload.eiaElectricRateCentsKwh / 100).toFixed(3)} / kWh (${payload.eiaElectricRateCentsKwh.toFixed(2)} c/kWh)`
      : 'Not provided (run live EIA feed)';
  const gasText =
    payload.eiaGasRateDollarsMcf !== null
      ? `$${payload.eiaGasRateDollarsMcf.toFixed(2)} / Mcf`
      : 'Not provided (run live EIA feed)';

  p.rect(36, 548, 264, 44, BG_SOFT, BORDER_LIGHT);
  p.text(48, 579, `COMMERCIAL ELECTRIC (${payload.eiaStateCode})`, {
    font: 'F2',
    size: 7.2,
    rgb: SLATE_MUTED,
  });
  p.text(48, 562, elecText, { font: 'F3', size: 9.5, rgb: NAVY });

  p.rect(312, 548, 264, 44, BG_SOFT, BORDER_LIGHT);
  p.text(324, 579, `COMMERCIAL NATURAL GAS (${payload.eiaStateCode})`, {
    font: 'F2',
    size: 7.2,
    rgb: SLATE_MUTED,
  });
  p.text(324, 562, gasText, { font: 'F3', size: 9.5, rgb: NAVY });
  p.text(36, 536, `Source: ${payload.eiaSourceLabel}`, {
    font: 'F1',
    size: 7.2,
    rgb: SLATE_MUTED,
  });

  // Section 3: Water-Bill P&L Revenue Audit Math (STRICT GATING)
  p.text(36, 516, '3. WATER-BILL REVENUE AUDIT (METERED BILLS ONLY — NEVER INVENTED)', {
    font: 'F2',
    size: 9.2,
    rgb: NAVY,
  });
  p.line(36, 511, 576, 511, COPPER, 1);

  p.rect(36, 442, 540, 62, WHITE, payload.waterAuditIncluded ? EMERALD : AMBER_DARK, 0.8);
  if (payload.waterAuditIncluded) {
    p.text(48, 490, 'METERED WATER-BILL AUDIT ACTIVE (6% Restroom / Loss Deduction Applied)', {
      font: 'F2',
      size: 8.2,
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
      const y = 474 - row * 12.5;
      p.text(x, y, label, { font: 'F1', size: 7.6, rgb: SLATE_MUTED });
      p.text(x + 148, y, val, { font: 'F3', size: 8.0, rgb: NAVY });
    });
  } else {
    p.text(48, 488, `WATER AUDIT STATUS: ${payload.waterAuditStatusLabel.toUpperCase()}`, {
      font: 'F2',
      size: 8.6,
      rgb: AMBER_DARK,
    });
    p.text(
      48,
      472,
      'No metered water/sewer bills or gallons were entered for this address. Zero implied wash turns, revenue, or variance are calculated.',
      { font: 'F1', size: 7.7, rgb: SLATE_DARK }
    );
    p.text(
      48,
      457,
      `Store Utility Ratio: ${payload.utilityToRevenuePercent !== null ? fmtPct(payload.utilityToRevenuePercent) : 'Not provided'} | Collect 12-24 mos municipal water bills (+12% confidence) before closing.`,
      { font: 'F1', size: 7.5, rgb: SLATE_MUTED }
    );
  }

  // Section 4: Mandatory Two Lists — 1. What We Used & 2. What Would Make This Stronger
  p.text(36, 422, '4. EVIDENCE LEDGER — WHAT WE USED vs. WHAT WOULD MAKE THIS STRONGER', {
    font: 'F2',
    size: 9.2,
    rgb: NAVY,
  });
  p.line(36, 417, 576, 417, COPPER, 1);

  // Left Column: 1. What we used
  p.rect(36, 250, 264, 160, BG_SOFT, BORDER_LIGHT, 0.7);
  p.rect(36, 392, 264, 18, NAVY);
  p.text(44, 398, '1. WHAT WE USED (ENTERED INPUTS & DATE)', { font: 'F2', size: 7.5, rgb: COPPER });
  payload.explainableConfidence.whatWeUsed.slice(0, 7).forEach((item, idx) => {
    const y = 378 - idx * 18;
    p.text(44, y, `${item.label}: ${item.value}`.slice(0, 44), { font: 'F2', size: 7.1, rgb: NAVY });
    p.text(44, y - 8, `${item.source} (${item.date})`.slice(0, 46), { font: 'F1', size: 6.4, rgb: SLATE_MUTED });
  });

  // Right Column: 2. What would make this stronger
  p.rect(312, 250, 264, 160, [0.99, 0.96, 0.94], AMBER_DARK, 0.7);
  p.rect(312, 392, 264, 18, AMBER_DARK);
  p.text(320, 398, '2. WHAT WOULD MAKE THIS STRONGER (+% IMPACT)', { font: 'F2', size: 7.4, rgb: WHITE });
  if (payload.explainableConfidence.whatWouldMakeThisStronger.length === 0) {
    p.text(320, 372, 'All optional verification boxes provided (96% confidence — the digital maximum; 100% requires a physical site inspection and a certified bank appraisal).', {
      font: 'F2',
      size: 7.8,
      rgb: EMERALD,
    });
  } else {
    payload.explainableConfidence.whatWouldMakeThisStronger.slice(0, 7).forEach((item, idx) => {
      const y = 378 - idx * 18;
      p.text(320, y, `[+${item.impactPct}%] ${item.label}`.slice(0, 44), { font: 'F2', size: 7.1, rgb: ROSE });
      p.text(320, y - 8, item.plainEnglishWhy.slice(0, 48), { font: 'F1', size: 6.4, rgb: SLATE_DARK });
    });
  }

  // Section 5: Top Nearby Competitors Table
  p.text(36, 232, '5. TOP NEARBY SELF-SERVE COMPETITORS (GOOGLE PLACES RECON)', {
    font: 'F2',
    size: 9.2,
    rgb: NAVY,
  });
  p.line(36, 227, 576, 227, COPPER, 1);

  p.rect(36, 206, 540, 18, NAVY);
  p.text(44, 212, 'Competitor Name', { font: 'F2', size: 7.6, rgb: WHITE });
  p.text(220, 212, 'Street Address', { font: 'F2', size: 7.6, rgb: WHITE });
  p.text(444, 212, 'Dist.', { font: 'F2', size: 7.6, rgb: WHITE });
  p.text(496, 212, 'Google Rating', { font: 'F2', size: 7.6, rgb: WHITE });

  if (payload.competitors.length === 0) {
    p.rect(36, 164, 540, 40, BG_SOFT, BORDER_LIGHT);
    p.text(
      48,
      188,
      payload.competitorsWithin1_5Miles === null
        ? 'Competitors have not been scanned for this address yet (Not provided).'
        : `No individual rival pins captured in session (${payload.competitorsWithin1_5Miles} counted within 1.5 mi).`,
      { font: 'F2', size: 8.0, rgb: NAVY }
    );
    p.text(
      48,
      174,
      'Run the live CLEANBI(TM) Competitor Map on WashBizHub.com to secret-shop nearby rivals.',
      { font: 'F1', size: 7.6, rgb: SLATE_MUTED }
    );
  } else {
    payload.competitors.slice(0, 5).forEach((comp, idx) => {
      const rowY = 184 - idx * 22;
      p.rect(36, rowY, 540, 20, idx % 2 === 0 ? WHITE : BG_SOFT, BORDER_LIGHT, 0.4);
      p.text(44, rowY + 6, comp.name.slice(0, 30), { font: 'F2', size: 7.6, rgb: NAVY });
      p.text(220, rowY + 6, comp.address.slice(0, 40), { font: 'F1', size: 7.3, rgb: SLATE_MUTED });
      p.text(444, rowY + 6, `${comp.distanceMiles.toFixed(2)} mi`, {
        font: 'F3',
        size: 7.6,
        rgb: NAVY_MID,
      });
      const ratingStr =
        comp.rating !== null
          ? `${comp.rating.toFixed(1)}* (${comp.reviewCount ?? 0})`
          : 'Unrated';
      p.text(496, rowY + 6, ratingStr, { font: 'F3', size: 7.6, rgb: SLATE_DARK });
    });
  }

  return p.toStream();
}

function buildPage3(payload: UnderwritingPdfPayload): string {
  const p = new PdfPageCanvas();
  drawPageChrome(p, payload, 3, 'Page 3: SBA 7(a) DSCR, Cash-Flow Guardrails & 45-Point Checklist');

  // Section 1: SBA 7(a) DSCR & Guardrails
  p.text(36, 700, `1. SBA 7(a) DSCR COVERAGE & GUARDRAILS — ${payload.underwritingModeLabel.toUpperCase()}`, {
    font: 'F2',
    size: 9.2,
    rgb: NAVY,
  });
  p.line(36, 695, 576, 695, COPPER, 1);

  // Left Box: P&L & Coverage
  p.rect(36, 560, 264, 126, BG_SOFT, BORDER_LIGHT);
  p.text(48, 670, 'DEAL EARNINGS & SBA 1.25x CHECK', { font: 'F2', size: 8, rgb: NAVY_MID });
  const leftMetrics: Array<[string, string]> =
    payload.underwritingMode === 'business_and_building_clean_exit'
      ? [
          ['Business Bucket:', payload.packetReady ? fmtUsd(payload.businessBucketValue) : 'Not provided'],
          ['Building Bucket (RE):', payload.buildingBucketValue > 0 ? fmtUsd(payload.buildingBucketValue) : 'Not provided'],
          ['Seller Minimum:', payload.sellerMinimumPrice ? fmtUsd(payload.sellerMinimumPrice) : 'Not provided'],
          ['Seller Financing:', payload.noSellerFinancing ? 'None (Clean Exit)' : 'Open / TBD'],
          ['Annual Gross Revenue:', payload.annualGrossRevenue > 0 ? fmtUsd(payload.annualGrossRevenue) : 'Not provided'],
          ['Recast Business SDE:', payload.packetReady && payload.annualSde > 0 ? fmtUsd(payload.annualSde) : 'Not provided'],
          ['SBA 7(a) DSCR Ratio:', payload.packetReady && payload.dscrRatio > 0 ? `${payload.dscrRatio.toFixed(2)}x` : 'Not provided'],
          ['Utility Ratio:', payload.utilityToRevenuePercent !== null ? fmtPct(payload.utilityToRevenuePercent) : 'Not provided'],
        ]
      : [
          ['Asking Price:', payload.askingPrice > 0 ? fmtUsd(payload.askingPrice) : 'Not provided'],
          ['Annual Gross Revenue:', payload.annualGrossRevenue > 0 ? fmtUsd(payload.annualGrossRevenue) : 'Not provided'],
          ['Recast Annual SDE:', payload.packetReady && payload.annualSde > 0 ? fmtUsd(payload.annualSde) : 'Not provided'],
          ['Annual EBITDA:', payload.packetReady && payload.annualEbitda > 0 ? fmtUsd(payload.annualEbitda) : 'Not provided'],
          ['Monthly Debt Service:', payload.packetReady && payload.monthlyDebtService > 0 ? `${fmtUsd(payload.monthlyDebtService)} / mo` : 'Not provided'],
          ['Year-1 Net Cash Flow:', payload.packetReady ? `${fmtUsd(payload.year1NetCashFlow)} / yr` : 'Not provided'],
          ['SBA 7(a) DSCR Ratio:', payload.packetReady && payload.dscrRatio > 0 ? `${payload.dscrRatio.toFixed(2)}x` : 'Not provided'],
          [
            'Rent-to-Revenue:',
            payload.rentToRevenuePercent > 0
              ? `${fmtPct(payload.rentToRevenuePercent)} (${payload.rentGuardrailStatus.split(' ')[0]})`
              : 'Not provided',
          ],
        ];
  leftMetrics.forEach(([lbl, val], idx) => {
    const y = 652 - idx * 12.2;
    p.text(48, y, lbl, { font: 'F1', size: 7.7, rgb: SLATE_MUTED });
    p.text(172, y, val.slice(0, 22), { font: 'F3', size: 7.9, rgb: NAVY });
  });

  // Right Box: True Cash to Close
  p.rect(312, 560, 264, 126, NAVY, COPPER, 1);
  p.text(324, 670, 'TRUE CASH TO CLOSE BREAKDOWN', { font: 'F2', size: 8, rgb: COPPER });
  const rightMetrics: Array<[string, string]> = payload.packetReady
    ? [
        ['Buyer Down Payment:', fmtUsd(payload.downPayment)],
        ['SBA Guarantee Fee (~3%):', fmtUsd(payload.sbaGuaranteeFee)],
        ['Escrow / Legal / Closing:', fmtUsd(payload.closingCosts)],
        ['Coin Float & Working Cap.:', fmtUsd(payload.workingCapitalReserve)],
      ]
    : [
        ['Buyer Down Payment:', 'Not provided'],
        ['SBA Guarantee Fee (~3%):', 'Not provided'],
        ['Escrow / Legal / Closing:', 'Not provided'],
        ['Coin Float & Working Cap.:', 'Not provided'],
      ];
  rightMetrics.forEach(([lbl, val], idx) => {
    const y = 648 - idx * 16;
    p.text(324, y, lbl, { font: 'F1', size: 8.2, rgb: [0.82, 0.87, 0.94] });
    p.text(482, y, val, { font: 'F3', size: 8.6, rgb: WHITE });
  });
  p.line(324, 594, 564, 594, COPPER, 0.8);
  p.text(324, 578, 'TOTAL TRUE CASH TO CLOSE:', { font: 'F2', size: 8.5, rgb: COPPER });
  p.text(476, 578, payload.packetReady ? fmtUsd(payload.trueCashToClose) : 'Locked', {
    font: 'F2',
    size: 10.8,
    rgb: WHITE,
  });
  p.text(
    324,
    565,
    payload.packetReady
      ? `Est. CoC: ${fmtPct(payload.cashOnCashPercent)} | ${payload.dscrPassLabel.slice(0, 28)}`
      : 'Enter store numbers to unlock cash-to-close model',
    {
      font: 'F1',
      size: 7.1,
      rgb: TEAL,
    }
  );

  // Section 2: 45-Point Due-Diligence Checklist (5 Pillars)
  p.text(36, 540, '2. INSTITUTIONAL 45-POINT LAUNDROMAT DUE-DILIGENCE CHECKLIST', {
    font: 'F2',
    size: 9.5,
    rgb: NAVY,
  });
  p.line(36, 535, 576, 535, COPPER, 1);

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

  const offsets: number[] = [0];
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
 * Throws if `payload.packetReady` is false so incomplete/unentered stores never download fake PDFs.
 */
export function downloadUnderwritingPacketPdf(payload: UnderwritingPdfPayload): string {
  if (!payload.packetReady) {
    throw new Error(
      `Enter this store's required numbers before downloading the Underwriting Packet (${payload.missingRequiredInputs.join(', ')}).`
    );
  }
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
