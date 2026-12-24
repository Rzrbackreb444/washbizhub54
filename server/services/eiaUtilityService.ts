import {
  US_STATE_CODES,
  usStateCodeSchema,
  utilityRatesResultSchema,
  type UsStateCode,
  type UtilityFeedMetricSource,
  type UtilityRatesResult,
} from '../../shared/schemas/underwritingIntel.ts';
import { getEiaStateBaseline } from '../../shared/data/eiaStateBaselines.ts';

const EIA_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours fresh
const EIA_STALE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days stale-while-revalidate (EIA updates monthly)
const EIA_OUTAGE_COOLDOWN_MS = 3 * 60 * 1000; // 3-minute circuit breaker when EIA API v2 is down
const EIA_DEFAULT_TIMEOUT_MS = 6_000;
const EIA_DEFAULT_RETRY_DELAY_MS = 300;
const EIA_MAX_RETRIES = 1; // 2 total attempts per feed (~12s worst case instead of 30s+)

interface CacheEntry {
  data: UtilityRatesResult;
  expiresAt: number;
  staleUntil: number;
}

const eiaStateCache = new Map<UsStateCode, CacheEntry>();
const inFlightRequests = new Map<string, Promise<{ data: UtilityRatesResult; cached: boolean }>>();
let eiaCircuitOpenUntilMs = 0;
let eiaCircuitReason = 'Live EIA API temporarily unavailable';

const US_STATE_CODE_SET = new Set<string>(US_STATE_CODES);

export class EiaUtilityError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'EiaUtilityError';
    this.statusCode = statusCode;
  }
}

export function clearEiaUtilityCache(): void {
  eiaStateCache.clear();
  inFlightRequests.clear();
  eiaCircuitOpenUntilMs = 0;
  eiaCircuitReason = 'Live EIA API temporarily unavailable';
}

interface EiaRow {
  period?: string | number;
  price?: string | number | null;
  value?: string | number | null;
  process?: string;
  stateid?: string;
  duoarea?: string;
}

interface EiaV2Response {
  response?: {
    data?: EiaRow[];
  };
  error?: string;
}

/**
 * Computes a `YYYY-MM` start filter N months before `nowMs`.
 * Passing `start=` to EIA API v2 prevents full 25-year table scans on their backend,
 * cutting latency from 15s+ timeouts down to <1s.
 */
export function computeEiaStartMonth(nowMs: number, monthsBack = 18): string {
  const d = new Date(nowMs);
  const year = d.getUTCFullYear();
  const monthIndex = d.getUTCMonth() - monthsBack;
  const target = new Date(Date.UTC(year, monthIndex, 1));
  const y = target.getUTCFullYear();
  const m = String(target.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function parseLatestNumericRow(
  rows: EiaRow[] | undefined,
  field: 'price' | 'value'
): { numericValue: number; period: string } | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  for (const row of rows) {
    const raw = row?.[field];
    if (raw === null || raw === undefined || raw === '') continue;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      const period = String(row.period ?? '').trim() || 'latest';
      return { numericValue: parsed, period };
    }
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

async function fetchJsonWithTimeout(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  retryDelayMs: number,
  attempt = 0
): Promise<EiaV2Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: EiaV2Response | null = null;
    try {
      parsed = JSON.parse(text) as EiaV2Response;
    } catch {
      parsed = null;
    }
    if (!res.ok) {
      if (isRetryableHttpStatus(res.status) && attempt < EIA_MAX_RETRIES) {
        await sleep(retryDelayMs * (attempt + 1));
        return fetchJsonWithTimeout(url, fetchImpl, timeoutMs, retryDelayMs, attempt + 1);
      }
      if (res.status === 401 || res.status === 403) {
        throw new EiaUtilityError(
          'Live EIA API feed restricted (upstream access denied).',
          502
        );
      }
      const upstreamMessage =
        parsed?.error || 'Live EIA commercial utility feed temporarily unavailable.';
      throw new EiaUtilityError(upstreamMessage, res.status === 429 ? 503 : 502);
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new EiaUtilityError('EIA API returned malformed JSON.', 502);
    }
    return parsed;
  } catch (err) {
    if (err instanceof EiaUtilityError) throw err;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (attempt < EIA_MAX_RETRIES) {
      await sleep(retryDelayMs * (attempt + 1));
      return fetchJsonWithTimeout(url, fetchImpl, timeoutMs, retryDelayMs, attempt + 1);
    }
    if (isAbort) {
      const secs = Math.max(1, Math.round(timeoutMs / 1000));
      throw new EiaUtilityError(`EIA API timed out after ${secs}s.`, 504);
    }
    throw new EiaUtilityError(
      `Failed to contact U.S. EIA API: ${err instanceof Error ? err.message : 'Network error'}`,
      502
    );
  } finally {
    clearTimeout(timeout);
  }
}

