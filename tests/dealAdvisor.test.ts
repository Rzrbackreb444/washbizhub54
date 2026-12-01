import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateDealAdvisory } from '../shared/utils/dealAdvisor.ts';
import type { DealAdvisorInput } from '../shared/schemas/dealAdvisor.ts';

function makeBaseDeal(overrides: Partial<DealAdvisorInput> = {}): DealAdvisorInput {
  return {
    propertyLabel: 'Oakridge Plaza Laundromat',
    askingPrice: 450_000,
    annualSde: 120_000,
    monthlyGrossRevenue: 24_000,
    monthlyRent: 4_200, // 17.5% healthy
    monthlyUtilities: 4_400, // 18.3% healthy
    leaseRemainingYears: 12,
    realEstateIncluded: false,
    realEstateValue: 0,
    assetFloorValue: 220_000,
    fiveYearRetoolCapex: 0,
    equipmentAgeYears: 6,
    equipmentBrand: 'Dexter',
    washerCount: 30,
    baseAvgVendPrice: 5.0,
    baseTpd: 4.5,
    adjustedMultiple: 3.75,
    maxSbaBankableOffer: 540_000,
    effectiveDscr: 1.52,
    cleanbiScore: 84,
    cleanbiGrade: 'B',
    booksVerified: true,
    waterAuditVariancePct: null,
    waterAuditStatus: null,
    waterImpliedMonthlyRevenue: null,
    eiaElectricCentsPerKwh: 10.4,
    eiaGasDollarsPerMcf: 8.6,
    eiaState: 'TX',
    dataConfidencePct: 74,
    ...overrides,
  };
}

