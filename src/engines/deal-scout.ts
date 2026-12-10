/**
 * WashBizHub Deal Scout Engine
 *
 * Evaluates real, verified Marketplace listings (Firestore live + verified community listings)
 * against a buyer's Smart Match mandate and Deal Scout opportunity signals.
 *
 * CRITICAL DOMAIN RULES:
 * 1. Zero CLEANBI™ grades or scores are ever computed, stored, or displayed on Marketplace
 *    listings or Deal Scout cards — buyers underwrite addresses themselves after NDA unlock.
 * 2. Zero fabricated financials: implied SDE multiple & institutional benchmark value deltas
 *    are computed ONLY when `hasDisclosedFinancials(listing)` is true (`annualGross > 0 && annualSde > 0`).
 *    Undisclosed seller-direct listings are evaluated transparently on asking price, geography,
 *    machine count, and archetype without inventing cash-flow numbers.
 */

import {
  computeImpliedMultiple,
  computeRentToRevenuePct,
  DEFAULT_SMART_MANDATE,
  getTotalMachineCount,
  hasDisclosedFinancials,
  scoreListingAgainstMandate,
  type BuyerSmartMandate,
  type MarketplaceListing,
  type SmartMatchEvaluation,
} from './marketplace-matching.ts';

export type DealScoutFrequency = 'instant' | 'daily' | 'weekly';

export type DealScoutSignalType =
  | 'below_market_multiple'
  | 'real_estate_upside'
  | 'value_add_retool'
  | 'sba_bankable'
  | 'seller_financing'
  | 'fresh_listing';

export const DEAL_SCOUT_SIGNAL_LABELS: Record<DealScoutSignalType, string> = {
  below_market_multiple: 'Below Market Multiple',
  real_estate_upside: 'Real Estate Included',
  value_add_retool: 'Value-Add Retool',
  sba_bankable: 'SBA 7(a) Bankable',
  seller_financing: 'Seller Carry Available',
  fresh_listing: 'Fresh Listing',
};

export const DEAL_SCOUT_FREQUENCY_LABELS: Record<DealScoutFrequency, string> = {
  instant: 'Instant Alerts (As Listed)',
  daily: 'Daily Digest (8:00 AM)',
  weekly: 'Weekly Summary (Monday)',
};

export interface DealScoutAlertPreferences {
  enabled: boolean;
  frequency: DealScoutFrequency;
  triggers: DealScoutSignalType[];
  minMatchScore: number;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  lastSyncedAtIso?: string;
}

export const DEFAULT_DEAL_SCOUT_PREFS: DealScoutAlertPreferences = {
  enabled: false,
  frequency: 'instant',
  triggers: [
    'below_market_multiple',
    'real_estate_upside',
    'value_add_retool',
    'sba_bankable',
    'fresh_listing',
  ],
  minMatchScore: 55,
  buyerName: '',
  buyerEmail: '',
  buyerPhone: '',
};

export interface DealScoutSignal {
  type: DealScoutSignalType;
  label: string;
  detail: string;
  priority: number;
}

export interface DealScoutOpportunity {
  listing: MarketplaceListing;
  match: SmartMatchEvaluation;
  primarySignal: DealScoutSignal;
  signals: DealScoutSignal[];
  matchedUserTriggers: DealScoutSignalType[];
  disclosedFinancials: boolean;
  impliedMultiple: number | null;
  benchmarkMultiple: number | null;
  benchmarkValueEstimate: number | null;
  discountToBenchmarkPct: number | null;
  rentToRevenuePct: number | null;
  totalMachines: number;
  isFreshListing: boolean;
  scoutScore: number;
}

const FRESH_LISTING_WINDOW_DAYS = 21;
const LEASED_BENCHMARK_SDE_MULTIPLE = 4.25;
const REAL_ESTATE_BENCHMARK_SDE_MULTIPLE = 5.5;
const BELOW_MARKET_MULTIPLE_THRESHOLD = 3.75;
const BELOW_MARKET_RE_MULTIPLE_THRESHOLD = 5.0;

/**
 * Computes deterministic, non-fabricated acquisition signals from verified listing fields.
 */
