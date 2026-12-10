/**
 * Institutional SBA 7(a) Blended Amortization & Guaranty Fee Engine.
 *
 * Implements exact deterministic SBA SOP 50 10 8.1 loan sizing and debt-service math:
 *  - Base Rate: WSJ Prime (7.50%) + 2.75% SBA 7(a) spread = 10.25% default variable rate
 *  - Equity Injection: Standard 10%–15% buyer cash/standby equity injection validation
 *  - Tiered SBA Guaranty Fee Schedule (on the guaranteed portion: 85% up to $150k, 75% >$150k):
 *      - ≤ $150,000 gross loan: 2.00% of guaranteed portion
 *      - $150,001 – $700,000 gross loan: 3.00% of guaranteed portion
 *      - $700,001 – $1,000,000 gross loan: 3.50% of guaranteed portion
 *      - > $1,000,000 gross loan: 3.50% on first $1M guaranteed + 3.75% on guaranteed portion above $1M
 *  - Exact Blended Amortization Term:
 *      - Business / equipment only: 120 months (10 years)
 *      - Real estate ≥ 51% of total project cost: 300 months (25 years)
 *      - Real estate included (< 51% of total project cost): weighted blend between 120 and 300 months
 */

export const WSJ_PRIME_RATE_PCT = 7.5;
export const SBA_7A_MAX_SPREAD_PCT = 2.75;
export const SBA_7A_DEFAULT_RATE_PCT = Number((WSJ_PRIME_RATE_PCT + SBA_7A_MAX_SPREAD_PCT).toFixed(2)); // 10.25%
export const SBA_BUSINESS_AMORT_MONTHS = 120;
export const SBA_REAL_ESTATE_AMORT_MONTHS = 300;
export const SBA_MIN_EQUITY_INJECTION_PCT = 10;
export const SBA_TARGET_EQUITY_INJECTION_PCT = 15;

export interface SbaGuarantyFeeBreakdown {
  baseLoanAmount: number;
  guarantySharePct: number;
  guaranteedPortionUsd: number;
  effectiveFeeRateOnGuaranteedPct: number;
  guarantyFeeUsd: number;
  financedTotalLoanUsd: number;
}

export interface BlendedSba7aInput {
  totalProjectCost: number;
  /** Value of fee-simple real estate included in transaction ($0 for leased business-only deals) */
  realEstateValue?: number;
  /** Buyer equity injection percentage (typically 10%–15%+, clamped 0–100) */
  equityInjectionPct?: number;
  /** Seller standby note % of total project cost (optional) */
  sellerNotePct?: number;
  /** Annual interest rate % (defaults to WSJ Prime 7.50% + 2.75% = 10.25%) */
  annualRatePct?: number;
  /** Whether the SBA guaranty fee is rolled into the financed principal (standard SBA practice = true) */
  financeGuarantyFee?: boolean;
  /** Explicit override amortization months if specified */
  overrideAmortizationMonths?: number;
}

export interface BlendedSba7aResult {
  totalProjectCost: number;
  businessAndEquipmentValue: number;
  realEstateValue: number;
  realEstateSharePct: number;
  equityInjectionPct: number;
  equityInjectionUsd: number;
  meetsMinimum10PctEquity: boolean;
  equityInjectionTier: 'institutional_15_plus' | 'standard_10_to_15' | 'below_sba_10_floor';
  sellerNoteUsd: number;
  baseLoanPrincipalUsd: number;
  guarantyFee: SbaGuarantyFeeBreakdown;
  financedLoanPrincipalUsd: number;
  annualRatePct: number;
  primeRatePct: number;
  spreadPct: number;
  amortizationMonths: number;
  amortizationYears: number;
  amortizationMode: 'business_120m' | 'real_estate_300m' | 'blended_120_300m';
  monthlyPaymentUsd: number;
  annualDebtServiceUsd: number;
  year1InterestUsd: number;
  year1PrincipalPaydownUsd: number;
}

/**
 * Exact standard monthly P&I amortization formula taking months directly.
 */
export function calculateMonthlyPaymentByMonths(
  principal: number,
  annualRatePct: number,
  amortizationMonths: number
): number {
  const p = Math.max(0, Number.isFinite(principal) ? principal : 0);
  const n = Math.max(0, Math.round(Number.isFinite(amortizationMonths) ? amortizationMonths : 0));
  if (p <= 0 || n <= 0) return 0;
  const r = Math.max(0, Number.isFinite(annualRatePct) ? annualRatePct : 0) / 100 / 12;
  if (r === 0) return p / n;
  const factor = Math.pow(1 + r, n);
  return (p * (r * factor)) / (factor - 1);
}

/**
 * Computes maximum supportable base SBA loan principal given max annual debt service,
 * annual rate %, exact amortization months, and whether the guaranty fee is rolled into the note.
 */
