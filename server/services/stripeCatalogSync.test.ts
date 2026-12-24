import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearStripeCatalogCache,
  COMEBACK_PROMO_CODE,
  detectStripeMode,
  ensureStripeComebackPromoCode,
  ensureStripeCreditPackCatalog,
  getCachedCreditPackCatalogSnapshot,
  RECOMMENDED_STRIPE_WEBHOOK_EVENTS,
  type StripeCatalogClientLike,
  type StripePriceRecord,
  type StripeProductRecord,
} from './stripeCatalogSync.ts';

function makeCatalogMockStripe(initial?: {
  products?: StripeProductRecord[];
  prices?: StripePriceRecord[];
}) {
  const products: StripeProductRecord[] = [...(initial?.products ?? [])];
  const prices: StripePriceRecord[] = [...(initial?.prices ?? [])];
  let productCreateCount = 0;
  let priceCreateCount = 0;

  const client: StripeCatalogClientLike = {
    products: {
      list: async () => ({ data: products }),
      create: async (params) => {
        productCreateCount += 1;
        const created: StripeProductRecord = {
          id: `prod_wbh_${productCreateCount}`,
          name: params.name,
          description: params.description ?? null,
          active: params.active ?? true,
          metadata: params.metadata ?? {},
        };
        products.push(created);
        return created;
      },
    },
    prices: {
      list: async (params) => ({
        data: prices.filter((p) =>
          params?.product ? p.product === params.product : true
        ),
      }),
      create: async (params) => {
        priceCreateCount += 1;
        const created: StripePriceRecord = {
          id: `price_wbh_${priceCreateCount}`,
          product: params.product,
          currency: params.currency,
          unit_amount: params.unit_amount,
          active: true,
          type: 'one_time',
          nickname: params.nickname ?? null,
          metadata: params.metadata ?? {},
        };
        prices.push(created);
        return created;
      },
    },
  };

  return {
    client,
    products,
    prices,
    getCounts: () => ({ productCreateCount, priceCreateCount }),
  };
}

test('ensureStripeCreditPackCatalog creates both Credit Pack products and one-time USD prices idempotently', async () => {
  clearStripeCatalogCache();
  const mock = makeCatalogMockStripe();

  const first = await ensureStripeCreditPackCatalog(mock.client, {
    secretKey: 'sk_test_catalog_1',
    env: {},
  });

  assert.equal(first.mode, 'test');
  assert.ok(first.syncedAt);
  assert.equal(first.lastError, null);
  assert.equal(mock.getCounts().productCreateCount, 2);
  assert.equal(mock.getCounts().priceCreateCount, 2);

  assert.equal(first.entries.pack_5.unitAmountCents, 4900);
  assert.equal(first.entries.pack_5.credits, 5);
  assert.equal(first.entries.pack_5.createdProduct, true);
  assert.equal(first.entries.pack_5.createdPrice, true);
  assert.equal(first.entries.pack_5.priceSource, 'stripe_catalog');
  assert.match(first.entries.pack_5.productId ?? '', /^prod_/);
  assert.match(first.entries.pack_5.priceId ?? '', /^price_/);

  assert.equal(first.entries.pack_15.unitAmountCents, 11900);
  assert.equal(first.entries.pack_15.credits, 15);
  assert.equal(first.entries.pack_15.createdProduct, true);
  assert.equal(first.entries.pack_15.createdPrice, true);

  // Forced refresh against the same Stripe account reuses existing products/prices without duplicates
  const second = await ensureStripeCreditPackCatalog(mock.client, {
    secretKey: 'sk_test_catalog_1',
    env: {},
    forceRefresh: true,
  });

  assert.equal(mock.getCounts().productCreateCount, 2, 'Must not create duplicate Stripe products');
  assert.equal(mock.getCounts().priceCreateCount, 2, 'Must not create duplicate Stripe prices');
  assert.equal(second.entries.pack_5.createdProduct, false);
  assert.equal(second.entries.pack_5.createdPrice, false);
  assert.equal(second.entries.pack_5.priceId, first.entries.pack_5.priceId);
  assert.equal(second.entries.pack_15.priceId, first.entries.pack_15.priceId);
});

