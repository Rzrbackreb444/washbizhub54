import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calculator,
  CheckCircle2,
  Flame,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import SeoHead from '../components/SeoHead';
import {
  getMetroMarketBySlug,
  METRO_MARKET_GUIDES,
  type MetroMarketGuide,
} from '../config/metro-markets';
import { STATE_DATA, type StateData } from '../data/state-laundromat-data';
import {
  computeDynamicMarketBenchmark,
  type DynamicMarketBenchmark,
} from '../engines/market-benchmarks';
import { getEiaStateBaseline } from '../../shared/data/eiaStateBaselines';
import type { UsStateCode } from '../../shared/schemas/underwritingIntel';
import {
  buildMetroMarketSeo,
  buildStateMarketSeo,
  SEO_METADATA,
} from '../config/seoMetadata';
import {
  buildMarketsHubJsonLd,
  buildMetroMarketJsonLd,
  buildStateMarketJsonLd,
} from '../lib/seo-schemas';

interface MetroMarketsPageProps {
  slug?: string | null;
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function buildBaselineBenchmarkForMetro(metro: MetroMarketGuide): DynamicMarketBenchmark {
  const eia = getEiaStateBaseline(metro.state as UsStateCode);
  return computeDynamicMarketBenchmark({
    slug: metro.slug,
    label: `${metro.city}, ${metro.state}`,
    stateCode: metro.state,
    kind: 'metro',
    renterSharePct: metro.renterSharePct,
    medianHouseholdIncomeUsd: metro.medianHouseholdIncome,
    hudOneBrFmrUsd: null,
    hudTwoBrFmrUsd: null,
    electricCentsPerKwh: eia?.electricCentsPerKwh ?? metro.commercialElectricCentsKwh,
    gasDollarsPerMcf: eia?.gasDollarsPerMcf ?? metro.commercialGasPerMcf,
    censusLive: false,
    hudLive: false,
    eiaLive: false,
    utilityPeriod: eia?.period || '2026',
  });
}

function buildBaselineBenchmarkForState(st: StateData): DynamicMarketBenchmark {
  const eia = getEiaStateBaseline(st.abbr as UsStateCode);
  const renterPct = Number(st.demographics.renterPercentage.replace(/[^0-9.]/g, '')) || 34;
  const incomeUsd = Number(st.demographics.medianIncome.replace(/[^0-9.]/g, '')) || 68_000;
  return computeDynamicMarketBenchmark({
    slug: st.slug,
    label: st.name,
    stateCode: st.abbr,
    kind: 'state',
    renterSharePct: renterPct,
    medianHouseholdIncomeUsd: incomeUsd,
    hudOneBrFmrUsd: null,
    hudTwoBrFmrUsd: null,
    electricCentsPerKwh: eia?.electricCentsPerKwh ?? 13.5,
    gasDollarsPerMcf: eia?.gasDollarsPerMcf ?? 11.4,
    censusLive: false,
    hudLive: false,
    eiaLive: false,
    utilityPeriod: eia?.period || '2026',
  });
}

export default function MetroMarketsPage({
  slug,
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: MetroMarketsPageProps) {
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [directoryView, setDirectoryView] = useState<'metros' | 'states'>('metros');
  const [stateSearch, setStateSearch] = useState<string>('');
  const [addressInput, setAddressInput] = useState<string>('');
  const [liveBenchmark, setLiveBenchmark] = useState<DynamicMarketBenchmark | null>(null);
  const [benchmarkLoading, setBenchmarkLoading] = useState(false);

  const normalizedSlug = slug ? slug.toLowerCase().trim() : null;
  const activeMetro = useMemo(
    () => (normalizedSlug ? getMetroMarketBySlug(normalizedSlug) : undefined),
    [normalizedSlug]
  );
  const activeState = useMemo(
    () => (!activeMetro && normalizedSlug ? STATE_DATA[normalizedSlug] : undefined),
    [activeMetro, normalizedSlug]
  );

  // Hydrate live U.S. Census ACS, HUD SAFMR & NREL/EIA telemetry on mount of any Metro or State page
  useEffect(() => {
    if (!normalizedSlug || (!activeMetro && !activeState)) {
      setLiveBenchmark(null);
      return;
    }
    let active = true;
    setBenchmarkLoading(true);
    fetch(`/api/intel/market-benchmark?slug=${encodeURIComponent(normalizedSlug)}`)
      .then((resp) => resp.json())
      .then((payload: { ok?: boolean; data?: DynamicMarketBenchmark }) => {
        if (active && payload?.ok && payload.data) {
          setLiveBenchmark(payload.data);
        }
      })
      .catch(() => {
        // Deterministic baseline stays rendered cleanly if offline
      })
      .finally(() => {
        if (active) setBenchmarkLoading(false);
      });
    return () => {
      active = false;
    };
  }, [normalizedSlug, activeMetro, activeState]);

  const filteredMetros = useMemo(() => {
    if (regionFilter === 'ALL') return METRO_MARKET_GUIDES;
    return METRO_MARKET_GUIDES.filter((m) => m.region === regionFilter);
  }, [regionFilter]);

  const allStatesWithBenchmarks = useMemo(() => {
    const q = stateSearch.trim().toLowerCase();
    return Object.values(STATE_DATA)
      .filter(
        (st) =>
          !q ||
          st.name.toLowerCase().includes(q) ||
          st.abbr.toLowerCase().includes(q) ||
          st.topCities.some((c) => c.toLowerCase().includes(q))
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((st) => ({
        state: st,
        benchmark: buildBaselineBenchmarkForState(st),
      }));
  }, [stateSearch]);

  function handleQuickGrade(e: FormEvent, fallbackLocation: string) {
    e.preventDefault();
    const target = addressInput.trim() || fallbackLocation;
    onNavigate(`/?address=${encodeURIComponent(target)}`);
  }

  // DETAIL VIEW 1: 25 MAJOR U.S. METROS (HYDRATED WITH LIVE CENSUS, HUD SAFMR & NREL/EIA)
  if (normalizedSlug && activeMetro) {
    const bench =
      liveBenchmark?.slug === activeMetro.slug
        ? liveBenchmark
        : buildBaselineBenchmarkForMetro(activeMetro);
    const relatedMetros = METRO_MARKET_GUIDES.filter(
      (m) => m.slug !== activeMetro.slug && m.region === activeMetro.region
    ).slice(0, 4);

    return (
      <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
        <SeoHead
          title={buildMetroMarketSeo(activeMetro).title}
          description={buildMetroMarketSeo(activeMetro).description}
          canonicalPath={`/markets/${activeMetro.slug}`}
          jsonLd={buildMetroMarketJsonLd(activeMetro)}
        />
        <Header
          activePath={`/markets/${activeMetro.slug}`}
          onNavigate={onNavigate}
          isAdmin={isAdmin}
          userEmail={userEmail}
        />

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
          {(() => {
            const parentState = Object.values(STATE_DATA).find(
              (s) => s.abbr.toUpperCase() === activeMetro.state.toUpperCase()
            );
            return (
              <nav aria-label="Breadcrumb" className="text-xs text-slate-400">
                <ol className="flex flex-wrap items-center gap-2">
                  <li>
                    <a
                      href="/"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/');
                      }}
                      className="text-slate-400 hover:text-white transition-colors"
                    >
                      Home
                    </a>
                  </li>
                  <li aria-hidden="true">/</li>
                  <li>
                    <a
                      href="/markets"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/markets');
                      }}
                      className="inline-flex items-center gap-1 text-[#2BB5B2] hover:text-white font-semibold"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>U.S. Markets</span>
                    </a>
                  </li>
                  {parentState && (
                    <>
                      <li aria-hidden="true">/</li>
                      <li>
                        <a
                          href={`/markets/${parentState.slug}`}
                          onClick={(e) => {
                            e.preventDefault();
                            onNavigate(`/markets/${parentState.slug}`);
                          }}
                          className="text-[#2BB5B2] hover:text-white font-semibold"
                        >
                          {parentState.name}
                        </a>
                      </li>
                    </>
                  )}
                  <li aria-hidden="true">/</li>
                  <li aria-current="page" className="text-slate-300 font-mono">
                    {activeMetro.city}, {activeMetro.state}
                  </li>
                </ol>
              </nav>
            );
          })()}

          {/* Hero + Live Census / HUD SAFMR / NREL Benchmarks */}
          <section className="rounded-2xl bg-gradient-to-br from-[#0A1628] via-[#0F1B33] to-[#0A1628] border border-[#C8A661]/35 p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                  <MapPin className="w-4 h-4" aria-hidden="true" />
                  <span>{activeMetro.metroLabel} · {activeMetro.stateName} · Dynamic 2026 Benchmarks</span>
                </div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-300">
                  {benchmarkLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2BB5B2]" aria-hidden="true" />
                      <span>Hydrating Census / HUD / EIA...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                      <span>
                        {bench.sources.censusLive ? 'Census ACS Live' : 'Census ACS'} ·{' '}
                        {bench.sources.hudLive ? 'HUD SAFMR Live' : 'Federal Rent Index'} ·{' '}
                        {bench.sources.eiaLive ? 'NREL/EIA Live' : 'EIA Commercial'}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
                Buying &amp; Valuing a Laundromat in {activeMetro.city}, {activeMetro.state}
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                Dynamic CLEANBI™ benchmarks combining U.S. Census renter density, HUD Small Area FMR vend-price ceilings, live NREL/EIA commercial utility tariffs, and SBA 7(a) 1.25x DSCR deal math for {activeMetro.metroLabel}.
              </p>
            </div>

            {/* 4 Live Dynamic Benchmark Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 min-w-0">
                <div className="text-[11px] font-mono uppercase text-slate-400">Renter Share (Census)</div>
                <div className="text-2xl font-extrabold font-mono text-[#2BB5B2] mt-1">
                  {bench.renterSharePct}%
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Median HHI {fmtUsd(bench.medianHouseholdIncomeUsd)} · Score {bench.marketScore100}/100
                </div>
              </div>
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 min-w-0">
                <div className="text-[11px] font-mono uppercase text-slate-400">Dynamic SDE Multiple</div>
                <div className="text-xl font-extrabold font-mono text-[#C8A661] mt-1">
                  {bench.sdeMultipleBand}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Median {bench.medianSdeMultiple.toFixed(2)}x · {activeMetro.typicalAskingRange}
                </div>
              </div>
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 min-w-0">
                <div className="text-[11px] font-mono uppercase text-slate-400">
                  HUD SAFMR Vend Benchmark
                </div>
                <div className="text-base font-extrabold font-mono text-white mt-1 leading-snug">
                  ${bench.vendPrice20lbUsd.toFixed(2)} / ${bench.vendPrice40lbUsd.toFixed(2)} / ${bench.vendPrice60lbUsd.toFixed(2)}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  2BR FMR {fmtUsd(bench.hudTwoBrFmrUsd)} · WDF ${bench.wdfRatePerLbUsd.toFixed(2)}/lb ({bench.vendCeilingTier})
                </div>
              </div>
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 min-w-0">
                <div className="text-[11px] font-mono uppercase text-slate-400">Live NREL / EIA Tariffs</div>
                <div className="text-base font-extrabold font-mono text-white mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="inline-flex items-center gap-1 text-[#E5C989] whitespace-nowrap">
                    <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {bench.electricCentsPerKwh.toFixed(1)}¢/kWh
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#2BB5B2] whitespace-nowrap">
                    <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ${bench.gasDollarsPerTherm.toFixed(2)}/th
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Est. UPG {bench.estimatedUpgPct}% · Inlet ~{activeMetro.groundwaterTempF}°F
                </div>
              </div>
            </div>

            {/* Direct CLEANBI Address Grader Form */}
            <form
              onSubmit={(e) => handleQuickGrade(e, `${activeMetro.city}, ${activeMetro.state}`)}
              className="rounded-xl bg-[#07101F] border border-[#C8A661]/35 p-4 flex flex-col sm:flex-row gap-3"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={addressInput}
                  onChange={(e) => setAddressInput(e.target.value)}
                  placeholder={`Enter any ${activeMetro.city}, ${activeMetro.state} laundromat street address...`}
                  aria-label={`Grade a ${activeMetro.city} address with CLEANBI`}
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-lg bg-[#0A1628] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <span>Grade {activeMetro.city} Address Free</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </section>

          {/* Local Underwriting Notes + SBA Deal Math */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 rounded-2xl bg-[#0F172A] border border-slate-800 p-6 space-y-4">
              <h2 className="text-lg font-extrabold text-white">
                Operator Underwriting Realities in {activeMetro.city}, {activeMetro.state}
              </h2>
              <ul className="space-y-3 text-sm text-slate-200">
                {activeMetro.localUnderwritingNotes.map((note) => (
                  <li key={note} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#2BB5B2] shrink-0 mt-1" aria-hidden="true" />
                    <span className="leading-relaxed">{note}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-4 border-t border-slate-800 space-y-2.5">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                  High-Renter Priority Corridors to Screen
                </h3>
                <div className="flex flex-wrap gap-2">
                  {activeMetro.targetCorridors.map((corridor) => (
                    <span
                      key={corridor}
                      className="px-3 py-1 rounded-lg bg-[#0A1628] border border-slate-700 text-xs text-slate-200 font-medium"
                    >
                      {corridor}
                    </span>
                  ))}
                </div>
              </div>
            </section>

            {/* Sample SBA 7(a) Deal Math */}
            <aside className="lg:col-span-5 rounded-2xl bg-[#0F172A] border border-slate-800 p-6 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
                  <Calculator className="w-4 h-4" aria-hidden="true" />
                  <span>Sample {activeMetro.city} SBA 7(a) Deal</span>
                </div>
                <h2 className="text-lg font-extrabold text-white">
                  1.25x DSCR Bankability Benchmark
                </h2>
                <dl className="space-y-2.5 text-sm">
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <dt className="text-slate-400">Typical Asking Price</dt>
                    <dd className="font-mono font-bold text-white">{fmtUsd(activeMetro.sampleSbaDeal.askingPrice)}</dd>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <dt className="text-slate-400">Annual Gross Revenue</dt>
                    <dd className="font-mono font-bold text-white">{fmtUsd(activeMetro.sampleSbaDeal.annualGross)}</dd>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <dt className="text-slate-400">Verified Annual SDE</dt>
                    <dd className="font-mono font-bold text-[#2BB5B2]">{fmtUsd(activeMetro.sampleSbaDeal.annualSde)}</dd>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <dt className="text-slate-400">Monthly Rent + NNN</dt>
                    <dd className="font-mono font-bold text-white">
                      {fmtUsd(activeMetro.sampleSbaDeal.monthlyRent)} (
                      {Math.round(((activeMetro.sampleSbaDeal.monthlyRent * 12) / activeMetro.sampleSbaDeal.annualGross) * 100)}%)
                    </dd>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <dt className="text-slate-300 font-semibold">Max SBA Offer (1.25x DSCR)</dt>
                    <dd className="font-mono font-extrabold text-[#C8A661]">
                      {fmtUsd(activeMetro.sampleSbaDeal.maxSbaOffer125Dscr)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('/laundromat-valuation-calculator')}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  <span>Model Custom {activeMetro.city} Deal</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/sell')}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0A1628] hover:bg-[#162542] border border-slate-700 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
                >
                  <Building2 className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                  <span>Request Confidential {activeMetro.city} BOV</span>
                </button>
              </div>
            </aside>
          </div>

          {/* Metro FAQs */}
          <section className="rounded-2xl bg-[#0A1628] border border-slate-800 p-6 sm:p-8 space-y-5">
            <h2 className="text-xl font-extrabold text-white">
              {activeMetro.city}, {activeMetro.state} Laundromat Acquisition FAQ
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {activeMetro.faqs.map((faq) => (
                <article key={faq.question} className="rounded-xl bg-[#0F172A] border border-slate-800 p-4 space-y-1.5">
                  <h3 className="text-sm font-bold text-[#E5C989]">{faq.question}</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">{faq.answer}</p>
                </article>
              ))}
            </div>
          </section>

          {/* Nearby Regional Markets */}
          {relatedMetros.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-lg font-extrabold text-white">
                More {activeMetro.region} Laundromat Market Guides
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {relatedMetros.map((rel) => {
                  const relBench = buildBaselineBenchmarkForMetro(rel);
                  return (
                    <a
                      key={rel.slug}
                      href={`/markets/${rel.slug}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(`/markets/${rel.slug}`);
                      }}
                      className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/60 p-4 space-y-1 transition-colors block"
                    >
                      <div className="text-sm font-extrabold text-white">
                        {rel.city}, {rel.state}
                      </div>
                      <div className="text-xs font-mono text-[#2BB5B2]">{relBench.renterSharePct}% Renters</div>
                      <div className="text-xs text-slate-400">{relBench.sdeMultipleBand}</div>
                    </a>
                  );
                })}
              </div>
            </section>
          )}
        </main>

        <GlobalPublicFooter onNavigate={onNavigate} />
      </div>
    );
  }

  // DETAIL VIEW 2: ALL 50 U.S. STATE MARKETS (HYDRATED WITH LIVE CENSUS, HUD SAFMR & NREL/EIA)
  if (normalizedSlug && activeState) {
    const bench =
      liveBenchmark?.slug === activeState.slug
        ? liveBenchmark
        : buildBaselineBenchmarkForState(activeState);

    const stateSeo = buildStateMarketSeo(activeState);

    return (
      <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
        <SeoHead
          title={stateSeo.title}
          description={stateSeo.description}
          canonicalPath={`/markets/${activeState.slug}`}
          jsonLd={buildStateMarketJsonLd(
            activeState,
            stateSeo,
            getEiaStateBaseline(activeState.abbr as UsStateCode)
          )}
        />
        <Header
          activePath={`/markets/${activeState.slug}`}
          onNavigate={onNavigate}
          isAdmin={isAdmin}
          userEmail={userEmail}
        />

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
          <nav aria-label="Breadcrumb" className="text-xs text-slate-400">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <a
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/');
                  }}
                  className="text-slate-400 hover:text-white transition-colors"
                >
                  Home
                </a>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <a
                  href="/markets"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/markets');
                  }}
                  className="inline-flex items-center gap-1 text-[#2BB5B2] hover:text-white font-semibold"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>U.S. Markets</span>
                </a>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="text-slate-300 font-mono">
                {activeState.name} ({activeState.abbr})
              </li>
            </ol>
          </nav>

          <section className="rounded-2xl bg-gradient-to-br from-[#0A1628] via-[#0F1B33] to-[#0A1628] border border-[#C8A661]/35 p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                  <MapPin className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {activeState.name} ({activeState.abbr}) · {activeState.laundromatCount} Mapped Stores
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-300">
                  {benchmarkLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2BB5B2]" aria-hidden="true" />
                      <span>Hydrating Census / HUD / EIA...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                      <span>
                        {bench.sources.censusLive ? 'Census ACS Live' : 'Census ACS'} ·{' '}
                        {bench.sources.hudLive ? 'HUD SAFMR Live' : 'Federal Rent Index'} ·{' '}
                        {bench.sources.eiaLive ? 'NREL/EIA Live' : 'EIA Commercial'}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
                {activeState.name} Laundromat Valuation, Vend &amp; Utility Benchmarks
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                Dynamically computed statewide acquisition multiples, HUD SAFMR vend-price ceilings, Census renter density, and live NREL/EIA commercial energy tariffs for {activeState.name}.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4">
                <div className="text-[11px] font-mono uppercase text-slate-400">State Renter Density</div>
                <div className="text-2xl font-extrabold font-mono text-[#2BB5B2] mt-1">
                  {bench.renterSharePct}%
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Median HHI {fmtUsd(bench.medianHouseholdIncomeUsd)}
                </div>
              </div>
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4">
                <div className="text-[11px] font-mono uppercase text-slate-400">Median SDE Multiple</div>
                <div className="text-xl font-extrabold font-mono text-[#C8A661] mt-1">
                  {bench.sdeMultipleBand}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Median {bench.medianSdeMultiple.toFixed(2)}x · Avg Sale {activeState.avgSalePrice}
                </div>
              </div>
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4">
                <div className="text-[11px] font-mono uppercase text-slate-400">HUD SAFMR Vend Band</div>
                <div className="text-base font-extrabold font-mono text-white mt-1">
                  ${bench.vendPrice20lbUsd.toFixed(2)} / ${bench.vendPrice40lbUsd.toFixed(2)} / ${bench.vendPrice60lbUsd.toFixed(2)}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  2BR FMR {fmtUsd(bench.hudTwoBrFmrUsd)} · WDF ${bench.wdfRatePerLbUsd.toFixed(2)}/lb
                </div>
              </div>
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4">
                <div className="text-[11px] font-mono uppercase text-slate-400">Live NREL / EIA Tariffs</div>
                <div className="text-base font-extrabold font-mono text-white mt-1 flex flex-wrap items-center gap-x-2">
                  <span className="text-[#E5C989]">{bench.electricCentsPerKwh.toFixed(1)}¢/kWh</span>
                  <span className="text-[#2BB5B2]">${bench.gasDollarsPerTherm.toFixed(2)}/th</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Est. UPG {bench.estimatedUpgPct}% · Score {bench.marketScore100}/100
                </div>
              </div>
            </div>

            <form
              onSubmit={(e) => handleQuickGrade(e, `${activeState.topCities[0] || ''}, ${activeState.abbr}`)}
              className="rounded-xl bg-[#07101F] border border-[#C8A661]/35 p-4 flex flex-col sm:flex-row gap-3"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={addressInput}
                  onChange={(e) => setAddressInput(e.target.value)}
                  placeholder={`Enter any ${activeState.name} laundromat street address...`}
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-lg bg-[#0A1628] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <span>Grade {activeState.abbr} Address Free</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 rounded-2xl bg-[#0F172A] border border-slate-800 p-6 space-y-4">
              <h2 className="text-lg font-extrabold text-white">
                {activeState.name} Market Insights &amp; Priority Cities
              </h2>
              <ul className="space-y-3 text-sm text-slate-200">
                {activeState.marketInsights.map((note) => (
                  <li key={note} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#2BB5B2] shrink-0 mt-1" aria-hidden="true" />
                    <span className="leading-relaxed">{note}</span>
                  </li>
                ))}
              </ul>
              <div className="pt-4 border-t border-slate-800 space-y-2.5">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                  Active {activeState.name} Laundromat Cities
                </h3>
                <div className="flex flex-wrap gap-2">
                  {activeState.topCities.map((city) => (
                    <span
                      key={city}
                      className="px-3 py-1 rounded-lg bg-[#0A1628] border border-slate-700 text-xs text-slate-200 font-medium"
                    >
                      {city}, {activeState.abbr}
                    </span>
                  ))}
                </div>
              </div>
            </section>

            <aside className="lg:col-span-5 rounded-2xl bg-[#0F172A] border border-slate-800 p-6 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <h2 className="text-lg font-extrabold text-white">
                  {activeState.name} Underwriting Summary
                </h2>
                <dl className="space-y-2.5 text-sm">
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <dt className="text-slate-400">Mapped Laundromats</dt>
                    <dd className="font-mono font-bold text-white">{activeState.laundromatCount}</dd>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <dt className="text-slate-400">Avg. Annual Store Revenue</dt>
                    <dd className="font-mono font-bold text-white">{activeState.avgRevenue}</dd>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800">
                    <dt className="text-slate-400">HUD 1BR / 2BR FMR</dt>
                    <dd className="font-mono font-bold text-[#2BB5B2]">
                      {fmtUsd(bench.hudOneBrFmrUsd)} / {fmtUsd(bench.hudTwoBrFmrUsd)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <dt className="text-slate-300 font-semibold">Dynamic Valuation Band</dt>
                    <dd className="font-mono font-extrabold text-[#C8A661]">{bench.sdeMultipleBand}</dd>
                  </div>
                </dl>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/laundromat-valuation-calculator')}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                <span>Value a {activeState.name} Store (BOV Studio)</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </aside>
          </div>
        </main>

        <GlobalPublicFooter onNavigate={onNavigate} />
      </div>
    );
  }

  // HUB DIRECTORY: 25 MAJOR METROS + ALL 50 U.S. STATES WITH DYNAMIC BENCHMARKS
  return (
    <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
      <SeoHead
        title={SEO_METADATA.markets.title}
        description={SEO_METADATA.markets.description}
        canonicalPath={SEO_METADATA.markets.canonicalPath}
        jsonLd={buildMarketsHubJsonLd()}
      />
      <Header
        activePath="/markets"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        <section className="rounded-2xl bg-gradient-to-br from-[#0A1628] via-[#0F1B33] to-[#0A1628] border border-[#C8A661]/35 p-6 sm:p-8 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
            <MapPin className="w-4 h-4" aria-hidden="true" />
            <span>
              Live Census, HUD SAFMR &amp; NREL/EIA Benchmarks · {METRO_MARKET_GUIDES.length} Metros + {Object.keys(STATE_DATA).length} States
            </span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
            U.S. Laundromat Market Benchmarks: Renter Density, Vend Pricing &amp; Valuation Multiples
          </h1>
          <p className="text-sm text-slate-300 max-w-3xl leading-relaxed">
            Every state and metro market page dynamically hydrates live U.S. Census renter density, HUD Small Area FMR vend-price ceilings, NREL/EIA commercial utility rates, and median SDE valuation multiples.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="inline-flex rounded-lg border border-slate-700 bg-[#07101F] p-1">
              <button
                type="button"
                onClick={() => setDirectoryView('metros')}
                className={`min-h-[36px] px-4 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  directoryView === 'metros'
                    ? 'bg-[#C8A661] text-[#0A1628]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Top {METRO_MARKET_GUIDES.length} Acquisition Metros
              </button>
              <button
                type="button"
                onClick={() => setDirectoryView('states')}
                className={`min-h-[36px] px-4 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  directoryView === 'states'
                    ? 'bg-[#C8A661] text-[#0A1628]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                All {Object.keys(STATE_DATA).length} U.S. States
              </button>
            </div>

            {directoryView === 'metros' ? (
              <div className="flex flex-wrap gap-2">
                {['ALL', 'West', 'Southwest', 'South', 'Midwest', 'Northeast'].map((region) => (
                  <button
                    key={region}
                    type="button"
                    onClick={() => setRegionFilter(region)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      regionFilter === region
                        ? 'bg-[#2BB5B2] text-[#0A1628]'
                        : 'bg-[#07101F] text-slate-300 border border-slate-700 hover:text-white'
                    }`}
                  >
                    {region === 'ALL' ? 'All Regions' : region}
                  </button>
                ))}
              </div>
            ) : (
              <input
                type="text"
                value={stateSearch}
                onChange={(e) => setStateSearch(e.target.value)}
                placeholder="Filter state or city (e.g., Texas, AR, Miami)..."
                className="min-h-[38px] w-full sm:w-64 px-3 py-1.5 rounded-lg bg-[#07101F] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
              />
            )}
          </div>
        </section>

        {directoryView === 'metros' ? (
          <section
            aria-label="U.S. metro laundromat guides"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
          >
            {filteredMetros.map((metro) => {
              const bench = buildBaselineBenchmarkForMetro(metro);
              return (
                <article
                  key={metro.slug}
                  className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/60 p-5 flex flex-col justify-between gap-4 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-[#2BB5B2] font-bold">{metro.region}</span>
                      <span className="text-[#C8A661] font-bold">{bench.sdeMultipleBand}</span>
                    </div>
                    <h2 className="text-lg font-extrabold text-white">
                      <a
                        href={`/markets/${metro.slug}`}
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate(`/markets/${metro.slug}`);
                        }}
                        className="hover:text-[#E5C989] transition-colors"
                      >
                        {metro.city}, {metro.state}
                      </a>
                    </h2>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="rounded bg-[#0A1628] p-2 border border-slate-800">
                        <div className="text-[10px] text-slate-400">Renters</div>
                        <div className="font-mono font-bold text-white">{bench.renterSharePct}%</div>
                      </div>
                      <div className="rounded bg-[#0A1628] p-2 border border-slate-800">
                        <div className="text-[10px] text-slate-400">20lb Vend</div>
                        <div className="font-mono font-bold text-[#2BB5B2]">${bench.vendPrice20lbUsd.toFixed(2)}</div>
                      </div>
                      <div className="rounded bg-[#0A1628] p-2 border border-slate-800">
                        <div className="text-[10px] text-slate-400">EIA Power</div>
                        <div className="font-mono font-bold text-white">{bench.electricCentsPerKwh.toFixed(1)}¢</div>
                      </div>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                      {metro.localUnderwritingNotes[0]}
                    </p>
                  </div>
                  <a
                    href={`/markets/${metro.slug}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(`/markets/${metro.slug}`);
                    }}
                    className="text-xs font-bold text-[#C8A661] hover:text-white inline-flex items-center gap-1 pt-2 border-t border-slate-800/80"
                  >
                    <span>Open Live {metro.city} Benchmarks</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </article>
              );
            })}
          </section>
        ) : (
          <section
            aria-label="All 50 U.S. state laundromat markets"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {allStatesWithBenchmarks.map(({ state: st, benchmark: b }) => (
              <article
                key={st.slug}
                className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/60 p-4 flex flex-col justify-between gap-3 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[#2BB5B2] font-bold">
                      {st.abbr} · {st.laundromatCount} stores
                    </span>
                    <span className="text-[#C8A661] font-bold">{b.sdeMultipleBand}</span>
                  </div>
                  <h2 className="text-base font-extrabold text-white">
                    <a
                      href={`/markets/${st.slug}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(`/markets/${st.slug}`);
                      }}
                      className="hover:text-[#E5C989] transition-colors"
                    >
                      {st.name}
                    </a>
                  </h2>
                  <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono">
                    <div className="rounded bg-[#0A1628] p-1.5 border border-slate-800">
                      <div className="text-[9px] text-slate-400">Renters</div>
                      <div className="font-bold text-white">{b.renterSharePct}%</div>
                    </div>
                    <div className="rounded bg-[#0A1628] p-1.5 border border-slate-800">
                      <div className="text-[9px] text-slate-400">20lb Vend</div>
                      <div className="font-bold text-[#2BB5B2]">${b.vendPrice20lbUsd.toFixed(2)}</div>
                    </div>
                    <div className="rounded bg-[#0A1628] p-1.5 border border-slate-800">
                      <div className="text-[9px] text-slate-400">EIA ¢/kWh</div>
                      <div className="font-bold text-white">{b.electricCentsPerKwh.toFixed(1)}¢</div>
                    </div>
                  </div>
                </div>
                <a
                  href={`/markets/${st.slug}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(`/markets/${st.slug}`);
                  }}
                  className="text-xs font-bold text-[#C8A661] hover:text-white inline-flex items-center gap-1 pt-2 border-t border-slate-800/80"
                >
                  <span>Hydrate Live {st.name} Report</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </article>
            ))}
          </section>
        )}
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
