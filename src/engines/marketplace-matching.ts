/**
 * WashBizHub Marketplace — Pure Domain Engine, Smart Matching, NDA Text & Deal Analyzer Bridge.
 *
 * Zero browser/DOM/image-asset imports so it executes deterministically in both
 * React client components and Node.js unit tests / Express server routes.
 *
 * CRITICAL PRODUCT RULE: Marketplace listings deliberately NEVER store or display
 * CLEANBI™ grades or scores — prospective buyers, investors, and sellers analyze
 * listings themselves in Deal Simulator Pro or CLEANBI™ after NDA unlock.
 */

import type { DealSimulatorProInput } from './deal-simulator-pro';

export type MarketplaceArchetype =
  | 'modernized_high_spin'
  | 'real_estate_included'
  | 'wdf_commercial'
  | 'unattended_card'
  | 'value_add_retool';

export type MarketplaceCorridorType =
  | 'urban_high_density'
  | 'suburban_anchor'
  | 'neighborhood_corner'
  | 'freestanding_pad'
  | 'any';

export type BuyerMandateGoal =
  | 'semi_absentee_cashflow'
  | 'owner_operator_income'
  | 'value_add_retool_refi'
  | 'portfolio_rollup'
  | 'real_estate_tax_depreciation';

export type BuyerFinancingStrategy =
  | 'sba_7a'
  | 'sba_504_real_estate'
  | 'all_cash'
  | 'seller_financing'
  | 'equipment_retool_loan';

export type BuyerTimelineOption =
  | 'immediate_30d'
  | '1_3_months'
  | '3_6_months'
  | '6_12_months';

export type RealEstatePreference = 'required' | 'preferred' | 'lease_only' | 'either';

export interface WalkthroughChapter {
  id: string;
  timestampLabel: string;
  durationSec: number;
  title: string;
  caption: string;
  photoIndex: number;
  metricsCallout: string;
}

export interface MarketplaceConfidentialVault {
  exactStreetAddress: string;
  plazaOrParcelName: string;
  verifiedPnlSummary: string;
  monthlyUtilitiesBreakdown: string;
  waterAuditNotes: string;
  leaseAbstract: string;
  equipmentSerialSummary: string;
  brokerContactName: string;
  brokerDirectEmail: string;
  brokerDirectPhone: string;
}

export interface MarketplaceListing {
  id: string;
  codeName: string;
  headline: string;
  city: string;
  state: string;
  metroArea: string;
  corridorType: Exclude<MarketplaceCorridorType, 'any'>;
  archetype: MarketplaceArchetype;
  status: 'published' | 'under_loi' | 'sold';
  featured: boolean;
  ndaRequired: boolean;
  // Financial & physical facts (ZERO CLEANBI grades or scores)
  askingPrice: number;
  askingPriceNote?: string;
  annualGross: number;
  annualSde: number;
  monthlyRent: number;
  leaseYearsRemaining: number;
  realEstateIncluded: boolean;
  estimatedRealEstateValue: number;
  sbaEligible: boolean;
  sellerFinancingAvailable: boolean;
  washerCount: number;
  dryerCount: number;
  sqFt: number;
  avgEquipmentAgeYears: number;
  equipmentBrands: string[];
  paymentSystem: 'Card + App' | 'Hybrid Coin/Card' | 'Coin-Op';
  wdfMonthlyRevenue: number;
  attendedMode: 'Unattended / Remote' | 'Semi-Attended' | 'Full-Attended WDF';
  hoursWeeklyOwner: number;
  zipCode?: string;
  tenureLabel?: string;
  sellerDirectPhone?: string;
  highlights: string[];
  summary: string;
  // Media (photos + video walkthrough)
  images: string[];
  videoUrl: string | null;
  videoDurationLabel: string;
  walkthroughChapters: WalkthroughChapter[];
  // Confidential data (gated when ndaRequired === true; open for public listings)
  publicAddress: string | null;
  confidentialVault: MarketplaceConfidentialVault;
  listedAtIso: string;
  source: 'curated_showcase' | 'firestore_live';
}

export interface BuyerSmartMandate {
  // 1. WHAT
  archetypes: MarketplaceArchetype[];
  minPrice: number;
  maxPrice: number;
  minMachines: number;
  minAnnualSde: number;
  realEstatePref: RealEstatePreference;
  // 2. WHERE
  targetStates: string[];
  targetMetros: string;
  corridorType: MarketplaceCorridorType;
  // 3. WHY / WHAT FOR
  primaryGoal: BuyerMandateGoal;
  // 4. HOW
  financingTypes: BuyerFinancingStrategy[];
  liquidCapital: number;
  timeline: BuyerTimelineOption;
  preApproved: boolean;
  // Optional deal thesis
  customNotes?: string;
}

