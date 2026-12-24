/**
 * Canonical single-source-of-truth regression tests (v12 fix).
 *
 * Guards the four defects found in the Dec 23, 2026 live audit:
 *  (a) The Deal Analyzer pricing engine re-derived SDE from monthly line items
 *      ($77,568 invented) instead of using the canonical BOV SDE ($50,000),
 *      which cascaded into a fabricated $541,031 SBA ceiling and a
 *      "Open at $400,000" advisor headline on a $220,000 ask.
 *  (b) The /funding strip fell back to the analyzer's maxSbaBankableOffer when
 *      the canonical SBA support was absent — the $541,031 leak.
 *  (c) The cold-load crash "Cannot read properties of undefined (reading
 *      'checks')" — unguarded reads of possibly-undefined sanity/shape state.
 *  (d) The canonical SBA constants must keep reproducing the verified targets:
 *      SDE $24,000 → $131,000 support; SDE $50,000 → $271,000 support.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  evaluateActiveDealPricing,
  DEFAULT_DEAL_LEVERS,
} from '../src/engines/active-deal-pricing.ts';
import { DEFAULT_DEAL_SIMULATOR_PRO_INPUT } from '../src/engines/deal-simulator-pro.ts';
import {
  createBlankBovInputForAddress,
  evaluateBovValuation,
  evaluateExplainableConfidence,
  isCompleteBovResultShape,
} from '../src/engines/bov-valuation-engine.ts';
import { generateDealAdvisory } from '../shared/utils/dealAdvisor.ts';
import type { DealAdvisorInput } from '../shared/schemas/dealAdvisor.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Test B exactly as the BOV sync stamps it onto the simulator input:
 * Gross $115,000/yr, Rent $2,400/mo, utilities $240/mo, payroll $0, maintenance 5%.
 * Deriving SDE from these line items yields $77,568 — the invented figure.
 * The store's real (canonical) SDE is $50,000.
 */
function testBSimInput(withCanonicalOverride: boolean) {
  return {
    ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    propertyLabel: '1306 Ocean Ave, San Francisco, CA',
    askingPrice: 220_000,
    monthlyGrossRevenue: 115_000 / 12,
    monthlyRent: 2_400,
    monthlyWaterSewerBill: 240,
    monthlyGasElectricBill: 0,
    monthlyPayroll: 0,
    maintenancePercentOfGross: 5,
    canonicalAnnualSdeOverride: withCanonicalOverride ? 50_000 : undefined,
  };
}

