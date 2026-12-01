import { ArrowUpRight, Calculator, FileText, Landmark, Wrench } from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import DirectAnswerBox from '../components/DirectAnswerBox';
import FacilityEngineeringSuite from '../components/FacilityEngineeringSuite';
import { SEO_METADATA } from '../config/seoMetadata';
import { BUILDOUT_AEO_FAQS } from '../lib/seo-schemas';

export interface BuildoutCalculatorPageProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
  emailVerified?: boolean;
  userRole?: string | null;
}

export default function BuildoutCalculatorPage({
  onNavigate,
  isAdmin = false,
  userEmail = null,
  emailVerified = false,
  userRole = null,
}: BuildoutCalculatorPageProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[#07101F] text-white">
      <Header
        activePath="/laundromat-buildout-calculator"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
        {/* Page H1 & SEO Context */}
        <header className="space-y-3 max-w-4xl">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
            <Wrench className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>WashBizHub Commercial Engineering · Pre-Buildout &amp; Retool Suite</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white [text-wrap:balance]">
            Laundromat Water Heater, Dryer Exhaust &amp; Buildout Calculator
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Run deterministic commercial plumbing, gas, exhaust, concrete slab, and ADA clearance checks before signing a retail lease or equipment contract. Water heater BTU sizing is free; full exhaust, gas loop, 200G concrete slab, and agitator ROI modules unlock with WashBizHub Pro.
          </p>
        </header>

        {/* AEO Direct Answer Box for Google Featured Snippets & AI Engines */}
        {SEO_METADATA.buildout.directAnswer && (
          <DirectAnswerBox
            tone="dark"
            heading={SEO_METADATA.buildout.directAnswerHeading}
            summary={SEO_METADATA.buildout.directAnswer}
          />
        )}

        {/* Full Interactive Mechanical Engineering & Paywall Suite */}
        <FacilityEngineeringSuite
          compactHeader
          onNavigate={onNavigate}
          onRequestEquipmentQuote={() => onNavigate('/funding')}
          isAdmin={isAdmin}
          userEmail={userEmail}
          emailVerified={emailVerified}
          userRole={userRole}
        />

        {/* Visible Engineering FAQs Matching FAQPage JSON-LD 1:1 */}
        <section
          aria-labelledby="buildout-faq-heading"
          className="rounded-2xl bg-[#0A1628] border border-slate-800 p-6 sm:p-8 space-y-5"
        >
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
              Mechanical Engineering FAQ · Commercial Code Benchmarks
            </div>
            <h2 id="buildout-faq-heading" className="text-xl sm:text-2xl font-extrabold text-white">
              Commercial Laundromat Buildout Sizing Questions
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {BUILDOUT_AEO_FAQS.map((faq) => (
              <article
                key={faq.question}
                className="rounded-xl bg-[#0F172A] border border-slate-800 p-5 space-y-2"
              >
                <h3 className="text-sm font-bold text-white leading-snug">{faq.question}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{faq.answer}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Internal Link & Revenue Conversion Strip */}
        <section
          aria-label="Next steps for buildout underwriting"
          className="grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#2BB5B2] font-bold">
                <Calculator className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>SBA 1.25x DSCR Underwriting</span>
              </div>
              <h3 className="text-base font-extrabold text-white">
                Model Full Store Valuation &amp; DSCR
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Pair mechanical buildout numbers with 11-brand equipment depreciation and SBA 7(a) debt coverage.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/laundromat-valuation-calculator')}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-700 hover:border-[#C8A661] bg-[#0F172A] text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Open Deal Simulator Pro</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
            </button>
          </div>

          <div className="rounded-xl bg-[#0A1628] border border-[#C8A661]/55 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#C8A661] font-bold">
                <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Instant Fillable PDF Workbooks</span>
              </div>
              <h3 className="text-base font-extrabold text-white">
                SBA Business Plan &amp; Equipment Floor Plan
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Download the Equipment Planning Worksheet ($39), Startup Budget ($39), or all 3 workbooks in the $99 Vault.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/templates')}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Explore SBA Templates ($39–$99)</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#2BB5B2] font-bold">
                <Landmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Equipment &amp; Buildout Capital</span>
              </div>
              <h3 className="text-base font-extrabold text-white">
                Get Dexter / Continental &amp; SBA Quotes
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Connect with nationwide AAdvantage equipment engineering and vetted SBA 7(a) acquisition lenders.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/funding')}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-700 hover:border-[#C8A661] bg-[#0F172A] text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Open Funding &amp; Equipment Hub</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
            </button>
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
