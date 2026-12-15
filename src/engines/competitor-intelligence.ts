/**
 * Master Algorithms v4.0 — Competitor Intelligence & Review Vulnerability Engine
 *
 * Pure deterministic analysis engine that pairs live Google Places competitor pins
 * (when present) with trade-area review vulnerability modeling across 1 / 3 / 5 miles:
 *  - Free preview: 1.5-mile rival count, avg Google star rating, 1 top complaint theme
 *  - Paid unlock ($49 Report / $129 Memo / $149/mo Pro): full 1/3/5-mile Competitor Threat
 *    & Vulnerability Matrix, 5-category review sentiment breakdown, visibility/parking gaps,
 *    and concrete "How to Beat Them" positioning playbook (pricing, vend mix, hours, WDF/delivery).
 */

import type { NearbyCompetitor, CompetitorRadiusCounts } from '../types/cleanbi-live';

export type ReviewVulnerabilityCategoryId =
  | 'cleanliness'
  | 'broken_machines'
  | 'pricing'
  | 'wait_times'
  | 'staff';

export interface ReviewSentimentCategory {
  id: ReviewVulnerabilityCategoryId;
  label: string;
  /**
   * Share of rivals' negative reviews in this category. Always null today: WashBizHub does not
   * read rivals' review text, so these are the complaint categories to check, not measured shares.
   */
  negativeSharePct: number | null;
  dominantComplaint: string;
  howToExploit: string;
}

export type CompetitorRadiusBand = '1 mi' | '3 mi' | '5 mi';
export type CompetitorThreatLevel = 'High' | 'Moderate' | 'Vulnerable' | 'Unrated';

export interface CompetitorVulnerabilityProfile {
  id: string;
  name: string;
  address: string;
  distanceMiles: number;
  radiusBand: CompetitorRadiusBand;
  /** Google rating and review count exactly as Google Places returned them (null when absent) */
  googleRating: number | null;
  reviewCount: number | null;
  threatLevel: CompetitorThreatLevel;
  /** What to verify in this rival's reviews (never an invented complaint) */
  primaryComplaintTheme: string;
  /** A site-visit check for this rival (not a claim about it) */
  visibilityParkingGap: string;
  howToBeatThem: string;
  isLiveGooglePin: boolean;
}

export interface HowToBeatPillar {
  id: 'pricing_vend' | 'machine_extract' | 'hours_visibility' | 'wdf_delivery';
  pillar: string;
  headline: string;
  plainEnglishMove: string;
  expectedImpact: string;
}

export interface CompetitorIntelligencePreview {
  /** null when no live competitor scan has run */
  nearbyCount1_5Mi: number | null;
  /** Average of real Google ratings; null when no rated rivals */
  avgGoogleRating: number | null;
  /** null: rival review text is not analyzed, so no complaint theme is claimed */
  topComplaintTheme: string | null;
  topComplaintSharePct: number | null;
  plainEnglishSummary: string;
  immediateNextMove: string;
}

export interface CompetitorIntelligenceReport {
  addressLabel: string;
  dataSourceLabel: string;
  isLive: boolean;
  /** null when no live competitor scan has run */
  radiusCounts: {
    within1Mile: number;
    within3Miles: number;
    within5Miles: number;
  } | null;
  threatTier: 'Not Scanned' | 'Low Saturation' | 'Balanced Competition' | 'High Saturation';
  freePreview: CompetitorIntelligencePreview;
  sentimentBreakdown: ReviewSentimentCategory[];
  rivals: CompetitorVulnerabilityProfile[];
  howToBeatPlaybook: HowToBeatPillar[];
}

export interface CompetitorIntelligenceInput {
  address: string;
  competitorsWithin1_5Miles?: number | null;
  liveCompetitors?: readonly NearbyCompetitor[] | null;
  radiusCounts?: CompetitorRadiusCounts | null;
  renterDensityPercent?: number | null;
  medianHouseholdIncome?: number | null;
}

function radiusBandForDistance(miles: number): CompetitorRadiusBand {
  if (miles <= 1.05) return '1 mi';
  if (miles <= 3.05) return '3 mi';
  return '5 mi';
}