test('ensureStripeCreditPackCatalog honors explicit STRIPE_PRICE_PACK overrides and isolates live vs test modes', async () => {
  clearStripeCatalogCache();
  const mock = makeCatalogMockStripe();

  assert.equal(detectStripeMode(''), 'unconfigured');
  assert.equal(detectStripeMode('sk_test_abc'), 'test');
  assert.equal(detectStripeMode('sk_live_abc'), 'live');

  const env = {
    STRIPE_PRICE_PACK_5: 'price_override_pack_5',
  };

  const live = await ensureStripeCreditPackCatalog(mock.client, {
    secretKey: 'sk_live_catalog_99',
    env,
  });

  assert.equal(live.mode, 'live');
  assert.equal(live.entries.pack_5.priceId, 'price_override_pack_5');
  assert.equal(live.entries.pack_5.priceSource, 'env_override');
  assert.equal(live.entries.pack_15.priceSource, 'stripe_catalog');

  const cachedLive = getCachedCreditPackCatalogSnapshot({
    secretKey: 'sk_live_catalog_99',
    env,
  });
  assert.equal(cachedLive.mode, 'live');
  assert.equal(cachedLive.entries.pack_5.priceId, 'price_override_pack_5');

  const unconfigured = getCachedCreditPackCatalogSnapshot({ secretKey: '', env: {} });
  assert.equal(unconfigured.mode, 'unconfigured');
  assert.equal(unconfigured.entries.pack_5.priceId, null);

  assert.ok(RECOMMENDED_STRIPE_WEBHOOK_EVENTS.includes('checkout.session.completed'));
  assert.ok(RECOMMENDED_STRIPE_WEBHOOK_EVENTS.includes('checkout.session.async_payment_succeeded'));
  assert.ok(RECOMMENDED_STRIPE_WEBHOOK_EVENTS.includes('charge.refunded'));
});

test('ensureStripeComebackPromoCode creates COMEBACK15 15% coupon and promo code once and reuses idempotently', async () => {
  clearStripeCatalogCache();
  const coupons: Array<{
    id: string;
    name?: string | null;
    percent_off?: number | null;
    valid?: boolean;
    metadata?: Record<string, string>;
  }> = [];
  const promoCodes: Array<{ id: string; code: string; active?: boolean; coupon?: string }> = [];
  let couponCreateCount = 0;
  let promoCreateCount = 0;

  const client: StripeCatalogClientLike = {
    coupons: {
      list: async () => ({ data: coupons }),
      create: async (params) => {
        couponCreateCount += 1;
        const created = {
          id: `coup_comeback_${couponCreateCount}`,
          name: params.name,
          percent_off: params.percent_off,
          valid: true,
          metadata: params.metadata,
        };
        coupons.push(created);
        return created;
      },
    },
    promotionCodes: {
      list: async (params) => ({
        data: promoCodes.filter((p) =>
          params?.code ? p.code.toUpperCase() === params.code.toUpperCase() : true
        ),
      }),
      create: async (params) => {
        promoCreateCount += 1;
        const promoObj = params.promotion as { type?: string; coupon?: string } | undefined;
        assert.equal(promoObj?.type, 'coupon');
        assert.ok(promoObj?.coupon, 'Stripe v23 promotionCodes.create requires promotion.coupon');
        const created = {
          id: `promo_comeback_${promoCreateCount}`,
          code: String(params.code || COMEBACK_PROMO_CODE),
          active: true,
          promotion: { type: 'coupon', coupon: String(promoObj?.coupon || '') },
        };
        promoCodes.push(created);
        return created;
      },
    },
  };

  const first = await ensureStripeComebackPromoCode(client, {
    secretKey: 'sk_test_promo_sync',
    env: {},
  });
  assert.equal(first.status, 'synced');
  assert.equal(first.code, 'COMEBACK15');
  assert.equal(first.percentOff, 15);
  assert.equal(first.createdCoupon, true);
  assert.equal(first.createdPromotionCode, true);
  assert.equal(couponCreateCount, 1);
  assert.equal(promoCreateCount, 1);

  // Forced refresh finds the existing COMEBACK15 promotion code without creating duplicates
  const second = await ensureStripeComebackPromoCode(client, {
    secretKey: 'sk_test_promo_sync',
    env: {},
    forceRefresh: true,
  });
  assert.equal(second.status, 'synced');
  assert.equal(second.createdCoupon, false);
  assert.equal(second.createdPromotionCode, false);
  assert.equal(second.promotionCodeId, first.promotionCodeId);
  assert.equal(couponCreateCount, 1);
  assert.equal(promoCreateCount, 1);

  // Unconfigured Stripe key returns clean unconfigured status
  const unconfigured = await ensureStripeComebackPromoCode(client, {
    secretKey: '',
    env: {},
  });
  assert.equal(unconfigured.status, 'unconfigured');
});
