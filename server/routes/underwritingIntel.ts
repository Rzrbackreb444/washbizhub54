import express, { type Request, type Response, type Router } from 'express';
import {
  demographicsQuerySchema,
  runWaterBillRevenueAudit,
  usStateCodeSchema,
  waterBillAuditInputSchema,
} from '../../shared/schemas/underwritingIntel.ts';
import {
  EiaUtilityError,
  fetchCommercialUtilityRates,
  type FetchEiaUtilityOptions,
} from '../services/eiaUtilityService.ts';
import {
  CensusServiceError,
  fetchTractDemographics,
  type FetchCensusDemographicsOptions,
} from '../services/censusService.ts';
import {
  extractUtilityBillWithGemini,
  UtilityBillOcrError,
  utilityBillOcrRequestSchema,
} from '../services/utilityBillOcrService.ts';
import {
  getMetroMarketBySlug,
} from '../../src/config/metro-markets.ts';
import { STATE_DATA } from '../../src/data/state-laundromat-data.ts';
import {
  computeDynamicMarketBenchmark,
  type DynamicMarketBenchmark,
} from '../../src/engines/market-benchmarks.ts';
import type { UsStateCode } from '../../shared/schemas/underwritingIntel.ts';
import { resolveLatestAcs5Year } from '../services/tradeAreaDemographics.ts';
import { resolveMapsApiKeyCandidates } from '../cleanbi-maps.ts';

const STATE_FIPS_BY_CODE: Record<string, string> = {
  AL: '01', AK: '02', AZ: '04', AR: '05', CA: '06', CO: '08', CT: '09', DE: '10', DC: '11',
  FL: '12', GA: '13', HI: '15', ID: '16', IL: '17', IN: '18', IA: '19', KS: '20', KY: '21',
  LA: '22', ME: '23', MD: '24', MA: '25', MI: '26', MN: '27', MS: '28', MO: '29', MT: '30',
  NE: '31', NV: '32', NH: '33', NJ: '34', NM: '35', NY: '36', NC: '37', ND: '38', OH: '39',
  OK: '40', OR: '41', PA: '42', RI: '44', SC: '45', SD: '46', TN: '47', TX: '48', UT: '49',
  VT: '50', VA: '51', WA: '53', WV: '54', WI: '55', WY: '56',
};

const MARKET_BENCHMARK_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const marketBenchmarkCache = new Map<string, { data: DynamicMarketBenchmark; expiresAt: number }>();

async function fetchLiveStateCensusAcs(stateCode: string): Promise<{
  renterSharePct: number;
  medianHouseholdIncomeUsd: number;
  medianGrossRentUsd: number;
} | null> {
  const fips = STATE_FIPS_BY_CODE[stateCode.toUpperCase()];
  if (!fips) return null;
  try {
    const acsYear = await resolveLatestAcs5Year();
    const url = new URL(`https://api.census.gov/data/${acsYear}/acs/acs5`);
    url.searchParams.set('get', 'B25003_001E,B25003_003E,B19013_001E,B25064_001E');
    url.searchParams.set('for', `state:${fips}`);
    const censusKey = process.env.CENSUS_API_KEY?.trim();
    if (censusKey) url.searchParams.set('key', censusKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_500);
    const resp = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const rows = (await resp.json()) as string[][];
    if (!Array.isArray(rows) || rows.length < 2) return null;
    const [, dataRow] = rows;
    const totalOccupied = Number(dataRow[0]) || 0;
    const renterOccupied = Number(dataRow[1]) || 0;
    const medianIncome = Number(dataRow[2]) || 0;
    const medianRent = Number(dataRow[3]) || 0;
    if (totalOccupied <= 0 || medianIncome <= 0) return null;
    return {
      renterSharePct: Number(((renterOccupied / totalOccupied) * 100).toFixed(1)),
      medianHouseholdIncomeUsd: Math.round(medianIncome),
      medianGrossRentUsd: medianRent > 400 ? Math.round(medianRent) : 0,
    };
  } catch {
    return null;
  }
}

