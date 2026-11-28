import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createUnsubscribeToken,
  dispatchViaResend,
  escapeHtml,
  renderBuyerIntakeAdminAlert,
  renderBuyerIntakeAutoResponder,
  renderFreeGradeDripEmail,
  renderPurchaseReceiptEmail,
  renderSellerIntakeAdminAlert,
  renderSellerIntakeAutoResponder,
  verifyUnsubscribeToken,
} from './email-engine.ts';

test('escapeHtml neutralizes untrusted script tags in email templates', () => {
  const rendered = renderBuyerIntakeAutoResponder({
    name: '<script>alert(1)</script>',
    targetStates: ['TX'],
    minBudget: 100000,
    maxBudget: 300000,
    liquidCapital: 80000,
    timeline: '1–3 months',
    serviceInterests: [],
    appBaseUrl: 'https://washbizhub.example',
  });

  assert.ok(!rendered.html.includes('<script>'));
  assert.ok(rendered.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(rendered.html.includes('WashBizHub™ and CLEANBI™ are trademarks of WashBizHub.'));
  assert.ok(rendered.html.includes('84,000+'));
  assert.ok(rendered.html.includes('35,000+'));
});

test('HMAC unsubscribe token verifies matching email and rejects tampering', () => {
  const token = createUnsubscribeToken('Buyer@Example.com');
  assert.equal(verifyUnsubscribeToken('buyer@example.com', token), true);
  assert.equal(verifyUnsubscribeToken('other@example.com', token), false);
  assert.equal(verifyUnsubscribeToken('buyer@example.com', 'bad-token'), false);
});

test('Free Grade drip Day 0, Day 2, and Day 5 templates include unsubscribe link and CLEANBI copy', () => {
  for (const day of [0, 2, 5] as const) {
    const email = renderFreeGradeDripEmail({
      day,
      recipientEmail: 'lead@example.com',
      address: '1200 Main St, Austin, TX',
      grade: 'B+',
      score: 82,
      renterDensityPercent: 58,
      competitorsWithin1_5Miles: 2,
      appBaseUrl: 'https://washbizhub.example',
    });
    assert.ok(email.html.includes('/unsubscribe?email=lead%40example.com'));
    assert.ok(email.html.includes('CLEANBI™'));
    assert.ok(!email.html.toLowerCase().includes('kremercore'));
  }
});

test('Purchase receipt includes /refund-policy and billing portal links', () => {
  const receipt = renderPurchaseReceiptEmail({
    orderId: 'WBH-9001',
    buyerEmail: 'buyer@example.com',
    buyerName: 'Alex',
    tierId: 'acquisition_memo',
    address: '500 Elm St, Dallas, TX',
    appBaseUrl: 'https://washbizhub.example',
  });

  assert.ok(receipt.subject.includes('$129'));
  assert.ok(receipt.html.includes('https://washbizhub.example/refund-policy'));
  assert.ok(receipt.html.includes('Manage / Cancel Billing'));
});

test('dispatchViaResend fails loud when RESEND_API_KEY is missing', async () => {
  const prev = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    const rendered = renderPurchaseReceiptEmail({
      orderId: 'WBH-TEST',
      buyerEmail: 'test@example.com',
      buyerName: 'Test',
      tierId: 'full_cleanbi',
      appBaseUrl: 'https://washbizhub.example',
    });
    const record = await dispatchViaResend({
      to: 'test@example.com',
      rendered,
      metadataSummary: 'Unit test',
    });
    assert.equal(record.status, 'failed');
    assert.ok(record.errorMessage.includes('RESEND_API_KEY'));
  } finally {
    if (prev !== undefined) process.env.RESEND_API_KEY = prev;
  }
});

test('escapeHtml escapes quotes and ampersands', () => {
  assert.equal(escapeHtml(`A & "B" 'C'`), 'A &amp; &quot;B&quot; &#39;C&#39;');
});

test('renderBuyerIntakeAdminAlert prefixes [HOT BUYER] and escapes untrusted HTML', () => {
  const email = renderBuyerIntakeAdminAlert({
    buyerId: 'buyer-123',
    name: '<img src=x onerror=alert(1)>',
    contact: '214-555-0100 · buyer@example.com',
    targetLocation: 'Dallas, TX',
    targetStates: ['TX'],
    minBudget: 500_000,
    maxBudget: 1_000_000,
    budgetLabel: '$500k–$1M',
    liquidCapital: 250_000,
    liquidCashLabel: '$250k–$500k',
    timeline: 'Ready Now (0–30d)',
    hotBuyer: true,
    serviceInterests: ['Financing / SBA'],
    notes: 'Cash ready',
    appBaseUrl: 'https://washbizhub.example',
  });

  assert.ok(email.subject.startsWith('[HOT BUYER] '));
  assert.ok(email.html.includes('HOT BUYER ALERT'));
  assert.ok(!email.html.includes('<img src=x'));
  assert.ok(email.html.includes('WashBizHub™ and CLEANBI™ are trademarks of WashBizHub.'));
});

test('renderSellerIntakeAdminAlert and AutoResponder include Motivated Seller badge and escape HTML', () => {
  const adminEmail = renderSellerIntakeAdminAlert({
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
    sellingTimeline: 'Ready Now (0–30d)',
    motivatedSeller: true,
    sellerInterests: ['Confidential Listing'],
    notes: 'Retiring soon',
    appBaseUrl: 'https://washbizhub.example',
  });

  assert.ok(adminEmail.subject.startsWith('[MOTIVATED SELLER] '));
  assert.ok(adminEmail.subject.includes('Need Valuation / BOV'));
  assert.ok(adminEmail.html.includes('MOTIVATED SELLER ALERT'));
  assert.ok(!adminEmail.html.includes('<b>Owner</b>'));
  assert.ok(adminEmail.html.includes('&lt;b&gt;Owner&lt;/b&gt;'));
  assert.ok(adminEmail.html.includes('WashBizHub™ and CLEANBI™ are trademarks of WashBizHub.'));

  const sellerReply = renderSellerIntakeAutoResponder({
    sellerName: 'Jordan',
    storeAddress: '1200 Congress Ave, Austin, TX',
    askingPrice: 0,
    needValuation: true,
    monthlyGross: 28000,
    sellingTimeline: 'Ready Now (0–30d)',
    sellerInterests: ['Confidential Listing'],
    appBaseUrl: 'https://washbizhub.example',
  });

  assert.equal(sellerReply.templateKey, 'seller_intake_autoresponder');
  assert.ok(sellerReply.html.includes('Confidential Valuation / BOV Requested'));
  assert.ok(sellerReply.html.includes('WashBizHub™ and CLEANBI™ are trademarks of WashBizHub.'));
});
