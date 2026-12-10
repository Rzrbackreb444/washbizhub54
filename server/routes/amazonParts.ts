import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  getAmazonCreatorsStatus,
  getAmazonItemsViaCreatorsApi,
  searchAmazonPartsViaCreatorsApi,
  SUPERSTORE_CACHE_TTL_MS,
  type AmazonCreatorsProduct,
} from '../services/amazon-creators-api.ts';
import {
  buildAmazonMultiItemCartUrl,
  getSuperstoreDepartmentById,
  getSuperstoreKitById,
} from '../../src/config/superstore-catalog.ts';

const partsSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2, 'Search query must be at least 2 characters')
    .max(120, 'Search query is too long'),
  brand: z.string().trim().max(48).optional(),
  partNumber: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(10).optional().default(3),
  page: z.coerce.number().int().min(1).max(5).optional().default(1),
});

const superstoreQuerySchema = z.object({
  dept: z.string().trim().min(2).max(40).default('oem-parts'),
  sub: z.string().trim().max(40).optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(10).optional().default(9),
  page: z.coerce.number().int().min(1).max(5).optional().default(1),
});

const kitParamSchema = z.object({
  kitId: z.enum(['day-one-owner', 'emergency-tech', 'wdf-launch']),
});

const getItemsBodySchema = z.object({
  asins: z
    .array(z.string().trim().regex(/^[A-Za-z0-9]{10}$/, 'Invalid ASIN format'))
    .min(1)
    .max(10),
});

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 40;
const ipHits = new Map<string, { count: number; resetAt: number }>();

function checkAmazonRateLimit(req: Request): boolean {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = (
    typeof forwarded === 'string'
      ? forwarded.split(',')[0]
      : Array.isArray(forwarded)
        ? forwarded[0]
        : req.ip || 'unknown'
  ).trim();

  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || entry.resetAt <= now) {
    if (ipHits.size > 500) ipHits.clear();
    ipHits.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function createAmazonPartsRouter(): Router {
  const router = Router();

  router.get('/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(getAmazonCreatorsStatus());
  });

  router.get('/parts-search', async (req: Request, res: Response) => {
    if (!checkAmazonRateLimit(req)) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait a moment before searching again.',
      });
      return;
    }

    const parsed = partsSearchQuerySchema.safeParse({
      q: typeof req.query.q === 'string' ? req.query.q : '',
      brand: typeof req.query.brand === 'string' ? req.query.brand : undefined,
      partNumber: typeof req.query.partNumber === 'string' ? req.query.partNumber : undefined,
      limit: req.query.limit,
      page: req.query.page,
    });

    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid parts search query',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { q, brand, partNumber, limit, page } = parsed.data;
    const tokens = [
      brand && brand !== 'ALL' ? brand : null,
      partNumber && partNumber.length >= 3 ? partNumber : null,
      q,
    ].filter(Boolean);

    const combinedQuery = tokens.join(' ').trim().slice(0, 120);
    const result = await searchAmazonPartsViaCreatorsApi({
      query: combinedQuery,
      limit,
      itemPage: page,
    });

    res.setHeader('Cache-Control', 'private, max-age=300');
    res.status(200).json(result);
  });

  router.get('/superstore', async (req: Request, res: Response) => {
    if (!checkAmazonRateLimit(req)) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait a moment before loading another shelf.',
      });
      return;
    }

    const parsed = superstoreQuerySchema.safeParse({
      dept: typeof req.query.dept === 'string' ? req.query.dept : 'oem-parts',
      sub: typeof req.query.sub === 'string' ? req.query.sub : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      limit: req.query.limit,
      page: req.query.page,
    });

    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid superstore catalog parameters',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { dept, sub, q, limit, page } = parsed.data;
    const customQuery = q && q.length >= 2 ? q : null;

    let resolvedQuery = customQuery;
    let departmentName = 'Search Results';
    let subcategoryLabel: string | null = null;

    if (!resolvedQuery) {
      const department = getSuperstoreDepartmentById(dept);
      if (!department) {
        res.status(400).json({ error: 'Unknown superstore department' });
        return;
      }
      departmentName = department.name;
      const matchedSub = sub
        ? department.subcategories.find((s) => s.id === sub)
        : department.subcategories[0];
      resolvedQuery = matchedSub?.query ?? department.defaultQuery;
      subcategoryLabel = matchedSub?.label ?? null;
    }

    const result = await searchAmazonPartsViaCreatorsApi({
      query: resolvedQuery,
      limit,
      itemPage: page,
      cacheTtlMs: customQuery ? undefined : SUPERSTORE_CACHE_TTL_MS,
    });

    res.setHeader('Cache-Control', 'public, max-age=600');
    res.status(200).json({
      ...result,
      departmentId: customQuery ? 'search' : dept,
      departmentName,
      subcategoryId: sub ?? null,
      subcategoryLabel,
      page,
    });
  });

  router.get('/superstore/kit/:kitId', async (req: Request, res: Response) => {
    if (!checkAmazonRateLimit(req)) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait a moment before loading a kit.',
      });
      return;
    }

    const parsed = kitParamSchema.safeParse({ kitId: req.params.kitId });
    if (!parsed.success) {
      res.status(400).json({ error: 'Unknown operator kit ID' });
      return;
    }

    const kit = getSuperstoreKitById(parsed.data.kitId);
    if (!kit) {
      res.status(404).json({ error: 'Operator kit not found' });
      return;
    }

    const status = getAmazonCreatorsStatus();
    const resolvedItems: Array<{
      slotLabel: string;
      recommendedQty: number;
      whyItMatters: string;
      fallbackSearchUrl: string;
      product: AmazonCreatorsProduct | null;
    }> = [];

    for (const slot of kit.items) {
      const searchRes = await searchAmazonPartsViaCreatorsApi({
        query: slot.query,
        limit: 2,
        cacheTtlMs: SUPERSTORE_CACHE_TTL_MS,
      });
      const bestProduct =
        searchRes.items.find((item) => item.priceAmount !== null) ?? searchRes.items[0] ?? null;
      resolvedItems.push({
        slotLabel: slot.slotLabel,
        recommendedQty: slot.recommendedQty,
        whyItMatters: slot.whyItMatters,
        fallbackSearchUrl: searchRes.fallbackSearchUrl,
        product: bestProduct,
      });
    }

    const cartPairs = resolvedItems
      .filter((entry): entry is typeof entry & { product: AmazonCreatorsProduct } => entry.product !== null)
      .map((entry) => ({
        asin: entry.product.asin,
        quantity: entry.recommendedQty,
      }));

    const estimatedTotal = resolvedItems.reduce((sum, entry) => {
      const unit = entry.product?.priceAmount ?? 0;
      return sum + unit * entry.recommendedQty;
    }, 0);

    res.setHeader('Cache-Control', 'public, max-age=900');
    res.status(200).json({
      configured: status.configured,
      partnerTag: status.partnerTag,
      kitId: kit.id,
      kitName: kit.name,
      estimatedTotal: Number(estimatedTotal.toFixed(2)),
      multiItemCartUrl: buildAmazonMultiItemCartUrl(cartPairs, status.partnerTag, status.marketplace),
      items: resolvedItems,
    });
  });

  router.post('/items', async (req: Request, res: Response) => {
    if (!checkAmazonRateLimit(req)) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait a moment before requesting items.',
      });
      return;
    }

    const parsed = getItemsBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid ASIN list',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const result = await getAmazonItemsViaCreatorsApi({
      asins: parsed.data.asins,
    });

    res.setHeader('Cache-Control', 'private, max-age=300');
    res.status(200).json(result);
  });

  return router;
}