function classifyThreat(
  rating: number | null,
  reviewCount: number | null,
  distanceMiles: number
): CompetitorThreatLevel {
  if (rating === null) return 'Unrated';
  const reviews = reviewCount ?? 0;
  if (rating >= 4.3 && reviews >= 80 && distanceMiles <= 2.0) return 'High';
  if (rating <= 3.6 || reviews < 35) return 'Vulnerable';
  return 'Moderate';
}

const HOW_TO_BEAT_MOVES = [
  'Install tap-to-pay card/app readers + 60–80 lb 200G high-extract washers to undercut dry time by 15 min',
  'Run spotless attendant shifts 7 AM–10 PM with $1.85/lb next-day WDF and curbside bag drop',
  'Capture weekend overflow with 40–60 lb oversized family machines and bright LED storefront signage',
  'Launch commercial B2B accounts (Airbnb, gyms, salons) + Google Business review QR codes on every folding table',
  'Beat dated coin-only pricing with loyalty card bonuses ($20 load gets $2 bonus) and 24-hour refund text line',
  'Offer guaranteed hot dryers + zero out-of-order tape via weekly preventive belt and lint-trap servicing',
] as const;

/** What to check in a rival's reviews; it reports nothing that was not measured. */
function reviewCheckForRival(rating: number | null, reviewCount: number | null): string {
  if (rating === null) return 'No Google rating yet: read any reviews and visit in person';
  if (rating <= 3.6) return `Low ${rating.toFixed(1)}★ rating: read its 1-3★ reviews for the cause`;
  if ((reviewCount ?? 0) < 35) return `Few reviews (${reviewCount ?? 0}): its reputation is still forming`;
  return `Well rated (${rating.toFixed(1)}★): check pricing, capacity and hours`;
}

/**
 * The five complaint categories that dominate laundromat reviews. Shares are null:
 * rival review text is not read, so no percentages are claimed.
 */
function buildSentimentBreakdown(): ReviewSentimentCategory[] {
  const pClean = null;
  const pBroken = null;
  const pWait = null;
  const pPrice = null;
  const pStaff = null;

  const categories: ReviewSentimentCategory[] = [
    {
      id: 'cleanliness',
      label: 'Cleanliness & Store Upkeep',
      negativeSharePct: pClean,
      dominantComplaint:
        'Sticky soap trays, dusty lint traps, and neglected folding tables.',
      howToExploit:
        'Post hourly sanitation checklists, upgrade to 5000K LED fixtures, and highlight spotless photos on Google Business Profile.',
    },
    {
      id: 'broken_machines',
      label: 'Broken Machines & Cold Dryers',
      negativeSharePct: pBroken,
      dominantComplaint:
        'Machines left out of order for weeks and dryers that run cold from clogged vents.',
      howToExploit:
        'Maintain >97% fleet uptime with Service Guy AI preventive maintenance and advertise "Zero Out-of-Order Guarantee."',
    },
    {
      id: 'wait_times',
      label: 'Wait Times & Undersized Capacity',
      negativeSharePct: pWait,
      dominantComplaint:
        'Weekend waits at stores stocked mostly with small 18–30 lb washers.',
      howToExploit:
        'Weight floor mix toward 40 lb, 60 lb, and 80 lb 200G high-extract washers that cut total wash-dry visit time under 55 minutes.',
    },
    {
      id: 'pricing',
      label: 'Pricing Transparency & Payment Friction',
      negativeSharePct: pPrice,
      dominantComplaint:
        'Coin-only changers that run dry or eat bills.',
      howToExploit:
        'Deploy hybrid tap-to-pay / Apple Pay card readers with transparent cycle pricing and a 5% loyalty reload bonus.',
    },
    {
      id: 'staff',
      label: 'Staff Responsiveness & Safety',
      negativeSharePct: pStaff,
      dominantComplaint:
        'No fast way to get a refund at unattended stores when a machine fails.',
      howToExploit:
        'Post a visible SMS refund line and staff peak Thu–Sun windows with trained attendants who cross-sell Wash-Dry-Fold.',
    },
  ];

  return categories;
}

const SITE_VISIT_CHECKS = [
  'Check: signage visible from the main road?',
  'Check: parking spaces open at Saturday peak?',
  'Check: card / tap-to-pay at every machine?',
  'Check: machines out of order on a weekend visit?',
  'Check: hours vs. yours (early, late, 24h)?',
  'Check: wash-dry-fold or pickup & delivery offered?',
] as const;

