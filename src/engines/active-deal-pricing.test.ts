import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_SDE_MULTIPLE,
  cleanbiBandDelta,
  DEFAULT_DEAL_LEVERS,
  deriveRegionalBenchmarks,
  evaluateActiveDealPricing,
  gradeToCleanbiBand,
  SBA_MIN_DSCR,
  solveMaxSbaBankableOffer,
} from './active-deal-pricing';
import { DEFAULT_DEAL_SIMULATOR_PRO_INPUT, evaluateCapitalStack } from './deal-simulator-pro';
import { evaluateAddressFreeGrade } from './cleanbi-free-grade';

test('CLEANBI™ grade band mapping & location multiplier deltas', () => {
  assert.equal(gradeToCleanbiBand('A'), 'A');
  assert.equal(gradeToCleanbiBand('A-'), 'A');
  assert.equal(gradeToCleanbiBand('B+'), 'B');
  assert.equal(gradeToCleanbiBand('B'), 'B');
  assert.equal(gradeToCleanbiBand('B-'), 'B');
  assert.equal(gradeToCleanbiBand('C+'), 'C');
  assert.equal(gradeToCleanbiBand('C'), 'C');

  assert.equal(cleanbiBandDelta('A'), 0.35);
  assert.equal(cleanbiBandDelta('B'), 0);
  assert.equal(cleanbiBandDelta('C'), -0.35);

  const baselineLevers = {
    ...DEFAULT_DEAL_LEVERS,
    valueAddChips: [],
    cleanbiBand: 'B' as const,
  };
  const bResult = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, baselineLevers);
  const aResult = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...baselineLevers,
    cleanbiBand: 'A',
  });
  const cResult = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...baselineLevers,
    cleanbiBand: 'C',
  });

  assert.equal(bResult.adjustedMultiple, BASE_SDE_MULTIPLE);
  assert.equal(aResult.adjustedMultiple, Number((BASE_SDE_MULTIPLE + 0.35).toFixed(2)));
  assert.equal(cResult.adjustedMultiple, Number((BASE_SDE_MULTIPLE - 0.35).toFixed(2)));
  assert.ok(aResult.recommendedAskingPrice > bResult.recommendedAskingPrice);
  assert.ok(cResult.recommendedAskingPrice < bResult.recommendedAskingPrice);
});

test('Equipment age & fleet health adjusts multiple and immediate CapEx reserve', () => {
  const base = {
    ...DEFAULT_DEAL_LEVERS,
    cleanbiBand: 'B' as const,
    valueAddChips: [],
  };

  const modern = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...base,
    equipmentAge: '0_5',
  });
  const midLife = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...base,
    equipmentAge: '6_10',
  });
  const aging = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...base,
    equipmentAge: '11_15',
  });
  const retoolDue = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...base,
    equipmentAge: '15_plus',
  });

  assert.equal(modern.adjustedMultiple, 4.15);
  assert.equal(modern.immediateCapexReserve, 0);
  assert.equal(midLife.adjustedMultiple, 3.75);
  assert.equal(aging.adjustedMultiple, 3.35);
  assert.ok(aging.immediateCapexReserve > 0);
  assert.equal(retoolDue.adjustedMultiple, 3.0);
  assert.ok(retoolDue.immediateCapexReserve > aging.immediateCapexReserve);
  assert.ok(retoolDue.targetNegotiationPrice < aging.targetNegotiationPrice);
});

test('Remaining lease term applies haircut and flags <5 yrs as non-SBA-bankable', () => {
  const base = {
    ...DEFAULT_DEAL_LEVERS,
    cleanbiBand: 'B' as const,
    valueAddChips: [],
  };

  const tenPlus = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...base,
    leaseTerm: '10_plus',
  });
  const fiveToNine = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...base,
    leaseTerm: '5_9',
  });
  const underFive = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...base,
    leaseTerm: 'under_5',
  });

  assert.equal(tenPlus.sbaBankable, true);
  assert.equal(tenPlus.sbaWarning, null);

  assert.equal(fiveToNine.adjustedMultiple, 3.45);
  assert.equal(fiveToNine.sbaBankable, true);
  assert.ok(fiveToNine.sbaWarning && fiveToNine.sbaWarning.includes('5–9'));

  assert.equal(underFive.adjustedMultiple, 3.0);
  assert.equal(underFive.sbaBankable, false);
  assert.ok(underFive.sbaWarning && underFive.sbaWarning.includes('NOT SBA-bankable'));
  assert.ok(underFive.maxSbaBankableOffer < underFive.sbaThresholdIfLeaseExtended);
});

