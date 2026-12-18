import { ArrowRight, BookOpen, Calculator, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import DoctrineBookShowcase from '../components/DoctrineBookShowcase';

interface DoctrinePageProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

export default function DoctrinePage({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: DoctrinePageProps) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <Header
        activePath="/doctrine"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1">
        {/* Interactive 25-Chapter Showcase, CLEANBI Rubric, Lease Red Flags, 12 Commandments & 100-Day Plan */}
        <DoctrineBookShowcase
          asPageHero
          onScoreFree={() => onNavigate('/')}
          onNavigate={onNavigate}
        />

        {/* Connected Operator Tools from The Doctrine */}
        <section
          aria-labelledby="doctrine-next-steps-heading"
          className="bg-[#0A1628] text-white border-t border-slate-800"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-14 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#C8A661]">
                  <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Put The Doctrine to work on a live deal</span>
                </div>
                <h2
                  id="doctrine-next-steps-heading"
                  className="text-2xl sm:text-3xl font-bold tracking-tight text-white"
                >
                  Apply the rubric, spreadsheets, and equipment math
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/about')}
                className="text-xs font-semibold text-slate-300 hover:text-[#E5C989] underline underline-offset-4 cursor-pointer self-start md:self-auto"
              >
                Read the three-generation story &amp; Grand Stage Exits bio →
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <button
                type="button"
                onClick={() => onNavigate('/templates')}
                className="rounded-xl border border-slate-800 bg-[#0F1D33] hover:border-[#C8A661] p-5 text-left space-y-2 transition-colors cursor-pointer group"
              >
                <FileSpreadsheet className="w-5 h-5 text-[#C8A661]" aria-hidden="true" />
                <div className="text-base font-bold text-white group-hover:text-[#E5C989] transition-colors">
                  Lender-Ready Workbooks ($39–$99)
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Download the SBA Business Plan, 19-Point Due-Diligence Checklist, and Operations Playbook extracted straight from the book.
                </p>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#C8A661] pt-1">
                  <span>Open Template Storefront</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/deal-analyzer')}
                className="rounded-xl border border-slate-800 bg-[#0F1D33] hover:border-[#2BB5B2] p-5 text-left space-y-2 transition-colors cursor-pointer group"
              >
                <Calculator className="w-5 h-5 text-[#2BB5B2]" aria-hidden="true" />
                <div className="text-base font-bold text-white group-hover:text-[#2BB5B2] transition-colors">
                  Deal Simulator Pro (SBA 1.25x DSCR)
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Stress-test asking price, water-bill wash turns, rent ratio, and 11-brand equipment residual value in real time.
                </p>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#2BB5B2] pt-1">
                  <span>Open Deal Analyzer</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/due-diligence')}
                className="rounded-xl border border-slate-800 bg-[#0F1D33] hover:border-[#C8A661] p-5 text-left space-y-2 transition-colors cursor-pointer group"
              >
                <ShieldCheck className="w-5 h-5 text-emerald-400" aria-hidden="true" />
                <div className="text-base font-bold text-white group-hover:text-[#E5C989] transition-colors">
                  CLEANBI™ &amp; 19-Point Deal Audit
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Run a street address through Census demographics, competitor saturation, and lease-trap screening before writing an LOI.
                </p>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300 pt-1">
                  <span>Run Due Diligence</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </button>
            </div>
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