describe('Executive Deal Advisor (generateDealAdvisory)', () => {
  it('enforces the low <= mid <= high invariant across diverse deal profiles', () => {
    const scenarios: DealAdvisorInput[] = [
      makeBaseDeal(),
      makeBaseDeal({ askingPrice: 0 }),
      makeBaseDeal({ annualSde: 35_000, assetFloorValue: 290_000, maxSbaBankableOffer: 160_000 }),
      makeBaseDeal({
        annualSde: 280_000,
        askingPrice: 1_150_000,
        maxSbaBankableOffer: 950_000,
        realEstateIncluded: true,
        realEstateValue: 400_000,
      }),
      makeBaseDeal({
        equipmentAgeYears: 16,
        leaseRemainingYears: 3,
        waterAuditStatus: 'Over-Stated Red Flag',
        waterAuditVariancePct: 34,
        waterImpliedMonthlyRevenue: 16_000,
      }),
    ];

    for (const scenario of scenarios) {
      const result = generateDealAdvisory(scenario);
      assert.ok(
        result.band.low <= result.band.mid,
        `Expected low (${result.band.low}) <= mid (${result.band.mid})`
      );
      assert.ok(
        result.band.mid <= result.band.high,
        `Expected mid (${result.band.mid}) <= high (${result.band.high})`
      );
      assert.ok(
        result.buyer.openingOffer <= result.buyer.targetClose &&
          result.buyer.targetClose <= result.buyer.hardWalkAway,
        'Buyer price anchors must be monotonically non-decreasing'
      );
      assert.ok(
        result.seller.walkAwayFloor <= result.seller.expectedClosePrice &&
          result.seller.expectedClosePrice <= result.seller.recommendedListPrice,
        'Seller price anchors must be monotonically non-decreasing'
      );
    }
  });

  it('strictly enforces the SBA 1.25x DSCR cap on mid target and buyer walk-away ceiling', () => {
    const result = generateDealAdvisory(
      makeBaseDeal({
        annualSde: 150_000,
        adjustedMultiple: 4.2, // 630k raw SDE multiple
        maxSbaBankableOffer: 480_000, // tighter SBA DSCR ceiling
        askingPrice: 560_000,
        effectiveDscr: 1.09,
        assetFloorValue: 210_000,
      })
    );

    assert.equal(result.band.sbaCapApplied, true);
    assert.ok(
      result.band.mid <= 480_000,
      `Expected mid (${result.band.mid}) to be capped at SBA ceiling 480000`
    );
    assert.ok(
      result.buyer.hardWalkAway <= 480_000,
      `Expected buyer hardWalkAway (${result.buyer.hardWalkAway}) <= SBA ceiling 480000`
    );
    assert.equal(result.askingVerdict.status, 'sba_unbankable');
    assert.match(result.askingVerdict.label, /SBA Unbankable/i);
    assert.match(result.buyer.headlineVerdict, /SBA Unbankable/i);
  });

  it('triggers Overpriced vs Underpriced verdicts accurately against mid valuation', () => {
    // Mid is 120k * 3.75 = 450,000 (SBA cap 650,000 so DSCR stays bankable)
    const overpriced = generateDealAdvisory(
      makeBaseDeal({
        askingPrice: 540_000,
        maxSbaBankableOffer: 650_000,
        effectiveDscr: 1.42,
      })
    );
    assert.equal(overpriced.askingVerdict.status, 'overpriced');
    assert.equal(overpriced.askingVerdict.tone, 'red');
    assert.ok(overpriced.askingVerdict.varianceDollars > 0);
    assert.match(overpriced.buyer.headlineVerdict, /Overpriced by \$90,000/i);

    const underpriced = generateDealAdvisory(
      makeBaseDeal({
        askingPrice: 360_000,
        maxSbaBankableOffer: 650_000,
        effectiveDscr: 2.15,
      })
    );
    assert.equal(underpriced.askingVerdict.status, 'underpriced');
    assert.equal(underpriced.askingVerdict.tone, 'emerald');
    assert.ok(underpriced.askingVerdict.varianceDollars < 0);
    assert.match(underpriced.buyer.headlineVerdict, /Underpriced by \$90,000/i);
  });

  it('produces distinct Buyer vs Seller playbooks and formatted copyable briefs', () => {
    const result = generateDealAdvisory(makeBaseDeal());

    assert.match(result.buyer.headlineVerdict, /Open at/i);
    assert.match(result.seller.headlineVerdict, /List at/i);
    assert.match(result.seller.headlineVerdict, /Hold Firm at/i);
    assert.equal(result.buyer.nextSteps.length, 3);
    assert.ok(result.seller.valueBoosters.length >= 2);
    assert.ok(result.seller.buyerObjections.length >= 1);

    // Verify vend-price booster cites exact deterministic math
    const vendBooster = result.seller.valueBoosters.find((b) => b.id === 'boost_vend_price');
    assert.ok(vendBooster, 'Expected deterministic $0.25/turn vend-price value booster');
    assert.ok((vendBooster?.dollarImpact ?? 0) > 0);
    assert.match(vendBooster!.detail, /\$0\.25\/turn/);

    // Verify copyable briefs contain real property label and figures
    assert.match(result.briefText.buyer, /EXECUTIVE BUYER BRIEF — Oakridge Plaza Laundromat/);
    assert.match(result.briefText.seller, /EXECUTIVE SELLER BRIEF — Oakridge Plaza Laundromat/);
  });

  it('auto-triggers specific negotiation leverage bullets for water-bill red flag, >20% rent ratio, aging fleet, and <10yr lease', () => {
    const result = generateDealAdvisory(
      makeBaseDeal({
        monthlyGrossRevenue: 25_000,
        monthlyRent: 6_500, // 26.0% rent ratio (>20%)
        leaseRemainingYears: 6, // < 10 yrs
        equipmentAgeYears: 13, // > 10 yrs
        fiveYearRetoolCapex: 95_000,
        waterAuditStatus: 'Over-Stated Red Flag',
        waterAuditVariancePct: 28.5,
        waterImpliedMonthlyRevenue: 19_455,
      })
    );

    const ids = new Set(result.buyer.leveragePoints.map((p) => p.id));
    assert.ok(ids.has('lev_water_overstated'), 'Expected water-bill overstatement leverage bullet');
    assert.ok(ids.has('lev_high_rent'), 'Expected >20% rent ratio leverage bullet');
    assert.ok(ids.has('lev_old_equipment'), 'Expected >10-yr fleet CapEx leverage bullet');
    assert.ok(ids.has('lev_short_lease'), 'Expected <10-yr lease leverage bullet');

    // Verify seller financing recommended when lease < 10 yrs
    assert.match(result.buyer.recommendedStructure, /Seller Financing Required/i);

    // Verify seller value boosters include lease extension unlock
    const leaseBoost = result.seller.valueBoosters.find((b) => b.id === 'boost_lease_extension');
    assert.ok(leaseBoost, 'Expected seller lease-extension value booster when lease < 10 yrs');
    assert.ok((leaseBoost?.dollarImpact ?? 0) > 0);
  });
});
