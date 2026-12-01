import {
  CREDIT_PACKS,
  CREDIT_PACK_ORDER,
  type CreditPackId,
} from '../../src/config/pricing.ts';
import { resolveCreditPackStripePriceId } from './creditLedgerService.ts';

export const RECOMMENDED_STRIPE_WEBHOOK_EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'invoice.payment_succeeded',
  'invoice.payment_failed',
  'charge.refunded',
] as const;

export interface StripeProductRecord {
  id: string;
  name: string;
  description?: string | null;
  active?: boolean;
  metadata?: Record<string, string>;
}

export interface StripePriceRecord {
  id: string;
  product: string | { id?: string };
  currency: string;
  unit_amount: number | null;
  active?: boolean;
  type?: string;
  nickname?: string | null;
  metadata?: Record<string, string>;
}

export interface StripeCatalogClientLike {
  products?: {
    list: (params?: { active?: boolean; limit?: number }) => Promise<{ data: StripeProductRecord[] }>;
    create: (params: {
      name: string;
      description?: string;
      active?: boolean;
      statement_descriptor?: string;
      metadata?: Record<string, string>;
    }) => Promise<StripeProductRecord>;
  };
  prices?: {
    list: (params?: {
      product?: string;
      active?: boolean;
      type?: 'one_time' | 'recurring';
      limit?: number;
    }) => Promise<{ data: StripePriceRecord[] }>;
    create: (params: {
      product: string;
      currency: string;
      unit_amount: number;
      nickname?: string;
      metadata?: Record<string, string>;
    }) => Promise<StripePriceRecord>;
  };
}

export type StripeRuntimeMode = 'live' | 'test' | 'unconfigured';

export interface StripeCreditPackCatalogEntry {
  packId: CreditPackId;
  name: string;
  shortName: string;
  credits: number;
  unitAmountCents: number;
  priceDisplay: string;
  envPriceKey: 'STRIPE_PRICE_PACK_5' | 'STRIPE_PRICE_PACK_15';
  statementDescriptor: string;
  productId: string | null;
  priceId: string | null;
  priceSource: 'env_override' | 'stripe_catalog' | 'unconfigured';
  createdProduct: boolean;
  createdPrice: boolean;
}

export interface StripeCreditPackCatalogSnapshot {
  mode: StripeRuntimeMode;
  syncedAt: string | null;
  lastError: string | null;
  entries: Record<CreditPackId, StripeCreditPackCatalogEntry>;
}

const STATEMENT_DESCRIPTORS: Record<CreditPackId, string> = {
  pack_5: 'WASHBIZHUB 5PK',
  pack_15: 'WASHBIZHUB 15PK',
};

const catalogCacheByMode = new Map<
  'live' | 'test',
  {
    syncedAt: string;
    entries: Record<CreditPackId, StripeCreditPackCatalogEntry>;
  }
>();

let lastCatalogSyncError: string | null = null;

export function detectStripeMode(secretKey: string | undefined): StripeRuntimeMode {
  const clean = (secretKey ?? '').trim();
  if (!clean) return 'unconfigured';
  if (clean.startsWith('sk_live_') || clean.startsWith('rk_live_')) return 'live';
  return 'test';
}

export function clearStripeCatalogCache(): void {
  catalogCacheByMode.clear();
  lastCatalogSyncError = null;
}

export function getCreditPackStatementDescriptor(packId: CreditPackId): string {
  return STATEMENT_DESCRIPTORS[packId];
}

function buildUnconfiguredEntries(
  env: Record<string, string | undefined>
): Record<CreditPackId, StripeCreditPackCatalogEntry> {
  const result = {} as Record<CreditPackId, StripeCreditPackCatalogEntry>;
  for (const packId of CREDIT_PACK_ORDER) {
    const pack = CREDIT_PACKS[packId];
    const envOverride = resolveCreditPackStripePriceId(packId, env);
    result[packId] = {
      packId,
      name: pack.name,
      shortName: pack.shortName,
      credits: pack.credits,
      unitAmountCents: pack.priceCents,
      priceDisplay: pack.priceDisplay,
      envPriceKey: pack.envPriceKey,
      statementDescriptor: STATEMENT_DESCRIPTORS[packId],
      productId: null,
      priceId: envOverride,
      priceSource: envOverride ? 'env_override' : 'unconfigured',
      createdProduct: false,
      createdPrice: false,
    };
  }
  return result;
}

