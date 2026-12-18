import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOV_BENCHMARK_MULTIPLE_PRESETS,
  BOV_MULTIPLIER_SLIDER_BOUNDS,
  buildLeadMailtoUrl,
  calculateBOV,
  calculateExitPrepLift,
  calculateReferralFee,
  clampBovSliderMultiple,
  escapeCsvCell,
  exportBuyersToCsv,
  exportDealsToCsv,
  extractCityAndStateFromAddress,
  extractStatesFromLocation,
  generateFacebookGroupTeaser,
  generateGseBuyerSummary,
  generateGseDealSummary,
  isHotBuyer,
  isMotivatedSeller,
  matchBuyersToDeal,
  matchDealsToBuyer,
  resolveBuyerPipelineStatus,
  simulateBovAtMultiple,
  verifyRevenueFromWaterBill,
  type BrokerDeal,
  type VerifiedBuyer,
} from './broker-underwriting';

test('verifyRevenueFromWaterBill flags overstated seller P&L accurately', () => {
  const res = verifyRevenueFromWaterBill({
    monthlyWaterGallons: 80000,
    gallonsPerWashCycle: 25,
    avgWashVendPrice: 4.0,
    dryerRevenueRatio: 0.4,
    wdfMonthlyRevenue: 0,
    monthlyUtilityTotal: 4200,
    sellerClaimedAnnualGross: 290000,
  });

  assert.equal(res.monthlyWashCycles, 3200);
  assert.equal(res.verifiedAnnualGross, 215040);
  assert.equal(res.verdict, 'overstated_risk');
  assert.ok(res.variancePercent < -12);
});

test('verifyRevenueFromWaterBill confirms aligned revenue within 12% band', () => {
  const res = verifyRevenueFromWaterBill({
    monthlyWaterGallons: 100000,
    gallonsPerWashCycle: 20,
    avgWashVendPrice: 4.5,
    dryerRevenueRatio: 0.4,
    wdfMonthlyRevenue: 2000,
    monthlyUtilityTotal: 6000,
    sellerClaimedAnnualGross: 395000,
  });

  assert.equal(res.verifiedAnnualGross, 402000);
  assert.equal(res.verdict, 'verified');
});

test('calculateBOV penalizes short lease (<5 yrs) and adds real estate value when included', () => {
  const shortLease = calculateBOV({
    archetype: 'modernized_high_spin',
    annualGross: 300000,
    annualSde: 100000,
    monthlyRent: 4000,
    leaseYearsRemaining: 3,
    realEstateValue: 0,
    capexDeduction: 15000,
  });

  assert.equal(shortLease.leaseHealth, 'deal_killer');
  assert.equal(shortLease.multipleRange.mid, 3.25);
  assert.equal(shortLease.totalSuggestedPrice.mid, 310000);

  const withRE = calculateBOV({
    archetype: 'real_estate_included',
    annualGross: 320000,
    annualSde: 110000,
    monthlyRent: 0,
    leaseYearsRemaining: 0,
    realEstateValue: 550000,
    capexDeduction: 0,
  });

  assert.equal(withRE.leaseHealth, 'bankable');
  assert.equal(withRE.businessValue.mid, 412500);
  assert.equal(withRE.totalSuggestedPrice.mid, 962500);
});

