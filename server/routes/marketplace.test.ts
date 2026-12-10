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

test('POST /api/marketplace/deal-scout/subscribe sends itemized buyer matches, escapes HTML, and excludes CLEANBI grades', async () => {
  const dispatched: Array<{ to: string; subject: string; html: string }> = [];
  const { server, baseUrl } = await startTestApp(dispatched);
  try {
    const res = await fetch(`${baseUrl}/api/marketplace/deal-scout/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mandateId: 'mnd_scout_001',
        buyerName: 'Morgan <img src=x onerror=alert(1)> Lane',
        buyerEmail: 'morgan@laundrycap.com',
        buyerPhone: '713-555-0190',
        frequency: 'instant',
        triggers: ['below_market_multiple', 'value_add_retool'],
        minMatchScore: 55,
        archetypes: ['value_add_retool'],
        minPrice: 50_000,
        maxPrice: 750_000,
        minMachines: 20,
        minAnnualSde: 0,
        realEstatePref: 'either',
        targetStates: ['TX'],
        targetMetros: 'Houston',
        corridorType: 'any',
        primaryGoal: 'value_add_retool_refi',
        financingTypes: ['all_cash'],
        liquidCapital: 150_000,
        timeline: 'immediate_30d',
        preApproved: true,
        customNotes: 'Looking for value-add stores',
        matchedOpportunities: [
          {
            listingId: 'wbh-houston-77035-tran',
            codeName: 'Southwest Houston Laundromat (77035)',
            city: 'Houston',
            state: 'TX',
            askingPrice: 80_000,
            askingPriceNote: 'OBO',
            annualSde: 0,
            disclosedFinancials: false,
            impliedMultiple: null,
            totalMachines: 36,
            matchScore: 86,
            primarySignalLabel: 'Value-Add Retool',
            primarySignalDetail: 'Card/app conversion upside · Untapped WDF revenue',
          },
        ],
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      ok: boolean;
      matchedCount: number;
      buyerEmailDelivered: boolean;
      adminEmailDelivered: boolean;
    };
    assert.equal(body.ok, true);
    assert.equal(body.matchedCount, 1);
    assert.equal(body.buyerEmailDelivered, true);
    assert.equal(body.adminEmailDelivered, true);
    assert.equal(dispatched.length, 2);
    assert.equal(dispatched[0].to, 'morgan@laundrycap.com');
    assert.ok(dispatched[0].html.includes('Southwest Houston Laundromat (77035)'));
    assert.ok(dispatched[0].html.includes('86% Match'));
    assert.ok(!dispatched[0].html.includes('<img src=x'), 'Must escape HTML in buyer name');
    assert.ok(
      !dispatched[0].html.includes('CLEANBI Grade:'),
      'Deal Scout emails must never display pre-baked CLEANBI grades'
    );
  } finally {
    server.close();
  }
});

test('POST /api/marketplace/deal-scout/notify-new-listing enforces admin auth and alerts only matching buyer mandates', async () => {
  const dispatched: Array<{ to: string; subject: string; html: string }> = [];
  const app = express();
  app.use(express.json());
  app.use(
    '/api/marketplace',
    createMarketplaceRouter({
      resolveAppBaseUrl: () => 'https://washbizhub.com',
      verifyAdmin: async (req) => {
        if (req.headers.authorization === 'Bearer valid-admin-token') {
          return { ok: true, uid: 'admin-1', email: 'rzrbackreb444@gmail.com', idToken: 'valid-admin-token' };
        }
        return { ok: false, status: 401, error: 'Unauthorized' };
      },
      listBuyerMandates: async () => [
        {
          id: 'mnd_tx_buyer',
          buyerName: 'TX Buyer',
          buyerEmail: 'txbuyer@example.com',
          buyerPhone: '',
          archetypes: ['modernized_high_spin'],
          minPrice: 300_000,
          maxPrice: 900_000,
          minMachines: 30,
          minAnnualSde: 120_000,
          realEstatePref: 'either',
          targetStates: ['TX'],
          targetMetros: 'Plano',
          corridorType: 'suburban_anchor',
          primaryGoal: 'semi_absentee_cashflow',
          financingTypes: ['sba_7a'],
          liquidCapital: 200_000,
          timeline: '1_3_months',
          preApproved: true,
          customNotes: '[DealScout freq=instant minMatch=65 triggers=below_market_multiple,sba_bankable]',
        },
        {
          id: 'mnd_ny_buyer',
          buyerName: 'NY Real Estate Only Buyer',
          buyerEmail: 'nybuyer@example.com',
          buyerPhone: '',
          archetypes: ['real_estate_included'],
          minPrice: 1_500_000,
          maxPrice: 3_000_000,
          minMachines: 80,
          minAnnualSde: 350_000,
          realEstatePref: 'required',
          targetStates: ['NY'],
          targetMetros: 'Manhattan',
          corridorType: 'freestanding_pad',
          primaryGoal: 'real_estate_tax_depreciation',
          financingTypes: ['all_cash'],
          liquidCapital: 1_000_000,
          timeline: 'immediate_30d',
          preApproved: true,
          customNotes: '[DealScout freq=instant minMatch=80 triggers=real_estate_upside]',
        },
      ],
      dispatchEmail: async (input) => {
        dispatched.push({ to: input.to, subject: input.subject, html: input.html });
        return {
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
      },
    })
  );

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const listingPayload = {
      id: 'lst_plano_express_01',
      codeName: 'Plano Express 60',
      headline: 'High-Spin Dexter Store in Plano TX',
      city: 'Plano',
      state: 'TX',
      metroArea: 'Plano, TX',
      corridorType: 'suburban_anchor',
      archetype: 'modernized_high_spin',
      askingPrice: 540_000,
      annualGross: 420_000,
      annualSde: 165_000,
      monthlyRent: 4_900,
      leaseYearsRemaining: 12,
      realEstateIncluded: false,
      sbaEligible: true,
      sellerFinancingAvailable: false,
      washerCount: 32,
      dryerCount: 28,
      sqFt: 3_200,
    };

    // Unauthenticated request rejected with 401
    const unauthRes = await fetch(`${baseUrl}/api/marketplace/deal-scout/notify-new-listing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(listingPayload),
    });
    assert.equal(unauthRes.status, 401);

    // Admin request matches TX buyer and skips mismatched NY buyer
    const okRes = await fetch(`${baseUrl}/api/marketplace/deal-scout/notify-new-listing`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-admin-token',
      },
      body: JSON.stringify(listingPayload),
    });
    assert.equal(okRes.status, 200);
    const body = (await okRes.json()) as {
      ok: boolean;
      evaluatedMandates: number;
      matchedBuyers: number;
      emailsSent: number;
    };
    assert.equal(body.ok, true);
    assert.equal(body.evaluatedMandates, 2);
    assert.equal(body.matchedBuyers, 1);
    assert.equal(body.emailsSent, 1);
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].to, 'txbuyer@example.com');
    assert.ok(dispatched[0].html.includes('Plano Express 60'));
  } finally {
    server.close();
  }
});

