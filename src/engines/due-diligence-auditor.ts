export type AuditCategoryId =
  | 'lease_traps'
  | 'building_mechanicals'
  | 'equipment_fleet'
  | 'neighborhood_competition'
  | 'water_pnl_audit';

export type AuditSeverity = 'deal_breaker' | 'major' | 'moderate';

export type AuditItemStatus = 'unverified' | 'pass' | 'flagged';

export interface AuditChecklistItemDefinition {
  id: string;
  categoryId: AuditCategoryId;
  code: string;
  title: string;
  fieldCheckPrompt: string;
  redFlagCriteria: string;
  severity: AuditSeverity;
  riskWeight: number;
  defaultDeductionDollars: number;
  negotiationScript: string;
  remedySummary: string;
}

export interface AuditCategoryDefinition {
  id: AuditCategoryId;
  letter: 'A' | 'B' | 'C' | 'D' | 'E';
  title: string;
  shortTitle: string;
  subtitle: string;
}

export interface AuditItemState {
  status: AuditItemStatus;
  customDeductionDollars: number | null;
  fieldNote: string;
}

export type AuditStateMap = Record<string, AuditItemState>;

export type DueDiligenceVerdict =
  | 'PROCEED_TO_LOI'
  | 'NEGOTIATE_CREDITS'
  | 'RETRADE_HEAVILY'
  | 'WALK_AWAY';

export interface NegotiationTalkingPoint {
  itemId: string;
  code: string;
  categoryLetter: 'A' | 'B' | 'C' | 'D' | 'E';
  categoryTitle: string;
  title: string;
  severity: AuditSeverity;
  deductionDollars: number;
  script: string;
  redlineLanguage: string;
  remedySummary: string;
  fieldNote: string;
}

export interface CategoryAuditSummary {
  categoryId: AuditCategoryId;
  letter: 'A' | 'B' | 'C' | 'D' | 'E';
  title: string;
  totalItems: number;
  verifiedCount: number;
  passedCount: number;
  flaggedCount: number;
  dealBreakerCount: number;
  deductionDollars: number;
  riskPoints: number;
}

export interface DueDiligenceSummary {
  askingPrice: number;
  riskScore: number;
  verdict: DueDiligenceVerdict;
  verdictLabel: string;
  verdictExplanation: string;
  totalItems: number;
  verifiedCount: number;
  passedCount: number;
  flaggedCount: number;
  unverifiedCount: number;
  dealBreakerCount: number;
  majorCount: number;
  moderateCount: number;
  completionPercent: number;
  recommendedCapexDeduction: number;
  adjustedOfferPrice: number;
  priceReductionPercent: number;
  shouldTriggerWalkAwayBanner: boolean;
  categorySummaries: CategoryAuditSummary[];
  talkingPoints: NegotiationTalkingPoint[];
}

export interface WaterRealityCheckResult {
  claimedMonthlyGross: number;
  impliedMonthlyGross: number;
  variancePercent: number;
  exceedsWarningThreshold: boolean;
  estimatedMonthlyLoads: number;
}

export const DUE_DILIGENCE_STORAGE_KEY = 'wbh_due_diligence_audit_v1';

export const AUDIT_CATEGORIES: readonly AuditCategoryDefinition[] = [
  {
    id: 'lease_traps',
    letter: 'A',
    title: 'Lease Traps',
    shortTitle: 'Lease Traps',
    subtitle: 'Term length, personal guarantee exposure, demolition/relocation clauses, NNN caps, and transfer fees.',
  },
  {
    id: 'building_mechanicals',
    letter: 'B',
    title: 'Building & Mechanicals',
    shortTitle: 'Building & Mech',
    subtitle: 'Roof/venting integrity, concrete slab settling, hot-water boiler capacity, drain troughs, and electrical service.',
  },
  {
    id: 'equipment_fleet',
    letter: 'C',
    title: 'Equipment Serial & Fleet Audit',
    shortTitle: 'Equipment Fleet',
    subtitle: 'Serial-plate manufacture year vs. seller claims, bearings/seals health, and card/coin system ownership.',
  },
  {
    id: 'neighborhood_competition',
    letter: 'D',
    title: 'Neighborhood & Silent Competition',
    shortTitle: 'Competition',
    subtitle: '1-mile laundromat saturation, apartment laundry room vend pricing, city permits, and vacant retail threat.',
  },
  {
    id: 'water_pnl_audit',
    letter: 'E',
    title: 'Water-Bill & P&L Reality Check',
    shortTitle: 'Water & P&L',
    subtitle: '3-year tax return reconciliation and metered water/sewer gallons vs. claimed gross revenue variance.',
  },
] as const;