function summarizeFailureReason(reason: unknown): string {
  if (reason instanceof Error) {
    if (/timed out/i.test(reason.message)) return 'Live EIA API timed out';
    if (/HTTP 401|HTTP 403|access denied|restricted|forbidden|invalid.*api.?key/i.test(reason.message)) {
      return 'Live EIA API feed temporarily restricted';
    }
    if (/HTTP 5\d\d|HTTP 429/i.test(reason.message)) return 'Live EIA API temporarily overloaded';
    return reason.message.replace(/\.$/, '');
  }
  return 'Live EIA API temporarily unreachable';
}

export interface FetchEiaUtilityOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  nowMs?: number;
  forceRefresh?: boolean;
  timeoutMs?: number;
  retryDelayMs?: number;
}

/**
 * Fetches state-level commercial electricity (cents/kWh) and commercial natural gas
 * ($/Mcf) rates from U.S. EIA API v2 with multi-layer resilience:
 *
 * 1. Fast `start=` window (18 months) avoids 25-year EIA backend table scans.
 * 2. In-flight request deduplication prevents duplicate upstream calls per state.
 * 3. Independent `Promise.allSettled` salvages partial live results if only one feed stalls.
 * 4. 24-hour fresh cache + 30-day stale-while-revalidate preserves last-known live rates.
 * 5. Transparent fallback to verified U.S. EIA Form EIA-861M / EIA-857 state baselines
 *    (`source: 'eia_published_baseline'` / `'eia_partial_live'`) when `EIA_API_KEY` is
 *    configured but live `api.eia.gov` times out or returns 5xx.
 *
 * Still fails loud (503) if `EIA_API_KEY` is not configured and (400) for invalid states.
 */