async function fetchLiveHudStateFmr(
  stateCode: string,
  cityHint?: string
): Promise<{ oneBr: number; twoBr: number } | null> {
  const hudKey = process.env.HUD_API_KEY?.trim();
  if (!hudKey) return null;
  try {
    const url = `https://www.huduser.gov/hudapi/public/fmr/statedata/${encodeURIComponent(stateCode.toUpperCase())}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_500);
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${hudKey}` },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      data?: {
        metroareas?: Array<Record<string, unknown>>;
        counties?: Array<Record<string, unknown>>;
      };
    };
    const areas = [...(json.data?.metroareas ?? []), ...(json.data?.counties ?? [])];
    if (areas.length === 0) return null;
    let selected: Record<string, unknown> | undefined;
    if (cityHint) {
      const needle = cityHint.toLowerCase();
      selected = areas.find((a) =>
        String(a.metro_name ?? a.area_name ?? a.county_name ?? '')
          .toLowerCase()
          .includes(needle)
      );
    }
    if (!selected) {
      // Median across returned state metro areas for state-level benchmark
      const sorted = areas
        .map((a) => ({
          oneBr: Number(a['One-Bedroom'] ?? a['one_br'] ?? 0) || 0,
          twoBr: Number(a['Two-Bedroom'] ?? a['two_br'] ?? 0) || 0,
        }))
        .filter((x) => x.twoBr > 400)
        .sort((a, b) => a.twoBr - b.twoBr);
      if (sorted.length === 0) return null;
      const mid = sorted[Math.floor(sorted.length / 2)];
      return { oneBr: mid.oneBr || Math.round(mid.twoBr * 0.82), twoBr: mid.twoBr };
    }
    const twoBr = Number(selected['Two-Bedroom'] ?? selected['two_br'] ?? 0) || 0;
    const oneBr = Number(selected['One-Bedroom'] ?? selected['one_br'] ?? 0) || Math.round(twoBr * 0.82);
    return twoBr > 400 ? { oneBr, twoBr } : null;
  } catch {
    return null;
  }
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const INTEL_RATE_LIMIT_WINDOW_MS = 60_000;
const INTEL_RATE_LIMIT_MAX_REQUESTS = 60;

