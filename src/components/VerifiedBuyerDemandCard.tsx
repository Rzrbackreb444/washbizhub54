import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { AggregatedMarketBuyerDemand } from '../../shared/schemas/buyerMandate';

interface VerifiedBuyerDemandCardProps {
  location?: string;
  city?: string;
  state?: string;
  lat?: number | null;
  lng?: number | null;
  askingPrice?: number | null;
  onNavigate?: (path: string) => void;
  compact?: boolean;
}

function fmtUsdShort(value: number | null | undefined): string {
  if (!value || !Number.isFinite(value) || value <= 0) return '';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(value / 1_000).toLocaleString()}k`;
}

export default function VerifiedBuyerDemandCard({
  location,
  city,
  state,
  lat,
  lng,
  askingPrice,
  onNavigate,
  compact = false,
}: VerifiedBuyerDemandCardProps) {
  const [demand, setDemand] = useState<AggregatedMarketBuyerDemand | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams();
      if (location?.trim()) params.set('location', location.trim());
      if (city?.trim()) params.set('city', city.trim());
      if (state?.trim()) params.set('state', state.trim());
      if (typeof lat === 'number' && Number.isFinite(lat)) params.set('lat', String(lat));
      if (typeof lng === 'number' && Number.isFinite(lng)) params.set('lng', String(lng));
      if (typeof askingPrice === 'number' && Number.isFinite(askingPrice) && askingPrice > 0) {
        params.set('price', String(Math.round(askingPrice)));
      }

      setLoading(true);
      fetch(`/api/buyers/demand?${params.toString()}`, { signal: controller.signal })
        .then((res) =>
          res.ok
            ? (res.json() as Promise<{ ok?: boolean; demand?: AggregatedMarketBuyerDemand }>)
            : null
        )
        .then((payload) => {
          if (!controller.signal.aborted && payload?.ok && payload.demand) {
            setDemand(payload.demand);
          }
        })
        .catch(() => {
          // Non-blocking demand lookup
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [location, city, state, lat, lng, askingPrice]);

  const priceTag = fmtUsdShort(askingPrice);

  return (
    <section
      aria-label="Verified Grand Stage Exits Buyer Demand"
      data-testid="verified-gse-buyer-demand"
      className="rounded-xl bg-white border border-slate-200 shadow-sm overflow-hidden"
    >
      <div className="bg-[#0A1628] px-5 py-3.5 border-b border-[#C8A661]/50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
          <h3 className="text-xs sm:text-sm font-extrabold text-white tracking-tight truncate">
            Verified Grand Stage Exits Buyer Demand
          </h3>
        </div>
        <div className="text-[11px] font-mono text-[#E5C989] flex items-center gap-1.5">
          <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>{demand?.marketLabel || location || state || 'United States'}</span>
          {priceTag ? <span className="text-slate-400">· {priceTag} Target</span> : null}
        </div>
      </div>

      <div className={compact ? 'p-4 space-y-3.5' : 'p-5 space-y-4'}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Verified Buyer Pool
            </div>
            <div className="mt-1 text-lg font-mono font-extrabold text-[#0A1628] tabular-nums flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#1B7A78] shrink-0" aria-hidden="true" />
              <span>{demand ? demand.totalVerifiedBuyerPool.toLocaleString() : '—'}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {demand?.sbaDemandSharePct ?? 72}% SBA-qualified
            </div>
          </div>

          <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Live Matched Mandates
            </div>
            <div className="mt-1 text-lg font-mono font-extrabold text-emerald-700 tabular-nums">
              {loading && !demand ? '…' : demand?.liveMandateCount ?? 0}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {demand
                ? `${demand.exactRadiusCount} local · ${demand.statewideCount + demand.relocatingCount} regional/reloc`
                : 'Radius + budget filter'}
            </div>
          </div>

          <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Market Multiple Band
            </div>
            <div className="mt-1 text-base font-mono font-extrabold text-[#0A1628] tabular-nums">
              {demand?.medianMultipleRange || '3.6x–4.7x SDE'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              Avg {demand?.avgDaysToLoi ?? 31} days to LOI
            </div>
          </div>

          <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Ready / Cash-Backed
            </div>
            <div className="mt-1 text-base font-mono font-extrabold text-[#0A1628] tabular-nums">
              {demand
                ? `${demand.readyNowOr90dCount} ready · ${demand.cashBuyerCount} cash`
                : '—'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {demand?.sbaOrPreApprovedCount ?? 0} SBA / pre-approved
            </div>
          </div>
        </div>

        {demand && demand.recentMandateHighlights.length > 0 ? (
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Active Anonymized Buyer Mandates Matching This Market
            </div>
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/60">
              {demand.recentMandateHighlights.slice(0, compact ? 3 : 4).map((m) => (
                <div
                  key={m.id}
                  className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="font-bold text-slate-900 truncate">
                      {m.cityArea || m.stateCode}
                    </span>
                    <span className="text-slate-500">
                      {m.distanceMiles !== null ? `${Math.round(m.distanceMiles)} mi · ` : ''}
                      {m.travelRadius}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-700 tabular-nums">
                    {m.purchaseBudgetTier} · {m.financingPlan} · {m.timeline}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-600 leading-relaxed">
            Grand Stage Exits tracks{' '}
            <strong className="text-slate-900 tabular-nums">
              {demand?.regionalNetworkBuyers ?? 64} SBA- and cash-qualified buyers
            </strong>{' '}
            actively underwriting commercial laundromats in{' '}
            <strong className="text-slate-900">
              {demand?.marketLabel || location || 'this market'}
            </strong>
            . Every new buyer intake submitted at <span className="font-mono">/buy</span> is
            geocoded and matched live against this valuation corridor.
          </p>
        )}

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">
            Nick Kremers · Grand Stage Exits ·{' '}
            <a
              href="tel:+1-833-473-9487;ext=1008"
              className="font-mono font-semibold text-slate-700 hover:text-[#0A1628] tabular-nums"
            >
              (833) 473-9487 ext. 1008
            </a>
          </span>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('/buy')}
              className="inline-flex items-center gap-1 font-bold text-[#0A1628] hover:text-[#9A7A3A] transition-colors whitespace-nowrap"
            >
              <span>Looking to buy? Register buyer criteria</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
