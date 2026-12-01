import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import {
  CCF_TO_GALLONS,
  extractUsStateCode,
  runWaterBillRevenueAudit,
} from '../../shared/schemas/underwritingIntel.ts';
import {
  calculateDataConfidence,
  DATA_CONFIDENCE_DISCLAIMER,
  DATA_CONFIDENCE_MAX_PCT,
} from '../../shared/utils/confidenceMeter.ts';
import {
  clearEiaUtilityCache,
  fetchCommercialUtilityRates,
} from '../services/eiaUtilityService.ts';
import {
  clearCensusDemographicsCache,
  fetchTractDemographics,
} from '../services/censusService.ts';
import { createUnderwritingIntelRouter } from './underwritingIntel.ts';

async function startTestServer(router: express.Router): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const app = express();
  app.use(express.json());
  app.use('/api/intel', router);

  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new Error('Failed to bind ephemeral port.');
      }
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise<void>((res, rej) => {
            server.close((err) => (err ? rej(err) : res()));
          }),
      });
    });
  });
}

describe('Data Confidence / Accuracy Meter (45% -> 96% hard cap)', () => {
  it('progresses cleanly across all 5 tiers: 45% -> 62% -> 74% -> 88% -> 96%', () => {
    const base = calculateDataConfidence({
      hasAddressAndCleanbi: true,
    });
    assert.equal(base.totalPct, 45);
    assert.equal(base.tier, 'Listing Estimate');
    assert.equal(base.disclaimer, DATA_CONFIDENCE_DISCLAIMER);
    assert.equal(base.items.length, 5);
    assert.equal(base.items[0].verified, true);
    assert.equal(base.items[1].verified, false);

    const preUnderwritten = calculateDataConfidence({
      hasAddressAndCleanbi: true,
      hasFinancialsAndSbaTerms: true,
    });
    assert.equal(preUnderwritten.totalPct, 62);
    assert.equal(preUnderwritten.tier, 'Pre-Underwritten');

    const assetVerified = calculateDataConfidence({
      hasAddressAndCleanbi: true,
      hasFinancialsAndSbaTerms: true,
      hasExactMachineMix: true,
    });
    assert.equal(assetVerified.totalPct, 74);
    assert.equal(assetVerified.tier, 'Asset-Verified');

    const waterVerified = calculateDataConfidence({
      hasAddressAndCleanbi: true,
      hasFinancialsAndSbaTerms: true,
      hasExactMachineMix: true,
      hasWaterBillAudit: true,
    });
    assert.equal(waterVerified.totalPct, 88);
    assert.equal(waterVerified.tier, 'Water-Verified');

    const lenderReady = calculateDataConfidence({
      hasAddressAndCleanbi: true,
      hasFinancialsAndSbaTerms: true,
      hasExactMachineMix: true,
      hasWaterBillAudit: true,
      leaseAndTaxConfirmed: true,
    });
    assert.equal(lenderReady.totalPct, 96);
    assert.equal(lenderReady.totalPct, DATA_CONFIDENCE_MAX_PCT);
    assert.equal(lenderReady.tier, 'Lender-Ready');
    assert.ok(lenderReady.totalPct < 100, 'Confidence score must never reach 100%');
  });

  it('enforces the 96% hard cap even when every optional source is populated', () => {
    const full = calculateDataConfidence({
      hasAddressAndCleanbi: true,
      utilityRates: {
        state: 'TX',
        electricCentsPerKwh: 9.45,
        gasDollarsPerMcf: 7.82,
        period: '2025-02',
        source: 'eia_live',
        fetchedAt: new Date().toISOString(),
      },
      censusDemographics: {
        tractFips: '48113003101',
        renterOccupiedPct: 68.4,
        medianHouseholdIncome: 54200,
        avgHouseholdSize: 2.65,
        totalHousingUnits: 2150,
        vintage: 'ACS 5-Year 2023',
        source: 'census_acs_live',
      },
      hasFinancialsAndSbaTerms: true,
      hasExactMachineMix: true,
      hasWaterBillAudit: true,
      leaseAndTaxConfirmed: true,
    });
    assert.equal(full.totalPct, 96);
    assert.equal(full.tier, 'Lender-Ready');
    assert.equal(
      full.disclaimer,
      'Capped at 96% — 100% requires physical site inspection and certified bank appraisal.'
    );
  });
});

