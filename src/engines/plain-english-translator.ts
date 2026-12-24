/**
 * Plain-English Translation & Actionable Recommendation Engine
 *
 * Translates every raw WashBizHub underwriting, operations, and diagnostics metric
 * (CLEANBI™, DSCR, UPG %, TPD, Rent-to-Revenue, Recast Net / Payback, CapEx deductions,
 * WDF break-even, PUD route economics, and fault-code downtime) into clear operator language:
 *   1. Why it matters
 *   2. What risk or upside it creates
 *   3. Exact dollar, negotiation, or operational move to make next
 *
 * Also builds downloadable Plain-English Executive Briefings & Negotiation Counter-Offer
 * Scripts carrying the Grand Stage Exits brokerage compliance notice.
 */

import { GRAND_STAGE_COMPLIANCE_NOTICE } from '../config/brand-constants';
import { pctOfBase } from './bov-valuation-engine';

export type MetricSignalTone = 'strong' | 'caution' | 'risk';

export interface PlainEnglishMetricCard {
  id: string;
  metricLabel: string;
  metricValue: string;
  statusLabel: string;
  tone: MetricSignalTone;
  whyItMatters: string;
  riskOrUpside: string;
  exactNextMove: string;
}

export interface PlainEnglishSummaryBlock {
  headline: string;
  verdictLabel: string;
  tone: MetricSignalTone;
  plainEnglishVerdict: string;
  exactNextMove: string;
  metrics: PlainEnglishMetricCard[];
  prioritizedActionPlan: string[];
  counterOfferScript: string;
  executiveBriefText: string;
}

function fmtUsd(val: number): string {
  const safe = Number.isFinite(val) ? Math.round(val) : 0;
  return `$${safe.toLocaleString('en-US')}`;
}

// ---------------------------------------------------------------------------
// 1. CLEANBI™ Location Translation
// ---------------------------------------------------------------------------

export interface CleanbiPlainEnglishInput {
  address: string;
  score: number;
  grade: string;
  renterDensityPercent: number;
  medianHouseholdIncome: number;
  /** null when no live competitor scan has run */
  competitorsWithin1_5Miles: number | null;
  avgRivalRating?: number | null;
  topComplaintTheme?: string | null;
  /** Optional verified/synced Recast SDE for this address when already modeled in Deal Analyzer */
  syncedAnnualSde?: number | null;
  /** Canonical multiple band from the shared valuation engine (prevents hardcoded band drift) */
  canonicalMultipleBandLabel?: string | null;
  /** Optional canonical point multiple (e.g., 3.10) when store financials are entered */
  impliedMultiple?: number | null;
  /** Canonical live source count + total checked from /api/bov/enrich */
  liveProvidersCount?: number | null;
  totalProvidersChecked?: number | null;
  dataTimestampIso?: string | null;
  sourceCoverageNote?: string | null;
  /** True when the briefing describes an EXAMPLE sample store rather than a live user address */
  isExample?: boolean;
}

