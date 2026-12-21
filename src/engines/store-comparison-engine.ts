import type { LocationRecord } from '../types/washbiz';
import {
  computeImpliedMultiple,
  computeRentToRevenuePct,
  getTotalMachineCount,
  hasDisclosedFinancials,
  type MarketplaceListing,
} from './marketplace-matching';
import { scoreToFreeGrade, type FreeLetterGrade } from './cleanbi-free-grade';
import { calculateMonthlyPayment } from './deal-simulator-pro';

export type ComparableStoreSource = 'saved_location' | 'marketplace_listing';

export interface ComparableStoreOption {
  id: string;
  source: ComparableStoreSource;
  sourceLabel: string;
  name: string;
  locationLabel: string;
  cleanbiScore: number;
  cleanbiGrade: FreeLetterGrade;
  askingOrEstimatedValue: number | null;
  monthlyGrossRevenue: number | null;
  annualSde: number | null;
  sbaDscr: number | null;
  rentToRevenuePercent: number | null;
  monthlyRent: number | null;
  realEstateIncluded: boolean;
  impliedMultiple: number | null;
  leaseControlLabel: string;
  machineCount: number | null;
  sbaEligible: boolean;
  notes?: string;
}

export type ComparisonWinnerSide = 'A' | 'B' | 'tie' | null;

export interface StoreComparisonRow {
  key:
    | 'cleanbi'
    | 'dscr'
    | 'rentRatio'
    | 'price'
    | 'monthlyRevenue'
    | 'annualSde'
    | 'multiple'
    | 'leaseControl';
  label: string;
  benchmarkHint: string;
  valueA: string;
  valueB: string;
  statusA?: 'good' | 'watch' | 'risk' | 'neutral';
  statusB?: 'good' | 'watch' | 'risk' | 'neutral';
  winner: ComparisonWinnerSide;
  deltaSummary: string | null;
}

export interface StoreComparisonResult {
  rows: StoreComparisonRow[];
  winner: ComparisonWinnerSide;
  winCountA: number;
  winCountB: number;
  totalScoredRows: number;
  verdictHeadline: string;
  verdictDetail: string;
}

export interface DealBookingLinkParams {
  source:
    | 'cleanbi_grade_card'
    | 'water_audit_calculator'
    | 'utility_bill_scanner'
    | 'store_comparison_modal';
  address?: string | null;
  cleanbiGrade?: string | null;
  cleanbiScore?: number | null;
  askingPrice?: number | null;
  dscr?: number | null;
  rentRatioPercent?: number | null;
  statedMonthlyRevenue?: number | null;
  waterImpliedMonthlyRevenue?: number | null;
  waterVariancePercent?: number | null;
  waterStatus?: string | null;
  comparisonSummary?: string | null;
}

const DEFAULT_SBA_DOWN_PCT = 0.2;
const DEFAULT_SBA_RATE_PCT = 10.25;
const DEFAULT_PORTFOLIO_SDE_MARGIN = 0.35;

/**
 * Estimates standard SBA 7(a) DSCR (80% LTV, 10.25% rate, 10-yr business or 25-yr RE term).
 */
export function estimateStandardSbaDscr(params: {
  price: number | null;
  annualSde: number | null;
  realEstateIncluded?: boolean;
}): number | null {
  if (
    typeof params.price !== 'number' ||
    !Number.isFinite(params.price) ||
    params.price <= 0 ||
    typeof params.annualSde !== 'number' ||
    !Number.isFinite(params.annualSde) ||
    params.annualSde <= 0
  ) {
    return null;
  }

  const principal = params.price * (1 - DEFAULT_SBA_DOWN_PCT);
  const termYears = params.realEstateIncluded ? 25 : 10;
  const monthlyPayment = calculateMonthlyPayment(principal, DEFAULT_SBA_RATE_PCT, termYears);
  const annualDebtService = monthlyPayment * 12;
  if (annualDebtService <= 0) return null;
  return Math.round((params.annualSde / annualDebtService) * 100) / 100;
}

