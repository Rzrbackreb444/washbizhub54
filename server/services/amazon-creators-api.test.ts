import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAmazonCreatorsCaches,
  getAmazonCreatorsStatus,
  sanitizeAmazonUrl,
  searchAmazonPartsViaCreatorsApi,
} from './amazon-creators-api.ts';
import {
  buildAmazonMultiItemCartUrl,
  SUPERSTORE_DEPARTMENTS,
  SUPERSTORE_OPERATOR_KITS,
} from '../../src/config/superstore-catalog.ts';

describe('Amazon Associates Creators API Service', () => {
  beforeEach(() => {
    clearAmazonCreatorsCaches();
  });

  it('reports configured: false cleanly and returns tagged fallback search URL when credentials are unset', async () => {
    const status = getAmazonCreatorsStatus({});
    assert.equal(status.configured, false);
    assert.equal(status.partnerTag, 'nicholaskreme-20');
    assert.equal(status.marketplace, 'www.amazon.com');

    const res = await searchAmazonPartsViaCreatorsApi({
      query: 'Speed Queen drain valve F8406301',
      env: {},
    });
    assert.equal(res.configured, false);
    assert.equal(res.source, 'fallback_search_only');
    assert.deepEqual(res.items, []);
    assert.ok(res.fallbackSearchUrl.startsWith('https://www.amazon.com/s?'));
    assert.ok(res.fallbackSearchUrl.includes('tag=nicholaskreme-20'));
  });

  it('authenticates via LwA OAuth 2.0 (v3.1), calls Creators API searchItems, normalizes offersV2 & images, and caches results', async () => {
    const calls: { url: string; headers: Record<string, string>; body: string }[] = [];

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const body = String(init?.body ?? '');
      calls.push({ url, headers, body });

      if (url === 'https://api.amazon.com/auth/o2/token') {
        return new Response(
          JSON.stringify({ access_token: 'lwa_test_token_123', expires_in: 3600 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === 'https://creatorsapi.amazon/catalog/v1/searchItems') {
        return new Response(
          JSON.stringify({
            searchResult: {
              totalResultCount: 42,
              searchURL: 'https://www.amazon.com/s?k=dryer+belt&tag=nicholaskreme-20',
              items: [
                {
                  asin: 'B08TESTPART',
                  detailPageURL: 'https://www.amazon.com/dp/B08TESTPART?tag=nicholaskreme-20',
                  images: {
                    primary: {
                      medium: {
                        url: 'https://m.media-amazon.com/images/I/test-belt._SL160_.jpg',
                      },
                    },
                  },
                  itemInfo: {
                    title: { displayValue: 'Commercial Heavy-Duty Aramid Dryer Drive Belt' },
                    byLineInfo: { brand: { displayValue: 'Alliance OEM' } },
                  },
                  offersV2: {
                    listings: [
                      {
                        isBuyBoxWinner: true,
                        price: {
                          money: {
                            displayAmount: '$24.95',
                            amount: 24.95,
                            currency: 'USD',
                          },
                          savings: { percentage: 15 },
                        },
                        availability: { type: 'IN_STOCK' },
                        deliveryInfo: { isPrimeEligible: true, isFreeShippingEligible: true },
                      },
                    ],
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response('Not Found', { status: 404 });
    }) as unknown as typeof fetch;

    const env = {
      AMAZON_CREATORS_CREDENTIAL_ID: 'cred_id_test',
      AMAZON_CREATORS_CREDENTIAL_SECRET: 'cred_secret_test',
      AMAZON_CREATORS_CREDENTIAL_VERSION: '3.1',
      AMAZON_ASSOCIATES_PARTNER_TAG: 'nicholaskreme-20',
      AMAZON_CREATORS_MARKETPLACE: 'www.amazon.com',
    };

    const first = await searchAmazonPartsViaCreatorsApi({
      query: 'commercial dryer drive belt',
      limit: 3,
      env,
      fetchImpl: mockFetch,
    });

    assert.equal(first.configured, true);
    assert.equal(first.source, 'creators_api_live');
    assert.equal(first.items.length, 1);
    assert.equal(first.items[0].asin, 'B08TESTPART');
    assert.equal(first.items[0].priceDisplay, '$24.95');
    assert.equal(first.items[0].savingsPercent, 15);
    assert.equal(first.items[0].isPrimeEligible, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].headers.Authorization, 'Bearer lwa_test_token_123');
    assert.equal(calls[1].headers['x-marketplace'], 'www.amazon.com');

    // Second identical call should serve from 15-minute memory cache without extra network requests
    const second = await searchAmazonPartsViaCreatorsApi({
      query: 'commercial dryer drive belt',
      limit: 3,
      env,
      fetchImpl: mockFetch,
    });
    assert.equal(second.source, 'creators_api_cache');
    assert.equal(calls.length, 2);
  });

  it('supports Cognito v2.1 token endpoint and Version header format', async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
      if (url.includes('amazoncognito.com/oauth2/token')) {
        return new Response(JSON.stringify({ access_token: 'cog_tok_99', expires_in: 3600 }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ searchResult: { totalResultCount: 0, items: [] } }), {
        status: 200,
      });
    }) as unknown as typeof fetch;

    await searchAmazonPartsViaCreatorsApi({
      query: 'thermal fuse kit',
      env: {
        AMAZON_CREATORS_CREDENTIAL_ID: 'cog_id',
        AMAZON_CREATORS_CREDENTIAL_SECRET: 'cog_sec',
        AMAZON_CREATORS_CREDENTIAL_VERSION: '2.1',
      },
      fetchImpl: mockFetch,
    });

    assert.equal(calls[0].url, 'https://creatorsapi.auth.us-east-1.amazoncognito.com/oauth2/token');
    assert.equal(calls[1].headers.Authorization, 'Bearer cog_tok_99, Version 2.1');
  });

  it('strictly blocks non-HTTPS and non-Amazon URLs in sanitizeAmazonUrl', () => {
    assert.equal(sanitizeAmazonUrl('javascript:alert(1)', 'retail'), null);
    assert.equal(sanitizeAmazonUrl('https://evil.example.com/dp/123', 'retail'), null);
    assert.equal(sanitizeAmazonUrl('http://www.amazon.com/dp/B08TESTPART', 'retail'), null);
    assert.equal(
      sanitizeAmazonUrl('https://www.amazon.com/dp/B08TESTPART?tag=nicholaskreme-20', 'retail'),
      'https://www.amazon.com/dp/B08TESTPART?tag=nicholaskreme-20'
    );
    assert.equal(
      sanitizeAmazonUrl('https://m.media-amazon.com/images/I/abc.jpg', 'image'),
      'https://m.media-amazon.com/images/I/abc.jpg'
    );
  });

  it('builds valid Amazon multi-item Associate cart URLs and filters invalid ASINs', () => {
    const url = buildAmazonMultiItemCartUrl([
      { asin: 'b0g1r8hywp', quantity: 2 },
      { asin: 'INVALID!', quantity: 1 },
      { asin: 'B0GHZJJ1M8', quantity: 1 },
    ]);
    assert.ok(url);
    assert.ok(url.startsWith('https://www.amazon.com/gp/aws/cart/add.html?'));
    assert.ok(url.includes('AssociateTag=nicholaskreme-20'));
    assert.ok(url.includes('ASIN.1=B0G1R8HYWP'));
    assert.ok(url.includes('Quantity.1=2'));
    assert.ok(url.includes('ASIN.2=B0GHZJJ1M8'));
    assert.ok(!url.includes('INVALID'));
    assert.equal(buildAmazonMultiItemCartUrl([{ asin: 'bad', quantity: 1 }]), null);
    assert.ok(SUPERSTORE_DEPARTMENTS.length >= 6);
    assert.equal(SUPERSTORE_OPERATOR_KITS.length, 3);
  });
});
