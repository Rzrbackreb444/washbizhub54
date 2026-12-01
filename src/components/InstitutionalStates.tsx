import type { ReactNode } from 'react';
import { ArrowRight, Check, TrendingUp } from 'lucide-react';

export type EmptyStateSchematic =
  | 'storefront'
  | 'radar'
  | 'fleet'
  | 'pipeline'
  | 'buyers'
  | 'dossier'
  | 'mail'
  | 'editorial';

export interface EmptyStateAction {
  label: string;
  onClick: () => void;
  icon?: ReactNode;
}

export interface EmptyStateFramework {
  what: string;
  why: string;
  where?: string;
  how: string;
}

export interface WhatIfEquityStep {
  move: string;
  bottomLineImpact: string;
  exitEquityLift: string;
  onTry?: () => void;
}

export interface InstitutionalEmptyStateProps {
  schematic: EmptyStateSchematic;
  eyebrow?: string;
  title: string;
  description: string;
  /** Structured What / Why / Where / How operator guidance */
  framework?: EmptyStateFramework;
  /** Concrete "$25k -> $250k+" What-If exit & equity scenarios tied to this workspace */
  whatIfScenarios?: WhatIfEquityStep[];
  hints?: string[];
  primaryAction?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  tone?: 'light' | 'dark';
  layout?: 'centered' | 'horizontal';
  compact?: boolean;
  testId?: string;
}

