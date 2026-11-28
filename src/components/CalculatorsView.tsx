import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Droplets,
  FileDown,
  RotateCcw,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import {
  calculateDSCR,
  calculateLoan,
  calculateROI,
  calculateTPD,
  calculateUtilities,
  calculateValuation,
  DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
  evaluateDealSimulatorPro,
  monteCarloRevenue,
  type CalculatorResult,
  type DealSimulatorProInput,
  type ScenarioMetrics,
} from '../engines/calculators';
import {
  DscrGaugeDial,
  ExpenseWaterfallBar,
  FiveYearEquityAreaChart,
} from './DealVisualCharts';
import UnderwritingSheetPdfModal from './UnderwritingSheetPdfModal';

type CalcTab =
  | 'deal_pro'
  | 'valuation'
  | 'roi'
  | 'tpd'
  | 'loan_dscr'
  | 'montecarlo'
  | 'utilities';

const CALC_TABS: { id: CalcTab; label: string }[] = [
  { id: 'deal_pro', label: 'Deal Simulator Pro' },
  { id: 'valuation', label: 'Valuation' },
  { id: 'roi', label: 'ROI & Payback' },
  { id: 'tpd', label: 'Turns / Day' },
  { id: 'loan_dscr', label: 'Loan & DSCR' },
  { id: 'montecarlo', label: 'Monte Carlo' },
  { id: 'utilities', label: 'Utilities' },
];

function fmtUSD(val: number, decimals = 0): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

function readInitialDealProInput(): DealSimulatorProInput {
  const base = { ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT };
  if (typeof window === 'undefined') return base;
  const params = new URLSearchParams(window.location.search);
  const price = Number(params.get('price'));
  const annualGross = Number(params.get('gross'));
  const rent = Number(params.get('rent'));
  const down = Number(params.get('down'));
  const rate = Number(params.get('rate'));
  const label = params.get('label');

  if (Number.isFinite(price) && price >= 25_000) base.askingPrice = Math.round(price);
  if (Number.isFinite(annualGross) && annualGross >= 24_000) {
    base.monthlyGrossRevenue = Math.round(annualGross / 12);
  }
  if (Number.isFinite(rent) && rent >= 500) base.monthlyRent = Math.round(rent);
  if (Number.isFinite(down) && down >= 5 && down <= 100) base.downPaymentPercent = down;
  if (Number.isFinite(rate) && rate >= 3 && rate <= 18) base.sbaRatePercent = rate;
  if (label && label.trim()) base.propertyLabel = label.trim().slice(0, 120);
  return base;
}