test('clampBovSliderMultiple and simulateBovAtMultiple compute variable exit valuations across 2.5x–4.5x', () => {
  assert.equal(BOV_MULTIPLIER_SLIDER_BOUNDS.min, 2.5);
  assert.equal(BOV_MULTIPLIER_SLIDER_BOUNDS.max, 4.5);
  assert.deepEqual(
    BOV_BENCHMARK_MULTIPLE_PRESETS.map((p) => p.value),
    [3.0, 3.5, 4.0]
  );
  assert.equal(clampBovSliderMultiple(1.9), 2.5);
  assert.equal(clampBovSliderMultiple(5.2), 4.5);
  assert.equal(clampBovSliderMultiple(3.33), 3.35);

  const input = {
    archetype: 'modernized_high_spin' as const,
    annualGross: 320000,
    annualSde: 100000,
    monthlyRent: 4200,
    leaseYearsRemaining: 10,
    realEstateValue: 0,
    capexDeduction: 10000,
  };
  const base = calculateBOV(input);
  // Base mid is 4.0x -> 100k * 4 - 10k = 390,000
  assert.equal(base.multipleRange.mid, 4.0);
  assert.equal(base.totalSuggestedPrice.mid, 390000);

  const lowSim = simulateBovAtMultiple(input, 2.5, base);
  assert.equal(lowSim.simulatedMultiple, 2.5);
  assert.equal(lowSim.simulatedBusinessValue, 240000);
  assert.equal(lowSim.simulatedExitPrice, 240000);
  assert.equal(lowSim.varianceVsModelDollars, -150000);
  assert.equal(lowSim.pricingPosition, 'below_band');
  assert.equal(lowSim.impliedGrossMultiple, 0.75);

  const highSim = simulateBovAtMultiple(input, 4.5, base);
  assert.equal(highSim.simulatedMultiple, 4.5);
  assert.equal(highSim.simulatedExitPrice, 440000);
  assert.equal(highSim.varianceVsModelDollars, 50000);
  assert.equal(highSim.pricingPosition, 'within_band');

  const withRealEstate = simulateBovAtMultiple(
    {
      ...input,
      archetype: 'real_estate_included',
      realEstateValue: 500000,
    },
    4.5
  );
  assert.equal(withRealEstate.simulatedBusinessValue, 440000);
  assert.equal(withRealEstate.simulatedExitPrice, 940000);
  assert.equal(withRealEstate.realEstateContribution, 500000);
});

test('calculateExitPrepLift computes compounded SDE and multiple expansion equity gain', () => {
  const res = calculateExitPrepLift({
    currentAnnualGross: 250000,
    currentAnnualSde: 75000,
    currentMultiple: 3.0,
    vendPriceLiftPercent: 10,
    utilityTrimPercentOfGross: 3,
    addedMonthlyWdfNet: 1500,
    leaseExtensionMultipleLift: 0.75,
  });

  assert.equal(res.currentValue, 225000);
  assert.equal(res.projectedAnnualSde, 121750);
  assert.equal(res.projectedMultiple, 3.75);
  assert.equal(res.projectedExitValue, 456563);
  assert.equal(res.equityGain, 231563);
});

const SAMPLE_DEAL: BrokerDeal = {
  id: 'd1',
  codeName: 'Dallas High-Spin',
  city: 'Dallas',
  state: 'TX',
  archetype: 'modernized_high_spin',
  stage: 'bov_issued',
  crmSyncStatus: 'pushed_to_gse',
  gseDealId: 'GSE-4021',
  askingPrice: 360000,
  annualGross: 290000,
  annualSde: 95000,
  monthlyRent: 4100,
  leaseYearsRemaining: 12,
  machineCount: 44,
  sqFt: 2400,
  cleanbiScore: 84,
  coBrokerName: 'Grand Stage Exits',
  notes: 'Clean books, "high-spin" Speed Queen floor',
  createdAt: '2026-11-27T00:00:00Z',
};

const SAMPLE_BUYERS: VerifiedBuyer[] = [
  {
    id: 'b1',
    name: 'Strong TX Buyer',
    contact: 'fb/txbuyer',
    email: 'txbuyer@example.com',
    phone: '214-555-0199',
    targetLocation: 'Dallas-Fort Worth',
    targetStates: ['TX', 'OK'],
    minBudget: 250000,
    maxBudget: 500000,
    liquidCapital: 120000,
    qualification: 'sba_prequal',
    timeline: 'immediate_30d',
    serviceInterests: ['financing', 'consulting'],
    preferredArchetypes: ['modernized_high_spin'],
    crmSyncStatus: 'washbizhub_only',
    gseDealId: '',
    source: 'public_intake',
    notes: 'Ready to close, needs SBA 7(a)',
    createdAt: '2026-11-27T00:00:00Z',
  },
  {
    id: 'b2',
    name: 'Off-Market CA Small Buyer',
    contact: 'fb/cabuyer',
    targetStates: ['CA'],
    minBudget: 80000,
    maxBudget: 150000,
    liquidCapital: 25000,
    qualification: 'unverified',
    timeline: '6_12_months',
    serviceInterests: [],
    preferredArchetypes: ['zombie_mat'],
    crmSyncStatus: 'washbizhub_only',
    gseDealId: '',
    source: 'broker_desk',
    notes: '',
    createdAt: '2026-11-27T00:00:00Z',
  },
];