/**
 * Derives a deterministic CLEANBI™ score (0-100) for a marketplace listing from its
 * financial fundamentals (rent ratio, lease term, SDE margin, real estate, SBA eligibility).
 */
export function estimateMarketplaceCleanbiScore(listing: MarketplaceListing): number {
  let score = 74;

  if (listing.realEstateIncluded) {
    score += 12;
  } else {
    const rentPct = hasDisclosedFinancials(listing)
      ? computeRentToRevenuePct(listing.monthlyRent, listing.annualGross)
      : null;
    if (rentPct !== null) {
      if (rentPct <= 15) score += 10;
      else if (rentPct <= 20) score += 6;
      else if (rentPct <= 25) score -= 2;
      else score -= 12;
    }

    if (listing.leaseYearsRemaining >= 12) score += 7;
    else if (listing.leaseYearsRemaining >= 8) score += 3;
    else if (listing.leaseYearsRemaining > 0 && listing.leaseYearsRemaining < 5) score -= 9;
  }

  if (hasDisclosedFinancials(listing) && listing.annualGross > 0) {
    const sdeMargin = (listing.annualSde / listing.annualGross) * 100;
    if (sdeMargin >= 36) score += 6;
    else if (sdeMargin >= 28) score += 3;
    else if (sdeMargin < 20) score -= 6;
  }

  if (listing.sbaEligible) score += 3;
  if (
    listing.paymentSystem === 'Card + App' ||
    listing.paymentSystem === 'Hybrid Coin/Card'
  ) {
    score += 3;
  }

  return Math.max(45, Math.min(96, Math.round(score)));
}

export function normalizeLocationToComparable(
  location: LocationRecord,
  machineCount?: number | null
): ComparableStoreOption {
  const cleanbiScore =
    typeof location.cleanbiScore === 'number' && Number.isFinite(location.cleanbiScore)
      ? Math.max(0, Math.min(100, Math.round(location.cleanbiScore)))
      : 78;

  const monthlyRev =
    typeof location.monthlyRevenue === 'number' &&
    Number.isFinite(location.monthlyRevenue) &&
    location.monthlyRevenue > 0
      ? Math.round(location.monthlyRevenue)
      : null;

  const annualSde =
    monthlyRev !== null ? Math.round(monthlyRev * 12 * DEFAULT_PORTFOLIO_SDE_MARGIN) : null;

  const estimatedValue =
    typeof location.estimatedValue === 'number' &&
    Number.isFinite(location.estimatedValue) &&
    location.estimatedValue > 0
      ? Math.round(location.estimatedValue)
      : annualSde !== null
        ? Math.round(annualSde * 3.6)
        : null;

  const rentToRevenuePercent =
    monthlyRev !== null && monthlyRev > 0
      ? Math.round((Math.max(0, location.monthlyRent) / monthlyRev) * 1000) / 10
      : null;

  const sbaDscr = estimateStandardSbaDscr({
    price: estimatedValue,
    annualSde,
    realEstateIncluded: location.monthlyRent === 0,
  });

  const impliedMultiple =
    estimatedValue !== null && annualSde !== null && annualSde > 0
      ? Math.round((estimatedValue / annualSde) * 100) / 100
      : null;

  const leaseControlLabel = location.leaseExpirationDate
    ? `Lease thru ${location.leaseExpirationDate.slice(0, 7)}`
    : location.monthlyRent === 0
      ? 'Owned / $0 Rent'
      : 'Saved Portfolio Store';

  return {
    id: `loc:${location.id}`,
    source: 'saved_location',
    sourceLabel: 'Saved Location',
    name: location.name,
    locationLabel: location.address || 'Saved Portfolio Location',
    cleanbiScore,
    cleanbiGrade: scoreToFreeGrade(cleanbiScore),
    askingOrEstimatedValue: estimatedValue,
    monthlyGrossRevenue: monthlyRev,
    annualSde,
    sbaDscr,
    rentToRevenuePercent,
    monthlyRent: Math.max(0, Math.round(location.monthlyRent)),
    realEstateIncluded: location.monthlyRent === 0,
    impliedMultiple,
    leaseControlLabel,
    machineCount: typeof machineCount === 'number' ? machineCount : null,
    sbaEligible: sbaDscr !== null ? sbaDscr >= 1.25 : true,
  };
}

