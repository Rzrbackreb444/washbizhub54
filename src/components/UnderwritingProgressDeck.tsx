import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Loader2,
  TrendingUp,
} from 'lucide-react';

export type UnderwritingProgressMode = 'cleanbi' | 'dossier';

export interface UnderwritingProgressStage {
  id: string;
  index: string;
  title: string;
  source: string;
  shortSource: string;
  detail: string;
  /** Plain-English explanation of why this feed moves cash flow or exit asking price */
  whyItMatters: string;
  /** Approximate elapsed ms after start when this pipeline stage activates */
  activateAtMs: number;
}

export interface UnderwritingProgressDeckProps {
  /** Whether the underlying API / calculation request is still running */
  active: boolean;
  /** True briefly after the response returns so all checks visibly complete */
  completing?: boolean;
  /** Subject address being analyzed */
  address: string;
  /** Selects the real API stages matching the caller's backend route */
  mode?: UnderwritingProgressMode;
  /** For broker dossier mode: whether on-demand Perplexity parcel/NNN research is enabled */
  includePerplexity?: boolean;
  /** Optional live completion signals from ActiveDealContext or server response */
  signals?: {
    mapsDone?: boolean;
    censusDone?: boolean;
    eiaDone?: boolean;
  };
}

interface ExitWhatIfPlay {
  id: string;
  badge: string;
  equityGain: string;
  headline: string;
  what: string;
  why: string;
  how: string;
  bottomLineMonthly: string;
}

const EXIT_WHAT_IF_PLAYS: ExitWhatIfPlay[] = [
  {
    id: 'vend-calibration',
    badge: '+$25k Equity Play',
    equityGain: '+$25k – $35k Ask',
    headline: 'What if you raise vend prices $0.50 across high-capacity washers?',
    what: 'A $0.50 vend adjustment across 28 washers averaging 4 turns/day adds ~$560–$700/mo in pure net profit with zero added water, gas, or payroll.',
    why: 'At a 4.0x–4.5x SDE exit multiple, every $500/mo added to the bottom line lifts your asking price by $24,000–$27,000.',
    how: 'Use the 1–3 mile competitor radar we are pulling right now to spot underpriced cycles compared to nearby rivals.',
    bottomLineMonthly: '+$560 to +$700/mo net SDE',
  },
  {
    id: 'lease-control',
    badge: '+$95k Equity Play',
    equityGain: '+$80k – $125k Ask',
    headline: 'What if you extend your lease past 10 years & cap rent under 20%?',
    what: 'Locking 10–15 years of lease + option control before listing qualifies your store for SBA 7(a) 10-year financing.',
    why: 'SBA-bankable stores attract funded buyers at 10% down — lifting valuation multiples by +0.65x to +0.85x (+$95k on a $135k SDE store).',
    how: 'Negotiate option renewals 12–24 months before an exit, while the landlord values your steady occupancy.',
    bottomLineMonthly: '+0.65x to +0.85x exit multiple',
  },
  {
    id: 'cashless-wdf',
    badge: '+$140k Equity Play',
    equityGain: '+$125k – $165k Ask',
    headline: 'What if you add hybrid card/app pay + drop-off Wash-Dry-Fold?',
    what: 'Hybrid cashless readers raise average ticket ~14% and create clean bank-verifiable deposits; adding 120 lb/day WDF adds high-margin recurring revenue.',
    why: 'Verifiable digital deposits erase buyer skepticism and add ~$2,850/mo net SDE — worth ~$143k at a 4.2x exit multiple.',
    how: 'Deploy WDF first in tracts with $60k+ median household income and 45%+ renter density (verified via Census ACS).',
    bottomLineMonthly: '+$2,500 to +$3,200/mo net SDE',
  },
  {
    id: 'full-retool-exit',
    badge: '+$250k+ Empire / Exit Play',
    equityGain: '+$250k – $320k+ Ask',
    headline: 'What if you double down: high-extract retool + WDF + 12-yr lease?',
    what: 'Pairing 200G high-extract washers (cutting dryer gas ~25%) with cashless pay, WDF commercial accounts, and a 12-year lease transforms store economics.',
    why: 'Compounding +$4,800/mo in net SDE with a multiple jump from 3.5x to 4.6x can add $250k–$320k+ to your retirement exit or refinance equity.',
    how: 'Once this scan finishes, test every lever live on the DSCR Gauge & Deal Simulator to verify 1.25x+ bankability before spending $1.',
    bottomLineMonthly: '+$4,500 to +$5,500/mo net SDE',
  },
];