export function calculateMaxSbaLoanPrincipalByMonths(
  maxAnnualDebtService: number,
  annualRatePct: number,
  amortizationMonths: number,
  includeGuarantyFeeDrag = true
): number {
  if (maxAnnualDebtService <= 0 || amortizationMonths <= 0) return 0;
  const monthlyPayment = maxAnnualDebtService / 12;
  const n = Math.round(amortizationMonths);
  const r = Math.max(0, annualRatePct) / 100 / 12;
  const grossSupportableLoan =
    r <= 0 ? monthlyPayment * n : monthlyPayment * ((1 - Math.pow(1 + r, -n)) / r);

  if (!includeGuarantyFeeDrag) {
    return Math.max(0, Math.round(grossSupportableLoan));
  }

  // Account for SBA guaranty fee rolled into the financed note (~2.25%–2.75% of base loan)
  const estFee = calculateSba7aGuarantyFee(grossSupportableLoan);
  const feeRatio = grossSupportableLoan > 0 ? estFee.guarantyFeeUsd / grossSupportableLoan : 0;
  return Math.max(0, Math.round(grossSupportableLoan / (1 + feeRatio)));
}

/**
 * Calculates exact SBA 7(a) upfront guaranty fee on the guaranteed portion of the loan
 * for maturities > 12 months per SBA SOP 50 10 schedule.
 */
export function calculateSba7aGuarantyFee(baseLoanAmount: number): SbaGuarantyFeeBreakdown {
  const loan = Math.max(0, Math.round(Number.isFinite(baseLoanAmount) ? baseLoanAmount : 0));
  if (loan === 0) {
    return {
      baseLoanAmount: 0,
      guarantySharePct: 75,
      guaranteedPortionUsd: 0,
      effectiveFeeRateOnGuaranteedPct: 0,
      guarantyFeeUsd: 0,
      financedTotalLoanUsd: 0,
    };
  }

  const guarantyShare = loan <= 150_000 ? 0.85 : 0.75;
  const guaranteedPortion = loan * guarantyShare;

  let fee = 0;
  if (loan <= 150_000) {
    fee = guaranteedPortion * 0.02;
  } else if (loan <= 700_000) {
    fee = guaranteedPortion * 0.03;
  } else if (loan <= 1_000_000) {
    fee = guaranteedPortion * 0.035;
  } else {
    // 3.50% on guaranteed portion up to $1M ($750k guaranteed) + 3.75% on guaranteed portion above $1M
    const firstMillionGuaranteed = 1_000_000 * 0.75;
    const excessGuaranteed = Math.max(0, guaranteedPortion - firstMillionGuaranteed);
    fee = firstMillionGuaranteed * 0.035 + excessGuaranteed * 0.0375;
  }

  const guarantyFeeUsd = Math.round(fee);
  const effectiveFeeRateOnGuaranteedPct =
    guaranteedPortion > 0 ? Number(((guarantyFeeUsd / guaranteedPortion) * 100).toFixed(2)) : 0;

  return {
    baseLoanAmount: loan,
    guarantySharePct: Math.round(guarantyShare * 100),
    guaranteedPortionUsd: Math.round(guaranteedPortion),
    effectiveFeeRateOnGuaranteedPct,
    guarantyFeeUsd,
    financedTotalLoanUsd: loan + guarantyFeeUsd,
  };
}

/**
 * Determines exact SBA 7(a) amortization term in months:
 *  - Business / equipment only (RE = $0): 120 months (10 yrs)
 *  - Real estate >= 51% of total project cost: 300 months (25 yrs)
 *  - Real estate > 0% and < 51% of project cost: exact asset-weighted blend between 120 and 300 months
 */
export function resolveBlendedSbaAmortizationMonths(
  totalProjectCost: number,
  realEstateValue: number
): {
  months: number;
  mode: 'business_120m' | 'real_estate_300m' | 'blended_120_300m';
  realEstateSharePct: number;
} {
  const total = Math.max(1, totalProjectCost);
  const re = Math.max(0, Math.min(total, realEstateValue));
  const reShare = re / total;
  const realEstateSharePct = Number((reShare * 100).toFixed(1));

  if (re <= 0) {
    return { months: SBA_BUSINESS_AMORT_MONTHS, mode: 'business_120m', realEstateSharePct: 0 };
  }
  if (reShare >= 0.51) {
    return {
      months: SBA_REAL_ESTATE_AMORT_MONTHS,
      mode: 'real_estate_300m',
      realEstateSharePct,
    };
  }

  const blendedMonths = Math.round(
    reShare * SBA_REAL_ESTATE_AMORT_MONTHS + (1 - reShare) * SBA_BUSINESS_AMORT_MONTHS
  );
  return {
    months: Math.max(SBA_BUSINESS_AMORT_MONTHS, Math.min(SBA_REAL_ESTATE_AMORT_MONTHS, blendedMonths)),
    mode: 'blended_120_300m',
    realEstateSharePct,
  };
}

