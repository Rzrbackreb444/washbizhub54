import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateAnnualDebtService,
  DEFAULT_LIVE_CALL_INPUTS,
  estimateGallonsPerWashByAge,
  evaluateLiveDealUnderwriting,
} from './dossier-underwriting.ts';

test('estimateGallonsPerWashByAge reflects high-spin vs aging hard-mount efficiency', () => {
  assert.equal(estimateGallonsPerWashByAge(4), 20);
  assert.equal(estimateGallonsPerWashByAge(9), 25);
  assert.equal(estimateGallonsPerWashByAge(16), 31);
});

test('calculateAnnualDebtService returns accurate standard amortization', () => {
  // $340,000 at 10.25% for 10 years -> ~$54,480/yr
  const debt = calculateAnnualDebtService(340000, 0.1025, 10);
  assert.ok(debt > 53500 && debt < 55500, `Unexpected debt service: ${debt}`);
  assert.equal(calculateAnnualDebtService(0, 0.1, 10), 0);
});

test('evaluateLiveDealUnderwriting flags overstated revenue when water bill is far too low', () => {
  const result = evaluateLiveDealUnderwriting({
    ...DEFAULT_LIVE_CALL_INPUTS,
    monthlyGrossRevenue: 40000, // $480k/yr claimed
    monthlyWaterBill: 800, // Only implies ~$140k-$170k/yr
    monthlySewerBill: 500,
    wdfMonthlyRevenue: 2000,
  });

  assert.equal(result.waterAuditVerdict, 'overstated_risk');
  assert.ok(result.revenueDiscrepancyPercent <= -12);
  assert.ok(
    result.underwritingFlags.some((f) => f.includes('overstatement')),
    'Expected overstatement flag'
  );
  // Conservative underwriting must base SDE on lower water-implied gross, not inflated claim
  assert.ok(result.verifiedAnnualSde < result.claimedAnnualGross * 0.4);
});

test('evaluateLiveDealUnderwriting confirms bankable SBA 7(a) DSCR on healthy deal', () => {
  const result = evaluateLiveDealUnderwriting({
    ...DEFAULT_LIVE_CALL_INPUTS,
    askingPrice: 360000,
    monthlyGrossRevenue: 30000,
    monthlyWaterBill: 1700,
    monthlySewerBill: 900,
    monthlyGasBill: 950,
    monthlyElectricBill: 850,
    monthlyBaseAndNnnRent: 4200, // 14% rent ratio
    leaseYearsRemaining: 8,
    leaseOptionYears: 5, // 13 yrs total
    avgEquipmentAgeYears: 5,
    monthlyPayroll: 2500,
    wdfMonthlyRevenue: 4500,
  });

  assert.equal(result.rentHealth, 'healthy');
  assert.equal(result.capexRetoolRisk, 'low');
  assert.equal(result.dscrVerdict, 'bankable');
  assert.ok(result.sba7aDscr >= 1.35, `Expected DSCR >= 1.35, got ${result.sba7aDscr}`);
});

test('evaluateLiveDealUnderwriting penalizes short lease (<5 yrs) and old fleet as cash_only + critical CapEx', () => {
  const result = evaluateLiveDealUnderwriting({
    ...DEFAULT_LIVE_CALL_INPUTS,
    leaseYearsRemaining: 3,
    leaseOptionYears: 0,
    avgEquipmentAgeYears: 17,
    washerCount: 30,
    dryerCount: 30,
    realEstateIncluded: false,
  });

  assert.equal(result.dscrVerdict, 'cash_only');
  assert.equal(result.capexRetoolRisk, 'critical');
  assert.ok(result.estimatedRetoolCost > 350000);
  assert.ok(result.underwritingFlags.some((f) => f.includes('10-year SBA minimum')));
});

test('evaluateLiveDealUnderwriting eliminates rent and extends amortization to 25 years when real estate is included', () => {
  const leased = evaluateLiveDealUnderwriting({
    ...DEFAULT_LIVE_CALL_INPUTS,
    askingPrice: 950000,
    realEstateIncluded: false,
  });
  const owned = evaluateLiveDealUnderwriting({
    ...DEFAULT_LIVE_CALL_INPUTS,
    askingPrice: 950000,
    realEstateIncluded: true,
    estimatedRealEstateValue: 550000,
  });

  assert.equal(owned.rentHealth, 'owner_occupied');
  assert.equal(owned.annualRent, 0);
  assert.ok(owned.verifiedAnnualSde > leased.verifiedAnnualSde);
  assert.ok(owned.annualDebtService < leased.annualDebtService);
  assert.ok(owned.sba7aDscr > leased.sba7aDscr);
});