export function translateCleanbiResult(input: CleanbiPlainEnglishInput): PlainEnglishSummaryBlock {
  const address = input.address.trim() || 'Subject Laundromat';
  const isExample = Boolean(input.isExample);
  const renterPct = Math.round(input.renterDensityPercent);
  const income = Math.round(input.medianHouseholdIncome);
  const rivalsKnown =
    typeof input.competitorsWithin1_5Miles === 'number' && Number.isFinite(input.competitorsWithin1_5Miles);
  const rivals = rivalsKnown ? Math.max(0, Math.round(input.competitorsWithin1_5Miles as number)) : 0;
  const avgRating =
    typeof input.avgRivalRating === 'number' && Number.isFinite(input.avgRivalRating) ? input.avgRivalRating : null;
  const complaint = input.topComplaintTheme?.trim() || null;
  const syncedSde =
    typeof input.syncedAnnualSde === 'number' && Number.isFinite(input.syncedAnnualSde) && input.syncedAnnualSde > 0
      ? Math.round(input.syncedAnnualSde)
      : null;
  // Only real, measured competitor facts make it into the sentence
  const rivalClause = !rivalsKnown
    ? 'Competitors have not been scanned for this address yet'
    : `${rivals} ${rivals === 1 ? 'rival' : 'rivals'} within 1.5 mi${avgRating !== null ? ` (${rivals === 1 ? 'averages' : 'average'} ${avgRating.toFixed(1)}★)` : ''}${complaint ? ` — most common complaint: ${complaint.toLowerCase()}` : ''}`;
  const rivalsPhrase = rivalsKnown
    ? `${rivals} ${rivals === 1 ? 'rival' : 'rivals'} within 1.5 mi`
    : 'unscanned local competition';

  const tone: MetricSignalTone =
    input.score >= 85 ? 'strong' : input.score >= 72 ? 'caution' : 'risk';

  const fallbackBand =
    tone === 'strong'
      ? '4.0x–4.8x Recast SDE'
      : tone === 'caution'
        ? '3.3x–4.0x Recast SDE'
        : '2.5x–3.3x Recast SDE';

  const sdeMultipleBand = input.canonicalMultipleBandLabel?.trim()
    ? `${input.canonicalMultipleBandLabel.trim()} Recast SDE`
    : fallbackBand;

  const liveSourcesPhrase =
    typeof input.liveProvidersCount === 'number' &&
    typeof input.totalProvidersChecked === 'number' &&
    input.totalProvidersChecked > 0
      ? `${input.liveProvidersCount} of ${input.totalProvidersChecked} sources live`
      : null;
  const timestampShort = input.dataTimestampIso
    ? input.dataTimestampIso.replace('T', ' ').slice(0, 16) + ' UTC'
    : null;
  const sourceAuditClause = liveSourcesPhrase
    ? ` (${liveSourcesPhrase}${timestampShort ? ` · ${timestampShort}` : ''})`
    : '';
  const coverageNoteClause = input.sourceCoverageNote?.trim()
    ? ` ${input.sourceCoverageNote.trim()}`
    : '';

  const syncedSdeClause = syncedSde
    ? ` Synced Deal Model Recast SDE: ${fmtUsd(syncedSde)}/yr (Seller's Discretionary Earnings).`
    : '';

  const verdictLabel =
    tone === 'strong'
      ? 'Strong Buy Territory'
      : tone === 'caution'
        ? 'Workable With Right Lease & Price'
        : 'High-Friction Market — Proceed Cautiously';

  const tpdEstimate =
    renterPct >= 62 && income <= 68_000
      ? '4.5+ TPD'
      : renterPct >= 50
        ? '3.5–4.4 TPD'
        : '2.5–3.4 TPD';

  const examplePrefix = isExample ? '[EXAMPLE STORE] ' : '';

  const gradeTag = `CLEANBI™ Grade ${input.grade} (${Math.round(input.score)}/100): `;

  const plainEnglishVerdict =
    tone === 'strong'
      ? `${examplePrefix}${gradeTag}Strong renter density (${renterPct}%) and ${fmtUsd(income)} median income support ${tpdEstimate}, a profile that typically commands ${sdeMultipleBand} (Seller's Discretionary Earnings — true annual owner cash flow). ${rivalClause}.${syncedSdeClause}${coverageNoteClause} Cashless card readers and a 200G high-extract retool are the fastest ways to lift annual SDE and take share.`
      : tone === 'caution'
        ? `${examplePrefix}${gradeTag}Solid neighborhood demand (${renterPct}% renters, ${fmtUsd(income)} median income) supports ${tpdEstimate} and a ${sdeMultipleBand} valuation range, but with ${rivalsPhrase} your lease terms and machine condition will make or break annual SDE.${syncedSdeClause}${coverageNoteClause}`
        : `${examplePrefix}${gradeTag}Tighter demand (${renterPct}% renters) against ${rivalsPhrase} limits easy walk-in volume and caps bankable pricing near ${sdeMultipleBand}.${syncedSdeClause}${coverageNoteClause} Do not pay top SDE multiples unless metered water bills prove steady turns and rent stays under 18% of gross.`;

  const exactNextMove =
    tone === 'strong'
      ? `Pull 12–24 months of municipal water bills to verify true Recast SDE, lock a 10+ year lease under 20% of gross, and budget a cashless + large-capacity washer upgrade to capture rival spillover.`
      : tone === 'caution'
        ? `Run the 19-point Due-Diligence Audit to verify Recast SDE and price every lease trap or aging machine into your offer before submitting an LOI.`
        : `Cross-check seller-claimed SDE against municipal water gallons first—if claimed gross is >15% above water-implied turns, cut your SDE multiple or walk away.`;

  const metrics: PlainEnglishMetricCard[] = [
    {
      id: 'cleanbi_score',
      metricLabel: 'CLEANBI™ Score & SDE Multiple Band',
      metricValue: `${input.grade} · ${Math.round(input.score)}/100`,
      statusLabel: `${verdictLabel} (${sdeMultipleBand})${liveSourcesPhrase ? ` · ${liveSourcesPhrase}` : ''}`,
      tone,
      whyItMatters:
        'Measures whether enough apartment renters live nearby without too many strong competitors—directly setting what multiple of Recast SDE (Seller\'s Discretionary Earnings, or true annual owner cash flow) buyers and SBA lenders will pay.',
      riskOrUpside:
        tone === 'strong'
          ? `Top-tier trade areas fill oversized washers quickly and hold higher resale multiples (${sdeMultipleBand}).${syncedSdeClause}`
          : `Average or crowded trade areas cap resale multiples near ${sdeMultipleBand} and punish overpriced purchases.${syncedSdeClause}`,
      exactNextMove:
        tone === 'strong'
          ? 'Verify Recast SDE via water-bill reconciliation and lease review—this address passes location screening.'
          : 'Verify Recast SDE with water bills and inspect competitor vend prices before committing earnest money.',
    },
    {
      id: 'renter_density',
      metricLabel: 'Renter Density',
      metricValue: `${renterPct}%`,
      statusLabel: renterPct >= 55 ? 'High Walk-In Demand' : renterPct >= 42 ? 'Moderate Base' : 'Homeowner Heavy',
      tone: renterPct >= 55 ? 'strong' : renterPct >= 42 ? 'caution' : 'risk',
      whyItMatters:
        'Renters without in-unit hookups drive 75%+ of self-serve washer turns every week.',
      riskOrUpside:
        renterPct >= 55
          ? `Supports ${tpdEstimate} on self-serve machines with minimal ad spend.`
          : 'Lower renter share slows self-serve walk-ins, so Wash-Dry-Fold and Pickup & Delivery become essential.',
      exactNextMove:
        renterPct >= 55
          ? 'Prioritize 40–80 lb family washers to maximize weekend peak revenue.'
          : 'Price in a WDF + Pickup & Delivery launch plan and insist on lower base rent (<18% of gross).',
    },
    {
      id: 'median_income',
      metricLabel: 'Median Household Income',
      metricValue: fmtUsd(income),
      statusLabel:
        income >= 42_000 && income <= 72_000
          ? 'Self-Serve Sweet Spot'
          : income > 72_000
            ? 'WDF & Delivery Upside'
            : 'Price-Sensitive Trade Area',
      tone: income >= 42_000 && income <= 78_000 ? 'strong' : 'caution',
      whyItMatters:
        '$42k–$72k households rely heavily on self-serve laundromats; higher-income tracts pay premiums for Wash-Dry-Fold and delivery.',
      riskOrUpside:
        income > 72_000
          ? 'Homeowners have in-unit machines, but busy households pay $1.85–$2.25/lb for convenient drop-off and delivery.'
          : 'Healthy core self-serve demand that absorbs $0.25–$0.50 vend increases when machines are clean and fast.',
      exactNextMove:
        income > 72_000
          ? 'Build your pro forma around attended Wash-Dry-Fold and Pickup & Delivery rather than pure coin-op.'
          : 'Audit current vend prices against nearby rivals; raise oversized 60–80 lb washers first.',
    },
    {
      id: 'competitor_density',
      metricLabel: '1.5-Mile Rivals',
      metricValue: !rivalsKnown
        ? 'Not scanned yet'
        : `${rivals} stores${avgRating !== null ? ` (${avgRating.toFixed(1)}★ avg)` : ''}`,
      statusLabel: !rivalsKnown
        ? 'Run Live Scan'
        : rivals <= 2
          ? 'Light Competition'
          : rivals <= 4
            ? 'Winnable Market'
            : 'Crowded Corridor',
      tone: !rivalsKnown ? 'caution' : rivals <= 2 ? 'strong' : rivals <= 4 ? 'caution' : 'risk',
      whyItMatters:
        'More nearby stores only hurt you if they are clean, card-enabled, and well-maintained—weak rivals are a takeover opportunity.',
      riskOrUpside:
        avgRating === null
          ? 'Check the nearest stores\' Google ratings and recent reviews before pricing your offer.'
          : avgRating <= 3.7
            ? `Rivals average ${avgRating.toFixed(1)}★; their maintenance and cleanliness failures leave easy share on the table.`
            : 'Well-reviewed rivals defend their regulars, so you need clear differentiation in machine size, speed, or WDF.',
      exactNextMove:
        'Mystery-shop the 2 closest stores on Saturday afternoon to verify vend prices, machine downtime, and parking friction.',
    },
  ];

  const prioritizedActionPlan = [
    `1. Verify True Recast SDE First: Pull 12–24 months of municipal water & sewer bills for ${address} and confirm implied wash turns match seller-claimed gross & SDE within 15%.`,
    `2. Lock SBA-Bankable Lease Terms: Require at least 10+ years of total lease + options, cap total rent + NNN at ≤20% of gross so rent inflation does not erode SDE, and eliminate demolition/relocation clauses.`,
    avgRating !== null
      ? `3. Exploit Rival Review Weaknesses: Nearby stores average ${avgRating.toFixed(1)}★${complaint ? ` (${complaint})` : ''}. Install tap-to-pay card readers, 5000K LED lighting, and zero-downtime servicing from Week 1 to grow turns and annual SDE.`
      : `3. Read Rival Reviews: Check the nearest stores' recent Google reviews for cleanliness and broken-machine complaints, then install tap-to-pay card readers, 5000K LED lighting, and zero-downtime servicing from Week 1 to lift annual SDE.`,
    `4. Upgrade High-Margin Capacity (SDE Lift): Replace worn top-loaders with 40–80 lb 200G high-extract washers to lift vend price by $0.50–$1.00 and cut dryer gas cost by ~12%—flowing ~85–88% directly into Recast SDE.`,
    `5. Build Recurring SDE & Exit Equity: Launch attended Wash-Dry-Fold above 115 lbs/shift and verify all deposits through card/POS statements so every +$10,000/yr in added Recast SDE adds +$42k–$48k in exit value (4.2x–4.8x SDE).`,
  ];

  const counterOfferScript =
    `${isExample ? '[EXAMPLE TEMPLATE] ' : ''}Based on our CLEANBI™ (${input.grade} · ${Math.round(input.score)}/100) market audit and local competitor review (${rivalsPhrase}) for ${address}, ` +
    `we are prepared to move forward subject to 24-month municipal water-bill reconciliation of Recast SDE, a minimum 10-year assignable lease with rent capped at ≤20% of verified gross, ` +
    `and a closing credit for deferred equipment modernization required to beat nearby competitors.`;

  const executiveBriefText = [
    `${isExample ? 'EXAMPLE — ' : ''}WASHBIZHUB PLAIN-ENGLISH LOCATION BRIEFING — ${address}`,
    `CLEANBI Grade: ${input.grade} (${Math.round(input.score)}/100) · ${verdictLabel} · Target Valuation Band: ${sdeMultipleBand}${sourceAuditClause}${syncedSde ? ` · Synced Recast SDE: ${fmtUsd(syncedSde)}/yr` : ''}`,
    `Renter Density: ${renterPct}% · Median Income: ${fmtUsd(income)} · 1.5-Mi Rivals: ${rivalsKnown ? `${rivals}${avgRating !== null ? ` (${avgRating.toFixed(1)}★ avg)` : ''}` : 'not scanned'}`,
    '',
    `PLAIN-ENGLISH VERDICT:`,
    plainEnglishVerdict,
    '',
    `PRIORITIZED 5-POINT ACTION PLAN:`,
    ...prioritizedActionPlan,
    '',
    `SUGGESTED OPENING / LOI POSITIONING LANGUAGE:`,
    `"${counterOfferScript}"`,
    '',
    GRAND_STAGE_COMPLIANCE_NOTICE,
  ].join('\n');

  return {
    headline: `${isExample ? 'EXAMPLE · ' : ''}CLEANBI™ ${input.grade} (${Math.round(input.score)}/100) — ${verdictLabel}`,
    verdictLabel,
    tone,
    plainEnglishVerdict,
    exactNextMove,
    metrics,
    prioritizedActionPlan,
    counterOfferScript,
    executiveBriefText,
  };
}

