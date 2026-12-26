import { z } from 'zod';

export const SCOUT_RADIUS_OPTIONS = [15, 30, 50, 75, 100] as const;
export type ScoutRadiusMiles = (typeof SCOUT_RADIUS_OPTIONS)[number];

export const SCOUT_LEAD_STAGES = [
  'Scouted',
  'Feeling-Out Sent',
  'Warm Reply',
  'BOV Delivered',
  'Sent to GSE Intake',
] as const;
export type ScoutLeadStage = (typeof SCOUT_LEAD_STAGES)[number];

export const SELLER_ARCHETYPES = [
  'Burned-Out Value-Add',
  'Squeezed Coin Operator',
  'Established Store — Long Review History',
] as const;
export type SellerArchetype = (typeof SELLER_ARCHETYPES)[number];

export const COMPETITION_PROFILES = ['squeezed', 'monopoly', 'balanced'] as const;
export type CompetitionProfile = (typeof COMPETITION_PROFILES)[number];

export const GSE_BROKER_NAME = 'Nick Kremers';
export const GSE_BROKER_TITLE = 'Business Broker — Laundromat Specialist';
export const GSE_BROKER_EMAIL = 'n.kremers@grandstageexits.com';
export const GSE_TOLL_FREE_PHONE = '(833) 473-9487 ext. 1008';
export const GSE_INTAKE_BASE_URL =
  'https://grandstageexitscrm.com/intake.html?b=Nick%20Kremers';
export const WBH_BOV_URL = 'https://washbizhub.com/laundromat-valuation-calculator';

export const GRAND_STAGE_CAN_SPAM_FOOTER = [
  '---',
  'Nick Kremers | Grand Stage Exits — Commercial Laundry M&A Advisory',
  `Grand Stage Exits Desk: ${GSE_TOLL_FREE_PHONE} | ${GSE_BROKER_EMAIL}`,
  'Grand Stage Exits Advisory Desk · WashBizHub Intelligence Network · Bentonville / Fort Smith, AR',
  'Confidential Owner Outreach: This is a private, one-to-one inquiry — never a public listing. Reply "STOP" or "Opt Out" anytime and we will immediately remove your store from future market updates.',
].join('\n');

/**
 * Verified ownership evidence. This is the ONLY place "years owned" may live.
 * It is null/empty by default and may only be populated from a real source
 * (county deed / property record, state business registration) or a manual
 * admin verification entry — NEVER from Google review math. Review history
 * is a listing-age hint, not ownership tenure.
 */
export const OWNERSHIP_EVIDENCE_SOURCES = [
  'deed_property_record',
  'business_registration',
  'manual_verification',
] as const;
export type OwnershipEvidenceSource = (typeof OWNERSHIP_EVIDENCE_SOURCES)[number];

export interface ScoutOwnershipEvidence {
  sourceType: OwnershipEvidenceSource;
  yearsOwned: number;
  sourceNote: string;
  verifiedAtIso: string;
}

export const scoutOwnershipEvidenceSchema = z.object({
  sourceType: z.enum(OWNERSHIP_EVIDENCE_SOURCES),
  yearsOwned: z.number().min(0).max(120),
  sourceNote: z.string().trim().max(500).default(''),
  verifiedAtIso: z.string().trim().max(64),
});

export const scoutTargetsRequestSchema = z.object({
  query: z
    .string()
    .trim()
    .min(2, 'Enter a U.S. city, ZIP code, or state to scout.')
    .max(140),
  radiusMiles: z
    .union([z.literal(15), z.literal(30), z.literal(50), z.literal(75), z.literal(100)])
    .default(30),
  filters: z
    .object({
      buyerOverlapOnly: z.boolean().default(false),
      valueAddAgingOnly: z.boolean().default(false),
      highMultipleSbaOnly: z.boolean().default(false),
      archetype: z.enum(['all', ...SELLER_ARCHETYPES]).default('all'),
      competitionMode: z.enum(['all', 'high_squeeze', 'low_monopoly']).default('all'),
      longReviewHistoryOnly: z.boolean().default(false),
    })
    .default({
      buyerOverlapOnly: false,
      valueAddAgingOnly: false,
      highMultipleSbaOnly: false,
      archetype: 'all',
      competitionMode: 'all',
      longReviewHistoryOnly: false,
    }),
  maxResults: z.number().int().min(5).max(30).default(24),
});

export type ScoutTargetsRequest = z.infer<typeof scoutTargetsRequestSchema>;

export const scoutLeadCreateSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{4,128}$/)
    .optional(),
  placeId: z.string().trim().max(140).default(''),
  storeName: z.string().trim().min(1, 'Store name is required.').max(160),
  address: z.string().trim().min(2, 'Store address is required.').max(240),
  city: z.string().trim().max(100).default(''),
  state: z.string().trim().max(8).default(''),
  zipCode: z.string().trim().max(16).default(''),
  phone: z.string().trim().max(40).default(''),
  website: z.string().trim().max(300).default(''),
  googleRating: z.number().min(0).max(5).default(0),
  reviewCount: z.number().int().min(0).max(50_000).default(0),
  exitScore: z.number().int().min(0).max(100).default(50),
  sellerArchetype: z.enum(SELLER_ARCHETYPES).default('Burned-Out Value-Add'),
  triggerLabel: z.string().trim().min(1).max(220),
  triggerTags: z.array(z.string().trim().min(1).max(48)).max(6).default([]),
  evidenceTags: z.array(z.string().trim().min(1).max(64)).max(6).default([]),
  bovLowUsd: z.number().min(0).max(50_000_000).default(0),
  bovHighUsd: z.number().min(0).max(50_000_000).default(0),
  estMultiple: z.number().min(0).max(12).default(3.5),
  matchedBuyerCount: z.number().int().min(0).max(500).default(0),
  matchedBudgetSummary: z.string().trim().max(80).default(''),
  renterPct: z.number().min(0).max(100).default(0),
  stage: z.enum(SCOUT_LEAD_STAGES).default('Scouted'),
  ownerName: z.string().trim().max(120).default(''),
  ownerEmail: z
    .string()
    .trim()
    .max(160)
    .refine(
      (val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val),
      'Enter a valid owner email address or leave blank.'
    )
    .default(''),
  ownerPhone: z.string().trim().max(40).default(''),
  ownerContactNotes: z.string().trim().max(2000).default(''),
  lastContactedAt: z.string().trim().max(64).default(''),
  ownershipEvidence: scoutOwnershipEvidenceSchema.nullable().default(null),
});

export type ScoutLeadCreateInput = z.infer<typeof scoutLeadCreateSchema>;

export const scoutLeadUpdateSchema = z
  .object({
    stage: z.enum(SCOUT_LEAD_STAGES).optional(),
    sellerArchetype: z.enum(SELLER_ARCHETYPES).optional(),
    evidenceTags: z.array(z.string().trim().min(1).max(64)).max(6).optional(),
    ownerName: z.string().trim().max(120).optional(),
    ownerEmail: z
      .string()
      .trim()
      .max(160)
      .refine(
        (val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val),
        'Enter a valid owner email address or leave blank.'
      )
      .optional(),
    ownerPhone: z.string().trim().max(40).optional(),
    ownerContactNotes: z.string().trim().max(2000).optional(),
    lastContactedAt: z.string().trim().max(64).optional(),
    ownershipEvidence: scoutOwnershipEvidenceSchema.nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'Provide at least one field to update.',
  });

export type ScoutLeadUpdateInput = z.infer<typeof scoutLeadUpdateSchema>;

export const scoutOutreachSendSchema = z.object({
  leadId: z.string().trim().max(128).optional(),
  placeId: z.string().trim().max(140).default(''),
  storeName: z.string().trim().min(1).max(160),
  storeAddress: z.string().trim().min(2).max(240),
  storeCity: z.string().trim().max(100).default(''),
  storeState: z.string().trim().max(8).default(''),
  storeZipCode: z.string().trim().max(16).default(''),
  storePhone: z.string().trim().max(40).default(''),
  storeWebsite: z.string().trim().max(300).default(''),
  googleRating: z.number().min(0).max(5).default(0),
  reviewCount: z.number().int().min(0).max(50_000).default(0),
  ownerEmail: z.string().trim().email('Enter a valid owner email address.').max(160),
  ownerName: z.string().trim().max(120).default(''),
  templateType: z.enum(['buyer_demand_match', 'market_multiple_bov']),
  subject: z.string().trim().min(3, 'Subject line is required.').max(180),
  bodyText: z.string().trim().min(20, 'Outreach message is too short.').max(6000),
  exitScore: z.number().int().min(0).max(100).default(65),
  sellerArchetype: z.enum(SELLER_ARCHETYPES).default('Burned-Out Value-Add'),
  triggerLabel: z.string().trim().max(220).default('Off-Market Deal Scout Target'),
  triggerTags: z.array(z.string().trim().max(48)).max(6).default([]),
  evidenceTags: z.array(z.string().trim().max(64)).max(6).default([]),
  bovLowUsd: z.number().min(0).max(50_000_000).default(0),
  bovHighUsd: z.number().min(0).max(50_000_000).default(0),
  estMultiple: z.number().min(0).max(12).default(3.5),
  matchedBuyerCount: z.number().int().min(0).max(500).default(0),
  matchedBudgetSummary: z.string().trim().max(80).default(''),
  renterPct: z.number().min(0).max(100).default(0),
});

