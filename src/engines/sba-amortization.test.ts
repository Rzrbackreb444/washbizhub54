import assert from 'node:assert/strict';
import test from 'node:test';

import {
  calculateBlendedSba7aAmortization,
  calculateMaxSbaLoanPrincipalByMonths,
  calculateSba7aGuarantyFee,
  calculateMonthlyPaymentByMonths,
  SBA_7A_DEFAULT_RATE_PCT,
  SBA_7A_FEE_WAIVER_MAX_LOAN_USD,
  sba7aMaxVariableRatePct,
  sba7aMaxVariableSpreadPct,
  WSJ_PRIME_RATE_PCT,
} from './sba-amortization';

test('SBA 7(a) max variable spread steps down by loan size', () => {
  assert.equal(sba7aMaxVariableSpreadPct(50_000), 6.5);
  assert.equal(sba7aMaxVariableSpreadPct(50_001), 6.0);
  assert.equal(sba7aMaxVariableSpreadPct(250_000), 6.0);
  assert.equal(sba7aMaxVariableSpreadPct(250_001), 4.5);
  assert.equal(sba7aMaxVariableSpreadPct(350_000), 4.5);
  assert.equal(sba7aMaxVariableSpreadPct(350_001), 3.0);
  assert.equal(sba7aMaxVariableRatePct(1_000_000), Number((WSJ_PRIME_RATE_PCT + 3).toFixed(2)));
  assert.equal(SBA_7A_DEFAULT_RATE_PCT, Number((WSJ_PRIME_RATE_PCT + 3).toFixed(2)));
});

test('SBA 7(a) FY2027 guaranty fee tiers apply to the guaranteed portion', () => {
  // <= $150k: 85% guaranteed, 2%
  const small = calculateSba7aGuarantyFee(150_000);
  assert.equal(small.guarantySharePct, 85);
  assert.equal(small.guarantyFeeUsd, 2_550); // 127,500 x 2%

  // $150,001 - $700k: 75% guaranteed, 3%
  const mid = calculateSba7aGuarantyFee(700_000);
  assert.equal(mid.guarantySharePct, 75);
  assert.equal(mid.guarantyFeeUsd, 15_750); // 525,000 x 3%

  // Over $700k: 3.5% on the guaranteed portion up to $1M, 3.75% above.
  // $1,000,000 loan: 750,000 guaranteed, all under the $1M breakpoint
  assert.equal(calculateSba7aGuarantyFee(1_000_000).guarantyFeeUsd, 26_250);
  // $2,000,000 loan: 1,500,000 guaranteed = 3.5% x 1,000,000 + 3.75% x 500,000
  const large = calculateSba7aGuarantyFee(2_000_000);
  assert.equal(large.guaranteedPortionUsd, 1_500_000);
  assert.equal(large.guarantyFeeUsd, 53_750);
  assert.equal(large.financedTotalLoanUsd, 2_053_750);

  // Fee waiver (manufacturer, food supply chain, rural) only reaches loans <= $700k
  assert.equal(calculateSba7aGuarantyFee(600_000, { feeWaiverEligible: true }).guarantyFeeUsd, 0);
  assert.equal(calculateSba7aGuarantyFee(900_000, { feeWaiverEligible: true }).guarantyFeeUsd, 23_625);

  assert.equal(calculateSba7aGuarantyFee(0).guarantyFeeUsd, 0);
});

test('rural fee waiver removes the upfront fee from financed principal on loans of $700,000 or less', () => {
  // $600k project, 10% down: $540k base loan
  const standard = calculateBlendedSba7aAmortization({ totalProjectCost: 600_000, equityInjectionPct: 10 });
  assert.equal(standard.baseLoanPrincipalUsd, 540_000);
  assert.equal(standard.guarantyFee.guarantyFeeUsd, 12_150); // 405,000 guaranteed x 3%
  assert.equal(standard.guarantyFeeWaived, false);
  assert.equal(standard.financedLoanPrincipalUsd, 552_150);

  const rural = calculateBlendedSba7aAmortization({
    totalProjectCost: 600_000,
    equityInjectionPct: 10,
    feeWaiverEligible: true,
  });
  assert.equal(rural.guarantyFee.guarantyFeeUsd, 0);
  assert.equal(rural.guarantyFeeWaived, true);
  assert.equal(rural.financedLoanPrincipalUsd, 540_000);
  assert.ok(rural.monthlyPaymentUsd < standard.monthlyPaymentUsd);

  // Over $700,000 the waiver does not apply even when requested
  const large = calculateBlendedSba7aAmortization({
    totalProjectCost: 1_000_000,
    equityInjectionPct: 10,
    feeWaiverEligible: true,
  });
  assert.equal(large.guarantyFeeWaived, false);
  assert.equal(large.guarantyFee.guarantyFeeUsd, 23_625); // 675,000 guaranteed x 3.5%

  // The waiver lets the same cash flow support a larger loan
  const withFee = calculateMaxSbaLoanPrincipalByMonths(60_000, 10.25, 120, true, false);
  const waived = calculateMaxSbaLoanPrincipalByMonths(60_000, 10.25, 120, true, true);
  assert.ok(waived > withFee, `${waived} should exceed ${withFee}`);
});

test('max loan sizing keeps a fee-free $700,000 loan when capacity sits just above the waiver line', () => {
  // Debt service that carries a $710,000 note at 10.25% over 10 years
  const annualCapacity = calculateMonthlyPaymentByMonths(710_000, 10.25, 120) * 12;
  const standard = calculateMaxSbaLoanPrincipalByMonths(annualCapacity, 10.25, 120, true, false);
  const rural = calculateMaxSbaLoanPrincipalByMonths(annualCapacity, 10.25, 120, true, true);
  // With the 3.5% fee rolled in, the base loan drops under $700,000 ...
  assert.ok(standard < SBA_7A_FEE_WAIVER_MAX_LOAN_USD, `standard ${standard}`);
  // ... but a waived $700,000 loan (no fee) still fits the same capacity
  assert.equal(rural, SBA_7A_FEE_WAIVER_MAX_LOAN_USD);

  // Well above the line the waiver no longer matters
  const big = calculateMonthlyPaymentByMonths(1_500_000, 10.25, 120) * 12;
  assert.equal(
    calculateMaxSbaLoanPrincipalByMonths(big, 10.25, 120, true, true),
    calculateMaxSbaLoanPrincipalByMonths(big, 10.25, 120, true, false)
  );
});
