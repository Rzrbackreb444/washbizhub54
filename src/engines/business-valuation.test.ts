import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateBusinessValuation,
  getIndustryProfile,
  INDUSTRY_PROFILES,
} from './business-valuation.ts';

/**
 * Hand-checked acceptance cases for the any-business valuation engine.
 * Every band traces to RESEARCH-AND-SPEC.md (BizBuySell closed sales
 * 2021–2025 unless the industry note says otherwise). The laundromat BOV
 * engine is a separate module and is not touched by this engine; its anchors
 * (Test A $103,000/4.30x/56%, Test B $220,000/4.40x/50%) are proven by
 * bov-valuation-engine.test.ts in the same suite run.
 */

describe('business valuation — industry library integrity', () => {
  test('every profile has an ordered band and a sourced note', () => {
    for (const p of INDUSTRY_PROFILES) {
      assert.ok(p.bandLow < p.bandMid && p.bandMid < p.bandHigh, `${p.id} band order`);
      assert.ok(p.note.length > 40, `${p.id} carries an honesty note`);
    }
    assert.equal(getIndustryProfile('restaurant')?.bandMid, 1.85);
    assert.equal(getIndustryProfile('does-not-exist'), null);
  });
});

describe('business valuation — hand-checked math', () => {
  test('Restaurant recast: net income + add-backs rebuilds SDE, factors land above median', () => {
    // Hand math:
    //   SDE = 40,000 net + 55,000 owner salary + 6,000 benefits + 4,000 interest
    //       + 8,000 depreciation + 2,000 one-time + 5,000 personal = 120,000.
    //   Factors: 8 yrs (+0.15) + owner-operator (−0.15) + 7-yr lease (+0.10)
    //       + flat trend (0) + rent 78,000/700,000 = 11.1% (no factor) = +0.10.
    //   Position = 0.5 + 0.10/2 = 0.55 → piecewise above median:
    //   multiple = 1.85 + (0.05/0.5) × (2.53 − 1.85) = 1.918 → 1.92.
    //   Mid = 120,000 × 1.92 = 230,400. Low = ×1.34 = 160,800. High = ×2.53 = 303,600.
    //   Kremers: recast 18 + capped add-back credit 10 + revenue 12 + tax returns 18
    //       + rent 8 + lease 8 + years 8 + involvement 7 + trend 7 + RE status 6 = 102
    //       → closed-sale cap 95.
    const res = evaluateBusinessValuation({
      industryId: 'restaurant',
      annualRevenue: 700_000,
      netIncome: 40_000,
      ownerSalary: 55_000,
      ownerBenefits: 6_000,
      interest: 4_000,
      depreciationAmortization: 8_000,
      oneTimeExpenses: 2_000,
      personalExpenses: 5_000,
      monthlyRent: 6_500,
      leaseYearsRemaining: 7,
      yearsInBusiness: 8,
      ownerInvolvement: 'owner_operator',
      revenueTrend: 'flat',
      realEstateIncluded: false,
      financialVerification: 'tax_returns',
    });
    assert.equal(res.status, 'valued');
    assert.equal(res.earningsBasisUsed, 'recast');
    assert.equal(res.earnings, 120_000);
    assert.equal(res.appliedMultiple, 1.92);
    assert.equal(res.valueMid, 230_400);
    assert.equal(res.valueLow, 160_800);
    assert.equal(res.valueHigh, 303_600);
    assert.equal(res.kremersScore?.score, 95);
    assert.equal(res.kremersScore?.label, 'Strong');
    assert.equal(res.sba?.verdict, 'bankable');
    assert.ok((res.sba?.dscr ?? 0) > 1.25);
  });

  test('HVAC direct SDE with no other factors lands exactly on the closed-sale median', () => {
    // Hand math: no factors → position 0.5 → applied multiple = bandMid 2.58.
    //   Mid = 200,000 × 2.58 = 516,000. Low = ×1.99 = 398,000. High = ×3.33 = 666,000.
    //   Kremers: direct 24 + RE status 6 = 30 → "Rough estimate", and the missing
    //   list names what was not provided instead of inventing it.
    const res = evaluateBusinessValuation({
      industryId: 'hvac',
      earningsDirect: 200_000,
      realEstateIncluded: false,
    });
    assert.equal(res.status, 'valued');
    assert.equal(res.earningsBasisUsed, 'direct');
    assert.equal(res.appliedMultiple, 2.58);
    assert.equal(res.valueMid, 516_000);
    assert.equal(res.valueLow, 398_000);
    assert.equal(res.valueHigh, 666_000);
    assert.equal(res.kremersScore?.score, 30);
    assert.equal(res.kremersScore?.label, 'Rough estimate');
    assert.ok(res.missingInputs.some((m) => m.includes('annual revenue')));
    assert.ok(res.missingInputs.some((m) => m.includes('lease years')));
    assert.equal(res.sba?.downPaymentPct, 10);
    assert.equal(res.sba?.verdict, 'bankable');
  });

  test('Car wash uses the conservative working band, 15% special-purpose down, RE kept separate', () => {
    // Hand math: factors absentee (+0.35) + 12 yrs (+0.30) + growing (+0.25)
    //   + earnings ≥$250K size step (+0.10) = +1.00 → clamped position 1.0
    //   → multiple = band high 4.2.
    //   Mid = 300,000 × 4.2 = 1,260,000. Low = ×2.4 = 720,000. High = ×4.2 = 1,260,000.
    //   Total with RE = 1,260,000 + 900,000 = 2,160,000 (RE never inside the multiple).
    //   Kremers: 24 + 12 + 8 + 7 + 7 + 6 = 64 (rent/lease skipped — RE included),
    //   mixed-sourcing cap 78 does not bind → 64 "Solid".
    const res = evaluateBusinessValuation({
      industryId: 'car-wash',
      earningsDirect: 300_000,
      annualRevenue: 900_000,
      yearsInBusiness: 12,
      ownerInvolvement: 'absentee',
      revenueTrend: 'growing',
      realEstateIncluded: true,
      realEstateValue: 900_000,
    });
    assert.equal(res.status, 'valued');
    assert.equal(res.appliedMultiple, 4.2);
    assert.equal(res.valueMid, 1_260_000);
    assert.equal(res.valueLow, 720_000);
    assert.equal(res.valueHigh, 1_260_000);
    assert.equal(res.realEstateValue, 900_000);
    assert.equal(res.totalWithRealEstate, 2_160_000);
    assert.equal(res.kremersScore?.score, 64);
    assert.equal(res.kremersScore?.label, 'Solid');
    assert.equal(res.sba?.downPaymentPct, 15);
    assert.ok(res.sourceNote?.includes('conservative'));
  });

  test('Self-storage inverts through the cap rate — no SDE multiple is ever applied', () => {
    // Hand math: no factors → position 0.5 → cap rate = bandMid 6.0%.
    //   Mid = 180,000 / 0.06 = 3,000,000. Low = /0.07 = 2,571,400 (rounded).
    //   High = /0.05 = 3,600,000.
    //   SBA screen: 15% down (special-purpose), 10-yr term on a $3.0M price basis
    //   → annual debt service ≈ $413K → DSCR ≈ 0.44 → below coverage, honestly.
    const res = evaluateBusinessValuation({
      industryId: 'self-storage',
      earningsDirect: 180_000,
      realEstateIncluded: true,
    });
    assert.equal(res.status, 'valued');
    assert.equal(res.basis, 'cap_rate');
    assert.equal(res.appliedMultiple, null);
    assert.equal(res.appliedCapRatePct, 6.0);
    assert.equal(res.valueMid, 3_000_000);
    assert.equal(res.valueLow, 2_571_400);
    assert.equal(res.valueHigh, 3_600_000);
    assert.equal(res.sba?.verdict, 'below_coverage');
    assert.ok((res.sba?.dscr ?? 99) < 1.0);
    assert.ok((res.sba?.maxSupportablePrice ?? Infinity) < (res.valueMid ?? 0));
  });

  test('Direct earnings entry wins over a recast when both are present', () => {
    const res = evaluateBusinessValuation({
      industryId: 'plumbing',
      earningsDirect: 150_000,
      netIncome: 10_000,
      ownerSalary: 10_000,
    });
    assert.equal(res.earningsBasisUsed, 'direct');
    assert.equal(res.earnings, 150_000);
  });
});