export const AUDIT_CHECKLIST_ITEMS: readonly AuditChecklistItemDefinition[] = [
  // A) Lease Traps
  {
    id: 'lease_term_sub_10',
    categoryId: 'lease_traps',
    code: 'A1',
    title: 'Sub-10-Year Remaining Lease Term',
    fieldCheckPrompt: 'Verify base term + executed renewal options equal at least 10 full years (15+ ideal for SBA & resale).',
    redFlagCriteria: 'Under 10 years remaining with options, or landlord refuses a fresh 10-to-15-year assignment extension.',
    severity: 'deal_breaker',
    riskWeight: 18,
    defaultDeductionDollars: 45_000,
    negotiationScript:
      'SBA 7(a) lenders require lease maturity to match or exceed the 10-year loan term. Without a binding 10+ year lease extension before closing, this store loses bankable resale value.',
    remedySummary: 'Make closing contingent on a 10–15 year lease extension or reduce price for unbankable lease term.',
  },
  {
    id: 'lease_personal_guarantee',
    categoryId: 'lease_traps',
    code: 'A2',
    title: 'Uncapped Personal Guarantee',
    fieldCheckPrompt: 'Check if landlord demands a full-term personal guarantee without a 12-to-24-month rolling cap or burn-off.',
    redFlagCriteria: 'Full-term personal guarantee with no burn-off clause or Good Guy cap after 24 months of on-time rent.',
    severity: 'major',
    riskWeight: 10,
    defaultDeductionDollars: 15_000,
    negotiationScript:
      'An uncapped multi-year personal guarantee exposes personal net worth far beyond store equity. Request a 12–24 month rolling cap or burn-off after 24 timely payments.',
    remedySummary: 'Negotiate a 12–24 month rolling cap / burn-off in the assignment rider or hold back closing credit.',
  },
  {
    id: 'lease_demolition_relocation',
    categoryId: 'lease_traps',
    code: 'A3',
    title: 'Demolition or Landlord Relocation Clause',
    fieldCheckPrompt: 'Search lease PDF for "demolition", "redevelopment", "relocate", or "substitute premises" language.',
    redFlagCriteria: 'Landlord can terminate for redevelopment or relocate the laundromat without paying 100% of re-plumbing & re-build costs.',
    severity: 'deal_breaker',
    riskWeight: 16,
    defaultDeductionDollars: 40_000,
    negotiationScript:
      'A laundromat carries $150k–$400k in immovable plumbing, bulkheads, and gas infrastructure. Any demolition or relocation clause must be struck or require full landlord buyout.',
    remedySummary: 'Strike demolition/relocation clause in lease addendum; walk away if landlord plans redevelopment.',
  },
  {
    id: 'lease_nnn_caps',
    categoryId: 'lease_traps',
    code: 'A4',
    title: 'Uncapped NNN / CAM Pass-Throughs',
    fieldCheckPrompt: 'Review last 3 years of NNN reconciliation statements and verify controllable CAM annual escalation caps.',
    redFlagCriteria: 'No annual cap (3%–5%) on controllable CAM charges, or upcoming parking-lot/roof capital assessments passed to tenants.',
    severity: 'major',
    riskWeight: 8,
    defaultDeductionDollars: 18_000,
    negotiationScript:
      'Uncapped CAM pass-throughs allow sudden $400–$1,200/month occupancy spikes that compress NOI and breach SBA DSCR covenants.',
    remedySummary: 'Cap controllable CAM increases at 3%–5% annually and exclude structural roof/parking capital replacements.',
  },
  {
    id: 'lease_assignment_fees',
    categoryId: 'lease_traps',
    code: 'A5',
    title: 'Excessive Assignment Fees or Landlord Recapture',
    fieldCheckPrompt: 'Confirm lease assignment fee ceiling and check for landlord right to recapture the space upon sale.',
    redFlagCriteria: 'Assignment fee exceeds $2,500, landlord demands a % of sale proceeds, or lease contains a recapture clause.',
    severity: 'moderate',
    riskWeight: 6,
    defaultDeductionDollars: 10_000,
    negotiationScript:
      'Excessive transfer fees or recapture rights penalize both this closing and your future exit multiple.',
    remedySummary: 'Require seller to absorb 100% of current transfer fees and cap future assignment fees at $1,500–$2,500.',
  },

  // B) Building & Mechanicals
  {
    id: 'mech_roof_venting',
    categoryId: 'building_mechanicals',
    code: 'B1',
    title: 'Roof Leaks, Dryer Venting & Makeup-Air Deficiencies',
    fieldCheckPrompt: 'Inspect ceiling tiles for water stains, dryer exhaust penetrations for lint buildup, and negative door air pressure.',
    redFlagCriteria: 'Active roof/flashing leaks, undersized or clogged dryer exhaust trunks, or severe negative pressure starving dryers.',
    severity: 'major',
    riskWeight: 9,
    defaultDeductionDollars: 18_500,
    negotiationScript:
      'Poor makeup air and restricted dryer venting inflate gas bills by 15%–25% and create a severe lint-fire hazard.',
    remedySummary: 'Deduct HVAC/venting remediation CapEx and require written landlord confirmation of roof responsibility.',
  },
  {
    id: 'mech_concrete_slab',
    categoryId: 'building_mechanicals',
    code: 'B2',
    title: 'Concrete Slab Settling or Bulkhead Cracking',
    fieldCheckPrompt: 'Check washer pads, tile grout lines, and front-load bolt anchors for hairline cracks, pooling water, or vibration bounce.',
    redFlagCriteria: 'Settled slab, cracked washer foundations, or unanchored high-spin washers shaking the bulkhead.',
    severity: 'deal_breaker',
    riskWeight: 14,
    defaultDeductionDollars: 32_000,
    negotiationScript:
      'High-extract washers require an engineered, level concrete slab. Slab failure requires machine removal, saw-cutting, and re-pouring.',
    remedySummary: 'Order structural/slab quote before removing contingencies and deduct full concrete remediation from purchase price.',
  },
  {
    id: 'mech_hot_water_boiler',
    categoryId: 'building_mechanicals',
    code: 'B3',
    title: 'Hot-Water Boiler / Tank Capacity & Age',
    fieldCheckPrompt: 'Inspect boiler BTU rating, heat-exchanger corrosion, tank age (>8 yrs), and temperature recovery during peak Sunday hours.',
    redFlagCriteria: 'Leaking/corroded boiler, residential tanks rigged in parallel, or hot water dropping below 120°F during weekend peak.',
    severity: 'major',
    riskWeight: 9,
    defaultDeductionDollars: 16_000,
    negotiationScript:
      'A failing commercial boiler or undersized tankless bank costs $14k–$25k installed and immediately triggers customer defection.',
    remedySummary: 'Deduct commercial boiler/tank replacement cost directly from offer price.',
  },
  {
    id: 'mech_drain_trough',
    categoryId: 'building_mechanicals',
    code: 'B4',
    title: 'Drain-Trough Sizing & Lint Interceptor Condition',
    fieldCheckPrompt: 'Run 4+ large washers on simultaneous drain cycle and inspect rear trough depth, slope, and municipal lint trap.',
    redFlagCriteria: 'Trough overflows during simultaneous dumps, slow main sewer line, or missing city-mandated lint interceptor.',
    severity: 'major',
    riskWeight: 10,
    defaultDeductionDollars: 22_000,
    negotiationScript:
      'Undersized drain troughs flood the bulkhead during weekend surges and can trigger municipal grease/lint trap code enforcement.',
    remedySummary: 'Camera-scope main sewer line during inspection and credit trench/lint-trap upgrades.',
  },
  {
    id: 'mech_electrical_amperage',
    categoryId: 'building_mechanicals',
    code: 'B5',
    title: 'Electrical Service Amperage & Panel Capacity',
    fieldCheckPrompt: 'Confirm main panel amperage (typically 400A+ 3-phase for mid/large stores), open breaker slots, and clean labeling.',
    redFlagCriteria: 'Maxed-out 200A panel, double-tapped breakers, missing GFCI/code disconnects, or no headroom for retool/AC upgrades.',
    severity: 'major',
    riskWeight: 8,
    defaultDeductionDollars: 14_500,
    negotiationScript:
      'Insufficient electrical amperage blocks future high-spin machine upgrades and modern HVAC installation.',
    remedySummary: 'Obtain licensed electrician load study and deduct panel upgrade cost from purchase price.',
  },

  // C) Equipment Serial & Fleet Audit
  {
    id: 'equip_serial_age',
    categoryId: 'equipment_fleet',
    code: 'C1',
    title: 'Serial Number Age Discrepancy vs. Seller Claims',
    fieldCheckPrompt: 'Photograph serial plates on every washer/dryer bank (Speed Queen/Alliance, Dexter, Wascomat, Huebsch) and decode build year.',
    redFlagCriteria: 'Decoded serial numbers prove equipment is 3+ years older than advertised or past 12-year useful economic life.',
    severity: 'deal_breaker',
    riskWeight: 14,
    defaultDeductionDollars: 38_000,
    negotiationScript:
      'Equipment serial plates verify the fleet is materially older than listed, accelerating retool CapEx and reducing tangible asset floor value.',
    remedySummary: 'Re-price store using verified serial-plate age in the 5-Tier Equipment Asset-Floor calculator.',
  },
  {
    id: 'equip_bearings_seals',
    categoryId: 'equipment_fleet',
    code: 'C2',
    title: 'Bearings, Seals & Out-of-Order Machine Ratio',
    fieldCheckPrompt: 'Spin drums by hand for grinding bearings, inspect rear water valves/trunnions for rust streaks, and count out-of-order units.',
    redFlagCriteria: 'More than 10% of machines out of service, loud bearing rumble during extract spin, or active seal leaks.',
    severity: 'major',
    riskWeight: 10,
    defaultDeductionDollars: 24_000,
    negotiationScript:
      'Bearing and seal rebuilds run $800–$1,800 per washer in parts and labor; inoperable machines directly cap weekend gross revenue.',
    remedySummary: 'Require seller to repair all inoperable machines prior to close or credit $1,250–$2,000 per impaired unit.',
  },
  {
    id: 'equip_payment_ownership',
    categoryId: 'equipment_fleet',
    code: 'C3',
    title: 'Card / Coin System Ownership vs. Revenue-Share Contract',
    fieldCheckPrompt: 'Inspect card-reader/app vendor agreements, coin changer ownership, and UCC-1 lien filings.',
    redFlagCriteria: 'Payment hardware is leased, locked into a multi-year 4%–8% revenue-share contract, or carries unreleased equipment liens.',
    severity: 'major',
    riskWeight: 9,
    defaultDeductionDollars: 18_000,
    negotiationScript:
      'Leased or revenue-share card systems drain ongoing margin and carry costly early buyout penalties.',
    remedySummary: 'Require seller to deliver equipment free and clear of UCC liens and buy out any payment-system contract at closing.',
  },

  // D) Neighborhood & Silent Competition
  {
    id: 'comp_1mile_count',
    categoryId: 'neighborhood_competition',
    code: 'D1',
    title: '1-Mile Laundromat Density & Competitor Quality',
    fieldCheckPrompt: 'Mystery-shop every laundromat within 1.0–1.5 miles: log washer counts, vend prices, cleanliness, and parking.',
    redFlagCriteria: '3+ modernized competitors within 1 mile offering newer large-capacity machines or superior parking/hours.',
    severity: 'major',
    riskWeight: 9,
    defaultDeductionDollars: 20_000,
    negotiationScript:
      'Dense modernized competition inside the 1-mile trade ring limits vend-price elasticity and requires a lower earnings multiple.',
    remedySummary: 'Apply a 0.35x–0.50x multiple discount or require clear WDF/parking differentiation.',
  },
  {
    id: 'comp_apartment_vend',
    categoryId: 'neighborhood_competition',
    code: 'D2',
    title: 'Nearby Apartment Laundry Room Vend Pricing',
    fieldCheckPrompt: 'Check surrounding multifamily complexes for in-unit washer/dryer retrofits or subsidized $1.25–$1.75 common laundry rooms.',
    redFlagCriteria: 'Major surrounding apartment complexes recently added in-unit machines or sharply undercut street vend prices.',
    severity: 'moderate',
    riskWeight: 6,
    defaultDeductionDollars: 12_000,
    negotiationScript:
      'Low-cost apartment laundry rooms siphon smaller single-load washes, concentrating revenue strictly in 60–80 lb comforter loads.',
    remedySummary: 'Factor lower turns-per-day on 20 lb machines into underwriting and trim purchase multiple.',
  },
  {
    id: 'comp_building_permits',
    categoryId: 'neighborhood_competition',
    code: 'D3',
    title: 'City Building Permits for New Nearby Laundromats',
    fieldCheckPrompt: 'Search municipal building department portal for commercial plumbing/laundry permits within 1.5 miles over the last 12 months.',
    redFlagCriteria: 'Active permit or buildout underway for a new 3,500+ sq ft mega-laundromat in the same trade area.',
    severity: 'deal_breaker',
    riskWeight: 16,
    defaultDeductionDollars: 55_000,
    negotiationScript:
      'A new-build mega-store within 1.5 miles typically pulls 20%–35% of legacy store gross revenue in its first 12 months.',
    remedySummary: 'Verify permit scope immediately; walk away or deeply re-price if a direct new-build competitor is permitted.',
  },
  {
    id: 'comp_vacant_retail',
    categoryId: 'neighborhood_competition',
    code: 'D4',
    title: 'Available Nearby Commercial Retail Spaces',
    fieldCheckPrompt: 'Survey nearby strip centers for 2,500–5,000 sq ft end-cap vacancies with low NNN rent and ample parking.',
    redFlagCriteria: 'Multiple cheap, high-visibility vacant strip-center boxes nearby with no laundromat exclusivity protection.',
    severity: 'moderate',
    riskWeight: 5,
    defaultDeductionDollars: 8_000,
    negotiationScript:
      'Abundant low-rent vacant retail nearby lowers barriers for a well-capitalized distributor-backed new build.',
    remedySummary: 'Confirm exclusivity clause in your own plaza lease and stress-test DSCR at -10% revenue.',
  },

  // E) Water-Bill & P&L Reality Check
  {
    id: 'fin_tax_returns',
    categoryId: 'water_pnl_audit',
    code: 'E1',
    title: '3-Year Tax Returns & Bank Deposit Reconciliation',
    fieldCheckPrompt: 'Cross-check seller P&L against 3 years of signed federal tax returns (1120S/1065/Schedule C) and 12–24 months of bank statements.',
    redFlagCriteria: 'Seller refuses tax returns/bank deposits, or P&L claims >15% "unreported cash" not supported by utility usage.',
    severity: 'deal_breaker',
    riskWeight: 16,
    defaultDeductionDollars: 40_000,
    negotiationScript:
      'Banks and institutional buyers only pay full multiples for verifiable, tax-reported income. Unverifiable cash cannot be capitalized at 4.0x.',
    remedySummary: 'Value strictly on verified tax-return & utility-proven revenue, or require a 2-week supervised coin/card collection audit.',
  },
  {
    id: 'fin_water_variance',
    categoryId: 'water_pnl_audit',
    code: 'E2',
    title: 'Metered Water/Sewer vs. Claimed Gross Revenue Variance',
    fieldCheckPrompt: 'Pull 12 months of municipal water/sewer bills (CCF or kGal), divide by average gallons per wash (22–28 gal), and multiply by average vend price.',
    redFlagCriteria: 'Water-implied gross revenue is >15% lower than seller-claimed gross revenue (indicating overstated income).',
    severity: 'deal_breaker',
    riskWeight: 18,
    defaultDeductionDollars: 50_000,
    negotiationScript:
      'Water meters do not lie. Metered water volume implies materially fewer wash turns than the P&L claims — purchase price must anchor to proven turns.',
    remedySummary: 'Re-underwrite NOI using water-implied revenue and demand a corresponding purchase price reduction.',
  },
] as const;

