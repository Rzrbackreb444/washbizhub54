import test from 'node:test';
import assert from 'node:assert/strict';
import {
  translateCleanbiResult,
  translateDealMetrics,
  translateDueDiligenceSummary,
  translateFaultCodeDiagnosis,
  translateStoreCommandModule,
} from './plain-english-translator';
import { GRAND_STAGE_COMPLIANCE_NOTICE } from '../config/brand-constants';

test('translateCleanbiResult produces plain-English verdict, 4 metrics, 5-point plan, and compliance briefing', () => {
  const res = translateCleanbiResult({
    address: '2100 Ross Ave, Dallas, TX 75201',
    score: 94,
    grade: 'A',
    renterDensityPercent: 67,
    medianHouseholdIncome: 58_000,
    competitorsWithin1_5Miles: 4,
    avgRivalRating: 3.4,
    topComplaintTheme: 'Cleanliness & Broken Dryers — 34% of negative reviews',
    syncedAnnualSde: 138_000,
  });

  assert.equal(res.tone, 'strong');
  assert.equal(res.metrics.length, 4);
  assert.equal(res.prioritizedActionPlan.length, 5);
  assert.ok(res.plainEnglishVerdict.includes('67%'));
  assert.ok(res.plainEnglishVerdict.includes('3.4★'));
  assert.ok(res.plainEnglishVerdict.includes('4.0x–4.8x Recast SDE'));
  assert.ok(res.plainEnglishVerdict.includes('$138,000/yr'));
  assert.ok(res.metrics[0].metricLabel.includes('SDE'));
  assert.ok(res.prioritizedActionPlan.some((step) => step.includes('Recast SDE')));
  assert.ok(res.executiveBriefText.includes(GRAND_STAGE_COMPLIANCE_NOTICE));
});

test('translateDealMetrics flags sub-1.25x DSCR and recommends exact SBA counter-offer price', () => {
  const res = translateDealMetrics({
    propertyLabel: '1420 Main St, Columbus, OH',
    askingPrice: 520_000,
    annualGrossRevenue: 240_000,
    monthlyRent: 5_600,
    annualSde: 82_000,
    dscr: 1.08,
    adjustedMultiple: 3.4,
    year1NetCashFlow: 6_200,
    maxSbaBankableOffer: 395_000,
    utilityToRevenuePercent: 31.5,
    leaseRemainingYears: 6,
    capexDeduction: 45_000,
  });

  assert.equal(res.tone, 'risk');
  assert.equal(res.metrics.length, 4);
  assert.ok(res.plainEnglishVerdict.includes('1.08x DSCR'));
  assert.ok(res.plainEnglishVerdict.includes('$82,000/yr in Recast SDE'));
  assert.ok(res.exactNextMove.includes('$350,000'));
  assert.ok(res.executiveBriefText.includes('Recast SDE $82,000/yr'));
  assert.ok(res.executiveBriefText.includes(GRAND_STAGE_COMPLIANCE_NOTICE));
  assert.equal(res.metrics.find((m) => m.id === 'upg')?.tone, 'risk');
  assert.equal(res.metrics.find((m) => m.id === 'rent_to_rev')?.tone, 'risk');
  const sdeCard = res.metrics.find((m) => m.id === 'recast_payback');
  assert.ok(sdeCard?.metricLabel.includes('Recast SDE'));
  assert.ok(sdeCard?.metricValue.includes('$82,000/yr'));
  assert.ok(sdeCard?.whyItMatters.includes("Seller's Discretionary Earnings"));
  assert.ok(res.prioritizedActionPlan[4].includes('Recast SDE'));
});

test('translateDealMetrics enforces 0.0% Rent-to-Revenue and zero Rent Trap copy when realEstateIncluded is true', () => {
  const res = translateDealMetrics({
    propertyLabel: '3113 Phoenix Ave, Fort Smith, AR 72903',
    askingPrice: 680_000,
    annualGrossRevenue: 354_000,
    monthlyRent: 9_900, // Even if raw lease rent was 33.6%, Owned RE must enforce 0.0%
    annualSde: 142_000,
    dscr: 1.52,
    adjustedMultiple: 3.9,
    year1NetCashFlow: 48_000,
    maxSbaBankableOffer: 740_000,
    utilityToRevenuePercent: 18.2,
    leaseRemainingYears: 4,
    capexDeduction: 0,
    realEstateIncluded: true,
  });

  const rentCard = res.metrics.find((m) => m.id === 'rent_to_rev');
  assert.equal(rentCard?.metricValue, '0.0%');
  assert.equal(rentCard?.tone, 'strong');
  assert.ok(rentCard?.statusLabel.includes('Owned RE'));
  assert.ok(!res.plainEnglishVerdict.toLowerCase().includes('rent trap'));
  assert.ok(!res.counterOfferScript.toLowerCase().includes('assignable lease'));
  assert.ok(res.counterOfferScript.includes('0.0% rent-to-revenue'));
  assert.ok(res.prioritizedActionPlan.every((step) => !step.toLowerCase().includes('rent ≤20%')));
});

test('translateDueDiligenceSummary explains CapEx deductions and overstated water variance', () => {
  const res = translateDueDiligenceSummary({
    propertyLabel: '1420 Main St, Columbus, OH',
    askingPrice: 425_000,
    adjustedOfferPrice: 310_000,
    recommendedCapexDeduction: 115_000,
    riskScore: 68,
    flaggedCount: 4,
    dealBreakerCount: 1,
    waterVariancePercent: 24,
    waterExceedsWarning: true,
  });

  assert.equal(res.tone, 'risk');
  assert.ok(res.plainEnglishVerdict.includes('$115,000'));
  assert.equal(res.metrics.find((m) => m.id === 'dd_water')?.tone, 'risk');
  assert.ok(res.counterOfferScript.includes('$310,000'));
});

test('translateStoreCommandModule and translateFaultCodeDiagnosis cover Door 2 and Door 3 cleanly', () => {
  const util = translateStoreCommandModule({
    module: 'utility',
    upgPercent: 32.4,
    costPerLoadUsd: 1.65,
    waterLeakAlert: true,
  });
  assert.equal(util.tone, 'risk');
  assert.ok(util.whyItMatters.includes('Grade C'));

  const tpd = translateStoreCommandModule({
    module: 'tpd',
    tpd: 3.4,
    revPerSqFt: 118,
    claUpsideUsd: 84_000,
  });
  assert.equal(tpd.tone, 'caution');
  assert.ok(tpd.riskOrUpside.includes('$84,000'));

  const sens = translateStoreCommandModule({
    module: 'sensitivity',
    wdfLbsPerShift: 95,
    wdfBreakevenLbs: 115,
    summerReserveUsd: 12_000,
    valuationLiftUsd: -18_000,
  });
  assert.equal(sens.tone, 'risk');
  assert.ok(sens.exactNextMove.includes('115 lbs/shift'));

  const pud = translateStoreCommandModule({
    module: 'pud',
    pudMonthlyNetUsd: 3_200,
    pudProfitPerStopUsd: 11.4,
    pudBreakEvenStops: 6,
    pudCurrentStopsPerDay: 12,
  });
  assert.equal(pud.tone, 'strong');

  const fault = translateFaultCodeDiagnosis({
    manufacturer: 'Speed Queen',
    code: 'Er_dL',
    title: 'Door Lock Failure',
    machineType: 'Washer',
    severity: 'high',
    estimatedRepairMinutes: 45,
    estPartsLowUsd: 135,
    estTotalRepairUsd: 230,
  });
  assert.equal(fault.tone, 'caution');
  assert.ok(fault.metricValue.includes('$230'));
});
