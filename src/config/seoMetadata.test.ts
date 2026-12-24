import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APPROVED_ROUTE_OG_IMAGES,
  BLOG_FAQ_MIN_COUNT,
  BLOG_SLUG_MAX_WORDS,
  BLOG_SLUG_MIN_WORDS,
  CANONICAL_PATH_REGEX,
  countWords,
  DEFAULT_OG_IMAGE_URL,
  DIRECT_ANSWER_MAX_WORDS,
  DIRECT_ANSWER_MIN_WORDS,
  findSlugStopWords,
  getRouteSeoMetadataByPath,
  PUBLIC_INDEXABLE_SEO_ROUTES,
  sanitizeOptimalBlogSlug,
  SEO_DESCRIPTION_MAX_LENGTH,
  SEO_METADATA,
  SEO_TITLE_MAX_LENGTH,
  validateBlogSeoGuardrails,
} from './seoMetadata.ts';
import { SEEDED_BLOG_POSTS } from './blog-seed.ts';

test('every route in SEO_METADATA obeys strict title <= 60, description <= 160, and canonical slug rules', () => {
  for (const [key, meta] of Object.entries(SEO_METADATA)) {
    assert.ok(
      meta.title.length <= SEO_TITLE_MAX_LENGTH,
      `${key} title exceeds ${SEO_TITLE_MAX_LENGTH} chars (${meta.title.length}): "${meta.title}"`
    );
    assert.ok(
      meta.description.length <= SEO_DESCRIPTION_MAX_LENGTH,
      `${key} description exceeds ${SEO_DESCRIPTION_MAX_LENGTH} chars (${meta.description.length}): "${meta.description}"`
    );
    if (key === 'notFound') {
      // 404 payloads carry no canonical at all (SeoHead/server injector omit the tag).
      assert.equal(meta.canonicalPath, '', 'notFound must not declare a canonical path');
    } else {
      assert.match(
        meta.canonicalPath,
        CANONICAL_PATH_REGEX,
        `${key} canonicalPath is not lowercase hyphenated: "${meta.canonicalPath}"`
      );
    }
    assert.ok(
      meta.ogImage === DEFAULT_OG_IMAGE_URL ||
        Object.values(APPROVED_ROUTE_OG_IMAGES).includes(meta.ogImage),
      `${key} ogImage must be the default or an approved per-route OG image: ${meta.ogImage}`
    );

    if (meta.directAnswer) {
      const words = countWords(meta.directAnswer);
      assert.ok(
        words >= DIRECT_ANSWER_MIN_WORDS && words <= DIRECT_ANSWER_MAX_WORDS,
        `${key} directAnswer must be ${DIRECT_ANSWER_MIN_WORDS}-${DIRECT_ANSWER_MAX_WORDS} words (got ${words})`
      );
    }
  }

  assert.equal(SEO_METADATA.broker.noIndex, true);
  assert.equal(SEO_METADATA.unsubscribe.noIndex, true);
  // Set equality against the sitemap static routes is asserted in
  // tests/seo-every-page.test.ts; here we pin that the list holds only indexable
  // routes and includes the routes the sitemap gained after the original 22.
  assert.ok(PUBLIC_INDEXABLE_SEO_ROUTES.every((route) => !route.noIndex));
  for (const key of ['buy', 'insights', 'storeCommand', 'utilityBillScanner', 'machineScanner', 'equipmentCompare'] as const) {
    assert.ok(
      PUBLIC_INDEXABLE_SEO_ROUTES.includes(SEO_METADATA[key]),
      `PUBLIC_INDEXABLE_SEO_ROUTES must include ${key}`
    );
  }
  assert.equal(SEO_METADATA.doctrine.canonicalPath, '/doctrine');
  assert.equal(SEO_METADATA.equipment.canonicalPath, '/equipment');
  assert.equal(SEO_METADATA.about.canonicalPath, '/about');
  assert.equal(getRouteSeoMetadataByPath('/doctrine').canonicalPath, '/doctrine');
  assert.equal(getRouteSeoMetadataByPath('/equipment').canonicalPath, '/equipment');
  assert.equal(getRouteSeoMetadataByPath('/about').canonicalPath, '/about');
  assert.equal(getRouteSeoMetadataByPath('/store').canonicalPath, '/superstore');
  assert.equal(SEO_METADATA.dealAnalyzer.canonicalPath, '/deal-analyzer');
  assert.equal(SEO_METADATA.dueDiligence.canonicalPath, '/due-diligence');
  assert.equal(getRouteSeoMetadataByPath('/deal-analyzer').canonicalPath, '/deal-analyzer');
  assert.equal(getRouteSeoMetadataByPath('/due-diligence').canonicalPath, '/due-diligence');
  assert.equal(SEO_METADATA.errorCodes.canonicalPath, '/error-codes');
  assert.equal(SEO_METADATA.markets.canonicalPath, '/markets');
  assert.equal(getRouteSeoMetadataByPath('/error-codes').canonicalPath, '/error-codes');
  assert.equal(getRouteSeoMetadataByPath('/markets').canonicalPath, '/markets');
  assert.equal(SEO_METADATA.templates.canonicalPath, '/templates');
  assert.equal(SEO_METADATA.buildout.canonicalPath, '/laundromat-buildout-calculator');
  assert.equal(getRouteSeoMetadataByPath('/templates').canonicalPath, '/templates');
  assert.equal(getRouteSeoMetadataByPath('/workbooks').canonicalPath, '/templates');
  assert.equal(
    getRouteSeoMetadataByPath('/laundromat-buildout-calculator').canonicalPath,
    '/laundromat-buildout-calculator'
  );
  assert.equal(
    getRouteSeoMetadataByPath('/water-heater-sizing-calculator').canonicalPath,
    '/laundromat-buildout-calculator'
  );
  assert.equal(
    getRouteSeoMetadataByPath('/buildout-calculator').canonicalPath,
    '/laundromat-buildout-calculator'
  );
  assert.ok(SEO_METADATA.buildout.directAnswer);
  assert.ok(SEO_METADATA.funding.directAnswer);
  assert.ok(SEO_METADATA.templates.directAnswer);
  assert.ok(SEO_METADATA.errorCodes.directAnswer);
  assert.ok(SEO_METADATA.markets.directAnswer);
});

