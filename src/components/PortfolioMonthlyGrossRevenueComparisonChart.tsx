import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  BellRing,
  Check,
  ImageDown,
  Mail,
  Minus,
  RotateCcw,
  Send,
  Settings2,
  Target,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import {
  buildPortfolioMonthlyGrossRevenueComparison,
  evaluateRevenueThresholdAlerts,
  type MonthlyGrossRevenueComparisonPoint,
  type PortfolioDateRange,
  type StoreGrossRevenueSeriesMeta,
} from '../engines/portfolio-analytics';
import {
  buildRevenueComparisonPngSummaryModel,
  exportMonthlyRevenueComparisonPng,
  type RevenueComparisonViewMode,
} from '../lib/revenueComparisonPngExport';
import PortfolioDateRangePicker from './PortfolioDateRangePicker';
import AnimatedCounter, { formatFinancialCurrency } from './ui/AnimatedCounter';
import { createAnimatedChartDot } from './ui/AnimatedChartDot';
import { auth } from '../lib/firebase';

export interface PortfolioMonthlyGrossRevenueComparisonChartProps {
  locations: LocationRecord[];
  equipment: EquipmentRecord[];
  totalLocationsCount: number;
  isFiltered: boolean;
  onResetFilters?: () => void;
  dateRange?: PortfolioDateRange;
  onDateRangeChange?: (range: PortfolioDateRange) => void;
  /** Optional operator target monthly revenue synced from Portfolio ROI Projection */
  operatorTargetMonthlyRevenue?: number | null;
  /** Optional callback to sync custom target edits back into the Portfolio ROI model */
  onChangeOperatorTargetMonthlyRevenue?: (nextTarget: number | null) => void;
}

interface ComparisonChartDatum extends MonthlyGrossRevenueComparisonPoint {
  targetMonthlyRevenue: number;
  targetVarianceDollars: number;
  targetVariancePercent: number | null;
}

type RevenueSeriesFocus = 'both' | 'actual' | 'projected';
type AlertNotificationChannel = 'email' | 'slack' | 'both';

interface RevenueAlertPrefs {
  channel: AlertNotificationChannel;
  webhookUrl: string;
  autoNotify: boolean;
}

const REVENUE_ALERT_PREFS_STORAGE_KEY = 'wbh_revenue_alert_prefs_v1';

function readRevenueAlertPrefs(): RevenueAlertPrefs {
  if (typeof window === 'undefined') {
    return { channel: 'email', webhookUrl: '', autoNotify: false };
  }
  try {
    const raw = window.localStorage.getItem(REVENUE_ALERT_PREFS_STORAGE_KEY);
    if (!raw) return { channel: 'email', webhookUrl: '', autoNotify: false };
    const parsed = JSON.parse(raw) as Partial<RevenueAlertPrefs>;
    const channel: AlertNotificationChannel =
      parsed.channel === 'slack' || parsed.channel === 'both' ? parsed.channel : 'email';
    return {
      channel,
      webhookUrl: typeof parsed.webhookUrl === 'string' ? parsed.webhookUrl : '',
      autoNotify: Boolean(parsed.autoNotify),
    };
  } catch {
    return { channel: 'email', webhookUrl: '', autoNotify: false };
  }
}

const SERIES_FOCUS_ORDER: Record<RevenueSeriesFocus, number> = {
  actual: 0,
  both: 1,
  projected: 2,
};

function formatAxisUsd(value: number): string {
  if (!Number.isFinite(value)) return '$0';
  if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) {
    const k = value / 1_000;
    return k >= 100 || Number.isInteger(k) ? `$${Math.round(k)}k` : `$${k.toFixed(1)}k`;
  }
  return `$${Math.round(value)}`;
}

function formatSignedUsd(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${formatFinancialCurrency(Math.abs(rounded))}`;
}

function formatSignedPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(1)}%`;
}

interface ComparisonTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ComparisonChartDatum }>;
  viewMode: RevenueComparisonViewMode;
  stores: StoreGrossRevenueSeriesMeta[];
  visibleStoreIds: string[];
  showTargetOverlay: boolean;
}