export interface MarketplaceFilterState {
  searchQuery: string;
  archetype: 'all' | MarketplaceArchetype;
  maxPrice: number | null;
  realEstateOnly: boolean;
  sbaOnly: boolean;
  ndaOnly: boolean;
  videoOnly: boolean;
  shortlistOnly: boolean;
}

export type MarketplaceSortBy =
  | 'featured'
  | 'smart_match'
  | 'price_asc'
  | 'price_desc'
  | 'sde_desc'
  | 'multiple_asc';

export interface SmartMatchEvaluation {
  score: number;
  tier: 'Strong Match' | 'Good Fit' | 'Partial Fit';
  reasons: string[];
  mismatches: string[];
}

export interface ExecutedNdaRecord {
  id: string;
  listingId: string;
  listingCodeName: string;
  signerName: string;
  signerEmail: string;
  signerPhone: string;
  buyerType: 'Individual Buyer' | 'Multi-Store Operator' | 'Private Investor / Fund' | 'SBA Lender / Advisor';
  liquidCapitalConfirmed: boolean;
  signatureHash: string;
  signedAtIso: string;
}

export const ARCHETYPE_LABELS: Record<MarketplaceArchetype, string> = {
  modernized_high_spin: 'Modern High-Spin',
  real_estate_included: 'Real Estate Included',
  wdf_commercial: 'WDF & Commercial Hub',
  unattended_card: 'Card / Semi-Absentee',
  value_add_retool: 'Value-Add Retool',
};

export const CORRIDOR_LABELS: Record<MarketplaceCorridorType, string> = {
  any: 'Any Corridor Type',
  urban_high_density: 'Urban High-Density Renter',
  suburban_anchor: 'Suburban Retail Anchor',
  neighborhood_corner: 'Neighborhood Corner',
  freestanding_pad: 'Freestanding Pad w/ Parking',
};

export const MANDATE_GOAL_LABELS: Record<BuyerMandateGoal, string> = {
  semi_absentee_cashflow: 'Semi-Absentee Cash Flow',
  owner_operator_income: 'Owner-Operator Replacement Income',
  value_add_retool_refi: 'Value-Add Retool & Equity Refi',
  portfolio_rollup: 'Multi-Store Portfolio Roll-Up',
  real_estate_tax_depreciation: 'Real Estate + Bonus Depreciation',
};

export const FINANCING_LABELS: Record<BuyerFinancingStrategy, string> = {
  sba_7a: 'SBA 7(a) Acquisition Loan',
  sba_504_real_estate: 'SBA 504 (Real Estate)',
  all_cash: 'All-Cash Close',
  seller_financing: 'Seller Carry / Note',
  equipment_retool_loan: 'Equipment Retool Financing',
};

export const DEFAULT_MARKETPLACE_FILTERS: MarketplaceFilterState = {
  searchQuery: '',
  archetype: 'all',
  maxPrice: null,
  realEstateOnly: false,
  sbaOnly: false,
  ndaOnly: false,
  videoOnly: false,
  shortlistOnly: false,
};

export const DEFAULT_SMART_MANDATE: BuyerSmartMandate = {
  archetypes: ['modernized_high_spin', 'unattended_card'],
  minPrice: 250_000,
  maxPrice: 1_500_000,
  minMachines: 40,
  minAnnualSde: 100_000,
  realEstatePref: 'either',
  targetStates: ['TX', 'FL', 'NC'],
  targetMetros: '',
  corridorType: 'any',
  primaryGoal: 'semi_absentee_cashflow',
  financingTypes: ['sba_7a'],
  liquidCapital: 150_000,
  timeline: '1_3_months',
  preApproved: false,
  customNotes: '',
};

/**
 * Computes asking multiple (Asking Price / Annual SDE), rounded to 2 decimals.
 */
export function computeImpliedMultiple(askingPrice: number, annualSde: number): number {
  if (!Number.isFinite(askingPrice) || !Number.isFinite(annualSde) || annualSde <= 0) {
    return 0;
  }
  return Math.round((askingPrice / annualSde) * 100) / 100;
}

