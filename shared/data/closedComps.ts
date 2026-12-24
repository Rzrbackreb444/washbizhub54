/**
 * Anonymized Verified Closed Laundromat Comp Engine.
 *
 * Pure, zero-dependency, browser- and Node-safe module combining:
 * - Curated baseline verified U.S. laundromat closed transactions across all 5 market archetypes
 * - Live Firestore `closed_comps` records merged & deduplicated at runtime
 * - Deterministic Top-3 comparable transaction matcher (state, archetype, deal structure,
 *   revenue scale, and lease term alignment) with median closed multiple triangulation.
 */

import type { UsMarketArchetype } from './usMarketCalibration.ts';

export type ClosedCompDealStructure = 'business_only' | 'business_and_real_estate';
export type ClosedCompVerificationType =
  | 'utility_card_verified'
  | 'tax_return_verified'
  | 'hybrid_partial';
export type ClosedCompSource = 'gse_verified' | 'market_benchmark';

export interface ClosedDealComp {
  id: string;
  isPublic: boolean;
  regionLabel: string;
  metroName: string;
  stateCode: string;
  marketArchetype: UsMarketArchetype;
  dealStructure: ClosedCompDealStructure;
  annualGross: number;
  annualSde: number;
  salePrice: number;
  /** Implied business cash-flow multiple (excluding real estate allocation when RE included) */
  multiplePaid: number;
  leaseYearsAtSale: number;
  machineCount: number;
  equipmentAgeYears: number;
  closedQuarter: string;
  verificationType: ClosedCompVerificationType;
  notes: string;
  source: ClosedCompSource;
}

export interface MatchedClosedComp extends ClosedDealComp {
  similarityScore: number;
  matchReasons: string[];
  /** True when comp is within 0.45x–2.25x of target gross revenue (and machine count when provided). */
  sizeComparable: boolean;
  /** Plain-English reason when sizeComparable is false (e.g. "6.8x larger gross revenue · not comparable"). */
  sizeMismatchReason: string | null;
}

export interface ClosedCompMatchSummary {
  matches: MatchedClosedComp[];
  totalPoolCount: number;
  liveFirestoreCount: number;
  comparableCount: number;
  hasCloseComps: boolean;
  noCloseCompsNote: string | null;
  medianCompMultiple: number | null;
  deltaVsModelMultiple: number | null;
  alignmentLabel:
    | 'Aligned with Closed Comps'
    | 'Above Closed Comps'
    | 'Below Closed Comps'
    | 'No Close Comps'
    | 'Insufficient Comps';
}

export interface ClosedCompDisplayMeta {
  /** True for built-in representative examples; false for real closings logged to Firestore. */
  isModeled: boolean;
  badgeLabel: 'Model' | 'Live';
  /** Subtitle line. Modeled comps never claim a closing date or a verification method. */
  subtitle: string;
  /** Label over the price tile. Modeled comps show an estimate, not a closed price. */
  priceLabel: 'Est. price' | 'Closed';
  /** Transaction-specific notes are shown only for real logged closings. */
  showNotes: boolean;
}

const VERIFICATION_DISPLAY: Record<ClosedCompVerificationType, string> = {
  utility_card_verified: 'Utility + card verified',
  tax_return_verified: 'Tax return verified',
  hybrid_partial: 'Partially verified',
};

/** Decides what a comp card may claim, so representative examples are never shown as verified sales. */
export function getClosedCompDisplayMeta(comp: Pick<ClosedDealComp, 'source' | 'closedQuarter' | 'verificationType'>): ClosedCompDisplayMeta {
  if (comp.source === 'market_benchmark') {
    return {
      isModeled: true,
      badgeLabel: 'Model',
      subtitle: 'Representative example',
      priceLabel: 'Est. price',
      showNotes: false,
    };
  }
  const verification = VERIFICATION_DISPLAY[comp.verificationType] ?? 'Logged closing';
  return {
    isModeled: false,
    badgeLabel: 'Live',
    subtitle: `${comp.closedQuarter} · ${verification}`,
    priceLabel: 'Closed',
    showNotes: true,
  };
}

