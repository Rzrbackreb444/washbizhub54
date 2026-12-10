import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Droplets,
  FileCheck2,
  Printer,
  Wrench,
} from 'lucide-react';
import {
  buildFunnelHandoffUrl,
  readFunnelHandoffSession,
  saveFunnelHandoffSession,
  type PreviewTrapId,
} from '../lib/funnel-handoff';

interface BeforeYouSignPreviewCardProps {
  propertyAddress?: string;
  askingPrice: number;
  annualGrossRevenue?: number;
  monthlyRent?: number;
  downPaymentPercent?: number;
  sbaRatePercent?: number;
  onNavigate: (path: string) => void;
  onPreviewStateChange?: (payload: {
    flaggedIds: PreviewTrapId[];
    totalDeduction: number;
    adjustedOffer: number;
    riskScore: number;
  }) => void;
}

interface PreviewCheckItem {
  id: PreviewTrapId;
  letter: 'A' | 'B' | 'C' | 'D' | 'E';
  category: string;
  label: string;
  deduction: number;
  riskPoints: number;
  icon: typeof FileCheck2;
}

const PREVIEW_TRAPS: readonly PreviewCheckItem[] = [
  {
    id: 'lease',
    letter: 'A',
    category: 'Lease Traps',
    label: 'Sub-10-year lease, demolition clause, or uncapped NNN pass-throughs',
    deduction: 45_000,
    riskPoints: 18,
    icon: FileCheck2,
  },
  {
    id: 'mechanicals',
    letter: 'B',
    category: 'Building & Mechanicals',
    label: 'Aging commercial boiler, settled washer slab, or undersized drain trough',
    deduction: 22_000,
    riskPoints: 12,
    icon: Building2,
  },
  {
    id: 'equipment',
    letter: 'C',
    category: 'Equipment Serial & Fleet',
    label: 'Serial-plate age older than listed, noisy bearings, or leased card readers',
    deduction: 38_000,
    riskPoints: 14,
    icon: Wrench,
  },
  {
    id: 'competition',
    letter: 'D',
    category: 'Silent Competition',
    label: 'City building permit for a new nearby store or cheap apartment vend pricing',
    deduction: 20_000,
    riskPoints: 11,
    icon: Compass,
  },
  {
    id: 'water_pnl',
    letter: 'E',
    category: 'Water-Bill & P&L Reality',
    label: 'Metered water/sewer gallons imply >15% less revenue than seller claims',
    deduction: 50_000,
    riskPoints: 18,
    icon: Droplets,
  },
] as const;

