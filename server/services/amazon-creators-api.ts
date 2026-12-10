/**
 * Amazon Associates Creators API (PA-API v5 successor) Server-Side Client.
 *
 * Authenticates strictly on the server via OAuth 2.0 Client Credentials using
 * Credential ID + Credential Secret from Amazon Associates Central:
 *   - Version 3.1 (NA) -> https://api.amazon.com/auth/o2/token (LwA)
 *   - Version 3.2 (EU) -> https://api.amazon.co.uk/auth/o2/token (LwA)
 *   - Version 3.3 (FE) -> https://api.amazon.co.jp/auth/o2/token (LwA)
 *   - Version 2.1 (NA) -> https://creatorsapi.auth.us-east-1.amazoncognito.com/oauth2/token
 *   - Version 2.2 (EU) -> https://creatorsapi.auth.eu-south-2.amazoncognito.com/oauth2/token
 *   - Version 2.3 (FE) -> https://creatorsapi.auth.us-west-2.amazoncognito.com/oauth2/token
 *
 * Calls:
 *   - POST https://creatorsapi.amazon/catalog/v1/searchItems
 *   - POST https://creatorsapi.amazon/catalog/v1/getItems
 *
 * Never fabricates mock products when credentials are unset — returns an honest
 * `configured: false` response with a verified tagged Amazon Associates fallback search URL.
 */

export const DEFAULT_AMAZON_PARTNER_TAG = 'nicholaskreme-20';
export const DEFAULT_AMAZON_MARKETPLACE = 'www.amazon.com';
export const DEFAULT_CREATORS_VERSION = '3.1';

const CREATORS_API_BASE_URL = 'https://creatorsapi.amazon/catalog/v1';

const TOKEN_ENDPOINTS_BY_VERSION: Record<string, { url: string; scope: string; authScheme: 'lwa' | 'cognito' }> = {
  '3.1': {
    url: 'https://api.amazon.com/auth/o2/token',
    scope: 'creatorsapi::default',
    authScheme: 'lwa',
  },
  '3.2': {
    url: 'https://api.amazon.co.uk/auth/o2/token',
    scope: 'creatorsapi::default',
    authScheme: 'lwa',
  },
  '3.3': {
    url: 'https://api.amazon.co.jp/auth/o2/token',
    scope: 'creatorsapi::default',
    authScheme: 'lwa',
  },
  '2.1': {
    url: 'https://creatorsapi.auth.us-east-1.amazoncognito.com/oauth2/token',
    scope: 'creatorsapi/default',
    authScheme: 'cognito',
  },
  '2.2': {
    url: 'https://creatorsapi.auth.eu-south-2.amazoncognito.com/oauth2/token',
    scope: 'creatorsapi/default',
    authScheme: 'cognito',
  },
  '2.3': {
    url: 'https://creatorsapi.auth.us-west-2.amazoncognito.com/oauth2/token',
    scope: 'creatorsapi/default',
    authScheme: 'cognito',
  },
};

const ALLOWED_AMAZON_RETAIL_HOST_SUFFIXES = [
  'amazon.com',
  'amazon.ca',
  'amazon.com.mx',
  'amazon.co.uk',
  'amazon.de',
  'amazon.fr',
  'amazon.it',
  'amazon.es',
  'amazon.co.jp',
  'amazon.com.au',
  'amzn.to',
];

const ALLOWED_AMAZON_IMAGE_HOST_SUFFIXES = [
  'media-amazon.com',
  'ssl-images-amazon.com',
  'images-amazon.com',
];

export interface AmazonCreatorsConfig {
  credentialId: string;
  credentialSecret: string;
  credentialVersion: string;
  partnerTag: string;
  marketplace: string;
}

export interface AmazonCreatorsProduct {
  asin: string;
  title: string;
  brand: string | null;
  detailPageUrl: string;
  imageUrl: string | null;
  priceDisplay: string | null;
  priceAmount: number | null;
  currency: string | null;
  savingsPercent: number | null;
  availabilityMessage: string | null;
  isPrimeEligible: boolean;
  isFreeShippingEligible: boolean;
}