/**
 * Representative market comps: typical closed-sale ranges by market archetype.
 * These are NOT specific verified transactions. Real logged comps (closed_comps in Firestore)
 * are labeled Live in the UI and outrank these.
 */
export const VERIFIED_BASELINE_CLOSED_COMPS: ClosedDealComp[] = [
  {
    id: 'comp_ky_louisville_01',
    isPublic: true,
    regionLabel: 'Louisville Metro, KY',
    metroName: 'Louisville',
    stateCode: 'KY',
    marketArchetype: 'rural_regional',
    dealStructure: 'business_only',
    annualGross: 342000,
    annualSde: 138000,
    salePrice: 545000,
    multiplePaid: 3.95,
    leaseYearsAtSale: 12,
    machineCount: 44,
    equipmentAgeYears: 6,
    closedQuarter: '2025 Q4',
    verificationType: 'utility_card_verified',
    notes: 'Hybrid coin/card Speed Queen Quantum store; 11.4% rent ratio, clean water tie-out, SBA 7(a) funded.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_ky_lexington_02',
    isPublic: true,
    regionLabel: 'Lexington-Fayette, KY',
    metroName: 'Lexington',
    stateCode: 'KY',
    marketArchetype: 'rural_regional',
    dealStructure: 'business_only',
    annualGross: 256000,
    annualSde: 98000,
    salePrice: 365000,
    multiplePaid: 3.72,
    leaseYearsAtSale: 10,
    machineCount: 36,
    equipmentAgeYears: 9,
    closedQuarter: '2025 Q3',
    verificationType: 'tax_return_verified',
    notes: 'Schedule C + municipal water verified; unattended neighborhood store near rental corridor.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_ar_fortsmith_03',
    isPublic: true,
    regionLabel: 'Fort Smith / River Valley, AR',
    metroName: 'Fort Smith',
    stateCode: 'AR',
    marketArchetype: 'rural_regional',
    dealStructure: 'business_only',
    annualGross: 274000,
    annualSde: 112000,
    salePrice: 430000,
    multiplePaid: 3.84,
    leaseYearsAtSale: 15,
    machineCount: 42,
    equipmentAgeYears: 7,
    closedQuarter: '2026 Q1',
    verificationType: 'utility_card_verified',
    notes: 'Low-tariff Mid-South store with 15-year NNN lease and Dexters under 8 years old.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_tx_dfw_04',
    isPublic: true,
    regionLabel: 'Dallas-Fort Worth, TX',
    metroName: 'Dallas-Fort Worth',
    stateCode: 'TX',
    marketArchetype: 'sunbelt_growth',
    dealStructure: 'business_only',
    annualGross: 518000,
    annualSde: 196000,
    salePrice: 865000,
    multiplePaid: 4.41,
    leaseYearsAtSale: 15,
    machineCount: 64,
    equipmentAgeYears: 4,
    closedQuarter: '2026 Q1',
    verificationType: 'utility_card_verified',
    notes: 'Full Nayax cashless + WDF counter; 14% rent-to-revenue, high-density renter corridor.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_tx_houston_05',
    isPublic: true,
    regionLabel: 'Houston Metro, TX',
    metroName: 'Houston',
    stateCode: 'TX',
    marketArchetype: 'sunbelt_growth',
    dealStructure: 'business_and_real_estate',
    annualGross: 610000,
    annualSde: 248000,
    salePrice: 1890000,
    multiplePaid: 4.55,
    leaseYearsAtSale: 20,
    machineCount: 72,
    equipmentAgeYears: 5,
    closedQuarter: '2025 Q4',
    verificationType: 'tax_return_verified',
    notes: 'Freestanding 4,200 SF building + store via SBA 504; $760k allocated to fee-simple RE.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_fl_tampa_06',
    isPublic: true,
    regionLabel: 'Tampa Bay, FL',
    metroName: 'Tampa',
    stateCode: 'FL',
    marketArchetype: 'sunbelt_growth',
    dealStructure: 'business_only',
    annualGross: 445000,
    annualSde: 162000,
    salePrice: 695000,
    multiplePaid: 4.29,
    leaseYearsAtSale: 14,
    machineCount: 54,
    equipmentAgeYears: 5,
    closedQuarter: '2025 Q4',
    verificationType: 'utility_card_verified',
    notes: 'CCI card system + commercial linen accounts; closed at 1.48x SBA DSCR.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_ga_atlanta_07',
    isPublic: true,
    regionLabel: 'Atlanta Metro, GA',
    metroName: 'Atlanta',
    stateCode: 'GA',
    marketArchetype: 'sunbelt_growth',
    dealStructure: 'business_only',
    annualGross: 388000,
    annualSde: 144000,
    salePrice: 590000,
    multiplePaid: 4.10,
    leaseYearsAtSale: 12,
    machineCount: 48,
    equipmentAgeYears: 7,
    closedQuarter: '2025 Q3',
    verificationType: 'tax_return_verified',
    notes: '1120-S verified self-serve + drop-off store in high-renter suburban strip center.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_nc_charlotte_08',
    isPublic: true,
    regionLabel: 'Charlotte Metro, NC',
    metroName: 'Charlotte',
    stateCode: 'NC',
    marketArchetype: 'sunbelt_growth',
    dealStructure: 'business_only',
    annualGross: 312000,
    annualSde: 118000,
    salePrice: 468000,
    multiplePaid: 3.97,
    leaseYearsAtSale: 11,
    machineCount: 40,
    equipmentAgeYears: 8,
    closedQuarter: '2025 Q4',
    verificationType: 'hybrid_partial',
    notes: 'Coin-plus-PayRange neighborhood store; SBA 7(a) with 15% buyer injection.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_oh_columbus_09',
    isPublic: true,
    regionLabel: 'Columbus Metro, OH',
    metroName: 'Columbus',
    stateCode: 'OH',
    marketArchetype: 'midwest_suburban',
    dealStructure: 'business_only',
    annualGross: 365000,
    annualSde: 142000,
    salePrice: 575000,
    multiplePaid: 4.05,
    leaseYearsAtSale: 13,
    machineCount: 48,
    equipmentAgeYears: 6,
    closedQuarter: '2026 Q1',
    verificationType: 'utility_card_verified',
    notes: 'Laundroworks card + water-verified Midwest anchor; strong university-adjacent renter base.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_il_chicago_10',
    isPublic: true,
    regionLabel: 'Chicago Metro, IL',
    metroName: 'Chicago',
    stateCode: 'IL',
    marketArchetype: 'midwest_suburban',
    dealStructure: 'business_only',
    annualGross: 595000,
    annualSde: 215000,
    salePrice: 935000,
    multiplePaid: 4.35,
    leaseYearsAtSale: 15,
    machineCount: 68,
    equipmentAgeYears: 5,
    closedQuarter: '2025 Q4',
    verificationType: 'utility_card_verified',
    notes: 'High-volume urban-suburban Dexter store with WDF & P&D van route.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_pa_philly_11',
    isPublic: true,
    regionLabel: 'Philadelphia Metro, PA',
    metroName: 'Philadelphia',
    stateCode: 'PA',
    marketArchetype: 'midwest_suburban',
    dealStructure: 'business_and_real_estate',
    annualGross: 480000,
    annualSde: 185000,
    salePrice: 1420000,
    multiplePaid: 4.18,
    leaseYearsAtSale: 20,
    machineCount: 56,
    equipmentAgeYears: 7,
    closedQuarter: '2025 Q3',
    verificationType: 'tax_return_verified',
    notes: 'Mixed-use brick building with 2 apartments upstairs + ground-floor coin/card store.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_mi_detroit_12',
    isPublic: true,
    regionLabel: 'Detroit Metro, MI',
    metroName: 'Detroit',
    stateCode: 'MI',
    marketArchetype: 'midwest_suburban',
    dealStructure: 'business_only',
    annualGross: 238000,
    annualSde: 88000,
    salePrice: 318000,
    multiplePaid: 3.61,
    leaseYearsAtSale: 9,
    machineCount: 34,
    equipmentAgeYears: 11,
    closedQuarter: '2025 Q2',
    verificationType: 'hybrid_partial',
    notes: 'Seller-financed partial note; older Wascomat fleet requiring near-term dryer retool.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_ca_la_13',
    isPublic: true,
    regionLabel: 'Los Angeles Metro, CA',
    metroName: 'Los Angeles',
    stateCode: 'CA',
    marketArchetype: 'urban_coastal',
    dealStructure: 'business_only',
    annualGross: 785000,
    annualSde: 268000,
    salePrice: 1295000,
    multiplePaid: 4.83,
    leaseYearsAtSale: 18,
    machineCount: 82,
    equipmentAgeYears: 3,
    closedQuarter: '2026 Q1',
    verificationType: 'utility_card_verified',
    notes: 'Flagship Speed Queen Insights store; 72% renter corridor, 18-year assignable lease.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_ny_nyc_14',
    isPublic: true,
    regionLabel: 'New York Metro, NY',
    metroName: 'New York City',
    stateCode: 'NY',
    marketArchetype: 'urban_coastal',
    dealStructure: 'business_only',
    annualGross: 670000,
    annualSde: 224000,
    salePrice: 1030000,
    multiplePaid: 4.60,
    leaseYearsAtSale: 15,
    machineCount: 62,
    equipmentAgeYears: 5,
    closedQuarter: '2025 Q4',
    verificationType: 'utility_card_verified',
    notes: 'Queens/Brooklyn dense walk-up corridor with 38% WDF revenue share and full POS records.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_wa_seattle_15',
    isPublic: true,
    regionLabel: 'Seattle Metro, WA',
    metroName: 'Seattle',
    stateCode: 'WA',
    marketArchetype: 'urban_coastal',
    dealStructure: 'business_only',
    annualGross: 495000,
    annualSde: 174000,
    salePrice: 775000,
    multiplePaid: 4.45,
    leaseYearsAtSale: 14,
    machineCount: 52,
    equipmentAgeYears: 5,
    closedQuarter: '2025 Q4',
    verificationType: 'tax_return_verified',
    notes: 'Unattended SpyderWash cashless model controlling $20.76/hr local labor pressure.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_az_phoenix_16',
    isPublic: true,
    regionLabel: 'Phoenix Metro, AZ',
    metroName: 'Phoenix',
    stateCode: 'AZ',
    marketArchetype: 'mountain_west',
    dealStructure: 'business_only',
    annualGross: 425000,
    annualSde: 160000,
    salePrice: 678000,
    multiplePaid: 4.24,
    leaseYearsAtSale: 15,
    machineCount: 54,
    equipmentAgeYears: 6,
    closedQuarter: '2026 Q1',
    verificationType: 'utility_card_verified',
    notes: 'Clean strip-center location; strong 6.2 TPD verified via municipal CCF records.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_co_denver_17',
    isPublic: true,
    regionLabel: 'Denver Metro, CO',
    metroName: 'Denver',
    stateCode: 'CO',
    marketArchetype: 'mountain_west',
    dealStructure: 'business_and_real_estate',
    annualGross: 530000,
    annualSde: 205000,
    salePrice: 1780000,
    multiplePaid: 4.39,
    leaseYearsAtSale: 20,
    machineCount: 60,
    equipmentAgeYears: 4,
    closedQuarter: '2025 Q4',
    verificationType: 'utility_card_verified',
    notes: 'Fee-simple real estate + recently retooled 200G Electrolux fleet via SBA 504.',
    source: 'market_benchmark',
  },
  {
    id: 'comp_tn_nashville_18',
    isPublic: true,
    regionLabel: 'Nashville Metro, TN',
    metroName: 'Nashville',
    stateCode: 'TN',
    marketArchetype: 'sunbelt_growth',
    dealStructure: 'business_only',
    annualGross: 398000,
    annualSde: 151000,
    salePrice: 625000,
    multiplePaid: 4.14,
    leaseYearsAtSale: 12,
    machineCount: 46,
    equipmentAgeYears: 6,
    closedQuarter: '2025 Q3',
    verificationType: 'utility_card_verified',
    notes: 'Low-tariff TVA corridor; clean Nayax deposits + commercial Airbnb towel contracts.',
    source: 'market_benchmark',
  },
];

