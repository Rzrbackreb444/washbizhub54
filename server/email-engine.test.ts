import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUnsubscribeUrl,
  buyerIntakeEmailSchema,
  createSignedUnsubscribeToken,
  createUnsubscribeToken,
  DEFAULT_RESEND_FROM_EMAIL,
  dispatchViaResend,
  escapeHtml,
  freeGradeDripRequestSchema,
  getAllSampleTemplates,
  paymentFailedDunningSchema,
  PRIVACY_POLICY_URL,
  purchaseReceiptRequestSchema,
  renderBuyerIntakeAdminAlert,
  resolveVerifiedFromEmail,
  renderBuyerIntakeAutoResponder,
  renderFreeGradeDay0Email,
  renderFreeGradeDay2Email,
  renderFreeGradeDay4Email,
  renderFreeGradeDay7Email,
  renderPaymentFailedDunningEmail,
  renderPurchaseReceiptEmail,
  renderSellerIntakeAdminAlert,
  renderSellerIntakeAutoResponder,
  sellerIntakeEmailSchema,
  verifySignedUnsubscribeToken,
  verifyUnsubscribeToken,
} from './services/emailService.ts';

test('escapeHtml neutralizes HTML injection characters and script tags', () => {
  assert.equal(escapeHtml(`A & "B" 'C' <script>`), 'A &amp; &quot;B&quot; &#39;C&#39; &lt;script&gt;');

  const rendered = renderBuyerIntakeAutoResponder(
    buyerIntakeEmailSchema.parse({
      name: '<script>alert(1)</script>',
      email: 'buyer@example.com',
      targetLocation: 'Austin, TX',
      targetStates: ['TX'],
      budgetLabel: '$250k–$500k',
      liquidCashLabel: '$100k',
      timeline: '1_3_months',
    }),
    'https://washbizhub.com'
  );

  assert.ok(!rendered.html.includes('<script>'));
  assert.ok(rendered.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(rendered.html.includes('1 business day'));
  assert.ok(rendered.html.includes(PRIVACY_POLICY_URL));
  assert.ok(rendered.text.includes('1 business day'));
});

test('Zod schemas validate required brokerage, drip, receipt, and dunning payloads', () => {
  assert.throws(() =>
    buyerIntakeEmailSchema.parse({
      name: '',
      email: 'not-an-email',
      targetLocation: '',
    })
  );

  assert.throws(() =>
    sellerIntakeEmailSchema.parse({
      sellerName: 'Owner',
      sellerEmail: 'bad-email',
      storeAddress: '',
    })
  );

  assert.throws(() =>
    freeGradeDripRequestSchema.parse({
      email: 'invalid',
      address: '1',
    })
  );

  assert.throws(() =>
    purchaseReceiptRequestSchema.parse({
      buyerEmail: 'invalid',
      tierId: '',
      tierName: '',
      priceDisplay: '',
      orderId: '',
    })
  );

  assert.throws(() =>
    paymentFailedDunningSchema.parse({
      customerEmail: 'bad',
      invoiceId: '',
    })
  );

  const validBuyer = buyerIntakeEmailSchema.parse({
    name: 'Jordan Mercer',
    email: 'jordan@example.com',
    targetLocation: 'Dallas, TX',
  });
  assert.equal(validBuyer.budgetLabel, 'Not specified');
  assert.equal(validBuyer.hotBuyer, false);
});

test('Standalone signed HMAC unsubscribe token verifies round-trip and rejects tampering', () => {
  const secret = 'unit-test-unsub-secret-32chars!!';
  const token = createSignedUnsubscribeToken(
    { email: 'Buyer@Example.com', sequenceId: 'drip-abc-123' },
    secret
  );

  const valid = verifySignedUnsubscribeToken(token, secret);
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.email, 'buyer@example.com');
    assert.equal(valid.sequenceId, 'drip-abc-123');
  }

  // Tamper signature
  const [payloadPart, sigPart] = token.split('.');
  const mutatedSig = (sigPart[0] === 'a' ? 'b' : 'a') + sigPart.slice(1);
  const badSigResult = verifySignedUnsubscribeToken(`${payloadPart}.${mutatedSig}`, secret);
  assert.equal(badSigResult.valid, false);

  // Tamper payload
  const tamperedPayload = Buffer.from(JSON.stringify({ e: 'victim@example.com' })).toString('base64url');
  const badPayloadResult = verifySignedUnsubscribeToken(`${tamperedPayload}.${sigPart}`, secret);
  assert.equal(badPayloadResult.valid, false);

  // Malformed token
  assert.equal(verifySignedUnsubscribeToken('not-a-valid-token', secret).valid, false);

  // Legacy email+token helper still works
  const legacyToken = createUnsubscribeToken('Buyer@Example.com', secret);
  assert.equal(verifyUnsubscribeToken('buyer@example.com', legacyToken, secret), true);
  assert.equal(verifyUnsubscribeToken('other@example.com', legacyToken, secret), false);
});