describe('business valuation — honesty gates', () => {
  test('blank input values nothing and names the missing pieces', () => {
    const res = evaluateBusinessValuation({});
    assert.equal(res.status, 'insufficient');
    assert.equal(res.earnings, null);
    assert.equal(res.valueMid, null);
    assert.equal(res.kremersScore, null);
    assert.equal(res.sba, null);
    assert.ok(res.missingInputs.includes('industry'));
  });

  test('industry without earnings is insufficient — no invented SDE', () => {
    const res = evaluateBusinessValuation({
      industryId: 'restaurant',
      annualRevenue: 500_000,
    });
    assert.equal(res.status, 'insufficient');
    assert.equal(res.valueMid, null);
    assert.ok(res.missingInputs.some((m) => m.includes('earnings')));
  });

  test('thin sourcing caps the Kremers Score at 55 even with perfect inputs', () => {
    const res = evaluateBusinessValuation({
      industryId: 'marketing-consulting',
      earningsDirect: 180_000,
      annualRevenue: 600_000,
      monthlyRent: 3_000,
      leaseYearsRemaining: 6,
      yearsInBusiness: 9,
      ownerInvolvement: 'semi_absentee',
      revenueTrend: 'growing',
      realEstateIncluded: false,
      financialVerification: 'tax_returns',
    });
    assert.equal(res.status, 'valued');
    assert.equal(res.kremersScore?.score, 55);
    assert.ok(res.kremersScore?.explanation.includes('thin'));
  });

  test('real estate included but not valued: business-only value, RE reported as not valued', () => {
    const res = evaluateBusinessValuation({
      industryId: 'auto-repair',
      earningsDirect: 180_000,
      realEstateIncluded: true,
    });
    assert.equal(res.status, 'valued');
    assert.equal(res.realEstateValue, null);
    assert.equal(res.totalWithRealEstate, null);
    assert.ok(
      res.kremersScore?.strengthen.some((s) => s.includes('real-estate value'))
    );
  });
});
