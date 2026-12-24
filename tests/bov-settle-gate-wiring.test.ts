/**
 * BOV settle-gate + confidence-attribution wiring guards.
 *
 * Live audit (Dec 23, 2026) caught the calculator flashing provisional
 * figures on a cold reload — $217,000 / 4.35x / $195,300 SBA loan at
 * "0 of 13 sources live" — before settling to the canonical $220,000 /
 * 4.40x / $198,000. The fix gates every figure-bearing surface on the
 * enrichment settle state (src/lib/bovEnrichmentGate.ts) and names any
 * active confidence cut next to the headline badge. These tests pin the
 * wiring in BovValuationCalculatorView so a refactor can't quietly bring
 * the flicker — or an unexplained confidence number — back.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const view = fs.readFileSync(
  path.join(repoRoot, 'src/components/BovValuationCalculatorView.tsx'),
  'utf8'
);

describe('bov settle gate — view wiring', () => {
  it('derives enrichmentPending from the shared gate predicate', () => {
    assert.match(view, /isBovEnrichmentPending\(\{/);
    assert.match(view, /const figuresSettled = !enrichmentPending;/);
  });

  it('records a completed enrichment attempt per address (settle key)', () => {
    assert.match(view, /setEnrichmentSettledKey\(normalizeBovAddressKey\(trimmed\)\)/);
  });

  it('headline results render the washer settling panel while pending, before the results branch', () => {
    const settlingIdx = view.indexOf('data-testid="bov-valuation-settling"');
    const gaugeIdx = view.indexOf('data-testid="bov-price-gauge"');
    assert.ok(settlingIdx > -1, 'settling panel missing');
    assert.ok(gaugeIdx > -1, 'price gauge missing');
    assert.ok(settlingIdx < gaugeIdx, 'settling panel must precede the settled results');
    assert.match(view, /\) : enrichmentPending \? \(/);
    assert.match(view, /<WasherLoader size="medium" announce=\{false\} className="wbh2-on-dark" \/>/);
  });

  it('canonical context sync never publishes pre-settle figures', () => {
    assert.match(view, /if \(enrichmentPending\) return;\s*\n\s*syncCanonicalBovMarket/);
  });

  it('server run tracking (quota / lead signal) never logs a pre-settle run', () => {
    assert.match(view, /enrichmentPending \|\|\s*\n?\s*!result\.valuationReady/);
  });

  it('walk-away, side-by-side, moves/actions and alerts are all settle-gated', () => {
    assert.match(view, /figuresSettled && result\.valuationReady && result\.walkAwayMath/);
    assert.match(view, /figuresSettled &&\s*\n?\s*result\.valuationReady && result\.alerts\.length/);
    assert.match(view, /figuresSettled && result\.valuationReady && \(/);
    const sideBySide = view.slice(view.indexOf('bov-side-by-side-comparison') - 400, view.indexOf('bov-side-by-side-comparison'));
    assert.match(sideBySide, /figuresSettled/);
  });

  it('deeper analysis renders nothing pre-settle', () => {
    assert.match(view, /\{enrichmentPending && result\.valuationReady \? null : result\.valuationReady \? \(/);
  });

  it('benchmark-estimate badge only appears once settled', () => {
    const badge = view.slice(view.indexOf('bov-benchmark-estimate-badge') - 400, view.indexOf('bov-benchmark-estimate-badge'));
    assert.match(badge, /figuresSettled/);
  });

  it('active-perspective-banner and Multiple Band never leak provisional figures pre-settle', () => {
    assert.match(view, /enrichmentLoading=\{enrichmentPending\}/);
    assert.match(view, /Multiple Band:\{' '\}[\s\S]*?enrichmentPending\s*\?\s*'Settling\.\.\.'/);
    const scenariosBar = fs.readFileSync(
      path.join(repoRoot, 'src/components/BovSavedScenariosBar.tsx'),
      'utf8'
    );
    assert.match(scenariosBar, /enrichmentLoading\s*\?\s*'Pulling live Census/);
  });
});

describe('bov confidence attribution — view wiring', () => {
  it('collects the canonical confidence-cut items (margin proof / rent cushion)', () => {
    assert.match(view, /item\.id === 'margin_proof_restore' \|\| item\.id === 'rent_cushion_audit'/);
  });

  it('renders the attribution note with the cut size and the engine’s own plain-English reason', () => {
    assert.match(view, /data-testid="bov-confidence-attribution"/);
    assert.match(view, /Confidence cut −\{item\.impactPct\}%: \{item\.plainEnglishWhy\}/);
  });
});
