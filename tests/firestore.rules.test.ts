import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const RULES_TEXT = fs.readFileSync(RULES_PATH, 'utf8');

/**
 * Extracts the exact body of a `match /<pattern> { ... }` block by brace counting.
 */
function extractMatchBlock(rulesSource: string, matchHeader: string): string {
  const startIdx = rulesSource.indexOf(matchHeader);
  assert.ok(startIdx >= 0, `Expected match block "${matchHeader}" in firestore.rules`);
  const braceStart = rulesSource.indexOf('{', startIdx + matchHeader.length);
  assert.ok(braceStart >= 0, `Missing opening brace for "${matchHeader}"`);
  let depth = 0;
  for (let i = braceStart; i < rulesSource.length; i += 1) {
    const ch = rulesSource[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return rulesSource.slice(startIdx, i + 1);
      }
    }
  }
  assert.fail(`Unclosed match block for "${matchHeader}"`);
}

test('firestore.rules declares rules_version 2, balanced braces, and global default-deny', () => {
  assert.match(RULES_TEXT, /^rules_version\s*=\s*'2';/);
  assert.match(
    RULES_TEXT,
    /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/
  );

  let depth = 0;
  for (const ch of RULES_TEXT) {
    if (ch === '{') depth += 1;
    if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'Unexpected closing brace in firestore.rules');
  }
  assert.equal(depth, 0, 'Unbalanced braces in firestore.rules');
});

test('firestore.rules contains ZERO hardcoded admin emails and authorizes admins via custom claims or admins collection', () => {
  assert.doesNotMatch(RULES_TEXT, /isBootstrappedAdmin/);
  assert.doesNotMatch(RULES_TEXT, /nick@washbizhub\.com/i);
  assert.doesNotMatch(RULES_TEXT, /rzrbackreb444@gmail\.com/i);
  assert.doesNotMatch(RULES_TEXT, /thelaundromatfb@gmail\.com/i);
  assert.doesNotMatch(RULES_TEXT, /request\.auth\.token\.email\s*==/);

  const adminFnMatch = RULES_TEXT.match(/function\s+isAdmin\(\)\s*\{[\s\S]*?\n\s{4}\}/);
  assert.ok(adminFnMatch, 'Expected function isAdmin() definition');
  const adminFn = adminFnMatch[0];
  assert.match(adminFn, /isVerifiedUser\(\)/);
  assert.match(adminFn, /request\.auth\.token\.admin\s*==\s*true/);
  assert.match(adminFn, /exists\(\/databases\/\$\(database\)\/documents\/admins\/\$\(request\.auth\.uid\)\)/);
});

const ALL_EXPECTED_COLLECTIONS = [
  'match /seller_deals/{dealId}',
  'match /verified_buyers/{buyerId}',
  'match /locations/{locationId}',
  'match /equipment/{equipmentId}',
  'match /funnel_events/{eventId}',
  'match /public_metrics/{metricId}',
  'match /email_logs/{logId}',
  'match /email_sequences/{sequenceId}',
  'match /broker_dossiers/{dossierId}',
  'match /broker_settings/{settingId}',
  'match /admins/{adminUid}',
  'match /users/{userId}',
  'match /cleanbi_accounts/{accountId}',
  'match /drip_sequences/{sequenceId}',
  'match /email_unsubscribes/{unsubId}',
  'match /blog_posts/{postId}',
  'match /fundingInquiries/{inquiryId}',
  'match /creditTransactions/{sessionId}',
  'match /brokerLeads/{leadId}',
  'match /marketplace_listings/{listingId}',
  'match /vault/{vaultDocId}',
  'match /marketplace_ndas/{ndaId}',
  'match /buyer_mandates/{mandateId}',
  'match /rate_limit_buckets/{bucketId}',
  'match /cleanbi_ip_quotas/{quotaId}',
  'match /cleanbi_email_quotas/{quotaId}',
  'match /stripe_webhook_events/{eventId}',
  'match /site_visits/{visitId}',
  'match /checkout_carts/{cartId}',
  'match /activity_alerts/{alertId}',
  'match /cleanbi_address_cache/{cacheId}',
  'match /broker_inquiries/{inquiryId}',
  'match /buyer_demand_signals/{signalId}',
  'match /shared_bovs/{token}',
  'match /closed_comps/{compId}',
  'match /scout_leads/{leadId}',
] as const;

