import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractBlogSlug,
  getCanonicalComplianceRedirect,
  isUnauthenticatedPublicRoute,
  resolvePublicRoute,
} from './public-routes';

test('resolves all compliance and trust routes publicly without auth wall', () => {
  assert.equal(resolvePublicRoute('/privacy'), 'privacy');
  assert.equal(resolvePublicRoute('/privacy/'), 'privacy');
  assert.equal(resolvePublicRoute('/tos'), 'tos');
  assert.equal(resolvePublicRoute('/terms'), 'tos');
  assert.equal(resolvePublicRoute('/TERMS/'), 'tos');
  assert.equal(resolvePublicRoute('/refund-policy'), 'refund-policy');
  assert.equal(resolvePublicRoute('/contact'), 'contact');

  for (const route of ['privacy', 'tos', 'refund-policy', 'contact'] as const) {
    assert.equal(isUnauthenticatedPublicRoute(route), true);
  }
});

test('maps legacy aliases canonically while leaving canonical paths untouched', () => {
  assert.equal(getCanonicalComplianceRedirect('/terms'), '/tos');
  assert.equal(getCanonicalComplianceRedirect('/terms/'), '/tos');
  assert.equal(getCanonicalComplianceRedirect('/calculators'), '/laundromat-valuation-calculator');
  assert.equal(getCanonicalComplianceRedirect('/simulator'), '/laundromat-valuation-calculator');
  assert.equal(getCanonicalComplianceRedirect('/buyers'), '/marketplace');
  assert.equal(getCanonicalComplianceRedirect('/buy-a-laundromat'), '/marketplace');
  assert.equal(getCanonicalComplianceRedirect('/store'), '/superstore');
  assert.equal(getCanonicalComplianceRedirect('/sell'), '/sell-your-laundromat');
  assert.equal(getCanonicalComplianceRedirect('/sellers'), '/sell-your-laundromat');
  assert.equal(getCanonicalComplianceRedirect('/tos'), null);
  assert.equal(getCanonicalComplianceRedirect('/privacy'), null);
  assert.equal(getCanonicalComplianceRedirect('/laundromat-valuation-calculator'), null);
  assert.equal(getCanonicalComplianceRedirect('/sell-your-laundromat'), null);
  assert.equal(getCanonicalComplianceRedirect('/marketplace'), null);
  assert.equal(getCanonicalComplianceRedirect('/superstore'), null);
});

test('resolves /blog/:slug and /insights/:slug publicly and extracts normalized slugs', () => {
  assert.equal(resolvePublicRoute('/blog'), 'blog');
  assert.equal(resolvePublicRoute('/blog/'), 'blog');
  assert.equal(resolvePublicRoute('/insights'), 'blog');
  assert.equal(resolvePublicRoute('/insights/'), 'blog');
  assert.equal(getCanonicalComplianceRedirect('/insights'), null);
  assert.equal(
    resolvePublicRoute('/blog/how-to-value-a-laundromat-2026-sde-dscr-asset-floor'),
    'blog-post'
  );
  assert.equal(
    resolvePublicRoute('/insights/what-is-my-laundromat-worth-2026'),
    'blog-post'
  );
  assert.equal(
    resolvePublicRoute('/insights/how-to-sell-a-laundromat-confidentially'),
    'blog-post'
  );
  assert.equal(
    resolvePublicRoute('/insights/10-year-sba-lease-rule-laundromat-exit'),
    'blog-post'
  );
  assert.equal(
    resolvePublicRoute('/insights/laundromat-exit-strategy-playbook'),
    'blog-post'
  );
  assert.equal(
    resolvePublicRoute('/blog/how-to-value-a-laundromat-2026-sde-dscr-asset-floor/'),
    'blog-post'
  );
  assert.equal(isUnauthenticatedPublicRoute('blog-post'), true);
  assert.equal(
    extractBlogSlug('/blog/how-to-value-a-laundromat-2026-sde-dscr-asset-floor?ref=test#faq'),
    'how-to-value-a-laundromat-2026-sde-dscr-asset-floor'
  );
  assert.equal(
    extractBlogSlug('/insights/what-is-my-laundromat-worth-2026?ref=gse#faq'),
    'what-is-my-laundromat-worth-2026'
  );
  assert.equal(extractBlogSlug('/blog'), null);
  assert.equal(extractBlogSlug('/insights'), null);
  assert.equal(extractBlogSlug('/blog/nested/invalid'), null);
  assert.equal(extractBlogSlug('/insights/nested/invalid'), null);
});