test('Books & payment system adjusts multiple (+0.25x card verified vs -0.45x coin unverified)', () => {
  const base = {
    ...DEFAULT_DEAL_LEVERS,
    cleanbiBand: 'B' as const,
    valueAddChips: [],
  };

  const cardVerified = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...base,
    booksVerification: 'card_verified',
  });
  const hybrid = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...base,
    booksVerification: 'hybrid',
  });
  const coinUnverified = evaluateActiveDealPricing(DEFAULT_DEAL_SIMULATOR_PRO_INPUT, {
    ...base,
    booksVerification: 'coin_unverified',
  });

  assert.equal(cardVerified.adjustedMultiple, 4.0);
  assert.equal(hybrid.adjustedMultiple, 3.75);
  assert.equal(coinUnverified.adjustedMultiple, 3.3);
});

test('solveMaxSbaBankableOffer yields exact purchase price clearing 1.25x DSCR', () => {
  const input = {
    ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    retoolEnabled: false,
  };
  const annualSde = 180_000;

  const maxOffer = solveMaxSbaBankableOffer({
    annualSde,
    downPaymentPercent: input.downPaymentPercent,
    sellerNotePercent: input.sellerNotePercent,
    sellerNoteRatePercent: input.sellerNoteRatePercent,
    sellerNoteTermYears: input.sellerNoteTermYears,
    sellerStandbyMonths: input.sellerStandbyMonths,
    sbaRatePercent: input.sbaRatePercent,
    sbaTermYears: input.sbaTermYears,
    fixedExtraAnnualDebtService: 0,
    targetDscr: SBA_MIN_DSCR,
  });

  assert.ok(maxOffer > 500_000);

  // Verify DSCR at maxOffer is right at 1.25x (±0.01 rounding tolerance)
  const stackAtMax = evaluateCapitalStack({
    ...input,
    askingPrice: maxOffer,
  });
  const dscrAtMax = annualSde / stackAtMax.totalYear1AnnualDebtService;
  assert.ok(Math.abs(dscrAtMax - 1.25) <= 0.01, `Expected ~1.25x DSCR, got ${dscrAtMax.toFixed(4)}`);

  // Offer $50k above maxOffer must drop below 1.25x DSCR
  const stackAbove = evaluateCapitalStack({
    ...input,
    askingPrice: maxOffer + 50_000,
  });
  assert.ok(annualSde / stackAbove.totalYear1AnnualDebtService < 1.25);
});

test('Value-add chips dynamically shift SDE, multiple, asking price, and real estate bankability', () => {
  const inputNoRetool = {
    ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    retoolEnabled: false,
  };
  const plain = evaluateActiveDealPricing(inputNoRetool, {
    ...DEFAULT_DEAL_LEVERS,
    leaseTerm: 'under_5',
    valueAddChips: [],
  });
  const withValueAdds = evaluateActiveDealPricing(inputNoRetool, {
    ...DEFAULT_DEAL_LEVERS,
    leaseTerm: 'under_5',
    valueAddChips: ['real_estate_included', 'wdf', 'pickup_delivery', 'vend_price_lift', 'dexter_retool'],
    realEstateValueEstimate: 400_000,
  });

  assert.equal(plain.sbaBankable, false);
  // Real Estate Included eliminates landlord lease risk and restores SBA bankability
  assert.equal(withValueAdds.sbaBankable, true);
  assert.equal(withValueAdds.realEstateAddonDollars, 400_000);
  assert.ok(withValueAdds.verifiedAnnualSde > plain.verifiedAnnualSde);
  assert.ok(withValueAdds.adjustedMultiple > plain.adjustedMultiple);
  assert.ok(withValueAdds.recommendedAskingPrice > plain.recommendedAskingPrice + 400_000);
});

test('deriveRegionalBenchmarks returns realistic operating benchmarks from CLEANBI™ grade', () => {
  const grade = evaluateAddressFreeGrade('2100 Ross Ave, Dallas, TX 75201');
  const benchmarks = deriveRegionalBenchmarks(grade);
  assert.ok(benchmarks.regionalBenchmarkMonthlyGross >= 14_000);
  assert.ok(benchmarks.regionalBenchmarkMonthlyRent >= 2_200);
  assert.ok(
    benchmarks.regionalWaterCostPerKGal >= 10.5 && benchmarks.regionalWaterCostPerKGal <= 19.5
  );
});

