/**
 * Deterministic CLEANBI™ Free Grade Analyzer & Deal Cash-Flow Simulator.
 * Pure logic decoupled from React UI for repeatable underwriting and unit tests.
 */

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

  // Deterministic, realistic U.S. laundromat trade-area profile
  const renterDensityPercent = 36 + (seed % 42); // 36%–77%
  const medianHouseholdIncome = 38000 + (((seed >>> 6) % 52) * 1000); // $38k–$89k
  const competitorsWithin1_5Miles = 1 + ((seed >>> 12) % 6); // 1–6 stores
  const estimatedPopulation1Mile = 12500 + (((seed >>> 16) % 34) * 1000); // 12.5k–45.5k

  // Weighted CLEANBI™ location score (renter share sweet spot, modest income, lower competition)
  let score = 56;
  if (renterDensityPercent >= 60) score += 20;
  else if (renterDensityPercent >= 48) score += 14;
  else score += 7;

  if (medianHouseholdIncome >= 42000 && medianHouseholdIncome <= 72000) score += 12;
  else if (medianHouseholdIncome < 42000) score += 8;
  else score += 5;

  if (competitorsWithin1_5Miles <= 2) score += 10;
  else if (competitorsWithin1_5Miles <= 4) score += 5;
  else score -= 2;

  if (estimatedPopulation1Mile >= 24000) score += 4;
  else if (estimatedPopulation1Mile >= 18000) score += 2;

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
