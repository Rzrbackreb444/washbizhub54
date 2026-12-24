/**
 * WashBizHub Master Consultant Acquisition & Deal-Structuring Engine
 *
 * Pure deterministic institutional underwriting layer built on top of evaluateBovValuation().
 * Produces seasoned-consultant deliverables in milliseconds:
 *  1. Master Consultant Verdict & Asking-Price Reality Audit (overpricing spread, DSCR at ask vs target)
 *  2. 3-Tier Negotiation Offer Ladder (Open-At Anchor / Target Clearing Price / Hard Walk-Away Ceiling)
 *  3. 3-Way Capital Structure Comparison (All-Cash vs. SBA 7(a) vs. Seller-Financing Counter-Offer)
 *  4. 10-Year Operating Pro Forma, Debt Amortization, Mid-Life CapEx & Equity Wealth Model (Base + Turnaround)
 *  5. 35-Point Deal-Aware Forensic Due-Diligence Checklist (dynamically highlights deal-specific critical traps)
 *  6. Dynamic Deal-Populated Closing Desk Documents (LOI, Seller-Finance Proposal, SBA Lender Package)
 */

import type { BovValuationInput, BovValuationResult } from './bov-valuation-engine';
import type { ListingForensicAudit } from './listing-forensic-parser';
import {
  calculateBlendedSba7aAmortization,
  calculateMonthlyPaymentByMonths,
} from './sba-amortization';

export type ConsultantVerdictCode =
  | 'strong_buy'
  | 'negotiate_to_target'
  | 'heavy_haircut'
  | 'walk_away_trap';

export interface AskingPriceRealityAudit {
  askingPrice: number;
  defensibleTarget: number;
  spreadUsd: number; // positive = overpriced by $X; negative = priced below BOV
  spreadPct: number;
  askingMultiple: number;
  defensibleMultiple: number;
  dscrAtAskingPrice: number;
  dscrAtTargetOffer: number;
  verdictCode: ConsultantVerdictCode;
  verdictLabel: string;
  consultantThesis: string;
}

export interface OfferLadderTier {
  id: 'open_at' | 'target_offer' | 'walk_away';
  label: string;
  priceUsd: number;
  impliedMultiple: number;
  dscrAtPrice: number;
  discountFromAskPct: number | null;
  rationale: string;
  brokerScript: string;
}

export interface DealStructureComparison {
  id: 'sba_7a' | 'seller_finance' | 'all_cash';
  label: string;
  badge: string;
  eligible: boolean;
  recommended: boolean;
  offerPriceUsd: number;
  downPaymentPct: number;
  downPaymentUsd: number;
  closingAndFeesUsd: number;
  /** Out-of-pocket closing costs (excludes SBA guaranty fee when financed in loan) */
  closingCostsOnlyUsd: number;
  /** SBA 7(a) guaranty fee financed into the loan principal (0 for non-SBA structures) */
  sbaGuaranteeFeeFinancedUsd: number;
  workingCapitalUsd: number;
  totalCashToCloseUsd: number;
  /** Plain-English sum formula matching totalCashToCloseUsd to the exact dollar */
  cashToCloseBreakdown: string;
  loanPrincipalUsd: number;
  interestRatePct: number;
  termYears: number;
  balloonYears: number | null;
  monthlyDebtServiceUsd: number;
  annualDebtServiceUsd: number;
  year1FreeCashFlowUsd: number;
  cashOnCashRoiPct: number;
  dscr: number;
  totalInterestPaidToSellerUsd?: number;
  sellerTotalPayoutUsd?: number;
  consultantNote: string;
}

export interface ProFormaYearRow {
  year: number;
  grossRevenueUsd: number;
  operatingExpensesUsd: number;
  capExReserveUsd: number;
  recastEbitdaUsd: number;
  annualDebtServiceUsd: number;
  principalPaydownUsd: number;
  interestPaidUsd: number;
  preTaxCashFlowUsd: number;
  cumulativeCashFlowUsd: number;
  endingLoanBalanceUsd: number;
  projectedExitValueUsd: number;
  netEquityUsd: number;
}

export interface TenYearProFormaModel {
  scenario: 'base_as_is' | 'operator_turnaround';
  label: string;
  initialCashInvestedUsd: number;
  rows: ProFormaYearRow[];
  total10YrCashFlowUsd: number;
  year10NetEquityUsd: number;
  totalWealthCreatedUsd: number; // cumulative cash + Year 10 net equity - initial cash
  equityMultipleMoic: number;
  estimatedIrrPct: number;
  assumptionsSummary: string;
}

export type DdChecklistPillar =
  | 'Financial & Tax/Card Audit'
  | 'Water-Meter & Utility Physics'
  | 'Lease & Landlord Trap Audit'
  | 'Equipment & Infrastructure'
  | 'Market, Permits & Closing';

export interface ForensicDdItem {
  id: string;
  pillar: DdChecklistPillar;
  title: string;
  detail: string;
  riskLevel: 'critical' | 'elevated' | 'standard';
  autoFlagReason?: string;
}

export interface DownsideStressCell {
  revenueShockPct: number; // 0, -10, -15, -20
  costRateScenarioId: 'base' | 'utilities_plus_20' | 'prime_plus_200bps' | 'combined_shock';
  costRateScenarioLabel: string;
  stressedSdeUsd: number;
  stressedDebtServiceUsd: number;
  dscr: number;
  annualFreeCashFlowUsd: number;
  status: 'safe' | 'covenant_stress' | 'cash_call';
}

export interface DownsideStressTestResult {
  structureLabel: string;
  baseDscr: number;
  maxRevenueDropBefore125xPct: number;
  maxRevenueDropBeforeCashCallPct: number;
  currentImpliedTpd: number | null;
  breakEvenTpd: number | null;
  tpdSafetyMarginPct: number | null;
  revenueShocks: readonly number[];
  scenarios: readonly {
    id: DownsideStressCell['costRateScenarioId'];
    label: string;
  }[];
  cells: DownsideStressCell[];
  stressVerdict: string;
}

export interface ConsultantDossierResult {
  askingAudit: AskingPriceRealityAudit | null;
  offerLadder: {
    openAt: OfferLadderTier;
    target: OfferLadderTier;
    walkAway: OfferLadderTier;
  };
  structures: DealStructureComparison[];
  recommendedStructureId: DealStructureComparison['id'];
  stressTest: DownsideStressTestResult;
  proFormaBase: TenYearProFormaModel;
  proFormaTurnaround: TenYearProFormaModel;
  ddChecklist: ForensicDdItem[];
  criticalDdCount: number;
}

export interface ClosingDocOptions {
  buyerEntityName?: string;
  earnestMoneyUsd?: number;
  dueDiligenceDays?: number;
  closingDays?: number;
}

function fmtMoney(n: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(n));
}

/** Single-source SBA 7(a) DSCR calculator matching bov-valuation-engine.ts to the penny (Round 4 #1). */
function computeSbaBlendedForPrice(
  priceUsd: number,
  realEstateValueUsd: number,
  ratePct: number,
  downPct = 10,
  feeWaiverEligible = false
) {
  return calculateBlendedSba7aAmortization({
    totalProjectCost: Math.max(0, Math.round(priceUsd)),
    realEstateValue: Math.max(0, Math.min(Math.round(priceUsd), Math.round(realEstateValueUsd))),
    equityInjectionPct: downPct,
    annualRatePct: ratePct,
    financeGuarantyFee: true,
    feeWaiverEligible,
  });
}

function computeDscrForPrice(
  priceUsd: number,
  recastSde: number,
  ratePct: number,
  _termYears: number,
  downPct = 0.1,
  realEstateValueUsd = 0,
  feeWaiverEligible = false
): number {
  if (priceUsd <= 0 || recastSde <= 0) return 0;
  const audit = computeSbaBlendedForPrice(
    priceUsd,
    realEstateValueUsd,
    ratePct,
    Math.round(downPct * 100),
    feeWaiverEligible
  );
  if (audit.annualDebtServiceUsd <= 0) return 0;
  return Number((recastSde / audit.annualDebtServiceUsd).toFixed(2));
}

/** Approximate IRR via bisection on NPV(r) = 0 over 10-year cash flows + Year 10 terminal equity */
function computeIrrPct(initialOutflow: number, annualFlows: number[]): number {
  if (initialOutflow <= 0) return 0;
  const totalInflows = annualFlows.reduce((s, v) => s + v, 0);
  if (totalInflows <= 0) return -25;

  const npv = (rate: number): number => {
    let sum = -initialOutflow;
    for (let i = 0; i < annualFlows.length; i++) {
      sum += annualFlows[i] / Math.pow(1 + rate, i + 1);
    }
    return sum;
  };

  let low = -0.5;
  let high = 3.0;
  for (let iter = 0; iter < 50; iter++) {
    const mid = (low + high) / 2;
    if (npv(mid) > 0) low = mid;
    else high = mid;
  }
  return Number((((low + high) / 2) * 100).toFixed(1));
}

