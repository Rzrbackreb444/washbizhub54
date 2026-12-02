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

  return router;
}
