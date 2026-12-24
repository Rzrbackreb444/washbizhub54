/**
 * Perf-entry guards (fix/perf-entry).
 *
 * 1. The entry chunk must not statically import the heavy SEO data
 *    catalogs. App.tsx used to import src/lib/seo-schemas.ts (which pulls
 *    blog-seed, metro/state/error-code catalogs, pricing, excel vault…)
 *    plus the catalogs directly, so every visitor paid ~220 KB+ of source
 *    data before first paint of ANY route. JSON-LD builders now load via
 *    RouteSeoHead's dynamic import, and the fallback-heading / slug
 *    validation lookups use the tiny generated route-slug-index.
 * 2. GoogleMapsProvider must not mount app-wide in main.tsx: it fetches
 *    /api/maps-config (and loads the Maps JS API) even on pages with no
 *    map. It is scoped inside the map-bearing components instead.
 * 3. The generated slug index must stay in sync with the real catalogs.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ERROR_CODE_HEADING_BY_SLUG,
  MARKET_HEADING_BY_SLUG,
} from '../src/config/route-slug-index.ts';
import { PUBLIC_ERROR_CODES } from '../src/config/error-code-slugs.ts';
import { METRO_MARKET_GUIDES } from '../src/config/metro-markets.ts';
import { STATE_DATA } from '../src/data/state-laundromat-data.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

describe('perf entry — heavy catalogs stay out of the entry graph', () => {
  it('App.tsx does not statically import seo-schemas or the data catalogs', () => {
    const app = read('src/App.tsx');
    assert.ok(!app.includes("from './lib/seo-schemas'"), 'App.tsx statically imports seo-schemas');
    assert.ok(!app.includes("from './data/state-laundromat-data'"), 'App.tsx statically imports STATE_DATA');
    assert.ok(!app.includes("from './config/metro-markets'"), 'App.tsx statically imports metro markets');
    assert.ok(!app.includes("from './config/error-code-slugs'"), 'App.tsx statically imports error-code catalog');
    assert.ok(app.includes("from './config/route-slug-index'"), 'App.tsx should use the tiny slug index');
    assert.ok(app.includes('RouteSeoHead'), 'App.tsx should render JSON-LD via the lazy RouteSeoHead');
  });

  it('RouteSeoHead loads seo-schemas behind a dynamic import only', () => {
    const head = read('src/components/RouteSeoHead.tsx');
    assert.match(head, /await import\('\.\.\/lib\/seo-schemas'\)/);
    assert.ok(!/^import .*seo-schemas/m.test(head), 'RouteSeoHead must not statically import seo-schemas');
  });

  it('main.tsx does not mount GoogleMapsProvider app-wide', () => {
    const main = read('src/main.tsx');
    assert.ok(!main.includes('GoogleMapsProvider'), 'main.tsx still mounts GoogleMapsProvider app-wide');
  });

  it('each map-bearing component scopes its own GoogleMapsProvider', () => {
    for (const rel of [
      'src/components/PlacesAddressInput.tsx',
      'src/components/LaundromatCompetitorMap.tsx',
      'src/components/MyStoresPortfolioMap.tsx',
      'src/components/DossierReconVisualStrip.tsx',
    ]) {
      const src = read(rel);
      assert.match(src, /<GoogleMapsProvider>/, `${rel} must wrap its gate in GoogleMapsProvider`);
    }
  });
});

describe('perf entry — generated slug index stays in sync with the catalogs', () => {
  it('covers every error code with the exact fallback heading', () => {
    assert.equal(Object.keys(ERROR_CODE_HEADING_BY_SLUG).length, PUBLIC_ERROR_CODES.length);
    for (const code of PUBLIC_ERROR_CODES) {
      const expected = `${code.manufacturer} Error Code ${code.code} — ${code.title}`.slice(0, 120);
      assert.equal(ERROR_CODE_HEADING_BY_SLUG[code.slug], expected, `stale heading for ${code.slug}`);
    }
  });

  it('covers every metro and state with the exact fallback heading', () => {
    assert.equal(
      Object.keys(MARKET_HEADING_BY_SLUG).length,
      METRO_MARKET_GUIDES.length + Object.keys(STATE_DATA).length
    );
    for (const metro of METRO_MARKET_GUIDES) {
      assert.equal(
        MARKET_HEADING_BY_SLUG[metro.slug],
        `Buying & Valuing a Laundromat in ${metro.city}, ${metro.state}`
      );
    }
    for (const [slug, state] of Object.entries(STATE_DATA)) {
      assert.equal(
        MARKET_HEADING_BY_SLUG[slug],
        `${state.name} Laundromat Valuation, Vend & Utility Benchmarks`
      );
    }
  });
});