function buildTenYearProForma(
  scenario: 'base_as_is' | 'operator_turnaround',
  input: BovValuationInput,
  result: BovValuationResult,
  structure: DealStructureComparison
): TenYearProFormaModel {
  const isTurnaround = scenario === 'operator_turnaround';
  const revGrowthRate = isTurnaround ? 0.042 : 0.025;
  const rentEscalator = input.dealStructure === 'business_and_real_estate' ? 0 : 0.03;
  const utilAndOpexGrowth = 0.028;

  // Turnaround adds verified HUD vend-price / WDF ramp across Years 1–3
  const maxTurnaroundSdeLift = isTurnaround
    ? Math.min(result.upsideSimulator.totalAnnualSdeLiftUsd, Math.round(input.annualGrossRevenue * 0.25))
    : 0;

  const baseGross = Math.max(1, input.annualGrossRevenue);
  const baseRent = input.dealStructure === 'business_and_real_estate' ? 0 : input.annualRent;
  const baseSde = Math.max(0, result.sdeBreakdown.normalizedSde);
  const baseNonRentOpex = Math.max(0, baseGross - baseSde - baseRent);

  const exitMultiple = isTurnaround
    ? Math.min(5.25, Number((result.exitOptimizedMultiple || result.impliedMultiple + 0.35).toFixed(2)))
    : result.impliedMultiple;

  const monthlyRate = structure.interestRatePct / 100 / 12;
  const totalLoanMonths = structure.termYears * 12;
  let remainingLoan = structure.loanPrincipalUsd;
  let cumulativeCashFlow = 0;
  const rows: ProFormaYearRow[] = [];

  // Mid-life CapEx reserve in Year 5 & Year 8 (realistic consultant allowance)
  const capexIntensity =
    input.equipmentAgeBand === '15_plus'
      ? 0.075
      : input.equipmentAgeBand === '10_14'
        ? 0.055
        : input.equipmentAgeBand === '5_9'
          ? 0.035
          : 0.02;

  for (let yr = 1; yr <= 10; yr++) {
    const turnaroundRamp = yr === 1 ? 0.45 : yr === 2 ? 0.85 : 1.0;
    const turnaroundLift = Math.round(maxTurnaroundSdeLift * turnaroundRamp);

    const grossRevenueUsd = Math.round(
      baseGross * Math.pow(1 + revGrowthRate, yr - 1) + turnaroundLift * 1.15
    );
    const rentYr = Math.round(baseRent * Math.pow(1 + rentEscalator, yr - 1));
    const nonRentOpexYr = Math.round(baseNonRentOpex * Math.pow(1 + utilAndOpexGrowth, yr - 1));
    const operatingExpensesUsd = rentYr + nonRentOpexYr;

    // Periodic equipment refresh reserve (higher in Year 5 and Year 8 for real-world maintenance cycles)
    const isMajorCapexYr = yr === 5 || yr === 8;
    const capExReserveUsd = Math.round(
      grossRevenueUsd * (isMajorCapexYr ? capexIntensity : 0.015)
    );

    const recastEbitdaUsd = Math.max(0, grossRevenueUsd - operatingExpensesUsd - capExReserveUsd);

    // Exact month-by-month debt amortization for this year
    let annualDebtServiceUsd = 0;
    let principalPaydownUsd = 0;
    let interestPaidUsd = 0;

    if (remainingLoan > 1 && structure.monthlyDebtServiceUsd > 0 && yr <= structure.termYears) {
      for (let m = 0; m < 12; m++) {
        if (remainingLoan <= 0.5) break;
        const monthIndex = (yr - 1) * 12 + m;
        if (monthIndex >= totalLoanMonths) break;
        const interest = remainingLoan * monthlyRate;
        const payment = Math.min(remainingLoan + interest, structure.monthlyDebtServiceUsd);
        const principal = Math.max(0, payment - interest);
        remainingLoan = Math.max(0, remainingLoan - principal);
        annualDebtServiceUsd += payment;
        principalPaydownUsd += principal;
        interestPaidUsd += interest;
      }
    }

    annualDebtServiceUsd = Math.round(annualDebtServiceUsd);
    principalPaydownUsd = Math.round(principalPaydownUsd);
    interestPaidUsd = Math.round(interestPaidUsd);

    const preTaxCashFlowUsd = recastEbitdaUsd - annualDebtServiceUsd;
    cumulativeCashFlow += preTaxCashFlowUsd;

    // Projected exit value = Business SDE × Multiple + appreciated Real Estate (if owned)
    const reExitVal =
      result.realEstateValue > 0
        ? Math.round(result.realEstateValue * Math.pow(1.03, yr))
        : 0;
    const projectedExitValueUsd = Math.round(recastEbitdaUsd * exitMultiple + reExitVal);
    const endingLoanBalanceUsd = Math.round(remainingLoan);
    const netEquityUsd = projectedExitValueUsd - endingLoanBalanceUsd;

    rows.push({
      year: yr,
      grossRevenueUsd,
      operatingExpensesUsd,
      capExReserveUsd,
      recastEbitdaUsd,
      annualDebtServiceUsd,
      principalPaydownUsd,
      interestPaidUsd,
      preTaxCashFlowUsd,
      cumulativeCashFlowUsd: Math.round(cumulativeCashFlow),
      endingLoanBalanceUsd,
      projectedExitValueUsd,
      netEquityUsd,
    });
  }

  const year10 = rows[rows.length - 1];
  const initialCash = Math.max(10_000, structure.totalCashToCloseUsd);
  const totalProceeds = cumulativeCashFlow + year10.netEquityUsd;
  const totalWealthCreatedUsd = Math.round(totalProceeds - initialCash);
  const equityMultipleMoic = Number((totalProceeds / initialCash).toFixed(2));

  const irrFlows = rows.map((r, idx) =>
    idx === rows.length - 1 ? r.preTaxCashFlowUsd + r.netEquityUsd : r.preTaxCashFlowUsd
  );
  const estimatedIrrPct = computeIrrPct(initialCash, irrFlows);

  return {
    scenario,
    label: isTurnaround ? 'Operator Turnaround Case (Vend + WDF + Card)' : 'Conservative Base Case (As-Is)',
    initialCashInvestedUsd: initialCash,
    rows,
    total10YrCashFlowUsd: Math.round(cumulativeCashFlow),
    year10NetEquityUsd: year10.netEquityUsd,
    totalWealthCreatedUsd,
    equityMultipleMoic,
    estimatedIrrPct,
    assumptionsSummary: isTurnaround
      ? `4.2%/yr revenue growth + HUD vend/WDF ramp, 3.0%/yr lease escalator, Yr 5 & Yr 8 CapEx reserves, ${exitMultiple.toFixed(2)}x exit multiple.`
      : `2.5%/yr vend inflation, 3.0%/yr lease escalator, Yr 5 & Yr 8 mid-life CapEx reserves, flat ${exitMultiple.toFixed(2)}x exit multiple.`,
  };
}