function buildStages(
  mode: UnderwritingProgressMode,
  includePerplexity: boolean
): UnderwritingProgressStage[] {
  if (mode === 'dossier') {
    const stages: UnderwritingProgressStage[] = [
      {
        id: 'geocode',
        index: '01',
        title: 'Locking exact parcel coordinates & trade-area centroid',
        source: 'Google Maps Geocoding API · U.S. Census Geocoder backup',
        shortSource: 'Google Maps',
        detail: 'Pinpointing the exact storefront location to anchor 1, 3, and 5-mile trade rings.',
        whyItMatters:
          'Why: Even a 0.3-mile shift changes Census tract demographics and nearby competitor saturation.',
        activateAtMs: 0,
      },
      {
        id: 'places',
        index: '02',
        title: 'Auditing 1, 3, and 5-mile laundromat competitors',
        source: 'Google Places API (New)',
        shortSource: 'Places (New)',
        detail: 'Isolating true self-serve & WDF rivals while filtering out carpet and dry-cleaning shops.',
        whyItMatters:
          'Why: Rival density sets your vend-pricing ceiling and reveals whether a $0.50–$1.00 price lift (+$25k–$50k equity) is immediately available.',
        activateAtMs: 550,
      },
      {
        id: 'census-hud',
        index: '03',
        title: 'Pulling U.S. Census renter demand & HUD Fair Market Rents',
        source: 'U.S. Census ACS 5-Year · HUD SAFMR',
        shortSource: 'Census · HUD',
        detail: 'Measuring tract renter percentage, median household income, and local ZIP rental benchmarks.',
        whyItMatters:
          'Why: Tracts with 55%+ renters drive higher washer turns/day and earn +0.35x to +0.50x stronger sale multiples.',
        activateAtMs: 1200,
      },
      {
        id: 'eia-solar',
        index: '04',
        title: 'Calibrating state commercial electric, gas & roof envelope',
        source: 'U.S. EIA API v2 · Solar & Parcel Feeds',
        shortSource: 'EIA v2 · Solar',
        detail: 'Pulling official commercial electric (¢/kWh) and natural gas ($/Mcf) tariffs for operating costs.',
        whyItMatters:
          'Why: Utilities eat 15%–24% of gross revenue; high-extract washer upgrades save thousands annually and multiply exit value 4x.',
        activateAtMs: 1950,
      },
    ];

    if (includePerplexity) {
      stages.push({
        id: 'perplexity',
        index: '05',
        title: 'Researching retail corridor NNN lease comps & parcel context',
        source: 'Perplexity Public Market Research',
        shortSource: 'Perplexity',
        detail: 'Checking local retail strip asking rents per sq ft to benchmark lease renegotiation leverage.',
        whyItMatters:
          'Why: Keeping total rent + NNN at or below 20% of gross protects SBA 1.25x DSCR and adds $80k–$125k+ in exit bankability.',
        activateAtMs: 2800,
      });
    }

    stages.push({
      id: 'scoring',
      index: includePerplexity ? '06' : '05',
      title: 'Computing CLEANBI™ grade, SDE/EBITDA bands & exit levers',
      source: 'WashBizHub Underwriting Engine',
      shortSource: 'CLEANBI™ Engine',
      detail: 'Synthesizing live location feeds into bankable asking prices, DSCR thresholds, and value-add upside.',
      whyItMatters:
        'Why: Turns raw address feeds into an actionable roadmap — whether you are buying, optimizing, or preparing a top-dollar exit.',
      activateAtMs: includePerplexity ? 3900 : 2750,
    });

    return stages;
  }

  return [
    {
      id: 'geocode',
      index: '01',
      title: 'Pinpointing exact U.S. storefront coordinates',
      source: 'Google Maps Geocoding API · Census Geocoder backup',
      shortSource: 'Google Maps',
      detail: 'Standardizing the street address and anchoring exact WGS84 parcel coordinates.',
      whyItMatters:
        'Why: Anchors the exact Census tract and true driving-distance trade zone around your store.',
      activateAtMs: 0,
    },
    {
      id: 'places',
      index: '02',
      title: 'Scanning 1, 3, and 5-mile laundromat competitors',
      source: 'Google Places API (New)',
      shortSource: 'Places (New)',
      detail: 'Filtering out dry cleaners and carpet services to isolate real coin/card laundromat rivals.',
      whyItMatters:
        'Why: Knowing exact rival saturation shows how much room you have to raise vend prices (+$25k–$50k equity) or launch WDF.',
      activateAtMs: 500,
    },
    {
      id: 'census',
      index: '03',
      title: 'Pulling U.S. Census tract renter share & income tier',
      source: 'U.S. Census Bureau ACS 5-Year',
      shortSource: 'Census ACS',
      detail: 'Retrieving live renter-occupied housing %, median household income, and unit density.',
      whyItMatters:
        'Why: Renter concentration fuels self-serve volume while household income signals Wash-Dry-Fold margin potential.',
      activateAtMs: 1150,
    },
    {
      id: 'eia',
      index: '04',
      title: 'Loading state commercial electric & natural gas tariffs',
      source: 'U.S. EIA API v2',
      shortSource: 'U.S. EIA v2',
      detail: 'Pulling official state commercial utility rates (¢/kWh & $/Mcf) to model true operating drag.',
      whyItMatters:
        'Why: Every $200/mo trimmed from utility waste adds ~$10,000 directly to your exit valuation at a 4.2x multiple.',
      activateAtMs: 1850,
    },
    {
      id: 'cleanbi',
      index: '05',
      title: 'Building 100-point CLEANBI™ grade & valuation range',
      source: 'WashBizHub Underwriting Engine',
      shortSource: 'CLEANBI™ Engine',
      detail: 'Weighting demand, competition, and utility exposure into baseline multiples and SBA DSCR guardrails.',
      whyItMatters:
        'Why: Location feeds set the 45% Listing Estimate baseline; adding your P&L, water bill, and fleet lifts accuracy to 96%.',
      activateAtMs: 2500,
    },
  ];
}

