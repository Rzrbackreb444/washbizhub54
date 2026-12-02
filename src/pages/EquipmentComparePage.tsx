import { useMemo, useState } from 'react';
import { ArrowRight, Calculator, Droplets, Scale } from 'lucide-react';
import Header from '../components/Header';
import DirectAnswerBox from '../components/DirectAnswerBox';
import GlobalPublicFooter from '../components/GlobalPublicFooter';
import SeoHead from '../components/SeoHead';
import {
  calculateDepreciatedUnitValue,
  EQUIPMENT_BRAND_PROFILES,
} from '../engines/equipmentValuation';
import {
  buildEquipmentComparisonJsonLd,
  EQUIPMENT_COMPARISON_FAQS,
} from '../lib/seo-schemas';

export const EQUIPMENT_COMPARE_SEO = {
  title: 'Speed Queen vs. Maytag Commercial Washers (2026 Guide) | WashBizHub',
  description:
    'Compare Speed Queen vs. Maytag Commercial washers on 5- and 10-year resale value, Texas municipal water/sewer costs, bearing life, and SBA exit multiples.',
  canonicalPath: '/equipment/compare/speed-queen-vs-maytag-commercial',
  directAnswerHeading:
    'Speed Queen vs. Maytag Commercial: Which washer delivers stronger 10-year ROI in Texas?',
  directAnswer:
    'For high-turn commercial laundromats in Texas and Sunbelt markets, Speed Queen (and Tier-1 peer Dexter) delivers higher 10-year net equity: Speed Queen retains ~70% of replacement cost at year 5 and ~45% at year 10 over a 15-year useful life with ~3.0% annual maintenance, whereas Maytag Commercial retains ~60% at year 5 and ~35% at year 10 over a 12-year useful life (~4.0% annual maintenance), making Maytag better suited to lower-turn multi-housing rooms.',
} as const;