function buildForensicDdChecklist(
  input: BovValuationInput,
  result: BovValuationResult,
  forensicAudit?: ListingForensicAudit | null
): ForensicDdItem[] {
  const unverifiedCash = input.revenueVerification === 'unverified_cash';
  const shortLease =
    input.dealStructure === 'business_only' &&
    (Boolean(input.leaseTermConfirmed) || result.isExample) &&
    (input.leaseTermBand === 'under_7' || input.leaseTermBand === '7_10');
  const highRent = input.dealStructure === 'business_only' && result.rentToRevenuePct > 20;
  const oldFleet =
    result.estimatedMachineCount > 0 &&
    (input.equipmentAgeBand === '10_14' || input.equipmentAgeBand === '15_plus');
  const utilRedFlag =
    input.annualUtilities > 0 &&
    (result.utilityToRevenuePct < 14 || result.utilityToRevenuePct > 28);
  const waterMismatch =
    result.waterPhysicsAudit !== null && result.waterPhysicsAudit.status !== 'verified_match';
  const taxMismatch =
    result.taxCardTieOut !== null && result.taxCardTieOut.status === 'discrepancy_flagged';
  const unpaidLabor = input.ownerWeeklyHours > 15;

  const items: ForensicDdItem[] = [
    // PILLAR 1: Financial & Tax/Card Audit (7 items)
    {
      id: 'dd_tax_3yr',
      pillar: 'Financial & Tax/Card Audit',
      title: '3 Years Federal IRS Tax Returns (Form 4506-C Transcript)',
      detail: 'Pull IRS transcripts directly (Schedule C / 1120-S / 1065) — never rely solely on seller-printed PDFs.',
      riskLevel: unverifiedCash || taxMismatch ? 'critical' : 'elevated',
      autoFlagReason: taxMismatch
        ? 'Tax return variance detected against claimed gross revenue.'
        : unverifiedCash
          ? 'Unverified cash store — IRS transcripts mandatory before earnest money goes hard.'
          : undefined,
    },
    {
      id: 'dd_bank_12mo',
      pillar: 'Financial & Tax/Card Audit',
      title: '12–24 Months Business Bank Statements & Deposit Reconciliation',
      detail: 'Tie every monthly cash/coin armored-car deposit and card settlement line-by-line to the P&L.',
      riskLevel: unverifiedCash ? 'critical' : 'standard',
      autoFlagReason: unverifiedCash ? 'Unverified cash claims require 24-month bank deposit proof.' : undefined,
    },
    {
      id: 'dd_card_processor',
      pillar: 'Financial & Tax/Card Audit',
      title: 'Card / App Processor Portal Audit (Nayax, CCI, SpyderWash, Laundroworks)',
      detail: 'Log in live with seller to verify gross vend revenue, refund rates, chargebacks, and card-vs-coin mix.',
      riskLevel: input.cardProcessorAnnualDeposits ? 'standard' : 'elevated',
    },
    {
      id: 'dd_coin_audit',
      pillar: 'Financial & Tax/Card Audit',
      title: '14-Day Blind Coin-Count & Vend-Counter Observation',
      detail: 'Record mechanical/electronic cycle counters on Day 1 and Day 14, and weigh/count every coin box with seller.',
      riskLevel: unverifiedCash ? 'critical' : 'elevated',
      autoFlagReason: unverifiedCash ? 'Mandatory physical proof for unverified coin/cash claims.' : undefined,
    },
    {
      id: 'dd_addbacks',
      pillar: 'Financial & Tax/Card Audit',
      title: 'Line-by-Line Verification of Seller Add-Backs',
      detail: 'Require receipts for every claimed personal vehicle, phone, or one-time repair add-back.',
      riskLevel: (input.verifiedAddBacksAnnual ?? 0) > 15_000 ? 'elevated' : 'standard',
    },
    {
      id: 'dd_payroll_w2',
      pillar: 'Financial & Tax/Card Audit',
      title: 'Payroll Registers (941s / W-2s / 1099s) & Owner Hours Audit',
      detail: 'Confirm true attendant staffing hours, worker comp classification, and hidden unpaid family labor.',
      riskLevel: unpaidLabor || (forensicAudit?.brokerRedFlags.some((f) => f.category === 'labor_contradiction') ?? false)
        ? 'critical'
        : 'standard',
      autoFlagReason: unpaidLabor
        ? `Owner currently logs ${input.ownerWeeklyHours} hrs/wk — verify true staffing replacement cost.`
        : undefined,
    },
    {
      id: 'dd_wdf_commercial',
      pillar: 'Financial & Tax/Card Audit',
      title: 'WDF & Commercial Account Concentration Check',
      detail: 'Verify no single hotel/salon/Airbnb contract represents >15% of gross without assignable written terms.',
      riskLevel: 'standard',
    },

    // PILLAR 2: Water-Meter & Utility Physics (7 items)
    {
      id: 'dd_water_ccf_12mo',
      pillar: 'Water-Meter & Utility Physics',
      title: '12–24 Months Municipal Water & Sewer Bills (CCF / Gallons)',
      detail: 'Cross-check actual metered CCF against washer capacity mix and average vend price to prove true TPD.',
      riskLevel: waterMismatch || utilRedFlag || !input.monthlyWaterCcf ? 'critical' : 'elevated',
      autoFlagReason: waterMismatch
        ? 'Water-meter physics flagged a material variance vs. claimed gross revenue.'
        : !input.monthlyWaterCcf
          ? 'No municipal water CCF entered yet — top forensic proof of laundromat revenue.'
          : undefined,
    },
    {
      id: 'dd_submeter_check',
      pillar: 'Water-Meter & Utility Physics',
      title: 'Dedicated vs. Shared Water Meter & Sewer Surcharge Audit',
      detail: 'Confirm the meter serves ONLY the laundromat (no neighboring restaurant/car wash) and verify sewer impact fees.',
      riskLevel: 'elevated',
    },
    {
      id: 'dd_gas_therms',
      pillar: 'Water-Meter & Utility Physics',
      title: '12 Months Natural Gas / Propane Bills (Dryers + Boiler)',
      detail: 'Validate dryer usage seasonality and boiler efficiency against wash volume.',
      riskLevel: utilRedFlag ? 'elevated' : 'standard',
    },
    {
      id: 'dd_electric_kwh',
      pillar: 'Water-Meter & Utility Physics',
      title: '12 Months Commercial Electric Bills & Demand Charges',
      detail: 'Inspect kW peak demand tariffs, HVAC draw, and 3-phase power capacity for future high-spin machines.',
      riskLevel: 'standard',
    },
    {
      id: 'dd_water_leak_test',
      pillar: 'Water-Meter & Utility Physics',
      title: 'Overnight Zero-Flow Water-Meter Leak & Dump-Valve Test',
      detail: 'Read meter at close and open with zero washers running to expose stuck dump valves or slab leaks.',
      riskLevel: result.utilityToRevenuePct > 26 ? 'critical' : 'elevated',
      autoFlagReason:
        result.utilityToRevenuePct > 26
          ? `Utilities are ${result.utilityToRevenuePct.toFixed(1)}% of gross — high probability of leaking dump valves or underpriced vends.`
          : undefined,
    },
    {
      id: 'dd_sewer_impact',
      pillar: 'Water-Meter & Utility Physics',
      title: 'Municipal Water/Sewer Rate Increase Schedule (Next 24 Mos)',
      detail: 'Check local utility board filings for approved tiered rate hikes or grease/lint interceptor fees.',
      riskLevel: 'standard',
    },
    {
      id: 'dd_trash_internet',
      pillar: 'Water-Meter & Utility Physics',
      title: 'Dumpster, Alarm, CCTV, POS & Software Recurring Contracts',
      detail: 'Confirm monthly SaaS fees (Nayax/CCI per-reader fees), Wi-Fi, and automatic-renewal trash contracts.',
      riskLevel: 'standard',
    },

    // PILLAR 3: Lease & Landlord Trap Audit (7 items)
    {
      id: 'dd_lease_horizon',
      pillar: 'Lease & Landlord Trap Audit',
      title: 'Guaranteed Lease Horizon + Renewal Options (>= 10 Years for SBA)',
      detail: 'Verify written base term + buyer-controlled options cover full 10-year SBA amortization with zero ambiguity.',
      riskLevel: shortLease ? 'critical' : 'standard',
      autoFlagReason: shortLease
        ? 'Current lease band is under 10 years — SBA 7(a) hard-stop until landlord signs extension.'
        : undefined,
    },
    {
      id: 'dd_nnn_cam_audit',
      pillar: 'Lease & Landlord Trap Audit',
      title: '24-Month NNN / CAM Reconciliation & Cap Audit',
      detail: 'Inspect property tax reassessments, roof/parking lot pass-throughs, and negotiate a 5% annual CAM cap.',
      riskLevel: highRent ? 'critical' : 'elevated',
      autoFlagReason: highRent
        ? `Rent-to-revenue is ${result.rentToRevenuePct.toFixed(1)}% — NNN surprise could crush DSCR below 1.25x.`
        : undefined,
    },
    {
      id: 'dd_rent_escalator',
      pillar: 'Lease & Landlord Trap Audit',
      title: 'Annual Rent Escalators & Option-Period Market Reset Clauses',
      detail: 'Reject uncapped CPI or "Fair Market Value" option resets; lock fixed 2%–3% annual increases.',
      riskLevel: highRent ? 'elevated' : 'standard',
    },
    {
      id: 'dd_assignment_clause',
      pillar: 'Lease & Landlord Trap Audit',
      title: 'Lease Assignment, Transfer Fee & Personal Guarantee Terms',
      detail: 'Confirm landlord cannot unreasonably withhold assignment and verify future exit assignability to your next buyer.',
      riskLevel: input.dealStructure === 'business_only' ? 'elevated' : 'standard',
    },
    {
      id: 'dd_demolition_relocation',
      pillar: 'Lease & Landlord Trap Audit',
      title: 'Demolition, Redevelopment & Relocation Clause Audit',
      detail: 'Strip any landlord right to relocate or terminate lease for plaza redevelopment — lethal for plumbed laundromats.',
      riskLevel: input.dealStructure === 'business_only' ? 'critical' : 'standard',
    },
    {
      id: 'dd_exclusive_use',
      pillar: 'Lease & Landlord Trap Audit',
      title: 'Exclusive Use Covenant & Permitted WDF / Drop-Off Rights',
      detail: 'Confirm plaza exclusivity against competing laundromats/cleaners and explicit permission for WDF & pickup/delivery.',
      riskLevel: 'standard',
    },
    {
      id: 'dd_hvac_roof_plumbing',
      pillar: 'Lease & Landlord Trap Audit',
      title: 'HVAC, Roof & Main Sewer Line Responsibility Split',
      detail: 'Verify who pays for $25k+ RTU HVAC replacements and main sewer lateral collapse outside the slab.',
      riskLevel: 'elevated',
    },

    // PILLAR 4: Equipment & Infrastructure (7 items)
    {
      id: 'dd_serial_audit',
      pillar: 'Equipment & Infrastructure',
      title: 'Full Machine Inventory, Serial Numbers & Age Verification',
      detail: 'Decode manufacturer serial plates (Dexter, Huebsch, Speed Queen, Electrolux) — sellers routinely understate age by 3–5 years.',
      riskLevel: oldFleet ? 'critical' : 'elevated',
      autoFlagReason: oldFleet
        ? `Fleet age band (${input.equipmentAgeBand.replace('_', '–')} yrs) carries high bearing/inverter CapEx risk.`
        : undefined,
    },
    {
      id: 'dd_bearing_spin_test',
      pillar: 'Equipment & Infrastructure',
      title: 'Live High-Speed Spin Test (Bearings, Seals, Inverters & Door Locks)',
      detail: 'Run every washer through extract cycle; listen for jet-engine bearing roar and inspect rear drain seals for rust streaks.',
      riskLevel: oldFleet ? 'critical' : 'standard',
    },
    {
      id: 'dd_boiler_waterheater',
      pillar: 'Equipment & Infrastructure',
      title: 'Hot Water Heater / Commercial Boiler & Recirculation Pump Inspection',
      detail: 'Check tank age, anode/scale buildup, BTU sizing vs. washer load, and verify $15k–$30k replacement timeline.',
      riskLevel: 'elevated',
    },
    {
      id: 'dd_drain_trough_lint',
      pillar: 'Equipment & Infrastructure',
      title: 'Drain Trough, Lint Interceptor & Dryer Exhaust Vent Scope',
      detail: 'Camera-scope underground sewer lines and inspect roof/wall dryer exhaust ducts for fire-hazard lint compaction.',
      riskLevel: 'elevated',
    },
    {
      id: 'dd_electrical_gas_panel',
      pillar: 'Equipment & Infrastructure',
      title: 'Electrical Panel (Amps / 3-Phase) & Gas Header Pressure Audit',
      detail: 'Confirm breaker capacity and gas BTU manifold headroom before planning any future retool.',
      riskLevel: 'standard',
    },
    {
      id: 'dd_ucc_lien_search',
      pillar: 'Equipment & Infrastructure',
      title: 'UCC-1 Equipment Lien Search & Distributor Payoff Letters',
      detail: 'Search Secretary of State UCC filings (Alliance/Eastern Funding/Dexter Financial) so equipment conveys 100% free and clear.',
      riskLevel: 'critical',
    },
    {
      id: 'dd_changer_pos_security',
      pillar: 'Equipment & Infrastructure',
      title: 'Bill Changers, Vending, Folding Tables, Carts & CCTV System Check',
      detail: 'Test dual-hopper validators, vending mechanisms, automatic door locks, and remote camera DVR access.',
      riskLevel: 'standard',
    },

    // PILLAR 5: Market, Permits & Closing (7 items)
    {
      id: 'dd_competitor_mystery_shop',
      pillar: 'Market, Permits & Closing',
      title: 'Mystery-Shop Every Competing Laundromat Within 3 Miles',
      detail: 'Log rival vend prices by poundage, machine age, cleanliness, parking, hours, and WDF pricing.',
      riskLevel: 'elevated',
    },
    {
      id: 'dd_pipeline_permits',
      pillar: 'Market, Permits & Closing',
      title: 'City Planning Check for Pending Competitor Build-Outs',
      detail: 'Check municipal building permits for any new strip-center laundromat permits filed within a 2-mile radius.',
      riskLevel: 'elevated',
    },
    {
      id: 'dd_parking_ingress',
      pillar: 'Market, Permits & Closing',
      title: 'Peak Weekend Parking Ratio, Lighting & Safety Audit',
      detail: 'Visit Saturday 10am and Sunday 6pm — verify front-row parking availability and exterior LED safety lighting.',
      riskLevel: 'standard',
    },
    {
      id: 'dd_zoning_health_fire',
      pillar: 'Market, Permits & Closing',
      title: 'Business License, Fire Marshal, Boiler & ADA Compliance Audit',
      detail: 'Confirm zero open code violations, valid pressure-vessel/boiler permits, and ADA aisle clearances.',
      riskLevel: 'standard',
    },
    {
      id: 'dd_noncompete',
      pillar: 'Market, Permits & Closing',
      title: 'Enforceable 5-Year / 5-Mile Seller Non-Compete & Non-Solicit',
      detail: 'Bind seller and immediate family from opening or managing a competing laundromat or poaching WDF clients.',
      riskLevel: 'elevated',
    },
    {
      id: 'dd_transition_training',
      pillar: 'Market, Permits & Closing',
      title: '30-Day Seller Transition, Vendor Intro & Code Handover',
      detail: 'Transfer Google Business Profile ownership, card processor merchant ID, repair tech contacts, and alarm/safe codes.',
      riskLevel: 'standard',
    },
    {
      id: 'dd_bulk_sale_tax',
      pillar: 'Market, Permits & Closing',
      title: 'State Sales/Payroll Tax Clearance & Bulk-Sale Escrow Holdback',
      detail: 'Obtain state tax clearance certificate and hold 5%–10% escrow for 30 days against undisclosed utility/tax bills.',
      riskLevel: 'elevated',
    },
  ];

  return items;
}

