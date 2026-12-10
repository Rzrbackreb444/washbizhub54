import { Activity, ArrowRight, Calculator, ClipboardCheck, Droplets, Wrench } from 'lucide-react';

interface ThreeDoorSelectorBandProps {
  onNavigate: (path: string) => void;
}

export default function ThreeDoorSelectorBand({ onNavigate }: ThreeDoorSelectorBandProps) {
  return (
    <section
      aria-label="Choose your WashBizHub workflow"
      data-testid="three-door-architecture-band"
      className="bg-white border-y border-slate-200"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[#1B7A78]">
              Three Workflows · Zero Guesswork
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0A1628]">
              Pick Your Door. Every Formula Fires Automatically.
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md">
            Built from <em>The Laundromat Doctrine</em> and SBA SOP 50 10 8.1 underwriting rules.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Door 1: Buy a Store */}
          <article className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#1B7A78]">
                  Door 1 · Buyers &amp; Brokers
                </span>
                <Calculator className="w-5 h-5 text-[#0A1628]" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-extrabold text-[#0A1628]">Buy a Store</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Grade any U.S. address with CLEANBI™, audit lease &amp; utility traps in the 19-point auditor, and verify 1.25x SBA 7(a) debt coverage before signing an LOI.
              </p>
              <ul className="space-y-1.5 text-xs text-slate-700 pt-1">
                <li>· Rent &gt;25% (B cap) &amp; UPG &gt;30% (C cap) guardrails</li>
                <li>· Recast Net Payback vs. guaranteed lease years</li>
                <li>· Brand equipment FMV depreciation &amp; water audit</li>
              </ul>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => onNavigate('/due-diligence')}
                className="flex-1 min-h-[42px] px-3.5 py-2 rounded-md bg-[#0A1628] hover:bg-[#142746] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Due Diligence</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/deal-analyzer')}
                className="flex-1 min-h-[42px] px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <span>Deal Analyzer</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </article>

          {/* Door 2: Run & Optimize a Store */}
          <article className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#1B7A78]">
                  Door 2 · Store Owners
                </span>
                <Activity className="w-5 h-5 text-[#0A1628]" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-extrabold text-[#0A1628]">Run &amp; Optimize a Store</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Unify store operations in one Store Command Center: scan utility bills via AI OCR, benchmark against the CLA $160/sq ft standard, model 10 profit levers, and optimize Pickup &amp; Delivery route density.
              </p>
              <ul className="space-y-1.5 text-xs text-slate-700 pt-1">
                <li>· Unified Utility &amp; Water-Bill OCR Verifier</li>
                <li>· WDF 115 lbs/shift break-even &amp; 15–20% summer dip</li>
                <li>· Pickup &amp; Delivery stop break-even optimizer</li>
              </ul>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => onNavigate('/store-command')}
                className="flex-1 min-h-[42px] px-3.5 py-2 rounded-md bg-[#0A1628] hover:bg-[#142746] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <span>Store Command</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/utility-bill-scanner')}
                className="flex-1 min-h-[42px] px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Droplets className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                <span>Utility Verifier</span>
              </button>
            </div>
          </article>

          {/* Door 3: Fix a Machine */}
          <article className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#1B7A78]">
                  Door 3 · Owners &amp; Techs
                </span>
                <Wrench className="w-5 h-5 text-[#0A1628]" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-extrabold text-[#0A1628]">Fix a Machine</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Launch Service Guy AI across 2,000+ fault codes and 15 commercial laundry brands. Read flashing displays with Vision OCR, dictate floor symptoms by voice, and check Predictive Maintenance health before ordering parts.
              </p>
              <ul className="space-y-1.5 text-xs text-slate-700 pt-1">
                <li>· Vision OCR display reader &amp; Voice symptom triage</li>
                <li>· Predictive alerts: &gt;$500/30d spend &amp; 25% FMV cap</li>
                <li>· Neutral manufacturer OEM parts lookup</li>
              </ul>
            </div>

            <div className="pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => onNavigate('/error-codes')}
                className="w-full min-h-[42px] px-4 py-2 rounded-md bg-[#0A1628] hover:bg-[#142746] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Wrench className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                <span>Open Service Guy AI Hub</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
