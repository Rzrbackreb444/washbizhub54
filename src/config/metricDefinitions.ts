/**
 * WashBizHub Click-Any-Number Metric Inspector Definitions & Chart Data Builders.
 *
 * Pure, side-effect-free TypeScript module consumed by both Deal Simulator Pro
 * (`/calculators`) and the `/broker` Live Deal Dossier.
 *
 * Privacy Invariant:
 * - `brokerTalkTrack` MUST strictly be `null` unless `isAdmin === true` AND
 *   `viewPerspective === 'broker_split'`. It is never returned for non-admin
 *   users or during `buyer` / `seller` screen-share calls.
 */

import type {
  BuyerSellerPricingResult,
  DealLeversState,
  DealViewPerspective,
  SyncedCleanbiLocation,
} from '../engines/active-deal-pricing';
import {
  LEASE_TERM_META,
} from '../engines/active-deal-pricing';
import { pctOfBase } from '../engines/bov-valuation-engine';
import type {
  DealSimulatorProInput,
} from '../engines/deal-simulator-pro';

export type MetricKey =
  | 'cleanbi_score'
  | 'dscr'
  | 'max_sba_offer'
  | 'target_asking_price'
  | 'sde_ebitda'
  | 'valuation_multiple'
  | 'true_cash_to_close'
  | 'rent_to_revenue'
  | 'utility_variance'
  | 'depreciated_fmv'
  | 'asset_floor'
  | 'retool_capex'
  | 'lease_horizon'
  | 'year_1_cash_flow';

export const ALL_METRIC_KEYS: readonly MetricKey[] = [
  'cleanbi_score',
  'dscr',
  'max_sba_offer',
  'target_asking_price',
  'sde_ebitda',
  'valuation_multiple',
  'true_cash_to_close',
  'rent_to_revenue',
  'utility_variance',
  'depreciated_fmv',
  'asset_floor',
  'retool_capex',
  'lease_horizon',
  'year_1_cash_flow',
] as const;

export type MetricStatusTone = 'green' | 'yellow' | 'red' | 'neutral';

export type MetricCategory =
  | 'Location'
  | 'Valuation'
  | 'Lending & Debt'
  | 'Cash Flow'
  | 'SBA Guardrails'
  | 'Equipment';

export interface MetricInspectorSnapshot {
  propertyLabel: string;
  cleanbiGrade: string;
  cleanbiScore: number | null;
  cleanbiSynced: boolean;
  askingPrice: number;
  maxSbaBankableOffer: number;
  recommendedAskingPrice: number;
  targetNegotiationPrice: number;
  valuationSpread: number;
  monthlyGrossTotal: number;
  annualGrossTotal: number;
  monthlyRent: number;
  monthlyWaterSewer: number;
  monthlyGasElectric: number;
  monthlyUtilitiesTotal: number;
  monthlyPayroll: number;
  monthlyMaintenance: number;
  monthlyOperatingOther: number;
  verifiedAnnualSde: number;
  verifiedAnnualEbitda: number;
  managerSalaryAnnual: number;
  activeValuationMode: 'sde' | 'ebitda';
  activeEarningsBasis: number;
  adjustedMultiple: number;
  adjustedEbitdaMultiple: number;
  baseMultiple: number;
  effectiveDscr: number;
  effectiveDscrTier: 'bankable' | 'borderline' | 'high_risk';
  effectiveAnnualDebtService: number;
  effectiveMonthlyDebtService: number;
  effectiveYear1NetCashFlow: number;
  effectiveMonthlyNetCashFlow: number;
  effectiveCashOnCashPercent: number;
  effectiveSbaTermYears: number;
  sbaRatePercent: number;
  downPaymentDollars: number;
  downPaymentPercent: number;
  workingCapitalReserve: number;
  estimatedSbaClosingCosts: number;
  trueCashToClose: number;
  rentToRevenuePercent: number;
  rentTone: 'green' | 'yellow' | 'red';
  utilityToRevenuePercent: number;
  utilityTone: 'green' | 'yellow' | 'red';
  utilityImpliedMonthlyGross: number;
  utilityVariancePercent: number;
  equipmentBrandLabel: string;
  equipmentAverageAgeYears: number;
  equipmentTotalMachines: number;
  equipmentReplacementCost: number;
  depreciatedEquipmentFmv: number;
  infrastructureBuildoutValue: number;
  assetFloorValue: number;
  assetFloorTriggered: boolean;
  cashFlowBusinessValuation: number;
  fiveYearRetoolCapexLiability: number;
  remainingUsefulLifeYears: number;
  leaseBandLabel: string;
  leaseEstimatedYears: number;
  realEstateIncluded: boolean;
  leaseHardStopTriggered: boolean;
  leaseTone: 'green' | 'yellow' | 'red';
}

export interface MetricInspectionContext {
  isAdmin: boolean;
  viewPerspective: DealViewPerspective;
}

export interface MetricInspectionResult {
  key: MetricKey;
  title: string;
  shortLabel: string;
  category: MetricCategory;
  liveValueDisplay: string;
  statusTone: MetricStatusTone;
  statusLabel: string;
  whatItMeans: string;
  liveFormula: string;
  formulaBreakdown: { label: string; value: string }[];
  benchmarks: {
    green: string;
    yellow: string;
    red: string;
    whyLendersCare: string;
  };
  /** STRICTLY null unless isAdmin === true && viewPerspective === 'broker_split' */
  brokerTalkTrack: string | null;
}

export interface WaterfallStepDatum {
  step: string;
  shortStep: string;
  range: [number, number];
  delta: number;
  runningAfter: number;
  kind: 'revenue' | 'expense' | 'debt' | 'net_positive' | 'net_negative';
  metricKey: MetricKey;
  detail: string;
}

export interface ExpenseDonutDatum {
  id: 'rent' | 'utilities' | 'operating_debt' | 'net_margin';
  label: string;
  value: number;
  actualPercent: number;
  monthlyDollars: number;
  color: string;
  statusTone: MetricStatusTone;
  guardrailNote: string;
  metricKey: MetricKey;
}

export function fmtUsd(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(safe));
}

export function fmtSignedUsd(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  if (safe < 0) {
    return `-${fmtUsd(Math.abs(safe))}`;
  }
  return fmtUsd(safe);
}

/**
 * Strict privacy gate for Nick's private call talk track.
 * NEVER returns true for non-admin users or during Buyer / Seller screen-shares.
 */
export function canShowBrokerTalkTrack(
  isAdmin: boolean,
  viewPerspective: DealViewPerspective
): boolean {
  return isAdmin === true && viewPerspective === 'broker_split';
}

export interface BuildMetricSnapshotArgs {
  syncedLocation: SyncedCleanbiLocation | null;
  simProInput: DealSimulatorProInput;
  pricing: BuyerSellerPricingResult;
  levers: DealLeversState;
  workingCapitalReserve: number;
}