/**
 * Computes annual occupancy cost as a percentage of annual gross revenue.
 */
export function computeRentToRevenuePct(monthlyRent: number, annualGross: number): number {
  if (!Number.isFinite(monthlyRent) || !Number.isFinite(annualGross) || annualGross <= 0) {
    return 0;
  }
  // Capped at the pctOfBase display ceiling (999.9) so a near-zero gross
  // can never produce a five-figure rent percent.
  return Math.min(999.9, Math.round(((monthlyRent * 12) / annualGross) * 1000) / 10);
}

/**
 * Computes total machine count (washers + dryers).
 */
export function getTotalMachineCount(listing: Pick<MarketplaceListing, 'washerCount' | 'dryerCount'>): number {
  return Math.max(0, Math.round((listing.washerCount || 0) + (listing.dryerCount || 0)));
}

/**
 * Returns true when the seller has disclosed positive gross revenue and SDE upfront,
 * false when financials are verified directly with the seller during diligence.
 */
export function hasDisclosedFinancials(
  listing: Pick<MarketplaceListing, 'annualGross' | 'annualSde'>
): boolean {
  return Number.isFinite(listing.annualGross) && listing.annualGross > 0 && Number.isFinite(listing.annualSde) && listing.annualSde > 0;
}

/**
 * Sanitizes a phone string into a safe `tel:` URI (`+1...` or digits only), returning null if invalid.
 */