export function normalizeListingToComparable(listing: MarketplaceListing): ComparableStoreOption {
  const cleanbiScore = estimateMarketplaceCleanbiScore(listing);
  const disclosed = hasDisclosedFinancials(listing);
  const monthlyGrossRevenue = disclosed ? Math.round(listing.annualGross / 12) : null;
  const annualSde = disclosed ? Math.round(listing.annualSde) : null;

  const rentToRevenuePercent = listing.realEstateIncluded
    ? 0
    : disclosed && listing.monthlyRent > 0
      ? Math.round(computeRentToRevenuePct(listing.monthlyRent, listing.annualGross) * 10) / 10
      : null;

  const sbaDscr = estimateStandardSbaDscr({
    price: listing.askingPrice,
    annualSde,
    realEstateIncluded: listing.realEstateIncluded,
  });

  const impliedMultiple =
    disclosed && listing.annualSde > 0
      ? Math.round(computeImpliedMultiple(listing.askingPrice, listing.annualSde) * 100) / 100
      : null;

  const leaseControlLabel = listing.realEstateIncluded
    ? 'Fee-Simple Real Estate'
    : listing.leaseYearsRemaining > 0
      ? `${listing.leaseYearsRemaining} yrs remaining`
      : 'Verify lease term';

  return {
    id: `mkt:${listing.id}`,
    source: 'marketplace_listing',
    sourceLabel: 'Marketplace Listing',
    name: listing.codeName,
    locationLabel: `${listing.city}, ${listing.state}`,
    cleanbiScore,
    cleanbiGrade: scoreToFreeGrade(cleanbiScore),
    askingOrEstimatedValue: listing.askingPrice > 0 ? Math.round(listing.askingPrice) : null,
    monthlyGrossRevenue,
    annualSde,
    sbaDscr,
    rentToRevenuePercent,
    monthlyRent: listing.realEstateIncluded ? 0 : listing.monthlyRent > 0 ? listing.monthlyRent : null,
    realEstateIncluded: listing.realEstateIncluded,
    impliedMultiple,
    leaseControlLabel,
    machineCount: getTotalMachineCount(listing),
    sbaEligible: listing.sbaEligible,
  };
}

function fmtUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'Verify w/ Seller';
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

function scorePair(
  a: number | null,
  b: number | null,
  prefer: 'max' | 'min',
  tolerance = 0.001
): ComparisonWinnerSide {
  if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (Math.abs(a - b) <= tolerance) return 'tie';
  if (prefer === 'max') return a > b ? 'A' : 'B';
  return a < b ? 'A' : 'B';
}

