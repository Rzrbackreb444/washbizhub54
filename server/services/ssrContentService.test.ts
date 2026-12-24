import test from 'node:test';
import assert from 'node:assert/strict';
import { SEEDED_BLOG_POSTS } from '../../src/config/blog-seed.ts';
import {
  buildSsrBodyHtml,
  escapeHtml,
  renderSafeMarkdownToHtml,
} from './ssrContentService.ts';

function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

test('Homepage SSR body includes rich semantic HTML and substantial visible text', () => {
  const html = buildSsrBodyHtml('/', SEEDED_BLOG_POSTS, false);
  assert.ok(html.includes('<h1>'));
  assert.ok(html.includes('<nav'));
  assert.ok(html.includes('<main'));
  assert.ok(html.includes('CLEANBI™'));
  assert.ok(html.includes('/laundromat-valuation-calculator'));
  assert.ok(html.includes('/templates'));
  const text = stripHtmlTags(html);
  assert.ok(text.length > 2000, `Expected >2000 chars visible text, got ${text.length}`);
});

test('Templates SSR body includes both PDF workbooks and all 13 Excel Vault models + 4 bundles', () => {
  const html = buildSsrBodyHtml('/templates', SEEDED_BLOG_POSTS, false);
  assert.ok(html.includes('XLS-01'));
  assert.ok(html.includes('XLS-13'));
  assert.ok(html.includes('The Full Vault'));
  assert.ok(html.includes('2,690'));
  assert.ok(html.includes('$99'));
  // Full Vault displays $199 — the price its Stripe link actually charges
  // (Nick's ruling, Dec 24, 2026; the site previously showed $99).
  assert.ok(html.includes('$199'));
});

test('Blog article SSR body renders full markdown content safely with zero XSS', () => {
  const post = SEEDED_BLOG_POSTS[0];
  const html = buildSsrBodyHtml(`/blog/${post.slug}`, SEEDED_BLOG_POSTS, false);
  assert.ok(html.includes(`<h1>${escapeHtml(post.title)}</h1>`));
  assert.ok(stripHtmlTags(html).length > 1500);

  const malicious = renderSafeMarkdownToHtml('# Heading\n<script>alert(1)</script>\n**Safe**');
  assert.ok(!malicious.includes('<script>'));
  assert.ok(malicious.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(malicious.includes('<strong>Safe</strong>'));
});

test('404 SSR body escapes arbitrary pathnames safely', () => {
  const html = buildSsrBodyHtml('/<img src=x onerror=alert(1)>', SEEDED_BLOG_POSTS, true);
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img'));
  assert.ok(html.includes('Page Not Found (404)'));
});

test('Private /broker, /unsubscribe & /bov/shared routes emit minimal zero-leak shells with a valid <h1>', () => {
  const brokerHtml = buildSsrBodyHtml('/broker', SEEDED_BLOG_POSTS, false);
  const brokerCrmHtml = buildSsrBodyHtml('/broker/crm', SEEDED_BLOG_POSTS, false);
  const unsubHtml = buildSsrBodyHtml('/unsubscribe', SEEDED_BLOG_POSTS, false);
  const bovHtml = buildSsrBodyHtml(
    '/bov/shared/bov_0123456789abcdef0123456789abcdef0123',
    SEEDED_BLOG_POSTS,
    false
  );
  for (const html of [brokerHtml, brokerCrmHtml, unsubHtml, bovHtml]) {
    assert.equal((html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi) ?? []).length, 1);
    assert.ok(!html.includes('buyerId'), 'Must not leak private CRM fields');
    assert.ok(!html.includes('stripe'), 'Must not leak billing internals');
  }
  const texasHtml = buildSsrBodyHtml('/markets/texas', SEEDED_BLOG_POSTS, false);
  assert.ok(texasHtml.includes('<h1>Texas Laundromat Valuation, Vend &amp; Utility Benchmarks</h1>'));
});

test('Every public indexable route renders semantic HTML with zero undefined strings', () => {
  const routes = [
    '/',
    '/pricing',
    '/templates',
    '/marketplace',
    '/buy-a-laundromat',
    '/sell-your-laundromat',
    '/funding',
    '/laundromat-valuation-calculator',
    '/laundromat-buildout-calculator',
    '/blog',
    '/error-codes',
    '/error-codes/speed-queen-er-dl',
    '/markets',
    '/markets/houston-tx',
    '/machine-scanner',
    '/equipment/compare/speed-queen-vs-maytag-commercial',
    '/contact',
    '/privacy',
    '/tos',
    '/refund-policy',
  ];
  for (const route of routes) {
    const html = buildSsrBodyHtml(route, SEEDED_BLOG_POSTS, false);
    assert.ok(html.includes('<h1>'), `Missing <h1> on ${route}`);
    assert.ok(!html.includes('undefined'), `Unexpected "undefined" in SSR HTML on ${route}`);
    assert.ok(stripHtmlTags(html).length > 350, `Thin SSR content on ${route}`);
  }
});

test('Machine Scanner and Equipment Compare SSR snapshots include rich brand depreciation tables and FAQs', () => {
  const scannerHtml = buildSsrBodyHtml('/machine-scanner', SEEDED_BLOG_POSTS, false);
  assert.ok(scannerHtml.includes('Speed Queen'));
  assert.ok(scannerHtml.includes('Dexter'));
  assert.ok(scannerHtml.includes('Year-5 Residual'));
  assert.ok(scannerHtml.includes('Commercial Machine Scanner'));

  const compareHtml = buildSsrBodyHtml(
    '/equipment/compare/speed-queen-vs-maytag-commercial',
    SEEDED_BLOG_POSTS,
    false
  );
  assert.ok(compareHtml.includes('Speed Queen vs. Maytag Commercial'));
  assert.ok(compareHtml.includes('Texas Laundromat Utility'));
  assert.ok(compareHtml.includes('/machine-scanner'));
});