export function evaluateConsultantDossier(
  input: BovValuationInput,
  result: BovValuationResult,
  askingPriceUsd?: number | null,
  forensicAudit?: ListingForensicAudit | null
): ConsultantDossierResult {
  const recastSde = Math.max(1, result.sdeBreakdown.normalizedSde);
  const sbaRate = result.sbaRatePct;
  const sbaTerm = result.sbaTermYears;
  const askingPrice = askingPriceUsd && askingPriceUsd > 0 ? Math.round(askingPriceUsd) : null;

  // 1. Deterministic 3-Tier Negotiation Offer Ladder
  // Target Clearing Price never exceeds SBA 1.25x DSCR ceiling when SBA is viable, nor As-Is Target
  const sbaCappedTarget =
    result.maxSbaSupportablePurchasePrice > 0
      ? Math.min(result.asIsTarget, result.maxSbaSupportablePurchasePrice)
      : result.asIsTarget;
  const targetPrice = Math.max(25_000, Math.round(sbaCappedTarget / 1_000) * 1_000);

  // Open-At Anchor: As-Is Low minus extra unverified/lease negotiation cushion (6%–12%)
  const openHaircutFactor =
    input.revenueVerification === 'unverified_cash' || input.leaseTermBand === 'under_7'
      ? 0.90
      : 0.95;
  const openAtPrice = Math.max(
    20_000,
    Math.min(targetPrice - 5_000, Math.round((result.asIsLow * openHaircutFactor) / 1_000) * 1_000)
  );

  // Hard Walk-Away Ceiling: derived independently from 1.25x SBA DSCR ceiling and strategic discipline cap (+0.25x SDE / +8% max), NEVER blindly copying asIsHigh!
  const dscr125Ceiling =
    result.maxSbaSupportablePurchasePrice > 0
      ? Math.round(result.maxSbaSupportablePurchasePrice / 1_000) * 1_000
      : 0;
  const strategicDisciplineCap = Math.round(
    Math.min(
      targetPrice + Math.round(recastSde * 0.25),
      Math.round(targetPrice * 1.08)
    ) / 1_000
  ) * 1_000;
  const rawWalkAway =
    dscr125Ceiling > 0
      ? Math.min(dscr125Ceiling, strategicDisciplineCap)
      : strategicDisciplineCap;
  const walkAwayPrice = Math.max(
    targetPrice + 1_000,
    Math.min(result.asIsHigh, Math.max(targetPrice, rawWalkAway))
  );
  const walkAwayBoundByDscr = dscr125Ceiling > 0 && dscr125Ceiling <= strategicDisciplineCap;

  const openMultiple = Number(((openAtPrice - result.realEstateValue) / recastSde).toFixed(2));
  const targetMultiple = Number(((targetPrice - result.realEstateValue) / recastSde).toFixed(2));
  const walkAwayMultiple = Number(((walkAwayPrice - result.realEstateValue) / recastSde).toFixed(2));

  const debtCoverageCashFlow =
    recastSde +
    (input.dealStructure === 'business_and_real_estate'
      ? Math.max(0, result.equationAudit.realEstateNoiUsed)
      : 0);
  const reValForSba = input.dealStructure === 'business_and_real_estate' ? result.realEstateValue : 0;
  const ruralWaiver = input.sbaRuralFeeWaiver === true;

  const openDscr = computeDscrForPrice(openAtPrice, debtCoverageCashFlow, sbaRate, sbaTerm, 0.1, reValForSba, ruralWaiver);
  const targetDscr =
    targetPrice === result.asIsTarget && result.dscrMathAudit.dscr > 0
      ? result.dscrMathAudit.dscr
      : computeDscrForPrice(targetPrice, debtCoverageCashFlow, sbaRate, sbaTerm, 0.1, reValForSba, ruralWaiver);
  const walkAwayDscr = computeDscrForPrice(walkAwayPrice, debtCoverageCashFlow, sbaRate, sbaTerm, 0.1, reValForSba, ruralWaiver);
  const walkAwayPlus10kDscr = computeDscrForPrice(
    walkAwayPrice + 10_000,
    debtCoverageCashFlow,
    sbaRate,
    sbaTerm,
    0.1,
    reValForSba,
    ruralWaiver
  );

  const discountPct = (offer: number): number | null =>
    askingPrice ? Number((((askingPrice - offer) / askingPrice) * 100).toFixed(1)) : null;

  const primaryRiskClause =
    input.leaseTermBand === 'under_7' && input.dealStructure === 'business_only'
      ? 'sub-7-year lease horizon (non-SBA bankable)'
      : input.revenueVerification === 'unverified_cash'
        ? 'unverified cash revenue & water-meter verification risk'
        : result.retoolCapexDeduction > 0
          ? `${fmtMoney(result.retoolCapexDeduction)} 24-month fleet replacement CapEx deduction`
          : 'recast SDE & local metro CLEANBI benchmark alignment';

  const openAt: OfferLadderTier = {
    id: 'open_at',
    label: 'Open-At Anchor Offer',
    priceUsd: openAtPrice,
    impliedMultiple: Math.max(0, openMultiple),
    dscrAtPrice: openDscr,
    discountFromAskPct: discountPct(openAtPrice),
    rationale: `Anchors negotiation below defensible low range to price in ${primaryRiskClause} and protect post-closing liquidity.`,
    brokerScript: `"Based on our recast SDE of ${fmtMoney(recastSde)}/yr and ${primaryRiskClause}, our opening LOI is ${fmtMoney(openAtPrice)} (${Math.max(0, openMultiple).toFixed(2)}x business multiple), subject to 12-month municipal water CCF and tax return verification."`,
  };

  const target: OfferLadderTier = {
    id: 'target_offer',
    label: 'Target Clearing Price',
    priceUsd: targetPrice,
    impliedMultiple: Math.max(0, targetMultiple),
    dscrAtPrice: targetDscr,
    discountFromAskPct: discountPct(targetPrice),
    rationale: `Sweet spot where market-calibrated BOV meets SBA 1.25x DSCR bankability (${targetDscr.toFixed(2)}x DSCR at ${result.dscrMathAudit.downPaymentPct}% down).`,
    brokerScript: `"If the seller provides 12 months of municipal water bills, matching IRS tax returns, and a 10+ year assignable lease, we can stretch to our bankable clearing price of ${fmtMoney(targetPrice)}."`,
  };

  const walkAwayDerivationFormula = walkAwayBoundByDscr
    ? `Derived from 1.25x SBA DSCR ceiling (${fmtMoney(dscr125Ceiling)} max price on ${fmtMoney(debtCoverageCashFlow)}/yr cash flow @ ${sbaRate}% / ${sbaTerm} yrs) — tighter than +0.25x SDE discipline cap (${fmtMoney(strategicDisciplineCap)}).`
    : `Derived as min(1.25x SBA DSCR ceiling ${dscr125Ceiling > 0 ? fmtMoney(dscr125Ceiling) : 'N/A'}, Target + 0.25x SDE / +8% discipline cap ${fmtMoney(strategicDisciplineCap)}) = ${fmtMoney(walkAwayPrice)} (${walkAwayDscr.toFixed(2)}x DSCR; +$10k drops DSCR to ${walkAwayPlus10kDscr.toFixed(2)}x).`;

  const walkAway: OfferLadderTier = {
    id: 'walk_away',
    label: 'Hard Walk-Away Ceiling',
    priceUsd: walkAwayPrice,
    impliedMultiple: Math.max(0, walkAwayMultiple),
    dscrAtPrice: walkAwayDscr,
    discountFromAskPct: discountPct(walkAwayPrice),
    rationale: `${walkAwayDerivationFormula} Paying above ${fmtMoney(walkAwayPrice)} (${Math.max(0, walkAwayMultiple).toFixed(2)}x Recast SDE) forces you to buy the seller's unexecuted upside.`,
    brokerScript: `"Above ${fmtMoney(walkAwayPrice)}, the store fails our DSCR & underwriting discipline and we have cleaner acquisitions in our pipeline. Call us if the seller revisits terms."`,
  };

  // 2. Asking Price Reality Audit (when Asking Price is provided)
  let askingAudit: AskingPriceRealityAudit | null = null;
  if (askingPrice) {
    const spreadUsd = askingPrice - result.asIsTarget;
    // A $0 defensible target has no meaningful percent spread — dividing by
    // Math.max(1, target) printed artifacts like "75000000.0% above defensible
    // reality ($0)". Report 0% and let the thesis fall back to the dollar
    // spread wording instead.
    const spreadPct =
      result.asIsTarget > 0
        ? Number(((spreadUsd / result.asIsTarget) * 100).toFixed(1))
        : 0;
    const askingMultiple = Number(
      (Math.max(0, askingPrice - result.realEstateValue) / recastSde).toFixed(2)
    );
    const dscrAtAskingPrice = computeDscrForPrice(
      askingPrice,
      debtCoverageCashFlow,
      sbaRate,
      sbaTerm,
      0.1,
      reValForSba,
      ruralWaiver
    );

    let verdictCode: ConsultantVerdictCode;
    let verdictLabel: string;
    let consultantThesis: string;

    const hasFatalSbaTrap =
      result.sbaBankabilityStatus === 'Non-Bankable As-Is' && spreadPct > 15;

    if (spreadPct <= -8 && result.sbaBankabilityStatus !== 'Non-Bankable As-Is') {
      verdictCode = 'strong_buy';
      verdictLabel = 'Underpriced — Move Fast & Lock LOI';
      consultantThesis = `Asking ${fmtMoney(askingPrice)} sits ${Math.abs(spreadPct).toFixed(1)}% below defensible BOV (${fmtMoney(result.asIsTarget)}) with ${dscrAtAskingPrice.toFixed(2)}x DSCR at asking. Lock an exclusive LOI immediately contingent on water-meter and lease verification.`;
    } else if (hasFatalSbaTrap || spreadPct > 30 || dscrAtAskingPrice < 1.05) {
      verdictCode = 'walk_away_trap';
      verdictLabel = 'Overpriced Trap — Heavy Haircut or Walk';
      consultantThesis = `Asking ${fmtMoney(askingPrice)} is ${spreadPct > 0 ? `${spreadPct.toFixed(1)}% (${fmtMoney(spreadUsd)}) above` : 'out of step with'} defensible reality (${fmtMoney(result.asIsTarget)}) and produces only ${dscrAtAskingPrice.toFixed(2)}x DSCR at ask. Do NOT pay ask — counter at ${fmtMoney(openAtPrice)} or pivot to a seller-financed note.`;
    } else if (spreadPct > 12 || dscrAtAskingPrice < 1.25) {
      verdictCode = 'heavy_haircut';
      verdictLabel = 'Overpriced — Negotiate Hard to Target';
      consultantThesis = `Broker ask (${fmtMoney(askingPrice)} / ${askingMultiple.toFixed(2)}x Recast SDE) exceeds defensible value by ${fmtMoney(spreadUsd)} (+${spreadPct.toFixed(1)}%). Open at ${fmtMoney(openAtPrice)} and hold firm at ${fmtMoney(targetPrice)} to clear SBA 1.25x DSCR.`;
    } else {
      verdictCode = 'negotiate_to_target';
      verdictLabel = 'Fair Ballpark — Negotiate to Target';
      consultantThesis = `Asking ${fmtMoney(askingPrice)} is within striking distance of defensible BOV (${fmtMoney(result.asIsTarget)}). Use water-meter CCF audit and 24-month CapEx reserve to negotiate toward ${fmtMoney(targetPrice)}.`;
    }

    askingAudit = {
      askingPrice,
      defensibleTarget: result.asIsTarget,
      spreadUsd,
      spreadPct,
      askingMultiple,
      defensibleMultiple: result.impliedMultiple,
      dscrAtAskingPrice,
      dscrAtTargetOffer: targetDscr,
      verdictCode,
      verdictLabel,
      consultantThesis,
    };
  }

  // 3. 3-Way Capital Structure Comparison at Target Offer Price
  const sbaEligible = result.sbaBankabilityStatus !== 'Non-Bankable As-Is' && targetDscr >= 1.25;
  const workingCapital = Math.max(12_000, Math.round((input.annualRent + input.annualUtilities) / 6));

  // Structure A: SBA 7(a) 10% Down — SINGLE SOURCE OF TRUTH matching main BOV dscrMathAudit to the exact dollar!
  const sbaDownPct = 10;
  const sbaTargetAudit =
    targetPrice === result.asIsTarget
      ? result.sbaAmortizationAudit
      : computeSbaBlendedForPrice(targetPrice, reValForSba, sbaRate, sbaDownPct, ruralWaiver);
  const sbaDownUsd = Math.round(sbaTargetAudit.equityInjectionUsd);
  const sbaPrincipal = Math.round(sbaTargetAudit.baseLoanPrincipalUsd);
  const sbaGuaranteeFee = Math.round(sbaTargetAudit.guarantyFee.guarantyFeeUsd);
  const sbaClosingCosts = Math.max(8_000, Math.round(targetPrice * 0.02));
  const sbaMonthly = sbaTargetAudit.monthlyPaymentUsd;
  const sbaAnnualDebt = Math.round(sbaTargetAudit.annualDebtServiceUsd);
  const sbaYear1Fcf = debtCoverageCashFlow - sbaAnnualDebt;
  // Guaranty fee is financed in the loan (matching sbaTargetAudit), so buyer brings down + closing + working capital
  const sbaTotalCash = sbaDownUsd + sbaClosingCosts + workingCapital;
  const sbaCoc = Number(((sbaYear1Fcf / Math.max(1, sbaTotalCash)) * 100).toFixed(1));
  const sbaStructDscr =
    targetPrice === result.asIsTarget && result.dscrMathAudit.dscr > 0
      ? result.dscrMathAudit.dscr
      : Number((debtCoverageCashFlow / Math.max(1, sbaAnnualDebt)).toFixed(2));

  // Structure B: Seller-Financed Counter-Offer (25% Down, 7.5% interest, 10-yr amort, 5-yr balloon)
  // Often lets buyer pay slightly closer to seller's expectation while beating SBA monthly payment & skipping 3% SBA fee!
  const sfOfferPrice = sbaEligible
    ? targetPrice
    : Math.round((targetPrice * 1.04) / 1_000) * 1_000;
  const sfDownPct = 25;
  const sfDownUsd = Math.round(sfOfferPrice * 0.25);
  const sfPrincipal = sfOfferPrice - sfDownUsd;
  const sfRate = 7.5;
  const sfTermYrs = 10;
  const sfBalloonYrs = 5;
  const sfClosingCosts = Math.max(5_000, Math.round(sfOfferPrice * 0.012));
  const sfMonthly = calculateMonthlyPaymentByMonths(sfPrincipal, sfRate, sfTermYrs * 12);
  const sfAnnualDebt = Math.round(sfMonthly * 12);
  const sfYear1Fcf = recastSde - sfAnnualDebt;
  const sfTotalCash = sfDownUsd + sfClosingCosts + workingCapital;
  const sfCoc = Number(((sfYear1Fcf / Math.max(1, sfTotalCash)) * 100).toFixed(1));
  const sfDscr = Number((recastSde / Math.max(1, sfAnnualDebt)).toFixed(2));
  // Total interest earned by seller over 5-yr balloon or full 10-yr schedule
  const sfTotalInterestFullTerm = Math.round(sfMonthly * sfTermYrs * 12 - sfPrincipal);
  const sfSellerTotalPayout = sfOfferPrice + sfTotalInterestFullTerm;

  // Structure C: All-Cash Close (Discounted to Open-At Anchor for speed & certainty)
  const cashOfferPrice = openAtPrice;
  const cashClosingCosts = Math.max(4_500, Math.round(cashOfferPrice * 0.01));
  const cashTotalCash = cashOfferPrice + cashClosingCosts + workingCapital;
  const cashCoc = Number(((recastSde / Math.max(1, cashTotalCash)) * 100).toFixed(1));

  const sellerFinancingExcluded = Boolean(input.noSellerFinancing || result.noSellerFinancing);
  const recommendedStructureId: DealStructureComparison['id'] = sbaEligible
    ? 'sba_7a'
    : sellerFinancingExcluded
      ? 'all_cash'
      : 'seller_finance';

  const sbaEffectiveDownPct = sbaTargetAudit.equityInjectionPct;
  const structures: DealStructureComparison[] = [
    {
      id: 'sba_7a',
      label: `SBA 7(a) Acquisition Loan (${sbaTerm}-Yr)`,
      badge: sbaEligible ? 'Highest Leverage' : 'Lease/Book Fix Required',
      eligible: sbaEligible,
      recommended: recommendedStructureId === 'sba_7a',
      offerPriceUsd: targetPrice,
      downPaymentPct: sbaEffectiveDownPct,
      downPaymentUsd: sbaDownUsd,
      closingAndFeesUsd: sbaClosingCosts,
      closingCostsOnlyUsd: sbaClosingCosts,
      sbaGuaranteeFeeFinancedUsd: sbaGuaranteeFee,
      workingCapitalUsd: workingCapital,
      totalCashToCloseUsd: sbaTotalCash,
      cashToCloseBreakdown: `Down ${fmtMoney(sbaDownUsd)} + Closing ${fmtMoney(sbaClosingCosts)} + WC ${fmtMoney(workingCapital)} = ${fmtMoney(sbaTotalCash)} (SBA fee ${fmtMoney(sbaGuaranteeFee)} financed in loan)`,
      loanPrincipalUsd: sbaPrincipal,
      interestRatePct: sbaRate,
      termYears: sbaTerm,
      balloonYears: null,
      monthlyDebtServiceUsd: Math.round(sbaMonthly),
      annualDebtServiceUsd: sbaAnnualDebt,
      year1FreeCashFlowUsd: sbaYear1Fcf,
      cashOnCashRoiPct: sbaCoc,
      dscr: sbaStructDscr,
      consultantNote: sbaEligible
        ? `Maximizes cash-on-cash ROI (${sbaCoc.toFixed(1)}%) with ${sbaEffectiveDownPct}% down and ${sbaStructDscr.toFixed(2)}x DSCR cushion.`
        : sellerFinancingExcluded
          ? `Currently blocked as-is (${result.sbaBankabilityStatus}). Seller excluded seller financing — resolve bankability items or close all-cash / conventional.`
          : `Currently blocked as-is (${result.sbaBankabilityStatus}). Secure a 10+ yr lease extension and tax/water proof or pivot to Seller Financing.`,
    },
    {
      id: 'seller_finance',
      label: 'Seller-Financed Note (25% Down)',
      badge: sellerFinancingExcluded
        ? 'Excluded by Seller (Clean Exit)'
        : !sbaEligible
          ? 'Consultant Pick — Unlocks Deal'
          : 'Zero SBA Fees',
      eligible: !sellerFinancingExcluded,
      recommended: recommendedStructureId === 'seller_finance',
      offerPriceUsd: sfOfferPrice,
      downPaymentPct: sfDownPct,
      downPaymentUsd: sfDownUsd,
      closingAndFeesUsd: sfClosingCosts,
      closingCostsOnlyUsd: sfClosingCosts,
      sbaGuaranteeFeeFinancedUsd: 0,
      workingCapitalUsd: workingCapital,
      totalCashToCloseUsd: sfTotalCash,
      cashToCloseBreakdown: `Down ${fmtMoney(sfDownUsd)} + Closing ${fmtMoney(sfClosingCosts)} + WC ${fmtMoney(workingCapital)} = ${fmtMoney(sfTotalCash)}`,
      loanPrincipalUsd: sfPrincipal,
      interestRatePct: sfRate,
      termYears: sfTermYrs,
      balloonYears: sfBalloonYrs,
      monthlyDebtServiceUsd: Math.round(sfMonthly),
      annualDebtServiceUsd: sfAnnualDebt,
      year1FreeCashFlowUsd: sfYear1Fcf,
      cashOnCashRoiPct: sfCoc,
      dscr: sfDscr,
      totalInterestPaidToSellerUsd: sfTotalInterestFullTerm,
      sellerTotalPayoutUsd: sfSellerTotalPayout,
      consultantNote: sellerFinancingExcluded
        ? 'Seller explicitly specified Clean Exit — No Seller Financing. Do not propose a carryback note; structure cash or third-party bank financing.'
        : `Bypasses SBA lease/tax bottlenecks, saves ${fmtMoney(sbaGuaranteeFee)} in SBA fees, and pays seller ${fmtMoney(sfSellerTotalPayout)} total over term (principal + interest).`,
    },
    {
      id: 'all_cash',
      label: 'All-Cash Fast Close (Anchor Discount)',
      badge: '14–21 Day Close',
      eligible: true,
      recommended: false,
      offerPriceUsd: cashOfferPrice,
      downPaymentPct: 100,
      downPaymentUsd: cashOfferPrice,
      closingAndFeesUsd: cashClosingCosts,
      closingCostsOnlyUsd: cashClosingCosts,
      sbaGuaranteeFeeFinancedUsd: 0,
      workingCapitalUsd: workingCapital,
      totalCashToCloseUsd: cashTotalCash,
      cashToCloseBreakdown: `Price ${fmtMoney(cashOfferPrice)} + Closing ${fmtMoney(cashClosingCosts)} + WC ${fmtMoney(workingCapital)} = ${fmtMoney(cashTotalCash)}`,
      loanPrincipalUsd: 0,
      interestRatePct: 0,
      termYears: 0,
      balloonYears: null,
      monthlyDebtServiceUsd: 0,
      annualDebtServiceUsd: 0,
      year1FreeCashFlowUsd: recastSde,
      cashOnCashRoiPct: cashCoc,
      dscr: 9.99,
      consultantNote: `Trades leverage for a ${fmtMoney(Math.max(0, targetPrice - cashOfferPrice))} discount off target price and 100% debt-free cash flow from Day 1.`,
    },
  ];

  // 4. SBA Credit-Committee 2D Downside Stress-Test & Break-Even TPD Matrix
  const primaryStructure =
    structures.find((s) => s.id === recommendedStructureId) ?? structures[0];

  const utilitiesEntered = Number.isFinite(input.annualUtilities) && input.annualUtilities > 0;
  const effectiveAnnualUtilitiesForStress = utilitiesEntered
    ? input.annualUtilities
    : Math.round(Math.max(1, input.annualGrossRevenue) * 0.18);
  const stressCashFlowBasis =
    primaryStructure.id === 'sba_7a' ? debtCoverageCashFlow : recastSde;

  const revenueShocks = [0, -10, -15, -20] as const;
  const stressScenarios: readonly {
    id: DownsideStressCell['costRateScenarioId'];
    label: string;
    utilBumpPct: number;
    rateBumpPct: number;
  }[] = [
    { id: 'base', label: 'Base Rates & Utilities', utilBumpPct: 0, rateBumpPct: 0 },
    {
      id: 'utilities_plus_20',
      label: utilitiesEntered
        ? 'Water/Gas +20% Spike'
        : 'Water/Gas +20% (ASSUMED 18% Util)',
      utilBumpPct: 0.2,
      rateBumpPct: 0,
    },
    { id: 'prime_plus_200bps', label: 'Prime Rate +2.00%', utilBumpPct: 0, rateBumpPct: 2.0 },
    {
      id: 'combined_shock',
      label: utilitiesEntered
        ? 'Double Hit: Util +15% & Rate +1.5%'
        : 'Double Hit: Util +15% (18% Est.) & Rate +1.5%',
      utilBumpPct: 0.15,
      rateBumpPct: 1.5,
    },
  ];

  // Variable cost ratio on revenue drops: ~22% of lost gross saves marginal water/gas/card fees; 78% hits SDE
  const grossContributionFactor = 0.78;
  const baseAnnualGross = Math.max(1, input.annualGrossRevenue);
  const baseDebt = Math.max(1, primaryStructure.annualDebtServiceUsd);
  const stressPrincipalForPayment =
    primaryStructure.id === 'sba_7a'
      ? Math.round(sbaTargetAudit.financedLoanPrincipalUsd)
      : primaryStructure.loanPrincipalUsd;

  const stressCells: DownsideStressCell[] = [];
  for (const sc of stressScenarios) {
    const stressedDebtUsd =
      sc.rateBumpPct === 0
        ? primaryStructure.annualDebtServiceUsd
        : stressPrincipalForPayment > 0 && primaryStructure.termYears > 0
          ? Math.round(
              calculateMonthlyPaymentByMonths(
                stressPrincipalForPayment,
                primaryStructure.interestRatePct + sc.rateBumpPct,
                Math.round(primaryStructure.termYears * 12)
              ) * 12
            )
          : 0;
    const utilPenaltyUsd = Math.round(effectiveAnnualUtilitiesForStress * sc.utilBumpPct);

    for (const revShockPct of revenueShocks) {
      const lostGrossUsd = baseAnnualGross * (Math.abs(revShockPct) / 100);
      const sdeDropFromRev = Math.round(lostGrossUsd * grossContributionFactor);
      const stressedSdeUsd = Math.max(0, stressCashFlowBasis - sdeDropFromRev - utilPenaltyUsd);
      const cellDscr =
        sc.id === 'base' && revShockPct === 0 && primaryStructure.id === 'sba_7a'
          ? primaryStructure.dscr
          : stressedDebtUsd > 0
            ? Number((stressedSdeUsd / stressedDebtUsd).toFixed(2))
            : 9.99;
      const cellFcf = stressedSdeUsd - stressedDebtUsd;
      const status: DownsideStressCell['status'] =
        cellDscr >= 1.25 ? 'safe' : cellDscr >= 1.0 ? 'covenant_stress' : 'cash_call';

      stressCells.push({
        revenueShockPct: revShockPct,
        costRateScenarioId: sc.id,
        costRateScenarioLabel: sc.label,
        stressedSdeUsd,
        stressedDebtServiceUsd: stressedDebtUsd,
        dscr: cellDscr,
        annualFreeCashFlowUsd: cellFcf,
        status,
      });
    }
  }

  // Exact analytical revenue drop % before crossing 1.25x SBA covenant & 1.00x cash-call line
  const maxSdeLossBefore125 = Math.max(0, stressCashFlowBasis - baseDebt * 1.25);
  const maxSdeLossBefore100 = Math.max(0, stressCashFlowBasis - baseDebt * 1.0);
  const maxRevenueDropBefore125xPct = Number(
    Math.min(60, (maxSdeLossBefore125 / (baseAnnualGross * grossContributionFactor)) * 100).toFixed(1)
  );
  const maxRevenueDropBeforeCashCallPct = Number(
    Math.min(75, (maxSdeLossBefore100 / (baseAnnualGross * grossContributionFactor)) * 100).toFixed(1)
  );

  // Break-even Turns Per Day (TPD) — ONLY computed when metered water bills OR entered fleet/vend data exist!
  const hasRealTpdBasis = Boolean(
    result.waterPhysicsAudit?.verifiedTurnsPerDay ||
      (input.optionalAuditInputs?.vendTurnsPerDay && input.optionalAuditInputs.vendTurnsPerDay > 0) ||
      (result.estimatedMachineCount > 0 &&
        (result.isExample || (input.averageWashVendUsd && input.averageWashVendUsd > 0)))
  );
  const estWashers =
    result.estimatedMachineCount > 0
      ? Math.max(8, Math.round(result.estimatedMachineCount * 0.48))
      : 0;
  const avgVend =
    input.averageWashVendUsd && input.averageWashVendUsd > 0 ? input.averageWashVendUsd : 4.75;
  const currentImpliedTpd: number | null = !hasRealTpdBasis
    ? null
    : (result.waterPhysicsAudit?.verifiedTurnsPerDay ??
      input.optionalAuditInputs?.vendTurnsPerDay ??
      (estWashers > 0
        ? Number((((baseAnnualGross * 0.68) / 365) / (estWashers * avgVend)).toFixed(2))
        : null));
  const breakEvenTpd: number | null =
    currentImpliedTpd !== null
      ? Number(
          Math.max(
            0.5,
            currentImpliedTpd * (1 - maxRevenueDropBeforeCashCallPct / 100)
          ).toFixed(2)
        )
      : null;
  const tpdSafetyMarginPct: number | null =
    currentImpliedTpd !== null && breakEvenTpd !== null && currentImpliedTpd > 0
      ? Number((((currentImpliedTpd - breakEvenTpd) / currentImpliedTpd) * 100).toFixed(1))
      : null;

  const tpdClause = breakEvenTpd !== null ? ` (to ${breakEvenTpd} TPD)` : ' (TPD Not provided — enter water bills or fleet/vend)';
  const stressVerdict =
    maxRevenueDropBeforeCashCallPct >= 22
      ? `Resilient Debt Coverage: Store can absorb up to a -${maxRevenueDropBeforeCashCallPct}% revenue drop${tpdClause} before requiring out-of-pocket cash, and -${maxRevenueDropBefore125xPct}% before dipping under 1.25x SBA DSCR.`
      : maxRevenueDropBeforeCashCallPct >= 12
        ? `Moderate Downside Buffer: Breaks even at -${maxRevenueDropBeforeCashCallPct}% revenue${tpdClause}. Keep at least 3 months of debt + rent in post-closing reserves.`
        : `Thin Margin of Safety: A -${maxRevenueDropBeforeCashCallPct}% revenue dip triggers a monthly cash call. Lower your offer price toward ${fmtMoney(openAtPrice)} to widen DSCR headroom.`;

  const stressTest: DownsideStressTestResult = {
    structureLabel: primaryStructure.label,
    baseDscr: primaryStructure.dscr,
    maxRevenueDropBefore125xPct,
    maxRevenueDropBeforeCashCallPct,
    currentImpliedTpd,
    breakEvenTpd,
    tpdSafetyMarginPct,
    revenueShocks,
    scenarios: stressScenarios.map((s) => ({ id: s.id, label: s.label })),
    cells: stressCells,
    stressVerdict,
  };

  // 5. 10-Year Master Consultant Pro Forma (Base & Turnaround using recommended financing structure)
  const proFormaBase = buildTenYearProForma('base_as_is', input, result, primaryStructure);
  const proFormaTurnaround = buildTenYearProForma(
    'operator_turnaround',
    input,
    result,
    primaryStructure
  );

  // 6. 35-Point Deal-Aware Forensic Due-Diligence Checklist
  const ddChecklist = buildForensicDdChecklist(input, result, forensicAudit);
  const criticalDdCount = ddChecklist.filter((i) => i.riskLevel === 'critical').length;

  return {
    askingAudit,
    offerLadder: { openAt, target, walkAway },
    structures,
    recommendedStructureId,
    stressTest,
    proFormaBase,
    proFormaTurnaround,
    ddChecklist,
    criticalDdCount,
  };
}

