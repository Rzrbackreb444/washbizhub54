import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calculator,
  CheckCircle2,
  Flame,
  MapPin,
  Search,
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
import { SEO_METADATA } from '../config/seoMetadata';
import {
  buildMarketsHubJsonLd,
  buildMetroMarketJsonLd,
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

export default function MetroMarketsPage({
  slug,
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: MetroMarketsPageProps) {
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [addressInput, setAddressInput] = useState<string>('');

  const activeMetro = useMemo(
    () => (slug ? getMetroMarketBySlug(slug) : undefined),
    [slug]
  );

  const filteredMetros = useMemo(() => {
    if (regionFilter === 'ALL') return METRO_MARKET_GUIDES;
    return METRO_MARKET_GUIDES.filter((m) => m.region === regionFilter);
  }, [regionFilter]);

  function handleQuickGrade(e: FormEvent, metro: MetroMarketGuide) {
    e.preventDefault();
    const target = addressInput.trim() || `${metro.city}, ${metro.state}`;
    onNavigate(`/?address=${encodeURIComponent(target)}`);
  }

  if (slug && activeMetro) {
    const relatedMetros = METRO_MARKET_GUIDES.filter(
      (m) => m.slug !== activeMetro.slug && m.region === activeMetro.region
    ).slice(0, 4);

    return (
      <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
        <SeoHead
          title={`Buy a Laundromat in ${activeMetro.city}, ${activeMetro.state} | 2026 Market Guide`}
          description={`2026 ${activeMetro.city}, ${activeMetro.state} laundromat market guide: ${activeMetro.sdeMultipleBand}, ${activeMetro.renterSharePct}% renter share, ${activeMetro.avgCommercialRentSqFt} rent, and SBA 7(a) deal math.`}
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
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('/markets')}
              className="inline-flex items-center gap-1.5 text-[#2BB5B2] hover:text-white font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>All U.S. Laundromat Markets</span>
            </button>
            <span>/</span>
            <span className="text-slate-300 font-mono">
              {activeMetro.city}, {activeMetro.state}
            </span>
          </nav>

          {/* Hero + Instant Address Grader */}
          <section className="rounded-2xl bg-gradient-to-br from-[#0A1628] via-[#0F1B33] to-[#0A1628] border border-[#C8A661]/35 p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                <MapPin className="w-4 h-4" aria-hidden="true" />
                <span>{activeMetro.metroLabel} · {activeMetro.stateName} · 2026 Operator Benchmarks</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
                Buying &amp; Valuing a Laundromat in {activeMetro.city}, {activeMetro.state}
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                Independent CLEANBI™ demographic benchmarks, SBA 7(a) 1.25x DSCR underwriting math, commercial rent/sq ft ceilings, and local utility tariff realities for acquiring or building a laundromat in {activeMetro.metroLabel}.
              </p>
            </div>

            {/* 4 Key Benchmark Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 min-w-0">
                <div className="text-[11px] font-mono uppercase text-slate-400">Metro Renter Share</div>
                <div className="text-2xl font-extrabold font-mono text-[#2BB5B2] mt-1">
                  {activeMetro.renterSharePct}%
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Median HHI {fmtUsd(activeMetro.medianHouseholdIncome)}
                </div>
              </div>
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 min-w-0">
                <div className="text-[11px] font-mono uppercase text-slate-400">Typical SDE Multiple</div>
                <div className="text-xl font-extrabold font-mono text-[#C8A661] mt-1">
                  {activeMetro.sdeMultipleBand}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">{activeMetro.typicalAskingRange}</div>
              </div>
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 min-w-0">
                <div className="text-[11px] font-mono uppercase text-slate-400">Commercial Rent Band</div>
                <div className="text-base font-extrabold font-mono text-white mt-1 leading-snug">
                  {activeMetro.avgCommercialRentSqFt}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">20 lb Wash: {activeMetro.avgVendWash20lb}</div>
              </div>
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 min-w-0">
                <div className="text-[11px] font-mono uppercase text-slate-400">Utility &amp; Inlet Water</div>
                <div className="text-base font-extrabold font-mono text-white mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="inline-flex items-center gap-1 text-[#E5C989] whitespace-nowrap">
                    <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {activeMetro.commercialElectricCentsKwh}¢/kWh
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#2BB5B2] whitespace-nowrap">
                    <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ${activeMetro.commercialGasPerMcf}/Mcf
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Inlet water ~{activeMetro.groundwaterTempF}°F · WDF {activeMetro.wdfRatePerLb}
                </div>
              </div>
            </div>

            {/* Direct CLEANBI Address Grader Form */}
            <form
              onSubmit={(e) => handleQuickGrade(e, activeMetro)}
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
                  onClick={() => onNavigate('/marketplace')}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0A1628] hover:bg-[#162542] border border-slate-700 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
                >
                  <Building2 className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                  <span>Browse Marketplace &amp; Set {activeMetro.city} Alert</span>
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
                {relatedMetros.map((rel) => (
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
                    <div className="text-xs font-mono text-[#2BB5B2]">{rel.renterSharePct}% Renters</div>
                    <div className="text-xs text-slate-400">{rel.sdeMultipleBand}</div>
                  </a>
                ))}
              </div>
            </section>
          )}
        </main>

        <GlobalPublicFooter onNavigate={onNavigate} />
      </div>
    );
  }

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
            <span>2026 U.S. Laundromat Market Benchmarks · {METRO_MARKET_GUIDES.length} Major Metros</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
            U.S. Laundromat Market Guides: Rent Ratios, SDE Multiples &amp; Utility Benchmarks
          </h1>
          <p className="text-sm text-slate-300 max-w-3xl leading-relaxed">
            Compare renter density, commercial NNN rent ranges, electricity and natural gas tariffs, groundwater temperature rise, and SBA 7(a) 1.25x DSCR deal math across America’s top laundromat acquisition markets.
          </p>

          <div className="flex flex-wrap gap-2 pt-2">
            {['ALL', 'West', 'Southwest', 'South', 'Midwest', 'Northeast'].map((region) => (
              <button
                key={region}
                type="button"
                onClick={() => setRegionFilter(region)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  regionFilter === region
                    ? 'bg-[#C8A661] text-[#0A1628]'
                    : 'bg-[#07101F] text-slate-300 border border-slate-700 hover:text-white'
                }`}
              >
                {region === 'ALL' ? `All ${METRO_MARKET_GUIDES.length} Metros` : region}
              </button>
            ))}
          </div>
        </section>

        <section
          aria-label="U.S. metro laundromat guides"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
        >
          {filteredMetros.map((metro) => (
            <article
              key={metro.slug}
              className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/60 p-5 flex flex-col justify-between gap-4 transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-[#2BB5B2] font-bold">{metro.region}</span>
                  <span className="text-[#C8A661] font-bold">{metro.sdeMultipleBand}</span>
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
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded bg-[#0A1628] p-2 border border-slate-800">
                    <div className="text-slate-400">Renters</div>
                    <div className="font-mono font-bold text-white">{metro.renterSharePct}%</div>
                  </div>
                  <div className="rounded bg-[#0A1628] p-2 border border-slate-800">
                    <div className="text-slate-400">Electric / Gas</div>
                    <div className="font-mono font-bold text-white">
                      {metro.commercialElectricCentsKwh}¢ / ${metro.commercialGasPerMcf}
                    </div>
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
                <span>Open {metro.city} Market Guide</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </article>
          ))}
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