// ---------------------------------------------------------------------------
// 2. Deal Simulator (Lite & Pro) Translation
// ---------------------------------------------------------------------------

export interface DealMetricsPlainEnglishInput {
  propertyLabel: string;
  askingPrice: number;
  annualGrossRevenue: number;
  monthlyRent: number;
  annualSde: number;
  dscr: number;
  adjustedMultiple: number;
  year1NetCashFlow: number;
  maxSbaBankableOffer: number;
  utilityToRevenuePercent?: number;
  leaseRemainingYears?: number;
  capexDeduction?: number;
  realEstateIncluded?: boolean;
}

export function translateDealMetrics(input: DealMetricsPlainEnglishInput): PlainEnglishSummaryBlock {
  const ask = Math.max(0, Math.round(input.askingPrice));
  const gross = Math.max(0, Math.round(input.annualGrossRevenue));
  const realEstateIncluded = Boolean(input.realEstateIncluded);
  const effectiveMonthlyRent = realEstateIncluded ? 0 : Math.max(0, input.monthlyRent);
  const isZeroRent = realEstateIncluded || effectiveMonthlyRent <= 0;
  // All percent-of-gross readouts route through pctOfBase (0 on zero/invalid
  // base, capped at 999.9): raw division here printed "13800000.0% of gross"
  // for SDE $138,000 against $1 of claimed gross (Dec 24 external audit).
  const rentPct = isZeroRent ? 0 : Number(pctOfBase(effectiveMonthlyRent * 12, gross).toFixed(1));
  const rentPctFormatted = rentPct.toFixed(1);
  const upgPct =
    typeof input.utilityToRevenuePercent === 'number' && Number.isFinite(input.utilityToRevenuePercent)
      ? Number(Math.min(input.utilityToRevenuePercent, 999.9).toFixed(1))
      : 19.5;
  const sde = Math.max(0, Math.round(input.annualSde));
  const sdeMarginPct = Number(pctOfBase(sde, gross).toFixed(1));
  const dscr = Number(input.dscr.toFixed(2));
  const paybackYears = sde > 0 ? Number((ask / sde).toFixed(2)) : 99;
  const leaseYears = input.leaseRemainingYears ?? 10;
  const capex = Math.max(0, Math.round(input.capexDeduction ?? 0));
  const overpayGap = Math.max(0, ask - Math.round(input.maxSbaBankableOffer));

  const tone: MetricSignalTone =
    dscr >= 1.35 && rentPct <= 20 && input.year1NetCashFlow > 20_000
      ? 'strong'
      : dscr >= 1.25 && rentPct <= 25
        ? 'caution'
        : 'risk';

  const verdictLabel =
    tone === 'strong'
      ? 'Bankable & Cash-Flow Positive'
      : tone === 'caution'
        ? 'Borderline — Negotiate Price or Terms'
        : 'Fails SBA Floor — Retrade Required';

  const plainEnglishVerdict =
    tone === 'strong'
      ? isZeroRent
        ? `Backed by ${fmtUsd(sde)}/yr in Recast SDE (Seller's Discretionary Earnings — ${sdeMarginPct.toFixed(1)}% of gross), this store clears SBA debt coverage cleanly at ${dscr.toFixed(2)}x DSCR, leaves ${fmtUsd(input.year1NetCashFlow)}/yr in Year-1 pocket cash after loan payments, and ${realEstateIncluded ? 'includes owned real estate (0.0% rent-to-revenue) with zero landlord risk' : 'operates at 0.0% rent-to-revenue'}.`
        : `Backed by ${fmtUsd(sde)}/yr in Recast SDE (Seller's Discretionary Earnings — ${sdeMarginPct.toFixed(1)}% of gross), this store clears SBA 7(a) debt coverage cleanly at ${dscr.toFixed(2)}x DSCR, leaves ${fmtUsd(input.year1NetCashFlow)}/yr in Year-1 pocket cash after loan payments, and keeps rent at a healthy ${rentPctFormatted}% of gross.`
      : tone === 'caution'
        ? `With ${fmtUsd(sde)}/yr in Recast SDE (Seller's Discretionary Earnings — ${sdeMarginPct.toFixed(1)}% margin), this deal barely clears the 1.25x SBA bank floor (${dscr.toFixed(2)}x DSCR). One summer dip or boiler failure could erase your cash cushion unless you negotiate ${fmtUsd(Math.max(15_000, overpayGap))} off the ask or extend financing terms.`
        : `At ${fmtUsd(ask)}, ${fmtUsd(sde)}/yr in Recast SDE (Seller's Discretionary Earnings) cannot safely cover an SBA loan (${dscr.toFixed(2)}x DSCR vs. 1.25x minimum). To make a bank approve this deal, the price needs to come down toward ${fmtUsd(input.maxSbaBankableOffer)}.`;

  const exactNextMove =
    overpayGap > 5_000
      ? `Anchor your counter-offer at ${fmtUsd(Math.max(0, Math.round(input.maxSbaBankableOffer) - capex))} (cutting ${fmtUsd(overpayGap + capex)} from asking) and show the seller the SBA 1.25x debt-service math on ${fmtUsd(sde)}/yr Recast SDE.`
      : !isZeroRent && rentPct > 22
        ? `Ask the landlord for rent relief or a 3-month free-rent ramp before signing so occupancy stays under 20% of gross and protects your ${fmtUsd(sde)}/yr Recast SDE.`
        : realEstateIncluded
          ? `Verify 24 months of water bills, tax returns (${fmtUsd(sde)}/yr Recast SDE), and order an MAI commercial appraisal + Phase I environmental review to lock 25-year SBA 7(a)/504 financing at ${dscr.toFixed(2)}x DSCR.`
          : `Verify 24 months of water bills and tax returns in /due-diligence to confirm ${fmtUsd(sde)}/yr Recast SDE, then lock SBA pre-qualification while your ${dscr.toFixed(2)}x DSCR is strong.`;

  const metrics: PlainEnglishMetricCard[] = [
    {
      id: 'dscr',
      metricLabel: 'SBA DSCR (Debt Coverage)',
      metricValue: `${dscr.toFixed(2)}x`,
      statusLabel: dscr >= 1.35 ? 'Lender Ready' : dscr >= 1.25 ? 'Tight Pass' : 'Below 1.25x Floor',
      tone: dscr >= 1.35 ? 'strong' : dscr >= 1.25 ? 'caution' : 'risk',
      whyItMatters:
        'SBA lenders require at least $1.25 in annual store profit for every $1.00 of annual loan payments before approving financing.',
      riskOrUpside:
        dscr >= 1.25
          ? `Generates ${fmtUsd(input.year1NetCashFlow)}/yr in net cash flow left over after paying the bank every month.`
          : `Short of the 1.25x bank hurdle—lenders will decline or demand a larger down payment unless price drops by ${fmtUsd(overpayGap)}.`,
      exactNextMove:
        dscr >= 1.25
          ? realEstateIncluded
            ? 'Lock 25-year SBA 7(a)/504 real estate pre-qualification and keep 3 months of debt service in working capital reserve.'
            : 'Lock SBA 7(a) pre-qualification and keep 3 months of debt service in working capital reserve.'
          : `Counter at ${fmtUsd(input.maxSbaBankableOffer)} or request a 15–20% seller-carry standby note to restore 1.25x+ coverage.`,
    },
    {
      id: 'rent_to_rev',
      metricLabel: 'Rent-to-Revenue Ratio',
      metricValue: `${rentPctFormatted}%`,
      statusLabel: realEstateIncluded
        ? 'Owned RE (0.0% Rent)'
        : isZeroRent
          ? 'Zero Rent (0.0%)'
          : rentPct <= 20
            ? 'Healthy (≤20%)'
            : rentPct <= 25
              ? 'Tight (20–25%)'
              : 'Rent Trap (>25%)',
      tone: isZeroRent || rentPct <= 20 ? 'strong' : rentPct <= 25 ? 'caution' : 'risk',
      whyItMatters: realEstateIncluded
        ? 'Owning the building eliminates third-party rent escalations, NNN surprises, and lease-expiration cliffs—while unlocking 25-year SBA 7(a)/504 amortization.'
        : 'Rent is your largest fixed bill. When rent eats more than 25% of gross sales, slow summer months wipe out owner profit.',
      riskOrUpside: isZeroRent
        ? '0.0% rent-to-revenue insulates monthly cash flow from landlord risk and builds permanent commercial real estate equity alongside operating profits.'
        : rentPct <= 20
          ? 'Healthy rent leaves room to absorb utility inflation and fund equipment upgrades.'
          : `Rent exceeds the 20% sweet spot—you are paying ~${fmtUsd(Math.max(0, (effectiveMonthlyRent - (gross / 12) * 0.2) * 12))}/yr above ideal occupancy.`,
      exactNextMove: realEstateIncluded
        ? 'Confirm property tax assessment, roof/parking lot condition, and MAI appraisal value to lock 25-year SBA 7(a)/504 real estate amortization.'
        : isZeroRent
          ? 'Verify property ownership terms in the purchase agreement and confirm property tax & insurance budgets.'
          : rentPct <= 20
            ? 'Lock in a 10+ year lease + renewal options with annual escalations capped at ≤3%.'
            : 'Negotiate a lower purchase multiple (subtract ~0.5x SDE) or require landlord rent-cap/free-rent concessions before closing.',
    },
    {
      id: 'upg',
      metricLabel: 'Utilities % of Gross (UPG)',
      metricValue: `${upgPct}%`,
      statusLabel: upgPct <= 22 ? 'Efficient Fleet' : upgPct <= 30 ? 'Watch Water/Gas' : 'Leak / Old Fleet (>30%)',
      tone: upgPct <= 22 ? 'strong' : upgPct <= 30 ? 'caution' : 'risk',
      whyItMatters:
        'Utilities (water, sewer, gas, electric) should sit between 15% and 22% of gross sales. Above 30% signals leaking valves, worn washers, or unrecorded cash.',
      riskOrUpside:
        upgPct <= 22
          ? 'Tight utility efficiency boosts net profit directly and proves machines extract water properly.'
          : 'Excess utility burn quietly drains $6,000–$18,000/yr from your bottom line (and ~$45k in resale value).',
      exactNextMove:
        upgPct <= 22
          ? 'Audit 12-month municipal water bills to confirm billed gallons match reported wash turns.'
          : 'Inspect drain valves, hot-water heater efficiency, and dryer lint ducts—deduct retool CapEx from your offer.',
    },
    {
      id: 'recast_payback',
      metricLabel: 'Recast SDE & Payback Test',
      metricValue: `${fmtUsd(sde)}/yr (${paybackYears.toFixed(1)}x SDE)`,
      statusLabel: realEstateIncluded
        ? paybackYears <= 7.0
          ? 'Strong RE-Backed SDE Payback'
          : 'Extended All-In SDE Payback'
        : paybackYears <= Math.max(4.5, leaseYears * 0.5)
          ? 'Safe Lease Payback'
          : 'Tight vs. Lease Term',
      tone: realEstateIncluded
        ? paybackYears <= 5.5
          ? 'strong'
          : paybackYears <= 7.5
            ? 'caution'
            : 'risk'
        : paybackYears <= 4.2 && paybackYears < leaseYears
          ? 'strong'
          : paybackYears < leaseYears
            ? 'caution'
            : 'risk',
      whyItMatters: realEstateIncluded
        ? 'Recast SDE (Seller\'s Discretionary Earnings) is the true annual profit one owner takes home before loan payments. Dividing purchase price by Recast SDE shows all-in payback—with fee-simple real estate, there is no lease-expiration cliff.'
        : 'Recast SDE (Seller\'s Discretionary Earnings) is the true annual profit one owner takes home before loan payments (net profit + owner pay + verified add-backs). Dividing asking price by Recast SDE shows your payback years vs. your lease.',
      riskOrUpside: realEstateIncluded
        ? `${fmtUsd(sde)}/yr Recast SDE (${sdeMarginPct.toFixed(1)}% of gross) implies ${paybackYears.toFixed(1)}x payback (${input.adjustedMultiple.toFixed(2)}x benchmark) backed by permanent real estate ownership (0.0% rent drag).`
        : paybackYears < leaseYears
          ? `${fmtUsd(sde)}/yr Recast SDE (${sdeMarginPct.toFixed(1)}% of gross) implies ${paybackYears.toFixed(1)}x payback (${input.adjustedMultiple.toFixed(2)}x benchmark) inside a ${leaseYears}-yr lease horizon.`
          : `${fmtUsd(sde)}/yr Recast SDE (${sdeMarginPct.toFixed(1)}% margin) stretches payback to ${paybackYears.toFixed(1)} yrs—dangerously close to your ${leaseYears}-yr lease expiration.`,
      exactNextMove:
        capex > 0
          ? `Deduct your ${fmtUsd(capex)} due-diligence CapEx from the purchase price so true all-in SDE payback stays disciplined.`
          : realEstateIncluded
            ? 'Pair 25-year SBA 7(a)/504 real estate amortization with an independent commercial appraisal to maximize Year-1 cash-on-cash yield on Recast SDE.'
            : 'Never sign a lease shorter than 2x your SDE payback period; require 10+ years with options for SBA financing.',
    },
  ];

  const counterPrice = Math.max(0, Math.round(input.maxSbaBankableOffer) - capex);
  const counterMultiple = sde > 0 ? `${(counterPrice / sde).toFixed(2)}x` : `${input.adjustedMultiple.toFixed(2)}x`;
  const prioritizedActionPlan = [
    `1. Set Your Offer Anchor on Verified SDE: Cap your offer near ${fmtUsd(counterPrice)} (${counterMultiple} on ${fmtUsd(sde)}/yr Recast SDE) so DSCR stays ≥1.25x and every flagged CapEx/retool dollar is priced in.`,
    `2. Audit the Water Meter: Reconcile 12–24 months of municipal water bills against ${fmtUsd(gross)}/yr claimed gross to confirm ${fmtUsd(sde)}/yr Recast SDE before removing inspection contingencies.`,
    realEstateIncluded
      ? `3. Verify Real Estate Title & Appraisal: Confirm 0.0% rent-to-revenue ownership, order an MAI commercial appraisal + Phase I environmental report, and lock 25-year SBA 7(a)/504 amortization.`
      : `3. Protect the Lease First: Verify ≥10 years remaining (with options), rent ≤20% of gross, and no demolition or personal-guarantee traps that threaten Recast SDE.`,
    `4. Lock SBA ${realEstateIncluded ? '7(a)/504' : '7(a)'} Financing Structure: Plan for ≥10% equity injection (SBA SOP 50 10 8.1) plus 3 months of working capital reserve.`,
    `5. Execute Day-1 SDE Lifts: Raise 40–80 lb vend prices by $0.25–$0.50 and add cashless readers to add ~+$6,500–$11,000/yr in pure Recast SDE (+$25k–$45k in exit equity at ~4.0x SDE).`,
  ];

  const counterOfferScript = realEstateIncluded
    ? `We like the location of ${input.propertyLabel || 'this store'}, and including the real estate (0.0% rent-to-revenue) supports 25-year SBA 7(a)/504 amortization. At ${fmtUsd(ask)} on ${fmtUsd(sde)}/yr Recast SDE, the deal models at ${dscr.toFixed(2)}x DSCR` +
      `${capex > 0 ? ` with ${fmtUsd(capex)} in verified CapEx adjustments` : ''}. ` +
      `To meet SBA 1.25x underwriting requirements and close cleanly, we can offer ${fmtUsd(counterPrice)} ` +
      `contingent on 24-month water-bill/tax verification, commercial appraisal, and Phase I environmental clearance.`
    : `We like the location of ${input.propertyLabel || 'this store'}, but at ${fmtUsd(ask)} on ${fmtUsd(sde)}/yr Recast SDE the deal models at ${dscr.toFixed(2)}x DSCR with ${rentPctFormatted}% rent-to-revenue` +
      `${capex > 0 ? ` and ${fmtUsd(capex)} in verified CapEx/lease adjustments` : ''}. ` +
      `To meet SBA 7(a) 1.25x underwriting requirements and close cleanly, we can offer ${fmtUsd(counterPrice)} ` +
      `contingent on 24-month water-bill/tax verification and a 10+ year assignable lease.`;

  const executiveBriefText = [
    `WASHBIZHUB PLAIN-ENGLISH DEAL BRIEFING — ${input.propertyLabel || 'Subject Laundromat'}`,
    `Verdict: ${verdictLabel} · Recast SDE ${fmtUsd(sde)}/yr (${sdeMarginPct.toFixed(1)}% margin) · DSCR ${dscr.toFixed(2)}x · Multiple ${input.adjustedMultiple.toFixed(2)}x SDE · Rent ${rentPctFormatted}%${realEstateIncluded ? ' (Owned RE)' : ''}`,
    `Asking: ${fmtUsd(ask)} · Max 1.25x SBA Price: ${fmtUsd(input.maxSbaBankableOffer)} · Year-1 Net Cash Flow: ${fmtUsd(input.year1NetCashFlow)}`,
    '',
    `PLAIN-ENGLISH VERDICT:`,
    plainEnglishVerdict,
    '',
    `PRIORITIZED 5-POINT ACTION PLAN:`,
    ...prioritizedActionPlan,
    '',
    `NEGOTIATION COUNTER-OFFER SCRIPT:`,
    `"${counterOfferScript}"`,
    '',
    GRAND_STAGE_COMPLIANCE_NOTICE,
  ].join('\n');

  return {
    headline: `Deal Verdict: ${verdictLabel}`,
    verdictLabel,
    tone,
    plainEnglishVerdict,
    exactNextMove,
    metrics,
    prioritizedActionPlan,
    counterOfferScript,
    executiveBriefText,
  };
}