export function createDefaultAuditState(): AuditStateMap {
  const map: AuditStateMap = {};
  for (const item of AUDIT_CHECKLIST_ITEMS) {
    map[item.id] = {
      status: 'unverified',
      customDeductionDollars: null,
      fieldNote: '',
    };
  }
  return map;
}

export function getEffectiveItemDeduction(
  item: AuditChecklistItemDefinition,
  state?: AuditItemState | null
): number {
  if (!state || state.status !== 'flagged') return 0;
  if (
    typeof state.customDeductionDollars === 'number' &&
    Number.isFinite(state.customDeductionDollars) &&
    state.customDeductionDollars >= 0
  ) {
    return Math.round(state.customDeductionDollars);
  }
  return item.defaultDeductionDollars;
}

export function calculateWaterRealityCheck(params: {
  monthlyWaterGallons: number;
  gallonsPerWashCycle?: number;
  averageVendPrice: number;
  dryerToWasherMultiplier?: number;
  claimedMonthlyGross: number;
}): WaterRealityCheckResult {
  const safeGallons = Math.max(0, Number.isFinite(params.monthlyWaterGallons) ? params.monthlyWaterGallons : 0);
  const safeGalPerCycle = Math.max(10, Math.min(60, params.gallonsPerWashCycle ?? 24));
  const safeVend = Math.max(1, Number.isFinite(params.averageVendPrice) ? params.averageVendPrice : 4.25);
  // Typical self-serve store generates ~1.35x washer gross once dryer & soap vending are added
  const safeDryerMultiplier = Math.max(1.0, Math.min(1.75, params.dryerToWasherMultiplier ?? 1.35));
  const safeClaimed = Math.max(0, Number.isFinite(params.claimedMonthlyGross) ? params.claimedMonthlyGross : 0);

  const estimatedMonthlyLoads = Math.round(safeGallons / safeGalPerCycle);
  const impliedMonthlyGross = Math.round(estimatedMonthlyLoads * safeVend * safeDryerMultiplier);

  const variancePercent =
    safeClaimed > 0
      ? Math.round(((safeClaimed - impliedMonthlyGross) / safeClaimed) * 1000) / 10
      : 0;

  return {
    claimedMonthlyGross: Math.round(safeClaimed),
    impliedMonthlyGross,
    variancePercent,
    exceedsWarningThreshold: safeClaimed > 0 && safeGallons > 0 && variancePercent > 15,
    estimatedMonthlyLoads,
  };
}