interface EquipmentComparePageProps {
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

interface TexasWaterPreset {
  id: string;
  label: string;
  combinedRatePerKGal: number;
  note: string;
}

const TEXAS_WATER_PRESETS: readonly TexasWaterPreset[] = [
  {
    id: 'houston',
    label: 'Houston, TX',
    combinedRatePerKGal: 15.8,
    note: 'Houston commercial water + wastewater volumetric tariff benchmark',
  },
  {
    id: 'dfw',
    label: 'Dallas–Fort Worth, TX',
    combinedRatePerKGal: 13.4,
    note: 'DFW commercial combined municipal water + sewer benchmark',
  },
  {
    id: 'austin',
    label: 'Austin, TX',
    combinedRatePerKGal: 17.2,
    note: 'Austin Water tiered commercial + wastewater conservation rate',
  },
  {
    id: 'san-antonio',
    label: 'San Antonio (SAWS)',
    combinedRatePerKGal: 12.1,
    note: 'SAWS commercial general class water + sewer volumetric rate',
  },
];

function formatUsd(amount: number): string {
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

export default function EquipmentComparePage({
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: EquipmentComparePageProps) {
  const [washerCount, setWasherCount] = useState<number>(24);
  const [avgTurnsPerDay, setAvgTurnsPerDay] = useState<number>(5.0);
  const [holdingYears, setHoldingYears] = useState<number>(8);
  const [selectedCityId, setSelectedCityId] = useState<string>('houston');

  const activePreset = useMemo(
    () => TEXAS_WATER_PRESETS.find((p) => p.id === selectedCityId) ?? TEXAS_WATER_PRESETS[0],
    [selectedCityId]
  );

  const sqProfile = EQUIPMENT_BRAND_PROFILES.speed_queen;
  const maytagProfile = EQUIPMENT_BRAND_PROFILES.maytag;
  const dexterProfile = EQUIPMENT_BRAND_PROFILES.dexter;

  const modelComparison = useMemo(() => {
    const safeWashers = Math.max(6, Math.min(80, Math.round(washerCount || 24)));
    const safeTpd = Math.max(1.5, Math.min(10, Number(avgTurnsPerDay || 5)));
    const safeYears = Math.max(1, Math.min(15, Math.round(holdingYears || 8)));

    // 40lb commercial front-load washer representative unit basis
    const sqUnitCost = 8_900;
    const maytagUnitCost = 7_600;

    const sqUpfront = safeWashers * sqUnitCost;
    const maytagUpfront = safeWashers * maytagUnitCost;

    const sqResidualFmv = calculateDepreciatedUnitValue({
      replacementCost: sqUpfront,
      brand: 'speed_queen',
      ageYears: safeYears,
      condition: 'good',
    });
    const maytagResidualFmv = calculateDepreciatedUnitValue({
      replacementCost: maytagUpfront,
      brand: 'maytag',
      ageYears: safeYears,
      condition: 'good',
    });

    const sqMaintTotal = Math.round(sqUpfront * sqProfile.annualMaintenance * safeYears);
    const maytagMaintTotal = Math.round(maytagUpfront * maytagProfile.annualMaintenance * safeYears);

    // High-spin 200G front-load (~18.5 gal/cycle) vs standard 100G-140G (~23.5 gal/cycle)
    const annualCycles = safeWashers * safeTpd * 365;
    const sqAnnualWaterCost = Math.round(
      ((annualCycles * 18.5) / 1000) * activePreset.combinedRatePerKGal
    );
    const maytagAnnualWaterCost = Math.round(
      ((annualCycles * 23.5) / 1000) * activePreset.combinedRatePerKGal
    );

    const sqTotalCostOfOwnership =
      sqUpfront - sqResidualFmv + sqMaintTotal + sqAnnualWaterCost * safeYears;
    const maytagTotalCostOfOwnership =
      maytagUpfront - maytagResidualFmv + maytagMaintTotal + maytagAnnualWaterCost * safeYears;

    const sqNetAdvantage = maytagTotalCostOfOwnership - sqTotalCostOfOwnership;

    return {
      safeWashers,
      safeTpd,
      safeYears,
      sqUpfront,
      maytagUpfront,
      sqResidualFmv,
      maytagResidualFmv,
      sqMaintTotal,
      maytagMaintTotal,
      sqAnnualWaterCost,
      maytagAnnualWaterCost,
      sqTotalCostOfOwnership,
      maytagTotalCostOfOwnership,
      sqNetAdvantage,
    };
  }, [washerCount, avgTurnsPerDay, holdingYears, activePreset, sqProfile, maytagProfile]);

  return (
    <div className="min-h-screen bg-[#07101F] text-slate-100 flex flex-col">
      <SeoHead
        title={EQUIPMENT_COMPARE_SEO.title}
        description={EQUIPMENT_COMPARE_SEO.description}
        canonicalPath={EQUIPMENT_COMPARE_SEO.canonicalPath}
        ogType="article"
        jsonLd={buildEquipmentComparisonJsonLd()}
      />
      <Header
        activePath="/funding"
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
        {/* Breadcrumb & Hero */}
        <section className="space-y-5">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('/funding')}
              className="text-[#2BB5B2] hover:text-white font-medium"
            >
              Equipment &amp; Funding Hub
            </button>
            <span aria-hidden="true">/</span>
            <span>Commercial Washer Comparisons</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-200">Speed Queen vs. Maytag Commercial</span>
          </nav>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>2026 Retool &amp; Acquisition Benchmark</span>
                <span aria-hidden="true">·</span>
                <span>Texas Municipal Utility Audited</span>
                <span aria-hidden="true">·</span>
                <span>Updated December 2026</span>
              </div>
              <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight [text-wrap:balance]">
                Speed Queen vs. Maytag Commercial: Best Commercial Washer for Texas &amp; High-Turn Stores
              </h1>
              <p className="text-base text-slate-300 leading-relaxed">
                An operator-grade breakdown of upfront CapEx, 5- and 10-year fair-market residual value,
                municipal water/sewer efficiency, and SBA 7(a) exit multiple impact across Speed Queen,
                Maytag Commercial, and Tier-1 peer Dexter Laundry.
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('/funding')}
                className="px-4 py-2.5 rounded-lg bg-[#C8A661] text-[#07101F] text-sm font-semibold hover:bg-[#d8b874] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <span>Get Distributor Retool Quote</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <DirectAnswerBox
            heading={EQUIPMENT_COMPARE_SEO.directAnswerHeading}
            summary={EQUIPMENT_COMPARE_SEO.directAnswer}
          />
        </section>

        {/* Engineering & Underwriting Spec Matrix */}
        <section aria-labelledby="spec-matrix-heading" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 id="spec-matrix-heading" className="text-xl font-bold text-white">
              01. Underwriting &amp; Depreciation Curve Comparison
            </h2>
            <span className="text-xs text-slate-400">
              Source: WashBizHub 11-Brand Equipment Valuation Engine
            </span>
          </div>

          <div className="rounded-xl bg-[#0A1628] border border-slate-800 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-3.5 px-4 font-medium">Underwriting Metric</th>
                  <th className="py-3.5 px-4 font-medium text-right text-[#E5C989]">
                    Speed Queen (Alliance)
                  </th>
                  <th className="py-3.5 px-4 font-medium text-right text-slate-200">
                    Maytag Commercial
                  </th>
                  <th className="py-3.5 px-4 font-medium text-right text-slate-300">
                    Dexter X-Series (Peer Benchmark)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm">
                <tr>
                  <td className="py-3.5 px-4 font-medium text-white">5-Year Fair-Market Residual</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#E5C989]">
                    {Math.round(sqProfile.residualAt5 * 100)}%
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                    {Math.round(maytagProfile.residualAt5 * 100)}%
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                    {Math.round(dexterProfile.residualAt5 * 100)}%
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 px-4 font-medium text-white">10-Year Fair-Market Residual</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#E5C989]">
                    {Math.round(sqProfile.residualAt10 * 100)}%
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                    {Math.round(maytagProfile.residualAt10 * 100)}%
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                    {Math.round(dexterProfile.residualAt10 * 100)}%
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 px-4 font-medium text-white">Commercial Useful Life</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#E5C989]">
                    {sqProfile.usefulLife} years
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                    {maytagProfile.usefulLife} years
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                    {dexterProfile.usefulLife} years
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 px-4 font-medium text-white">Annual Maintenance / Parts Ratio</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#E5C989]">
                    {(sqProfile.annualMaintenance * 100).toFixed(1)}% of MSRP
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                    {(maytagProfile.annualMaintenance * 100).toFixed(1)}% of MSRP
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                    {(dexterProfile.annualMaintenance * 100).toFixed(1)}% of MSRP
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 px-4 font-medium text-white">Extraction Speed Options</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                    100G / 200G Quantum
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                    100G–140G Standard / Soft-Mount
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                    200G C-Series / 350G X-Series
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 px-4 font-medium text-white">Best Operator Deployment</td>
                  <td className="py-3.5 px-4 text-right text-slate-200">
                    High-turn retail &amp; WDF hubs
                  </td>
                  <td className="py-3.5 px-4 text-right text-slate-200">
                    Multi-housing &amp; 2–3 TPD satellite stores
                  </td>
                  <td className="py-3.5 px-4 text-right text-slate-300">
                    High-volume Express &amp; Texas retools
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Interactive Texas Store Fleet & Utility Simulator */}
        <section
          aria-labelledby="texas-tco-heading"
          className="rounded-xl bg-[#0A1628] border border-slate-800 p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div>
              <h2 id="texas-tco-heading" className="text-xl font-bold text-white">
                02. Interactive Texas Fleet Total Cost of Ownership Simulator
              </h2>
              <p className="text-sm text-slate-400">
                Model net CapEx minus resale value, parts maintenance, and municipal water/sewer spend on a 40lb washer bank.
              </p>
            </div>

            <div
              role="group"
              aria-label="Select Texas metro water rate"
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#07101F] border border-slate-800"
            >
              {TEXAS_WATER_PRESETS.map((city) => (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => setSelectedCityId(city.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    selectedCityId === city.id
                      ? 'bg-[#C8A661] text-[#07101F] font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {city.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <label htmlFor="compare-washer-count" className="text-slate-300 font-medium">
                    Store Washer Fleet Size
                  </label>
                  <span className="font-mono tabular-nums text-white font-semibold">
                    {modelComparison.safeWashers} washers
                  </span>
                </div>
                <input
                  id="compare-washer-count"
                  type="range"
                  min={8}
                  max={60}
                  step={2}
                  value={modelComparison.safeWashers}
                  onChange={(e) => setWasherCount(Number(e.target.value))}
                  className="w-full accent-[#C8A661]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <label htmlFor="compare-tpd" className="text-slate-300 font-medium">
                    Average Daily Turns per Washer (TPD)
                  </label>
                  <span className="font-mono tabular-nums text-white font-semibold">
                    {modelComparison.safeTpd.toFixed(1)} TPD
                  </span>
                </div>
                <input
                  id="compare-tpd"
                  type="range"
                  min={2}
                  max={9}
                  step={0.5}
                  value={modelComparison.safeTpd}
                  onChange={(e) => setAvgTurnsPerDay(Number(e.target.value))}
                  className="w-full accent-[#C8A661]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <label htmlFor="compare-years" className="text-slate-300 font-medium">
                    Holding Period Before Exit / Sale
                  </label>
                  <span className="font-mono tabular-nums text-white font-semibold">
                    {modelComparison.safeYears} years
                  </span>
                </div>
                <input
                  id="compare-years"
                  type="range"
                  min={3}
                  max={14}
                  step={1}
                  value={modelComparison.safeYears}
                  onChange={(e) => setHoldingYears(Number(e.target.value))}
                  className="w-full accent-[#C8A661]"
                />
              </div>

              <div className="p-3.5 rounded-lg bg-[#07101F] border border-slate-800 text-xs text-slate-300 space-y-1">
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-slate-400">
                    <Droplets className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                    <span>{activePreset.label} Water + Sewer:</span>
                  </span>
                  <span className="text-white font-semibold">
                    ${activePreset.combinedRatePerKGal.toFixed(2)} / 1,000 gal
                  </span>
                </div>
                <p className="text-slate-400">{activePreset.note}</p>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Speed Queen Card */}
                <div className="rounded-lg bg-[#07101F] border border-[#C8A661]/50 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-white">Speed Queen 200G Bank</h3>
                    <span className="text-xs font-mono tabular-nums text-[#E5C989]">Tier-1 Retail</span>
                  </div>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-400">Upfront Equipment CapEx</dt>
                      <dd className="font-mono tabular-nums text-white">
                        {formatUsd(modelComparison.sqUpfront)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">
                        Year-{modelComparison.safeYears} Resale Value (FMV)
                      </dt>
                      <dd className="font-mono tabular-nums text-emerald-300">
                        +{formatUsd(modelComparison.sqResidualFmv)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">
                        {modelComparison.safeYears}-Yr Parts &amp; Maintenance
                      </dt>
                      <dd className="font-mono tabular-nums text-slate-200">
                        {formatUsd(modelComparison.sqMaintTotal)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">Annual Water + Sewer</dt>
                      <dd className="font-mono tabular-nums text-slate-200">
                        {formatUsd(modelComparison.sqAnnualWaterCost)}/yr
                      </dd>
                    </div>
                    <div className="pt-2 border-t border-slate-800 flex justify-between text-sm font-bold">
                      <dt className="text-white">Net {modelComparison.safeYears}-Yr Cost</dt>
                      <dd className="font-mono tabular-nums text-[#E5C989]">
                        {formatUsd(modelComparison.sqTotalCostOfOwnership)}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Maytag Commercial Card */}
                <div className="rounded-lg bg-[#07101F] border border-slate-800 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-white">Maytag Commercial Bank</h3>
                    <span className="text-xs font-mono tabular-nums text-slate-400">Lower Upfront</span>
                  </div>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-400">Upfront Equipment CapEx</dt>
                      <dd className="font-mono tabular-nums text-white">
                        {formatUsd(modelComparison.maytagUpfront)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">
                        Year-{modelComparison.safeYears} Resale Value (FMV)
                      </dt>
                      <dd className="font-mono tabular-nums text-emerald-300">
                        +{formatUsd(modelComparison.maytagResidualFmv)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">
                        {modelComparison.safeYears}-Yr Parts &amp; Maintenance
                      </dt>
                      <dd className="font-mono tabular-nums text-slate-200">
                        {formatUsd(modelComparison.maytagMaintTotal)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">Annual Water + Sewer</dt>
                      <dd className="font-mono tabular-nums text-slate-200">
                        {formatUsd(modelComparison.maytagAnnualWaterCost)}/yr
                      </dd>
                    </div>
                    <div className="pt-2 border-t border-slate-800 flex justify-between text-sm font-bold">
                      <dt className="text-white">Net {modelComparison.safeYears}-Yr Cost</dt>
                      <dd className="font-mono tabular-nums text-white">
                        {formatUsd(modelComparison.maytagTotalCostOfOwnership)}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div className="rounded-lg bg-[#07101F] border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                    <span>{modelComparison.safeYears}-Year Lifecycle Outcome ({activePreset.label})</span>
                  </div>
                  <p className="text-sm font-semibold text-white">
                    {modelComparison.sqNetAdvantage >= 0 ? (
                      <>
                        Speed Queen saves{' '}
                        <span className="font-mono tabular-nums text-emerald-300">
                          {formatUsd(modelComparison.sqNetAdvantage)}
                        </span>{' '}
                        in net lifecycle cost despite higher Day-1 MSRP.
                      </>
                    ) : (
                      <>
                        At low turn volume, Maytag Commercial saves{' '}
                        <span className="font-mono tabular-nums text-emerald-300">
                          {formatUsd(Math.abs(modelComparison.sqNetAdvantage))}
                        </span>{' '}
                        due to lower Day-1 CapEx.
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate('/machine-scanner')}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    Scan Specific Models
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/laundromat-valuation-calculator')}
                    className="px-3 py-2 rounded-lg border border-slate-700 hover:border-[#C8A661] text-xs font-semibold text-[#E5C989] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                  >
                    <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Model SBA Deal</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Texas Metro Market Links + FAQs */}
        <section aria-labelledby="compare-faq-heading" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 id="compare-faq-heading" className="text-xl font-bold text-white">
              03. Operator FAQs &amp; Texas Market Underwriting Guides
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <button
                type="button"
                onClick={() => onNavigate('/markets/houston-tx')}
                className="text-[#2BB5B2] hover:text-white font-medium whitespace-nowrap shrink-0"
              >
                Houston Market Guide →
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/markets/dallas-tx')}
                className="text-[#2BB5B2] hover:text-white font-medium whitespace-nowrap shrink-0"
              >
                Dallas Market Guide →
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/markets/san-antonio-tx')}
                className="text-[#2BB5B2] hover:text-white font-medium whitespace-nowrap shrink-0"
              >
                San Antonio Market Guide →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {EQUIPMENT_COMPARISON_FAQS.map((faq) => (
              <div
                key={faq.question}
                className="rounded-xl bg-[#0A1628] border border-slate-800 p-5 space-y-2"
              >
                <h3 className="text-sm font-bold text-white leading-snug">{faq.question}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
