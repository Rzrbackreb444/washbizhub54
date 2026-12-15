import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  MapPin,
  Star,
  Target,
} from 'lucide-react';
import BlurredPaywallGate from './BlurredPaywallGate';
import {
  analyzeCompetitorIntelligence,
  type CompetitorIntelligenceInput,
  type CompetitorRadiusBand,
} from '../engines/competitor-intelligence';

export interface CompetitorIntelligencePanelProps {
  input: CompetitorIntelligenceInput;
  unlocked: boolean;
  onUnlockSingleReport: () => void;
  onUnlockMemo: () => void;
  onUnlockPro: () => void;
  onAnalyzeRival?: (rival: {
    id: string;
    name: string;
    address: string;
    distanceMiles: number;
    rating: number | null;
    reviewCount: number | null;
  }) => void;
  testId?: string;
}

type RadiusFilter = 'all' | CompetitorRadiusBand;

function threatTextClass(level: 'High' | 'Moderate' | 'Vulnerable' | 'Unrated'): string {
  if (level === 'Unrated') return 'text-slate-500 font-semibold';
  if (level === 'Vulnerable') return 'text-emerald-700 font-bold';
  if (level === 'Moderate') return 'text-amber-700 font-bold';
  return 'text-rose-700 font-bold';
}

/**
 * Integrated Competitor Intelligence & Review Vulnerability Matrix (Master Algorithms v4.0).
 *  - Free Preview (always visible): 1.5-mi count, avg Google star rating, 1 top complaint theme.
 *  - Paid Unlock ($49 Report / $129 Memo / $149/mo Pro): Full 1/3/5-mile Competitor Threat &
 *    Vulnerability Matrix, 5-theme review sentiment breakdown, parking/visibility gaps,
 *    and specific "How to Beat Them" positioning playbook.
 */