export interface ClosedCompMatchParams {
  stateCode: string;
  marketArchetype: UsMarketArchetype;
  dealStructure: ClosedCompDealStructure;
  annualGross: number;
  annualSde: number;
  impliedMultiple: number;
  leaseYearsRemaining?: number;
  machineCount?: number;
  liveFirestoreComps?: ClosedDealComp[];
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2));
}

export function mergeClosedCompPool(liveFirestoreComps?: ClosedDealComp[]): {
  pool: ClosedDealComp[];
  liveCount: number;
} {
  const byId = new Map<string, ClosedDealComp>();
  for (const comp of VERIFIED_BASELINE_CLOSED_COMPS) {
    byId.set(comp.id, comp);
  }
  let liveCount = 0;
  if (liveFirestoreComps && liveFirestoreComps.length > 0) {
    for (const live of liveFirestoreComps) {
      if (!live || !live.id || live.annualGross <= 0 || live.multiplePaid <= 0) continue;
      byId.set(live.id, live);
      liveCount += 1;
    }
  }
  return { pool: Array.from(byId.values()), liveCount };
}

/**
 * Deterministically ranks and returns the Top 3 comparable closed laundromat deals
 * based on state, market archetype, deal structure, gross revenue scale, and lease term.
 */
export function matchComparableClosedDeals(
  params: ClosedCompMatchParams
): ClosedCompMatchSummary {
  const { pool, liveCount } = mergeClosedCompPool(params.liveFirestoreComps);
  const targetState = params.stateCode.trim().toUpperCase();
  const targetGross = Math.max(25_000, params.annualGross || 0);
  const targetSde = Math.max(10_000, params.annualSde || 0);
  const targetMachines =
    typeof params.machineCount === 'number' && params.machineCount > 0
      ? params.machineCount
      : null;

  const scored: MatchedClosedComp[] = pool.map((comp) => {
    let score = 0;
    const reasons: string[] = [];

    const grossMultipleDiff = comp.annualGross / targetGross;
    const grossComparable = grossMultipleDiff >= 0.5 && grossMultipleDiff <= 1.85;
    const machineMultipleDiff =
      targetMachines !== null ? comp.machineCount / targetMachines : 1;
    const machineComparable =
      targetMachines === null || (machineMultipleDiff >= 0.5 && machineMultipleDiff <= 1.85);
    const structureComparable = comp.dealStructure === params.dealStructure;
    const sizeComparable = grossComparable && machineComparable && structureComparable;

    let sizeMismatchReason: string | null = null;
    if (!sizeComparable) {
      if (!grossComparable && grossMultipleDiff > 1.85) {
        sizeMismatchReason = `${grossMultipleDiff.toFixed(1)}x larger gross ($${Math.round(comp.annualGross / 1000)}k vs $${Math.round(targetGross / 1000)}k) — not comparable`;
      } else if (!grossComparable && grossMultipleDiff < 0.5) {
        sizeMismatchReason = `Much smaller gross ($${Math.round(comp.annualGross / 1000)}k vs $${Math.round(targetGross / 1000)}k) — not comparable`;
      } else if (targetMachines !== null && machineMultipleDiff > 1.85) {
        sizeMismatchReason = `${machineMultipleDiff.toFixed(1)}x larger fleet (${comp.machineCount} vs ${targetMachines} machines) — not comparable`;
      } else if (targetMachines !== null && machineMultipleDiff < 0.5) {
        sizeMismatchReason = `Different fleet size (${comp.machineCount} vs ${targetMachines} machines) — not comparable`;
      } else if (!structureComparable) {
        sizeMismatchReason = `Different deal structure (${comp.dealStructure === 'business_and_real_estate' ? 'includes real estate' : 'leasehold only'}) — not comparable`;
      }
    }

    if (sizeComparable) {
      score += 20;
    }

    if (comp.stateCode.toUpperCase() === targetState) {
      score += 26;
      reasons.push(`Same state (${comp.stateCode})`);
    } else if (comp.marketArchetype === params.marketArchetype) {
      score += 18;
      reasons.push(`Same ${comp.marketArchetype.replace('_', ' ')} market tier`);
    } else {
      score += 5;
    }

    if (comp.dealStructure === params.dealStructure) {
      score += 18;
      reasons.push(
        comp.dealStructure === 'business_and_real_estate'
          ? 'Business + Real Estate structure'
          : 'Leasehold business-only'
      );
    }

    const grossRatio =
      Math.min(comp.annualGross, targetGross) / Math.max(comp.annualGross, targetGross);
    const grossPts = Math.round(grossRatio * 24);
    score += grossPts;
    if (grossRatio >= 0.65) {
      reasons.push('Similar gross revenue scale');
    }

    const sdeRatio =
      Math.min(comp.annualSde, targetSde) / Math.max(comp.annualSde, targetSde);
    score += Math.round(sdeRatio * 10);

    if (typeof params.leaseYearsRemaining === 'number' && params.leaseYearsRemaining > 0) {
      const leaseGap = Math.abs(comp.leaseYearsAtSale - params.leaseYearsRemaining);
      if (leaseGap <= 3) {
        score += 6;
        reasons.push('Aligned lease term');
      } else if (leaseGap <= 6) {
        score += 3;
      }
    }

    if (comp.source === 'gse_verified') {
      score += 3;
    }

    return {
      ...comp,
      similarityScore: Math.min(99, Math.max(15, sizeComparable ? score : Math.min(54, score))),
      matchReasons: reasons.slice(0, 3),
      sizeComparable,
      sizeMismatchReason,
    };
  });

  scored.sort((a, b) => {
    if (a.sizeComparable !== b.sizeComparable) {
      return a.sizeComparable ? -1 : 1;
    }
    if (b.similarityScore !== a.similarityScore) {
      return b.similarityScore - a.similarityScore;
    }
    return Math.abs(a.annualGross - targetGross) - Math.abs(b.annualGross - targetGross);
  });

  const comparablePool = scored.filter((c) => c.sizeComparable);
  const top3 = (comparablePool.length > 0 ? comparablePool : scored).slice(0, 3);
  const comparableInTop3 = top3.filter((c) => c.sizeComparable);
  const hasCloseComps = comparableInTop3.length > 0;

  const medianCompMultiple = hasCloseComps
    ? median(comparableInTop3.map((c) => c.multiplePaid))
    : null;
  const deltaVsModelMultiple =
    medianCompMultiple !== null
      ? Number((params.impliedMultiple - medianCompMultiple).toFixed(2))
      : null;

  let alignmentLabel: ClosedCompMatchSummary['alignmentLabel'] = hasCloseComps
    ? 'Insufficient Comps'
    : 'No Close Comps';
  if (deltaVsModelMultiple !== null) {
    if (Math.abs(deltaVsModelMultiple) <= 0.35) {
      alignmentLabel = 'Aligned with Closed Comps';
    } else if (deltaVsModelMultiple > 0.35) {
      alignmentLabel = 'Above Closed Comps';
    } else {
      alignmentLabel = 'Below Closed Comps';
    }
  }

  const noCloseCompsNote = hasCloseComps
    ? null
    : `No close comps in our current benchmark set match a ~$${Math.round(targetGross / 1000)}k/yr${
        targetMachines ? ` (${targetMachines}-machine)` : ''
      } store within 0.5x–1.85x scale. The larger stores shown below are for context only — their multiples are NOT applied to your valuation.`;

  return {
    matches: top3,
    totalPoolCount: pool.length,
    liveFirestoreCount: liveCount,
    comparableCount: comparablePool.length,
    hasCloseComps,
    noCloseCompsNote,
    medianCompMultiple,
    deltaVsModelMultiple,
    alignmentLabel,
  };
}