test('matchBuyersToDeal ranks qualified matching buyers highest and filters mismatches', () => {
  const matches = matchBuyersToDeal(SAMPLE_DEAL, SAMPLE_BUYERS);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].buyer.id, 'b1');
  assert.equal(matches[0].score, 100);
});

test('calculateReferralFee computes exact 25% Grand Stage Exits partner payout', () => {
  const res = calculateReferralFee(12000, 25);
  assert.equal(res.partnerPayout, 3000);
  assert.equal(res.netRetained, 9000);
});

test('generateFacebookGroupTeaser outputs confidential listing without leaking store codeName', () => {
  const deal: BrokerDeal = {
    ...SAMPLE_DEAL,
    id: 'd2',
    codeName: 'Secret Oak Street Laundry',
    city: 'Austin',
    state: 'tx',
    askingPrice: 400000,
    annualGross: 320000,
    annualSde: 100000,
  };

  const teaser = generateFacebookGroupTeaser(deal);
  assert.ok(teaser.includes('Austin, TX'));
  assert.ok(teaser.includes('$400,000 (4.00x SDE)'));
  assert.ok(!teaser.includes('Secret Oak Street Laundry'));
});

test('generateGseDealSummary and generateGseBuyerSummary include GSE CRM status and IDs', () => {
  const dealSummary = generateGseDealSummary(SAMPLE_DEAL);
  assert.ok(dealSummary.includes('Pushed to GSE CRM (GSE ID: GSE-4021)'));
  assert.ok(dealSummary.includes('Dallas, TX'));
  assert.ok(dealSummary.includes('$360,000'));

  const buyerSummary = generateGseBuyerSummary(SAMPLE_BUYERS[0]);
  assert.ok(buyerSummary.includes('WashBizHub Only'));
  assert.ok(buyerSummary.includes('Dallas-Fort Worth'));
  assert.ok(buyerSummary.includes('Financing / SBA, Consulting'));
  assert.ok(buyerSummary.includes('Immediate (0–30 days)'));
});

test('CSV export properly escapes commas, double quotes, and newlines per RFC-4180', () => {
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeCsvCell('Dallas, TX'), '"Dallas, TX"');
  assert.equal(escapeCsvCell('Said "Yes"'), '"Said ""Yes"""');

  const dealsCsv = exportDealsToCsv([SAMPLE_DEAL]);
  const dealLines = dealsCsv.split('\r\n');
  assert.equal(dealLines.length, 2);
  assert.ok(dealLines[0].includes('CRM Sync Status,GSE Deal ID'));
  assert.ok(dealLines[1].includes('Pushed to GSE CRM,GSE-4021'));
  assert.ok(dealLines[1].includes('"Clean books, ""high-spin"" Speed Queen floor"'));

  const buyersCsv = exportBuyersToCsv(SAMPLE_BUYERS);
  const buyerLines = buyersCsv.split('\r\n');
  assert.equal(buyerLines.length, 3);
  assert.ok(buyerLines[0].includes('CRM Sync Status,GSE Deal ID,Source'));
  assert.ok(buyerLines[1].includes('WashBizHub Only,,Public /buyers Intake'));
});

test('isHotBuyer and isMotivatedSeller enforce exact qualification rules', () => {
  assert.equal(isHotBuyer({ liquidCapital: 100_000, timeline: 'immediate_30d' }), true);
  assert.equal(isHotBuyer({ liquidCapital: 250_000, timeline: '1_3_months' }), true);
  assert.equal(isHotBuyer({ liquidCapital: 99_999, timeline: 'immediate_30d' }), false);
  assert.equal(isHotBuyer({ liquidCapital: 300_000, timeline: '3_6_months' }), false);
  assert.equal(isHotBuyer({ liquidCapital: 300_000, timeline: 'exploring' }), false);

  assert.equal(isMotivatedSeller('immediate_30d'), true);
  assert.equal(isMotivatedSeller('3_6_months'), true);
  assert.equal(isMotivatedSeller('6_18_months'), false);
  assert.equal(isMotivatedSeller('exploring'), false);
  assert.equal(isMotivatedSeller(undefined), false);

  assert.equal(
    resolveBuyerPipelineStatus({ qualification: 'unverified' }),
    'new'
  );
  assert.equal(
    resolveBuyerPipelineStatus({ qualification: 'pof_verified' }),
    'pof_verified'
  );
  assert.equal(
    resolveBuyerPipelineStatus({ qualification: 'pof_verified', pipelineStatus: 'matched' }),
    'matched'
  );
});