const SEVERITY_ORDER: Record<AuditSeverity, number> = {
  deal_breaker: 0,
  major: 1,
  moderate: 2,
};

export function evaluateDueDiligenceAudit(
  stateMap: AuditStateMap,
  askingPriceInput: number
): DueDiligenceSummary {
  const askingPrice = Math.max(0, Number.isFinite(askingPriceInput) ? Math.round(askingPriceInput) : 0);

  let verifiedCount = 0;
  let passedCount = 0;
  let flaggedCount = 0;
  let dealBreakerCount = 0;
  let majorCount = 0;
  let moderateCount = 0;
  let rawRiskPoints = 0;
  let recommendedCapexDeduction = 0;

  const talkingPoints: NegotiationTalkingPoint[] = [];

  const categoryMap = new Map<AuditCategoryId, CategoryAuditSummary>();
  for (const cat of AUDIT_CATEGORIES) {
    categoryMap.set(cat.id, {
      categoryId: cat.id,
      letter: cat.letter,
      title: cat.title,
      totalItems: 0,
      verifiedCount: 0,
      passedCount: 0,
      flaggedCount: 0,
      dealBreakerCount: 0,
      deductionDollars: 0,
      riskPoints: 0,
    });
  }

  for (const item of AUDIT_CHECKLIST_ITEMS) {
    const itemState = stateMap[item.id];
    const status: AuditItemStatus = itemState?.status ?? 'unverified';
    const catSummary = categoryMap.get(item.categoryId)!;
    const catDef = AUDIT_CATEGORIES.find((c) => c.id === item.categoryId)!;

    catSummary.totalItems += 1;

    if (status === 'pass') {
      verifiedCount += 1;
      passedCount += 1;
      catSummary.verifiedCount += 1;
      catSummary.passedCount += 1;
    } else if (status === 'flagged') {
      verifiedCount += 1;
      flaggedCount += 1;
      catSummary.verifiedCount += 1;
      catSummary.flaggedCount += 1;

      rawRiskPoints += item.riskWeight;
      catSummary.riskPoints += item.riskWeight;

      if (item.severity === 'deal_breaker') {
        dealBreakerCount += 1;
        catSummary.dealBreakerCount += 1;
      } else if (item.severity === 'major') {
        majorCount += 1;
      } else {
        moderateCount += 1;
      }

      const deduction = getEffectiveItemDeduction(item, itemState);
      recommendedCapexDeduction += deduction;
      catSummary.deductionDollars += deduction;

      talkingPoints.push({
        itemId: item.id,
        code: item.code,
        categoryLetter: catDef.letter,
        categoryTitle: catDef.title,
        title: item.title,
        severity: item.severity,
        deductionDollars: deduction,
        script: item.negotiationScript,
        redlineLanguage: getCheckpointRedlineLanguage(item, deduction),
        remedySummary: item.remedySummary,
        fieldNote: itemState?.fieldNote?.trim() || '',
      });
    }
  }

  // Clamp risk score to 0..100
  const riskScore = Math.min(100, Math.max(0, Math.round(rawRiskPoints)));
  const totalItems = AUDIT_CHECKLIST_ITEMS.length;
  const unverifiedCount = Math.max(0, totalItems - verifiedCount);
  const completionPercent = totalItems > 0 ? Math.round((verifiedCount / totalItems) * 100) : 0;

  // Adjusted offer price never drops below $0
  const adjustedOfferPrice = Math.max(0, askingPrice - recommendedCapexDeduction);
  const priceReductionPercent =
    askingPrice > 0
      ? Math.min(100, Math.round((recommendedCapexDeduction / askingPrice) * 1000) / 10)
      : 0;

  let verdict: DueDiligenceVerdict = 'PROCEED_TO_LOI';
  let verdictLabel = 'Clean Profile — Proceed to LOI';
  let verdictExplanation =
    'No critical structural, lease, or utility red flags detected. Complete remaining field checks before waiving contingencies.';

  if (riskScore >= 60 || dealBreakerCount >= 2) {
    verdict = 'WALK_AWAY';
    verdictLabel = 'High Risk — Walk Away or Deep Retrade';
    verdictExplanation =
      'Multiple deal-breakers or severe capital liabilities detected. Do not sign without binding lease cures, verified water-proven NOI, or a steep price haircut.';
  } else if (riskScore >= 32 || dealBreakerCount === 1) {
    verdict = 'RETRADE_HEAVILY';
    verdictLabel = 'Material Exposure — Retrade Before Signing';
    verdictExplanation =
      'At least one major underwriting or lease flaw requires a written seller credit, lease addendum, or direct offer price adjustment before closing.';
  } else if (flaggedCount > 0) {
    verdict = 'NEGOTIATE_CREDITS';
    verdictLabel = 'Manageable Issues — Negotiate Credits';
    verdictExplanation =
      'Identified defects are curable through standard CapEx credits or pre-closing repair escrows.';
  }

  talkingPoints.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.deductionDollars - a.deductionDollars;
  });

  const shouldTriggerWalkAwayBanner =
    verdict === 'WALK_AWAY' || verdict === 'RETRADE_HEAVILY' || dealBreakerCount >= 1;

  return {
    askingPrice,
    riskScore,
    verdict,
    verdictLabel,
    verdictExplanation,
    totalItems,
    verifiedCount,
    passedCount,
    flaggedCount,
    unverifiedCount,
    dealBreakerCount,
    majorCount,
    moderateCount,
    completionPercent,
    recommendedCapexDeduction,
    adjustedOfferPrice,
    priceReductionPercent,
    shouldTriggerWalkAwayBanner,
    categorySummaries: AUDIT_CATEGORIES.map((cat) => categoryMap.get(cat.id)!),
    talkingPoints,
  };
}

