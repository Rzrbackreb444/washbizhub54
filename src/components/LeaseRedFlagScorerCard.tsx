import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileDown,
  FileWarning,
  Scale,
} from 'lucide-react';
import {
  buildLeaseRedlineDocument,
  type AssignmentClauseRisk,
  type CamPassThroughRisk,
  type DemolitionClauseRisk,
  type HvacRoofLiabilityRisk,
  type LeaseRedFlagResult,
  type PersonalGuaranteeRisk,
} from '../engines/lease-scorer';
import AnalysisExportModal from './AnalysisExportModal';
import type { AnalysisExportDocument } from '../lib/analysisExportEngine';

interface LeaseRedFlagScorerCardProps {
  realEstateIncluded: boolean;
  annualEscalatorPercent: number;
  onAnnualEscalatorChange: (val: number) => void;
  assignmentClause: AssignmentClauseRisk;
  onAssignmentClauseChange: (val: AssignmentClauseRisk) => void;
  demolitionClause: DemolitionClauseRisk;
  onDemolitionClauseChange: (val: DemolitionClauseRisk) => void;
  camPassThroughRisk?: CamPassThroughRisk;
  onCamPassThroughChange?: (val: CamPassThroughRisk) => void;
  hvacRoofLiability?: HvacRoofLiabilityRisk;
  onHvacRoofLiabilityChange?: (val: HvacRoofLiabilityRisk) => void;
  personalGuaranteeRisk?: PersonalGuaranteeRisk;
  onPersonalGuaranteeChange?: (val: PersonalGuaranteeRisk) => void;
  propertyAddress?: string;
  result: LeaseRedFlagResult;
}

