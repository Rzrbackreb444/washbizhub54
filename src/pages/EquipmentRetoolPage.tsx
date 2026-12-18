import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Landmark,
  Scale,
  Wrench,
} from 'lucide-react';
import Header from '../components/Header';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import EquipmentRetoolBuilder from '../components/EquipmentRetoolBuilder';
import { AADVANTAGE_DISTRIBUTOR_URL } from '../config/oem-parts-links';
import { SUPPORT_EMAIL } from '../config/brand-constants';

interface EquipmentRetoolPageProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

export default function EquipmentRetoolPage({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: EquipmentRetoolPageProps) {
  const [routingNotice, setRoutingNotice] = useState<string | null>(null);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <Header
        activePath="/equipment"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1">
        {/* Hero & Official AAdvantage Partner Spotlight */}
        <section
          aria-labelledby="equipment-page-heading"
          className="bg-white border-b border-slate-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="max-w-2xl space-y-3">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#1B7A78]">
                  <Wrench className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Official Partner · AAdvantage Laundry Systems</span>
                </div>
                <h1
                  id="equipment-page-heading"
                  className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0A1628] leading-[1.12] [text-wrap:balance]"
                >
                  Plan an equipment retool and price your fleet
                </h1>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  AAdvantage Laundry Systems carries{' '}
                  <strong className="text-[#0A1628]">
                    Dexter Laundry, Continental Girbau, LG Commercial, B&amp;C Technologies
                  </strong>
                  , and full ancillary store systems nationwide. Configure your washer and dryer mix
                  with planning estimates, model monthly debt service and Section 179 tax savings,
                  then route your itemized spec sheet directly for distributor pricing.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <a
                  href="#equipment-retool-builder"
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
                >
                  <Wrench className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                  <span>Jump to Fleet Builder</span>
                  <ArrowRight className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                </a>
                <a
                  href={AADVANTAGE_DISTRIBUTOR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="equipment-aadvantage-portal-link"
                  className="min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-300 hover:border-[#0A1628] bg-[#F8FAFC] hover:bg-slate-100 text-[#0A1628] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <span>AAdvantage Quote Portal</span>
                  <ArrowUpRight className="w-4 h-4 text-[#9E7C38] shrink-0" aria-hidden="true" />
                </a>
              </div>
            </div>

            <figure className="rounded-xl overflow-hidden border border-slate-200 bg-[#0A1628]">
              <div className="aspect-[21/9] w-full overflow-hidden bg-[#0A1628]">
                <img
                  src="/assets/aistudio/IMG_1147_3e92f377.jpeg"
                  alt="Modern commercial laundromat outfitted with Dexter Laundry washers, stacked dryers, folding benches, arcade lounge, and Official Partners Dexter Laundry and AAdvantage Laundry Systems signage"
                  className="w-full h-full object-cover object-center"
                  loading="eager"
                  decoding="async"
                  referrerPolicy="no-referrer"
                />
              </div>
              <figcaption className="px-5 py-4 bg-[#0A1628] text-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-800 text-xs">
                <div>
                  <div className="font-mono font-bold text-[#E5C989]">01 · Pick Your Fleet</div>
                  <div className="mt-0.5 text-slate-300">
                    Load turnkey packages or mix Dexter, Continental Girbau, LG, B&amp;C &amp; ancillary models.
                  </div>
                </div>
                <div>
                  <div className="font-mono font-bold text-[#E5C989]">02 · Model Est. Retool ROI</div>
                  <div className="mt-0.5 text-slate-300">
                    Estimated New / Refurb / Used CapEx, monthly payment, dryer balance &amp; Section 179 shield.
                  </div>
                </div>
                <div>
                  <div className="font-mono font-bold text-[#E5C989]">03 · Smart Brand Routing</div>
                  <div className="mt-0.5 text-slate-300">
                    Dexter, Continental, LG &amp; B&amp;C export to AAdvantage; any other brand emails directly to Nick.
                  </div>
                </div>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* Interactive Equipment Retool & Fleet Quote Builder */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
          {routingNotice && (
            <div
              role="status"
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>{routingNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setRoutingNotice(null)}
                className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <EquipmentRetoolBuilder
            id="equipment-retool-builder"
            onSubmitToAAdvantageDesk={(totalCapex, specSheetSummary) => {
              const formattedCapex = new Intl.NumberFormat('en-US', {
                style: 'currency',
                currency: 'USD',
                maximumFractionDigits: 0,
              }).format(totalCapex);
              setRoutingNotice(
                `Spec sheet prepared (${formattedCapex} est. CapEx). Opening AAdvantage Laundry Systems quote portal or continue financing math on /funding.`
              );
              if (typeof navigator !== 'undefined' && navigator.clipboard && specSheetSummary) {
                navigator.clipboard.writeText(specSheetSummary).catch(() => {});
              }
            }}
            onSubmitOtherBrandsToNick={(estimatedCapex, specSheetSummary, brandsLabel) => {
              const subject = encodeURIComponent(
                `Equipment Retool Quote Request (${brandsLabel}) — Est. $${Math.round(estimatedCapex).toLocaleString()}`
              );
              const body = encodeURIComponent(specSheetSummary);
              setRoutingNotice(
                `Non-AAdvantage brand quote (${brandsLabel}) copied and ready to email to ${SUPPORT_EMAIL}.`
              );
              if (typeof window !== 'undefined') {
                window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
              }
            }}
          />

          {/* Connected Equipment & Capital Tools */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
            <button
              type="button"
              onClick={() => onNavigate('/funding')}
              className="rounded-xl border border-slate-200 bg-white hover:border-[#0A1628] p-5 text-left space-y-1.5 transition-colors cursor-pointer"
            >
              <Landmark className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
              <div className="text-sm font-extrabold text-[#0A1628]">
                SBA 7(a) &amp; Equipment Financing Desk
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Compare manufacturer equipment notes against SBA 7(a) acquisition loans and 100% CapEx financing options.
              </p>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1B365D] pt-1">
                <span>Explore Financing Desk</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/deal-analyzer')}
              className="rounded-xl border border-slate-200 bg-white hover:border-[#0A1628] p-5 text-left space-y-1.5 transition-colors cursor-pointer"
            >
              <Calculator className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
              <div className="text-sm font-extrabold text-[#0A1628]">
                Model Retool Note in Deal Simulator Pro
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Plug your CapEx estimate into the SBA 1.25x DSCR and Vend-Price Lift simulator to verify post-retool cash flow.
              </p>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1B365D] pt-1">
                <span>Open Deal Simulator Pro</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/equipment/compare/speed-queen-vs-maytag-commercial')}
              className="rounded-xl border border-slate-200 bg-white hover:border-[#0A1628] p-5 text-left space-y-1.5 transition-colors cursor-pointer"
            >
              <Scale className="w-4 h-4 text-[#1B7A78]" aria-hidden="true" />
              <div className="text-sm font-extrabold text-[#0A1628]">
                Speed Queen vs. Maytag Commercial Guide
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Side-by-side 5- and 10-year depreciation, G-force extraction, utility burn, and bearing life benchmarks.
              </p>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1B365D] pt-1">
                <span>Read Brand Comparison</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </button>
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