export function buildMetricSnapshot({
  syncedLocation,
  simProInput,
  pricing,
  levers,
  workingCapitalReserve,
}: BuildMetricSnapshotArgs): MetricInspectorSnapshot {
  const realEstateIncluded = pricing.guardrails.leaseHardStop.realEstateIncluded;
  const monthlyGrossTotal = Math.max(
    0,
    Math.round(simProInput.monthlyGrossRevenue + simProInput.wdfMonthlyRevenue)
  );
  const annualGrossTotal = monthlyGrossTotal * 12;
  const monthlyRent = realEstateIncluded
    ? 0
    : Math.max(0, Math.round(simProInput.monthlyRent));
  const monthlyWaterSewer = Math.max(0, Math.round(simProInput.monthlyWaterSewerBill));
  const monthlyGasElectric = Math.max(0, Math.round(simProInput.monthlyGasElectricBill));
  const monthlyUtilitiesTotal = monthlyWaterSewer + monthlyGasElectric;
  const monthlyPayroll = Math.max(0, Math.round(simProInput.monthlyPayroll));
  const monthlyMaintenance = Math.max(
    0,
    Math.round(monthlyGrossTotal * (simProInput.maintenancePercentOfGross / 100))
  );

  const activeEarningsBasis =
    pricing.activeValuationMode === 'ebitda'
      ? Math.round(pricing.verifiedAnnualEbitda)
      : Math.round(pricing.verifiedAnnualSde);

  const monthlyEarnings = Math.round(activeEarningsBasis / 12);
  // Capture payroll + maintenance + insurance/misc/manager salary cleanly so the waterfall reconciles exactly to NOI/earnings.
  const rawKnownOpEx = monthlyRent + monthlyUtilitiesTotal + monthlyPayroll + monthlyMaintenance;
  const impliedTotalOpEx = Math.max(0, monthlyGrossTotal - monthlyEarnings);
  const miscOpEx = Math.max(0, impliedTotalOpEx - rawKnownOpEx);
  const monthlyOperatingOther = monthlyPayroll + monthlyMaintenance + miscOpEx;

  const leaseMeta = LEASE_TERM_META[levers.leaseTerm];
  const eq = pricing.equipmentValuation;
  const { rentToRevenue, utilityReality, trueCashToClose, leaseHardStop } = pricing.guardrails;

  const leaseTone: 'green' | 'yellow' | 'red' = realEstateIncluded
    ? 'green'
    : leaseHardStop.triggered
      ? 'red'
      : leaseHardStop.remainingLeaseYears >= 12
        ? 'green'
        : 'yellow';

  return {
    propertyLabel:
      syncedLocation?.address || simProInput.propertyLabel || 'Active Laundromat Scenario',
    cleanbiGrade: syncedLocation ? syncedLocation.grade : levers.cleanbiBand,
    cleanbiScore: syncedLocation ? syncedLocation.score : null,
    cleanbiSynced: Boolean(syncedLocation),
    askingPrice: Math.round(simProInput.askingPrice),
    maxSbaBankableOffer: Math.round(pricing.maxSbaBankableOffer),
    recommendedAskingPrice: Math.round(pricing.recommendedAskingPrice),
    targetNegotiationPrice: Math.round(pricing.targetNegotiationPrice),
    valuationSpread: Math.round(pricing.valuationSpread),
    monthlyGrossTotal,
    annualGrossTotal,
    monthlyRent,
    monthlyWaterSewer,
    monthlyGasElectric,
    monthlyUtilitiesTotal,
    monthlyPayroll,
    monthlyMaintenance,
    monthlyOperatingOther,
    verifiedAnnualSde: Math.round(pricing.verifiedAnnualSde),
    verifiedAnnualEbitda: Math.round(pricing.verifiedAnnualEbitda),
    managerSalaryAnnual: Math.round(simProInput.managerSalaryAnnual),
    activeValuationMode: pricing.activeValuationMode,
    activeEarningsBasis,
    adjustedMultiple: pricing.adjustedMultiple,
    adjustedEbitdaMultiple: pricing.adjustedEbitdaMultiple,
    baseMultiple: pricing.baseMultiple,
    effectiveDscr: pricing.effectiveDscr,
    effectiveDscrTier: pricing.effectiveDscrTier,
    effectiveAnnualDebtService: Math.round(pricing.effectiveAnnualDebtService),
    effectiveMonthlyDebtService: Math.round(pricing.effectiveMonthlyDebtService),
    effectiveYear1NetCashFlow: Math.round(pricing.effectiveYear1NetCashFlow),
    effectiveMonthlyNetCashFlow: Math.round(pricing.effectiveYear1NetCashFlow / 12),
    effectiveCashOnCashPercent: pricing.effectiveCashOnCashPercent,
    effectiveSbaTermYears: pricing.effectiveSbaTermYears,
    sbaRatePercent: simProInput.sbaRatePercent,
    downPaymentDollars: Math.round(trueCashToClose.downPayment),
    downPaymentPercent: simProInput.downPaymentPercent,
    workingCapitalReserve: Math.round(workingCapitalReserve),
    estimatedSbaClosingCosts: Math.round(
      trueCashToClose.sbaGuaranteeFee + trueCashToClose.estimatedClosingCosts
    ),
    trueCashToClose: Math.round(pricing.effectiveTrueCashToClose),
    rentToRevenuePercent: rentToRevenue.ratioPercent,
    rentTone: rentToRevenue.tone,
    utilityToRevenuePercent: utilityReality.utilityToRevenuePercent,
    utilityTone: utilityReality.tone,
    utilityImpliedMonthlyGross: Math.round(utilityReality.impliedMonthlyGross),
    utilityVariancePercent: utilityReality.impliedRevenueVariancePercent,
    equipmentBrandLabel: eq.brand.label,
    equipmentAverageAgeYears: eq.averageAgeYears,
    equipmentTotalMachines: eq.totalMachines,
    equipmentReplacementCost: Math.round(eq.totalReplacementCost),
    depreciatedEquipmentFmv: Math.round(eq.depreciatedEquipmentFmv),
    infrastructureBuildoutValue: Math.round(eq.infrastructureBuildoutValue),
    assetFloorValue: Math.round(eq.assetFloorValue),
    assetFloorTriggered: pricing.assetFloorTriggered,
    cashFlowBusinessValuation: Math.round(pricing.cashFlowBusinessValuation),
    fiveYearRetoolCapexLiability: Math.round(eq.fiveYearRetoolCapexLiability),
    remainingUsefulLifeYears: eq.remainingUsefulLifeYears,
    leaseBandLabel: leaseMeta.label,
    leaseEstimatedYears: leaseHardStop.remainingLeaseYears,
    realEstateIncluded,
    leaseHardStopTriggered: leaseHardStop.triggered,
    leaseTone,
  };
}

/**
 * Resolves the complete 4-block Metric Inspector payload for any of the 14 metric keys
 * using the live ActiveDealContext snapshot.
 */
