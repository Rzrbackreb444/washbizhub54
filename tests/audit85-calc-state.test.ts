/**
 * Audit-85 hunts 1+2 — calculator state slices + Recast SDE percent.
 *
 * CLAIM 1 (STALE, pinned here): "zeroed calculator inputs still show the old
 * Dallas example ($32,000/mo gross, 17.8% rent, ~13.5% net margin) in
 * summary/waterfall blocks." Live fact-check (Dec 24, 2026) did NOT
 * reproduce it — a blank store is fully clean, and the current default
 * example is Fort Smith ($354k/yr), not Dallas ($384k/yr). Code pass found
 * no second state slice feeding the calculator's summary/waterfall from
 * example constants: form labels derive from `input`, the headline/deeper
 * analysis are gated on valuationReady, the canonical sync derives
 * monthlyGross/monthlyRent from the BOV input itself, and clearing the
 * address clears the canonical deal. The one invented-figure floor found in
 * the waterfall/charts component (BovVisualCharts seasonalized a $0 gross
 * up to $12,000/yr) is removed and pinned below.
 *
 * CLAIM 2 (REPRODUCED + FIXED): percent-of-gross renders that bypassed
 * pctOfBase —
 *  - BovValuationCalculatorView's SDE field label: SDE $136,000 / gross $1
 *    rendered "13600000% reported margin" (integer, uncapped).
 *  - plain-english translator: SDE $138,000 / gross $1 rendered
 *    "13800000.0% of gross" in the Recast SDE metric text.
 *  - deal-simulator SDE margin / waterfall percents, BovVisualCharts donut
 *    slices, dossier/SBA-guardrail/listing-forensic/metric-donut percents.
 * All now route through pctOfBase (0 on zero/invalid base, cap 999.9).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createBlankBovInputForAddress,
  evaluateBovValuation,
  pctOfBase,
} from '../src/engines/bov-valuation-engine.ts';
import { translateDealMetrics } from '../src/engines/plain-english-translator.ts';
import {
  DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
  evaluateDealSimulatorPro,
} from '../src/engines/deal-simulator-pro.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIVE_FIGURE_PCT = /\d{5,}(?:\.\d+)?%/;

function allStrings(obj: unknown, out: string[] = []): string[] {
  if (typeof obj === 'string') out.push(obj);
  else if (Array.isArray(obj)) obj.forEach((v) => allStrings(v, out));
  else if (obj && typeof obj === 'object') Object.values(obj).forEach((v) => allStrings(v, out));
  return out;
}

describe('Claim 2 — SDE "reported margin" label computation (calculator view)', () => {
  it('SDE $136,000 / gross $1 caps at the pctOfBase ceiling, never 13600000%', () => {
    // The label renders `${sdeMarginPct}% reported margin` where
    // sdeMarginPct = Math.round(pctOfBase(sde, gross)).
    const label = `${Math.round(pctOfBase(136_000, 1))}% reported margin`;
    assert.notEqual(label, '13600000% reported margin');
    assert.ok(!label.includes('13600000'), label);
    assert.equal(label, '1000% reported margin'); // 999.9 cap, integer-rounded like the engine sanity labels
  });

  it('SDE $136,000 / gross $0 renders 0% reported margin', () => {
    const label = `${Math.round(pctOfBase(136_000, 0))}% reported margin`;
    assert.equal(label, '0% reported margin');
  });

  it('calculator view sources its SDE/utilities labels from pctOfBase (no raw division)', () => {
    const src = fs.readFileSync(
      path.join(repoRoot, 'src/components/BovValuationCalculatorView.tsx'),
      'utf8'
    );
    assert.ok(
      !src.includes('(input.sellerReportedSde / input.annualGrossRevenue) * 100'),
      'raw SDE/gross division must not return to the calculator view'
    );
    assert.ok(
      !src.includes('(input.annualUtilities / input.annualGrossRevenue) * 100'),
      'raw utilities/gross division must not return to the calculator view'
    );
    const labelStart = src.indexOf('const sdeMarginPct');
    assert.ok(labelStart >= 0 && src.slice(labelStart, labelStart + 220).includes('pctOfBase'));
  });
});

describe('Claim 2 — Recast SDE render computation (plain-English translator)', () => {
  const base = {
    propertyLabel: 'Audit repro store',
    askingPrice: 500_000,
    monthlyRent: 4_800,
    dscr: 1.4,
    adjustedMultiple: 4.4,
    year1NetCashFlow: 30_000,
    maxSbaBankableOffer: 400_000,
    leaseRemainingYears: 10,
  };

  it('SDE $136,000 with gross $1 never prints an uncapped percent', () => {
    const out = translateDealMetrics({ ...base, annualGrossRevenue: 1, annualSde: 136_000 });
    for (const s of allStrings(out)) {
      assert.ok(!s.includes('13600000'), `raw artifact in: ${s.slice(0, 160)}`);
      assert.ok(!FIVE_FIGURE_PCT.test(s), `five-figure percent in: ${s.slice(0, 160)}`);
    }
    const recast = out.metrics.find((m) => m.id === 'recast_payback');
    assert.ok(recast && recast.riskOrUpside.includes('999.9% of gross'), recast?.riskOrUpside);
  });

  it('SDE $138,000 with gross $1 (the original audit quote) is capped at 999.9%', () => {
    const out = translateDealMetrics({ ...base, annualGrossRevenue: 1, annualSde: 138_000 });
    for (const s of allStrings(out)) {
      assert.ok(!s.includes('13800000'), `raw artifact in: ${s.slice(0, 160)}`);
      assert.ok(!FIVE_FIGURE_PCT.test(s), `five-figure percent in: ${s.slice(0, 160)}`);
    }
  });

  it('gross $0 yields 0% margins, never NaN/Infinity', () => {
    const out = translateDealMetrics({
      ...base,
      monthlyRent: 0,
      annualGrossRevenue: 0,
      annualSde: 136_000,
    });
    for (const s of allStrings(out)) {
      assert.ok(!/Infinity|NaN/.test(s), `non-finite artifact in: ${s.slice(0, 160)}`);
      assert.ok(!FIVE_FIGURE_PCT.test(s), `five-figure percent in: ${s.slice(0, 160)}`);
    }
    const recast = out.metrics.find((m) => m.id === 'recast_payback');
    assert.ok(recast && recast.riskOrUpside.includes('0.0% of gross'), recast?.riskOrUpside);
  });
});

describe('Claim 2 — deal-simulator SDE margin + waterfall percents', () => {
  it('canonical SDE $136,000 against $1/mo gross caps sdeMarginPercent at 999.9', () => {
    const out = evaluateDealSimulatorPro({
      ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
      monthlyGrossRevenue: 1,
      canonicalAnnualSdeOverride: 136_000,
    });
    assert.ok(out.sdeMarginPercent <= 999.9, `got ${out.sdeMarginPercent}`);
    for (const seg of out.monthlyWaterfall) {
      assert.ok(Math.abs(seg.percentOfGross) <= 999.9, `${seg.id}: ${seg.percentOfGross}`);
    }
    for (const s of allStrings(out)) {
      assert.ok(!FIVE_FIGURE_PCT.test(s), `five-figure percent in: ${s.slice(0, 160)}`);
    }
  });

  it('engine input-sanity labels stay capped for the exact live repro (gross $1, SDE $136k, rent $4,800/mo)', () => {
    const res = evaluateBovValuation({
      ...createBlankBovInputForAddress('123 Main St, Dallas, TX'),
      annualGrossRevenue: 1,
      sellerReportedSde: 136_000,
      annualRent: 57_600,
    });
    for (const s of allStrings(res.inputSanityChecks)) {
      assert.ok(!s.includes('13600000'), `raw artifact in: ${s.slice(0, 160)}`);
      assert.ok(!FIVE_FIGURE_PCT.test(s), `five-figure percent in: ${s.slice(0, 160)}`);
    }
  });
});

describe('Claim 1 (stale) — zeroed inputs render zero math, no example figures', () => {
  it('blank BOV input produces no valuation and no Dallas example figures', () => {
    const res = evaluateBovValuation(createBlankBovInputForAddress(''));
    assert.equal(res.valuationReady, false);
    assert.equal(res.asIsTarget, 0);
    for (const s of allStrings(res)) {
      assert.ok(!s.includes('384,000'), `example gross leaked: ${s.slice(0, 140)}`);
      assert.ok(!s.includes('32,000'), `example monthly gross leaked: ${s.slice(0, 140)}`);
    }
  });

  it('zeroed deal-simulator inputs produce an all-zero waterfall (no $32,000 / 17.8% / net-margin residue)', () => {
    const out = evaluateDealSimulatorPro({
      ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
      propertyLabel: '',
      askingPrice: 0,
      monthlyGrossRevenue: 0,
      wdfMonthlyRevenue: 0,
      monthlyRent: 0,
      monthlyWaterSewerBill: 0,
      monthlyGasElectricBill: 0,
      monthlyPayroll: 0,
      retoolEnabled: false,
      retoolAmount: 0,
      canonicalAnnualSdeOverride: undefined,
    });
    assert.equal(out.sdeMarginPercent, 0);
    assert.equal(out.rentToRevenuePercent, 0);
    assert.equal(out.utilityToRevenuePercent, 0);
    for (const seg of out.monthlyWaterfall) {
      assert.equal(seg.monthlyAmount, 0, `${seg.id} amount`);
      assert.equal(seg.percentOfGross, 0, `${seg.id} pct`);
    }
    const s = JSON.stringify(out);
    assert.ok(!s.includes('32000'), 'Dallas $32,000/mo gross must not appear');
    assert.ok(!s.includes('17.8'), 'Dallas 17.8% rent must not appear');
  });

  it('waterfall/charts component has no invented revenue floor and caps donut percents via pctOfBase', () => {
    const src = fs.readFileSync(path.join(repoRoot, 'src/components/BovVisualCharts.tsx'), 'utf8');
    assert.ok(!src.includes('Math.max(12_000'), 'seasonal chart must not floor $0 gross up to $12,000/yr');
    assert.ok(!src.includes('Math.max(1, input.annualGrossRevenue)'), 'donut must not floor gross at $1');
    assert.ok(!src.includes('pct: Number((('), 'donut percents must not use raw division');
    assert.ok(src.includes('pctOfBase(netSde, gross)'), 'SDE donut slice must route through pctOfBase');
  });
});