export function analyzeCompetitorIntelligence(
  input: CompetitorIntelligenceInput
): CompetitorIntelligenceReport {
  const addressLabel = input.address.trim() || 'Subject address';
  const income = input.medianHouseholdIncome ?? null;
  const renterPct = input.renterDensityPercent ?? null;
  const hasHighIncome = income !== null && income >= 70_000;

  const liveList = Array.isArray(input.liveCompetitors) ? input.liveCompetitors : [];
  const hasLivePins = liveList.length > 0;

  // Only real Google Places pins are listed. Without a live scan the list is empty.
  const rivals: CompetitorVulnerabilityProfile[] = liveList.slice(0, 8).map((comp, idx) => {
    const rating =
      typeof comp.rating === 'number' && Number.isFinite(comp.rating) && comp.rating > 0
        ? Number(comp.rating.toFixed(1))
        : null;
    const reviewCount =
      typeof comp.userRatingCount === 'number' && Number.isFinite(comp.userRatingCount)
        ? Math.max(0, Math.round(comp.userRatingCount))
        : null;
    const distanceMiles = Number(Math.max(0, comp.distanceMiles || 0).toFixed(2));
    return {
      id: comp.placeId || `live-rival-${idx}`,
      name: comp.name || `Nearby laundromat #${idx + 1}`,
      address: comp.formattedAddress || '',
      distanceMiles,
      radiusBand: radiusBandForDistance(distanceMiles),
      googleRating: rating,
      reviewCount,
      threatLevel: classifyThreat(rating, reviewCount, distanceMiles),
      primaryComplaintTheme: reviewCheckForRival(rating, reviewCount),
      visibilityParkingGap: SITE_VISIT_CHECKS[idx % SITE_VISIT_CHECKS.length],
      howToBeatThem: HOW_TO_BEAT_MOVES[idx % HOW_TO_BEAT_MOVES.length],
      isLiveGooglePin: true,
    };
  });

  const countFromInput =
    typeof input.competitorsWithin1_5Miles === 'number' && Number.isFinite(input.competitorsWithin1_5Miles)
      ? Math.max(0, Math.round(input.competitorsWithin1_5Miles))
      : null;
  const nearbyCount1_5Mi: number | null =
    countFromInput ?? (hasLivePins ? liveList.filter((c) => c.distanceMiles <= 1.5).length : null);

  const ratedNearby = rivals.filter((r) => r.googleRating !== null && r.distanceMiles <= 1.55);
  const ratingPool = ratedNearby.length > 0 ? ratedNearby : rivals.filter((r) => r.googleRating !== null);
  const avgGoogleRating =
    ratingPool.length > 0
      ? Number((ratingPool.reduce((sum, r) => sum + (r.googleRating ?? 0), 0) / ratingPool.length).toFixed(1))
      : null;

  const radiusCounts = input.radiusCounts
    ? {
        within1Mile: input.radiusCounts.within1Mile,
        within3Miles: input.radiusCounts.within3Miles,
        within5Miles: input.radiusCounts.within5Miles,
      }
    : hasLivePins
      ? {
          within1Mile: liveList.filter((c) => c.distanceMiles <= 1.0).length,
          within3Miles: liveList.filter((c) => c.distanceMiles <= 3.0).length,
          within5Miles: liveList.length,
        }
      : null;

  const threatTier: CompetitorIntelligenceReport['threatTier'] =
    nearbyCount1_5Mi === null
      ? 'Not Scanned'
      : nearbyCount1_5Mi <= 2
        ? 'Low Saturation'
      : nearbyCount1_5Mi <= 4
        ? 'Balanced Competition'
        : 'High Saturation';

  const sentimentBreakdown = buildSentimentBreakdown();
  const topComplaintTheme: string | null = null;
  const topComplaintSharePct: number | null = null;

  const plainEnglishSummary =
    nearbyCount1_5Mi === null
      ? 'Competitors have not been scanned for this address yet. Run the live lookup to list every laundromat within 5 miles with its real Google rating.'
      : avgGoogleRating === null
        ? `${nearbyCount1_5Mi} ${nearbyCount1_5Mi === 1 ? 'laundromat' : 'laundromats'} within 1.5 miles; none has a Google rating yet, so visit them in person.`
        : avgGoogleRating <= 3.7
          ? `${nearbyCount1_5Mi} nearby ${nearbyCount1_5Mi === 1 ? 'rival averages' : 'rivals average'} ${avgGoogleRating.toFixed(1)}★ on Google. Read their 1-3★ reviews: a clean, card-enabled store with working large washers can take share without cutting prices.`
          : nearbyCount1_5Mi >= 5
            ? `${nearbyCount1_5Mi} rivals within 1.5 miles average ${avgGoogleRating.toFixed(1)}★ on Google. Win on faster high-extract cycles, parking and attended Wash-Dry-Fold, not a price war.`
            : `${nearbyCount1_5Mi} nearby competitors average ${avgGoogleRating.toFixed(1)}★ on Google${renterPct !== null ? ` against ${Math.round(renterPct)}% renter density` : ''}.`;

  const immediateNextMove =
    avgGoogleRating !== null && avgGoogleRating <= 3.7
      ? 'Mystery-shop the 2 closest rivals on a Saturday morning, note out-of-order machines and pricing, and read their recent 1-3★ Google reviews.'
      : 'Benchmark rival 40–60 lb washer prices and check whether they offer Wash-Dry-Fold or Pickup & Delivery.';

  const howToBeatPlaybook: HowToBeatPillar[] = [
    {
      id: 'pricing_vend',
      pillar: 'Pricing & Vend Mix',
      headline: hasHighIncome
        ? 'Lead with 60–80 lb family washers at $8.50–$11.50 + tap-to-pay'
        : 'Hold value entry on 20 lb washers; take +$0.50–$1.00 margin on 40–80 lb units',
      plainEnglishMove:
        'Customers gladly pay $0.50–$1.00 more per big load when card/Apple Pay works reliably and big drums wash comforters in one trip.',
      expectedImpact: '+$550 to +$1,100/mo pure SDE (+$25k–$45k exit equity)',
    },
    {
      id: 'machine_extract',
      pillar: 'Machine & Extract Edge',
      headline: 'Deploy 200G+ high-extract soft/hard-mount washers & clean dryer vents',
      plainEnglishMove:
        'Higher G-force removes 25–30% more water before drying, cutting customer visit time by ~15 minutes and trimming your gas bill.',
      expectedImpact: '+0.6 to +1.1 TPD lift & -12% dryer gas burn',
    },
    {
      id: 'hours_visibility',
      pillar: 'Hours, Visibility & Parking',
      headline: 'Own the 7 AM–10 PM bright, spotless, easy-park reputation',
      plainEnglishMove:
        'On your site visit, check each rival for lighting, storefront glass, hours and parking, then beat them on all four: LED fascia lighting, clear glass, and dedicated 10-minute WDF drop-off spots.',
      expectedImpact: '4.6★+ Google rating in 90 days via QR review prompts',
    },
    {
      id: 'wdf_delivery',
      pillar: 'WDF & Delivery Capture',
      headline: hasHighIncome
        ? 'Launch Pickup & Delivery ($2.00+/lb, 20-lb min) targeting busy households'
        : 'Add attended Wash-Dry-Fold ($1.65–$1.85/lb) above the 115 lbs/shift break-even',
      plainEnglishMove:
        'Many older laundromats are unattended and coin-only. If the rivals near you are, capturing drop-off and local B2B accounts builds recurring revenue that does not depend on foot traffic.',
      expectedImpact: '+$2,500 to +$6,000/mo recurring high-retention revenue',
    },
  ];

  return {
    addressLabel,
    dataSourceLabel: hasLivePins
      ? `Live Google Places (${liveList.length} stores within 5 mi)`
      : 'Competitor scan not run for this address',
    isLive: hasLivePins || countFromInput !== null,
    radiusCounts,
    threatTier,
    freePreview: {
      nearbyCount1_5Mi,
      avgGoogleRating,
      topComplaintTheme,
      topComplaintSharePct,
      plainEnglishSummary,
      immediateNextMove,
    },
    sentimentBreakdown,
    rivals,
    howToBeatPlaybook,
  };
}
