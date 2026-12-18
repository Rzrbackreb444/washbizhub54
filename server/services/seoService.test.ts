import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import {
  AI_CRAWLER_USER_AGENTS,
  buildIndexNowUrlList,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildRobotsTxt,
  buildRssXml,
  buildSitemapXml,
  createLegacyRedirectMiddleware,
  injectRouteSeoIntoHtml,
  resolveLegacyRedirect,
  resolveServerRouteSeo,
} from './seoService.ts';
import { SEEDED_BLOG_POSTS, type BlogPostRecord } from '../../src/config/blog-seed.ts';
import {
  EXIT_STRATEGY_GUIDE_SLUGS,
  getArticleCanonicalPath,
} from '../../src/config/grand-stage-exits.ts';
import { PUBLIC_ERROR_CODES } from '../../src/config/error-code-slugs.ts';
import { METRO_MARKET_GUIDES } from '../../src/config/metro-markets.ts';
import {
  buildBlogArticleJsonLd,
  buildBlogIndexJsonLd,
  buildBrokeragePageJsonLd,
  buildBuildoutCalculatorJsonLd,
  buildCalculatorJsonLd,
  buildDueDiligenceJsonLd,
  buildErrorCodeDetailJsonLd,
  buildErrorCodesHubJsonLd,
  buildFundingJsonLd,
  buildHomepageJsonLd,
  buildMarketsHubJsonLd,
  buildMetroMarketJsonLd,
  buildPricingJsonLd,
  buildTemplatesJsonLd,
  buildTrustPageJsonLd,
} from '../../src/lib/seo-schemas.ts';

