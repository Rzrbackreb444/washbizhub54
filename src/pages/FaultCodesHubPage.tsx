import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Search,
  Wrench,
} from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import SeoHead from '../components/SeoHead';
import {
  getErrorCodeBrands,
  getErrorCodeBySlug,
  getRelatedErrorCodes,
  PUBLIC_ERROR_CODES,
} from '../config/error-code-slugs';
import { SEO_METADATA } from '../config/seoMetadata';
import {
  buildErrorCodeDetailJsonLd,
  buildErrorCodesHubJsonLd,
} from '../lib/seo-schemas';

interface FaultCodesHubPageProps {
  slug?: string | null;
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

function severityClasses(severity: string): string {
  const s = severity.toLowerCase();
  if (s === 'critical') return 'bg-red-500/15 text-red-300 border-red-500/40';
  if (s === 'high') return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  return 'bg-[#2BB5B2]/15 text-[#2BB5B2] border-[#2BB5B2]/40';
}

export default function FaultCodesHubPage({
  slug,
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: FaultCodesHubPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBrand, setSelectedBrand] = useState<string>('ALL');

  const brands = useMemo(() => getErrorCodeBrands(), []);
  const activeCode = useMemo(() => (slug ? getErrorCodeBySlug(slug) : undefined), [slug]);

  const filteredCodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return PUBLIC_ERROR_CODES.filter((item) => {
      if (selectedBrand !== 'ALL' && item.manufacturer !== selectedBrand) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.manufacturer.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.machineType.toLowerCase().includes(q) ||
        (item.modelSeries ?? '').toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedBrand]);

  if (slug && activeCode) {
    const related = getRelatedErrorCodes(activeCode, 6);
    const totalPartsLow = activeCode.partsWithPricing.reduce(
      (min, p) => Math.min(min, p.price),
      activeCode.partsWithPricing[0]?.price ?? 0
    );

    return (
      <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
        <SeoHead
          title={`${activeCode.manufacturer} ${activeCode.code}: ${activeCode.title} Fix | WashBizHub`}
          description={`Fix ${activeCode.manufacturer} ${activeCode.machineType} error code ${activeCode.code} (${activeCode.title}). Step-by-step repair checklist, OEM part numbers, and test mode entry.`}
          canonicalPath={`/error-codes/${activeCode.slug}`}
          jsonLd={buildErrorCodeDetailJsonLd(activeCode)}
        />
        <Header
          activePath={`/error-codes/${activeCode.slug}`}
          onNavigate={onNavigate}
          isAdmin={isAdmin}
          userEmail={userEmail}
        />

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('/error-codes')}
              className="inline-flex items-center gap-1.5 text-[#2BB5B2] hover:text-white font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>All Commercial Laundry Error Codes</span>
            </button>
            <span>/</span>
            <span className="text-slate-300 font-mono">{activeCode.manufacturer} {activeCode.code}</span>
          </nav>

          {/* Hero Card */}
          <section className="rounded-2xl bg-[#0A1628] border border-slate-800 p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="px-2.5 py-1 rounded bg-[#C8A661]/15 border border-[#C8A661]/40 text-[#E5C989] font-bold">
                {activeCode.manufacturer}
              </span>
              <span className="px-2.5 py-1 rounded bg-slate-800 text-slate-200 uppercase">
                {activeCode.machineType}
              </span>
              <span className={`px-2.5 py-1 rounded border uppercase font-bold ${severityClasses(activeCode.severity)}`}>
                {activeCode.severity} severity
              </span>
              <span className="inline-flex items-center gap-1 text-slate-400 ml-auto">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                ~{activeCode.estimatedRepairTime} min · {activeCode.skillLevel}
              </span>
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
                {activeCode.manufacturer} Error Code{' '}
                <span className="font-mono text-[#C8A661]">{activeCode.code}</span> — {activeCode.title}
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                {activeCode.description}
              </p>
              {activeCode.modelSeries && (
                <p className="text-xs font-mono text-slate-400">
                  Models: {activeCode.modelSeries} · Era: {activeCode.eraCompatibility}
                </p>
              )}
            </div>

            {/* Field Quick Fix */}
            <div className="rounded-xl bg-[#07101F] border-l-4 border-[#2BB5B2] p-4 space-y-1">
              <div className="text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
                Technician Quick Fix (Check This First)
              </div>
              <p className="text-sm text-slate-100 leading-relaxed">{activeCode.quickFix}</p>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Step-by-step troubleshooting */}
            <section className="lg:col-span-7 rounded-2xl bg-[#0F172A] border border-slate-800 p-6 space-y-5">
              <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                <Wrench className="w-5 h-5 text-[#C8A661]" aria-hidden="true" />
                <span>Step-by-Step Troubleshooting Procedure</span>
              </h2>
              <ol className="space-y-3">
                {activeCode.troubleshootingSteps.map((step, i) => (
                  <li key={step} className="flex items-start gap-3 text-sm text-slate-200">
                    <span className="w-6 h-6 rounded-full bg-[#C8A661]/20 border border-[#C8A661]/45 text-[#E5C989] text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>

              <div className="pt-4 border-t border-slate-800 space-y-2">
                <div className="text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold flex items-center gap-1.5">
                  <Cpu className="w-4 h-4" aria-hidden="true" />
                  <span>Service / Test Mode Entry</span>
                </div>
                <p className="text-sm text-slate-300 bg-[#0A1628] border border-slate-800 rounded-lg p-3 font-mono">
                  {activeCode.testModeEntry}
                </p>
              </div>
            </section>

            {/* Likely causes + OEM parts */}
            <aside className="lg:col-span-5 space-y-6">
              <section className="rounded-2xl bg-[#0F172A] border border-slate-800 p-6 space-y-3">
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" aria-hidden="true" />
                  <span>Most Likely Causes</span>
                </h2>
                <ul className="space-y-2 text-sm text-slate-300">
                  {activeCode.possibleCauses.map((cause) => (
                    <li key={cause} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#2BB5B2] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{cause}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="rounded-2xl bg-[#0F172A] border border-slate-800 p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold text-white">OEM Parts &amp; Est. Pricing</h2>
                  {totalPartsLow > 0 && (
                    <span className="text-xs font-mono text-[#C8A661]">From ${totalPartsLow}</span>
                  )}
                </div>
                <div className="space-y-2.5">
                  {activeCode.partsWithPricing.map((part) => (
                    <div
                      key={`${part.partNumber}-${part.name}`}
                      className="rounded-lg bg-[#0A1628] border border-slate-800 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">{part.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          Part #{part.partNumber} · {part.supplier}
                        </div>
                      </div>
                      <div className="text-sm font-mono font-extrabold text-[#C8A661] shrink-0">
                        ${part.price}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </aside>
          </div>

          {/* Retool / Underwriting Conversion Strip */}
          <section className="rounded-2xl bg-gradient-to-r from-[#0A1628] via-[#10203B] to-[#0A1628] border border-[#C8A661]/40 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                Constant Breakdowns on an Aging Fleet?
              </div>
              <h2 className="text-lg font-extrabold text-white">
                Model Equipment Retool Payback or Get Nationwide Dexter / Continental Financing
              </h2>
              <p className="text-xs text-slate-300">
                Compare repair drain vs. a 200G high-spin upgrade in Deal Simulator Pro, or request manufacturer-backed retool quotes directly from our Funding &amp; Equipment Hub.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('/funding')}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <span>Equipment Retool Quotes</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/templates#excel-vault')}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#162542] border border-slate-700 text-xs font-bold text-white"
              >
                Maintenance Log (.XLSX)
              </button>
            </div>
          </section>

          {/* Related Codes Internal Links */}
          <section className="space-y-4">
            <h2 className="text-lg font-extrabold text-white">Related Commercial Laundry Error Codes</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {related.map((rel) => (
                <a
                  key={rel.slug}
                  href={`/error-codes/${rel.slug}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(`/error-codes/${rel.slug}`);
                  }}
                  className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/60 p-4 space-y-1.5 transition-colors block"
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[#C8A661] font-bold">{rel.manufacturer}</span>
                    <span className="text-white font-bold">{rel.code}</span>
                  </div>
                  <div className="text-sm font-bold text-white">{rel.title}</div>
                  <p className="text-xs text-slate-400 line-clamp-2">{rel.description}</p>
                </a>
              ))}
            </div>
          </section>
        </main>

        <GlobalPublicFooter onNavigate={onNavigate} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
      <SeoHead
        title={SEO_METADATA.errorCodes.title}
        description={SEO_METADATA.errorCodes.description}
        canonicalPath={SEO_METADATA.errorCodes.canonicalPath}
        jsonLd={buildErrorCodesHubJsonLd()}
      />
      <Header
        activePath="/error-codes"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        <section className="rounded-2xl bg-gradient-to-br from-[#0A1628] via-[#0F1B33] to-[#0A1628] border border-[#C8A661]/35 p-6 sm:p-8 space-y-5">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
              <Wrench className="w-4 h-4" aria-hidden="true" />
              <span>Free Public Operator Diagnostics · {PUBLIC_ERROR_CODES.length} Commercial Fault Codes</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Commercial Laundromat Error Code Lookup &amp; Repair Guide
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Instant field-tested troubleshooting steps, OEM part numbers, estimated repair times, and test-mode entry for Speed Queen, Dexter, Huebsch, Continental Girbau, Electrolux, Wascomat, Maytag, LG, ADC, Nayax, and PayRange commercial equipment.
            </p>
          </div>

          {/* Search & Brand Filter */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code, brand, or symptom (e.g., Er_dL, Dexter, drain, door lock)..."
                aria-label="Search commercial laundry error codes"
                className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-lg bg-[#07101F] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
              />
            </div>
            <select
              value={selectedBrand}
              onChange={(e) => setSelectedBrand(e.target.value)}
              aria-label="Filter by equipment brand"
              className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#07101F] border border-slate-700 text-sm text-white focus:outline-none focus:border-[#C8A661]"
            >
              <option value="ALL">All {brands.length} Brands ({PUBLIC_ERROR_CODES.length} codes)</option>
              {brands.map((brand) => (
                <option key={brand} value={brand}>
                  {brand}
                </option>
              ))}
            </select>
          </div>
        </section>

        <div className="text-xs font-mono text-slate-400">
          Showing {filteredCodes.length} of {PUBLIC_ERROR_CODES.length} verified commercial fault codes
        </div>

        <section
          aria-label="Commercial laundry error code directory"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
        >
          {filteredCodes.map((item) => (
            <article
              key={item.slug}
              className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/60 p-5 flex flex-col justify-between gap-4 transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="text-[#C8A661] font-bold">{item.manufacturer}</span>
                  <span className={`px-2 py-0.5 rounded border uppercase font-bold ${severityClasses(item.severity)}`}>
                    {item.severity}
                  </span>
                </div>
                <h2 className="text-base font-extrabold text-white leading-snug">
                  <a
                    href={`/error-codes/${item.slug}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(`/error-codes/${item.slug}`);
                    }}
                    className="hover:text-[#E5C989] transition-colors"
                  >
                    <span className="font-mono text-[#2BB5B2] mr-1.5">{item.code}</span>
                    {item.title}
                  </a>
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
                  {item.description}
                </p>
              </div>
              <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                <span className="font-mono text-slate-400 capitalize">
                  {item.machineType} · ~{item.estimatedRepairTime}m
                </span>
                <a
                  href={`/error-codes/${item.slug}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(`/error-codes/${item.slug}`);
                  }}
                  className="font-bold text-[#C8A661] hover:text-white inline-flex items-center gap-1"
                >
                  <span>Full Fix Guide</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </article>
          ))}
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
