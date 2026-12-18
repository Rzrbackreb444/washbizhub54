/**
 * High-Resolution PNG Executive Summary Exporter for the
 * Monthly Gross Revenue Trend Comparison Chart.
 *
 * Draws a crisp 2400x1520 Retina PNG directly onto an offscreen HTML5 Canvas
 * so typography, dashed target overlays, gridlines, and KPI cards remain
 * razor-sharp in investor decks, lender emails, and operator reviews without
 * SVG cross-origin tainting or font-loading glitches.
 */

import type {
  MonthlyGrossRevenueComparisonPoint,
  PortfolioMonthlyGrossRevenueComparisonResult,
} from '../engines/portfolio-analytics';

export type RevenueComparisonViewMode = 'yoy' | 'stores';

export interface RevenueComparisonPngExportOptions {
  comparison: PortfolioMonthlyGrossRevenueComparisonResult;
  viewMode: RevenueComparisonViewMode;
  showTargetOverlay: boolean;
  /** Operator monthly target gross revenue for the whole included portfolio ($) */
  targetMonthlyRevenueUsd: number;
  /** Visible store locationIds when viewMode === 'stores' */
  visibleStoreIds?: string[];
  /** True when portfolio filters narrow the displayed subset */
  isFiltered?: boolean;
  totalLocationsCount?: number;
  generatedAt?: Date;
}

export interface RevenueTargetBenchmarkRow {
  period: string;
  fullPeriodLabel: string;
  actualRevenue: number;
  priorYearRevenue: number;
  yoyDeltaPercent: number | null;
  targetRevenue: number;
  varianceDollars: number;
  variancePercent: number | null;
  metTarget: boolean;
}

export interface RevenueComparisonPngSummaryModel {
  filename: string;
  title: string;
  subtitle: string;
  generatedDateLabel: string;
  viewMode: RevenueComparisonViewMode;
  showTargetOverlay: boolean;
  activeTargetMonthlyUsd: number;
  perStoreTargetMonthlyUsd: number;
  totalPeriodTargetUsd: number;
  targetAttainmentPercent: number | null;
  targetVarianceDollars: number;
  targetVariancePercent: number | null;
  monthsMeetingTarget: number;
  totalMonths: number;
  benchmarkRows: RevenueTargetBenchmarkRow[];
}

function formatUsd(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(safe);
}

function formatSignedUsd(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  const sign = safe > 0 ? '+' : safe < 0 ? '-' : '';
  return `${sign}${formatUsd(Math.abs(safe))}`;
}

