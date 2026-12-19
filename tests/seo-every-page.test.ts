/**
 * Search visibility contract for every URL in the sitemap.
 *
 * Each page Google or an AI answer engine can find must have: a title Google shows in full,
 * a description in the 120-160 character range, no duplicate titles or descriptions, a
 * self-referencing canonical, exactly one H1 in the server-rendered HTML, real content
 * (never the not-found page on a 200), and valid JSON-LD.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSitemapXml,
  injectRouteSeoIntoHtml,
  resolveServerRouteSeo,
} from '../server/services/seoService.ts';
import { buildSsrBodyHtml } from '../server/services/ssrContentService.ts';
import { SEEDED_BLOG_POSTS } from '../src/config/blog-seed.ts';

const ORIGIN = 'https://washbizhub.com';
const TITLE_MAX = 60;
const TITLE_MIN = 30;
const DESC_MIN = 120;
const DESC_MAX = 160;
/** Legal pages keep a short server summary on purpose; their full text is the React view. */
const SHORT_BODY_ALLOWED = new Set(['/privacy', '/tos', '/refund-policy']);
const MIN_BODY_WORDS = 150;

const published = SEEDED_BLOG_POSTS.filter((post) => post.status === 'published');
const sitemapPaths = Array.from(buildSitemapXml(published).matchAll(/<loc>([^<]+)<\/loc>/g))
  .map((m) => m[1].replace(ORIGIN, '') || '/')
  .filter((path, index, all) => all.indexOf(path) === index);

function pageFor(path: string) {
  const seo = resolveServerRouteSeo(path, published);
  const body = buildSsrBodyHtml(path, published, seo.isNotFound);
  const html = injectRouteSeoIntoHtml(
    '<!doctype html><html><head><title>x</title></head><body><div id="root"></div></body></html>',
    seo,
    body
  );
  return { seo, body, html };
}