/** Generate deal-populated Non-Binding Letter of Intent (LOI) */
export function buildDealPopulatedLoiText(
  input: BovValuationInput,
  result: BovValuationResult,
  dossier: ConsultantDossierResult,
  options?: ClosingDocOptions
): string {
  if (!result.valuationReady) {
    return `ENTER THIS STORE'S NUMBERS TO VALUE IT\n\nSubject Address: ${result.locationLabel}\n\nGross revenue, SDE, rent, and lease term must be entered and confirmed for this specific address before generating Letter of Intent (LOI) language. Example financials are never carried over.`;
  }

  const today = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const buyer = options?.buyerEntityName?.trim() || '[BUYER ACQUISITION LLC]';
  const target = dossier.offerLadder.target;
  const rec =
    dossier.structures.find((s) => s.id === dossier.recommendedStructureId) ??
    dossier.structures[0];
  const earnest = options?.earnestMoneyUsd ?? Math.max(10_000, Math.round(target.priceUsd * 0.05 / 1_000) * 1_000);
  const ddDays = options?.dueDiligenceDays ?? 21;
  const closeDays = options?.closingDays ?? 45;
  const cm = result.canonicalMarket;
  const rivalsLine =
    cm.competitorsWithin1_5Miles !== null
      ? `${cm.competitorsWithin1_5Miles} rivals within 1.5 mi`
      : 'local rival scan pending';
  const sourcesLine =
    cm.totalProvidersChecked > 0
      ? `${cm.liveProvidersCount} of ${cm.totalProvidersChecked} sources live (${cm.dataTimestampIso.slice(0, 10)})`
      : `Baseline benchmark (${cm.dataTimestampIso.slice(0, 10)})`;
  const exampleHeader = result.isExample
    ? `*** EXAMPLE STORE — ILLUSTRATIVE SAMPLE DATA ONLY (${result.exampleLabel ?? 'EXAMPLE'}) ***\n\n`
    : '';

  const leaseContingency =
    input.dealStructure === 'business_and_real_estate'
      ? `3. REAL ESTATE, MAI APPRAISAL & TITLE CONTINGENCY: Conveyance of fee-simple real estate with clean marketable title, independent MAI commercial appraisal confirming real estate value (modeled separately from operating business SDE after market rent), satisfactory Phase I environmental review, and commercial property inspection.`
      : `3. COMMERCIAL LEASE CONTINGENCY (MANDATORY): Execution of a landlord-approved Lease Assignment or New Lease providing a minimum of ten (10) years combined base term plus buyer-controlled renewal options, annual rent escalators capped at <= 3.0%, no demolition/relocation clause, and confirmed all-in rent + NNN of approximately ${fmtMoney(Math.round(input.annualRent / 12))}/month (${result.rentToRevenuePct.toFixed(1)}% of gross).`;

  const conf = result.explainableConfidence;
  const usedListText = conf.whatWeUsed.map((u) => `  - ${u.label}: ${u.value} (${u.source}, ${u.date})`).join('\n');
  const strongerListText =
    conf.whatWouldMakeThisStronger.length > 0
      ? conf.whatWouldMakeThisStronger
          .map((m) => `  - [+${m.impactPct}%] ${m.label}: ${m.plainEnglishWhy}`)
          .join('\n')
      : '  - All optional verification boxes provided (96% confidence — the digital maximum; 100% requires a physical site inspection and a certified bank appraisal).';
  const cleanExitNote =
    result.underwritingMode === 'business_and_building_clean_exit'
      ? `CLEAN EXIT ALLOCATION: Business Bucket ${fmtMoney(result.businessValueTarget)} + Building Bucket ${result.realEstateValue > 0 ? fmtMoney(result.realEstateValue) : 'Not provided (MAI appraisal owed)'}${result.sellerMinimumPrice ? ` | Seller Min ${fmtMoney(result.sellerMinimumPrice)}` : ''}${result.noSellerFinancing ? ' | No Seller Financing' : ''}\n`
      : '';

  return `${exampleHeader}NON-BINDING LETTER OF INTENT (ASSET PURCHASE)
Date: ${today}

TO: Seller / Listing Broker
RE: Commercial Laundromat Acquisition — ${result.locationLabel}
FROM: ${buyer} ("Buyer")
UNDERWRITING MODE: ${result.underwritingModeLabel}
UNDERWRITING BASIS: ${result.cleanbiGradeReady && cm.cleanbiScore > 0 ? `CLEANBI™ ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)` : cm.cleanbiGradeLabel} | ${rivalsLine} | Multiple Band ${cm.multipleBandLabel} (${result.impliedMultiple.toFixed(2)}x implied) | ${sourcesLine}
EXPLAINABLE CONFIDENCE: ${conf.scorePct}% (${conf.tierLabel}) — ${conf.plainEnglishSummary}
WATER AUDIT STATUS: ${result.waterPhysicsAudit ? `${result.waterPhysicsAudit.verifiedTurnsPerDay} TPD (${result.waterPhysicsAudit.variancePct}% variance)` : result.waterAuditStatusLabel}
${cleanExitNote}${cm.sourceCoverageNote ? `DATA COVERAGE NOTE: ${cm.sourceCoverageNote}\n` : ''}${cm.sourceDisagreementNote ? `SOURCE SPREAD FLAG: ${cm.sourceDisagreementNote}\n` : ''}
1. PURCHASE PRICE & ASSET SCOPE
Buyer proposes to acquire substantially all operating assets of the laundromat located at ${result.locationLabel} (free and clear of all UCC-1 equipment liens, distributor payoffs, and unpaid utility or tax liabilities) for a total Purchase Price of ${fmtMoney(rec.offerPriceUsd)}.
${dossier.askingAudit ? `(Calibrated against Recast Bankable SDE of ${fmtMoney(result.sdeBreakdown.normalizedSde)}/yr at ${rec.id === 'all_cash' ? dossier.offerLadder.openAt.impliedMultiple.toFixed(2) : target.impliedMultiple.toFixed(2)}x implied business multiple.)` : `(Calibrated against Recast Bankable SDE of ${fmtMoney(result.sdeBreakdown.normalizedSde)}/yr at ${result.impliedMultiple.toFixed(2)}x implied business multiple; canonical band ${cm.multipleBandLabel}.)`}

2. FINANCING STRUCTURE (${rec.label.toUpperCase()})
- Earnest Money Deposit: ${fmtMoney(earnest)} held in neutral third-party escrow upon execution of Asset Purchase Agreement (100% refundable during Due Diligence).
- Buyer Cash Down Payment at Closing: ${fmtMoney(rec.downPaymentUsd)} (${rec.downPaymentPct}%).
${rec.id === 'seller_finance'
  ? `- Seller Promissory Note: ${fmtMoney(rec.loanPrincipalUsd)} amortized over ${rec.termYears} years at ${rec.interestRatePct.toFixed(2)}% fixed interest (est. ${fmtMoney(rec.monthlyDebtServiceUsd)}/mo payable to Seller; ${rec.balloonYears}-year balloon; zero prepayment penalty).`
  : rec.id === 'sba_7a'
    ? `- Third-Party SBA 7(a) Financing Contingency: ${fmtMoney(rec.loanPrincipalUsd)} (${rec.termYears}-year amortization; Buyer has ${closeDays} days to secure formal SBA lender commitment at >= 1.25x DSCR).`
    : `- Balance of Purchase Price wired in immediately available funds at Closing.`}

${leaseContingency}

4. FORENSIC REVENUE & WATER-METER VERIFICATION (${ddDays} CALENDAR DAYS)
Buyer's obligation to close is expressly contingent upon satisfactory verification of:
  (a) 12–24 months of municipal water/sewer utility bills (CCF/gallons) reconciling within +/-15% of claimed gross revenue (${fmtMoney(input.annualGrossRevenue)}/yr);
  (b) 3 years of federal IRS tax return transcripts (Form 4506-C) and 12 months of business bank statements / card-processor settlement reports (Nayax/CCI/SpyderWash);
  (c) A 14-day blind coin-box and cycle-counter audit conducted jointly by Buyer and Seller;
  (d) Mechanical high-speed spin inspection of ${result.estimatedMachineCount > 0 ? `all ~${result.estimatedMachineCount}` : 'every'} washer/dryer, commercial hot-water boiler, drain trough, and electrical/gas infrastructure.

5. EVIDENCE LEDGER
What We Used:
${usedListText}
What Would Make This Stronger:
${strongerListText}

6. NON-COMPETE & SELLER TRANSITION
Seller shall execute a 5-year, 5-mile radius Non-Compete Agreement and provide thirty (30) days of post-closing transition training, including transfer of Google Business Profile, merchant accounts, and vendor contacts, at no additional cost.

7. EXCLUSIVITY & CONFIDENTIALITY
Upon mutual signature, Seller agrees to cease marketing the business to other prospective buyers for ${ddDays + 14} days while the parties finalize the definitive Asset Purchase Agreement. Except for Sections 6 (Confidentiality) and 7 (Exclusivity), this Letter of Intent is non-binding.

AGREED AND ACCEPTED:
Buyer: ${buyer} ___________________________   Date: ____________
Seller: ____________________________________   Date: ____________

[Prepared via WashBizHub Institutional Underwriting Workbench — consult legal counsel before execution.]`;
}

