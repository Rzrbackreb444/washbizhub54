/**
 * CLEANBI™ Scoring Breakdown & Transparency Engine.
 * Mirrors the exact point weights and tier cutoffs in `server/cleanbi-maps.ts`
 * (`computeEnrichedCleanbiGrade`) and `src/engines/portfolio-analytics.ts`
 * so tooltips, popovers, and the methodology breakdown always match live math.
 */

import { scoreToFreeGrade, type FreeLetterGrade } from './cleanbi-free-grade';
import type { CompetitorRadiusCounts, CleanbiLiveDataSources } from '../types/cleanbi-live';
import type { LocationStatus } from '../types/washbiz';

export const CLEANBI_BASE_SCORE = 54;
export const CLEANBI_SCORE_MIN_LIVE = 55;
export const CLEANBI_SCORE_MAX_LIVE = 96;
export const CLEANBI_TOTAL_VARIABLE_POINTS = 52; // 22 + 14 + 12 + 4

export interface CleanbiFactorTier {
  condition: string;
  points: number;
  isActive: boolean;
}

export interface CleanbiFactorBreakdown {
  id: 'renter_density' | 'median_income' | 'competition' | 'population_density';
  label: string;
  shortLabel: string;
  description: string;
  dataSourceLabel: string;
  isLiveSource: boolean;
  /** Share of maximum positive variable points (sums to 100%) */
  variableWeightPct: number;
  minPoints: number;
  maxPoints: number;
  pointsEarned: number;
  currentReading: string;
  activeTierCondition: string;
  tiers: CleanbiFactorTier[];
}

export interface CleanbiGradeBandSpec {
  grade: FreeLetterGrade | 'Needs Work';
  rangeLabel: string;
  minScore: number;
  maxScore: number;
  ratingLabel: string;
  toneTextClass: string;
  barColorHex: string;
}

export const CLEANBI_GRADE_BANDS: CleanbiGradeBandSpec[] = [
  {
    grade: 'A',
    rangeLabel: '90–100',
    minScore: 90,
    maxScore: 100,
    ratingLabel: 'Prime Institutional',
    toneTextClass: 'text-emerald-700',
    barColorHex: '#10B981',
  },
  {
    grade: 'A-',
    rangeLabel: '85–89',
    minScore: 85,
    maxScore: 89,
    ratingLabel: 'Gold Mine Zone',
    toneTextClass: 'text-emerald-700',
    barColorHex: '#059669',
  },
  {
    grade: 'B+',
    rangeLabel: '80–84',
    minScore: 80,
    maxScore: 84,
    ratingLabel: 'High Opportunity',
    toneTextClass: 'text-[#1D8F8C]',
    barColorHex: '#2BB5B2',
  },
  {
    grade: 'B',
    rangeLabel: '75–79',
    minScore: 75,
    maxScore: 79,
    ratingLabel: 'Strong Trade Area',
    toneTextClass: 'text-[#1D8F8C]',
    barColorHex: '#0F766E',
  },
  {
    grade: 'B-',
    rangeLabel: '70–74',
    minScore: 70,
    maxScore: 74,
    ratingLabel: 'Solid Potential',
    toneTextClass: 'text-sky-700',
    barColorHex: '#0284C7',
  },
  {
    grade: 'C+',
    rangeLabel: '65–69',
    minScore: 65,
    maxScore: 69,
    ratingLabel: 'Selective Value-Add',
    toneTextClass: 'text-amber-700',
    barColorHex: '#D97706',
  },
  {
    grade: 'C',
    rangeLabel: '55–64',
    minScore: 55,
    maxScore: 64,
    ratingLabel: 'Verify Lease & Water',
    toneTextClass: 'text-amber-700',
    barColorHex: '#B45309',
  },
  {
    grade: 'Needs Work',
    rangeLabel: '0–54',
    minScore: 0,
    maxScore: 54,
    ratingLabel: 'Turnaround / Caution',
    toneTextClass: 'text-red-700',
    barColorHex: '#DC2626',
  },
];

export interface CleanbiBreakdownInput {
  /** Active displayed CLEANBI score (0–100); may differ from computed if manually adjusted via slider */
  displayedScore: number;
  renterDensityPercent?: number | null;
  medianHouseholdIncome?: number | null;
  radiusCounts?: CompetitorRadiusCounts | null;
  competitorsWithin1_5Miles?: number | null;
  estimatedPopulation1Mile?: number | null;
  avgHouseholdSize?: number | null;
  liveSources?: CleanbiLiveDataSources | null;
  hasLiveLookup?: boolean;
}

