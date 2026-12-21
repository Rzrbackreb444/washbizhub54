import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { buildSparklineGeometry } from '../engines/portfolio-analytics';
import {
  formatCompactTrailingUsd,
  type StoreTrailingSixMonthRevenueTrend,
} from '../engines/store-row-revenue-sparkline';

export interface StoreRevenueTrendSparklineProps {
  trend: StoreTrailingSixMonthRevenueTrend;
  storeName: string;
}

const SPARKLINE_WIDTH = 72;
const SPARKLINE_HEIGHT = 22;
const POPOVER_WIDTH = 264;

function formatExactUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

/**
 * Compact micro sparkline for My Stores table rows displaying trailing 6-month
 * gross earnings per location, with hover/focus scrubbing and a viewport-safe
 * portal breakdown popover showing month-by-month gross revenue.
 */
export default function StoreRevenueTrendSparkline({
  trend,
  storeName,
}: StoreRevenueTrendSparklineProps) {
  const gradientId = useId().replace(/:/g, '');
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [activePointIndex, setActivePointIndex] = useState<number | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const values = useMemo(
    () => trend.points.map((pt) => pt.grossRevenue),
    [trend.points]
  );

  const geometry = useMemo(
    () => buildSparklineGeometry(values, SPARKLINE_WIDTH, SPARKLINE_HEIGHT, 2.5),
    [values]
  );

  const updatePopoverPosition = () => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const margin = 12;
    const estimatedHeight = 236;
    const left = Math.min(
      Math.max(margin, rect.right - POPOVER_WIDTH),
      window.innerWidth - POPOVER_WIDTH - margin
    );
    const openAbove = rect.bottom + estimatedHeight + 10 > window.innerHeight && rect.top > estimatedHeight;
    const top = openAbove ? Math.max(margin, rect.top - estimatedHeight - 8) : rect.bottom + 8;
    setCoords({ top, left });
  };

  useEffect(() => {
    if (!popoverOpen) return;
    updatePopoverPosition();

    const handleScrollOrResize = () => updatePopoverPosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopoverOpen(false);
        setPinnedOpen(false);
        setActivePointIndex(null);
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setPopoverOpen(false);
        setPinnedOpen(false);
        setActivePointIndex(null);
      }
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);

    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [popoverOpen]);

  if (!trend.hasRevenue) {
    return (
      <div
        data-testid={`location-revenue-sparkline-${trend.locationId}`}
        data-trend-direction="flat"
        className="inline-flex flex-col items-end text-right text-xs text-slate-400 font-mono tabular-nums"
      >
        <span>—</span>
        <span className="text-[10.5px]">No revenue</span>
      </div>
    );
  }

  const isUp = trend.direction === 'up';
  const isDown = trend.direction === 'down';
  const strokeColor = isUp ? '#1B7A78' : isDown ? '#DC2626' : '#64748B';
  const deltaToneClass = isUp
    ? 'text-emerald-700'
    : isDown
      ? 'text-red-700'
      : 'text-slate-500';

  const signedPctLabel =
    trend.deltaPercent > 0
      ? `+${trend.deltaPercent.toFixed(1)}%`
      : trend.deltaPercent < 0
        ? `${trend.deltaPercent.toFixed(1)}%`
        : '0.0%';

  const displayedIndex =
    activePointIndex !== null && activePointIndex >= 0 && activePointIndex < geometry.points.length
      ? activePointIndex
      : geometry.points.length - 1;
  const activeCoord = geometry.points[displayedIndex];
  const activeMonth = trend.points[displayedIndex];

  const accessibleSummary = `${storeName} trailing 6-month gross revenue: ${formatExactUsd(
    trend.trailingSixMonthTotal
  )} total (${signedPctLabel} over 6 months, latest ${activeMonth.fullPeriodLabel}: ${formatExactUsd(
    trend.latestMonthlyRevenue
  )})`;

  return (
    <div className="inline-flex justify-end">
      <button
        ref={triggerRef}
        type="button"
        data-testid={`location-revenue-sparkline-${trend.locationId}`}
        data-trend-direction={trend.direction}
        data-trailing-total={trend.trailingSixMonthTotal}
        aria-label={accessibleSummary}
        aria-expanded={popoverOpen}
        onMouseEnter={() => {
          setPopoverOpen(true);
          updatePopoverPosition();
        }}
        onMouseLeave={() => {
          if (!pinnedOpen) {
            setPopoverOpen(false);
            setActivePointIndex(null);
          }
        }}
        onFocus={() => {
          setPopoverOpen(true);
          updatePopoverPosition();
        }}
        onBlur={(e) => {
          if (
            !pinnedOpen &&
            (!popoverRef.current || !popoverRef.current.contains(e.relatedTarget as Node | null))
          ) {
            setPopoverOpen(false);
            setActivePointIndex(null);
          }
        }}
        onClick={() => {
          setPinnedOpen((prev) => {
            const next = !prev;
            setPopoverOpen(next);
            if (!next) setActivePointIndex(null);
            return next;
          });
        }}
        className="group inline-flex items-center gap-2.5 px-1.5 py-1 -mx-1.5 rounded-md hover:bg-slate-100/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
      >
        <div className="flex flex-col items-end leading-tight font-mono tabular-nums">
          <span className="text-xs font-semibold text-[#0A1628] whitespace-nowrap">
            {formatCompactTrailingUsd(trend.trailingSixMonthTotal)}
          </span>
          <span
            className={`inline-flex items-center gap-0.5 text-[10.5px] font-semibold whitespace-nowrap ${deltaToneClass}`}
          >
            {isUp ? (
              <ArrowUpRight className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : isDown ? (
              <ArrowDownRight className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : (
              <Minus className="w-3 h-3 shrink-0" aria-hidden="true" />
            )}
            <span>{signedPctLabel}</span>
          </span>
        </div>

        <svg
          width={SPARKLINE_WIDTH}
          height={SPARKLINE_HEIGHT}
          viewBox={`0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}`}
          role="img"
          aria-hidden="true"
          className="overflow-visible block shrink-0"
          onMouseMove={(e) => {
            const svgRect = e.currentTarget.getBoundingClientRect();
            const relX = Math.max(0, Math.min(1, (e.clientX - svgRect.left) / svgRect.width));
            const idx = Math.round(relX * (trend.points.length - 1));
            setActivePointIndex(idx);
          }}
        >
          <defs>
            <linearGradient id={`storeRevGrad-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity={0.22} />
              <stop offset="100%" stopColor={strokeColor} stopOpacity={0.0} />
            </linearGradient>
          </defs>
          {geometry.areaPath && (
            <path d={geometry.areaPath} fill={`url(#storeRevGrad-${gradientId})`} />
          )}
          {geometry.linePath && (
            <path
              d={geometry.linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {activeCoord && (
            <circle
              cx={activeCoord.x}
              cy={activeCoord.y}
              r={popoverOpen ? 3 : 2.25}
              fill={strokeColor}
              stroke="#FFFFFF"
              strokeWidth={1}
            />
          )}
        </svg>
      </button>

      {popoverOpen &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={`${storeName} trailing 6-month gross revenue breakdown`}
            data-testid={`location-revenue-sparkline-popover-${trend.locationId}`}
            style={{ top: coords.top, left: coords.left, width: POPOVER_WIDTH }}
            className="fixed z-50 rounded-lg border border-slate-200 bg-white shadow-lg p-3.5 text-xs text-[#0A1628]"
          >
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="min-w-0">
                <div className="font-semibold text-[#0A1628] truncate">{storeName}</div>
                <div className="text-[11px] text-slate-500">Trailing 6-Month Gross Earnings</div>
              </div>
              <span
                className={`font-mono tabular-nums font-semibold whitespace-nowrap ${deltaToneClass}`}
              >
                {signedPctLabel}
              </span>
            </div>

            <div className="mt-2 space-y-1 font-mono tabular-nums">
              {trend.points.map((pt, idx) => {
                const barWidthPercent =
                  trend.peakMonthRevenue > 0
                    ? Math.max(12, Math.round((pt.grossRevenue / trend.peakMonthRevenue) * 100))
                    : 0;
                const isHighlighted = idx === displayedIndex;
                return (
                  <div
                    key={pt.fullPeriodLabel}
                    className={`flex items-center gap-2 rounded px-1.5 py-0.5 ${
                      isHighlighted ? 'bg-slate-100 font-semibold' : ''
                    }`}
                  >
                    <span className="w-12 text-[11px] text-slate-500 shrink-0">
                      {pt.fullPeriodLabel}
                    </span>
                    <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${barWidthPercent}%`,
                          backgroundColor: isHighlighted ? strokeColor : '#94A3B8',
                        }}
                      />
                    </div>
                    <span className="w-16 text-right text-[11px] text-[#0A1628] shrink-0">
                      {formatExactUsd(pt.grossRevenue)}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] font-mono tabular-nums">
              <span className="text-slate-500">
                Avg {formatExactUsd(trend.averageMonthlyRevenue)}/mo
              </span>
              <span className="font-semibold text-[#0A1628]">
                6-Mo {formatExactUsd(trend.trailingSixMonthTotal)}
              </span>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