export default function BeforeYouSignPreviewCard({
  propertyAddress,
  askingPrice,
  annualGrossRevenue,
  monthlyRent,
  downPaymentPercent,
  sbaRatePercent,
  onNavigate,
  onPreviewStateChange,
}: BeforeYouSignPreviewCardProps) {
  const [flaggedIds, setFlaggedIds] = useState<PreviewTrapId[]>(() => {
    const saved = readFunnelHandoffSession();
    return saved.previewFlags && saved.previewFlags.length > 0
      ? saved.previewFlags
      : ['lease', 'water_pnl'];
  });

  const previewMath = useMemo(() => {
    const selected = PREVIEW_TRAPS.filter((item) => flaggedIds.includes(item.id));
    const totalDeduction = selected.reduce((sum, item) => sum + item.deduction, 0);
    const riskScore = Math.min(
      100,
      selected.reduce((sum, item) => sum + item.riskPoints, 0)
    );
    const adjustedOffer = Math.max(0, Math.round(askingPrice - totalDeduction));
    return {
      flaggedCount: selected.length,
      totalDeduction,
      riskScore,
      adjustedOffer,
    };
  }, [flaggedIds, askingPrice]);

  useEffect(() => {
    saveFunnelHandoffSession({
      address: propertyAddress,
      askingPrice,
      annualGrossRevenue,
      monthlyRent,
      downPaymentPercent,
      sbaRatePercent,
      capexDeduction: previewMath.totalDeduction,
      riskScore: previewMath.riskScore,
      flaggedCount: previewMath.flaggedCount,
      previewFlags: flaggedIds,
    });
    onPreviewStateChange?.({
      flaggedIds,
      totalDeduction: previewMath.totalDeduction,
      adjustedOffer: previewMath.adjustedOffer,
      riskScore: previewMath.riskScore,
    });
  }, [
    propertyAddress,
    askingPrice,
    annualGrossRevenue,
    monthlyRent,
    downPaymentPercent,
    sbaRatePercent,
    flaggedIds,
    previewMath.totalDeduction,
    previewMath.adjustedOffer,
    previewMath.riskScore,
    previewMath.flaggedCount,
    onPreviewStateChange,
  ]);

  function toggleFlag(id: PreviewTrapId) {
    setFlaggedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleLaunchDueDiligence() {
    const targetUrl = buildFunnelHandoffUrl('/due-diligence', {
      address: propertyAddress,
      askingPrice,
      annualGrossRevenue,
      monthlyRent,
      downPaymentPercent,
      sbaRatePercent,
      capexDeduction: previewMath.totalDeduction,
      previewFlags: flaggedIds,
    });
    onNavigate(targetUrl);
  }

  function handleLaunchDealAnalyzer() {
    const adjusted = Math.max(25_000, previewMath.adjustedOffer);
    const targetUrl = buildFunnelHandoffUrl('/deal-analyzer', {
      address: propertyAddress,
      askingPrice: previewMath.totalDeduction > 0 ? adjusted : askingPrice,
      annualGrossRevenue,
      monthlyRent,
      downPaymentPercent,
      sbaRatePercent,
      capexDeduction: previewMath.totalDeduction,
      originalAskingPrice: askingPrice,
      riskScore: previewMath.riskScore,
      flaggedCount: previewMath.flaggedCount,
      previewFlags: flaggedIds,
      ddAdjusted: previewMath.totalDeduction > 0,
    });
    onNavigate(targetUrl);
  }

  return (
    <section
      aria-labelledby="before-you-sign-heading"
      data-testid="homepage-due-diligence-preview"
      className="bg-white border-b border-slate-200/80"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
        <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] overflow-hidden shadow-sm">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left 7 Columns: Interactive 5-Category Quick Trap Selector */}
            <div className="lg:col-span-7 p-6 sm:p-8 space-y-5">
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#A86B2D]">
                  Before You Sign · Interactive Field &amp; Lease Audit Preview
                </div>
                <h2
                  id="before-you-sign-heading"
                  className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0A1628] text-balance"
                >
                  Spot the 5 hidden deal killers before you waive contingencies
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Toggle any red flag below to preview how our 19-point printable Field &amp; Lease Auditor weights risk, calculates CapEx deductions, and carries your selections directly into Due Diligence and Deal Simulator Pro.
                </p>
              </div>

              <div className="space-y-2">
                {PREVIEW_TRAPS.map((item) => {
                  const Icon = item.icon;
                  const active = flaggedIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleFlag(item.id)}
                      className={`w-full min-h-[44px] text-left rounded-xl border px-4 py-3 flex items-start justify-between gap-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                        active
                          ? 'border-rose-300 bg-rose-50/70'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-extrabold ${
                            active
                              ? 'bg-rose-600 text-white'
                              : 'bg-[#0A1628] text-[#C8A661]'
                          }`}
                        >
                          {item.letter}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
                            <Icon className="w-3.5 h-3.5 text-[#1B365D] shrink-0" aria-hidden="true" />
                            <span>{item.category}</span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 leading-snug">
                            {item.label}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-mono font-bold tabular-nums ${
                            active ? 'text-rose-700' : 'text-slate-400'
                          }`}
                        >
                          {active ? (
                            <>
                              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                              -${item.deduction.toLocaleString()}
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                              Clear
                            </>
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right 5 Columns: Live Deduction Impact & Direct Launch CTA */}
            <div className="lg:col-span-5 bg-[#0A1628] text-white p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-4">
                  <div className="flex items-center gap-2 min-w-0">
                    <ClipboardCheck className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-300 truncate">
                      {propertyAddress ? propertyAddress : 'Live Audit Preview'}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#C8A661] tabular-nums shrink-0">
                    {previewMath.flaggedCount}/5 Flagged
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-slate-300">Active Asking Price</span>
                    <span className="font-mono text-sm font-bold text-white tabular-nums">
                      ${Math.round(askingPrice).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-slate-300">Est. CapEx / Risk Deduction</span>
                    <span className="font-mono text-base font-extrabold text-rose-400 tabular-nums">
                      -${previewMath.totalDeduction.toLocaleString()}
                    </span>
                  </div>
                  <div className="border-t border-white/10 pt-3 flex items-baseline justify-between gap-2">
                    <div>
                      <span className="block text-xs font-bold text-white">
                        Adjusted Target Offer
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                        Risk Score: {previewMath.riskScore}/100
                      </span>
                    </div>
                    <span className="font-mono text-2xl font-black text-[#C8A661] tabular-nums">
                      ${previewMath.adjustedOffer.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-white/5 p-3.5 text-xs text-slate-300 leading-relaxed space-y-1.5">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <Printer className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                    <span>Includes Printable Field Clipboard Checklist</span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Walk the store with a clean 19-point inspection sheet, build transparent, lender-ready deal documentation, and push adjusted CapEx straight into Deal Simulator Pro.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  data-testid="homepage-launch-due-diligence-cta"
                  onClick={handleLaunchDueDiligence}
                  className="w-full min-h-[46px] px-5 py-3 rounded-lg bg-[#C8A661] hover:bg-[#d4b36d] text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <span>Open Full Due-Diligence Auditor</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleLaunchDealAnalyzer}
                  className="w-full min-h-[44px] px-4 py-2 rounded-lg border border-white/15 hover:bg-white/10 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                >
                  <span>Or apply adjustments in Deal Simulator Pro →</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
