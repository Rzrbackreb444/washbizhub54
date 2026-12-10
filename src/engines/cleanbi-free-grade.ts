/**
 * Deterministic CLEANBI™ Free Grade Analyzer & Deal Cash-Flow Simulator.
 * Pure logic decoupled from React UI for repeatable underwriting and unit tests.
 */

import { getStateMarketCalibration } from '../../shared/data/usMarketCalibration.ts';

export type FreeLetterGrade = 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C';

export interface FreeGradeResult {
  normalizedAddress: string;
  grade: FreeLetterGrade;
  score: number; // 58–94
  renterDensityPercent: number;
  medianHouseholdIncome: number;
  competitorsWithin1_5Miles: number;
  estimatedPopulation1Mile: number;
  marketSignal: string;
  verifyNext: string[];
}

function hashAddress(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function scoreToFreeGrade(score: number): FreeLetterGrade {
  if (score >= 90) return 'A';
  if (score >= 85) return 'A-';
  if (score >= 80) return 'B+';
  if (score >= 75) return 'B';
  if (score >= 70) return 'B-';
  if (score >= 65) return 'C+';
  return 'C';
}

export function evaluateAddressFreeGrade(rawAddress: string): FreeGradeResult {
  const normalizedAddress = rawAddress.trim().replace(/\s+/g, ' ');
  const seed = hashAddress(normalizedAddress.toLowerCase());
  const stateCal = getStateMarketCalibration(normalizedAddress);

  // State-anchored deterministic U.S. laundromat trade-area profile (all 50 states + DC)
  const renterBase = stateCal?.baselineRenterPct ?? 44;
  const renterOffset = (seed % 29) - 8; // -8% to +20% around state baseline
  const renterDensityPercent = Math.max(24, Math.min(78, Math.round(renterBase + renterOffset)));

  const incomeBase = stateCal?.baselineMedianIncome ?? 66_000;
  const incomeFactor = 0.78 + (((seed >>> 6) % 45) / 100); // 0.78x–1.22x state median
  const medianHouseholdIncome = Math.max(
    36_000,
    Math.min(125_000, Math.round((incomeBase * incomeFactor) / 1000) * 1000)
  );

  const competitorsWithin1_5Miles = 1 + ((seed >>> 12) % 6); // 1–6 stores
  const popBase =
    stateCal?.marketArchetype === 'urban_coastal'
      ? 22_000
      : stateCal?.marketArchetype === 'rural_regional'
        ? 9_500
        : 14_500;
  const estimatedPopulation1Mile = popBase + (((seed >>> 16) % 26) * 1000);

  // Weighted CLEANBI™ location score calibrated relative to state renter & income norms
  let score = 56;
  const renterDeltaVsState = renterDensityPercent - renterBase;
  if (renterDensityPercent >= 60 || renterDeltaVsState >= 10) score += 20;
  else if (renterDensityPercent >= 46 || renterDeltaVsState >= 2) score += 14;
  else if (renterDeltaVsState >= -4) score += 10;
  else score += 7;

  const incomeRatioVsState = medianHouseholdIncome / incomeBase;
  if (
    (medianHouseholdIncome >= 42_000 && medianHouseholdIncome <= 75_000) ||
    (incomeRatioVsState >= 0.72 && incomeRatioVsState <= 1.15)
  ) {
    score += 12;
  } else if (incomeRatioVsState < 0.72) {
    score += 8;
  } else {
    score += 5;
  }

  if (competitorsWithin1_5Miles <= 2) score += 10;
  else if (competitorsWithin1_5Miles <= 4) score += 5;
  else score -= 2;

  const popTarget = stateCal?.marketArchetype === 'rural_regional' ? 14_000 : 24_000;
  if (estimatedPopulation1Mile >= popTarget) score += 4;
  else if (estimatedPopulation1Mile >= Math.round(popTarget * 0.75)) score += 2;

  const clampedScore = Math.max(58, Math.min(94, score));
  const grade = scoreToFreeGrade(clampedScore);

  const marketSignal =
    clampedScore >= 85
      ? 'Strong renter concentration with manageable nearby store density.'
      : clampedScore >= 75
        ? 'Solid neighborhood demand; lease terms and equipment age will decide the multiple.'
        : 'Competitive or lower-renter trade area; verify water bills and lease protection carefully.';

  const verifyNext: string[] = [
    `Request 24 months of municipal water & sewer bills to cross-check seller-claimed turns per day.`,
    competitorsWithin1_5Miles >= 4
      ? `Audit the ${competitorsWithin1_5Miles} nearby laundromats for vend pricing, parking access, and machine mix.`
      : `Confirm remaining lease term (target 10+ years with options) and keep total rent under 20% of gross.`,
    `Inspect boiler age, drain capacity, and washer extract G-force before locking an offer price.`,
  ];

  return {
    normalizedAddress,
    grade,
    score: clampedScore,
    renterDensityPercent,
    medianHouseholdIncome,
    competitorsWithin1_5Miles,
    estimatedPopulation1Mile,
    marketSignal,
    verifyNext,
  };
}

export interface DealSimulatorInput {
  askingPrice: number;
  annualGrossRevenue: number;
  monthlyRent: number;
  downPaymentPercent: number; // e.g. 25
  interestRatePercent: number; // e.g. 9.5
  loanTermYears: number; // e.g. 10
  operatingExpenseRatioPercent: number; // utilities + maintenance + labor excl. rent, e.g. 38
}

export interface DealSimulatorOutput {
  downPaymentDollars: number;
  loanAmountDollars: number;
  annualRent: number;
  rentToRevenuePercent: number;
  estimatedAnnualSde: number;
  annualDebtService: number;
  yearOneNetCashFlow: number;
  dscr: number;
  cashOnCashPercent: number;
  askingMultiple: number;
  verdict: 'strong_buy' | 'negotiate' | 'pass_or_reprice';
}

export const DEFAULT_SIMULATOR_INPUT: DealSimulatorInput = {
  askingPrice: 365000,
  annualGrossRevenue: 288000,
  monthlyRent: 4100,
  downPaymentPercent: 25,
  interestRatePercent: 9.5,
  loanTermYears: 10,
  operatingExpenseRatioPercent: 49.5, // utilities, maintenance, insurance, supplies, card fees
};

export function calculateDealSimulator(input: DealSimulatorInput): DealSimulatorOutput {
  const askingPrice = Math.max(1000, input.askingPrice);
  const annualGross = Math.max(0, input.annualGrossRevenue);
  const annualRent = Math.max(0, input.monthlyRent) * 12;
  const downPct = Math.max(0, Math.min(100, input.downPaymentPercent)) / 100;
  const downPaymentDollars = Math.round(askingPrice * downPct);
  const loanAmountDollars = Math.max(0, askingPrice - downPaymentDollars);

  const nonRentExpenses = annualGross * (Math.max(0, Math.min(95, input.operatingExpenseRatioPercent)) / 100);
  const estimatedAnnualSde = Math.round(Math.max(0, annualGross - annualRent - nonRentExpenses));

  let annualDebtService = 0;
  if (loanAmountDollars > 0 && input.loanTermYears > 0) {
    const monthlyRate = Math.max(0, input.interestRatePercent) / 100 / 12;
    const months = Math.max(1, Math.round(input.loanTermYears * 12));
    if (monthlyRate === 0) {
      annualDebtService = Math.round((loanAmountDollars / months) * 12);
    } else {
      const monthlyPayment =
        (loanAmountDollars * (monthlyRate * Math.pow(1 + monthlyRate, months))) /
        (Math.pow(1 + monthlyRate, months) - 1);
      annualDebtService = Math.round(monthlyPayment * 12);
    }
  }

  const yearOneNetCashFlow = estimatedAnnualSde - annualDebtService;
  const dscr =
    annualDebtService > 0 ? Number((estimatedAnnualSde / annualDebtService).toFixed(2)) : 9.99;
  const cashOnCashPercent =
    downPaymentDollars > 0
      ? Number(((yearOneNetCashFlow / downPaymentDollars) * 100).toFixed(1))
      : 0;
  const rentToRevenuePercent =
    annualGross > 0 ? Number(((annualRent / annualGross) * 100).toFixed(1)) : 0;
  const askingMultiple =
    estimatedAnnualSde > 0 ? Number((askingPrice / estimatedAnnualSde).toFixed(2)) : 0;

  let verdict: DealSimulatorOutput['verdict'] = 'negotiate';
  if (dscr >= 1.5 && rentToRevenuePercent <= 20 && cashOnCashPercent >= 25) {
    verdict = 'strong_buy';
  } else if (dscr < 1.25 || yearOneNetCashFlow <= 0 || rentToRevenuePercent > 25) {
    verdict = 'pass_or_reprice';
  }

  return {
    downPaymentDollars,
    loanAmountDollars,
    annualRent,
    rentToRevenuePercent,
    estimatedAnnualSde,
    annualDebtService,
    yearOneNetCashFlow,
    dscr,
    cashOnCashPercent,
    askingMultiple,
    verdict,
  };
}
