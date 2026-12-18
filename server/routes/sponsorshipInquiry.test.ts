import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import {
  calculateSponsorshipQuote,
  formatSponsorshipProposalText,
} from '../../src/config/sponsorship-packages.ts';
import {
  createSponsorshipInquiryRouter,
  renderSponsorshipAdminAlertEmail,
} from './sponsorshipInquiry.ts';

async function withServer<T>(
  app: express.Express,
  fn: (baseUrl: string) => Promise<T>
): Promise<T> {
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
    return await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('calculateSponsorshipQuote computes Full-Network Takeover Bundle with quarterly 10% discount', () => {
  const quote = calculateSponsorshipQuote({
    mode: 'bundle',
    networkScope: 'full_network_117k',
    includeCoverTakeover: true,
    sponsoredPostsPerMonth: 0,
    pinnedPostsPerMonth: 0,
    includeVideoSpotlight: false,
    includeCategoryExclusivity: true,
    termMonths: 3,
  });

  // $4,500 bundle + $1,500 category exclusivity = $6,000 subtotal; 10% quarterly discount = -$600 -> $5,400/mo
  assert.equal(quote.monthlySubtotalUsd, 6000);
  assert.equal(quote.discountPct, 10);
  assert.equal(quote.monthlyDiscountUsd, 600);
  assert.equal(quote.monthlyNetUsd, 5400);
  assert.equal(quote.contractTotalUsd, 16200);
  assert.equal(quote.totalSavingsUsd, 1800);
  assert.ok(quote.estimatedMonthlyImpressionsHigh > quote.estimatedMonthlyImpressionsLow);

  const proposal = formatSponsorshipProposalText(quote);
  assert.match(proposal, /\$5,400\/mo/);
  assert.match(proposal, /Category Exclusivity Lock/);
});

test('calculateSponsorshipQuote applies 4-pack post rate automatically in custom flagship mode', () => {
  const quote = calculateSponsorshipQuote({
    mode: 'custom',
    networkScope: 'flagship_84k',
    includeCoverTakeover: true,
    sponsoredPostsPerMonth: 4,
    pinnedPostsPerMonth: 1,
    includeVideoSpotlight: false,
    includeCategoryExclusivity: false,
    termMonths: 1,
  });

  // Cover ($2,500) + 4-Pack Posts ($1,650) + 1 Pinned ($950) = $5,100
  assert.equal(quote.monthlySubtotalUsd, 5100);
  assert.equal(quote.monthlyNetUsd, 5100);
  assert.equal(quote.contractTotalUsd, 5100);
});

test('renderSponsorshipAdminAlertEmail escapes HTML/XSS payloads cleanly', () => {
  const rendered = renderSponsorshipAdminAlertEmail({
    inquiryId: 'spn-test-1',
    appBaseUrl: 'https://washbizhub.com',
    inquiry: {
      companyName: '<script>alert(1)</script> Apex Laundry',
      contactName: 'Jane <b>Doe</b>',
      email: 'jane@apexlaundry.com',
      phone: '555-0100',
      websiteUrl: 'https://apexlaundry.com',
      category: 'Commercial Laundry Equipment / Distributor',
      networkScope: 'full_network_117k',
      termMonths: 3,
      estimatedMonthlyUsd: 4050,
      estimatedContractTotalUsd: 12150,
      packageSummary: 'Full-Network Takeover Bundle',
      targetStartWindow: 'Next Month',
      notes: '<img src=x onerror=alert(2)>',
    },
  });

  assert.doesNotMatch(rendered.html, /<script>/i);
  assert.doesNotMatch(rendered.html, /<img src=x/i);
  assert.match(rendered.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('POST /api/sponsorship/inquiry validates URLs, persists valid requests, and enforces rate limits', async () => {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/sponsorship/inquiry',
    createSponsorshipInquiryRouter({
      rateLimitMax: 2,
      sendAdminEmail: async () => ({
        id: 'eml-admin-1',
        templateKey: 'custom_broker_outreach',
        to: 'thelaundromatfb@gmail.com',
        subject: 'Test',
        status: 'sent',
        provider: 'resend',
        providerMessageId: 're_test_1',
        errorMessage: '',
        metadataSummary: 'test',
        createdAtIso: new Date().toISOString(),
      }),
      sendAdvertiserReceipt: async () => ({
        id: 'eml-adv-1',
        templateKey: 'custom_broker_outreach',
        to: 'sponsor@example.com',
        subject: 'Receipt',
        status: 'sent',
        provider: 'resend',
        providerMessageId: 're_test_2',
        errorMessage: '',
        metadataSummary: 'test',
        createdAtIso: new Date().toISOString(),
      }),
      saveInquiry: async ({ inquiryId }) => ({ ok: true, docId: inquiryId }),
    })
  );

  await withServer(app, async (baseUrl) => {
    // 1. Reject unsafe javascript: website URL
    const badRes = await fetch(`${baseUrl}/api/sponsorship/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: 'Test Brand',
        contactName: 'Alex Smith',
        email: 'alex@testbrand.com',
        websiteUrl: 'javascript:alert(1)',
        category: 'Payment Systems / POS / Card Readers',
        networkScope: 'flagship_84k',
        termMonths: 1,
        estimatedMonthlyUsd: 2500,
        estimatedContractTotalUsd: 2500,
        packageSummary: '30-Day Cover Image Takeover',
        targetStartWindow: 'Next Month',
      }),
    });
    assert.equal(badRes.status, 400);

    // 2. Accept valid sponsorship request
    const okRes = await fetch(`${baseUrl}/api/sponsorship/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: 'Apex Card Systems',
        contactName: 'Alex Smith',
        email: 'alex@apexcards.com',
        phone: '(555) 222-3333',
        websiteUrl: 'https://apexcards.com/laundry',
        category: 'Payment Systems / POS / Card Readers',
        networkScope: 'full_network_117k',
        termMonths: 3,
        estimatedMonthlyUsd: 4050,
        estimatedContractTotalUsd: 12150,
        packageSummary: 'Full-Network Takeover Bundle (Quarterly)',
        targetStartWindow: 'Next Month',
        notes: 'Interested in Q2 card reader promo.',
      }),
    });
    assert.equal(okRes.status, 201);
    const okBody = (await okRes.json()) as { ok: boolean; inquiryId: string };
    assert.equal(okBody.ok, true);
    assert.match(okBody.inquiryId, /^spn-/);

    // 3. Third request from same IP hits rateLimitMax (2) -> 429
    const limitedRes = await fetch(`${baseUrl}/api/sponsorship/inquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(limitedRes.status, 429);
  });
});