test('extractStatesFromLocation and extractCityAndStateFromAddress parse metros and states without false positives', () => {
  assert.deepEqual(extractStatesFromLocation('Dallas, TX'), ['TX']);
  assert.deepEqual(extractStatesFromLocation('Austin Texas & Oklahoma').sort(), ['OK', 'TX']);
  assert.deepEqual(extractStatesFromLocation('Phoenix metro'), ['AZ']);
  assert.deepEqual(extractStatesFromLocation('Nationwide / Anywhere in US'), ['ANY']);
  // Ensure lowercase "in" does not falsely trigger Indiana (IN)
  assert.deepEqual(extractStatesFromLocation('Looking in my local area'), ['ANY']);

  assert.deepEqual(
    extractCityAndStateFromAddress('2100 Ross Ave, Dallas, TX 75201'),
    { city: 'Dallas', state: 'TX' }
  );
  assert.deepEqual(
    extractCityAndStateFromAddress('Tampa, FL'),
    { city: 'Tampa', state: 'FL' }
  );
});

test('matchBuyersToDeal prioritizes Hot Buyers first and handles Need Valuation / BOV deals', () => {
  const nonHotHigherQualBuyer: VerifiedBuyer = {
    ...SAMPLE_BUYERS[0],
    id: 'b-nonhot',
    name: 'Slow POF Buyer',
    timeline: '3_6_months',
    liquidCapital: 150_000,
    hotBuyer: false,
    qualification: 'sba_prequal',
  };
  const hotBuyer: VerifiedBuyer = {
    ...SAMPLE_BUYERS[0],
    id: 'b-hot',
    name: 'Fast Hot Buyer',
    timeline: 'immediate_30d',
    liquidCapital: 150_000,
    hotBuyer: true,
    qualification: 'unverified',
  };

  const matches = matchBuyersToDeal(SAMPLE_DEAL, [nonHotHigherQualBuyer, hotBuyer]);
  assert.equal(matches.length, 2);
  assert.equal(matches[0].buyer.id, 'b-hot');
  assert.equal(matches[0].isHotBuyer, true);
  assert.equal(matches[1].buyer.id, 'b-nonhot');

  const bovDeal: BrokerDeal = {
    ...SAMPLE_DEAL,
    id: 'd-bov',
    askingPrice: 0,
    annualSde: 0,
    annualGross: 0,
    needValuation: true,
    sellingTimeline: 'immediate_30d',
    motivatedSeller: true,
  };
  const bovMatches = matchBuyersToDeal(bovDeal, [hotBuyer]);
  assert.equal(bovMatches.length, 1);
  assert.ok(bovMatches[0].reasons.some((r) => r.includes('Valuation / BOV pending')));
});

test('matchDealsToBuyer returns matching Seller Deals for a Verified Buyer', () => {
  const caDeal: BrokerDeal = {
    ...SAMPLE_DEAL,
    id: 'd-ca',
    city: 'Los Angeles',
    state: 'CA',
    askingPrice: 120_000,
    archetype: 'zombie_mat',
    sellingTimeline: '3_6_months',
  };
  const dealsForTxBuyer = matchDealsToBuyer(SAMPLE_BUYERS[0], [SAMPLE_DEAL, caDeal]);
  assert.equal(dealsForTxBuyer.length, 1);
  assert.equal(dealsForTxBuyer[0].deal.id, 'd1');
  assert.ok(dealsForTxBuyer[0].score >= 85);

  const mailto = buildLeadMailtoUrl({
    to: 'thelaundromatfb@gmail.com',
    subject: 'Hot Buyer Lead',
    body: ['Name: Alex', 'Market: Dallas, TX'].join('\n'),
  });
  assert.ok(mailto.startsWith('mailto:thelaundromatfb@gmail.com?subject='));
  assert.ok(mailto.includes('Hot%20Buyer%20Lead'));
});