function GrossRevenueComparisonTooltip({
  active,
  payload,
  viewMode,
  stores,
  visibleStoreIds,
  showTargetOverlay,
}: ComparisonTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const visibleStores = stores.filter((s) => visibleStoreIds.includes(s.locationId));

  return (
    <div
      data-testid="gross-revenue-comparison-tooltip"
      className="min-w-[260px] rounded-lg border border-slate-200 bg-white/98 p-3.5 text-xs shadow-lg text-[#0A1628]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2">
        <span className="font-semibold text-[#0A1628]">{point.fullPeriodLabel}</span>
        <span className="font-mono text-[11px] tabular-nums text-slate-500">
          {point.activeStoreCount} store{point.activeStoreCount === 1 ? '' : 's'}
        </span>
      </div>

      {viewMode === 'yoy' ? (
        <div className="mt-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="h-2 w-2 rounded-full bg-[#1B7A78]" aria-hidden="true" />
              Actual Gross Revenue
            </span>
            <span className="font-mono font-bold tabular-nums text-[#0A1628]">
              {formatFinancialCurrency(point.currentGrossRevenue)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-slate-500">
              <span className="h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
              Prior Year
            </span>
            <span className="font-mono tabular-nums text-slate-600">
              {formatFinancialCurrency(point.priorYearGrossRevenue)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 text-[11px]">
            <span className="text-slate-500">YoY Change</span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                point.yoyDeltaDollars >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatSignedUsd(point.yoyDeltaDollars)} ({formatSignedPercent(point.yoyDeltaPercent)})
            </span>
          </div>

          {showTargetOverlay && point.targetMonthlyRevenue > 0 && (
            <div className="mt-2 border-t border-slate-100 pt-2 space-y-1">
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-[#9A742B] font-medium">
                  <span className="w-3 border-t-2 border-dashed border-[#C8A661]" aria-hidden="true" />
                  Target Revenue
                </span>
                <span className="font-mono font-semibold tabular-nums text-[#9A742B]">
                  {formatFinancialCurrency(point.targetMonthlyRevenue)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 text-[11px]">
                <span className="text-slate-500">Variance vs. Target</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    point.targetVarianceDollars >= 0
                      ? 'text-emerald-700'
                      : point.targetVariancePercent !== null && point.targetVariancePercent < -10
                        ? 'text-red-700'
                        : 'text-amber-700'
                  }`}
                >
                  {formatSignedUsd(point.targetVarianceDollars)} (
                  {formatSignedPercent(point.targetVariancePercent)})
                </span>
              </div>
              {point.targetVariancePercent !== null && point.targetVariancePercent < -10 && (
                <div
                  data-testid="tooltip-threshold-breach-callout"
                  className="mt-1.5 flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-800"
                >
                  <AlertTriangle className="h-3 w-3 shrink-0 text-red-600" aria-hidden="true" />
                  <span>Alert: More than 10% below operator target</span>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-2.5 space-y-1.5">
          {visibleStores.map((store) => {
            const rawVal = point[store.seriesKey];
            const val = typeof rawVal === 'number' ? rawVal : 0;
            return (
              <div key={store.locationId} className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-slate-700 truncate max-w-[155px]">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: store.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{store.shortName}</span>
                </span>
                <span className="font-mono font-semibold tabular-nums text-[#0A1628]">
                  {formatFinancialCurrency(val)}
                </span>
              </div>
            );
          })}

          {showTargetOverlay && point.targetMonthlyRevenue > 0 && (
            <div className="mt-2 border-t border-slate-100 pt-2 flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-[#9A742B] font-medium">
                <span className="w-3 border-t-2 border-dashed border-[#C8A661]" aria-hidden="true" />
                Target / Store
              </span>
              <span className="font-mono font-semibold tabular-nums text-[#9A742B]">
                {formatFinancialCurrency(point.targetMonthlyRevenue)}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function PortfolioMonthlyGrossRevenueComparisonChart({
  locations,
  equipment,
  totalLocationsCount,
  isFiltered,
  onResetFilters,
  dateRange: controlledDateRange,
  onDateRangeChange,
  operatorTargetMonthlyRevenue,
  onChangeOperatorTargetMonthlyRevenue,
}: PortfolioMonthlyGrossRevenueComparisonChartProps) {
  const [internalDateRange, setInternalDateRange] = useState<PortfolioDateRange>('12m');
  const [viewMode, setViewMode] = useState<RevenueComparisonViewMode>('yoy');
  const [seriesFocus, setSeriesFocus] = useState<RevenueSeriesFocus>('both');
  const [slideDirection, setSlideDirection] = useState<'left' | 'right'>('right');
  const [localTargetOverrideUsd, setLocalTargetOverrideUsd] = useState<number | null>(null);
  const [hiddenStoreIds, setHiddenStoreIds] = useState<string[]>([]);
  const [dismissedAlertSignature, setDismissedAlertSignature] = useState<string | null>(null);
  const [exportingPng, setExportingPng] = useState<boolean>(false);
  const [exportSuccessNotice, setExportSuccessNotice] = useState<boolean>(false);
  const [alertPanelOpen, setAlertPanelOpen] = useState<boolean>(false);
  const [alertPrefs, setAlertPrefs] = useState<RevenueAlertPrefs>(() => readRevenueAlertPrefs());
  const [alertDispatching, setAlertDispatching] = useState<boolean>(false);
  const [alertDispatchStatus, setAlertDispatchStatus] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);
  const autoNotifiedSignaturesRef = useRef<Set<string>>(new Set());

  const updateAlertPrefs = (patch: Partial<RevenueAlertPrefs>) => {
    setAlertPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(REVENUE_ALERT_PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const showActualSeries = seriesFocus === 'both' || seriesFocus === 'actual';
  const showTargetOverlay = seriesFocus === 'both' || seriesFocus === 'projected';

  const handleSelectSeriesFocus = (next: RevenueSeriesFocus) => {
    if (next === seriesFocus) return;
    setSlideDirection(
      SERIES_FOCUS_ORDER[next] >= SERIES_FOCUS_ORDER[seriesFocus] ? 'right' : 'left'
    );
    setSeriesFocus(next);
  };

  const handleSelectViewMode = (next: RevenueComparisonViewMode) => {
    if (next === viewMode) return;
    setSlideDirection(next === 'stores' ? 'right' : 'left');
    setViewMode(next);
  };

  const handleToggleTargetOverlay = () => {
    if (showTargetOverlay) {
      handleSelectSeriesFocus('actual');
    } else {
      handleSelectSeriesFocus('both');
    }
  };

  const activeDateRange = controlledDateRange ?? internalDateRange;
  const handleDateRangeChange = (next: PortfolioDateRange) => {
    if (onDateRangeChange) {
      onDateRangeChange(next);
    } else {
      setInternalDateRange(next);
    }
  };

  const comparison = useMemo(
    () =>
      buildPortfolioMonthlyGrossRevenueComparison(locations, equipment, {
        dateRange: activeDateRange,
      }),
    [locations, equipment, activeDateRange]
  );

  // Default operator projection target = ROI model target if set, else +15% growth over current avg
  const defaultTargetMonthlyUsd = useMemo(() => {
    if (
      typeof operatorTargetMonthlyRevenue === 'number' &&
      Number.isFinite(operatorTargetMonthlyRevenue) &&
      operatorTargetMonthlyRevenue > 0
    ) {
      return Math.round(operatorTargetMonthlyRevenue);
    }
    if (comparison.averageMonthlyPortfolioRevenue > 0) {
      return Math.round((comparison.averageMonthlyPortfolioRevenue * 1.15) / 500) * 500;
    }
    return 0;
  }, [operatorTargetMonthlyRevenue, comparison.averageMonthlyPortfolioRevenue]);

  // Clear local override if parent ROI slider explicitly changes to a new target
  useEffect(() => {
    if (
      typeof operatorTargetMonthlyRevenue === 'number' &&
      Number.isFinite(operatorTargetMonthlyRevenue) &&
      operatorTargetMonthlyRevenue > 0
    ) {
      setLocalTargetOverrideUsd(null);
    }
  }, [operatorTargetMonthlyRevenue]);

  const activeTargetMonthlyUsd = localTargetOverrideUsd ?? defaultTargetMonthlyUsd;

  const thresholdAlert = useMemo(
    () => evaluateRevenueThresholdAlerts(comparison, activeTargetMonthlyUsd, 10),
    [comparison, activeTargetMonthlyUsd]
  );

  const isThresholdAlertVisible =
    showTargetOverlay &&
    thresholdAlert.hasAlert &&
    dismissedAlertSignature !== thresholdAlert.alertSignature;

  const dispatchRevenueThresholdAlert = useCallback(
    async (origin: 'manual' | 'auto') => {
      if (!thresholdAlert.hasAlert || !thresholdAlert.worstMonthBreach) return;
      const currentUser = auth?.currentUser ?? null;
      if (!currentUser) {
        if (origin === 'manual') {
          setAlertDispatchStatus({
            tone: 'error',
            message: 'Sign in to your WashBizHub account to send automated Email or Slack alerts.',
          });
        }
        return;
      }

      const wantsSlack = alertPrefs.channel === 'slack' || alertPrefs.channel === 'both';
      if (wantsSlack && !alertPrefs.webhookUrl.trim()) {
        if (origin === 'manual') {
          setAlertDispatchStatus({
            tone: 'error',
            message: 'Enter an HTTPS Slack Incoming Webhook URL before sending.',
          });
        }
        return;
      }

      setAlertDispatching(true);
      if (origin === 'manual') setAlertDispatchStatus(null);
      try {
        const token = await currentUser.getIdToken();
        const resp = await fetch('/api/alerts/revenue-threshold', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            channel: alertPrefs.channel,
            recipientEmail: currentUser.email ?? '',
            webhookUrl: alertPrefs.webhookUrl.trim(),
            severity: thresholdAlert.severity === 'critical' ? 'critical' : 'warning',
            rangeLabel: comparison.rangeLabel,
            storeCount: Math.max(1, locations.length),
            targetMonthlyRevenueUsd: thresholdAlert.targetMonthlyRevenueUsd,
            thresholdFloorUsd: thresholdAlert.thresholdFloorUsd,
            breachedMonthCount: thresholdAlert.breachedMonths.length,
            totalMonthCount: Math.max(1, comparison.monthCount),
            worstMonthLabel: thresholdAlert.worstMonthBreach.fullPeriodLabel,
            worstMonthActualUsd: thresholdAlert.worstMonthBreach.actualRevenue,
            worstMonthShortfallPercent: thresholdAlert.worstMonthBreach.shortfallPercent,
            worstMonthShortfallDollars: thresholdAlert.worstMonthBreach.shortfallDollars,
            alertSignature: thresholdAlert.alertSignature,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          emailStatus?: string;
          deliveredToEmail?: string | null;
          webhookStatus?: string;
          error?: string;
          warnings?: string[];
        };

        if (!resp.ok || !data.ok) {
          setAlertDispatchStatus({
            tone: 'error',
            message: data.error || 'Could not dispatch alert. Verify your webhook URL and retry.',
          });
          return;
        }

        const deliveredParts: string[] = [];
        if (data.emailStatus === 'sent' || data.emailStatus === 'queued') {
          deliveredParts.push(
            `Email${data.deliveredToEmail ? ` (${data.deliveredToEmail})` : ''}`
          );
        }
        if (data.webhookStatus === 'sent') {
          deliveredParts.push('Slack / Webhook');
        }
        setAlertDispatchStatus({
          tone: 'success',
          message:
            deliveredParts.length > 0
              ? `${origin === 'auto' ? 'Auto-notified' : 'Alert sent'} via ${deliveredParts.join(' + ')}.`
              : 'Alert processed.',
        });
      } catch (err) {
        setAlertDispatchStatus({
          tone: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Network error sending alert. Please retry.',
        });
      } finally {
        setAlertDispatching(false);
      }
    },
    [
      alertPrefs.channel,
      alertPrefs.webhookUrl,
      comparison.monthCount,
      comparison.rangeLabel,
      locations.length,
      thresholdAlert,
    ]
  );

  // Automatically notify once per unique >10% revenue drop signature when opted in
  useEffect(() => {
    if (!isThresholdAlertVisible || !alertPrefs.autoNotify) return;
    const sig = thresholdAlert.alertSignature;
    if (!sig || autoNotifiedSignaturesRef.current.has(sig)) return;
    if (!auth?.currentUser) return;
    const wantsSlack = alertPrefs.channel === 'slack' || alertPrefs.channel === 'both';
    if (wantsSlack && !alertPrefs.webhookUrl.trim()) return;

    autoNotifiedSignaturesRef.current.add(sig);
    void dispatchRevenueThresholdAlert('auto');
  }, [
    alertPrefs.autoNotify,
    alertPrefs.channel,
    alertPrefs.webhookUrl,
    dispatchRevenueThresholdAlert,
    isThresholdAlertVisible,
    thresholdAlert.alertSignature,
  ]);

  const visibleStoreIds = useMemo(
    () =>
      comparison.stores
        .map((s) => s.locationId)
        .filter((id) => !hiddenStoreIds.includes(id)),
    [comparison.stores, hiddenStoreIds]
  );

  const activeStoreCount = Math.max(1, comparison.stores.length);
  const activeLineTargetUsd =
    viewMode === 'stores'
      ? Math.round(activeTargetMonthlyUsd / activeStoreCount)
      : activeTargetMonthlyUsd;

  const chartData = useMemo<ComparisonChartDatum[]>(
    () =>
      comparison.series.map((pt) => {
        const baselineMetric =
          viewMode === 'stores' ? pt.averagePerStoreRevenue : pt.currentGrossRevenue;
        const varianceDollars = baselineMetric - activeLineTargetUsd;
        const variancePercent =
          activeLineTargetUsd > 0
            ? Math.round((varianceDollars / activeLineTargetUsd) * 1000) / 10
            : null;
        return {
          ...pt,
          targetMonthlyRevenue: activeLineTargetUsd,
          targetVarianceDollars: varianceDollars,
          targetVariancePercent: variancePercent,
        };
      }),
    [comparison.series, viewMode, activeLineTargetUsd]
  );

  const summaryModel = useMemo(
    () =>
      buildRevenueComparisonPngSummaryModel({
        comparison,
        viewMode,
        showTargetOverlay,
        targetMonthlyRevenueUsd: activeTargetMonthlyUsd,
        visibleStoreIds,
        isFiltered,
        totalLocationsCount,
      }),
    [
      comparison,
      viewMode,
      showTargetOverlay,
      activeTargetMonthlyUsd,
      visibleStoreIds,
      isFiltered,
      totalLocationsCount,
    ]
  );

  const yAxisDomain = useMemo<[number, number]>(() => {
    const values: number[] = [];
    for (const pt of chartData) {
      if (viewMode === 'yoy') {
        values.push(pt.currentGrossRevenue, pt.priorYearGrossRevenue);
      } else {
        for (const s of comparison.stores) {
          if (!visibleStoreIds.includes(s.locationId)) continue;
          const v = pt[s.seriesKey];
          if (typeof v === 'number') values.push(v);
        }
      }
      if (showTargetOverlay && pt.targetMonthlyRevenue > 0) {
        values.push(pt.targetMonthlyRevenue);
      }
    }
    const maxVal = Math.max(...values, 10_000);
    return [0, Math.ceil((maxVal * 1.15) / 1_000) * 1_000];
  }, [chartData, viewMode, comparison.stores, visibleStoreIds, showTargetOverlay]);

  const transitionSignature = `${viewMode}:${seriesFocus}:${activeDateRange}:${locations.length}:${activeTargetMonthlyUsd}`;

  const varianceBadgeMeta = useMemo(() => {
    const pct = summaryModel.targetVariancePercent;
    if (pct === null || !comparison.hasRevenueData || activeTargetMonthlyUsd <= 0) {
      return null;
    }
    if (pct > 0.5) {
      return {
        status: 'exceeds' as const,
        label: 'Exceeds Target',
        pct,
        toneClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        iconToneClass: 'text-emerald-600',
      };
    }
    if (pct < -0.5) {
      return {
        status: 'lags' as const,
        label: 'Lags Target',
        pct,
        toneClass:
          pct <= -15
            ? 'border-red-200 bg-red-50 text-red-800'
            : 'border-amber-200 bg-amber-50 text-amber-800',
        iconToneClass: pct <= -15 ? 'text-red-600' : 'text-amber-600',
      };
    }
    return {
      status: 'on_target' as const,
      label: 'On Target',
      pct,
      toneClass: 'border-[#1B7A78]/30 bg-[#1B7A78]/10 text-[#1B7A78]',
      iconToneClass: 'text-[#1B7A78]',
    };
  }, [summaryModel.targetVariancePercent, comparison.hasRevenueData, activeTargetMonthlyUsd]);

  const updateTargetRevenue = (nextUsd: number | null) => {
    setLocalTargetOverrideUsd(nextUsd);
    if (onChangeOperatorTargetMonthlyRevenue) {
      onChangeOperatorTargetMonthlyRevenue(nextUsd);
    }
  };

  const applyTargetMultiplier = (multiplier: number) => {
    if (comparison.averageMonthlyPortfolioRevenue <= 0) return;
    const rounded = Math.round((comparison.averageMonthlyPortfolioRevenue * multiplier) / 500) * 500;
    if (!showTargetOverlay) {
      handleSelectSeriesFocus('both');
    }
    updateTargetRevenue(rounded);
  };

  const toggleStoreLine = (locationId: string) => {
    setHiddenStoreIds((prev) => {
      const isHidden = prev.includes(locationId);
      if (isHidden) {
        return prev.filter((id) => id !== locationId);
      }
      // Always keep at least one store visible
      if (visibleStoreIds.length <= 1) return prev;
      return [...prev, locationId];
    });
  };

  const handleExportPng = async () => {
    if (exportingPng || !comparison.hasRevenueData) return;
    setExportingPng(true);
    try {
      await exportMonthlyRevenueComparisonPng({
        comparison,
        viewMode,
        showTargetOverlay,
        targetMonthlyRevenueUsd: activeTargetMonthlyUsd,
        visibleStoreIds,
        isFiltered,
        totalLocationsCount,
      });
      setExportSuccessNotice(true);
      window.setTimeout(() => setExportSuccessNotice(false), 2600);
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <section
      aria-label="Monthly Gross Revenue Trend Comparison"
      data-testid="portfolio-gross-revenue-comparison-chart"
      className="rounded-lg border border-slate-200 bg-white overflow-hidden"
    >
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-[#F8FAFC] px-5 py-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#1B7A78] shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#0A1628]">
              Monthly Gross Revenue Trend Comparison
            </h3>
            {varianceBadgeMeta && (
              <span
                key={`variance-badge-${varianceBadgeMeta.status}-${activeDateRange}`}
                data-testid="revenue-comparison-variance-badge"
                title={`Actual period revenue ${formatSignedUsd(summaryModel.targetVarianceDollars)} (${formatSignedPercent(varianceBadgeMeta.pct)}) vs. ${formatFinancialCurrency(activeTargetMonthlyUsd)}/mo operator projection`}
                className={`wbh-badge-enter inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold font-mono tabular-nums whitespace-nowrap ${varianceBadgeMeta.toneClass}`}
              >
                {varianceBadgeMeta.status === 'exceeds' ? (
                  <ArrowUpRight
                    className={`h-3.5 w-3.5 shrink-0 ${varianceBadgeMeta.iconToneClass}`}
                    aria-hidden="true"
                  />
                ) : varianceBadgeMeta.status === 'lags' ? (
                  <ArrowDownRight
                    className={`h-3.5 w-3.5 shrink-0 ${varianceBadgeMeta.iconToneClass}`}
                    aria-hidden="true"
                  />
                ) : (
                  <Minus
                    className={`h-3 w-3 shrink-0 ${varianceBadgeMeta.iconToneClass}`}
                    aria-hidden="true"
                  />
                )}
                <AnimatedCounter
                  value={varianceBadgeMeta.pct}
                  formatter={(v) => formatSignedPercent(v)}
                  durationMs={260}
                />
                <span className="font-sans font-semibold">{varianceBadgeMeta.label}</span>
              </span>
            )}
            <span className="text-xs text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-slate-500">
              {comparison.rangeLabel}
              {isFiltered
                ? ` · ${locations.length} of ${totalLocationsCount} store${totalLocationsCount === 1 ? '' : 's'}`
                : ` · ${locations.length} store${locations.length === 1 ? '' : 's'}`}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Benchmark actual monthly gross revenue against prior-year performance, store cohorts, and your dashed operator revenue projection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <PortfolioDateRangePicker
            value={activeDateRange}
            onChange={handleDateRangeChange}
            ariaLabel="Gross revenue comparison date range"
          />

          <div
            role="tablist"
            aria-label="Revenue comparison view mode"
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'yoy'}
              data-testid="revenue-comparison-mode-yoy"
              onClick={() => handleSelectViewMode('yoy')}
              className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'yoy'
                  ? 'bg-[#0A1628] text-white'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              YoY vs. Target
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'stores'}
              data-testid="revenue-comparison-mode-stores"
              onClick={() => handleSelectViewMode('stores')}
              className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'stores'
                  ? 'bg-[#0A1628] text-white'
                  : 'text-slate-600 hover:text-[#0A1628]'
              }`}
            >
              By Store
            </button>
          </div>

          <button
            type="button"
            data-testid="export-revenue-comparison-png-btn"
            disabled={exportingPng || !comparison.hasRevenueData}
            onClick={() => void handleExportPng()}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-md bg-[#0A1628] hover:bg-[#132542] disabled:opacity-50 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
          >
            {exportSuccessNotice ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>PNG Saved</span>
              </>
            ) : (
              <>
                <ImageDown className="h-3.5 w-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
                <span>{exportingPng ? 'Rendering PNG...' : 'Export PNG Summary'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Empty State */}
      {locations.length === 0 || !comparison.hasRevenueData ? (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <BarChart3 className="h-7 w-7 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-[#0A1628]">
            {isFiltered
              ? 'No revenue-generating stores match your active filters'
              : 'Add a store with monthly revenue to unlock Gross Revenue Comparison'}
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            {isFiltered
              ? 'Reset active filters to compare monthly gross revenue trends and benchmark against operator targets.'
              : 'Track one or more active locations to compare YoY performance, store cohorts, and operator revenue targets.'}
          </p>
          {isFiltered && onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-[#0A1628] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <>
          {/* 4-Column Executive KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/50">
            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">
                {comparison.rangeLabel} Gross Revenue
              </div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                <AnimatedCounter
                  value={comparison.totalCurrentRevenue}
                  formatter={(v) => formatFinancialCurrency(v)}
                  easing="easeOutExpo"
                  durationMs={480}
                  staggerDelayMs={0}
                  transitionKey={transitionSignature}
                  morphDigits={true}
                  highlightDelta={true}
                />
              </div>
              <div
                className={`mt-0.5 text-[11px] font-mono tabular-nums font-semibold ${
                  comparison.yoyDeltaDollars >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                <AnimatedCounter
                  value={comparison.yoyDeltaPercent}
                  formatter={formatSignedPercent}
                  easing="easeOutExpo"
                  durationMs={420}
                  staggerDelayMs={20}
                  transitionKey={transitionSignature}
                />{' '}
                YoY (
                <AnimatedCounter
                  value={comparison.yoyDeltaDollars}
                  formatter={formatSignedUsd}
                  easing="easeOutExpo"
                  durationMs={420}
                  staggerDelayMs={20}
                  transitionKey={transitionSignature}
                />
                )
              </div>
            </div>

            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">
                Operator Target Benchmark
              </div>
              <div
                data-testid="revenue-comparison-target-kpi"
                className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#9A742B]"
              >
                <AnimatedCounter
                  value={activeTargetMonthlyUsd}
                  formatter={(v) => `${formatFinancialCurrency(v)}/mo`}
                  easing="easeOutExpo"
                  durationMs={480}
                  staggerDelayMs={45}
                  transitionKey={transitionSignature}
                  morphDigits={true}
                  highlightDelta={true}
                />
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-600">
                {summaryModel.targetAttainmentPercent !== null ? (
                  <>
                    <span
                      className={`font-semibold ${
                        summaryModel.targetAttainmentPercent >= 100
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      <AnimatedCounter
                        value={summaryModel.targetAttainmentPercent}
                        formatter={(n) => `${n.toFixed(1)}%`}
                        easing="easeOutExpo"
                        durationMs={420}
                        staggerDelayMs={60}
                        transitionKey={transitionSignature}
                      />{' '}
                      attained
                    </span>
                    <span className="mx-1 text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span>
                      {summaryModel.monthsMeetingTarget}/{summaryModel.totalMonths} mo on target
                    </span>
                  </>
                ) : (
                  'Set target benchmark below'
                )}
              </div>
            </div>

            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">Monthly Portfolio Avg</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#1B7A78]">
                <AnimatedCounter
                  value={comparison.averageMonthlyPortfolioRevenue}
                  formatter={(v) => `${formatFinancialCurrency(v)}/mo`}
                  easing="easeOutExpo"
                  durationMs={480}
                  staggerDelayMs={90}
                  transitionKey={transitionSignature}
                  morphDigits={true}
                  highlightDelta={true}
                />
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 truncate">
                {comparison.peakMonthLabel
                  ? `Peak ${comparison.peakMonthLabel}: ${formatFinancialCurrency(comparison.peakMonthRevenue)}`
                  : `${formatFinancialCurrency(comparison.averageMonthlyPerStoreRevenue)}/mo per store`}
              </div>
            </div>

            <div className="px-5 py-3.5">
              <div className="text-[11px] font-medium text-slate-500">Top Performing Store</div>
              <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#0A1628]">
                {comparison.topStore ? (
                  <AnimatedCounter
                    value={comparison.topStore.averageMonthlyRevenue}
                    formatter={(v) => `${formatFinancialCurrency(v)}/mo`}
                    easing="easeOutExpo"
                    durationMs={480}
                    staggerDelayMs={135}
                    transitionKey={transitionSignature}
                    morphDigits={true}
                    highlightDelta={true}
                  />
                ) : (
                  '—'
                )}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                {comparison.topStore
                  ? `${comparison.topStore.shortName} · ${comparison.topStore.shareOfPortfolioPercent.toFixed(1)}% share`
                  : 'No active stores'}
              </div>
            </div>
          </div>

          {/* Series Focus Switcher & Target Revenue Benchmark Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-white px-5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {/* Actual Revenue vs. Projected Target Data Series Toggle */}
              <div
                role="tablist"
                aria-label="Toggle actual revenue and projected target data series"
                data-testid="revenue-series-focus-toggle"
                className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md shrink-0"
              >
                {(
                  [
                    { id: 'actual', label: 'Actual Revenue' },
                    { id: 'both', label: 'Actual + Target' },
                    { id: 'projected', label: 'Projected Target' },
                  ] as const
                ).map((tab) => {
                  const isActive = seriesFocus === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      data-testid={`revenue-series-tab-${tab.id}`}
                      onClick={() => handleSelectSeriesFocus(tab.id)}
                      className={`min-h-[30px] px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? tab.id === 'projected'
                            ? 'bg-[#C8A661] text-[#0A1628] shadow-2xs'
                            : 'bg-white text-[#0A1628] shadow-2xs'
                          : 'text-slate-600 hover:text-[#0A1628]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={showTargetOverlay}
                data-testid="toggle-target-revenue-overlay"
                onClick={handleToggleTargetOverlay}
                className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  showTargetOverlay
                    ? 'border-[#C8A661]/60 bg-[#C8A661]/12 text-[#0A1628]'
                    : 'border-slate-200 bg-white text-slate-500 hover:text-[#0A1628]'
                }`}
              >
                <span
                  className={`w-4 border-t-2 border-dashed ${
                    showTargetOverlay ? 'border-[#C8A661]' : 'border-slate-300'
                  }`}
                  aria-hidden="true"
                />
                <span>Target Line</span>
              </button>

              {showTargetOverlay && (
                <div className="inline-flex flex-wrap items-center gap-1.5">
                  <label
                    htmlFor="comparison-target-revenue-input"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 ml-1"
                  >
                    <Target className="w-3.5 h-3.5 text-[#9A742B]" aria-hidden="true" />
                    <span>Monthly Target:</span>
                  </label>
                  <div className="relative inline-flex items-center">
                    <span className="pointer-events-none absolute left-2 text-xs font-mono text-slate-400">
                      $
                    </span>
                    <input
                      id="comparison-target-revenue-input"
                      data-testid="comparison-target-revenue-input"
                      type="number"
                      min={1000}
                      max={5000000}
                      step={500}
                      value={activeTargetMonthlyUsd}
                      onChange={(e) => {
                        const parsed = Number(e.target.value);
                        if (Number.isFinite(parsed) && parsed > 0) {
                          updateTargetRevenue(Math.round(parsed));
                        }
                      }}
                      className="w-28 h-8 pl-5 pr-2 rounded-md border border-slate-300 bg-white font-mono text-xs font-semibold text-[#0A1628] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C8A661]"
                    />
                  </div>

                  <div className="inline-flex items-center gap-1">
                    {(
                      [
                        { label: '+10%', mult: 1.1 },
                        { label: '+20%', mult: 1.2 },
                        { label: '+35%', mult: 1.35 },
                      ] as const
                    ).map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => applyTargetMultiplier(chip.mult)}
                        className="h-7 px-2 rounded border border-slate-200 bg-slate-50 hover:border-[#C8A661] hover:text-[#0A1628] text-[11px] font-mono font-semibold text-slate-600 transition-colors cursor-pointer"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {viewMode === 'yoy' ? (
              <div
                key={`legend-yoy-${seriesFocus}`}
                className={`${
                  slideDirection === 'right' ? 'wbh-series-slide-right' : 'wbh-series-slide-left'
                } flex flex-wrap items-center gap-3 text-[11px] text-slate-500`}
              >
                {showActualSeries && (
                  <>
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#0A1628]">
                      <span className="w-3.5 h-0.5 bg-[#1B7A78] inline-block" aria-hidden="true" />
                      Actual Gross
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-3.5 border-t-2 border-dashed border-slate-400 inline-block"
                        aria-hidden="true"
                      />
                      Prior Year
                    </span>
                  </>
                )}
                {showTargetOverlay && activeLineTargetUsd > 0 && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#9A742B]">
                    <span
                      className="w-3.5 border-t-2 border-dashed border-[#C8A661] inline-block"
                      aria-hidden="true"
                    />
                    Projected Target ({formatFinancialCurrency(activeLineTargetUsd)}/mo)
                  </span>
                )}
                {showTargetOverlay && showActualSeries && thresholdAlert.hasAlert && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
                    <span
                      className="w-3.5 border-t-2 border-dotted border-red-600 inline-block"
                      aria-hidden="true"
                    />
                    −10% Alert Floor ({formatFinancialCurrency(thresholdAlert.thresholdFloorUsd)}/mo)
                  </span>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                {comparison.stores.map((store) => {
                  const isVisible = visibleStoreIds.includes(store.locationId);
                  return (
                    <button
                      key={store.locationId}
                      type="button"
                      aria-pressed={isVisible}
                      onClick={() => toggleStoreLine(store.locationId)}
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        isVisible
                          ? 'border-slate-300 bg-white text-[#0A1628]'
                          : 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: isVisible ? store.color : '#CBD5E1' }}
                        aria-hidden="true"
                      />
                      <span>{store.shortName}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Automated Revenue Threshold Alert Notification (>10% below operator target) */}
          {isThresholdAlertVisible && (
            <div
              role="alert"
              aria-live="polite"
              data-testid="revenue-threshold-alert-banner"
              data-alert-severity={thresholdAlert.severity}
              className={`wbh-enter mx-5 mt-3.5 rounded-lg border px-4 py-3 space-y-3 ${
                thresholdAlert.severity === 'critical'
                  ? 'border-red-200 bg-red-50/90 text-red-950'
                  : 'border-amber-200 bg-amber-50/90 text-amber-950'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
                      thresholdAlert.severity === 'critical'
                        ? 'border-red-200 bg-white text-red-700'
                        : 'border-amber-200 bg-white text-amber-700'
                    }`}
                  >
                    {thresholdAlert.severity === 'critical' ? (
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <BellRing className="h-4 w-4" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold tracking-tight">
                        {thresholdAlert.severity === 'critical'
                          ? 'Revenue Target Shortfall Alert'
                          : 'Threshold Watch: Below −10% Target Floor'}
                      </span>
                      <span
                        className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                          thresholdAlert.severity === 'critical'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {thresholdAlert.breachedMonths.length} of {comparison.monthCount} mo &gt;10%
                        below target
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Actual monthly gross revenue dropped below your{' '}
                      <span className="font-mono font-semibold text-[#0A1628] tabular-nums">
                        {formatFinancialCurrency(thresholdAlert.thresholdFloorUsd)}/mo
                      </span>{' '}
                      alert floor (−10% vs.{' '}
                      <span className="font-mono font-semibold tabular-nums">
                        {formatFinancialCurrency(thresholdAlert.targetMonthlyRevenueUsd)}/mo
                      </span>{' '}
                      target)
                      {thresholdAlert.worstMonthBreach && (
                        <>
                          . Deepest gap in{' '}
                          <span className="font-semibold text-[#0A1628]">
                            {thresholdAlert.worstMonthBreach.fullPeriodLabel}
                          </span>{' '}
                          at{' '}
                          <span className="font-mono font-semibold text-red-700 tabular-nums">
                            {formatFinancialCurrency(thresholdAlert.worstMonthBreach.actualRevenue)} (−
                            {thresholdAlert.worstMonthBreach.shortfallPercent.toFixed(1)}%, −
                            {formatFinancialCurrency(thresholdAlert.worstMonthBreach.shortfallDollars)})
                          </span>
                        </>
                      )}
                      .
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    data-testid="revenue-threshold-notify-toggle-btn"
                    aria-expanded={alertPanelOpen}
                    onClick={() => {
                      setAlertPanelOpen((prev) => !prev);
                      setAlertDispatchStatus(null);
                    }}
                    className="min-h-[32px] px-2.5 py-1 rounded bg-[#0A1628] hover:bg-[#132542] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Mail className="h-3.5 w-3.5 text-[#C8A661]" aria-hidden="true" />
                    <span>Email / Slack Alerts</span>
                  </button>
                  <button
                    type="button"
                    data-testid="revenue-threshold-recalibrate-btn"
                    onClick={() => applyTargetMultiplier(1.1)}
                    className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 bg-white hover:border-[#0A1628] text-[11px] font-semibold text-[#0A1628] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Recalibrate (+10%)
                  </button>
                  <button
                    type="button"
                    data-testid="revenue-threshold-dismiss-btn"
                    onClick={() => setDismissedAlertSignature(thresholdAlert.alertSignature)}
                    aria-label="Dismiss revenue threshold alert"
                    className="p-1.5 rounded text-slate-500 hover:text-[#0A1628] hover:bg-white/80 transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Inline Automated Email & Slack Alert Delivery Panel */}
              {alertPanelOpen && (
                <div
                  data-testid="revenue-threshold-notify-panel"
                  className="rounded-md border border-slate-200 bg-white p-3 text-[#0A1628] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A1628]">
                      <Settings2 className="h-3.5 w-3.5 text-[#1B7A78]" aria-hidden="true" />
                      <span>Automated Shortfall Notifications</span>
                    </div>
                    <div
                      role="group"
                      aria-label="Alert delivery channel"
                      className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5"
                    >
                      {(
                        [
                          { id: 'email', label: 'Email' },
                          { id: 'slack', label: 'Slack / Webhook' },
                          { id: 'both', label: 'Both' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateAlertPrefs({ channel: opt.id })}
                          className={`min-h-[28px] px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                            alertPrefs.channel === opt.id
                              ? 'bg-[#0A1628] text-white'
                              : 'text-slate-600 hover:text-[#0A1628]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                    {(alertPrefs.channel === 'email' || alertPrefs.channel === 'both') && (
                      <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                          Recipient Account Email
                        </div>
                        <div className="mt-0.5 font-mono text-xs font-semibold text-[#0A1628] truncate">
                          {auth?.currentUser?.email || 'Sign in to enable email alerts'}
                        </div>
                      </div>
                    )}

                    {(alertPrefs.channel === 'slack' || alertPrefs.channel === 'both') && (
                      <label className="block space-y-1">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                          Slack Incoming Webhook or HTTPS URL
                        </span>
                        <input
                          type="url"
                          data-testid="revenue-alert-webhook-input"
                          value={alertPrefs.webhookUrl}
                          onChange={(e) => updateAlertPrefs({ webhookUrl: e.target.value })}
                          placeholder="https://hooks.slack.com/services/T000/B000/XXXX"
                          className="w-full min-h-[34px] px-2.5 py-1 rounded border border-slate-300 bg-white font-mono text-xs text-[#0A1628] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1B7A78]"
                        />
                      </label>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        data-testid="revenue-alert-autonotify-checkbox"
                        checked={alertPrefs.autoNotify}
                        onChange={(e) => updateAlertPrefs({ autoNotify: e.target.checked })}
                        className="h-4 w-4 rounded border-slate-300 accent-[#0A1628]"
                      />
                      <span>Auto-notify once whenever a new &gt;10% monthly drop appears</span>
                    </label>

                    <button
                      type="button"
                      data-testid="revenue-alert-send-now-btn"
                      disabled={alertDispatching}
                      onClick={() => void dispatchRevenueThresholdAlert('manual')}
                      className="min-h-[34px] px-3.5 py-1.5 rounded-md bg-[#1B7A78] hover:bg-[#156361] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{alertDispatching ? 'Sending...' : 'Send Alert Now'}</span>
                    </button>
                  </div>

                  {alertDispatchStatus && (
                    <div
                      role="status"
                      data-testid="revenue-alert-dispatch-status"
                      className={`rounded px-2.5 py-1.5 text-xs font-medium ${
                        alertDispatchStatus.tone === 'success'
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border border-red-200 text-red-800'
                      }`}
                    >
                      {alertDispatchStatus.message}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Recharts Trend Comparison Visualization with Smooth Fade-In & Slide Series Transitions */}
          <div className="px-3 pb-5 pt-3 sm:px-5 overflow-hidden">
            <div
              key={`chart-stage-${seriesFocus}-${viewMode}-${activeDateRange}`}
              className={`${
                slideDirection === 'right' ? 'wbh-series-slide-right' : 'wbh-series-slide-left'
              } h-[310px] w-full min-w-0`}
              data-testid="gross-revenue-comparison-recharts"
            >
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <LineChart
                  key={`gross-rev-cmp-${seriesFocus}-${viewMode}-${activeDateRange}-${locations.length}-${equipment.length}`}
                  data={chartData}
                  margin={{ top: 16, right: 20, left: 6, bottom: 6 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: '#CBD5E1' }}
                    interval={activeDateRange === 'all' ? 2 : 0}
                  />
                  <YAxis
                    domain={yAxisDomain}
                    tickFormatter={formatAxisUsd}
                    tick={{
                      fill: '#0A1628',
                      fontSize: 11,
                      fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                    }}
                    tickLine={false}
                    axisLine={false}
                    width={62}
                  />
                  <Tooltip
                    isAnimationActive={true}
                    animationDuration={180}
                    content={
                      <GrossRevenueComparisonTooltip
                        viewMode={viewMode}
                        stores={comparison.stores}
                        visibleStoreIds={visibleStoreIds}
                        showTargetOverlay={showTargetOverlay}
                      />
                    }
                    cursor={{ stroke: '#94A3B8', strokeDasharray: '4 4', strokeWidth: 1 }}
                  />

                  {showActualSeries ? (
                    viewMode === 'yoy' ? (
                      <>
                        <Line
                          type="monotone"
                          dataKey="priorYearGrossRevenue"
                          name="Prior-Year Gross Revenue"
                          stroke="#64748B"
                          strokeWidth={1.85}
                          strokeDasharray="5 4"
                          dot={createAnimatedChartDot({
                            animationKey: `cmp-prior-${seriesFocus}-${activeDateRange}`,
                            r: activeDateRange === 'all' ? 2 : 2.75,
                            fill: '#FFFFFF',
                            stroke: '#64748B',
                            strokeWidth: 1.5,
                            baseDelayMs: 95,
                          })}
                          activeDot={{ r: 4.5, fill: '#64748B', stroke: '#FFFFFF', strokeWidth: 2 }}
                          isAnimationActive={true}
                          animationDuration={460}
                        />
                        <Line
                          type="monotone"
                          dataKey="currentGrossRevenue"
                          name="Actual Gross Revenue"
                          stroke="#1B7A78"
                          strokeWidth={2.75}
                          dot={(props: {
                            cx?: number;
                            cy?: number;
                            index?: number;
                            value?: number | string | null;
                            payload?: ComparisonChartDatum;
                          }) => {
                            const { cx, cy, index = 0, value, payload } = props;
                            if (
                              typeof cx !== 'number' ||
                              typeof cy !== 'number' ||
                              !Number.isFinite(cx) ||
                              !Number.isFinite(cy) ||
                              value === null ||
                              value === undefined
                            ) {
                              return null;
                            }
                            const isBreach =
                              showTargetOverlay &&
                              payload?.targetVariancePercent !== null &&
                              payload?.targetVariancePercent !== undefined &&
                              payload.targetVariancePercent < -10;
                            const baseR = activeDateRange === 'all' ? 2.5 : 3.5;
                            const delayMs = 60 + Math.min(index * 24, 340);
                            return (
                              <circle
                                key={`cmp-actual-${seriesFocus}-${activeDateRange}-dot-${index}`}
                                cx={cx}
                                cy={cy}
                                r={isBreach ? baseR + 0.85 : baseR}
                                fill={isBreach ? '#FEF2F2' : '#FFFFFF'}
                                stroke={isBreach ? '#DC2626' : '#1B7A78'}
                                strokeWidth={isBreach ? 2.25 : 2}
                                className="wbh-chart-dot-enter"
                                style={{ animationDelay: `${delayMs}ms` }}
                              />
                            );
                          }}
                          activeDot={{ r: 5.5, fill: '#0A1628', stroke: '#1B7A78', strokeWidth: 2 }}
                          isAnimationActive={true}
                          animationDuration={500}
                        />
                      </>
                    ) : (
                      comparison.stores
                        .filter((store) => visibleStoreIds.includes(store.locationId))
                        .map((store, idx) => (
                          <Line
                            key={store.locationId}
                            type="monotone"
                            dataKey={store.seriesKey}
                            name={store.storeName}
                            stroke={store.color}
                            strokeWidth={idx === 0 ? 2.6 : 2.1}
                            dot={createAnimatedChartDot({
                              animationKey: `cmp-store-${store.locationId}-${seriesFocus}-${activeDateRange}`,
                              r: activeDateRange === 'all' ? 2 : 3,
                              fill: '#FFFFFF',
                              stroke: store.color,
                              strokeWidth: 1.75,
                              baseDelayMs: 65 + idx * 30,
                            })}
                            activeDot={{
                              r: 5,
                              fill: store.color,
                              stroke: '#FFFFFF',
                              strokeWidth: 2,
                            }}
                            isAnimationActive={true}
                            animationDuration={480}
                          />
                        ))
                    )
                  ) : (
                    /* Subtle ghosted actual reference line when focused exclusively on Projected Target */
                    <Line
                      type="monotone"
                      dataKey={
                        viewMode === 'stores' ? 'averagePerStoreRevenue' : 'currentGrossRevenue'
                      }
                      name="Actual Reference"
                      stroke="#CBD5E1"
                      strokeWidth={1.5}
                      dot={false}
                      activeDot={{ r: 4, fill: '#94A3B8', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                      isAnimationActive={true}
                      animationDuration={360}
                    />
                  )}

                  {/* Dashed Operator Target Revenue Line Overlay */}
                  {showTargetOverlay && activeLineTargetUsd > 0 && (
                    <>
                      {viewMode === 'yoy' &&
                        showActualSeries &&
                        thresholdAlert.hasAlert &&
                        thresholdAlert.thresholdFloorUsd > 0 && (
                          <ReferenceLine
                            y={thresholdAlert.thresholdFloorUsd}
                            stroke="#DC2626"
                            strokeDasharray="3 4"
                            strokeOpacity={0.65}
                            label={{
                              value: `−10% Alert Floor (${formatAxisUsd(thresholdAlert.thresholdFloorUsd)})`,
                              position: 'insideBottomRight',
                              fill: '#B91C1C',
                              fontSize: 10,
                              fontWeight: 600,
                            }}
                          />
                        )}
                      <ReferenceLine
                        y={activeLineTargetUsd}
                        stroke="transparent"
                        label={{
                          value:
                            viewMode === 'stores'
                              ? `Target/Store ${formatAxisUsd(activeLineTargetUsd)}`
                              : `Target ${formatAxisUsd(activeLineTargetUsd)}/mo`,
                          position: 'insideTopRight',
                          fill: '#9E7C38',
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      />
                      <Line
                        type="linear"
                        dataKey="targetMonthlyRevenue"
                        name={
                          viewMode === 'stores'
                            ? 'Target Revenue / Store'
                            : 'Operator Target Revenue'
                        }
                        stroke="#C8A661"
                        strokeWidth={seriesFocus === 'projected' ? 2.85 : 2.25}
                        strokeDasharray="7 5"
                        dot={
                          seriesFocus === 'projected'
                            ? createAnimatedChartDot({
                                animationKey: `cmp-target-${seriesFocus}-${activeDateRange}`,
                                r: activeDateRange === 'all' ? 2.5 : 3.5,
                                fill: '#FFFFFF',
                                stroke: '#C8A661',
                                strokeWidth: 2,
                                baseDelayMs: 65,
                              })
                            : false
                        }
                        activeDot={{
                          r: 4.5,
                          fill: '#C8A661',
                          stroke: '#0A1628',
                          strokeWidth: 1.5,
                        }}
                        isAnimationActive={true}
                        animationDuration={380}
                      />
                    </>
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