export default function CompetitorIntelligencePanel({
  input,
  unlocked,
  onUnlockSingleReport,
  onUnlockMemo,
  onUnlockPro,
  onAnalyzeRival,
  testId = 'competitor-intelligence-panel',
}: CompetitorIntelligencePanelProps) {
  const [radiusFilter, setRadiusFilter] = useState<RadiusFilter>('all');

  const report = useMemo(
    () => analyzeCompetitorIntelligence(input),
    [
      input.address,
      input.competitorsWithin1_5Miles,
      input.liveCompetitors,
      input.radiusCounts,
      input.renterDensityPercent,
      input.medianHouseholdIncome,
    ]
  );

  const visibleRivals = useMemo(() => {
    if (radiusFilter === 'all') return report.rivals;
    return report.rivals.filter((r) => r.radiusBand === radiusFilter);
  }, [report.rivals, radiusFilter]);

  return (
    <section
      aria-label="Competitor Intelligence and Review Vulnerability Analysis"
      data-testid={testId}
      className="rounded-xl border border-slate-200 bg-white overflow-hidden space-y-0"
    >
      {/* FREE PREVIEW BAND — Always Visible */}
      <div className="p-5 sm:p-6 space-y-4 bg-[#F8FAFC] border-b border-slate-200">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-bold text-[#1B7A78] inline-flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Competitor Intelligence &amp; Review Vulnerability</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>{report.threatTier}</span>
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-[#0A1628]">
              Nearby Rival Weaknesses Around {report.addressLabel}
            </h3>
          </div>
          <span className="text-xs text-slate-500">{report.dataSourceLabel}</span>
        </div>

        {/* 3 Free Preview KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-lg bg-white border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Nearby Competitors (1.5 mi)</div>
            <div
              data-testid="comp-intel-count"
              className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[#0A1628]"
            >
              {report.freePreview.nearbyCount1_5Mi === null ? (
                <span className="text-base font-sans font-semibold text-slate-500">Not scanned</span>
              ) : (
                <>
                  {report.freePreview.nearbyCount1_5Mi}{' '}
                  <span className="text-sm font-sans font-semibold text-slate-500">
                    {report.freePreview.nearbyCount1_5Mi === 1 ? 'store' : 'stores'}
                  </span>
                </>
              )}
            </div>
            <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              {report.radiusCounts
                ? `1 mi: ${report.radiusCounts.within1Mile} · 3 mi: ${report.radiusCounts.within3Miles} · 5 mi: ${report.radiusCounts.within5Miles}`
                : 'Run the live lookup for 1/3/5-mile counts'}
            </div>
          </div>

          <div className="rounded-lg bg-white border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Average Competitor Google Rating</div>
            <div
              data-testid="comp-intel-avg-rating"
              className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-[#0A1628] inline-flex items-center gap-1.5"
            >
              {report.freePreview.avgGoogleRating === null ? (
                <span className="text-base font-sans font-semibold text-slate-500">No ratings yet</span>
              ) : (
                <>
                  <span>{report.freePreview.avgGoogleRating.toFixed(1)}</span>
                  <Star className="w-5 h-5 text-[#C8A661] fill-[#C8A661]" aria-hidden="true" />
                </>
              )}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              {report.freePreview.avgGoogleRating === null
                ? 'From live Google Places ratings'
                : report.freePreview.avgGoogleRating <= 3.7
                  ? 'Weak local standard: ripe for takeover'
                  : 'Established rivals: win on speed & WDF'}
            </div>
          </div>

          <div className="rounded-lg bg-white border border-slate-200 p-4">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
              <span>What To Check In Rival Reviews</span>
            </div>
            <div
              data-testid="comp-intel-top-complaint"
              className="mt-1 text-sm font-extrabold text-[#0A1628] leading-snug"
            >
              {report.freePreview.topComplaintTheme ?? 'Cleanliness and broken machines'}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              The two most common laundromat complaints. Read each rival's 1-3★ reviews to confirm.
            </div>
          </div>
        </div>

        {/* Plain-English Takeaway & Immediate Next Move */}
        <div className="rounded-lg bg-white border border-slate-200 p-4 space-y-2 text-xs leading-relaxed">
          <div>
            <span className="font-bold text-[#1B365D]">What This Means in Plain English: </span>
            <span className="text-slate-700">{report.freePreview.plainEnglishSummary}</span>
          </div>
          <div className="pt-2 border-t border-slate-100">
            <span className="font-bold text-[#0A1628]">Exact Next Move: </span>
            <span className="text-slate-700">{report.freePreview.immediateNextMove}</span>
          </div>
        </div>
      </div>

      {/* PAID UNLOCK BAND — 1/3/5-Mile Competitor Threat & Vulnerability Matrix */}
      <div className="p-5 sm:p-6">
        <BlurredPaywallGate
          unlocked={unlocked}
          eyebrow="Master Algorithms v4.0 · Competitor Intelligence"
          title="Unlock the 1 / 3 / 5-Mile Competitor Threat & Vulnerability Matrix"
          description="Inspect every rival laundromat's Google rating, 5-category negative review breakdown (cleanliness, broken machines, wait times, pricing, staff), storefront parking/visibility gaps, and exact How to Beat Them positioning playbook."
          upgradeCreditNote="100% Upgrade Credit: Apply $49 Report or $129 Memo toward Operator Pro within 30 days."
          minHeightClass="min-h-[380px]"
          actions={[
            {
              label: '$49 Full Report',
              onClick: onUnlockSingleReport,
              variant: 'outline',
            },
            {
              label: '$129 Acquisition Memo',
              onClick: onUnlockMemo,
              variant: 'gold',
            },
            {
              label: '$149/mo Operator Pro',
              onClick: onUnlockPro,
              variant: 'navy',
            },
          ]}
        >
          <div className="space-y-6">
            {/* 1. Review Sentiment Vulnerability Breakdown */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-extrabold text-[#0A1628]">
                  5 Complaint Themes To Check In Rival Reviews
                </h4>
                <span className="text-xs text-slate-500">
                  Typical laundromat complaints, not measured for these rivals
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                {report.sentimentBreakdown.map((cat) => (
                  <div
                    key={cat.id}
                    className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2 flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-bold text-[#0A1628] leading-snug">
                          {cat.label}
                        </span>
                        {cat.negativeSharePct !== null && (
                          <span className="font-mono text-sm font-extrabold tabular-nums text-[#1B365D] shrink-0">
                            {cat.negativeSharePct}%
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        {cat.dominantComplaint}
                      </p>
                    </div>
                    <p className="pt-2 border-t border-slate-200 text-[11px] text-[#0A1628] leading-relaxed">
                      <strong className="text-[#1B7A78]">Beat it:</strong> {cat.howToExploit}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* 2. 1 / 3 / 5-Mile Competitor Threat & Vulnerability Table */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-extrabold text-[#0A1628]">
                    1 / 3 / 5-Mile Competitor Threat &amp; Vulnerability Matrix
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Filter by drive radius to pinpoint each competitor&apos;s parking/visibility gap and winning counter-move.
                  </p>
                </div>

                {/* Interactive Filter Tabs (Allowed by frontend-design) */}
                <div
                  role="tablist"
                  aria-label="Filter competitors by radius"
                  className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
                >
                  {(['all', '1 mi', '3 mi', '5 mi'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={radiusFilter === tab}
                      onClick={() => setRadiusFilter(tab)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        radiusFilter === tab
                          ? 'bg-white text-[#0A1628] shadow-sm'
                          : 'text-slate-600 hover:text-[#0A1628]'
                      }`}
                    >
                      {tab === 'all' ? 'All Radii' : tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-2.5 px-3 font-semibold">Competitor</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Radius</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Rating</th>
                      <th className="py-2.5 px-3 font-semibold">Top Complaint &amp; Parking/Visibility Gap</th>
                      <th className="py-2.5 px-3 font-semibold">How to Beat Them</th>
                      {onAnalyzeRival && (
                        <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                          Grade
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleRivals.length === 0 ? (
                      <tr>
                        <td
                          colSpan={onAnalyzeRival ? 6 : 5}
                          className="py-5 px-4 text-center text-slate-500"
                        >
                          No tracked laundromats strictly inside the {radiusFilter} band. Switch to All Radii to inspect the full trade area.
                        </td>
                      </tr>
                    ) : (
                      visibleRivals.map((rival) => (
                        <tr key={rival.id} className="hover:bg-slate-50/70 align-top">
                          <td className="py-3 px-3 min-w-[170px]">
                            <div className="font-bold text-[#0A1628]">{rival.name}</div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3 h-3 shrink-0 text-slate-400" aria-hidden="true" />
                              <span className="truncate max-w-[200px]">{rival.address}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap text-[#1B365D]">
                            <div>{rival.distanceMiles.toFixed(2)} mi</div>
                            <div className="text-[11px] text-slate-500">{rival.radiusBand}</div>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                            <div className="font-bold text-[#0A1628]">
                              {rival.googleRating !== null
                                ? `${rival.googleRating.toFixed(1)}★ (${rival.reviewCount ?? 0})`
                                : 'No rating'}
                            </div>
                            <div className={`text-[11px] font-sans ${threatTextClass(rival.threatLevel)}`}>
                              {rival.threatLevel}
                            </div>
                          </td>
                          <td className="py-3 px-3 min-w-[220px] space-y-1">
                            <div className="font-semibold text-[#0A1628]">
                              {rival.primaryComplaintTheme}
                            </div>
                            <div className="text-[11px] text-slate-600 leading-relaxed">
                              {rival.visibilityParkingGap}
                            </div>
                          </td>
                          <td className="py-3 px-3 min-w-[220px] text-slate-700 leading-relaxed">
                            {rival.howToBeatThem}
                          </td>
                          {onAnalyzeRival && (
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  onAnalyzeRival({
                                    id: rival.id,
                                    name: rival.name,
                                    address: rival.address,
                                    distanceMiles: rival.distanceMiles,
                                    rating: rival.googleRating,
                                    reviewCount: rival.reviewCount,
                                  })
                                }
                                className="px-2.5 py-1.5 rounded bg-[#0A1628] hover:bg-[#1B365D] text-[#E5C989] text-[11px] font-bold transition-colors whitespace-nowrap"
                              >
                                Grade →
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 3. How to Beat Them — 4-Pillar Positioning Playbook */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                <h4 className="text-sm font-extrabold text-[#0A1628]">
                  How to Beat Them — 4-Pillar Positioning Playbook
                </h4>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {report.howToBeatPlaybook.map((pillar) => (
                  <div
                    key={pillar.id}
                    className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-xs font-bold text-[#1B7A78]">{pillar.pillar}</span>
                      <span className="font-mono text-[11px] font-bold text-[#0A1628] tabular-nums">
                        {pillar.expectedImpact}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-[#0A1628] leading-snug">
                      {pillar.headline}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {pillar.plainEnglishMove}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </BlurredPaywallGate>
      </div>
    </section>
  );
}
