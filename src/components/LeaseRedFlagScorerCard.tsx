import { AlertTriangle, CheckCircle2, FileWarning, Scale } from 'lucide-react';
import type {
  AssignmentClauseRisk,
  DemolitionClauseRisk,
  LeaseRedFlagResult,
} from '../engines/lease-scorer';

interface LeaseRedFlagScorerCardProps {
  realEstateIncluded: boolean;
  annualEscalatorPercent: number;
  onAnnualEscalatorChange: (val: number) => void;
  assignmentClause: AssignmentClauseRisk;
  onAssignmentClauseChange: (val: AssignmentClauseRisk) => void;
  demolitionClause: DemolitionClauseRisk;
  onDemolitionClauseChange: (val: DemolitionClauseRisk) => void;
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
  result,
}: LeaseRedFlagScorerCardProps) {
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

  return (
    <section
      aria-label="Lease Red-Flag Scorer"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      <div className="px-4 py-3 bg-[#1B365D] text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-[#2BB3A3]" aria-hidden="true" />
          <h3 className="text-sm font-bold">Lease Red-Flag Scorer</h3>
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
                Assignment Clause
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
                Demolition Clause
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
                <option value="active_demo_clause">Active Demo Clause</option>
              </select>
            </label>
          </div>
        )}

        {/* Score Bar & Summary */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#1B365D]">
              SBA Lease Bankability Score
            </span>
            <span className={`font-mono font-bold tabular-nums ${scoreColor}`}>
              {result.score} / 100 · {result.redFlagCount} Red Flag{result.redFlagCount === 1 ? '' : 's'}
            </span>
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
        </div>

        {/* 5 Clause Checks */}
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
          {result.checks.map((chk) => (
            <div key={chk.id} className="p-3 bg-white space-y-1">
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
                <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-600 shrink-0">
                  {chk.points}/{chk.maxPoints}
                </span>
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
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
