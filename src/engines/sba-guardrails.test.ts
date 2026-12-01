import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateRentToRevenueGuardrail,
  evaluateSbaLeaseHardStop,
  evaluateTrueCashToClose,
  evaluateUtilityRealityGuardrail,
} from './sba-guardrails';

test('Rent-to-Revenue thresholds classify 18% (Healthy), 23% (Tight Margin), and 28% (Lease Renegotiation Required)', () => {
  const healthy = evaluateRentToRevenueGuardrail({
    monthlyRent: 5_400,
    monthlyGrossRevenue: 30_000, // 18.0%
    realEstateIncluded: false,
  });
  assert.equal(healthy.ratioPercent, 18);
  assert.equal(healthy.status, 'healthy');
  assert.equal(healthy.tone, 'green');
  assert.equal(healthy.badgeLabel, 'Healthy');

  const tight = evaluateRentToRevenueGuardrail({
    monthlyRent: 6_900,
    monthlyGrossRevenue: 30_000, // 23.0%
    realEstateIncluded: false,
  });
  assert.equal(tight.ratioPercent, 23);
  assert.equal(tight.status, 'tight_margin');
  assert.equal(tight.tone, 'yellow');
  assert.equal(tight.badgeLabel, 'Tight Margin');

  const renegotiate = evaluateRentToRevenueGuardrail({
    monthlyRent: 8_400,
    monthlyGrossRevenue: 30_000, // 28.0%
    realEstateIncluded: false,
  });
  assert.equal(renegotiate.ratioPercent, 28);
  assert.equal(renegotiate.status, 'renegotiation_required');
  assert.equal(renegotiate.tone, 'red');
  assert.equal(renegotiate.badgeLabel, 'Lease Renegotiation Required');

  const ownerOccupied = evaluateRentToRevenueGuardrail({
    monthlyRent: 9_000,
    monthlyGrossRevenue: 30_000,
    realEstateIncluded: true,
  });
  assert.equal(ownerOccupied.ratioPercent, 0);
  assert.equal(ownerOccupied.status, 'owner_occupied');
  assert.equal(ownerOccupied.tone, 'green');
});

test('Utility / Water-Bill Reality Check flags Implied Revenue Variance below 15% and above 28% against 21% benchmark', () => {
  // Low utilities: 12% (< 15%) -> overstated P&L risk
  const lowUtil = evaluateUtilityRealityGuardrail({
    monthlyWaterSewerBill: 2_000,
    monthlyGasElectricBill: 1_600, // $3,600 / $30,000 = 12%
    reportedMonthlyGross: 30_000,
  });
  assert.equal(lowUtil.utilityToRevenuePercent, 12);
  assert.equal(lowUtil.varianceFlagged, true);
  assert.equal(lowUtil.status, 'low_utility_overstated_risk');
  assert.equal(lowUtil.badgeLabel, 'Implied Revenue Variance');
  assert.ok(lowUtil.impliedMonthlyGross < 30_000);

  // Aligned utilities: 21% -> aligned
  const aligned = evaluateUtilityRealityGuardrail({
    monthlyWaterSewerBill: 3_500,
    monthlyGasElectricBill: 2_800, // $6,300 / $30,000 = 21%
    reportedMonthlyGross: 30_000,
  });
  assert.equal(aligned.utilityToRevenuePercent, 21);
  assert.equal(aligned.varianceFlagged, false);
  assert.equal(aligned.status, 'aligned');
  assert.equal(aligned.impliedMonthlyGross, 30_000);

  // High utilities: 31% (> 28%) -> leak / inefficient fleet / unreported cash
  const highUtil = evaluateUtilityRealityGuardrail({
    monthlyWaterSewerBill: 5_300,
    monthlyGasElectricBill: 4_000, // $9,300 / $30,000 = 31%
    reportedMonthlyGross: 30_000,
  });
  assert.equal(highUtil.utilityToRevenuePercent, 31);
  assert.equal(highUtil.varianceFlagged, true);
  assert.equal(highUtil.status, 'high_utility_leak_or_cash_risk');
  assert.equal(highUtil.badgeLabel, 'Implied Revenue Variance');
  assert.ok(highUtil.impliedMonthlyGross > 30_000);
});

test('True Cash to Close itemizes Down Payment, 3.0% SBA Guarantee Fee, 2.0% Closing Costs (min $8k), and Working Capital', () => {
  // Larger loan ($600k -> 75% guaranteed = $450k -> 3% fee = $13,500; 2% closing = $12,000)
  const standard = evaluateTrueCashToClose({
    downPayment: 150_000,
    sbaLoanPrincipal: 600_000,
    workingCapitalReserve: 20_000,
  });
  assert.equal(standard.sbaGuaranteedSharePercent, 75);
  assert.equal(standard.sbaGuaranteedPortion, 450_000);
  assert.equal(standard.sbaGuaranteeFee, 13_500);
  assert.equal(standard.estimatedClosingCosts, 12_000);
  assert.equal(standard.initialWorkingCapital, 20_000);
  assert.equal(standard.totalTrueCashToClose, 150_000 + 13_500 + 12_000 + 20_000);

  // Smaller loan ($200k -> 2% closing is $4k, clamped to $8,000 minimum; working capital clamped to $10k min)
  const smallLoan = evaluateTrueCashToClose({
    downPayment: 50_000,
    sbaLoanPrincipal: 200_000,
    workingCapitalReserve: 4_000,
  });
  assert.equal(smallLoan.estimatedClosingCosts, 8_000);
  assert.equal(smallLoan.initialWorkingCapital, 10_000);
  assert.equal(
    smallLoan.totalTrueCashToClose,
    50_000 + Math.round(200_000 * 0.75 * 0.03) + 8_000 + 10_000
  );
});

test('SBA 10-Year Lease-Horizon Hard Stop triggers when lease < 10 yrs without Real Estate and clears when Real Estate is included', () => {
  const shortLease = evaluateSbaLeaseHardStop({
    realEstateIncluded: false,
    remainingLeaseYears: 7,
  });
  assert.equal(shortLease.triggered, true);
  assert.equal(shortLease.tone, 'red');
  assert.equal(shortLease.badgeLabel, 'Lease Extension Required for SBA 7(a)');

  const compliantLease = evaluateSbaLeaseHardStop({
    realEstateIncluded: false,
    remainingLeaseYears: 12,
  });
  assert.equal(compliantLease.triggered, false);
  assert.equal(compliantLease.tone, 'green');

  const withRealEstate = evaluateSbaLeaseHardStop({
    realEstateIncluded: true,
    remainingLeaseYears: 3,
  });
  assert.equal(withRealEstate.triggered, false);
  assert.equal(withRealEstate.tone, 'green');
});