export function sanitizeTelHref(rawPhone: string | null | undefined): string | null {
  if (!rawPhone || typeof rawPhone !== 'string') return null;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) return `tel:+1${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return `tel:+${digits}`;
  return null;
}

/**
 * Deterministic 4-Pillar Smart Match scoring engine (What / Where / Why / How) -> 0-100%.
 */
export function scoreListingAgainstMandate(
  listing: MarketplaceListing,
  mandate: BuyerSmartMandate
): SmartMatchEvaluation {
  let score = 0;
  const reasons: string[] = [];
  const mismatches: string[] = [];

  // 1. WHAT — Price Range (22 pts)
  const minP = Math.max(0, mandate.minPrice);
  const maxP = Math.max(minP, mandate.maxPrice);
  if (listing.askingPrice >= minP && listing.askingPrice <= maxP) {
    score += 22;
    reasons.push('Within target asking price range');
  } else if (
    listing.askingPrice >= minP * 0.85 &&
    listing.askingPrice <= maxP * 1.15
  ) {
    score += 12;
    reasons.push('Within 15% of target budget');
  } else {
    mismatches.push(
      listing.askingPrice > maxP ? 'Above target max budget' : 'Below minimum deal size'
    );
  }

  // 1b. WHAT — Archetype & Real Estate & Scale (23 pts)
  if (
    mandate.archetypes.length === 0 ||
    mandate.archetypes.includes(listing.archetype)
  ) {
    score += 10;
    reasons.push(`Matches ${ARCHETYPE_LABELS[listing.archetype]} profile`);
  } else {
    mismatches.push('Different store archetype');
  }

  if (mandate.realEstatePref === 'required') {
    if (listing.realEstateIncluded) {
      score += 7;
      reasons.push('Includes fee-simple real estate');
    } else {
      mismatches.push('Leased store (real estate not included)');
    }
  } else if (mandate.realEstatePref === 'preferred') {
    if (listing.realEstateIncluded) {
      score += 7;
      reasons.push('Bonus: real estate included');
    } else {
      score += 3;
    }
  } else if (mandate.realEstatePref === 'lease_only') {
    if (!listing.realEstateIncluded) {
      score += 7;
      reasons.push('Leased operation fits lower equity basis');
    } else {
      score += 2;
    }
  } else {
    score += 5;
  }

  const totalMachines = getTotalMachineCount(listing);
  const meetsMachines = totalMachines >= Math.max(0, mandate.minMachines);
  const meetsSde = listing.annualSde >= Math.max(0, mandate.minAnnualSde);
  if (meetsMachines && meetsSde) {
    score += 6;
    reasons.push(
      listing.annualSde > 0
        ? `Meets scale (${totalMachines} machines, $${Math.round(listing.annualSde / 1000)}k SDE)`
        : `Meets scale (${totalMachines} machines)`
    );
  } else if (meetsMachines || meetsSde) {
    score += 3;
  } else {
    mismatches.push('Below minimum machine count or SDE target');
  }

  // 2. WHERE — Geography & Corridor (23 pts)
  const normalizedStates = mandate.targetStates.map((s) => s.trim().toUpperCase()).filter(Boolean);
  const metroQuery = mandate.targetMetros.trim().toLowerCase();
  const metroHit =
    metroQuery.length >= 2 &&
    (listing.city.toLowerCase().includes(metroQuery) ||
      listing.metroArea.toLowerCase().includes(metroQuery) ||
      listing.state.toLowerCase().includes(metroQuery));

  if (metroHit) {
    score += 18;
    reasons.push(`Direct metro match (${listing.city}, ${listing.state})`);
  } else if (normalizedStates.length === 0 || normalizedStates.includes(listing.state.toUpperCase())) {
    score += 16;
    reasons.push(`In target state (${listing.state})`);
  } else {
    mismatches.push(`Outside target states (${listing.state})`);
  }

  if (mandate.corridorType === 'any' || mandate.corridorType === listing.corridorType) {
    score += 5;
  }

  // 3. WHY / WHAT FOR — Strategic Thesis Fit (17 pts)
  let whyMatched = false;
  switch (mandate.primaryGoal) {
    case 'semi_absentee_cashflow':
      if (listing.hoursWeeklyOwner <= 12 || listing.paymentSystem === 'Card + App') {
        score += 17;
        whyMatched = true;
        reasons.push(`Remote-ready (${listing.hoursWeeklyOwner} hrs/wk owner time)`);
      } else {
        score += 7;
      }
      break;
    case 'owner_operator_income':
      if (listing.annualSde >= 110_000) {
        score += 17;
        whyMatched = true;
        reasons.push('Strong owner-operator cash flow replacement');
      } else {
        score += 9;
      }
      break;
    case 'value_add_retool_refi':
      if (listing.archetype === 'value_add_retool' || listing.avgEquipmentAgeYears >= 8) {
        score += 17;
        whyMatched = true;
        reasons.push('Prime retool & vend-price upside candidate');
      } else {
        score += 6;
      }
      break;
    case 'portfolio_rollup':
      if (listing.annualGross >= 400_000 || totalMachines >= 65) {
        score += 17;
        whyMatched = true;
        reasons.push('Institutional scale suited for portfolio roll-up');
      } else {
        score += 8;
      }
      break;
    case 'real_estate_tax_depreciation':
      if (listing.realEstateIncluded || listing.avgEquipmentAgeYears <= 4) {
        score += 17;
        whyMatched = true;
        reasons.push('Strong Section 179 / real estate tax basis');
      } else {
        score += 5;
      }
      break;
  }
  if (!whyMatched) {
    mismatches.push(`Partial alignment with ${MANDATE_GOAL_LABELS[mandate.primaryGoal]}`);
  }

  // 4. HOW — Financing & Capital Execution Fit (15 pts)
  const strategies = new Set(mandate.financingTypes);
  const equityNeeded = listing.realEstateIncluded
    ? listing.askingPrice * 0.15
    : listing.askingPrice * 0.12;
  const liquidFits = mandate.liquidCapital >= equityNeeded;

  let financingMatched = false;
  if (strategies.has('all_cash') && mandate.liquidCapital >= listing.askingPrice) {
    financingMatched = true;
    reasons.push('Executable all-cash close');
  } else if (strategies.has('sba_504_real_estate') && listing.realEstateIncluded && listing.sbaEligible) {
    financingMatched = true;
    reasons.push('SBA 504 real estate financing eligible');
  } else if (strategies.has('sba_7a') && listing.sbaEligible) {
    financingMatched = true;
    reasons.push('SBA 7(a) bankable lease & financials');
  } else if (strategies.has('seller_financing') && listing.sellerFinancingAvailable) {
    financingMatched = true;
    reasons.push('Seller carry / note available');
  } else if (strategies.has('equipment_retool_loan') && listing.archetype === 'value_add_retool') {
    financingMatched = true;
    reasons.push('Strong fit for equipment retool financing');
  }

  if (financingMatched) {
    score += 9;
  } else if (strategies.size === 0) {
    score += 5;
  } else {
    mismatches.push('Financing structure may require adjustment');
  }

  if (liquidFits) {
    score += 6;
  } else if (mandate.liquidCapital >= equityNeeded * 0.75) {
    score += 3;
  } else {
    mismatches.push('Estimated down payment exceeds stated liquid capital');
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const tier: SmartMatchEvaluation['tier'] =
    clamped >= 78 ? 'Strong Match' : clamped >= 58 ? 'Good Fit' : 'Partial Fit';

  return {
    score: clamped,
    tier,
    reasons: reasons.slice(0, 4),
    mismatches: mismatches.slice(0, 3),
  };
}

export interface RankedMarketplaceListing {
  listing: MarketplaceListing;
  match: SmartMatchEvaluation | null;
  impliedMultiple: number;
  rentToRevenuePct: number;
  totalMachines: number;
}

/**
 * Pure filter + Smart Match ranking + sort pipeline for the Marketplace grid.
 */
export function filterAndRankMarketplaceListings(
  listings: readonly MarketplaceListing[],
  filters: MarketplaceFilterState,
  activeMandate: BuyerSmartMandate | null,
  sortBy: MarketplaceSortBy,
  shortlistIds: readonly string[] = []
): RankedMarketplaceListing[] {
  const query = filters.searchQuery.trim().toLowerCase();
  const shortlistSet = new Set(shortlistIds);

  const filtered = listings.filter((item) => {
    if (filters.archetype !== 'all' && item.archetype !== filters.archetype) return false;
    if (filters.maxPrice !== null && item.askingPrice > filters.maxPrice) return false;
    if (filters.realEstateOnly && !item.realEstateIncluded) return false;
    if (filters.sbaOnly && !item.sbaEligible) return false;
    if (filters.ndaOnly && !item.ndaRequired) return false;
    if (filters.videoOnly && !item.videoUrl && item.walkthroughChapters.length === 0) return false;
    if (filters.shortlistOnly && !shortlistSet.has(item.id)) return false;

    if (query) {
      const haystack = [
        item.codeName,
        item.headline,
        item.city,
        item.state,
        item.zipCode || '',
        item.metroArea,
        ARCHETYPE_LABELS[item.archetype],
        item.equipmentBrands.join(' '),
        item.highlights.join(' '),
        item.summary,
        item.confidentialVault.brokerContactName,
        item.sellerDirectPhone || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  const enriched: RankedMarketplaceListing[] = filtered.map((listing) => ({
    listing,
    match: activeMandate ? scoreListingAgainstMandate(listing, activeMandate) : null,
    impliedMultiple: computeImpliedMultiple(listing.askingPrice, listing.annualSde),
    rentToRevenuePct: computeRentToRevenuePct(listing.monthlyRent, listing.annualGross),
    totalMachines: getTotalMachineCount(listing),
  }));

  enriched.sort((a, b) => {
    switch (sortBy) {
      case 'smart_match':
        if (a.match && b.match && b.match.score !== a.match.score) {
          return b.match.score - a.match.score;
        }
        return Number(b.listing.featured) - Number(a.listing.featured);
      case 'price_asc':
        return a.listing.askingPrice - b.listing.askingPrice;
      case 'price_desc':
        return b.listing.askingPrice - a.listing.askingPrice;
      case 'sde_desc':
        return b.listing.annualSde - a.listing.annualSde;
      case 'multiple_asc':
        return a.impliedMultiple - b.impliedMultiple;
      case 'featured':
      default:
        if (a.match && b.match && Math.abs(b.match.score - a.match.score) >= 12) {
          return b.match.score - a.match.score;
        }
        if (b.listing.featured !== a.listing.featured) {
          return Number(b.listing.featured) - Number(a.listing.featured);
        }
        return b.listing.annualSde - a.listing.annualSde;
    }
  });

  return enriched;
}

/**
 * Strictly validates and normalizes user/admin-provided video URLs to prevent XSS
 * or untrusted iframe embedding. Allows only HTTPS YouTube, Vimeo, or direct MP4/WebM.
 */
export function sanitizeVideoEmbedUrl(
  rawUrl: string | null | undefined
): { kind: 'iframe' | 'video'; src: string } | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Allow strictly sanitized local asset video files (no traversal or query injection)
  if (/^\/assets\/[a-zA-Z0-9/_-]+\.(mp4|webm)$/.test(trimmed) && !trimmed.includes('..')) {
    return { kind: 'video', src: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;

  const host = parsed.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
      return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${id}?rel=0` };
    }
    return null;
  }

  if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'www.youtube-nocookie.com') {
    const vParam = parsed.searchParams.get('v');
    const embedMatch = parsed.pathname.match(/^\/embed\/([a-zA-Z0-9_-]{6,20})$/);
    const videoId = vParam || embedMatch?.[1] || '';
    if (/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0` };
    }
    return null;
  }

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const match = parsed.pathname.match(/(\d{6,14})/);
    if (match) {
      return { kind: 'iframe', src: `https://player.vimeo.com/video/${match[1]}` };
    }
    return null;
  }

  if (/\.(mp4|webm)(\?.*)?$/i.test(parsed.pathname)) {
    return { kind: 'video', src: parsed.toString() };
  }

  return null;
}

