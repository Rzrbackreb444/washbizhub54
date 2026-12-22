import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Copy,
  ExternalLink,
  Lock,
  Mail,
  PhoneCall,
  Printer,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GSE_CONTACT } from '../config/grand-stage-exits';
import {
  buildGseCrmIntakeUrl,
  buildGseCrmSummaryText,
  copyTextToClipboard,
  leaseBandToYearsParam,
  type GseCrmBovParams,
} from '../lib/gseCrmHandoff';
import {
  fetchSharedBovSnapshot,
  isValidSharedBovToken,
  type SharedBovForecastYear,
  type SharedBovSnapshot,
} from '../lib/sharedBovSnapshot';
import { isKnownExampleAddress } from '../engines/bov-valuation-engine';

export interface SharedBovDossierPageProps {
  token: string;
  onNavigate: (path: string) => void;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function fmtCompactUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  return fmtUsd(value);
}

function formatAxisUsd(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `$${Math.round(value / 1_000)}k`;
  }
  return `$${Math.round(value)}`;
}

interface ForecastTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: SharedBovForecastYear }>;
}

function SharedForecastTooltip({ active, payload }: ForecastTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3.5 py-3 text-xs text-[#0A1628] min-w-[232px]">
      <div className="font-bold text-[#0A1628] pb-1.5 mb-1.5 border-b border-slate-100">
        {row.label}
      </div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-600">Upside (Value-Add)</span>
          <span className="font-semibold text-emerald-700">{fmtUsd(row.upsideRevenue)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans font-semibold text-[#0A1628]">Base Case Revenue</span>
          <span className="font-bold text-[#0A1628]">{fmtUsd(row.baseRevenue)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500">Conservative</span>
          <span className="text-slate-600">{fmtUsd(row.conservativeRevenue)}</span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1.5 mt-1.5 border-t border-slate-100">
          <span className="font-sans text-slate-500">Projected Base SDE</span>
          <span className="font-semibold text-[#1B7A78]">{fmtUsd(row.projectedSdeBase)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-sans text-slate-500">Implied Base Value</span>
          <span className="font-semibold text-[#9A742B]">{fmtUsd(row.projectedExitValueBase)}</span>
        </div>
      </div>
    </div>
  );
}

export default function SharedBovDossierPage({
  token,
  onNavigate,
}: SharedBovDossierPageProps) {
  const [snapshot, setSnapshot] = useState<SharedBovSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    if (!isValidSharedBovToken(token)) {
      setSnapshot(null);
      setLoading(false);
      return;
    }

    fetchSharedBovSnapshot(token)
      .then((data) => {
        if (!cancelled) {
          setSnapshot(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMessage('We could not load this private BOV dossier right now. Please try refreshing.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const currentUrl =
    typeof window !== 'undefined' && window.location?.href
      ? window.location.href
      : `https://washbizhub.com/bov/shared/${token}`;

  const crmParams = useMemo<GseCrmBovParams | null>(() => {
    if (!snapshot) return null;
    const isOwnedRe = snapshot.dealStructure === 'business_and_real_estate' || snapshot.annualRent <= 0;
    return {
      address: snapshot.locationLabel,
      gross: snapshot.annualGrossRevenue,
      sde: snapshot.sellerReportedSde,
      recastSde: snapshot.recastSde,
      asIsBov: snapshot.asIsTarget,
      asIsLow: snapshot.asIsLow,
      asIsHigh: snapshot.asIsHigh,
      optimizedBov: snapshot.exitOptimizedTarget,
      multiple: snapshot.impliedMultiple,
      leaseYears: leaseBandToYearsParam(snapshot.leaseTermBand, snapshot.dealStructure),
      monthlyRent: isOwnedRe ? 0 : Math.round(snapshot.annualRent / 12),
      dealStructure: snapshot.dealStructure,
      cleanbiGrade: snapshot.cleanbiGrade,
      cleanbiScore: snapshot.cleanbiScore,
      sbaBankabilityStatus: snapshot.sbaBankabilityStatus,
      sbaBuyerPoolPct: snapshot.asIsBuyerPoolPct,
      sharedBovUrl: currentUrl,
      source: 'shared_bov_dossier',
    };
  }, [snapshot, currentUrl]);

  const crmIntakeUrl = useMemo(() => buildGseCrmIntakeUrl(crmParams), [crmParams]);

  const gaugeGeometry = useMemo(() => {
    if (!snapshot) {
      return { lowPct: 25, targetPct: 50, highPct: 70, sbaPct: 60, exitPct: 85 };
    }
    const maxAxis = Math.max(
      1,
      snapshot.exitOptimizedHigh,
      snapshot.asIsHigh,
      snapshot.maxSbaSupportablePurchasePrice,
      snapshot.asIsTarget * 1.25
    );
    const minAxis = Math.max(0, Math.min(snapshot.asIsLow * 0.72, snapshot.asIsTarget * 0.55));
    const span = Math.max(1, maxAxis - minAxis);
    const toPct = (val: number) =>
      Math.max(4, Math.min(96, Math.round(((val - minAxis) / span) * 100)));
    const toSafeMarkerPct = (val: number) =>
      Math.max(14, Math.min(86, Math.round(((val - minAxis) / span) * 100)));

    return {
      lowPct: toPct(snapshot.asIsLow),
      targetPct: toSafeMarkerPct(snapshot.asIsTarget),
      highPct: toPct(snapshot.asIsHigh),
      sbaPct: toSafeMarkerPct(snapshot.maxSbaSupportablePurchasePrice),
      exitPct: toSafeMarkerPct(snapshot.exitOptimizedTarget),
    };
  }, [snapshot]);

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(currentUrl);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
    }
  };

  const handleCopyCrmSummary = async () => {
    if (!crmParams) return;
    const ok = await copyTextToClipboard(buildGseCrmSummaryText(crmParams));
    if (ok) {
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2400);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F7FA] text-[#0A1628]">
        <header className="bg-[#0A1628] text-white border-b border-[#C8A661]/30">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
            <span className="text-sm font-extrabold tracking-tight">
              WashBizHub <span className="text-[#C8A661]">×</span> Grand Stage Exits
            </span>
            <span className="text-xs font-mono text-slate-400">Loading Private Dossier...</span>
          </div>
        </header>
        <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-5">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0A1628]">
            Confidential Broker Opinion of Value (BOV) Dossier
          </h1>
          <div className="h-56 rounded-xl bg-white border border-slate-200 animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="h-28 rounded-xl bg-white border border-slate-200 animate-pulse" />
            <div className="h-28 rounded-xl bg-white border border-slate-200 animate-pulse" />
            <div className="h-28 rounded-xl bg-white border border-slate-200 animate-pulse" />
          </div>
          <div className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
        </main>
      </div>
    );
  }

  if (errorMessage || !snapshot) {
    return (
      <div className="min-h-screen bg-[#F4F7FA] text-[#0A1628] flex flex-col">
        <header className="bg-[#0A1628] text-white border-b border-[#C8A661]/30">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="text-sm font-extrabold tracking-tight cursor-pointer"
            >
              WashBizHub <span className="text-[#C8A661]">×</span> Grand Stage Exits
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/laundromat-valuation-calculator')}
              className="text-xs font-bold text-[#E5C989] hover:text-white cursor-pointer"
            >
              Open BOV Calculator →
            </button>
          </div>
        </header>
        <main className="flex-1 flex items-center justify-center p-6">
          <div
            data-testid="shared-bov-not-found"
            className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4 shadow-xs"
          >
            <div className="w-12 h-12 rounded-full bg-[#0A1628] text-[#C8A661] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-extrabold text-[#0A1628]">
              {errorMessage ? 'Unable to Load Shared BOV' : 'Private BOV Link Not Found'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {errorMessage ||
                'This private Broker Opinion of Value link is invalid or unavailable. Ask the sender for a fresh link or run a new valuation in under 60 seconds.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('/laundromat-valuation-calculator')}
                className="min-h-[42px] px-5 py-2.5 rounded-lg bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
              >
                <Calculator className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <span>Run Instant BOV Calculator</span>
              </button>
              <a
                href={crmIntakeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <span>Official Seller Intake →</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const createdDateLabel = new Date(snapshot.createdAtIso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const isOwnedRe = snapshot.dealStructure === 'business_and_real_estate' || snapshot.annualRent <= 0;
  const effectiveRentPct = isOwnedRe ? 0 : snapshot.rentToRevenuePct;

  const isExampleSnapshot =
    snapshot.locationLabel.toUpperCase().includes('[EXAMPLE]') ||
    isKnownExampleAddress(snapshot.locationLabel.replace(/^\[EXAMPLE\]\s*/i, ''));

  return (
    <div
      data-testid="shared-bov-dossier-page"
      className="min-h-screen bg-[#F4F7FA] text-[#0A1628] flex flex-col"
    >
      {/* Executive Read-Only Top Bar */}
      <header className="bg-[#0A1628] text-white border-b border-[#C8A661]/35 print:bg-white print:text-[#0A1628]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="text-sm sm:text-base font-extrabold tracking-tight text-white hover:text-[#E5C989] transition-colors cursor-pointer"
            >
              WashBizHub <span className="text-[#C8A661]">×</span> Grand Stage Exits
            </button>
            <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
              |
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
              <Lock className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              <span>Private Read-Only BOV Dossier</span>
            </span>
          </div>

          <div className="flex items-center gap-2 print:hidden shrink-0">
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-700 hover:border-[#C8A661] bg-[#0F1E36] text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  <span>Copy Link</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-700 hover:border-[#C8A661] bg-[#0F1E36] text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>Print / PDF</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {isExampleSnapshot && (
          <div
            data-testid="shared-bov-example-banner"
            className="rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-amber-400 text-[#0A1628] font-mono text-[10px] font-extrabold uppercase tracking-wider">
                EXAMPLE STORE
              </span>
              <span className="font-semibold">
                Illustrative sample valuation data only — not a verified valuation for a real operating store.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/laundromat-valuation-calculator')}
              className="text-xs font-extrabold underline text-[#0A1628] cursor-pointer"
            >
              Value a real store →
            </button>
          </div>
        )}
        {/* 1. HERO VALUATION & RED-TO-GREEN PRICE GAUGE */}
        <section
          aria-label="Broker Opinion of Value Executive Summary"
          className="rounded-xl bg-[#0A1628] text-white border border-slate-800 overflow-hidden shadow-sm"
        >
          <div className="px-6 py-5 border-b border-slate-800 flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#C8A661]">
                {isExampleSnapshot
                  ? 'EXAMPLE STORE · ILLUSTRATIVE BROKER OPINION OF VALUE'
                  : 'Confidential Broker Opinion of Value · Prepared for Partners, CPAs & SBA Lenders'}
              </div>
              <h1
                data-testid="shared-bov-location"
                className="text-xl sm:text-2xl font-extrabold tracking-tight text-white"
              >
                {snapshot.locationLabel}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-300">
                <span>
                  {isOwnedRe ? 'Business + Real Estate Owned' : 'Business Only (Leased)'}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span>Lease: {snapshot.leaseTermLabel}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span>
                  CLEANBI™ Grade{' '}
                  <strong className="font-mono text-[#E5C989] tabular-nums">
                    {snapshot.cleanbiGrade} ({snapshot.cleanbiScore}/100)
                  </strong>
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono text-slate-400">Snapshot {createdDateLabel}</span>
              </div>
            </div>

            <div className="text-left sm:text-right shrink-0">
              <div className="text-[11px] uppercase tracking-wide text-slate-400">
                SBA 7(a) Underwriting Status
              </div>
              <div className="text-sm font-extrabold text-[#E5C989] mt-0.5">
                {snapshot.sbaBankabilityStatus}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-400">
                Score {snapshot.sbaBankabilityScore}/100 · {snapshot.dscrAtTargetPrice.toFixed(2)}x DSCR
              </div>
            </div>
          </div>

          {/* 3 Primary Valuation KPIs */}
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <span>Defensible As-Is BOV</span>
                  <span className="font-mono text-[#E5C989] normal-case tabular-nums">
                    {snapshot.impliedMultiple.toFixed(2)}x SDE
                  </span>
                </div>
                <div
                  data-testid="shared-bov-as-is-target"
                  className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-white"
                >
                  {fmtUsd(snapshot.asIsTarget)}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-300">
                  Range {fmtCompactUsd(snapshot.asIsLow)} – {fmtCompactUsd(snapshot.asIsHigh)}
                </div>
              </div>

              <div className="rounded-lg bg-[#0F172A] border border-emerald-500/35 p-4 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                  <span>Exit-Optimized Target</span>
                  <span className="font-mono text-emerald-300 normal-case tabular-nums">
                    {snapshot.exitOptimizedMultiple.toFixed(2)}x SDE
                  </span>
                </div>
                <div
                  data-testid="shared-bov-exit-target"
                  className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-300"
                >
                  {fmtUsd(snapshot.exitOptimizedTarget)}
                </div>
                <div className="text-xs font-mono tabular-nums text-emerald-200">
                  {snapshot.totalEquityUplift > 0
                    ? `+${fmtUsd(snapshot.totalEquityUplift)} pre-listing equity lift`
                    : 'Already positioned near top-of-range'}
                </div>
              </div>

              <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <span>SBA 7(a) Buyer Pool</span>
                  <span className="font-mono text-[#E5C989] normal-case tabular-nums">
                    {snapshot.dscrAtTargetPrice.toFixed(2)}x DSCR
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                  <span className="text-2xl sm:text-3xl font-extrabold text-[#E5C989]">
                    {snapshot.asIsBuyerPoolPct}%
                  </span>
                  {snapshot.exitOptimizedBuyerPoolPct > snapshot.asIsBuyerPoolPct && (
                    <span className="text-xs font-bold text-emerald-300">
                      → {snapshot.exitOptimizedBuyerPoolPct}% optimized
                    </span>
                  )}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-300">
                  SBA Price Ceiling {fmtCompactUsd(snapshot.maxSbaSupportablePurchasePrice)}
                </div>
              </div>
            </div>

            {/* Red-to-Green Institutional Price Gauge */}
            <div className="space-y-2.5 pt-1" data-testid="shared-bov-price-gauge">
              <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-semibold text-slate-300">
                <span>Distressed / Low Offer</span>
                <span className="hidden sm:inline">Defensible As-Is Range</span>
                <span className="text-emerald-300 text-right">Exit-Optimized Ceiling</span>
              </div>

              <div className="relative pt-6 pb-7">
                <div className="h-3.5 w-full rounded-full bg-gradient-to-r from-red-600 via-amber-500 to-emerald-500 shadow-inner relative">
                  <div
                    className="absolute top-0 bottom-0 rounded-full border border-white/75 bg-white/20"
                    style={{
                      left: `${gaugeGeometry.lowPct}%`,
                      width: `${Math.max(4, gaugeGeometry.highPct - gaugeGeometry.lowPct)}%`,
                    }}
                  />

                  {/* SBA Ceiling Marker */}
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-10"
                    style={{ left: `${gaugeGeometry.sbaPct}%` }}
                  >
                    <div className="w-1 h-5 rounded-full bg-[#E5C989] mx-auto" />
                    <div className="mt-1 px-1.5 py-0.5 rounded bg-[#0F172A] border border-[#C8A661]/60 text-[10px] font-mono font-bold text-[#E5C989] whitespace-nowrap tabular-nums">
                      SBA {fmtCompactUsd(snapshot.maxSbaSupportablePurchasePrice)}
                    </div>
                  </div>

                  {/* As-Is Marker */}
                  <div
                    className="absolute -top-6 -translate-x-1/2 z-20 flex flex-col items-center"
                    style={{ left: `${gaugeGeometry.targetPct}%` }}
                  >
                    <span className="px-2 py-0.5 rounded bg-white text-[#0A1628] text-[10px] font-mono font-extrabold whitespace-nowrap shadow tabular-nums">
                      As-Is {fmtCompactUsd(snapshot.asIsTarget)}
                    </span>
                    <span className="w-2.5 h-2.5 rounded-full bg-white border-2 border-[#0A1628] mt-1 shadow" />
                  </div>

                  {/* Exit-Optimized Marker */}
                  {snapshot.totalEquityUplift >= 10_000 && (
                    <div
                      className="absolute -top-6 -translate-x-1/2 z-20 flex flex-col items-center"
                      style={{ left: `${gaugeGeometry.exitPct}%` }}
                    >
                      <span className="px-2 py-0.5 rounded bg-emerald-400 text-[#0A1628] text-[10px] font-mono font-extrabold whitespace-nowrap shadow tabular-nums">
                        Exit {fmtCompactUsd(snapshot.exitOptimizedTarget)}
                      </span>
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-300 border-2 border-[#0A1628] mt-1 shadow" />
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 border-t border-slate-800 pt-2.5">
                <span>{snapshot.sbaBankabilityHeadline}</span>
                {snapshot.realEstateValue > 0 && (
                  <span className="font-mono text-[11px] text-[#E5C989] tabular-nums">
                    Includes Real Estate Value: {fmtUsd(snapshot.realEstateValue)}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. UNDERWRITING BASELINE METRICS GRID */}
        <section
          aria-label="Key Financial Ratios"
          className="grid grid-cols-2 sm:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden"
        >
          <div className="p-4">
            <div className="text-[11px] font-semibold text-slate-500">Annual Gross Revenue</div>
            <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-[#0A1628]">
              {fmtUsd(snapshot.annualGrossRevenue)}
            </div>
            <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
              {snapshot.totalMachines} machines est.
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-semibold text-slate-500">Recast Bankable SDE</div>
            <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-emerald-700">
              {fmtUsd(snapshot.recastSde)}
            </div>
            <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
              Reported {fmtUsd(snapshot.sellerReportedSde)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-semibold text-slate-500">Occupancy / Rent Ratio</div>
            <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-[#0A1628]">
              {effectiveRentPct.toFixed(1)}%
            </div>
            <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
              {isOwnedRe ? 'Owned RE ($0 rent)' : `${fmtUsd(snapshot.annualRent / 12)}/mo`}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-semibold text-slate-500">Utility Ratio &amp; CapEx</div>
            <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-[#0A1628]">
              {snapshot.utilityToRevenuePct.toFixed(1)}%
            </div>
            <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
              CapEx Haircut {snapshot.retoolCapexDeduction > 0 ? `-${fmtCompactUsd(snapshot.retoolCapexDeduction)}` : '$0'}
            </div>
          </div>
        </section>

        {/* 3. PLAIN-ENGLISH VERDICT & BUYER/LENDER ALERTS */}
        <section
          aria-label="Plain-English Deal Verdict"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#1B7A78]" aria-hidden="true" />
              <h2 className="text-sm sm:text-base font-extrabold text-[#0A1628]">
                Plain-English Valuation Verdict
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              CLEANBI™ Equation Audit
            </span>
          </div>

          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 space-y-1.5">
                <div className="text-xs font-extrabold uppercase tracking-wide text-[#0A1628]">
                  What It&rsquo;s Worth Right Now (As-Is)
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {snapshot.worthRightNowSummary}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 space-y-1.5">
                <div className="text-xs font-extrabold uppercase tracking-wide text-emerald-900">
                  What It&rsquo;s Worth After Pre-Listing Optimization
                </div>
                <p className="text-xs sm:text-sm text-emerald-950 leading-relaxed">
                  {snapshot.afterFixesSummary}
                </p>
              </div>
            </div>

            {snapshot.alerts.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="text-xs font-bold text-[#0A1628]">
                  Underwriting Risk Flags Checked by Buyers &amp; SBA Lenders
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {snapshot.alerts.map((alert, idx) => (
                    <div
                      key={`${alert.title}-${idx}`}
                      className={`rounded-lg border px-3.5 py-2.5 flex items-start gap-2.5 text-xs ${
                        alert.severity === 'danger'
                          ? 'bg-red-50 border-red-200 text-red-900'
                          : 'bg-amber-50 border-amber-200 text-amber-950'
                      }`}
                    >
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          alert.severity === 'danger' ? 'text-red-600' : 'text-amber-600'
                        }`}
                        aria-hidden="true"
                      />
                      <div>
                        <div className="font-bold">{alert.title}</div>
                        <p className="mt-0.5 leading-snug opacity-90">{alert.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 4. 3-YEAR REVENUE FORECAST PROJECTION CHART */}
        {snapshot.threeYearForecast.length > 0 && (
          <section
            data-testid="shared-bov-three-year-forecast"
            aria-label="3-Year Revenue Forecast Projection"
            className="bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1B7A78]">
                  <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>3-Year Revenue &amp; Exit Equity Projection</span>
                </div>
                <h2 className="text-sm sm:text-base font-extrabold text-[#0A1628] mt-0.5">
                  3-Year Revenue Forecast (Conservative · Base · Value-Add Upside)
                </h2>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-400 inline-block" />
                  <span>Conservative</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[#0A1628]">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#2BB5B2] inline-block" />
                  <span>Base Case</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                  <span>Upside</span>
                </span>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <div className="h-[260px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <ComposedChart
                    data={snapshot.threeYearForecast}
                    margin={{ top: 14, right: 20, left: 8, bottom: 6 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => formatAxisUsd(Number(v))}
                      tick={{
                        fontSize: 11,
                        fill: '#0A1628',
                        fontFamily: 'Schibsted Grotesk Variable, system-ui, sans-serif',
                      }}
                      axisLine={false}
                      tickLine={false}
                      width={64}
                    />
                    <Tooltip content={<SharedForecastTooltip />} />
                    {snapshot.annualGrossRevenue > 0 && (
                      <ReferenceLine
                        y={snapshot.annualGrossRevenue}
                        stroke="#0A1628"
                        strokeDasharray="4 4"
                        label={{
                          value: `Current (${formatAxisUsd(snapshot.annualGrossRevenue)})`,
                          position: 'insideTopLeft',
                          fill: '#0A1628',
                          fontSize: 10,
                        }}
                      />
                    )}
                    <Bar
                      dataKey="conservativeRevenue"
                      name="Conservative"
                      fill="#94A3B8"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={42}
                    />
                    <Bar
                      dataKey="baseRevenue"
                      name="Base Case"
                      fill="#2BB5B2"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={42}
                    />
                    <Bar
                      dataKey="upsideRevenue"
                      name="Upside"
                      fill="#10B981"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={42}
                    />
                    <Line
                      type="monotone"
                      dataKey="projectedSdeBase"
                      name="Projected Base SDE"
                      stroke="#C8A661"
                      strokeWidth={2}
                      dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#C8A661', strokeWidth: 2 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              <div className="border border-slate-200 rounded-md overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-slate-200 text-slate-500">
                      <th className="text-left font-medium py-2.5 px-3.5">Horizon</th>
                      <th className="text-right font-medium py-2.5 px-3.5">Conservative</th>
                      <th className="text-right font-medium py-2.5 px-3.5 text-[#0A1628]">Base Case</th>
                      <th className="text-right font-medium py-2.5 px-3.5 text-emerald-700">Upside</th>
                      <th className="text-right font-medium py-2.5 px-3.5">Est. Base SDE</th>
                      <th className="text-right font-medium py-2.5 px-3.5">Implied Value (Base)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {snapshot.threeYearForecast.map((row) => (
                      <tr key={row.yearNumber} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3.5 font-sans font-semibold text-[#0A1628]">
                          {row.label}
                        </td>
                        <td className="py-2.5 px-3.5 text-right text-slate-600">
                          {fmtUsd(row.conservativeRevenue)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-bold text-[#0A1628]">
                          {fmtUsd(row.baseRevenue)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-semibold text-emerald-700">
                          {fmtUsd(row.upsideRevenue)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right text-[#1B7A78] font-medium">
                          {fmtUsd(row.projectedSdeBase)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-semibold text-[#9A742B]">
                          {fmtUsd(row.projectedExitValueBase)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* 5. 90 / 180 / 365-DAY EXIT PLAYBOOK */}
        {snapshot.exitPlaybook.length > 0 && (
          <section
            data-testid="shared-bov-exit-playbook"
            aria-label="90, 180, and 365-Day Exit Strategy Playbook"
            className="bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#9E7C38]">
                  Pre-Listing Execution Roadmap
                </div>
                <h2 className="text-sm sm:text-base font-extrabold text-[#0A1628] mt-0.5">
                  90 / 180 / 365-Day Exit Playbook
                </h2>
              </div>
              {snapshot.totalEquityUplift > 0 && (
                <span className="text-xs font-mono font-extrabold text-emerald-700 tabular-nums">
                  Target Lift +{fmtUsd(snapshot.totalEquityUplift)}
                </span>
              )}
            </div>

            <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
              {snapshot.exitPlaybook.map((step) => (
                <div
                  key={`${step.horizon}-${step.priority}`}
                  className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#1B7A78]">
                        {step.horizon}
                      </span>
                      <span className="text-xs font-mono font-extrabold text-emerald-700 tabular-nums">
                        +{fmtUsd(step.estimatedEquityLift)}
                      </span>
                    </div>
                    <h3 className="text-sm font-extrabold text-[#0A1628] leading-snug">
                      {step.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{step.actionPlan}</p>
                  </div>

                  <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                    <span>Est. Cost ~{fmtUsd(step.estimatedCost)}</span>
                    <span className="inline-flex items-center gap-1 text-[#0A1628] font-semibold">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                      <span>Phase {step.priority}</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 6. NICK KREMERS DIRECT ADVISORY CONTACT & 1-CLICK CONFIDENTIAL INTAKE CTA */}
        <section
          data-testid="shared-bov-broker-contact"
          aria-label="Grand Stage Exits Confidential Listing Advisory"
          className="rounded-xl bg-[#0A1628] text-white border border-[#C8A661]/45 p-6 sm:p-7"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#C8A661]">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Grand Stage Exits · Confidential Listing Advisory</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Ready for a Confidential, Broker-Verified Exit Plan?
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Review this BOV directly with <strong className="text-white">{GSE_CONTACT.brokerName}</strong> ({GSE_CONTACT.brokerRoleLine}). Your active valuation figures carry straight into our official confidential intake—strictly NDA-protected with zero staff or customer disruption.
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-200">
                <a
                  href={GSE_CONTACT.deskPhoneHref}
                  className="inline-flex items-center gap-1.5 font-mono font-bold text-[#E5C989] hover:text-white tabular-nums"
                >
                  <PhoneCall className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Grand Stage Exits Desk: {GSE_CONTACT.deskPhoneDisplay}</span>
                </a>
                <span className="text-slate-600 hidden sm:inline" aria-hidden="true">|</span>
                <span className="text-slate-400">{GSE_CONTACT.tagline}</span>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl bg-[#081121] border border-slate-700/80 p-4 sm:p-5 space-y-2.5 print:hidden">
              <a
                href={crmIntakeUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="shared-bov-crm-intake-cta"
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-colors text-center leading-snug"
              >
                <span>Start Official Grand Stage Exits Seller Intake →</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </a>

              <button
                type="button"
                data-testid="shared-bov-copy-crm-summary"
                onClick={handleCopyCrmSummary}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0F1E36] hover:bg-slate-800 border border-slate-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedSummary ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span>BOV Summary Copied for CRM</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                    <span>Copy BOV Summary for CRM</span>
                  </>
                )}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={GSE_CONTACT.deskPhoneHref}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-700 hover:border-[#C8A661]/60 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <PhoneCall className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  <span>Call GSE Desk</span>
                </a>
                <a
                  href={`mailto:${GSE_CONTACT.email}?subject=Confidential%20BOV%20Review%20-%20${encodeURIComponent(snapshot.locationLabel)}`}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-700 hover:border-[#C8A661]/60 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
                  <span>Email Nick</span>
                </a>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('/laundromat-valuation-calculator')}
                className="w-full pt-1 text-[11px] font-semibold text-slate-400 hover:text-[#E5C989] inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <span>Model a custom scenario in the BOV Calculator</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