export default function LeaseRedFlagScorerCard({
  realEstateIncluded,
  annualEscalatorPercent,
  onAnnualEscalatorChange,
  assignmentClause,
  onAssignmentClauseChange,
  demolitionClause,
  onDemolitionClauseChange,
  camPassThroughRisk,
  onCamPassThroughChange,
  hvacRoofLiability,
  onHvacRoofLiabilityChange,
  personalGuaranteeRisk,
  onPersonalGuaranteeChange,
  propertyAddress = 'Subject Commercial Laundromat',
  result,
}: LeaseRedFlagScorerCardProps) {
  const [exportModalOpen, setExportModalOpen] = useState(false);

  // Defensive: a stale/partial result shape must degrade to zero clause checks
  // instead of throwing "reading 'checks'" during render.
  const leaseChecks = Array.isArray(result?.checks) ? result.checks : [];

  const verdictTone =
    result.verdict === 'SBA Bankable'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : result.verdict === 'Negotiate Before LOI'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-red-50 text-red-800 border-red-200';

  const scoreColor =
    result.score >= 80
      ? 'text-emerald-700'
      : result.score >= 55
        ? 'text-amber-700'
        : 'text-red-700';

  function handleDownloadRedlinePack() {
    const content = buildLeaseRedlineDocument(result, propertyAddress);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `washbizhub-lease-redline-pack-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  return (
    <section
      aria-label="Lease Red-Flag Scorer"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      <div className="px-4 py-3 bg-[#1B365D] text-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
          <h3 className="text-sm font-bold">Institutional Lease Red-Flag &amp; Haircut Scorer</h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-bold tabular-nums text-white">
            {result.score}/100
          </span>
          <span
            className={`text-[11px] font-bold px-2 py-0.5 rounded border ${verdictTone}`}
          >
            {result.verdict}
          </span>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Interactive Clause Inputs (when Leased) */}
        {!realEstateIncluded && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pb-3 border-b border-slate-100">
            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold text-slate-600">
                Annual Escalator (%)
              </span>
              <input
                type="number"
                min={0}
                max={12}
                step={0.5}
                value={annualEscalatorPercent}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  onAnnualEscalatorChange(Number.isFinite(n) && n >= 0 ? n : 0);
                }}
                className="w-full min-h-[40px] lg:min-h-[34px] px-2.5 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
              />
            </label>

            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold text-slate-600">
                Assignment / Sublet Clause
              </span>
              <select
                value={assignmentClause}
                onChange={(e) =>
                  onAssignmentClauseChange(e.target.value as AssignmentClauseRisk)
                }
                className="w-full min-h-[40px] lg:min-h-[34px] px-2 py-1 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
              >
                <option value="clear_assignable">Clear Assignable</option>
                <option value="landlord_consent_required">Consent Required</option>
                <option value="restrictive_or_recapture">Recapture / Restrictive</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold text-slate-600">
                Demolition / Relocation
              </span>
              <select
                value={demolitionClause}
                onChange={(e) =>
                  onDemolitionClauseChange(e.target.value as DemolitionClauseRisk)
                }
                className="w-full min-h-[40px] lg:min-h-[34px] px-2 py-1 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
              >
                <option value="none">None</option>
                <option value="long_notice_buyout">Notice + Buyout</option>
                <option value="active_demo_clause">Active Demo / Relocate</option>
              </select>
            </label>

            {onCamPassThroughChange && (
              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  CAM / NNN Cap
                </span>
                <select
                  value={camPassThroughRisk ?? 'gross_or_capped_5pct'}
                  onChange={(e) =>
                    onCamPassThroughChange(e.target.value as CamPassThroughRisk)
                  }
                  className="w-full min-h-[40px] lg:min-h-[34px] px-2 py-1 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                >
                  <option value="gross_or_capped_5pct">Capped &le;5%/yr or Gross</option>
                  <option value="uncapped_controllable_cam">Uncapped Controllable CAM</option>
                  <option value="uncapped_with_capital_passthrough">Uncapped + Capital Pass-Thru</option>
                </select>
              </label>
            )}

            {onHvacRoofLiabilityChange && (
              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  HVAC / Roof Liability
                </span>
                <select
                  value={hvacRoofLiability ?? 'landlord_structural'}
                  onChange={(e) =>
                    onHvacRoofLiabilityChange(e.target.value as HvacRoofLiabilityRisk)
                  }
                  className="w-full min-h-[40px] lg:min-h-[34px] px-2 py-1 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                >
                  <option value="landlord_structural">Landlord Structural / Roof</option>
                  <option value="tenant_capped_annual">Tenant Capped Repair</option>
                  <option value="tenant_full_replacement">Tenant Full Roof &amp; HVAC</option>
                </select>
              </label>
            )}

            {onPersonalGuaranteeChange && (
              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  Personal Guarantee
                </span>
                <select
                  value={personalGuaranteeRisk ?? 'burn_off_24mo'}
                  onChange={(e) =>
                    onPersonalGuaranteeChange(e.target.value as PersonalGuaranteeRisk)
                  }
                  className="w-full min-h-[40px] lg:min-h-[34px] px-2 py-1 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#2BB3A3]"
                >
                  <option value="burn_off_24mo">24-Mo Burn-Off &amp; Release</option>
                  <option value="good_guy_limited">Rolling / Good-Guy Cap</option>
                  <option value="uncapped_full_term">Uncapped Full-Term PG</option>
                </select>
              </label>
            )}
          </div>
        )}

        {/* Score Bar, Dollar Haircut Summary & Download Redline CTA */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#1B365D]">
              SBA Lease Bankability &amp; Valuation Haircut
            </span>
            <div className="flex items-center gap-3 font-mono font-bold tabular-nums">
              <span className={scoreColor}>
                {result.score} / 100 · {result.redFlagCount} Red Flag{result.redFlagCount === 1 ? '' : 's'}
              </span>
              {result.totalLeaseHaircutUsd > 0 && (
                <span className="text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded">
                  -${result.totalLeaseHaircutUsd.toLocaleString('en-US')} Haircut
                </span>
              )}
            </div>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full transition-all duration-200"
              style={{
                width: `${result.score}%`,
                backgroundColor:
                  result.score >= 80
                    ? '#059669'
                    : result.score >= 55
                      ? '#D97706'
                      : '#DC2626',
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              data-testid="lease-scorer-export-analysis-btn"
              onClick={() => setExportModalOpen(true)}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1B365D] hover:bg-[#132542] text-white text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5 text-[#2BB3A3]" aria-hidden="true" />
              <span>Export Lease Analysis</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadRedlinePack}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[#0A1628] text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#1B7A78]" aria-hidden="true" />
              <span>Redline Pack (.txt)</span>
            </button>
          </div>
        </div>

        {/* All Clause Checks with Dollar Haircuts + Redline Language */}
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
          {leaseChecks.map((chk) => (
            <div key={chk.id} className="p-3 bg-white space-y-1.5">
              <div className="flex items-start justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[#1B365D]">
                  {chk.status === 'pass' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                  ) : chk.status === 'caution' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                  ) : (
                    <FileWarning className="w-3.5 h-3.5 text-red-600 shrink-0" aria-hidden="true" />
                  )}
                  <span>{chk.label}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] tabular-nums">
                  {chk.dollarHaircutUsd > 0 && (
                    <span className="font-bold text-red-700">
                      -${chk.dollarHaircutUsd.toLocaleString('en-US')}
                    </span>
                  )}
                  <span className="font-semibold text-slate-600">
                    {chk.points}/{chk.maxPoints}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                <span className="font-medium text-slate-700">{chk.reading}</span>
                <span
                  className={`font-semibold uppercase ${
                    chk.status === 'pass'
                      ? 'text-emerald-700'
                      : chk.status === 'caution'
                        ? 'text-amber-700'
                        : 'text-red-700'
                  }`}
                >
                  {chk.status.replace('_', ' ')}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {chk.negotiationPrompt}
              </p>
              {chk.status !== 'pass' && (
                <div className="rounded bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[11px] text-slate-700">
                  <span className="font-bold text-[#0A1628]">Redline Rider: </span>
                  <span className="italic">“{chk.redlineClause}”</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <AnalysisExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        document={
          {
            theme: 'lease_audit',
            kicker: 'Institutional Lease Red-Flag & Bankability Analysis',
            title: propertyAddress,
            subtitle: realEstateIncluded
              ? 'Fee-simple real estate included — zero third-party landlord lease termination risk.'
              : `Leased facility audit with ${annualEscalatorPercent}% annual escalator across ${leaseChecks.length} SBA bankability clauses.`,
            filenameSlug: `lease-red-flag-analysis-${propertyAddress}`,
            heroScore: {
              value: `${result.score}/100`,
              caption: 'SBA Lease Score',
              sublabel: result.verdict,
              tone:
                result.verdict === 'SBA Bankable'
                  ? 'positive'
                  : result.verdict === 'Negotiate Before LOI'
                    ? 'warning'
                    : 'danger',
            },
            verdict: {
              label: `Lease Verdict: ${result.verdict}`,
              summary:
                result.totalLeaseHaircutUsd > 0
                  ? `Identified ${result.redFlagCount} material lease risk${
                      result.redFlagCount === 1 ? '' : 's'
                    } representing an estimated -$${result.totalLeaseHaircutUsd.toLocaleString(
                      'en-US'
                    )} valuation haircut unless corrected via landlord redlines.`
                  : 'Lease terms satisfy SBA 7(a) bankability thresholds with zero valuation haircut applied.',
              nextMove:
                result.redFlagCount > 0
                  ? 'Present the redline riders below to the seller and landlord as an explicit LOI contingency.'
                  : 'Proceed to landlord estoppel and assignment execution alongside SBA underwriting.',
              tone:
                result.verdict === 'SBA Bankable'
                  ? 'positive'
                  : result.verdict === 'Negotiate Before LOI'
                    ? 'warning'
                    : 'danger',
            },
            kpis: [
              {
                label: 'Bankability Score',
                value: `${result.score} / 100`,
                tone:
                  result.score >= 80 ? 'positive' : result.score >= 55 ? 'warning' : 'danger',
              },
              {
                label: 'Red Flags Detected',
                value: String(result.redFlagCount),
                tone: result.redFlagCount === 0 ? 'positive' : 'danger',
              },
              {
                label: 'Valuation Haircut',
                value:
                  result.totalLeaseHaircutUsd > 0
                    ? `-$${result.totalLeaseHaircutUsd.toLocaleString('en-US')}`
                    : '$0',
                tone: result.totalLeaseHaircutUsd > 0 ? 'danger' : 'positive',
              },
              {
                label: 'Annual Escalator',
                value: realEstateIncluded ? 'Owned RE' : `${annualEscalatorPercent.toFixed(1)}%`,
                subtext: realEstateIncluded ? 'No landlord rent' : 'Target <=3.0%/yr',
              },
            ],
            bars: leaseChecks.map((chk) => ({
              label: chk.label,
              valueLabel: `${chk.points}/${chk.maxPoints} pts`,
              percent: chk.maxPoints > 0 ? (chk.points / chk.maxPoints) * 100 : 100,
              note: chk.reading,
              tone:
                chk.status === 'pass'
                  ? 'positive'
                  : chk.status === 'caution'
                    ? 'warning'
                    : 'danger',
            })),
            sections: [
              {
                type: 'table',
                title: 'Clause Audit & Recommended Redline Language',
                columns: ['Clause', 'Status', 'Haircut', 'Recommended Action / Rider'],
                rows: leaseChecks.map((chk) => [
                  chk.label,
                  chk.status.replace('_', ' ').toUpperCase(),
                  chk.dollarHaircutUsd > 0
                    ? `-$${chk.dollarHaircutUsd.toLocaleString('en-US')}`
                    : '$0',
                  chk.status !== 'pass' ? chk.redlineClause : chk.negotiationPrompt,
                ]),
              },
            ],
          } satisfies AnalysisExportDocument
        }
      />
    </section>
  );
}