test('every seeded blog post meets SEO title <= 60, meta <= 160, 40-60 word directAnswer, and >= 4 FAQs', () => {
  for (const post of SEEDED_BLOG_POSTS) {
    assert.ok(post.seoTitle, `${post.id} missing seoTitle`);
    assert.ok(
      (post.seoTitle?.length ?? 0) <= SEO_TITLE_MAX_LENGTH,
      `${post.id} seoTitle exceeds 60 chars (${post.seoTitle?.length})`
    );
    assert.ok(
      post.metaDescription.length <= SEO_DESCRIPTION_MAX_LENGTH,
      `${post.id} metaDescription exceeds 160 chars (${post.metaDescription.length})`
    );
    assert.ok(post.directAnswer, `${post.id} missing directAnswer`);
    const daWords = countWords(post.directAnswer || '');
    assert.ok(
      daWords >= DIRECT_ANSWER_MIN_WORDS && daWords <= DIRECT_ANSWER_MAX_WORDS,
      `${post.id} directAnswer word count out of 40-60 range (got ${daWords})`
    );
    assert.ok(
      post.faqs.length >= BLOG_FAQ_MIN_COUNT,
      `${post.id} must have at least ${BLOG_FAQ_MIN_COUNT} FAQs`
    );
  }
});

test('sanitizeOptimalBlogSlug strips stop words and enforces 3-6 words', () => {
  const slug = sanitizeOptimalBlogSlug(
    'How to Value a Laundromat in Dallas with SBA 7a Financing for Buyers'
  );
  const words = slug.split('-');
  assert.ok(words.length >= BLOG_SLUG_MIN_WORDS && words.length <= BLOG_SLUG_MAX_WORDS);
  assert.equal(findSlugStopWords(slug).length, 0);
  assert.match(slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
});

test('validateBlogSeoGuardrails enforces all Zod publish constraints', () => {
  const validDirectAnswer =
    'Value a laundromat in 2026 using three independent ceilings: verified SDE or EBITDA multiples between 3.5x and 4.5x, SBA 7(a) 1.25x DSCR debt coverage math, and the Asset Floor rule combining depreciated commercial equipment with surviving plumbing, gas, and electrical buildout infrastructure before signing any LOI.';

  const validFaqs = [
    {
      question: 'What DSCR do SBA 7(a) lenders require for laundromats?',
      answer: 'SBA 7(a) lenders require at least a 1.25x Debt Service Coverage Ratio on tax-verified cash flow.',
    },
    {
      question: 'What is a safe laundromat rent-to-revenue ratio?',
      answer: 'Target 15% to 20% total occupancy cost including NNN and CAM, staying safely under the 25% ceiling.',
    },
    {
      question: 'How long must a commercial laundromat lease be for SBA?',
      answer: 'The remaining lease term plus transferable options must equal or exceed the 10-year SBA loan term.',
    },
    {
      question: 'How do buyers verify coin-operated laundromat gross revenue?',
      answer: 'Triangulate IRS Form 4506-C tax transcripts, 12 months of municipal water bills, and a 14-day coin count.',
    },
  ];

  const pass = validateBlogSeoGuardrails({
    seoTitle: 'Laundromat Valuation & SBA 1.25x DSCR Guide | WashBizHub',
    metaDescription:
      'Calculate SBA 7(a) 1.25x DSCR ceilings, verified SDE multiples, and 11-brand commercial laundry equipment depreciation before signing an LOI.',
    slug: 'laundromat-valuation-sba-dscr-guide',
    directAnswer: validDirectAnswer,
    faqs: validFaqs,
  });
  assert.equal(pass.valid, true, `Expected valid guardrails, got errors: ${pass.errors.join('; ')}`);

  const fail = validateBlogSeoGuardrails({
    seoTitle:
      'This SEO Title Is Deliberately Far Too Long For Google SERP Truncation Limits Exceeding 60 Characters',
    metaDescription:
      'This meta description is deliberately far too long and exceeds the strict one hundred sixty character limit enforced by WashBizHub technical SEO guardrails to protect SERP click-through rate.',
    slug: 'how-to-buy-a-laundromat-in-the-united-states-today',
    directAnswer: 'Too short direct answer.',
    faqs: validFaqs.slice(0, 2),
  });
  assert.equal(fail.valid, false);
  assert.ok(fail.errors.length >= 4);
  assert.ok(fail.slugStopWords.includes('how'));
});