/** Generate Seller-Financing Counter-Offer Proposal showing Seller Total Dollars Earned */
export function buildSellerFinanceProposalText(
  input: BovValuationInput,
  result: BovValuationResult,
  dossier: ConsultantDossierResult,
  options?: ClosingDocOptions
): string {
  if (!result.valuationReady) {
    return `ENTER THIS STORE'S NUMBERS TO VALUE IT\n\nSubject Address: ${result.locationLabel}\n\nEnter and confirm this store's financials before generating a Seller-Financing Proposal.`;
  }
  if (input.noSellerFinancing || result.noSellerFinancing) {
    return `SELLER EXCLUDED SELLER FINANCING (CLEAN EXIT ONLY)\n\nSubject Address: ${result.locationLabel}\nUnderwriting Mode: ${result.underwritingModeLabel}\n\nSeller explicitly specified Clean Exit — No Seller Financing${result.sellerMinimumPrice ? ` (Seller Minimum: ${fmtMoney(result.sellerMinimumPrice)})` : ''}. Do not send a seller carryback proposal; structure all-cash or third-party SBA 7(a) / conventional financing instead.`;
  }

  const buyer = options?.buyerEntityName?.trim() || '[BUYER ACQUISITION LLC]';
  const sf = dossier.structures.find((s) => s.id === 'seller_finance') ?? dossier.structures[1];
  const cash = dossier.structures.find((s) => s.id === 'all_cash') ?? dossier.structures[2];
  const sellerExtraDollars = (sf.sellerTotalPayoutUsd ?? sf.offerPriceUsd) - cash.offerPriceUsd;
  const cm = result.canonicalMarket;
  const exampleHeader = result.isExample
    ? `*** EXAMPLE STORE — ILLUSTRATIVE SAMPLE DATA ONLY (${result.exampleLabel ?? 'EXAMPLE'}) ***\n\n`
    : '';

  return `${exampleHeader}STRUCTURED SELLER-FINANCING ACQUISITION PROPOSAL
Subject Store: ${result.locationLabel}
Submitted By: ${buyer}
Underwriting Basis: ${result.cleanbiGradeReady && cm.cleanbiScore > 0 ? `CLEANBI™ ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)` : cm.cleanbiGradeLabel} | Multiple Band ${cm.multipleBandLabel} (${result.impliedMultiple.toFixed(2)}x implied)

EXECUTIVE SUMMARY FOR SELLER & BROKER
Our underwriting team has completed a full financial, utility, and SBA 7(a) bankability review of ${result.locationLabel}. Based on Recast SDE of ${fmtMoney(result.sdeBreakdown.normalizedSde)}/yr${input.leaseTermBand === 'under_7' && input.dealStructure === 'business_only' ? ' and the current sub-7-year lease horizon' : input.revenueVerification === 'unverified_cash' ? ' and the cash/unverified portion of revenue' : ''}, traditional SBA 7(a) financing faces strict bankability hurdles and 60–90 day closing friction.

Rather than forcing a steep all-cash discount (${fmtMoney(cash.offerPriceUsd)}), we are proposing a clean Seller-Financed structure that pays you MORE total dollars, defers capital gains taxes via installment-sale treatment, and closes in 30 days with zero bank underwriting delays.

PROPOSED DEAL TERMS
- Purchase Price: ${fmtMoney(sf.offerPriceUsd)}
- Cash Down Payment at Closing (25%): ${fmtMoney(sf.downPaymentUsd)}
- Seller Carryback Note (75%): ${fmtMoney(sf.loanPrincipalUsd)}
- Interest Rate: ${sf.interestRatePct.toFixed(2)}% fixed (secured by 1st-position UCC lien on store assets)
- Amortization / Term: ${sf.termYears}-year amortization with a ${sf.balloonYears}-year balloon refinance
- Monthly Check Paid to Seller: ${fmtMoney(sf.monthlyDebtServiceUsd)} / month (${fmtMoney(sf.annualDebtServiceUsd)} / year)

WHY THIS WINS FOR THE SELLER
1. Higher Total Payout: Over the full amortization schedule, Seller collects ${fmtMoney(sf.sellerTotalPayoutUsd ?? sf.offerPriceUsd)} (${fmtMoney(sf.offerPriceUsd)} principal + ${fmtMoney(sf.totalInterestPaidToSellerUsd ?? 0)} interest) — ${fmtMoney(Math.max(0, sellerExtraDollars))} MORE than a discounted all-cash liquidation offer.
2. Strong Debt Coverage (${sf.dscr.toFixed(2)}x DSCR): Store cash flow covers Seller's monthly check by ${sf.dscr.toFixed(2)}x, protecting Seller's note with a healthy operating cushion.
3. Tax Deferral & Speed: Installment sale spreads capital gains tax across tax years (confirm with CPA) while eliminating 3% SBA guarantee fees and 90-day lender bureaucracy.

NEXT STEP
Upon acceptance in principle, Buyer will deposit earnest money into escrow and complete 21-day water-meter, lease, and mechanical verification toward a target 30-day closing.

[Prepared via WashBizHub Institutional Underwriting Workbench]`;
}