test('Brokerage admin alert templates format [NEW BUYER LEAD] / [NEW SELLER LEAD], include /broker link, and escape HTML', () => {
  const buyerEmail = renderBuyerIntakeAdminAlert(
    buyerIntakeEmailSchema.parse({
      buyerId: 'buyer-123',
      name: '<img src=x onerror=alert(1)>',
      email: 'buyer@example.com',
      phone: '214-555-0100',
      targetLocation: 'Dallas, TX',
      targetStates: ['TX'],
      budgetLabel: '$500k–$1M',
      liquidCashLabel: '$250k–$500k',
      timeline: 'ready_now',
      hotBuyer: true,
      serviceInterests: ['SBA Financing'],
      notes: 'Cash ready',
    }),
    'https://washbizhub.com'
  );

  assert.ok(buyerEmail.subject.startsWith('[NEW BUYER LEAD] '));
  assert.ok(buyerEmail.subject.includes('$500k–$1M'));
  assert.ok(buyerEmail.subject.includes('Dallas, TX'));
  assert.ok(buyerEmail.html.includes('https://washbizhub.com/broker'));
  assert.ok(!buyerEmail.html.includes('<img src=x'));
  assert.ok(buyerEmail.html.includes(PRIVACY_POLICY_URL));

  const sellerEmail = renderSellerIntakeAdminAlert(
    sellerIntakeEmailSchema.parse({
      dealId: 'deal-99',
      sellerName: '<b>Owner</b>',
      sellerEmail: 'owner@example.com',
      sellerPhone: '512-555-0199',
      storeAddress: '1200 Congress Ave, Austin, TX',
      city: 'Austin',
      state: 'TX',
      askingPrice: 0,
      needValuation: true,
      monthlyGross: 28000,
      monthlyRent: 4800,
      leaseYearsRemaining: 9,
      realEstateIncluded: false,
      washerCount: 30,
      dryerCount: 28,
      avgEquipmentAgeYears: 6,
      sellingTimeline: 'ready_now',
      motivatedSeller: true,
      sellerInterests: ['Confidential Listing'],
      notes: 'Retiring soon',
    }),
    'https://washbizhub.com'
  );

  assert.ok(sellerEmail.subject.startsWith('[NEW SELLER LEAD] '));
  assert.ok(sellerEmail.subject.includes('Austin, TX'));
  assert.ok(sellerEmail.subject.includes('Need Valuation (BOV)'));
  assert.ok(sellerEmail.html.includes('https://washbizhub.com/broker'));
  assert.ok(!sellerEmail.html.includes('<b>Owner</b>'));
  assert.ok(sellerEmail.html.includes('&lt;b&gt;Owner&lt;/b&gt;'));

  const sellerReply = renderSellerIntakeAutoResponder(
    sellerIntakeEmailSchema.parse({
      sellerName: 'Jordan',
      sellerEmail: 'jordan@example.com',
      storeAddress: '1200 Congress Ave, Austin, TX',
      city: 'Austin',
      state: 'TX',
      needValuation: true,
      sellingTimeline: 'ready_now',
    }),
    'https://washbizhub.com'
  );

  assert.ok(sellerReply.html.includes('1 business day'));
  assert.ok(sellerReply.html.includes('https://washbizhub.com/#simulator'));
});