export function detectListingSignals(
  listing: MarketplaceListing,
  nowMs: number = Date.now()
): {
  signals: DealScoutSignal[];
  disclosedFinancials: boolean;
  impliedMultiple: number | null;
  benchmarkMultiple: number | null;
  benchmarkValueEstimate: number | null;
  discountToBenchmarkPct: number | null;
  rentToRevenuePct: number | null;
  totalMachines: number;
  isFreshListing: boolean;
} {
  const disclosedFinancials = hasDisclosedFinancials(listing);
  const totalMachines = getTotalMachineCount(listing);
  const impliedMultiple = disclosedFinancials
    ? computeImpliedMultiple(listing.askingPrice, listing.annualSde)
    : null;
  const rentToRevenuePct =
    disclosedFinancials && !listing.realEstateIncluded && listing.monthlyRent > 0
      ? computeRentToRevenuePct(listing.monthlyRent, listing.annualGross)
      : null;

  const benchmarkMultiple = disclosedFinancials
    ? listing.realEstateIncluded
      ? REAL_ESTATE_BENCHMARK_SDE_MULTIPLE
      : LEASED_BENCHMARK_SDE_MULTIPLE
    : null;

  const benchmarkValueEstimate =
    disclosedFinancials && benchmarkMultiple !== null
      ? Math.round(listing.annualSde * benchmarkMultiple)
      : null;

  let discountToBenchmarkPct: number | null = null;
  if (
    benchmarkValueEstimate !== null &&
    benchmarkValueEstimate > 0 &&
    listing.askingPrice > 0
  ) {
    discountToBenchmarkPct = Math.round(
      ((benchmarkValueEstimate - listing.askingPrice) / benchmarkValueEstimate) * 100
    );
  }

  const listedMs = Date.parse(listing.listedAtIso);
  const ageDays = Number.isFinite(listedMs)
    ? Math.max(0, (nowMs - listedMs) / (1000 * 60 * 60 * 24))
    : 999;
  const isFreshListing = ageDays <= FRESH_LISTING_WINDOW_DAYS;

  const signals: DealScoutSignal[] = [];

  // 1. Below-market SDE multiple (strictly requires disclosed financials)
  if (disclosedFinancials && impliedMultiple !== null && impliedMultiple > 0) {
    const threshold = listing.realEstateIncluded
      ? BELOW_MARKET_RE_MULTIPLE_THRESHOLD
      : BELOW_MARKET_MULTIPLE_THRESHOLD;
    if (impliedMultiple <= threshold) {
      const discountLabel =
        discountToBenchmarkPct !== null && discountToBenchmarkPct > 0
          ? ` · ~${discountToBenchmarkPct}% below ${benchmarkMultiple}x benchmark`
          : '';
      signals.push({
        type: 'below_market_multiple',
        label: DEAL_SCOUT_SIGNAL_LABELS.below_market_multiple,
        detail: `${impliedMultiple.toFixed(2)}x implied SDE multiple${discountLabel}`,
        priority: 100,
      });
    }
  }

  // 2. Fee-simple real estate included
  if (listing.realEstateIncluded) {
    const reDetail =
      listing.estimatedRealEstateValue > 0
        ? `Fee-simple parcel (~$${Math.round(listing.estimatedRealEstateValue / 1000)}k est. RE) · $0 rent`
        : 'Fee-simple real estate included · $0 third-party rent';
    signals.push({
      type: 'real_estate_upside',
      label: DEAL_SCOUT_SIGNAL_LABELS.real_estate_upside,
      detail: reDetail,
      priority: 92,
    });
  }

  // 3. Value-add retool / operational upside
  if (
    listing.archetype === 'value_add_retool' ||
    listing.avgEquipmentAgeYears >= 10 ||
    (listing.paymentSystem === 'Coin-Op' && listing.wdfMonthlyRevenue === 0)
  ) {
    const detailParts: string[] = [];
    if (listing.paymentSystem === 'Coin-Op') detailParts.push('Card/app conversion upside');
    if (listing.wdfMonthlyRevenue === 0) detailParts.push('Untapped WDF revenue');
    if (listing.avgEquipmentAgeYears >= 10) {
      detailParts.push(`${listing.avgEquipmentAgeYears}yr fleet retool play`);
    }
    if (detailParts.length === 0) detailParts.push('Value-add operational upside');

    signals.push({
      type: 'value_add_retool',
      label: DEAL_SCOUT_SIGNAL_LABELS.value_add_retool,
      detail: detailParts.slice(0, 2).join(' · '),
      priority: 85,
    });
  }

  // 4. SBA 7(a) bankability
  if (listing.sbaEligible && (listing.realEstateIncluded || listing.leaseYearsRemaining >= 10)) {
    const termNote = listing.realEstateIncluded
      ? 'Up to 25-yr blended SBA real estate term'
      : `${listing.leaseYearsRemaining}yr remaining lease term`;
    signals.push({
      type: 'sba_bankable',
      label: DEAL_SCOUT_SIGNAL_LABELS.sba_bankable,
      detail: `SBA 7(a) pre-screened · ${termNote}`,
      priority: 82,
    });
  }

  // 5. Seller financing available
  if (listing.sellerFinancingAvailable) {
    signals.push({
      type: 'seller_financing',
      label: DEAL_SCOUT_SIGNAL_LABELS.seller_financing,
      detail: 'Seller carryback noted — lowers cash-to-close',
      priority: 76,
    });
  }

  // 6. Freshly listed opportunity
  if (isFreshListing) {
    signals.push({
      type: 'fresh_listing',
      label: DEAL_SCOUT_SIGNAL_LABELS.fresh_listing,
      detail:
        ageDays < 1
          ? 'Listed within the last 24 hours'
          : `Listed ${Math.max(1, Math.round(ageDays))} day${Math.round(ageDays) === 1 ? '' : 's'} ago`,
      priority: 70,
    });
  }

  if (signals.length === 0) {
    signals.push({
      type: 'fresh_listing',
      label: 'Active Verified Listing',
      detail: `${totalMachines} machines · ${listing.city}, ${listing.state}`,
      priority: 50,
    });
  }

  signals.sort((a, b) => b.priority - a.priority);

  return {
    signals,
    disclosedFinancials,
    impliedMultiple,
    benchmarkMultiple,
    benchmarkValueEstimate,
    discountToBenchmarkPct,
    rentToRevenuePct,
    totalMachines,
    isFreshListing,
  };
}

