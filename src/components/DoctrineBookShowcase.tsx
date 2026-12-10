import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  FileDown,
  Layers,
  RotateCcw,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  LARRY_LARSEN_ENDORSEMENT,
  SCORE_NAME,
} from '../config/brand-constants';
import {
  CLEANBI_SCORECARD_DOWNLOAD_FILENAME,
  CLEANBI_SCORECARD_FREE_PDF_URL,
  DEFAULT_DOCTRINE_RATINGS,
  DOCTRINE_2026_BENCHMARKS,
  DOCTRINE_APPENDICES,
  DOCTRINE_BOOK_COVER_URL,
  DOCTRINE_CLEANBI_RUBRIC,
  DOCTRINE_COMMANDMENTS,
  DOCTRINE_EDITION,
  DOCTRINE_GRADE_BANDS,
  DOCTRINE_LAUNCH_PHASES,
  DOCTRINE_LEASE_RED_FLAG_TIERS,
  DOCTRINE_PARTS,
  DOCTRINE_SCORECARD_PRESETS,
  calculateDoctrineCleanbiScore,
  evaluateDoctrineLeaseChecklist,
  findWeakestCleanbiFactor,
  type DoctrineCleanbiLetter,
} from '../config/laundromat-doctrine';

type DoctrineExplorerTab = 'chapters' | 'rubric' | 'lease' | 'commandments' | 'launch';

interface DoctrineBookShowcaseProps {
  onScoreFree: () => void;
  onNavigate: (path: string) => void;
  embedded?: boolean;
}

const EXPLORER_TABS: readonly {
  id: DoctrineExplorerTab;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'chapters', label: '25 Chapters', shortLabel: 'Chapters' },
  { id: 'rubric', label: 'Score a Site', shortLabel: 'Score Site' },
  { id: 'lease', label: 'Lease Red Flags', shortLabel: 'Lease Flags' },
  { id: 'commandments', label: '12 Commandments', shortLabel: '12 Rules' },
  { id: 'launch', label: '100-Day Plan', shortLabel: '100-Day' },
];