test('4-step CLEANBI drip templates include required copy, links, and signed unsubscribe URL', () => {
  const unsubUrl = buildUnsubscribeUrl('https://washbizhub.com', 'lead@example.com', 'drip-1', 'test-secret');
  assert.ok(unsubUrl.startsWith('https://washbizhub.com/api/emails/unsubscribe?token='));

  const day0 = renderFreeGradeDay0Email({
    address: '1200 Main St, Austin, TX',
    grade: 'B+',
    score: 82,
    renterDensityPercent: 58,
    competitorsWithin1_5Miles: 2,
    appBaseUrl: 'https://washbizhub.com',
    unsubscribeUrl: unsubUrl,
  });
  assert.ok(day0.html.includes('B+'));
  assert.ok(day0.html.includes('82/100'));
  assert.ok(day0.html.includes('/api/emails/unsubscribe?token='));

  const day2 = renderFreeGradeDay2Email({
    address: '1200 Main St, Austin, TX',
    grade: 'B+',
    appBaseUrl: 'https://washbizhub.com',
    unsubscribeUrl: unsubUrl,
  });
  assert.equal(day2.subject, 'The 3 numbers SBA lenders check first');
  assert.ok(day2.html.includes('1.25x'));
  assert.ok(day2.html.includes('20%'));
  assert.ok(day2.html.includes('10'));

  const day4 = renderFreeGradeDay4Email({
    address: '1200 Main St, Austin, TX',
    grade: 'B+',
    appBaseUrl: 'https://washbizhub.com',
    unsubscribeUrl: unsubUrl,
  });
  assert.equal(day4.subject, 'How to spot an inflated laundromat P&L in 60 seconds');
  assert.ok(day4.html.includes('$49'));
  assert.ok(day4.html.includes('$129'));

  const day7 = renderFreeGradeDay7Email({
    address: '1200 Main St, Austin, TX',
    appBaseUrl: 'https://washbizhub.com',
    unsubscribeUrl: unsubUrl,
  });
  assert.equal(day7.subject, 'Looking to buy or sell?');
  assert.ok(day7.html.includes('https://washbizhub.com/buyers'));
  assert.ok(day7.html.includes('https://washbizhub.com/sellers'));
  assert.ok(day7.html.includes('$149/mo'));
});

test('Purchase receipt and payment-failed dunning emails include tool access & Billing Portal links', () => {
  const receipt = renderPurchaseReceiptEmail({
    orderId: 'WBH-9001',
    buyerName: 'Alex',
    tierName: 'WashBizHub Pro ($149/mo)',
    priceDisplay: '$149/mo',
    address: '500 Elm St, Dallas, TX',
    appBaseUrl: 'https://washbizhub.com',
    isSubscription: true,
    toolAccessUrl: 'https://washbizhub.com/calculators',
    billingPortalUrl: 'https://billing.stripe.com/session/live_123',
  });

  assert.ok(receipt.subject.includes('$149/mo'));
  assert.ok(receipt.html.includes('https://washbizhub.com/calculators'));
  assert.ok(receipt.html.includes('https://billing.stripe.com/session/live_123'));
  assert.ok(receipt.html.includes(PRIVACY_POLICY_URL));

  const dunning = renderPaymentFailedDunningEmail({
    customerName: 'Alex',
    planName: 'WashBizHub Pro ($149/mo)',
    amountDueDisplay: '$149.00',
    invoiceId: 'in_999',
    failureReason: 'Insufficient funds',
    billingPortalUrl: 'https://billing.stripe.com/session/update_card',
    appBaseUrl: 'https://washbizhub.com',
  });

  assert.ok(dunning.subject.includes('Action needed: Payment failed'));
  assert.ok(dunning.html.includes('https://billing.stripe.com/session/update_card'));
  assert.ok(dunning.html.includes('Insufficient funds'));
  assert.ok(dunning.text.includes('https://billing.stripe.com/session/update_card'));

  const samples = getAllSampleTemplates('https://washbizhub.com');
  assert.equal(samples.length, 14);
  assert.ok(samples.some((s) => s.templateKey === 'abandoned_cart_recovery' && s.html.includes('COMEBACK15')));
  assert.ok(samples.some((s) => s.templateKey === 'cleanbi_activity_admin_alert' && s.html.includes('CLEANBI')));
  assert.ok(samples.some((s) => s.templateKey === 'lease_expiration_90d_alert' && s.html.includes('90-Day')));
  assert.ok(samples.some((s) => s.templateKey === 'lease_expiration_30d_alert' && s.html.includes('30-Day')));
});