export type ScoutOutreachSendInput = z.infer<typeof scoutOutreachSendSchema>;

export interface ScoutDimensionScore {
  score: number;
  weightPct: number;
  label: string;
  summary: string;
}

export interface ScoutSixDimensions {
  reviewFatigue: ScoutDimensionScore;
  reviewHistory: ScoutDimensionScore;
  locationDivergence: ScoutDimensionScore;
  competitiveDynamics: ScoutDimensionScore;
  utilitySolarStress: ScoutDimensionScore;
  buyerDemandOverlap: ScoutDimensionScore;
}

export type BuildingFormatType = 'standalone' | 'strip_center' | 'unknown';

export type WebFootprintStatus =
  | 'missing_website'
  | 'outdated_or_minimal'
  | 'active_web_presence';

export interface ScoutBuildingFootprintTelemetry {
  estimatedSqFt: number | null;
  roofAreaSqFt: number | null;
  buildingFormat: BuildingFormatType;
  buildingFormatReason: string;
  /**
   * Years spanned by the Google reviews Google returned (oldest sampled
   * review). This is Google LISTING history — a store-age hint only. It is
   * NOT ownership tenure: reviews survive a sale.
   */
  reviewHistoryYears: number | null;
  oldestReviewDateIso: string | null;
  /**
   * Months since the newest sampled CUSTOMER review. Owner responses to
   * reviews are never fetched, so this measures customer review inactivity
   * only — never "owner silence". Null when it cannot be computed from real
   * review dates.
   */
  reviewInactivityMonths: number | null;
  webFootprintStatus: WebFootprintStatus;
  perplexitySummary: string | null;
  localMarketMentions: string[];
}

export interface ScoutSolarUtilityTelemetry {
  electricCentsKwh: number;
  gasDollarsMcf: number;
  tariffTier: 'Low Tariff' | 'Moderate Tariff' | 'High Tariff';
  utilityProviderName: string | null;
  roofAreaSqFt: number | null;
  solarPotentialKw: number | null;
  solarAnnualOffsetUsd: number | null;
}