export default function CalculatorsView() {
  const [tab, setTab] = useState<CalcTab>('deal_pro');
  const [proInput, setProInput] = useState<DealSimulatorProInput>(readInitialDealProInput);
  const [pdfOpen, setPdfOpen] = useState(false);

  const proOutput = useMemo(() => evaluateDealSimulatorPro(proInput), [proInput]);

  function updatePro<K extends keyof DealSimulatorProInput>(
    key: K,
    value: DealSimulatorProInput[K]
  ) {
    setProInput((prev) => ({ ...prev, [key]: value }));
  }

  // Legacy Utility Calculators State
  const [valRev, setValRev] = useState(280000);
  const [valExp, setValExp] = useState(175000);
  const [valEquip, setValEquip] = useState(220000);
  const [valMethod, setValMethod] = useState<'income' | 'asset' | 'hybrid'>('income');
  const [valMult, setValMult] = useState(4.0);

  const [roiPrice, setRoiPrice] = useState(375000);
  const [roiRev, setRoiRev] = useState(280000);
  const [roiExp, setRoiExp] = useState(175000);
  const [roiFinCost, setRoiFinCost] = useState(24000);
  const [roiYears, setRoiYears] = useState(5);

  const [tpdCap, setTpdCap] = useState(30);
  const [tpdMachines, setTpdMachines] = useState(28);
  const [tpdHours, setTpdHours] = useState(16);
  const [tpdCycle, setTpdCycle] = useState(32);
  const [tpdUtil, setTpdUtil] = useState(0.55);

  const [loanAmount, setLoanAmount] = useState(350000);
  const [loanDown, setLoanDown] = useState(70000);
  const [loanRatePct, setLoanRatePct] = useState(8.5);
  const [loanYears, setLoanYears] = useState(10);
  const [annualNoi, setAnnualNoi] = useState(95000);

  const [mcDailyRev, setMcDailyRev] = useState(850);
  const [mcVolatility, setMcVolatility] = useState(0.18);
  const [mcYears, setMcYears] = useState(5);

  const [waterGal, setWaterGal] = useState(95000);
  const [waterRate, setWaterRate] = useState(0.012);
  const [gasTherms, setGasTherms] = useState(1100);
  const [gasRate, setGasRate] = useState(1.25);
  const [elecKwh, setElecKwh] = useState(4200);
  const [elecRate, setElecRate] = useState(0.16);

  const output = useMemo<{
    primaryLabel: string;
    primaryDisplay: string;
    result: CalculatorResult | null;
    secondary?: { label: string; value: string; result: CalculatorResult } | null;
    error: string | null;
  }>(() => {
    if (tab === 'deal_pro') {
      return { primaryLabel: '', primaryDisplay: '', result: null, error: null };
    }
    try {
      if (tab === 'valuation') {
        const res = calculateValuation({
          annualRevenue: valRev,
          annualExpenses: valExp,
          equipmentValue: valEquip,
          method: valMethod,
          multiplier: valMult,
        });
        return {
          primaryLabel: 'Estimated Store Valuation',
          primaryDisplay: fmtUSD(res.value, 2),
          result: res,
          error: null,
        };
      }
      if (tab === 'roi') {
        const res = calculateROI({
          purchasePrice: Math.max(1, roiPrice),
          annualRevenue: roiRev,
          annualExpenses: roiExp,
          financingCost: roiFinCost,
          years: Math.max(1, roiYears),
        });
        return {
          primaryLabel: `${roiYears}-Year Cumulative ROI`,
          primaryDisplay: `${res.value.toFixed(1)}%`,
          result: res,
          error: null,
        };
      }
      if (tab === 'tpd') {
        const res = calculateTPD({
          machineCapacity: Math.max(1, tpdCap),
          numberOfMachines: Math.max(1, tpdMachines),
          hoursOpen: Math.min(24, Math.max(1, tpdHours)),
          cycleTime: Math.max(1, tpdCycle),
          utilizationRate: Math.min(1, Math.max(0, tpdUtil)),
        });
        return {
          primaryLabel: 'Turns Per Machine Per Day',
          primaryDisplay: `${res.value.toFixed(2)} TPD`,
          result: res,
          error: null,
        };
      }
      if (tab === 'loan_dscr') {
        const loanRes = calculateLoan({
          loanAmount: Math.max(1, loanAmount),
          downPayment: Math.max(0, Math.min(loanDown, loanAmount - 1)),
          interestRate: Math.max(0, Math.min(0.5, loanRatePct / 100)),
          loanTermYears: Math.max(1, Math.min(40, loanYears)),
        });
        const annualDebt = Math.max(1, loanRes.value * 12);
        const dscrRes = calculateDSCR({
          netOperatingIncome: Math.max(0, annualNoi),
          annualDebtService: annualDebt,
        });
        return {
          primaryLabel: 'Monthly Debt Service',
          primaryDisplay: fmtUSD(loanRes.value, 2),
          result: loanRes,
          secondary: {
            label: 'Debt Service Coverage Ratio (DSCR)',
            value: `${dscrRes.value.toFixed(2)}x`,
            result: dscrRes,
          },
          error: null,
        };
      }
      if (tab === 'montecarlo') {
        const res = monteCarloRevenue({
          avgDailyRevenue: Math.max(1, mcDailyRev),
          volatility: Math.min(1, Math.max(0, mcVolatility)),
          simulations: 500,
          years: Math.max(1, Math.min(30, mcYears)),
        });
        return {
          primaryLabel: `Expected ${mcYears}-Year Revenue`,
          primaryDisplay: fmtUSD(res.value, 2),
          result: res,
          error: null,
        };
      }
      const res = calculateUtilities({
        waterCostPerGallon: Math.max(0, waterRate),
        gasCostPerTherm: Math.max(0, gasRate),
        electricCostPerKwh: Math.max(0, elecRate),
        monthlyWaterGallons: Math.max(0, waterGal),
        monthlyGasTherms: Math.max(0, gasTherms),
        monthlyElectricKwh: Math.max(0, elecKwh),
      });
      return {
        primaryLabel: 'Total Monthly Utilities',
        primaryDisplay: fmtUSD(res.value, 2),
        result: res,
        error: null,
      };
    } catch (err) {
      return {
        primaryLabel: 'Validation Error',
        primaryDisplay: '—',
        result: null,
        error: err instanceof Error ? err.message : 'Invalid calculator inputs',
      };
    }
  }, [
    tab,
    valRev,
    valExp,
    valEquip,
    valMethod,
    valMult,
    roiPrice,
    roiRev,
    roiExp,
    roiFinCost,
    roiYears,
    tpdCap,
    tpdMachines,
    tpdHours,
    tpdCycle,
    tpdUtil,
    loanAmount,
    loanDown,
    loanRatePct,
    loanYears,
    annualNoi,
    mcDailyRev,
    mcVolatility,
    mcYears,
    waterGal,
    waterRate,
    gasTherms,
    gasRate,
    elecKwh,
    elecRate,
  ]);

  const scenariosList: ScenarioMetrics[] = [
    proOutput.scenarios.asIs,
    proOutput.scenarios.valueAdd,
    proOutput.scenarios.sellerFinanced,
  ];

  const waterTone =
    proOutput.waterReality.verdict === 'verified_conservative'
      ? {
          card: 'border-emerald-200 bg-emerald-50/60',
          badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          iconColor: 'text-emerald-600',
        }
      : proOutput.waterReality.verdict === 'matches_water_usage'
        ? {
            card: 'border-teal-200 bg-[#F4F7FA]',
            badge: 'bg-teal-50 text-[#1B365D] border-teal-200',
            iconColor: 'text-[#2BB3A3]',
          }
        : {
            card: 'border-red-200 bg-red-50/70',
            badge: 'bg-red-100 text-red-800 border-red-200',
            iconColor: 'text-red-600',
          };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[#2BB3A3]">
            WashBizHub Institutional Underwriting
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1B365D]">
            Deal Simulator Pro &amp; Financial Calculators
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Model real SBA 7(a) + seller standby capital stacks, vend/TPD equity levers, water-bill verification, and 3-scenario 5-year wealth projections.
          </p>
        </div>

        {tab === 'deal_pro' && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setProInput({ ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT })}
              className="min-h-[38px] px-3 py-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => setPdfOpen(true)}
              className="min-h-[38px] px-4 py-2 rounded-md bg-[#1B365D] hover:bg-[#132948] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
              <span>Underwriting Sheet PDF</span>
            </button>
          </div>
        )}
      </div>

      {/* Calculator Segmented Tabs */}
      <div className="overflow-x-auto pb-1">
        <div
          className="inline-flex items-center gap-1 p-1 bg-[#F4F7FA] border border-slate-200 rounded-md"
          role="tablist"
          aria-label="Financial calculators"
        >
          {CALC_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB3A3] ${
                tab === item.id
                  ? 'bg-[#1B365D] text-white'
                  : 'text-slate-600 hover:text-[#1B365D]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: DEAL SIMULATOR PRO                                            */}
      {/* ==================================================================== */}
      {tab === 'deal_pro' && (
        <div className="space-y-6">
          {/* Compact Sticky KPI Summary Bar (<= 52px mobile & desktop) */}
          <div
            aria-label="Live underwriting KPI strip"
            className="sticky top-14 z-20 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg px-3.5 py-2 shadow-xs flex items-center justify-between gap-3 overflow-x-auto"
          >
            <div className="flex items-center gap-4 sm:gap-6 shrink-0">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[11px] font-medium text-slate-500">DSCR</span>
                <span
                  className={`font-mono text-sm font-extrabold tabular-nums ${
                    proOutput.activeDscrTier === 'bankable'
                      ? 'text-emerald-700'
                      : proOutput.activeDscrTier === 'borderline'
                        ? 'text-amber-700'
                        : 'text-red-700'
                  }`}
                >
                  {proOutput.activeDscr.toFixed(2)}x
                </span>
              </div>
              <div className="h-4 w-px bg-slate-200 shrink-0" aria-hidden="true" />
              <div className="flex items-baseline gap-1.5">
                <span className="text-[11px] font-medium text-slate-500">Yr-1 CF</span>
                <span
                  className={`font-mono text-sm font-bold tabular-nums ${
                    proOutput.activeYear1NetCashFlow >= 0 ? 'text-[#1B365D]' : 'text-red-700'
                  }`}
                >
                  {fmtUSD(proOutput.activeYear1NetCashFlow)}
                </span>
              </div>
              <div className="h-4 w-px bg-slate-200 shrink-0 hidden sm:block" aria-hidden="true" />
              <div className="hidden sm:flex items-baseline gap-1.5">
                <span className="text-[11px] font-medium text-slate-500">CoC</span>
                <span className="font-mono text-sm font-bold tabular-nums text-[#2BB3A3]">
                  {proOutput.activeCashOnCashPercent.toFixed(1)}%
                </span>
              </div>
              <div className="h-4 w-px bg-slate-200 shrink-0 hidden md:block" aria-hidden="true" />
              <div className="hidden md:flex items-baseline gap-1.5">
                <span className="text-[11px] font-medium text-slate-500">5-Yr Value-Add Equity</span>
                <span className="font-mono text-sm font-bold tabular-nums text-[#1B365D]">
                  {fmtUSD(proOutput.scenarios.valueAdd.fiveYearTotalEquity)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPdfOpen(true)}
              className="px-2.5 py-1 rounded bg-[#2BB3A3] hover:bg-[#239a8c] text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3 h-3" aria-hidden="true" />
              <span>Export PDF</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT 5 COLS: Inputs (Baseline, Capital Stack, Vend/TPD Lever, Water Check) */}
            <div className="lg:col-span-5 space-y-5 min-w-0">
              {/* 1. Store Baseline & Operating Profile */}
              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-[#1B365D]">
                      1. Deal Baseline &amp; Operating P&amp;L
                    </h2>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    SDE {fmtUSD(proOutput.annualSde)}/yr
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="pro-deal-label"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Deal / Property Label (appears on PDF sheet)
                  </label>
                  <input
                    id="pro-deal-label"
                    type="text"
                    value={proInput.propertyLabel ?? ''}
                    onChange={(e) => updatePro('propertyLabel', e.target.value)}
                    placeholder="e.g. Oakridge Plaza 28-Washer Store"
                    maxLength={120}
                    className="w-full min-h-[36px] px-3 py-1.5 text-xs text-[#1B365D] border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <ProNumberField
                    id="pro-asking"
                    label="Asking Price ($)"
                    value={proInput.askingPrice}
                    onChange={(v) => updatePro('askingPrice', v)}
                    step={5000}
                    min={25000}
                  />
                  <ProNumberField
                    id="pro-gross-mo"
                    label="Claimed Gross ($/mo)"
                    value={proInput.monthlyGrossRevenue}
                    onChange={(v) => updatePro('monthlyGrossRevenue', v)}
                    step={500}
                  />
                  <ProNumberField
                    id="pro-rent-mo"
                    label="Base + NNN Rent ($/mo)"
                    value={proInput.monthlyRent}
                    onChange={(v) => updatePro('monthlyRent', v)}
                    step={100}
                  />
                  <ProNumberField
                    id="pro-wdf-mo"
                    label="WDF / Commercial ($/mo)"
                    value={proInput.wdfMonthlyRevenue}
                    onChange={(v) => updatePro('wdfMonthlyRevenue', v)}
                    step={250}
                  />
                  <ProNumberField
                    id="pro-water-mo"
                    label="Water + Sewer ($/mo)"
                    value={proInput.monthlyWaterSewerBill}
                    onChange={(v) => updatePro('monthlyWaterSewerBill', v)}
                    step={50}
                  />
                  <ProNumberField
                    id="pro-gas-mo"
                    label="Gas + Electric ($/mo)"
                    value={proInput.monthlyGasElectricBill}
                    onChange={(v) => updatePro('monthlyGasElectricBill', v)}
                    step={50}
                  />
                  <ProNumberField
                    id="pro-payroll-mo"
                    label="Attendant Payroll ($/mo)"
                    value={proInput.monthlyPayroll}
                    onChange={(v) => updatePro('monthlyPayroll', v)}
                    step={100}
                  />
                  <ProNumberField
                    id="pro-maint-pct"
                    label="Maint. & Supplies (%)"
                    value={proInput.maintenancePercentOfGross}
                    onChange={(v) => updatePro('maintenancePercentOfGross', v)}
                    step={0.5}
                    min={0}
                    max={25}
                  />
                </div>
              </section>

              {/* 2. Real Capital Stack */}
              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-[#1B365D]">2. Real Capital Stack</h2>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    Cash to Close {fmtUSD(proOutput.capitalStack.totalCashToClose)}
                  </span>
                </div>

                {/* Capital Stack Proportion Strip */}
                <div className="space-y-1.5">
                  <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 border border-slate-200">
                    <div
                      style={{ width: `${proOutput.capitalStack.buyerDownPercent}%` }}
                      className="bg-[#2BB3A3] h-full"
                      title={`Buyer Down: ${proOutput.capitalStack.buyerDownPercent}%`}
                    />
                    <div
                      style={{ width: `${proOutput.capitalStack.sellerNotePercent}%` }}
                      className="bg-[#C8A661] h-full"
                      title={`Seller Note: ${proOutput.capitalStack.sellerNotePercent}%`}
                    />
                    <div
                      style={{ width: `${proOutput.capitalStack.sbaLoanPercent}%` }}
                      className="bg-[#1B365D] h-full"
                      title={`SBA 7(a): ${proOutput.capitalStack.sbaLoanPercent}%`}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600">
                    <span>Down {proOutput.capitalStack.buyerDownPercent}% ({fmtUSD(proOutput.capitalStack.buyerDownPayment)})</span>
                    <span>Seller {proOutput.capitalStack.sellerNotePercent}% ({fmtUSD(proOutput.capitalStack.sellerNotePrincipal)})</span>
                    <span className="font-semibold text-[#1B365D]">
                      SBA {proOutput.capitalStack.sbaLoanPercent}% ({fmtUSD(proOutput.capitalStack.sbaLoanPrincipal)})
                    </span>
                  </div>
                </div>

                {/* Buyer Down Payment Slider */}
                <div>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
                    <label htmlFor="pro-down-pct">Buyer Down Payment</label>
                    <span className="font-mono font-bold tabular-nums text-[#1B365D]">
                      {proInput.downPaymentPercent}% ({fmtUSD(proOutput.capitalStack.buyerDownPayment)})
                    </span>
                  </div>
                  <input
                    id="pro-down-pct"
                    type="range"
                    min={10}
                    max={50}
                    step={5}
                    value={proInput.downPaymentPercent}
                    onChange={(e) => updatePro('downPaymentPercent', Number(e.target.value))}
                    className="w-full accent-[#1B365D]"
                  />
                </div>

                {/* Seller Standby Note */}
                <div className="p-3.5 rounded-md bg-[#F4F7FA] border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#1B365D]">Seller Standby Note</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {fmtUSD(proOutput.capitalStack.sellerNotePrincipal)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <ProNumberField
                      id="pro-seller-pct"
                      label="% Price"
                      value={proInput.sellerNotePercent}
                      onChange={(v) => updatePro('sellerNotePercent', Math.min(85, Math.max(0, v)))}
                      step={5}
                      min={0}
                      max={85}
                    />
                    <ProNumberField
                      id="pro-seller-rate"
                      label="Rate %"
                      value={proInput.sellerNoteRatePercent}
                      onChange={(v) => updatePro('sellerNoteRatePercent', v)}
                      step={0.5}
                      min={0}
                      max={14}
                    />
                    <ProNumberField
                      id="pro-seller-term"
                      label="Term (yr)"
                      value={proInput.sellerNoteTermYears}
                      onChange={(v) => updatePro('sellerNoteTermYears', Math.max(1, v))}
                      step={1}
                      min={1}
                      max={15}
                    />
                    <div>
                      <label
                        htmlFor="pro-standby"
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
                        Standby
                      </label>
                      <select
                        id="pro-standby"
                        value={proInput.sellerStandbyMonths}
                        onChange={(e) => updatePro('sellerStandbyMonths', Number(e.target.value))}
                        className="w-full min-h-[34px] px-2 py-1 text-xs font-mono border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                      >
                        <option value={0}>0 mo</option>
                        <option value={12}>12 mo</option>
                        <option value={24}>24 mo</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Auto-Calculated SBA 7(a) Senior Loan */}
                <div className="p-3.5 rounded-md bg-white border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#1B365D]">
                      SBA 7(a) Loan (Auto-Remainder)
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#1B365D]">
                      {fmtUSD(proOutput.capitalStack.sbaLoanPrincipal)} · {fmtUSD(proOutput.capitalStack.sbaMonthlyPayment)}/mo
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <ProNumberField
                      id="pro-sba-rate"
                      label="SBA Rate (%)"
                      value={proInput.sbaRatePercent}
                      onChange={(v) => updatePro('sbaRatePercent', v)}
                      step={0.25}
                      min={4}
                      max={16}
                    />
                    <ProNumberField
                      id="pro-sba-term"
                      label="SBA Term (Years)"
                      value={proInput.sbaTermYears}
                      onChange={(v) => updatePro('sbaTermYears', Math.max(1, v))}
                      step={1}
                      min={5}
                      max={25}
                    />
                  </div>
                </div>

                {/* Optional Equipment Retool Note */}
                <div className="p-3.5 rounded-md bg-[#F4F7FA] border border-slate-200 space-y-3">
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-[#1B365D]">
                      <input
                        type="checkbox"
                        checked={proInput.retoolEnabled}
                        onChange={(e) => updatePro('retoolEnabled', e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 accent-[#1B365D]"
                      />
                      <span>Include Equipment Retool Note</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-600">
                      {proInput.retoolEnabled
                        ? `${fmtUSD(proOutput.capitalStack.retoolMonthlyPayment)}/mo`
                        : 'Disabled'}
                    </span>
                  </label>
                  {proInput.retoolEnabled && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <ProNumberField
                        id="pro-retool-amt"
                        label="CapEx ($)"
                        value={proInput.retoolAmount}
                        onChange={(v) => updatePro('retoolAmount', v)}
                        step={5000}
                        min={0}
                      />
                      <ProNumberField
                        id="pro-retool-down"
                        label="Down %"
                        value={proInput.retoolDownPercent}
                        onChange={(v) => updatePro('retoolDownPercent', Math.min(100, Math.max(0, v)))}
                        step={5}
                        min={0}
                        max={100}
                      />
                      <ProNumberField
                        id="pro-retool-rate"
                        label="Rate %"
                        value={proInput.retoolRatePercent}
                        onChange={(v) => updatePro('retoolRatePercent', v)}
                        step={0.25}
                        min={0}
                        max={18}
                      />
                      <ProNumberField
                        id="pro-retool-term"
                        label="Term (yr)"
                        value={proInput.retoolTermYears}
                        onChange={(v) => updatePro('retoolTermYears', Math.max(1, v))}
                        step={1}
                        min={3}
                        max={10}
                      />
                    </div>
                  )}
                </div>
              </section>

              {/* 3. Vend-Price & TPD Equity Lever Sliders */}
              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-[#1B365D]">
                      3. Vend-Price &amp; TPD Equity Lever
                    </h2>
                  </div>
                  <span className="text-[11px] font-mono font-bold tabular-nums text-emerald-700">
                    +{fmtUSD(proOutput.vendTpdLever.totalAnnualSdeLift)}/yr SDE
                  </span>
                </div>

                <SliderRow
                  id="pro-washers"
                  label="Washer Count"
                  value={proInput.washerCount}
                  min={10}
                  max={80}
                  step={1}
                  display={`${proInput.washerCount} washers`}
                  onChange={(v) => updatePro('washerCount', v)}
                />

                <SliderRow
                  id="pro-base-vend"
                  label="Current Avg Wash Vend Price"
                  value={proInput.baseAvgVendPrice}
                  min={2.5}
                  max={9.0}
                  step={0.25}
                  display={`$${proInput.baseAvgVendPrice.toFixed(2)}`}
                  onChange={(v) => updatePro('baseAvgVendPrice', v)}
                />

                <SliderRow
                  id="pro-vend-lift"
                  label="Target Vend Lift (+$/wash)"
                  value={proInput.vendLiftDollars}
                  min={0}
                  max={2.5}
                  step={0.25}
                  display={`+$${proInput.vendLiftDollars.toFixed(2)} → $${proOutput.vendTpdLever.newAvgVendPrice.toFixed(2)}`}
                  onChange={(v) => updatePro('vendLiftDollars', v)}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <SliderRow
                    id="pro-base-tpd"
                    label="Base Turns / Day"
                    value={proInput.baseTpd}
                    min={1.5}
                    max={7.5}
                    step={0.25}
                    display={`${proInput.baseTpd.toFixed(2)} TPD`}
                    onChange={(v) => updatePro('baseTpd', v)}
                  />
                  <SliderRow
                    id="pro-target-tpd"
                    label="Post-Retool Target TPD"
                    value={proInput.targetTpd}
                    min={1.5}
                    max={9.0}
                    step={0.25}
                    display={`${proInput.targetTpd.toFixed(2)} TPD`}
                    onChange={(v) => updatePro('targetTpd', v)}
                  />
                </div>
              </section>

              {/* 4. Water-Bill Reality Check Inputs */}
              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <div className="flex items-center gap-2">
                    <Droplets className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-[#1B365D]">
                      4. Water-Bill Reality Check Calibration
                    </h2>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <ProNumberField
                    id="pro-water-cal-bill"
                    label="Water+Sewer/mo"
                    value={proInput.monthlyWaterSewerBill}
                    onChange={(v) => updatePro('monthlyWaterSewerBill', v)}
                    step={50}
                  />
                  <ProNumberField
                    id="pro-water-kgal"
                    label="$/1,000 Gal"
                    value={proInput.waterSewerCostPerKGal}
                    onChange={(v) => updatePro('waterSewerCostPerKGal', Math.max(2, v))}
                    step={0.5}
                    min={2}
                    max={50}
                  />
                  <ProNumberField
                    id="pro-gal-cycle"
                    label="Gal / Wash"
                    value={proInput.gallonsPerWashCycle}
                    onChange={(v) => updatePro('gallonsPerWashCycle', Math.max(12, v))}
                    step={1}
                    min={12}
                    max={45}
                  />
                </div>
              </section>
            </div>

            {/* RIGHT 7 COLS: Live DSCR Gauge, Water Check, Vend Lift, 5-Yr Chart, Waterfall, 3 Scenarios */}
            <div className="lg:col-span-7 space-y-5 min-w-0">
              {/* Row 1: DSCR Gauge Dial + Water-Bill Reality Check Verdict */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                <div className="md:col-span-5 bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
                  <div className="text-xs font-bold text-[#1B365D] flex items-center justify-between">
                    <span>Live Lender DSCR Gauge</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      Yr-1 Debt {fmtUSD(proOutput.capitalStack.totalYear1AnnualDebtService)}
                    </span>
                  </div>
                  <DscrGaugeDial
                    dscr={proOutput.activeDscr}
                    subtitle={`Yr-1 Net CF: ${fmtUSD(proOutput.activeYear1NetCashFlow)} · CoC ${proOutput.activeCashOnCashPercent.toFixed(1)}%`}
                  />
                </div>

                <div
                  className={`md:col-span-7 border rounded-lg p-5 flex flex-col justify-between space-y-3 ${waterTone.card}`}
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
                        {proOutput.waterReality.verdict === 'inflated_verify' ? (
                          <AlertTriangle className={`w-4 h-4 ${waterTone.iconColor}`} aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className={`w-4 h-4 ${waterTone.iconColor}`} aria-hidden="true" />
                        )}
                        <span>Water-Bill Reality Check</span>
                      </div>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded border ${waterTone.badge}`}
                      >
                        {proOutput.waterReality.verdictLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div className="bg-white border border-slate-200/80 rounded-md p-3">
                        <div className="text-[11px] text-slate-500">Implied Monthly Gross</div>
                        <div className="mt-0.5 text-lg font-extrabold font-mono tabular-nums text-[#1B365D]">
                          {fmtUSD(proOutput.waterReality.impliedMonthlyGrossRevenue)}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                          {proOutput.waterReality.impliedMonthlyWashCycles.toLocaleString()} washes/mo
                        </div>
                      </div>
                      <div className="bg-white border border-slate-200/80 rounded-md p-3">
                        <div className="text-[11px] text-slate-500">Seller Claimed vs. Water</div>
                        <div className="mt-0.5 text-lg font-extrabold font-mono tabular-nums text-[#1B365D]">
                          {proOutput.waterReality.variancePercent >= 0 ? '+' : ''}
                          {proOutput.waterReality.variancePercent}%
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                          Claimed {fmtUSD(proOutput.waterReality.sellerClaimedMonthlyGross)}/mo
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">
                    {proOutput.waterReality.guidance}
                  </p>
                </div>
              </div>

              {/* Row 2: Dollar-for-Dollar Vend & TPD Equity Impact Banner */}
              <div className="bg-[#1B365D] text-white rounded-lg p-5 border border-[#1B365D] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#2BB3A3]">
                      Dollar-for-Dollar Equity Lever ({proInput.washerCount} Washers)
                    </div>
                    <div className="text-sm font-semibold text-white mt-0.5">
                      +${proInput.vendLiftDollars.toFixed(2)}/wash (${proInput.baseAvgVendPrice.toFixed(2)} → ${proOutput.vendTpdLever.newAvgVendPrice.toFixed(2)}) &amp;{' '}
                      {proInput.baseTpd.toFixed(2)} → {proInput.targetTpd.toFixed(2)} TPD
                    </div>
                  </div>
                  <div className="text-left sm:text-right font-mono tabular-nums shrink-0">
                    <div className="text-xs text-slate-300">
                      Exit Value Lift ({proInput.exitMultipleLow.toFixed(1)}x–{proInput.exitMultipleHigh.toFixed(1)}x)
                    </div>
                    <div className="text-xl font-extrabold text-[#C8A661]">
                      +{fmtUSD(proOutput.vendTpdLever.exitValueLiftLow)} – +{fmtUSD(proOutput.vendTpdLever.exitValueLiftHigh)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/15 text-xs">
                  <div>
                    <div className="text-slate-300 text-[11px]">Vend-Price SDE Lift</div>
                    <div className="font-mono font-bold text-white tabular-nums mt-0.5">
                      +{fmtUSD(proOutput.vendTpdLever.vendPriceAnnualSdeLift)}/yr
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-300 text-[11px]">TPD Volume SDE Lift</div>
                    <div className="font-mono font-bold text-white tabular-nums mt-0.5">
                      +{fmtUSD(proOutput.vendTpdLever.tpdVolumeAnnualSdeLift)}/yr
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-300 text-[11px]">Total Annual SDE Lift</div>
                    <div className="font-mono font-bold text-[#2BB3A3] tabular-nums mt-0.5">
                      +{fmtUSD(proOutput.vendTpdLever.totalAnnualSdeLift)}/yr
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 3: 5-Year Cumulative Cash Flow & Equity Growth Area Chart */}
              <FiveYearEquityAreaChart data={proOutput.fiveYearCurve} />

              {/* Row 4: Monthly Revenue-to-SDE Waterfall / Expense Breakdown Bar */}
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <ExpenseWaterfallBar
                  monthlyGross={proOutput.monthlyGross}
                  monthlySde={proOutput.monthlySde}
                  segments={proOutput.monthlyWaterfall}
                />
              </div>

              {/* Row 5: Side-by-Side 3-Column Scenario Comparison */}
              <section
                aria-label="Side-by-side scenario comparison"
                className="bg-white border border-slate-200 rounded-lg overflow-hidden"
              >
                <div className="px-5 py-3.5 bg-[#F4F7FA] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#1B365D]">
                      Side-by-Side 3-Scenario Comparison
                    </h2>
                    <p className="text-xs text-slate-500">
                      Instant underwriting across As-Is, Value-Add / Retool, and Seller-Financed structures.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPdfOpen(true)}
                    className="text-xs font-bold text-[#1B365D] hover:text-[#2BB3A3] underline underline-offset-4 whitespace-nowrap"
                  >
                    Print Underwriting Sheet →
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                  {scenariosList.map((sc) => {
                    const isFeatured = sc.id === 'value_add';
                    const dscrColor =
                      sc.dscrTier === 'bankable'
                        ? 'text-emerald-700'
                        : sc.dscrTier === 'borderline'
                          ? 'text-amber-700'
                          : 'text-red-700';

                    return (
                      <div
                        key={sc.id}
                        className={`p-4 space-y-3 ${
                          isFeatured ? 'bg-[#F4F7FA]/75 border-t-2 border-t-[#2BB3A3] md:border-t-2' : 'bg-white'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <h3 className="text-sm font-bold text-[#1B365D]">{sc.name}</h3>
                            {isFeatured && (
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#2BB3A3]">
                                Highest Equity
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            {sc.subtitle}
                          </p>
                        </div>

                        <dl className="space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <dt className="text-slate-500">Cash to Close</dt>
                            <dd className="font-mono font-semibold tabular-nums text-[#1B365D]">
                              {fmtUSD(sc.cashToClose)}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between">
                            <dt className="text-slate-500">Yr-1 Net Cash Flow</dt>
                            <dd
                              className={`font-mono font-semibold tabular-nums ${
                                sc.year1NetCashFlow >= 0 ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {fmtUSD(sc.year1NetCashFlow)}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between">
                            <dt className="text-slate-500">Lender DSCR</dt>
                            <dd className={`font-mono font-extrabold tabular-nums ${dscrColor}`}>
                              {sc.dscr.toFixed(2)}x
                            </dd>
                          </div>
                          <div className="flex items-center justify-between">
                            <dt className="text-slate-500">Cash-on-Cash %</dt>
                            <dd className="font-mono font-semibold tabular-nums text-[#1B365D]">
                              {sc.cashOnCashPercent.toFixed(1)}%
                            </dd>
                          </div>
                          <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                            <dt className="font-semibold text-[#1B365D]">5-Yr Total Equity</dt>
                            <dd className="font-mono text-sm font-extrabold tabular-nums text-[#1B365D]">
                              {fmtUSD(sc.fiveYearTotalEquity)}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>

          <UnderwritingSheetPdfModal
            open={pdfOpen}
            onClose={() => setPdfOpen(false)}
            input={proInput}
            output={proOutput}
          />
        </div>
      )}

      {/* ==================================================================== */}
      {/* SECONDARY UTILITY CALCULATORS (VALUATION, ROI, TPD, LOAN, MC, UTIL)  */}
      {/* ==================================================================== */}
      {tab !== 'deal_pro' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-6 border border-slate-200 rounded-lg bg-white p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#1B365D]">Inputs</h2>

            {tab === 'valuation' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Annual Revenue ($)" value={valRev} onChange={setValRev} step={5000} />
                <NumberField label="Annual Expenses ($)" value={valExp} onChange={setValExp} step={5000} />
                <NumberField label="Equipment Value ($)" value={valEquip} onChange={setValEquip} step={5000} />
                <NumberField label="SDE / Income Multiple" value={valMult} onChange={setValMult} step={0.25} min={1} max={10} />
                <div className="sm:col-span-2">
                  <label htmlFor="val-method" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Methodology
                  </label>
                  <select
                    id="val-method"
                    value={valMethod}
                    onChange={(e) => setValMethod(e.target.value as 'income' | 'asset' | 'hybrid')}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                  >
                    <option value="income">Income Multiple (SDE x Multiple)</option>
                    <option value="hybrid">Hybrid (60% Income + 40% Asset)</option>
                    <option value="asset">Asset Replacement Basis</option>
                  </select>
                </div>
              </div>
            )}

            {tab === 'roi' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Purchase Price ($)" value={roiPrice} onChange={setRoiPrice} step={10000} min={1} />
                <NumberField label="Annual Revenue ($)" value={roiRev} onChange={setRoiRev} step={5000} />
                <NumberField label="Annual Expenses ($)" value={roiExp} onChange={setRoiExp} step={5000} />
                <NumberField label="Annual Financing Cost ($)" value={roiFinCost} onChange={setRoiFinCost} step={1000} />
                <NumberField label="Holding Period (Years)" value={roiYears} onChange={setRoiYears} step={1} min={1} max={30} />
              </div>
            )}

            {tab === 'tpd' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Washer Count" value={tpdMachines} onChange={setTpdMachines} step={1} min={1} />
                <NumberField label="Avg Capacity (lb)" value={tpdCap} onChange={setTpdCap} step={5} min={1} />
                <NumberField label="Operating Hours / Day" value={tpdHours} onChange={setTpdHours} step={1} min={1} max={24} />
                <NumberField label="Cycle Time (min)" value={tpdCycle} onChange={setTpdCycle} step={1} min={10} />
                <NumberField label="Utilization Rate (0-1)" value={tpdUtil} onChange={setTpdUtil} step={0.05} min={0.05} max={1} />
              </div>
            )}

            {tab === 'loan_dscr' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Total Purchase / Loan ($)" value={loanAmount} onChange={setLoanAmount} step={10000} min={1} />
                <NumberField label="Down Payment ($)" value={loanDown} onChange={setLoanDown} step={5000} min={0} />
                <NumberField label="Interest Rate (%)" value={loanRatePct} onChange={setLoanRatePct} step={0.25} min={0} max={25} />
                <NumberField label="Loan Term (Years)" value={loanYears} onChange={setLoanYears} step={1} min={1} max={30} />
                <div className="sm:col-span-2">
                  <NumberField label="Projected Annual NOI ($)" value={annualNoi} onChange={setAnnualNoi} step={5000} min={0} />
                </div>
              </div>
            )}

            {tab === 'montecarlo' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Avg Daily Revenue ($)" value={mcDailyRev} onChange={setMcDailyRev} step={50} min={1} />
                <NumberField label="Volatility (0-1)" value={mcVolatility} onChange={setMcVolatility} step={0.02} min={0} max={1} />
                <NumberField label="Horizon (Years)" value={mcYears} onChange={setMcYears} step={1} min={1} max={20} />
              </div>
            )}

            {tab === 'utilities' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumberField label="Monthly Water (Gallons)" value={waterGal} onChange={setWaterGal} step={5000} />
                <NumberField label="Water Rate ($/gal)" value={waterRate} onChange={setWaterRate} step={0.001} />
                <NumberField label="Monthly Gas (Therms)" value={gasTherms} onChange={setGasTherms} step={50} />
                <NumberField label="Gas Rate ($/therm)" value={gasRate} onChange={setGasRate} step={0.05} />
                <NumberField label="Monthly Electric (kWh)" value={elecKwh} onChange={setElecKwh} step={100} />
                <NumberField label="Electric Rate ($/kWh)" value={elecRate} onChange={setElecRate} step={0.01} />
              </div>
            )}
          </section>

          <section className="lg:col-span-6 space-y-5">
            {output.error ? (
              <div role="alert" className="border border-red-200 bg-red-50 text-red-700 rounded-lg p-5 text-sm">
                {output.error}
              </div>
            ) : (
              <>
                <div className="border border-slate-200 rounded-lg bg-[#1B365D] text-white p-6">
                  <div className="text-xs text-white/70">{output.primaryLabel}</div>
                  <div className="mt-2 text-3xl font-bold font-mono tabular-nums text-[#C8A661]">
                    {output.primaryDisplay}
                  </div>

                  {output.secondary && (
                    <div className="mt-4 pt-4 border-t border-white/15 flex items-baseline justify-between">
                      <span className="text-xs text-white/70">{output.secondary.label}</span>
                      <span className="text-lg font-semibold font-mono tabular-nums text-white">
                        {output.secondary.value}
                      </span>
                    </div>
                  )}
                </div>

                {output.result?.breakdown && (
                  <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                    <div className="px-5 py-3 bg-[#F4F7FA] border-b border-slate-200 text-xs font-semibold text-[#1B365D]">
                      Calculation Breakdown
                    </div>
                    <dl className="divide-y divide-slate-200 text-sm">
                      {Object.entries(output.result.breakdown).map(([key, val]) => (
                        <div key={key} className="px-5 py-3 flex items-center justify-between">
                          <dt className="text-slate-600 capitalize">
                            {key.replace(/([A-Z])/g, ' $1').trim()}
                          </dt>
                          <dd className="font-mono font-medium tabular-nums text-[#1B365D]">
                            {typeof val === 'number'
                              ? key.toLowerCase().includes('rate') || key.toLowerCase().includes('percent')
                                ? `${val.toFixed(1)}%`
                                : key.toLowerCase().includes('year') ||
                                    key.toLowerCase().includes('mult') ||
                                    key.toLowerCase().includes('tpd') ||
                                    key.toLowerCase().includes('dscr')
                                  ? val.toFixed(2)
                                  : fmtUSD(val, 2)
                              : String(val)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}

                {((output.result?.insights && output.result.insights.length > 0) ||
                  (output.result?.warnings && output.result.warnings.length > 0) ||
                  (output.secondary?.result.warnings && output.secondary.result.warnings.length > 0)) && (
                  <div className="border border-slate-200 rounded-lg bg-white p-5 space-y-3">
                    <h3 className="text-xs font-semibold text-[#1B365D]">Analysis Notes</h3>
                    <ul className="space-y-2 text-sm text-slate-700">
                      {output.result?.insights?.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                      {output.secondary?.result.insights?.map((note, idx) => (
                        <li key={`sec-${idx}`}>{note}</li>
                      ))}
                    </ul>
                    {[...(output.result?.warnings ?? []), ...(output.secondary?.result.warnings ?? [])].map(
                      (warn, idx) => (
                        <div
                          key={`warn-${idx}`}
                          className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2"
                        >
                          {warn}
                        </div>
                      )
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function ProNumberField({
  id,
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  max,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-[11px] font-semibold text-slate-600 mb-1">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          onChange(Number.isFinite(parsed) && parsed >= min ? parsed : min);
        }}
        className="w-full min-h-[34px] px-2.5 py-1 text-xs font-mono tabular-nums text-[#1B365D] border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
      />
    </div>
  );
}

function SliderRow({
  id,
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
        <label htmlFor={id}>{label}</label>
        <span className="font-mono font-bold tabular-nums text-[#1B365D]">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#1B365D]"
      />
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
}

function NumberField({ label, value, onChange, step = 1, min = 0, max }: NumberFieldProps) {
  const id = `calc-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-slate-700 mb-1.5">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
      />
    </div>
  );
}