export default function DoctrineBookShowcase({
  onScoreFree,
  onNavigate,
  embedded = false,
}: DoctrineBookShowcaseProps) {
  const [activeTab, setActiveTab] = useState<DoctrineExplorerTab>('chapters');
  const [activePartIndex, setActivePartIndex] = useState<number>(0);
  const [scorecardRatings, setScorecardRatings] = useState<Record<DoctrineCleanbiLetter, number>>(
    () => ({ ...DEFAULT_DOCTRINE_RATINGS })
  );
  const [flaggedLeaseIds, setFlaggedLeaseIds] = useState<string[]>([]);

  const selectedPart = DOCTRINE_PARTS[activePartIndex] ?? DOCTRINE_PARTS[0];

  const liveScorecard = useMemo(
    () => calculateDoctrineCleanbiScore(scorecardRatings),
    [scorecardRatings]
  );
  const weakestFactor = useMemo(
    () => findWeakestCleanbiFactor(scorecardRatings),
    [scorecardRatings]
  );
  const leaseAudit = useMemo(
    () => evaluateDoctrineLeaseChecklist(flaggedLeaseIds),
    [flaggedLeaseIds]
  );

  function toggleLeaseFlag(id: string) {
    setFlaggedLeaseIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function gradeToneClasses(grade: 'A' | 'B' | 'C' | 'Pass'): string {
    if (grade === 'A') return 'bg-emerald-50 border-emerald-300 text-emerald-900';
    if (grade === 'B') return 'bg-sky-50 border-sky-300 text-[#0A1628]';
    if (grade === 'C') return 'bg-amber-50 border-amber-300 text-amber-950';
    return 'bg-red-50 border-red-300 text-red-950';
  }

  return (
    <section
      id="the-laundromat-doctrine"
      aria-labelledby="doctrine-book-heading"
      className={embedded ? 'bg-white' : 'bg-white border-b border-slate-200/80'}
    >
      <div
        className={
          embedded
            ? 'p-5 sm:p-7 space-y-8'
            : 'max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 space-y-12'
        }
      >
        {/* Top Row: Official 2:3 Book Cover + Edition Overview & Endorsement */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left Column: True 2:3 Official Book Cover Presentation */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-xl bg-[#0A1628] border border-slate-800 p-6 sm:p-8 flex flex-col items-center">
              <div className="w-full max-w-[280px] sm:max-w-[300px] aspect-[2/3] rounded-md overflow-hidden shadow-[0_24px_48px_-14px_rgba(0,0,0,0.75)] ring-1 ring-white/15 bg-[#121212]">
                <img
                  src={DOCTRINE_BOOK_COVER_URL}
                  alt="The Laundromat Doctrine: How to Buy, Build, Run and Sell a Profitable Laundromat Business — Revised and Expanded Edition by Nicholas Kremers with Lawrence Laundromat Larry Larsen"
                  width={1600}
                  height={2400}
                  loading="lazy"
                  className="w-full h-full object-cover object-center block"
                />
              </div>

              <div className="w-full mt-6 pt-5 border-t border-white/10 space-y-1.5 text-center">
                <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#C8A661] font-bold">
                  {DOCTRINE_EDITION.tagline}
                </div>
                <div className="text-xs text-white font-semibold">
                  {DOCTRINE_EDITION.edition}
                </div>
                <div className="text-xs text-slate-300">
                  {DOCTRINE_EDITION.pageCount} Pages &middot; {DOCTRINE_EDITION.chapterCount} Chapters &middot; {DOCTRINE_EDITION.appendixCount} Appendices
                </div>
                <div className="text-[11px] text-slate-400">
                  {DOCTRINE_EDITION.chartsLabel} &middot; {DOCTRINE_EDITION.workbooksLabel}
                </div>
              </div>
            </div>

            {/* 2026 Industry Data Strip cited inside the Revised Edition */}
            <div className="grid grid-cols-2 gap-3">
              {DOCTRINE_2026_BENCHMARKS.map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3.5 py-3"
                >
                  <div className="font-mono text-lg font-extrabold text-[#0A1628] tabular-nums leading-tight">
                    {stat.metric}
                  </div>
                  <div className="text-xs font-semibold text-slate-700 mt-0.5 leading-snug">
                    {stat.label}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{stat.source}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Title, First Law Pull-Quote, Takeaways, CTAs & Larry Endorsement */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#C8A661]">
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{DOCTRINE_EDITION.heritage}</span>
              </div>
              <h2
                id="doctrine-book-heading"
                className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0A1628] leading-[1.12] [text-wrap:balance]"
              >
                {DOCTRINE_EDITION.title}:{' '}
                <span className="text-[#1D3461]">{DOCTRINE_EDITION.subtitle}</span>
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                By <strong className="text-[#0A1628]">{DOCTRINE_EDITION.authors}</strong> ({DOCTRINE_EDITION.publisher}). Built on 2026 industry data, this 312-page field manual documents the exact {SCORE_NAME}™ scoring rubric, lease-negotiation red flags, water-bill revenue checks, and operating systems powering WashBizHub.
              </p>
            </div>

            {/* The First Law Pull-Quote from the Book */}
            <div className="border-l-4 border-[#C8A661] bg-[#F8FAFC] px-5 py-4 rounded-r-lg">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#1D3461] font-bold">
                The First Law of The Laundromat Doctrine
              </div>
              <p className="mt-1 text-base sm:text-lg font-bold text-[#0A1628] leading-snug">
                &ldquo;{DOCTRINE_EDITION.firstLawQuote}&rdquo;
              </p>
            </div>

            {/* 6 Core Operator Outcomes from the Back Cover */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                What You Will Master Inside the {DOCTRINE_EDITION.pageCount}-Page Edition
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm text-slate-700">
                {DOCTRINE_EDITION.backCoverBullets.map((bullet) => (
                  <li key={bullet} className="flex items-start gap-2.5">
                    <Check
                      className="w-4 h-4 text-[#2BB5B2] mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="leading-snug">{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Primary Free Tool CTA + Platform Links */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href={CLEANBI_SCORECARD_FREE_PDF_URL}
                download={CLEANBI_SCORECARD_DOWNLOAD_FILENAME}
                data-testid="doctrine-free-scorecard-download"
                className="min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#1D3461] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap transition-colors shadow-xs"
              >
                <FileDown className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
                <span>Free {SCORE_NAME}™ Scorecard (PDF)</span>
              </a>
              <button
                type="button"
                onClick={onScoreFree}
                className="min-h-[44px] px-4 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <span>Score an Address Live</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/templates')}
                className="min-h-[44px] px-4 py-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <span>Operator Workbooks</span>
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Free 1-page printable field scorecard directly from Chapter 4 ({DOCTRINE_EDITION.formatsLabel}).
            </p>

            {/* Co-Author / Industry Endorsement */}
            <div className="pt-5 border-t border-slate-200 space-y-2">
              <blockquote className="text-sm sm:text-base font-medium text-[#0A1628] leading-relaxed">
                &ldquo;{LARRY_LARSEN_ENDORSEMENT.quote}&rdquo;
              </blockquote>
              <div className="text-xs text-slate-600">
                <strong className="text-[#0A1628] font-bold">
                  {LARRY_LARSEN_ENDORSEMENT.author}
                </strong>{' '}
                &middot; {LARRY_LARSEN_ENDORSEMENT.attribution}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Interactive Explorer: Look Inside The Laundromat Doctrine */}
        <div
          className="rounded-xl border border-slate-200 bg-[#F8FAFC] overflow-hidden"
          data-testid="doctrine-look-inside"
        >
          <div className="bg-[#0A1628] text-white px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                Look Inside the Revised &amp; Expanded Edition
              </div>
              <h3 className="text-base sm:text-lg font-bold text-white mt-0.5">
                Explore the Framework Inside the Book
              </h3>
            </div>

            <div
              role="tablist"
              aria-label="Look Inside The Laundromat Doctrine sections"
              className="flex flex-wrap lg:flex-nowrap gap-1.5 shrink-0"
            >
              {EXPLORER_TABS.map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`doctrine-tab-${tab.id}`}
                    aria-selected={isSelected}
                    aria-controls={`doctrine-panel-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#C8A661] text-[#0A1628] font-bold'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20 hover:text-white'
                    }`}
                  >
                    <span className="hidden sm:inline">{tab.label}</span>
                    <span className="sm:hidden">{tab.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-5 sm:p-6 bg-white">
            {/* TAB 1: 25 CHAPTERS ACROSS 5 PARTS */}
            {activeTab === 'chapters' && (
              <div
                role="tabpanel"
                id="doctrine-panel-chapters"
                aria-labelledby="doctrine-tab-chapters"
                className="space-y-5"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Part Selector Rail */}
                  <div className="lg:col-span-5 space-y-2" aria-label="Book parts">
                    {DOCTRINE_PARTS.map((part, idx) => {
                      const active = idx === activePartIndex;
                      const firstCh = part.chapters[0]?.number ?? 1;
                      const lastCh = part.chapters[part.chapters.length - 1]?.number ?? 1;
                      return (
                        <button
                          key={part.numeral}
                          type="button"
                          onClick={() => setActivePartIndex(idx)}
                          aria-pressed={active}
                          className={`w-full text-left px-4 py-3 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                            active
                              ? 'bg-[#0A1628] text-white border-[#0A1628]'
                              : 'bg-[#F8FAFC] text-[#0A1628] border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="min-w-0">
                            <div
                              className={`text-[11px] font-mono font-bold uppercase tracking-wider ${
                                active ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                              }`}
                            >
                              Part {part.numeral} &middot; Ch. {firstCh}–{lastCh}
                            </div>
                            <div className="text-sm font-bold truncate mt-0.5">{part.title}</div>
                          </div>
                          <span
                            className={`text-xs font-mono shrink-0 ${
                              active ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {part.chapters.length} ch.
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Part Chapters Detail */}
                  <div className="lg:col-span-7 rounded-lg border border-slate-200 bg-[#F8FAFC] p-5 space-y-4">
                    <div className="space-y-1 border-b border-slate-200 pb-3.5">
                      <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-[#1D3461]">
                        <Layers className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                        <span>
                          Part {selectedPart.numeral} &middot; {selectedPart.title}
                        </span>
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {selectedPart.summary}
                      </p>
                    </div>

                    <ol className="divide-y divide-slate-200 bg-white rounded-md border border-slate-200">
                      {selectedPart.chapters.map((chapter) => (
                        <li
                          key={chapter.number}
                          className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
                        >
                          <div className="flex items-baseline gap-3 min-w-0">
                            <span className="font-mono text-xs font-bold text-[#C8A661] shrink-0 tabular-nums">
                              CH {String(chapter.number).padStart(2, '0')}
                            </span>
                            <span className="font-semibold text-[#0A1628] leading-snug">
                              {chapter.title}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: INTERACTIVE CHAPTER 4 CLEANBI 100-POINT FIELD SCORECARD */}
            {activeTab === 'rubric' && (
              <div
                role="tabpanel"
                id="doctrine-panel-rubric"
                aria-labelledby="doctrine-tab-rubric"
                className="space-y-6"
              >
                {/* Live Score Banner + Presets */}
                <div className="rounded-lg border border-slate-200 bg-[#0A1628] text-white p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  <div className="space-y-1.5 max-w-xl">
                    <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                      <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Chapter 4 · Interactive 100-Point Field Scorecard</span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      Rate any prospective laundromat 0–10 on each factor after a weeknight 6–10 p.m. and Saturday morning audit (<span className="font-mono text-white">points = weight &times; score &divide; 10</span>).
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1.5">
                      {DOCTRINE_SCORECARD_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setScorecardRatings({ ...preset.ratings })}
                          className="min-h-[32px] px-3 py-1 rounded bg-white/10 hover:bg-white/20 text-xs font-semibold text-slate-100 transition-colors"
                        >
                          {preset.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setScorecardRatings({ ...DEFAULT_DOCTRINE_RATINGS })}
                        className="min-h-[32px] px-2.5 py-1 rounded border border-white/20 hover:bg-white/10 text-xs text-slate-300 inline-flex items-center gap-1 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-4 shrink-0">
                    <div
                      data-testid="doctrine-live-score-box"
                      className={`rounded-lg border px-4 py-3 min-w-[175px] ${gradeToneClasses(
                        liveScorecard.grade
                      )}`}
                    >
                      <div className="text-[11px] font-mono uppercase font-bold tracking-wider opacity-80">
                        Live Chapter 4 Score
                      </div>
                      <div className="flex items-baseline gap-2 mt-0.5">
                        <span className="font-mono text-2xl font-extrabold tabular-nums">
                          {liveScorecard.totalPoints.toFixed(1)}
                        </span>
                        <span className="font-mono text-xs font-bold opacity-75">/ 100</span>
                        <span className="ml-auto font-mono text-sm font-extrabold">
                          {liveScorecard.grade === 'Pass' ? 'PASS' : `Grade ${liveScorecard.grade}`}
                        </span>
                      </div>
                      <div className="text-[11px] font-medium mt-1 leading-snug">
                        {liveScorecard.verdict}
                      </div>
                    </div>

                    <a
                      href={CLEANBI_SCORECARD_FREE_PDF_URL}
                      download={CLEANBI_SCORECARD_DOWNLOAD_FILENAME}
                      className="min-h-[42px] px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Print 1-Page PDF</span>
                    </a>
                  </div>
                </div>

                {/* Weakest Factor Negotiation Callout */}
                <div
                  data-testid="doctrine-weakest-callout"
                  className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950"
                >
                  <div>
                    <strong className="font-bold">
                      #1 Weak Spot to Negotiate: {weakestFactor.factor.letter} — {weakestFactor.factor.label}
                    </strong>{' '}
                    ({weakestFactor.earnedPoints.toFixed(1)} / {weakestFactor.factor.weight} pts · losing{' '}
                    <span className="font-mono font-bold">{weakestFactor.lostPoints.toFixed(1)} pts</span>).{' '}
                    <span>Target standard: {weakestFactor.factor.fieldStandard}.</span>
                  </div>
                </div>

                {/* 7 Interactive Weighted Factor Sliders */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {DOCTRINE_CLEANBI_RUBRIC.map((factor) => {
                    const rating = scorecardRatings[factor.letter] ?? 0;
                    const earned = Math.round(((factor.weight * rating) / 10) * 10) / 10;
                    const sliderId = `doctrine-slider-${factor.letter}`;
                    return (
                      <div
                        key={factor.letter}
                        className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <label
                            htmlFor={sliderId}
                            className="flex items-center gap-2.5 cursor-pointer"
                          >
                            <span className="w-7 h-7 rounded bg-[#0A1628] text-[#C8A661] font-mono text-sm font-extrabold flex items-center justify-center shrink-0">
                              {factor.letter}
                            </span>
                            <span className="text-sm font-bold text-[#0A1628]">
                              {factor.label}
                            </span>
                          </label>
                          <div className="text-right font-mono tabular-nums">
                            <span className="text-sm font-extrabold text-[#0A1628]">
                              {earned.toFixed(1)}
                            </span>
                            <span className="text-xs text-slate-500"> / {factor.weight} pts</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <input
                            id={sliderId}
                            type="range"
                            min={0}
                            max={10}
                            step={0.5}
                            value={rating}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              setScorecardRatings((prev) => ({
                                ...prev,
                                [factor.letter]: next,
                              }));
                            }}
                            aria-label={`${factor.label} rating from 0 to 10 (weight ${factor.weight} points)`}
                            className="w-full accent-[#1D3461] cursor-pointer h-2"
                          />
                          <span className="font-mono text-xs font-bold text-[#1D3461] tabular-nums w-12 text-right shrink-0">
                            {rating.toFixed(1)}/10
                          </span>
                        </div>

                        <div className="text-xs font-semibold text-[#0A1628]">
                          {factor.fieldStandard}
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {factor.verifyHow}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Grade Threshold Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  {DOCTRINE_GRADE_BANDS.map((band) => {
                    const isCurrent = band.grade === liveScorecard.grade;
                    return (
                      <div
                        key={band.grade}
                        className={`rounded-lg border px-3.5 py-3 transition-all ${band.accent} ${
                          isCurrent ? 'ring-2 ring-[#0A1628] shadow-xs' : 'opacity-80'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-base font-extrabold">
                            {band.grade === 'Pass' ? 'Pass' : `Grade ${band.grade}`}
                          </span>
                          <span className="font-mono text-xs font-bold tabular-nums">
                            {band.range}
                          </span>
                        </div>
                        <p className="text-xs mt-1 leading-snug">{band.verdict}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 3: APPENDIX C — LARRY'S 5-TIER LEASE RED-FLAG SCREENER */}
            {activeTab === 'lease' && (
              <div
                role="tabpanel"
                id="doctrine-panel-lease"
                aria-labelledby="doctrine-tab-lease"
                className="space-y-6"
              >
                {/* Live Lease Risk Verdict Header */}
                <div
                  data-testid="doctrine-lease-verdict"
                  className={`rounded-lg border p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    leaseAudit.dealKillerCount > 0
                      ? 'bg-red-50 border-red-300 text-red-950'
                      : leaseAudit.flaggedCount > 0
                        ? 'bg-amber-50 border-amber-300 text-amber-950'
                        : 'bg-[#F8FAFC] border-slate-200 text-[#0A1628]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider font-bold">
                      {leaseAudit.dealKillerCount > 0 ? (
                        <ShieldAlert className="w-4 h-4 text-red-700" aria-hidden="true" />
                      ) : leaseAudit.flaggedCount > 0 ? (
                        <AlertTriangle className="w-4 h-4 text-amber-700" aria-hidden="true" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                      )}
                      <span>Appendix C · Larry&rsquo;s 5-Tier Lease Red-Flag Screener</span>
                    </div>
                    <h4 className="text-base sm:text-lg font-extrabold">{leaseAudit.status}</h4>
                    <p className="text-xs sm:text-sm opacity-90">{leaseAudit.summary}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right font-mono">
                      <div className="text-lg font-extrabold tabular-nums">
                        {leaseAudit.flaggedCount} / 15
                      </div>
                      <div className="text-[11px] opacity-75">Clauses Flagged</div>
                    </div>
                    {leaseAudit.flaggedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setFlaggedLeaseIds([])}
                        className="min-h-[38px] px-3 py-1.5 rounded-md border border-current/25 bg-white/80 hover:bg-white text-xs font-bold inline-flex items-center gap-1 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 5-Tier Interactive Clause Checklist */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {DOCTRINE_LEASE_RED_FLAG_TIERS.map((tierGroup) => (
                    <div
                      key={tierGroup.tier}
                      className={`rounded-lg border p-4 space-y-3 ${
                        tierGroup.tier === 1
                          ? 'border-red-200 bg-red-50/30 lg:col-span-2'
                          : 'border-slate-200 bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                        <span className="text-xs font-mono font-extrabold uppercase tracking-wider text-[#0A1628]">
                          {tierGroup.label}
                        </span>
                        <span
                          className={`text-[11px] font-mono font-bold ${
                            tierGroup.tier === 1 ? 'text-red-700' : 'text-slate-600'
                          }`}
                        >
                          {tierGroup.severity}
                        </span>
                      </div>

                      <div
                        className={
                          tierGroup.tier === 1
                            ? 'grid grid-cols-1 md:grid-cols-3 gap-2.5'
                            : 'space-y-2'
                        }
                      >
                        {tierGroup.items.map((item) => {
                          const checked = flaggedLeaseIds.includes(item.id);
                          return (
                            <label
                              key={item.id}
                              className={`flex items-start gap-2.5 p-2.5 rounded-md border cursor-pointer transition-colors ${
                                checked
                                  ? tierGroup.tier === 1
                                    ? 'bg-red-100/70 border-red-400'
                                    : 'bg-amber-50 border-amber-400'
                                  : 'bg-white border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleLeaseFlag(item.id)}
                                className="mt-0.5 h-4 w-4 accent-[#0A1628] shrink-0"
                              />
                              <span className="text-xs space-y-0.5 leading-snug">
                                <span className="font-semibold text-[#0A1628] block">
                                  {item.clause}
                                </span>
                                <span className="text-slate-600 block">{item.whyItHurts}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Generated Landlord Counter-Clauses for Checked Flags */}
                {leaseAudit.flaggedItems.length > 0 && (
                  <div
                    data-testid="doctrine-lease-counter-clauses"
                    className="rounded-lg border border-[#0A1628]/20 bg-[#0A1628] text-white p-5 space-y-3"
                  >
                    <div className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                      Negotiation Playbook &middot; Counter-Clauses to Demand Before Signing LOI
                    </div>
                    <ol className="space-y-2.5 text-xs">
                      {leaseAudit.flaggedItems.map((item, idx) => (
                        <li
                          key={item.id}
                          className="rounded-md bg-white/5 border border-white/10 p-3 space-y-1"
                        >
                          <div className="font-bold text-white">
                            <span className="font-mono text-[#C8A661] mr-2">
                              T{item.tier} #{idx + 1}
                            </span>
                            {item.clause}
                          </div>
                          <div className="text-slate-200 leading-relaxed">
                            <strong className="text-[#2BB5B2]">Demand:</strong> {item.counterClause}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: 12 DOCTRINE COMMANDMENTS */}
            {activeTab === 'commandments' && (
              <div
                role="tabpanel"
                id="doctrine-panel-commandments"
                aria-labelledby="doctrine-tab-commandments"
                className="space-y-4"
              >
                <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#1D3461] font-bold">
                  <ShieldCheck className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                  <span>The Twelve Commandments of Laundromat Operations</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {DOCTRINE_COMMANDMENTS.map((item) => (
                    <div
                      key={item.number}
                      className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 space-y-1.5"
                    >
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#C8A661] tabular-nums">
                          {String(item.number).padStart(2, '0')}
                        </span>
                        <h4 className="text-sm font-bold text-[#0A1628] leading-snug">
                          {item.title}
                        </h4>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.rule}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 4: 100-DAY LAUNCH PLAN & 8 APPENDICES */}
            {activeTab === 'launch' && (
              <div
                role="tabpanel"
                id="doctrine-panel-launch"
                aria-labelledby="doctrine-tab-launch"
                className="space-y-6"
              >
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
                    <Calendar className="w-4 h-4" aria-hidden="true" />
                    <span>The 100-Day Launch &amp; Acquisition Roadmap</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {DOCTRINE_LAUNCH_PHASES.map((phase) => (
                      <div
                        key={phase.days}
                        className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 space-y-2.5"
                      >
                        <div>
                          <div className="font-mono text-xs font-extrabold text-[#C8A661]">
                            {phase.days}
                          </div>
                          <h4 className="text-sm font-bold text-[#0A1628] mt-0.5 leading-snug">
                            {phase.title}
                          </h4>
                        </div>
                        <ul className="space-y-1.5 text-xs text-slate-600">
                          {phase.deliverables.map((step) => (
                            <li key={step} className="flex items-start gap-1.5">
                              <Check
                                className="w-3.5 h-3.5 text-[#2BB5B2] mt-0.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="leading-snug">{step}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 pt-4 border-t border-slate-200">
                  <div className="text-xs font-mono uppercase tracking-wider text-[#1D3461] font-bold">
                    Eight Included Appendices (A–H)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {DOCTRINE_APPENDICES.map((appendix) => (
                      <div
                        key={appendix.code}
                        className="rounded-md border border-slate-200 bg-white px-3.5 py-2.5"
                      >
                        <div className="text-xs font-bold text-[#0A1628]">
                          <span className="font-mono text-[#C8A661] mr-1.5">
                            App. {appendix.code}
                          </span>
                          {appendix.title}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{appendix.focus}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