export interface AmazonCreatorsSearchResponse {
  configured: boolean;
  source: 'creators_api_live' | 'creators_api_cache' | 'fallback_search_only';
  query: string;
  partnerTag: string;
  marketplace: string;
  credentialVersion: string;
  totalResultCount: number;
  fallbackSearchUrl: string;
  items: AmazonCreatorsProduct[];
  errorMessage?: string;
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
  cacheKey: string;
}

interface CachedSearchEntry {
  expiresAtMs: number;
  response: AmazonCreatorsSearchResponse;
}

const SEARCH_CACHE_TTL_MS = 15 * 60 * 1000;
const SUPERSTORE_CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_SEARCH_CACHE_ENTRIES = 350;
const LIVE_UPSTREAM_MIN_GAP_MS = 1_050;

let cachedToken: CachedToken | null = null;
const searchCache = new Map<string, CachedSearchEntry>();
let upstreamQueueTail: Promise<void> = Promise.resolve();
let lastLiveUpstreamCallMs = 0;

function enqueueLiveUpstreamCall<T>(isDefaultFetch: boolean, fn: () => Promise<T>): Promise<T> {
  if (!isDefaultFetch) {
    return fn();
  }
  const task = upstreamQueueTail.then(async () => {
    const elapsed = Date.now() - lastLiveUpstreamCallMs;
    if (elapsed < LIVE_UPSTREAM_MIN_GAP_MS) {
      await new Promise((resolve) => setTimeout(resolve, LIVE_UPSTREAM_MIN_GAP_MS - elapsed));
    }
    lastLiveUpstreamCallMs = Date.now();
    return fn();
  });
  upstreamQueueTail = task.then(
    () => undefined,
    () => undefined
  );
  return task;
}

export function clearAmazonCreatorsCaches(): void {
  cachedToken = null;
  searchCache.clear();
  lastLiveUpstreamCallMs = 0;
}

export function resolveAmazonCreatorsConfig(
  env: Record<string, string | undefined> = process.env
): AmazonCreatorsConfig | null {
  const credentialId = (
    env.AMAZON_CREATORS_CREDENTIAL_ID ||
    env.AMAZON_PAAPI_CREDENTIAL_ID ||
    ''
  ).trim();
  const credentialSecret = (
    env.AMAZON_CREATORS_CREDENTIAL_SECRET ||
    env.AMAZON_PAAPI_CREDENTIAL_SECRET ||
    ''
  ).trim();

  if (!credentialId || !credentialSecret) {
    return null;
  }

  const rawVersion = (env.AMAZON_CREATORS_CREDENTIAL_VERSION || DEFAULT_CREATORS_VERSION).trim();
  const credentialVersion = TOKEN_ENDPOINTS_BY_VERSION[rawVersion]
    ? rawVersion
    : DEFAULT_CREATORS_VERSION;

  const partnerTag = (env.AMAZON_ASSOCIATES_PARTNER_TAG || DEFAULT_AMAZON_PARTNER_TAG).trim() || DEFAULT_AMAZON_PARTNER_TAG;
  const rawMarketplace = (env.AMAZON_CREATORS_MARKETPLACE || DEFAULT_AMAZON_MARKETPLACE).trim().toLowerCase();
  const marketplace = isAllowedAmazonHost(rawMarketplace, ALLOWED_AMAZON_RETAIL_HOST_SUFFIXES)
    ? rawMarketplace
    : DEFAULT_AMAZON_MARKETPLACE;

  return {
    credentialId,
    credentialSecret,
    credentialVersion,
    partnerTag,
    marketplace,
  };
}