test('preserves all existing platform, canonical slug, and broker routes', () => {
  assert.equal(resolvePublicRoute('/'), 'home');
  assert.equal(resolvePublicRoute('/buyers'), 'buyers');
  assert.equal(resolvePublicRoute('/buy-a-laundromat'), 'buyers');
  assert.equal(resolvePublicRoute('/sellers'), 'sellers');
  assert.equal(resolvePublicRoute('/sell-your-laundromat'), 'sellers');
  assert.equal(resolvePublicRoute('/calculators'), 'simulator');
  assert.equal(resolvePublicRoute('/laundromat-valuation-calculator'), 'simulator');
  assert.equal(resolvePublicRoute('/deal-analyzer'), 'simulator');
  assert.equal(resolvePublicRoute('/deal-analyzer/'), 'simulator');
  assert.equal(getCanonicalComplianceRedirect('/deal-analyzer'), null);
  assert.equal(resolvePublicRoute('/due-diligence'), 'due-diligence');
  assert.equal(resolvePublicRoute('/due-diligence/'), 'due-diligence');
  assert.equal(isUnauthenticatedPublicRoute('due-diligence'), true);
  assert.equal(getCanonicalComplianceRedirect('/due-diligence'), null);
  assert.equal(resolvePublicRoute('/marketplace'), 'buyers');
  assert.equal(resolvePublicRoute('/simulator'), 'simulator');
  assert.equal(resolvePublicRoute('/pricing'), 'pricing');
  assert.equal(resolvePublicRoute('/funding'), 'funding');
  assert.equal(resolvePublicRoute('/funding/'), 'funding');
  assert.equal(isUnauthenticatedPublicRoute('funding'), true);
  assert.equal(resolvePublicRoute('/blog'), 'blog');
  assert.equal(resolvePublicRoute('/machine-scanner'), 'machine-scanner');
  assert.equal(resolvePublicRoute('/machinescanner'), 'machine-scanner');
  assert.equal(
    resolvePublicRoute('/equipment/compare/speed-queen-vs-maytag-commercial'),
    'equipment-compare'
  );
  assert.equal(isUnauthenticatedPublicRoute('machine-scanner'), true);
  assert.equal(isUnauthenticatedPublicRoute('equipment-compare'), true);
  assert.equal(getCanonicalComplianceRedirect('/machinescanner'), '/machine-scanner');
  assert.equal(getCanonicalComplianceRedirect('/machine-scanner'), null);
  assert.equal(
    getCanonicalComplianceRedirect('/blog/laundromat-pricing-strategy-guide-2026'),
    '/pricing'
  );
  assert.equal(
    getCanonicalComplianceRedirect('/blog/15000-sq-ft-laundromat-startup-guide'),
    '/templates'
  );
  assert.equal(
    getCanonicalComplianceRedirect(
      '/blog/maytag-commercial-vs-competitors-the-best-washer-in-texas'
    ),
    '/equipment/compare/speed-queen-vs-maytag-commercial'
  );
  assert.equal(getCanonicalComplianceRedirect('/bluewhaleusa'), null);
  assert.equal(resolvePublicRoute('/bluewhaleusa'), 'not-found');
  assert.equal(
    getCanonicalComplianceRedirect('/equipment/compare/speed-queen-vs-maytag-commercial'),
    null
  );
  assert.equal(resolvePublicRoute('/unsubscribe'), 'unsubscribe');
  assert.equal(resolvePublicRoute('/broker'), 'broker');
  assert.equal(isUnauthenticatedPublicRoute('broker'), false);
});