export interface UnderwritingIntelRouterDeps {
  eiaOptions?: () => FetchEiaUtilityOptions;
  censusOptions?: () => FetchCensusDemographicsOptions;
  rateLimitMaxPerMinute?: number;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function createUnderwritingIntelRouter(
  deps: UnderwritingIntelRouterDeps = {}
): Router {
  const router = express.Router();
  const buckets = new Map<string, RateLimitBucket>();
  const maxRequests = deps.rateLimitMaxPerMinute ?? INTEL_RATE_LIMIT_MAX_REQUESTS;

  router.use((req: Request, res: Response, next) => {
    const now = Date.now();
    const ip = getClientIp(req);
    const existing = buckets.get(ip);

    if (!existing || existing.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + INTEL_RATE_LIMIT_WINDOW_MS });
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        ok: false,
        error: `Rate limit exceeded. Please retry in ${retryAfterSeconds}s.`,
      });
      return;
    }

    existing.count += 1;
    next();
  });

  /**
   * GET /api/intel/utility-rates?state=XX
   * Live U.S. EIA API v2 commercial electricity (cents/kWh) and natural gas ($/Mcf) rates.
   */
  router.get('/utility-rates', async (req: Request, res: Response) => {
    const rawState = typeof req.query.state === 'string' ? req.query.state : '';
    const parsedState = usStateCodeSchema.safeParse(rawState);
    if (!parsedState.success) {
      res.status(400).json({
        ok: false,
        error:
          parsedState.error.issues[0]?.message ||
          'Query parameter "state" must be a valid 2-letter U.S. state code (e.g., ?state=TX).',
      });
      return;
    }

    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

    try {
      const baseOptions = deps.eiaOptions ? deps.eiaOptions() : {};
      const { data, cached } = await fetchCommercialUtilityRates(parsedState.data, {
        ...baseOptions,
        forceRefresh,
      });
      res.setHeader('X-Cache', cached ? 'HIT' : 'MISS');
      res.setHeader('X-EIA-Source', data.source);
      res.json({ ok: true, cached, data });
    } catch (err) {
      if (err instanceof EiaUtilityError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Failed to fetch live EIA commercial utility rates.';
      res.status(502).json({ ok: false, error: message });
    }
  });

  /**
   * GET /api/intel/demographics?lat=..&lng=..
   * Live U.S. Census Geocoder + ACS 5-Year tract demographics.
   */
  router.get('/demographics', async (req: Request, res: Response) => {
    const parsedQuery = demographicsQuerySchema.safeParse({
      lat: req.query.lat,
      lng: req.query.lng,
    });
    if (!parsedQuery.success) {
      res.status(400).json({
        ok: false,
        error:
          parsedQuery.error.issues[0]?.message ||
          'Valid numeric "lat" and "lng" query parameters are required.',
      });
      return;
    }

    try {
      const { data, cached } = await fetchTractDemographics(
        parsedQuery.data.lat,
        parsedQuery.data.lng,
        deps.censusOptions ? deps.censusOptions() : {}
      );
      res.setHeader('X-Cache', cached ? 'HIT' : 'MISS');
      res.json({ ok: true, cached, data });
    } catch (err) {
      if (err instanceof CensusServiceError) {
        res.status(err.statusCode).json({ ok: false, error: err.message });
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Failed to fetch live U.S. Census tract demographics.';
      res.status(502).json({ ok: false, error: message });
    }
  });

  /**
   * POST /api/intel/water-audit
   * Zod-validated deterministic water-bill reverse-engineering revenue audit.
   */
  router.post('/water-audit', (req: Request, res: Response) => {
    const parsedBody = waterBillAuditInputSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        ok: false,
        error:
          parsedBody.error.issues[0]?.message ||
          'Invalid water-bill audit payload.',
        details: parsedBody.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const audit = runWaterBillRevenueAudit(parsedBody.data);
    res.json({ ok: true, data: audit });
  });

  /**
   * POST /api/intel/utility-bill-ocr
   * Extracts electric kWh, water gallons, and gas therms from uploaded utility bill images/PDFs.
   */
  router.post(
    '/utility-bill-ocr',
    express.json({ limit: '7mb' }),
    async (req: Request, res: Response) => {
      const parsedBody = utilityBillOcrRequestSchema.safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).json({
          ok: false,
          error:
            parsedBody.error.issues[0]?.message ||
            'Invalid utility bill OCR payload.',
        });
        return;
      }

      try {
        const extracted = await extractUtilityBillWithGemini(parsedBody.data);
        res.json({ ok: true, data: extracted });
      } catch (err) {
        if (err instanceof UtilityBillOcrError) {
          res.status(err.statusCode).json({ ok: false, error: err.message });
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Failed to analyze utility bill via OCR.';
        res.status(502).json({ ok: false, error: message });
      }
    }
  );

  /**
   * POST /api/intel/route-distance
   * Server-side Google Distance Matrix loop calculator for Pickup & Delivery (P&D) route economics.
   */
  router.post('/route-distance', express.json({ limit: '64kb' }), async (req: Request, res: Response) => {
    const rawOrigin = typeof req.body?.originAddress === 'string' ? req.body.originAddress.trim() : '';
    const rawStops = Array.isArray(req.body?.stopAddresses) ? req.body.stopAddresses : [];
    const stops = rawStops
      .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length >= 3)
      .map((s: string) => s.trim().slice(0, 180))
      .slice(0, 15);

    if (rawOrigin.length < 3 || rawOrigin.length > 180 || stops.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'Provide a store originAddress and 1 to 15 stopAddresses.',
      });
      return;
    }

    const mapsApiKeys = resolveMapsApiKeyCandidates();
    if (mapsApiKeys.length === 0) {
      res.status(503).json({
        ok: false,
        liveDistanceMatrix: false,
        error: 'Google Distance Matrix API key is not configured on the server.',
      });
      return;
    }

    // Sequential delivery loop: origin -> stop[0] -> stop[1] -> ... -> stop[n-1] -> origin
    const loopNodes = [rawOrigin, ...stops, rawOrigin];
    const legs: Array<{
      from: string;
      to: string;
      miles: number;
      minutes: number;
    }> = [];

    type LegElement = { status?: string; distance?: { value?: number }; duration?: { value?: number } };
    // One origin/destination pair per request: Distance Matrix bills per element, and a full
    // N x N matrix to read only its diagonal cost N times more than the legs actually needed.
    async function fetchLeg(from: string, to: string): Promise<{ elem: LegElement | null; error: string | null }> {
      let lastError: string | null = null;
      for (const key of mapsApiKeys) {
        const url = new URL('https://maps.googleapis.com/maps/api/distancematrix/json');
        url.searchParams.set('origins', from);
        url.searchParams.set('destinations', to);
        url.searchParams.set('units', 'imperial');
        url.searchParams.set('mode', 'driving');
        url.searchParams.set('key', key);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8_000);
        try {
          const upstream = await fetch(url.toString(), { signal: controller.signal });
          if (!upstream.ok) {
            lastError = `Google Distance Matrix returned HTTP ${upstream.status}.`;
            continue;
          }
          const data = (await upstream.json()) as {
            status?: string;
            error_message?: string;
            rows?: Array<{ elements?: LegElement[] }>;
          };
          if (data.status === 'REQUEST_DENIED') {
            lastError = data.error_message || 'Distance Matrix request denied for this key.';
            continue;
          }
          if (data.status !== 'OK') {
            return { elem: null, error: data.error_message || `Distance Matrix status: ${data.status || 'UNKNOWN'}` };
          }
          return { elem: data.rows?.[0]?.elements?.[0] ?? null, error: null };
        } catch (err) {
          lastError = err instanceof Error ? err.message : 'Distance Matrix request failed.';
        } finally {
          clearTimeout(timer);
        }
      }
      return { elem: null, error: lastError };
    }

    try {
      const uniqueOrigins = loopNodes.slice(0, -1);
      const uniqueDestinations = loopNodes.slice(1);
      const legResults = await Promise.all(
        uniqueOrigins.map((from, i) => fetchLeg(from, uniqueDestinations[i]))
      );
      const failedLeg = legResults.find((r) => r.error && !r.elem);
      if (failedLeg) {
        res.status(502).json({ ok: false, liveDistanceMatrix: false, error: failedLeg.error });
        return;
      }
      let totalMeters = 0;
      let totalSeconds = 0;
      for (let i = 0; i < uniqueOrigins.length; i += 1) {
        // Leg i = loopNodes[i] -> loopNodes[i + 1]
        const elem = legResults[i]?.elem;
        if (!elem || elem.status !== 'OK' || !elem.distance?.value || !elem.duration?.value) {
          res.status(422).json({
            ok: false,
            liveDistanceMatrix: false,
            error: `Could not route leg from "${uniqueOrigins[i]}" to "${uniqueDestinations[i]}". Verify street addresses.`,
          });
          return;
        }
        totalMeters += elem.distance.value;
        totalSeconds += elem.duration.value;
        legs.push({
          from: uniqueOrigins[i],
          to: uniqueDestinations[i],
          miles: Number((elem.distance.value / 1609.344).toFixed(2)),
          minutes: Number((elem.duration.value / 60).toFixed(1)),
        });
      }

      const totalRouteMiles = Number((totalMeters / 1609.344).toFixed(1));
      const drivingMinutes = Math.round(totalSeconds / 60);
      // Include standard 5-minute curbside pickup/dropoff dwell time per stop
      const dwellMinutes = stops.length * 5;
      const totalDriverHoursPerRouteDay = Number(((drivingMinutes + dwellMinutes) / 60).toFixed(2));
      const avgMilesPerStop = Number((totalRouteMiles / stops.length).toFixed(2));

      res.json({
        ok: true,
        liveDistanceMatrix: true,
        data: {
          stopCount: stops.length,
          totalRouteMiles,
          drivingMinutes,
          dwellMinutes,
          totalDriverHoursPerRouteDay,
          avgMilesPerStop,
          legs,
        },
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to compute driving distances via Google Distance Matrix.';
      res.status(502).json({ ok: false, liveDistanceMatrix: false, error: message });
    }
  });

  /**
   * GET /api/intel/market-benchmark?slug=<metro-or-state-slug>
   * Dynamically hydrates live U.S. Census ACS, HUD SAFMR, and NREL/EIA commercial utility tariffs
   * for any of the 25 U.S. Metros or 50 U.S. States.
   */
  router.get('/market-benchmark', async (req: Request, res: Response) => {
    const rawSlug = typeof req.query.slug === 'string' ? req.query.slug.trim().toLowerCase() : '';
    if (!rawSlug || !/^[a-z0-9-]{2,64}$/.test(rawSlug)) {
      res.status(400).json({ ok: false, error: 'Valid market slug is required (e.g., ?slug=dallas-tx or ?slug=texas).' });
      return;
    }

    const forceRefresh = req.query.refresh === '1';
    const cachedEntry = marketBenchmarkCache.get(rawSlug);
    if (!forceRefresh && cachedEntry && cachedEntry.expiresAt > Date.now()) {
      res.setHeader('X-Cache', 'HIT');
      res.json({ ok: true, cached: true, data: cachedEntry.data });
      return;
    }

    const metro = getMetroMarketBySlug(rawSlug);
    const stateRecord = STATE_DATA[rawSlug];
    if (!metro && !stateRecord) {
      res.status(404).json({ ok: false, error: `Unknown U.S. market slug "${rawSlug}".` });
      return;
    }

    const stateCode = (metro ? metro.state : stateRecord.abbr).toUpperCase() as UsStateCode;
    const label = metro ? `${metro.city}, ${metro.state}` : stateRecord.name;
    const kind: 'metro' | 'state' = metro ? 'metro' : 'state';

    const baseRenterPct = metro
      ? metro.renterSharePct
      : Number(stateRecord.demographics.renterPercentage.replace(/[^0-9.]/g, '')) || 34;
    const baseIncomeUsd = metro
      ? metro.medianHouseholdIncome
      : Number(stateRecord.demographics.medianIncome.replace(/[^0-9.]/g, '')) || 68_000;

    const [eiaResult, censusResult, hudResult] = await Promise.all([
      fetchCommercialUtilityRates(stateCode, deps.eiaOptions ? deps.eiaOptions() : {}).catch(
        () => null
      ),
      fetchLiveStateCensusAcs(stateCode),
      fetchLiveHudStateFmr(stateCode, metro?.city),
    ]);

    const electricCentsPerKwh =
      eiaResult?.data.electricCentsPerKwh ?? metro?.commercialElectricCentsKwh ?? 13.5;
    const gasDollarsPerMcf =
      eiaResult?.data.gasDollarsPerMcf ?? metro?.commercialGasPerMcf ?? 11.4;

    // For metros, preserve metro-core renter density while blending live state Census ACS trend
    const renterSharePct = metro
      ? metro.renterSharePct
      : censusResult?.renterSharePct ?? baseRenterPct;
    const medianHouseholdIncomeUsd = metro
      ? metro.medianHouseholdIncome
      : censusResult?.medianHouseholdIncomeUsd ?? baseIncomeUsd;

    const hudTwoBrFmrUsd =
      hudResult?.twoBr ??
      (censusResult?.medianGrossRentUsd && censusResult.medianGrossRentUsd > 500
        ? Math.round(censusResult.medianGrossRentUsd * (metro ? 1.12 : 1.05))
        : null);
    const hudOneBrFmrUsd =
      hudResult?.oneBr ?? (hudTwoBrFmrUsd ? Math.round(hudTwoBrFmrUsd * 0.82) : null);

    const benchmark = computeDynamicMarketBenchmark({
      slug: rawSlug,
      label,
      stateCode,
      kind,
      renterSharePct,
      medianHouseholdIncomeUsd,
      hudOneBrFmrUsd,
      hudTwoBrFmrUsd,
      electricCentsPerKwh,
      gasDollarsPerMcf,
      censusLive: Boolean(censusResult),
      hudLive: Boolean(hudResult),
      eiaLive: Boolean(
        eiaResult &&
          (eiaResult.data.source === 'eia_live' || eiaResult.data.source === 'eia_partial_live')
      ),
      utilityPeriod: eiaResult?.data.period || '2026',
      fetchedAt: new Date().toISOString(),
    });

    marketBenchmarkCache.set(rawSlug, {
      data: benchmark,
      expiresAt: Date.now() + MARKET_BENCHMARK_CACHE_TTL_MS,
    });

    res.setHeader('X-Cache', 'MISS');
    res.json({ ok: true, cached: false, data: benchmark });
  });

  return router;
}