// ---------------------------------------------------------------------------
// 3. Due-Diligence Field Audit Translation
// ---------------------------------------------------------------------------

export interface DueDiligencePlainEnglishInput {
  propertyLabel: string;
  askingPrice: number;
  adjustedOfferPrice: number;
  recommendedCapexDeduction: number;
  riskScore: number;
  flaggedCount: number;
  dealBreakerCount: number;
  waterVariancePercent: number;
  waterExceedsWarning: boolean;
}

export function translateDueDiligenceSummary(
  input: DueDiligencePlainEnglishInput
): PlainEnglishSummaryBlock {
  const tone: MetricSignalTone =
    input.dealBreakerCount > 0 || input.riskScore >= 55
      ? 'risk'
      : input.flaggedCount > 0 || input.riskScore >= 25
        ? 'caution'
        : 'strong';

  const verdictLabel =
    tone === 'risk'
      ? 'Retrade Heavily or Walk Away'
      : tone === 'caution'
        ? 'Negotiate Dollar-for-Dollar Credits'
        : 'Clean Field Inspection So Far';

  const plainEnglishVerdict =
    tone === 'risk'
      ? `You flagged ${input.flaggedCount} ${input.flaggedCount === 1 ? 'issue' : 'issues'} (${input.dealBreakerCount} deal-breaker${input.dealBreakerCount === 1 ? '' : 's'}) totaling ${fmtUsd(input.recommendedCapexDeduction)} in hidden risk. Paying the ${fmtUsd(input.askingPrice)} asking price would transfer seller liabilities straight onto your balance sheet.`
      : tone === 'caution'
        ? `Your field audit uncovered ${fmtUsd(input.recommendedCapexDeduction)} in real repair or lease-risk deductions. Do not absorb those costs silently—adjust your offer to ${fmtUsd(input.adjustedOfferPrice)} and attach contractor quotes.`
        : `No major field traps flagged yet. Finish verifying the 5 categories—especially lease assignment language and 12-month municipal water gallons—before releasing earnest money.`;

  const exactNextMove =
    tone === 'risk'
      ? `Present the ${fmtUsd(input.recommendedCapexDeduction)} itemized deduction to drop price to ${fmtUsd(input.adjustedOfferPrice)}—if the seller refuses, walk away and match with a vetted off-market store.`
      : `Push your ${fmtUsd(input.adjustedOfferPrice)} adjusted offer directly into Deal Simulator Pro to confirm SBA 1.25x DSCR after CapEx credits.`;

  const metrics: PlainEnglishMetricCard[] = [
    {
      id: 'dd_risk',
      metricLabel: 'Field Risk Score',
      metricValue: `${Math.round(input.riskScore)} / 100`,
      statusLabel: verdictLabel,
      tone,
      whyItMatters:
        'Weights deal-breaking lease traps, mechanical failures, and unverified revenue into one red-flag meter.',
      riskOrUpside:
        tone === 'risk'
          ? 'Scores above 55 or any deal-breaker mean lenders or future buyers will penalize this store sharply.'
          : 'Managing risk below 35 keeps your closing smooth and protects resale liquidity.',
      exactNextMove:
        tone === 'risk'
          ? 'Require written landlord/seller cure on every deal-breaker before removing contingencies.'
          : 'Complete all 19 field checks on-site with photos and serial-plate dates.',
    },
    {
      id: 'dd_capex',
      metricLabel: 'CapEx & Risk Deductions',
      metricValue: `-${fmtUsd(input.recommendedCapexDeduction)}`,
      statusLabel: `Target Offer ${fmtUsd(input.adjustedOfferPrice)}`,
      tone: input.recommendedCapexDeduction > 50_000 ? 'risk' : input.recommendedCapexDeduction > 0 ? 'caution' : 'strong',
      whyItMatters:
        'Every dollar of hidden boiler, roof, drain, or aged-machine replacement comes straight out of your Year-1 cash pocket if not credited at closing.',
      riskOrUpside:
        input.recommendedCapexDeduction > 0
          ? `Documenting ${fmtUsd(input.recommendedCapexDeduction)} in itemized credits reduces your required purchase price by ${Math.round(pctOfBase(input.recommendedCapexDeduction, input.askingPrice))}%.`
          : 'Zero deductions logged yet—flag any aged machinery (>12 yrs) or short lease to auto-price credits.',
      exactNextMove:
        `Send ${fmtUsd(input.adjustedOfferPrice)} to Deal Simulator Pro and attach two vendor repair bids to your LOI retrade.`,
    },
    {
      id: 'dd_water',
      metricLabel: 'Water-Bill Variance',
      metricValue: `${input.waterVariancePercent > 0 ? '+' : ''}${input.waterVariancePercent.toFixed(0)}%`,
      statusLabel: input.waterExceedsWarning ? 'Revenue Overstated Alert' : 'Within Tolerance',
      tone: input.waterExceedsWarning ? 'risk' : 'strong',
      whyItMatters:
        'Meters cannot lie—every washer cycle consumes predictable water gallons. If claimed gross exceeds water-implied turns by >15%, stated income is inflated.',
      riskOrUpside:
        input.waterExceedsWarning
          ? 'Overpaying on overstated cash revenue is the #1 reason first-time laundromat buyers lose their down payment.'
          : 'Metered gallons support claimed washer volume, giving lenders confidence in the P&L.',
      exactNextMove:
        input.waterExceedsWarning
          ? 'Re-price the store strictly off water-implied gross and request 24 months of IRS Form 4506-C tax transcripts.'
          : 'Click "Apply Result to E2" to lock water verification into your deal packet.',
    },
  ];

  const counterOfferScript =
    `Following our on-site lease, mechanical, and water-meter due diligence on ${input.propertyLabel || 'this laundromat'}, ` +
    `we documented ${input.flaggedCount} material items totaling ${fmtUsd(input.recommendedCapexDeduction)} in CapEx and risk adjustments. ` +
    `We remain ready to close on schedule at an adjusted purchase price of ${fmtUsd(input.adjustedOfferPrice)} (or equivalent closing credit).`;

  const prioritizedActionPlan = [
    `1. Anchor Retrade Math: Submit the ${fmtUsd(input.recommendedCapexDeduction)} itemized schedule to adjust purchase price from ${fmtUsd(input.askingPrice)} to ${fmtUsd(input.adjustedOfferPrice)}.`,
    `2. Verify Water & Tax Transcripts: Cross-check 24-month municipal water bills with Schedule C / 1120-S returns.`,
    `3. Resolve Deal-Breakers in Writing: Never close on verbal landlord promises—get lease term, option caps, and assignment consent signed.`,
    `4. Stress-Test Adjusted DSCR: Push ${fmtUsd(input.adjustedOfferPrice)} into Deal Simulator Pro to confirm ≥1.25x SBA coverage.`,
    `5. Keep Your Walk-Away Option Live: If seller refuses documented credits, pivot to vetted off-market stores rather than forcing a broken deal.`,
  ];

  const executiveBriefText = [
    `WASHBIZHUB FIELD DUE-DILIGENCE SUMMARY — ${input.propertyLabel || 'Subject Laundromat'}`,
    `Risk Score: ${Math.round(input.riskScore)}/100 · Verdict: ${verdictLabel}`,
    `Asking: ${fmtUsd(input.askingPrice)} · Deductions: -${fmtUsd(input.recommendedCapexDeduction)} · Adjusted Offer: ${fmtUsd(input.adjustedOfferPrice)}`,
    '',
    plainEnglishVerdict,
    '',
    `COUNTER-OFFER SCRIPT:`,
    `"${counterOfferScript}"`,
    '',
    GRAND_STAGE_COMPLIANCE_NOTICE,
  ].join('\n');

  return {
    headline: `Audit Translation: ${verdictLabel}`,
    verdictLabel,
    tone,
    plainEnglishVerdict,
    exactNextMove,
    metrics,
    prioritizedActionPlan,
    counterOfferScript,
    executiveBriefText,
  };
}