test('firestore.rules covers every expected collection with zero undocumented match blocks', () => {
  const foundHeaders = Array.from(
    RULES_TEXT.matchAll(/match\s+\/[a-zA-Z0-9_]+\/\{[a-zA-Z0-9_]+\}/g)
  )
    .map((m) => m[0])
    .filter((header) => header !== 'match /databases/{database}');

  for (const expected of ALL_EXPECTED_COLLECTIONS) {
    assert.ok(foundHeaders.includes(expected), `Missing rule block for ${expected}`);
  }
  assert.equal(
    foundHeaders.length,
    ALL_EXPECTED_COLLECTIONS.length,
    `Every collection in firestore.rules must be covered by tests. Found: ${foundHeaders.join(', ')}`
  );
});

test('every admin-only / PII collection denies unauthenticated get and restricts list to verified admins', () => {
  const adminReadCollections = [
    'match /seller_deals/{dealId}',
    'match /verified_buyers/{buyerId}',
    'match /locations/{locationId}',
    'match /equipment/{equipmentId}',
    'match /funnel_events/{eventId}',
    'match /email_logs/{logId}',
    'match /email_sequences/{sequenceId}',
    'match /broker_dossiers/{dossierId}',
    'match /cleanbi_accounts/{accountId}',
    'match /drip_sequences/{sequenceId}',
    'match /email_unsubscribes/{unsubId}',
    'match /fundingInquiries/{inquiryId}',
    'match /brokerLeads/{leadId}',
    'match /site_visits/{visitId}',
    'match /checkout_carts/{cartId}',
    'match /activity_alerts/{alertId}',
    'match /broker_inquiries/{inquiryId}',
  ];

  for (const header of adminReadCollections) {
    const block = extractMatchBlock(RULES_TEXT, header);
    assert.match(block, /allow get:.*isAdmin\(\)/, `${header} must require isAdmin() for get`);
    assert.match(block, /allow list:.*isAdmin\(\)/, `${header} must require isAdmin() for list`);
    assert.match(block, /allow delete:.*isAdmin\(\)/, `${header} must require isAdmin() for delete`);
  }
});

test('admin-only operational collections (locations, equipment, broker_dossiers, broker_settings, admins) restrict writes to admins', () => {
  const adminWriteOnly = [
    'match /locations/{locationId}',
    'match /equipment/{equipmentId}',
    'match /broker_dossiers/{dossierId}',
    'match /broker_settings/{settingId}',
    'match /admins/{adminUid}',
  ];

  for (const header of adminWriteOnly) {
    const block = extractMatchBlock(RULES_TEXT, header);
    assert.match(block, /allow create:[\s\S]*?isAdmin\(\)/, `${header} create must require isAdmin()`);
    assert.match(block, /allow get:[\s\S]*?(isAdmin\(\)|request\.auth\.uid)/, `${header} get must be auth-gated`);
  }

  const adminsBlock = extractMatchBlock(RULES_TEXT, 'match /admins/{adminUid}');
  assert.match(adminsBlock, /allow list:\s*if\s*false;/);
  assert.match(adminsBlock, /allow update:\s*if\s*false;/);
});

test('users collection prevents listing, role self-escalation, and credit minting', () => {
  const usersBlock = extractMatchBlock(RULES_TEXT, 'match /users/{userId}');
  assert.match(usersBlock, /allow list:\s*if\s*false;/);
  assert.match(usersBlock, /incoming\(\)\.role\s*==\s*'member'/);
  assert.match(usersBlock, /incoming\(\)\.cleanbiCredits\s*==\s*0/);
  assert.match(usersBlock, /incoming\(\)\.role\s*==\s*existing\(\)\.role/);
  assert.match(usersBlock, /incoming\(\)\.cleanbiCredits\s*==\s*existing\(\)\.cleanbiCredits\s*-\s*1/);
  assert.match(usersBlock, /allow delete:\s*if\s*isAdmin\(\)/);
});