describe('Canonical single source of truth', () => {
  it('(a) pricing engine uses canonical SDE verbatim, never the line-item derivation', () => {
    const derived = evaluateActiveDealPricing(testBSimInput(false), DEFAULT_DEAL_LEVERS);
    // Documents the bug being guarded: derivation from line items invents $77,568.
    assert.equal(derived.baselineAnnualSde, 77_568);
    assert.equal(derived.verifiedAnnualSde, 77_568);

    const canonical = evaluateActiveDealPricing(testBSimInput(true), DEFAULT_DEAL_LEVERS);
    assert.equal(canonical.baselineAnnualSde, 50_000);
    assert.equal(canonical.verifiedAnnualSde, 50_000);
    // Every SDE-dependent figure must follow the canonical SDE, not the invented one.
    assert.ok(
      canonical.maxSbaBankableOffer < derived.maxSbaBankableOffer,
      `canonical SBA ceiling ${canonical.maxSbaBankableOffer} must be below the invented-SDE ceiling ${derived.maxSbaBankableOffer}`
    );
    assert.notEqual(canonical.maxSbaBankableOffer, 541_031);
    assert.equal(
      canonical.askingSdeMultiple,
      Number((220_000 / 50_000).toFixed(2)),
      'asking multiple must be computed on the canonical $50,000 SDE'
    );
  });

  it('(a2) advisor band and Open/Target/Walk are pinned to canonical figures only', () => {
    const input: DealAdvisorInput = {
      propertyLabel: '1306 Ocean Ave, San Francisco, CA',
      askingPrice: 220_000,
      annualSde: 50_000,
      monthlyGrossRevenue: 9_583,
      monthlyRent: 2_400,
      monthlyUtilities: 240,
      leaseRemainingYears: 10,
      leaseStructureLabel: '10 yrs + 2×5yr options',
      realEstateIncluded: false,
      realEstateValue: 0,
      assetFloorValue: 0,
      fiveYearRetoolCapex: 0,
      equipmentAgeYears: 6,
      equipmentBrand: 'Speed Queen',
      washerCount: 36,
      baseAvgVendPrice: 4.5,
      baseTpd: 3.0,
      adjustedMultiple: 4.4,
      maxSbaBankableOffer: 271_000,
      effectiveDscr: 1.35,
      cleanbiScore: 56,
      cleanbiGrade: 'C',
      booksVerified: false,
      waterAuditVariancePct: null,
      waterAuditStatus: null,
      waterImpliedMonthlyRevenue: null,
      eiaElectricCentsPerKwh: null,
      eiaGasDollarsPerMcf: null,
      eiaState: null,
      dataConfidencePct: 60,
      canonicalValue: 220_000,
      canonicalSbaSupport: 271_000,
    };
    const advisory = generateDealAdvisory(input);

    assert.equal(advisory.band.mid, 220_000, 'Mid (Target) must be the canonical value');
    assert.equal(advisory.band.high, 271_000, 'High must be the canonical SBA support');
    assert.equal(advisory.buyer.targetClose, 220_000);
    assert.equal(advisory.buyer.hardWalkAway, 271_000);
    assert.ok(
      advisory.buyer.openingOffer === 220_000 || advisory.buyer.openingOffer === 271_000,
      `opening offer ${advisory.buyer.openingOffer} must be a canonical figure`
    );
    assert.equal(advisory.seller.expectedClosePrice, 220_000);
    assert.equal(advisory.askingVerdict.status, 'fairly_priced');

    const allText = [
      advisory.buyer.headlineVerdict,
      advisory.seller.headlineVerdict,
      advisory.briefText.buyer,
      advisory.briefText.seller,
    ].join('\n');
    for (const forbidden of ['77,568', '541,031', '400,000', '420,000', '180,000']) {
      assert.ok(!allText.includes(forbidden), `advisor output must not contain ${forbidden}`);
    }
    assert.ok(!/12[ -]yr/i.test(allText), 'advisor output must not claim a recomputed 12-yr lease');
    assert.ok(allText.includes('10 yrs + 2×5yr options'), 'canonical lease structure shown verbatim');
    assert.ok(allText.includes('60%'), 'canonical confidence (60%) is what the advisor quotes');
  });

  it('(a3) "underpriced by $X" only ever states a difference of two canonical numbers', () => {
    const advisory = generateDealAdvisory({
      propertyLabel: '1306 Ocean Ave, San Francisco, CA',
      askingPrice: 200_000,
      annualSde: 50_000,
      monthlyGrossRevenue: 9_583,
      monthlyRent: 2_400,
      monthlyUtilities: 240,
      leaseRemainingYears: 10,
      leaseStructureLabel: '10 yrs + 2×5yr options',
      realEstateIncluded: false,
      realEstateValue: 0,
      assetFloorValue: 0,
      fiveYearRetoolCapex: 0,
      equipmentAgeYears: 6,
      equipmentBrand: 'Speed Queen',
      washerCount: 36,
      baseAvgVendPrice: 4.5,
      baseTpd: 3.0,
      adjustedMultiple: 4.4,
      maxSbaBankableOffer: 271_000,
      effectiveDscr: 1.35,
      cleanbiScore: 56,
      cleanbiGrade: 'C',
      booksVerified: false,
      waterAuditVariancePct: null,
      waterAuditStatus: null,
      waterImpliedMonthlyRevenue: null,
      eiaElectricCentsPerKwh: null,
      eiaGasDollarsPerMcf: null,
      eiaState: null,
      dataConfidencePct: 60,
      canonicalValue: 220_000,
      canonicalSbaSupport: 271_000,
    });
    // $220,000 canonical value − $200,000 ask = $20,000 — a canonical difference.
    assert.equal(advisory.askingVerdict.status, 'underpriced');
    assert.equal(Math.abs(advisory.askingVerdict.varianceDollars), 20_000);
    assert.ok(advisory.buyer.headlineVerdict.includes('Underpriced by $20,000'));
    assert.equal(advisory.buyer.openingOffer, 200_000, 'Open is the ask itself (a canonical figure)');
  });

  it('(b) funding strip never falls back to the analyzer maxSbaBankableOffer', () => {
    const src = fs.readFileSync(path.join(repoRoot, 'src/pages/FundingPage.tsx'), 'utf8');
    assert.ok(
      !src.includes('pricing.maxSbaBankableOffer'),
      'FundingPage must not read pricing.maxSbaBankableOffer anywhere'
    );
    assert.ok(
      !/canonicalSbaSupport\s*\|\|/.test(src),
      'canonicalSbaSupport must not be OR-ed with a fallback figure'
    );
    assert.ok(src.includes('canonicalSbaSupport'), 'strip is driven by the canonical figure');
  });

  it('(b2) advisor headline SBA ceiling is the canonical support, never a second source', () => {
    const src = fs.readFileSync(
      path.join(repoRoot, 'src/components/DealAdvisorPanel.tsx'),
      'utf8'
    );
    // The canonical support derivation must not silently fall back between two
    // different support figures (dscr audit || maxSbaSupportablePurchasePrice).
    assert.ok(
      !/dscrSupportablePurchasePriceUsd\s*\|\|/.test(src),
      'canonicalSbaSupport must not OR the DSCR figure with another support figure'
    );
    assert.ok(
      !/canonicalBovResult\.maxSbaSupportablePurchasePrice/.test(src),
      'DealAdvisorPanel must not read the analyzer second-source maxSbaSupportablePurchasePrice for the canonical path'
    );
    // The headline ceiling, when canonical is active, displays canonicalSbaSupport
    // and fails to an em dash — not to maxSbaBankableOffer.
    const headline = src.slice(src.indexOf('SBA Ceiling'));
    assert.ok(
      headline.slice(0, 600).includes('canonicalActive'),
      'headline ceiling branches on canonicalActive'
    );
    assert.ok(
      headline.slice(0, 600).includes('advisorInput.canonicalSbaSupport'),
      'headline ceiling displays canonicalSbaSupport when canonical is active'
    );
  });

  it('(c) explainable-confidence engine tolerates undefined/null sanity input', () => {
    const input = {
      ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
      annualGrossRevenue: 115_000,
      sellerReportedSde: 50_000,
      annualRent: 28_800,
      financialsConfirmed: true,
    };
    const core = {
      cleanbiGrade: 'C',
      cleanbiScore: 56,
      confidenceSpreadPct: 20,
      equationAudit: { realEstateCapRateUsed: 0, realEstateNoiUsed: 0 },
      estimatedMachineCount: 36,
      impliedMultiple: 4.4,
      locationLabel: '1306 Ocean Ave, San Francisco, CA',
      medianHouseholdIncome: 90_000,
      rentToRevenuePct: 25,
      renterDensityPercent: 60,
      waterPhysicsAudit: null,
      taxCardTieOut: null,
    } as unknown as Parameters<typeof evaluateExplainableConfidence>[1];
    const readiness = {
      ready: true,
      isExample: false,
      exampleLabel: null,
      missingFields: [],
    } as Parameters<typeof evaluateExplainableConfidence>[2];

    for (const sanity of [undefined, null, { checks: [] }]) {
      let result: ReturnType<typeof evaluateExplainableConfidence> | undefined;
      assert.doesNotThrow(() => {
        result = evaluateExplainableConfidence(
          input,
          core,
          readiness,
          null,
          sanity as Parameters<typeof evaluateExplainableConfidence>[4]
        );
      }, `sanity=${JSON.stringify(sanity)} must not throw`);
      assert.ok(result && Number.isFinite(result.scorePct));
    }
  });

  it('(c2) persisted BOV result shape guard rejects stale/partial shapes', () => {
    const fresh = evaluateBovValuation(
      {
        ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
        annualGrossRevenue: 115_000,
        sellerReportedSde: 50_000,
        annualRent: 28_800,
        financialsConfirmed: true,
      },
      null
    );
    assert.equal(isCompleteBovResultShape(fresh), true, 'a fresh engine result is complete');
    assert.equal(isCompleteBovResultShape(null), false);
    assert.equal(isCompleteBovResultShape(undefined), false);
    assert.equal(isCompleteBovResultShape({}), false);
    assert.equal(
      isCompleteBovResultShape({ ...fresh, inputSanityChecks: undefined }),
      false,
      'a result missing inputSanityChecks (older build shape) must be discarded'
    );
    assert.equal(
      isCompleteBovResultShape({ ...fresh, dscrMathAudit: undefined }),
      false,
      'a result missing dscrMathAudit must be discarded'
    );
    assert.equal(
      isCompleteBovResultShape({
        ...fresh,
        arithmeticIntegrity: { passed: true, roundingRule: 'x' },
      }),
      false,
      'a result whose arithmeticIntegrity lacks checks[] must be discarded'
    );
  });

  it('(d) canonical SBA support reproduces the verified targets for Test A and Test B', () => {
    const base = {
      ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
      annualGrossRevenue: 115_000,
      sdeRentBasis: 'after_rent' as const,
      annualRent: 28_800,
      leaseTermBand: '10_15' as const,
      leaseTermConfirmed: true,
      totalMachines: 36,
      financialsConfirmed: true,
      dealStructure: 'business_only' as const,
      optionalAuditInputs: {
        leaseOptionsSummary: '2x5-year options',
        newMachinesCount: 25,
        newMachinesAgeYears: 1.5,
        olderDryersCount: 6,
        olderWashersCount: 5,
        olderMachinesAgeYears: 12,
        recentRemodelCostUsd: 80_000,
        recentRemodelYear: 2025,
      },
    };
    const testA = evaluateBovValuation({ ...base, sellerReportedSde: 24_000 }, null);
    const testB = evaluateBovValuation({ ...base, sellerReportedSde: 50_000 }, null);

    assert.equal(testA.valuationReady, true);
    assert.equal(testB.valuationReady, true);
    assert.equal(
      Math.round(testA.dscrMathAudit.dscrSupportablePurchasePriceUsd / 1_000) * 1_000,
      131_000,
      `Test A SBA support: ${testA.dscrMathAudit.dscrSupportablePurchasePriceUsd}`
    );
    assert.equal(
      Math.round(testB.dscrMathAudit.dscrSupportablePurchasePriceUsd / 1_000) * 1_000,
      271_000,
      `Test B SBA support: ${testB.dscrMathAudit.dscrSupportablePurchasePriceUsd}`
    );
    // Value targets offline land at $102,000 / $217,000; the exact locked
    // $103,000 / $220,000 figures require the live-enrichment fixture and are
    // asserted in src/engines/bov-valuation-engine.test.ts. The SBA support
    // figures above are enrichment-independent and exact.
    assert.ok(testA.asIsTarget >= 100_000 && testA.asIsTarget <= 105_000, `Test A offline target: ${testA.asIsTarget}`);
    assert.ok(testB.asIsTarget >= 210_000 && testB.asIsTarget <= 225_000, `Test B offline target: ${testB.asIsTarget}`);
  });
});
