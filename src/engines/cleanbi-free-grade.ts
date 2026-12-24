/**
 * Deterministic CLEANBI™ Free Grade Analyzer & Deal Cash-Flow Simulator.
 * Pure logic decoupled from React UI for repeatable underwriting and unit tests.
 */

import { cleanbiLetterGrade } from '../../shared/utils/cleanbiComposite.ts';
import { getStateMarketCalibration } from '../../shared/data/usMarketCalibration.ts';

export type FreeLetterGrade = 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C';

export interface FreeGradeResult {
  normalizedAddress: string;
  grade: FreeLetterGrade;
  score: number; // 58–94
  renterDensityPercent: number;
  medianHouseholdIncome: number;
  /** Live Google Places count; null until a live competitor scan has run */
  competitorsWithin1_5Miles: number | null;
  /** Live ACS 1-mile ring population; null until live Census data has run */
  estimatedPopulation1Mile: number | null;
  /**
   * `live`: renter %, income, competitors and population come from live lookups.
   * `state_benchmark`: renter % and income are the state averages and the grade is the
   * state benchmark; nothing address-specific has been measured yet.
   */
  dataBasis: 'live' | 'state_benchmark';
  /** true when renterDensityPercent came from Census ACS for this address (ring or tract) */
  renterIsLive?: boolean;
  /** true when medianHouseholdIncome came from Census ACS for this address (ring or tract) */
  incomeIsLive?: boolean;
  marketSignal: string;
  verifyNext: string[];
}

export function scoreToFreeGrade(score: number): FreeLetterGrade {
  return cleanbiLetterGrade(score);
}

/**
 * State benchmark grade for an address before any live lookup has run.
 *
 * It uses only the state's published renter share and median household income
 * (from the state calibration table) and never invents address-level figures:
 * competitor count and 1-mile population stay null until Google Places and the
 * Census trade-area lookup supply real ones.
 */
export function evaluateAddressFreeGrade(rawAddress: string): FreeGradeResult {
  const normalizedAddress = rawAddress.trim().replace(/\s+/g, ' ');
  const stateCal = getStateMarketCalibration(normalizedAddress);

  const renterDensityPercent = Math.round(stateCal?.baselineRenterPct ?? 44);
  const medianHouseholdIncome = Math.round((stateCal?.baselineMedianIncome ?? 66_000) / 1000) * 1000;

  // Neutral state-benchmark score: state-average renters and income, competition unknown
  let score = 56;
  if (renterDensityPercent >= 60) score += 20;
  else if (renterDensityPercent >= 46) score += 14;
  else score += 10;
  if (medianHouseholdIncome >= 42_000 && medianHouseholdIncome <= 75_000) score += 12;
  else score += 10;
  score += 5; // competition unknown: midpoint

  const clampedScore = Math.max(58, Math.min(94, score));
  const grade = scoreToFreeGrade(clampedScore);

  const marketSignal = stateCal
    ? `State benchmark for ${stateCal.stateName}: ${renterDensityPercent}% renters, $${medianHouseholdIncome.toLocaleString('en-US')} median income. Run the live lookup for this address's own trade area and competitors.`
    : 'State benchmark only. Run the live lookup for this address\'s trade area and competitors.';

  const verifyNext: string[] = [
    `Request 24 months of municipal water & sewer bills to cross-check seller-claimed turns per day.`,
    `Confirm remaining lease term (target 10+ years with options) and keep total rent under 20% of gross.`,
    `Inspect boiler age, drain capacity, and washer extract G-force before locking an offer price.`,
  ];

  return {
    normalizedAddress,
    grade,
    score: clampedScore,
    renterDensityPercent,
    medianHouseholdIncome,
    competitorsWithin1_5Miles: null,
    estimatedPopulation1Mile: null,
    dataBasis: 'state_benchmark',
    renterIsLive: false,
    incomeIsLive: false,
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
  // Local pctOfBase-equivalent guard (this module is imported by the BOV
  // engine, so it cannot import pctOfBase back): 0 on zero gross, cap 999.9.
  const rentToRevenuePercent =
    annualGross > 0
      ? Number(Math.min((annualRent / annualGross) * 100, 999.9).toFixed(1))
      : 0;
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