test('public content collections (blog_posts, marketplace_listings) only expose published docs publicly and restrict writes to admins', () => {
  for (const header of ['match /blog_posts/{postId}', 'match /marketplace_listings/{listingId}']) {
    const block = extractMatchBlock(RULES_TEXT, header);
    assert.match(block, /existing\(\)\.status\s*==\s*'published'/);
    assert.match(block, /allow create:[\s\S]*?isAdmin\(\)/);
    assert.match(block, /allow update:[\s\S]*?isAdmin\(\)/);
    assert.match(block, /allow delete:[\s\S]*?isAdmin\(\)/);
  }
});

test('confidential marketplace vault requires either verified admin or executed NDA document for the signed-in user', () => {
  const vaultBlock = extractMatchBlock(RULES_TEXT, 'match /vault/{vaultDocId}');
  assert.match(vaultBlock, /vaultDocId\s*==\s*'confidential'/);
  assert.match(vaultBlock, /allow list:\s*if\s*false;/);
  assert.match(
    vaultBlock,
    /exists\(\/databases\/\$\(database\)\/documents\/marketplace_ndas\/\$\(listingId \+ '_' \+ request\.auth\.uid\)\)/
  );
  assert.match(vaultBlock, /allow create, update:[\s\S]*?isAdmin\(\)/);
});

test('owner-scoped audit & purchase collections (creditTransactions, marketplace_ndas) block updates and scope reads to owner or admin', () => {
  const ownerScoped: Array<{ header: string; ownerField: string }> = [
    { header: 'match /creditTransactions/{sessionId}', ownerField: 'uid' },
    { header: 'match /marketplace_ndas/{ndaId}', ownerField: 'signerUid' },
  ];

  for (const { header, ownerField } of ownerScoped) {
    const block = extractMatchBlock(RULES_TEXT, header);
    assert.match(
      block,
      new RegExp(`existing\\(\\)\\.${ownerField}\\s*==\\s*request\\.auth\\.uid`),
      `${header} must scope get to ${ownerField}`
    );
    assert.match(block, /allow list:\s*if\s*isAdmin\(\)/);
    assert.match(block, /allow update:\s*if\s*false;/);
    assert.match(block, /allow delete:[\s\S]*?isAdmin\(\)/);
  }
});

test('public_metrics strictly pins metricId to cleanbi_reports, forbids listing/deleting, and enforces +1 increments', () => {
  const metricsBlock = extractMatchBlock(RULES_TEXT, 'match /public_metrics/{metricId}');
  assert.match(metricsBlock, /metricId\s*==\s*'cleanbi_reports'/);
  assert.match(metricsBlock, /allow list:\s*if\s*false;/);
  assert.match(metricsBlock, /allow delete:\s*if\s*false;/);
  assert.match(metricsBlock, /incoming\(\)\.count\s*==\s*existing\(\)\.count\s*\+\s*1/);
});