describe('Water-Bill Revenue Audit deterministic math & red-flag detection', () => {
  it('converts CCF to gallons using 1 CCF = 748.052 gal and verifies matching revenue', () => {
    // 100 CCF * 748.052 = 74,805.2 gallons
    // 74,805.2 / 22 gal/turn = 3,400.236 turns
    // 3,400.236 * $5.00 vend = $17,001.18 implied monthly revenue
    const result = runWaterBillRevenueAudit({
      monthlyWaterSpend: 1450,
      monthlyUsage: 100,
      unit: 'ccf',
      avgVendPrice: 5,
      avgGallonsPerTurn: 22,
      statedMonthlyRevenue: 17500,
    });

    assert.equal(result.monthlyGallons, Math.round(100 * CCF_TO_GALLONS * 100) / 100);
    assert.ok(Math.abs(result.impliedMonthlyTurns - 3400.2) < 0.2);
    assert.ok(Math.abs(result.impliedMonthlyRevenue - 17001.18) < 1);
    assert.equal(result.status, 'Verified');
    assert.ok(result.variancePct !== null && Math.abs(result.variancePct) <= 15);
  });

  it('flags >15% overstated seller revenue as Over-Stated Red Flag', () => {
    // 88,000 gal / 22 gal/turn = 4,000 turns * $4.50 = $18,000 implied
    // Stated $24,000 is +33.3% above water-implied -> Over-Stated Red Flag
    const result = runWaterBillRevenueAudit({
      monthlyWaterSpend: 1600,
      monthlyUsage: 88000,
      unit: 'gallons',
      avgVendPrice: 4.5,
      avgGallonsPerTurn: 22,
      statedMonthlyRevenue: 24000,
    });

    assert.equal(result.monthlyGallons, 88000);
    assert.equal(result.impliedMonthlyTurns, 4000);
    assert.equal(result.impliedMonthlyRevenue, 18000);
    assert.equal(result.status, 'Over-Stated Red Flag');
    assert.ok(result.variancePct !== null && result.variancePct > 15);
  });

  it('flags >15% below water-implied revenue as Under-Reported', () => {
    const result = runWaterBillRevenueAudit({
      monthlyWaterSpend: 2100,
      monthlyUsage: 110000,
      unit: 'gallons',
      avgVendPrice: 5.0,
      avgGallonsPerTurn: 22,
      statedMonthlyRevenue: 18000, // implied is $25,000 -> -28%
    });

    assert.equal(result.impliedMonthlyRevenue, 25000);
    assert.equal(result.status, 'Under-Reported');
    assert.ok(result.variancePct !== null && result.variancePct < -15);
  });

  it('extracts valid 2-letter US state codes from formatted addresses', () => {
    assert.equal(extractUsStateCode('2100 Ross Ave, Dallas, TX 75201, USA'), 'TX');
    assert.equal(extractUsStateCode('1450 Market St, San Francisco, CA 94102'), 'CA');
    assert.equal(extractUsStateCode('Austin, Texas'), 'TX');
    assert.equal(extractUsStateCode('ny'), 'NY');
    assert.equal(extractUsStateCode('London, UK'), null);
  });
});