export interface CleanbiScoreBreakdownResult {
  baseScore: number;
  factors: CleanbiFactorBreakdown[];
  rawTotal: number;
  computedScore: number;
  displayedScore: number;
  displayedGrade: FreeLetterGrade | 'Needs Work';
  computedGrade: FreeLetterGrade;
  wasClamped: boolean;
  isManualOverride: boolean;
  hasSiteMetrics: boolean;
  avgHouseholdSize: number | null;
}

function formatUsdCompact(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

export function scoreToDetailedGradeLabel(score: number): FreeLetterGrade | 'Needs Work' {
  if (score < 55) return 'Needs Work';
  return scoreToFreeGrade(score);
}

/**
 * Computes the exact CLEANBI™ 0–100 score breakdown across all four weighted
 * trade-area factors. Matches `computeEnrichedCleanbiGrade` in `server/cleanbi-maps.ts`.
 */
export function computeCleanbiScoreBreakdown(
  input: CleanbiBreakdownInput
): CleanbiScoreBreakdownResult {
  const safeDisplayed = Math.min(100, Math.max(0, Math.round(input.displayedScore)));
  const hasSiteMetrics =
    Boolean(input.hasLiveLookup) ||
    typeof input.renterDensityPercent === 'number' ||
    Boolean(input.radiusCounts);

  const renterPct =
    typeof input.renterDensityPercent === 'number' && Number.isFinite(input.renterDensityPercent)
      ? Math.round(input.renterDensityPercent)
      : null;
  const income =
    typeof input.medianHouseholdIncome === 'number' && Number.isFinite(input.medianHouseholdIncome)
      ? Math.round(input.medianHouseholdIncome)
      : null;
  const radiusCounts = input.radiusCounts ?? null;
  const fallbackComp =
    typeof input.competitorsWithin1_5Miles === 'number' &&
    Number.isFinite(input.competitorsWithin1_5Miles)
      ? Math.round(input.competitorsWithin1_5Miles)
      : null;
  const pop1Mi =
    typeof input.estimatedPopulation1Mile === 'number' &&
    Number.isFinite(input.estimatedPopulation1Mile)
      ? Math.round(input.estimatedPopulation1Mile)
      : null;

  // 1. Renter Concentration (+4 to +22 pts; 42% of positive variable weight)
  let renterPoints = 13;
  let renterActiveIdx = 2;
  if (renterPct !== null) {
    if (renterPct >= 65) {
      renterPoints = 22;
      renterActiveIdx = 0;
    } else if (renterPct >= 55) {
      renterPoints = 18;
      renterActiveIdx = 1;
    } else if (renterPct >= 45) {
      renterPoints = 13;
      renterActiveIdx = 2;
    } else if (renterPct >= 35) {
      renterPoints = 8;
      renterActiveIdx = 3;
    } else {
      renterPoints = 4;
      renterActiveIdx = 4;
    }
  }
  const renterTiers: CleanbiFactorTier[] = [
    { condition: '65%+ renter-occupied', points: 22, isActive: renterPct !== null && renterActiveIdx === 0 },
    { condition: '55%–64% renters', points: 18, isActive: renterPct !== null && renterActiveIdx === 1 },
    { condition: '45%–54% renters', points: 13, isActive: renterPct !== null && renterActiveIdx === 2 },
    { condition: '35%–44% renters', points: 8, isActive: renterPct !== null && renterActiveIdx === 3 },
    { condition: '< 35% renters', points: 4, isActive: renterPct !== null && renterActiveIdx === 4 },
  ];

  // 2. Median Household Income (+5 to +14 pts; 27% of positive variable weight)
  let incomePoints = 14;
  let incomeActiveIdx = 0;
  if (income !== null) {
    if (income >= 38000 && income <= 75000) {
      incomePoints = 14;
      incomeActiveIdx = 0;
    } else if (income > 75000 && income <= 95000) {
      incomePoints = 10;
      incomeActiveIdx = 1;
    } else if (income < 38000) {
      incomePoints = 9;
      incomeActiveIdx = 2;
    } else {
      incomePoints = 5;
      incomeActiveIdx = 3;
    }
  }
  const incomeTiers: CleanbiFactorTier[] = [
    {
      condition: '$38k–$75k (working/mid sweet spot)',
      points: 14,
      isActive: income !== null && incomeActiveIdx === 0,
    },
    {
      condition: '$75k–$95k (moderate)',
      points: 10,
      isActive: income !== null && incomeActiveIdx === 1,
    },
    {
      condition: '< $38k (price-sensitive)',
      points: 9,
      isActive: income !== null && incomeActiveIdx === 2,
    },
    {
      condition: '> $95k (in-unit washer affluent)',
      points: 5,
      isActive: income !== null && incomeActiveIdx === 3,
    },
  ];

  // 3. Competitor Saturation (-5 to +12 pts; 23% of positive variable weight)
  let compPoints = 7;
  let compActiveIdx = 1;
  let compReading = 'Run address scan for live 1/3/5-mi count';
  let compTiers: CleanbiFactorTier[];

  if (radiusCounts) {
    if (radiusCounts.within1Mile <= 1 && radiusCounts.within3Miles <= 4) {
      compPoints = 12;
      compActiveIdx = 0;
    } else if (radiusCounts.within1Mile <= 2 && radiusCounts.within3Miles <= 7) {
      compPoints = 7;
      compActiveIdx = 1;
    } else if (radiusCounts.within1Mile <= 4) {
      compPoints = 1;
      compActiveIdx = 2;
    } else {
      compPoints = -5;
      compActiveIdx = 3;
    }
    compReading = `${radiusCounts.within1Mile} within 1 mi · ${radiusCounts.within3Miles} within 3 mi (${radiusCounts.within5Miles} in 5 mi)`;
    compTiers = [
      { condition: '≤ 1 in 1 mi & ≤ 4 in 3 mi (low)', points: 12, isActive: compActiveIdx === 0 },
      { condition: '≤ 2 in 1 mi & ≤ 7 in 3 mi (balanced)', points: 7, isActive: compActiveIdx === 1 },
      { condition: '≤ 4 in 1 mi (competitive)', points: 1, isActive: compActiveIdx === 2 },
      { condition: '5+ in 1 mi (oversaturated)', points: -5, isActive: compActiveIdx === 3 },
    ];
  } else {
    if (fallbackComp !== null) {
      if (fallbackComp <= 2) {
        compPoints = 8;
        compActiveIdx = 0;
      } else if (fallbackComp <= 4) {
        compPoints = 4;
        compActiveIdx = 1;
      } else {
        compPoints = -2;
        compActiveIdx = 2;
      }
      compReading = `${fallbackComp} estimated within 1.5 mi`;
    }
    compTiers = [
      { condition: '≤ 1 in 1 mi & ≤ 4 in 3 mi (live) / ≤ 2 in 1.5 mi', points: 12, isActive: fallbackComp !== null && compActiveIdx === 0 },
      { condition: '≤ 2 in 1 mi & ≤ 7 in 3 mi (live) / 3–4 in 1.5 mi', points: 7, isActive: fallbackComp !== null && compActiveIdx === 1 },
      { condition: '3–4 in 1 mi (live)', points: 1, isActive: false },
      { condition: '5+ in 1 mi (oversaturated)', points: -5, isActive: fallbackComp !== null && compActiveIdx === 2 },
    ];
  }

  // 4. 1-Mile Trade-Area Population & Corridor Density (0 to +4 pts; 8% of positive variable weight)
  let popPoints = 2;
  let popActiveIdx = 1;
  if (pop1Mi !== null) {
    if (pop1Mi >= 24000) {
      popPoints = 4;
      popActiveIdx = 0;
    } else if (pop1Mi >= 18000) {
      popPoints = 2;
      popActiveIdx = 1;
    } else {
      popPoints = 0;
      popActiveIdx = 2;
    }
  }
  const popTiers: CleanbiFactorTier[] = [
    { condition: '24,000+ 1-mi residents (dense corridor)', points: 4, isActive: pop1Mi !== null && popActiveIdx === 0 },
    { condition: '18,000–23,999 residents (suburban)', points: 2, isActive: pop1Mi !== null && popActiveIdx === 1 },
    { condition: '< 18,000 residents (low density)', points: 0, isActive: pop1Mi !== null && popActiveIdx === 2 },
  ];

  const isLiveCensus = Boolean(input.liveSources?.censusAcs);
  const isLiveMaps = Boolean(input.liveSources?.googleMaps && radiusCounts);

  const factors: CleanbiFactorBreakdown[] = [
    {
      id: 'renter_density',
      label: 'Renter Concentration & Housing Density',
      shortLabel: 'Renter Density',
      description:
        'Primary laundromat customer engine. Multi-family and renter-occupied households drive recurring weekly wash turns.',
      dataSourceLabel: isLiveCensus ? 'U.S. Census ACS 5-Year (B25003)' : 'Trade-Area Census Model',
      isLiveSource: isLiveCensus,
      variableWeightPct: 42,
      minPoints: 4,
      maxPoints: 22,
      pointsEarned: renterPoints,
      currentReading: renterPct !== null ? `${renterPct}% renter-occupied` : 'Pending address lookup',
      activeTierCondition: renterTiers[renterActiveIdx]?.condition ?? renterTiers[2].condition,
      tiers: renterTiers,
    },
    {
      id: 'median_income',
      label: 'Median Household Income Sweet Spot',
      shortLabel: 'Household Income',
      description:
        'Rewards working-to-middle-class tracts ($38k–$75k) where households rely on self-serve laundry rather than private in-unit machines.',
      dataSourceLabel: isLiveCensus ? 'U.S. Census ACS 5-Year (B19013)' : 'Manual / Modeled Income',
      isLiveSource: isLiveCensus,
      variableWeightPct: 27,
      minPoints: 5,
      maxPoints: 14,
      pointsEarned: incomePoints,
      currentReading: income !== null ? `${formatUsdCompact(income)} / yr` : 'Pending income input',
      activeTierCondition: incomeTiers[incomeActiveIdx]?.condition ?? incomeTiers[0].condition,
      tiers: incomeTiers,
    },
    {
      id: 'competition',
      label: 'Verified Competitor Saturation (1–3 Mi)',
      shortLabel: 'Competition',
      description:
        'Measures nearby self-serve laundromats via Google Places (filtering out dry cleaners, closed stores, and cleaning contractors).',
      dataSourceLabel: isLiveMaps ? 'Google Places API Live Radar' : 'Estimated 1.5-Mi Density',
      isLiveSource: isLiveMaps,
      variableWeightPct: 23,
      minPoints: -5,
      maxPoints: 12,
      pointsEarned: compPoints,
      currentReading: compReading,
      activeTierCondition: compTiers[compActiveIdx]?.condition ?? compTiers[1].condition,
      tiers: compTiers,
    },
    {
      id: 'population_density',
      label: '1-Mile Population & Foot-Traffic Catchment',
      shortLabel: '1-Mi Catchment',
      description:
        'Captures local trade-area resident volume within a 1-mile drive/walk radius to sustain baseline daily washer turns.',
      dataSourceLabel: '1-Mile Trade-Area Density Model',
      isLiveSource: false,
      variableWeightPct: 8,
      minPoints: 0,
      maxPoints: 4,
      pointsEarned: popPoints,
      currentReading: pop1Mi !== null ? `${pop1Mi.toLocaleString('en-US')} est. residents` : 'Pending address lookup',
      activeTierCondition: popTiers[popActiveIdx]?.condition ?? popTiers[1].condition,
      tiers: popTiers,
    },
  ];

  const rawTotal = CLEANBI_BASE_SCORE + factors.reduce((sum, f) => sum + f.pointsEarned, 0);
  const computedScore = Math.max(CLEANBI_SCORE_MIN_LIVE, Math.min(CLEANBI_SCORE_MAX_LIVE, rawTotal));
  const wasClamped = rawTotal !== computedScore;
  const isManualOverride = hasSiteMetrics && Math.abs(safeDisplayed - computedScore) >= 1;

  return {
    baseScore: CLEANBI_BASE_SCORE,
    factors,
    rawTotal,
    computedScore,
    displayedScore: safeDisplayed,
    displayedGrade: scoreToDetailedGradeLabel(safeDisplayed),
    computedGrade: scoreToFreeGrade(computedScore),
    wasClamped,
    isManualOverride,
    hasSiteMetrics,
    avgHouseholdSize:
      typeof input.avgHouseholdSize === 'number' && Number.isFinite(input.avgHouseholdSize)
        ? input.avgHouseholdSize
        : null,
  };
}

export interface PortfolioStoreCleanbiProvenance {
  sourceType: 'synced_site_audit' | 'saved_score' | 'store_underwriting_model';
  sourceLabel: string;
  gradeLabel: FreeLetterGrade | 'Needs Work';
  rows: Array<{
    label: string;
    value: string;
    deltaLabel?: string;
  }>;
  summaryNote: string;
}

/**
 * Explains how a specific portfolio store's CLEANBI™ score in BrokerWorkspaceApp
 * was derived — whether from a synced live site lookup, explicit saved grade,
 * or the operational underwriting baseline (status + uptime + rent ratio).
 */
export function describePortfolioStoreCleanbi(params: {
  cleanbiScore: number;
  explicitSavedScore?: number | null;
  isSyncedAddress?: boolean;
  syncedSiteBreakdown?: CleanbiScoreBreakdownResult | null;
  status: LocationStatus;
  machineCount: number;
  operationalCount: number;
  monthlyRent: number;
  monthlyRevenue: number;
  rentToRevenuePercent: number;
}): PortfolioStoreCleanbiProvenance {
  const gradeLabel = scoreToDetailedGradeLabel(params.cleanbiScore);

  if (params.isSyncedAddress && params.syncedSiteBreakdown?.hasSiteMetrics) {
    return {
      sourceType: 'synced_site_audit',
      sourceLabel: 'Synced Live Site Audit',
      gradeLabel,
      rows: params.syncedSiteBreakdown.factors.map((f) => ({
        label: f.shortLabel,
        value: f.currentReading,
        deltaLabel: `${f.pointsEarned >= 0 ? '+' : ''}${f.pointsEarned} pts`,
      })),
      summaryNote:
        'Synced from CLEANBI™ Prospector using live Census ACS demographics and Google Maps competitor counts.',
    };
  }

  if (
    typeof params.explicitSavedScore === 'number' &&
    Number.isFinite(params.explicitSavedScore)
  ) {
    const uptimePct =
      params.machineCount > 0
        ? `${Math.round((params.operationalCount / params.machineCount) * 100)}% (${params.operationalCount}/${params.machineCount})`
        : 'No fleet logged';
    return {
      sourceType: 'saved_score',
      sourceLabel: 'Saved CLEANBI™ Site Grade',
      gradeLabel,
      rows: [
        { label: 'Recorded Location Grade', value: `${Math.round(params.cleanbiScore)} / 100 (${gradeLabel})` },
        { label: 'Fleet Uptime', value: uptimePct },
        {
          label: 'Rent-to-Revenue',
          value: params.monthlyRevenue > 0 ? `${params.rentToRevenuePercent.toFixed(1)}%` : '—',
        },
      ],
      summaryNote:
        'Persisted CLEANBI™ score on this location record. Run this address in CLEANBI Prospector to refresh live Census & 1–3 mi rival counts.',
    };
  }

  // Operational baseline derivation matching `buildPortfolioSummaryMetrics`
  const statusDelta =
    params.status === 'active' ? 8 : params.status === 'maintenance' ? -6 : -10;
  const statusName =
    params.status === 'active'
      ? 'Active Operations'
      : params.status === 'maintenance'
        ? 'Maintenance'
        : 'In Setup';

  const uptimeDelta =
    params.machineCount > 0
      ? Math.round((params.operationalCount / params.machineCount - 0.85) * 28)
      : 0;
  const uptimeValue =
    params.machineCount > 0
      ? `${Math.round((params.operationalCount / params.machineCount) * 100)}% (${params.operationalCount}/${params.machineCount})`
      : 'No machines logged';

  const rentRatio = params.monthlyRevenue > 0 ? params.monthlyRent / params.monthlyRevenue : 0;
  let rentDelta = 0;
  if (params.monthlyRevenue > 0 && params.monthlyRent > 0) {
    if (rentRatio <= 0.18) rentDelta = 6;
    else if (rentRatio <= 0.22) rentDelta = 2;
    else if (rentRatio <= 0.28) rentDelta = -6;
    else rentDelta = -14;
  }

  return {
    sourceType: 'store_underwriting_model',
    sourceLabel: 'Store Underwriting Baseline (74 base)',
    gradeLabel,
    rows: [
      {
        label: 'Operating Status',
        value: statusName,
        deltaLabel: `${statusDelta >= 0 ? '+' : ''}${statusDelta} pts`,
      },
      {
        label: 'Fleet Uptime',
        value: uptimeValue,
        deltaLabel:
          params.machineCount > 0
            ? `${uptimeDelta >= 0 ? '+' : ''}${uptimeDelta} pts`
            : '0 pts',
      },
      {
        label: 'Rent-to-Revenue',
        value: params.monthlyRevenue > 0 ? `${params.rentToRevenuePercent.toFixed(1)}%` : '—',
        deltaLabel: `${rentDelta >= 0 ? '+' : ''}${rentDelta} pts`,
      },
    ],
    summaryNote:
      'Derived from store health until a live address audit is run in CLEANBI Prospector (Census renters, income & 1–3 mi competitors).',
  };
}