test('buildSitemapXml emits valid XML covering all canonical routes + published posts while excluding drafts & /broker', () => {
  const customPublished: BlogPostRecord = {
    ...SEEDED_BLOG_POSTS[0],
    id: 'live-dallas-post',
    slug: 'dallas-laundromat-sba-valuation-guide',
    title: 'Dallas Laundromat SBA Valuation Guide',
    status: 'published',
    updatedAt: '2026-04-02T12:00:00.000Z',
  };
  const draftPost: BlogPostRecord = {
    ...SEEDED_BLOG_POSTS[0],
    id: 'secret-draft',
    slug: 'unpublished-secret-draft',
    status: 'draft',
  };

  const xml = buildSitemapXml([...SEEDED_BLOG_POSTS, customPublished, draftPost]);

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/laundromat-valuation-calculator</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/deal-analyzer</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/due-diligence</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/laundromat-buildout-calculator</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/templates</loc>'));
  // /buy-a-laundromat canonicalizes to /marketplace, so only the canonical URL is listed
  assert.ok(!xml.includes('<loc>https://washbizhub.com/buy-a-laundromat</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/marketplace</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/sell-your-laundromat</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/funding</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/pricing</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/blog</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/markets</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/error-codes</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/machine-scanner</loc>'));
  assert.ok(
    xml.includes(
      '<loc>https://washbizhub.com/equipment/compare/speed-queen-vs-maytag-commercial</loc>'
    )
  );
  assert.ok(xml.includes('<loc>https://washbizhub.com/markets/houston-tx</loc>'));
  assert.ok(xml.includes(`<loc>https://washbizhub.com/error-codes/${PUBLIC_ERROR_CODES[0].slug}</loc>`));
  assert.ok(xml.includes('<loc>https://washbizhub.com/privacy</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/tos</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/refund-policy</loc>'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/contact</loc>'));
  assert.ok(
    xml.includes('<loc>https://washbizhub.com/blog/dallas-laundromat-sba-valuation-guide</loc>')
  );
  assert.ok(xml.includes('<lastmod>2026-04-02</lastmod>'));
  assert.ok(!xml.includes('unpublished-secret-draft'));
  assert.ok(!xml.includes('/broker'));
  assert.ok(xml.includes('<loc>https://washbizhub.com/insights</loc>'));
  for (const exitSlug of EXIT_STRATEGY_GUIDE_SLUGS) {
    assert.ok(
      xml.includes(`<loc>https://washbizhub.com/insights/${exitSlug}</loc>`),
      `Missing /insights/${exitSlug} in sitemap`
    );
  }
  assert.ok(SEEDED_BLOG_POSTS.length >= 16, `Expected >=16 seeded guides, got ${SEEDED_BLOG_POSTS.length}`);
  assert.ok(METRO_MARKET_GUIDES.length >= 20, `Expected >=20 metro markets, got ${METRO_MARKET_GUIDES.length}`);
  assert.equal(PUBLIC_ERROR_CODES.length, 39);

  // RSS 2.0 XML feed validation
  const rss = buildRssXml(SEEDED_BLOG_POSTS);
  assert.ok(rss.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(rss.includes('<rss version="2.0"'));
  assert.ok(rss.includes('https://washbizhub.com/rss.xml'));
  assert.ok(
    rss.includes(
      `<link>https://washbizhub.com${getArticleCanonicalPath(SEEDED_BLOG_POSTS[0].slug)}</link>`
    )
  );

  // IndexNow URL list includes hubs, markets, error codes, and blog posts
  const indexNowUrls = buildIndexNowUrlList(SEEDED_BLOG_POSTS);
  assert.ok(indexNowUrls.length >= 85, `Expected >=85 canonical URLs, got ${indexNowUrls.length}`);
  assert.ok(indexNowUrls.includes('https://washbizhub.com/markets/houston-tx'));
  assert.ok(indexNowUrls.includes(`https://washbizhub.com/error-codes/${PUBLIC_ERROR_CODES[0].slug}`));
});

test('buildRobotsTxt explicitly allows AI crawlers on / and /blog/ while disallowing /broker, /api/, and auth', () => {
  const robots = buildRobotsTxt();
  assert.ok(robots.includes('User-agent: *'));
  for (const bot of AI_CRAWLER_USER_AGENTS) {
    assert.ok(robots.includes(`User-agent: ${bot}`), `Missing explicit User-agent block for ${bot}`);
  }
  assert.ok(robots.includes('Allow: /'));
  assert.ok(robots.includes('Allow: /blog/'));
  assert.ok(robots.includes('Disallow: /broker'));
  assert.ok(robots.includes('Disallow: /api/'));
  assert.ok(robots.includes('Disallow: /auth/'));
  assert.ok(robots.includes('Disallow: /__/auth/'));
  assert.ok(robots.includes('Sitemap: https://washbizhub.com/sitemap.xml'));
});

test('buildLlmsTxt and buildLlmsFullTxt include CLEANBI, SBA 1.25x DSCR, 4 guardrails, and 11-brand depreciation', () => {
  const llms = buildLlmsTxt(SEEDED_BLOG_POSTS);
  assert.ok(llms.includes('https://washbizhub.com/llms-full.txt'));
  assert.ok(llms.includes('https://washbizhub.com/laundromat-valuation-calculator'));
  assert.ok(llms.includes('https://washbizhub.com/deal-analyzer'));
  assert.ok(llms.includes('https://washbizhub.com/due-diligence'));
  assert.ok(llms.includes('https://washbizhub.com/laundromat-buildout-calculator'));
  assert.ok(llms.includes('https://washbizhub.com/templates'));
  assert.ok(llms.includes('https://washbizhub.com/buy'));
  assert.ok(llms.includes('https://washbizhub.com/sell-your-laundromat'));
  assert.ok(llms.includes('CLEANBI'));

  const full = buildLlmsFullTxt(SEEDED_BLOG_POSTS);
  assert.ok(full.includes('CLEANBI™ Location Intelligence Scoring Model (0-100 Scale)'));
  assert.ok(full.includes('1.25x Debt Service Coverage Ratio'));
  assert.ok(full.includes('Rent-to-Revenue Guardrail (<=20% Target'));
  assert.ok(full.includes('Utility-to-Revenue Check (18%-25% Benchmark)'));
  assert.ok(full.includes('10-Year Lease Control Hard Stop'));
  assert.ok(full.includes('Asset Floor vs. SDE Multiple Rule'));
  assert.ok(full.includes('11-Brand Commercial Laundry Equipment Depreciation Hierarchy'));
  assert.ok(full.includes('199,000 BTU'));
  assert.ok(full.includes('https://washbizhub.com/laundromat-buildout-calculator'));
  assert.ok(full.includes('https://washbizhub.com/templates'));
  for (const brand of [
    'Dexter',
    'Speed Queen',
    'Huebsch',
    'Continental Girbau',
    'Electrolux',
    'Wascomat',
    'UniMac',
    'Milnor',
    'IPSO',
    'Primus',
    'Maytag Commercial',
  ]) {
    assert.ok(full.includes(brand), `Missing equipment brand ${brand} in llms-full.txt`);
  }
});

test('resolveLegacyRedirect maps all legacy short routes and WordPress paths with 301 canonical targets', () => {
  assert.equal(resolveLegacyRedirect('/calculators'), '/laundromat-valuation-calculator');
  assert.equal(resolveLegacyRedirect('/calculators/'), '/laundromat-valuation-calculator');
  assert.equal(resolveLegacyRedirect('/simulator'), '/laundromat-valuation-calculator');
  assert.equal(resolveLegacyRedirect('/buyers'), '/marketplace');
  assert.equal(resolveLegacyRedirect('/sellers'), '/sell-your-laundromat');
  assert.equal(resolveLegacyRedirect('/terms'), '/tos');
  assert.equal(resolveLegacyRedirect('/laundromats-for-sale'), '/marketplace');
  assert.equal(resolveLegacyRedirect('/laundromats-for-sale/texas/dallas'), '/marketplace');
  assert.equal(resolveLegacyRedirect('/insurance-partners'), '/pricing');
  assert.equal(resolveLegacyRedirect('/insurance-partners/eastern-funding'), '/pricing');
  assert.equal(resolveLegacyRedirect('/workbooks'), '/templates');
  assert.equal(resolveLegacyRedirect('/water-heater-sizing-calculator'), '/laundromat-buildout-calculator');
  assert.equal(resolveLegacyRedirect('/buildout-calculator'), '/laundromat-buildout-calculator');
  assert.equal(resolveLegacyRedirect('/laundromat-mechanical-calculator'), '/laundromat-buildout-calculator');

  // Canonical routes (including live /error-codes, /markets, /machine-scanner, and /equipment/compare/speed-queen-vs-maytag-commercial) must not redirect
  assert.equal(resolveLegacyRedirect('/'), null);
  assert.equal(resolveLegacyRedirect('/laundromat-valuation-calculator'), null);
  assert.equal(resolveLegacyRedirect('/laundromat-buildout-calculator'), null);
  assert.equal(resolveLegacyRedirect('/templates'), null);
  assert.equal(resolveLegacyRedirect('/buy-a-laundromat'), null);
  assert.equal(resolveLegacyRedirect('/sell-your-laundromat'), null);
  assert.equal(resolveLegacyRedirect('/pricing'), null);
  assert.equal(resolveLegacyRedirect('/blog'), null);
  assert.equal(resolveLegacyRedirect('/error-codes'), null);
  assert.equal(resolveLegacyRedirect('/error-codes/speed-queen-er-dl'), null);
  assert.equal(resolveLegacyRedirect('/markets'), null);
  assert.equal(resolveLegacyRedirect('/markets/houston-tx'), null);
  assert.equal(resolveLegacyRedirect('/machine-scanner'), null);
  assert.equal(
    resolveLegacyRedirect('/equipment/compare/speed-queen-vs-maytag-commercial'),
    null
  );
  assert.equal(resolveLegacyRedirect('/broker'), null);
});

test('HTTP 301 middleware redirects every legacy indexed URL (exact and trailing-slash) with exact Location header', async () => {
  const expectedRedirects: ReadonlyArray<readonly [string, string]> = [
    ['/downtime-cost-calculator', '/laundromat-valuation-calculator'],
    ['/laundromat-startup-cost-calculator', '/laundromat-valuation-calculator'],
    ['/utility-bill-auditor', '/utility-bill-scanner'],
    ['/operations', '/store-command'],
    ['/all-features', '/pricing'],
    ['/aadvantage-equipment', '/equipment'],
    ['/facebook-group', '/buy-a-laundromat'],
    // Master Redirect Map (Nov 24–30, 2026 GA4 404 recovery)
    ['/blog/laundromat-pricing-strategy-guide-2026', '/pricing'],
    ['/blog/15000-sq-ft-laundromat-startup-guide', '/templates'],
    [
      '/blog/maytag-commercial-vs-competitors-the-best-washer-in-texas',
      '/equipment/compare/speed-queen-vs-maytag-commercial',
    ],
    ['/unity-laundry', '/funding'],
    ['/machinescanner', '/machine-scanner'],
    ['/blog/laundromat-valuation-calculator', '/laundromat-valuation-calculator'],
    ['/blogs', '/blog'],
  ];

  const app = express();
  app.use(createLegacyRedirectMiddleware());
  app.use((_req, res) => {
    res.status(200).send('SPA fallback');
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    for (const [legacyPath, expectedLocation] of expectedRedirects) {
      for (const variant of [legacyPath, `${legacyPath}/`]) {
        const resp = await fetch(`${baseUrl}${variant}`, { redirect: 'manual' });
        assert.equal(
          resp.status,
          301,
          `Expected HTTP 301 for ${variant}, got ${resp.status}`
        );
        assert.equal(
          resp.headers.get('location'),
          expectedLocation,
          `Expected Location "${expectedLocation}" for ${variant}`
        );
      }
    }

    // Confirm query string preservation and non-legacy SPA pass-through
    const withQuery = await fetch(`${baseUrl}/operations/?utm_source=google`, {
      redirect: 'manual',
    });
    assert.equal(withQuery.status, 301);
    assert.equal(withQuery.headers.get('location'), '/store-command?utm_source=google');

    // Confirm new dedicated routes (/doctrine, /equipment, /store, /about) pass through as HTTP 200
    for (const liveRoute of ['/doctrine', '/equipment', '/store', '/about']) {
      const liveResp = await fetch(`${baseUrl}${liveRoute}`, { redirect: 'manual' });
      assert.equal(liveResp.status, 200, `Expected HTTP 200 for ${liveRoute}, got ${liveResp.status}`);
    }

    // Confirm HTTP 302 temporary redirect for /buyer-intake (exact, trailing slash, and query passthrough)
    const buyerIntakeTarget =
      'https://muse.ai/s/laundromat-buyer-tool-nick-kremers-bxd6sufxixvxugh/uAS7GPZuJ8qp-NuZHy0nGNuDs7mnPK3vhzXjgrStxAg';
    for (const variant of ['/buyer-intake', '/buyer-intake/']) {
      const resp = await fetch(`${baseUrl}${variant}`, { redirect: 'manual' });
      assert.equal(resp.status, 302, `Expected HTTP 302 for ${variant}, got ${resp.status}`);
      assert.equal(resp.headers.get('location'), buyerIntakeTarget);
    }
    const buyerIntakeWithQuery = await fetch(`${baseUrl}/buyer-intake?ref=facebook`, {
      redirect: 'manual',
    });
    assert.equal(buyerIntakeWithQuery.status, 302);
    assert.equal(
      buyerIntakeWithQuery.headers.get('location'),
      `${buyerIntakeTarget}?ref=facebook`
    );

    const canonical = await fetch(`${baseUrl}/pricing`, { redirect: 'manual' });
    assert.equal(canonical.status, 200);

    const insightsResp = await fetch(`${baseUrl}/insights`, { redirect: 'manual' });
    assert.equal(insightsResp.status, 200);

    for (const exitSlug of EXIT_STRATEGY_GUIDE_SLUGS) {
      const seo = resolveServerRouteSeo(`/insights/${exitSlug}`, SEEDED_BLOG_POSTS);
      assert.equal(seo.isNotFound, false, `Expected /insights/${exitSlug} to resolve HTTP 200`);
      assert.equal(seo.canonicalUrl, `https://washbizhub.com/insights/${exitSlug}`);
      assert.equal(seo.ogType, 'article');
      assert.ok(seo.jsonLd, `Expected JSON-LD graph for /insights/${exitSlug}`);
      const graphTypes = (
        (seo.jsonLd as { '@graph': Array<{ '@type': string }> })['@graph'] || []
      ).map((n) => n['@type']);
      assert.ok(graphTypes.includes('Article'));
      assert.ok(graphTypes.includes('FAQPage'));
    }
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test('all structured JSON-LD payloads parse as valid JSON with required schema.org @type nodes', () => {
  const home = JSON.parse(JSON.stringify(buildHomepageJsonLd())) as {
    '@graph': Array<{
      '@type': string;
      applicationCategory?: string;
      mainEntity?: unknown[];
      numberOfPages?: number;
      bookEdition?: string;
      author?: Array<{ name: string }>;
    }>;
  };
  const homeTypes = home['@graph'].map((n) => n['@type']);
  assert.ok(homeTypes.includes('Organization'));
  assert.ok(homeTypes.includes('SoftwareApplication'));
  assert.ok(homeTypes.includes('Book'));
  assert.ok(homeTypes.includes('FAQPage'));
  const homeApp = home['@graph'].find((n) => n['@type'] === 'SoftwareApplication');
  assert.equal(homeApp?.applicationCategory, 'FinanceApplication');
  const homeBook = home['@graph'].find((n) => n['@type'] === 'Book');
  assert.equal(homeBook?.numberOfPages, 312);
  assert.equal(homeBook?.bookEdition, 'Revised and Expanded Edition');
  assert.equal(homeBook?.author?.length, 2);
  const homeFaq = home['@graph'].find((n) => n['@type'] === 'FAQPage');
  assert.ok((homeFaq?.mainEntity?.length ?? 0) >= 5);

  const fullLlms = buildLlmsFullTxt(SEEDED_BLOG_POSTS);
  assert.ok(fullLlms.includes('C — Community (20 pts)'));
  assert.ok(fullLlms.includes('B — Building & Visibility (18 pts)'));
  assert.ok(fullLlms.includes('$7.3B annual U.S. laundromat revenue'));
  assert.ok(!fullLlms.includes('Grade D'));

  const calc = JSON.parse(JSON.stringify(buildCalculatorJsonLd())) as {
    '@graph': Array<{ '@type': string; step?: unknown[] }>;
  };
  const calcTypes = calc['@graph'].map((n) => n['@type']);
  assert.ok(calcTypes.includes('WebApplication'));
  assert.ok(calcTypes.includes('HowTo'));
  assert.ok(calcTypes.includes('FAQPage'));
  assert.ok(calcTypes.includes('BreadcrumbList'));

  const ddLd = JSON.parse(JSON.stringify(buildDueDiligenceJsonLd())) as {
    '@graph': Array<{ '@type': string }>;
  };
  const ddTypes = ddLd['@graph'].map((n) => n['@type']);
  assert.ok(ddTypes.includes('WebApplication'));
  assert.ok(ddTypes.includes('HowTo'));
  assert.ok(ddTypes.includes('FAQPage'));
  assert.ok(ddTypes.includes('BreadcrumbList'));

  const pricing = JSON.parse(JSON.stringify(buildPricingJsonLd())) as {
    '@graph': Array<{ '@type': string; offers?: Array<{ '@type': string; price: string }> }>;
  };
  const product = pricing['@graph'].find((n) => n['@type'] === 'Product');
  assert.ok(product, 'Pricing JSON-LD must include Product');
  assert.equal(product?.offers?.length, 6);
  const prices = product?.offers?.map((o) => o.price) ?? [];
  assert.deepEqual(prices, ['0', '49', '129', '249', '149', '399']);

  const buyerLd = JSON.parse(JSON.stringify(buildBrokeragePageJsonLd('buyers'))) as {
    '@graph': Array<{ '@type': string }>;
  };
  assert.ok(buyerLd['@graph'].some((n) => n['@type'] === 'Service'));

  const blogIndex = JSON.parse(JSON.stringify(buildBlogIndexJsonLd(SEEDED_BLOG_POSTS))) as {
    '@graph': Array<{ '@type': string }>;
  };
  assert.ok(blogIndex['@graph'].some((n) => n['@type'] === 'Blog'));

  const article = JSON.parse(JSON.stringify(buildBlogArticleJsonLd(SEEDED_BLOG_POSTS[0]))) as {
    '@graph': Array<{ '@type': string; headline?: string }>;
  };
  const articleNode = article['@graph'].find((n) => n['@type'] === 'Article');
  assert.ok(articleNode);
  assert.ok((articleNode?.headline?.length ?? 999) <= 70);
  assert.ok(article['@graph'].some((n) => n['@type'] === 'FAQPage'));
  assert.ok(article['@graph'].some((n) => n['@type'] === 'BreadcrumbList'));

  const buildout = JSON.parse(JSON.stringify(buildBuildoutCalculatorJsonLd())) as {
    '@graph': Array<{ '@type': string }>;
  };
  assert.ok(buildout['@graph'].some((n) => n['@type'] === 'WebApplication'));
  assert.ok(buildout['@graph'].some((n) => n['@type'] === 'HowTo'));
  assert.ok(buildout['@graph'].some((n) => n['@type'] === 'FAQPage'));
  assert.ok(buildout['@graph'].some((n) => n['@type'] === 'BreadcrumbList'));

  const funding = JSON.parse(JSON.stringify(buildFundingJsonLd())) as {
    '@graph': Array<{ '@type': string }>;
  };
  assert.ok(funding['@graph'].some((n) => n['@type'] === 'FinancialService'));
  assert.ok(funding['@graph'].some((n) => n['@type'] === 'FAQPage'));

  const templates = JSON.parse(JSON.stringify(buildTemplatesJsonLd())) as {
    '@graph': Array<{ '@type': string }>;
  };
  assert.ok(templates['@graph'].some((n) => n['@type'] === 'CollectionPage'));
  assert.ok(templates['@graph'].some((n) => n['@type'] === 'FAQPage'));

  const contact = JSON.parse(JSON.stringify(buildTrustPageJsonLd('contact'))) as {
    '@graph': Array<{ '@type': string }>;
  };
  assert.ok(contact['@graph'].some((n) => n['@type'] === 'ContactPage'));

  const errorHub = JSON.parse(JSON.stringify(buildErrorCodesHubJsonLd())) as {
    '@graph': Array<{ '@type': string }>;
  };
  assert.ok(errorHub['@graph'].some((n) => n['@type'] === 'CollectionPage'));

  const errorDetail = JSON.parse(JSON.stringify(buildErrorCodeDetailJsonLd(PUBLIC_ERROR_CODES[0]))) as {
    '@graph': Array<{ '@type': string }>;
  };
  assert.ok(errorDetail['@graph'].some((n) => n['@type'] === 'HowTo'));
  assert.ok(errorDetail['@graph'].some((n) => n['@type'] === 'FAQPage'));

  const marketsHub = JSON.parse(JSON.stringify(buildMarketsHubJsonLd())) as {
    '@graph': Array<{ '@type': string }>;
  };
  assert.ok(marketsHub['@graph'].some((n) => n['@type'] === 'CollectionPage'));

  const marketDetail = JSON.parse(JSON.stringify(buildMetroMarketJsonLd(METRO_MARKET_GUIDES[0]))) as {
    '@graph': Array<{ '@type': string }>;
  };
  assert.ok(marketDetail['@graph'].some((n) => n['@type'] === 'WebPage'));
  assert.ok(marketDetail['@graph'].some((n) => n['@type'] === 'FAQPage'));
});

test('resolveServerRouteSeo and injectRouteSeoIntoHtml emit exact crawler metadata without duplicates or XSS', () => {
  const baseHtml = `<!doctype html><html><head><title>Old</title><meta name="description" content="Old" /><link rel="canonical" href="https://old.example/" /></head><body><div id="root"></div></body></html>`;

  const calcSeo = resolveServerRouteSeo('/laundromat-valuation-calculator', SEEDED_BLOG_POSTS);
  const calcHtml = injectRouteSeoIntoHtml(baseHtml, calcSeo);
  assert.ok(
    calcHtml.includes(
      '<title>Free Laundromat Valuation Calculator | WashBizHub</title>'
    )
  );
  assert.ok(
    calcHtml.includes(
      '<link rel="canonical" href="https://washbizhub.com/laundromat-valuation-calculator" />'
    )
  );
  assert.ok(calcHtml.includes('<meta property="og:image" content="https://washbizhub.com/og-default.png" />'));
  assert.ok(calcHtml.includes('<meta property="og:locale" content="en_US" />'));
  assert.ok(calcHtml.includes('<meta property="og:image:width" content="1200" />'));
  assert.ok(calcHtml.includes('<meta property="og:image:height" content="630" />'));
  assert.ok(calcHtml.includes('"@type":"WebApplication"'));
  assert.ok(calcHtml.includes('"@type":"HowTo"'));
  assert.equal((calcHtml.match(/<title>/g) ?? []).length, 1);

  const dealAnalyzerSeo = resolveServerRouteSeo('/deal-analyzer', SEEDED_BLOG_POSTS);
  const dealAnalyzerHtml = injectRouteSeoIntoHtml(baseHtml, dealAnalyzerSeo);
  assert.ok(
    dealAnalyzerHtml.includes('<link rel="canonical" href="https://washbizhub.com/deal-analyzer" />')
  );
  assert.ok(dealAnalyzerHtml.includes('"@type":"WebApplication"'));

  const ddSeo = resolveServerRouteSeo('/due-diligence', SEEDED_BLOG_POSTS);
  const ddHtml = injectRouteSeoIntoHtml(baseHtml, ddSeo);
  assert.ok(ddHtml.includes('<link rel="canonical" href="https://washbizhub.com/due-diligence" />'));
  assert.ok(ddHtml.includes('"@type":"HowTo"'));
  assert.ok(ddHtml.includes('"@type":"FAQPage"'));

  const buildoutSeo = resolveServerRouteSeo('/laundromat-buildout-calculator', SEEDED_BLOG_POSTS);
  const buildoutHtml = injectRouteSeoIntoHtml(baseHtml, buildoutSeo);
  assert.ok(buildoutHtml.includes('https://washbizhub.com/laundromat-buildout-calculator'));
  assert.ok(buildoutHtml.includes('"@type":"WebApplication"'));
  assert.ok(buildoutHtml.includes('"@type":"FAQPage"'));

  const templatesSeo = resolveServerRouteSeo('/templates', SEEDED_BLOG_POSTS);
  const templatesHtml = injectRouteSeoIntoHtml(baseHtml, templatesSeo);
  assert.ok(templatesHtml.includes('https://washbizhub.com/templates'));
  assert.ok(templatesHtml.includes('"@type":"CollectionPage"'));
  assert.ok(templatesHtml.includes('"@type":"FAQPage"'));

  const fundingSeo = resolveServerRouteSeo('/funding', SEEDED_BLOG_POSTS);
  const fundingHtml = injectRouteSeoIntoHtml(baseHtml, fundingSeo);
  assert.ok(fundingHtml.includes('https://washbizhub.com/funding'));
  assert.ok(fundingHtml.includes('"@type":"FinancialService"'));

  const contactSeo = resolveServerRouteSeo('/contact', SEEDED_BLOG_POSTS);
  const contactHtml = injectRouteSeoIntoHtml(baseHtml, contactSeo);
  assert.ok(contactHtml.includes('"@type":"ContactPage"'));

  const brokerSeo = resolveServerRouteSeo('/broker', SEEDED_BLOG_POSTS);
  const brokerHtml = injectRouteSeoIntoHtml(baseHtml, brokerSeo);
  assert.ok(brokerHtml.includes('<meta name="robots" content="noindex, nofollow" />'));

  const post = SEEDED_BLOG_POSTS[0];
  const postCanonicalPath = getArticleCanonicalPath(post.slug);
  const blogSeo = resolveServerRouteSeo(postCanonicalPath, SEEDED_BLOG_POSTS);
  const blogHtml = injectRouteSeoIntoHtml(baseHtml, blogSeo);
  assert.ok(blogHtml.includes(`https://washbizhub.com${postCanonicalPath}`));
  assert.ok(blogHtml.includes('<meta property="og:type" content="article" />'));
  assert.ok(blogHtml.includes('"@type":"Article"'));
  assert.ok(blogHtml.includes('"@type":"ImageObject"'));
  assert.ok(blogHtml.includes('"@type":"SpeakableSpecification"'));
  assert.ok(blogHtml.includes('https://washbizhub.com/assets/blog/laundromat-valuation-2026.jpg'));
  assert.ok(blogHtml.includes('<meta property="og:image:width" content="1376" />'));
  assert.ok(blogHtml.includes('<meta property="og:image:height" content="768" />'));

  // Every seeded blog post has a custom featured image, alt text, key takeaways, >=5 FAQs, and image sitemap entry
  const sitemapXml = buildSitemapXml(SEEDED_BLOG_POSTS);
  assert.ok(sitemapXml.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'));
  for (const seedPost of SEEDED_BLOG_POSTS) {
    assert.ok(seedPost.featuredImage && seedPost.featuredImage.startsWith('/assets/blog/'));
    assert.ok(seedPost.featuredImageAlt && seedPost.featuredImageAlt.length >= 25);
    assert.ok(Array.isArray(seedPost.keyTakeaways) && seedPost.keyTakeaways.length >= 4);
    assert.ok(seedPost.faqs.length >= 5);
    assert.ok(sitemapXml.includes(`https://washbizhub.com${seedPost.featuredImage}`));
  }

  // XSS / </script> neutralization check
  const xssHtml = injectRouteSeoIntoHtml(baseHtml, {
    ...calcSeo,
    title: 'Test "</script><script>alert(1)</script>',
    jsonLd: { '@type': 'Thing', name: '</script><script>alert(1)</script>' },
  });
  assert.ok(!xssHtml.includes('</script><script>alert(1)</script>'));
  assert.ok(xssHtml.includes('\\u003c/script\\u003e'));
});

test('Unit 9: unknown frontend URLs return HTTP 404 + noindex, valid SPA routes return HTTP 200, and unknown /api/* returns JSON 404', async () => {
  const { createApiNotFoundMiddleware, isValidSpaRoute } = await import('./seoService.ts');
  const expressMod = await import('express');
  const app = expressMod.default();

  // Sample registered API endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  // Catch-all unknown /api/* middleware
  app.use('/api', createApiNotFoundMiddleware());

  // Sitemap endpoint
  app.get('/sitemap.xml', (_req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.status(200).send(buildSitemapXml(SEEDED_BLOG_POSTS));
  });

  // SPA route handler mimicking server.ts
  const baseHtml = `<!doctype html><html><head><title>WashBizHub</title></head><body><div id="root"></div></body></html>`;
  app.use((req, res) => {
    const routeSeo = resolveServerRouteSeo(req.path, SEEDED_BLOG_POSTS);
    const html = injectRouteSeoIntoHtml(baseHtml, routeSeo);
    if (routeSeo.isNotFound) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    res.status(routeSeo.isNotFound ? 404 : 200).set({ 'Content-Type': 'text/html' }).send(html);
  });

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unknown frontend routes return HTTP 404 + noindex meta + X-Robots-Tag
    for (const deadPath of [
      '/nonexistent-page-xyz',
      '/old-city/dallas-tx-stub',
      '/blog/does-not-exist',
      '/error-codes/nonexistent-fault-999',
      '/markets/nonexistent-city-zz',
    ]) {
      assert.equal(isValidSpaRoute(deadPath, SEEDED_BLOG_POSTS), false);
      const resp = await fetch(`${baseUrl}${deadPath}`);
      assert.equal(resp.status, 404, `${deadPath} must return HTTP 404 (not Soft 404 200)`);
      assert.equal(resp.headers.get('x-robots-tag'), 'noindex, nofollow');
      const html = await resp.text();
      assert.ok(html.includes('<meta name="robots" content="noindex, nofollow" />'));
    }

    // 2. Valid SPA routes (including Master Redirect Map destinations) return HTTP 200 with zero 404 titles
    for (const livePath of [
      '/',
      '/laundromat-valuation-calculator',
      '/deal-analyzer',
      '/due-diligence',
      '/marketplace',
      '/templates',
      '/funding',
      '/buy-a-laundromat',
      '/sell-your-laundromat',
      '/pricing',
      '/blog',
      `/blog/${SEEDED_BLOG_POSTS[0].slug}`,
      '/error-codes',
      `/error-codes/${PUBLIC_ERROR_CODES[0].slug}`,
      '/markets',
      '/markets/houston-tx',
      '/machine-scanner',
      '/equipment/compare/speed-queen-vs-maytag-commercial',
    ]) {
      assert.equal(isValidSpaRoute(livePath, SEEDED_BLOG_POSTS), true);
      const resp = await fetch(`${baseUrl}${livePath}`);
      assert.equal(resp.status, 200, `${livePath} must return HTTP 200`);
      const html = await resp.text();
      assert.ok(!html.includes('Page Not Found (404)'), `${livePath} must not render 404 title`);
      assert.ok(!html.includes('Article Not Found'), `${livePath} must not render Article Not Found`);
    }

    // 3. Unknown /api/* returns HTTP 404 with JSON { error: "Not found" }
    const api404 = await fetch(`${baseUrl}/api/nonexistent-endpoint-xyz`);
    assert.equal(api404.status, 404);
    const apiBody = (await api404.json()) as { error: string };
    assert.deepEqual(apiBody, { error: 'Not found' });

    // 4. /sitemap.xml returns valid XML with core canonical URLs and zero /broker or dead URLs
    const smResp = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(smResp.status, 200);
    assert.ok(smResp.headers.get('content-type')?.includes('application/xml'));
    const smXml = await smResp.text();
    assert.ok(smXml.includes('<loc>https://washbizhub.com/</loc>'));
    assert.ok(smXml.includes('<loc>https://washbizhub.com/laundromat-valuation-calculator</loc>'));
    assert.ok(smXml.includes('<loc>https://washbizhub.com/marketplace</loc>'));
    assert.ok(smXml.includes('<loc>https://washbizhub.com/sell-your-laundromat</loc>'));
    assert.ok(smXml.includes('<loc>https://washbizhub.com/funding</loc>'));
    assert.ok(smXml.includes('<loc>https://washbizhub.com/pricing</loc>'));
    assert.ok(smXml.includes('<loc>https://washbizhub.com/blog</loc>'));
    assert.ok(!smXml.includes('/broker'), 'Sitemap must never include /broker');
    assert.ok(!smXml.includes('/nonexistent-page-xyz'), 'Sitemap must never include dead routes');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Exhaustive Bing & Google Site Scan compliance: every route emits non-empty meta description and single <h1> <=150 chars in real index.html', async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const { STATIC_SITEMAP_ROUTES, VALID_SPA_ROUTES } = await import('./seoService.ts');
  const { buildSsrBodyHtml } = await import('./ssrContentService.ts');
  const { STATE_DATA } = await import('../../src/data/state-laundromat-data.ts');

  const realIndexHtml = fsMod.readFileSync(pathMod.resolve(process.cwd(), 'index.html'), 'utf8');
  const allPaths = new Set<string>([
    ...STATIC_SITEMAP_ROUTES.map((r) => r.path),
    ...Array.from(VALID_SPA_ROUTES),
    ...SEEDED_BLOG_POSTS.map((p) => `/blog/${p.slug}`),
    ...SEEDED_BLOG_POSTS.map((p) => `/insights/${p.slug}`),
    ...PUBLIC_ERROR_CODES.map((c) => `/error-codes/${c.slug}`),
    ...METRO_MARKET_GUIDES.map((m) => `/markets/${m.slug}`),
    ...Object.values(STATE_DATA).map((s) => `/markets/${s.slug}`),
    '/bov/shared/bov_0123456789abcdef0123456789abcdef0123',
    '/nonexistent-test-404',
  ]);

  assert.ok(allPaths.size >= 170, `Expected >=170 total routes audited, got ${allPaths.size}`);

  for (const routePath of allPaths) {
    const seo = resolveServerRouteSeo(routePath, SEEDED_BLOG_POSTS);
    const ssr = buildSsrBodyHtml(routePath, SEEDED_BLOG_POSTS, seo.isNotFound);
    const html = injectRouteSeoIntoHtml(realIndexHtml, seo, ssr);

    // Exactly 1 non-empty <meta name="description">
    const descTags = html.match(/<meta\b[^>]*\bname="description"[^>]*>/gi) ?? [];
    assert.equal(descTags.length, 1, `Expected exactly 1 meta description tag on ${routePath}`);
    const descContentMatch = descTags[0].match(/\bcontent="([^"]*)"/i);
    assert.ok(descContentMatch && descContentMatch[1].trim().length >= 50, `Missing/short meta description on ${routePath}`);

    // Exactly 1 non-empty <h1> <= 150 chars
    const h1Matches = html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi) ?? [];
    assert.equal(h1Matches.length, 1, `Expected exactly 1 <h1> tag on ${routePath}, got ${h1Matches.length}`);
    const h1Text = h1Matches[0].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    assert.ok(h1Text.length >= 5 && h1Text.length <= 150, `Invalid <h1> length (${h1Text.length}) on ${routePath}: "${h1Text}"`);

    // Exactly 1 <title> and 1 <link rel="canonical">
    assert.equal((html.match(/<title>[\s\S]*?<\/title>/gi) ?? []).length, 1, `Expected 1 <title> on ${routePath}`);
    assert.equal((html.match(/<link\b[^>]*\brel="canonical"[^>]*>/gi) ?? []).length, 1, `Expected 1 canonical on ${routePath}`);
  }

  // Empty description input must still emit non-empty fallback <meta name="description">
  const fallbackHtml = injectRouteSeoIntoHtml(realIndexHtml, {
    ...resolveServerRouteSeo('/', SEEDED_BLOG_POSTS),
    description: '   ',
  });
  const fallbackDesc = fallbackHtml.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
  assert.ok(fallbackDesc && fallbackDesc[1].trim().length >= 50, 'Fallback meta description must never be empty');
});