export function getAmazonCreatorsStatus(
  env: Record<string, string | undefined> = process.env
): {
  configured: boolean;
  partnerTag: string;
  marketplace: string;
  credentialVersion: string;
} {
  const cfg = resolveAmazonCreatorsConfig(env);
  if (cfg) {
    return {
      configured: true,
      partnerTag: cfg.partnerTag,
      marketplace: cfg.marketplace,
      credentialVersion: cfg.credentialVersion,
    };
  }
  const rawVersion = (env.AMAZON_CREATORS_CREDENTIAL_VERSION || DEFAULT_CREATORS_VERSION).trim();
  return {
    configured: false,
    partnerTag: (env.AMAZON_ASSOCIATES_PARTNER_TAG || DEFAULT_AMAZON_PARTNER_TAG).trim() || DEFAULT_AMAZON_PARTNER_TAG,
    marketplace: (env.AMAZON_CREATORS_MARKETPLACE || DEFAULT_AMAZON_MARKETPLACE).trim() || DEFAULT_AMAZON_MARKETPLACE,
    credentialVersion: TOKEN_ENDPOINTS_BY_VERSION[rawVersion] ? rawVersion : DEFAULT_CREATORS_VERSION,
  };
}

function isAllowedAmazonHost(hostname: string, allowedSuffixes: readonly string[]): boolean {
  const lower = hostname.toLowerCase();
  return allowedSuffixes.some((suffix) => lower === suffix || lower.endsWith(`.${suffix}`));
}