/**
 * Full deterministic SBA 7(a) underwriting & debt-service model.
 */
export function calculateBlendedSba7aAmortization(input: BlendedSba7aInput): BlendedSba7aResult {
  const totalProjectCost = Math.max(0, Math.round(input.totalProjectCost || 0));
  const realEstateValue = Math.max(0, Math.min(totalProjectCost, Math.round(input.realEstateValue ?? 0)));
  const businessAndEquipmentValue = Math.max(0, totalProjectCost - realEstateValue);

  const equityInjectionPct = Math.max(
    0,
    Math.min(100, Number.isFinite(input.equityInjectionPct) ? (input.equityInjectionPct as number) : 10)
  );
  const sellerNotePct = Math.max(
    0,
    Math.min(100 - equityInjectionPct, Number.isFinite(input.sellerNotePct) ? (input.sellerNotePct as number) : 0)
  );

  const equityInjectionUsd = Math.round(totalProjectCost * (equityInjectionPct / 100));
  const sellerNoteUsd = Math.round(totalProjectCost * (sellerNotePct / 100));
  const baseLoanPrincipalUsd = Math.max(0, totalProjectCost - equityInjectionUsd - sellerNoteUsd);

  const financeFee = input.financeGuarantyFee !== false;
  const guarantyFee = calculateSba7aGuarantyFee(baseLoanPrincipalUsd);
  const financedLoanPrincipalUsd = financeFee
    ? guarantyFee.financedTotalLoanUsd
    : baseLoanPrincipalUsd;

  const annualRatePct = Number(
    Math.max(
      0,
      Number.isFinite(input.annualRatePct) ? (input.annualRatePct as number) : SBA_7A_DEFAULT_RATE_PCT
    ).toFixed(2)
  );
  const spreadPct = Number(Math.max(0, annualRatePct - WSJ_PRIME_RATE_PCT).toFixed(2));

  const resolvedAmort = resolveBlendedSbaAmortizationMonths(totalProjectCost, realEstateValue);
  const amortizationMonths =
    typeof input.overrideAmortizationMonths === 'number' && input.overrideAmortizationMonths >= 12
      ? Math.round(input.overrideAmortizationMonths)
      : resolvedAmort.months;
  const amortizationYears = Number((amortizationMonths / 12).toFixed(2));

  const monthlyExact = calculateMonthlyPaymentByMonths(
    financedLoanPrincipalUsd,
    annualRatePct,
    amortizationMonths
  );
  const monthlyPaymentUsd = Math.round(monthlyExact);
  const annualDebtServiceUsd = Math.round(monthlyExact * 12);

  // Exact Year-1 interest vs principal paydown roll-forward
  let balance = financedLoanPrincipalUsd;
  let year1Interest = 0;
  let year1Principal = 0;
  const monthlyRate = annualRatePct / 100 / 12;
  for (let m = 0; m < Math.min(12, amortizationMonths); m++) {
    const interest = balance * monthlyRate;
    const principalPaid = Math.max(0, Math.min(balance, monthlyExact - interest));
    year1Interest += interest;
    year1Principal += principalPaid;
    balance = Math.max(0, balance - principalPaid);
  }

  const equityInjectionTier: BlendedSba7aResult['equityInjectionTier'] =
    equityInjectionPct >= SBA_TARGET_EQUITY_INJECTION_PCT
      ? 'institutional_15_plus'
      : equityInjectionPct >= SBA_MIN_EQUITY_INJECTION_PCT
        ? 'standard_10_to_15'
        : 'below_sba_10_floor';

  return {
    totalProjectCost,
    businessAndEquipmentValue,
    realEstateValue,
    realEstateSharePct: resolvedAmort.realEstateSharePct,
    equityInjectionPct: Number(equityInjectionPct.toFixed(1)),
    equityInjectionUsd,
    meetsMinimum10PctEquity: equityInjectionPct >= SBA_MIN_EQUITY_INJECTION_PCT,
    equityInjectionTier,
    sellerNoteUsd,
    baseLoanPrincipalUsd,
    guarantyFee,
    financedLoanPrincipalUsd,
    annualRatePct,
    primeRatePct: WSJ_PRIME_RATE_PCT,
    spreadPct,
    amortizationMonths,
    amortizationYears,
    amortizationMode: resolvedAmort.mode,
    monthlyPaymentUsd,
    annualDebtServiceUsd,
    year1InterestUsd: Math.round(year1Interest),
    year1PrincipalPaydownUsd: Math.round(year1Principal),
  };
}
