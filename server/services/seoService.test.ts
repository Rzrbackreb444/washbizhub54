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
import { buildSsrBodyHtml } from './ssrContentService.ts';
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
  buildBuyerIntakeJsonLd,
  buildCalculatorJsonLd,
  buildDoctrineJsonLd,
  buildDueDiligenceJsonLd,
  buildEquipmentComparisonJsonLd,
  buildEquipmentRetoolJsonLd,
  buildErrorCodeDetailJsonLd,
  buildErrorCodesHubJsonLd,
  buildFundingJsonLd,
  buildHomepageJsonLd,
  buildMarketsHubJsonLd,
  buildMetroMarketJsonLd,
  buildPricingJsonLd,
  buildStoreCommandJsonLd,
  buildSuperstoreJsonLd,
  buildTemplatesJsonLd,
  buildTrustPageJsonLd,
  buildUtilityBillScannerJsonLd,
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
  // /marketplace canonicalizes to /buy-a-laundromat, so only the canonical URL is listed
  assert.ok(xml.includes('<loc>https://washbizhub.com/buy-a-laundromat</loc>'));
  assert.ok(!xml.includes('<loc>https://washbizhub.com/marketplace</loc>'));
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
  assert.ok(llms.includes('https://washbizhub.com/buy-a-laundromat'));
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
  assert.equal(resolveLegacyRedirect('/buyers'), '/buy-a-laundromat');
  assert.equal(resolveLegacyRedirect('/listings'), '/buy-a-laundromat');
  assert.equal(resolveLegacyRedirect('/for-sale'), '/buy-a-laundromat');
  assert.equal(resolveLegacyRedirect('/sellers'), '/sell-your-laundromat');
  assert.equal(resolveLegacyRedirect('/terms'), '/tos');
  assert.equal(resolveLegacyRedirect('/laundromats-for-sale'), '/buy-a-laundromat');
  assert.equal(resolveLegacyRedirect('/laundromats-for-sale/texas/dallas'), '/buy-a-laundromat');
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
  assert.equal(resolveLegacyRedirect('/marketplace'), null);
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

    // Confirm /buyer-intake renders natively (HTTP 200) with zero third-party redirect
    for (const variant of ['/buyer-intake', '/buyer-intake/', '/buyer-intake?ref=facebook']) {
      const resp = await fetch(`${baseUrl}${variant}`, { redirect: 'manual' });
      assert.equal(resp.status, 200, `Expected HTTP 200 for ${variant}, got ${resp.status}`);
    }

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
      description?: string;
      sameAs?: string[];
    }>;
  };
  const homeTypes = home['@graph'].map((n) => n['@type']);
  assert.ok(homeTypes.includes('Organization'));
  const homeOrg = home['@graph'].find((n) => n['@type'] === 'Organization');
  assert.match(homeOrg?.description ?? '', /laundromat valuation and deal-analysis platform/);
  assert.ok((homeOrg?.sameAs?.length ?? 0) >= 3);
  assert.ok(homeOrg?.sameAs?.every((url) => url.startsWith('https://www.facebook.com/groups/')));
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
  assert.ok(calcHtml.includes('<meta property="og:image" content="https://washbizhub.com/og-calculator.png" />'));
  assert.ok(calcHtml.includes('<meta property="og:locale" content="en_US" />'));
  assert.ok(calcHtml.includes('<meta property="og:image:width" content="1200" />'));
  assert.ok(calcHtml.includes('<meta property="og:image:height" content="630" />'));
  assert.ok(calcHtml.includes('"@type":"WebApplication"'));
  assert.ok(calcHtml.includes('"@type":"HowTo"'));
  assert.equal((calcHtml.match(/<title>/g) ?? []).length, 1);

  // /marketplace still serves people, but canonicalizes to /buy-a-laundromat
  for (const buyerPath of ['/marketplace', '/buy-a-laundromat']) {
    const buyerSeo = resolveServerRouteSeo(buyerPath, SEEDED_BLOG_POSTS);
    assert.equal(buyerSeo.canonicalUrl, 'https://washbizhub.com/buy-a-laundromat');
    assert.equal(buyerSeo.isNotFound, false);
  }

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

  // /broker with no tab is the public Grand Stage Exits seller-advisory landing:
  // the server declares the same title/description as the client, canonical
  // /sell-your-laundromat, and stays indexable.
  const brokerSeo = resolveServerRouteSeo('/broker', SEEDED_BLOG_POSTS);
  const brokerHtml = injectRouteSeoIntoHtml(baseHtml, brokerSeo);
  assert.equal(brokerSeo.title, 'Grand Stage Exits · Commercial Laundry Advisory | Nick Kremers');
  assert.equal(brokerSeo.canonicalUrl, 'https://washbizhub.com/sell-your-laundromat');
  assert.ok(!/noindex/i.test(brokerSeo.robots), '/broker landing must be indexable');
  assert.ok(
    brokerHtml.includes('<link rel="canonical" href="https://washbizhub.com/sell-your-laundromat" />')
  );

  // /broker?tab=* and /broker/* are the private workspace: noindex Broker Desk metadata.
  for (const workspacePath of ['/broker?tab=crm', '/broker/crm', '/broker/deals/123']) {
    const wsSeo = resolveServerRouteSeo(workspacePath, SEEDED_BLOG_POSTS);
    assert.equal(wsSeo.title, 'Broker Desk | WashBizHub', workspacePath);
    assert.ok(/noindex/i.test(wsSeo.robots), `${workspacePath} must be noindex`);
    const wsHtml = injectRouteSeoIntoHtml(baseHtml, wsSeo);
    assert.ok(wsHtml.includes('<meta name="robots" content="noindex, nofollow" />'));
  }

  // 404 payloads carry no canonical: neither the payload nor the injected HTML
  // may point a canonical at the homepage or any other page.
  const notFoundSeo = resolveServerRouteSeo('/definitely-not-a-real-page', SEEDED_BLOG_POSTS);
  assert.equal(notFoundSeo.isNotFound, true);
  assert.equal(notFoundSeo.canonicalUrl, '');
  const notFoundHtml = injectRouteSeoIntoHtml(baseHtml, notFoundSeo);
  assert.ok(!notFoundHtml.includes('rel="canonical"'), '404 HTML must emit no canonical link');
  assert.ok(notFoundHtml.includes('<meta name="robots" content="noindex, nofollow" />'));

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
    assert.ok(smXml.includes('<loc>https://washbizhub.com/buy-a-laundromat</loc>'));
    assert.ok(!smXml.includes('<loc>https://washbizhub.com/marketplace</loc>'));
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

    // Exactly 1 <title>; exactly 1 <link rel="canonical"> on real pages, and
    // zero on 404 payloads (a 404 must not canonicalize to any other page).
    assert.equal((html.match(/<title>[\s\S]*?<\/title>/gi) ?? []).length, 1, `Expected 1 <title> on ${routePath}`);
    const expectedCanonicals = seo.isNotFound ? 0 : 1;
    assert.equal((html.match(/<link\b[^>]*\brel="canonical"[^>]*>/gi) ?? []).length, expectedCanonicals, `Expected ${expectedCanonicals} canonical on ${routePath}`);
  }

  // Empty description input must still emit non-empty fallback <meta name="description">
  const fallbackHtml = injectRouteSeoIntoHtml(realIndexHtml, {
    ...resolveServerRouteSeo('/', SEEDED_BLOG_POSTS),
    description: '   ',
  });
  const fallbackDesc = fallbackHtml.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
  assert.ok(fallbackDesc && fallbackDesc[1].trim().length >= 50, 'Fallback meta description must never be empty');
});