function formatAxisUsd(value: number): string {
  if (!Number.isFinite(value)) return '$0';
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(1)}M`;
  }
  if (Math.abs(value) >= 1_000) {
    const k = value / 1_000;
    return k >= 100 || Number.isInteger(k) ? `$${Math.round(k)}k` : `$${k.toFixed(1)}k`;
  }
  return `$${Math.round(value)}`;
}

function formatSignedPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

export function buildRevenueComparisonPngSummaryModel(
  options: RevenueComparisonPngExportOptions
): RevenueComparisonPngSummaryModel {
  const {
    comparison,
    viewMode,
    showTargetOverlay,
    targetMonthlyRevenueUsd,
    isFiltered = false,
    totalLocationsCount,
    generatedAt = new Date(),
  } = options;

  const safeTargetMonthly = Math.max(0, Math.round(Number.isFinite(targetMonthlyRevenueUsd) ? targetMonthlyRevenueUsd : 0));
  const activeStoreCount = Math.max(1, comparison.stores.length);
  const perStoreTargetMonthlyUsd = Math.round(safeTargetMonthly / activeStoreCount);
  const totalPeriodTargetUsd = safeTargetMonthly * comparison.monthCount;

  const benchmarkRows: RevenueTargetBenchmarkRow[] = comparison.series.map(
    (pt: MonthlyGrossRevenueComparisonPoint) => {
      const varianceDollars = pt.currentGrossRevenue - safeTargetMonthly;
      const variancePercent =
        safeTargetMonthly > 0
          ? Math.round((varianceDollars / safeTargetMonthly) * 1000) / 10
          : null;
      return {
        period: pt.period,
        fullPeriodLabel: pt.fullPeriodLabel,
        actualRevenue: pt.currentGrossRevenue,
        priorYearRevenue: pt.priorYearGrossRevenue,
        yoyDeltaPercent: pt.yoyDeltaPercent,
        targetRevenue: safeTargetMonthly,
        varianceDollars,
        variancePercent,
        metTarget: safeTargetMonthly > 0 && pt.currentGrossRevenue >= safeTargetMonthly,
      };
    }
  );

  const monthsMeetingTarget = benchmarkRows.filter((r) => r.metTarget).length;
  const targetVarianceDollars = comparison.totalCurrentRevenue - totalPeriodTargetUsd;
  const targetAttainmentPercent =
    totalPeriodTargetUsd > 0
      ? Math.round((comparison.totalCurrentRevenue / totalPeriodTargetUsd) * 1000) / 10
      : null;
  const targetVariancePercent =
    totalPeriodTargetUsd > 0
      ? Math.round((targetVarianceDollars / totalPeriodTargetUsd) * 1000) / 10
      : null;

  const dateStamp = generatedAt.toISOString().slice(0, 10);
  const generatedDateLabel = generatedAt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const modeSlug = viewMode === 'stores' ? 'by-store' : 'yoy';
  const rangeSlug = comparison.dateRange.replace(/[^a-z0-9]/gi, '').toLowerCase();
  const filename = `washbizhub-gross-revenue-comparison-${modeSlug}-${rangeSlug}-${dateStamp}.png`;

  const modeLabel =
    viewMode === 'stores'
      ? 'Store-by-Store Monthly Comparison'
      : 'Year-over-Year Monthly Comparison';
  const scopeLabel =
    isFiltered && typeof totalLocationsCount === 'number'
      ? `${comparison.stores.length} of ${totalLocationsCount} Filtered Stores`
      : `${comparison.stores.length} Active Store${comparison.stores.length === 1 ? '' : 's'}`;

  return {
    filename,
    title: 'Monthly Gross Revenue Trend Comparison',
    subtitle: `${modeLabel} · ${comparison.rangeLabel} (${comparison.monthCount} mo) · ${scopeLabel}`,
    generatedDateLabel,
    viewMode,
    showTargetOverlay,
    activeTargetMonthlyUsd: safeTargetMonthly,
    perStoreTargetMonthlyUsd,
    totalPeriodTargetUsd,
    targetAttainmentPercent,
    targetVarianceDollars,
    targetVariancePercent,
    monthsMeetingTarget,
    totalMonths: comparison.monthCount,
    benchmarkRows,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

/**
 * Renders the Monthly Gross Revenue Trend Comparison Executive Summary onto a
 * 2400x1520 high-resolution canvas and triggers a PNG file download.
 */
export async function exportMonthlyRevenueComparisonPng(
  options: RevenueComparisonPngExportOptions
): Promise<RevenueComparisonPngSummaryModel> {
  const model = buildRevenueComparisonPngSummaryModel(options);
  const { comparison, viewMode, showTargetOverlay, visibleStoreIds } = options;

  const WIDTH = 2400;
  const HEIGHT = 1520;
  const PADDING = 72;
  const FONT = '"Schibsted Grotesk Variable", "Schibsted Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize 2D canvas context for PNG export.');
  }

  // Background canvas
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Institutional Ink Navy Header Bar
  const HEADER_H = 164;
  ctx.fillStyle = '#0A1628';
  ctx.fillRect(0, 0, WIDTH, HEADER_H);
  ctx.fillStyle = '#C8A661';
  ctx.fillRect(0, HEADER_H - 6, WIDTH, 6);

  // Header Brand & Titles
  ctx.fillStyle = '#C8A661';
  ctx.font = `700 22px ${FONT}`;
  ctx.fillText('WASHBIZHUB · PORTFOLIO ANALYTICS SUMMARY', PADDING, 54);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 42px ${FONT}`;
  ctx.fillText(model.title, PADDING, 108);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `500 22px ${FONT}`;
  ctx.fillText(model.subtitle, PADDING, 142);

  // Right-aligned Generated Date + Target Benchmark Stamp
  ctx.textAlign = 'right';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 20px ${FONT}`;
  ctx.fillText(`Generated ${model.generatedDateLabel}`, WIDTH - PADDING, 62);

  if (showTargetOverlay && model.activeTargetMonthlyUsd > 0) {
    const varianceSuffix =
      model.targetVariancePercent !== null
        ? ` (${formatSignedPercent(model.targetVariancePercent)} vs Target)`
        : '';
    const targetStamp =
      viewMode === 'stores'
        ? `Target: ${formatUsd(model.perStoreTargetMonthlyUsd)}/mo/store${varianceSuffix}`
        : `Target: ${formatUsd(model.activeTargetMonthlyUsd)}/mo${varianceSuffix}`;
    ctx.fillStyle = '#E5C989';
    ctx.font = `700 23px ${FONT}`;
    ctx.fillText(targetStamp, WIDTH - PADDING, 110);
  }
  ctx.textAlign = 'left';

  // 4 Executive KPI Cards Row
  const KPI_Y = HEADER_H + 34;
  const KPI_H = 152;
  const KPI_GAP = 24;
  const KPI_W = (WIDTH - PADDING * 2 - KPI_GAP * 3) / 4;

  const kpiCards = [
    {
      label: `${comparison.rangeLabel} Gross Revenue`,
      value: formatUsd(comparison.totalCurrentRevenue),
      valueColor: '#0A1628',
      sub:
        comparison.yoyDeltaPercent !== null
          ? `${formatSignedPercent(comparison.yoyDeltaPercent)} YoY (${formatSignedUsd(comparison.yoyDeltaDollars)})`
          : `Prior Year ${formatUsd(comparison.totalPriorYearRevenue)}`,
      subColor:
        comparison.yoyDeltaDollars >= 0 ? '#047857' : '#B91C1C',
    },
    {
      label: 'Operator Target Benchmark',
      value:
        model.activeTargetMonthlyUsd > 0
          ? `${formatUsd(model.activeTargetMonthlyUsd)}/mo`
          : 'Not Set',
      valueColor: '#9E7C38',
      sub:
        model.targetAttainmentPercent !== null
          ? `${model.targetAttainmentPercent.toFixed(1)}% attained · ${model.monthsMeetingTarget}/${model.totalMonths} mo on target`
          : 'Enable target overlay to benchmark',
      subColor:
        model.targetAttainmentPercent !== null && model.targetAttainmentPercent >= 100
          ? '#047857'
          : '#475569',
    },
    {
      label: 'Avg Monthly / Peak Month',
      value: `${formatUsd(comparison.averageMonthlyPortfolioRevenue)}/mo`,
      valueColor: '#1B7A78',
      sub: comparison.peakMonthLabel
        ? `Peak: ${comparison.peakMonthLabel} (${formatUsd(comparison.peakMonthRevenue)})`
        : `Avg/store: ${formatUsd(comparison.averageMonthlyPerStoreRevenue)}/mo`,
      subColor: '#475569',
    },
    {
      label: 'Top Performing Store',
      value: comparison.topStore
        ? `${formatUsd(comparison.topStore.averageMonthlyRevenue)}/mo`
        : '—',
      valueColor: '#0A1628',
      sub: comparison.topStore
        ? `${comparison.topStore.shortName} · ${comparison.topStore.shareOfPortfolioPercent.toFixed(1)}% share`
        : 'No active stores in window',
      subColor: '#475569',
    },
  ];

  kpiCards.forEach((card, idx) => {
    const x = PADDING + idx * (KPI_W + KPI_GAP);
    drawRoundedRect(ctx, x, KPI_Y, KPI_W, KPI_H, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#DCE2E8';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(truncateText(ctx, card.label, KPI_W - 44), x + 24, KPI_Y + 42);

    ctx.fillStyle = card.valueColor;
    ctx.font = `700 38px ${FONT}`;
    ctx.fillText(truncateText(ctx, card.value, KPI_W - 44), x + 24, KPI_Y + 94);

    ctx.fillStyle = card.subColor;
    ctx.font = `600 19px ${FONT}`;
    ctx.fillText(truncateText(ctx, card.sub, KPI_W - 44), x + 24, KPI_Y + 130);
  });

  // Main Vector Chart Card
  const CHART_CARD_Y = KPI_Y + KPI_H + 30;
  const CHART_CARD_H = 680;
  const CHART_CARD_W = WIDTH - PADDING * 2;
  drawRoundedRect(ctx, PADDING, CHART_CARD_Y, CHART_CARD_W, CHART_CARD_H, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#DCE2E8';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Chart Header + Inline Legend
  const activeStores =
    visibleStoreIds && visibleStoreIds.length > 0
      ? comparison.stores.filter((s) => visibleStoreIds.includes(s.locationId))
      : comparison.stores;

  const legendItems: Array<{ label: string; color: string; dashed?: boolean }> =
    viewMode === 'yoy'
      ? [
          { label: 'Actual Monthly Gross Revenue', color: '#1B7A78' },
          { label: 'Prior-Year Equivalent', color: '#64748B', dashed: true },
          ...(showTargetOverlay && model.activeTargetMonthlyUsd > 0
            ? [
                {
                  label: `Operator Target (${formatUsd(model.activeTargetMonthlyUsd)}/mo)`,
                  color: '#C8A661',
                  dashed: true,
                },
              ]
            : []),
        ]
      : [
          ...activeStores.slice(0, 5).map((s) => ({
            label: s.shortName,
            color: s.color,
          })),
          ...(showTargetOverlay && model.perStoreTargetMonthlyUsd > 0
            ? [
                {
                  label: `Target / Store (${formatUsd(model.perStoreTargetMonthlyUsd)}/mo)`,
                  color: '#C8A661',
                  dashed: true,
                },
              ]
            : []),
        ];

  let legendX = PADDING + 32;
  const legendY = CHART_CARD_Y + 46;
  ctx.font = `600 20px ${FONT}`;
  for (const item of legendItems) {
    ctx.save();
    ctx.strokeStyle = item.color;
    ctx.lineWidth = 5;
    if (item.dashed) ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(legendX, legendY - 6);
    ctx.lineTo(legendX + 34, legendY - 6);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#0A1628';
    ctx.fillText(item.label, legendX + 44, legendY);
    legendX += 44 + ctx.measureText(item.label).width + 36;
  }

  // Plot Bounding Box
  const plotLeft = PADDING + 126;
  const plotRight = WIDTH - PADDING - 44;
  const plotTop = CHART_CARD_Y + 86;
  const plotBottom = CHART_CARD_Y + CHART_CARD_H - 74;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const series = comparison.series;
  const yValues: number[] = [];
  for (const pt of series) {
    if (viewMode === 'yoy') {
      yValues.push(pt.currentGrossRevenue, pt.priorYearGrossRevenue);
    } else {
      for (const s of activeStores) {
        const val = pt[s.seriesKey];
        if (typeof val === 'number') yValues.push(val);
      }
      yValues.push(pt.averagePerStoreRevenue);
    }
  }
  const activeLineTarget =
    viewMode === 'stores' ? model.perStoreTargetMonthlyUsd : model.activeTargetMonthlyUsd;
  if (showTargetOverlay && activeLineTarget > 0) {
    yValues.push(activeLineTarget);
  }

  const rawMax = Math.max(...yValues, 10_000);
  const yMax = Math.ceil((rawMax * 1.14) / 2_500) * 2_500;
  const yMin = 0;
  const yTicks = 5;

  const xForIndex = (idx: number) =>
    series.length <= 1 ? plotLeft + plotW / 2 : plotLeft + (idx / (series.length - 1)) * plotW;
  const yForValue = (val: number) =>
    plotBottom - ((Math.max(yMin, val) - yMin) / Math.max(1, yMax - yMin)) * plotH;

  // Horizontal Gridlines & Y-Axis Ticks
  ctx.font = `600 20px ${FONT}`;
  for (let i = 0; i <= yTicks; i += 1) {
    const ratio = i / yTicks;
    const val = yMin + (yMax - yMin) * ratio;
    const y = yForValue(val);

    ctx.save();
    ctx.strokeStyle = i === 0 ? '#CBD5E1' : '#E2E8F0';
    ctx.lineWidth = i === 0 ? 2 : 1.5;
    if (i > 0) ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(plotLeft, y);
    ctx.lineTo(plotRight, y);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#475569';
    ctx.textAlign = 'right';
    ctx.fillText(formatAxisUsd(val), plotLeft - 18, y + 7);
  }
  ctx.textAlign = 'left';

  // X-Axis Labels
  const labelStride = series.length > 14 ? 2 : 1;
  ctx.font = `600 19px ${FONT}`;
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'center';
  series.forEach((pt, idx) => {
    if (idx % labelStride !== 0 && idx !== series.length - 1) return;
    ctx.fillText(pt.period, xForIndex(idx), plotBottom + 36);
  });
  ctx.textAlign = 'left';

  // Helper to stroke a data series with crisp dots
  const drawSeriesLine = (
    values: number[],
    color: string,
    lineWidth: number,
    optionsLine?: { dashed?: number[]; areaFillColor?: string; showDots?: boolean; dotRadius?: number }
  ) => {
    if (values.length === 0) return;
    if (optionsLine?.areaFillColor) {
      const grad = ctx.createLinearGradient(0, plotTop, 0, plotBottom);
      grad.addColorStop(0, optionsLine.areaFillColor);
      grad.addColorStop(1, 'rgba(27, 122, 120, 0.01)');
      ctx.beginPath();
      values.forEach((v, idx) => {
        const x = xForIndex(idx);
        const y = yForValue(v);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.lineTo(xForIndex(values.length - 1), plotBottom);
      ctx.lineTo(xForIndex(0), plotBottom);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (optionsLine?.dashed) ctx.setLineDash(optionsLine.dashed);
    ctx.beginPath();
    values.forEach((v, idx) => {
      const x = xForIndex(idx);
      const y = yForValue(v);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();

    if (optionsLine?.showDots !== false) {
      const r = optionsLine?.dotRadius ?? 6;
      values.forEach((v, idx) => {
        const x = xForIndex(idx);
        const y = yForValue(v);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = color;
        ctx.stroke();
      });
    }
  };

  if (viewMode === 'yoy') {
    drawSeriesLine(
      series.map((p) => p.priorYearGrossRevenue),
      '#64748B',
      3.5,
      { dashed: [10, 7], showDots: true, dotRadius: 4.5 }
    );
    drawSeriesLine(
      series.map((p) => p.currentGrossRevenue),
      '#1B7A78',
      5,
      { areaFillColor: 'rgba(27, 122, 120, 0.16)', showDots: true, dotRadius: 6.5 }
    );
  } else {
    activeStores.forEach((store) => {
      const vals = series.map((pt) => {
        const raw = pt[store.seriesKey];
        return typeof raw === 'number' ? raw : 0;
      });
      drawSeriesLine(vals, store.color, 4, { showDots: true, dotRadius: 5.5 });
    });
  }

  // Dashed Target Revenue Overlay Line + Callout Badge
  if (showTargetOverlay && activeLineTarget > 0 && series.length > 0) {
    const targetY = yForValue(activeLineTarget);
    ctx.save();
    ctx.strokeStyle = '#C8A661';
    ctx.lineWidth = 4.5;
    ctx.setLineDash([14, 9]);
    ctx.beginPath();
    ctx.moveTo(plotLeft, targetY);
    ctx.lineTo(plotRight, targetY);
    ctx.stroke();
    ctx.restore();

    // Right-aligned label callout on the dashed target line
    const tagText = `TARGET ${formatUsd(activeLineTarget)}/mo`;
    ctx.font = `700 18px ${FONT}`;
    const tagW = ctx.measureText(tagText).width + 26;
    const tagH = 34;
    const tagX = plotRight - tagW - 8;
    const tagY = Math.max(plotTop + 4, targetY - tagH - 8);
    drawRoundedRect(ctx, tagX, tagY, tagW, tagH, 8);
    ctx.fillStyle = '#0A1628';
    ctx.fill();
    ctx.strokeStyle = '#C8A661';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#E5C989';
    ctx.fillText(tagText, tagX + 13, tagY + 23);
  }

  // Bottom Monthly Benchmark Variance Table (latest 6 months)
  const TABLE_Y = CHART_CARD_Y + CHART_CARD_H + 28;
  const TABLE_H = HEIGHT - TABLE_Y - 62;
  drawRoundedRect(ctx, PADDING, TABLE_Y, CHART_CARD_W, TABLE_H, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#DCE2E8';
  ctx.lineWidth = 2;
  ctx.stroke();

  const recentRows = model.benchmarkRows.slice(-6);
  const cols = [
    { label: 'Month', x: PADDING + 28, align: 'left' as const },
    { label: 'Actual Gross', x: PADDING + 560, align: 'right' as const },
    { label: 'Prior Year', x: PADDING + 920, align: 'right' as const },
    { label: 'YoY Change', x: PADDING + 1240, align: 'right' as const },
    { label: 'Operator Target', x: PADDING + 1620, align: 'right' as const },
    { label: 'Variance vs. Target', x: WIDTH - PADDING - 28, align: 'right' as const },
  ];

  // Table header band
  ctx.fillStyle = '#0A1628';
  drawRoundedRect(ctx, PADDING, TABLE_Y, CHART_CARD_W, 48, 12);
  ctx.fill();
  ctx.fillStyle = '#E2E8F0';
  ctx.font = `700 18px ${FONT}`;
  cols.forEach((col) => {
    ctx.textAlign = col.align;
    ctx.fillText(col.label, col.x, TABLE_Y + 31);
  });

  const rowHeight = Math.min(44, (TABLE_H - 56) / Math.max(1, recentRows.length));
  recentRows.forEach((row, idx) => {
    const y = TABLE_Y + 48 + idx * rowHeight;
    if (idx % 2 === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(PADDING + 2, y, CHART_CARD_W - 4, rowHeight);
    }
    const textY = y + rowHeight * 0.68;
    ctx.font = `600 19px ${FONT}`;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0A1628';
    ctx.fillText(row.fullPeriodLabel, cols[0].x, textY);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0A1628';
    ctx.fillText(formatUsd(row.actualRevenue), cols[1].x, textY);

    ctx.fillStyle = '#64748B';
    ctx.fillText(formatUsd(row.priorYearRevenue), cols[2].x, textY);

    ctx.fillStyle =
      row.yoyDeltaPercent !== null && row.yoyDeltaPercent >= 0 ? '#047857' : '#B91C1C';
    ctx.fillText(formatSignedPercent(row.yoyDeltaPercent), cols[3].x, textY);

    ctx.fillStyle = '#9E7C38';
    ctx.fillText(
      model.activeTargetMonthlyUsd > 0 ? formatUsd(row.targetRevenue) : '—',
      cols[4].x,
      textY
    );

    if (model.activeTargetMonthlyUsd > 0) {
      ctx.fillStyle = row.varianceDollars >= 0 ? '#047857' : '#B45309';
      ctx.fillText(
        `${formatSignedUsd(row.varianceDollars)} (${formatSignedPercent(row.variancePercent)})`,
        cols[5].x,
        textY
      );
    } else {
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('—', cols[5].x, textY);
    }
  });
  ctx.textAlign = 'left';

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = `500 18px ${FONT}`;
  ctx.fillText(
    'WashBizHub Institutional Portfolio Analytics · Figures reflect active tracked portfolio stores and operator projections.',
    PADDING,
    HEIGHT - 22
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = '#9E7C38';
  ctx.font = `700 18px ${FONT}`;
  ctx.fillText('washbizhub.com', WIDTH - PADDING, HEIGHT - 22);
  ctx.textAlign = 'left';

  // Trigger clean PNG download
  await new Promise<void>((resolve, reject) => {
    const triggerAnchor = (href: string, revokeAfter: boolean) => {
      const link = document.createElement('a');
      link.href = href;
      link.download = model.filename;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (revokeAfter) {
        window.setTimeout(() => URL.revokeObjectURL(href), 1500);
      }
      resolve();
    };

    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            try {
              triggerAnchor(canvas.toDataURL('image/png'), false);
            } catch (err) {
              reject(err);
            }
            return;
          }
          const url = URL.createObjectURL(blob);
          triggerAnchor(url, true);
        },
        'image/png',
        1.0
      );
    } else {
      try {
        triggerAnchor(canvas.toDataURL('image/png'), false);
      } catch (err) {
        reject(err);
      }
    }
  });

  return model;
}