export function getCachedCreditPackCatalogSnapshot(params: {
  secretKey?: string;
  env?: Record<string, string | undefined>;
} = {}): StripeCreditPackCatalogSnapshot {
  const env = params.env ?? process.env;
  const secretKey = params.secretKey ?? env.STRIPE_SECRET_KEY;
  const mode = detectStripeMode(secretKey);

  if (mode === 'unconfigured') {
    return {
      mode,
      syncedAt: null,
      lastError: lastCatalogSyncError,
      entries: buildUnconfiguredEntries(env),
    };
  }

  const cached = catalogCacheByMode.get(mode);
  const baseEntries = cached
    ? { ...cached.entries }
    : buildUnconfiguredEntries(env);

  for (const packId of CREDIT_PACK_ORDER) {
    const envOverride = resolveCreditPackStripePriceId(packId, env);
    if (envOverride) {
      baseEntries[packId] = {
        ...baseEntries[packId],
        priceId: envOverride,
        priceSource: 'env_override',
      };
    }
  }

  return {
    mode,
    syncedAt: cached?.syncedAt ?? null,
    lastError: lastCatalogSyncError,
    entries: baseEntries,
  };
}

/**
 * Idempotently ensures WashBizHub CLEANBI™ Credit Pack Products & USD one-time Prices
 * exist inside the connected Stripe account. Never creates duplicate Products or Prices
 * across restarts or repeated admin sync calls.
 */
export async function ensureStripeCreditPackCatalog(
  stripe: StripeCatalogClientLike,
  params: {
    secretKey?: string;
    env?: Record<string, string | undefined>;
    forceRefresh?: boolean;
  } = {}
): Promise<StripeCreditPackCatalogSnapshot> {
  const env = params.env ?? process.env;
  const secretKey = params.secretKey ?? env.STRIPE_SECRET_KEY;
  const mode = detectStripeMode(secretKey);

  if (mode === 'unconfigured') {
    return {
      mode,
      syncedAt: null,
      lastError: 'STRIPE_SECRET_KEY is not configured.',
      entries: buildUnconfiguredEntries(env),
    };
  }

  if (!params.forceRefresh) {
    const cached = catalogCacheByMode.get(mode);
    if (cached) {
      return getCachedCreditPackCatalogSnapshot({ secretKey, env });
    }
  }

  if (!stripe.products || !stripe.prices) {
    return getCachedCreditPackCatalogSnapshot({ secretKey, env });
  }

  try {
    const existingProductsResp = await stripe.products.list({
      active: true,
      limit: 100,
    });
    const existingProducts = existingProductsResp.data ?? [];
    const nextEntries = {} as Record<CreditPackId, StripeCreditPackCatalogEntry>;

    for (const packId of CREDIT_PACK_ORDER) {
      const pack = CREDIT_PACKS[packId];
      const envPriceId = resolveCreditPackStripePriceId(packId, env);

      let product = existingProducts.find(
        (p) =>
          p.active !== false &&
          (p.metadata?.washbizhub_pack_id === packId || p.name === pack.name)
      );
      let createdProduct = false;

      if (!product) {
        product = await stripe.products.create({
          name: pack.name,
          description: pack.tagline,
          active: true,
          statement_descriptor: STATEMENT_DESCRIPTORS[packId],
          metadata: {
            washbizhub_pack_id: packId,
            credits: String(pack.credits),
            category: 'cleanbi_credit_pack',
            platform: 'washbizhub',
          },
        });
        createdProduct = true;
      }

      const existingPricesResp = await stripe.prices.list({
        product: product.id,
        active: true,
        type: 'one_time',
        limit: 50,
      });
      const existingPrices = existingPricesResp.data ?? [];

      let price = existingPrices.find(
        (pr) =>
          pr.active !== false &&
          pr.currency?.toLowerCase() === 'usd' &&
          pr.unit_amount === pack.priceCents
      );
      let createdPrice = false;

      if (!price) {
        price = await stripe.prices.create({
          product: product.id,
          currency: 'usd',
          unit_amount: pack.priceCents,
          nickname: `${pack.shortName} (${pack.credits} CLEANBI Grades)`,
          metadata: {
            washbizhub_pack_id: packId,
            credits: String(pack.credits),
            category: 'cleanbi_credit_pack',
          },
        });
        createdPrice = true;
      }

      nextEntries[packId] = {
        packId,
        name: pack.name,
        shortName: pack.shortName,
        credits: pack.credits,
        unitAmountCents: pack.priceCents,
        priceDisplay: pack.priceDisplay,
        envPriceKey: pack.envPriceKey,
        statementDescriptor: STATEMENT_DESCRIPTORS[packId],
        productId: product.id,
        priceId: envPriceId ?? price.id,
        priceSource: envPriceId ? 'env_override' : 'stripe_catalog',
        createdProduct,
        createdPrice,
      };
    }

    const syncedAt = new Date().toISOString();
    catalogCacheByMode.set(mode, { syncedAt, entries: nextEntries });
    lastCatalogSyncError = null;

    return {
      mode,
      syncedAt,
      lastError: null,
      entries: nextEntries,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to sync Stripe credit pack catalog.';
    lastCatalogSyncError = message;
    throw err;
  }
}
