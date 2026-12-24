import { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Building2,
  Landmark,
  Layers,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BOV_ENGINE_VERSION,
  evaluateBovValuation,
  sanitizeBovValuationInput,
  type BovValuationInput,
  type BovValuationResult,
} from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';

export type CalculatorPerspectiveView = 'seller' | 'buyer' | 'lender';

export interface SavedBovScenario {
  id: string;
  name: string;
  savedAtIso: string;
  engineVersion: string;
  input: BovValuationInput;
  enrichmentSnapshot?: BovEnrichmentResponse | null;
  snapshotPending?: boolean;
  snapshot: {
    locationLabel: string;
    asIsTarget: number;
    asIsLow: number;
    asIsHigh: number;
    impliedMultiple: number;
    recastSde: number;
    confidencePct: number;
    sbaLoan90Ltv: number;
    dscrSupportablePurchasePriceUsd: number;
    dscr: number;
    sbaScore: number;
    cleanbiGrade: string;
    cleanbiScore: number;
    cleanbiGradeReady: boolean;
    flaggedCount: number;
  };
}

export interface BovSavedScenariosBarProps {
  currentInput: BovValuationInput;
  currentResult: BovValuationResult;
  currentEnrichment?: BovEnrichmentResponse | null;
  enrichmentLoading?: boolean;
  activePerspective: CalculatorPerspectiveView;
  onChangePerspective: (view: CalculatorPerspectiveView) => void;
  onLoadScenario: (
    input: BovValuationInput,
    enrichmentSnapshot?: BovEnrichmentResponse | null
  ) => void;
}

const STORAGE_KEY = 'wbh_bov_saved_scenarios_v1';

function fmtUsd(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function stripLegacyValuationSuffix(rawName: string): string {
  // Strip any stale trailing "· $NNN,NNN" or "($NNN,NNN)" valuation tag that older versions appended to names
  return rawName
    .replace(/\s*[·\-–]\s*\$[\d,]+(?:\s*\(\d+\.\d+x\))?\s*$/i, '')
    .replace(/\s*\(\$[\d,]+\)\s*$/i, '')
    .trim();
}

function computeScenarioSnapshot(res: BovValuationResult): SavedBovScenario['snapshot'] {
  return {
    locationLabel: res.locationLabel,
    asIsTarget: res.asIsTarget,
    asIsLow: res.asIsLow,
    asIsHigh: res.asIsHigh,
    impliedMultiple: res.impliedMultiple,
    recastSde: res.sdeBreakdown.normalizedSde,
    confidencePct: res.explainableConfidence.scorePct,
    sbaLoan90Ltv: res.dscrMathAudit.loanAmountUsd,
    dscrSupportablePurchasePriceUsd: res.dscrMathAudit.dscrSupportablePurchasePriceUsd,
    dscr: res.dscrMathAudit.dscr,
    sbaScore: res.sbaBankabilityScore,
    cleanbiGrade: res.cleanbiGradeReady ? res.canonicalMarket.cleanbiGrade : '—',
    cleanbiScore: res.cleanbiGradeReady ? res.canonicalMarket.cleanbiScore : 0,
    cleanbiGradeReady: res.cleanbiGradeReady,
    flaggedCount: (res.inputSanityChecks ?? []).filter(
      (c) => c.severity === 'danger' || c.severity === 'warning'
    ).length,
  };
}

function loadSavedScenarios(): { items: SavedBovScenario[]; recovered: boolean } {
  if (typeof window === 'undefined') return { items: [], recovered: false };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { items: [], recovered: false };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { items: [], recovered: true };
    }
    const items = parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => {
        const migratedInput = sanitizeBovValuationInput(item.input);
        const storedEnrichment =
          item.enrichmentSnapshot && typeof item.enrichmentSnapshot === 'object'
            ? (item.enrichmentSnapshot as BovEnrichmentResponse)
            : null;
        const versionChanged = item.engineVersion !== BOV_ENGINE_VERSION;
        const hasMatchingAddress = migratedInput.locationQuery.trim().length >= 3;
        const snapshotPending = hasMatchingAddress && !storedEnrichment;
        const recomputed = evaluateBovValuation(migratedInput, storedEnrichment);
        const rawName =
          typeof item.name === 'string' && item.name.trim()
            ? item.name.trim()
            : migratedInput.locationQuery || 'Saved Scenario';
        const cleanedName = versionChanged ? stripLegacyValuationSuffix(rawName) || rawName : rawName;
        return {
          id: typeof item.id === 'string' && item.id ? item.id : `scn_migrated_${idx}`,
          name: cleanedName,
          savedAtIso:
            typeof item.savedAtIso === 'string' ? item.savedAtIso : new Date().toISOString(),
          engineVersion: BOV_ENGINE_VERSION,
          input: migratedInput,
          enrichmentSnapshot: storedEnrichment,
          snapshotPending,
          snapshot: computeScenarioSnapshot(recomputed),
        };
      })
      .slice(0, 8);
    return { items, recovered: false };
  } catch {
    return { items: [], recovered: true };
  }
}