test('persistent server security collections (rate limits, CLEANBI quotas, Stripe webhook ledger) forbid listing and enforce monotonic / append-only integrity', () => {
  const rateBlock = extractMatchBlock(RULES_TEXT, 'match /rate_limit_buckets/{bucketId}');
  assert.match(rateBlock, /allow list:\s*if\s*false;/);
  assert.match(rateBlock, /incoming\(\)\.count\s*==\s*1/);
  assert.match(rateBlock, /incoming\(\)\.count\s*==\s*existing\(\)\.count\s*\+\s*1/);

  const ipQuotaBlock = extractMatchBlock(RULES_TEXT, 'match /cleanbi_ip_quotas/{quotaId}');
  assert.match(ipQuotaBlock, /allow list:\s*if\s*false;/);
  assert.match(ipQuotaBlock, /incoming\(\)\.gradesUsed\s*>=\s*existing\(\)\.gradesUsed/);

  const emailQuotaBlock = extractMatchBlock(RULES_TEXT, 'match /cleanbi_email_quotas/{quotaId}');
  assert.match(emailQuotaBlock, /allow list:\s*if\s*false;/);
  assert.match(emailQuotaBlock, /incoming\(\)\.gradesUsed\s*>=\s*existing\(\)\.gradesUsed/);

  const webhookBlock = extractMatchBlock(RULES_TEXT, 'match /stripe_webhook_events/{eventId}');
  assert.match(webhookBlock, /allow list:\s*if\s*false;/);
  assert.match(webhookBlock, /allow delete:\s*if\s*false;/);
  // Shipped webhook rule (commit 259d209): updates are no longer blanket-denied —
  // they are restricted to enumerated monotonic status transitions so the webhook
  // can release/retry claims. Assert the invariant, not the old blanket deny:
  // creates are born 'processing' (or statusless), 'fulfilled' is terminal, and
  // the only permitted transitions are processing→fulfilled/failed,
  // failed→processing (retry), and a time-gated processing→processing claim
  // refresh (processedAtMs must advance by at least 300000ms).
  assert.match(webhookBlock, /!\('status' in incoming\(\)\) \|\| incoming\(\)\.status == 'processing'/);
  assert.match(webhookBlock, /incoming\(\)\.id\s*==\s*existing\(\)\.id/);
  assert.match(webhookBlock, /existing\(\)\.status\s*!=\s*'fulfilled'/);
  assert.match(webhookBlock, /existing\(\)\.status\s*==\s*'processing' && incoming\(\)\.status in \['fulfilled', 'failed'\]/);
  assert.match(webhookBlock, /existing\(\)\.status\s*==\s*'failed' && incoming\(\)\.status\s*==\s*'processing'/);
  assert.match(webhookBlock, /incoming\(\)\.processedAtMs\s*>=\s*existing\(\)\.processedAtMs \+ 300000/);
});

test('analytics, checkout_carts, and activity_alerts enforce append-only visits, terminal cart state locking, and admin-only read/acknowledge', () => {
  const visitBlock = extractMatchBlock(RULES_TEXT, 'match /site_visits/{visitId}');
  assert.match(visitBlock, /allow update:\s*if\s*false;/);
  assert.match(visitBlock, /isValidSiteVisit\(incoming\(\)\)/);

  const cartBlock = extractMatchBlock(RULES_TEXT, 'match /checkout_carts/{cartId}');
  assert.match(cartBlock, /isValidCheckoutCart\(incoming\(\)\)/);
  assert.match(cartBlock, /!\(existing\(\)\.status in \['completed', 'recovered'\]\)/);
  assert.match(cartBlock, /incoming\(\)\.amountCents\s*==\s*existing\(\)\.amountCents/);

  const alertBlock = extractMatchBlock(RULES_TEXT, 'match /activity_alerts/{alertId}');
  assert.match(alertBlock, /isValidActivityAlert\(incoming\(\)\)/);
  assert.match(alertBlock, /incoming\(\)\.read\s*==\s*false/);
  assert.match(alertBlock, /affectedKeys\(\)\.hasOnly\(\['read', 'updatedAt'\]\)/);
});

test('cleanbi_address_cache enforces deterministic SHA-256 hash IDs, forbids listing, requires live_google_maps native map, and restricts delete to admin', () => {
  const cacheBlock = extractMatchBlock(RULES_TEXT, 'match /cleanbi_address_cache/{cacheId}');
  assert.match(cacheBlock, /cacheId\.matches\('\^cc_\[a-f0-9\]\{40\}\$'\)/);
  assert.match(cacheBlock, /allow list:\s*if\s*false;/);
  assert.match(cacheBlock, /isValidCleanbiAddressCache\(incoming\(\)\)/);
  assert.match(cacheBlock, /incoming\(\)\.normalizedAddress\s*==\s*existing\(\)\.normalizedAddress/);
  assert.match(cacheBlock, /allow delete:[\s\S]*?isAdmin\(\)/);
  assert.match(RULES_TEXT, /data\.payload\.enrichmentMode\s*==\s*'live_google_maps'/);
});

