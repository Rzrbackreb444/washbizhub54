import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  BOV_BENCHMARK_MULTIPLE_PRESETS,
  BOV_MULTIPLIER_SLIDER_BOUNDS,
  calculateBOV,
  calculateExitPrepLift,
  clampBovSliderMultiple,
  simulateBovAtMultiple,
  verifyRevenueFromWaterBill,
  type BrokerDeal,
  type StoreArchetype,
} from '../engines/broker-underwriting';
import PrecisionSlider, { type PrecisionSliderMarker } from './PrecisionSlider';
import AnimatedCounter, {
  formatFinancialCurrency,
  formatFinancialMultiple,
  formatFinancialPercent,
} from './ui/AnimatedCounter';

export type UnderwritingTab = 'water' | 'bov' | 'inspection';

interface InspectionItem {
  id: string;
  system: string;
  label: string;
  defaultCapex: number;
  retoolFlag?: boolean;
}

const INSPECTION_ITEMS: InspectionItem[] = [
  { id: 'washers-bearings', system: 'Washers', label: 'Worn drum bearings / spider shafts on 3+ units', defaultCapex: 8500, retoolFlag: true },
  { id: 'washers-age', system: 'Washers', label: 'Primary fleet >15 yrs old (hard-mount / low G-force)', defaultCapex: 35000, retoolFlag: true },
  { id: 'dryers-venting', system: 'Dryers', label: 'Clogged / undersized exhaust ductwork or failing burners', defaultCapex: 6000 },
  { id: 'boiler-water', system: 'Mechanical', label: 'Commercial boiler / tankless water heater near end of life', defaultCapex: 14000 },
  { id: 'drains-trough', system: 'Plumbing', label: 'Slow rear lint troughs, sewer backflow, or leaking dump valves', defaultCapex: 5500 },
  { id: 'electrical-gas', system: 'Utilities', label: 'Electrical panel / gas meter undersized for retool expansion', defaultCapex: 12000, retoolFlag: true },
  { id: 'payment-system', system: 'Payments', label: 'Coin-only / aging bill changers lacking card or app pay', defaultCapex: 9500 },
  { id: 'hvac-cosmetic', system: 'Storefront', label: 'HVAC failure, lighting refresh, or ADA aisle / restroom remediation', defaultCapex: 11000 },
];

function fmtUSD(value: number): string {
  return formatFinancialCurrency(value, { notation: 'full' });
}