test('GSC Dec 2026 141-URL 404 recovery: every retired URL resolves in 1 hop to a live 200 route (or 410 Gone for spam)', async () => {
  const { isValidSpaRoute } = await import('./seoService.ts');
  const gscRedirectExpectations: ReadonlyArray<readonly [string, string]> = [
    ['/home/', '/'],
    ['/hub', '/'],
    ['/cleanbi-explorer', '/'],
    ['/cleanbi-map', '/'],
    ['/consultation', '/sell-your-laundromat'],
    ['/washbizhub-consulting', '/sell-your-laundromat'],
    ['/ask-larry', '/sell-your-laundromat'],
    ['/seller-valuation', '/sell-your-laundromat'],
    ['/sell-laundromat/kentucky', '/sell-your-laundromat'],
    ['/analyze-listing', '/deal-analyzer'],
    ['/legal-disclaimer', '/tos'],
    ['/acquisition-memo-landing', '/pricing'],
    ['/funding/small-business-loans', '/funding'],
    ['/sba-lender-pack', '/funding'],
    ['/equipment-marketplace', '/equipment'],
    ['/equipment-wizard', '/equipment'],
    ['/kremers-laundry-equipment', '/equipment'],
    ['/on-premise-laundry', '/equipment'],
    ['/equipment-help', '/error-codes'],
    ['/how-can-we-help', '/contact'],
    ['/share-your-story', '/contact'],
    ['/author-nick-kremers', '/about'],
    ['/transparency', '/about'],
    ['/for-owners', '/store-command'],
    ['/delivery-route-optimizer', '/store-command'],
    ['/tpd-calculator', '/laundromat-valuation-calculator'],
    ['/oplbi-calculator', '/laundromat-valuation-calculator'],
    ['/oplbi', '/laundromat-valuation-calculator'],
    ['/free-laundromat-valuation-calculator-2025-value-in-60s/', '/laundromat-valuation-calculator'],
    ['/laundromat-planner', '/laundromat-buildout-calculator'],
    ['/saved-listings', '/marketplace'],
    ['/deals', '/marketplace'],
    ['/listings', '/marketplace'],
    ['/listing/lake-chelan-wa-2025', '/marketplace'],
    ['/listing/fresh-coast-laundry-works-coos-bay', '/marketplace'],
    ['/listing/1d2e8dd7-8e4f-4216-b8bf-bb03df57fcdb', '/marketplace'],
    ['/listing/624c9622-79f9-4db3-af92-4e142a1c90e0', '/marketplace'],
    ['/listings/00f6f1b2-ba34-4736-af14-cd91802134bf', '/marketplace'],
    ['/listings/lake-chelan-laundromat-building-land-manson-wa', '/marketplace'],
    ['/listings/dfab51a0-f703-48dc-b124-950f6b35dc27', '/marketplace'],
    ['/atbdp_listing_types/businessinvestment/', '/marketplace'],
    ['/atbdp_listing_types/all-type/', '/marketplace'],
    ['/laundromats-for-sale/pittsburgh-pa', '/marketplace'],
    ['/laundromats-for-sale/las-vegas-nv', '/marketplace'],
    ['/laundromats-for-sale/ct', '/marketplace'],
    ['/laundromats-for-sale/bloomington-mn', '/marketplace'],
    ['/laundromats-for-sale/or', '/marketplace'],
    ['/laundromats-for-sale/broken-arrow-ok', '/marketplace'],
    ['/laundromats-for-sale/nevada', '/marketplace'],
    ['/laundromats-for-sale/wi', '/marketplace'],
    ['/laundromats-for-sale/ar', '/marketplace'],
    ['/laundromats-for-sale/vt', '/marketplace'],
    ['/laundromats-for-sale/dc', '/marketplace'],
    ['/laundromats-for-sale/new-york/new-york-city', '/marketplace'],
    ['/laundromat-statistics/colorado', '/markets/colorado'],
    ['/laundromat-statistics/vermont', '/markets/vermont'],
    ['/laundromat-statistics/tn', '/markets/tennessee'],
    ['/laundromat-statistics/michigan', '/markets/michigan'],
    ['/laundromat-statistics/louisiana', '/markets/louisiana'],
    ['/laundromats/nc/southern-pines', '/markets/north-carolina'],
    ['/laundromats/ar/russellville', '/markets/arkansas'],
    ['/laundromats/nc/huntersville', '/markets/north-carolina'],
    ['/laundromats/la/new-orleans', '/markets/louisiana'],
    ['/laundromats/ms/jackson-ms', '/markets/mississippi'],
    ['/laundromats/oh/fort-loramie', '/markets/ohio'],
    ['/laundromats/wv/charleston-wv', '/markets/west-virginia'],
    ['/laundromats/nc/grantsboro', '/markets/north-carolina'],
    ['/laundromats/il/danville', '/markets/illinois'],
    ['/laundromats/mo/8080-watson-road', '/markets/missouri'],
    ['/laundromats/tn/chattanooga', '/markets/tennessee'],
    ['/laundromats/il/lincoln', '/markets/illinois'],
    ['/laundromats/md/baltimore', '/markets/maryland'],
    ['/laundromats/oh/johnstown', '/markets/ohio'],
    ['/laundromats/oh/etna', '/markets/ohio'],
    ['/error-codes/speed-queen-declined', '/error-codes'],
    ['/error-codes/speed-queen-pos', '/error-codes'],
    ['/error-codes/electrolux-e2', '/error-codes'],
    ['/error-codes/brand/milnor', '/error-codes'],
    ['/error-codes/brand/sea-lion', '/error-codes'],
    ['/error-codes/brand/alliance', '/error-codes'],
    ['/error-codes/brand/smeg', '/error-codes'],
    ['/error-codes/brand/dexter', '/error-codes'],
    ['/error-codes/brand/fisher-paykel', '/error-codes'],
    ['/error-codes/brand/tolonuki', '/error-codes'],
    ['/forum/topic/preventive-maintenance-checklist-every-store-visit', '/store-command'],
    ['/courses/academy-level-3/lessons/08cc5e67-3e19-4b9d-864c-4c5f6404b5dd', '/doctrine'],
    [
      '/equipment/blog/complete-laundromat-retool-guide-2025-costs-timeline-roi',
      '/blog/laundromat-equipment-depreciation-dexter-vs-speed-queen-retool-math',
    ],
    ['/blog/state/nc', '/markets/north-carolina'],
    ['/blog/laundromat-business-plan-ai-generator-2026', '/templates'],
    [
      '/blog/laundromat-industry-trends-what-owners-must-know-2026',
      '/blog/how-much-does-a-laundromat-make-real-profit-margins-2026',
    ],
    ['/blog/dexter-laundry-equipment-florida-fl', '/equipment'],
    ['/blog/dexter-laundry-equipment-wisconsin-wi', '/equipment'],
    ['/blog/the-best-dexter-dryers-for-high-volume-texas-laundromats', '/equipment'],
    [
      '/blog/how-to-plan-and-build-a-new-laundromat-from-scratch',
      '/blog/cost-to-open-a-laundromat-2026-buildout-budget-breakdown',
    ],
    [
      '/blog/laundromat-startup-costs-complete-guide-2026',
      '/blog/cost-to-open-a-laundromat-2026-buildout-budget-breakdown',
    ],
    ['/blog/laundromat-design-layout-guide-2026', '/laundromat-buildout-calculator'],
    [
      '/blog/laundromat-valuation-multiplier-2026',
      '/blog/how-to-value-a-laundromat-2026-sde-dscr-asset-floor',
    ],
    ['/blog/how-to-value-a-laundromat', '/blog/how-to-value-a-laundromat-2026-sde-dscr-asset-floor'],
    ['/blog/laundromat-business-intelligence-complete-guide', '/'],
    [
      '/blog/laundromat-site-selection-complete-guide-2026',
      '/blog/identifying-a-grade-laundromat-locations-renter-density-competition',
    ],
    ['/blog/laundromat-operations-management-guide-2026', '/store-command'],
    [
      '/blog/laundromat-equipment-appraisal-fair-market-value',
      '/blog/laundromat-equipment-depreciation-dexter-vs-speed-queen-retool-math',
    ],
    ['/blog/how-to-start-laundromat-new-york-city-2026', '/markets/new-york-ny'],
    ['/blog/how-to-start-laundromat-chicago-illinois-2026', '/markets/chicago-il'],
    ['/blog/smart-vending-machine-laundromat-haha-ai-review', '/store'],
    ['/blog/coin-laundry-led-neon-sign-spellbrite-review', '/store'],
    ['/blog/atm-placement-laundromat-honolulu', '/store'],
    ['/blog/cleanbi-score-laundromat-raleigh-nc-2025', '/markets/north-carolina'],
    ['/blog/cleanbi-score-single-family-home-los-angeles-ca-2025', '/markets/los-angeles-ca'],
    [
      '/blog/laundromat-landlord-prospectus-lease-negotiation',
      '/blog/laundromat-lease-red-flags-clauses-that-kill-resale-value',
    ],
    ['/blog/working-capital-loans-restaurante-mexicano-san-antonio', '/funding'],
    ['/blog/laundromat-deal-simulator-underwriting-guide', '/deal-analyzer'],
    [
      '/blog/how-to-buy-a-laundromat-complete-guide',
      '/blog/how-to-buy-a-laundromat-sba-7a-seller-financing-guide',
    ],
    [
      '/blog/laundromat-loyalty-program-customer-retention-2026',
      '/blog/coin-vs-card-laundromat-payment-systems-roi-2026',
    ],
    [
      '/blog/laundromat-environmental-due-diligence-guide',
      '/blog/laundromat-due-diligence-checklist-30-day-schedule',
    ],
  ];

  for (const [legacyPath, expectedDest] of gscRedirectExpectations) {
    const resolved = resolveLegacyRedirect(legacyPath);
    assert.equal(resolved, expectedDest, `Expected ${legacyPath} -> ${expectedDest}, got ${resolved}`);
    assert.equal(
      resolveLegacyRedirect(expectedDest),
      null,
      `Redirect chain detected: destination ${expectedDest} (from ${legacyPath}) also redirects`
    );
    assert.equal(
      isValidSpaRoute(expectedDest, SEEDED_BLOG_POSTS),
      true,
      `Destination ${expectedDest} (from ${legacyPath}) is not a live HTTP 200 SPA route`
    );
  }

  // Test middleware HTTP behavior: query stripping, 410 Gone, and www host canonicalization
  const app = express();
  app.use(createLegacyRedirectMiddleware());
  app.use((_req, res) => res.status(200).send('OK'));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Legacy explorer & SBA lender pack strip noisy address/lat/lng/_v params
    const explorerResp = await fetch(
      `${baseUrl}/cleanbi-explorer?address=Atlanta+GA&_v=1783900804640`,
      { redirect: 'manual' }
    );
    assert.equal(explorerResp.status, 301);
    assert.equal(explorerResp.headers.get('location'), '/');

    const mapResp = await fetch(
      `${baseUrl}/cleanbi-map?lat=35.08&lng=-80.69&zoom=14&_v=1783641604710`,
      { redirect: 'manual' }
    );
    assert.equal(mapResp.status, 301);
    assert.equal(mapResp.headers.get('location'), '/');

    const packResp = await fetch(
      `${baseUrl}/sba-lender-pack?address=Birmingham,+AL,+USA&_v=1783641604640`,
      { redirect: 'manual' }
    );
    assert.equal(packResp.status, 301);
    assert.equal(packResp.headers.get('location'), '/funding');

    // Spam & malformed legacy paths return HTTP 410 Gone + noindex
    for (const gonePath of [
      '/rtcl_listing/kids-dress/',
      '/*',
      '/error-codes/null',
      '/single-tag/beauty/',
      '/equipment/car-sell/ferrari-pininfarina-sergio/',
      '/.IGV0hOcNusVJOgqoD1HuWTk0PssdueKB',
    ]) {
      const goneResp = await fetch(`${baseUrl}${gonePath}`, { redirect: 'manual' });
      assert.equal(goneResp.status, 410, `Expected HTTP 410 Gone for ${gonePath}`);
      assert.equal(goneResp.headers.get('x-robots-tag'), 'noindex, nofollow');
    }

    // Legacy /acquisition-memo-landing strips noisy city/state/grade/score query params
    const memoResp = await fetch(
      `${baseUrl}/acquisition-memo-landing?city=Jackson+MS&state=MS&grade=B&score=78`,
      { redirect: 'manual' }
    );
    assert.equal(memoResp.status, 301);
    assert.equal(memoResp.headers.get('location'), '/pricing');

    // www.washbizhub.com canonicalizes to https://washbizhub.com in 1 hop
    const wwwResult = await new Promise<{ status?: number; location?: string }>((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: addr.port,
          path: '/home/',
          method: 'GET',
          headers: { Host: 'www.washbizhub.com' },
        },
        (res) => {
          res.resume();
          resolve({ status: res.statusCode, location: res.headers.location });
        }
      );
      req.on('error', reject);
      req.end();
    });
    assert.equal(wwwResult.status, 301);
    assert.equal(wwwResult.location, 'https://washbizhub.com/');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test('GSC Blocked by robots.txt, Soft 404, Crawled-not-indexed & Discovered-not-indexed coverage', async () => {
  const { isValidSpaRoute } = await import('./seoService.ts');
  const { buildSsrBodyHtml } = await import('./ssrContentService.ts');

  // 1. robots.txt anchors /broker$ so /broker and /broker/* remain blocked while /broker-intelligence is crawlable
  const robots = buildRobotsTxt();
  assert.ok(robots.includes('Disallow: /broker$\n'), 'robots.txt must anchor /broker with $');
  assert.ok(robots.includes('Disallow: /broker/\n'), 'robots.txt must disallow /broker/');
  assert.ok(!robots.includes('Disallow: /broker\n'), 'robots.txt must NOT have unanchored Disallow: /broker');

  // 2. Blocked / Soft 404 / Crawled-not-indexed legacy URLs all resolve in 1 hop to live HTTP 200 destinations
  const extraLegacyRedirects: ReadonlyArray<readonly [string, string]> = [
    ['/broker-intelligence', '/pricing'],
    ['/equipment/lg-commercial', '/equipment'],
    ['/equipment/huebsch', '/equipment'],
    ['/equipment/compare/continental-girbau-vs-dexter', '/equipment/compare/speed-queen-vs-maytag-commercial'],
    ['/service-guy-ai/guides/no-agitation-washer', '/error-codes'],
    ['/error-codes/speed-queen-flowchart', '/error-codes'],
    ['/error-codes/domus-e02', '/error-codes'],
    ['/error-codes/miele-f066', '/error-codes'],
    ['/blog/pfrg-startup-funding-personal-credit-indiana-in', '/funding'],
    ['/blog/sba-loan-laundromat-guide-2026', '/funding'],
    ['/laundromat-valuation', '/laundromat-valuation-calculator'],
    ['/about-us', '/about'],
    ['/laundromats-for-sale/albuquerque-nm', '/markets/albuquerque-nm'],
    ['/laundromats-for-sale/oklahoma-city-ok', '/markets/oklahoma-city-ok'],
    [
      '/blog/where-to-open-a-laundromat-site-selection-guide',
      '/blog/identifying-a-grade-laundromat-locations-renter-density-competition',
    ],
    ['/blog/laundromat-business-tools-complete-guide', '/deal-analyzer'],
    ['/laundromat-attendant-salary', '/blog/how-much-does-a-laundromat-make-real-profit-margins-2026'],
    ['/blog/how-much-do-laundromat-owners-make-2026', '/blog/how-much-does-a-laundromat-make-real-profit-margins-2026'],
    ['/blog/best-time-to-sell-your-laundromat-2026-exit-strategy', '/insights/what-is-my-laundromat-worth-2026'],
    ['/resources/equipment-replacement', '/equipment'],
    ['/laundromat-acquisition-system', '/deal-analyzer'],
  ];

  // Live error codes must NOT redirect
  assert.equal(resolveLegacyRedirect('/error-codes/domus-al01'), null);
  assert.equal(isValidSpaRoute('/error-codes/domus-al01', SEEDED_BLOG_POSTS), true);

  for (const [legacyPath, expectedDest] of extraLegacyRedirects) {
    const resolved = resolveLegacyRedirect(legacyPath);
    assert.equal(resolved, expectedDest, `Expected ${legacyPath} -> ${expectedDest}, got ${resolved}`);
    assert.equal(resolveLegacyRedirect(expectedDest), null, `Redirect chain on ${expectedDest}`);
    assert.equal(isValidSpaRoute(expectedDest, SEEDED_BLOG_POSTS), true);
  }

  // 3. Homepage SSR links directly to core money pages, all published guides, and top U.S. metro pages
  const homeHtml = buildSsrBodyHtml('/', SEEDED_BLOG_POSTS, false);
  for (const requiredLink of [
    'href="/buy"',
    'href="/sell-your-laundromat"',
    'href="/funding"',
    'href="/marketplace"',
    'href="/templates"',
    'href="/store-command"',
    'href="/utility-bill-scanner"',
    'href="/superstore"',
    'href="/markets/los-angeles-ca"',
    'href="/markets/new-york-ny"',
    'href="/markets/dallas-fort-worth-tx"',
    'href="/markets/houston-tx"',
    'href="/markets/albuquerque-nm"',
    'href="/markets/oklahoma-city-ok"',
    'href="/blog/4-sba-7a-deal-killers-laundromat-buyers-must-check-before-loi"',
    'href="/blog/how-to-value-a-laundromat-2026-sde-dscr-asset-floor"',
  ]) {
    assert.ok(homeHtml.includes(requiredLink), `Homepage SSR must include ${requiredLink}`);
  }

  // 4. Legacy ?_v= cache-buster param redirects cleanly to canonical path
  const app = express();
  app.use(createLegacyRedirectMiddleware());
  app.use((_req, res) => res.status(200).send('OK'));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const resp = await fetch(`http://127.0.0.1:${addr.port}/?_v=1789531204640`, { redirect: 'manual' });
    assert.equal(resp.status, 301);
    assert.equal(resp.headers.get('location'), '/');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test('Upgraded Schema.org JSON-LD, Breadcrumbs, Product/FAQ rich snippets & 3 new authority guides pass all SEO checks', () => {
  type GraphNode = Record<string, unknown> & { '@type'?: string };
  const getGraph = (ld: Record<string, unknown>): GraphNode[] =>
    (JSON.parse(JSON.stringify(ld)) as { '@graph': GraphNode[] })['@graph'];

  // 1. Homepage WebSite has SearchAction
  const homeGraph = getGraph(buildHomepageJsonLd());
  const website = homeGraph.find((n) => n['@type'] === 'WebSite');
  assert.ok(website?.potentialAction, 'Homepage WebSite must include SearchAction');

  // 2. Pricing & Templates Product offers include MerchantReturnPolicy, OfferShippingDetails, priceValidUntil + FAQPage
  const pricingGraph = getGraph(buildPricingJsonLd());
  assert.ok(pricingGraph.some((n) => n['@type'] === 'FAQPage'), 'Pricing must emit FAQPage');
  const pricingProduct = pricingGraph.find((n) => n['@type'] === 'Product') as {
    offers?: Array<Record<string, unknown>>;
  };
  assert.equal(pricingProduct?.offers?.length, 6);
  for (const offer of pricingProduct?.offers ?? []) {
    assert.ok(offer.hasMerchantReturnPolicy, 'Pricing Offer must include hasMerchantReturnPolicy');
    assert.ok(offer.shippingDetails, 'Pricing Offer must include shippingDetails');
    assert.equal(offer.priceValidUntil, '2026-12-31');
  }

  const templatesGraph = getGraph(buildTemplatesJsonLd());
  const templatesCollection = templatesGraph.find((n) => n['@type'] === 'CollectionPage') as {
    mainEntity?: { offers?: Array<Record<string, unknown>> };
  };
  assert.ok((templatesCollection?.mainEntity?.offers?.length ?? 0) >= 15);
  for (const offer of templatesCollection?.mainEntity?.offers ?? []) {
    assert.ok(offer.hasMerchantReturnPolicy, 'Templates Offer must include hasMerchantReturnPolicy');
    assert.ok(offer.shippingDetails, 'Templates Offer must include shippingDetails');
  }

  // 3. Brokerage buyer JSON-LD uses canonical /marketplace URL + FAQPage
  const buyerGraph = getGraph(buildBrokeragePageJsonLd('buyers'));
  const buyerService = buyerGraph.find((n) => n['@type'] === 'Service');
  assert.equal(buyerService?.url, 'https://washbizhub.com/marketplace');
  assert.ok(buyerGraph.some((n) => n['@type'] === 'FAQPage'));
  const buyerBreadcrumb = buyerGraph.find((n) => n['@type'] === 'BreadcrumbList') as {
    itemListElement?: Array<{ item?: string }>;
  };
  assert.equal(buyerBreadcrumb?.itemListElement?.[1]?.item, 'https://washbizhub.com/marketplace');

  // 4. Markets Hub emits all 27 metros + 50 states (77 items) + Dataset
  const marketsHubGraph = getGraph(buildMarketsHubJsonLd());
  const marketsCollection = marketsHubGraph.find((n) => n['@type'] === 'CollectionPage') as {
    mainEntity?: { numberOfItems?: number };
  };
  assert.equal(marketsCollection?.mainEntity?.numberOfItems, 77);
  assert.ok(marketsHubGraph.some((n) => n['@type'] === 'Dataset'));

  // 5. Metro Market emits 4-level BreadcrumbList (Home -> U.S. Markets -> State -> City, ST)
  const abqMetro = METRO_MARKET_GUIDES.find((m) => m.slug === 'albuquerque-nm');
  assert.ok(abqMetro);
  const abqGraph = getGraph(buildMetroMarketJsonLd(abqMetro));
  const abqBc = abqGraph.find((n) => n['@type'] === 'BreadcrumbList') as {
    itemListElement?: Array<{ position: number; name: string; item: string }>;
  };
  assert.equal(abqBc?.itemListElement?.length, 4);
  assert.equal(abqBc?.itemListElement?.[2]?.name, 'New Mexico');
  assert.equal(abqBc?.itemListElement?.[2]?.item, 'https://washbizhub.com/markets/new-mexico');
  assert.equal(abqBc?.itemListElement?.[3]?.name, 'Albuquerque, NM');

  // 6. State Market emits Organization + Dataset + BreadcrumbList + FAQPage
  const nmSeo = resolveServerRouteSeo('/markets/new-mexico', SEEDED_BLOG_POSTS);
  assert.ok(nmSeo.jsonLd);
  const nmGraph = getGraph(nmSeo.jsonLd);
  assert.ok(nmGraph.some((n) => n['@type'] === 'Organization'));
  assert.ok(nmGraph.some((n) => n['@type'] === 'Dataset'));
  assert.ok(nmGraph.some((n) => n['@type'] === 'BreadcrumbList'));
  assert.ok(nmGraph.some((n) => n['@type'] === 'FAQPage'));

  // 7. Equipment comparison breadcrumb points to /equipment (not /funding)
  const eqCmpGraph = getGraph(buildEquipmentComparisonJsonLd());
  const eqCmpBc = eqCmpGraph.find((n) => n['@type'] === 'BreadcrumbList') as {
    itemListElement?: Array<{ item: string }>;
  };
  assert.equal(eqCmpBc?.itemListElement?.[1]?.item, 'https://washbizhub.com/equipment');

  // 8. Doctrine Book emits absolute image URL, co-author, Offer, and FAQPage
  const doctrineGraph = getGraph(buildDoctrineJsonLd('Book description'));
  const book = doctrineGraph.find((n) => n['@type'] === 'Book') as {
    image?: string;
    author?: unknown[];
    offers?: Record<string, unknown>;
  };
  assert.ok(typeof book?.image === 'string' && book.image.startsWith('https://washbizhub.com/'));
  assert.equal(book?.author?.length, 2);
  assert.ok(book?.offers?.hasMerchantReturnPolicy);
  assert.ok(doctrineGraph.some((n) => n['@type'] === 'FAQPage'));

  // 9. Error Codes Hub, Equipment, Superstore, Store Command, Utility Bill Scanner & Buy all emit FAQPage
  for (const [label, ld] of [
    ['error-codes', buildErrorCodesHubJsonLd()],
    ['equipment', buildEquipmentRetoolJsonLd('Commercial laundry equipment')],
    ['superstore', buildSuperstoreJsonLd('Laundromat parts & supplies')],
    ['store-command', buildStoreCommandJsonLd('Operations dashboard')],
    ['utility-bill-scanner', buildUtilityBillScannerJsonLd('Utility bill checker')],
    ['buy', buildBuyerIntakeJsonLd('Buy a laundromat')],
  ] as const) {
    assert.ok(
      getGraph(ld).some((n) => n['@type'] === 'FAQPage'),
      `${label} JSON-LD must include FAQPage`
    );
  }

  // 10. All 3 new high-volume authority blog guides are live in seed, sitemap, RSS, and homepage SSR
  const newSlugs = [
    'sba-7a-laundromat-loan-requirements-equipment-financing',
    'laundromat-cap-rate-sde-valuation-multiples-guide',
    'laundromat-operating-costs-insurance-attendant-payroll',
  ];
  const sitemapXml = buildSitemapXml(SEEDED_BLOG_POSTS);
  const rssXml = buildRssXml(SEEDED_BLOG_POSTS);
  const homeHtml = buildSsrBodyHtml('/', SEEDED_BLOG_POSTS, false);
  for (const slug of newSlugs) {
    assert.ok(
      SEEDED_BLOG_POSTS.some((p) => p.slug === slug && p.status === 'published'),
      `Missing published seeded post: ${slug}`
    );
    assert.ok(sitemapXml.includes(`/blog/${slug}</loc>`), `Sitemap missing /blog/${slug}`);
    assert.ok(rssXml.includes(`/blog/${slug}`), `RSS missing /blog/${slug}`);
    assert.ok(homeHtml.includes(`href="/blog/${slug}"`), `Homepage SSR missing /blog/${slug}`);
  }
});