export function resolveMetricInspection(
  key: MetricKey,
  s: MetricInspectorSnapshot,
  ctx: MetricInspectionContext
): MetricInspectionResult {
  const showBroker = canShowBrokerTalkTrack(ctx.isAdmin, ctx.viewPerspective);
  const maybeTrack = (script: string): string | null => (showBroker ? script : null);

  switch (key) {
    case 'cleanbi_score': {
      const scoreNum = s.cleanbiScore;
      const tone: MetricStatusTone =
        scoreNum !== null
          ? scoreNum >= 80
            ? 'green'
            : scoreNum >= 65
              ? 'yellow'
              : 'red'
          : s.cleanbiGrade.startsWith('A')
            ? 'green'
            : s.cleanbiGrade.startsWith('B')
              ? 'yellow'
              : 'red';
      const statusLabel =
        tone === 'green'
          ? 'Prime Location Tier'
          : tone === 'yellow'
            ? 'Solid / Mid-Market'
            : 'Needs Turnaround Edge';
      const liveValueDisplay =
        scoreNum !== null ? `Grade ${s.cleanbiGrade} (${scoreNum}/100)` : `Grade ${s.cleanbiGrade} Band`;

      return {
        key,
        title: 'CLEANBI™ Location Score',
        shortLabel: 'CLEANBI™ Score',
        category: 'Location',
        liveValueDisplay,
        statusTone: tone,
        statusLabel,
        whatItMeans:
          'CLEANBI™ is WashBizHub’s 0–100 proprietary site-quality grade combining 1–5 mile competitor saturation, renter density, median household income, and street visibility.',
        liveFormula: s.cleanbiSynced && scoreNum !== null
          ? `Synced Address (${s.propertyLabel}) → Composite Score ${scoreNum}/100 = Grade ${s.cleanbiGrade} → Anchors valuation multiple at ${s.adjustedMultiple.toFixed(2)}x.`
          : `Scenario Tier Override (${s.cleanbiGrade} Band) → Base SDE Multiple ${s.baseMultiple.toFixed(2)}x → Adjusted ${s.adjustedMultiple.toFixed(2)}x (Run address grade to lock live GPS score).`,
        formulaBreakdown: [
          { label: 'Active Grade', value: `Grade ${s.cleanbiGrade}` },
          { label: 'Composite Score', value: scoreNum !== null ? `${scoreNum} / 100` : 'Scenario Band' },
          { label: 'Multiple Impact', value: `${s.adjustedMultiple.toFixed(2)}x SDE` },
        ],
        benchmarks: {
          green: '80–100 (Grade A / A+): High renter density, low rival saturation, commands premium 4.5x–5.5x multiples.',
          yellow: '65–79 (Grade B / B+): Stable neighborhood demand; bankable when rent ≤ 20% and machines are modern.',
          red: 'Below 65 (Grade C / D): Heavy competition or weak renter base; requires steep price discount or turnaround floor.',
          whyLendersCare:
            'SBA 7(a) credit committees review local demographic stability and competitor density to verify that historical turns-per-day will survive post-closing.',
        },
        brokerTalkTrack: maybeTrack(
          scoreNum !== null
            ? `This site scored a ${scoreNum}/100 (Grade ${s.cleanbiGrade}) on CLEANBI™, which directly justifies why the market supports a ${s.adjustedMultiple.toFixed(2)}x multiple here.`
            : `We’re modeling this as a Grade ${s.cleanbiGrade} territory at ${s.adjustedMultiple.toFixed(2)}x — let’s pull the exact street address into CLEANBI™ to lock the live score.`
        ),
      };
    }

    case 'dscr': {
      const tone: MetricStatusTone =
        s.effectiveDscrTier === 'bankable'
          ? 'green'
          : s.effectiveDscrTier === 'borderline'
            ? 'yellow'
            : 'red';
      const statusLabel =
        tone === 'green'
          ? 'SBA Bankable (≥ 1.25x)'
          : tone === 'yellow'
            ? 'Borderline (1.15x–1.24x)'
            : 'Below SBA Floor (< 1.15x)';

      return {
        key,
        title: 'SBA 7(a) Debt Service Coverage Ratio (DSCR)',
        shortLabel: 'SBA DSCR',
        category: 'Lending & Debt',
        liveValueDisplay: `${s.effectiveDscr.toFixed(2)}x`,
        statusTone: tone,
        statusLabel,
        whatItMeans:
          'DSCR measures how many times over the store’s verified annual cash flow covers all proposed loan payments (SBA 7(a), seller note, and retool financing).',
        liveFormula: `${fmtUsd(s.activeEarningsBasis)} Annual ${s.activeValuationMode === 'ebitda' ? 'EBITDA' : 'SDE'} ÷ ${fmtUsd(s.effectiveAnnualDebtService)} Annual Debt Service = ${s.effectiveDscr.toFixed(2)}x DSCR`,
        formulaBreakdown: [
          {
            label: `Verified Annual ${s.activeValuationMode === 'ebitda' ? 'EBITDA' : 'SDE'}`,
            value: fmtUsd(s.activeEarningsBasis),
          },
          { label: 'Annual Debt Service', value: `${fmtUsd(s.effectiveAnnualDebtService)}/yr` },
          { label: 'Monthly Debt Service', value: `${fmtUsd(s.effectiveMonthlyDebtService)}/mo` },
          { label: 'Active SBA Term / Rate', value: `${s.effectiveSbaTermYears} yrs @ ${s.sbaRatePercent.toFixed(2)}%` },
        ],
        benchmarks: {
          green: '≥ 1.25x DSCR: Passes SBA 7(a) standard underwriting floor (1.35x+ gets fastest credit approval).',
          yellow: '1.15x – 1.24x DSCR: Tight coverage; lenders typically demand price reduction, higher down payment, or 24-month seller standby.',
          red: '< 1.15x DSCR: Unbankable at current asking price — deal fails cash-flow coverage and must be repriced.',
          whyLendersCare:
            'SBA SOP rules require at least 1.15x historical global coverage and most commercial laundromat lenders enforce a hard 1.25x minimum on the subject store.',
        },
        brokerTalkTrack: maybeTrack(
          s.effectiveDscr >= 1.25
            ? `At ${fmtUsd(s.askingPrice)}, the store clears a ${s.effectiveDscr.toFixed(2)}x DSCR — comfortably above the 1.25x SBA bankability threshold with ${fmtUsd(s.effectiveYear1NetCashFlow)} left in Year-1 cash flow.`
            : `At ${fmtUsd(s.askingPrice)}, DSCR compresses to ${s.effectiveDscr.toFixed(2)}x, which won’t clear an SBA 1.25x committee — bringing the offer near ${fmtUsd(s.maxSbaBankableOffer)} makes it bankable.`
        ),
      };
    }

    case 'max_sba_offer': {
      const gap = s.askingPrice - s.maxSbaBankableOffer;
      const tone: MetricStatusTone = gap <= 0 ? 'green' : gap <= s.maxSbaBankableOffer * 0.12 ? 'yellow' : 'red';
      const statusLabel =
        gap <= 0
          ? 'Ask Clears SBA Cap'
          : gap <= s.maxSbaBankableOffer * 0.12
            ? 'Negotiable Spread'
            : 'Overpriced vs. SBA Math';

      return {
        key,
        title: 'Max SBA-Bankable Offer',
        shortLabel: 'Max SBA Offer',
        category: 'Valuation',
        liveValueDisplay: fmtUsd(s.maxSbaBankableOffer),
        statusTone: tone,
        statusLabel,
        whatItMeans:
          'The highest purchase price an SBA 7(a) lender can finance while preserving a minimum 1.25x DSCR under your exact down payment, interest rate, and amortization term.',
        liveFormula: `${fmtUsd(s.activeEarningsBasis)} Annual Earnings ÷ 1.25x Min DSCR = ${fmtUsd(Math.round(s.activeEarningsBasis / 1.25))}/yr Max Debt Service → Supports ${fmtUsd(s.maxSbaBankableOffer)} Max Offer (${s.downPaymentPercent}% down, ${s.effectiveSbaTermYears}yr @ ${s.sbaRatePercent.toFixed(2)}%)`,
        formulaBreakdown: [
          { label: 'Max SBA-Bankable Offer', value: fmtUsd(s.maxSbaBankableOffer) },
          { label: 'Current Asking Price', value: fmtUsd(s.askingPrice) },
          { label: 'Ask vs. Bankable Gap', value: gap >= 0 ? `+${fmtUsd(gap)} above cap` : `${fmtUsd(Math.abs(gap))} below cap` },
          { label: 'Target Negotiation Anchor', value: fmtUsd(s.targetNegotiationPrice) },
        ],
        benchmarks: {
          green: 'Asking Price ≤ Max SBA Offer: Buyer can secure institutional SBA debt without extra equity injection.',
          yellow: 'Asking Price 1%–12% above Max SBA Offer: Bridgeable with a 10%–15% seller standby note or minor price trim.',
          red: 'Asking Price > 12% above Max SBA Offer: Requires either an all-cash buyer or major seller repricing.',
          whyLendersCare:
            'Even if a buyer loves the store, the bank will cap loan proceeds strictly at the debt service supported by verified tax-return cash flow.',
        },
        brokerTalkTrack: maybeTrack(
          `Based on ${fmtUsd(s.activeEarningsBasis)} in verified earnings at ${s.sbaRatePercent.toFixed(2)}% over ${s.effectiveSbaTermYears} years, an SBA bank tops out at ${fmtUsd(s.maxSbaBankableOffer)} — that’s our concrete ceiling for the LOI.`
        ),
      };
    }

    case 'target_asking_price': {
      const tone: MetricStatusTone = s.assetFloorTriggered ? 'yellow' : 'green';
      const statusLabel = s.assetFloorTriggered ? 'Asset-Floor Anchored' : 'Cash-Flow Anchored';

      return {
        key,
        title: 'Target Asking Price (Broker Opinion of Value)',
        shortLabel: 'Target Asking Price',
        category: 'Valuation',
        liveValueDisplay: fmtUsd(s.recommendedAskingPrice),
        statusTone: tone,
        statusLabel,
        whatItMeans:
          'Recommended market listing price calculated from verified store earnings multiplied by the CLEANBI™ + lease + equipment adjusted multiple (or the Asset Floor on turnaround stores).',
        liveFormula: s.assetFloorTriggered
          ? `Asset Floor Triggered: Cash-Flow Value (${fmtUsd(s.cashFlowBusinessValuation)}) < Asset Floor (${fmtUsd(s.assetFloorValue)}) → Anchored to ${fmtUsd(s.recommendedAskingPrice)}`
          : `${fmtUsd(s.activeEarningsBasis)} Verified ${s.activeValuationMode === 'ebitda' ? 'EBITDA' : 'SDE'} × ${(s.activeValuationMode === 'ebitda' ? s.adjustedEbitdaMultiple : s.adjustedMultiple).toFixed(2)}x Adjusted Multiple = ${fmtUsd(s.recommendedAskingPrice)}`,
        formulaBreakdown: [
          { label: 'Recommended Ask (BOV)', value: fmtUsd(s.recommendedAskingPrice) },
          { label: 'Cash-Flow Valuation', value: fmtUsd(s.cashFlowBusinessValuation) },
          { label: 'Asset / Infrastructure Floor', value: fmtUsd(s.assetFloorValue) },
          { label: 'Spread vs. Max SBA Offer', value: fmtSignedUsd(s.valuationSpread) },
        ],
        benchmarks: {
          green: 'Within 10% of Max SBA-Bankable Offer: Attracts qualified financed buyers and closes cleanly inside 90 days.',
          yellow: '10%–20% above Max SBA Offer: Requires seller financing or value-add pitch; longer days-on-market.',
          red: '> 20% above verified valuation: High risk of appraisal failure and expired listing.',
          whyLendersCare:
            'Third-party business appraisers hired by SBA lenders cross-check listing multiples against verified SDE/EBITDA comps and equipment depreciation.',
        },
        brokerTalkTrack: maybeTrack(
          `Your store’s defensible market value sits right at ${fmtUsd(s.recommendedAskingPrice)} (${s.adjustedMultiple.toFixed(2)}x on ${fmtUsd(s.verifiedAnnualSde)} SDE), giving us ${fmtSignedUsd(s.valuationSpread)} of negotiation runway against SBA buyer ceilings.`
        ),
      };
    }

    case 'sde_ebitda': {
      const marginPct = pctOfBase(s.activeEarningsBasis, s.annualGrossTotal);
      const tone: MetricStatusTone = marginPct >= 30 ? 'green' : marginPct >= 20 ? 'yellow' : 'red';
      const statusLabel =
        tone === 'green' ? 'Healthy Net Margin' : tone === 'yellow' ? 'Average Margin' : 'Compressed Margin';

      return {
        key,
        title: s.activeValuationMode === 'ebitda' ? 'Verified Annual EBITDA' : 'Verified Annual SDE',
        shortLabel: s.activeValuationMode === 'ebitda' ? 'Annual EBITDA' : 'Annual SDE',
        category: 'Cash Flow',
        liveValueDisplay: `${fmtUsd(s.activeEarningsBasis)}/yr`,
        statusTone: tone,
        statusLabel,
        whatItMeans:
          'Seller’s Discretionary Earnings (SDE) is annual pre-debt cash flow available to an active owner-operator; EBITDA deducts a replacement manager salary for absentee or institutional buyers.',
        liveFormula:
          s.activeValuationMode === 'ebitda'
            ? `${fmtUsd(s.verifiedAnnualSde)} Annual SDE − ${fmtUsd(s.managerSalaryAnnual)} Replacement Manager = ${fmtUsd(s.verifiedAnnualEbitda)} EBITDA (${marginPct.toFixed(1)}% of ${fmtUsd(s.annualGrossTotal)} gross)`
            : `${fmtUsd(s.annualGrossTotal)} Annual Gross − ${fmtUsd(s.annualGrossTotal - s.verifiedAnnualSde)} Annual Operating Expenses = ${fmtUsd(s.verifiedAnnualSde)} SDE (${marginPct.toFixed(1)}% margin)`,
        formulaBreakdown: [
          { label: 'Annual Gross Revenue', value: `${fmtUsd(s.annualGrossTotal)}/yr` },
          { label: 'Verified Annual SDE', value: `${fmtUsd(s.verifiedAnnualSde)}/yr` },
          { label: 'Verified Annual EBITDA', value: `${fmtUsd(s.verifiedAnnualEbitda)}/yr` },
          { label: 'Earnings Margin', value: `${marginPct.toFixed(1)}%` },
        ],
        benchmarks: {
          green: '30%–45%+ SDE Margin: Well-run self-serve laundromat with controlled rent (≤ 20%) and modern utility-efficient fleet.',
          yellow: '20%–29% SDE Margin: Typical for fully attended or high-WDF payroll stores; verify labor efficiency.',
          red: '< 20% SDE Margin: Rent, payroll, or water leaks are eroding owner cash flow.',
          whyLendersCare:
            'Every $1 of verified SDE/EBITDA multiplies into $3.50–$5.50 of enterprise value and directly determines maximum SBA loan eligibility.',
        },
        brokerTalkTrack: maybeTrack(
          `After rent, utilities, payroll, and maintenance, the store nets ${fmtUsd(s.verifiedAnnualSde)} in annual SDE (${fmtUsd(s.verifiedAnnualEbitda)} EBITDA if run absentee) — a ${marginPct.toFixed(1)}% operating margin.`
        ),
      };
    }

    case 'valuation_multiple': {
      const activeMult =
        s.activeValuationMode === 'ebitda' ? s.adjustedEbitdaMultiple : s.adjustedMultiple;
      const tone: MetricStatusTone = activeMult >= 4.0 ? 'green' : activeMult >= 3.0 ? 'yellow' : 'red';
      const statusLabel =
        activeMult >= 4.5
          ? 'Premium Multiple'
          : activeMult >= 3.5
            ? 'Core Market Multiple'
            : 'Discounted / Risk-Adjusted';

      return {
        key,
        title: `Adjusted ${s.activeValuationMode === 'ebitda' ? 'EBITDA' : 'SDE'} Valuation Multiple`,
        shortLabel: 'Valuation Multiple',
        category: 'Valuation',
        liveValueDisplay: `${activeMult.toFixed(2)}x`,
        statusTone: tone,
        statusLabel,
        whatItMeans:
          'The multiplier applied to annual earnings to establish market value, dynamically adjusted for CLEANBI™ grade, remaining lease length, equipment age, and real-estate/operational quality.',
        liveFormula: `Base Grade ${s.cleanbiGrade} Multiple (${s.baseMultiple.toFixed(2)}x) + Lease/Fleet/Ops Adjustments = ${activeMult.toFixed(2)}x → ${fmtUsd(s.activeEarningsBasis)} × ${activeMult.toFixed(2)}x = ${fmtUsd(s.cashFlowBusinessValuation)}`,
        formulaBreakdown: [
          { label: 'Base Grade Multiple', value: `${s.baseMultiple.toFixed(2)}x` },
          { label: 'Adjusted SDE Multiple', value: `${s.adjustedMultiple.toFixed(2)}x` },
          { label: 'Adjusted EBITDA Multiple', value: `${s.adjustedEbitdaMultiple.toFixed(2)}x` },
          { label: 'Implied Ask Multiple', value: s.activeEarningsBasis > 0 ? `${(s.askingPrice / s.activeEarningsBasis).toFixed(2)}x` : 'N/A' },
        ],
        benchmarks: {
          green: '3.5x – 5.0x SDE (4.5x – 6.0x EBITDA): Modern fleet, 10+ year lease, Grade A/B location, verifiable POS/card revenue.',
          yellow: '2.5x – 3.4x SDE: Mid-life machines (7–12 yrs), shorter lease, or coin-only verification discount.',
          red: '< 2.5x SDE or > 5.5x SDE: Below 2.5x signals turnaround/retool distress; above 5.5x rarely appraises without real estate.',
          whyLendersCare:
            'SBA lenders verify that the purchase multiple aligns with national laundromat transaction comps (IBBA / PeerComps) to protect collateral coverage.',
        },
        brokerTalkTrack: maybeTrack(
          `We’re anchoring at ${activeMult.toFixed(2)}x — right in line with ${s.equipmentBrandLabel} stores carrying a ${s.leaseBandLabel} lease and Grade ${s.cleanbiGrade} demographics.`
        ),
      };
    }

    case 'true_cash_to_close': {
      const pctOfAsk = s.askingPrice > 0 ? (s.trueCashToClose / s.askingPrice) * 100 : 0;
      const tone: MetricStatusTone = pctOfAsk <= 28 ? 'green' : pctOfAsk <= 40 ? 'yellow' : 'red';
      const statusLabel =
        pctOfAsk <= 28 ? 'Capital Efficient' : pctOfAsk <= 40 ? 'Standard Liquidity' : 'Heavy Equity Required';

      return {
        key,
        title: 'True Cash to Close',
        shortLabel: 'True Cash to Close',
        category: 'Lending & Debt',
        liveValueDisplay: fmtUsd(s.trueCashToClose),
        statusTone: tone,
        statusLabel,
        whatItMeans:
          'Total liquid cash the buyer must bring to closing — not just the down payment, but also SBA guarantee/packaging closing costs (~4.5%) and post-close working capital reserves.',
        liveFormula: `${fmtUsd(s.downPaymentDollars)} Down (${s.downPaymentPercent}%) + ${fmtUsd(s.estimatedSbaClosingCosts)} Est. SBA Closing + ${fmtUsd(s.workingCapitalReserve)} Working Capital = ${fmtUsd(s.trueCashToClose)}`,
        formulaBreakdown: [
          { label: `Buyer Down Payment (${s.downPaymentPercent}%)`, value: fmtUsd(s.downPaymentDollars) },
          { label: 'Est. SBA Fees & Closing (~4.5%)', value: fmtUsd(s.estimatedSbaClosingCosts) },
          { label: 'Working Capital / Change Reserve', value: fmtUsd(s.workingCapitalReserve) },
          { label: 'Total Liquid Cash Needed', value: fmtUsd(s.trueCashToClose) },
        ],
        benchmarks: {
          green: '15% – 28% of Purchase Price: Standard SBA 7(a) 10%–20% equity injection plus closing & working capital.',
          yellow: '29% – 40% of Purchase Price: Higher buyer down payment or elevated working capital buffer.',
          red: '> 40% of Purchase Price: Limits buyer pool unless seller financing reduces upfront cash requirement.',
          whyLendersCare:
            'SBA lenders verify 60 days of seasoned bank statements covering both the equity injection AND post-closing liquidity so the store can absorb utility deposits and repairs on Day 1.',
        },
        brokerTalkTrack: maybeTrack(
          `Don’t budget only the ${fmtUsd(s.downPaymentDollars)} down payment — once we include ${fmtUsd(s.estimatedSbaClosingCosts)} in SBA closing fees and a ${fmtUsd(s.workingCapitalReserve)} operating reserve, plan on ${fmtUsd(s.trueCashToClose)} liquid to close smoothly.`
        ),
      };
    }

    case 'rent_to_revenue': {
      const statusLabel = s.realEstateIncluded
        ? 'Real Estate Included (0% Rent)'
        : s.rentTone === 'green'
          ? 'Healthy (≤ 20%)'
          : s.rentTone === 'yellow'
            ? 'Watch Zone (20%–25%)'
            : 'Red Flag (> 25%)';

      return {
        key,
        title: 'Rent-to-Revenue Ratio',
        shortLabel: 'Rent-to-Rev',
        category: 'SBA Guardrails',
        liveValueDisplay: s.realEstateIncluded ? 'Owned RE (0%)' : `${s.rentToRevenuePercent.toFixed(1)}%`,
        statusTone: s.realEstateIncluded ? 'green' : s.rentTone,
        statusLabel,
        whatItMeans:
          'Percentage of total monthly gross revenue consumed by Base Rent plus NNN / CAM / Property Tax charges. It is the single biggest fixed-cost killer in laundromat acquisitions.',
        liveFormula: s.realEstateIncluded
          ? `Real Estate Included → $0/mo Third-Party Rent ÷ ${fmtUsd(s.monthlyGrossTotal)}/mo Gross = 0.0%`
          : `${fmtUsd(s.monthlyRent)}/mo Base+NNN Rent ÷ ${fmtUsd(s.monthlyGrossTotal)}/mo Gross Revenue = ${s.rentToRevenuePercent.toFixed(1)}%`,
        formulaBreakdown: [
          { label: 'Monthly Base + NNN Rent', value: s.realEstateIncluded ? '$0 (Owned)' : `${fmtUsd(s.monthlyRent)}/mo` },
          { label: 'Monthly Gross Revenue', value: `${fmtUsd(s.monthlyGrossTotal)}/mo` },
          { label: 'Rent-to-Revenue %', value: s.realEstateIncluded ? '0.0%' : `${s.rentToRevenuePercent.toFixed(1)}%` },
          { label: '20% Guardrail Rent Ceiling', value: `${fmtUsd(Math.round(s.monthlyGrossTotal * 0.2))}/mo` },
        ],
        benchmarks: {
          green: '≤ 20% of Gross Revenue: Gold-standard laundromat occupancy ratio; protects cash flow during slow quarters.',
          yellow: '20.1% – 25.0% of Gross Revenue: Manageable only with high vend prices or strong WDF growth upside.',
          red: '> 25.0% of Gross Revenue: High default risk; SBA underwriters frequently reject or require landlord rent relief.',
          whyLendersCare:
            'Unlike utilities or payroll, rent never scales down when volume dips — high rent ratios rapidly push DSCR below 1.25x during seasonal slowdowns.',
        },
        brokerTalkTrack: maybeTrack(
          s.realEstateIncluded
            ? `Because real estate is included here, we completely eliminate landlord rent risk and unlock 25-year SBA amortization.`
            : s.rentToRevenuePercent <= 20
              ? `Rent is ${s.rentToRevenuePercent.toFixed(1)}% of gross (${fmtUsd(s.monthlyRent)}/mo on ${fmtUsd(s.monthlyGrossTotal)}/mo) — safely under the 20% bankability guardrail.`
              : `Rent is running ${s.rentToRevenuePercent.toFixed(1)}% of gross — above the 20% guardrail — so we either need a landlord concession or a vend-price plan before locking the LOI.`
        ),
      };
    }

    case 'utility_variance': {
      const statusLabel =
        s.utilityTone === 'green'
          ? 'Verified Range (15%–28%)'
          : s.utilityTone === 'yellow'
            ? 'Watch Variance'
            : 'Audit Flag — Verify Bills';

      return {
        key,
        title: 'Utility & Water-Bill Reality Check',
        shortLabel: 'Utility Check',
        category: 'SBA Guardrails',
        liveValueDisplay: `${s.utilityToRevenuePercent.toFixed(1)}% (${s.utilityVariancePercent >= 0 ? '+' : ''}${s.utilityVariancePercent.toFixed(1)}% var)`,
        statusTone: s.utilityTone,
        statusLabel,
        whatItMeans:
          'Audits total utilities (Water + Sewer + Gas + Electric) against the 21% laundromat industry average to detect either overstated seller cash revenue or hidden water/gas leaks.',
        liveFormula: `${fmtUsd(s.monthlyUtilitiesTotal)}/mo Total Utilities (${fmtUsd(s.monthlyWaterSewer)} W/S + ${fmtUsd(s.monthlyGasElectric)} G/E) ÷ ${fmtUsd(s.monthlyGrossTotal)}/mo Gross = ${s.utilityToRevenuePercent.toFixed(1)}% · Implied Gross @ 21% = ${fmtUsd(s.utilityImpliedMonthlyGross)}/mo`,
        formulaBreakdown: [
          { label: 'Water + Sewer / Mo', value: fmtUsd(s.monthlyWaterSewer) },
          { label: 'Gas + Electric / Mo', value: fmtUsd(s.monthlyGasElectric) },
          { label: 'Utility % of Gross', value: `${s.utilityToRevenuePercent.toFixed(1)}% (21% avg)` },
          { label: 'Water-Implied Monthly Gross', value: `${fmtUsd(s.utilityImpliedMonthlyGross)}/mo` },
        ],
        benchmarks: {
          green: '15% – 28% of Gross Revenue (~21% benchmark): Water & gas consumption aligns cleanly with claimed revenue.',
          yellow: '12% – 14.9% or 28.1% – 33%: Could indicate either high WDF mix, expensive municipal water rates, or under-priced vends.',
          red: '< 12% (Suspiciously low — verify cash claims!) or > 33% (Severe leak, older inefficient fleet, or unadjusted vend pricing).',
          whyLendersCare:
            'Because cash coin income can be overstated on P&Ls, lenders and experienced brokers use municipal water bills as an objective meter of actual wash cycles.',
        },
        brokerTalkTrack: maybeTrack(
          s.utilityTone === 'green'
            ? `Utilities are right at ${s.utilityToRevenuePercent.toFixed(1)}% of gross (${fmtUsd(s.monthlyUtilitiesTotal)}/mo), which cross-verifies the seller’s ${fmtUsd(s.monthlyGrossTotal)}/mo revenue claim.`
            : `Utilities sit at ${s.utilityToRevenuePercent.toFixed(1)}% of gross versus the 21% benchmark (${fmtUsd(s.utilityImpliedMonthlyGross)}/mo implied) — we need 12 months of municipal water bills before releasing contingencies.`
        ),
      };
    }

    case 'depreciated_fmv': {
      const residualPct =
        s.equipmentReplacementCost > 0
          ? (s.depreciatedEquipmentFmv / s.equipmentReplacementCost) * 100
          : 0;
      const tone: MetricStatusTone = residualPct >= 45 ? 'green' : residualPct >= 25 ? 'yellow' : 'red';
      const statusLabel =
        tone === 'green' ? 'Strong Fleet Residual' : tone === 'yellow' ? 'Mid-Life Fleet' : 'Near Salvage Value';

      return {
        key,
        title: 'Depreciated Equipment Fair Market Value (FMV)',
        shortLabel: 'Depreciated FMV',
        category: 'Equipment',
        liveValueDisplay: fmtUsd(s.depreciatedEquipmentFmv),
        statusTone: tone,
        statusLabel,
        whatItMeans:
          'Standalone depreciated resale value of the washers and dryers calculated via brand-specific commercial declining-balance curves, average fleet age, and condition.',
        liveFormula: `${s.equipmentTotalMachines} ${s.equipmentBrandLabel} Machines (${fmtUsd(s.equipmentReplacementCost)} New Replacement) @ ${s.equipmentAverageAgeYears} yrs avg → ${residualPct.toFixed(0)}% Residual = ${fmtUsd(s.depreciatedEquipmentFmv)} FMV`,
        formulaBreakdown: [
          { label: 'Commercial Brand', value: s.equipmentBrandLabel },
          { label: 'New Replacement Cost', value: fmtUsd(s.equipmentReplacementCost) },
          { label: 'Depreciated Fleet FMV', value: fmtUsd(s.depreciatedEquipmentFmv) },
          { label: 'Est. Remaining Useful Life', value: `${s.remainingUsefulLifeYears.toFixed(1)} yrs` },
        ],
        benchmarks: {
          green: '≥ 45% of Replacement Cost (0–6 yrs): Modern high-efficiency fleet (Speed Queen/Dexter/Girbau) with low repair drag.',
          yellow: '25% – 44% of Replacement Cost (7–12 yrs): Mid-life commercial iron; budget phased bearing/inverter maintenance.',
          red: '< 25% of Replacement Cost (13+ yrs): End-of-life salvage floor (12% min); price must reflect upcoming retool CapEx.',
          whyLendersCare:
            'SBA collateral analysts never double-count equipment FMV on top of SDE multiples — they check FMV to verify collateral coverage and remaining machine life vs. loan term.',
        },
        brokerTalkTrack: maybeTrack(
          `The ${s.equipmentTotalMachines}-machine ${s.equipmentBrandLabel} fleet carries ${fmtUsd(s.depreciatedEquipmentFmv)} in depreciated FMV (${residualPct.toFixed(0)}% of ${fmtUsd(s.equipmentReplacementCost)} new) — remember we never stack that on top of cash-flow multiples.`
        ),
      };
    }

    case 'asset_floor': {
      const tone: MetricStatusTone = s.assetFloorTriggered ? 'yellow' : 'green';
      const statusLabel = s.assetFloorTriggered
        ? 'Asset Floor Active (Turnaround)'
        : 'Cash-Flow Above Floor';

      return {
        key,
        title: 'Asset / Infrastructure Floor (No Double-Counting Rule)',
        shortLabel: 'Asset Floor',
        category: 'Equipment',
        liveValueDisplay: fmtUsd(s.assetFloorValue),
        statusTone: tone,
        statusLabel,
        whatItMeans:
          'The turnaround downside valuation floor combining Depreciated Equipment FMV plus existing leasehold plumbing, gas, drain, and electrical buildout value.',
        liveFormula: `${fmtUsd(s.depreciatedEquipmentFmv)} Depreciated FMV + ${fmtUsd(s.infrastructureBuildoutValue)} Leasehold Buildout = ${fmtUsd(s.assetFloorValue)} Floor (vs. ${fmtUsd(s.cashFlowBusinessValuation)} Cash-Flow Value)`,
        formulaBreakdown: [
          { label: 'Depreciated Equipment FMV', value: fmtUsd(s.depreciatedEquipmentFmv) },
          { label: 'Plumbing/Gas/Elec Buildout', value: fmtUsd(s.infrastructureBuildoutValue) },
          { label: 'Total Asset Floor', value: fmtUsd(s.assetFloorValue) },
          { label: 'Cash-Flow Valuation', value: fmtUsd(s.cashFlowBusinessValuation) },
        ],
        benchmarks: {
          green: 'Cash-Flow Value > Asset Floor: Store trades strictly on SDE/EBITDA multiple (no double-counting equipment).',
          yellow: 'Cash-Flow Value ≤ Asset Floor: Turnaround / Zombie Store pricing — buyer pays for installed iron + infrastructure.',
          red: 'Asking Price > Asset Floor on Negative-Cash-Flow Store: Unjustified goodwill premium; walk away or reprice to floor.',
          whyLendersCare:
            'Lenders use the Asset Floor to establish liquidation collateral value and enforce discipline against sellers trying to charge both a 4x multiple AND full equipment value.',
        },
        brokerTalkTrack: maybeTrack(
          s.assetFloorTriggered
            ? `Cash-flow value (${fmtUsd(s.cashFlowBusinessValuation)}) sits below the ${fmtUsd(s.assetFloorValue)} asset floor, so we’re pricing this transparently as a turnaround buildout play.`
            : `Cash-flow valuation (${fmtUsd(s.cashFlowBusinessValuation)}) comfortably clears the ${fmtUsd(s.assetFloorValue)} asset floor — confirming clean cash-flow pricing with zero equipment double-counting.`
        ),
      };
    }

    case 'retool_capex': {
      const tone: MetricStatusTone =
        s.fiveYearRetoolCapexLiability === 0
          ? 'green'
          : s.fiveYearRetoolCapexLiability <= 125_000
            ? 'yellow'
            : 'red';
      const statusLabel =
        tone === 'green'
          ? 'Low Near-Term Retool'
          : tone === 'yellow'
            ? 'Partial Retool Exposure'
            : 'Major Retool Liability';

      return {
        key,
        title: '5-Year Retool CapEx Liability',
        shortLabel: '5-Yr Retool CapEx',
        category: 'Equipment',
        liveValueDisplay: fmtUsd(s.fiveYearRetoolCapexLiability),
        statusTone: tone,
        statusLabel,
        whatItMeans:
          'Estimated capital expenditure required within the next 5 years to replace aging washers and dryers approaching the end of their commercial useful life.',
        liveFormula: `${s.equipmentBrandLabel} Avg Age ${s.equipmentAverageAgeYears} yrs (${s.remainingUsefulLifeYears.toFixed(1)} yrs remaining life) on ${fmtUsd(s.equipmentReplacementCost)} Fleet → ${fmtUsd(s.fiveYearRetoolCapexLiability)} Projected 5-Yr Retool`,
        formulaBreakdown: [
          { label: '5-Yr Retool Liability', value: fmtUsd(s.fiveYearRetoolCapexLiability) },
          { label: 'Average Fleet Age', value: `${s.equipmentAverageAgeYears} years` },
          { label: 'Remaining Useful Life', value: `${s.remainingUsefulLifeYears.toFixed(1)} years` },
          { label: 'Full Fleet Replacement', value: fmtUsd(s.equipmentReplacementCost) },
        ],
        benchmarks: {
          green: '$0 Liability (0–7 yr fleet): Machines should outlast the initial 5-year hold without major replacement CapEx.',
          yellow: '$1 – $125,000 (8–12 yr fleet): Plan phased replacement of high-turn washers or finance a distributor retool.',
          red: '> $125,000 (13+ yr fleet): Full retool imminent — deduct CapEx exposure from purchase price or pair with equipment financing.',
          whyLendersCare:
            'If machines fail in Year 2 of a 10-year SBA note, emergency CapEx drains cash reserves and triggers loan covenant defaults.',
        },
        brokerTalkTrack: maybeTrack(
          s.fiveYearRetoolCapexLiability > 0
            ? `With a ${s.equipmentAverageAgeYears}-year-old fleet, the buyer faces roughly ${fmtUsd(s.fiveYearRetoolCapexLiability)} in 5-year retool CapEx — we should factor that directly into our price or distributor financing.`
            : `At ${s.equipmentAverageAgeYears} years average age, this ${s.equipmentBrandLabel} fleet carries $0 near-term retool overhang, protecting Year 1–5 cash flow.`
        ),
      };
    }

    case 'lease_horizon': {
      const statusLabel = s.realEstateIncluded
        ? 'Fee Simple Real Estate'
        : s.leaseHardStopTriggered
          ? 'SBA Hard Stop (< 10 Yrs)'
          : 'SBA Lease Compliant (≥ 10 Yrs)';

      return {
        key,
        title: 'SBA 10-Year Lease Horizon Check',
        shortLabel: '10-Yr Lease',
        category: 'SBA Guardrails',
        liveValueDisplay: s.realEstateIncluded
          ? 'Owned Real Estate'
          : `${s.leaseEstimatedYears} yrs (${s.leaseBandLabel})`,
        statusTone: s.leaseTone,
        statusLabel,
        whatItMeans:
          'SBA 7(a) rules mandate that the remaining lease term plus guaranteed renewal options MUST equal or exceed the 10-year loan amortization term.',
        liveFormula: s.realEstateIncluded
          ? `Real Estate Included → No Landlord Lease Expiration Risk → Eligible for ${s.effectiveSbaTermYears}-Year SBA 7(a)/504 Amortization`
          : `Active Lease Horizon (${s.leaseBandLabel} ≈ ${s.leaseEstimatedYears} yrs) vs. ${s.effectiveSbaTermYears}-Year SBA Loan Term → ${s.leaseHardStopTriggered ? 'FAIL (Hard Stop)' : 'PASS'}`,
        formulaBreakdown: [
          { label: 'Lease Horizon Band', value: s.realEstateIncluded ? 'Fee Simple RE' : s.leaseBandLabel },
          { label: 'Est. Term + Options', value: s.realEstateIncluded ? 'Owned' : `${s.leaseEstimatedYears} years` },
          { label: 'SBA Loan Term', value: `${s.effectiveSbaTermYears} years` },
          { label: 'SBA Compliance', value: s.leaseHardStopTriggered ? 'Hard Stop Triggered' : 'Compliant' },
        ],
        benchmarks: {
          green: '≥ 10–15+ Years (Base + Guaranteed Options) or Owned Real Estate: Full 10-yr (or 25-yr RE) SBA amortization unlocked.',
          yellow: '10 Years Exact: Bankable today, but negotiate an extra 5-year option now to protect your future exit multiple.',
          red: '< 10 Years Total Term: Automatic SBA 7(a) hard stop unless landlord signs an extension or lease amendment prior to closing.',
          whyLendersCare:
            'A bank will never issue a 10-year loan on a store whose landlord can evict the borrower or double the rent in Year 6.',
        },
        brokerTalkTrack: maybeTrack(
          s.realEstateIncluded
            ? `Owning the real estate removes every lease renewal risk and stretches amortization to ${s.effectiveSbaTermYears} years, massively boosting buyer cash flow.`
            : s.leaseHardStopTriggered
              ? `With under 10 years left on the lease, SBA financing hits a hard stop — our LOI must be strictly contingent on the landlord executing a fresh 10–15 year extension.`
              : `The ${s.leaseBandLabel} lease horizon clears the SBA 10-year rule cleanly, preserving both bankability today and resale value on exit.`
        ),
      };
    }

    case 'year_1_cash_flow': {
      const tone: MetricStatusTone =
        s.effectiveYear1NetCashFlow > 0 && s.effectiveCashOnCashPercent >= 20
          ? 'green'
          : s.effectiveYear1NetCashFlow >= 0
            ? 'yellow'
            : 'red';
      const statusLabel =
        tone === 'green'
          ? `Strong Yield (${s.effectiveCashOnCashPercent.toFixed(1)}% CoC)`
          : tone === 'yellow'
            ? `Positive (${s.effectiveCashOnCashPercent.toFixed(1)}% CoC)`
            : 'Negative Cash Flow';

      return {
        key,
        title: 'Year-1 Net Cash Flow (After Debt Service)',
        shortLabel: 'Yr-1 Net Cash Flow',
        category: 'Cash Flow',
        liveValueDisplay: `${fmtSignedUsd(s.effectiveYear1NetCashFlow)}/yr`,
        statusTone: tone,
        statusLabel,
        whatItMeans:
          'Pre-tax cash left in the buyer’s pocket during Year 1 after paying all operating expenses AND every dollar of annual SBA, seller-note, and retool debt service.',
        liveFormula: `${fmtUsd(s.activeEarningsBasis)} Annual ${s.activeValuationMode === 'ebitda' ? 'EBITDA' : 'SDE'} − ${fmtUsd(s.effectiveAnnualDebtService)} Annual Debt Service = ${fmtSignedUsd(s.effectiveYear1NetCashFlow)}/yr (${fmtSignedUsd(s.effectiveMonthlyNetCashFlow)}/mo · ${s.effectiveCashOnCashPercent.toFixed(1)}% CoC on ${fmtUsd(s.trueCashToClose)})`,
        formulaBreakdown: [
          {
            label: `Annual ${s.activeValuationMode === 'ebitda' ? 'EBITDA' : 'SDE'}`,
            value: fmtUsd(s.activeEarningsBasis),
          },
          { label: 'Annual Debt Service', value: `-${fmtUsd(s.effectiveAnnualDebtService)}` },
          { label: 'Year-1 Net Cash Flow', value: `${fmtSignedUsd(s.effectiveYear1NetCashFlow)}/yr` },
          { label: 'Cash-on-Cash Return', value: `${s.effectiveCashOnCashPercent.toFixed(1)}%` },
        ],
        benchmarks: {
          green: '≥ 20% Cash-on-Cash Return: Top-quartile laundromat acquisition yield after full SBA debt service.',
          yellow: '10% – 19.9% Cash-on-Cash Return: Solid stabilized return; look for vend-price or WDF upside to push past 25%.',
          red: '< 10% CoC or Negative Cash Flow: Insufficient margin of safety for an operational retail business.',
          whyLendersCare:
            'Positive post-debt cash flow provides the borrower’s personal living cushion and funds unexpected machine maintenance without tapping credit lines.',
        },
        brokerTalkTrack: maybeTrack(
          s.effectiveYear1NetCashFlow >= 0
            ? `After paying every dollar of SBA debt service, the buyer keeps ${fmtUsd(s.effectiveYear1NetCashFlow)} in Year 1 (${fmtUsd(s.effectiveMonthlyNetCashFlow)}/mo) — a ${s.effectiveCashOnCashPercent.toFixed(1)}% cash-on-cash return on ${fmtUsd(s.trueCashToClose)} invested.`
            : `At ${fmtUsd(s.askingPrice)}, the store runs ${fmtSignedUsd(s.effectiveYear1NetCashFlow)} negative in Year 1 after debt — we need to anchor closer to ${fmtUsd(s.maxSbaBankableOffer)} so the buyer clears positive cash flow from Day 1.`
        ),
      };
    }
  }
}

