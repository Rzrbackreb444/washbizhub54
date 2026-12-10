import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIT_CATEGORIES,
  AUDIT_CHECKLIST_ITEMS,
  calculateWaterRealityCheck,
  createDefaultAuditState,
  evaluateDueDiligenceAudit,
} from './due-diligence-auditor.ts';

test('due-diligence auditor defines all 5 required inspection categories and 19 field items', () => {
  assert.deepEqual(
    AUDIT_CATEGORIES.map((c) => c.letter),
    ['A', 'B', 'C', 'D', 'E']
  );
  assert.equal(AUDIT_CHECKLIST_ITEMS.length, 19);
  for (const cat of AUDIT_CATEGORIES) {
    const items = AUDIT_CHECKLIST_ITEMS.filter((item) => item.categoryId === cat.id);
    assert.ok(items.length >= 2, `Category ${cat.id} should have at least 2 items`);
  }
});

test('due-diligence auditor returns clean Proceed verdict with $0 deductions when nothing is flagged', () => {
  const state = createDefaultAuditState();
  state.lease_term_sub_10.status = 'pass';
  state.fin_tax_returns.status = 'pass';

  const summary = evaluateDueDiligenceAudit(state, 425_000);
  assert.equal(summary.riskScore, 0);
  assert.equal(summary.verdict, 'PROCEED_TO_LOI');
  assert.equal(summary.recommendedCapexDeduction, 0);
  assert.equal(summary.adjustedOfferPrice, 425_000);
  assert.equal(summary.passedCount, 2);
  assert.equal(summary.flaggedCount, 0);
  assert.equal(summary.talkingPoints.length, 0);
});

test('due-diligence auditor calculates CapEx deductions, adjusted offer price, and prioritizes deal-breaker talking points', () => {
  const state = createDefaultAuditState();
  state.lease_term_sub_10.status = 'flagged'; // deal_breaker, $45k, weight 18
  state.mech_hot_water_boiler.status = 'flagged'; // major, $16k, weight 9
  state.mech_hot_water_boiler.customDeductionDollars = 20_000;
  state.comp_vacant_retail.status = 'flagged'; // moderate, $8k, weight 5

  const summary = evaluateDueDiligenceAudit(state, 400_000);
  assert.equal(summary.flaggedCount, 3);
  assert.equal(summary.dealBreakerCount, 1);
  assert.equal(summary.riskScore, 32);
  assert.equal(summary.verdict, 'RETRADE_HEAVILY');
  assert.equal(summary.recommendedCapexDeduction, 73_000);
  assert.equal(summary.adjustedOfferPrice, 327_000);
  assert.equal(summary.talkingPoints[0].itemId, 'lease_term_sub_10');
  assert.equal(summary.talkingPoints[1].itemId, 'mech_hot_water_boiler');
  assert.equal(summary.talkingPoints[2].itemId, 'comp_vacant_retail');
  assert.equal(summary.shouldTriggerWalkAwayBanner, true);
});

test('due-diligence auditor triggers WALK_AWAY verdict when 2+ deal-breakers are flagged and clamps adjusted offer at $0', () => {
  const state = createDefaultAuditState();
  state.lease_term_sub_10.status = 'flagged';
  state.fin_water_variance.status = 'flagged';

  const summary = evaluateDueDiligenceAudit(state, 80_000);
  assert.equal(summary.verdict, 'WALK_AWAY');
  assert.equal(summary.dealBreakerCount, 2);
  assert.equal(summary.recommendedCapexDeduction, 95_000);
  assert.equal(summary.adjustedOfferPrice, 0);
  assert.equal(summary.shouldTriggerWalkAwayBanner, true);
});

test('due-diligence water reality check detects >15% revenue overstatement accurately', () => {
  // 60,000 gal / 24 gal per cycle = 2,500 loads * $4.00 * 1.35 = $13,500 implied gross
  const flagged = calculateWaterRealityCheck({
    monthlyWaterGallons: 60_000,
    gallonsPerWashCycle: 24,
    averageVendPrice: 4.0,
    dryerToWasherMultiplier: 1.35,
    claimedMonthlyGross: 20_000,
  });
  assert.equal(flagged.estimatedMonthlyLoads, 2500);
  assert.equal(flagged.impliedMonthlyGross, 13_500);
  assert.equal(flagged.variancePercent, 32.5);
  assert.equal(flagged.exceedsWarningThreshold, true);

  const healthy = calculateWaterRealityCheck({
    monthlyWaterGallons: 85_000,
    gallonsPerWashCycle: 24,
    averageVendPrice: 4.25,
    dryerToWasherMultiplier: 1.35,
    claimedMonthlyGross: 20_000,
  });
  assert.equal(healthy.exceedsWarningThreshold, false);
});
