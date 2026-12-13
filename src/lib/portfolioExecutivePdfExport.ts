/**
 * WashBizHub Executive Portfolio & Live Deal Dossier PDF Export Generator
 *
 * Pure TypeScript PDF 1.4 binary vector generator (zero external runtime dependencies):
 *  - Page 1: My Stores Portfolio Executive Summary, Store-by-Store NOI Ledger,
 *            Fleet Readiness & SBA Occupancy Guardrail Audit.
 *  - Page 2: Interactive Multi-Store ROI & Cash-Flow Projection Schedule (Year 1..N),
 *            Capital Structure / DSCR / IRR Summary, and Vector Per-Store NOI Chart.
 *  - Page 3: Live Deal Dossier Performance Metrics (Valuation Band, SBA DSCR,
 *            Water-Bill Audit, Data Confidence, EIA/Census Signals) & Pipeline Rollup.
 */

import type { MaintenanceHealthReport } from '../engines/portfolio-analytics';
import type { PortfolioRoiProjectionResult } from '../engines/portfolio-roi-projection';
import type {
  BuyerSellerPricingResult,
  SyncedCleanbiLocation,
} from '../engines/active-deal-pricing';
import type {
  DealSimulatorProInput,
  DealSimulatorProOutput,
} from '../engines/deal-simulator-pro';
import type {
  DossierReconResponse,
  LiveCallBusinessInputs,
  LiveDossierUnderwriting,
  SavedBrokerDossier,
} from '../types/deal-dossier';
import type {
  CensusDemographicsResult,
  ConfidenceScoreBreakdown,
  UtilityRatesResult,
  WaterBillAuditResult,
} from '../../shared/schemas/underwritingIntel';

export interface LiveDealDossierPerformanceSnapshot {
  propertyLabel: string;
  cleanbiGrade: string;
  cleanbiScore: number | null;
  askingPrice: number;
  recommendedAskingPrice: number;
  maxSbaBankableOffer: number;
  targetNegotiationPrice: number;
  annualGrossRevenue: number;
  annualSde: number;
  annualDebtService: number;
  year1NetCashFlow: number;
  dscr: number;
  dscrBankable: boolean;
  rentToRevenuePct: number;
  cashOnCashRoiPct: number;
  dataConfidencePct: number;
  dataConfidenceLabel: string;
  waterAuditVerdictLabel: string | null;
  electricCentsPerKwh: number | null;
  gasDollarsPerMcf: number | null;
  renterDensityPct: number | null;
  medianHouseholdIncome: number | null;
  underwritingNotes: string[];
}

export interface PortfolioExecutivePdfPayload {
  portfolioTitle?: string;
  preparedFor?: string;
  dateRangeLabel: string;
  isSubsetFiltered: boolean;
  totalPortfolioLocationCount: number;
  projection: PortfolioRoiProjectionResult;
  maintenanceReport: MaintenanceHealthReport;
  liveDealDossier: LiveDealDossierPerformanceSnapshot | null;
  savedDossiers?: readonly SavedBrokerDossier[];
  generatedDateIso?: string;
}

type Rgb = readonly [number, number, number];

const NAVY: Rgb = [0.039, 0.086, 0.157]; // #0A1628
const NAVY_MID: Rgb = [0.106, 0.212, 0.365]; // #1B365D
const GOLD: Rgb = [0.784, 0.651, 0.38]; // #C8A661
const TEAL: Rgb = [0.106, 0.478, 0.471]; // #1B7A78
const EMERALD: Rgb = [0.02, 0.471, 0.341];
const AMBER: Rgb = [0.71, 0.43, 0.04];
const ROSE: Rgb = [0.745, 0.071, 0.235];
const SLATE_DARK: Rgb = [0.12, 0.16, 0.23];
const SLATE_MUTED: Rgb = [0.39, 0.45, 0.55];
const BORDER_LIGHT: Rgb = [0.85, 0.88, 0.92];
const BG_SOFT: Rgb = [0.965, 0.976, 0.988];
const WHITE: Rgb = [1, 1, 1];