/**
 * Generates clean, institutional Mutual Non-Disclosure & Non-Circumvention Agreement text.
 */
export function buildMarketplaceNdaText(params: {
  listingCodeName: string;
  metroArea: string;
  signerName: string;
  buyerType: string;
  executedDateIso: string;
}): string {
  const dateLabel = params.executedDateIso.slice(0, 10);
  const signer = params.signerName.trim() || '[Prospective Buyer / Authorized Representative]';
  return [
    `MUTUAL NON-DISCLOSURE & NON-CIRCUMVENTION AGREEMENT`,
    `Reference Listing: ${params.listingCodeName} (${params.metroArea})`,
    `Effective Date: ${dateLabel}`,
    `Receiving Party: ${signer} (${params.buyerType})`,
    `Disclosing Desk: WashBizHub Commercial Laundromat Brokerage Desk`,
    ``,
    `1. CONFIDENTIAL INFORMATION. In connection with evaluating the potential acquisition of the commercial laundromat asset referenced above ("Opportunity"), WashBizHub and Seller may disclose confidential records including exact street address, landlord lease abstract, municipal water/utility statements, tax-return P&L summaries, equipment serial manifests, and seller contact information ("Confidential Information").`,
    ``,
    `2. STRICT CONFIDENTIALITY & SITE PROTOCOL. Receiving Party agrees not to disclose Confidential Information to any third party other than professional legal, CPA, or SBA lending advisors bound by equivalent confidentiality. Receiving Party SHALL NOT contact store employees, attendants, landlord, property manager, or customers, nor announce a potential sale while visiting the premises.`,
    ``,
    `3. NON-CIRCUMVENTION (24 MONTHS). For twenty-four (24) months from the Effective Date, Receiving Party shall not circumvent WashBizHub or Seller by negotiating directly with the property owner, landlord, or business owner outside WashBizHub's registered introduction.`,
    ``,
    `4. INDEPENDENT UNDERWRITING ACKNOWLEDGMENT. Receiving Party acknowledges that financial figures in the Marketplace teaser and vault are provided for preliminary screening only and must be independently verified via IRS Form 4506-C tax transcripts, municipal water-bill audits, and physical inspection prior to closing.`,
  ].join('\n');
}