test('EBITDA dual valuation deducts Manager Salary and auto-switches to EBITDA at $1,000,000+', () => {
  const baseBelow1M = evaluateActiveDealPricing(
    {
      ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
      askingPrice: 650_000,
      monthlyGrossRevenue: 55_000,
      monthlyRent: 7_500,
      managerSalaryAnnual: 65_000,
      retoolEnabled: false,
    },
    { ...DEFAULT_DEAL_LEVERS }
  );

  assert.equal(baseBelow1M.autoEbitdaTriggered, false);
  assert.equal(baseBelow1M.activeValuationMode, 'sde');
  assert.equal(
    baseBelow1M.verifiedAnnualEbitda,
    Math.max(0, baseBelow1M.verifiedAnnualSde - 65_000)
  );
  assert.ok(baseBelow1M.adjustedEbitdaMultiple > baseBelow1M.adjustedMultiple);

  // At >= $1,000,000 asking price, auto-switches to EBITDA mode unless manually overridden
  const institutionalDeal = evaluateActiveDealPricing(
    {
      ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
      askingPrice: 1_850_000,
      monthlyGrossRevenue: 110_000,
      monthlyRent: 14_000,
      managerSalaryAnnual: 85_000,
      retoolEnabled: false,
    },
    { ...DEFAULT_DEAL_LEVERS }
  );

  assert.equal(institutionalDeal.autoEbitdaTriggered, true);
  assert.equal(institutionalDeal.activeValuationMode, 'ebitda');
  assert.equal(
    institutionalDeal.verifiedAnnualEbitda,
    Math.max(0, institutionalDeal.verifiedAnnualSde - 85_000)
  );
  assert.ok(institutionalDeal.askingEbitdaMultiple > institutionalDeal.askingSdeMultiple);

  // Manual toggle allows inspecting SDE even at $1M+
  const manualSdeOverride = evaluateActiveDealPricing(
    {
      ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
      askingPrice: 1_850_000,
      monthlyGrossRevenue: 110_000,
      managerSalaryAnnual: 85_000,
      retoolEnabled: false,
    },
    {
      ...DEFAULT_DEAL_LEVERS,
      valuationMode: 'sde',
      valuationModeManualOverride: true,
    }
  );
  assert.equal(manualSdeOverride.activeValuationMode, 'sde');
});

test('Real Estate Included switches SBA amortization to 25 years and accurately underwrites $1M-$3.5M deals', () => {
  const inputHighTier = {
    ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    askingPrice: 2_800_000,
    monthlyGrossRevenue: 145_000,
    monthlyRent: 16_000,
    monthlyWaterSewerBill: 11_000,
    monthlyGasElectricBill: 8_500,
    monthlyPayroll: 18_000,
    managerSalaryAnnual: 75_000,
    sbaTermYears: 10,
    retoolEnabled: false,
  };

  const businessOnly = evaluateActiveDealPricing(inputHighTier, {
    ...DEFAULT_DEAL_LEVERS,
    valueAddChips: [],
  });

  const withRealEstate = evaluateActiveDealPricing(inputHighTier, {
    ...DEFAULT_DEAL_LEVERS,
    valueAddChips: ['real_estate_included'],
    realEstateValueEstimate: 1_650_000,
  });

  assert.equal(businessOnly.effectiveSbaTermYears, 10);
  assert.equal(businessOnly.realEstateAmortizationActive, false);

  assert.equal(withRealEstate.effectiveSbaTermYears, 25);
  assert.equal(withRealEstate.realEstateAmortizationActive, true);
  assert.equal(withRealEstate.realEstateAddonDollars, 1_650_000);

  // 25-year amortization lowers monthly & annual debt service dramatically and boosts DSCR & Max SBA Offer
  assert.ok(
    withRealEstate.effectiveMonthlyDebtService < businessOnly.effectiveMonthlyDebtService,
    '25-yr amortization must lower monthly debt service'
  );
  assert.ok(
    withRealEstate.effectiveDscr > businessOnly.effectiveDscr,
    '25-yr amortization + rent removal must boost DSCR'
  );
  assert.ok(
    withRealEstate.effectiveYear1NetCashFlow > businessOnly.effectiveYear1NetCashFlow,
    '25-yr amortization + rent removal must boost Year-1 Net Cash Flow'
  );
  assert.ok(
    withRealEstate.maxSbaBankableOffer > businessOnly.maxSbaBankableOffer,
    '25-yr amortization must expand Max SBA-Bankable Offer for $1M-$3.5M real-estate listings'
  );
});