function sanitizeAscii(text: string): string {
  return String(text || '')
    .replace(/™/g, '(TM)')
    .replace(/—|–/g, '-')
    .replace(/·/g, ' | ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/×/g, 'x')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/±/g, '+/-')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/★/g, '*')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdf(text: string): string {
  return sanitizeAscii(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function fmtUsd(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(safe);
}

function fmtCompactUsd(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}k`;
  return `${sign}$${Math.round(abs)}`;
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizeAscii(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class ExecutivePdfCanvas {
  private ops: string[] = [];

  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    fill?: Rgb,
    stroke?: Rgb,
    lineWidth = 0.75
  ) {
    this.ops.push('q');
    if (fill) this.ops.push(`${fill[0]} ${fill[1]} ${fill[2]} rg`);
    if (stroke) {
      this.ops.push(`${lineWidth} w`);
      this.ops.push(`${stroke[0]} ${stroke[1]} ${stroke[2]} RG`);
    }
    this.ops.push(`${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re`);
    if (fill && stroke) this.ops.push('B');
    else if (fill) this.ops.push('f');
    else if (stroke) this.ops.push('S');
    this.ops.push('Q');
  }

  line(x1: number, y1: number, x2: number, y2: number, stroke: Rgb, width = 0.6) {
    this.ops.push('q');
    this.ops.push(`${width} w ${stroke[0]} ${stroke[1]} ${stroke[2]} RG`);
    this.ops.push(`${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
    this.ops.push('Q');
  }

  text(
    x: number,
    y: number,
    value: string,
    opts?: { font?: 'F1' | 'F2' | 'F3'; size?: number; rgb?: Rgb }
  ) {
    const font = opts?.font ?? 'F1';
    const size = opts?.size ?? 9;
    const rgb = opts?.rgb ?? SLATE_DARK;
    this.ops.push('BT');
    this.ops.push(`/${font} ${size.toFixed(1)} Tf`);
    this.ops.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} rg`);
    this.ops.push(`1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm`);
    this.ops.push(`(${escapePdf(value)}) Tj`);
    this.ops.push('ET');
  }

  toStream(): string {
    return this.ops.join('\n');
  }
}

function drawExecutiveHeaderFooter(
  p: ExecutivePdfCanvas,
  pageNum: number,
  totalPages: number,
  dateStr: string,
  subtitle: string
) {
  // Navy top bar
  p.rect(0, 728, 612, 64, NAVY);
  p.rect(0, 724, 612, 4, GOLD);

  p.text(36, 764, 'WASHBIZHUB | EXECUTIVE PORTFOLIO & DEAL DOSSIER BRIEF', {
    font: 'F2',
    size: 10.5,
    rgb: GOLD,
  });
  p.text(36, 746, subtitle.slice(0, 74), {
    font: 'F2',
    size: 11.5,
    rgb: WHITE,
  });
  p.text(36, 734, `Generated ${dateStr}  |  Deterministic Commercial Laundry Underwriting`, {
    font: 'F1',
    size: 7.4,
    rgb: [0.76, 0.82, 0.9],
  });

  p.text(468, 764, 'CONFIDENTIAL', { font: 'F2', size: 8.5, rgb: WHITE });
  p.text(468, 751, `Page ${pageNum} of ${totalPages}`, {
    font: 'F1',
    size: 8,
    rgb: [0.85, 0.88, 0.92],
  });

  // Footer rule
  p.line(36, 42, 576, 42, BORDER_LIGHT, 0.6);
  p.text(
    36,
    29,
    'WashBizHub Multi-Store Portfolio & Live Deal Dossier Report | SBA SOP 50 10 8.1 Guardrails | washbizhub.com',
    { font: 'F1', size: 7, rgb: SLATE_MUTED }
  );
  p.text(532, 29, `Page ${pageNum}/${totalPages}`, {
    font: 'F2',
    size: 7.2,
    rgb: NAVY,
  });
}

function buildPage1PortfolioSummary(
  payload: PortfolioExecutivePdfPayload,
  dateStr: string,
  totalPages: number
): string {
  const p = new ExecutivePdfCanvas();
  const { projection, maintenanceReport, dateRangeLabel, isSubsetFiltered } = payload;
  const title = payload.portfolioTitle || 'My Stores Multi-Location Portfolio Summary';

  drawExecutiveHeaderFooter(
    p,
    1,
    totalPages,
    dateStr,
    `${title} (${projection.includedLocationCount} Tracked Store${projection.includedLocationCount === 1 ? '' : 's'})`
  );

  // Scope banner
  const scopeDesc = isSubsetFiltered
    ? `Filtered Scope: ${projection.includedLocationCount} of ${payload.totalPortfolioLocationCount} portfolio locations | Horizon: ${projection.assumptions.projectionYears}-Yr Projection | Window: ${dateRangeLabel}`
    : `Full Portfolio Scope: ${projection.includedLocationCount} location${projection.includedLocationCount === 1 ? '' : 's'} (${projection.includedMachineCount} tracked machines) | Horizon: ${projection.assumptions.projectionYears}-Yr Projection | Window: ${dateRangeLabel}`;
  p.rect(36, 690, 540, 22, BG_SOFT, BORDER_LIGHT, 0.6);
  p.text(44, 698, scopeDesc.slice(0, 106), { font: 'F2', size: 7.5, rgb: NAVY });

  // 4 Headline Executive KPI Cards
  const kpis = [
    {
      label: 'TOTAL PORTFOLIO VALUE',
      value: fmtUsd(projection.totalEnterpriseValue),
      sub: `${projection.effectiveExitMultiple.toFixed(2)}x blended exit multiple`,
      fill: NAVY,
      titleRgb: GOLD,
      valRgb: WHITE,
      subRgb: [0.8, 0.85, 0.92] as Rgb,
    },
    {
      label: 'AGGREGATE ANNUAL NOI',
      value: fmtUsd(projection.year1AggregateNoi),
      sub: `${fmtUsd(projection.year1MonthlyNoi)}/mo | ${projection.year1NoiMarginPct.toFixed(1)}% margin`,
      fill: BG_SOFT,
      titleRgb: TEAL,
      valRgb: projection.year1AggregateNoi >= 0 ? EMERALD : ROSE,
      subRgb: SLATE_MUTED,
    },
    {
      label: 'ANNUAL GROSS REVENUE',
      value: fmtUsd(projection.year1GrossRevenue),
      sub: `Rent ${projection.year1RentToRevenuePct.toFixed(1)}% (${fmtCompactUsd(projection.year1AnnualRent)}/yr)`,
      fill: BG_SOFT,
      titleRgb: NAVY_MID,
      valRgb: NAVY,
      subRgb: SLATE_MUTED,
    },
    {
      label: 'CLEANBI & FLEET HEALTH',
      value:
        projection.summary.averageCleanbiScore !== null
          ? `${projection.summary.averageCleanbiScore.toFixed(1)} (${projection.summary.averageCleanbiGrade ?? 'N/A'})`
          : 'Unscored',
      sub: `${maintenanceReport.healthPercent}% operational (${maintenanceReport.flaggedCount} flagged)`,
      fill: BG_SOFT,
      titleRgb: NAVY_MID,
      valRgb: NAVY,
      subRgb: maintenanceReport.flaggedCount > 0 ? AMBER : EMERALD,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = 36 + idx * 137;
    p.rect(x, 608, 129, 72, kpi.fill, idx === 0 ? GOLD : BORDER_LIGHT, 0.8);
    p.text(x + 8, 666, kpi.label, { font: 'F2', size: 6.7, rgb: kpi.titleRgb });
    p.text(x + 8, 642, kpi.value, { font: 'F2', size: 13, rgb: kpi.valRgb });
    p.text(x + 8, 620, kpi.sub.slice(0, 29), { font: 'F1', size: 6.8, rgb: kpi.subRgb });
  });

  // Store-by-Store Portfolio NOI Ledger Table
  p.rect(36, 224, 540, 370, WHITE, BORDER_LIGHT, 0.8);
  p.rect(36, 574, 540, 20, NAVY);
  p.text(46, 581, 'STORE-BY-STORE PORTFOLIO NOI & VALUATION LEDGER', {
    font: 'F2',
    size: 8,
    rgb: GOLD,
  });

  // Table Headers
  p.rect(36, 554, 540, 20, BG_SOFT);
  p.text(44, 561, 'Location', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(196, 561, 'Status', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(244, 561, 'CLEANBI', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(294, 561, 'Gross/Yr', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(352, 561, 'Rent/Yr', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(404, 561, 'Rent %', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(448, 561, 'Annual NOI', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(516, 561, 'Est. Value', { font: 'F2', size: 7.3, rgb: NAVY });

  const visibleStores = projection.storeRows.slice(0, 11);
  if (visibleStores.length === 0) {
    p.text(
      46,
      526,
      'No tracked store locations in current portfolio filter. Add locations in My Stores to populate the NOI ledger.',
      { font: 'F1', size: 8.2, rgb: SLATE_MUTED }
    );
  } else {
    visibleStores.forEach((store, idx) => {
      const y = 538 - idx * 25;
      if (!store.included) {
        p.rect(37, y - 6, 538, 24, [0.985, 0.985, 0.99]);
      } else if (idx % 2 === 1) {
        p.rect(37, y - 6, 538, 24, BG_SOFT);
      }
      const namePrefix = store.included ? '' : '[EXCL] ';
      p.text(44, y + 4, `${namePrefix}${store.storeName}`.slice(0, 28), {
        font: 'F2',
        size: 7.5,
        rgb: store.included ? NAVY : SLATE_MUTED,
      });
      p.text(44, y - 5, store.address.slice(0, 32), {
        font: 'F1',
        size: 6.3,
        rgb: SLATE_MUTED,
      });

      const statusLabel =
        store.status === 'active'
          ? 'Active'
          : store.status === 'maintenance'
            ? 'Maint.'
            : 'Setup';
      p.text(196, y, statusLabel, {
        font: 'F1',
        size: 7.2,
        rgb: store.status === 'active' ? EMERALD : AMBER,
      });
      p.text(244, y, `${store.cleanbiScore} (${store.cleanbiGrade === 'Needs Work' ? 'NW' : store.cleanbiGrade})`, {
        font: 'F2',
        size: 7.3,
        rgb: NAVY,
      });
      p.text(294, y, fmtCompactUsd(store.projectedYear1Revenue), {
        font: 'F3',
        size: 7.3,
        rgb: SLATE_DARK,
      });
      p.text(352, y, fmtCompactUsd(store.annualRent), {
        font: 'F3',
        size: 7.3,
        rgb: SLATE_DARK,
      });
      p.text(404, y, `${store.rentToRevenuePct.toFixed(1)}%`, {
        font: 'F3',
        size: 7.3,
        rgb:
          store.sbaRentStatus === 'over_cap'
            ? ROSE
            : store.sbaRentStatus === 'watch'
              ? AMBER
              : EMERALD,
      });
      p.text(448, y, fmtCompactUsd(store.annualNoi), {
        font: 'F2',
        size: 7.4,
        rgb: store.annualNoi >= 0 ? EMERALD : ROSE,
      });
      p.text(516, y, fmtCompactUsd(store.estimatedValue), {
        font: 'F3',
        size: 7.3,
        rgb: NAVY,
      });
      p.line(36, y - 7, 576, y - 7, BORDER_LIGHT, 0.35);
    });

    if (projection.storeRows.length > visibleStores.length) {
      p.text(
        46,
        258,
        `+ ${projection.storeRows.length - visibleStores.length} additional location(s) included in portfolio totals below.`,
        { font: 'F1', size: 7.2, rgb: SLATE_MUTED }
      );
    }
  }

  // Totals Footer Bar
  p.rect(36, 224, 540, 26, NAVY_MID);
  p.text(44, 234, `INCLUDED TOTALS (${projection.includedLocationCount} STORES)`, {
    font: 'F2',
    size: 7.6,
    rgb: GOLD,
  });
  p.text(294, 234, fmtCompactUsd(projection.year1GrossRevenue), {
    font: 'F2',
    size: 7.8,
    rgb: WHITE,
  });
  p.text(352, 234, fmtCompactUsd(projection.year1AnnualRent), {
    font: 'F2',
    size: 7.8,
    rgb: WHITE,
  });
  p.text(404, 234, `${projection.year1RentToRevenuePct.toFixed(1)}%`, {
    font: 'F2',
    size: 7.8,
    rgb: projection.year1RentToRevenuePct <= 20 ? [0.55, 0.94, 0.78] : GOLD,
  });
  p.text(448, 234, fmtCompactUsd(projection.year1AggregateNoi), {
    font: 'F2',
    size: 8,
    rgb: [0.55, 0.94, 0.78],
  });
  p.text(516, 234, fmtCompactUsd(projection.totalEnterpriseValue), {
    font: 'F2',
    size: 7.8,
    rgb: WHITE,
  });

  // Bottom Executive Readiness & SBA Occupancy Guardrails Box
  p.rect(36, 62, 540, 148, BG_SOFT, BORDER_LIGHT, 0.8);
  p.rect(36, 190, 540, 20, NAVY);
  p.text(46, 197, 'FLEET MAINTENANCE READINESS & SBA OCCUPANCY GUARDRAILS', {
    font: 'F2',
    size: 7.8,
    rgb: GOLD,
  });

  // Occupancy bar
  const rentPct = Math.min(40, projection.year1RentToRevenuePct);
  const rentStatusText =
    projection.year1RentToRevenuePct <= 20
      ? 'HEALTHY (<=20% Target)'
      : projection.year1RentToRevenuePct <= 25
        ? 'WATCH (20-25% Band)'
        : 'OVER SBA CAP (>25%)';
  p.text(
    46,
    171,
    `Portfolio Rent-to-Revenue: ${projection.year1RentToRevenuePct.toFixed(1)}%  |  Status: ${rentStatusText}`,
    {
      font: 'F2',
      size: 8,
      rgb:
        projection.year1RentToRevenuePct <= 20
          ? EMERALD
          : projection.year1RentToRevenuePct <= 25
            ? AMBER
            : ROSE,
    }
  );
  p.rect(46, 158, 520, 8, [0.9, 0.92, 0.96]);
  p.rect(
    46,
    158,
    Math.max(12, Math.min(520, (rentPct / 40) * 520)),
    8,
    projection.year1RentToRevenuePct <= 20
      ? TEAL
      : projection.year1RentToRevenuePct <= 25
        ? GOLD
        : ROSE
  );

  // Fleet bar
  p.text(
    46,
    137,
    `Fleet Uptime Health: ${maintenanceReport.healthPercent}% (${maintenanceReport.operationalCount}/${maintenanceReport.totalMachines} Operational | ${maintenanceReport.serviceDueCount} Service Due | ${maintenanceReport.outOfServiceCount} Out of Service)`,
    { font: 'F2', size: 7.8, rgb: NAVY }
  );
  p.rect(46, 124, 520, 8, [0.9, 0.92, 0.96]);
  p.rect(
    46,
    124,
    Math.max(12, (maintenanceReport.healthPercent / 100) * 520),
    8,
    maintenanceReport.healthPercent >= 90 ? EMERALD : maintenanceReport.healthPercent >= 75 ? GOLD : ROSE
  );

  p.line(46, 112, 566, 112, BORDER_LIGHT, 0.5);
  const opexSummary = `Operating Expense Model: Rent ${projection.year1RentToRevenuePct.toFixed(1)}%  |  Utilities ${projection.assumptions.utilityPctOfGross.toFixed(1)}%  |  Labor ${projection.assumptions.laborPctOfGross.toFixed(1)}%  |  Maint. ${projection.assumptions.maintenancePctOfGross.toFixed(1)}%  |  Vend Lift +${projection.assumptions.vendPriceLiftPct.toFixed(1)}%`;
  p.text(46, 96, opexSummary, { font: 'F1', size: 7.5, rgb: SLATE_DARK });

  const flaggedNote =
    maintenanceReport.flaggedItems.length > 0
      ? `Priority Maintenance Watch: ${maintenanceReport.flaggedItems
          .slice(0, 2)
          .map((item) => `${item.label} @ ${item.storeName} (${item.status === 'out_of_service' ? 'OOS' : 'Service Due'})`)
          .join(' ; ')}`
      : 'All tracked washers, dryers, payment kiosks, and water heaters are currently reported operational.';
  wrapText(flaggedNote, 102)
    .slice(0, 2)
    .forEach((line, idx) => {
      p.text(46, 82 - idx * 10, line, { font: 'F1', size: 7.3, rgb: SLATE_MUTED });
    });

  return p.toStream();
}

function buildPage2RoiProjection(
  payload: PortfolioExecutivePdfPayload,
  dateStr: string,
  totalPages: number
): string {
  const p = new ExecutivePdfCanvas();
  const { projection } = payload;

  drawExecutiveHeaderFooter(
    p,
    2,
    totalPages,
    dateStr,
    `${projection.assumptions.projectionYears}-Year Multi-Store ROI & Cash-Flow Projection`
  );

  // Capital Structure & Return KPI Strip
  const dscrLabel =
    projection.year1Dscr === null
      ? 'Debt-Free (0% LTV)'
      : `${projection.year1Dscr.toFixed(2)}x (${projection.sbaDscrVerdict === 'bankable' ? 'SBA >=1.25x' : projection.sbaDscrVerdict === 'borderline' ? 'Watch' : 'Cash Call'})`;

  const returnKpis = [
    {
      label: 'EQUITY INVESTED',
      value: fmtUsd(projection.totalEquityInvested),
      sub: `Debt ${fmtCompactUsd(projection.totalPortfolioDebt)} (${projection.assumptions.portfolioDebtLtvPct}% LTV)`,
      color: NAVY,
    },
    {
      label: 'YR-1 NET CASH FLOW',
      value: fmtUsd(projection.year1NetCashFlow),
      sub: `${fmtUsd(projection.year1MonthlyNetCashFlow)}/mo | DSCR ${dscrLabel}`,
      color: projection.year1NetCashFlow >= 0 ? EMERALD : ROSE,
    },
    {
      label: 'CASH-ON-CASH / IRR',
      value: `${projection.year1CashOnCashRoiPct.toFixed(1)}% CoC`,
      sub: `${projection.estimatedIrrPct.toFixed(1)}% ${projection.assumptions.projectionYears}-Yr IRR | Cap ${projection.portfolioCapRatePct.toFixed(1)}%`,
      color: TEAL,
    },
    {
      label: `YEAR-${projection.assumptions.projectionYears} NET EQUITY`,
      value: fmtUsd(projection.terminalNetEquity),
      sub: `${projection.equityMultipleMoic.toFixed(2)}x MOIC | ${projection.paybackYears !== null ? `${projection.paybackYears.toFixed(1)} yr payback` : 'N/A'}`,
      color: NAVY,
    },
  ];

  returnKpis.forEach((k, idx) => {
    const x = 36 + idx * 137;
    p.rect(x, 642, 129, 68, BG_SOFT, BORDER_LIGHT, 0.8);
    p.text(x + 8, 696, k.label, { font: 'F2', size: 6.7, rgb: SLATE_MUTED });
    p.text(x + 8, 673, k.value, { font: 'F2', size: 12.2, rgb: k.color });
    p.text(x + 8, 653, k.sub.slice(0, 30), { font: 'F1', size: 6.6, rgb: SLATE_MUTED });
  });

  // Assumptions ribbon
  p.rect(36, 610, 540, 22, WHITE, BORDER_LIGHT, 0.6);
  p.text(
    44,
    618,
    `Assumptions: Rev Growth +${projection.assumptions.annualRevenueGrowthPct.toFixed(1)}%/yr  |  Lease Esc +${projection.assumptions.annualLeaseEscalationPct.toFixed(1)}%/yr  |  Debt ${projection.assumptions.debtInterestRatePct.toFixed(2)}% (${projection.assumptions.debtTermYears} yr)  |  Exit ${projection.effectiveExitMultiple.toFixed(2)}x NOI`,
    { font: 'F2', size: 7.2, rgb: NAVY_MID }
  );

  // Multi-Year Cash-Flow & Equity Schedule Table
  p.rect(36, 304, 540, 296, WHITE, BORDER_LIGHT, 0.8);
  p.rect(36, 580, 540, 20, NAVY);
  p.text(
    46,
    587,
    `AGGREGATED ${projection.assumptions.projectionYears}-YEAR CASH-FLOW, DEBT PAYDOWN & NET EQUITY SCHEDULE`,
    { font: 'F2', size: 7.9, rgb: GOLD }
  );

  p.rect(36, 560, 540, 20, BG_SOFT);
  p.text(44, 567, 'Year', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(84, 567, 'Gross Rev', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(142, 567, 'Rent', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(192, 567, 'Total OpEx', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(252, 567, 'Agg. NOI', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(310, 567, 'Debt Svc', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(366, 567, 'Net Cash', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(422, 567, 'Cum. Cash', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(480, 567, 'Loan Bal', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(532, 567, 'Net Equity', { font: 'F2', size: 7.2, rgb: NAVY });

  const rowHeight = projection.yearlySchedule.length > 7 ? 22 : 25;
  projection.yearlySchedule.forEach((row, idx) => {
    const y = 543 - idx * rowHeight;
    if (idx % 2 === 1) p.rect(37, y - 5, 538, rowHeight - 1, BG_SOFT);
    p.text(44, y, `Yr ${row.year}`, { font: 'F2', size: 7.4, rgb: NAVY });
    p.text(84, y, fmtCompactUsd(row.grossRevenue), { font: 'F3', size: 7.2, rgb: SLATE_DARK });
    p.text(142, y, fmtCompactUsd(row.annualRent), { font: 'F3', size: 7.2, rgb: SLATE_DARK });
    p.text(192, y, fmtCompactUsd(row.totalOperatingExpenses), {
      font: 'F3',
      size: 7.2,
      rgb: SLATE_MUTED,
    });
    p.text(252, y, fmtCompactUsd(row.aggregateNoi), {
      font: 'F2',
      size: 7.3,
      rgb: row.aggregateNoi >= 0 ? EMERALD : ROSE,
    });
    p.text(310, y, fmtCompactUsd(row.annualDebtService), {
      font: 'F3',
      size: 7.2,
      rgb: SLATE_MUTED,
    });
    p.text(366, y, fmtCompactUsd(row.netCashFlow), {
      font: 'F2',
      size: 7.3,
      rgb: row.netCashFlow >= 0 ? EMERALD : ROSE,
    });
    p.text(422, y, fmtCompactUsd(row.cumulativeCashFlow), {
      font: 'F3',
      size: 7.2,
      rgb: NAVY,
    });
    p.text(480, y, fmtCompactUsd(row.endingLoanBalance), {
      font: 'F3',
      size: 7.2,
      rgb: SLATE_MUTED,
    });
    p.text(532, y, fmtCompactUsd(row.netEquity), { font: 'F2', size: 7.3, rgb: NAVY });
    p.line(36, y - 6, 576, y - 6, BORDER_LIGHT, 0.35);
  });

  // Horizon Rollup Footer Bar
  p.rect(36, 304, 540, 26, NAVY_MID);
  p.text(
    44,
    314,
    `${projection.assumptions.projectionYears}-YR CUMULATIVE NOI: ${fmtUsd(projection.cumulativeNoi)}  |  CUMULATIVE FREE CASH: ${fmtUsd(projection.cumulativeNetCashFlow)}  |  TOTAL WEALTH: ${fmtUsd(projection.totalWealthCreated)}`,
    { font: 'F2', size: 7.5, rgb: WHITE }
  );

  // Pure Vector Horizontal Bar Chart: Top Store NOI Contribution
  p.rect(36, 62, 540, 228, WHITE, BORDER_LIGHT, 0.8);
  p.rect(36, 270, 540, 20, TEAL);
  p.text(46, 277, 'PER-STORE ANNUAL NOI CONTRIBUTION RANKING (INCLUDED PORTFOLIO LOCATIONS)', {
    font: 'F2',
    size: 7.8,
    rgb: WHITE,
  });

  const includedTop = projection.storeRows.filter((s) => s.included).slice(0, 6);
  const maxStoreNoi = Math.max(
    1,
    ...includedTop.map((s) => Math.abs(s.annualNoi))
  );

  if (includedTop.length === 0) {
    p.text(
      46,
      230,
      'Include at least one portfolio location to render per-store NOI contribution bars.',
      { font: 'F1', size: 8, rgb: SLATE_MUTED }
    );
  } else {
    includedTop.forEach((store, idx) => {
      const y = 246 - idx * 30;
      const barWidth = Math.max(10, Math.round((Math.max(0, store.annualNoi) / maxStoreNoi) * 240));
      p.text(46, y + 4, store.storeName.slice(0, 26), { font: 'F2', size: 7.6, rgb: NAVY });
      p.text(
        46,
        y - 6,
        `CLEANBI ${store.cleanbiScore} | Rent ${store.rentToRevenuePct.toFixed(1)}% | Margin ${store.noiMarginPct.toFixed(1)}%`,
        { font: 'F1', size: 6.5, rgb: SLATE_MUTED }
      );
      p.rect(198, y - 3, 240, 12, [0.93, 0.95, 0.98]);
      p.rect(198, y - 3, barWidth, 12, store.annualNoi >= 0 ? (idx === 0 ? NAVY : TEAL) : ROSE);
      p.text(448, y, `${fmtUsd(store.annualNoi)}/yr (${store.noiSharePct.toFixed(1)}%)`, {
        font: 'F2',
        size: 7.4,
        rgb: store.annualNoi >= 0 ? NAVY : ROSE,
      });
    });
  }

  return p.toStream();
}

function buildPage3LiveDealDossier(
  payload: PortfolioExecutivePdfPayload,
  dateStr: string,
  totalPages: number
): string {
  const p = new ExecutivePdfCanvas();
  const { liveDealDossier, savedDossiers = [] } = payload;

  drawExecutiveHeaderFooter(
    p,
    3,
    totalPages,
    dateStr,
    'Live Deal Dossier Performance Metrics & Acquisition Pipeline'
  );

  // Section 1: Active Live Deal Dossier Underwriting Performance Card
  p.rect(36, 408, 540, 302, WHITE, BORDER_LIGHT, 0.9);
  p.rect(36, 690, 540, 20, NAVY);
  p.text(46, 697, 'ACTIVE LIVE DEAL DOSSIER - UNDERWRITING PERFORMANCE SNAPSHOT', {
    font: 'F2',
    size: 8,
    rgb: GOLD,
  });

  if (!liveDealDossier) {
    p.text(
      46,
      650,
      'No active Live Deal Dossier loaded. Run an address scan in Live Deal Dossier or Deal Simulator Pro to attach subject metrics.',
      { font: 'F1', size: 8.5, rgb: SLATE_MUTED }
    );
  } else {
    p.text(46, 671, `Subject Deal: ${liveDealDossier.propertyLabel.slice(0, 68)}`, {
      font: 'F2',
      size: 9.2,
      rgb: NAVY,
    });
    p.text(
      46,
      657,
      `CLEANBI: ${liveDealDossier.cleanbiGrade}${liveDealDossier.cleanbiScore !== null ? ` (${liveDealDossier.cleanbiScore}/100)` : ''}  |  Data Confidence: ${liveDealDossier.dataConfidencePct}% (${liveDealDossier.dataConfidenceLabel})`,
      { font: 'F2', size: 7.7, rgb: TEAL }
    );

    // 4 Deal Dossier Pricing & Debt Metrics Boxes
    const dealCards = [
      {
        label: 'ASKING PRICE',
        val: fmtUsd(liveDealDossier.askingPrice),
        sub: `Rec. Ask ${fmtCompactUsd(liveDealDossier.recommendedAskingPrice)}`,
        rgb: NAVY,
      },
      {
        label: 'TARGET / MAX SBA OFFER',
        val: fmtUsd(liveDealDossier.targetNegotiationPrice),
        sub: `Max SBA ${fmtCompactUsd(liveDealDossier.maxSbaBankableOffer)}`,
        rgb: TEAL,
      },
      {
        label: 'VERIFIED SDE / CASH FLOW',
        val: fmtUsd(liveDealDossier.annualSde),
        sub: `Yr-1 FCF ${fmtCompactUsd(liveDealDossier.year1NetCashFlow)}/yr`,
        rgb: liveDealDossier.year1NetCashFlow >= 0 ? EMERALD : ROSE,
      },
      {
        label: 'SBA 7(a) DSCR & ROI',
        val: `${liveDealDossier.dscr.toFixed(2)}x DSCR`,
        sub: `${liveDealDossier.dscrBankable ? 'SBA Bankable' : 'Below 1.25x Floor'} | ${liveDealDossier.cashOnCashRoiPct.toFixed(1)}% CoC`,
        rgb: liveDealDossier.dscrBankable ? EMERALD : ROSE,
      },
    ];

    dealCards.forEach((c, idx) => {
      const x = 46 + idx * 130;
      p.rect(x, 586, 124, 60, BG_SOFT, BORDER_LIGHT, 0.7);
      p.text(x + 7, 633, c.label, { font: 'F2', size: 6.4, rgb: SLATE_MUTED });
      p.text(x + 7, 612, c.val, { font: 'F2', size: 11.5, rgb: c.rgb });
      p.text(x + 7, 594, c.sub.slice(0, 27), { font: 'F1', size: 6.5, rgb: SLATE_MUTED });
    });

    // Detailed Telemetry Ledger Rows
    const telemetryRows: Array<[string, string, string]> = [
      [
        'Annualized Gross Revenue & Rent Ratio',
        fmtUsd(liveDealDossier.annualGrossRevenue),
        `Rent ${liveDealDossier.rentToRevenuePct.toFixed(1)}% of Gross (${liveDealDossier.rentToRevenuePct <= 20 ? 'Healthy' : liveDealDossier.rentToRevenuePct <= 25 ? 'Watch' : 'Red Flag'})`,
      ],
      [
        'Annual Debt Service & Coverage',
        fmtUsd(liveDealDossier.annualDebtService),
        `DSCR ${liveDealDossier.dscr.toFixed(2)}x vs. 1.25x SBA SOP 50 10 8.1 Floor`,
      ],
      [
        'Water-Bill Revenue Physics Audit',
        liveDealDossier.waterAuditVerdictLabel || 'Pending Meter Bill',
        'Cross-checks metered water usage against stated gross receipts',
      ],
      [
        'Live EIA Commercial Utility Rates',
        liveDealDossier.electricCentsPerKwh !== null
          ? `${liveDealDossier.electricCentsPerKwh.toFixed(1)}c/kWh`
          : 'Benchmarked',
        liveDealDossier.gasDollarsPerMcf !== null
          ? `Commercial Natural Gas $${liveDealDossier.gasDollarsPerMcf.toFixed(2)}/Mcf`
          : 'State commercial baseline active',
      ],
      [
        'U.S. Census Tract Catchment Profile',
        liveDealDossier.renterDensityPct !== null
          ? `${liveDealDossier.renterDensityPct.toFixed(1)}% Renters`
          : 'Benchmarked',
        liveDealDossier.medianHouseholdIncome !== null
          ? `Tract Median Household Income: ${fmtUsd(liveDealDossier.medianHouseholdIncome)}`
          : 'Demographic corridor baseline active',
      ],
    ];

    telemetryRows.forEach((row, idx) => {
      const y = 558 - idx * 24;
      if (idx % 2 === 1) p.rect(44, y - 6, 524, 22, BG_SOFT);
      p.text(50, y, row[0], { font: 'F2', size: 7.5, rgb: NAVY });
      p.text(248, y, row[1].slice(0, 26), { font: 'F2', size: 7.5, rgb: TEAL });
      p.text(366, y, row[2].slice(0, 44), { font: 'F1', size: 7, rgb: SLATE_MUTED });
      p.line(44, y - 7, 568, y - 7, BORDER_LIGHT, 0.35);
    });

    if (liveDealDossier.underwritingNotes.length > 0) {
      p.text(46, 434, 'Key Underwriting Signals:', { font: 'F2', size: 7.5, rgb: NAVY });
      const noteText = liveDealDossier.underwritingNotes.slice(0, 2).join(' | ');
      wrapText(noteText, 102)
        .slice(0, 2)
        .forEach((ln, i) => {
          p.text(46, 422 - i * 10, ln, { font: 'F1', size: 7, rgb: SLATE_DARK });
        });
    }
  }

  // Section 2: Saved Broker Deal Dossiers Pipeline Rollup (or Executive Acquisition Readiness)
  p.rect(36, 134, 540, 260, WHITE, BORDER_LIGHT, 0.8);
  p.rect(36, 374, 540, 20, NAVY_MID);
  p.text(
    46,
    381,
    savedDossiers.length > 0
      ? `SAVED LIVE DEAL DOSSIERS PIPELINE (${savedDossiers.length} TRACKED UNDERWRITING FILES)`
      : 'PORTFOLIO EXPANSION & ACQUISITION CAPACITY BENCHMARK',
    { font: 'F2', size: 7.8, rgb: WHITE }
  );

  if (savedDossiers.length > 0) {
    p.rect(36, 354, 540, 20, BG_SOFT);
    p.text(44, 361, 'Dossier Property', { font: 'F2', size: 7.2, rgb: NAVY });
    p.text(236, 361, 'CLEANBI', { font: 'F2', size: 7.2, rgb: NAVY });
    p.text(286, 361, 'Asking', { font: 'F2', size: 7.2, rgb: NAVY });
    p.text(344, 361, 'Ver. SDE', { font: 'F2', size: 7.2, rgb: NAVY });
    p.text(404, 361, 'DSCR', { font: 'F2', size: 7.2, rgb: NAVY });
    p.text(448, 361, 'Rent %', { font: 'F2', size: 7.2, rgb: NAVY });
    p.text(496, 361, 'CapEx Risk', { font: 'F2', size: 7.2, rgb: NAVY });

    savedDossiers.slice(0, 8).forEach((d, idx) => {
      const y = 338 - idx * 24;
      if (idx % 2 === 1) p.rect(37, y - 5, 538, 22, BG_SOFT);
      const label = d.formattedAddress || d.address || `${d.city}, ${d.state}`;
      p.text(44, y, label.slice(0, 34), { font: 'F2', size: 7.3, rgb: NAVY });
      p.text(236, y, `${d.cleanbiGrade} (${d.cleanbiScore})`, { font: 'F2', size: 7.2, rgb: TEAL });
      p.text(286, y, fmtCompactUsd(d.askingPrice), { font: 'F3', size: 7.2, rgb: SLATE_DARK });
      p.text(344, y, fmtCompactUsd(d.verifiedAnnualSde), { font: 'F3', size: 7.2, rgb: EMERALD });
      p.text(404, y, `${d.sba7aDscr.toFixed(2)}x`, {
        font: 'F2',
        size: 7.2,
        rgb: d.sba7aDscr >= 1.25 ? EMERALD : ROSE,
      });
      p.text(448, y, `${d.rentToRevenuePercent.toFixed(1)}%`, {
        font: 'F3',
        size: 7.2,
        rgb: d.rentToRevenuePercent <= 20 ? EMERALD : AMBER,
      });
      p.text(496, y, d.capexRetoolRisk.toUpperCase(), {
        font: 'F2',
        size: 7,
        rgb: d.capexRetoolRisk === 'critical' || d.capexRetoolRisk === 'high' ? ROSE : SLATE_DARK,
      });
      p.line(36, y - 6, 576, y - 6, BORDER_LIGHT, 0.35);
    });
  } else {
    const { projection } = payload;
    const annualCashSurplus = Math.max(0, projection.year1NetCashFlow);
    const maxSbaAcqPower = Math.round(annualCashSurplus * 4.2); // 10-20% down payment purchasing capacity from Yr-1 FCF
    const combinedNoiWithActive =
      projection.year1AggregateNoi + (liveDealDossier?.annualSde ?? 0);

    const rows: Array<[string, string, string]> = [
      [
        'Current Portfolio Year-1 Free Cash Flow',
        fmtUsd(projection.year1NetCashFlow),
        'Available annual surplus after rent, utilities, labor, maintenance & debt',
      ],
      [
        'Pro-Forma Combined NOI (Portfolio + Active Dossier)',
        fmtUsd(combinedNoiWithActive),
        'Combined annual operating earnings if active target deal is acquired',
      ],
      [
        'Estimated SBA 7(a) Next-Store Acquisition Power',
        fmtUsd(maxSbaAcqPower),
        'Illustrative purchase capacity backed by 12-mo retained portfolio free cash flow',
      ],
      [
        'Portfolio Debt Coverage Headroom',
        projection.year1Dscr !== null ? `${projection.year1Dscr.toFixed(2)}x DSCR` : 'Debt-Free',
        'SBA lenders require >=1.25x global DSCR across all owned laundromat entities',
      ],
    ];

    rows.forEach((r, idx) => {
      const y = 342 - idx * 46;
      p.rect(46, y - 16, 520, 38, BG_SOFT, BORDER_LIGHT, 0.6);
      p.text(56, y + 6, r[0], { font: 'F2', size: 8, rgb: NAVY });
      p.text(448, y + 6, r[1], { font: 'F2', size: 9, rgb: TEAL });
      p.text(56, y - 7, r[2], { font: 'F1', size: 7.2, rgb: SLATE_MUTED });
    });
  }

  // Executive Sign-off Callout
  p.rect(36, 60, 540, 60, NAVY, GOLD, 1.0);
  p.text(48, 102, 'EXECUTIVE PORTFOLIO UNDERWRITING VERIFICATION - WASHBIZHUB', {
    font: 'F2',
    size: 8.4,
    rgb: GOLD,
  });
  p.text(
    48,
    86,
    'Prepared for owner-operator capital allocation, SBA 7(a)/504 credit committees, and multi-store exit planning.',
    { font: 'F1', size: 7.6, rgb: WHITE }
  );
  p.text(
    48,
    71,
    `Prepared: ${payload.preparedFor || 'Portfolio Operator'}   |   Date: ${dateStr}   |   washbizhub.com`,
    { font: 'F2', size: 7.6, rgb: [0.65, 0.9, 0.88] }
  );

  return p.toStream();
}

export function generatePortfolioExecutivePdfBytes(
  payload: PortfolioExecutivePdfPayload
): Uint8Array {
  const baseDate = new Date(payload.generatedDateIso ?? new Date().toISOString());
  const safeDate = Number.isNaN(baseDate.getTime()) ? new Date() : baseDate;
  const dateStr = safeDate.toISOString().slice(0, 10);
  const encoder = new TextEncoder();
  const totalPages = 3;

  const pageStreams = [
    buildPage1PortfolioSummary(payload, dateStr, totalPages),
    buildPage2RoiProjection(payload, dateStr, totalPages),
    buildPage3LiveDealDossier(payload, dateStr, totalPages),
  ];

  const pageKids = pageStreams.map((_, idx) => `${6 + idx} 0 R`).join(' ');
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    `2 0 obj\n<< /Type /Pages /Kids [${pageKids}] /Count ${pageStreams.length} >>\nendobj\n`,
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
  ];

  const firstContentObjId = 6 + pageStreams.length;

  pageStreams.forEach((_, idx) => {
    const pageObjId = 6 + idx;
    const contentObjId = firstContentObjId + idx;
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
  });

  pageStreams.forEach((stream, idx) => {
    const contentObjId = firstContentObjId + idx;
    const byteLength = encoder.encode(stream).length;
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${byteLength} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  const chunks: Uint8Array[] = [];
  let offset = 0;
  const pushStr = (str: string) => {
    const bytes = encoder.encode(str);
    chunks.push(bytes);
    offset += bytes.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(offset);
    pushStr(obj);
  }

  const xrefOffset = offset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

export function downloadPortfolioExecutivePdf(
  payload: PortfolioExecutivePdfPayload
): string {
  const dateStr = (payload.generatedDateIso ?? new Date().toISOString()).slice(0, 10);
  const filename = `WashBizHub-Executive-Portfolio-Dossier-${dateStr}.pdf`;
  const bytes = generatePortfolioExecutivePdfBytes(payload);

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  return filename;
}

export interface ActiveDealSnapshotInput {
  syncedLocation: SyncedCleanbiLocation | null;
  simProInput: DealSimulatorProInput;
  simProOutput: DealSimulatorProOutput;
  pricing: BuyerSellerPricingResult;
  confidenceBreakdown: ConfidenceScoreBreakdown;
  waterAudit: WaterBillAuditResult | null;
  utilityRates: UtilityRatesResult | null;
  censusDemographics: CensusDemographicsResult | null;
}

export function buildLiveDealDossierSnapshotFromActiveDeal(
  ctx: ActiveDealSnapshotInput
): LiveDealDossierPerformanceSnapshot {
  const {
    syncedLocation,
    simProInput,
    simProOutput,
    pricing,
    confidenceBreakdown,
    waterAudit,
    utilityRates,
    censusDemographics,
  } = ctx;

  const propertyLabel =
    syncedLocation?.address?.trim() ||
    simProInput.propertyLabel?.trim() ||
    'Active Subject Laundromat';

  const notes: string[] = [];
  if (pricing.sbaWarning) {
    notes.push(pricing.sbaWarning);
  }
  if (waterAudit?.summary) {
    notes.push(`Water Audit (${waterAudit.status}): ${waterAudit.summary}`);
  } else if (simProOutput.waterReality?.guidance) {
    notes.push(simProOutput.waterReality.guidance);
  }
  if (simProOutput.rentToRevenuePercent > 20) {
    notes.push(
      `Rent-to-revenue sits at ${simProOutput.rentToRevenuePercent.toFixed(1)}% (above the 20% SBA underwriting target).`
    );
  } else {
    notes.push(
      `Occupancy ratio (${simProOutput.rentToRevenuePercent.toFixed(1)}%) clears the <=20% SBA discipline target.`
    );
  }
  if (syncedLocation?.marketSignal) {
    notes.push(`Market signal: ${syncedLocation.marketSignal}`);
  }

  return {
    propertyLabel,
    cleanbiGrade: syncedLocation?.grade ?? 'B',
    cleanbiScore: syncedLocation?.score ?? null,
    askingPrice: simProInput.askingPrice,
    recommendedAskingPrice: pricing.recommendedAskingPrice,
    maxSbaBankableOffer: pricing.maxSbaBankableOffer,
    targetNegotiationPrice: pricing.targetNegotiationPrice,
    annualGrossRevenue: simProOutput.annualGross,
    annualSde: pricing.verifiedAnnualSde || simProOutput.annualSde,
    annualDebtService: simProOutput.scenarios.asIs.annualDebtService,
    year1NetCashFlow: simProOutput.activeYear1NetCashFlow,
    dscr: simProOutput.activeDscr,
    dscrBankable: simProOutput.activeDscr >= 1.25,
    rentToRevenuePct: simProOutput.rentToRevenuePercent,
    cashOnCashRoiPct: simProOutput.activeCashOnCashPercent,
    dataConfidencePct: confidenceBreakdown.totalPct,
    dataConfidenceLabel: confidenceBreakdown.tier,
    waterAuditVerdictLabel:
      waterAudit?.status ?? simProOutput.waterReality?.verdictLabel ?? null,
    electricCentsPerKwh: utilityRates?.electricCentsPerKwh ?? null,
    gasDollarsPerMcf: utilityRates?.gasDollarsPerMcf ?? null,
    renterDensityPct:
      censusDemographics?.renterOccupiedPct ??
      syncedLocation?.renterDensityPercent ??
      null,
    medianHouseholdIncome:
      censusDemographics?.medianHouseholdIncome ??
      syncedLocation?.medianHouseholdIncome ??
      null,
    underwritingNotes: notes.slice(0, 4),
  };
}

export interface LiveDossierViewSnapshotInput {
  address: string;
  recon: DossierReconResponse | null;
  inputs: LiveCallBusinessInputs;
  underwriting: LiveDossierUnderwriting;
  pricing: BuyerSellerPricingResult;
  syncedLocation: SyncedCleanbiLocation | null;
  confidenceBreakdown: ConfidenceScoreBreakdown;
  waterAudit: WaterBillAuditResult | null;
  utilityRates: UtilityRatesResult | null;
  censusDemographics: CensusDemographicsResult | null;
}

export function buildLiveDealDossierSnapshotFromDossier(
  ctx: LiveDossierViewSnapshotInput
): LiveDealDossierPerformanceSnapshot {
  const {
    address,
    recon,
    inputs,
    underwriting,
    pricing,
    syncedLocation,
    confidenceBreakdown,
    waterAudit,
    utilityRates,
    censusDemographics,
  } = ctx;

  const propertyLabel =
    recon?.formattedAddress?.trim() ||
    address.trim() ||
    syncedLocation?.address?.trim() ||
    'Live Deal Dossier Subject';

  const cashOnCashRoiPct =
    underwriting.downPaymentAmount > 0
      ? (underwriting.year1NetCashFlow / underwriting.downPaymentAmount) * 100
      : 0;

  const waterLabelMap: Record<LiveDossierUnderwriting['waterAuditVerdict'], string> = {
    aligned: 'Aligned with Water Usage',
    overstated_risk: 'Over-Stated Revenue Risk',
    understated_upside: 'Under-Reported Upside',
    insufficient_data: 'Pending Water Meter Bill',
  };

  const notes: string[] = [];
  if (underwriting.waterAuditSummary) {
    notes.push(underwriting.waterAuditSummary);
  }
  if (underwriting.capexSummary) {
    notes.push(underwriting.capexSummary);
  }
  for (const flag of underwriting.underwritingFlags) {
    if (notes.length >= 4) break;
    notes.push(flag);
  }

  return {
    propertyLabel,
    cleanbiGrade:
      recon?.cleanbi?.gradeResult?.grade ?? syncedLocation?.grade ?? 'B',
    cleanbiScore:
      typeof recon?.cleanbi?.gradeResult?.score === 'number'
        ? recon.cleanbi.gradeResult.score
        : syncedLocation?.score ?? null,
    askingPrice: inputs.askingPrice,
    recommendedAskingPrice: pricing.recommendedAskingPrice,
    maxSbaBankableOffer: pricing.maxSbaBankableOffer,
    targetNegotiationPrice: pricing.targetNegotiationPrice,
    annualGrossRevenue: underwriting.claimedAnnualGross,
    annualSde: underwriting.verifiedAnnualSde,
    annualDebtService: underwriting.annualDebtService,
    year1NetCashFlow: underwriting.year1NetCashFlow,
    dscr: underwriting.sba7aDscr,
    dscrBankable: underwriting.sba7aDscr >= 1.25,
    rentToRevenuePct: underwriting.rentToRevenuePercent,
    cashOnCashRoiPct,
    dataConfidencePct: confidenceBreakdown.totalPct,
    dataConfidenceLabel: confidenceBreakdown.tier,
    waterAuditVerdictLabel:
      waterAudit?.status ?? waterLabelMap[underwriting.waterAuditVerdict] ?? null,
    electricCentsPerKwh:
      recon?.utilityRates?.data?.commercialElectricCentsKwh ??
      utilityRates?.electricCentsPerKwh ??
      null,
    gasDollarsPerMcf: utilityRates?.gasDollarsPerMcf ?? null,
    renterDensityPct:
      recon?.census?.data?.renterOccupiedPercent ??
      censusDemographics?.renterOccupiedPct ??
      syncedLocation?.renterDensityPercent ??
      null,
    medianHouseholdIncome:
      recon?.census?.data?.medianHouseholdIncome ??
      censusDemographics?.medianHouseholdIncome ??
      syncedLocation?.medianHouseholdIncome ??
      null,
    underwritingNotes: notes.slice(0, 4),
  };
}