export default function UnderwritingBovView({
  initialSubTab = 'water',
  prefilledDeal = null,
}: {
  initialSubTab?: UnderwritingTab;
  prefilledDeal?: BrokerDeal | null;
}) {
  const [subTab, setSubTab] = useState<UnderwritingTab>(initialSubTab);

  // Water-bill verification state
  const [waterGal, setWaterGal] = useState(110000);
  const [galPerWash, setGalPerWash] = useState(22);
  const [avgVend, setAvgVend] = useState(4.75);
  const [dryerRatio, setDryerRatio] = useState(0.4);
  const [wdfRev, setWdfRev] = useState(2500);
  const [monthlyUtils, setMonthlyUtils] = useState(5800);
  const [sellerClaimed, setSellerClaimed] = useState(420000);

  // BOV & Exit Prep state
  const [archetype, setArchetype] = useState<StoreArchetype>(
    prefilledDeal?.archetype ?? 'modernized_high_spin'
  );
  const [bovGross, setBovGross] = useState(prefilledDeal?.annualGross || 310000);
  const [bovSde, setBovSde] = useState(prefilledDeal?.annualSde || 96000);
  const [bovRent, setBovRent] = useState(prefilledDeal?.monthlyRent || 4200);
  const [bovLeaseYrs, setBovLeaseYrs] = useState(prefilledDeal?.leaseYearsRemaining ?? 8);
  const [bovRealEstate, setBovRealEstate] = useState(550000);
  const [bovCapex, setBovCapex] = useState(0);
  // Null = synced automatically to underwritten archetype/lease model midpoint; number = broker simulated override (2.5x–4.5x)
  const [simulatedMultipleOverride, setSimulatedMultipleOverride] = useState<number | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (!prefilledDeal) return;
    setArchetype(prefilledDeal.archetype);
    if (prefilledDeal.annualGross > 0) {
      setBovGross(prefilledDeal.annualGross);
      setSellerClaimed(prefilledDeal.annualGross);
    }
    if (prefilledDeal.annualSde > 0) setBovSde(prefilledDeal.annualSde);
    setBovRent(prefilledDeal.monthlyRent);
    setBovLeaseYrs(prefilledDeal.leaseYearsRemaining);
    setSimulatedMultipleOverride(null);
  }, [prefilledDeal]);

  // Exit strategy pre-sale levers (6-18 mo)
  const [vendLiftPct, setVendLiftPct] = useState(10);
  const [utilTrimPct, setUtilTrimPct] = useState(3);
  const [addedWdfNet, setAddedWdfNet] = useState(1500);
  const [leaseExtMultLift, setLeaseExtMultLift] = useState(0.5);

  // Mechanical Inspection checklist state
  const [flaggedItems, setFlaggedItems] = useState<Record<string, boolean>>({});
  const [customCosts, setCustomCosts] = useState<Record<string, number>>(() =>
    Object.fromEntries(INSPECTION_ITEMS.map((item) => [item.id, item.defaultCapex]))
  );

  const waterAudit = useMemo(
    () =>
      verifyRevenueFromWaterBill({
        monthlyWaterGallons: waterGal,
        gallonsPerWashCycle: galPerWash,
        avgWashVendPrice: avgVend,
        dryerRevenueRatio: dryerRatio,
        wdfMonthlyRevenue: wdfRev,
        monthlyUtilityTotal: monthlyUtils,
        sellerClaimedAnnualGross: sellerClaimed,
      }),
    [waterGal, galPerWash, avgVend, dryerRatio, wdfRev, monthlyUtils, sellerClaimed]
  );

  const bovInput = useMemo(
    () => ({
      archetype,
      annualGross: bovGross,
      annualSde: bovSde,
      monthlyRent: bovRent,
      leaseYearsRemaining: bovLeaseYrs,
      realEstateValue: bovRealEstate,
      capexDeduction: bovCapex,
    }),
    [archetype, bovGross, bovSde, bovRent, bovLeaseYrs, bovRealEstate, bovCapex]
  );

  const bov = useMemo(() => calculateBOV(bovInput), [bovInput]);

  const activeMultiple =
    simulatedMultipleOverride !== null ? simulatedMultipleOverride : bov.multipleRange.mid;
  const sliderValue = clampBovSliderMultiple(activeMultiple);
  const isCustomMultipleActive =
    simulatedMultipleOverride !== null &&
    Math.abs(simulatedMultipleOverride - bov.multipleRange.mid) >= 0.01;

  const simulatedBov = useMemo(
    () => simulateBovAtMultiple(bovInput, activeMultiple, bov),
    [bovInput, activeMultiple, bov]
  );

  const multiplierMarkers = useMemo<PrecisionSliderMarker[]>(() => {
    const markers: PrecisionSliderMarker[] = [
      {
        value: 2.5,
        label: '2.5x Floor',
        tone: 'amber',
        onClick: () => setSimulatedMultipleOverride(2.5),
      },
      {
        value: 3.0,
        label: '3.0x',
        tone: 'amber',
        onClick: () => setSimulatedMultipleOverride(3.0),
      },
      {
        value: 3.5,
        label: '3.5x',
        tone: 'teal',
        onClick: () => setSimulatedMultipleOverride(3.5),
      },
      {
        value: 4.0,
        label: '4.0x',
        tone: 'gold',
        onClick: () => setSimulatedMultipleOverride(4.0),
      },
      {
        value: 4.5,
        label: '4.5x Ceiling',
        tone: 'emerald',
        onClick: () => setSimulatedMultipleOverride(4.5),
      },
    ];

    const modelMid = bov.multipleRange.mid;
    if (
      modelMid >= BOV_MULTIPLIER_SLIDER_BOUNDS.min &&
      modelMid <= BOV_MULTIPLIER_SLIDER_BOUNDS.max &&
      !markers.some((m) => Math.abs(m.value - modelMid) < 0.08)
    ) {
      markers.push({
        value: modelMid,
        label: `Model (${modelMid.toFixed(2)}x)`,
        tone: 'gold',
        onClick: () => setSimulatedMultipleOverride(null),
      });
    }

    return markers.sort((a, b) => a.value - b.value);
  }, [bov.multipleRange.mid]);

  const exitPrep = useMemo(
    () =>
      calculateExitPrepLift({
        currentAnnualGross: bovGross,
        currentAnnualSde: bovSde,
        currentMultiple: activeMultiple,
        vendPriceLiftPercent: vendLiftPct,
        utilityTrimPercentOfGross: utilTrimPct,
        addedMonthlyWdfNet: addedWdfNet,
        leaseExtensionMultipleLift: leaseExtMultLift,
      }),
    [bovGross, bovSde, activeMultiple, vendLiftPct, utilTrimPct, addedWdfNet, leaseExtMultLift]
  );

  const inspectionSummary = useMemo(() => {
    let totalCapex = 0;
    let flaggedCount = 0;
    let needsRetool = false;
    for (const item of INSPECTION_ITEMS) {
      if (flaggedItems[item.id]) {
        flaggedCount += 1;
        totalCapex += Math.max(0, customCosts[item.id] ?? item.defaultCapex);
        if (item.retoolFlag) needsRetool = true;
      }
    }
    return { totalCapex, flaggedCount, needsRetool };
  }, [flaggedItems, customCosts]);

  function applyCapexToBov() {
    setBovCapex(inspectionSummary.totalCapex);
    setSubTab('bov');
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0A1628]">
            Store Underwriting, BOV & Exit Strategy
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Verify true gross revenue via water bills, price listings accurately across store archetypes, model 6–18 month exit lifts, and price mechanical CapEx.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start shrink-0">
          {(
            [
              ['water', 'Water-Bill Audit'],
              ['bov', 'BOV & Exit Prep'],
              ['inspection', 'Mechanical Inspection'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                subTab === id ? 'bg-[#0A1628] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* SUBTAB 1: WATER-BILL REVENUE VERIFICATION */}
      {subTab === 'water' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 border border-slate-200 rounded-lg bg-white p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#0A1628]">
              Municipal Water & Utility Inputs
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <NumericInput label="Monthly Water (Gal)" value={waterGal} onChange={setWaterGal} step={5000} />
              <NumericInput label="Gal / Wash Cycle" value={galPerWash} onChange={setGalPerWash} step={1} min={10} />
              <NumericInput label="Avg Wash Vend ($)" value={avgVend} onChange={setAvgVend} step={0.25} />
              <NumericInput label="Dryer Rev Ratio" value={dryerRatio} onChange={setDryerRatio} step={0.05} />
              <NumericInput label="Monthly WDF Rev ($)" value={wdfRev} onChange={setWdfRev} step={250} />
              <NumericInput label="Total Utilities / Mo ($)" value={monthlyUtils} onChange={setMonthlyUtils} step={250} />
            </div>
            <div>
              <NumericInput
                label="Seller Claimed Annual Gross ($)"
                value={sellerClaimed}
                onChange={setSellerClaimed}
                step={5000}
              />
            </div>
          </section>

          <section className="lg:col-span-7 space-y-5">
            <div className="border border-slate-200 rounded-lg bg-[#0A1628] text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs text-white/70">Water-Verified Annual Gross Revenue</div>
                <div className="mt-1 text-3xl font-bold font-mono tabular-nums text-[#C8A661]">
                  {fmtUSD(waterAudit.verifiedAnnualGross)}
                </div>
                <div className="mt-1 text-xs text-white/75 font-mono tabular-nums">
                  {waterAudit.monthlyWashCycles.toLocaleString()} wash cycles/mo · Washers{' '}
                  {fmtUSD(waterAudit.verifiedMonthlyWasherRev)}/mo · Dryers{' '}
                  {fmtUSD(waterAudit.verifiedMonthlyDryerRev)}/mo
                </div>
              </div>

              <div className="text-left sm:text-right shrink-0">
                <div className="text-xs text-white/60">Underwriting Verdict</div>
                <div
                  className={`mt-1 text-sm font-semibold ${
                    waterAudit.verdict === 'overstated_risk'
                      ? 'text-red-400'
                      : waterAudit.verdict === 'understated_upside'
                        ? 'text-emerald-400'
                        : 'text-[#C8A661]'
                  }`}
                >
                  {waterAudit.verdict === 'overstated_risk' && 'Overstated P&L Risk'}
                  {waterAudit.verdict === 'understated_upside' && 'Unreported Upside / Check Leaks'}
                  {waterAudit.verdict === 'verified' && 'Aligned Within Tolerance'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
              <div className="p-4">
                <div className="text-xs text-slate-500">Variance vs Seller Claim</div>
                <div
                  className={`mt-1 text-lg font-semibold font-mono tabular-nums ${
                    waterAudit.varianceDollars < 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {waterAudit.varianceDollars >= 0 ? '+' : ''}
                  {fmtUSD(waterAudit.varianceDollars)} ({waterAudit.variancePercent}%)
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">Utility-to-Revenue Ratio</div>
                <div
                  className={`mt-1 text-lg font-semibold font-mono tabular-nums ${
                    waterAudit.utilityToRevenuePercent > 24 ? 'text-amber-700' : 'text-[#0A1628]'
                  }`}
                >
                  {waterAudit.utilityToRevenuePercent}%
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">Benchmark Target</div>
                <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-700">
                  15% – 22%
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg bg-white p-5 space-y-2.5">
              <h3 className="text-xs font-semibold text-[#0A1628]">Due Diligence Findings</h3>
              <ul className="space-y-2 text-sm text-slate-700 list-disc list-inside">
                {waterAudit.flags.map((flag, i) => (
                  <li key={i}>{flag}</li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      )}

      {/* SUBTAB 2: BOV & 6-18 MONTH EXIT STRATEGY PREP */}
      {subTab === 'bov' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-5 border border-slate-200 rounded-lg bg-white p-6 space-y-4">
              <h2 className="text-sm font-semibold text-[#0A1628]">
                Broker Opinion of Value (BOV) Inputs
              </h2>
              <div>
                <label htmlFor="bov-archetype" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Store Archetype
                </label>
                <select
                  id="bov-archetype"
                  value={archetype}
                  onChange={(e) => setArchetype(e.target.value as StoreArchetype)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
                >
                  <option value="zombie_mat">Zombie Mat (2.0–3.0x base SDE)</option>
                  <option value="modernized_high_spin">Modernized High-Spin (3.5–4.75x base SDE)</option>
                  <option value="real_estate_included">Real Estate Included (SDE + CRE)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <NumericInput label="Verified Annual Gross ($)" value={bovGross} onChange={setBovGross} step={5000} />
                <NumericInput label="Verified Annual SDE ($)" value={bovSde} onChange={setBovSde} step={2500} />
                <NumericInput label="Monthly Rent ($)" value={bovRent} onChange={setBovRent} step={250} />
                <NumericInput label="Lease Yrs Remaining" value={bovLeaseYrs} onChange={setBovLeaseYrs} step={1} />
                <NumericInput label="CapEx Deduction ($)" value={bovCapex} onChange={setBovCapex} step={2500} />
                {archetype === 'real_estate_included' && (
                  <NumericInput label="Real Estate Value ($)" value={bovRealEstate} onChange={setBovRealEstate} step={10000} />
                )}
              </div>
            </section>

            <section className="lg:col-span-7 space-y-5">
              <div
                data-testid="broker-bov-valuation-card"
                className="border border-slate-200 rounded-lg bg-[#0A1628] text-white p-6 space-y-5"
              >
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="text-xs text-white/75">
                      {isCustomMultipleActive
                        ? 'Simulated Exit Valuation (Custom SDE Multiple)'
                        : 'Suggested Market Listing Price (Model Midpoint)'}
                    </div>
                    <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                      <span className="text-[#C8A661] font-semibold">
                        {formatFinancialMultiple(activeMultiple)} SDE
                      </span>
                      {isCustomMultipleActive && (
                        <button
                          type="button"
                          onClick={() => setSimulatedMultipleOverride(null)}
                          data-testid="bov-reset-multiple-btn"
                          className="inline-flex items-center gap-1 text-white/75 hover:text-white underline underline-offset-2 cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          <span>Reset ({bov.multipleRange.mid.toFixed(2)}x)</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    data-testid="bov-simulated-exit-price"
                    className="mt-1.5 text-3xl sm:text-4xl font-bold font-mono tabular-nums text-[#C8A661]"
                  >
                    <AnimatedCounter
                      value={simulatedBov.simulatedExitPrice}
                      formatter={fmtUSD}
                      durationMs={180}
                    />
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/75 font-mono tabular-nums">
                    <span>
                      Model Comp Band: {fmtUSD(bov.totalSuggestedPrice.low)} –{' '}
                      {fmtUSD(bov.totalSuggestedPrice.high)} ({bov.multipleRange.low}x–
                      {bov.multipleRange.high}x)
                    </span>
                    {isCustomMultipleActive && (
                      <>
                        <span className="text-white/30" aria-hidden="true">
                          ·
                        </span>
                        <span
                          data-testid="bov-simulated-variance"
                          className={
                            simulatedBov.varianceVsModelDollars > 0
                              ? 'text-emerald-300 font-semibold'
                              : simulatedBov.varianceVsModelDollars < 0
                                ? 'text-amber-300 font-semibold'
                                : 'text-white/80'
                          }
                        >
                          <AnimatedCounter
                            value={simulatedBov.varianceVsModelDollars}
                            formatter={(n) =>
                              formatFinancialCurrency(n, { notation: 'full', signed: true })
                            }
                            durationMs={180}
                          />{' '}
                          (
                          {formatFinancialPercent(simulatedBov.varianceVsModelPercent, {
                            signed: true,
                          })}
                          ) vs. model
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Interactive SDE Multiplier Simulator (2.5x – 4.5x) */}
                <div
                  data-testid="bov-sde-multiplier-simulator"
                  className="border-t border-white/15 pt-4 space-y-3"
                >
                  {/* Benchmark Market Rate Quick-Snap Preset Buttons (3.0x, 3.5x, 4.0x) */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-white/70">
                      Benchmark Market Rates
                    </span>
                    <div
                      role="group"
                      aria-label="Benchmark SDE multiple presets"
                      data-testid="bov-multiple-presets"
                      className="grid grid-cols-3 gap-2 sm:flex sm:items-center"
                    >
                      {BOV_BENCHMARK_MULTIPLE_PRESETS.map((preset) => {
                        const isActive = Math.abs(activeMultiple - preset.value) < 0.01;
                        const presetExitPrice = simulateBovAtMultiple(
                          bovInput,
                          preset.value,
                          bov
                        ).simulatedExitPrice;
                        return (
                          <button
                            key={preset.value}
                            type="button"
                            data-testid={`bov-preset-${preset.label}`}
                            aria-pressed={isActive}
                            onClick={() => setSimulatedMultipleOverride(preset.value)}
                            className={`min-h-[38px] px-3 py-1.5 rounded-md border text-xs font-mono tabular-nums transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center gap-1.5 ${
                              isActive
                                ? 'bg-[#C8A661] border-[#C8A661] text-[#07101F] font-bold shadow-xs'
                                : 'bg-white/5 border-white/15 text-white hover:border-[#C8A661]/70 hover:bg-white/10 font-semibold'
                            }`}
                            title={`Snap to ${preset.label} SDE (${preset.tier} · ${fmtUSD(presetExitPrice)})`}
                          >
                            <span>{preset.label}</span>
                            <span
                              className={`hidden sm:inline text-[10px] font-sans font-medium ${
                                isActive ? 'text-[#07101F]/80' : 'text-white/60'
                              }`}
                            >
                              {preset.tier}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <PrecisionSlider
                    id="bov-sde-multiplier-slider"
                    ariaLabel="Simulate Exit Valuation SDE Multiplier"
                    label={
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                        <SlidersHorizontal
                          className="w-3.5 h-3.5 text-[#C8A661]"
                          aria-hidden="true"
                        />
                        <span>SDE Multiplier Exit Simulator</span>
                      </span>
                    }
                    value={sliderValue}
                    min={BOV_MULTIPLIER_SLIDER_BOUNDS.min}
                    max={BOV_MULTIPLIER_SLIDER_BOUNDS.max}
                    step={BOV_MULTIPLIER_SLIDER_BOUNDS.step}
                    onChange={(nextVal) => setSimulatedMultipleOverride(nextVal)}
                    formatValue={(v) => `${v.toFixed(2)}x SDE`}
                    formatTooltip={(v) =>
                      `${v.toFixed(2)}x · ${fmtUSD(
                        simulateBovAtMultiple(bovInput, v, bov).simulatedExitPrice
                      )}`
                    }
                    accentTone={
                      simulatedBov.pricingPosition === 'below_band'
                        ? 'amber'
                        : simulatedBov.pricingPosition === 'above_band'
                          ? 'emerald'
                          : 'gold'
                    }
                    darkSurface={true}
                    markers={multiplierMarkers}
                    statusHint={
                      <span className="text-[11px] text-white/65 font-mono tabular-nums">
                        {simulatedBov.pricingPosition === 'below_band'
                          ? 'Below comp band'
                          : simulatedBov.pricingPosition === 'above_band'
                            ? 'Above comp band'
                            : 'Inside comp band'}
                      </span>
                    }
                    helperLeft="2.50x Floor"
                    helperCenter={`SDE Base: ${fmtUSD(bovSde)}/yr`}
                    helperRight="4.50x Ceiling"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-white">
                <div className="p-4">
                  <div className="text-xs text-slate-500">Lease Bankability</div>
                  <div
                    className={`mt-1 text-sm font-semibold ${
                      bov.leaseHealth === 'bankable'
                        ? 'text-emerald-700'
                        : bov.leaseHealth === 'extension_needed'
                          ? 'text-amber-700'
                          : 'text-red-700'
                    }`}
                  >
                    {bov.leaseHealth === 'bankable' && 'SBA Bankable (10+ yrs)'}
                    {bov.leaseHealth === 'extension_needed' && 'Extension Recommended'}
                    {bov.leaseHealth === 'deal_killer' && 'Deal Killer (<5 yrs)'}
                  </div>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                    {archetype === 'real_estate_included'
                      ? `CRE Included (${fmtUSD(bovRealEstate)})`
                      : `${bovLeaseYrs} yr${bovLeaseYrs === 1 ? '' : 's'} remaining`}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs text-slate-500">Rent-to-Revenue</div>
                  <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                    {bov.rentToRevenuePercent}%
                  </div>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                    Implied Gross:{' '}
                    <AnimatedCounter
                      value={simulatedBov.impliedGrossMultiple}
                      formatter={(n) => formatFinancialMultiple(n, 2)}
                      durationMs={180}
                    />
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-xs text-slate-500">
                    {isCustomMultipleActive
                      ? `Simulated Business Value (${activeMultiple.toFixed(2)}x)`
                      : 'Adjusted Business Value'}
                  </div>
                  <div
                    data-testid="bov-simulated-business-value"
                    className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0A1628]"
                  >
                    <AnimatedCounter
                      value={simulatedBov.simulatedBusinessValue}
                      formatter={fmtUSD}
                      durationMs={180}
                    />
                  </div>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                    SDE Yield:{' '}
                    <AnimatedCounter
                      value={simulatedBov.impliedSdeYieldPercent}
                      formatter={(n) => formatFinancialPercent(n, { decimals: 1 })}
                      durationMs={180}
                    />
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg bg-white p-5 space-y-2">
                <h3 className="text-xs font-semibold text-[#0A1628]">Pricing & Lease Commentary</h3>
                <ul className="space-y-1.5 text-sm text-slate-700 list-disc list-inside">
                  {bov.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            </section>
          </div>

          {/* 6-18 Month Exit Strategy Pre-Sale Prep Simulator */}
          <section className="border border-slate-200 rounded-lg bg-white p-6 space-y-5">
            <div className="border-b border-slate-200 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0A1628]">
                  Exit Strategy & Pre-Sale Prep Simulator (6–18 Months Out)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Show sellers how vend pricing lifts, utility ratio trimming, WDF expansion, and lease extensions compound exit equity before going to market.
                </p>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <div className="text-xs text-slate-500">Projected Pre-Sale Equity Gain</div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                  <AnimatedCounter
                    value={exitPrep.equityGain}
                    formatter={(n) =>
                      formatFinancialCurrency(n, { notation: 'full', signed: true })
                    }
                    durationMs={200}
                  />{' '}
                  (
                  <AnimatedCounter
                    value={exitPrep.equityGainPercent}
                    formatter={(n) => formatFinancialPercent(n, { signed: true, decimals: 1 })}
                    durationMs={200}
                  />
                  )
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <NumericInput label="Vend Price Lift (%)" value={vendLiftPct} onChange={setVendLiftPct} step={1} />
              <NumericInput label="Utility Trim (% of Gross)" value={utilTrimPct} onChange={setUtilTrimPct} step={0.5} />
              <NumericInput label="Added WDF Net / Mo ($)" value={addedWdfNet} onChange={setAddedWdfNet} step={250} />
              <NumericInput label="Lease Ext. Multiple Lift (x)" value={leaseExtMultLift} onChange={setLeaseExtMultLift} step={0.25} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50/50">
              <div className="p-4">
                <div className="text-xs text-slate-500">
                  Current Exit Value ({activeMultiple.toFixed(2)}x)
                </div>
                <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                  <AnimatedCounter value={exitPrep.currentValue} formatter={fmtUSD} durationMs={180} />
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">
                  Prepped SDE ({exitPrep.projectedMultiple.toFixed(2)}x)
                </div>
                <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                  <AnimatedCounter
                    value={exitPrep.projectedAnnualSde}
                    formatter={fmtUSD}
                    durationMs={180}
                  />
                </div>
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500">Post-Prep Target Exit Price</div>
                <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#C8A661]">
                  <AnimatedCounter
                    value={exitPrep.projectedExitValue}
                    formatter={fmtUSD}
                    durationMs={180}
                  />
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* SUBTAB 3: MECHANICAL & STORE INSPECTION PUNCH-LIST */}
      {subTab === 'inspection' && (
        <div className="space-y-5">
          <div className="border border-slate-200 rounded-lg bg-[#0A1628] text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-white/70">Estimated Deferred CapEx Punch-List</div>
              <div className="mt-1 text-3xl font-bold font-mono tabular-nums text-[#C8A661]">
                {fmtUSD(inspectionSummary.totalCapex)}
              </div>
              <div className="mt-1 text-xs text-white/75">
                {inspectionSummary.flaggedCount} issues flagged
                {inspectionSummary.needsRetool
                  ? ' · Route retool quote through AAdvantage distributor channel'
                  : ' · Standard maintenance scope'}
              </div>
            </div>

            <button
              type="button"
              onClick={applyCapexToBov}
              className="min-h-[40px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#B8964F] text-[#0A1628] text-sm font-semibold whitespace-nowrap shrink-0"
            >
              Apply CapEx to BOV
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4 w-12">Flag</th>
                  <th className="py-3 px-4">System</th>
                  <th className="py-3 px-4">Inspection Finding</th>
                  <th className="py-3 px-4 text-right">Est. CapEx ($)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {INSPECTION_ITEMS.map((item) => {
                  const checked = Boolean(flaggedItems[item.id]);
                  return (
                    <tr key={item.id} className={checked ? 'bg-amber-50/40' : 'hover:bg-slate-50/60'}>
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          aria-label={item.label}
                          checked={checked}
                          onChange={(e) =>
                            setFlaggedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))
                          }
                          className="w-4 h-4 accent-[#0A1628]"
                        />
                      </td>
                      <td className="py-3 px-4 font-medium text-[#0A1628] whitespace-nowrap">
                        {item.system}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {item.label}
                        {item.retoolFlag && (
                          <span className="ml-2 text-xs text-[#C8A661] font-medium">
                            · AAdvantage Retool Candidate
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <input
                          type="number"
                          aria-label={`CapEx estimate for ${item.label}`}
                          min="0"
                          step="500"
                          value={customCosts[item.id] ?? item.defaultCapex}
                          onChange={(e) =>
                            setCustomCosts((prev) => ({
                              ...prev,
                              [item.id]: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-28 px-2.5 py-1.5 text-right font-mono tabular-nums text-sm border border-slate-200 rounded-md"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function NumericInput({
  label,
  value,
  onChange,
  step = 1,
  min = 0,
}: {
  label: string;
  value: number;
  onChange: (val: number) => void;
  step?: number;
  min?: number;
}) {
  const id = `uw-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-slate-700 mb-1.5">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={min}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
      />
    </div>
  );
}