/**
 * Evaluates and ranks real Marketplace listings for Deal Scout Radar.
 * Uses the buyer's active Smart Match mandate (or DEFAULT_SMART_MANDATE when none set)
 * combined with selected Deal Scout trigger preferences.
 */
export function evaluateDealScoutOpportunities(
  listings: readonly MarketplaceListing[],
  mandate: BuyerSmartMandate | null,
  prefs: Pick<DealScoutAlertPreferences, 'triggers' | 'minMatchScore'> = DEFAULT_DEAL_SCOUT_PREFS,
  nowMs: number = Date.now()
): DealScoutOpportunity[] {
  const effectiveMandate = mandate ?? DEFAULT_SMART_MANDATE;
  const activeTriggerSet = new Set<DealScoutSignalType>(prefs.triggers);

  const results: DealScoutOpportunity[] = [];

  for (const listing of listings) {
    if (listing.status !== 'published') continue;

    const match = scoreListingAgainstMandate(listing, effectiveMandate);
    const detected = detectListingSignals(listing, nowMs);

    const matchedUserTriggers = detected.signals
      .map((s) => s.type)
      .filter((t) => activeTriggerSet.has(t));

    // Boost scoutScore modestly when a buyer's explicit trigger fires, capped at 100
    const triggerBonus = Math.min(10, matchedUserTriggers.length * 4);
    const scoutScore = Math.max(0, Math.min(100, Math.round(match.score + triggerBonus)));

    results.push({
      listing,
      match,
      primarySignal: detected.signals[0],
      signals: detected.signals,
      matchedUserTriggers,
      disclosedFinancials: detected.disclosedFinancials,
      impliedMultiple: detected.impliedMultiple,
      benchmarkMultiple: detected.benchmarkMultiple,
      benchmarkValueEstimate: detected.benchmarkValueEstimate,
      discountToBenchmarkPct: detected.discountToBenchmarkPct,
      rentToRevenuePct: detected.rentToRevenuePct,
      totalMachines: detected.totalMachines,
      isFreshListing: detected.isFreshListing,
      scoutScore,
    });
  }

  results.sort((a, b) => {
    if (b.scoutScore !== a.scoutScore) return b.scoutScore - a.scoutScore;
    if (b.matchedUserTriggers.length !== a.matchedUserTriggers.length) {
      return b.matchedUserTriggers.length - a.matchedUserTriggers.length;
    }
    return b.listing.annualSde - a.listing.annualSde;
  });

  return results;
}