/**
 * Builds the 6-step Monthly Cash-Flow Waterfall dataset for Recharts BarChart:
 * Gross Revenue -> Rent -> Utilities -> Maint/Payroll -> SBA Debt Service -> Net Cash Flow.
 */
export function buildMonthlyWaterfallChartData(
  s: MetricInspectorSnapshot
): WaterfallStepDatum[] {
  const gross = Math.max(0, s.monthlyGrossTotal);
  const rent = Math.max(0, s.monthlyRent);
  const utilities = Math.max(0, s.monthlyUtilitiesTotal);
  const opOther = Math.max(0, s.monthlyOperatingOther);
  const debt = Math.max(0, s.effectiveMonthlyDebtService);

  const afterRent = gross - rent;
  const afterUtil = afterRent - utilities;
  const afterOpOther = afterUtil - opOther;
  const finalNet = afterOpOther - debt;

  return [
    {
      step: 'Gross Revenue',
      shortStep: 'Gross Rev',
      range: [0, gross],
      delta: gross,
      runningAfter: gross,
      kind: 'revenue',
      metricKey: 'sde_ebitda',
      detail: `${fmtUsd(gross)}/mo total gross (self-serve + WDF)`,
    },
    {
      step: 'Rent',
      shortStep: 'Rent',
      range: [Math.min(gross, afterRent), Math.max(gross, afterRent)],
      delta: -rent,
      runningAfter: afterRent,
      kind: 'expense',
      metricKey: 'rent_to_revenue',
      detail: s.realEstateIncluded
        ? '$0/mo (Real Estate Included)'
        : `-${fmtUsd(rent)}/mo (${s.rentToRevenuePercent.toFixed(1)}% of gross)`,
    },
    {
      step: 'Utilities',
      shortStep: 'Utilities',
      range: [Math.min(afterRent, afterUtil), Math.max(afterRent, afterUtil)],
      delta: -utilities,
      runningAfter: afterUtil,
      kind: 'expense',
      metricKey: 'utility_variance',
      detail: `-${fmtUsd(utilities)}/mo (${s.utilityToRevenuePercent.toFixed(1)}% of gross)`,
    },
    {
      step: 'Maint/Payroll',
      shortStep: 'Maint/Pay',
      range: [Math.min(afterUtil, afterOpOther), Math.max(afterUtil, afterOpOther)],
      delta: -opOther,
      runningAfter: afterOpOther,
      kind: 'expense',
      metricKey: 'sde_ebitda',
      detail: `-${fmtUsd(opOther)}/mo (payroll, maint., insurance/ops)`,
    },
    {
      step: 'SBA Debt',
      shortStep: 'SBA Debt',
      range: [Math.min(afterOpOther, finalNet), Math.max(afterOpOther, finalNet)],
      delta: -debt,
      runningAfter: finalNet,
      kind: 'debt',
      metricKey: 'dscr',
      detail: `-${fmtUsd(debt)}/mo debt service (${s.effectiveDscr.toFixed(2)}x DSCR)`,
    },
    {
      step: 'Net Cash Flow',
      shortStep: 'Net CF',
      range: [Math.min(0, finalNet), Math.max(0, finalNet)],
      delta: finalNet,
      runningAfter: finalNet,
      kind: finalNet >= 0 ? 'net_positive' : 'net_negative',
      metricKey: 'year_1_cash_flow',
      detail: `${fmtSignedUsd(finalNet)}/mo (${fmtSignedUsd(finalNet * 12)}/yr)`,
    },
  ];
}