function ArchitecturalSchematic({
  variant,
  tone,
}: {
  variant: EmptyStateSchematic;
  tone: 'light' | 'dark';
}) {
  const strokePrimary = tone === 'dark' ? '#CBD5E1' : '#0A1628';
  const strokeMuted = tone === 'dark' ? 'rgba(148,163,184,0.3)' : 'rgba(15,23,42,0.16)';
  const strokeTeal = '#2BB5B2';
  const strokeGold = '#C8A661';
  const fillSoft = tone === 'dark' ? 'rgba(15,23,42,0.75)' : 'rgba(248,250,252,0.95)';

  return (
    <svg
      viewBox="0 0 96 72"
      className="w-24 h-[72px] shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="4"
        y="4"
        width="88"
        height="64"
        rx="6"
        fill={fillSoft}
        stroke={strokeMuted}
        strokeWidth="1"
      />
      <path
        d="M4 18H92M26 4V68M70 4V68"
        stroke={strokeMuted}
        strokeWidth="0.75"
        strokeDasharray="2 3"
        opacity="0.7"
      />

      {variant === 'storefront' && (
        <>
          <path
            d="M20 56V26L48 16L76 26V56"
            stroke={strokePrimary}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <line x1="16" y1="56" x2="80" y2="56" stroke={strokePrimary} strokeWidth="1.5" />
          <rect x="28" y="32" width="14" height="16" rx="2" stroke={strokeTeal} strokeWidth="1.4" />
          <circle cx="35" cy="41" r="4" stroke={strokeTeal} strokeWidth="1.25" />
          <rect x="46" y="32" width="14" height="16" rx="2" stroke={strokeTeal} strokeWidth="1.4" />
          <circle cx="53" cy="41" r="4" stroke={strokeTeal} strokeWidth="1.25" />
          <rect x="64" y="36" width="8" height="20" stroke={strokeGold} strokeWidth="1.4" />
          <circle cx="48" cy="23" r="2.2" fill={strokeGold} />
        </>
      )}

      {variant === 'radar' && (
        <>
          <circle cx="48" cy="36" r="24" stroke={strokeMuted} strokeWidth="1" strokeDasharray="3 3" />
          <circle cx="48" cy="36" r="16" stroke={strokeTeal} strokeWidth="1.25" opacity="0.7" />
          <circle cx="48" cy="36" r="8" stroke={strokeGold} strokeWidth="1.4" />
          <line x1="48" y1="10" x2="48" y2="62" stroke={strokeMuted} strokeWidth="1" />
          <line x1="22" y1="36" x2="74" y2="36" stroke={strokeMuted} strokeWidth="1" />
          <circle cx="48" cy="36" r="3" fill={strokeGold} />
          <circle cx="62" cy="26" r="2.5" fill={strokeTeal} />
          <circle cx="34" cy="45" r="2.2" fill={strokeTeal} opacity="0.75" />
        </>
      )}

      {variant === 'fleet' && (
        <>
          {[20, 40, 60].map((x, idx) => (
            <g key={x}>
              <rect
                x={x}
                y="19"
                width="16"
                height="36"
                rx="2.5"
                stroke={idx === 1 ? strokeGold : strokePrimary}
                strokeWidth="1.4"
              />
              <line x1={x} y1="27" x2={x + 16} y2="27" stroke={strokeMuted} strokeWidth="1" />
              <circle
                cx={x + 8}
                cy="40"
                r="5"
                stroke={idx === 1 ? strokeGold : strokeTeal}
                strokeWidth="1.4"
              />
              <circle cx={x + 8} cy="40" r="2" stroke={strokeMuted} strokeWidth="1" />
              <rect x={x + 3} y="22" width="4" height="2" rx="0.5" fill={strokeTeal} />
            </g>
          ))}
        </>
      )}

      {variant === 'pipeline' && (
        <>
          <line x1="18" y1="54" x2="78" y2="54" stroke={strokePrimary} strokeWidth="1.4" />
          <rect x="22" y="40" width="10" height="14" rx="1.5" stroke={strokePrimary} strokeWidth="1.3" />
          <rect x="37" y="31" width="10" height="23" rx="1.5" stroke={strokeTeal} strokeWidth="1.4" />
          <rect x="52" y="24" width="10" height="30" rx="1.5" stroke={strokeTeal} strokeWidth="1.4" />
          <rect x="67" y="16" width="10" height="38" rx="1.5" stroke={strokeGold} strokeWidth="1.5" />
          <path
            d="M27 36L42 27L57 20L72 12"
            stroke={strokeGold}
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}

      {variant === 'buyers' && (
        <>
          <circle cx="32" cy="30" r="7" stroke={strokePrimary} strokeWidth="1.4" />
          <path
            d="M20 53C20 46.5 25.4 42 32 42C38.6 42 44 46.5 44 53"
            stroke={strokePrimary}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <circle cx="64" cy="27" r="5.5" stroke={strokeTeal} strokeWidth="1.4" />
          <path
            d="M54 47C54 41.8 58.5 38 64 38C69.5 38 74 41.8 74 47"
            stroke={strokeTeal}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path
            d="M42 32H55"
            stroke={strokeGold}
            strokeWidth="1.4"
            strokeDasharray="2.5 2"
          />
          <circle cx="48.5" cy="32" r="2.2" fill={strokeGold} />
        </>
      )}

      {variant === 'dossier' && (
        <>
          <path
            d="M28 14H56L68 26V58H28V14Z"
            stroke={strokePrimary}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M56 14V26H68" stroke={strokePrimary} strokeWidth="1.4" strokeLinejoin="round" />
          <line x1="35" y1="33" x2="60" y2="33" stroke={strokeGold} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="35" y1="41" x2="60" y2="41" stroke={strokeMuted} strokeWidth="1.3" strokeLinecap="round" />
          <line x1="35" y1="48" x2="51" y2="48" stroke={strokeTeal} strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="38" cy="23" r="3" stroke={strokeTeal} strokeWidth="1.3" />
        </>
      )}

      {variant === 'mail' && (
        <>
          <rect x="20" y="21" width="56" height="32" rx="3" stroke={strokePrimary} strokeWidth="1.5" />
          <path
            d="M21 23L48 41L75 23"
            stroke={strokeGold}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <line x1="28" y1="46" x2="42" y2="46" stroke={strokeTeal} strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="67" cy="46" r="2.2" fill={strokeTeal} />
        </>
      )}

      {variant === 'editorial' && (
        <>
          <rect x="18" y="15" width="60" height="42" rx="2.5" stroke={strokePrimary} strokeWidth="1.5" />
          <line x1="25" y1="24" x2="71" y2="24" stroke={strokeGold} strokeWidth="1.8" strokeLinecap="round" />
          <rect x="25" y="30" width="20" height="20" rx="1.5" stroke={strokeTeal} strokeWidth="1.3" />
          <line x1="51" y1="32" x2="71" y2="32" stroke={strokeMuted} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="51" y1="39" x2="68" y2="39" stroke={strokeMuted} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="51" y1="46" x2="64" y2="46" stroke={strokeMuted} strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

function FrameworkBriefGrid({
  framework,
  isDark,
}: {
  framework: EmptyStateFramework;
  isDark: boolean;
}) {
  const items = [
    { key: 'What this unlocks', text: framework.what, accent: isDark ? 'text-[#2BB5B2]' : 'text-[#0F766E]' },
    { key: 'Why it moves equity', text: framework.why, accent: isDark ? 'text-[#C8A661]' : 'text-[#9A7A3A]' },
    ...(framework.where
      ? [{ key: 'Where to look', text: framework.where, accent: isDark ? 'text-slate-200' : 'text-[#1B365D]' }]
      : []),
    { key: 'How to start', text: framework.how, accent: isDark ? 'text-emerald-300' : 'text-emerald-700' },
  ];

  return (
    <dl
      className={`mt-5 pt-4 border-t grid grid-cols-1 ${
        items.length === 4 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
      } gap-3.5 text-left text-xs ${
        isDark ? 'border-slate-800' : 'border-slate-100'
      }`}
    >
      {items.map((item) => (
        <div key={item.key} className="space-y-0.5">
          <dt className={`font-semibold ${item.accent}`}>{item.key}</dt>
          <dd className={isDark ? 'text-slate-300 leading-relaxed' : 'text-slate-600 leading-relaxed'}>
            {item.text}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function WhatIfEquityStrip({
  scenarios,
  isDark,
}: {
  scenarios: WhatIfEquityStep[];
  isDark: boolean;
}) {
  return (
    <div
      className={`mt-5 pt-4 border-t text-left space-y-2.5 ${
        isDark ? 'border-slate-800' : 'border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span
          className={`inline-flex items-center gap-1.5 font-semibold ${
            isDark ? 'text-[#C8A661]' : 'text-[#1B365D]'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>What-If Exit Equity Ladder (Every store is always potentially for sale)</span>
        </span>
        <span className="font-mono text-[11px] text-slate-400">
          4.0x–4.6x SDE Exit Benchmark
        </span>
      </div>

      <div
        className={`grid grid-cols-1 ${
          scenarios.length === 1
            ? 'md:grid-cols-1'
            : scenarios.length === 2
              ? 'md:grid-cols-2'
              : 'md:grid-cols-3'
        } divide-y md:divide-y-0 md:divide-x rounded-md border overflow-hidden ${
          isDark
            ? 'border-slate-800 divide-slate-800 bg-[#0A1628]'
            : 'border-slate-200 divide-slate-200 bg-[#F8FAFC]'
        }`}
      >
        {scenarios.map((sc) => (
          <div key={sc.move} className="p-3.5 flex flex-col justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <span
                  className={`font-mono text-sm font-extrabold tabular-nums ${
                    isDark ? 'text-emerald-400' : 'text-emerald-700'
                  }`}
                >
                  {sc.exitEquityLift}
                </span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {sc.bottomLineImpact}
                </span>
              </div>
              <p
                className={`text-xs leading-relaxed ${
                  isDark ? 'text-slate-200' : 'text-slate-700'
                }`}
              >
                {sc.move}
              </p>
            </div>
            {sc.onTry && (
              <button
                type="button"
                onClick={sc.onTry}
                className={`self-start text-[11px] font-semibold inline-flex items-center gap-1 underline underline-offset-2 ${
                  isDark
                    ? 'text-[#2BB5B2] hover:text-white'
                    : 'text-[#1B365D] hover:text-emerald-700'
                }`}
              >
                <span>Model this move live</span>
                <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function InstitutionalEmptyState({
  schematic,
  eyebrow,
  title,
  description,
  framework,
  whatIfScenarios,
  hints,
  primaryAction,
  secondaryAction,
  tone = 'light',
  layout = 'centered',
  compact = false,
  testId,
}: InstitutionalEmptyStateProps) {
  const isDark = tone === 'dark';

  const wrapperCls = isDark
    ? 'border border-slate-800 rounded-lg bg-[#0F172A] text-white'
    : 'border border-slate-200 rounded-lg bg-white text-[#0A1628]';

  const padCls = compact ? 'p-5 sm:p-6' : 'p-6 sm:p-8';

  if (layout === 'horizontal') {
    return (
      <div
        data-testid={testId}
        className={`${wrapperCls} ${padCls} wbh-enter space-y-0`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 min-w-0">
            <ArchitecturalSchematic variant={schematic} tone={tone} />
            <div className="space-y-1.5 min-w-0">
              {eyebrow && (
                <div className="text-xs font-semibold text-[#2BB5B2]">{eyebrow}</div>
              )}
              <h3
                className={`text-base font-bold tracking-tight ${
                  isDark ? 'text-white' : 'text-[#0A1628]'
                }`}
              >
                {title}
              </h3>
              <p
                className={`text-xs sm:text-sm leading-relaxed max-w-2xl ${
                  isDark ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                {description}
              </p>
              {hints && hints.length > 0 && (
                <ul className="pt-1 flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
                  {hints.map((hint) => (
                    <li
                      key={hint}
                      className={`inline-flex items-center gap-1.5 ${
                        isDark ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 text-[#2BB5B2] shrink-0" aria-hidden="true" />
                      <span>{hint}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {(primaryAction || secondaryAction) && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {secondaryAction && (
                <button
                  type="button"
                  onClick={secondaryAction.onClick}
                  className={`min-h-[40px] px-4 py-2 rounded-md border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                    isDark
                      ? 'border-slate-700 bg-[#0A1628] text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-[#0A1628] hover:bg-slate-50'
                  }`}
                >
                  {secondaryAction.icon}
                  <span>{secondaryAction.label}</span>
                </button>
              )}
              {primaryAction && (
                <button
                  type="button"
                  onClick={primaryAction.onClick}
                  className={`min-h-[40px] px-4 py-2 rounded-md text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                    isDark
                      ? 'bg-[#C8A661] text-[#0A1628] hover:bg-[#d5b574]'
                      : 'bg-[#0A1628] text-white hover:bg-[#132542]'
                  }`}
                >
                  {primaryAction.icon}
                  <span>{primaryAction.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {framework && <FrameworkBriefGrid framework={framework} isDark={isDark} />}
        {whatIfScenarios && whatIfScenarios.length > 0 && (
          <WhatIfEquityStrip scenarios={whatIfScenarios} isDark={isDark} />
        )}
      </div>
    );
  }

  return (
    <div
      data-testid={testId}
      className={`${wrapperCls} ${padCls} wbh-enter flex flex-col items-center text-center`}
    >
      <ArchitecturalSchematic variant={schematic} tone={tone} />

      <div className="mt-4 space-y-1.5 max-w-2xl">
        {eyebrow && (
          <div className="text-xs font-semibold text-[#2BB5B2]">{eyebrow}</div>
        )}
        <h3
          className={`text-base sm:text-lg font-bold tracking-tight ${
            isDark ? 'text-white' : 'text-[#0A1628]'
          }`}
        >
          {title}
        </h3>
        <p
          className={`text-xs sm:text-sm leading-relaxed ${
            isDark ? 'text-slate-400' : 'text-slate-600'
          }`}
        >
          {description}
        </p>
      </div>

      {framework && (
        <div className="w-full max-w-3xl">
          <FrameworkBriefGrid framework={framework} isDark={isDark} />
        </div>
      )}

      {whatIfScenarios && whatIfScenarios.length > 0 && (
        <div className="w-full max-w-3xl">
          <WhatIfEquityStrip scenarios={whatIfScenarios} isDark={isDark} />
        </div>
      )}

      {hints && hints.length > 0 && (
        <ul
          className={`mt-4 pt-4 border-t w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-2 text-left text-xs ${
            isDark ? 'border-slate-800 text-slate-300' : 'border-slate-100 text-slate-600'
          }`}
        >
          {hints.map((hint) => (
            <li key={hint} className="flex items-start gap-2">
              <Check
                className="w-3.5 h-3.5 text-[#2BB5B2] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{hint}</span>
            </li>
          ))}
        </ul>
      )}

      {(primaryAction || secondaryAction) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {primaryAction && (
            <button
              type="button"
              onClick={primaryAction.onClick}
              className={`min-h-[40px] px-4 py-2 rounded-md text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                isDark
                  ? 'bg-[#C8A661] text-[#0A1628] hover:bg-[#d5b574]'
                  : 'bg-[#0A1628] text-white hover:bg-[#132542]'
              }`}
            >
              {primaryAction.icon}
              <span>{primaryAction.label}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className={`min-h-[40px] px-4 py-2 rounded-md border text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${
                isDark
                  ? 'border-slate-700 bg-[#0A1628] text-slate-200 hover:bg-slate-800'
                  : 'border-slate-300 bg-white text-[#0A1628] hover:bg-slate-50'
              }`}
            >
              {secondaryAction.icon}
              <span>{secondaryAction.label}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export interface TableSkeletonColumn {
  label: string;
  align?: 'left' | 'right';
  widthClass?: string;
}

export function TableSkeleton({
  columns,
  rows = 5,
  tone = 'light',
  caption,
  whyNote = 'Verifying live deal metrics, SDE multiples, and lease terms.',
}: {
  columns: TableSkeletonColumn[];
  rows?: number;
  tone?: 'light' | 'dark';
  caption?: string;
  whyNote?: string;
}) {
  const isDark = tone === 'dark';
  const skel = isDark ? 'wbh-skeleton-dark' : 'wbh-skeleton';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={caption || 'Loading records'}
      className={`rounded-lg border overflow-hidden ${
        isDark ? 'border-slate-800 bg-[#0F172A]' : 'border-slate-200 bg-white'
      }`}
    >
      {caption && (
        <div
          className={`px-4 py-3 border-b text-xs flex flex-wrap items-center justify-between gap-2 ${
            isDark
              ? 'border-slate-800 bg-[#0B1220] text-slate-300'
              : 'border-slate-200 bg-slate-50 text-slate-600'
          }`}
        >
          <div className="space-y-0.5">
            <div className="font-semibold">{caption}</div>
            <div className={isDark ? 'text-[11px] text-slate-400' : 'text-[11px] text-slate-500'}>
              {whyNote}
            </div>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#2BB5B2] font-semibold">
            Syncing live ledger
          </span>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr
              className={`border-b text-xs font-medium ${
                isDark
                  ? 'border-slate-800 bg-[#0B1220] text-slate-400'
                  : 'border-slate-200 bg-slate-50 text-slate-500'
              }`}
            >
              {columns.map((col) => (
                <th
                  key={col.label}
                  className={`py-3 px-4 whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody
            className={`divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-200'}`}
          >
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                {columns.map((col, colIdx) => (
                  <td
                    key={col.label}
                    className={`py-3.5 px-4 ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    <div
                      className={`inline-block h-3.5 rounded ${skel} ${
                        col.widthClass ??
                        (colIdx === 0
                          ? 'w-36'
                          : col.align === 'right'
                            ? 'w-16'
                            : 'w-24')
                      }`}
                    />
                    {colIdx === 0 && (
                      <div className={`mt-1.5 h-2.5 w-24 rounded ${skel} opacity-75`} />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function MapPanelSkeleton({
  title = 'Live Subject Site & Competitor Radar',
  subtitle = 'Querying Google Maps Platform & filtering true self-serve laundromats within 1, 3, and 5 miles...',
  whyNote = 'Why it matters: Local rival saturation & customer reviews reveal immediate $0.50–$1.00 vend-price headroom (+$25k–$50k exit equity).',
  rosterHeading = 'Nearby Laundromats',
  testId,
}: {
  title?: string;
  subtitle?: string;
  whyNote?: string;
  rosterHeading?: string;
  testId?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={subtitle}
      data-testid={testId}
      className="border border-slate-200 rounded-lg bg-white overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-semibold text-[#2BB5B2]">{title}</div>
          <div className="text-xs text-slate-600">{whyNote}</div>
        </div>
        <div className="flex items-center gap-3">
          <div className="h-3.5 w-24 rounded wbh-skeleton" />
          <div className="h-3.5 w-28 rounded wbh-skeleton" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* 8-col Topographic Coordinate Canvas Skeleton */}
        <div className="lg:col-span-8 h-[360px] sm:h-[400px] w-full bg-[#F8FAFC] relative overflow-hidden flex items-center justify-center p-4">
          <svg
            viewBox="0 0 640 400"
            className="absolute inset-0 w-full h-full opacity-60"
            fill="none"
            aria-hidden="true"
          >
            {[80, 160, 240, 320, 400, 480, 560].map((x) => (
              <line key={x} x1={x} y1="0" x2={x} y2="400" stroke="#E2E8F0" strokeWidth="1" />
            ))}
            {[80, 160, 240, 320].map((y) => (
              <line key={y} x1="0" y1={y} x2="640" y2={y} stroke="#E2E8F0" strokeWidth="1" />
            ))}
            <circle cx="320" cy="200" r="145" stroke="#CBD5E1" strokeWidth="1" strokeDasharray="4 4" />
            <circle cx="320" cy="200" r="92" stroke="#2BB5B2" strokeWidth="1" opacity="0.45" />
            <circle cx="320" cy="200" r="44" stroke="#C8A661" strokeWidth="1.25" opacity="0.7" />
            <circle cx="320" cy="200" r="5" fill="#0A1628" />
          </svg>
          <div className="relative z-10 max-w-md px-4 py-3 rounded-md bg-white/95 border border-slate-200 text-center space-y-1 shadow-sm">
            <div className="text-xs font-bold text-[#0A1628]">{subtitle}</div>
            <div className="text-[11px] text-slate-500">
              Separating real self-serve &amp; WDF rivals from carpet cleaners and dry cleaners
            </div>
          </div>
        </div>

        {/* 4-col Roster Skeleton */}
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col max-h-[400px]">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#0A1628]">{rosterHeading}</span>
            <span className="text-[11px] font-mono text-[#2BB5B2]">Scanning</span>
          </div>
          <div className="divide-y divide-slate-100 p-0">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="h-3.5 w-36 rounded wbh-skeleton" />
                  <div className="h-3.5 w-12 rounded wbh-skeleton" />
                </div>
                <div className="h-3 w-48 rounded wbh-skeleton" />
                <div className="flex items-center justify-between pt-0.5">
                  <div className="h-3 w-20 rounded wbh-skeleton" />
                  <div className="h-3 w-10 rounded wbh-skeleton" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CompetitorRosterSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Querying nearby laundromats"
      className="divide-y divide-slate-100"
    >
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="h-3.5 w-32 rounded wbh-skeleton" />
            <div className="h-3.5 w-12 rounded wbh-skeleton" />
          </div>
          <div className="h-3 w-44 rounded wbh-skeleton" />
          <div className="flex items-center justify-between pt-0.5">
            <div className="h-3 w-20 rounded wbh-skeleton" />
            <div className="h-3 w-10 rounded wbh-skeleton" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function StrategistDraftingSkeleton({ modeLabel }: { modeLabel: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Drafting ${modeLabel} underwriting playbook`}
      className="rounded-lg border border-slate-200 bg-white overflow-hidden wbh-enter"
    >
      <div className="h-1 w-full bg-slate-100 overflow-hidden">
        <div className="h-full w-1/2 bg-[#C8A661] animate-[wbh-shimmer-slide_1.4s_ease-in-out_infinite]" />
      </div>
      <div className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[#2BB5B2]">
              Drafting {modeLabel} Exit &amp; Equity Playbook
            </div>
            <div className="text-sm font-bold text-[#0A1628]">
              Modeling valuation anchors, SBA 1.25x debt ceiling, and +$25k to +$250k+ value-add levers...
            </div>
            <div className="text-xs text-slate-500">
              Cross-referencing CLEANBI™ grade, lease horizon, vend-price headroom, and utility drag.
            </div>
          </div>
          <div className="h-6 w-28 rounded wbh-skeleton" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { label: 'Low Anchor (As-Is Floor)', hint: 'Conservative downside protection' },
            { label: 'Fair Market Target', hint: 'SBA 1.25x bankable zone' },
            { label: 'Optimized Exit Ceiling', hint: 'After +$25k–$250k value-add' },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-md border border-slate-200 bg-slate-50/70 p-3 space-y-1.5"
            >
              <div className="text-[11px] font-semibold text-[#1B365D]">{item.label}</div>
              <div className="h-5 w-24 rounded wbh-skeleton" />
              <div className="text-[10px] text-slate-500">{item.hint}</div>
            </div>
          ))}
        </div>

        <div className="space-y-2.5">
          <div className="h-3.5 w-3/4 rounded wbh-skeleton" />
          <div className="h-3.5 w-full rounded wbh-skeleton" />
          <div className="h-3.5 w-5/6 rounded wbh-skeleton" />
          <div className="h-3.5 w-2/3 rounded wbh-skeleton" />
        </div>
      </div>
    </div>
  );
}

export function WorkspaceBootScreen({
  logoSrc,
  title = 'WashBizHub Command Center',
  subtitle = 'Verifying session credentials, loading saved store portfolios, and connecting live federal utility & Census feeds...',
}: {
  logoSrc: string;
  title?: string;
  subtitle?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="h-1 w-full bg-slate-100 overflow-hidden">
          <div className="h-full w-1/2 bg-[#0A1628] animate-[wbh-shimmer-slide_1.5s_ease-in-out_infinite]" />
        </div>
        <div className="p-7 sm:p-8 flex flex-col items-center text-center space-y-4">
          <div className="w-16 h-16 rounded-lg border border-slate-200 bg-[#F8FAFC] flex items-center justify-center p-2">
            <img
              src={logoSrc}
              alt="WashBizHub"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-base font-bold tracking-tight text-[#0A1628]">{title}</h1>
            <p className="text-xs text-slate-600 leading-relaxed">{subtitle}</p>
          </div>
          <div className="w-full pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-[11px] font-mono text-slate-500">
            <div>1. Session Auth</div>
            <div>2. Portfolio Vault</div>
            <div>3. Live Feeds</div>
          </div>
        </div>
      </div>
    </div>
  );
}
