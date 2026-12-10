import { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Package, RefreshCw } from 'lucide-react';

export interface LiveAmazonProduct {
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

interface AmazonPartsSearchApiResponse {
  configured: boolean;
  source: 'creators_api_live' | 'creators_api_cache' | 'fallback_search_only';
  query: string;
  partnerTag: string;
  marketplace: string;
  totalResultCount: number;
  fallbackSearchUrl: string;
  items: LiveAmazonProduct[];
  errorMessage?: string;
}

interface AmazonCreatorsPartsPanelProps {
  query: string;
  brand?: string | null;
  partNumber?: string | null;
  fallbackUrl: string;
  limit?: number;
}

export default function AmazonCreatorsPartsPanel({
  query,
  brand,
  partNumber,
  fallbackUrl,
  limit = 3,
}: AmazonCreatorsPartsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AmazonPartsSearchApiResponse | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function runSearch() {
      setLoading(true);
      setFetchError(null);
      try {
        const params = new URLSearchParams({
          q: query,
          limit: String(limit),
        });
        if (brand && brand !== 'ALL') params.set('brand', brand);
        if (partNumber && partNumber.trim().length >= 3) {
          params.set('partNumber', partNumber.trim());
        }

        const res = await fetch(`/api/amazon/parts-search?${params.toString()}`, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          throw new Error(`Lookup returned HTTP ${res.status}`);
        }
        const json = (await res.json()) as AmazonPartsSearchApiResponse;
        if (!cancelled) {
          setData(json);
        }
      } catch (err) {
        if (!cancelled && !(err instanceof DOMException && err.name === 'AbortError')) {
          setFetchError(err instanceof Error ? err.message : 'Unable to reach Amazon parts lookup');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void runSearch();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [query, brand, partNumber, limit, reloadNonce]);

  const effectiveFallbackUrl = data?.fallbackSearchUrl || fallbackUrl;

  return (
    <div
      data-testid="amazon-creators-live-panel"
      className="rounded-lg bg-[#07101F] border border-amber-500/30 p-3 space-y-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2 text-[11px] font-mono">
          <span className="font-bold text-amber-300">Amazon Creators API</span>
          <span className="text-slate-600">&middot;</span>
          <span className="text-slate-400">
            Associate Tag: {data?.partnerTag || 'nicholaskreme-20'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            disabled={loading}
            className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <a
            href={effectiveFallbackUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-bold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1"
          >
            <span>All Results</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>
      </div>

      {loading && (
        <div className="py-3 flex items-center gap-2 text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-amber-300 shrink-0" aria-hidden="true" />
          <span>Querying live Amazon Associates catalog for matching parts &amp; pricing...</span>
        </div>
      )}

      {!loading && fetchError && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
          <span>Live catalog request unavailable ({fetchError}). Use direct tagged search:</span>
          <a
            href={effectiveFallbackUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[11px] font-bold text-amber-200 inline-flex items-center gap-1.5"
          >
            <span>Open Amazon Search</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>
      )}

      {!loading && !fetchError && data && data.items.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {data.items.map((item) => (
            <a
              key={item.asin}
              href={item.detailPageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-[#0A1628] border border-slate-800 hover:border-amber-400/60 p-2.5 flex flex-col justify-between gap-2.5 transition-colors group"
            >
              <div className="flex items-start gap-2.5">
                {item.imageUrl ? (
                  <div className="w-12 h-12 rounded bg-white p-1 shrink-0 flex items-center justify-center overflow-hidden">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-12 h-12 rounded bg-slate-900 border border-slate-800 shrink-0 flex items-center justify-center">
                    <Package className="w-5 h-5 text-slate-500" aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-[11px] font-bold text-white group-hover:text-amber-200 line-clamp-2 leading-snug">
                    {item.title}
                  </div>
                  {item.brand && (
                    <div className="text-[10px] text-slate-400 truncate">{item.brand}</div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                <div className="space-y-0.5">
                  <div className="font-mono text-xs font-extrabold text-[#C8A661] tabular-nums">
                    {item.priceDisplay || 'Check Amazon Price'}
                    {item.savingsPercent && (
                      <span className="ml-1.5 text-[10px] text-emerald-400">
                        -{item.savingsPercent}%
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {[
                      item.isPrimeEligible ? 'Prime' : null,
                      item.availabilityMessage || 'Ships via Amazon',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <span className="text-[11px] font-bold text-amber-300 inline-flex items-center gap-1 shrink-0">
                  <span>Order</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </span>
              </div>
            </a>
          ))}
        </div>
      )}

      {!loading && !fetchError && data && data.items.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 text-slate-300">
          <p className="text-[11px] leading-relaxed max-w-xl">
            {data.configured
              ? data.errorMessage
                ? `Amazon Creators API returned a temporary lookup issue. Open direct tagged Amazon results for "${data.query}":`
                : `No exact ASIN match returned for "${data.query}". Browse all matching commercial parts on Amazon:`
              : `Direct Amazon Associates link ready (${data.partnerTag}). Add AMAZON_CREATORS_CREDENTIAL_ID and AMAZON_CREATORS_CREDENTIAL_SECRET in server secrets to display live ASIN photos, stock, and prices inline.`}
          </p>
          <a
            href={effectiveFallbackUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[34px] px-3 py-1.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[11px] font-bold text-amber-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Open Tagged Amazon Search</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>
      )}
    </div>
  );
}