/**
 * Builds the 4-slice Expense & Margin Donut dataset for Recharts PieChart:
 * Rent %, Utilities %, Operating/Debt %, and Net Margin %.
 * Highlights the 20% Rent and 21% Utility SBA guardrails explicitly.
 */
export function buildExpenseMarginDonutData(
  s: MetricInspectorSnapshot
): ExpenseDonutDatum[] {
  // Percent-of-gross slices route through pctOfBase (0 on zero gross, capped
  // 999.9; net margin additionally clamped at -999.9) — a floored $1
  // denominator here printed five-figure percents on near-zero gross.
  const gross = Math.max(0, s.monthlyGrossTotal);
  const rentPct = Number(pctOfBase(s.monthlyRent, gross).toFixed(1));
  const utilPct = Number(pctOfBase(s.monthlyUtilitiesTotal, gross).toFixed(1));
  const opDebtDollars = s.monthlyOperatingOther + s.effectiveMonthlyDebtService;
  const opDebtPct = Number(pctOfBase(opDebtDollars, gross).toFixed(1));
  const netDollars = s.monthlyGrossTotal - s.monthlyRent - s.monthlyUtilitiesTotal - opDebtDollars;
  const rawNetPct = Number(Math.max(-999.9, pctOfBase(netDollars, gross)).toFixed(1));

  const rentColor =
    s.rentTone === 'red' ? '#EF4444' : s.rentTone === 'yellow' ? '#F59E0B' : '#C8A661';
  const utilColor =
    s.utilityTone === 'red' ? '#EF4444' : s.utilityTone === 'yellow' ? '#F59E0B' : '#38BDF8';
  const netTone: MetricStatusTone =
    rawNetPct >= 15 ? 'green' : rawNetPct >= 0 ? 'yellow' : 'red';

  return [
    {
      id: 'rent',
      label: 'Rent %',
      value: Math.max(0, rentPct),
      actualPercent: rentPct,
      monthlyDollars: s.monthlyRent,
      color: rentColor,
      statusTone: s.realEstateIncluded ? 'green' : s.rentTone,
      guardrailNote: s.realEstateIncluded
        ? 'Owned RE (0%)'
        : rentPct > 20
          ? `Over 20% guardrail (${rentPct.toFixed(1)}%)`
          : `Under 20% guardrail`,
      metricKey: 'rent_to_revenue',
    },
    {
      id: 'utilities',
      label: 'Utilities %',
      value: Math.max(0, utilPct),
      actualPercent: utilPct,
      monthlyDollars: s.monthlyUtilitiesTotal,
      color: utilColor,
      statusTone: s.utilityTone,
      guardrailNote:
        s.utilityTone === 'green'
          ? 'Near 21% benchmark'
          : `vs. 21% benchmark (${utilPct.toFixed(1)}%)`,
      metricKey: 'utility_variance',
    },
    {
      id: 'operating_debt',
      label: 'Operating & Debt %',
      value: Math.max(0, opDebtPct),
      actualPercent: opDebtPct,
      monthlyDollars: opDebtDollars,
      color: '#64748B',
      statusTone: s.effectiveDscr >= 1.25 ? 'neutral' : 'yellow',
      guardrailNote: `Maint/Payroll + SBA Debt (${s.effectiveDscr.toFixed(2)}x DSCR)`,
      metricKey: 'dscr',
    },
    {
      id: 'net_margin',
      label: 'Net Margin %',
      value: Math.max(0, rawNetPct),
      actualPercent: rawNetPct,
      monthlyDollars: netDollars,
      color: rawNetPct >= 0 ? '#10B981' : '#EF4444',
      statusTone: netTone,
      guardrailNote:
        rawNetPct >= 0
          ? `${fmtUsd(netDollars)}/mo post-debt net`
          : `${fmtSignedUsd(netDollars)}/mo deficit`,
      metricKey: 'year_1_cash_flow',
    },
  ];
}