test('buyer_mandates: owner or admin can read, only admins can list/delete, and updates are admin-only on whitelisted pipeline keys', () => {
  const block = extractMatchBlock(RULES_TEXT, 'match /buyer_mandates/{mandateId}');
  assert.match(block, /existing\(\)\.ownerUid\s*==\s*request\.auth\.uid/);
  assert.match(block, /allow list:\s*if\s*isAdmin\(\)/);
  assert.match(block, /allow delete:[\s\S]*?isAdmin\(\)/);
  const updateClause = block.slice(block.indexOf('allow update:'), block.indexOf('allow delete:'));
  assert.match(updateClause, /isAdmin\(\)/);
  assert.match(updateClause, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(updateClause, /incoming\(\)\.createdAt\s*==\s*existing\(\)\.createdAt/);
});

test('public demand signals, shared BOV links, closed comps and scout leads are locked to their intended audiences', () => {
  const signals = extractMatchBlock(RULES_TEXT, 'match /buyer_demand_signals/{signalId}');
  assert.match(signals, /allow update:\s*if\s*false;/);
  assert.match(signals, /allow delete:[\s\S]*?isAdmin\(\)/);

  const shared = extractMatchBlock(RULES_TEXT, 'match /shared_bovs/{token}');
  assert.match(shared, /bov_\[a-f0-9\]\{36\}/);
  assert.match(shared, /allow list:\s*if\s*false;/);
  assert.match(shared, /allow update:\s*if\s*false;/);
  assert.match(shared, /allow delete:\s*if\s*false;/);

  const comps = extractMatchBlock(RULES_TEXT, 'match /closed_comps/{compId}');
  assert.match(comps, /existing\(\)\.isPublic\s*==\s*true\s*\|\|\s*isAdmin\(\)/);
  assert.match(comps.slice(comps.indexOf('allow create:')), /isAdmin\(\)/);

  const scout = extractMatchBlock(RULES_TEXT, 'match /scout_leads/{leadId}');
  assert.match(scout, /allow get:[^;]*isAdmin\(\)/);
  assert.match(scout, /allow list:\s*if\s*isAdmin\(\)/);
});

test('locations schema and update allowlist support strictly validated optional leaseExpirationDate and bounded leaseNotes', () => {
  const locationFnMatch = RULES_TEXT.match(/function\s+isValidLocation\(data\)\s*\{[\s\S]*?\n\s{4}\}/);
  assert.ok(locationFnMatch, 'Expected function isValidLocation(data) definition');
  const locationFn = locationFnMatch[0];
  assert.match(locationFn, /'leaseExpirationDate'/);
  assert.match(locationFn, /data\.leaseExpirationDate\.matches\('\^\[0-9\]\{4\}-\[0-9\]\{2\}-\[0-9\]\{2\}\$'\)/);
  assert.match(locationFn, /'leaseNotes'/);
  assert.match(locationFn, /data\.leaseNotes is string &&\s+data\.leaseNotes\.size\(\) <= 1000/);

  const locationsBlock = extractMatchBlock(RULES_TEXT, 'match /locations/{locationId}');
  const updateClause = locationsBlock.slice(
    locationsBlock.indexOf('allow update:'),
    locationsBlock.indexOf('allow delete:')
  );
  assert.match(updateClause, /'leaseExpirationDate'/);
  assert.match(updateClause, /'leaseNotes'/);
});

test('fundingInquiries restricts CRM status updates to verified admins on whitelisted keys and email_logs validates optional inquiryId', () => {
  const emailLogFnMatch = RULES_TEXT.match(/function\s+isValidEmailLog\(data\)\s*\{[\s\S]*?\n\s{4}\}/);
  assert.ok(emailLogFnMatch, 'Expected function isValidEmailLog(data) definition');
  assert.match(emailLogFnMatch[0], /'inquiryId'/);
  assert.match(emailLogFnMatch[0], /isValidId\(data\.inquiryId\)/);

  const fundingFnMatch = RULES_TEXT.match(/function\s+isValidFundingInquiry\(data\)\s*\{[\s\S]*?\n\s{4}\}/);
  assert.ok(fundingFnMatch, 'Expected function isValidFundingInquiry(data) definition');
  assert.match(
    fundingFnMatch[0],
    /data\.status in \['new', 'contacted', 'submitted', 'funded', 'closed'\]/
  );

  const fundingBlock = extractMatchBlock(RULES_TEXT, 'match /fundingInquiries/{inquiryId}');
  const updateClause = fundingBlock.slice(
    fundingBlock.indexOf('allow update:'),
    fundingBlock.indexOf('allow delete:')
  );
  assert.match(updateClause, /isValidFundingInquiry\(incoming\(\)\)/);
  assert.match(updateClause, /incoming\(\)\.createdAt\s*==\s*existing\(\)\.createdAt/);
  assert.match(updateClause, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(updateClause, /affectedKeys\(\)\.hasOnly\(\['status', 'updatedAt'\]\)/);
  assert.match(updateClause, /isAdmin\(\)/);
});

test('isValidFunnelEvent allows funding_partner_click and validates optional partnerId, dealValue, and source', () => {
  const fnMatch = RULES_TEXT.match(/function isValidFunnelEvent\(data\)\s*\{[\s\S]*?\n    \}/);
  assert.ok(fnMatch, 'Expected function isValidFunnelEvent(data) definition');
  const fnBody = fnMatch[0];
  assert.match(fnBody, /'funding_partner_click'/);
  assert.match(fnBody, /'partnerId',\s*'dealValue',\s*'source'/);
  assert.match(fnBody, /data\.partnerId is string/);
  assert.match(fnBody, /data\.dealValue is number && data\.dealValue >= 0 && data\.dealValue <= 100000000/);
  assert.match(fnBody, /data\.source is string && data\.source\.size\(\) >= 1 && data\.source\.size\(\) <= 200/);
});





test('rate_limit_buckets cannot be reset before expiry and scope is immutable', () => {
  const block = extractMatchBlock(RULES_TEXT, 'match /rate_limit_buckets/{bucketId}');
  assert.match(block, /incoming\(\)\.scope == existing\(\)\.scope/);
  assert.match(block, /existing\(\)\.resetAtMs <= request\.time\.toMillis\(\)/);
  assert.match(block, /incoming\(\)\.resetAtMs == existing\(\)\.resetAtMs/);
  assert.match(block, /\^rl_\[a-f0-9\]\{40\}\$/);
  // The old unconditional reset must be gone.
  assert.doesNotMatch(block, /incoming\(\)\.count == 1 && incoming\(\)\.resetAtMs > existing\(\)\.resetAtMs/);
});

test('checkout_carts checkoutUrl is pinned to Stripe Checkout and webhook ledger ids are hashed', () => {
  assert.match(RULES_TEXT, /checkoutUrl\.matches\('\^https:\/\/checkout/);
  const webhookBlock = extractMatchBlock(RULES_TEXT, 'match /stripe_webhook_events/{eventId}');
  assert.match(webhookBlock, /\^swe_\[a-f0-9\]\{40\}\$/);
  assert.match(webhookBlock, /processedAtMs <= request\.time\.toMillis\(\) \+ 300000/);
});

test('broker_inquiries bovSnapshot numeric fields are bounded', () => {
  assert.match(RULES_TEXT, /data\.bovSnapshot\.asIsTarget <= 100000000/);
  assert.match(RULES_TEXT, /data\.bovSnapshot\.impliedMultiple <= 20/);
  assert.match(RULES_TEXT, /data\.bovSnapshot\.cleanbiScore <= 100/);
});