describe('Underwriting Intel API routes — Fail-loud 503/400 & live parsing', () => {
  beforeEach(() => {
    clearEiaUtilityCache();
    clearCensusDemographicsCache();
  });

  it('fails loud with 503 when EIA_API_KEY is missing (never mocks rates)', async () => {
    const srv = await startTestServer(
      createUnderwritingIntelRouter({
        eiaOptions: () => ({ apiKey: '' }),
      })
    );
    try {
      const resp = await fetch(`${srv.baseUrl}/api/intel/utility-rates?state=TX`);
      assert.equal(resp.status, 503);
      const body = (await resp.json()) as { ok: boolean; error: string };
      assert.equal(body.ok, false);
      assert.match(body.error, /EIA_API_KEY/i);
    } finally {
      await srv.close();
    }
  });

  it('returns 400 for invalid state code on /api/intel/utility-rates', async () => {
    const srv = await startTestServer(
      createUnderwritingIntelRouter({
        eiaOptions: () => ({ apiKey: 'test-key' }),
      })
    );
    try {
      const resp = await fetch(`${srv.baseUrl}/api/intel/utility-rates?state=ZZ`);
      assert.equal(resp.status, 400);
      const body = (await resp.json()) as { ok: boolean; error: string };
      assert.equal(body.ok, false);
    } finally {
      await srv.close();
    }
  });

  it('fails loud with 503 when CENSUS_API_KEY is missing (never mocks demographics)', async () => {
    const srv = await startTestServer(
      createUnderwritingIntelRouter({
        censusOptions: () => ({ apiKey: '' }),
      })
    );
    try {
      const resp = await fetch(
        `${srv.baseUrl}/api/intel/demographics?lat=32.7767&lng=-96.7970`
      );
      assert.equal(resp.status, 503);
      const body = (await resp.json()) as { ok: boolean; error: string };
      assert.equal(body.ok, false);
      assert.match(body.error, /CENSUS_API_KEY/i);
    } finally {
      await srv.close();
    }
  });

  it('returns 400 for missing/invalid coordinates on /api/intel/demographics', async () => {
    const srv = await startTestServer(
      createUnderwritingIntelRouter({
        censusOptions: () => ({ apiKey: 'test-key' }),
      })
    );
    try {
      const resp = await fetch(`${srv.baseUrl}/api/intel/demographics?lat=abc&lng=-96.7`);
      assert.equal(resp.status, 400);
      const body = (await resp.json()) as { ok: boolean; error: string };
      assert.equal(body.ok, false);
    } finally {
      await srv.close();
    }
  });

  it('validates and computes POST /api/intel/water-audit via HTTP', async () => {
    const srv = await startTestServer(createUnderwritingIntelRouter());
    try {
      const badResp = await fetch(`${srv.baseUrl}/api/intel/water-audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthlyWaterSpend: 1200,
          monthlyUsage: -10,
          unit: 'ccf',
          avgVendPrice: 5,
          avgGallonsPerTurn: 22,
        }),
      });
      assert.equal(badResp.status, 400);

      const okResp = await fetch(`${srv.baseUrl}/api/intel/water-audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthlyWaterSpend: 1650,
          monthlyUsage: 120,
          unit: 'ccf',
          avgVendPrice: 5.25,
          avgGallonsPerTurn: 22,
          statedMonthlyRevenue: 29500,
        }),
      });
      assert.equal(okResp.status, 200);
      const payload = (await okResp.json()) as {
        ok: boolean;
        data: { status: string; monthlyGallons: number; impliedMonthlyRevenue: number };
      };
      assert.equal(payload.ok, true);
      assert.equal(payload.data.status, 'Over-Stated Red Flag');
      assert.ok(payload.data.monthlyGallons > 89000);
    } finally {
      await srv.close();
    }
  });

  it('parses EIA API v2 responses and serves subsequent requests from 24h cache', async () => {
    let fetchCalls = 0;
    const stubFetch: typeof fetch = async (input) => {
      fetchCalls += 1;
      const url = String(input);
      if (url.includes('electricity/retail-sales')) {
        return new Response(
          JSON.stringify({
            response: { data: [{ period: '2025-02', price: '10.42' }] },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          response: { data: [{ period: '2025-01', value: '8.75' }] },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const first = await fetchCommercialUtilityRates('tx', {
      apiKey: 'demo-eia-key',
      fetchImpl: stubFetch,
    });
    assert.equal(first.cached, false);
    assert.equal(first.data.state, 'TX');
    assert.equal(first.data.electricCentsPerKwh, 10.42);
    assert.equal(first.data.gasDollarsPerMcf, 8.75);
    assert.equal(first.data.period, '2025-02');
    assert.equal(first.data.source, 'eia_live');
    assert.equal(fetchCalls, 2);

    const second = await fetchCommercialUtilityRates('TX', {
      apiKey: 'demo-eia-key',
      fetchImpl: stubFetch,
    });
    assert.equal(second.cached, true);
    assert.equal(fetchCalls, 2);
  });

  it('resolves Census Geocoder + ACS 5-Year tract demographics and caches for 7 days', async () => {
    let fetchCalls = 0;
    const stubFetch: typeof fetch = async (input) => {
      fetchCalls += 1;
      const url = String(input);
      if (url.includes('geocoding.geo.census.gov')) {
        return new Response(
          JSON.stringify({
            result: {
              geographies: {
                'Census Tracts': [
                  {
                    STATE: '48',
                    COUNTY: '113',
                    TRACT: '003101',
                    GEOID: '48113003101',
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify([
          ['B25003_001E', 'B25003_003E', 'B19013_001E', 'B25010_001E', 'state', 'county', 'tract'],
          ['2000', '1360', '58400', '2.54', '48', '113', '003101'],
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const first = await fetchTractDemographics(32.7767, -96.797, {
      apiKey: 'demo-census-key',
      fetchImpl: stubFetch,
    });
    assert.equal(first.cached, false);
    assert.equal(first.data.tractFips, '48113003101');
    assert.equal(first.data.renterOccupiedPct, 68);
    assert.equal(first.data.medianHouseholdIncome, 58400);
    assert.equal(first.data.avgHouseholdSize, 2.54);
    assert.equal(first.data.totalHousingUnits, 2000);
    assert.equal(first.data.source, 'census_acs_live');
    assert.equal(fetchCalls, 2);

    const second = await fetchTractDemographics(32.7767, -96.797, {
      apiKey: 'demo-census-key',
      fetchImpl: stubFetch,
    });
    assert.equal(second.cached, true);
    // Geocoder resolves tract FIPS (1 call), then ACS skips network via 7-day cache
    assert.equal(fetchCalls, 3);
  });
});
