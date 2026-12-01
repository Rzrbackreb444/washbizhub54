import {
  usStateCodeSchema,
  utilityRatesResultSchema,
  type UtilityRatesResult,
} from '../../shared/schemas/underwritingIntel.ts';

const EIA_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const EIA_TIMEOUT_MS = 15_000;

interface CacheEntry {
  data: UtilityRatesResult;
  expiresAt: number;
}

const eiaStateCache = new Map<string, CacheEntry>();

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
}

interface EiaRow {
  period?: string | number;
  price?: string | number | null;
  value?: string | number | null;
  process?: string;
}

interface EiaV2Response {
  response?: {
    data?: EiaRow[];
  };
  error?: string;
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

async function fetchJsonWithTimeout(
  url: string,
  fetchImpl: typeof fetch,
  attempt = 0
): Promise<EiaV2Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), EIA_TIMEOUT_MS);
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
      const upstreamMessage =
        parsed?.error || `EIA API responded with HTTP ${res.status}.`;
      throw new EiaUtilityError(upstreamMessage, 502);
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new EiaUtilityError('EIA API returned malformed JSON.', 502);
    }
    return parsed;
  } catch (err) {
    if (err instanceof EiaUtilityError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      if (attempt < 1) {
        return fetchJsonWithTimeout(url, fetchImpl, attempt + 1);
      }
      throw new EiaUtilityError('EIA API request timed out after 15 seconds.', 504);
    }
    throw new EiaUtilityError(
      `Failed to contact U.S. EIA API: ${err instanceof Error ? err.message : 'Network error'}`,
      502
    );
  } finally {
    clearTimeout(timeout);
  }
}

export interface FetchEiaUtilityOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}

/**
 * Fetches live state-level commercial electricity (cents/kWh) and commercial
 * natural gas ($/Mcf) rates from U.S. EIA API v2 with 24-hour in-memory caching.
 * Fails loud (503/400/502) — never silently falls back to mocked numbers.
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
  const cachedEntry = eiaStateCache.get(state);
  if (cachedEntry && cachedEntry.expiresAt > now) {
    return { data: cachedEntry.data, cached: true };
  }

  const fetchImpl = options.fetchImpl ?? fetch;

  const electricParams = new URLSearchParams({
    api_key: apiKey,
    frequency: 'monthly',
    'data[0]': 'price',
    'facets[stateid][]': state,
    'facets[sectorid][]': 'COM',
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
    'sort[0][column]': 'period',
    'sort[0][direction]': 'desc',
    length: '6',
  });
  const gasUrl = `https://api.eia.gov/v2/natural-gas/pri/sum/data/?${gasParams.toString()}`;

  const [electricPayload, gasPayload] = await Promise.all([
    fetchJsonWithTimeout(electricUrl, fetchImpl),
    fetchJsonWithTimeout(gasUrl, fetchImpl),
  ]);

  const electricLatest = parseLatestNumericRow(electricPayload.response?.data, 'price');
  if (!electricLatest) {
    throw new EiaUtilityError(
      `No live EIA commercial electricity rate found for state ${state}.`,
      502
    );
  }

  const gasLatest = parseLatestNumericRow(gasPayload.response?.data, 'value');
  if (!gasLatest) {
    throw new EiaUtilityError(
      `No live EIA commercial natural gas rate found for state ${state}.`,
      502
    );
  }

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
    fetchedAt: new Date(now).toISOString(),
  });

  eiaStateCache.set(state, {
    data: result,
    expiresAt: now + EIA_CACHE_TTL_MS,
  });

  return { data: result, cached: false };
}