function decode(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

test('the sitemap lists a meaningful set of unique pages', () => {
  assert.ok(sitemapPaths.length >= 90, `only ${sitemapPaths.length} sitemap URLs`);
  assert.ok(sitemapPaths.includes('/'));
  assert.ok(sitemapPaths.includes('/buy-a-laundromat'), 'canonical buyer URL missing');
  assert.ok(!sitemapPaths.includes('/marketplace'), 'non-canonical URL listed');
});

test('every sitemap page has a full-length title and description Google shows without clipping', () => {
  const problems: string[] = [];
  for (const path of sitemapPaths) {
    const { seo } = pageFor(path);
    const title = decode(seo.title);
    const desc = decode(seo.description);
    if (title.length < TITLE_MIN || title.length > TITLE_MAX) problems.push(`${path}: title ${title.length} "${title}"`);
    if (desc.length < DESC_MIN || desc.length > DESC_MAX) problems.push(`${path}: description ${desc.length}`);
  }
  assert.deepEqual(problems, []);
});

test('no two sitemap pages share a title or a description', () => {
  const titles = new Map<string, string>();
  const descs = new Map<string, string>();
  const dupes: string[] = [];
  for (const path of sitemapPaths) {
    const { seo } = pageFor(path);
    if (titles.has(seo.title)) dupes.push(`title: ${path} = ${titles.get(seo.title)}`);
    if (descs.has(seo.description)) dupes.push(`description: ${path} = ${descs.get(seo.description)}`);
    titles.set(seo.title, path);
    descs.set(seo.description, path);
  }
  assert.deepEqual(dupes, []);
});

test('every sitemap page is indexable and canonical to itself', () => {
  const problems: string[] = [];
  for (const path of sitemapPaths) {
    const { seo } = pageFor(path);
    if (seo.isNotFound) problems.push(`${path}: resolves as not found`);
    if (/noindex/i.test(seo.robots)) problems.push(`${path}: noindex`);
    const expected = path === '/' ? `${ORIGIN}/` : `${ORIGIN}${path}`;
    if (seo.canonicalUrl.replace(/\/$/, '') !== expected.replace(/\/$/, '')) {
      problems.push(`${path}: canonical ${seo.canonicalUrl}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('crawlers that do not run JavaScript get real content: one H1, never the not-found page', () => {
  const problems: string[] = [];
  for (const path of sitemapPaths) {
    const { body } = pageFor(path);
    const h1s = body.match(/<h1[\s>]/g) ?? [];
    if (h1s.length !== 1) problems.push(`${path}: ${h1s.length} H1s`);
    if (/Page Not Found|404/i.test((body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) ?? ['', ''])[1])) {
      problems.push(`${path}: serves the not-found page`);
    }
    const words = body.replace(/<[^>]+>/g, ' ').match(/[A-Za-z0-9$%.']+/g)?.length ?? 0;
    if (!SHORT_BODY_ALLOWED.has(path) && words < MIN_BODY_WORDS) problems.push(`${path}: ${words} words`);
  }
  assert.deepEqual(problems, []);
});

test('structured data on every sitemap page is valid JSON-LD with a schema.org context', () => {
  const problems: string[] = [];
  for (const path of sitemapPaths) {
    const { html } = pageFor(path);
    const blocks = Array.from(html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g));
    if (blocks.length === 0) problems.push(`${path}: no JSON-LD`);
    for (const [, raw] of blocks) {
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (!String(parsed['@context'] ?? '').includes('schema.org')) problems.push(`${path}: missing @context`);
      } catch {
        problems.push(`${path}: invalid JSON-LD`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('the sitemap index points at one child sitemap per section, and every URL sits in exactly one', async () => {
  const { buildSitemapIndexXml, buildSectionSitemapXml, SITEMAP_SECTIONS, sitemapSectionForPath } = await import(
    '../server/services/seoService.ts'
  );
  const index = buildSitemapIndexXml(published);
  assert.match(index, /<sitemapindex xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const childLocs = Array.from(index.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
  assert.deepEqual(
    childLocs,
    SITEMAP_SECTIONS.map((s) => `${ORIGIN}/sitemaps/${s.id}.xml`)
  );

  const unclassified = sitemapPaths.filter((path) => sitemapSectionForPath(path) === null);
  assert.deepEqual(unclassified, [], 'every sitemap URL must belong to a section');

  const seen = new Map<string, string>();
  for (const section of SITEMAP_SECTIONS) {
    const xml = buildSectionSitemapXml(section.id, published);
    const locs = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g))
      .map((m) => m[1])
      .filter((loc) => !loc.includes('/assets/') && !/\.(png|jpe?g|webp)$/i.test(loc));
    assert.ok(locs.length > 0, `${section.id} sitemap is empty`);
    for (const loc of locs) {
      const path = loc.replace(ORIGIN, '') || '/';
      assert.ok(!seen.has(path), `${path} is in both ${seen.get(path)} and ${section.id}`);
      seen.set(path, section.id);
    }
  }
  assert.equal(seen.size, sitemapPaths.length, 'section sitemaps must cover the full sitemap exactly');
});

test('operator tools sit together in their own sitemap, ready to move to washbizpro.com', async () => {
  const { sitemapSectionForPath } = await import('../server/services/seoService.ts');
  for (const path of ['/store-command', '/utility-bill-scanner', '/superstore', '/templates', '/error-codes']) {
    assert.equal(sitemapSectionForPath(path), 'operator-tools', path);
  }
  for (const path of ['/', '/laundromat-valuation-calculator', '/sell-your-laundromat', '/insights', '/buy', '/deal-analyzer']) {
    assert.notEqual(sitemapSectionForPath(path), 'operator-tools', path);
  }
});

test('PUBLIC_INDEXABLE_SEO_ROUTES is exactly the sitemap static route set', async () => {
  const { STATIC_SITEMAP_ROUTES } = await import('../server/services/seoService.ts');
  const { PUBLIC_INDEXABLE_SEO_ROUTES } = await import('../src/config/seoMetadata.ts');
  const indexable = PUBLIC_INDEXABLE_SEO_ROUTES.map((route) => route.canonicalPath).sort();
  const sitemapStatic = STATIC_SITEMAP_ROUTES.map((route) => route.path).sort();
  assert.deepEqual(indexable, sitemapStatic);
});

test('sitemap lastmod is a real content date, never stamped with the request date', () => {
  const fakeNow = '2031-01-01T00:00:00.000Z';
  const xml = buildSitemapXml(published, fakeNow);
  assert.ok(!xml.includes('<lastmod>2031-01-01</lastmod>'), 'a lastmod echoed the request date');
});