export default function BovSavedScenariosBar({
  currentInput,
  currentResult,
  currentEnrichment = null,
  enrichmentLoading = false,
  activePerspective,
  onChangePerspective,
  onLoadScenario,
}: BovSavedScenariosBarProps) {
  const [initialLoaded] = useState(() => loadSavedScenarios());
  const [corruptRecovered] = useState(initialLoaded.recovered);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [scenarios, setScenarios] = useState<SavedBovScenario[]>(initialLoaded.items);
  const [scenarioName, setScenarioName] = useState('');
  const [compareOpen, setCompareOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(scenarios));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [scenarios]);

  // Once a clicked chip finishes live enrichment, lock its stored enrichmentSnapshot & recomputed label to the exact loaded result.
  useEffect(() => {
    if (!activeScenarioId || enrichmentLoading || !currentEnrichment || !currentResult.readiness.ready) {
      return;
    }
    setScenarios((prev) =>
      prev.map((scn) => {
        if (scn.id !== activeScenarioId) return scn;
        const nextSnap = computeScenarioSnapshot(currentResult);
        if (
          !scn.snapshotPending &&
          scn.snapshot.asIsTarget === nextSnap.asIsTarget &&
          scn.snapshot.impliedMultiple === nextSnap.impliedMultiple &&
          scn.snapshot.confidencePct === nextSnap.confidencePct &&
          scn.snapshot.cleanbiGrade === nextSnap.cleanbiGrade &&
          scn.snapshot.dscrSupportablePurchasePriceUsd === nextSnap.dscrSupportablePurchasePriceUsd
        ) {
          return scn;
        }
        return {
          ...scn,
          engineVersion: BOV_ENGINE_VERSION,
          enrichmentSnapshot: JSON.parse(JSON.stringify(currentEnrichment)) as BovEnrichmentResponse,
          snapshotPending: false,
          snapshot: nextSnap,
        };
      })
    );
  }, [activeScenarioId, enrichmentLoading, currentEnrichment, currentResult]);

  function handleSaveCurrent() {
    if (!currentResult.readiness.ready || enrichmentLoading) return;
    const defaultName = `${
      currentResult.locationLabel.split(',')[0]?.trim() || 'Store'
    } · SDE ${fmtUsd(currentResult.sdeBreakdown.normalizedSde)}`;
    const safeEnrich = currentEnrichment
      ? (JSON.parse(JSON.stringify(currentEnrichment)) as BovEnrichmentResponse)
      : null;
    const recomputed = evaluateBovValuation(currentInput, safeEnrich);
    const id = `scn_${Date.now()}`;
    const next: SavedBovScenario = {
      id,
      name: scenarioName.trim() || defaultName,
      savedAtIso: new Date().toISOString(),
      engineVersion: BOV_ENGINE_VERSION,
      input: JSON.parse(JSON.stringify(currentInput)),
      enrichmentSnapshot: safeEnrich,
      snapshotPending: Boolean(currentInput.locationQuery.trim().length >= 3 && !safeEnrich),
      snapshot: computeScenarioSnapshot(recomputed),
    };
    setScenarios((prev) => [next, ...prev].slice(0, 8));
    setActiveScenarioId(id);
    setScenarioName('');
  }

  function handleDelete(id: string) {
    if (activeScenarioId === id) setActiveScenarioId(null);
    setScenarios((prev) => prev.filter((s) => s.id !== id));
  }

  const perspectiveSummary: Record<
    CalculatorPerspectiveView,
    { label: string; headline: string; focus: string }
  > = {
    seller: {
      label: 'Seller View',
      headline: 'Focus: Defensible Exit Value, Net Walk-Away & Blind Teaser',
      focus: !currentResult.readiness.ready
        ? 'Enter your store financials to calculate net walk-away cash, Seller Valuation Packet PDF, and an anonymized Blind Buyer Teaser.'
        : enrichmentLoading
          ? 'Pulling live Census, HUD & competitor data for this store — settled valuation range appears in a moment.'
          : `Midpoint ${fmtUsd(currentResult.asIsTarget)} (${fmtUsd(currentResult.asIsLow)}–${fmtUsd(currentResult.asIsHigh)}) · Confidence ${currentResult.explainableConfidence.scorePct}% · Upload water bills & lease paper to defend top-of-range pricing.`,
    },
    buyer: {
      label: 'Buyer View',
      headline: 'Focus: 3-Tier Offer Ladder, Cash-on-Cash Return & Red Flags',
      focus: !currentResult.readiness.ready
        ? 'Enter listing gross, SDE, rent, and asking price to stress-test DSCR, overpricing spread, and lease/fleet traps.'
        : enrichmentLoading
          ? 'Pulling live Census, HUD & competitor data for this store — settled DSCR and offer ladder appear in a moment.'
          : `${currentResult.dscrMathAudit.downPaymentPct}% Down ${fmtUsd(currentResult.dscrMathAudit.downPaymentUsd)} · Est. SBA Payment ${fmtUsd(currentResult.dscrMathAudit.monthlyPaymentUsd)}/mo (${currentResult.dscrMathAudit.dscr.toFixed(2)}x DSCR) · ${(currentResult.inputSanityChecks ?? []).filter((c) => c.severity !== 'info').length} underwriting warning(s) flagged.`,
    },
    lender: {
      label: 'Lender View',
      headline: 'Focus: Value-Capped LTV, Lease Assignability & Proof Verification',
      focus: !currentResult.readiness.ready
        ? 'Review single-source DSCR math, 4-part lease compliance, and export the SBA Lender Dossier once store numbers are entered.'
        : enrichmentLoading
          ? 'Pulling live Census, HUD & competitor data for this store — settled SBA LTV and proof breakdown appear in a moment.'
          : `Max SBA Loan ${fmtUsd(currentResult.dscrMathAudit.loanAmountUsd)} (${Math.max(0, Math.round(100 - currentResult.dscrMathAudit.downPaymentPct))}% LTV${currentResult.dscrMathAudit.sbaStatutoryCapApplied ? ' · $5M SBA 7(a) Cap' : ' · value-capped'}) · SBA Score ${currentResult.sbaBankabilityScore}/100 (${currentResult.sbaBankabilityStatus}) · ${currentResult.explainableConfidence.whatWouldMakeThisStronger.length} proof item(s) still outstanding.`,
    },
  };

  return (
    <div
      data-testid="saved-scenarios-and-views-bar"
      className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
    >
      {/* Top Row: Seller / Buyer / Lender View Switcher + Save Scenario */}
      <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Perspective view">
          <span className="text-[11px] font-bold text-slate-500 mr-1">Perspective:</span>
          {(
            [
              { id: 'seller', label: 'Seller View', icon: UserCheck },
              { id: 'buyer', label: 'Buyer View', icon: Building2 },
              { id: 'lender', label: 'Lender View', icon: Landmark },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = activePerspective === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`perspective-btn-${id}`}
                onClick={() => onChangePerspective(id)}
                className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer border ${
                  active
                    ? 'bg-[#0A1628] text-white border-[#0A1628]'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-[#0A1628]/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Save current scenario */}
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={scenarioName}
            onChange={(e) => setScenarioName(e.target.value)}
            placeholder="Scenario label (e.g. Base $24k SDE)"
            aria-label="Scenario name"
            className="h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-[#0A1628] w-48 sm:w-56"
          />
          <button
            type="button"
            disabled={!currentResult.readiness.ready || enrichmentLoading}
            onClick={handleSaveCurrent}
            data-testid="save-scenario-btn"
            className="min-h-[32px] px-2.5 py-1 rounded-md bg-[#1B7A78] hover:bg-[#156361] disabled:opacity-40 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
          >
            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{enrichmentLoading ? 'Loading…' : 'Save Scenario'}</span>
          </button>
          {scenarios.length >= 2 && (
            <button
              type="button"
              onClick={() => setCompareOpen((v) => !v)}
              data-testid="compare-scenarios-btn"
              className="min-h-[32px] px-2.5 py-1 rounded-md bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{compareOpen ? 'Hide Compare' : `Compare (${scenarios.length})`}</span>
            </button>
          )}
        </div>
      </div>

      {/* Active Perspective Strip */}
      <div
        data-testid="active-perspective-banner"
        className="px-4 py-2.5 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div>
          <span className="font-extrabold text-[#0A1628]">
            {perspectiveSummary[activePerspective].headline}:
          </span>{' '}
          <span className="text-slate-600">{perspectiveSummary[activePerspective].focus}</span>
        </div>
      </div>

      {corruptRecovered && (
        <div
          role="status"
          data-testid="saved-scenarios-corrupt-notice"
          className="px-4 py-2 bg-amber-50 border-t border-amber-200 text-[11px] font-semibold text-amber-900"
        >
          Previously saved scenarios were unreadable and reset safely to prevent showing wrong numbers.
        </div>
      )}

      {/* Saved Scenarios Chips */}
      {scenarios.length > 0 && (
        <div className="px-4 py-2.5 bg-slate-50/70 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-slate-500">Saved Scenarios:</span>
          {scenarios.map((scn) => (
            <div
              key={scn.id}
              className="inline-flex items-center rounded-md border border-slate-300 bg-white overflow-hidden text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  setActiveScenarioId(scn.id);
                  onLoadScenario(scn.input, scn.enrichmentSnapshot ?? null);
                }}
                className="px-2.5 py-1 hover:bg-slate-50 text-[#0A1628] font-semibold flex items-center gap-1.5 cursor-pointer"
                title={`Load ${scn.name}`}
              >
                <span>{scn.name}</span>
                <span className="font-mono text-[11px] font-extrabold text-[#1B7A78]">
                  {scn.snapshotPending ? 'Refresh on open' : fmtUsd(scn.snapshot.asIsTarget)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleDelete(scn.id)}
                aria-label={`Delete scenario ${scn.name}`}
                className="px-1.5 py-1 border-l border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Side-by-Side Scenario Comparison Table */}
      {compareOpen && scenarios.length >= 2 && (
        <div
          data-testid="scenarios-comparison-table"
          className="px-4 py-3 bg-white border-t border-slate-200 overflow-x-auto"
        >
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-extrabold text-[#0A1628]">
              Side-by-Side Saved Scenario Comparison
            </div>
            <button
              type="button"
              onClick={() => setCompareOpen(false)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Close comparison table"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] text-slate-500">
                <th className="py-1.5 pr-3">Scenario</th>
                <th className="py-1.5 px-2">Recast SDE</th>
                <th className="py-1.5 px-2">As-Is Value</th>
                <th className="py-1.5 px-2">Range</th>
                <th className="py-1.5 px-2">Multiple</th>
                <th className="py-1.5 px-2">Confidence</th>
                <th className="py-1.5 px-2">SBA Loan</th>
                <th className="py-1.5 px-2">DSCR</th>
                <th className="py-1.5 pl-2">SBA / Flags</th>
              </tr>
            </thead>
            <tbody>
              {scenarios.map((scn) => (
                <tr key={scn.id} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 pr-3 font-bold text-[#0A1628]">{scn.name}</td>
                  <td className="py-2 px-2 font-mono">{fmtUsd(scn.snapshot.recastSde)}</td>
                  <td className="py-2 px-2 font-mono font-extrabold text-[#0A1628]">
                    {scn.snapshotPending ? 'Open to refresh' : fmtUsd(scn.snapshot.asIsTarget)}
                  </td>
                  <td className="py-2 px-2 font-mono text-slate-600">
                    {fmtUsd(scn.snapshot.asIsLow)}–{fmtUsd(scn.snapshot.asIsHigh)}
                  </td>
                  <td className="py-2 px-2 font-mono">{scn.snapshot.impliedMultiple.toFixed(2)}x</td>
                  <td className="py-2 px-2 font-mono">{scn.snapshot.confidencePct}%</td>
                  <td className="py-2 px-2 font-mono">{fmtUsd(scn.snapshot.sbaLoan90Ltv)}</td>
                  <td className="py-2 px-2 font-mono">{scn.snapshot.dscr.toFixed(2)}x</td>
                  <td className="py-2 pl-2 font-mono">
                    {scn.snapshot.sbaScore}/100 · {scn.snapshot.flaggedCount} flag(s)
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
