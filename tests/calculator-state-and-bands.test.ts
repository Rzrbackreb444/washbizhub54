/**
 * Calculator state-leak, percent-formatting, confidence-ceiling, and advisor
 * band-collapse regression tests.
 *
 * Guards the defects from the Dec 23, 2026 external audit of
 * /laundromat-valuation-calculator:
 *  (1a) Canonical state leak — zeroing/wiping the calculator input left the
 *       previously synced example snapshot ($384,000/yr Dallas metrics) live
 *       in ActiveDealContext, and the Grand Stage advisory form pre-filled a
 *       seller's own financials with the Dallas example ($384,000 / $138,000).
 *  (1b) Percent-of-gross readouts exploded on near-zero gross — e.g.
 *       "13800000.0% of Gross" (SDE $138,000 ÷ $1 gross) and the consultant
 *       dossier's "75000000.0% above defensible reality" on a $0 target.
 *  (1c) Confidence readouts disagreed: the explainable-confidence surface
 *       could show 100% while the canonical ceiling everywhere else is 96%.
 *  (2)  Executive Deal Advisor canonical bands collapsed: with ask $750,000,
 *       canonical value $704,000 and SBA support $749,000, Low and Mid both
 *       printed $704,000 as if they were two different anchors, and the ask
 *       sitting above the SBA ceiling was not flagged off the canonical
 *       support figure itself.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_BOV_VALUATION_INPUT,
  createBlankBovInputForAddress,
  evaluateBovValuation,
} from '../src/engines/bov-valuation-engine.ts';
import { evaluateConsultantDossier } from '../src/engines/consultant-dossier-engine.ts';
import {
  formatValuationBandLine,
  generateDealAdvisory,
} from '../shared/utils/dealAdvisor.ts';
import type { DealAdvisorInput } from '../shared/schemas/dealAdvisor.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FIVE_FIGURE_PCT = /\d{5,}(?:\.\d+)?%/;

function allStrings(obj: unknown, out: string[] = []): string[] {
  if (typeof obj === 'string') out.push(obj);
  else if (Array.isArray(obj)) obj.forEach((v) => allStrings(v, out));
  else if (obj && typeof obj === 'object')
    Object.values(obj).forEach((v) => allStrings(v, out));
  return out;
}

describe('Bug 1b — percent-of-gross readouts never explode on near-zero gross', () => {
  it('engine ratios are capped and no readout prints a five-figure percent (gross = $1)', () => {
    const res = evaluateBovValuation({
      ...DEFAULT_BOV_VALUATION_INPUT,
      annualGrossRevenue: 1,
      annualRent: 68_400,
      sellerReportedSde: 138_000,
    });
    assert.ok(
      res.rentToRevenuePct <= 999.9,
      `rentToRevenuePct must be capped, got ${res.rentToRevenuePct}`
    );
    assert.ok(res.utilityToRevenuePct <= 999.9, `utilityToRevenuePct capped, got ${res.utilityToRevenuePct}`);
    assert.ok(res.payrollToRevenuePct <= 999.9, `payrollToRevenuePct capped, got ${res.payrollToRevenuePct}`);
    const strings = allStrings(res);
    for (const s of strings) {
      assert.ok(!FIVE_FIGURE_PCT.test(s), `five-figure percent artifact in: ${s.slice(0, 140)}`);
      assert.ok(!s.includes('13800000'), `raw 13800000 artifact in: ${s.slice(0, 140)}`);
    }
  });

  it('engine ratios are capped when gross is merely tiny (gross = $100)', () => {
    const res = evaluateBovValuation({
      ...DEFAULT_BOV_VALUATION_INPUT,
      annualGrossRevenue: 100,
    });
    const strings = allStrings(res);
    for (const s of strings) {
      assert.ok(!FIVE_FIGURE_PCT.test(s), `five-figure percent artifact in: ${s.slice(0, 140)}`);
    }
  });

  it('zero gross yields 0% ratios, never NaN/Infinity', () => {
    const res = evaluateBovValuation({
      ...DEFAULT_BOV_VALUATION_INPUT,
      annualGrossRevenue: 0,
      annualRent: 0,
      sellerReportedSde: 0,
    });
    assert.equal(res.rentToRevenuePct, 0);
    assert.equal(res.utilityToRevenuePct, 0);
    assert.equal(res.payrollToRevenuePct, 0);
    for (const s of allStrings(res)) {
      assert.ok(!/Infinity|NaN%/.test(s), `non-finite artifact in: ${s.slice(0, 140)}`);
    }
  });

  it('consultant dossier asking audit never prints a percent against a $0 defensible target', () => {
    const blank = createBlankBovInputForAddress('123 Main St, Dallas, TX');
    const res = evaluateBovValuation(blank);
    assert.equal(res.asIsTarget, 0);
    const dossier = evaluateConsultantDossier(blank, res, 750_000);
    assert.ok(dossier.askingAudit, 'asking audit exists when an ask is provided');
    assert.ok(
      Math.abs(dossier.askingAudit!.spreadPct) <= 999.9,
      `spreadPct must not explode on a $0 target, got ${dossier.askingAudit!.spreadPct}`
    );
    for (const s of allStrings(dossier)) {
      assert.ok(!FIVE_FIGURE_PCT.test(s), `five-figure percent artifact in: ${s.slice(0, 140)}`);
      assert.ok(!s.includes('75000000'), `raw 75000000 artifact in: ${s.slice(0, 140)}`);
    }
  });
});

describe('Bug 1c — one canonical confidence ceiling (96%) everywhere', () => {
  it('fully-verified example tops out at 96%, never 100%', () => {
    const res = evaluateBovValuation({ ...DEFAULT_BOV_VALUATION_INPUT });
    assert.equal(res.explainableConfidence.scorePct, 96);
    assert.equal(res.explainableConfidence.maxReachablePct, 96);
    assert.ok(
      !res.explainableConfidence.plainEnglishSummary.includes('out of 100%'),
      `summary must not promise a 100% scale: ${res.explainableConfidence.plainEnglishSummary}`
    );
  });

  it('locked mid-scale confidence values are unchanged (Test A 56%)', () => {
    // Canonical Test A: the FLAG-1 fixture from
    // src/engines/bov-valuation-engine.test.ts plus the 2×5yr lease options
    // from the live-verified Test A (options credit takes 54% → 56%).
    const testA = createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
      annualGrossRevenue: 115_000,
      sellerReportedSde: 24_000,
      annualRent: 28_800,
      sdeRentBasis: 'after_rent',
      leaseTermBand: '10_15',
      leaseTermConfirmed: true,
      totalMachines: 36,
      financialsConfirmed: true,
      optionalAuditInputs: {
        exactLeaseYearsRemaining: 10,
        leaseOptionCount: 2,
        leaseOptionYearsEach: 5,
        newMachinesCount: 25,
        olderDryersCount: 6,
        olderWashersCount: 5,
        recentRemodelCostUsd: 80_000,
      },
    });
    const res = evaluateBovValuation(testA, null);
    assert.equal(res.explainableConfidence.scorePct, 56);
    assert.equal(res.explainableConfidence.maxReachablePct, 96);
  });
});

describe('Bug 1a — example metrics never leak into a wiped / real store state', () => {
  it('blank store input produces no valuation and no example metrics', () => {
    const blank = createBlankBovInputForAddress('');
    const res = evaluateBovValuation(blank);
    assert.equal(res.valuationReady, false);
    assert.equal(res.asIsTarget, 0);
    assert.equal(res.readiness.isExample, false);
    for (const s of allStrings(res)) {
      assert.ok(!s.includes('384,000'), `example gross leaked into blank result: ${s.slice(0, 140)}`);
    }
  });

  it('calculator clears the canonical deal when the address is wiped (no stale example snapshot)', () => {
    const src = fs.readFileSync(
      path.join(repoRoot, 'src/components/BovValuationCalculatorView.tsx'),
      'utf8'
    );
    const effectStart = src.indexOf('Publish canonical deal');
    assert.ok(effectStart >= 0, 'canonical publish effect present');
    const effectBlock = src.slice(effectStart, effectStart + 900);
    assert.ok(
      effectBlock.includes('clearCanonicalBovDeal'),
      'sync effect must clear the canonical deal when the address is blank instead of leaving the last synced (example) snapshot live'
    );
  });

  it('Grand Stage advisory form never seeds a seller’s financials with example figures', () => {
    const src = fs.readFileSync(
      path.join(repoRoot, 'src/components/GrandStageExitsAdvisoryView.tsx'),
      'utf8'
    );
    assert.ok(!src.includes('?? 384_000'), 'advisory gross must not fall back to the $384,000 example');
    assert.ok(!src.includes('?? 138_000'), 'advisory cash flow must not fall back to the $138,000 example');
  });
});

describe('Bug 2 — canonical advisor bands never collapse into duplicate anchors', () => {
  const bug2Input: DealAdvisorInput = {
    propertyLabel: 'Audit Store — band collapse repro',
    askingPrice: 750_000,
    annualSde: 160_000,
    monthlyGrossRevenue: 32_000,
    monthlyRent: 5_700,
    monthlyUtilities: 6_400,
    leaseRemainingYears: 10,
    leaseStructureLabel: '10 yrs + 2×5yr options',
    realEstateIncluded: false,
    realEstateValue: 0,
    assetFloorValue: 0,
    fiveYearRetoolCapex: 0,
    equipmentAgeYears: 6,
    equipmentBrand: 'Speed Queen',
    washerCount: 52,
    baseAvgVendPrice: 4.5,
    baseTpd: 3.0,
    adjustedMultiple: 4.4,
    maxSbaBankableOffer: 749_000,
    effectiveDscr: 1.3,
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
    canonicalValue: 704_000,
    canonicalSbaSupport: 749_000,
  };

  it('band keeps Mid = canonical value and High = canonical SBA support', () => {
    const adv = generateDealAdvisory(bug2Input);
    assert.equal(adv.band.mid, 704_000);
    assert.equal(adv.band.high, 749_000);
    assert.ok(adv.band.low <= adv.band.mid && adv.band.mid <= adv.band.high, 'anchors stay ordered');
  });

  it('coincident floor/target is labeled honestly, not printed as two different anchors', () => {
    const adv = generateDealAdvisory(bug2Input);
    // No lower canonical anchor exists (ask and support both sit above value),
    // so Low coincides with Mid — the rationale must say so plainly.
    assert.equal(adv.band.low, adv.band.mid);
    assert.match(
      adv.band.lowRationale,
      /coincid|same|both|no lower/i,
      `low rationale must disclose the coincidence: ${adv.band.lowRationale}`
    );
    assert.ok(
      !adv.buyer.headlineVerdict.includes('Open at $704,000, Target $704,000'),
      `buyer headline must not print the same figure as two anchors: ${adv.buyer.headlineVerdict}`
    );
    assert.ok(
      !adv.seller.headlineVerdict.includes('Expect $704,000 Close, Hold Firm at $704,000'),
      `seller headline must not print the same figure as two anchors: ${adv.seller.headlineVerdict}`
    );
  });

  it('clipboard briefs label the coincident Low/Mid anchor instead of printing $704,000 twice raw', () => {
    const adv = generateDealAdvisory(bug2Input);
    // Raw band lines must NOT present Low and Mid as two separate $704,000 anchors.
    assert.ok(
      !adv.briefText.buyer.includes('Low $704,000 | Mid'),
      `buyer brief must not print the duplicated anchor unlabeled: ${adv.briefText.buyer.split('\n').find((l) => l.startsWith('Valuation Band'))}`
    );
    assert.ok(
      !adv.briefText.seller.includes('Walk-Away Floor $704,000 | Expected Close $704,000'),
      `seller brief must not print the duplicated anchor unlabeled: ${adv.briefText.seller.split('\n').find((l) => l.startsWith('Valuation Band'))}`
    );
    // The band line must carry coincidence wording for the duplicated anchor.
    const buyerBandLine = adv.briefText.buyer
      .split('\n')
      .find((l) => l.startsWith('Valuation Band'));
    const sellerBandLine = adv.briefText.seller
      .split('\n')
      .find((l) => l.startsWith('Valuation Band'));
    assert.match(buyerBandLine ?? '', /coincide/i, `buyer band line: ${buyerBandLine}`);
    assert.match(sellerBandLine ?? '', /coincide/i, `seller band line: ${sellerBandLine}`);
    assert.match(buyerBandLine ?? '', /\$704,000/);
    assert.match(buyerBandLine ?? '', /\$749,000/);
  });

  it('formatValuationBandLine dedupes coincident anchors and keeps distinct anchors separate', () => {
    const coincident = formatValuationBandLine({
      low: 704_000,
      mid: 704_000,
      high: 749_000,
      assetFloorApplied: false,
      sbaCapApplied: false,
      lowRationale: '',
      midRationale: '',
      highRationale: '',
    });
    assert.match(coincident, /coincide/i);
    assert.ok(!coincident.includes('Low $704,000 | Mid'), coincident);
    const distinct = formatValuationBandLine({
      low: 200_000,
      mid: 220_000,
      high: 271_000,
      assetFloorApplied: false,
      sbaCapApplied: false,
      lowRationale: '',
      midRationale: '',
      highRationale: '',
    });
    assert.equal(distinct, 'Low $200,000 | Mid (Target) $220,000 | High $271,000');
  });

  it('DealAdvisorPanel spectrum legend and tier cards carry coincidence wording (source guard)', () => {
    const src = fs.readFileSync(
      path.join(repoRoot, 'src/components/DealAdvisorPanel.tsx'),
      'utf8'
    );
    assert.match(src, /Low\/Mid coincide at/, 'legend must label coincident Low/Mid');
    assert.match(src, /Mid\/High coincide at/, 'legend must label coincident Mid/High');
    assert.match(
      src,
      /Coincides with the .* anchor — the same figure, not a separate anchor/,
      'duplicate tier cards must carry a coincidence note'
    );
    assert.match(src, /advisor-spectrum-legend/, 'legend must be a labeled testid surface');
  });

  it('ask above the canonical SBA ceiling is flagged unbankable off the canonical figure itself', () => {
    const adv = generateDealAdvisory(bug2Input);
    assert.equal(
      adv.askingVerdict.status,
      'sba_unbankable',
      `ask $750,000 exceeds canonical SBA support $749,000 — verdict was ${adv.askingVerdict.status}`
    );
    assert.match(
      adv.band.highRationale,
      /above|exceed/i,
      `high rationale must warn the ask sits above the SBA ceiling: ${adv.band.highRationale}`
    );
  });

  it('distinct canonical anchors still render as three separate anchors (Test B shape)', () => {
    const adv = generateDealAdvisory({
      ...bug2Input,
      propertyLabel: '1306 Ocean Ave, San Francisco, CA',
      askingPrice: 200_000,
      annualSde: 50_000,
      adjustedMultiple: 4.4,
      maxSbaBankableOffer: 271_000,
      canonicalValue: 220_000,
      canonicalSbaSupport: 271_000,
    });
    assert.equal(adv.band.low, 200_000);
    assert.equal(adv.band.mid, 220_000);
    assert.equal(adv.band.high, 271_000);
    assert.match(adv.buyer.headlineVerdict, /Open at \$200,000/);
    assert.match(adv.seller.headlineVerdict, /Hold Firm at \$200,000/);
  });
});
