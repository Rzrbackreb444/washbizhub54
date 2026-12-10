import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import test from 'node:test';
import { SEEDED_BLOG_POSTS } from '../src/config/blog-seed.ts';
import { createSecurityHeadersMiddleware } from '../server/middleware/security.ts';
import {
  createLegacyRedirectMiddleware,
  injectRouteSeoIntoHtml,
  LEGACY_INDEXED_301_REDIRECTS,
  resolveServerRouteSeo,
} from '../server/services/seoService.ts';
import { buildSsrBodyHtml } from '../server/services/ssrContentService.ts';

const INDEX_HTML_TEMPLATE = fs.readFileSync(
  path.resolve(process.cwd(), 'index.html'),
  'utf8'
);

const CANONICAL_PUBLIC_ROUTES = [
  '/',
  '/laundromat-valuation-calculator',
  '/laundromat-buildout-calculator',
  '/templates',
  '/marketplace',
  '/buy-a-laundromat',
  '/sell-your-laundromat',
  '/funding',
  '/pricing',
  '/blog',
  `/blog/${SEEDED_BLOG_POSTS[0].slug}`,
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
] as const;

async function startSmokeServer() {
  const app = express();
  app.use(createSecurityHeadersMiddleware({ isProduction: true }));
  app.use(createLegacyRedirectMiddleware());

  app.use((req, res) => {
    const seo = resolveServerRouteSeo(req.path, SEEDED_BLOG_POSTS);
    const statusCode = seo.isNotFound ? 404 : 200;
    const ssrBody = buildSsrBodyHtml(req.path, SEEDED_BLOG_POSTS, seo.isNotFound);
    const html = injectRouteSeoIntoHtml(INDEX_HTML_TEMPLATE, seo, ssrBody);
    if (seo.isNotFound || seo.robots.includes('noindex')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    res.status(statusCode).set('Content-Type', 'text/html; charset=utf-8').send(html);
  });

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as import('node:net').AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('Automated multi-route smoke suite verifies HTTP 200, SSR HTML, canonical, JSON-LD, and security headers across all public routes', async () => {
  const { baseUrl, close } = await startSmokeServer();
  try {
    for (const route of CANONICAL_PUBLIC_ROUTES) {
      const resp = await fetch(`${baseUrl}${route}`, { redirect: 'manual' });
      assert.equal(resp.status, 200, `Expected HTTP 200 on ${route}, got ${resp.status}`);

      const csp = resp.headers.get('content-security-policy') || '';
      assert.ok(csp.includes("worker-src 'self' blob:"), `Missing PWA worker-src CSP on ${route}`);
      assert.ok(csp.includes("manifest-src 'self'"), `Missing PWA manifest-src CSP on ${route}`);
      assert.equal(resp.headers.get('x-frame-options'), 'SAMEORIGIN');

      const html = await resp.text();
      assert.ok(!html.includes('Page Not Found (404)'), `Unexpected 404 title/copy on ${route}`);
      assert.ok(!html.includes('Article Not Found'), `Unexpected Article Not Found on ${route}`);
      assert.ok(html.includes('<link rel="canonical"'), `Missing canonical link on ${route}`);
      assert.ok(html.includes('<main'), `Missing SSR <main> snapshot on ${route}`);
      assert.ok(html.includes('<h1>'), `Missing SSR <h1> heading on ${route}`);

      // Verify embedded JSON-LD parses cleanly
      const jsonLdMatch = html.match(
        /<script\s+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i
      );
      assert.ok(jsonLdMatch && jsonLdMatch[1], `Missing JSON-LD script on ${route}`);
      const parsedJsonLd = JSON.parse(jsonLdMatch[1]) as { '@context'?: string };
      assert.equal(
        parsedJsonLd['@context'],
        'https://schema.org',
        `Invalid JSON-LD @context on ${route}`
      );
    }
  } finally {
    await close();
  }
});

test('Automated multi-route smoke suite verifies HTTP 301 on every legacy redirect and HTTP 404 + noindex on unknown paths', async () => {
  const { baseUrl, close } = await startSmokeServer();
  try {
    for (const [legacyPath, expectedTarget] of Object.entries(LEGACY_INDEXED_301_REDIRECTS)) {
      const resp = await fetch(`${baseUrl}${legacyPath}`, { redirect: 'manual' });
      assert.equal(
        resp.status,
        301,
        `Expected HTTP 301 for legacy path ${legacyPath}, got ${resp.status}`
      );
      assert.equal(
        resp.headers.get('location'),
        expectedTarget,
        `Expected redirect target ${expectedTarget} for ${legacyPath}`
      );
    }

    const notFoundResp = await fetch(`${baseUrl}/this-route-never-existed-999`, {
      redirect: 'manual',
    });
    assert.equal(notFoundResp.status, 404);
    assert.equal(notFoundResp.headers.get('x-robots-tag'), 'noindex, nofollow');
    const body = await notFoundResp.text();
    assert.ok(body.includes('Page Not Found (404)'));
  } finally {
    await close();
  }
});
