import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { createDealScoutRouter } from './dealScout.ts';
import {
  __resetDealScoutStoreForTests,
  scoutTerritoryTargets,
} from '../services/dealScoutService.ts';
import type { BuyerDemandSignal } from '../../shared/schemas/buyerMandate.ts';

async function withServer(
  app: express.Express,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = await new Promise<ReturnType<express.Express['listen']>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = server.address() as AddressInfo;
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('Deal Scout endpoints strictly reject unauthenticated requests with 401', async () => {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/broker',
    createDealScoutRouter({
      verifyAdmin: async () => ({ authorized: false, error: 'Unauthorized' }),
    })
  );

  await withServer(app, async (baseUrl) => {
    const r1 = await fetch(`${baseUrl}/api/broker/scout-targets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Fayetteville, AR', radiusMiles: 30 }),
    });
    assert.equal(r1.status, 401);

    const r2 = await fetch(`${baseUrl}/api/broker/scout-leads`);
    assert.equal(r2.status, 401);

    const r3 = await fetch(`${baseUrl}/api/broker/scout-outreach/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(r3.status, 401);
  });
});

test('scoutTerritoryTargets triangulates archetypes, squeeze vs monopoly, and long review history filters', async () => {
  const fakeBuyerSignals: BuyerDemandSignal[] = [
    {
      id: 'bm_1',
      stateCode: 'AR',
      cityArea: 'Fayetteville, AR',
      lat: 36.0626,
      lng: -94.1574,
      travelRadius: 'Within 30 miles',
      travelRadiusMiles: 30,
      minPrice: 300_000,
      maxPrice: 750_000,
      purchaseBudgetTier: '$500k–$750k',
      cashDownTier: '$100k–$200k',
      storeType: 'Either — show me both',
      financingPlan: 'SBA loan',
      timeline: 'Ready now',
      experience: 'I own one laundromat now',
      createdAtIso: '2026-02-01T00:00:00.000Z',
    },
  ];

  const places = [
    {
      placeId: 'place_squeezed',
      storeName: 'Old Town Coin Wash',
      address: '1240 N College Ave, Fayetteville, AR 72703',
      lat: 36.0785,
      lng: -94.1571,
      rating: 3.4,
      reviewCount: 44,
      businessStatus: 'OPERATIONAL',
      phone: '(479) 555-0114',
      website: '',
      reviewSnippets: ['Quarters only and cold dryers.'],
      source: 'google_places_live' as const,
    },
    {
      placeId: 'place_modern_rival',
      storeName: 'SpinZone Express Super Laundromat',
      address: '1500 N College Ave, Fayetteville, AR 72703',
      lat: 36.0825,
      lng: -94.1571,
      rating: 4.7,
      reviewCount: 195,
      businessStatus: 'OPERATIONAL',
      phone: '(479) 555-0199',
      website: 'https://spinzone.example',
      reviewSnippets: ['Brand new card machines and bright clean store.'],
      source: 'google_places_live' as const,
    },
    {
      placeId: 'place_legacy_monopoly',
      storeName: 'Southside Family Wash',
      address: '4200 S School Ave, Fayetteville, AR 72701',
      lat: 36.011,
      lng: -94.165,
      rating: 4.5,
      reviewCount: 120,
      businessStatus: 'OPERATIONAL',
      phone: '(479) 555-0155',
      website: 'https://southsidewash.example',
      reviewSnippets: ['Clean machines, owned by the same family for 18 years.'],
      reviewPublishDatesIso: ['2014-03-11T12:00:00Z', '2026-01-15T12:00:00Z'],
      source: 'google_places_live' as const,
      footprintOverride: {
        estimatedSqFt: 3100,
        roofAreaSqFt: 3500,
        buildingFormat: 'standalone' as const,
        buildingFormatReason: 'Standalone roof via Google Solar',
        reviewHistoryYears: 12,
        oldestReviewDateIso: '2014-03-11T12:00:00.000Z',
        reviewInactivityMonths: 2,
        webFootprintStatus: 'active_web_presence' as const,
        perplexitySummary: 'Established family-run standalone laundromat.',
        localMarketMentions: [],
      },
    },
  ];

  const allResult = await scoutTerritoryTargets(
    {
      query: 'Fayetteville, AR',
      radiusMiles: 30,
      filters: {
        buyerOverlapOnly: false,
        valueAddAgingOnly: false,
        highMultipleSbaOnly: false,
        archetype: 'all',
        competitionMode: 'all',
        longReviewHistoryOnly: false,
      },
      maxResults: 20,
    },
    {
      buyerSignalsOverride: fakeBuyerSignals,
      placesOverride: places,
      disableGeminiForTests: true,
    }
  );

  assert.equal(allResult.ok, true);
  assert.equal(allResult.targets.length, 3);
  const squeezed = allResult.targets.find((t) => t.placeId === 'place_squeezed');
  const legacy = allResult.targets.find((t) => t.placeId === 'place_legacy_monopoly');
  assert.ok(squeezed);
  assert.ok(legacy);
  assert.equal(squeezed.sellerArchetype, 'Squeezed Coin Operator');
  assert.equal(squeezed.competitionProfile, 'squeezed');
  assert.equal(squeezed.squeezedByRivalName, 'SpinZone Express Super Laundromat');
  assert.equal(legacy.sellerArchetype, 'Established Store — Long Review History');
  assert.equal(legacy.isLongReviewHistoryMatch, true);
  // Automated pipeline never fabricates ownership evidence.
  assert.equal(legacy.ownershipEvidence, null);
  assert.equal(squeezed.ownershipEvidence, null);

  // Filter strictly for Long Review History (real review-date evidence only)
  const longReviewHistoryOnly = await scoutTerritoryTargets(
    {
      query: 'Fayetteville, AR',
      radiusMiles: 30,
      filters: {
        buyerOverlapOnly: false,
        valueAddAgingOnly: false,
        highMultipleSbaOnly: false,
        archetype: 'all',
        competitionMode: 'all',
        longReviewHistoryOnly: true,
      },
      maxResults: 20,
    },
    {
      buyerSignalsOverride: fakeBuyerSignals,
      placesOverride: places,
      disableGeminiForTests: true,
    }
  );
  assert.equal(longReviewHistoryOnly.targets.length, 1);
  assert.equal(longReviewHistoryOnly.targets[0].placeId, 'place_legacy_monopoly');
});

test('Authenticated Deal Scout outreach persists sellerArchetype & evidenceTags and enforces rate limit', async () => {
  __resetDealScoutStoreForTests();
  const sentPayloads: Array<{ to: string; text: string; html: string }> = [];

  const app = express();
  app.use(express.json());
  app.use(
    '/api/broker',
    createDealScoutRouter({
      verifyAdmin: async () => ({
        authorized: true,
        uid: 'admin_nick',
        email: 'nick@washbizhub.com',
      }),
      maxOutreachPerHour: 1,
      sendEmailFn: async (params) => {
        sentPayloads.push({ to: params.to, text: params.text, html: params.html });
        return {
          id: 'em_test_1',
          templateKey: params.templateKey,
          to: params.to,
          subject: params.subject,
          status: 'sent',
          provider: 'resend',
          providerMessageId: 're_mock_123',
          errorMessage: '',
          metadataSummary: params.metadataSummary || '',
          createdAtIso: new Date().toISOString(),
        };
      },
    })
  );

  await withServer(app, async (baseUrl) => {
    const sendResp = await fetch(`${baseUrl}/api/broker/scout-outreach/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeName: 'Ozark Coin Laundry',
        storeAddress: '1240 N College Ave, Fayetteville, AR 72703',
        storeCity: 'Fayetteville',
        storeState: 'AR',
        ownerEmail: 'owner@ozarkcoin.example',
        templateType: 'buyer_demand_match',
        subject: 'Private inquiry for Ozark Coin Laundry',
        bodyText: 'Hi there, we have active buyers looking in Fayetteville right now.',
        exitScore: 88,
        sellerArchetype: 'Burned-Out Value-Add',
        triggerLabel: '2 Active GSE Buyers Within 30mi',
        evidenceTags: ['A+ Dirt (68% Renter) · C- Store', 'Broken washers/dryers'],
        bovLowUsd: 310_000,
        bovHighUsd: 430_000,
      }),
    });
    assert.equal(sendResp.status, 200);
    const sendJson = (await sendResp.json()) as {
      ok: boolean;
      lead: { id: string; stage: string; sellerArchetype: string; evidenceTags: string[] };
    };
    assert.equal(sendJson.ok, true);
    assert.equal(sendJson.lead.stage, 'Feeling-Out Sent');
    assert.equal(sendJson.lead.sellerArchetype, 'Burned-Out Value-Add');
    assert.equal(sendJson.lead.evidenceTags.length, 2);
    assert.match(sentPayloads[0].text, /STOP/i);

    const rateLimitedResp = await fetch(`${baseUrl}/api/broker/scout-outreach/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        storeName: 'Ozark Coin Laundry',
        storeAddress: '1240 N College Ave, Fayetteville, AR 72703',
        ownerEmail: 'owner2@ozarkcoin.example',
        templateType: 'market_multiple_bov',
        subject: '2026 market brief',
        bodyText: 'Hi there, sharing a confidential 2026 market valuation brief.',
      }),
    });
    assert.equal(rateLimitedResp.status, 429);

    const patchResp = await fetch(
      `${baseUrl}/api/broker/scout-leads/${encodeURIComponent(sendJson.lead.id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stage: 'Warm Reply',
          ownerContactNotes: 'Owner called back — open to confidential BOV call Tuesday.',
        }),
      }
    );
    assert.equal(patchResp.status, 200);
    const patchJson = (await patchResp.json()) as { lead: { stage: string } };
    assert.equal(patchJson.lead.stage, 'Warm Reply');

    // Ownership evidence: null by default, settable only via a real-source record
    const leadsBefore = (await (
      await fetch(`${baseUrl}/api/broker/scout-leads`)
    ).json()) as { leads: Array<{ id: string; ownershipEvidence: unknown }> };
    const savedLead = leadsBefore.leads.find((l) => l.id === sendJson.lead.id);
    assert.ok(savedLead);
    assert.equal(savedLead.ownershipEvidence, null);

    const evidenceResp = await fetch(
      `${baseUrl}/api/broker/scout-leads/${encodeURIComponent(sendJson.lead.id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownershipEvidence: {
            sourceType: 'deed_property_record',
            yearsOwned: 17,
            sourceNote: 'Washington County deed verified',
            verifiedAtIso: '2026-12-26T00:00:00.000Z',
          },
        }),
      }
    );
    assert.equal(evidenceResp.status, 200);
    const evidenceJson = (await evidenceResp.json()) as {
      lead: { ownershipEvidence: { sourceType: string; yearsOwned: number } | null };
    };
    assert.equal(evidenceJson.lead.ownershipEvidence?.sourceType, 'deed_property_record');
    assert.equal(evidenceJson.lead.ownershipEvidence?.yearsOwned, 17);

    const bogusEvidenceResp = await fetch(
      `${baseUrl}/api/broker/scout-leads/${encodeURIComponent(sendJson.lead.id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownershipEvidence: {
            sourceType: 'google_reviews',
            yearsOwned: 17,
            sourceNote: 'inferred',
            verifiedAtIso: '2026-12-26T00:00:00.000Z',
          },
        }),
      }
    );
    assert.equal(bogusEvidenceResp.status, 400);

    const delResp = await fetch(
      `${baseUrl}/api/broker/scout-leads/${encodeURIComponent(sendJson.lead.id)}`,
      { method: 'DELETE' }
    );
    assert.equal(delResp.status, 200);
  });
});