// ---------------------------------------------------------------------------
// 4. Store Command Center Operations Translation (Door 2)
// ---------------------------------------------------------------------------

export interface StoreCommandMetricTranslationInput {
  module: 'utility' | 'tpd' | 'sensitivity' | 'pud';
  upgPercent?: number;
  costPerLoadUsd?: number;
  waterLeakAlert?: boolean;
  tpd?: number;
  revPerSqFt?: number;
  claUpsideUsd?: number;
  wdfLbsPerShift?: number;
  wdfBreakevenLbs?: number;
  summerReserveUsd?: number;
  valuationLiftUsd?: number;
  pudMonthlyNetUsd?: number;
  pudProfitPerStopUsd?: number;
  pudBreakEvenStops?: number;
  pudCurrentStopsPerDay?: number;
}

export function translateStoreCommandModule(
  input: StoreCommandMetricTranslationInput
): PlainEnglishMetricCard {
  if (input.module === 'utility') {
    const upg = input.upgPercent ?? 19;
    const cpl = input.costPerLoadUsd ?? 1.1;
    const leak = Boolean(input.waterLeakAlert) || upg > 30;
    const tone: MetricSignalTone = leak ? 'risk' : upg > 23 ? 'caution' : 'strong';
    return {
      id: 'store_utility',
      metricLabel: 'Utility Ratio (UPG %) & Cost/Load',
      metricValue: `${upg.toFixed(1)}% UPG · $${cpl.toFixed(2)}/load`,
      statusLabel: leak ? 'Leak / UPG Cap Alert' : upg > 23 ? 'Margin Drag' : 'Healthy Efficiency',
      tone,
      whyItMatters:
        'Utilities should stay between 15% and 22% of gross sales. Above 30% caps your store value at Grade C and signals either leaking dump valves, inefficient boilers, or unrecorded revenue.',
      riskOrUpside:
        leak
          ? 'Every 5% of wasted utility burn drains ~$1,200/mo in cash flow—worth ~$55,000 in lost resale value at 4x SDE.'
          : 'Keeping utilities tightly controlled turns every vend increase straight into net owner cash.',
      exactNextMove:
        leak
          ? 'Check toilet/washer drain valves for overnight water flow, clean dryer exhaust ducts, and compare metered gallons to POS turns immediately.'
          : 'Upload next month’s utility bill here to catch silent valve leaks before they erode quarterly profit.',
    };
  }

  if (input.module === 'tpd') {
    const tpd = input.tpd ?? 3.8;
    const revSf = input.revPerSqFt ?? 125;
    const upside = input.claUpsideUsd ?? 0;
    const tone: MetricSignalTone = revSf >= 160 && tpd >= 4.2 ? 'strong' : revSf >= 100 ? 'caution' : 'risk';
    return {
      id: 'store_tpd',
      metricLabel: 'Turns Per Day & CLA $160/Sq Ft',
      metricValue: `${tpd.toFixed(2)} TPD · $${revSf.toFixed(0)}/sq ft`,
      statusLabel: revSf >= 160 ? 'Top-Quartile Store' : 'Upside Available',
      tone,
      whyItMatters:
        'Turns Per Day (TPD) measures how often each washer runs daily. Top-quartile CLA laundromats generate $160+/sq ft per year by hitting 4.5+ TPD or pairing self-serve with Wash-Dry-Fold.',
      riskOrUpside:
        upside > 0
          ? `Closing the gap to $160/sq ft unlocks ${fmtUsd(upside)}/yr in extra top-line revenue (worth ~$120k+ in exit value at 30% net margin).`
          : 'You are beating the CLA $160/sq ft top-quartile bar—your store commands premium buyer multiples.',
      exactNextMove:
        upside > 0
          ? 'Raise 40–80 lb washer vend by $0.25–$0.50, audit competitor Google reviews in the Competitor Intel tab, and push Wash-Dry-Fold.'
          : 'Protect high turns by eliminating out-of-order downtime and optimizing summer cash reserves in the What-If tab.',
    };
  }

  if (input.module === 'sensitivity') {
    const lbs = input.wdfLbsPerShift ?? 120;
    const be = input.wdfBreakevenLbs ?? 115;
    const reserve = input.summerReserveUsd ?? 8_500;
    const lift = input.valuationLiftUsd ?? 0;
    const clears = lbs >= be;
    const tone: MetricSignalTone = clears && lift >= 0 ? 'strong' : clears ? 'caution' : 'risk';
    return {
      id: 'store_sensitivity',
      metricLabel: 'WDF Break-Even & Exit Equity Lift',
      metricValue: `${lbs} lbs/shift (BE ${be}) · ${lift >= 0 ? '+' : ''}${fmtUsd(lift)} equity`,
      statusLabel: clears ? 'Shift Profitable' : 'Labor Losing Money',
      tone,
      whyItMatters:
        'Attendant shifts lose money until Wash-Dry-Fold volume crosses ~115 lbs per 8-hour shift—and summer months typically drop 15–20%.',
      riskOrUpside:
        clears
          ? `WDF clears labor break-even and your scenario moves exit value by ${lift >= 0 ? '+' : ''}${fmtUsd(lift)} at 4.0x SDE.`
          : `At ${lbs} lbs/shift, attendant payroll is subsidizing self-serve instead of generating net profit.`,
      exactNextMove:
        clears
          ? `Hold ${fmtUsd(reserve)} in a dedicated summer reserve account and test a +$0.25 vend bump on large washers.`
          : `Raise WDF retail rate by $0.15/lb or trim low-volume weekday attendant hours until volume passes ${be} lbs/shift.`,
    };
  }

  // PUD Route
  const monthlyNet = input.pudMonthlyNetUsd ?? 0;
  const perStop = input.pudProfitPerStopUsd ?? 0;
  const beStops = input.pudBreakEvenStops ?? 6;
  const currentStops = input.pudCurrentStopsPerDay ?? 8;
  const tone: MetricSignalTone = monthlyNet >= 2_000 && perStop >= 8 ? 'strong' : monthlyNet > 0 ? 'caution' : 'risk';
  return {
    id: 'store_pud',
    metricLabel: 'Pickup & Delivery Unit Economics',
    metricValue: `${fmtUsd(monthlyNet)}/mo net · $${perStop.toFixed(2)}/stop`,
    statusLabel: tone === 'strong' ? 'Scalable Route' : tone === 'caution' ? 'Thin Margin' : 'Route Losing Money',
    tone,
    whyItMatters:
      'Delivery routes look busy on gross sales while quietly burning cash on driver wages and windshield time if stops are spread too thin.',
    riskOrUpside:
      monthlyNet > 0
        ? `At ${currentStops.toFixed(1)} stops/day (above your ${beStops.toFixed(1)} break-even), the route adds ${fmtUsd(monthlyNet * 12)}/yr in recurring profit.`
        : `Current stop density (${currentStops.toFixed(1)}/day) sits below the ${beStops.toFixed(1)} stops/day needed to pay for driver + van burn.`,
    exactNextMove:
      tone === 'strong'
        ? 'Cluster Facebook/Google Local ads strictly inside your top 2 ZIP codes to push net profit above $12/stop.'
        : 'Enforce a 20-lb order minimum ($35–$40 ticket) and cut route days from 5 to 3 denser Mon/Wed/Fri loops.',
  };
}

