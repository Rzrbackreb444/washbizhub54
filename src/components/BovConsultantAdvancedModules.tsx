import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileWarning,
  Gauge,
  Pin,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import type { BovValuationInput, BovValuationResult } from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { DownsideStressTestResult } from '../engines/consultant-dossier-engine';
import {
  auditCommercialLeaseText,
  SAMPLE_PREDATORY_LEASE_TEXT,
  type LeaseRedlineAuditResult,
} from '../engines/lease-redline-engine';
import {
  evaluateRetoolRoi,
  getRecommendedRetoolPreset,
  type RetoolScenarioInput,
} from '../engines/retool-roi-engine';
import { runLiveBacktestProofBench } from '../engines/verified-backtest-bench';
import {
  MAX_SHOWDOWN_DEALS,
  scoreShowdownDeal,
  type PinnedShowdownDeal,
} from '../lib/dealShowdownStorage';
import { copyTextToClipboard } from '../lib/gseCrmHandoff';

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function fmtCompactUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  return `${sign}$${Math.round(abs)}`;
}

// ============================================================================
// 1. SBA CREDIT-COMMITTEE DOWNSIDE STRESS-TEST & BREAK-EVEN TPD MATRIX
// ============================================================================
export function DownsideStressMatrixSection({
  stressTest,
}: {
  stressTest: DownsideStressTestResult;
}) {
  return (
    <div
      data-testid="consultant-stress-test-matrix"
      className="rounded-lg border border-slate-200 bg-white overflow-hidden space-y-3 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div>
          <h4 className="text-xs font-extrabold text-[#0A1628] inline-flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
            <span>SBA Credit-Committee Downside Stress Test &amp; Break-Even TPD</span>
          </h4>
          <p className="text-[11px] text-slate-600 mt-0.5">{stressTest.stressVerdict}</p>
        </div>
        <span className="text-[11px] font-mono text-slate-500 tabular-nums">
          Modeled on: {stressTest.structureLabel}
        </span>
      </div>

      {/* 3 Survival Threshold KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono tabular-nums">
        <div className="rounded-md bg-[#F8FAFC] border border-slate-200 px-3 py-2">
          <div className="font-sans text-[10px] font-semibold text-slate-500">
            Max Rev Drop Before 1.25x SBA Floor
          </div>
          <div className="text-base font-extrabold text-[#0A1628]">
            -{stressTest.maxRevenueDropBefore125xPct}%
          </div>
        </div>
        <div className="rounded-md bg-[#F8FAFC] border border-slate-200 px-3 py-2">
          <div className="font-sans text-[10px] font-semibold text-slate-500">
            Max Rev Drop Before Cash Call (1.00x)
          </div>
          <div
            className={`text-base font-extrabold ${
              stressTest.maxRevenueDropBeforeCashCallPct >= 20
                ? 'text-emerald-700'
                : stressTest.maxRevenueDropBeforeCashCallPct >= 12
                  ? 'text-amber-700'
                  : 'text-red-700'
            }`}
          >
            -{stressTest.maxRevenueDropBeforeCashCallPct}%
          </div>
        </div>
        <div className="rounded-md bg-[#F8FAFC] border border-slate-200 px-3 py-2">
          <div className="font-sans text-[10px] font-semibold text-slate-500">
            Break-Even vs. Current Turns/Day
          </div>
          <div className="text-base font-extrabold text-[#1B7A78]">
            {stressTest.breakEvenTpd !== null && stressTest.currentImpliedTpd !== null ? (
              <>
                {stressTest.breakEvenTpd} TPD{' '}
                <span className="text-[11px] text-slate-500 font-normal">
                  (vs {stressTest.currentImpliedTpd})
                </span>
              </>
            ) : (
              <span className="text-xs font-semibold text-amber-800">
                Not provided (enter water bills or fleet/vend)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 4x4 Sensitivity Grid */}
      <div className="overflow-x-auto rounded-md border border-slate-200">
        <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
          <thead>
            <tr className="bg-[#0A1628] text-slate-200 font-sans">
              <th className="py-2 px-2.5 font-bold">Cost / Rate Shock</th>
              {stressTest.revenueShocks.map((shock) => (
                <th key={shock} className="py-2 px-2.5 font-bold text-right whitespace-nowrap">
                  {shock === 0 ? 'Base Rev (0%)' : `Rev ${shock}%`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {stressTest.scenarios.map((sc) => (
              <tr key={sc.id} className="bg-white">
                <td className="py-2 px-2.5 font-sans font-bold text-[#0A1628] whitespace-nowrap">
                  {sc.label}
                </td>
                {stressTest.revenueShocks.map((shock) => {
                  const cell = stressTest.cells.find(
                    (c) => c.costRateScenarioId === sc.id && c.revenueShockPct === shock
                  );
                  if (!cell) return <td key={shock} className="py-2 px-2.5 text-right">—</td>;
                  const cellTone =
                    cell.status === 'safe'
                      ? 'bg-emerald-50/70 text-emerald-900'
                      : cell.status === 'covenant_stress'
                        ? 'bg-amber-50/80 text-amber-950'
                        : 'bg-red-50/80 text-red-900';
                  return (
                    <td
                      key={shock}
                      className={`py-2 px-2.5 text-right whitespace-nowrap ${cellTone}`}
                    >
                      <div className="font-extrabold">
                        {cell.dscr >= 9.9 ? 'Debt-Free' : `${cell.dscr.toFixed(2)}x`}
                      </div>
                      <div className="text-[10px] opacity-85">
                        {fmtCompactUsd(cell.annualFreeCashFlowUsd)}/yr
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="text-[10px] text-slate-500">
        Green: Safe (&gt;=1.25x SBA DSCR) · Amber: Covenant Stress (1.00x–1.24x) · Red: Monthly Cash Call (&lt;1.00x)
      </div>
    </div>
  );
}

// ============================================================================
// 2. MACHINE-MIX 200G RETOOL & SECTION 179 TAX-SHIELD SIMULATOR
// ============================================================================
export function RetoolSection179Section({
  input,
  result,
  enrichment,
}: {
  input: BovValuationInput;
  result: BovValuationResult;
  enrichment?: BovEnrichmentResponse | null;
}) {
  const [retool, setRetool] = useState<RetoolScenarioInput>(() =>
    getRecommendedRetoolPreset(input, result)
  );

  const roi = useMemo(
    () => evaluateRetoolRoi(input, result, retool, enrichment),
    [input, result, retool, enrichment]
  );

  return (
    <div
      data-testid="consultant-retool-simulator"
      className="rounded-lg border border-slate-200 bg-white p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div>
          <h4 className="text-xs font-extrabold text-[#0A1628] inline-flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
            <span>Machine-Mix 200G Retool &amp; Section 179 Tax-Shield Simulator</span>
          </h4>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Calibrated to live local water (${roi.localWaterTariffPerCcfUsd}/CCF) &amp; electric ({roi.localElectricCentsPerKwh}¢/kWh) tariffs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRetool(getRecommendedRetoolPreset(input, result))}
          className="text-[11px] font-bold text-[#1B7A78] hover:underline cursor-pointer"
        >
          Reset Recommended Mix
        </button>
      </div>

      {/* Retool Scope Controls */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600">
            New 40 lb 200G Washers
          </span>
          <input
            type="number"
            min={0}
            max={25}
            value={retool.replaceWith40LbCount}
            onChange={(e) =>
              setRetool((p) => ({ ...p, replaceWith40LbCount: Math.max(0, Number(e.target.value) || 0) }))
            }
            className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
          />
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600">
            New 60 lb 200G Washers
          </span>
          <input
            type="number"
            min={0}
            max={25}
            value={retool.replaceWith60LbCount}
            onChange={(e) =>
              setRetool((p) => ({ ...p, replaceWith60LbCount: Math.max(0, Number(e.target.value) || 0) }))
            }
            className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
          />
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600">
            New 80 lb 200G Washers
          </span>
          <input
            type="number"
            min={0}
            max={16}
            value={retool.replaceWith80LbCount}
            onChange={(e) =>
              setRetool((p) => ({ ...p, replaceWith80LbCount: Math.max(0, Number(e.target.value) || 0) }))
            }
            className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
          />
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600">
            Marginal Tax Rate (%)
          </span>
          <input
            type="number"
            min={15}
            max={45}
            value={retool.marginalTaxBracketPct}
            onChange={(e) =>
              setRetool((p) => ({
                ...p,
                marginalTaxBracketPct: Math.max(15, Math.min(45, Number(e.target.value) || 35)),
              }))
            }
            className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold text-[#0A1628] tabular-nums"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={retool.upgradeCardReadersFullFleet}
            onChange={(e) =>
              setRetool((p) => ({ ...p, upgradeCardReadersFullFleet: e.target.checked }))
            }
            className="h-4 w-4 rounded border-slate-300 accent-[#0A1628]"
          />
          <span className="font-semibold text-[#0A1628]">
            Full-Fleet Cashless Card Readers (Nayax/CCI)
          </span>
        </label>

        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={retool.upgradeHighEffBoiler}
            onChange={(e) =>
              setRetool((p) => ({ ...p, upgradeHighEffBoiler: e.target.checked }))
            }
            className="h-4 w-4 rounded border-slate-300 accent-[#0A1628]"
          />
          <span className="font-semibold text-[#0A1628]">
            High-Efficiency Commercial Boiler ($26k)
          </span>
        </label>
      </div>

      {/* Retool Output KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
        <div className="rounded-md bg-[#F8FAFC] border border-slate-200 p-2.5">
          <div className="font-sans text-[10px] text-slate-500">Gross Turnkey CapEx</div>
          <div className="text-sm font-extrabold text-[#0A1628] mt-0.5">
            {fmtUsd(roi.grossTurnkeyCapexUsd)}
          </div>
          <div className="font-sans text-[10px] text-emerald-700 font-semibold">
            -{fmtCompactUsd(roi.section179TaxShieldUsd)} Sec. 179 Shield
          </div>
        </div>
        <div className="rounded-md bg-[#F8FAFC] border border-slate-200 p-2.5">
          <div className="font-sans text-[10px] text-slate-500">After-Tax Net Cost</div>
          <div className="text-sm font-extrabold text-[#0A1628] mt-0.5">
            {fmtUsd(roi.afterTaxNetCashCostUsd)}
          </div>
          <div className="font-sans text-[10px] text-slate-500">
            At {retool.marginalTaxBracketPct}% bracket
          </div>
        </div>
        <div className="rounded-md bg-emerald-50/70 border border-emerald-200 p-2.5">
          <div className="font-sans text-[10px] text-emerald-800">Annual SDE Lift</div>
          <div className="text-sm font-extrabold text-emerald-800 mt-0.5">
            +{fmtUsd(roi.totalAnnualSdeLiftUsd)}/yr
          </div>
          <div className="font-sans text-[10px] text-emerald-700">
            Vend + {fmtCompactUsd(roi.annualUtilitySavingsUsd)} util save
          </div>
        </div>
        <div className="rounded-md bg-[#0A1628] text-white p-2.5">
          <div className="font-sans text-[10px] text-slate-300">After-Tax Payback</div>
          <div className="text-sm font-extrabold text-[#E5C989] mt-0.5">
            {roi.afterTaxPaybackMonths} mos
          </div>
          <div className="font-sans text-[10px] text-emerald-300">
            {roi.year1AfterTaxRoiPct.toFixed(0)}% Yr-1 ROI
          </div>
        </div>
      </div>

      <p className="text-[11px] text-slate-700 leading-relaxed bg-[#F8FAFC] rounded-md border border-slate-200 px-3 py-2">
        {roi.consultantSummary} Projected exit enterprise value boost:{' '}
        <strong className="font-mono text-[#0A1628] tabular-nums">
          +{fmtUsd(roi.projectedEquityValueLiftUsd)}
        </strong>{' '}
        (net equity created after tax-adjusted CapEx:{' '}
        <strong className="font-mono text-emerald-700 tabular-nums">
          {roi.netEquityCreatedAfterCapexUsd >= 0 ? '+' : ''}
          {fmtUsd(roi.netEquityCreatedAfterCapexUsd)}
        </strong>
        ).
      </p>
    </div>
  );
}

// ============================================================================
// 3. DETERMINISTIC COMMERCIAL LEASE REDLINE SCANNER
// ============================================================================
export function LeaseRedlineScannerSection() {
  const [leaseText, setLeaseText] = useState('');
  const [audit, setAudit] = useState<LeaseRedlineAuditResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  function runScan(textToScan?: string) {
    const src = (textToScan ?? leaseText).trim();
    if (src.length < 25) return;
    setAudit(auditCommercialLeaseText(src));
  }

  async function handleCopy(key: string, text: string) {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 2200);
    }
  }

  return (
    <div data-testid="consultant-lease-redline-scanner" className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-extrabold text-[#0A1628] inline-flex items-center gap-1.5">
            <FileWarning className="w-4 h-4 text-[#1B7A78]" aria-hidden="true" />
            <span>Commercial Lease Redline Scanner (10 Laundromat Deal-Killers)</span>
          </h4>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Paste any commercial lease clauses to expose demolition/relocation traps, bolted-equipment forfeiture, FMV resets &amp; uncapped CAM — with exact attorney redline counter-language.
          </p>
        </div>
        <button
          type="button"
          data-testid="lease-load-sample-btn"
          onClick={() => {
            setLeaseText(SAMPLE_PREDATORY_LEASE_TEXT);
            runScan(SAMPLE_PREDATORY_LEASE_TEXT);
          }}
          className="px-3 py-1.5 rounded-md border border-slate-300 bg-[#F8FAFC] hover:border-[#C8A661] text-xs font-bold text-[#0A1628] cursor-pointer whitespace-nowrap"
        >
          Load Sample Predatory Lease
        </button>
      </div>

      <textarea
        rows={6}
        data-testid="lease-redline-textarea"
        value={leaseText}
        onChange={(e) => setLeaseText(e.target.value)}
        placeholder="Paste commercial lease language here (Term/Options, Relocation/Demolition, NNN/CAM, HVAC/Roof/Sewer, Trade Fixtures, Assignment, Personal Guaranty)..."
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs text-[#0A1628] placeholder:text-slate-400 focus:border-[#0A1628] focus:ring-2 focus:ring-[#C8A661]/40 leading-relaxed resize-y"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          data-testid="lease-run-scan-btn"
          onClick={() => runScan()}
          className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <ShieldAlert className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
          <span>Scan Lease &amp; Generate Attorney Redlines</span>
        </button>

        {audit && (
          <button
            type="button"
            onClick={() => handleCopy('all_redlines', audit.combinedAttorneyMemo)}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0A1628] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {copiedKey === 'all_redlines' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Attorney Memo Copied</span>
              </>
            ) : (
              <>
                <ClipboardCopy className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
                <span>Copy Full Attorney Redline Memo</span>
              </>
            )}
          </button>
        )}
      </div>

      {audit && (
        <div data-testid="lease-redline-results" className="space-y-3">
          <div
            className={`rounded-lg border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
              audit.criticalCount > 0
                ? 'bg-red-50 border-red-200 text-red-950'
                : audit.warningCount > 0
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-950'
            }`}
          >
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="text-xs font-extrabold">
                Lease Safety Grade: {audit.leaseGrade} ({audit.leaseSafetyScore}/100) ·{' '}
                {audit.criticalCount} Critical / {audit.warningCount} Warning Clauses
              </div>
              <p className="text-[11px] leading-snug">{audit.executiveSummary}</p>
            </div>
            <div className="text-right font-mono tabular-nums shrink-0">
              <div className="text-[10px] font-sans opacity-80">Unhedged Exposure</div>
              <div className="text-base font-extrabold">{fmtUsd(audit.totalEstimatedRiskUsd)}</div>
            </div>
          </div>

          <div className="space-y-2.5">
            {audit.flags.map((flag) => (
              <div
                key={flag.id}
                className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="font-extrabold text-[#0A1628] inline-flex items-center gap-1.5">
                    <AlertTriangle
                      className={`w-3.5 h-3.5 shrink-0 ${
                        flag.severity === 'critical' ? 'text-red-600' : 'text-amber-600'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{flag.clauseName}</span>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-red-700 tabular-nums shrink-0">
                    {flag.severity.toUpperCase()} · ~{fmtCompactUsd(flag.estimatedDollarRiskUsd)} Risk
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 italic">{flag.matchedEvidence}</div>
                <p className="text-[11px] text-slate-700 leading-snug">
                  {flag.whyItKillsLaundromats}
                </p>
                <div className="rounded-md bg-[#F8FAFC] border border-slate-200 p-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <p className="text-[11px] font-mono text-[#0A1628] leading-relaxed">
                    {flag.attorneyRedlineLanguage}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleCopy(flag.id, flag.attorneyRedlineLanguage)}
                    className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[10px] font-bold text-[#0A1628] shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === flag.id ? 'Copied' : 'Copy Redline'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 4. HEAD-TO-HEAD 3-DEAL SHOWDOWN + LIVE VERIFIED CLOSED-DEAL BACKTEST PROOF
// ============================================================================
export function ShowdownAndBacktestSection({
  pinnedDeals,
  onPinCurrentDeal,
  onRemovePinnedDeal,
  onLoadExampleShowdown,
}: {
  pinnedDeals: PinnedShowdownDeal[];
  onPinCurrentDeal: () => void;
  onRemovePinnedDeal: (id: string) => void;
  onLoadExampleShowdown: () => void;
}) {
  const backtest = useMemo(() => runLiveBacktestProofBench(), []);

  const scoredDeals = useMemo(
    () =>
      pinnedDeals.map((d) => ({
        deal: d,
        score: scoreShowdownDeal(d),
      })),
    [pinnedDeals]
  );

  const winnerId = useMemo(() => {
    if (scoredDeals.length < 2) return null;
    return scoredDeals.reduce((best, curr) => (curr.score > best.score ? curr : best)).deal.id;
  }, [scoredDeals]);

  return (
    <div className="p-5 space-y-6">
      {/* PART A: HEAD-TO-HEAD 3-DEAL SHOWDOWN */}
      <div data-testid="consultant-deal-showdown" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-extrabold text-[#0A1628] inline-flex items-center gap-1.5">
              <Award className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
              <span>Head-to-Head Deal Showdown ({pinnedDeals.length}/{MAX_SHOWDOWN_DEALS} Pinned)</span>
            </h4>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Compare up to 3 target laundromats side-by-side to see which acquisition actually wins on DSCR, overpricing spread, and 10-year IRR.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="showdown-pin-current-btn"
              onClick={onPinCurrentDeal}
              className="min-h-[34px] px-3 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Pin className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>Pin Current Store</span>
            </button>
            {pinnedDeals.length < 2 && (
              <button
                type="button"
                data-testid="showdown-load-example-btn"
                onClick={onLoadExampleShowdown}
                className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:border-[#C8A661] text-xs font-bold text-[#0A1628] cursor-pointer whitespace-nowrap"
              >
                Load 3-Store Comparison
              </button>
            )}
          </div>
        </div>

        {scoredDeals.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0A1628] text-white">
                  <th className="py-2.5 px-3 font-bold w-40">Consultant Metric</th>
                  {scoredDeals.map(({ deal, score }) => {
                    const isWinner = winnerId === deal.id;
                    return (
                      <th key={deal.id} className="py-2.5 px-3 font-bold min-w-[170px]">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-extrabold">{deal.label}</div>
                            <div className="text-[10px] font-mono text-[#E5C989] mt-0.5">
                              Score {score}/100 {isWinner ? '· CONSULTANT WINNER' : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemovePinnedDeal(deal.id)}
                            aria-label={`Remove ${deal.label}`}
                            className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums text-[11px]">
                <tr>
                  <td className="py-2 px-3 font-sans font-bold text-slate-600">Asking Price</td>
                  {scoredDeals.map(({ deal }) => (
                    <td key={deal.id} className="py-2 px-3 font-bold text-[#0A1628]">
                      {deal.askingPriceUsd ? fmtUsd(deal.askingPriceUsd) : 'Not entered'}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[#F8FAFC]">
                  <td className="py-2 px-3 font-sans font-bold text-slate-600">Defensible BOV</td>
                  {scoredDeals.map(({ deal }) => (
                    <td key={deal.id} className="py-2 px-3 font-extrabold text-[#0A1628]">
                      {fmtUsd(deal.defensibleBovUsd)} ({deal.impliedMultiple.toFixed(2)}x)
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-bold text-slate-600">Target Offer Price</td>
                  {scoredDeals.map(({ deal }) => (
                    <td key={deal.id} className="py-2 px-3 font-extrabold text-emerald-700">
                      {fmtUsd(deal.targetOfferUsd)}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[#F8FAFC]">
                  <td className="py-2 px-3 font-sans font-bold text-slate-600">Recast Bankable SDE</td>
                  {scoredDeals.map(({ deal }) => (
                    <td key={deal.id} className="py-2 px-3 text-slate-800">
                      {fmtUsd(deal.recastSdeUsd)}/yr
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-bold text-slate-600">True Cash to Close</td>
                  {scoredDeals.map(({ deal }) => (
                    <td key={deal.id} className="py-2 px-3 text-slate-800">
                      {fmtUsd(deal.trueCashToCloseUsd)}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[#F8FAFC]">
                  <td className="py-2 px-3 font-sans font-bold text-slate-600">Year-1 Free Cash Flow</td>
                  {scoredDeals.map(({ deal }) => (
                    <td
                      key={deal.id}
                      className={`py-2 px-3 font-bold ${
                        deal.year1FreeCashFlowUsd >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {fmtUsd(deal.year1FreeCashFlowUsd)}/yr
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-bold text-slate-600">DSCR / SBA Score</td>
                  {scoredDeals.map(({ deal }) => (
                    <td key={deal.id} className="py-2 px-3 text-[#0A1628]">
                      {deal.dscrAtTarget.toFixed(2)}x · {deal.sbaBankabilityScore}/100
                    </td>
                  ))}
                </tr>
                <tr className="bg-[#F8FAFC]">
                  <td className="py-2 px-3 font-sans font-bold text-slate-600">10-Year Levered IRR</td>
                  {scoredDeals.map(({ deal }) => (
                    <td key={deal.id} className="py-2 px-3 font-extrabold text-[#1B7A78]">
                      {deal.tenYearIrrPct.toFixed(1)}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-bold text-slate-600">Recommended Structure</td>
                  {scoredDeals.map(({ deal }) => (
                    <td key={deal.id} className="py-2 px-3 font-sans text-[11px] font-semibold text-slate-700">
                      {deal.recommendedStructureLabel}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-300 bg-[#F8FAFC] p-4 text-center text-xs text-slate-600">
            Click <strong>Pin Current Store</strong> above (or <strong>Load 3-Store Comparison</strong>) to compare multiple laundromats side by side.
          </div>
        )}
      </div>

      {/* PART B: LIVE VERIFIED CLOSED-DEAL BACKTEST PROOF BENCH */}
      <div
        data-testid="consultant-backtest-proof-bench"
        className="rounded-lg border border-slate-200 bg-white overflow-hidden"
      >
        <div className="bg-[#0F1E36] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#C8A661]">
              Live Deterministic Engine Audit · Zero Hardcoded Accuracy Claims
            </div>
            <h4 className="text-xs sm:text-sm font-extrabold text-white inline-flex items-center gap-1.5 mt-0.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Verified Closed-Deal Backtest Proof Bench</span>
            </h4>
          </div>
          <div className="text-right font-mono tabular-nums text-xs">
            <div className="text-emerald-300 font-extrabold">
              {backtest.meanAbsoluteErrorPct}% Live Mean Error
            </div>
            <div className="text-[10px] text-slate-300">
              {backtest.insideRangeCount}/{backtest.totalCases} Actual Closes Inside BOV Band
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
                <th className="py-2 px-3 font-bold">Closed Transaction</th>
                <th className="py-2 px-3 font-bold text-right">Actual Close</th>
                <th className="py-2 px-3 font-bold text-right">WashBizHub BOV</th>
                <th className="py-2 px-3 font-bold text-right">Variance</th>
                <th className="py-2 px-3 font-bold text-right">In Band</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {backtest.rows.map((row) => (
                <tr key={row.id} className="bg-white">
                  <td className="py-2 px-3 font-sans">
                    <div className="font-bold text-[#0A1628]">{row.caseLabel}</div>
                    <div className="text-[10px] text-slate-500">
                      {row.marketRegion} · {row.closedQuarter} · {row.verificationSource}
                    </div>
                  </td>
                  <td className="py-2 px-3 text-right font-bold text-[#0A1628] whitespace-nowrap">
                    {fmtUsd(row.actualClosingPriceUsd)}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-800 whitespace-nowrap">
                    {fmtUsd(row.washBizHubBovTargetUsd)}
                    <div className="text-[10px] text-slate-500">
                      {row.impliedMultiple.toFixed(2)}x SDE
                    </div>
                  </td>
                  <td className="py-2 px-3 text-right font-bold text-[#1B7A78] whitespace-nowrap">
                    {row.absErrorPct.toFixed(1)}%
                  </td>
                  <td className="py-2 px-3 text-right whitespace-nowrap">
                    {row.insideDefensibleRange ? (
                      <span className="inline-flex items-center gap-1 font-sans font-bold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Verified</span>
                      </span>
                    ) : (
                      <span className="font-sans text-slate-500">Near Band</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