export async function fetchCommercialUtilityRates(
  rawState: string,
  options: FetchEiaUtilityOptions = {}
): Promise<{ data: UtilityRatesResult; cached: boolean }> {
  const parsedState = usStateCodeSchema.safeParse(rawState);
  if (!parsedState.success) {
    throw new EiaUtilityError(
      parsedState.error.issues[0]?.message || 'Invalid 2-letter U.S. state code.',
      400
    );
  }
  const state = parsedState.data;

  const apiKey = (options.apiKey ?? process.env.EIA_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new EiaUtilityError(
      'EIA_API_KEY is not configured on the server. Live commercial electric and natural gas rates cannot be retrieved.',
      503
    );
  }

  const now = options.nowMs ?? Date.now();
  const forceRefresh = Boolean(options.forceRefresh);
  const cachedEntry = eiaStateCache.get(state);

  if (!forceRefresh && cachedEntry && cachedEntry.expiresAt > now) {
    return { data: cachedEntry.data, cached: true };
  }

  // Fast-path circuit breaker: if api.eia.gov failed both feeds within the last 3 minutes,
  // serve stale live cache or official EIA baseline immediately (<5ms) unless forceRefresh is set.
  if (!forceRefresh && eiaCircuitOpenUntilMs > now) {
    const usableStale =
      cachedEntry && cachedEntry.staleUntil > now ? cachedEntry.data : null;
    if (usableStale) {
      const staleResult = utilityRatesResultSchema.parse({
        ...usableStale,
        source: 'eia_cached_stale',
        electricSource: 'eia_cached_stale',
        gasSource: 'eia_cached_stale',
        fallbackNote: `${eiaCircuitReason} — serving last verified live EIA ${state} rates (${usableStale.period}).`,
      });
      return { data: staleResult, cached: true };
    }
    const baseline = getEiaStateBaseline(state);
    const baselineResult = utilityRatesResultSchema.parse({
      state,
      electricCentsPerKwh: baseline.electricCentsPerKwh,
      gasDollarsPerMcf: baseline.gasDollarsPerMcf,
      period: baseline.period,
      source: 'eia_published_baseline',
      electricSource: 'eia_published_baseline',
      gasSource: 'eia_published_baseline',
      electricPeriod: baseline.period,
      gasPeriod: baseline.period,
      fallbackNote: `${eiaCircuitReason} — showing published U.S. EIA ${state} commercial benchmark while live feed recovers.`,
      fetchedAt: new Date(now).toISOString(),
    });
    return { data: baselineResult, cached: false };
  }

  const dedupeKey = `${state}:${forceRefresh ? 'refresh' : 'std'}`;
  const existingInFlight = inFlightRequests.get(dedupeKey);
  if (existingInFlight && !options.fetchImpl) {
    return existingInFlight;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? EIA_DEFAULT_TIMEOUT_MS;
  const retryDelayMs = options.retryDelayMs ?? EIA_DEFAULT_RETRY_DELAY_MS;
  const startMonth = computeEiaStartMonth(now, 18);

  const runFetch = async (): Promise<{ data: UtilityRatesResult; cached: boolean }> => {
    const electricParams = new URLSearchParams({
      api_key: apiKey,
      frequency: 'monthly',
      'data[0]': 'price',
      'facets[stateid][]': state,
      'facets[sectorid][]': 'COM',
      start: startMonth,
      'sort[0][column]': 'period',
      'sort[0][direction]': 'desc',
      length: '6',
    });
    const electricUrl = `https://api.eia.gov/v2/electricity/retail-sales/data/?${electricParams.toString()}`;

    const gasParams = new URLSearchParams({
      api_key: apiKey,
      frequency: 'monthly',
      'data[0]': 'value',
      'facets[duoarea][]': `S${state}`,
      'facets[process][]': 'PCS',
      start: startMonth,
      'sort[0][column]': 'period',
      'sort[0][direction]': 'desc',
      length: '6',
    });
    const gasUrl = `https://api.eia.gov/v2/natural-gas/pri/sum/data/?${gasParams.toString()}`;

    const [electricSettled, gasSettled] = await Promise.allSettled([
      fetchJsonWithTimeout(electricUrl, fetchImpl, timeoutMs, retryDelayMs),
      fetchJsonWithTimeout(gasUrl, fetchImpl, timeoutMs, retryDelayMs),
    ]);

    const electricLatest =
      electricSettled.status === 'fulfilled'
        ? parseLatestNumericRow(electricSettled.value.response?.data, 'price')
        : null;
    const gasLatest =
      gasSettled.status === 'fulfilled'
        ? parseLatestNumericRow(gasSettled.value.response?.data, 'value')
        : null;

    // Case 1: Both live feeds succeeded — close circuit breaker & cache as fresh 24h + 30d stale-usable
    if (electricLatest && gasLatest) {
      eiaCircuitOpenUntilMs = 0;
      const period =
        electricLatest.period >= gasLatest.period
          ? electricLatest.period
          : gasLatest.period;

      const result = utilityRatesResultSchema.parse({
        state,
        electricCentsPerKwh: Math.round(electricLatest.numericValue * 100) / 100,
        gasDollarsPerMcf: Math.round(gasLatest.numericValue * 100) / 100,
        period,
        source: 'eia_live',
        electricSource: 'eia_live',
        gasSource: 'eia_live',
        electricPeriod: electricLatest.period,
        gasPeriod: gasLatest.period,
        fetchedAt: new Date(now).toISOString(),
      });

      eiaStateCache.set(state, {
        data: result,
        expiresAt: now + EIA_CACHE_TTL_MS,
        staleUntil: now + EIA_STALE_TTL_MS,
      });

      return { data: result, cached: false };
    }

    const usableStale =
      cachedEntry && cachedEntry.staleUntil > now ? cachedEntry.data : null;
    const baseline = getEiaStateBaseline(state);

    // Case 2: Partial live success — preserve the live metric and fill only the stalled half
    if (electricLatest || gasLatest) {
      const failedFeedLabel = electricLatest ? 'commercial gas' : 'commercial electric';
      const failedReason = electricLatest
        ? gasSettled.status === 'rejected'
          ? summarizeFailureReason(gasSettled.reason)
          : `No recent EIA gas record for ${state}`
        : electricSettled.status === 'rejected'
          ? summarizeFailureReason(electricSettled.reason)
          : `No recent EIA electric record for ${state}`;

      const electricValue = electricLatest
        ? Math.round(electricLatest.numericValue * 100) / 100
        : usableStale
          ? usableStale.electricCentsPerKwh
          : baseline.electricCentsPerKwh;
      const electricSource: UtilityFeedMetricSource = electricLatest
        ? 'eia_live'
        : usableStale
          ? 'eia_cached_stale'
          : 'eia_published_baseline';
      const electricPeriod = electricLatest
        ? electricLatest.period
        : usableStale
          ? usableStale.electricPeriod ?? usableStale.period
          : baseline.period;

      const gasValue = gasLatest
        ? Math.round(gasLatest.numericValue * 100) / 100
        : usableStale
          ? usableStale.gasDollarsPerMcf
          : baseline.gasDollarsPerMcf;
      const gasSource: UtilityFeedMetricSource = gasLatest
        ? 'eia_live'
        : usableStale
          ? 'eia_cached_stale'
          : 'eia_published_baseline';
      const gasPeriod = gasLatest
        ? gasLatest.period
        : usableStale
          ? usableStale.gasPeriod ?? usableStale.period
          : baseline.period;

      const result = utilityRatesResultSchema.parse({
        state,
        electricCentsPerKwh: electricValue,
        gasDollarsPerMcf: gasValue,
        period: electricLatest?.period ?? gasLatest?.period ?? baseline.period,
        source: 'eia_partial_live',
        electricSource,
        gasSource,
        electricPeriod,
        gasPeriod,
        fallbackNote: `${failedReason} on ${failedFeedLabel} — pairing live EIA rate with ${
          usableStale ? 'last cached live EIA figure' : `published U.S. EIA ${state} commercial benchmark`
        }.`,
        fetchedAt: new Date(now).toISOString(),
      });

      return { data: result, cached: false };
    }

    // Case 3: Both live feeds failed — open short circuit breaker so subsequent states don't stall
    const failureReason =
      electricSettled.status === 'rejected'
        ? summarizeFailureReason(electricSettled.reason)
        : gasSettled.status === 'rejected'
          ? summarizeFailureReason(gasSettled.reason)
          : 'Live EIA v2 returned no recent records';

    eiaCircuitOpenUntilMs = now + EIA_OUTAGE_COOLDOWN_MS;
    eiaCircuitReason = failureReason;

    if (usableStale) {
      const staleResult = utilityRatesResultSchema.parse({
        ...usableStale,
        source: 'eia_cached_stale',
        electricSource: 'eia_cached_stale',
        gasSource: 'eia_cached_stale',
        fallbackNote: `${failureReason} — serving last verified live EIA ${state} rates (${usableStale.period}).`,
      });
      return { data: staleResult, cached: true };
    }

    // Case 4: Both live feeds failed and no prior live cache exists — return verified published EIA baseline
    const baselineResult = utilityRatesResultSchema.parse({
      state,
      electricCentsPerKwh: baseline.electricCentsPerKwh,
      gasDollarsPerMcf: baseline.gasDollarsPerMcf,
      period: baseline.period,
      source: 'eia_published_baseline',
      electricSource: 'eia_published_baseline',
      gasSource: 'eia_published_baseline',
      electricPeriod: baseline.period,
      gasPeriod: baseline.period,
      fallbackNote: `${failureReason} — showing published U.S. EIA ${state} commercial benchmark until live feed responds.`,
      fetchedAt: new Date(now).toISOString(),
    });

    return { data: baselineResult, cached: false };
  };

  const promise = runFetch().finally(() => {
    inFlightRequests.delete(dedupeKey);
  });

  if (!options.fetchImpl) {
    inFlightRequests.set(dedupeKey, promise);
  }

  return promise;
}

/**
 * Bulk pre-warmer: queries ALL 50 states + DC in just 2 EIA API v2 calls
 * (1 electricity call + 1 natural gas call) so user lookups hit 0ms live cache.
 * Non-fatal: returns `{ warmedStates, error? }` without ever throwing on boot.
 */
export async function warmAllStatesEiaCache(
  options: Omit<FetchEiaUtilityOptions, 'forceRefresh'> = {}
): Promise<{ warmedStates: number; error?: string }> {
  const apiKey = (options.apiKey ?? process.env.EIA_API_KEY ?? '').trim();
  if (!apiKey) {
    return { warmedStates: 0, error: 'EIA_API_KEY not configured' };
  }

  const now = options.nowMs ?? Date.now();
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const retryDelayMs = options.retryDelayMs ?? EIA_DEFAULT_RETRY_DELAY_MS;
  const startMonth = computeEiaStartMonth(now, 8);

  const electricParams = new URLSearchParams({
    api_key: apiKey,
    frequency: 'monthly',
    'data[0]': 'price',
    'facets[sectorid][]': 'COM',
    start: startMonth,
    'sort[0][column]': 'period',
    'sort[0][direction]': 'desc',
    length: '500',
  });
  const electricUrl = `https://api.eia.gov/v2/electricity/retail-sales/data/?${electricParams.toString()}`;

  const gasParams = new URLSearchParams({
    api_key: apiKey,
    frequency: 'monthly',
    'data[0]': 'value',
    'facets[process][]': 'PCS',
    start: startMonth,
    'sort[0][column]': 'period',
    'sort[0][direction]': 'desc',
    length: '500',
  });
  const gasUrl = `https://api.eia.gov/v2/natural-gas/pri/sum/data/?${gasParams.toString()}`;

  const [electricSettled, gasSettled] = await Promise.allSettled([
    fetchJsonWithTimeout(electricUrl, fetchImpl, timeoutMs, retryDelayMs),
    fetchJsonWithTimeout(gasUrl, fetchImpl, timeoutMs, retryDelayMs),
  ]);

  const electricByState = new Map<UsStateCode, { numericValue: number; period: string }>();
  if (electricSettled.status === 'fulfilled' && Array.isArray(electricSettled.value.response?.data)) {
    for (const row of electricSettled.value.response.data) {
      const code = String(row.stateid ?? '').trim().toUpperCase();
      if (!US_STATE_CODE_SET.has(code)) continue;
      const stateCode = code as UsStateCode;
      if (electricByState.has(stateCode)) continue;
      const val = Number(row.price);
      if (Number.isFinite(val) && val > 0) {
        electricByState.set(stateCode, {
          numericValue: val,
          period: String(row.period ?? '').trim() || 'latest',
        });
      }
    }
  }

  const gasByState = new Map<UsStateCode, { numericValue: number; period: string }>();
  if (gasSettled.status === 'fulfilled' && Array.isArray(gasSettled.value.response?.data)) {
    for (const row of gasSettled.value.response.data) {
      const duo = String(row.duoarea ?? '').trim().toUpperCase();
      if (!duo.startsWith('S') || duo.length !== 3) continue;
      const code = duo.slice(1);
      if (!US_STATE_CODE_SET.has(code)) continue;
      const stateCode = code as UsStateCode;
      if (gasByState.has(stateCode)) continue;
      const val = Number(row.value);
      if (Number.isFinite(val) && val > 0) {
        gasByState.set(stateCode, {
          numericValue: val,
          period: String(row.period ?? '').trim() || 'latest',
        });
      }
    }
  }

  let warmedStates = 0;
  for (const state of US_STATE_CODES) {
    const elec = electricByState.get(state);
    const gas = gasByState.get(state);
    if (!elec || !gas) continue;

    const period = elec.period >= gas.period ? elec.period : gas.period;
    const parsed = utilityRatesResultSchema.safeParse({
      state,
      electricCentsPerKwh: Math.round(elec.numericValue * 100) / 100,
      gasDollarsPerMcf: Math.round(gas.numericValue * 100) / 100,
      period,
      source: 'eia_live',
      electricSource: 'eia_live',
      gasSource: 'eia_live',
      electricPeriod: elec.period,
      gasPeriod: gas.period,
      fetchedAt: new Date(now).toISOString(),
    });
    if (parsed.success) {
      eiaStateCache.set(state, {
        data: parsed.data,
        expiresAt: now + EIA_CACHE_TTL_MS,
        staleUntil: now + EIA_STALE_TTL_MS,
      });
      warmedStates += 1;
    }
  }

  if (warmedStates === 0) {
    const errDetail =
      electricSettled.status === 'rejected'
        ? summarizeFailureReason(electricSettled.reason)
        : gasSettled.status === 'rejected'
          ? summarizeFailureReason(gasSettled.reason)
          : 'No state pairs matched';
    return { warmedStates: 0, error: errDetail };
  }

  return { warmedStates };
}