export function sanitizeAmazonUrl(
  rawUrl: unknown,
  kind: 'retail' | 'image'
): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const allowlist =
      kind === 'retail'
        ? ALLOWED_AMAZON_RETAIL_HOST_SUFFIXES
        : ALLOWED_AMAZON_IMAGE_HOST_SUFFIXES;
    if (!isAllowedAmazonHost(parsed.hostname, allowlist)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildTaggedFallbackSearchUrl(
  query: string,
  partnerTag = DEFAULT_AMAZON_PARTNER_TAG,
  marketplace = DEFAULT_AMAZON_MARKETPLACE
): string {
  const safeHost = isAllowedAmazonHost(marketplace, ALLOWED_AMAZON_RETAIL_HOST_SUFFIXES)
    ? marketplace
    : DEFAULT_AMAZON_MARKETPLACE;
  const cleaned = query.trim().replace(/\s+/g, ' ').slice(0, 120) || 'commercial laundry repair parts';
  return `https://${safeHost}/s?k=${encodeURIComponent(cleaned)}&tag=${encodeURIComponent(partnerTag)}`;
}

async function fetchCreatorsAccessToken(
  config: AmazonCreatorsConfig,
  fetchImpl: typeof fetch
): Promise<string> {
  const cacheKey = `${config.credentialId}:${config.credentialVersion}`;
  if (cachedToken && cachedToken.cacheKey === cacheKey && cachedToken.expiresAtMs > Date.now() + 60_000) {
    return cachedToken.accessToken;
  }

  const endpoint = TOKEN_ENDPOINTS_BY_VERSION[config.credentialVersion] ?? TOKEN_ENDPOINTS_BY_VERSION['3.1'];
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.credentialId,
    client_secret: config.credentialSecret,
    scope: endpoint.scope,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetchImpl(endpoint.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Amazon Creators OAuth token request failed with HTTP ${res.status}`);
    }

    const json = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token || typeof json.access_token !== 'string') {
      throw new Error('Amazon Creators OAuth response did not include an access_token');
    }

    const ttlSec = typeof json.expires_in === 'number' && Number.isFinite(json.expires_in)
      ? Math.max(120, Math.min(3600, json.expires_in))
      : 3600;

    cachedToken = {
      accessToken: json.access_token,
      expiresAtMs: Date.now() + ttlSec * 1000,
      cacheKey,
    };

    return json.access_token;
  } finally {
    clearTimeout(timeout);
  }
}

function buildCreatorsAuthHeader(accessToken: string, version: string): string {
  const endpoint = TOKEN_ENDPOINTS_BY_VERSION[version] ?? TOKEN_ENDPOINTS_BY_VERSION['3.1'];
  if (endpoint.authScheme === 'cognito') {
    return `Bearer ${accessToken}, Version ${version}`;
  }
  return `Bearer ${accessToken}`;
}

function normalizeCreatorsItem(
  raw: Record<string, unknown>,
  partnerTag: string,
  marketplace: string
): AmazonCreatorsProduct | null {
  const asin = typeof raw.asin === 'string' ? raw.asin.trim() : '';
  if (!asin) return null;

  const itemInfo = (raw.itemInfo ?? {}) as Record<string, unknown>;
  const titleObj = (itemInfo.title ?? {}) as Record<string, unknown>;
  const title = typeof titleObj.displayValue === 'string' ? titleObj.displayValue.trim() : '';
  if (!title) return null;

  const byLineInfo = (itemInfo.byLineInfo ?? {}) as Record<string, unknown>;
  const brandObj = (byLineInfo.brand ?? byLineInfo.manufacturer ?? {}) as Record<string, unknown>;
  const brand = typeof brandObj.displayValue === 'string' ? brandObj.displayValue.trim() : null;

  const images = (raw.images ?? {}) as Record<string, unknown>;
  const primary = (images.primary ?? {}) as Record<string, unknown>;
  const medium = (primary.medium ?? primary.large ?? primary.small ?? {}) as Record<string, unknown>;
  const imageUrl = sanitizeAmazonUrl(medium.url, 'image');

  const rawDetailUrl = sanitizeAmazonUrl(raw.detailPageURL, 'retail');
  const detailPageUrl =
    rawDetailUrl ??
    `https://${marketplace}/dp/${encodeURIComponent(asin)}?tag=${encodeURIComponent(partnerTag)}`;

  const offersV2 = (raw.offersV2 ?? {}) as Record<string, unknown>;
  const listings = Array.isArray(offersV2.listings)
    ? (offersV2.listings as Record<string, unknown>[])
    : [];
  const primaryListing =
    listings.find((l) => Boolean(l.isBuyBoxWinner)) ?? listings[0] ?? {};
  const priceObj = (primaryListing.price ?? {}) as Record<string, unknown>;
  const moneyObj = ((priceObj.money ?? priceObj) as Record<string, unknown>);
  const savingsObj = (priceObj.savings ?? {}) as Record<string, unknown>;
  const availabilityObj = (primaryListing.availability ?? {}) as Record<string, unknown>;
  const deliveryObj = (primaryListing.deliveryInfo ?? {}) as Record<string, unknown>;

  const priceDisplay =
    typeof moneyObj.displayAmount === 'string' && moneyObj.displayAmount.trim()
      ? moneyObj.displayAmount.trim()
      : null;
  const priceAmount =
    typeof moneyObj.amount === 'number' && Number.isFinite(moneyObj.amount)
      ? moneyObj.amount
      : null;
  const currency =
    typeof moneyObj.currency === 'string' && moneyObj.currency.trim()
      ? moneyObj.currency.trim()
      : null;
  const savingsPercent =
    typeof savingsObj.percentage === 'number' && Number.isFinite(savingsObj.percentage) && savingsObj.percentage > 0
      ? Math.round(savingsObj.percentage)
      : null;
  const rawAvailMsg =
    typeof availabilityObj.message === 'string' && availabilityObj.message.trim()
      ? availabilityObj.message.trim()
      : null;
  const rawAvailType =
    typeof availabilityObj.type === 'string' ? availabilityObj.type.trim().toUpperCase() : '';
  const availabilityMessage =
    rawAvailMsg ??
    (rawAvailType === 'IN_STOCK'
      ? 'In Stock'
      : rawAvailType === 'OUT_OF_STOCK'
        ? 'Out of Stock'
        : rawAvailType === 'PREORDER'
          ? 'Preorder'
          : null);

  return {
    asin,
    title,
    brand,
    detailPageUrl,
    imageUrl,
    priceDisplay,
    priceAmount,
    currency,
    savingsPercent,
    availabilityMessage,
    isPrimeEligible: Boolean(deliveryObj.isPrimeEligible),
    isFreeShippingEligible: Boolean(deliveryObj.isFreeShippingEligible),
  };
}

async function extractAmazonErrorDetail(res: Response, operation: string): Promise<string> {
  try {
    const raw = (await res.json()) as {
      reason?: string;
      message?: string;
      type?: string;
      errors?: { code?: string; message?: string }[];
    };
    const firstErr = Array.isArray(raw.errors) ? raw.errors[0] : undefined;
    const detail = [raw.type, raw.reason, firstErr?.code, raw.message, firstErr?.message]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .slice(0, 2)
      .join(': ')
      .slice(0, 220);
    if (detail) {
      return `Amazon Creators API ${operation} returned HTTP ${res.status} (${detail})`;
    }
  } catch {
    // ignore JSON parse errors
  }
  return `Amazon Creators API ${operation} returned HTTP ${res.status}`;
}

function setBoundedSearchCache(
  key: string,
  response: AmazonCreatorsSearchResponse,
  ttlMs = SEARCH_CACHE_TTL_MS
): void {
  if (searchCache.size >= MAX_SEARCH_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(key, {
    expiresAtMs: Date.now() + ttlMs,
    response,
  });
}

export async function searchAmazonPartsViaCreatorsApi(params: {
  query: string;
  limit?: number;
  itemPage?: number;
  cacheTtlMs?: number;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<AmazonCreatorsSearchResponse> {
  const cleanedQuery = params.query.trim().replace(/\s+/g, ' ').slice(0, 120);
  const itemCount = Math.max(1, Math.min(10, Math.round(params.limit ?? 3)));
  const itemPage = Math.max(1, Math.min(5, Math.round(params.itemPage ?? 1)));
  const cacheTtlMs = params.cacheTtlMs ?? SEARCH_CACHE_TTL_MS;
  const env = params.env ?? process.env;
  const isDefaultFetch = !params.fetchImpl;
  const fetchImpl = params.fetchImpl ?? fetch;

  const status = getAmazonCreatorsStatus(env);
  const fallbackSearchUrl = buildTaggedFallbackSearchUrl(
    cleanedQuery,
    status.partnerTag,
    status.marketplace
  );

  const config = resolveAmazonCreatorsConfig(env);
  if (!config) {
    return {
      configured: false,
      source: 'fallback_search_only',
      query: cleanedQuery,
      partnerTag: status.partnerTag,
      marketplace: status.marketplace,
      credentialVersion: status.credentialVersion,
      totalResultCount: 0,
      fallbackSearchUrl,
      items: [],
    };
  }

  const cacheKey = `${config.marketplace}:${config.partnerTag}:${itemCount}:p${itemPage}:${cleanedQuery.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now()) {
    return {
      ...cached.response,
      source: 'creators_api_cache',
    };
  }

  try {
    return await enqueueLiveUpstreamCall(isDefaultFetch, async () => {
      // Re-check cache after queue wait in case an identical in-flight request populated it
      const rechecked = searchCache.get(cacheKey);
      if (rechecked && rechecked.expiresAtMs > Date.now()) {
        return {
          ...rechecked.response,
          source: 'creators_api_cache' as const,
        };
      }

      const accessToken = await fetchCreatorsAccessToken(config, fetchImpl);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9_000);

      try {
        const res = await fetchImpl(`${CREATORS_API_BASE_URL}/searchItems`, {
          method: 'POST',
          headers: {
            Authorization: buildCreatorsAuthHeader(accessToken, config.credentialVersion),
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'x-marketplace': config.marketplace,
          },
          body: JSON.stringify({
            keywords: cleanedQuery,
            partnerTag: config.partnerTag,
            marketplace: config.marketplace,
            itemCount,
            itemPage,
            resources: [
              'images.primary.medium',
              'itemInfo.title',
              'itemInfo.byLineInfo',
              'offersV2.listings.price',
              'offersV2.listings.availability',
              'offersV2.listings.isBuyBoxWinner',
              'offersV2.listings.merchantInfo',
            ],
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            cachedToken = null;
          }
          throw new Error(await extractAmazonErrorDetail(res, 'searchItems'));
        }

        const json = (await res.json()) as {
          searchResult?: {
            totalResultCount?: number;
            searchURL?: string;
            items?: Record<string, unknown>[];
          };
          errors?: { code?: string; message?: string }[];
        };

        const rawItems = Array.isArray(json.searchResult?.items) ? json.searchResult.items : [];
        const items = rawItems
          .map((item) => normalizeCreatorsItem(item, config.partnerTag, config.marketplace))
          .filter((item): item is AmazonCreatorsProduct => item !== null)
          .slice(0, itemCount);

        const safeSearchUrl =
          sanitizeAmazonUrl(json.searchResult?.searchURL, 'retail') ?? fallbackSearchUrl;

        const result: AmazonCreatorsSearchResponse = {
          configured: true,
          source: 'creators_api_live',
          query: cleanedQuery,
          partnerTag: config.partnerTag,
          marketplace: config.marketplace,
          credentialVersion: config.credentialVersion,
          totalResultCount:
            typeof json.searchResult?.totalResultCount === 'number'
              ? json.searchResult.totalResultCount
              : items.length,
          fallbackSearchUrl: safeSearchUrl,
          items,
        };

        setBoundedSearchCache(cacheKey, result, cacheTtlMs);
        return result;
      } finally {
        clearTimeout(timeout);
      }
    });
  } catch (err) {
    return {
      configured: true,
      source: 'fallback_search_only',
      query: cleanedQuery,
      partnerTag: config.partnerTag,
      marketplace: config.marketplace,
      credentialVersion: config.credentialVersion,
      totalResultCount: 0,
      fallbackSearchUrl,
      items: [],
      errorMessage: err instanceof Error ? err.message : 'Amazon Creators API request failed',
    };
  }
}

export { SUPERSTORE_CACHE_TTL_MS };

export async function getAmazonItemsViaCreatorsApi(params: {
  asins: string[];
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<{
  configured: boolean;
  partnerTag: string;
  marketplace: string;
  items: AmazonCreatorsProduct[];
  errorMessage?: string;
}> {
  const env = params.env ?? process.env;
  const fetchImpl = params.fetchImpl ?? fetch;
  const status = getAmazonCreatorsStatus(env);
  const config = resolveAmazonCreatorsConfig(env);

  const cleanAsins = Array.from(
    new Set(
      params.asins
        .map((a) => a.trim().toUpperCase())
        .filter((a) => /^[A-Z0-9]{10}$/.test(a))
    )
  ).slice(0, 10);

  if (!config || cleanAsins.length === 0) {
    return {
      configured: Boolean(config),
      partnerTag: status.partnerTag,
      marketplace: status.marketplace,
      items: [],
    };
  }

  try {
    const accessToken = await fetchCreatorsAccessToken(config, fetchImpl);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9_000);
    try {
      const res = await fetchImpl(`${CREATORS_API_BASE_URL}/getItems`, {
        method: 'POST',
        headers: {
          Authorization: buildCreatorsAuthHeader(accessToken, config.credentialVersion),
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-marketplace': config.marketplace,
        },
        body: JSON.stringify({
          itemIds: cleanAsins,
          itemIdType: 'ASIN',
          partnerTag: config.partnerTag,
          marketplace: config.marketplace,
          resources: [
            'images.primary.medium',
            'itemInfo.title',
            'itemInfo.byLineInfo',
            'offersV2.listings.price',
            'offersV2.listings.availability',
            'offersV2.listings.isBuyBoxWinner',
            'offersV2.listings.merchantInfo',
          ],
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          cachedToken = null;
        }
        throw new Error(await extractAmazonErrorDetail(res, 'getItems'));
      }

      const json = (await res.json()) as {
        itemsResult?: { items?: Record<string, unknown>[] };
      };
      const rawItems = Array.isArray(json.itemsResult?.items) ? json.itemsResult.items : [];
      const items = rawItems
        .map((item) => normalizeCreatorsItem(item, config.partnerTag, config.marketplace))
        .filter((item): item is AmazonCreatorsProduct => item !== null);

      return {
        configured: true,
        partnerTag: config.partnerTag,
        marketplace: config.marketplace,
        items,
      };
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    return {
      configured: true,
      partnerTag: config.partnerTag,
      marketplace: config.marketplace,
      items: [],
      errorMessage: err instanceof Error ? err.message : 'Amazon Creators API getItems failed',
    };
  }
}