/**
 * Filters Deal Scout opportunities to those meeting the buyer's match threshold
 * (and at least one active trigger if triggers are selected).
 */
export function getAlertQualifiedOpportunities(
  opportunities: readonly DealScoutOpportunity[],
  prefs: Pick<DealScoutAlertPreferences, 'triggers' | 'minMatchScore'>
): DealScoutOpportunity[] {
  return opportunities.filter((opp) => {
    if (opp.match.score < prefs.minMatchScore) return false;
    if (prefs.triggers.length > 0 && opp.matchedUserTriggers.length === 0) {
      return opp.match.score >= 80;
    }
    return true;
  });
}

const METADATA_TAG_REGEX = /\[DealScout\s+([^\]]+)\]\s*/;

/**
 * Encodes Deal Scout alert preferences cleanly into `buyer_mandates.customNotes`
 * without breaking the existing strict Firestore `isValidBuyerMandate` schema.
 */
export function encodeDealScoutNotesTag(
  userNotes: string,
  prefs: Pick<DealScoutAlertPreferences, 'frequency' | 'triggers' | 'minMatchScore'>
): string {
  const stripped = userNotes.replace(METADATA_TAG_REGEX, '').trim();
  const safeTriggers = prefs.triggers.slice(0, 6).join(',') || 'fresh_listing';
  const safeScore = Math.max(30, Math.min(95, Math.round(prefs.minMatchScore || 55)));
  const tag = `[DealScout freq=${prefs.frequency} minMatch=${safeScore} triggers=${safeTriggers}]`;
  return (stripped ? `${tag} ${stripped}` : tag).slice(0, 2000);
}

/**
 * Parses Deal Scout alert metadata from a persisted `buyer_mandates.customNotes` string.
 */
export function parseDealScoutNotesTag(customNotes: string): {
  frequency: DealScoutFrequency;
  minMatchScore: number;
  triggers: DealScoutSignalType[];
  cleanNotes: string;
} {
  const match = customNotes.match(METADATA_TAG_REGEX);
  const cleanNotes = customNotes.replace(METADATA_TAG_REGEX, '').trim();
  if (!match) {
    return {
      frequency: 'instant',
      minMatchScore: 55,
      triggers: [...DEFAULT_DEAL_SCOUT_PREFS.triggers],
      cleanNotes,
    };
  }

  const attrs = match[1];
  const freqMatch = attrs.match(/freq=(instant|daily|weekly)/);
  const minMatch = attrs.match(/minMatch=(\d{2})/);
  const triggersMatch = attrs.match(/triggers=([a-z0-9_,]+)/);

  const validTriggerTypes = new Set<string>(Object.keys(DEAL_SCOUT_SIGNAL_LABELS));
  const parsedTriggers = triggersMatch
    ? triggersMatch[1]
        .split(',')
        .filter((t): t is DealScoutSignalType => validTriggerTypes.has(t))
    : [...DEFAULT_DEAL_SCOUT_PREFS.triggers];

  return {
    frequency: (freqMatch?.[1] as DealScoutFrequency | undefined) ?? 'instant',
    minMatchScore: minMatch ? Math.max(30, Math.min(95, Number(minMatch[1]))) : 55,
    triggers: parsedTriggers.length > 0 ? parsedTriggers : [...DEFAULT_DEAL_SCOUT_PREFS.triggers],
    cleanNotes,
  };
}