// ---------------------------------------------------------------------------
// 5. Service Guy AI Fault-Code Translation (Door 3)
// ---------------------------------------------------------------------------

export interface FaultCodePlainEnglishInput {
  manufacturer: string;
  code: string;
  title: string;
  machineType: string;
  severity: string;
  estimatedRepairMinutes: number;
  estPartsLowUsd: number;
  estTotalRepairUsd: number;
}

export function translateFaultCodeDiagnosis(
  input: FaultCodePlainEnglishInput
): PlainEnglishMetricCard {
  const isCritical = input.severity.toLowerCase() === 'critical';
  const isHigh = input.severity.toLowerCase() === 'high';
  const dailyLostRevenue = input.machineType.toLowerCase().includes('dryer') ? 16 : 26;
  const weeklyLostRevenue = dailyLostRevenue * 7;
  const tone: MetricSignalTone = isCritical ? 'risk' : isHigh ? 'caution' : 'strong';

  return {
    id: `fault_${input.code}`,
    metricLabel: `${input.manufacturer} ${input.code} — Operator Impact`,
    metricValue: `~${fmtUsd(input.estTotalRepairUsd)} repair · ~${fmtUsd(weeklyLostRevenue)}/wk downtime risk`,
    statusLabel: isCritical
      ? 'Immediate Lockout & Repair'
      : isHigh
        ? 'Priority Same-Day Fix'
        : 'Routine Service Call',
    tone,
    whyItMatters:
      `An out-of-order ${input.machineType.toLowerCase()} loses ~$${dailyLostRevenue}/day in vend revenue and drives 1-star Google reviews from frustrated regulars.`,
    riskOrUpside:
      input.estTotalRepairUsd <= 350
        ? `Estimated repair (~${fmtUsd(input.estTotalRepairUsd)} parts + labor, ~${input.estimatedRepairMinutes} min) pays for itself in ${Math.max(3, Math.round(input.estTotalRepairUsd / dailyLostRevenue))} days of restored turns.`
        : `Heavier repair (~${fmtUsd(input.estTotalRepairUsd)}) approaches the 25% Fix-vs.-Replace threshold on machines older than 12 years—check depreciated machine FMV before ordering major assemblies.`,
    exactNextMove:
      isCritical
        ? `Shut off power/gas/water (LOTO) immediately, test the #1 suspected component in the checklist below, and order the OEM part via AAdvantage or the OEM catalog links so the machine is back online within 48 hours.`
        : `Verify the quick fix first (saves unnecessary part swaps), order the matched OEM part below if resistance/voltage fails, and log the repair cost to track 30-day parts drain.`,
  };
}