const CHECKPOINT_REDLINE_MAP: Record<string, string> = {
  lease_term_sub_10:
    'Condition Precedent: Closing is contingent upon Landlord executing a binding Lease Extension granting aggregate remaining base plus option term of at least ten (10) full years from Closing.',
  lease_personal_guarantee:
    'Guaranty Rider: Personal Guaranty shall cap at twelve (12) months rolling Base Rent, burn off completely after twenty-four (24) timely rent payments, and release Guarantor automatically upon any approved assignment.',
  lease_demolition_relocation:
    'Lease Addendum: All Landlord demolition, redevelopment termination, and substitute-premises relocation clauses are hereby deleted for the full term and all renewal options.',
  lease_nnn_caps:
    'CAM Cap Rider: Controllable CAM pass-throughs shall be capped at five percent (5.0%) per year non-cumulative, and structural roof, slab, and parking-lot capital replacements shall be strictly excluded.',
  lease_assignment_fees:
    'Assignment Rider: Landlord consent to future assignment shall not be unreasonably withheld, recapture rights are deleted, renewal options transfer to Assignee, and transfer fees are capped at $2,000.',
  mech_roof_venting:
    'APA Mechanical Credit: Seller shall deliver roof flashing watertight and dryer exhaust/makeup-air ducting code-compliant prior to Closing or provide a direct closing credit equal to licensed HVAC/venting bids.',
  mech_concrete_slab:
    'Structural Contingency: Buyer Closing is conditioned upon structural engineer slab verification; Seller shall credit Buyer 100% of verified concrete foundation saw-cut and anchor remediation costs.',
  mech_hot_water_boiler:
    'Boiler Replacement Credit: Purchase Price shall be reduced at Closing by the full turnkey quote for a commercial hot-water boiler/tankless bank meeting peak weekend BTU recovery.',
  mech_drain_trough:
    'Plumbing Escrow: Seller shall camera-scope main sanitary sewer lines and credit Buyer at Closing for municipal lint-interceptor installation and bulkhead drain-trough remediation.',
  mech_electrical_amperage:
    'Electrical Service Rider: Seller shall resolve all NEC panel violations prior to Closing and credit Buyer for licensed commercial 3-phase service panel upgrade costs.',
  equip_serial_age:
    'Equipment Warranty & Price Adjustment: Purchase Price is adjusted to reflect serial-plate verified manufacture dates; Seller warrants serial inventory matches Schedule A at Closing.',
  equip_bearings_seals:
    'Working-Order Delivery Covenant: Seller shall deliver 100% of washers and dryers fully operational with leak-free seals/bearings at Closing, or credit Buyer $1,500 per impaired unit.',
  equip_payment_ownership:
    'Free-and-Clear Title Covenant: Seller shall pay off all UCC-1 equipment liens and terminate/buy out any leased or revenue-share card/app payment contracts at Seller sole expense at Closing.',
  comp_1mile_count:
    'Valuation Multiple Adjustment: Purchase Price reflects 1-mile modernized competitor saturation; Seller shall execute a 5-year, 5-mile non-competition covenant at Closing.',
  comp_apartment_vend:
    'Trade-Area Pricing Adjustment: Offer reflects multifamily in-unit/common-room laundry competition impacting 20-lb turn velocity.',
  comp_building_permits:
    'Material Adverse Change Contingency: Buyer reserves the unilateral right to terminate and receive full earnest money refund if municipal permits confirm a competing laundromat buildout within 1.5 miles.',
  comp_vacant_retail:
    'Exclusivity Rider: Landlord shall grant Tenant an exclusive-use covenant prohibiting any competing coin laundry, drop-off laundry, or wash-dry-fold facility within the Shopping Center.',
  fin_tax_returns:
    'Financial Verification Contingency: Closing is conditioned upon IRS Form 4506-C transcript verification and a 14-day supervised coin/card collection audit confirming at least 95% of represented revenue.',
  fin_water_variance:
    'Water-Backed Valuation Clause: Purchase Price is anchored to municipal water-meter proven wash turns; any >15% shortfall between water-implied and stated gross triggers a pro-rata purchase price reduction.',
};