/** Generate SBA 7(a) Bank Lender Underwriting Executive Brief */
export function buildSbaBankPackageBriefText(
  input: BovValuationInput,
  result: BovValuationResult,
  dossier: ConsultantDossierResult,
  options?: ClosingDocOptions
): string {
  if (!result.valuationReady) {
    return `ENTER THIS STORE'S NUMBERS TO VALUE IT\n\nSubject Address: ${result.locationLabel}\n\nEnter and confirm this store's financials before generating an SBA 7(a) Lender Executive Brief.`;
  }

  const buyer = options?.buyerEntityName?.trim() || '[BUYER ACQUISITION LLC]';
  const sba = dossier.structures.find((s) => s.id === 'sba_7a') ?? dossier.structures[0];
  const cm = result.canonicalMarket;
  const rivalsSummary =
    cm.competitorsWithin1_5Miles !== null
      ? `${cm.competitorsWithin1_5Miles} rivals within 1.5 mi`
      : 'Rival count pending scan';
  const sourcesSummary =
    cm.totalProvidersChecked > 0
      ? `${cm.liveProvidersCount} of ${cm.totalProvidersChecked} sources live (${cm.dataTimestampIso.slice(0, 10)})`
      : `Baseline benchmark (${cm.dataTimestampIso.slice(0, 10)})`;
  const exampleHeader = result.isExample
    ? `*** EXAMPLE STORE — ILLUSTRATIVE SAMPLE DATA ONLY (${result.exampleLabel ?? 'EXAMPLE'}) ***\n\n`
    : '';

  const conf = result.explainableConfidence;
  const usedListText = conf.whatWeUsed.map((u) => `  - ${u.label}: ${u.value} (${u.source}, ${u.date})`).join('\n');
  const strongerListText =
    conf.whatWouldMakeThisStronger.length > 0
      ? conf.whatWouldMakeThisStronger
          .map((m) => `  - [+${m.impactPct}%] ${m.label}: ${m.plainEnglishWhy}`)
          .join('\n')
      : '  - All optional verification boxes provided (96% confidence — the digital maximum; 100% requires a physical site inspection and a certified bank appraisal).';

  return `${exampleHeader}SBA 7(a) ACQUISITION UNDERWRITING EXECUTIVE BRIEF
Applicant / Borrowing Entity: ${buyer}
Target Acquisition: ${result.locationLabel}
Underwriting Mode: ${result.underwritingModeLabel}${result.noSellerFinancing ? ' (No Seller Financing)' : ''}${result.sellerMinimumPrice ? ` | Seller Min ${fmtMoney(result.sellerMinimumPrice)}` : ''}
Explainable Confidence: ${conf.scorePct}% (${conf.tierLabel}) — ${conf.plainEnglishSummary}
Deal Structure: ${input.dealStructure === 'business_and_real_estate' ? 'Business + Owner-Occupied Commercial Real Estate (Business Bucket & Building Bucket Separate — Subject to MAI Appraisal & Phase I Environmental)' : 'Commercial Laundromat Asset Purchase (10-Yr Amort)'}

1. TRANSACTION SOURCES & USES (AT TARGET CLEARING PRICE)
- Business Bucket (Operating SDE): ${fmtMoney(result.businessValueTarget)}
- Building Bucket (Real Estate): ${result.realEstateValue > 0 ? fmtMoney(result.realEstateValue) : 'Not provided / Leased'}
- Target Purchase Price: ${fmtMoney(sba.offerPriceUsd)}
- SBA 7(a) Loan Request (90% LTV): ${fmtMoney(sba.loanPrincipalUsd)}
- Borrower Cash Equity Injection (10%): ${fmtMoney(sba.downPaymentUsd)}
- Est. SBA Guarantee Fee (3.0%) + Closing Costs: ${fmtMoney(sba.closingAndFeesUsd)}
- Post-Closing Working Capital Reserve: ${fmtMoney(sba.workingCapitalUsd)}
- Total Verified Buyer Cash-to-Close: ${fmtMoney(sba.totalCashToCloseUsd)}

2. RECAST CASH FLOW & DEBT SERVICE COVERAGE (DSCR)
- Trailing Annual Gross Revenue: ${fmtMoney(input.annualGrossRevenue)}
- Seller Reported Net / SDE (${result.sdeBreakdown.sdeRentBasis === 'before_rent' ? 'BEFORE rent — market rent recasted out' : 'AFTER rent'}): ${fmtMoney(result.sdeBreakdown.sellerReportedSde)}
${result.sdeBreakdown.imputedMarketRentDeduction > 0 ? `- Less Recast Market Rent Deduction (No Double-Counting): -${fmtMoney(result.sdeBreakdown.imputedMarketRentDeduction)}\n` : ''}- Verified Add-Backs: +${fmtMoney(result.sdeBreakdown.verifiedAddBacksAnnual)}
- Less Imputed Owner Labor Replacement (>15 hrs/wk): -${fmtMoney(result.sdeBreakdown.ownerLaborReplacementDeduction)}
- Less Maintenance CapEx Reserve: -${fmtMoney(result.sdeBreakdown.maintenanceCapexReserve6Pct)}
- RECAST BANKABLE SDE: ${fmtMoney(result.sdeBreakdown.normalizedSde)} (${result.sdeBreakdown.normalizedSdeMarginPct.toFixed(1)}% margin)
- Projected Annual Debt Service (${sba.termYears}-yr @ ${sba.interestRatePct.toFixed(2)}%): ${fmtMoney(sba.annualDebtServiceUsd)} (${fmtMoney(sba.monthlyDebtServiceUsd)}/mo)
- UNDERWRITTEN DSCR: ${sba.dscr.toFixed(2)}x (SBA SOP 50 10 8.1 Minimum Floor: 1.25x)
- Year-1 Post-Debt Free Cash Flow: ${fmtMoney(sba.year1FreeCashFlowUsd)}

3. COLLATERAL, LEASE & FORENSIC AUDIT SUMMARY
- CLEANBI™ Market Score: ${result.cleanbiGradeReady && cm.cleanbiScore > 0 ? `Grade ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)` : cm.cleanbiGradeLabel} · ${rivalsSummary} · Multiple Band ${cm.multipleBandLabel} (${result.impliedMultiple.toFixed(2)}x implied)
- Data Provenance: ${sourcesSummary}${cm.sourceCoverageNote ? ` · ${cm.sourceCoverageNote}` : ''}${cm.sourceDisagreementNote ? ` · SOURCE SPREAD FLAG: ${cm.sourceDisagreementNote}` : ''}
- Renter Density: ${result.renterDensityPercent}% Renter Density
- Occupancy / Rent-to-Revenue: ${input.dealStructure === 'business_and_real_estate' ? 'Owner-Occupied Real Estate (Operating SDE valued after market rent; Building valued separately via NOI/Cap Rate)' : `${result.rentToRevenuePct.toFixed(1)}% of Gross (Target <= 20%)`}
- Utilities-to-Revenue Ratio: ${input.annualUtilities > 0 ? `${result.utilityToRevenuePct.toFixed(1)}% (${result.utilityBenchmarkTier})` : 'Not provided'}
- Fleet Profile: ${result.estimatedMachineCount > 0 ? `~${result.estimatedMachineCount} machines · Est. ${result.fleetRemainingLifePct}% Remaining Useful Life · 24-Mo CapEx Haircut: ${fmtMoney(result.retoolCapexDeduction)}` : 'Not provided (machine audit owed)'}
- SBA Bankability Status: ${result.sbaBankabilityStatus} (${result.sbaBankabilityScore}/100) — ${result.sbaBankabilityHeadline}
${result.waterPhysicsAudit ? `- Water-Meter CCF Audit: ${result.waterPhysicsAudit.verifiedTurnsPerDay} TPD · Implied ${fmtMoney(result.waterPhysicsAudit.impliedAnnualGrossUsd)}/yr (${result.waterPhysicsAudit.variancePct >= 0 ? '+' : ''}${result.waterPhysicsAudit.variancePct}% vs Claimed)` : `- Water-Meter Audit: ${result.waterAuditStatusLabel}`}
${result.taxCardTieOut ? `- IRS Tax & Card Tie-Out: ${result.taxCardTieOut.summary}` : '- IRS Tax & Card Tie-Out: Not provided (Form 4506-C transcripts and processor statements requested in DD).'}

4. EVIDENCE LEDGER
What We Used:
${usedListText}
What Would Make This Stronger:
${strongerListText}

5. 10-YEAR DEBT REPAYMENT OUTLOOK (CONSERVATIVE BASE CASE)
- Cumulative 10-Year Free Cash Flow: ${fmtMoney(dossier.proFormaBase.total10YrCashFlowUsd)}
- Year-10 Ending Loan Balance: ${fmtMoney(dossier.proFormaBase.rows[9]?.endingLoanBalanceUsd ?? 0)}
- Year-10 Projected Net Equity: ${fmtMoney(dossier.proFormaBase.year10NetEquityUsd)}

[Prepared via WashBizHub Institutional Underwriting Workbench — Subject to Lender Credit Committee, MAI Appraisal (if RE), Phase I Environmental & 4506-C Verification]`;
}
