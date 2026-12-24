import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// Static guards for the performance / mobile / accessibility / SEO properties
// that are easy to regress silently: precache weight, Maps loading scope,
// skip link + focus management, touch targets, and social-card metadata.

function read(rel: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
}

test('index.html keeps zoom enabled, noscript fallback, and resource hints', () => {
  const html = read('index.html');
  assert.match(html, /viewport-fit=cover/);
  assert.doesNotMatch(html, /user-scalable\s*=\s*no/);
  assert.doesNotMatch(html, /maximum-scale/);
  assert.match(html, /<noscript>/);
  assert.match(html, /name="color-scheme"/);
  assert.match(html, /rel="dns-prefetch" href="https:\/\/maps\.googleapis\.com"/);
  assert.match(html, /rel="alternate" type="application\/rss\+xml"/);
  assert.match(html, /rel="apple-touch-icon" sizes="180x180"/);
  assert.match(html, /property="og:image:type" content="image\/jpeg"/);
});

test('PWA precaches the shell + field tools, not the whole app', () => {
  const vite = read('vite.config.ts');
  // The old blanket glob precached ~6.1 MB of JS on first mobile visit.
  assert.doesNotMatch(vite, /globPatterns:\s*\[\s*'\*\*\/\*\.\{js/);
  for (const chunk of [
    'assets/index-*.js',
    'assets/vendor-react-*.js',
    'assets/MachineScannerPage-*.js',
    'assets/FaultCodesHubPage-*.js',
    'assets/CalculatorsView-*.js',
  ]) {
    assert.ok(vite.includes(`'${chunk}'`), `precache missing ${chunk}`);
  }
  // Heavy on-click/admin chunks stay out of the precache.
  assert.match(vite, /bovSpreadsheetExport-\*\.js/);
  assert.match(vite, /BrokerWorkspaceApp-\*\.js/);
  // Visited route chunks persist for offline field use via runtime caching.
  assert.match(vite, /cacheName: 'wbh-lazy-scripts'/);
  assert.match(vite, /maxEntries: 160/);
});

test('vendor chunks: firebase is split per product, CSV export carries no ExcelJS', () => {
  const vite = read('vite.config.ts');
  // The old single vendor-firebase chunk was ~758 KB of initial load.
  for (const chunk of [
    'vendor-firebase-firestore',
    'vendor-firebase-auth',
    'vendor-firebase-analytics',
    'vendor-firebase-core',
  ]) {
    assert.ok(vite.includes(`return '${chunk}'`), `manualChunks missing ${chunk}`);
  }
  // The precache glob still covers every firebase chunk by prefix.
  assert.ok(vite.includes("'assets/vendor-firebase-*.js'"));
  // CSV export is its own ExcelJS-free module behind a lazy wrapper, so a
  // CSV download no longer pulls the ~950 KB spreadsheet bundle.
  const csvModule = read('src/lib/bovCsvExport.ts');
  assert.doesNotMatch(csvModule, /from\s+['"]exceljs['"]/);
  assert.match(csvModule, /export function buildBovCsvContent/);
  assert.match(csvModule, /export function downloadBovCsv/);
  const lazy = read('src/lib/bovExportsLazy.ts');
  assert.match(lazy, /await import\('\.\/bovCsvExport'\)/);
  assert.match(lazy, /await import\('\.\/bovSpreadsheetExport'\)/);
});

test('Google Maps loads only on map routes, lazily', () => {
  const main = read('src/main.tsx');
  assert.doesNotMatch(main, /GoogleMapsProvider/);
  const app = read('src/App.tsx');
  assert.match(app, /lazyWithRetry\(\(\) => import\('\.\/components\/GoogleMapsProvider'\)\)/);
  assert.match(app, /MAPS_ROUTES = new Set\(\['home', 'simulator', 'broker'\]\)/);
  const provider = read('src/components/GoogleMapsProvider.tsx');
  assert.match(provider, /enabled\?: boolean/);
  assert.match(provider, /if \(!enabled\)/);
});

test('skip link, main landmark target, route focus, reduced-motion scroll', () => {
  const app = read('src/App.tsx');
  assert.match(app, /href="#main-content"/);
  assert.match(app, /Skip to main content/);
  assert.match(app, /id="main-content" tabIndex=\{-1\}/);
  assert.match(app, /getElementById\('main-content'\)\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(app, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.doesNotMatch(app, /scrollIntoView\(\{ behavior: 'smooth'/);
  // PR#11 superseded the CSS spinner fallback with the branded WasherLoader.
  assert.match(app, /<WasherLoader/);
});

test('index.css: coarse-pointer targets, reduced motion, sticky-header offset', () => {
  const css = read('src/index.css');
  assert.match(css, /@media \(pointer: coarse\)/);
  assert.match(css, /header button,[\s\S]*?min-height: 44px;/);
  assert.match(css, /animation-iteration-count: 1 !important;/);
  assert.match(css, /scroll-padding-top: 5rem;/);
  assert.match(css, /@media \(forced-colors: active\)/);
  // Utility scanning stays scoped to UI-rendering files.
  assert.match(css, /@import "tailwindcss" source\(none\);/);
});

test('SeoHead only claims 1200x630 for the default social card', () => {
  const seoHead = read('src/components/SeoHead.tsx');
  assert.match(seoHead, /resolvedImage === DEFAULT_OG_IMAGE_URL/);
  assert.match(seoHead, /removeMetaTag\('property', 'og:image:width'\)/);
  assert.match(seoHead, /removeMetaTag\('property', 'og:image:height'\)/);
});

test('LCP hero images are prioritized and sized; footer targets are 44px', () => {
  for (const file of [
    'src/components/BlogArticleView.tsx',
    'src/components/ResourcesBlogView.tsx',
    'src/components/GrandStageExitsAdvisoryView.tsx',
  ]) {
    // Either the React prop or the lowercase attribute spread (9bfdd9d).
    assert.match(
      read(file),
      /fetchPriority="high"|fetchpriority: 'high'/,
      `${file} missing fetchPriority`
    );
  }
  const footer = read('src/components/GlobalPublicFooter.tsx');
  assert.doesNotMatch(footer, /min-h-\[36px\]/);
  assert.match(footer, /loading="lazy"/);
});