export function getCheckpointRedlineLanguage(
  item: AuditChecklistItemDefinition,
  deductionDollars: number
): string {
  const base =
    CHECKPOINT_REDLINE_MAP[item.id] ||
    `APA / Lease Contingency (${item.code}): ${item.remedySummary}`;
  return `${base} [Target Credit / Haircut: -$${Math.round(deductionDollars).toLocaleString('en-US')}]`;
}

export function buildDueDiligenceRedlinePack(
  summary: DueDiligenceSummary,
  propertyLabel: string,
  cleanbiGrade?: string | null,
  complianceNotice?: string
): string {
  const lines = [
    '========================================================================',
    'WASHBIZHUB — 19-POINT DUE DILIGENCE RETRADE & REDLINE NEGOTIATION PACK',
    '========================================================================',
    `Subject Property: ${propertyLabel || 'Subject Laundromat'}`,
    `CLEANBI Grade: ${cleanbiGrade || 'Not synced'}`,
    `Seller Asking Price: $${Math.round(summary.askingPrice).toLocaleString('en-US')}`,
    `Total Flagged CapEx & Lease Haircut: -$${Math.round(summary.recommendedCapexDeduction).toLocaleString('en-US')}`,
    `Adjusted Target Offer: $${Math.round(summary.adjustedOfferPrice).toLocaleString('en-US')} (-${summary.priceReductionPercent}%)`,
    `Underwriting Risk Index: ${summary.riskScore}/100 (${summary.verdictLabel})`,
    `Generated: ${new Date().toISOString().slice(0, 10)}`,
    '',
    'FLAGGED DEFECTS, EXACT DOLLAR HAIRCUTS & LOI/APA REDLINE CLAUSES:',
    '------------------------------------------------------------------------',
    ...(summary.talkingPoints.length > 0
      ? summary.talkingPoints.map(
          (tp, idx) =>
            `${idx + 1}. [${tp.code}] ${tp.title} (${tp.severity.toUpperCase()} · -$${Math.round(
              tp.deductionDollars
            ).toLocaleString('en-US')})` +
            `\n   Negotiation Script: "${tp.script}"` +
            `\n   Attorney-Ready Redline Clause: "${tp.redlineLanguage}"` +
            `${tp.fieldNote ? `\n   Field Evidence: ${tp.fieldNote}` : ''}\n`
        )
      : [
          'No defects flagged yet. Mark checkpoints in the 19-point ledger to generate custom dollar haircuts and redline clauses.',
        ]),
    ...(complianceNotice
      ? [
          '------------------------------------------------------------------------',
          complianceNotice,
          '------------------------------------------------------------------------',
        ]
      : []),
  ];

  return lines.join('\n');
}