export function compareTwoStores(
  storeA: ComparableStoreOption,
  storeB: ComparableStoreOption
): StoreComparisonResult {
  const cleanbiWinner = scorePair(storeA.cleanbiScore, storeB.cleanbiScore, 'max', 0);
  const dscrWinner = scorePair(storeA.sbaDscr, storeB.sbaDscr, 'max', 0.02);
  const rentWinner = scorePair(
    storeA.rentToRevenuePercent,
    storeB.rentToRevenuePercent,
    'min',
    0.2
  );
  const priceWinner = scorePair(
    storeA.askingOrEstimatedValue,
    storeB.askingOrEstimatedValue,
    'min',
    500
  );
  const revWinner = scorePair(
    storeA.monthlyGrossRevenue,
    storeB.monthlyGrossRevenue,
    'max',
    100
  );
  const sdeWinner = scorePair(storeA.annualSde, storeB.annualSde, 'max', 500);
  const multipleWinner = scorePair(
    storeA.impliedMultiple,
    storeB.impliedMultiple,
    'min',
    0.05
  );

  const dscrStatus = (dscr: number | null): 'good' | 'watch' | 'risk' | 'neutral' => {
    if (dscr === null) return 'neutral';
    if (dscr >= 1.25) return 'good';
    if (dscr >= 1.15) return 'watch';
    return 'risk';
  };

  const rentStatus = (pct: number | null): 'good' | 'watch' | 'risk' | 'neutral' => {
    if (pct === null) return 'neutral';
    if (pct <= 20) return 'good';
    if (pct <= 25) return 'watch';
    return 'risk';
  };

  const cleanbiStatus = (score: number): 'good' | 'watch' | 'risk' => {
    if (score >= 80) return 'good';
    if (score >= 65) return 'watch';
    return 'risk';
  };

  const rows: StoreComparisonRow[] = [
    {
      key: 'cleanbi',
      label: 'CLEANBI™ Grade & Score',
      benchmarkHint: '80+ Grade A preferred',
      valueA: `Grade ${storeA.cleanbiGrade} (${storeA.cleanbiScore}/100)`,
      valueB: `Grade ${storeB.cleanbiGrade} (${storeB.cleanbiScore}/100)`,
      statusA: cleanbiStatus(storeA.cleanbiScore),
      statusB: cleanbiStatus(storeB.cleanbiScore),
      winner: cleanbiWinner,
      deltaSummary:
        cleanbiWinner === 'A' || cleanbiWinner === 'B'
          ? `+${Math.abs(storeA.cleanbiScore - storeB.cleanbiScore)} pts`
          : cleanbiWinner === 'tie'
            ? 'Tied'
            : null,
    },
    {
      key: 'dscr',
      label: 'SBA 7(a) DSCR',
      benchmarkHint: '1.25x lender floor',
      valueA: storeA.sbaDscr !== null ? `${storeA.sbaDscr.toFixed(2)}x` : 'Verify w/ Seller',
      valueB: storeB.sbaDscr !== null ? `${storeB.sbaDscr.toFixed(2)}x` : 'Verify w/ Seller',
      statusA: dscrStatus(storeA.sbaDscr),
      statusB: dscrStatus(storeB.sbaDscr),
      winner: dscrWinner,
      deltaSummary:
        storeA.sbaDscr !== null && storeB.sbaDscr !== null && dscrWinner !== 'tie'
          ? `+${Math.abs(storeA.sbaDscr - storeB.sbaDscr).toFixed(2)}x edge`
          : dscrWinner === 'tie'
            ? 'Tied'
            : null,
    },
    {
      key: 'rentRatio',
      label: 'Rent-to-Revenue Ratio',
      benchmarkHint: '≤20% Doctrine target',
      valueA:
        storeA.realEstateIncluded
          ? '0.0% (Real Estate Owned)'
          : storeA.rentToRevenuePercent !== null
            ? `${storeA.rentToRevenuePercent.toFixed(1)}% (${fmtUsd(storeA.monthlyRent)}/mo)`
            : 'Verify w/ Seller',
      valueB:
        storeB.realEstateIncluded
          ? '0.0% (Real Estate Owned)'
          : storeB.rentToRevenuePercent !== null
            ? `${storeB.rentToRevenuePercent.toFixed(1)}% (${fmtUsd(storeB.monthlyRent)}/mo)`
            : 'Verify w/ Seller',
      statusA: rentStatus(storeA.rentToRevenuePercent),
      statusB: rentStatus(storeB.rentToRevenuePercent),
      winner: rentWinner,
      deltaSummary:
        storeA.rentToRevenuePercent !== null &&
        storeB.rentToRevenuePercent !== null &&
        rentWinner !== 'tie'
          ? `${Math.abs(storeA.rentToRevenuePercent - storeB.rentToRevenuePercent).toFixed(1)}% leaner`
          : rentWinner === 'tie'
            ? 'Tied'
            : null,
    },
    {
      key: 'price',
      label: 'Asking Price / Est. Value',
      benchmarkHint: 'Lower entry capital',
      valueA: fmtUsd(storeA.askingOrEstimatedValue),
      valueB: fmtUsd(storeB.askingOrEstimatedValue),
      winner: priceWinner,
      deltaSummary:
        storeA.askingOrEstimatedValue !== null &&
        storeB.askingOrEstimatedValue !== null &&
        priceWinner !== 'tie'
          ? `${fmtUsd(Math.abs(storeA.askingOrEstimatedValue - storeB.askingOrEstimatedValue))} lower`
          : null,
    },
    {
      key: 'monthlyRevenue',
      label: 'Monthly Gross Revenue',
      benchmarkHint: 'Top-line cash volume',
      valueA:
        storeA.monthlyGrossRevenue !== null
          ? `${fmtUsd(storeA.monthlyGrossRevenue)}/mo`
          : 'Verify w/ Seller',
      valueB:
        storeB.monthlyGrossRevenue !== null
          ? `${fmtUsd(storeB.monthlyGrossRevenue)}/mo`
          : 'Verify w/ Seller',
      winner: revWinner,
      deltaSummary:
        storeA.monthlyGrossRevenue !== null &&
        storeB.monthlyGrossRevenue !== null &&
        revWinner !== 'tie'
          ? `+${fmtUsd(Math.abs(storeA.monthlyGrossRevenue - storeB.monthlyGrossRevenue))}/mo`
          : null,
    },
    {
      key: 'annualSde',
      label: 'Annual SDE (Owner Cash Flow)',
      benchmarkHint: 'Debt coverage engine',
      valueA: storeA.annualSde !== null ? `${fmtUsd(storeA.annualSde)}/yr` : 'Verify w/ Seller',
      valueB: storeB.annualSde !== null ? `${fmtUsd(storeB.annualSde)}/yr` : 'Verify w/ Seller',
      winner: sdeWinner,
      deltaSummary:
        storeA.annualSde !== null && storeB.annualSde !== null && sdeWinner !== 'tie'
          ? `+${fmtUsd(Math.abs(storeA.annualSde - storeB.annualSde))}/yr`
          : null,
    },
    {
      key: 'multiple',
      label: 'Implied SDE Multiple',
      benchmarkHint: '3.0x–4.5x market band',
      valueA:
        storeA.impliedMultiple !== null ? `${storeA.impliedMultiple.toFixed(2)}x SDE` : '—',
      valueB:
        storeB.impliedMultiple !== null ? `${storeB.impliedMultiple.toFixed(2)}x SDE` : '—',
      winner: multipleWinner,
      deltaSummary:
        storeA.impliedMultiple !== null &&
        storeB.impliedMultiple !== null &&
        multipleWinner !== 'tie'
          ? `${Math.abs(storeA.impliedMultiple - storeB.impliedMultiple).toFixed(2)}x cheaper`
          : null,
    },
    {
      key: 'leaseControl',
      label: 'Lease / Real Estate Control',
      benchmarkHint: '10+ yr term for SBA',
      valueA: storeA.leaseControlLabel,
      valueB: storeB.leaseControlLabel,
      winner: null,
      deltaSummary: null,
    },
  ];

  // Weight core underwriting metrics (CLEANBI, SBA DSCR, Rent Ratio) plus financials
  let winCountA = 0;
  let winCountB = 0;
  let totalScoredRows = 0;

  for (const row of rows) {
    if (row.winner === 'A') {
      winCountA += 1;
      totalScoredRows += 1;
    } else if (row.winner === 'B') {
      winCountB += 1;
      totalScoredRows += 1;
    } else if (row.winner === 'tie') {
      totalScoredRows += 1;
    }
  }

  let winner: ComparisonWinnerSide = 'tie';
  if (winCountA > winCountB) winner = 'A';
  else if (winCountB > winCountA) winner = 'B';

  const leadingStore = winner === 'A' ? storeA : winner === 'B' ? storeB : null;
  const verdictHeadline = leadingStore
    ? `${leadingStore.name} holds the underwriting edge (${Math.max(winCountA, winCountB)} of ${totalScoredRows} metrics)`
    : `Dead heat across scored underwriting metrics (${winCountA}–${winCountB})`;

  const detailParts: string[] = [];
  if (leadingStore) {
    detailParts.push(`CLEANBI™ ${leadingStore.cleanbiGrade} (${leadingStore.cleanbiScore}/100)`);
    if (leadingStore.sbaDscr !== null) {
      detailParts.push(
        `${leadingStore.sbaDscr.toFixed(2)}x SBA DSCR (${leadingStore.sbaDscr >= 1.25 ? 'bankable' : 'needs price/terms adjustment'})`
      );
    }
    if (leadingStore.rentToRevenuePercent !== null) {
      detailParts.push(
        leadingStore.realEstateIncluded
          ? '0% rent load (real estate included)'
          : `${leadingStore.rentToRevenuePercent.toFixed(1)}% rent ratio`
      );
    }
  } else {
    detailParts.push(
      'Verify 24-month municipal water bills and lease assignment clauses on both stores before issuing an LOI.'
    );
  }

  return {
    rows,
    winner,
    winCountA,
    winCountB,
    totalScoredRows,
    verdictHeadline,
    verdictDetail: detailParts.join(' · '),
  };
}

