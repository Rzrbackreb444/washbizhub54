/**
 * No-invented-figures regression guards (round 2, "Everything 95+").
 *
 * A completed code audit at dd3c41c found nine places where the app presented
 * fabricated numbers as if they were real: seeded CLEANBI defaults, silent
 * lookup failures, invented funding pre-fills, a $150,000 retool fallback, a
 * $385,000 ask, a fabricated pin-to-compare band, a second-source SBA ceiling,
 * a "$0" funding strip cell, unmarked cross-sell prices, and homepage case
 * studies with no provenance. Each guard below pins the fabrication as GONE,
 * at grep level where the repo's existing suites do the same, and at unit
 * level where a pure function carries the behavior.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { upsertComparedStore } from '../src/utils/comparedStores.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');
const sliceBetween = (src: string, start: string, end: string) => {
  const a = src.indexOf(start);
  const b = src.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `slice markers found: ${start} .. ${end}`);
  return src.slice(a, b);
};

describe('no invented figures — CLEANBI view starts blank (fix 1)', () => {
  const src = read('src/components/CleanbiView.tsx');

  it('does not seed the Dallas address, score, income, machines or property value', () => {
    assert.doesNotMatch(src, /useState<string>\('2100 Ross Ave/);
    assert.doesNotMatch(src, /useState<number>\(82\)/);
    assert.doesNotMatch(src, /useState<number>\(2400\)/);
    assert.doesNotMatch(src, /useState<number>\(64000\)/);
    assert.doesNotMatch(src, /useState<string>\('48'\)/);
    assert.doesNotMatch(src, /useState<string>\('420000'\)/);
  });

  it('score state is nullable and gates the grade/projection rendering', () => {
    assert.match(src, /useState<number \| null>\(null\)/);
    assert.match(src, /hasScoreData/);
    assert.match(src, /cleanbi-no-data-empty-state/);
  });

  it('user-adjusted scores are tagged as a manual override where consumed', () => {
    assert.match(src, /Manual override/);
    assert.match(src, /cleanbi-score-manual-override/);
    assert.match(src, /cleanbi-grade-manual-override/);
  });
});

describe('no invented figures — CLEANBI lookup failure is visible (fix 2)', () => {
  const src = read('src/components/CleanbiView.tsx');

  it('renders a "Live lookup failed" error state with a retry action', () => {
    assert.match(src, /Live lookup failed/);
    assert.match(src, /cleanbi-lookup-error/);
    assert.match(src, /cleanbi-lookup-retry-btn/);
    assert.match(src, /setLookupError\(/);
  });

  it('the lookup catch no longer swallows errors silently', () => {
    assert.doesNotMatch(src, /Keep interactive parameters usable even if lookup fails/);
  });
});

describe('no invented figures — funding inquiry pre-fill (fix 3)', () => {
  const src = read('src/pages/FundingPage.tsx');

  it('openInquiryModal never sets invented fallback amounts as the field value', () => {
    const body = sliceBetween(src, 'function openInquiryModal', 'async function handleSubmitInquiry');
    assert.doesNotMatch(body, /150_000|75_000|350_000/);
    assert.match(body, /setTargetAmount\(realPrefillAmount \? String\(realPrefillAmount\) : ''\)/);
  });

  it('typical amounts survive only as the input placeholder', () => {
    assert.match(src, /placeholder=\{String\(suggestedTargetAmount\)\}/);
  });
});

describe('no invented figures — contextual action bar amounts (fix 4)', () => {
  it('ContextualDealActionBar has no $150,000 retool fallback', () => {
    assert.doesNotMatch(read('src/components/ContextualDealActionBar.tsx'), /150_000/);
  });

  it('no caller passes an invented retool amount', () => {
    for (const file of [
      'src/components/PublicHomepageView.tsx',
      'src/components/CalculatorsView.tsx',
      'src/components/CleanbiView.tsx',
    ]) {
      assert.doesNotMatch(read(file), /\|\| 150_000/, `${file} must not fall back to 150_000`);
    }
  });

  it('CleanbiView has no invented $385,000 ask and omits the bar without a real price', () => {
    const src = read('src/components/CleanbiView.tsx');
    assert.doesNotMatch(src, /385_000/);
    assert.match(src, /laundryProj\?\.valuation\.avg \|\| simProInput\.askingPrice\) \? \(/);
  });
});

describe('no invented figures — pin-to-compare (fix 5)', () => {
  const src = read('src/components/CalculatorsView.tsx');

  it('pin handler does not fabricate a ±10% band or default grade/score/income', () => {
    const body = sliceBetween(src, 'function handlePinCurrentDealToCompare', 'function handleSelectComparedStore');
    assert.doesNotMatch(body, /\* 0\.9|\* 1\.1/);
    assert.doesNotMatch(body, /\?\? 78|\?\? 'B'|\?\? 52|\?\? 58_000/);
    assert.match(body, /asIsLow/);
    assert.match(body, /asIsHigh/);
    assert.match(body, /const valuationLow = canonicalPin \? Math\.round\(canonicalPin\.asIsLow\) : null;/);
  });

  it('upsertComparedStore stores nulls instead of defaults for unknown fields', () => {
    const [record] = upsertComparedStore([], {
      address: '100 Unknown Ave, Nowhere, TX 75000',
      isPrimarySubject: true,
      coordinates: null,
      cleanbiScore: null,
      cleanbiGrade: null,
      renterDensityPercent: null,
      medianHouseholdIncome: null,
      competitorsWithin1_5Miles: null,
      valuationLow: null,
      valuationMid: 0,
      valuationHigh: null,
    });
    assert.equal(record.cleanbiScore, null);
    assert.equal(record.cleanbiGrade, null);
    assert.equal(record.renterDensityPercent, null);
    assert.equal(record.medianHouseholdIncome, null);
    assert.equal(record.valuationLow, null);
    assert.equal(record.valuationHigh, null);
  });

  it('comparison drawer renders an em dash for unknown low/high, score and income', () => {
    const drawer = read('src/components/StoreComparisonDrawer.tsx');
    assert.match(drawer, /store\.valuationLow !== null/);
    assert.match(drawer, /store\.valuationHigh !== null/);
    assert.match(drawer, /store\.cleanbiScore !== null && store\.cleanbiGrade/);
    assert.match(drawer, /store\.medianHouseholdIncome !== null/);
  });
});

describe('no invented figures — funding strip and cross-sell (fixes 7 & 8)', () => {
  const src = read('src/pages/FundingPage.tsx');

  it('strip cells are hidden when their figure is zero (no "$0" cells)', () => {
    assert.match(src, /\{activeAskingPrice > 0 && \(/);
    assert.match(src, /\{activeMaxSbaLoan > 0 && \(/);
    assert.match(src, /\{activeRetoolCapex > 0 && \(/);
  });

  it('the back button label matches its valuation-calculator destination', () => {
    assert.match(src, /<span>Valuation Calculator<\/span>/);
    assert.doesNotMatch(src, /<span>Deal Analyzer<\/span>/);
    assert.match(src, /onNavigate\('\/laundromat-valuation-calculator'\)/);
  });
});

describe('no invented figures — homepage case studies provenance (fix 9)', () => {
  it('case studies carry an illustrative-example basis in the data model', () => {
    const constants = read('src/config/brand-constants.ts');
    assert.match(constants, /basis: 'illustrative_example'/);
    assert.equal((constants.match(/basis: 'illustrative_example',/g) ?? []).length, 3);
  });

  it('the homepage section is relabeled illustrative and every card is tagged EXAMPLE', () => {
    const src = read('src/components/PublicHomepageView.tsx');
    const section = sliceBetween(src, 'homepage-case-studies', 'SECTION 4');
    assert.match(section, /Illustrative examples/);
    assert.doesNotMatch(section, /See how real asking prices look/);
    assert.match(section, /case-study-example-tag-/);
    assert.match(section, />\s*Example\s*<\/span>/);
  });
});
