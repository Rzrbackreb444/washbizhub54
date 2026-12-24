/**
 * Branded washer loader guards (brand v2).
 *
 * Nick directed Dec 23, 2026 that the logo-faithful washer loader (navy
 * #1d3f63 line-art washer, teal #17b3a6 pin upright in the drum, ~6s
 * FILLING -> WASHING -> SPINNING cycle) replace the raw loading splash
 * globally: inlined into index.html for first paint, and used by the app's
 * top-level loading fallbacks. These tests pin that wiring so a future
 * refactor can't quietly bring back the generic spinner / raw text splash
 * the Dec 23 live audit kept catching ("LOADING WASHBIZHUB..." + gold ring).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

const indexHtml = read('index.html');
const loaderTsx = read('src/components/WasherLoader.tsx');
const loaderCss = read('src/components/WasherLoader.css');
const appTsx = read('src/App.tsx');

describe('washer loader — index.html boot splash', () => {
  it('ships the branded washer as a first-paint overlay splash', () => {
    assert.match(indexHtml, /id="wbh-boot-splash" class="wbh-boot"/, 'boot splash overlay missing');
    assert.match(indexHtml, /class="wbh2"/, 'washer markup missing from index.html');
    assert.match(indexHtml, /aria-label="Loading WashBizHub"/, 'boot splash needs a status label');
  });

  it('keeps #root empty so the server SSR snapshot injector still matches', () => {
    // server/services/seoService.ts replaces /<div id="root">\s*<\/div>/ with
    // the SSR snapshot body; boot markup inside #root silently disables SSR.
    assert.match(indexHtml, /<div id="root"><\/div>/, '#root must stay empty in index.html');
  });

  it('App removes the boot splash on mount, with a main.tsx failsafe', () => {
    assert.match(appTsx, /getElementById\('wbh-boot-splash'\)\?\.remove\(\)/);
    const mainTsx = read('src/main.tsx');
    assert.match(mainTsx, /wbh-boot-splash/, 'main.tsx must carry the splash-removal failsafe');
  });

  it('uses the brand palette and the full wash cycle', () => {
    for (const marker of ['#1d3f63', '#17b3a6', '#0e8f84']) {
      assert.ok(indexHtml.includes(marker), `index.html boot splash missing brand color ${marker}`);
    }
    for (const phase of ['FILLING', 'WASHING', 'SPINNING']) {
      assert.ok(indexHtml.includes(phase), `index.html boot splash missing phase ${phase}`);
    }
    assert.match(indexHtml, /wbh2Tumble/, 'boot splash missing the tumble/spin animation');
    assert.match(indexHtml, /wbh2Pin/, 'boot splash missing the pin settle animation');
  });

  it('honors prefers-reduced-motion in the boot splash', () => {
    assert.match(indexHtml, /prefers-reduced-motion:\s*reduce/);
  });
});

describe('washer loader — component', () => {
  it('is a self-contained SVG/CSS component with the brand cycle', () => {
    assert.match(loaderTsx, /role: 'status'/, 'loader must expose role="status"');
    assert.match(loaderTsx, /wbh2-pin/, 'loader must render the brand pin');
    for (const kf of ['wbh2Fill', 'wbh2Wave', 'wbh2Tumble', 'wbh2Pin', 'wbh2Glow']) {
      assert.ok(loaderCss.includes(`@keyframes ${kf}`), `WasherLoader.css missing @keyframes ${kf}`);
    }
    assert.match(loaderCss, /#1d3f63/, 'loader CSS missing brand navy');
    assert.match(loaderCss, /#17b3a6/, 'loader CSS missing brand teal');
    assert.match(loaderCss, /prefers-reduced-motion/, 'loader CSS missing reduced-motion fallback');
    assert.match(loaderCss, /6s/, 'loader cycle should run ~6s');
  });

  it('supports the small simplified size', () => {
    assert.match(loaderTsx, /'small'/);
    assert.match(loaderCss, /\.wbh2-simple/, 'CSS missing the simplified small-size treatment');
  });
});

describe('washer loader — global wiring', () => {
  it('the route Suspense fallback renders the washer, not the gold ring spinner', () => {
    assert.match(appTsx, /import WasherLoader from '\.\/components\/WasherLoader'/);
    assert.match(appTsx, /<WasherLoader/, 'RouteLoadingFallback should render WasherLoader');
  });

  it('no raw loading splash text remains in the app shell or index.html', () => {
    assert.ok(!appTsx.includes('Loading WashBizHub...'), 'App.tsx still has the raw loading text');
    assert.ok(!indexHtml.includes('LOADING WASHBIZHUB'), 'index.html still has the raw splash text');
    assert.ok(!loaderTsx.includes('Loading WashBizHub...'), 'component must not render the raw text');
  });
});