/**
 * Builds a safe, URL-encoded custom pre-filled booking link pointing to WashBizHub's
 * Broker & Underwriting Consultation Desk (/contact#broker-desk).
 */
export function buildDealBookingUrl(params: DealBookingLinkParams): string {
  const qs = new URLSearchParams();
  qs.set('booking', '1');
  qs.set('source', params.source);

  if (params.address && params.address.trim()) {
    qs.set('address', params.address.trim().slice(0, 180));
  }
  if (params.cleanbiGrade && params.cleanbiGrade.trim()) {
    qs.set('grade', params.cleanbiGrade.trim().slice(0, 12));
  }
  if (typeof params.cleanbiScore === 'number' && Number.isFinite(params.cleanbiScore)) {
    qs.set('score', String(Math.round(params.cleanbiScore)));
  }
  if (
    typeof params.askingPrice === 'number' &&
    Number.isFinite(params.askingPrice) &&
    params.askingPrice > 0
  ) {
    qs.set('budget', String(Math.round(params.askingPrice)));
  }
  if (typeof params.dscr === 'number' && Number.isFinite(params.dscr)) {
    qs.set('dscr', params.dscr.toFixed(2));
  }
  if (
    typeof params.rentRatioPercent === 'number' &&
    Number.isFinite(params.rentRatioPercent)
  ) {
    qs.set('rentRatio', params.rentRatioPercent.toFixed(1));
  }
  if (
    typeof params.statedMonthlyRevenue === 'number' &&
    Number.isFinite(params.statedMonthlyRevenue) &&
    params.statedMonthlyRevenue > 0
  ) {
    qs.set('statedRev', String(Math.round(params.statedMonthlyRevenue)));
  }
  if (
    typeof params.waterImpliedMonthlyRevenue === 'number' &&
    Number.isFinite(params.waterImpliedMonthlyRevenue) &&
    params.waterImpliedMonthlyRevenue > 0
  ) {
    qs.set('impliedRev', String(Math.round(params.waterImpliedMonthlyRevenue)));
  }
  if (
    typeof params.waterVariancePercent === 'number' &&
    Number.isFinite(params.waterVariancePercent)
  ) {
    qs.set('waterVariance', params.waterVariancePercent.toFixed(1));
  }
  if (params.waterStatus && params.waterStatus.trim()) {
    qs.set('waterStatus', params.waterStatus.trim().slice(0, 48));
  }
  if (params.comparisonSummary && params.comparisonSummary.trim()) {
    qs.set('notes', params.comparisonSummary.trim().slice(0, 420));
  }

  return `/contact?${qs.toString()}#broker-desk`;
}
