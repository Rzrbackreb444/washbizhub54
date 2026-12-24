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
  computeEiaStartMonth,
  fetchCommercialUtilityRates,
  warmAllStatesEiaCache,
} from '../services/eiaUtilityService.ts';
import { US_STATE_CODES } from '../../shared/schemas/underwritingIntel.ts';
import { getEiaStateBaseline } from '../../shared/data/eiaStateBaselines.ts';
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

  it('returns 94% Lender-Ready for fully verified hybrid showcase and dynamically drops for coin_unverified cash', () => {
    const verifiedHybrid = calculateDataConfidence({
      hasAddressAndCleanbi: true,
      hasFinancialsAndSbaTerms: true,
      hasExactMachineMix: true,
      hasWaterBillAudit: true,
      leaseAndTaxConfirmed: true,
      booksVerification: 'hybrid',
    });
    assert.equal(verifiedHybrid.totalPct, 94);
    assert.equal(verifiedHybrid.tier, 'Lender-Ready');

    const unverifiedCash = calculateDataConfidence({
      hasAddressAndCleanbi: true,
      hasFinancialsAndSbaTerms: true,
      hasExactMachineMix: true,
      hasWaterBillAudit: true,
      leaseAndTaxConfirmed: true,
      booksVerification: 'coin_unverified',
    });
    assert.equal(unverifiedCash.totalPct, 76);
    assert.equal(unverifiedCash.tier, 'Asset-Verified');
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
    // Counts geocoder + ACS data calls only. The ACS vintage probe (keyless variables
    // endpoint, cached 12h process-wide) is counted separately because an earlier test
    // in this process may already have resolved it.
    let fetchCalls = 0;
    const stubFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/variables/')) {
        return new Response('{"name":"B01003_001E"}', { status: 200 });
      }
      fetchCalls += 1;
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

  it('includes a start=YYYY-MM window on EIA v2 requests to avoid full-history timeouts', async () => {
    const requestedUrls: string[] = [];
    const fixedNow = Date.UTC(2026, 11, 1); // 2026-12-01
    const expectedStart = computeEiaStartMonth(fixedNow, 18); // 2025-06
    assert.equal(expectedStart, '2025-06');

    const stubFetch: typeof fetch = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('electricity/retail-sales')) {
        return new Response(
          JSON.stringify({ response: { data: [{ period: '2026-09', price: '11.92' }] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ response: { data: [{ period: '2026-08', value: '10.85' }] } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const res = await fetchCommercialUtilityRates('PA', {
      apiKey: 'demo-eia-key',
      fetchImpl: stubFetch,
      nowMs: fixedNow,
    });
    assert.equal(res.data.source, 'eia_live');
    assert.equal(requestedUrls.length, 2);
    for (const u of requestedUrls) {
      assert.match(u, /start=2025-06/, `Expected start=2025-06 in URL: ${u}`);
    }
  });

  it('salvages partial live EIA data when gas times out but electric succeeds', async () => {
    const stubFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('electricity/retail-sales')) {
        return new Response(
          JSON.stringify({ response: { data: [{ period: '2026-09', price: '12.14' }] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const abortErr = new Error('The operation was aborted.');
      abortErr.name = 'AbortError';
      throw abortErr;
    };

    const res = await fetchCommercialUtilityRates('PA', {
      apiKey: 'demo-eia-key',
      fetchImpl: stubFetch,
      retryDelayMs: 0,
      timeoutMs: 250,
    });

    const paBaseline = getEiaStateBaseline('PA');
    assert.equal(res.data.state, 'PA');
    assert.equal(res.data.source, 'eia_partial_live');
    assert.equal(res.data.electricSource, 'eia_live');
    assert.equal(res.data.gasSource, 'eia_published_baseline');
    assert.equal(res.data.electricCentsPerKwh, 12.14);
    assert.equal(res.data.gasDollarsPerMcf, paBaseline.gasDollarsPerMcf);
    assert.ok(res.data.fallbackNote && res.data.fallbackNote.length > 10);
  });

  it('falls back transparently to published EIA state baseline when both feeds time out (never blank)', async () => {
    const stubFetch: typeof fetch = async () => {
      const abortErr = new Error('The operation was aborted.');
      abortErr.name = 'AbortError';
      throw abortErr;
    };

    const srv = await startTestServer(
      createUnderwritingIntelRouter({
        eiaOptions: () => ({
          apiKey: 'demo-eia-key',
          fetchImpl: stubFetch,
          retryDelayMs: 0,
          timeoutMs: 250,
        }),
      })
    );
    try {
      const resp = await fetch(`${srv.baseUrl}/api/intel/utility-rates?state=PA`);
      assert.equal(resp.status, 200);
      assert.equal(resp.headers.get('x-eia-source'), 'eia_published_baseline');
      const body = (await resp.json()) as {
        ok: boolean;
        data: {
          state: string;
          source: string;
          electricCentsPerKwh: number;
          gasDollarsPerMcf: number;
          fallbackNote?: string;
        };
      };
      const paBaseline = getEiaStateBaseline('PA');
      assert.equal(body.ok, true);
      assert.equal(body.data.state, 'PA');
      assert.equal(body.data.source, 'eia_published_baseline');
      assert.equal(body.data.electricCentsPerKwh, paBaseline.electricCentsPerKwh);
      assert.equal(body.data.gasDollarsPerMcf, paBaseline.gasDollarsPerMcf);
      assert.match(body.data.fallbackNote ?? '', /timed out/i);
    } finally {
      await srv.close();
    }
  });

  it('serves stale-while-revalidate live EIA cache if upstream fails after 24h expiry', async () => {
    const t0 = Date.UTC(2026, 10, 1);
    const liveStub: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('electricity/retail-sales')) {
        return new Response(
          JSON.stringify({ response: { data: [{ period: '2026-08', price: '11.44' }] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ response: { data: [{ period: '2026-08', value: '10.12' }] } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const first = await fetchCommercialUtilityRates('PA', {
      apiKey: 'demo-eia-key',
      fetchImpl: liveStub,
      nowMs: t0,
    });
    assert.equal(first.data.source, 'eia_live');
    assert.equal(first.data.electricCentsPerKwh, 11.44);

    // 48 hours later (past 24h fresh TTL, within 30d stale TTL), upstream returns 503
    const t1 = t0 + 48 * 60 * 60 * 1000;
    const outageStub: typeof fetch = async () =>
      new Response(JSON.stringify({ error: 'EIA overloaded' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });

    const stale = await fetchCommercialUtilityRates('PA', {
      apiKey: 'demo-eia-key',
      fetchImpl: outageStub,
      nowMs: t1,
      retryDelayMs: 0,
    });
    assert.equal(stale.cached, true);
    assert.equal(stale.data.source, 'eia_cached_stale');
    assert.equal(stale.data.electricCentsPerKwh, 11.44);
    assert.equal(stale.data.gasDollarsPerMcf, 10.12);
    assert.ok(stale.data.fallbackNote);
  });

  it('pre-warms multiple states in 2 bulk EIA API v2 calls and serves them from instant cache', async () => {
    let calls = 0;
    const bulkStub: typeof fetch = async (input) => {
      calls += 1;
      const url = String(input);
      if (url.includes('electricity/retail-sales')) {
        return new Response(
          JSON.stringify({
            response: {
              data: [
                { period: '2026-09', stateid: 'PA', price: '11.88' },
                { period: '2026-09', stateid: 'TX', price: '9.21' },
                { period: '2026-08', stateid: 'PA', price: '11.50' },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          response: {
            data: [
              { period: '2026-09', duoarea: 'SPA', value: '10.65' },
              { period: '2026-09', duoarea: 'STX', value: '8.44' },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const warmRes = await warmAllStatesEiaCache({
      apiKey: 'demo-eia-key',
      fetchImpl: bulkStub,
      retryDelayMs: 0,
    });
    assert.equal(warmRes.warmedStates, 2);
    assert.equal(calls, 2);

    // Subsequent PA lookup hits warm cache with ZERO network calls
    const pa = await fetchCommercialUtilityRates('PA', {
      apiKey: 'demo-eia-key',
      fetchImpl: bulkStub,
    });
    assert.equal(pa.cached, true);
    assert.equal(pa.data.source, 'eia_live');
    assert.equal(pa.data.electricCentsPerKwh, 11.88);
    assert.equal(pa.data.gasDollarsPerMcf, 10.65);
    assert.equal(calls, 2);

    // Verify every US state + DC has a valid positive published baseline
    for (const code of US_STATE_CODES) {
      const b = getEiaStateBaseline(code);
      assert.ok(b.electricCentsPerKwh > 0 && b.gasDollarsPerMcf > 0, `Invalid baseline for ${code}`);
    }
  });

  it('opens a short circuit breaker on full EIA outage for instant fallback, and probes live on forceRefresh', async () => {
    const t0 = Date.UTC(2026, 11, 1, 12, 0, 0);
    let upstreamCalls = 0;
    let shouldSucceed = false;

    const flakyStub: typeof fetch = async (input) => {
      upstreamCalls += 1;
      if (!shouldSucceed) {
        const abortErr = new Error('The operation was aborted.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      const url = String(input);
      if (url.includes('electricity/retail-sales')) {
        return new Response(
          JSON.stringify({ response: { data: [{ period: '2026-09', price: '13.74' }] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ response: { data: [{ period: '2026-09', value: '16.32' }] } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    // 1. First outage call hits upstream and trips circuit breaker
    const first = await fetchCommercialUtilityRates('PA', {
      apiKey: 'demo-eia-key',
      fetchImpl: flakyStub,
      nowMs: t0,
      retryDelayMs: 0,
      timeoutMs: 100,
    });
    assert.equal(first.data.source, 'eia_published_baseline');
    const callsAfterOutage = upstreamCalls;
    assert.ok(callsAfterOutage >= 2);

    // 2. Subsequent state lookup 10s later short-circuits instantly with 0 upstream calls
    const fastFallback = await fetchCommercialUtilityRates('TX', {
      apiKey: 'demo-eia-key',
      fetchImpl: flakyStub,
      nowMs: t0 + 10_000,
      retryDelayMs: 0,
      timeoutMs: 100,
    });
    assert.equal(fastFallback.data.state, 'TX');
    assert.equal(fastFallback.data.source, 'eia_published_baseline');
    assert.equal(upstreamCalls, callsAfterOutage);

    // 3. Explicit forceRefresh bypasses open circuit, recovers live EIA, and closes circuit
    shouldSucceed = true;
    const recovered = await fetchCommercialUtilityRates('PA', {
      apiKey: 'demo-eia-key',
      fetchImpl: flakyStub,
      nowMs: t0 + 15_000,
      forceRefresh: true,
      retryDelayMs: 0,
      timeoutMs: 100,
    });
    assert.equal(recovered.data.source, 'eia_live');
    assert.equal(recovered.data.electricCentsPerKwh, 13.74);
    assert.equal(recovered.data.gasDollarsPerMcf, 16.32);
    assert.equal(upstreamCalls, callsAfterOutage + 2);
  });

  it('handles upstream EIA HTTP 403 cleanly via published baseline without exposing raw HTTP 403 text', async () => {
    clearEiaUtilityCache();
    let calls = 0;
    const forbiddenStub: typeof fetch = async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: 'API key invalid or forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const res = await fetchCommercialUtilityRates('IL', {
      apiKey: 'demo-restricted-key',
      fetchImpl: forbiddenStub,
      nowMs: Date.UTC(2026, 11, 2, 12, 0, 0),
      retryDelayMs: 0,
      timeoutMs: 500,
    });

    assert.equal(calls, 2, 'Should not retry HTTP 403 feeds unnecessarily');
    assert.equal(res.data.state, 'IL');
    assert.equal(res.data.source, 'eia_published_baseline');
    assert.ok(res.data.electricCentsPerKwh > 0);
    assert.ok(res.data.gasDollarsPerMcf > 0);
    assert.ok(res.data.fallbackNote && /restricted/i.test(res.data.fallbackNote));
    assert.ok(!/HTTP 403/i.test(res.data.fallbackNote ?? ''));
  });
});