/**
 * Maps a Marketplace listing's financials cleanly into Deal Simulator Pro inputs
 * so buyers or sellers can immediately underwrite fair market value & SBA DSCR
 * without ever exposing or pre-baking a CLEANBI™ grade in the Marketplace.
 */
export function buildSimProPrefillFromListing(
  listing: MarketplaceListing,
  unlockedAddress?: string | null
): Partial<DealSimulatorProInput> {
  const safeWashers = Math.max(4, Math.round(listing.washerCount || 20));
  const monthlyGrossRevenue =
    listing.annualGross > 0
      ? Math.max(2_000, Math.round(listing.annualGross / 12))
      : Math.max(4_500, Math.round(safeWashers * 425));
  const monthlyRent = listing.realEstateIncluded
    ? 0
    : listing.monthlyRent > 0
      ? Math.round(listing.monthlyRent)
      : Math.max(1_500, Math.round((listing.sqFt || 1_700) * 1.35));
  const label = unlockedAddress?.trim()
    ? `${listing.codeName} — ${unlockedAddress.trim()}`
    : `${listing.codeName} (${listing.city}, ${listing.state})`;

  return {
    propertyLabel: label.slice(0, 140),
    askingPrice: Math.round(listing.askingPrice),
    monthlyGrossRevenue,
    monthlyRent,
    washerCount: safeWashers,
    wdfMonthlyRevenue: Math.max(0, Math.round(listing.wdfMonthlyRevenue)),
    retoolEnabled: listing.archetype === 'value_add_retool',
    sbaTermYears: listing.realEstateIncluded ? 25 : 10,
    downPaymentPercent: listing.realEstateIncluded ? 15 : 10,
  };
}
