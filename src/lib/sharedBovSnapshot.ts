import { doc, getDoc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { leaseBandToHumanLabel } from './gseCrmHandoff';
import type {
  BovDealStructure,
  BovEquipmentAgeBand,
  BovLeaseTermBand,
  BovRevenueVerification,
  BovValuationInput,
  BovValuationResult,
} from '../engines/bov-valuation-engine';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';

export const SHARED_BOV_COLLECTION = 'shared_bovs';
export const SHARED_BOV_TOKEN_PATTERN = /^bov_[a-f0-9]{36}$/;

export interface SharedBovForecastYear {
  yearNumber: number;
  label: string;
  conservativeRevenue: number;
  baseRevenue: number;
  upsideRevenue: number;
  projectedSdeBase: number;
  projectedExitValueBase: number;
}

export interface SharedBovPlaybookStep {
  horizon: string;
  priority: number;
  title: string;
  weakSpotDetected: string;
  actionPlan: string;
  estimatedCost: number;
  estimatedEquityLift: number;
}

export interface SharedBovAlert {
  severity: 'danger' | 'warning' | 'info';
  title: string;
  detail: string;
}

export interface SharedBovSnapshot {
  token: string;
  schemaVersion: number;
  locationLabel: string;
  dealStructure: BovDealStructure;
  leaseTermBand: BovLeaseTermBand;
  leaseTermLabel: string;
  equipmentAgeBand: BovEquipmentAgeBand;
  revenueVerification: BovRevenueVerification;
  annualGrossRevenue: number;
  sellerReportedSde: number;
  recastSde: number;
  annualRent: number;
  annualUtilities: number;
  rentToRevenuePct: number;
  utilityToRevenuePct: number;
  totalMachines: number;
  cleanbiGrade: string;
  cleanbiScore: number;
  baseMultiple: number;
  impliedMultiple: number;
  exitOptimizedMultiple: number;
  retoolCapexDeduction: number;
  realEstateValue: number;
  asIsLow: number;
  asIsTarget: number;
  asIsHigh: number;
  exitOptimizedLow: number;
  exitOptimizedTarget: number;
  exitOptimizedHigh: number;
  totalEquityUplift: number;
  maxSbaSupportableLoan: number;
  maxSbaSupportablePurchasePrice: number;
  dscrAtTargetPrice: number;
  sbaBankabilityScore: number;
  sbaBankabilityStatus: string;
  sbaBankabilityHeadline: string;
  asIsBuyerPoolPct: number;
  exitOptimizedBuyerPoolPct: number;
  worthRightNowSummary: string;
  afterFixesSummary: string;
  alerts: SharedBovAlert[];
  threeYearForecast: SharedBovForecastYear[];
  exitPlaybook: SharedBovPlaybookStep[];
  createdAtIso: string;
}

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function clampInt(val: number, min: number, max: number): number {
  return Math.round(clampNum(val, min, max));
}

function clampFloat(val: number, min: number, max: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(clampNum(val, min, max) * factor) / factor;
}

function clampStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const stripped = (val ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  const safe = stripped || fallback;
  return safe.slice(0, maxLen);
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

/**
 * Generates a 144-bit cryptographically random token (`bov_<36 hex chars>`).
 */
export function generateSharedBovToken(): string {
  const bytes = new Uint8Array(18);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure Web Crypto API unavailable for generating shared BOV token.');
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `bov_${hex}`;
}

export function isValidSharedBovToken(token: string | null | undefined): token is string {
  return typeof token === 'string' && SHARED_BOV_TOKEN_PATTERN.test(token);
}

/**
 * Builds deterministic 3-year revenue, cash flow, and valuation forecast rows
 * anchored to the store's live BOV gross revenue, CLEANBI grade, and upside levers.
 */
export function buildStoreThreeYearForecast(
  input: BovValuationInput,
  result: BovValuationResult
): SharedBovForecastYear[] {
  const baselineGross = Math.max(0, Math.round(input.annualGrossRevenue));
  const cleanbiLetter = String(result.cleanbiGrade).toUpperCase();
  const baseAnnualGrowth = cleanbiLetter.startsWith('A')
    ? 0.065
    : cleanbiLetter.startsWith('B')
      ? 0.045
      : 0.028;
  const conservativeAnnualGrowth = Math.max(0.015, baseAnnualGrowth - 0.025);
  const upsideAnnualGrowth = baseAnnualGrowth + 0.03;

  // Convert annualized SDE upside lift into implied top-line revenue expansion (ramped Y1 -> Y3)
  const sdeMargin =
    baselineGross > 0
      ? clampNum(result.sdeBreakdown.normalizedSde / baselineGross, 0.18, 0.55)
      : 0.32;
  const maxRevenueLiftRatio =
    baselineGross > 0 && result.upsideSimulator.totalAnnualSdeLiftUsd > 0
      ? clampNum((result.upsideSimulator.totalAnnualSdeLiftUsd / 0.72) / baselineGross, 0.02, 0.35)
      : 0;

  const currentYear = new Date().getFullYear();
  const ramps = [0.45, 0.85, 1.0] as const;

  return ([1, 2, 3] as const).map((yearNumber, idx) => {
    const conservativeRevenue = clampInt(
      baselineGross * Math.pow(1 + conservativeAnnualGrowth, yearNumber),
      0,
      100_000_000
    );
    const baseRevenue = clampInt(
      Math.max(
        conservativeRevenue,
        baselineGross * Math.pow(1 + baseAnnualGrowth, yearNumber) * (1 + maxRevenueLiftRatio * 0.3 * ramps[idx])
      ),
      0,
      100_000_000
    );
    const upsideRevenue = clampInt(
      Math.max(
        baseRevenue,
        baselineGross * Math.pow(1 + upsideAnnualGrowth, yearNumber) * (1 + maxRevenueLiftRatio * ramps[idx])
      ),
      0,
      100_000_000
    );

    const projectedSdeBase = clampInt(baseRevenue * sdeMargin, 0, 100_000_000);
    const projectedExitValueBase = clampInt(
      Math.max(
        0,
        projectedSdeBase * result.impliedMultiple - result.retoolCapexDeduction + result.realEstateValue
      ),
      0,
      100_000_000
    );

    return {
      yearNumber,
      label: `Year ${yearNumber} (${currentYear + yearNumber})`,
      conservativeRevenue,
      baseRevenue,
      upsideRevenue,
      projectedSdeBase,
      projectedExitValueBase,
    };
  });
}

/**
 * Normalizes the BOV exit roadmap into an explicit 90 / 180 / 365-Day Exit Playbook
 * so CPAs, partners, and SBA lenders see concrete pre-listing milestones.
 */
export function buildNinetyOneEightyThreeSixtyFivePlaybook(
  input: BovValuationInput,
  result: BovValuationResult
): SharedBovPlaybookStep[] {
  const horizons = ['90-Day Sprint', '180-Day Positioning', '365-Day Exit Execution'] as const;
  const fallbackSteps: SharedBovPlaybookStep[] = [
    {
      horizon: horizons[0],
      priority: 1,
      title: 'Financial & Utility Verification Package',
      weakSpotDetected: 'Underwriters discount unverified cash and incomplete P&L add-backs.',
      actionPlan:
        'Assemble 24 months of water/gas/electric bills, card processor statements, and CPA-reviewed add-back ledger to lock in full SBA 7(a) credit.',
      estimatedCost: 0,
      estimatedEquityLift: 0,
    },
    {
      horizon: horizons[1],
      priority: 2,
      title:
        input.dealStructure === 'business_and_real_estate'
          ? 'Building Appraisal & Environmental Verification'
          : 'Lease Assignment Runway & Occupancy Review',
      weakSpotDetected: 'SBA 7(a) buyers require verified lease runway (or MAI building appraisal) before underwriting.',
      actionPlan:
        input.dealStructure === 'business_and_real_estate'
          ? 'Obtain independent MAI commercial appraisal, Phase I ESA, and roof/HVAC documentation to substantiate the separate Building Bucket.'
          : 'Confirm landlord assignment language, NNN caps, and 10+ years of total lease runway.',
      estimatedCost: 0,
      estimatedEquityLift: 0,
    },
    {
      horizon: horizons[2],
      priority: 3,
      title: 'Confidential NDA Market Launch & Pre-Qualified Buyer Outreach',
      weakSpotDetected: 'Public listings trigger staff churn, landlord pushback, and lowball all-cash bids.',
      actionPlan:
        'Go to market strictly confidentially under NDA with Grand Stage Exits to pre-qualified SBA 7(a) and proof-of-funds buyers.',
      estimatedCost: 0,
      estimatedEquityLift: 0,
    },
  ];

  const mapped: SharedBovPlaybookStep[] = [];
  for (let i = 0; i < 3; i += 1) {
    const step = result.exitRoadmap[i];
    if (step) {
      mapped.push({
        horizon: horizons[i],
        priority: i + 1,
        title: clampStr(step.title, 140, fallbackSteps[i].title),
        weakSpotDetected: clampStr(step.weakSpotDetected, 260, fallbackSteps[i].weakSpotDetected),
        actionPlan: clampStr(step.actionPlan, 420, fallbackSteps[i].actionPlan),
        estimatedCost: clampInt(step.estimatedCost, 0, 10_000_000),
        estimatedEquityLift: clampInt(step.estimatedEquityLift, 0, 25_000_000),
      });
    } else {
      mapped.push(fallbackSteps[i]);
    }
  }
  return mapped;
}

/**
 * Builds a strictly sanitized, zero-PII Firestore document payload matching `isValidSharedBov`
 * in `firestore.rules` and `SharedBov` in `firebase-blueprint.json`.
 */
export function buildSharedBovFirestorePayload(
  token: string,
  input: BovValuationInput,
  result: BovValuationResult,
  packet?: ParsedDealPacket | null
): Record<string, unknown> {
  const isOwnedRe = input.dealStructure === 'business_and_real_estate' || input.annualRent <= 0;
  const effectiveRent = isOwnedRe ? 0 : Math.max(0, input.annualRent);
  const effectiveRentRatio = isOwnedRe ? 0 : result.rentToRevenuePct;
  const cm = result.canonicalMarket;
  const rivalsText =
    cm.competitorsWithin1_5Miles !== null
      ? `${cm.competitorsWithin1_5Miles} rivals (1.5 mi)`
      : 'rivals pending scan';
  const sourcesText =
    cm.totalProvidersChecked > 0
      ? `${cm.liveProvidersCount}/${cm.totalProvidersChecked} sources live`
      : 'baseline model';
  const rawLocation = input.locationQuery || result.locationLabel || 'Confidential Laundromat Asset';
  const stampedLocation =
    result.isExample && !rawLocation.toUpperCase().startsWith('[EXAMPLE]')
      ? `[EXAMPLE] ${rawLocation}`
      : rawLocation;

  const cleanbiSummaryStr =
    result.cleanbiGradeReady && cm.cleanbiScore > 0
      ? `CLEANBI™ ${cm.cleanbiGrade} ${cm.cleanbiScore}/100`
      : cm.cleanbiGradeLabel || 'Grade pending full inputs';

  const worthRightNowSummary = clampStr(
    packet?.plainEnglishVerdict.worthRightNowSummary ||
      `${result.isExample ? 'EXAMPLE STORE (SAMPLE DATA): ' : ''}[Mode: ${result.underwritingModeLabel}] Confidence ${result.explainableConfidence.scorePct}% (${result.explainableConfidence.tierLabel}). As-is target ${fmtUsd(result.asIsTarget)} (range ${fmtUsd(result.asIsLow)}–${fmtUsd(result.asIsHigh)}) on ${fmtUsd(result.sdeBreakdown.normalizedSde)}/yr recast SDE at ${result.impliedMultiple.toFixed(2)}x (${cleanbiSummaryStr} · ${rivalsText} · band ${cm.multipleBandLabel} · ${sourcesText}). Water audit: ${result.waterPhysicsAudit ? `${result.waterPhysicsAudit.verifiedTurnsPerDay} TPD` : result.waterAuditStatusLabel}.${
        result.underwritingMode === 'business_and_building_clean_exit'
          ? ` Business Bucket ${fmtUsd(result.businessValueTarget)} + Building Bucket ${result.realEstateValue > 0 ? fmtUsd(result.realEstateValue) : 'Not provided (MAI appraisal owed)'}.`
          : ''
      }`,
    700
  );

  const afterFixesSummary = clampStr(
    packet?.plainEnglishVerdict.afterFixesSummary ||
      (result.totalEquityUplift > 0
        ? `Executing the pre-listing playbook raises the exit-optimized valuation to approximately ${fmtUsd(result.exitOptimizedTarget)} (+${fmtUsd(result.totalEquityUplift)} capped equity lift) and expands SBA-financed buyer demand to ~${result.buyerPoolReach.exitOptimizedBuyerPoolPct}% of active acquirers.`
        : `Core store fundamentals are already clean and SBA-bankable. Packaging verified 24-month utility bills and lease documentation under NDA supports top-of-range offers near ${fmtUsd(result.asIsHigh)}.`),
    700
  );

  const alerts: SharedBovAlert[] = result.alerts.slice(0, 6).map((a) => ({
    severity: a.severity,
    title: clampStr(a.title, 120, 'Audit Notice'),
    detail: clampStr(a.detail, 340, ''),
  }));

  const threeYearForecast = buildStoreThreeYearForecast(input, result);
  const exitPlaybook = buildNinetyOneEightyThreeSixtyFivePlaybook(input, result);

  return {
    token,
    schemaVersion: 1,
    locationLabel: clampStr(stampedLocation, 200, 'Confidential Laundromat Asset'),
    dealStructure: input.dealStructure,
    leaseTermBand: input.leaseTermBand,
    leaseTermLabel: clampStr(
      input.dealStructure === 'business_and_real_estate'
        ? 'Owned Real Estate'
        : input.leaseTermConfirmed || result.isExample
          ? leaseBandToHumanLabel(input.leaseTermBand, input.dealStructure)
          : 'Not provided',
      40,
      'Not provided'
    ),
    equipmentAgeBand: input.equipmentAgeBand,
    revenueVerification: input.revenueVerification,
    annualGrossRevenue: clampInt(input.annualGrossRevenue, 0, 100_000_000),
    sellerReportedSde: clampInt(input.sellerReportedSde, 0, 100_000_000),
    recastSde: clampInt(result.sdeBreakdown.normalizedSde, 0, 100_000_000),
    annualRent: clampInt(effectiveRent, 0, 10_000_000),
    annualUtilities: clampInt(input.annualUtilities, 0, 10_000_000),
    rentToRevenuePct: clampFloat(effectiveRentRatio, 0, 200, 1),
    utilityToRevenuePct: clampFloat(result.utilityToRevenuePct, 0, 200, 1),
    totalMachines: clampInt(result.estimatedMachineCount || input.totalMachines || 0, 0, 1000),
    cleanbiGrade: clampStr(result.cleanbiGradeReady ? String(cm.cleanbiGrade) : '—', 16, '—'),
    cleanbiScore: result.cleanbiGradeReady ? clampInt(cm.cleanbiScore, 0, 100) : 0,
    baseMultiple: clampFloat(result.baseMultiple, 0, 20, 2),
    impliedMultiple: clampFloat(result.impliedMultiple, 0, 20, 2),
    exitOptimizedMultiple: clampFloat(result.exitOptimizedMultiple, 0, 20, 2),
    retoolCapexDeduction: clampInt(result.retoolCapexDeduction, 0, 50_000_000),
    realEstateValue: clampInt(result.realEstateValue, 0, 100_000_000),
    asIsLow: clampInt(result.asIsLow, 0, 100_000_000),
    asIsTarget: clampInt(result.asIsTarget, 0, 100_000_000),
    asIsHigh: clampInt(result.asIsHigh, 0, 100_000_000),
    exitOptimizedLow: clampInt(result.exitOptimizedLow, 0, 100_000_000),
    exitOptimizedTarget: clampInt(result.exitOptimizedTarget, 0, 100_000_000),
    exitOptimizedHigh: clampInt(result.exitOptimizedHigh, 0, 100_000_000),
    totalEquityUplift: clampInt(result.totalEquityUplift, 0, 100_000_000),
    maxSbaSupportableLoan: clampInt(
      result.dscrMathAudit.loanAmountUsd || result.maxSbaSupportableLoan,
      0,
      100_000_000
    ),
    maxSbaSupportablePurchasePrice: clampInt(result.maxSbaSupportablePurchasePrice, 0, 100_000_000),
    dscrAtTargetPrice: clampFloat(result.dscrAtTargetPrice, 0, 50, 2),
    sbaBankabilityScore: clampInt(result.sbaBankabilityScore, 0, 100),
    sbaBankabilityStatus: clampStr(result.sbaBankabilityStatus, 60, 'Conditional (Fixes Needed)'),
    sbaBankabilityHeadline: clampStr(result.sbaBankabilityHeadline, 280, ''),
    asIsBuyerPoolPct: clampInt(result.buyerPoolReach.asIsBuyerPoolPct, 0, 100),
    exitOptimizedBuyerPoolPct: clampInt(result.buyerPoolReach.exitOptimizedBuyerPoolPct, 0, 100),
    worthRightNowSummary,
    afterFixesSummary,
    alerts,
    threeYearForecast,
    exitPlaybook,
    createdAt: serverTimestamp(),
  };
}

/**
 * Persists a read-only BOV snapshot to Firestore `/shared_bovs/{token}` and returns
 * the token and shareable URL path (`/bov/shared/<token>`).
 */
export async function createSharedBovSnapshot(
  input: BovValuationInput,
  result: BovValuationResult,
  packet?: ParsedDealPacket | null
): Promise<{ token: string; relativePath: string; absoluteUrl: string }> {
  if (!result.valuationReady) {
    throw new Error('Enter this store’s numbers before creating a shareable BOV link.');
  }
  if (result.blockingExportErrors && result.blockingExportErrors.length > 0) {
    throw new Error(`Resolve validation errors before sharing: ${result.blockingExportErrors[0]}`);
  }
  const token = generateSharedBovToken();
  const payload = buildSharedBovFirestorePayload(token, input, result, packet);
  const docPath = `${SHARED_BOV_COLLECTION}/${token}`;

  try {
    await setDoc(doc(db, SHARED_BOV_COLLECTION, token), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }

  const relativePath = `/bov/shared/${token}`;
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://washbizhub.com';

  return {
    token,
    relativePath,
    absoluteUrl: `${origin}${relativePath}`,
  };
}

/**
 * Loads a single read-only shared BOV snapshot by cryptographic token.
 */
export async function fetchSharedBovSnapshot(token: string): Promise<SharedBovSnapshot | null> {
  if (!isValidSharedBovToken(token)) {
    return null;
  }

  const docPath = `${SHARED_BOV_COLLECTION}/${token}`;
  try {
    const snap = await getDoc(doc(db, SHARED_BOV_COLLECTION, token));
    if (!snap.exists()) {
      return null;
    }
    const raw = snap.data() as Record<string, unknown>;
    const createdAtRaw = raw.createdAt;
    const createdAtIso =
      createdAtRaw instanceof Timestamp
        ? createdAtRaw.toDate().toISOString()
        : typeof createdAtRaw === 'string'
          ? createdAtRaw
          : new Date().toISOString();

    // Enforce 30-day read-only link expiration without adding un-whitelisted Firestore fields
    const createdMs = Date.parse(createdAtIso);
    const MAX_SHARED_BOV_AGE_MS = 30 * 24 * 60 * 60 * 1000;
    if (Number.isFinite(createdMs) && Date.now() - createdMs > MAX_SHARED_BOV_AGE_MS) {
      return null;
    }

    return {
      token: String(raw.token ?? token),
      schemaVersion: Number(raw.schemaVersion ?? 1),
      locationLabel: String(raw.locationLabel ?? 'Confidential Laundromat Asset'),
      dealStructure:
        raw.dealStructure === 'business_and_real_estate'
          ? 'business_and_real_estate'
          : 'business_only',
      leaseTermBand:
        raw.leaseTermBand === 'under_7' ||
        raw.leaseTermBand === '7_10' ||
        raw.leaseTermBand === '10_15' ||
        raw.leaseTermBand === '15_plus'
          ? raw.leaseTermBand
          : '10_15',
      leaseTermLabel: String(raw.leaseTermLabel ?? '10–15 yrs'),
      equipmentAgeBand:
        raw.equipmentAgeBand === '0_4' ||
        raw.equipmentAgeBand === '5_9' ||
        raw.equipmentAgeBand === '10_14' ||
        raw.equipmentAgeBand === '15_plus'
          ? raw.equipmentAgeBand
          : '5_9',
      revenueVerification:
        raw.revenueVerification === 'utility_card_verified' ||
        raw.revenueVerification === 'hybrid_partial' ||
        raw.revenueVerification === 'unverified_cash'
          ? raw.revenueVerification
          : 'hybrid_partial',
      annualGrossRevenue: Number(raw.annualGrossRevenue ?? 0),
      sellerReportedSde: Number(raw.sellerReportedSde ?? 0),
      recastSde: Number(raw.recastSde ?? 0),
      annualRent: Number(raw.annualRent ?? 0),
      annualUtilities: Number(raw.annualUtilities ?? 0),
      rentToRevenuePct: Number(raw.rentToRevenuePct ?? 0),
      utilityToRevenuePct: Number(raw.utilityToRevenuePct ?? 0),
      totalMachines: Number(raw.totalMachines ?? 0),
      cleanbiGrade: String(raw.cleanbiGrade ?? 'B'),
      cleanbiScore: Number(raw.cleanbiScore ?? 0),
      baseMultiple: Number(raw.baseMultiple ?? 3.5),
      impliedMultiple: Number(raw.impliedMultiple ?? 3.5),
      exitOptimizedMultiple: Number(raw.exitOptimizedMultiple ?? 3.5),
      retoolCapexDeduction: Number(raw.retoolCapexDeduction ?? 0),
      realEstateValue: Number(raw.realEstateValue ?? 0),
      asIsLow: Number(raw.asIsLow ?? 0),
      asIsTarget: Number(raw.asIsTarget ?? 0),
      asIsHigh: Number(raw.asIsHigh ?? 0),
      exitOptimizedLow: Number(raw.exitOptimizedLow ?? 0),
      exitOptimizedTarget: Number(raw.exitOptimizedTarget ?? 0),
      exitOptimizedHigh: Number(raw.exitOptimizedHigh ?? 0),
      totalEquityUplift: Number(raw.totalEquityUplift ?? 0),
      maxSbaSupportableLoan: Number(raw.maxSbaSupportableLoan ?? 0),
      maxSbaSupportablePurchasePrice: Number(raw.maxSbaSupportablePurchasePrice ?? 0),
      dscrAtTargetPrice: Number(raw.dscrAtTargetPrice ?? 0),
      sbaBankabilityScore: Number(raw.sbaBankabilityScore ?? 0),
      sbaBankabilityStatus: String(raw.sbaBankabilityStatus ?? ''),
      sbaBankabilityHeadline: String(raw.sbaBankabilityHeadline ?? ''),
      asIsBuyerPoolPct: Number(raw.asIsBuyerPoolPct ?? 0),
      exitOptimizedBuyerPoolPct: Number(raw.exitOptimizedBuyerPoolPct ?? 0),
      worthRightNowSummary: String(raw.worthRightNowSummary ?? ''),
      afterFixesSummary: String(raw.afterFixesSummary ?? ''),
      alerts: Array.isArray(raw.alerts) ? (raw.alerts as SharedBovAlert[]) : [],
      threeYearForecast: Array.isArray(raw.threeYearForecast)
        ? (raw.threeYearForecast as SharedBovForecastYear[])
        : [],
      exitPlaybook: Array.isArray(raw.exitPlaybook)
        ? (raw.exitPlaybook as SharedBovPlaybookStep[])
        : [],
      createdAtIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, docPath);
  }
}
