import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import {
  computeNdaSignatureHash,
  createMarketplaceRouter,
} from './marketplace.ts';
import type { EmailDispatchRecord } from '../services/emailService.ts';

async function startTestApp(dispatched: Array<{ to: string; subject: string; html: string }>) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/marketplace',
    createMarketplaceRouter({
      resolveAppBaseUrl: () => 'https://washbizhub.com',
      dispatchEmail: async (input) => {
        dispatched.push({ to: input.to, subject: input.subject, html: input.html });
        const record: EmailDispatchRecord = {
          id: `test-${dispatched.length}`,
          templateKey: input.templateKey,
          to: input.to,
          subject: input.subject,
          status: 'sent',
          provider: 'resend',
          providerMessageId: 'msg_test',
          errorMessage: '',
          metadataSummary: input.metadataSummary,
          createdAtIso: new Date().toISOString(),
        };
        return record;
      },
    })
  );
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

test('computeNdaSignatureHash produces deterministic 24-char uppercase hex digest', () => {
  const h1 = computeNdaSignatureHash({
    listingId: 'wbh-dfw-express-64',
    signerEmail: 'Buyer@Example.com',
    typedSignature: 'Jordan Ellis',
    signedAtIso: '2026-11-30T19:00:00.000Z',
  });
  const h2 = computeNdaSignatureHash({
    listingId: 'wbh-dfw-express-64',
    signerEmail: 'buyer@example.com',
    typedSignature: 'Jordan Ellis',
    signedAtIso: '2026-11-30T19:00:00.000Z',
  });
  assert.equal(h1, h2);
  assert.match(h1, /^[A-F0-9]{24}$/);
});

test('POST /api/marketplace/nda-signed validates payload, escapes HTML, and dispatches admin + buyer emails', async () => {
  const dispatched: Array<{ to: string; subject: string; html: string }> = [];
  const { server, baseUrl } = await startTestApp(dispatched);
  try {
    // Reject invalid payload (non-true agreement)
    const badRes = await fetch(`${baseUrl}/api/marketplace/nda-signed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listingId: 'wbh-dfw-express-64', agreedToNonCircumvention: false }),
    });
    assert.equal(badRes.status, 400);

    // Valid NDA execution with XSS characters in signerName to verify HTML escaping
    const okRes = await fetch(`${baseUrl}/api/marketplace/nda-signed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listingId: 'wbh-dfw-express-64',
        listingCodeName: 'Metroplex Express 64',
        metroArea: 'Dallas-Fort Worth, TX',
        signerName: 'Jordan <script>alert(1)</script> Ellis',
        signerEmail: 'jordan@example.com',
        signerPhone: '214-555-0199',
        buyerType: 'Multi-Store Operator',
        typedSignature: 'Jordan Ellis',
        agreedToNonCircumvention: true,
        liquidCapitalConfirmed: true,
      }),
    });
    assert.equal(okRes.status, 200);
    const body = (await okRes.json()) as {
      ok: boolean;
      ndaReceiptId: string;
      signatureHash: string;
      emailDelivered: boolean;
    };
    assert.equal(body.ok, true);
    assert.equal(body.emailDelivered, true);
    assert.match(body.ndaReceiptId, /^NDA-[A-F0-9]{10}$/);
    assert.equal(dispatched.length, 2);
    assert.ok(!dispatched[0].html.includes('<script>'), 'Admin email HTML must escape script tags');
    assert.ok(dispatched[0].html.includes('&lt;script&gt;'));
  } finally {
    server.close();
  }
});

test('POST /api/marketplace/mandate validates What/Where/Why/How and emails broker + buyer', async () => {
  const dispatched: Array<{ to: string; subject: string; html: string }> = [];
  const { server, baseUrl } = await startTestApp(dispatched);
  try {
    const okRes = await fetch(`${baseUrl}/api/marketplace/mandate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mandateId: 'mnd_test_001',
        buyerName: 'Alex Mercer',
        buyerEmail: 'alex@mercerlaundry.com',
        buyerPhone: '512-555-0142',
        archetypes: ['modernized_high_spin', 'real_estate_included'],
        minPrice: 400000,
        maxPrice: 1200000,
        minMachines: 45,
        minAnnualSde: 140000,
        realEstatePref: 'preferred',
        targetStates: ['TX', 'FL'],
        targetMetros: 'Dallas, Tampa',
        corridorType: 'urban_high_density',
        primaryGoal: 'semi_absentee_cashflow',
        financingTypes: ['sba_7a', 'seller_financing'],
        liquidCapital: 225000,
        timeline: '1_3_months',
        preApproved: true,
        customNotes: 'Looking for card-operated stores with 10+ yr leases.',
        matchedCount: 3,
      }),
    });
    assert.equal(okRes.status, 200);
    const body = (await okRes.json()) as { ok: boolean; mandateId: string; emailDelivered: boolean };
    assert.equal(body.ok, true);
    assert.equal(body.mandateId, 'mnd_test_001');
    assert.equal(body.emailDelivered, true);
    assert.equal(dispatched.length, 2);
    assert.ok(dispatched[0].subject.includes('Alex Mercer'));
    assert.ok(dispatched[0].html.includes('WHAT (Asset)'));
    assert.ok(dispatched[0].html.includes('WHERE (Market)'));
    assert.ok(dispatched[0].html.includes('WHY (Thesis)'));
    assert.ok(dispatched[0].html.includes('HOW (Capital)'));
  } finally {
    server.close();
  }
});