test('dispatchViaResend fails loud when RESEND_API_KEY is missing or Resend returns an error, and sends CC + headers on 200', async () => {
  const prevKey = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    // 1. Missing API key -> fails loud (status: 'failed', httpStatus: 503)
    const missingKeyRecord = await dispatchViaResend({
      templateKey: 'purchase_receipt',
      to: 'test@example.com',
      subject: 'Test Receipt',
      html: '<p>Test</p>',
      text: 'Test',
      metadataSummary: 'Unit test missing key',
    });
    assert.equal(missingKeyRecord.status, 'failed');
    assert.equal(missingKeyRecord.httpStatus, 503);
    assert.ok(missingKeyRecord.errorMessage.includes('RESEND_API_KEY'));

    // 2. Resend 422 API error -> fails loud, never fakes 200
    const errorFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ message: 'Domain not verified' }), {
        status: 422,
        headers: { 'Content-Type': 'application/json' },
      });

    const apiErrorRecord = await dispatchViaResend({
      templateKey: 'buyer_intake_admin_alert',
      to: 'thelaundromatfb@gmail.com',
      cc: ['nick@washbizhub.com'],
      subject: '[NEW BUYER LEAD] Test',
      html: '<p>Lead</p>',
      text: 'Lead',
      metadataSummary: 'Unit test 422',
      apiKeyOverride: 're_test_key',
      fetchImpl: errorFetch,
    });
    assert.equal(apiErrorRecord.status, 'failed');
    assert.equal(apiErrorRecord.httpStatus, 422);
    assert.ok(apiErrorRecord.errorMessage.includes('Domain not verified'));

    // 3. Successful 200 -> sends deduplicated CC & List-Unsubscribe headers
    let capturedBody: Record<string, unknown> = {};
    const okFetch: typeof fetch = async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(JSON.stringify({ id: 're_msg_98765' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const sentRecord = await dispatchViaResend({
      templateKey: 'buyer_intake_admin_alert',
      to: 'thelaundromatfb@gmail.com',
      cc: ['nick@washbizhub.com', 'thelaundromatfb@gmail.com', 'nick@washbizhub.com'],
      subject: '[NEW BUYER LEAD] Jordan — $500k / Dallas',
      html: '<p>Lead</p>',
      text: 'Lead',
      metadataSummary: 'Unit test 200',
      unsubscribeUrl: 'https://washbizhub.com/api/emails/unsubscribe?token=abc.123',
      apiKeyOverride: 're_test_key',
      fromEmailOverride: 'WashBizHub <nick@washbizhub.com>',
      fetchImpl: okFetch,
    });

    assert.equal(sentRecord.status, 'sent');
    assert.equal(sentRecord.providerMessageId, 're_msg_98765');
    assert.deepEqual(capturedBody.cc, ['nick@washbizhub.com']);
    assert.equal(capturedBody.from, 'WashBizHub <nick@washbizhub.com>');
    const headers = capturedBody.headers as Record<string, string>;
    assert.equal(headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  } finally {
    if (prevKey !== undefined) process.env.RESEND_API_KEY = prevKey;
  }
});

test('dispatchViaResend rejects unverifiable gmail.com sender domains and falls back cleanly for admin alerts on HTTP 403', async () => {
  const payloads: Array<Record<string, unknown>> = [];
  const sandboxFallbackFetch: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
    payloads.push(body);
    const from = String(body.from || '');
    const toList = Array.isArray(body.to) ? body.to : [];
    if (from.includes('washbizhub.com')) {
      return new Response(
        JSON.stringify({
          message:
            'The washbizhub.com domain is not verified. Please, add and verify your domain on https://resend.com/domains',
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (from.includes('onboarding@resend.dev') && toList[0] === 'thelaundromatfb@gmail.com') {
      return new Response(
        JSON.stringify({
          message:
            'You can only send testing emails to your own email address (rzrbackreb444@gmail.com).',
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ id: 're_sandbox_ok_123' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  // 1. Even if RESEND_FROM_EMAIL is misconfigured as a gmail.com address, never send gmail.com in `from`
  const adminResult = await dispatchViaResend({
    templateKey: 'cleanbi_activity_admin_alert',
    to: 'thelaundromatfb@gmail.com',
    cc: ['nick@washbizhub.com'],
    subject: '[CLEANBI] Grade A Scan',
    html: '<p>Alert</p>',
    text: 'Alert',
    metadataSummary: 'Unit test gmail.com sender fallback',
    apiKeyOverride: 're_test_key',
    fromEmailOverride: 'WashBizHub <thelaundromatfb@gmail.com>',
    fetchImpl: sandboxFallbackFetch,
  });

  assert.equal(adminResult.status, 'sent');
  assert.equal(adminResult.providerMessageId, 're_sandbox_ok_123');
  assert.equal(adminResult.to, 'rzrbackreb444@gmail.com');
  assert.equal(payloads.length, 3);
  assert.equal(payloads[0].from, 'WashBizHub <nick@washbizhub.com>');
  assert.equal(payloads[0].reply_to, 'thelaundromatfb@gmail.com');
  assert.equal(payloads[1].from, 'WashBizHub <onboarding@resend.dev>');
  assert.equal(payloads[1].cc, undefined);
  assert.deepEqual(payloads[2].to, ['rzrbackreb444@gmail.com']);

  // 2. Customer-facing emails never reroute to admin on 403 unverified domain — they fail loud
  const customerResult = await dispatchViaResend({
    templateKey: 'purchase_receipt',
    to: 'customer@buyer.com',
    subject: 'Receipt',
    html: '<p>Receipt</p>',
    text: 'Receipt',
    metadataSummary: 'Unit test customer 403',
    apiKeyOverride: 're_test_key',
    fromEmailOverride: 'WashBizHub <nick@washbizhub.com>',
    fetchImpl: sandboxFallbackFetch,
  });
  assert.equal(customerResult.status, 'failed');
  assert.equal(customerResult.httpStatus, 403);
  assert.equal(customerResult.to, 'customer@buyer.com');
});

test('resolveVerifiedFromEmail normalizes malformed env strings into strict Resend format and retries 422 invalid-from errors', async () => {
  // Quoted Name <email>
  assert.equal(
    resolveVerifiedFromEmail('"WashBizHub <nick@washbizhub.com>"').fromEmail,
    'WashBizHub <nick@washbizhub.com>'
  );
  // Quoted bare email
  assert.equal(
    resolveVerifiedFromEmail("'nick@washbizhub.com'").fromEmail,
    'nick@washbizhub.com'
  );
  // Punctuation / dots / commas in display name (Resend rejects unquoted dots/commas with 422)
  assert.equal(
    resolveVerifiedFromEmail('WashBizHub, LLC. <nick@washbizhub.com>').fromEmail,
    'WashBizHub LLC <nick@washbizhub.com>'
  );
  // Missing angle brackets
  assert.equal(
    resolveVerifiedFromEmail('WashBizHub nick@washbizhub.com').fromEmail,
    'WashBizHub <nick@washbizhub.com>'
  );
  // Angle brackets without display name (Resend rejects bare <email>)
  assert.equal(
    resolveVerifiedFromEmail('<nick@washbizhub.com>').fromEmail,
    'nick@washbizhub.com'
  );
  // mailto: prefix + trailing newline
  assert.equal(
    resolveVerifiedFromEmail('mailto:nick@washbizhub.com\r\n').fromEmail,
    'nick@washbizhub.com'
  );
  // Unparseable garbage falls back cleanly
  assert.equal(
    resolveVerifiedFromEmail('not-an-email-at-all').fromEmail,
    DEFAULT_RESEND_FROM_EMAIL
  );

  // Defensive HTTP 422 retry guard when custom from header is rejected by Resend
  const seenFromHeaders: string[] = [];
  const retry422Fetch: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
    seenFromHeaders.push(String(body.from || ''));
    if (seenFromHeaders.length === 1) {
      return new Response(
        JSON.stringify({
          message:
            'Invalid `from` field. The email address needs to follow the `email@example.com` or `Name <email@example.com>` format.',
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ id: 're_422_recovered' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const recovered = await dispatchViaResend({
    templateKey: 'buyer_intake_autoresponder',
    to: 'buyer@example.com',
    subject: 'Deal Scout Active',
    html: '<p>Active</p>',
    text: 'Active',
    metadataSummary: 'Unit test 422 from retry',
    apiKeyOverride: 're_test_key',
    fromEmailOverride: 'Alerts <alerts@washbizhub.com>',
    fetchImpl: retry422Fetch,
  });

  assert.equal(recovered.status, 'sent');
  assert.equal(recovered.providerMessageId, 're_422_recovered');
  assert.deepEqual(seenFromHeaders, ['Alerts <alerts@washbizhub.com>', DEFAULT_RESEND_FROM_EMAIL]);
});



test('free-grade drip accepts an unscanned competitor count and the email says so', () => {
  const parsed = freeGradeDripRequestSchema.parse({
    email: 'buyer@example.com',
    address: '5901 Maple Ave, Dallas, TX 75235',
    competitorsWithin1_5Miles: null,
  });
  assert.equal(parsed.competitorsWithin1_5Miles, null);
  assert.equal(
    freeGradeDripRequestSchema.parse({ email: 'buyer@example.com', address: '5901 Maple Ave' }).competitorsWithin1_5Miles,
    null
  );
  assert.equal(
    freeGradeDripRequestSchema.parse({ email: 'buyer@example.com', address: '5901 Maple Ave', competitorsWithin1_5Miles: 4 })
      .competitorsWithin1_5Miles,
    4
  );
  const email = renderFreeGradeDay0Email({
    address: '5901 Maple Ave, Dallas, TX 75235',
    grade: 'B+',
    score: 81,
    renterDensityPercent: 86,
    competitorsWithin1_5Miles: null,
    appBaseUrl: 'https://washbizhub.com',
    unsubscribeUrl: 'https://washbizhub.com/unsubscribe',
  });
  assert.match(email.text, /Competitors \(1\.5 mi\): Not scanned yet/);
  assert.doesNotMatch(email.html, /null stores/);
});