export interface ScoutLeadRecord {
  id: string;
  workspaceScope: 'broker_admin';
  placeId: string;
  storeName: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  phone: string;
  website: string;
  googleRating: number;
  reviewCount: number;
  exitScore: number;
  sellerArchetype: SellerArchetype;
  triggerLabel: string;
  triggerTags: string[];
  evidenceTags: string[];
  bovLowUsd: number;
  bovHighUsd: number;
  estMultiple: number;
  matchedBuyerCount: number;
  matchedBudgetSummary: string;
  renterPct: number;
  stage: ScoutLeadStage;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  ownerContactNotes: string;
  lastContactedAt: string;
  /** Verified ownership evidence only (deed / registration / manual). Null until a real source is entered. */
  ownershipEvidence: ScoutOwnershipEvidence | null;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ScoutTargetResult {
  id: string;
  placeId: string;
  storeName: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  lat: number;
  lng: number;
  distanceMiles: number;
  phone: string;
  website: string;
  googleRating: number;
  reviewCount: number;
  businessStatus: string;
  source: 'google_places_live' | 'mapped_registry';
  exitScore: number;
  sellerArchetype: SellerArchetype;
  archetypeReason: string;
  triggerLabel: string;
  triggerTags: string[];
  evidenceChips: string[];
  dimensions: ScoutSixDimensions;
  isBuyerOverlapMatch: boolean;
  isValueAddAgingMatch: boolean;
  isHighMultipleSbaMatch: boolean;
  /** True ONLY when real review-date evidence exists (reviewHistoryYears >= 8). Never fires on footprint/review-count signals alone. */
  isLongReviewHistoryMatch: boolean;
  competitionProfile: CompetitionProfile;
  squeezedByRivalName: string | null;
  squeezedByRivalDistanceMi: number | null;
  squeezedByRivalRating: number | null;
  agingReviewSignals: string[];
  /** Customer review inactivity (>= 12 months since newest sampled review). Owner responses are never fetched. */
  reviewInactivityDetected: boolean;
  /** Always null from the automated pipeline — populated only from a real ownership source or manual admin entry on a saved lead. */
  ownershipEvidence: ScoutOwnershipEvidence | null;
  geminiReviewSummary: string | null;
  nearbyRivalCount: number;
  rivalsWithin15MiCount: number;
  matchedBuyerCount: number;
  readyNowBuyerCount: number;
  matchedBudgetSummary: string;
  closestBuyerMiles: number | null;
  bovLowUsd: number;
  bovMidUsd: number;
  bovHighUsd: number;
  estMultiple: number;
  estAnnualGrossUsd: number;
  estAnnualSdeUsd: number;
  renterPct: number;
  medianIncomeUsd: number;
  hudTwoBrFmrUsd: number;
  walkScore: number | null;
  transitScore: number | null;
  buildingFootprint: ScoutBuildingFootprintTelemetry;
  utilitySolar: ScoutSolarUtilityTelemetry;
}

export interface ScoutTerritorySummary {
  query: string;
  displayName: string;
  stateCode: string;
  centerLat: number;
  centerLng: number;
  radiusMiles: ScoutRadiusMiles;
  renterPct: number;
  medianIncomeUsd: number;
  hudTwoBrFmrUsd: number;
  walkScore: number | null;
  electricCentsKwh: number;
  gasDollarsMcf: number;
  tariffTier: 'Low Tariff' | 'Moderate Tariff' | 'High Tariff';
  activeBuyerCountInTerritory: number;
  readyNowBuyerCount: number;
  buyerBudgetRangeLabel: string;
  totalScanned: number;
  totalMatched: number;
  archetypeCounts: Record<SellerArchetype, number>;
  apiSources: {
    googlePlaces: 'live' | 'fallback';
    geminiReviews: 'live' | 'heuristic';
    perplexitySonar: 'live' | 'not_configured';
    censusAcs: 'live' | 'calibrated';
    hudSafmr: 'live' | 'calibrated';
    walkScore: 'live' | 'not_configured';
    utilityTariffs: 'live' | 'calibrated';
    googleSolar: 'live' | 'not_configured';
    buyerMandates: 'live';
  };
}

export interface ScoutTargetsResponse {
  ok: true;
  territory: ScoutTerritorySummary;
  targets: ScoutTargetResult[];
}

export interface GeminiReviewAnalysisInput {
  fatigueScore: number; // 0..100
  signals: string[];
  reviewInactivityDetected: boolean;
  summary: string;
}

export interface ScoreScoutTargetInput {
  storeName: string;
  city: string;
  stateCode: string;
  rating: number;
  reviewCount: number;
  reviewSnippets: string[];
  reviewPublishDatesIso?: string[];
  hasWebsite: boolean;
  hasPhone: boolean;
  nearbyRivalCount: number;
  rivalsWithin15MiCount?: number;
  squeezedByRival?: {
    name: string;
    distanceMiles: number;
    rating: number;
    reviewCount: number;
  } | null;
  renterPct: number;
  medianIncomeUsd: number;
  hudTwoBrFmrUsd: number;
  stateHudBaselineUsd?: number;
  walkScore?: number | null;
  transitScore?: number | null;
  electricCentsKwh?: number;
  gasDollarsMcf?: number;
  tariffTier?: 'Low Tariff' | 'Moderate Tariff' | 'High Tariff';
  utilityProviderName?: string | null;
  roofAreaSqFt?: number | null;
  solarPotentialKw?: number | null;
  solarAnnualOffsetUsd?: number | null;
  stateAvgSalePriceUsd: number;
  stateBaselineMultiple: number;
  matchedBuyerCount: number;
  readyNowBuyerCount: number;
  matchedBudgetSummary: string;
  closestBuyerMiles: number | null;
  searchRadiusMiles: ScoutRadiusMiles;
  buildingFootprint?: ScoutBuildingFootprintTelemetry | null;
  geminiReviewAnalysis?: GeminiReviewAnalysisInput | null;
}

export interface ScoredScoutTargetMetrics {
  exitScore: number;
  sellerArchetype: SellerArchetype;
  archetypeReason: string;
  triggerLabel: string;
  triggerTags: string[];
  evidenceChips: string[];
  dimensions: ScoutSixDimensions;
  isBuyerOverlapMatch: boolean;
  isValueAddAgingMatch: boolean;
  isHighMultipleSbaMatch: boolean;
  isLongReviewHistoryMatch: boolean;
  competitionProfile: CompetitionProfile;
  agingReviewSignals: string[];
  reviewInactivityDetected: boolean;
  bovLowUsd: number;
  bovMidUsd: number;
  bovHighUsd: number;
  estMultiple: number;
  estAnnualGrossUsd: number;
  estAnnualSdeUsd: number;
}

const AGING_REVIEW_PATTERNS: Array<{ keyword: RegExp; label: string }> = [
  {
    keyword: /\b(broken|out of order|doesn'?t work|not working|down for weeks)\b/i,
    label: 'Broken washers/dryers',
  },
  {
    keyword: /\b(dryer|dryers).{0,30}(cold|broken|no heat|not hot|forever|takes forever|doesn'?t dry)/i,
    label: 'Dryer heat failures',
  },
  {
    keyword: /\b(quarters? only|coin only|no card|cash only|change machine|ate my|coin jam|jammed)\b/i,
    label: 'Coin-jam / legacy payment',
  },
  {
    keyword: /\b(dirty|filthy|rundown|run down|outdated|old machines|rust|mold|trash)\b/i,
    label: 'Cleanliness / aging fleet',
  },
  {
    keyword: /\b(leak|leaking|flooded|water on the floor)\b/i,
    label: 'Plumbing / drain stress',
  },
  {
    keyword: /\b(no attendant|nobody works|owner never|unattended|never answers|rude staff|no refund)\b/i,
    label: 'Attendant / owner neglect',
  },
];

export function detectAgingReviewSignals(reviewSnippets: string[]): string[] {
  const found = new Set<string>();
  for (const raw of reviewSnippets) {
    const text = String(raw || '').trim();
    if (!text) continue;
    for (const rule of AGING_REVIEW_PATTERNS) {
      if (rule.keyword.test(text)) {
        found.add(rule.label);
      }
    }
  }
  return Array.from(found).slice(0, 4);
}

const STRIP_CENTER_ADDRESS_REGEX =
  /\b(ste\.?|suite|unit|bldg\.?|apt\.?|space|lot\s*#?|plaza|shopping\s*center|center|mall|village|square|commons|crossing)\b|#\s*[a-z0-9-]+/i;

/**
 * Classifies a store as Standalone Building vs. Strip-Center / Inline Suite
 * and estimates usable commercial square footage using Google Places + Google Solar roof geometry.
 */
export function detectBuildingFormatAndSqFt(params: {
  address: string;
  roofAreaSqFt?: number | null;
  roofSegmentCount?: number | null;
  placeTypes?: string[];
  hasSubpremise?: boolean;
}): {
  buildingFormat: BuildingFormatType;
  estimatedSqFt: number | null;
  reason: string;
} {
  const addr = String(params.address || '').trim();
  const roof =
    typeof params.roofAreaSqFt === 'number' && params.roofAreaSqFt > 300
      ? Math.round(params.roofAreaSqFt)
      : null;
  const types = (params.placeTypes ?? []).map((t) => String(t).toLowerCase());
  const hasSuiteOrPlaza =
    Boolean(params.hasSubpremise) ||
    STRIP_CENTER_ADDRESS_REGEX.test(addr) ||
    types.some((t) => t.includes('shopping_mall') || t.includes('strip_mall'));

  if (hasSuiteOrPlaza) {
    // Strip-center inline suite: roof covers multi-tenant center, so scale sensibly to typical suite footprint
    const estSqFt = roof
      ? roof > 9_500
        ? Math.min(4_200, Math.max(2_000, Math.round((roof * 0.24) / 100) * 100))
        : Math.min(4_500, Math.max(1_600, Math.round((roof * 0.65) / 100) * 100))
      : null;
    return {
      buildingFormat: 'strip_center',
      estimatedSqFt: estSqFt,
      reason: roof
        ? `Inline strip-center suite (${roof.toLocaleString()} sf center roof via Google Solar)`
        : 'Inline strip-center / multi-tenant suite detected from Places address',
    };
  }

  if (roof !== null) {
    if (roof >= 1_200 && roof <= 8_500) {
      const estSqFt = Math.round((roof * 0.88) / 100) * 100;
      return {
        buildingFormat: 'standalone',
        estimatedSqFt: estSqFt,
        reason: `Standalone commercial building (~${estSqFt.toLocaleString()} sf via Google Solar roof geometry)`,
      };
    }
    if (roof > 8_500) {
      const estSqFt = Math.min(4_400, Math.max(2_200, Math.round((roof * 0.25) / 100) * 100));
      return {
        buildingFormat: 'strip_center',
        estimatedSqFt: estSqFt,
        reason: `Multi-tenant strip-center roofline (${roof.toLocaleString()} sf total roof via Google Solar)`,
      };
    }
  }

  return {
    buildingFormat: 'unknown',
    estimatedSqFt: roof ? Math.round((roof * 0.85) / 100) * 100 : null,
    reason: 'Google Places commercial street parcel (Solar roof imagery pending)',
  };
}

/**
 * Derives GOOGLE REVIEW HISTORY signals from Google Places review publish
 * timestamps — and nothing more.
 *
 * - `reviewHistoryYears`: years since the OLDEST review among the handful
 *   Google returns (at most ~5, relevance-sampled). It is a lower-bound hint
 *   on how long the Google listing has existed. It is NOT ownership tenure
 *   and NOT the store's true age: reviews survive a sale.
 * - `reviewInactivityMonths`: months since the NEWEST sampled customer
 *   review. Owner responses to reviews are never fetched, so this measures
 *   customer review inactivity only — never "owner silence".
 *
 * Both values are computed strictly from real review dates. When no usable
 * dates exist both are null and no evidence chip may render for them. There
 * is deliberately NO heuristic fallback number.
 */
export function computeReviewHistoryAndInactivity(
  reviewPublishDatesIso: string[] | undefined
): {
  reviewHistoryYears: number | null;
  oldestReviewDateIso: string | null;
  reviewInactivityMonths: number | null;
  reviewInactivityDetected: boolean;
} {
  const now = Date.now();
  const parsedDates = (reviewPublishDatesIso ?? [])
    .map((iso) => ({ iso, ms: Date.parse(iso) }))
    .filter((entry) => Number.isFinite(entry.ms) && entry.ms <= now + 86_400_000);

  let reviewHistoryYears: number | null = null;
  let oldestReviewDateIso: string | null = null;
  let reviewInactivityMonths: number | null = null;
  let reviewInactivityDetected = false;

  if (parsedDates.length > 0) {
    parsedDates.sort((a, b) => a.ms - b.ms);
    const oldest = parsedDates[0];
    const newest = parsedDates[parsedDates.length - 1];
    oldestReviewDateIso = oldest.iso;
    const yearsSpan = (now - oldest.ms) / (1000 * 60 * 60 * 24 * 365.25);
    if (yearsSpan >= 0.5) {
      reviewHistoryYears = Math.max(1, Math.round(yearsSpan));
    }
    const monthsSinceNewest = Math.max(
      0,
      Math.round((now - newest.ms) / (1000 * 60 * 60 * 24 * 30.4))
    );
    reviewInactivityMonths = monthsSinceNewest;
    if (monthsSinceNewest >= 12) {
      reviewInactivityDetected = true;
    }
  }

  return {
    reviewHistoryYears,
    oldestReviewDateIso,
    reviewInactivityMonths,
    reviewInactivityDetected,
  };
}

export function detectReviewInactivityFromReviews(
  reviewPublishDatesIso: string[] | undefined
): boolean {
  return computeReviewHistoryAndInactivity(reviewPublishDatesIso).reviewInactivityDetected;
}

export function formatShortUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  if (amount >= 1_000_000) {
    return `$${(amount / 1_000_000).toFixed(2).replace(/\.00$/, '')}M`;
  }
  return `$${Math.round(amount / 1000)}k`;
}

export function formatFullUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * 6-Dimension Multi-API Fatigue & Divergence Scoring Engine + Automatic Seller Archetype Classifier.
 *
 * Weighted Dimensions:
 *  1. Review Fatigue & Maintenance Stress (22%)
 *  2. Review History & Listing Age (16%) — Google review history only; NOT ownership tenure
 *  3. Location-vs-Store Divergence (20%)
 *  4. Competitive Squeeze vs. Monopoly Detector (14%)
 *  5. Utility Tariff & Solar Margin Stress (10%)
 *  6. Active Buyer-Demand Overlap (18%)
 */
export function scoreScoutTarget(input: ScoreScoutTargetInput): ScoredScoutTargetMetrics {
  const rating = Number.isFinite(input.rating) ? Math.max(0, Math.min(5, input.rating)) : 0;
  const reviewCount = Math.max(0, Math.round(input.reviewCount || 0));
  const renterPct = Math.max(5, Math.min(95, Math.round(input.renterPct || 42)));
  const nearbyRivalCount = Math.max(0, Math.round(input.nearbyRivalCount || 0));
  const rivalsWithin15MiCount = Math.max(
    0,
    Math.round(input.rivalsWithin15MiCount ?? Math.min(nearbyRivalCount, 2))
  );
  const walkScore = typeof input.walkScore === 'number' ? Math.round(input.walkScore) : null;
  const electricCents = Number.isFinite(input.electricCentsKwh)
    ? Number(input.electricCentsKwh)
    : 13.5;
  const gasMcf = Number.isFinite(input.gasDollarsMcf) ? Number(input.gasDollarsMcf) : 10.5;
  const tariffTier =
    input.tariffTier ??
    (electricCents >= 18 ? 'High Tariff' : electricCents >= 13.5 ? 'Moderate Tariff' : 'Low Tariff');
  const solarAnnualOffsetUsd =
    typeof input.solarAnnualOffsetUsd === 'number' && input.solarAnnualOffsetUsd > 0
      ? Math.round(input.solarAnnualOffsetUsd)
      : null;

  // Combine deterministic regex signals + Gemini review analysis + review timestamp history/inactivity
  const regexSignals = detectAgingReviewSignals(input.reviewSnippets || []);
  const geminiSignals = input.geminiReviewAnalysis?.signals ?? [];
  const agingReviewSignals = Array.from(new Set([...geminiSignals, ...regexSignals])).slice(0, 4);
  const reviewHistory = computeReviewHistoryAndInactivity(input.reviewPublishDatesIso);
  const fp = input.buildingFootprint ?? null;
  const reviewHistoryYears = fp?.reviewHistoryYears ?? reviewHistory.reviewHistoryYears;
  const reviewInactivityMonths =
    fp?.reviewInactivityMonths ?? reviewHistory.reviewInactivityMonths;
  const reviewInactivityDetected =
    Boolean(input.geminiReviewAnalysis?.reviewInactivityDetected) ||
    reviewHistory.reviewInactivityDetected ||
    (reviewInactivityMonths !== null && reviewInactivityMonths >= 12);

  // Dimension 1: Review Fatigue & Maintenance Stress (22%)
  let d1Score = 24;
  if (input.geminiReviewAnalysis) {
    d1Score = clamp100(
      input.geminiReviewAnalysis.fatigueScore * 0.72 +
        (rating > 0 && rating < 3.8 ? 22 : rating > 0 && rating < 4.1 ? 10 : 0) +
        (reviewInactivityDetected ? 12 : 0)
    );
  } else {
    if (rating > 0 && rating < 3.4) d1Score += 36;
    else if (rating > 0 && rating < 3.8) d1Score += 26;
    else if (rating > 0 && rating < 4.1) d1Score += 12;
    d1Score += Math.min(30, agingReviewSignals.length * 14);
    if (reviewInactivityDetected) d1Score += 14;
    if (!input.hasWebsite) d1Score += 8;
    d1Score = clamp100(d1Score);
  }
  const d1Summary =
    agingReviewSignals.length > 0
      ? `${agingReviewSignals.slice(0, 2).join(', ')}${
          reviewInactivityDetected
            ? ` · no new reviews in ${reviewInactivityMonths && reviewInactivityMonths >= 12 ? `${reviewInactivityMonths}mo` : '12mo+'}`
            : ''
        }`
      : rating > 0 && rating < 3.8
        ? `${rating.toFixed(1)}★ rating across ${reviewCount} reviews${reviewInactivityDetected ? ' · reviews gone quiet' : ''}`
        : rating >= 4.2
          ? `Well-maintained ${rating.toFixed(1)}★ reputation (${reviewCount} reviews)`
          : 'Moderate operational rating signal';

  // Dimension 2: Review History & Listing Age, Building Footprint & Web Presence (16%)
  // Powered by Google Places review history (oldest sampled review — a listing-age
  // hint, NEVER ownership tenure), Google Solar roof footprint, and Perplexity Sonar.
  // Standalone format / review count / missing website remain footprint signals in
  // this dimension's score, but they can NEVER produce the long-review-history flag.
  const buildingFormat: BuildingFormatType = fp?.buildingFormat ?? 'unknown';
  const buildingSqFt = fp?.estimatedSqFt ?? input.roofAreaSqFt ?? null;
  const webFootprintStatus: WebFootprintStatus =
    fp?.webFootprintStatus ?? (!input.hasWebsite ? 'missing_website' : 'active_web_presence');
  const perplexityMentions = fp?.localMarketMentions ?? [];

  // GATED: the long-review-history flag fires ONLY on real review-date evidence.
  const isLongReviewHistoryMatch = reviewHistoryYears !== null && reviewHistoryYears >= 8;

  let d2Score = 36;
  if (reviewHistoryYears !== null) {
    if (reviewHistoryYears >= 10) d2Score += 34;
    else if (reviewHistoryYears >= 7) d2Score += 24;
    else if (reviewHistoryYears >= 4) d2Score += 12;
  } else if (reviewCount >= 100) {
    d2Score += 18;
  }
  if (buildingFormat === 'standalone') d2Score += 22;
  else if (buildingFormat === 'strip_center') d2Score += 8;
  if (webFootprintStatus === 'missing_website') d2Score += 12;
  else if (webFootprintStatus === 'outdated_or_minimal') d2Score += 8;
  if (perplexityMentions.length > 0) d2Score += 6;
  d2Score = clamp100(d2Score);

  const formatLabel =
    buildingFormat === 'standalone'
      ? 'Standalone Bldg'
      : buildingFormat === 'strip_center'
        ? 'Strip-Center Suite'
        : 'Commercial Parcel';
  const d2Summary =
    reviewHistoryYears !== null && reviewHistoryYears >= 5
      ? `Reviews span ~${reviewHistoryYears} yrs · ${formatLabel}${
          buildingSqFt ? ` (~${buildingSqFt.toLocaleString()} sf)` : ''
        }`
      : buildingFormat === 'standalone'
        ? `Standalone building${buildingSqFt ? ` (~${buildingSqFt.toLocaleString()} sf via Solar)` : ' (SBA 504 candidate)'}`
        : buildingSqFt
          ? `${formatLabel} (~${buildingSqFt.toLocaleString()} sf via Solar)`
          : !input.hasWebsite
            ? 'No website · minimal web footprint'
            : `${formatLabel} · Google Places verified`;

  // Dimension 3: Location-vs-Store Divergence — "A+ Dirt, C- Store" (20%)
  const hudRatio =
    input.stateHudBaselineUsd && input.stateHudBaselineUsd > 0
      ? input.hudTwoBrFmrUsd / input.stateHudBaselineUsd
      : input.hudTwoBrFmrUsd / 1450;
  let dirtStrength = 35;
  if (renterPct >= 62) dirtStrength += 32;
  else if (renterPct >= 55) dirtStrength += 24;
  else if (renterPct >= 46) dirtStrength += 12;
  if (walkScore !== null) {
    if (walkScore >= 75) dirtStrength += 20;
    else if (walkScore >= 58) dirtStrength += 12;
  }
  if (hudRatio >= 1.12 || input.hudTwoBrFmrUsd >= 1750) dirtStrength += 14;
  else if (hudRatio >= 0.96 || input.hudTwoBrFmrUsd >= 1250) dirtStrength += 8;
  dirtStrength = clamp100(dirtStrength);

  const storeUnderperforming =
    (rating > 0 && rating < 3.9) || agingReviewSignals.length > 0 || !input.hasWebsite;
  const divergenceBonus = dirtStrength >= 68 && storeUnderperforming ? 22 : dirtStrength >= 58 ? 8 : 0;
  const d3Score = clamp100(dirtStrength * 0.8 + divergenceBonus);

  const isAPlusDirtCMinusStore = renterPct >= 55 && storeUnderperforming;
  const d3Summary = isAPlusDirtCMinusStore
    ? `A+ Dirt (${renterPct}% renters${walkScore !== null ? `, Walk ${walkScore}` : ''}) vs. aging store`
    : `${renterPct}% renter share · ${formatFullUsd(input.hudTwoBrFmrUsd)}/mo 2BR FMR${
        walkScore !== null ? ` · Walk ${walkScore}` : ''
      }`;

  // Dimension 4: Competitive Squeeze vs. Monopoly Detector (14%)
  const rival = input.squeezedByRival ?? null;
  const isSqueezed =
    Boolean(
      rival &&
        rival.distanceMiles <= 1.5 &&
        rival.rating >= 4.1 &&
        (rating === 0 || rival.rating >= rating + 0.35 || !input.hasWebsite || agingReviewSignals.length > 0)
    );
  const isMonopoly = !isSqueezed && renterPct >= 50 && rivalsWithin15MiCount <= 2;
  const competitionProfile: CompetitionProfile = isSqueezed
    ? 'squeezed'
    : isMonopoly
      ? 'monopoly'
      : 'balanced';

  let d4Score = 44;
  if (isSqueezed) {
    d4Score = clamp100(76 + (rival && rival.distanceMiles <= 0.8 ? 16 : 8));
  } else if (isMonopoly) {
    d4Score = clamp100(70 + (rivalsWithin15MiCount === 0 ? 20 : rivalsWithin15MiCount === 1 ? 12 : 6));
  } else if (rivalsWithin15MiCount >= 5) {
    d4Score = 54;
  }
  const d4Summary = isSqueezed && rival
    ? `Squeezed by ${rival.name} (${rival.rating.toFixed(1)}★, ${rival.distanceMiles.toFixed(1)}mi)`
    : isMonopoly
      ? `Low-competition pocket (${rivalsWithin15MiCount} rival${rivalsWithin15MiCount === 1 ? '' : 's'} within 1.5mi)`
      : `${rivalsWithin15MiCount} rival${rivalsWithin15MiCount === 1 ? '' : 's'} within 1.5mi`;

  // Dimension 5: Utility Tariff & Solar Margin Stress (10%)
  let d5Score = 34;
  if (tariffTier === 'High Tariff' || electricCents >= 18) d5Score += 34;
  else if (tariffTier === 'Moderate Tariff' || electricCents >= 13.5) d5Score += 18;
  if (gasMcf >= 13) d5Score += 12;
  if (solarAnnualOffsetUsd !== null && solarAnnualOffsetUsd >= 10_000) d5Score += 20;
  else if (solarAnnualOffsetUsd !== null && solarAnnualOffsetUsd >= 4_500) d5Score += 12;
  if (agingReviewSignals.length > 0 && tariffTier !== 'Low Tariff') d5Score += 10;
  d5Score = clamp100(d5Score);

  const d5Summary = `${electricCents.toFixed(1)}¢/kWh (${tariffTier})${
    solarAnnualOffsetUsd ? ` · ${formatShortUsd(solarAnnualOffsetUsd)}/yr roof solar upside` : ''
  }`;

  // Dimension 6: Active Buyer-Demand Overlap (18%)
  let d6Score = 22;
  if (input.matchedBuyerCount >= 4) d6Score = 96;
  else if (input.matchedBuyerCount === 3) d6Score = 88;
  else if (input.matchedBuyerCount === 2) d6Score = 78;
  else if (input.matchedBuyerCount === 1) d6Score = 64;
  if (input.readyNowBuyerCount > 0) d6Score = clamp100(d6Score + 8);
  const d6Summary =
    input.matchedBuyerCount > 0
      ? `${input.matchedBuyerCount} active GSE buyer${input.matchedBuyerCount === 1 ? '' : 's'} within ${input.searchRadiusMiles}mi${
          input.matchedBudgetSummary ? ` (${input.matchedBudgetSummary})` : ''
        }`
      : `No direct radius mandate yet — statewide GSE buyer pool available`;

  // Weighted Composite Exit-Motivation & Deal Score (0–100)
  const composite =
    d1Score * 0.22 +
    d2Score * 0.16 +
    d3Score * 0.2 +
    d4Score * 0.14 +
    d5Score * 0.1 +
    d6Score * 0.18;
  const exitScore = Math.max(20, Math.min(98, Math.round(composite)));

  // Automatic Seller Archetype Classification (1 of 3 exact archetypes)
  const burnedOutPoints =
    (isAPlusDirtCMinusStore ? 42 : 0) +
    (agingReviewSignals.length * 16) +
    (rating > 0 && rating < 3.8 ? 26 : 0) +
    (reviewInactivityDetected ? 16 : 0);

  const squeezedPoints =
    (isSqueezed ? 54 : 0) +
    (tariffTier === 'High Tariff' ? 22 : tariffTier === 'Moderate Tariff' ? 10 : 0) +
    (!input.hasWebsite ? 10 : 0) +
    (agingReviewSignals.some((s) => /coin/i.test(s)) ? 18 : 0);

  const establishedPoints =
    (isLongReviewHistoryMatch ? 42 : 0) +
    (buildingFormat === 'standalone' ? 24 : 0) +
    (rating >= 4.0 || rating === 0 ? 22 : 0) +
    (isMonopoly ? 24 : 0) +
    (reviewCount >= 55 && rating >= 4.0 ? 12 : 0);

  const hasFatigueSignal = agingReviewSignals.length > 0 || (rating > 0 && rating < 3.9);

  let sellerArchetype: SellerArchetype;
  let archetypeReason: string;
  if (squeezedPoints >= burnedOutPoints && squeezedPoints >= establishedPoints && isSqueezed) {
    sellerArchetype = 'Squeezed Coin Operator';
    archetypeReason = rival
      ? `${rival.rating.toFixed(1)}★ rival ${rival.distanceMiles.toFixed(1)}mi away + ${electricCents.toFixed(
          1
        )}¢/kWh ${tariffTier.toLowerCase()} margin pressure.`
      : `Elevated ${tariffTier.toLowerCase()} utility squeeze against newer nearby competition.`;
  } else if (burnedOutPoints >= establishedPoints && hasFatigueSignal) {
    sellerArchetype = 'Burned-Out Value-Add';
    archetypeReason = isAPlusDirtCMinusStore
      ? `A+ ${renterPct}% renter dirt paired with ${
          agingReviewSignals[0]?.toLowerCase() || `${rating.toFixed(1)}★ maintenance fatigue`
        }.`
      : `Maintenance & operational fatigue signals create prime as-is retool buyer demand.`;
  } else if (isLongReviewHistoryMatch) {
    // GATED: this archetype is named for review history, so it may only be
    // assigned when real review-date evidence exists (see isLongReviewHistoryMatch).
    sellerArchetype = 'Established Store — Long Review History';
    archetypeReason = `Google reviews span ${reviewHistoryYears}+ years (oldest sampled review)${
      buildingFormat === 'standalone' ? ' in a standalone building' : ''
    } in a ${isMonopoly ? 'low-competition' : 'proven'} corridor. Review history shows listing age only — ownership tenure is unverified.`;
  } else if (hasFatigueSignal) {
    sellerArchetype = 'Burned-Out Value-Add';
    archetypeReason = `Maintenance & operational fatigue signals create prime as-is retool buyer demand.`;
  } else {
    sellerArchetype = 'Burned-Out Value-Add';
    archetypeReason = `Balanced local signals — standard off-market buyer-demand angle; no single dominant exit trigger identified.`;
  }

  // Filter flags
  const isBuyerOverlapMatch = input.matchedBuyerCount > 0;
  const isValueAddAgingMatch =
    sellerArchetype === 'Burned-Out Value-Add' ||
    (rating > 0 && rating < 3.8 && renterPct >= 50) ||
    (agingReviewSignals.length > 0 && renterPct >= 50);
  const isHighMultipleSbaMatch =
    renterPct >= 48 &&
    nearbyRivalCount <= 4 &&
    (rating === 0 || rating >= 3.8) &&
    input.hudTwoBrFmrUsd >= 1150;

  // Estimated Market Multiple & Confidential BOV Range
  const baseMult = Math.max(2.9, Math.min(4.6, input.stateBaselineMultiple || 3.6));
  let multAdjust = 0;
  if (renterPct >= 60) multAdjust += 0.35;
  else if (renterPct >= 50) multAdjust += 0.15;
  if (isMonopoly) multAdjust += 0.25;
  else if (isSqueezed) multAdjust -= 0.2;
  if (rating >= 4.2 && reviewCount >= 50) multAdjust += 0.25;
  else if (rating > 0 && rating < 3.6) multAdjust -= 0.35;
  if (input.matchedBuyerCount >= 2) multAdjust += 0.15;
  if (buildingFormat === 'standalone') multAdjust += 0.15;

  const estMultiple = Number(Math.max(2.6, Math.min(4.95, baseMult + multAdjust)).toFixed(2));

  const baseMid = Math.max(165_000, Math.min(1_250_000, input.stateAvgSalePriceUsd || 385_000));
  let sizeFactor = 1.0;
  if (buildingSqFt && buildingSqFt > 800) {
    sizeFactor = Math.max(0.7, Math.min(1.65, buildingSqFt / 2600));
  } else if (reviewCount >= 180) {
    sizeFactor = 1.28;
  } else if (reviewCount >= 90) {
    sizeFactor = 1.12;
  } else if (reviewCount > 0 && reviewCount < 25) {
    sizeFactor = 0.84;
  }

  const renterFactor = renterPct >= 60 ? 1.08 : renterPct <= 35 ? 0.9 : 1.0;
  const ratingFactor = rating > 0 && rating < 3.5 ? 0.86 : rating >= 4.3 ? 1.08 : 1.0;

  const rawMid = baseMid * sizeFactor * renterFactor * ratingFactor;
  const bovMidUsd = Math.round(rawMid / 5000) * 5000;
  const bovLowUsd = Math.max(95_000, Math.round((bovMidUsd * 0.84) / 5000) * 5000);
  const bovHighUsd = Math.round((bovMidUsd * 1.18) / 5000) * 5000;
  const estAnnualSdeUsd = Math.round(bovMidUsd / Math.max(2.5, estMultiple));
  const estAnnualGrossUsd = Math.round(estAnnualSdeUsd / 0.32);

  // Plain-English Multi-API Evidence Chips (strictly <= 6 chips, <= 64 chars each)
  const evidenceChips: string[] = [];
  if (input.matchedBuyerCount > 0) {
    evidenceChips.push(
      `${input.matchedBuyerCount} GSE Buyer${input.matchedBuyerCount === 1 ? '' : 's'} <=${input.searchRadiusMiles}mi`
    );
  }
  if (isAPlusDirtCMinusStore) {
    evidenceChips.push(`A+ Dirt (${renterPct}% Renter) · C- Store`);
  } else {
    evidenceChips.push(`${renterPct}% Renter ZIP${walkScore !== null ? ` · Walk ${walkScore}` : ''}`);
  }
  if (agingReviewSignals.length > 0) {
    evidenceChips.push(agingReviewSignals[0]);
  } else if (reviewInactivityDetected) {
    evidenceChips.push(
      reviewInactivityMonths && reviewInactivityMonths >= 12
        ? `No New Reviews in ${reviewInactivityMonths}mo`
        : 'No New Reviews in 12mo+'
    );
  }
  if (isSqueezed && rival) {
    evidenceChips.push(`${rival.rating.toFixed(1)}★ Rival ${rival.distanceMiles.toFixed(1)}mi Away`);
  } else if (isMonopoly) {
    evidenceChips.push(`Low Competition (${rivalsWithin15MiCount} <=1.5mi)`);
  }
  if (reviewHistoryYears !== null && reviewHistoryYears >= 7) {
    evidenceChips.push(
      `${reviewHistoryYears}yr+ Review History${buildingFormat === 'standalone' ? ' · Standalone' : ''}`
    );
  } else if (buildingFormat === 'standalone') {
    evidenceChips.push(
      `Standalone Bldg${buildingSqFt ? ` (~${buildingSqFt.toLocaleString()} sf)` : ''}`
    );
  } else if (buildingFormat === 'strip_center' && buildingSqFt) {
    evidenceChips.push(`Strip-Center (~${buildingSqFt.toLocaleString()} sf)`);
  }
  if (solarAnnualOffsetUsd && solarAnnualOffsetUsd >= 5_000) {
    evidenceChips.push(`${formatShortUsd(solarAnnualOffsetUsd)}/yr Solar Upside`);
  } else if (tariffTier === 'High Tariff') {
    evidenceChips.push(`High Tariff (${electricCents.toFixed(1)}¢/kWh)`);
  } else if (webFootprintStatus === 'missing_website') {
    evidenceChips.push('No Website · Legacy Footprint');
  }

  const triggerTags: string[] = [];
  if (isBuyerOverlapMatch) triggerTags.push('Active Buyer Overlap');
  if (isValueAddAgingMatch) triggerTags.push('Retool / Value-Add');
  if (isSqueezed) triggerTags.push('Squeezed Coin');
  if (isMonopoly) triggerTags.push('Low Competition');
  if (isLongReviewHistoryMatch) triggerTags.push('Long Review History');
  if (isHighMultipleSbaMatch) triggerTags.push('High-Multiple SBA');

  let triggerLabel: string;
  if (input.matchedBuyerCount > 0) {
    const budgetPart = input.matchedBudgetSummary ? ` (${input.matchedBudgetSummary})` : '';
    triggerLabel = `${input.matchedBuyerCount} Active GSE Buyer${
      input.matchedBuyerCount === 1 ? '' : 's'
    } Within ${input.searchRadiusMiles}mi${budgetPart}`;
  } else if (sellerArchetype === 'Squeezed Coin Operator' && rival) {
    triggerLabel = `Squeezed by ${rival.rating.toFixed(1)}★ Rival (${rival.distanceMiles.toFixed(1)}mi) · ${electricCents.toFixed(1)}¢/kWh`;
  } else if (sellerArchetype === 'Burned-Out Value-Add' && rating > 0) {
    triggerLabel = `${rating.toFixed(1)}★ in ${renterPct}% Renter ZIP — Prime Retool Exit`;
  } else if (reviewHistoryYears !== null && reviewHistoryYears >= 8) {
    triggerLabel = `${reviewHistoryYears}yr+ Google Review History${buildingFormat === 'standalone' ? ' · Standalone Bldg' : ''} · Est. ${estMultiple.toFixed(1)}x SDE`;
  } else if (isHighMultipleSbaMatch) {
    triggerLabel = `High-Demand Metro · Est. ${estMultiple.toFixed(1)}x+ SDE`;
  } else {
    triggerLabel = `${renterPct}% Renter Market · Est. ${estMultiple.toFixed(1)}x SDE`;
  }

  const dimensions: ScoutSixDimensions = {
    reviewFatigue: {
      score: d1Score,
      weightPct: 22,
      label: 'Review Fatigue',
      summary: d1Summary,
    },
    reviewHistory: {
      score: d2Score,
      weightPct: 16,
      label: 'Review History & Footprint',
      summary: d2Summary,
    },
    locationDivergence: {
      score: d3Score,
      weightPct: 20,
      label: 'Dirt vs. Store',
      summary: d3Summary,
    },
    competitiveDynamics: {
      score: d4Score,
      weightPct: 14,
      label: isSqueezed ? 'Rival Squeeze' : isMonopoly ? 'Monopoly Pocket' : 'Competition',
      summary: d4Summary,
    },
    utilitySolarStress: {
      score: d5Score,
      weightPct: 10,
      label: 'Utility & Solar',
      summary: d5Summary,
    },
    buyerDemandOverlap: {
      score: d6Score,
      weightPct: 18,
      label: 'GSE Buyer Overlap',
      summary: d6Summary,
    },
  };

  return {
    exitScore,
    sellerArchetype,
    archetypeReason,
    triggerLabel,
    triggerTags: triggerTags.slice(0, 6),
    evidenceChips: evidenceChips.map((c) => c.slice(0, 64)).slice(0, 6),
    dimensions,
    isBuyerOverlapMatch,
    isValueAddAgingMatch,
    isHighMultipleSbaMatch,
    isLongReviewHistoryMatch,
    competitionProfile,
    agingReviewSignals,
    reviewInactivityDetected,
    bovLowUsd,
    bovMidUsd,
    bovHighUsd,
    estMultiple,
    estAnnualGrossUsd,
    estAnnualSdeUsd,
  };
}

export interface FeelingOutOutreachBundle {
  sellerArchetype: SellerArchetype;
  buyerDemandMatch: {
    emailSubject: string;
    emailBody: string;
    smsBody: string;
  };
  marketMultipleBov: {
    emailSubject: string;
    emailBody: string;
  };
  printableTearSheet: {
    headline: string;
    subheadline: string;
    complimentaryOfferHeadline: string;
    complimentaryOfferBody: string;
    sellerArchetype: SellerArchetype;
    archetypeAngle: string;
    evidenceChips: string[];
    storeName: string;
    storeAddress: string;
    cityState: string;
    buyerDemandBullet: string;
    renterMarketBullet: string;
    valuationRangeLabel: string;
    multipleLabel: string;
    triggerInsight: string;
    noPressureOptions: string[];
    bovUrl: string;
    gseIntakeUrl: string;
    brokerName: string;
    brokerTitle: string;
    brokerEmail: string;
    tollFreePhone: string;
    issuedDateLabel: string;
  };
}

export function buildScoutGseIntakeUrl(params: {
  storeName: string;
  address: string;
  city?: string;
  state?: string;
  bovLowUsd?: number;
  bovHighUsd?: number;
  sellerArchetype?: SellerArchetype;
  evidenceTags?: string[];
  triggerLabel?: string;
}): string {
  const extra: string[] = [`source=${encodeURIComponent('wbh_deal_scout')}`];
  if (params.storeName) {
    extra.push(`business_name=${encodeURIComponent(params.storeName.slice(0, 120))}`);
  }
  if (params.address) {
    extra.push(`address=${encodeURIComponent(params.address.slice(0, 180))}`);
  }
  if (params.city) {
    extra.push(`city=${encodeURIComponent(params.city.slice(0, 80))}`);
  }
  if (params.state) {
    extra.push(`state=${encodeURIComponent(params.state.slice(0, 8))}`);
  }
  if (params.sellerArchetype) {
    extra.push(`archetype=${encodeURIComponent(params.sellerArchetype)}`);
  }
  const noteParts = [
    params.sellerArchetype ? `Archetype: ${params.sellerArchetype}` : '',
    params.bovLowUsd && params.bovHighUsd
      ? `Est. BOV ${formatShortUsd(params.bovLowUsd)}-${formatShortUsd(params.bovHighUsd)}`
      : '',
    params.evidenceTags && params.evidenceTags.length > 0
      ? `Evidence: ${params.evidenceTags.slice(0, 3).join('; ')}`
      : params.triggerLabel || '',
  ].filter(Boolean);
  if (noteParts.length > 0) {
    extra.push(`notes=${encodeURIComponent(noteParts.join(' | ').slice(0, 300))}`);
  }
  return `${GSE_INTAKE_BASE_URL}&${extra.join('&')}`;
}

export function buildFeelingOutTemplates(
  target: Pick<
    ScoutTargetResult,
    | 'storeName'
    | 'address'
    | 'city'
    | 'state'
    | 'zipCode'
    | 'sellerArchetype'
    | 'evidenceChips'
    | 'matchedBuyerCount'
    | 'matchedBudgetSummary'
    | 'renterPct'
    | 'hudTwoBrFmrUsd'
    | 'walkScore'
    | 'bovLowUsd'
    | 'bovHighUsd'
    | 'estMultiple'
    | 'triggerLabel'
    | 'googleRating'
    | 'agingReviewSignals'
    | 'buildingFootprint'
    | 'utilitySolar'
  >,
  radiusMiles: ScoutRadiusMiles,
  ownerName = ''
): FeelingOutOutreachBundle {
  const archetype = target.sellerArchetype || 'Burned-Out Value-Add';
  const greetingName = ownerName.trim() ? ownerName.trim() : `${target.storeName} Owner`;
  const cityLabel = target.city || 'your market';
  const zipLabel = target.zipCode ? `ZIP ${target.zipCode}` : cityLabel;
  const cityState = [target.city, target.state].filter(Boolean).join(', ') || 'your local market';
  const bovRange = `${formatShortUsd(target.bovLowUsd)}–${formatShortUsd(target.bovHighUsd)}`;
  const gseUrl = buildScoutGseIntakeUrl({
    storeName: target.storeName,
    address: target.address,
    city: target.city,
    state: target.state,
    bovLowUsd: target.bovLowUsd,
    bovHighUsd: target.bovHighUsd,
    sellerArchetype: archetype,
    evidenceTags: target.evidenceChips,
    triggerLabel: target.triggerLabel,
  });

  const buyerClause =
    target.matchedBuyerCount > 0
      ? `We have ${target.matchedBuyerCount} pre-vetted SBA 7(a) and cash buyer${
          target.matchedBuyerCount === 1 ? '' : 's'
        } actively searching within ${radiusMiles} miles of ${cityLabel}${
          target.matchedBudgetSummary ? ` (${target.matchedBudgetSummary} target range)` : ''
        }`
      : `We have active, SBA 7(a)-qualified buyers registered with Grand Stage Exits searching within ${radiusMiles} miles of ${cityLabel}`;

  const solarClause = target.utilitySolar?.solarAnnualOffsetUsd
    ? ` and buyer-funded efficiency/solar upgrades (est. ${formatShortUsd(
        target.utilitySolar.solarAnnualOffsetUsd
      )}/yr utility offset)`
    : '';
  const walkClause =
    typeof target.walkScore === 'number' ? `, Walk Score ${target.walkScore}` : '';
  const isStandalone = target.buildingFootprint?.buildingFormat === 'standalone';
  const reviewHistoryYears = target.buildingFootprint?.reviewHistoryYears ?? null;
  const reviewHistoryClause =
    reviewHistoryYears && reviewHistoryYears >= 8
      ? `Stores with long Google review histories (${reviewHistoryYears}+ years of reviews) in ${cityLabel}`
      : `Established stores in ${cityLabel}`;

  // Complimentary $2,500+ Institutional BOV & Retirement Exit Roadmap Offer
  const complimentaryOfferCore = `We'd like to prepare a complimentary Institutional Broker Opinion of Value (BOV) & Retirement Exit Roadmap for ${target.storeName} (normally $2,500+ in commercial underwriting, $0 obligation)—showing an estimated 2026 market multiple range based on regional data, live SBA 7(a) buyer demand in ${zipLabel}, and the specific pre-listing adjustments that maximize your retirement walk-away number. The estimate is a starting point — a confidential valuation with your real numbers is the accurate version.`;

  // Archetype-specific respectful positioning anchored around the complimentary BOV & Retirement Exit Roadmap
  let archetypeBuyerHook: string;
  let archetypeMarketInsight: string;
  let archetypeTearSheetAngle: string;
  let buyerEmailSubject: string;

  if (archetype === 'Burned-Out Value-Add') {
    buyerEmailSubject = `Complimentary Institutional BOV & Retirement Exit Roadmap for ${target.storeName} (${cityLabel})`;
    archetypeBuyerHook = `Specifically, our active buyers in ${cityState} are actively pursuing well-located ${target.renterPct}% renter corridors${walkClause} where they can acquire as-is and handle future equipment or card upgrades after closing—so your complimentary Retirement Exit Roadmap will show both your as-is exit value today and which low-cost pre-listing adjustments maximize your retirement walk-away number without funding a costly retool.`;
    archetypeMarketInsight = `Because ${target.storeName} sits in a strong ${target.renterPct}% renter trade area (~${formatFullUsd(
      target.hudTwoBrFmrUsd
    )}/mo 2BR rent benchmark${walkClause}), SBA 7(a) and multi-store buyers are paying solid multiples as-is. Your complimentary Institutional BOV & Retirement Exit Roadmap ($2,500+ underwriting value) maps an estimated 2026 multiple range from regional data — your real numbers set the final figure — plus the lease/documentation moves so you keep every dollar at retirement.`;
    archetypeTearSheetAngle =
      'As-Is Retirement Exit Advantage: Multi-store & SBA 7(a) buyers pay for strong renter dirt and fund future machine/card upgrades after closing.';
  } else if (archetype === 'Squeezed Coin Operator') {
    buyerEmailSubject = `Complimentary $2,500+ BOV & Retirement Exit Roadmap — ${target.storeName} (${cityLabel})`;
    archetypeBuyerHook = `With commercial power near ${target.utilitySolar.electricCentsKwh.toFixed(
      1
    )}¢/kWh and newer capital entering ${cityLabel}, regional multi-store buyers who spread route labor${solarClause} are paying strong 2026 multiples to acquire established locations quietly today. Your complimentary Institutional BOV & Retirement Exit Roadmap breaks down your exact margin levers and exit timing so you lock in peak retirement equity before competition compresses multiples.`;
    archetypeMarketInsight = `In ${cityState}, elevated utility tariffs (${target.utilitySolar.electricCentsKwh.toFixed(
      1
    )}¢/kWh) and nearby competitors make pre-exit planning critical. Your complimentary BOV & Retirement Exit Roadmap ($2,500+ value) estimates your ~${target.estMultiple.toFixed(
      1
    )}x SDE valuation band from regional data, shows live SBA 7(a) buyer demand in ${zipLabel}, and lays out the pre-listing moves that protect your retirement walk-away number.`;
    archetypeTearSheetAngle =
      'Margin & Timing Protection: Multi-unit buyers absorb high utility tariffs and local competition—protecting your retirement equity today.';
  } else {
    // Established Store — Long Review History
    buyerEmailSubject = `Complimentary Institutional BOV & Retirement Exit Roadmap — ${target.storeName}`;
    const reNote = isStandalone
      ? '—and with a standalone building footprint, SBA 504 25-year financing lets buyers stretch to top-tier multiples'
      : '—and SBA 7(a) lenders are aggressively funding clean, established stores at premium 2026 multiples';
    archetypeBuyerHook = `${reviewHistoryClause} with your reputation and low nearby competition are the single hardest assets for SBA 7(a) buyers to find${reNote}. Your complimentary Institutional BOV & Retirement Exit Roadmap maps out an estimated 2026 market multiple range based on regional data, ZIP-level SBA buyer demand, and 12–24 month pre-listing adjustments that add six figures to your retirement walk-away number.`;
    archetypeMarketInsight = `Your store's long public track record in a tight-supply ${target.renterPct}% renter corridor is exactly what SBA-bankable buyers look for — our regional model estimates ${target.storeName} around ~${target.estMultiple.toFixed(
      1
    )}x SDE${isStandalone ? ' plus standalone real-estate upside' : ''}, and a confidential valuation with your verified financials is the accurate version. Our complimentary $2,500+ BOV & Retirement Exit Roadmap gives you an institutional baseline and tax/lease game plan well before you decide to list.`;
    archetypeTearSheetAngle =
      'Trophy Retirement Succession: A long Google review history and tight-supply corridor position the store for top-tier SBA 7(a)/504 interest with full confidential representation.';
  }

  const buyerEmailBody = [
    `Hi ${greetingName},`,
    '',
    `I work exclusively with laundromat owners through Grand Stage Exits & WashBizHub, and I'm reaching out privately — zero pressure and strictly off-market.`,
    '',
    `${complimentaryOfferCore}`,
    '',
    `${buyerClause}. ${archetypeBuyerHook}`,
    '',
    `Preliminary ${cityState} corridor indicators (${target.renterPct}% renter density and estimated 2026 buyer multiples near ${target.estMultiple.toFixed(
      1
    )}x SDE) put laundromats in your footprint in an estimated range of ${bovRange}. That's a regional model estimate, not a comparable-sales appraisal of your store — your actual number depends on remaining lease term and verified net cash flow, which is exactly what the complimentary BOV works out with your real figures.`,
    '',
    `Whenever you're ready to explore a quiet sale or plan ahead for retirement, you receive full confidential representation through Nick Kremers at Grand Stage Exits (${GSE_TOLL_FREE_PHONE}) — zero public listing and zero disruption to staff or customers.`,
    '',
    `Two instant, zero-obligation ways to get started privately:`,
    `• Run Instant Free BOV: ${WBH_BOV_URL}`,
    `• Request Confidential Seller Intake & Full Roadmap: ${gseUrl}`,
    '',
    `Best regards,`,
    `${GSE_BROKER_NAME}`,
    `${GSE_BROKER_TITLE}, Grand Stage Exits`,
    `${GSE_BROKER_EMAIL} | Grand Stage Exits Desk: ${GSE_TOLL_FREE_PHONE}`,
    '',
    GRAND_STAGE_CAN_SPAM_FOOTER,
  ].join('\n');

  const smsAngle =
    archetype === 'Burned-Out Value-Add'
      ? `SBA & multi-store buyers actively buying as-is in ${cityLabel}`
      : archetype === 'Squeezed Coin Operator'
        ? `Multi-unit buyers paying strong 2026 multiples in ${cityLabel}`
        : `SBA 7(a) buyers seeking established stores in ${cityLabel}`;

  const smsBody = `Hi ${greetingName} — Nick Kremers w/ Grand Stage Exits (${GSE_TOLL_FREE_PHONE}). ${smsAngle}. Can I send you a complimentary Institutional BOV & Retirement Exit Roadmap ($2,500+ value, $0 obligation) showing your estimated 2026 multiple range, ${zipLabel} SBA buyer demand & walk-away maximizers for ${target.storeName}? Instant Free BOV: ${WBH_BOV_URL} | Private Intake: ${GSE_INTAKE_BASE_URL} Reply STOP to opt out.`;

  const marketEmailSubject = `Complimentary $2,500+ Institutional BOV & 2026 Retirement Exit Roadmap — ${target.storeName}`;

  const marketEmailBody = [
    `Hi ${greetingName},`,
    '',
    `I'm offering you a complimentary Institutional Broker Opinion of Value (BOV) & Retirement Exit Roadmap for ${target.storeName} (${target.address}) — normally $2,500+ in commercial underwriting, provided at zero cost and zero obligation when you explore your options with Grand Stage Exits.`,
    '',
    `Here is a preliminary snapshot of what your full complimentary roadmap will underwrite:`,
    `• Trade Area Renter Base: ~${target.renterPct}% renter-occupied corridor (2BR benchmark rent ~${formatFullUsd(
      target.hudTwoBrFmrUsd
    )}/mo${walkClause})`,
    `• Estimated 2026 Buyer Multiple Band (regional model — not an appraisal): ~${target.estMultiple.toFixed(2)}x SDE (preliminary estimated range ${bovRange})`,
    `• Utility & Building Context: ~${target.utilitySolar.electricCentsKwh.toFixed(1)}¢/kWh commercial electric (${
      target.utilitySolar.tariffTier
    })${
      target.utilitySolar.solarAnnualOffsetUsd
        ? ` · Est. ${formatShortUsd(target.utilitySolar.solarAnnualOffsetUsd)}/yr roof solar offset`
        : ''
    }${
      target.buildingFootprint?.estimatedSqFt
        ? ` · Est. ~${target.buildingFootprint.estimatedSqFt.toLocaleString()} sq ft (${
            isStandalone ? 'standalone' : 'strip-center'
          })`
        : ''
    }`,
    `• Live SBA 7(a) Buyer Demand: ${
      target.matchedBuyerCount > 0
        ? `${target.matchedBuyerCount} pre-vetted Grand Stage Exits buyer${
            target.matchedBuyerCount === 1 ? '' : 's'
          } within ${radiusMiles} miles of ${zipLabel}`
        : `Active SBA 7(a) & all-cash laundromat buyers targeting ${cityState}`
    }`,
    '',
    archetypeMarketInsight,
    '',
    `When you're ready to sell — whether in 90 days or 2 years — you receive full confidential representation through Nick Kremers at Grand Stage Exits (${GSE_TOLL_FREE_PHONE}).`,
    '',
    `Two zero-obligation ways to claim your complimentary BOV & Retirement Exit Roadmap:`,
    `1) Run Instant Free BOV: ${WBH_BOV_URL}`,
    `2) Confidential Seller Intake (1-on-1 with Nick Kremers): ${gseUrl}`,
    '',
    `Best,`,
    `${GSE_BROKER_NAME}`,
    `${GSE_BROKER_TITLE} | Grand Stage Exits`,
    `Grand Stage Exits Desk: ${GSE_TOLL_FREE_PHONE} | ${GSE_BROKER_EMAIL}`,
    '',
    GRAND_STAGE_CAN_SPAM_FOOTER,
  ].join('\n');

  const issuedDateLabel = new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return {
    sellerArchetype: archetype,
    buyerDemandMatch: {
      emailSubject: buyerEmailSubject,
      emailBody: buyerEmailBody,
      smsBody,
    },
    marketMultipleBov: {
      emailSubject: marketEmailSubject,
      emailBody: marketEmailBody,
    },
    printableTearSheet: {
      headline: `Complimentary Institutional BOV & Retirement Exit Roadmap — ${target.storeName}`,
      subheadline: `Prepared privately for the owner of ${target.address}`,
      complimentaryOfferHeadline:
        'COMPLIMENTARY $2,500+ INSTITUTIONAL BOV & RETIREMENT EXIT ROADMAP ($0 OBLIGATION)',
      complimentaryOfferBody: `Receive a full commercial underwriting package showing an estimated 2026 market multiple range based on regional data, live SBA 7(a) buyer demand in ${zipLabel}, and pre-listing adjustments that maximize your retirement walk-away number — backed by full confidential representation through Nick Kremers at Grand Stage Exits when you're ready to list. A confidential valuation with your real numbers is the accurate version.`,
      sellerArchetype: archetype,
      archetypeAngle: archetypeTearSheetAngle,
      evidenceChips: (target.evidenceChips ?? []).slice(0, 4),
      storeName: target.storeName,
      storeAddress: target.address,
      cityState,
      buyerDemandBullet:
        target.matchedBuyerCount > 0
          ? `${target.matchedBuyerCount} pre-vetted SBA 7(a) & cash Grand Stage Exits buyer${
              target.matchedBuyerCount === 1 ? '' : 's'
            } actively searching within ${radiusMiles} miles of ${cityLabel}${
              target.matchedBudgetSummary ? ` (${target.matchedBudgetSummary})` : ''
            }.`
          : `Active, pre-vetted SBA 7(a) & all-cash laundromat buyers searching off-market corridors across ${cityState}.`,
      renterMarketBullet: `${target.renterPct}% local renter density${walkClause} with ~${formatFullUsd(
        target.hudTwoBrFmrUsd
      )}/mo 2BR rent benchmark and ${target.utilitySolar.electricCentsKwh.toFixed(
        1
      )}¢/kWh commercial tariff.`,
      valuationRangeLabel: `Est. ${bovRange} (Regional Model)`,
      multipleLabel: `~${target.estMultiple.toFixed(2)}x SDE (Est. — Regional Model)`,
      triggerInsight: target.triggerLabel,
      noPressureOptions: [
        `Option 1 — Run Instant Free BOV Online: Get your private 2026 valuation range in 2 minutes at ${WBH_BOV_URL} (zero public listing).`,
        archetype === 'Burned-Out Value-Add'
          ? 'Option 2 — Complimentary As-Is Retirement Exit Roadmap ($2,500+ Value): See your as-is buyer demand and low-cost adjustments that boost your retirement walk-away number without a retool.'
          : archetype === 'Squeezed Coin Operator'
            ? 'Option 2 — Complimentary Margin & Retirement Exit Roadmap ($2,500+ Value): Benchmark your lease, utility ratio, and 2026 multiple before nearby competition widens.'
            : 'Option 2 — Complimentary 12-to-24 Month Retirement Exit Roadmap ($2,500+ Value): Align lease options, tax tie-out, and SBA 7(a)/504 packaging for peak retirement walk-away equity.',
        'Option 3 — Full Confidential Representation (When Ready): NDA-protected off-market matching with SBA-qualified buyers through Nick Kremers at Grand Stage Exits — never alerting staff or competitors.',
      ],
      bovUrl: WBH_BOV_URL,
      gseIntakeUrl: GSE_INTAKE_BASE_URL,
      brokerName: GSE_BROKER_NAME,
      brokerTitle: GSE_BROKER_TITLE,
      brokerEmail: GSE_BROKER_EMAIL,
      tollFreePhone: GSE_TOLL_FREE_PHONE,
      issuedDateLabel,
    },
  };
}

function escapeCsvCell(raw: unknown): string {
  let str = String(raw ?? '').replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  // Neutralize spreadsheet formula injection when opening in Excel/Google Sheets
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildScoutLeadsCsv(leads: ScoutLeadRecord[]): string {
  const headers = [
    'Store Name',
    'Seller Archetype',
    'Stage',
    'Exit Score',
    'Multi-API Evidence',
    'Trigger',
    'Address',
    'City',
    'State',
    'ZIP',
    'Store Phone',
    'Website',
    'Google Rating',
    'Reviews',
    'Est BOV Low ($)',
    'Est BOV High ($)',
    'Est Multiple',
    'Matched Buyers',
    'Renter %',
    'Verified Years Owned',
    'Ownership Evidence Source',
    'Owner Name',
    'Owner Email',
    'Owner Phone',
    'Last Contacted',
    'Notes',
  ];
  const rows = leads.map((lead) =>
    [
      lead.storeName,
      lead.sellerArchetype,
      lead.stage,
      lead.exitScore,
      (lead.evidenceTags ?? []).join(' | '),
      lead.triggerLabel,
      lead.address,
      lead.city,
      lead.state,
      lead.zipCode,
      lead.phone,
      lead.website,
      lead.googleRating > 0 ? lead.googleRating.toFixed(1) : '',
      lead.reviewCount,
      lead.bovLowUsd,
      lead.bovHighUsd,
      lead.estMultiple.toFixed(2),
      lead.matchedBuyerCount,
      lead.renterPct,
      lead.ownershipEvidence ? lead.ownershipEvidence.yearsOwned : '',
      lead.ownershipEvidence ? lead.ownershipEvidence.sourceType : '',
      lead.ownerName,
      lead.ownerEmail,
      lead.ownerPhone,
      lead.lastContactedAt,
      lead.ownerContactNotes,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}