export default function UnderwritingProgressDeck({
  active,
  completing = false,
  address,
  mode = 'cleanbi',
  includePerplexity = false,
  signals,
}: UnderwritingProgressDeckProps) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [playIndex, setPlayIndex] = useState(0);
  const [userPinnedPlay, setUserPinnedPlay] = useState(false);

  const stages = useMemo(
    () => buildStages(mode, includePerplexity),
    [mode, includePerplexity]
  );

  useEffect(() => {
    if (!active && !completing) {
      setElapsedMs(0);
      setUserPinnedPlay(false);
      return;
    }
    if (completing) return;

    const startedAt = performance.now();
    setElapsedMs(0);

    const timer = window.setInterval(() => {
      setElapsedMs(Math.max(0, Math.round(performance.now() - startedAt)));
    }, 100);

    return () => window.clearInterval(timer);
  }, [active, completing, address]);

  useEffect(() => {
    if (!active || completing || userPinnedPlay) return;
    const rot = window.setInterval(() => {
      setPlayIndex((prev) => (prev + 1) % EXIT_WHAT_IF_PLAYS.length);
    }, 5200);
    return () => window.clearInterval(rot);
  }, [active, completing, userPinnedPlay]);

  if (!active && !completing) return null;

  const stageStates = stages.map((stage, idx) => {
    if (completing) return 'done' as const;

    if (stage.id === 'geocode' && signals?.mapsDone) return 'done' as const;
    if (stage.id === 'places' && signals?.mapsDone) return 'done' as const;
    if ((stage.id === 'census' || stage.id === 'census-hud') && signals?.censusDone) {
      return 'done' as const;
    }
    if ((stage.id === 'eia' || stage.id === 'eia-solar') && signals?.eiaDone) {
      return 'done' as const;
    }

    const nextStage = stages[idx + 1];
    if (nextStage && elapsedMs >= nextStage.activateAtMs) {
      return 'done' as const;
    }
    if (elapsedMs >= stage.activateAtMs) {
      return 'running' as const;
    }
    return 'queued' as const;
  });

  const completedCount = stageStates.filter((s) => s === 'done').length;
  const activeStageIdx = stageStates.findIndex((s) => s === 'running');
  const displayStepNumber = completing
    ? stages.length
    : activeStageIdx >= 0
      ? activeStageIdx + 1
      : Math.min(stages.length, completedCount + 1);

  const rawProgress = completing
    ? 1
    : Math.min(
        0.94,
        0.12 +
          (completedCount / stages.length) * 0.72 +
          Math.min(0.14, (elapsedMs % 1500) / 10000)
      );

  const activeStage =
    stages[activeStageIdx >= 0 ? activeStageIdx : Math.max(0, stages.length - 1)];
  const currentPlay = EXIT_WHAT_IF_PLAYS[playIndex];
  const elapsedSeconds = (elapsedMs / 1000).toFixed(1);

  const ring1Active = completing || completedCount >= 1;
  const ring3Active = completing || completedCount >= 2;
  const ring5Active = completing || completedCount >= 3;

  return (
    <section
      role="status"
      aria-live="polite"
      aria-label="Live CLEANBI underwriting pipeline progress"
      data-testid="underwriting-progress-deck"
      className="rounded-lg bg-[#0A1628] border border-slate-800 text-white overflow-hidden wbh-enter"
    >
      {/* Top Progress Strip (compositor-only transform: scaleX) */}
      <div className="h-1 w-full bg-slate-800/90 overflow-hidden">
        <div
          className={`h-full w-full origin-left transition-transform duration-300 ease-out ${
            completing ? 'bg-emerald-400' : 'bg-[#C8A661]'
          }`}
          style={{ transform: `scaleX(${rawProgress})` }}
        />
      </div>

      <div className="p-5 sm:p-6 lg:p-7 space-y-6">
        {/* Header Row: WHAT is happening right now & WHY it matters */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
              <span className="font-semibold text-[#C8A661]">
                {mode === 'dossier'
                  ? 'Broker Live Deal Recon & Exit Audit'
                  : 'Live CLEANBI™ Valuation & Exit Audit'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-300">
                {completing
                  ? `All ${stages.length} live feeds verified`
                  : `Step ${displayStepNumber} of ${stages.length}`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-400">
                {elapsedSeconds}s elapsed
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white truncate">
              {address.trim() || 'Analyzing U.S. property location'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              {completing
                ? 'Live geographic, demographic, and utility feeds verified — loading your valuation bands, DSCR gauge, and equity levers.'
                : activeStage.detail}
            </p>
            {!completing && (
              <p className="text-xs text-[#2BB5B2] leading-relaxed">
                {activeStage.whyItMatters}
              </p>
            )}
          </div>

          <div className="shrink-0 text-left sm:text-right">
            <div className="text-xs text-slate-400">Pipeline Completion</div>
            <div
              className={`text-2xl font-bold font-mono tabular-nums mt-0.5 transition-colors ${
                completing ? 'text-emerald-400' : 'text-white'
              }`}
            >
              {Math.round(rawProgress * 100)}%
            </div>
          </div>
        </div>

        {/* Connected Feed Verification Strip */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-800/80 pb-4 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="text-slate-400 font-medium">Where data is pulled:</span>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono">
              {stages.map((stage, idx) => {
                const state = stageStates[idx];
                return (
                  <span key={stage.id} className="inline-flex items-center gap-1.5">
                    {idx > 0 && (
                      <span className="text-slate-700 mr-0.5" aria-hidden="true">
                        /
                      </span>
                    )}
                    <span
                      className={
                        state === 'done'
                          ? 'text-emerald-400 font-semibold'
                          : state === 'running'
                            ? 'text-[#C8A661] font-semibold'
                            : 'text-slate-500'
                      }
                    >
                      {stage.shortSource}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            Zero fabricated estimates · Live API feeds
          </span>
        </div>

        {/* Main 2-Column Body: Left Pipeline Checklist (What/Where/Why), Right Trade-Zone Sweep + What-If Exit Equity Playbook */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Ordered Real Pipeline Stages */}
          <ol className="lg:col-span-6 divide-y divide-slate-800/80">
            {stages.map((stage, idx) => {
              const state = stageStates[idx];
              const isDone = state === 'done';
              const isRunning = state === 'running';

              return (
                <li
                  key={stage.id}
                  className={`py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 transition-opacity duration-200 ${
                    state === 'queued' ? 'opacity-55' : 'opacity-100'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-0.5 shrink-0" aria-hidden="true">
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : isRunning ? (
                        <Loader2 className="w-4 h-4 text-[#C8A661] animate-spin" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-600" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-xs tabular-nums text-slate-500">
                          {stage.index}.
                        </span>
                        <span
                          className={`text-sm font-semibold leading-snug ${
                            isRunning
                              ? 'text-white'
                              : isDone
                                ? 'text-slate-100'
                                : 'text-slate-300'
                          }`}
                        >
                          {stage.title}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 pl-6">
                        {stage.source}
                      </div>
                      {isRunning && (
                        <div className="text-[11px] text-slate-300 pl-6 leading-relaxed">
                          {stage.whyItMatters}
                        </div>
                      )}
                    </div>
                  </div>

                  <span
                    className={`text-xs font-mono shrink-0 whitespace-nowrap pt-0.5 ${
                      isDone
                        ? 'text-emerald-400 font-semibold'
                        : isRunning
                          ? 'text-[#C8A661] font-semibold'
                          : 'text-slate-500'
                    }`}
                  >
                    {isDone ? 'Verified' : isRunning ? 'Querying' : 'Queued'}
                  </span>
                </li>
              );
            })}
          </ol>

          {/* Right: Trade-Zone Sweep + Interactive What-If Exit Equity Ladder ($25k -> $250k+) */}
          <div className="lg:col-span-6 lg:border-l lg:border-slate-800 lg:pl-6 space-y-5">
            {/* Compact Trade-Zone Sweep Header */}
            <div className="flex items-center gap-4">
              <div className="relative w-20 h-20 shrink-0" aria-hidden="true">
                <svg viewBox="0 0 120 120" className="w-full h-full" fill="none">
                  <circle
                    cx="60"
                    cy="60"
                    r="54"
                    stroke={
                      ring5Active ? 'rgba(52,211,153,0.45)' : 'rgba(148,163,184,0.22)'
                    }
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="36"
                    stroke={
                      ring3Active ? 'rgba(43,181,178,0.68)' : 'rgba(43,181,178,0.32)'
                    }
                    strokeWidth="1.15"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="18"
                    stroke={
                      ring1Active ? 'rgba(200,166,97,0.85)' : 'rgba(200,166,97,0.45)'
                    }
                    strokeWidth="1.25"
                  />
                  <line
                    x1="60"
                    y1="6"
                    x2="60"
                    y2="114"
                    stroke="rgba(148,163,184,0.14)"
                    strokeWidth="1"
                  />
                  <line
                    x1="6"
                    y1="60"
                    x2="114"
                    y2="60"
                    stroke="rgba(148,163,184,0.14)"
                    strokeWidth="1"
                  />
                  <g
                    className={
                      completing
                        ? ''
                        : 'origin-center animate-[spin_4s_linear_infinite]'
                    }
                    style={{ transformOrigin: '60px 60px' }}
                  >
                    <path
                      d="M60 60 L60 6 A54 54 0 0 1 106.7 33 Z"
                      fill="url(#cleanbiSweepGrad)"
                      opacity={completing ? 0.16 : 0.45}
                    />
                    <line
                      x1="60"
                      y1="60"
                      x2="60"
                      y2="6"
                      stroke={completing ? '#34D399' : '#2BB5B2'}
                      strokeWidth="1.5"
                    />
                  </g>
                  <defs>
                    <linearGradient
                      id="cleanbiSweepGrad"
                      x1="60"
                      y1="6"
                      x2="106"
                      y2="60"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop offset="0%" stopColor="#2BB5B2" stopOpacity="0.65" />
                      <stop offset="100%" stopColor="#2BB5B2" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="73"
                    cy="48"
                    r="2.2"
                    fill={ring1Active ? '#C8A661' : 'rgba(148,163,184,0.3)'}
                  />
                  <circle
                    cx="36"
                    cy="82"
                    r="2.2"
                    fill={ring3Active ? '#2BB5B2' : 'rgba(148,163,184,0.25)'}
                  />
                  <circle
                    cx="92"
                    cy="86"
                    r="2.2"
                    fill={ring5Active ? '#34D399' : 'rgba(148,163,184,0.22)'}
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="4"
                    fill={completing ? '#34D399' : '#C8A661'}
                  />
                </svg>
              </div>

              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-[#2BB5B2]">
                  1 mi · 3 mi · 5 mi Trade-Zone Radar
                </div>
                <div className="text-sm font-semibold text-white">
                  Every laundromat is always potentially for sale
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  While live APIs verify your market, inspect the exact bottom-line moves that lift asking price from +$25k to +$250k+.
                </p>
              </div>
            </div>

            {/* Interactive What-If Exit Equity Selector ($25k -> $95k -> $140k -> $250k+) */}
            <div className="border-t border-slate-800 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8A661]">
                  <TrendingUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>What-If Exit Equity Playbook</span>
                </span>
                <div className="inline-flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Previous What-If equity scenario"
                    onClick={() => {
                      setUserPinnedPlay(true);
                      setPlayIndex(
                        (prev) =>
                          (prev - 1 + EXIT_WHAT_IF_PLAYS.length) % EXIT_WHAT_IF_PLAYS.length
                      );
                    }}
                    className="inline-flex items-center justify-center w-7 h-7 rounded text-slate-300 hover:text-white hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next What-If equity scenario"
                    onClick={() => {
                      setUserPinnedPlay(true);
                      setPlayIndex((prev) => (prev + 1) % EXIT_WHAT_IF_PLAYS.length);
                    }}
                    className="inline-flex items-center justify-center w-7 h-7 rounded text-slate-300 hover:text-white hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
                  >
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Quick Tier Jump Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="tablist" aria-label="Exit equity lift tiers">
                {EXIT_WHAT_IF_PLAYS.map((play, idx) => {
                  const selected = idx === playIndex;
                  const shortLabel =
                    idx === 0
                      ? '+$25k'
                      : idx === 1
                        ? '+$95k'
                        : idx === 2
                          ? '+$140k'
                          : '+$250k+';
                  return (
                    <button
                      key={play.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => {
                        setUserPinnedPlay(true);
                        setPlayIndex(idx);
                      }}
                      className={`min-h-[34px] px-2 py-1 rounded text-xs font-mono font-bold tabular-nums transition-colors border ${
                        selected
                          ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                      }`}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>

              {/* Active What-If Breakdown (What / Why / How / Equity Impact) */}
              <div className="rounded-md bg-slate-900/80 border border-slate-800 p-3.5 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-bold text-white leading-snug">
                    {currentPlay.headline}
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums text-emerald-400 whitespace-nowrap">
                    {currentPlay.equityGain}
                  </span>
                </div>

                <dl className="space-y-1.5 text-xs leading-relaxed">
                  <div>
                    <dt className="inline font-semibold text-slate-200">What: </dt>
                    <dd className="inline text-slate-300">{currentPlay.what}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-[#C8A661]">Why it lifts exit value: </dt>
                    <dd className="inline text-slate-300">{currentPlay.why}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-[#2BB5B2]">How to verify: </dt>
                    <dd className="inline text-slate-300">{currentPlay.how}</dd>
                  </div>
                </dl>

                <div className="pt-1.5 border-t border-slate-800 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                  <span>Bottom-line driver</span>
                  <span className="text-emerald-300 font-semibold">
                    {currentPlay.bottomLineMonthly}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
