/**
 * WashBizHub × Grand Stage Exits
 * Branded 3-Page Confidential BOV & 90 / 180 / 365-Day Exit Countdown Playbook PDF Generator
 *
 * Pure TypeScript PDF 1.4 binary builder (zero external runtime dependencies):
 *  - Page 1: Executive BOV Valuation Summary ((Recast SDE × M_CLEANBI) − CapEx_Haircuts + V_RealEstate),
 *            Recast SDE Breakdown, Buyer-Pool & SBA 7(a) Financing Reach Comparison,
 *            and 10-API Aerial/Street View Visual Recon Summary.
 *  - Page 2: Line-by-Line BOV Multiple Audit Ledger (Base 3.50x → Clamped 2.40x–5.25x, 3.10x Rent Cap)
 *            and HUD-Powered Vend-Price, WDF (115 lbs/shift break-even) & Lease Upside Table.
 *  - Page 3: Dated 90 / 180 / 365-Day Pre-Listing Exit Countdown Playbook customized to the store's
 *            exact red flags + Nicholas Kremers direct Grand Stage Exits advisory desk.
 */

import { SBA_7A_FEE_WAIVER_MAX_LOAN_USD } from '../engines/sba-amortization';
import type { BovValuationInput, BovValuationResult } from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { ConsultantDossierResult } from '../engines/consultant-dossier-engine';

type Rgb = readonly [number, number, number];

const NAVY: Rgb = [0.039, 0.086, 0.157]; // #0A1628
const NAVY_MID: Rgb = [0.106, 0.212, 0.365]; // #1B365D
const GOLD: Rgb = [0.784, 0.651, 0.38]; // #C8A661
const TEAL: Rgb = [0.106, 0.478, 0.471]; // #1B7A78
const EMERALD: Rgb = [0.02, 0.471, 0.341];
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

function addDaysLabel(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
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

class PdfCanvas {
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

function drawHeaderFooter(
  p: PdfCanvas,
  pageNum: number,
  totalPages: number,
  dateStr: string,
  location: string,
  isExample = false,
  modeLabel = 'Business-Only (SDE After Market Rent)',
  confidencePct?: number
) {
  p.rect(0, 728, 612, 64, NAVY);
  p.rect(0, 725, 612, 3, GOLD);
  p.text(36, 766, 'GRAND STAGE EXITS  x  WASHBIZHUB', { font: 'F2', size: 12, rgb: GOLD });
  const isBuyerMode = modeLabel.toLowerCase().includes('buyer');
  p.text(
    36,
    748,
    isExample
      ? 'EXAMPLE STORE (SAMPLE DATA) - SELLER VALUATION PACKET & EXIT PLAYBOOK'
      : isBuyerMode
        ? 'BUYER UNDERWRITING PACKET - CONFIDENTIAL BOV & DEAL PLAYBOOK'
        : 'SELLER VALUATION PACKET - CONFIDENTIAL BOV & 90/180/365-DAY EXIT PLAYBOOK',
    {
      font: 'F2',
      size: 8.3,
      rgb: isExample ? GOLD : WHITE,
    }
  );
  p.text(36, 735, `MODE: ${modeLabel.toUpperCase()}`, {
    font: 'F2',
    size: 7.4,
    rgb: [0.65, 0.9, 0.88],
  });
  p.text(448, 766, `Issued: ${dateStr}`, { font: 'F1', size: 8, rgb: [0.82, 0.86, 0.92] });
  p.text(448, 750, `Page ${pageNum} of ${totalPages}`, { font: 'F2', size: 8, rgb: GOLD });
  if (typeof confidencePct === 'number') {
    p.text(448, 735, `Confidence: ${confidencePct}%`, { font: 'F2', size: 7.6, rgb: WHITE });
  }

  p.rect(0, 703, 612, 22, BG_SOFT);
  p.line(0, 703, 612, 703, BORDER_LIGHT, 0.6);
  const locPrefix = isExample ? '[EXAMPLE] ' : '';
  p.text(36, 711, `Subject Store / Market: ${`${locPrefix}${location}`.slice(0, 78)}`, {
    font: 'F2',
    size: 8,
    rgb: isExample ? ROSE : NAVY,
  });

  p.line(36, 46, 576, 46, BORDER_LIGHT, 0.6);
  p.text(
    36,
    33,
    'Grand Stage Exits Commercial Laundry Advisory | Nicholas Kremers | (833) 473-9487 ext. 1008 | nick@washbizhub.com',
    { font: 'F1', size: 7, rgb: SLATE_MUTED }
  );
  p.text(
    36,
    22,
    'Confidential Broker Opinion of Value grounded in The Laundromat Doctrine & SBA SOP 50 10 8.1. Not a formal appraisal.',
    { font: 'F1', size: 6.7, rgb: SLATE_MUTED }
  );
}

function buildBovPage1(
  input: BovValuationInput,
  result: BovValuationResult,
  enrichment: BovEnrichmentResponse | null | undefined,
  dateStr: string,
  totalPages = 3
): string {
  const p = new PdfCanvas();
  drawHeaderFooter(
    p,
    1,
    totalPages,
    dateStr,
    result.locationLabel,
    result.isExample,
    result.underwritingModeLabel,
    result.explainableConfidence.scorePct
  );

  // Side-by-Side Valuation Cards
  const isCleanExit = result.underwritingMode === 'business_and_building_clean_exit';
  p.rect(36, 586, 262, 106, WHITE, BORDER_LIGHT, 0.9);
  p.rect(36, 672, 262, 20, NAVY);
  p.text(
    46,
    679,
    isCleanExit ? '1. BUSINESS BUCKET (OPERATING SDE)' : 'DEFENSIBLE AS-IS BOV RANGE',
    { font: 'F2', size: 7.8, rgb: GOLD }
  );
  p.text(
    46,
    648,
    fmtUsd(isCleanExit ? result.businessValueTarget : result.asIsTarget),
    { font: 'F2', size: 20, rgb: NAVY }
  );
  p.text(
    46,
    633,
    isCleanExit
      ? `Band ${result.canonicalMarket.multipleBandLabel} (${result.impliedMultiple.toFixed(2)}x SDE) | After market rent`
      : `Formula: (${fmtUsd(result.equationAudit.recastSde)} x ${result.impliedMultiple.toFixed(2)}x) - ${fmtUsd(result.retoolCapexDeduction)}`,
    { font: 'F1', size: 6.9, rgb: SLATE_MUTED }
  );
  p.line(46, 624, 288, 624, BORDER_LIGHT, 0.5);
  p.text(
    46,
    609,
    `Range Low:  ${fmtUsd(isCleanExit ? result.businessValueLow : result.asIsLow)}`,
    { font: 'F2', size: 8.2, rgb: SLATE_DARK }
  );
  p.text(
    46,
    594,
    `Range High: ${fmtUsd(isCleanExit ? result.businessValueHigh : result.asIsHigh)} (${result.canonicalMarket.multipleBandLabel})`,
    {
      font: 'F2',
      size: 8.2,
      rgb: SLATE_DARK,
    }
  );

  p.rect(314, 586, 262, 106, BG_SOFT, GOLD, 1.1);
  p.rect(314, 672, 262, 20, NAVY_MID);
  p.text(
    324,
    679,
    isCleanExit ? '2. BUILDING BUCKET & CLEAN EXIT TOTAL' : 'EXIT-OPTIMIZED VALUE (AFTER PLAYBOOK)',
    {
      font: 'F2',
      size: 7.6,
      rgb: WHITE,
    }
  );
  if (isCleanExit) {
    p.text(
      324,
      648,
      result.realEstateValue > 0 ? fmtUsd(result.realEstateValue) : 'Not provided',
      { font: 'F2', size: result.realEstateValue > 0 ? 19 : 14, rgb: EMERALD }
    );
    p.text(
      324,
      633,
      `Combined Target: ${fmtUsd(result.asIsTarget)} (No rent double-count)`,
      { font: 'F2', size: 7.6, rgb: TEAL }
    );
    p.line(324, 624, 566, 624, BORDER_LIGHT, 0.5);
    p.text(
      324,
      609,
      `Seller Min: ${result.sellerMinimumPrice ? fmtUsd(result.sellerMinimumPrice) : 'Not provided'}${result.noSellerFinancing ? ' | NO Seller Financing' : ''}`,
      { font: 'F2', size: 7.7, rgb: SLATE_DARK }
    );
    p.text(
      324,
      594,
      'Building requires independent MAI appraisal & Phase I ESA',
      { font: 'F1', size: 7.2, rgb: SLATE_MUTED }
    );
  } else {
    p.text(324, 648, fmtUsd(result.exitOptimizedTarget), { font: 'F2', size: 20, rgb: EMERALD });
    p.text(
      324,
      633,
      `+${fmtUsd(result.totalEquityUplift)} Estimated Pre-Listing Equity Lift`,
      { font: 'F2', size: 7.8, rgb: TEAL }
    );
    p.line(324, 624, 566, 624, BORDER_LIGHT, 0.5);
    p.text(
      324,
      609,
      `Optimized Multiple: ${result.exitOptimizedMultiple.toFixed(2)}x vs. ${result.impliedMultiple.toFixed(2)}x As-Is`,
      { font: 'F2', size: 8.1, rgb: SLATE_DARK }
    );
    p.text(
      324,
      594,
      result.buyerAskingPrice
        ? `Buyer Asking Entered: ${fmtUsd(result.buyerAskingPrice)}`
        : `Optimized Ceiling:  ${fmtUsd(result.exitOptimizedHigh)}`,
      { font: 'F1', size: 8.1, rgb: SLATE_DARK }
    );
  }

  // Recast SDE Breakdown Table
  p.rect(36, 408, 540, 166, WHITE, BORDER_LIGHT, 0.8);
  p.rect(36, 554, 540, 20, NAVY);
  p.text(46, 561, 'RECAST SDE DERIVATION & FINANCIAL BASELINE (THE LAUNDROMAT DOCTRINE)', {
    font: 'F2',
    size: 7.9,
    rgb: WHITE,
  });

  const rows: Array<[string, string, string]> = [
    ['Annual Gross Revenue', fmtUsd(input.annualGrossRevenue), `${result.utilityBenchmarkTier}`],
    [
      'Reported Seller Net / SDE + Verified Add-Backs',
      fmtUsd(result.sdeBreakdown.sellerReportedSde + result.sdeBreakdown.verifiedAddBacksAnnual),
      `Net ${fmtUsd(result.sdeBreakdown.sellerReportedSde)} + Add-Backs ${fmtUsd(result.sdeBreakdown.verifiedAddBacksAnnual)}`,
    ],
    [
      'Less: Excess Owner Labor (>15 hrs/wk)',
      `-${fmtUsd(result.sdeBreakdown.ownerLaborReplacementDeduction)}`,
      `${result.sdeBreakdown.ownerLaborBillableHoursPerWeek} billable hrs/wk @ $${result.sdeBreakdown.ownerLaborHourlyWage}/hr local wage`,
    ],
    [
      result.sdeBreakdown.repairsAlreadyInPnl
        ? 'Maintenance Reserve (Repairs in P&L)'
        : 'Less: 6% Maintenance Reserve (Excl. in P&L)',
      result.sdeBreakdown.maintenanceCapexReserve6Pct > 0
        ? `-${fmtUsd(result.sdeBreakdown.maintenanceCapexReserve6Pct)}`
        : '$0',
      result.sdeBreakdown.repairsAlreadyInPnl
        ? 'Repairs & parts already expensed in reported SDE (no double-cut)'
        : 'Laundromat Doctrine 6% recurring parts & service reserve',
    ],
    [
      'Underwritable Recast SDE',
      fmtUsd(result.sdeBreakdown.normalizedSde),
      `${result.sdeBreakdown.normalizedSdeMarginPct}% recast margin | Rent ${result.rentToRevenuePct}% | Util ${input.annualUtilities > 0 ? `${result.utilityToRevenuePct}%` : 'Not provided'}`,
    ],
    [
      '24-Month Equipment CapEx Haircut',
      result.retoolCapexDeduction > 0
        ? `-${fmtUsd(result.retoolCapexDeduction)}`
        : result.fleetRemainingLifePct > 0
          ? '$0 (Verified Fleet Age)'
          : '$0 (Fleet Age Not Provided)',
      result.fleetRemainingLifePct > 0 && result.estimatedMachineCount > 0
        ? `~${result.fleetRemainingLifePct}% est. fleet life | ${result.estimatedMachineCount} machines`
        : result.estimatedMachineCount > 0
          ? `${result.estimatedMachineCount} machines | Fleet age not provided - verify on-site`
          : 'Machine count & age not provided - verify on-site',
    ],
  ];

  rows.forEach((row, idx) => {
    const y = 534 - idx * 21;
    if (idx === 4) p.rect(37, y - 5, 538, 20, BG_SOFT);
    p.text(46, y, row[0], { font: idx === 4 ? 'F2' : 'F1', size: 8, rgb: NAVY });
    p.text(286, y, row[1], {
      font: 'F2',
      size: 8.2,
      rgb: row[1].startsWith('-') ? ROSE : idx === 4 ? EMERALD : NAVY,
    });
    p.text(376, y, row[2].slice(0, 48), { font: 'F1', size: 7.1, rgb: SLATE_MUTED });
    p.line(36, y - 6, 576, y - 6, BORDER_LIGHT, 0.4);
  });

  // Buyer-Pool & SBA 7(a) Financing Reach Meter Box
  const reach = result.buyerPoolReach;
  p.rect(36, 252, 540, 144, WHITE, BORDER_LIGHT, 0.8);
  p.rect(36, 376, 540, 20, NAVY_MID);
  p.text(46, 383, 'BUYER-POOL & SBA 7(a) FINANCING REACH ANALYSIS (1.25x DSCR STANDARD)', {
    font: 'F2',
    size: 7.9,
    rgb: WHITE,
  });

  // As-Is Reach Bar
  p.text(46, 356, `AS-IS BUYER REACH: ~${reach.asIsBuyerPoolPct}% of Active Buyers`, {
    font: 'F2',
    size: 8.3,
    rgb: reach.asIsBuyerPoolPct >= 70 ? EMERALD : ROSE,
  });
  p.text(280, 356, reach.asIsPoolLabel.slice(0, 52), { font: 'F1', size: 7.4, rgb: SLATE_MUTED });
  p.rect(46, 342, 520, 8, [0.91, 0.93, 0.96]);
  p.rect(46, 342, Math.max(24, (520 * reach.asIsBuyerPoolPct) / 100), 8, reach.asIsBuyerPoolPct >= 70 ? TEAL : ROSE);

  // Exit-Optimized Reach Bar
  p.text(46, 323, `EXIT-OPTIMIZED REACH: ~${reach.exitOptimizedBuyerPoolPct}% of Active Buyers`, {
    font: 'F2',
    size: 8.3,
    rgb: EMERALD,
  });
  p.text(280, 323, reach.exitOptimizedPoolLabel.slice(0, 52), { font: 'F1', size: 7.4, rgb: SLATE_MUTED });
  p.rect(46, 309, 520, 8, [0.91, 0.93, 0.96]);
  p.rect(46, 309, (520 * reach.exitOptimizedBuyerPoolPct) / 100, 8, EMERALD);

  p.line(46, 297, 566, 297, BORDER_LIGHT, 0.5);
  const asIsCappedLoan = reach.asIsValueCappedMaxLoanUsd;
  const exitCappedLoan = reach.exitOptimizedValueCappedMaxLoanUsd;
  const pdfLtvPct = Math.max(0, Math.round(100 - result.dscrMathAudit.downPaymentPct));
  const pdfCapTag = result.dscrMathAudit.sbaStatutoryCapApplied ? ', $5M Cap' : '';
  const exitLtvPct =
    result.exitOptimizedTarget > 0
      ? Math.max(0, Math.min(90, Math.round((exitCappedLoan / result.exitOptimizedTarget) * 100)))
      : pdfLtvPct;
  const sbaCapSubNote =
    result.dscrMathAudit.sbaLimitCappedByValue
      ? ` | Cash flow supports up to ${fmtUsd(result.dscrMathAudit.dscrSupportablePurchasePriceUsd)} (lender caps at value)`
      : '';
  p.text(
    46,
    281,
    `As-Is Max SBA Loan (${pdfLtvPct}% LTV${pdfCapTag}, ${reach.sbaTermYears}-yr @ ${reach.sbaRatePct}%${input.sbaRuralFeeWaiver === true && asIsCappedLoan <= SBA_7A_FEE_WAIVER_MAX_LOAN_USD ? ', rural fee waived' : ''}): ${fmtUsd(asIsCappedLoan)} + ${fmtUsd(result.dscrMathAudit.downPaymentUsd)} down (${result.dscrMathAudit.downPaymentPct}%, ${result.dscrMathAudit.dscr.toFixed(2)}x DSCR)`,
    { font: 'F2', size: 7.4, rgb: NAVY }
  );
  p.text(
    46,
    266,
    `Exit-Optimized Max SBA Loan (${exitLtvPct}% LTV${exitCappedLoan >= 5_000_000 ? ', $5M Cap' : ''}): ${fmtUsd(exitCappedLoan)}${sbaCapSubNote}`.slice(0, 106),
    { font: 'F2', size: 7.3, rgb: TEAL }
  );

  // Market source triangulation, Aerial / Street View Recon & Telemetry Summary (Bottom of Page 1)
  p.rect(36, 62, 540, 178, BG_SOFT, BORDER_LIGHT, 0.8);
  p.rect(36, 220, 540, 20, NAVY);
  const cm = result.canonicalMarket;
  const canonicalRivalsText =
    cm.competitorsWithin1_5Miles !== null
      ? `${cm.competitorsWithin1_5Miles} rivals within 1.5 mi`
      : 'Rivals pending scan';
  const canonicalSourcesText =
    cm.totalProvidersChecked > 0
      ? `${cm.liveProvidersCount}/${cm.totalProvidersChecked} LIVE`
      : 'BASELINE MODEL';
  const pdfCleanbiHeadline =
    result.cleanbiGradeReady && cm.cleanbiScore > 0
      ? `CANONICAL CLEANBI ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`
      : (cm.cleanbiGradeLabel || 'Grade pending financials').toUpperCase();
  const pdfCleanbiInline =
    result.cleanbiGradeReady && cm.cleanbiScore > 0
      ? `CLEANBI ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`
      : cm.cleanbiGradeLabel || 'Grade pending financials';
  p.text(
    46,
    227,
    `${pdfCleanbiHeadline} | ${canonicalRivalsText.toUpperCase()} | BAND ${cm.multipleBandLabel} (${canonicalSourcesText})`,
    { font: 'F2', size: 7.5, rgb: GOLD }
  );

  const conf = result.explainableConfidence;
  const waterLine = result.waterPhysicsAudit
    ? `Verified ${result.waterPhysicsAudit.verifiedTurnsPerDay} TPD | Implied ${fmtUsd(result.waterPhysicsAudit.impliedAnnualGrossUsd)}/yr (${result.waterPhysicsAudit.variancePct >= 0 ? '+' : ''}${result.waterPhysicsAudit.variancePct}%)`
    : result.waterAuditStatusLabel;

  const reconLines: Array<[string, string]> = [
    [
      `Explainable Confidence: ${conf.scorePct}% (${conf.tierLabel})`,
      conf.plainEnglishSummary,
    ],
    [
      'Water-Bill Physics Audit',
      waterLine,
    ],
    ...(enrichment
      ? ([
          [
            'Demand, Rivals & Source Coverage',
            `${pdfCleanbiInline} | ${canonicalRivalsText} | ${enrichment.signals.catchment.renterPct}% Renters | Median Inc ${fmtUsd(enrichment.signals.catchment.medianHouseholdIncome)} | Data ${cm.dataTimestampIso.slice(0, 10)}${cm.sourceDisagreementNote ? ` | SPREAD FLAG: ${cm.sourceDisagreementNote}` : ''}`,
          ],
          [
            'Utility, Solar & Building Footprint',
            `NREL/EIA ${enrichment.signals.utilitySolar.electricCentsPerKwh.toFixed(1)}c/kWh | ${enrichment.signals.buildingLease.buildingSqFt ? `~${enrichment.signals.buildingLease.buildingSqFt.toLocaleString()} sq ft` : 'Sq ft Not provided'} | FEMA ${enrichment.signals.buildingLease.floodZone ? `Zone ${enrichment.signals.buildingLease.floodZone}` : 'Not checked'}`,
          ],
        ] as Array<[string, string]>)
      : ([
          [
            'Canonical CLEANBI & Market Provenance',
            `${pdfCleanbiInline} | ${canonicalRivalsText} | Multiple Band ${cm.multipleBandLabel} | ${result.renterDensityPercent}% Renters | Median Inc ${fmtUsd(result.medianHouseholdIncome)} | Data ${cm.dataTimestampIso.slice(0, 10)}${cm.sourceDisagreementNote ? ` | SPREAD FLAG: ${cm.sourceDisagreementNote}` : ''}`,
          ],
        ] as Array<[string, string]>)),
  ];

  reconLines.slice(0, 5).forEach(([label, val], idx) => {
    const y = 202 - idx * 31;
    p.text(46, y, label, { font: 'F2', size: 7.6, rgb: NAVY });
    const wrapped = wrapText(val, 96);
    wrapped.slice(0, 2).forEach((line, lIdx) => {
      p.text(46, y - 9.5 - lIdx * 9, line, { font: 'F1', size: 7.0, rgb: SLATE_DARK });
    });
  });

  return p.toStream();
}

function buildBovPage2(
  _input: BovValuationInput,
  result: BovValuationResult,
  dateStr: string,
  totalPages = 3
): string {
  const p = new PdfCanvas();
  drawHeaderFooter(
    p,
    2,
    totalPages,
    dateStr,
    result.locationLabel,
    result.isExample,
    result.underwritingModeLabel,
    result.explainableConfidence.scorePct
  );

  // Section 1: Line-by-Line BOV Math Audit Table
  p.rect(36, 404, 540, 288, WHITE, BORDER_LIGHT, 0.8);
  p.rect(36, 672, 540, 20, NAVY);
  p.text(
    46,
    679,
    'LINE-BY-LINE BOV MATH AUDIT LEDGER (BASE 3.50x | CLAMPED 2.40x-5.25x | 3.10x RENT CAP)',
    { font: 'F2', size: 7.8, rgb: GOLD }
  );

  p.rect(36, 654, 540, 18, BG_SOFT);
  p.text(46, 660, 'Underwriting Factor', { font: 'F2', size: 7.5, rgb: NAVY });
  p.text(286, 660, 'Multiple Delta', { font: 'F2', size: 7.5, rgb: NAVY });
  p.text(358, 660, 'Est. $ Impact', { font: 'F2', size: 7.5, rgb: NAVY });
  p.text(436, 660, 'Audit Evidence', { font: 'F2', size: 7.5, rgb: NAVY });

  result.modifiers.slice(0, 8).forEach((mod, idx) => {
    const y = 636 - idx * 24;
    const deltaStr = `${mod.deltaMultiple >= 0 ? '+' : ''}${mod.deltaMultiple.toFixed(2)}x`;
    const dollarStr = `${mod.dollarImpact >= 0 ? '+' : ''}${fmtUsd(mod.dollarImpact)}`;
    const toneColor =
      mod.tone === 'positive' ? EMERALD : mod.tone === 'negative' ? ROSE : SLATE_MUTED;

    p.text(46, y, mod.label.slice(0, 44), { font: 'F2', size: 7.4, rgb: NAVY });
    p.text(288, y, deltaStr, { font: 'F2', size: 7.8, rgb: toneColor });
    p.text(358, y, dollarStr, { font: 'F2', size: 7.8, rgb: toneColor });
    p.text(436, y, mod.detail.slice(0, 34), { font: 'F1', size: 6.7, rgb: SLATE_MUTED });
    p.line(36, y - 8, 576, y - 8, BORDER_LIGHT, 0.4);
  });

  // Final Equation Roll-Up Footer Bar
  p.rect(36, 404, 540, 40, NAVY_MID);
  p.text(
    46,
    429,
    `M_CLEANBI: ${result.impliedMultiple.toFixed(2)}x${result.rentCap310Applied ? ' (CAPPED AT 3.10x BY RENT >25%)' : ''}  |  Gross EV: ${fmtUsd(result.equationAudit.grossEnterpriseValue)}  |  CapEx Haircut: -${fmtUsd(result.retoolCapexDeduction)}`,
    { font: 'F2', size: 7.7, rgb: GOLD }
  );
  p.text(
    46,
    413,
    `Real Estate (V_RE): ${result.realEstateValue > 0 ? `${fmtUsd(result.realEstateValue)} (${fmtUsd(result.equationAudit.realEstateNoiUsed)} NOI / ${result.equationAudit.realEstateCapRateUsed}% Cap)` : '$0 (Leased Store)'}   |   DEFENSIBLE AS-IS BOV: ${fmtUsd(result.asIsTarget)}`,
    { font: 'F2', size: 8, rgb: WHITE }
  );

  // Section 2: HUD-Powered Vend-Price, WDF (115 lbs/shift) & Lease Extension Upside Table
  const sim = result.upsideSimulator;
  p.rect(36, 152, 540, 236, WHITE, BORDER_LIGHT, 0.8);
  p.rect(36, 368, 540, 20, NAVY);
  p.text(
    46,
    375,
    `HUD-POWERED VEND-PRICE, WDF (115 LBS/SHIFT) & LEASE UPSIDE SIMULATOR (HUD 2BR FMR: ${fmtUsd(sim.hudTwoBrFmrUsed)})`,
    { font: 'F2', size: 7.6, rgb: GOLD }
  );

  sim.levers.forEach((lever, idx) => {
    const cardTop = 358 - idx * 62;
    p.rect(46, cardTop - 54, 520, 54, BG_SOFT, BORDER_LIGHT, 0.6);
    p.text(56, cardTop - 15, `${idx + 1}. ${lever.label.slice(0, 62)}`, {
      font: 'F2',
      size: 8.3,
      rgb: NAVY,
    });
    p.text(
      432,
      cardTop - 15,
      lever.applicable ? `+${fmtUsd(lever.exitPriceLiftUsd)} at Closing` : 'Not provided',
      { font: 'F2', size: 8.3, rgb: lever.applicable && lever.exitPriceLiftUsd > 0 ? EMERALD : SLATE_MUTED }
    );
    p.text(56, cardTop - 29, lever.subtitle.slice(0, 96), {
      font: 'F1',
      size: 7.2,
      rgb: SLATE_DARK,
    });
    p.text(
      56,
      cardTop - 44,
      lever.applicable
        ? `Annual SDE Lift: +${fmtUsd(lever.annualSdeLiftUsd)}/yr   |   Est. Cost: ${fmtUsd(lever.estimatedCostUsd)}   |   ${lever.metricsNote.slice(0, 52)}`
        : lever.metricsNote.slice(0, 96),
      { font: 'F2', size: 7.1, rgb: lever.applicable ? TEAL : SLATE_MUTED }
    );
  });

  // Total Combined Simulator Strip
  p.rect(46, 160, 520, 22, NAVY);
  p.text(
    56,
    168,
    `COMBINED PRE-LISTING UPSIDE POTENTIAL:  +${fmtUsd(sim.totalAnnualSdeLiftUsd)}/yr Annual SDE   |   +${fmtUsd(sim.totalExitPriceLiftUsd)} Implied Exit Price Lift`,
    { font: 'F2', size: 7.9, rgb: GOLD }
  );

  // Bottom of Page 2: Two Mandatory Evidence Lists (1. What We Used & 2. What Would Make This Stronger)
  const conf = result.explainableConfidence;
  p.rect(36, 56, 264, 90, BG_SOFT, BORDER_LIGHT, 0.7);
  p.rect(36, 130, 264, 16, NAVY);
  p.text(44, 135, '1. WHAT WE USED (EXACT INPUTS & DATE)', { font: 'F2', size: 7.0, rgb: GOLD });
  conf.whatWeUsed.slice(0, 5).forEach((item, idx) => {
    const y = 119 - idx * 12.2;
    p.text(44, y, `${item.label}: ${item.value} (${item.date})`.slice(0, 48), {
      font: 'F1',
      size: 6.5,
      rgb: SLATE_DARK,
    });
  });

  p.rect(312, 56, 264, 90, [0.99, 0.96, 0.94], ROSE, 0.7);
  p.rect(312, 130, 264, 16, ROSE);
  p.text(320, 135, '2. WHAT WOULD MAKE THIS STRONGER (+% CONF.)', { font: 'F2', size: 6.9, rgb: WHITE });
  if (conf.whatWouldMakeThisStronger.length === 0) {
    p.text(320, 114, 'All optional verification boxes provided (96% confidence — the digital maximum; 100% requires a physical site inspection and a certified bank appraisal).', {
      font: 'F2',
      size: 7.2,
      rgb: EMERALD,
    });
  } else {
    conf.whatWouldMakeThisStronger.slice(0, 5).forEach((item, idx) => {
      const y = 119 - idx * 12.2;
      p.text(320, y, `[+${item.impactPct}%] ${item.label}`.slice(0, 48), {
        font: 'F2',
        size: 6.6,
        rgb: SLATE_DARK,
      });
    });
  }

  return p.toStream();
}

function buildBovPage3(
  input: BovValuationInput,
  result: BovValuationResult,
  baseDate: Date,
  dateStr: string,
  totalPages = 3
): string {
  const p = new PdfCanvas();
  drawHeaderFooter(
    p,
    3,
    totalPages,
    dateStr,
    result.locationLabel,
    result.isExample,
    result.underwritingModeLabel,
    result.explainableConfidence.scorePct
  );

  const d30 = addDaysLabel(baseDate, 30);
  const d60 = addDaysLabel(baseDate, 60);
  const d90 = addDaysLabel(baseDate, 90);
  const d180 = addDaysLabel(baseDate, 180);
  const d270 = addDaysLabel(baseDate, 270);
  const d365 = addDaysLabel(baseDate, 365);

  const leaseConfirmed = Boolean(input.leaseTermConfirmed) || result.isExample;
  const needsLease =
    input.dealStructure === 'business_only' &&
    leaseConfirmed &&
    (input.leaseTermBand === 'under_7' || input.leaseTermBand === '7_10');
  const needsUtilFix = input.annualUtilities > 0 && (result.utilityToRevenuePct > 28 || result.utilityToRevenuePct < 14);
  const needsCardBooks = input.revenueVerification !== 'utility_card_verified';
  const needsRentRelief = input.dealStructure === 'business_only' && result.rentToRevenuePct > 25;
  const vendLever = result.upsideSimulator.levers[0];

  const phases = [
    {
      banner: `PHASE 1: DAYS 1-90 (TARGET COMPLETION: ${d90}) - ELIMINATE DEAL KILLERS & LOCK SBA BANKABILITY`,
      items: [
        `[By ${d30}] ${needsLease ? 'Negotiate 10+ Year Lease Option Extension with landlord using Grand Stage Exits Assignment Script (eliminates -0.65x non-SBA haircut; lifts buyer reach to ~82%).' : !leaseConfirmed && input.dealStructure === 'business_only' ? 'Verify written remaining lease years, renewal options & NNN terms (Not provided yet) and confirm 10+ yr SBA assignment runway.' : 'Obtain landlord estoppel confirmation & verify clean assignment language for SBA 7(a) closing.'}`,
        `[By ${d60}] ${needsUtilFix ? `Audit water/gas meters & dump valves (current utilities ${result.utilityToRevenuePct}% of gross) and compile 24 months of municipal water bills to prove TPD.` : 'Compile 24 months of municipal water/gas/electric invoices and reconcile gallons-per-turn to reported coin/card deposits.'}`,
        `[By ${d90}] Clear every out-of-order sign, service dryer igniters/belts, and log serial numbers + maintenance history for ${result.estimatedMachineCount > 0 ? `all ${result.estimatedMachineCount} machines` : 'every washer and dryer on the floor (machine count Not provided)'}.`,
      ],
    },
    {
      banner: `PHASE 2: DAYS 91-180 (TARGET COMPLETION: ${d180}) - EXPAND RECAST SDE & EXIT MULTIPLE`,
      items: [
        `[By ${addDaysLabel(baseDate, 120)}] ${vendLever?.applicable ? `Implement HUD-calibrated washer vend lift (+$${result.upsideSimulator.recommendedVendLiftPerTurn.toFixed(2)}/turn on mid/large washers) to capture +${fmtUsd(vendLever.annualSdeLiftUsd)}/yr direct SDE.` : 'Log current machine mix and vend prices by poundage to evaluate HUD-calibrated washer vend pricing.'}`,
        `[By ${addDaysLabel(baseDate, 150)}] ${needsCardBooks ? 'Deploy Nayax/PayRange hybrid readers on anchor 40-80lb washers so 90+ days of cloud revenue telemetry verify cash flow for SBA lenders.' : 'Export trailing-12-month cloud card telemetry + POS reports showing clean month-over-month revenue stability.'}`,
        `[By ${d180}] ${needsRentRelief ? 'Address high occupancy burden (>25% rent-to-gross) via lease renegotiation or verified revenue growth to remove buyer multiple compression.' : 'Verify Wash-Dry-Fold margin, commercial accounts, and attendant SOPs to push owner time below 10 hrs/wk.'}`,
      ],
    },
    {
      banner: `PHASE 3: DAYS 181-365 (TARGET CLOSING: ${d365}) - CONFIDENTIAL MARKETING & SBA 7(a) CLOSING`,
      items: [
        `[By ${addDaysLabel(baseDate, 210)}] Finalize 3-year Schedule C / 1120S tax-return bridge, verified add-back ledger, and Grand Stage Exits Confidential Information Memorandum (CIM).`,
        `[By ${d270}] Launch discreet NDA-gated outreach to Grand Stage Exits' pre-qualified SBA 7(a) and cash buyer roster—zero public address leaks or staff disruption.`,
        `[By ${d365}] Execute competitive LOI above ${fmtUsd(result.exitOptimizedTarget)} target, clear SBA 1.25x DSCR underwriting & lease assignment, and fund closing proceeds.`,
      ],
    },
  ];

  phases.forEach((phase, pIdx) => {
    const boxTop = 690 - pIdx * 184;
    p.rect(36, boxTop - 168, 540, 168, WHITE, BORDER_LIGHT, 0.8);
    p.rect(36, boxTop - 22, 540, 22, pIdx === 0 ? NAVY : pIdx === 1 ? NAVY_MID : TEAL);
    p.text(46, boxTop - 14, phase.banner, { font: 'F2', size: 7.6, rgb: pIdx === 2 ? WHITE : GOLD });

    phase.items.forEach((item, iIdx) => {
      const y = boxTop - 42 - iIdx * 42;
      p.rect(48, y - 6, 8, 8, WHITE, NAVY, 0.8);
      const lines = wrapText(item, 94);
      lines.slice(0, 3).forEach((line, lIdx) => {
        p.text(64, y - lIdx * 11, line, {
          font: lIdx === 0 ? 'F2' : 'F1',
          size: 7.5,
          rgb: lIdx === 0 ? NAVY : SLATE_DARK,
        });
      });
    });
  });

  // Grand Stage Exits Direct Broker Advisory Footer Callout
  p.rect(36, 62, 540, 68, NAVY, GOLD, 1.1);
  p.text(48, 112, 'CONFIDENTIAL EXECUTION DESK - NICHOLAS KREMERS | GRAND STAGE EXITS', {
    font: 'F2',
    size: 8.6,
    rgb: GOLD,
  });
  p.text(
    48,
    96,
    'Third-generation laundromat operator & commercial business broker. Strict Mutual NDA on every buyer introduction.',
    { font: 'F1', size: 7.8, rgb: WHITE }
  );
  p.text(
    48,
    78,
    'Grand Stage Exits Desk: (833) 473-9487 ext. 1008  |  nick@washbizhub.com  |  washbizhub.com/sell-your-laundromat',
    { font: 'F2', size: 7.8, rgb: [0.65, 0.9, 0.88] }
  );

  return p.toStream();
}

function buildBovPage4ConsultantMemo(
  result: BovValuationResult,
  dossier: ConsultantDossierResult,
  dateStr: string,
  pageNum = 4,
  totalPages = 5
): string {
  const p = new PdfCanvas();
  drawHeaderFooter(
    p,
    pageNum,
    totalPages,
    dateStr,
    result.locationLabel,
    result.isExample,
    result.underwritingModeLabel,
    result.explainableConfidence.scorePct
  );

  // Section 1: Offer Ladder & Asking-Price Reality Verdict
  p.rect(36, 560, 540, 132, WHITE, BORDER_LIGHT, 0.9);
  p.rect(36, 672, 540, 20, NAVY);
  p.text(46, 679, 'MASTER CONSULTANT NEGOTIATION OFFER LADDER & VERDICT', {
    font: 'F2',
    size: 8,
    rgb: GOLD,
  });

  if (dossier.askingAudit) {
    const spreadPrefix = dossier.askingAudit.spreadUsd >= 0 ? 'Overpriced +' : 'Discounted ';
    p.text(
      46,
      656,
      `Verdict: ${dossier.askingAudit.verdictLabel} | Ask ${fmtUsd(dossier.askingAudit.askingPrice)} (${spreadPrefix}${fmtUsd(Math.abs(dossier.askingAudit.spreadUsd))} / ${dossier.askingAudit.spreadPct}%)`,
      { font: 'F2', size: 8.2, rgb: dossier.askingAudit.spreadUsd > 0 ? ROSE : EMERALD }
    );
  } else {
    p.text(
      46,
      656,
      `Deterministic Offer Ladder calibrated to Recast SDE (${fmtUsd(result.sdeBreakdown.normalizedSde)}/yr) & 1.25x SBA DSCR Floor`,
      { font: 'F2', size: 8.2, rgb: NAVY }
    );
  }

  const tiers = [
    dossier.offerLadder.openAt,
    dossier.offerLadder.target,
    dossier.offerLadder.walkAway,
  ];
  tiers.forEach((tier, idx) => {
    const x = 46 + idx * 176;
    const fill = idx === 1 ? NAVY : BG_SOFT;
    const titleRgb = idx === 1 ? GOLD : idx === 2 ? ROSE : TEAL;
    const valRgb = idx === 1 ? WHITE : NAVY;
    const subRgb = idx === 1 ? ([0.82, 0.86, 0.92] as Rgb) : SLATE_MUTED;
    p.rect(x, 572, 166, 72, fill, idx === 1 ? GOLD : BORDER_LIGHT, 0.8);
    p.text(x + 8, 631, tier.label.toUpperCase(), { font: 'F2', size: 7, rgb: titleRgb });
    p.text(x + 8, 610, fmtUsd(tier.priceUsd), { font: 'F2', size: 14, rgb: valRgb });
    p.text(x + 8, 594, `${tier.impliedMultiple.toFixed(2)}x SDE | ${tier.dscrAtPrice.toFixed(2)}x DSCR`, {
      font: 'F1',
      size: 7.4,
      rgb: subRgb,
    });
    const noteLine = wrapText(tier.rationale, 32)[0] ?? '';
    p.text(x + 8, 580, noteLine, { font: 'F1', size: 6.5, rgb: subRgb });
  });

  // Section 2: 3-Way Acquisition Capital Structure Matrix
  p.rect(36, 422, 540, 126, WHITE, BORDER_LIGHT, 0.8);
  p.rect(36, 528, 540, 20, NAVY_MID);
  p.text(46, 535, 'SIDE-BY-SIDE CAPITAL STRUCTURES (SBA 7(a) vs. SELLER FINANCE vs. ALL-CASH)', {
    font: 'F2',
    size: 7.8,
    rgb: WHITE,
  });

  p.text(46, 513, 'Structure', { font: 'F2', size: 7.4, rgb: SLATE_MUTED });
  p.text(225, 513, 'Offer Price', { font: 'F2', size: 7.4, rgb: SLATE_MUTED });
  p.text(295, 513, 'Cash to Close', { font: 'F2', size: 7.4, rgb: SLATE_MUTED });
  p.text(372, 513, 'Mo. Debt', { font: 'F2', size: 7.4, rgb: SLATE_MUTED });
  p.text(438, 513, 'Yr-1 FCF', { font: 'F2', size: 7.4, rgb: SLATE_MUTED });
  p.text(502, 513, 'CoC / DSCR', { font: 'F2', size: 7.4, rgb: SLATE_MUTED });
  p.line(44, 508, 568, 508, BORDER_LIGHT, 0.5);

  dossier.structures.forEach((st, idx) => {
    const y = 492 - idx * 28;
    const tag = st.recommended ? ' [RECOMMENDED]' : '';
    p.text(46, y, `${st.label}${tag}`.slice(0, 38), {
      font: 'F2',
      size: 7.4,
      rgb: st.recommended ? EMERALD : NAVY,
    });
    p.text(225, y, fmtUsd(st.offerPriceUsd), { font: 'F1', size: 7.6, rgb: SLATE_DARK });
    p.text(295, y, fmtUsd(st.totalCashToCloseUsd), { font: 'F1', size: 7.6, rgb: SLATE_DARK });
    p.text(372, y, st.monthlyDebtServiceUsd > 0 ? `${fmtUsd(st.monthlyDebtServiceUsd)}/mo` : '$0', {
      font: 'F1',
      size: 7.6,
      rgb: SLATE_DARK,
    });
    p.text(438, y, fmtUsd(st.year1FreeCashFlowUsd), {
      font: 'F2',
      size: 7.6,
      rgb: st.year1FreeCashFlowUsd >= 0 ? EMERALD : ROSE,
    });
    p.text(
      502,
      y,
      `${st.cashOnCashRoiPct.toFixed(1)}% | ${st.id === 'all_cash' ? 'Free' : `${st.dscr.toFixed(2)}x`}`,
      { font: 'F2', size: 7.4, rgb: TEAL }
    );
    const note = wrapText(st.consultantNote, 98)[0] ?? '';
    p.text(46, y - 11, note, { font: 'F1', size: 6.5, rgb: SLATE_MUTED });
  });

  // Section 3: SBA Credit-Committee Downside Stress-Test
  const st = dossier.stressTest;
  p.rect(36, 276, 540, 134, WHITE, BORDER_LIGHT, 0.8);
  p.rect(36, 390, 540, 20, NAVY);
  p.text(46, 397, 'SBA CREDIT-COMMITTEE DOWNSIDE STRESS TEST & BREAK-EVEN TPD', {
    font: 'F2',
    size: 7.8,
    rgb: GOLD,
  });

  p.text(
    46,
    374,
    `Max Rev Drop Before 1.25x SBA: -${st.maxRevenueDropBefore125xPct}%  |  Before Cash Call (1.00x): -${st.maxRevenueDropBeforeCashCallPct}%  |  Break-Even TPD: ${st.breakEvenTpd !== null && st.currentImpliedTpd !== null ? `${st.breakEvenTpd} (vs ${st.currentImpliedTpd})` : 'Not provided'}`,
    { font: 'F2', size: 7.4, rgb: NAVY }
  );
  const verdictLines = wrapText(st.stressVerdict, 102);
  verdictLines.slice(0, 2).forEach((ln, i) => {
    p.text(46, 360 - i * 11, ln, { font: 'F1', size: 7.2, rgb: SLATE_MUTED });
  });

  // Mini 4x4 Stress Grid Summary
  p.text(46, 336, 'Shock Scenario', { font: 'F2', size: 7.2, rgb: SLATE_MUTED });
  p.text(246, 336, '0% Rev', { font: 'F2', size: 7.2, rgb: SLATE_MUTED });
  p.text(326, 336, '-10% Rev', { font: 'F2', size: 7.2, rgb: SLATE_MUTED });
  p.text(406, 336, '-15% Rev', { font: 'F2', size: 7.2, rgb: SLATE_MUTED });
  p.text(486, 336, '-20% Rev', { font: 'F2', size: 7.2, rgb: SLATE_MUTED });
  p.line(44, 331, 568, 331, BORDER_LIGHT, 0.5);

  st.scenarios.forEach((sc, rowIdx) => {
    const y = 319 - rowIdx * 13;
    p.text(46, y, sc.label.slice(0, 36), { font: 'F1', size: 7.2, rgb: SLATE_DARK });
    st.revenueShocks.forEach((shock, colIdx) => {
      const cell = st.cells.find(
        (c) => c.costRateScenarioId === sc.id && c.revenueShockPct === shock
      );
      if (!cell) return;
      const colRgb =
        cell.status === 'safe' ? EMERALD : cell.status === 'covenant_stress' ? GOLD : ROSE;
      p.text(246 + colIdx * 80, y, `${cell.dscr.toFixed(2)}x (${fmtUsd(cell.annualFreeCashFlowUsd)})`, {
        font: 'F2',
        size: 6.8,
        rgb: colRgb,
      });
    });
  });

  // Section 4: 10-Year Wealth & Equity Summary (Base vs Turnaround)
  p.rect(36, 130, 540, 134, BG_SOFT, BORDER_LIGHT, 0.8);
  p.rect(36, 244, 540, 20, TEAL);
  p.text(46, 251, '10-YEAR OPERATING PRO FORMA & WEALTH CREATION SUMMARY (WITH YR 5 & YR 8 CAPEX RESERVES)', {
    font: 'F2',
    size: 7.5,
    rgb: WHITE,
  });

  const models = [dossier.proFormaBase, dossier.proFormaTurnaround];
  models.forEach((m, idx) => {
    const y = 224 - idx * 44;
    p.text(46, y, m.label, { font: 'F2', size: 8, rgb: idx === 1 ? EMERALD : NAVY });
    p.text(
      46,
      y - 14,
      `10-Yr Cumulative Cash: ${fmtUsd(m.total10YrCashFlowUsd)}  |  Year-10 Net Equity: ${fmtUsd(m.year10NetEquityUsd)}  |  MOIC: ${m.equityMultipleMoic.toFixed(2)}x  |  IRR: ${m.estimatedIrrPct.toFixed(1)}%`,
      { font: 'F2', size: 7.6, rgb: SLATE_DARK }
    );
    p.text(46, y - 26, m.assumptionsSummary.slice(0, 108), {
      font: 'F1',
      size: 6.7,
      rgb: SLATE_MUTED,
    });
  });

  p.text(
    46,
    68,
    `Forensic DD Audit Status: ${dossier.ddChecklist.length} institutional checks prepared (${dossier.criticalDdCount} critical deal risks flagged in War Room).`,
    { font: 'F2', size: 7.4, rgb: NAVY }
  );

  return p.toStream();
}

function buildBovAuditAndWalkAwayPage(
  result: BovValuationResult,
  dateStr: string,
  pageNum: number,
  totalPages: number
): string {
  const p = new PdfCanvas();
  drawHeaderFooter(
    p,
    pageNum,
    totalPages,
    dateStr,
    result.locationLabel,
    result.isExample,
    result.underwritingModeLabel,
    result.explainableConfidence.scorePct
  );

  // Section 1: Seller Walk-Away & Buyer Monthly Payment at 3 Prices (Low / Mid / High)
  const w = result.walkAwayMath;
  const fallbackBrokerPct = 10;
  const fallbackFee = (price: number) => Math.round((price * (fallbackBrokerPct / 100)) / 100) * 100;
  const fallbackClose = (price: number) => Math.max(3_500, Math.round((price * 0.02) / 100) * 100);
  const ratioPerDollar =
    result.asIsTarget > 0 ? result.dscrMathAudit.monthlyPaymentUsd / result.asIsTarget : 0;
  const walkData = w ?? {
    salePriceLow: result.asIsLow,
    salePriceTarget: result.asIsTarget,
    salePriceHigh: result.asIsHigh,
    loanPayoffUsd: 0,
    estimatedBrokerFeeLow: fallbackFee(result.asIsLow),
    estimatedBrokerFeeAtTarget: fallbackFee(result.asIsTarget),
    estimatedBrokerFeeHigh: fallbackFee(result.asIsHigh),
    estimatedClosingCostsLow: fallbackClose(result.asIsLow),
    estimatedClosingCostsAtTarget: fallbackClose(result.asIsTarget),
    estimatedClosingCostsHigh: fallbackClose(result.asIsHigh),
    netWalkAwayLow: result.asIsLow - fallbackFee(result.asIsLow) - fallbackClose(result.asIsLow),
    netWalkAwayTarget:
      result.asIsTarget - fallbackFee(result.asIsTarget) - fallbackClose(result.asIsTarget),
    netWalkAwayHigh:
      result.asIsHigh - fallbackFee(result.asIsHigh) - fallbackClose(result.asIsHigh),
    buyerDownPaymentLow: Math.round(result.asIsLow * (result.dscrMathAudit.downPaymentPct / 100)),
    buyerDownPaymentTarget: result.dscrMathAudit.downPaymentUsd,
    buyerDownPaymentHigh: Math.round(result.asIsHigh * (result.dscrMathAudit.downPaymentPct / 100)),
    buyerMonthlyPaymentLow: Math.round(result.asIsLow * ratioPerDollar),
    buyerMonthlyPaymentTarget: result.dscrMathAudit.monthlyPaymentUsd,
    buyerMonthlyPaymentHigh: Math.round(result.asIsHigh * ratioPerDollar),
    plainEnglishNote:
      'Loan payoff not entered (shown at $0 payoff). Assumes 10% broker commission and ~2% closing costs.',
    closingFeeEstimateNote: `Buyer payment reflects ${Math.max(0, Math.round(100 - result.dscrMathAudit.downPaymentPct))}% LTV${result.dscrMathAudit.sbaStatutoryCapApplied ? ' ($5M SBA 7(a) cap)' : ''} financing with ${result.dscrMathAudit.downPaymentPct}% down.`,
  };

  p.rect(36, 540, 540, 152, WHITE, BORDER_LIGHT, 0.9);
  p.rect(36, 672, 540, 20, NAVY);
  p.text(46, 679, 'SELLER WALK-AWAY & BUYER MONTHLY PAYMENT AT 3 PRICES (LOW / MID / HIGH)', {
    font: 'F2',
    size: 7.8,
    rgb: GOLD,
  });

  p.rect(36, 654, 540, 18, BG_SOFT);
  p.text(46, 660, 'Price Tier', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(118, 660, 'Sale Price', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(192, 660, 'Loan Payoff', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(266, 660, 'Broker + Close', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(350, 660, 'Seller Walk-Away', { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(438, 660, `Buyer ${result.dscrMathAudit.downPaymentPct}% Down`, { font: 'F2', size: 7.3, rgb: NAVY });
  p.text(510, 660, 'Buyer Pmt/Mo', { font: 'F2', size: 7.3, rgb: NAVY });

  const walkRows = [
    {
      label: 'Low',
      sale: walkData.salePriceLow,
      payoff: walkData.loanPayoffUsd,
      fees: walkData.estimatedBrokerFeeLow + walkData.estimatedClosingCostsLow,
      net: walkData.netWalkAwayLow,
      down: walkData.buyerDownPaymentLow,
      pmt: walkData.buyerMonthlyPaymentLow,
    },
    {
      label: 'Mid (Target)',
      sale: walkData.salePriceTarget,
      payoff: walkData.loanPayoffUsd,
      fees: walkData.estimatedBrokerFeeAtTarget + walkData.estimatedClosingCostsAtTarget,
      net: walkData.netWalkAwayTarget,
      down: walkData.buyerDownPaymentTarget,
      pmt: walkData.buyerMonthlyPaymentTarget,
    },
    {
      label: 'High',
      sale: walkData.salePriceHigh,
      payoff: walkData.loanPayoffUsd,
      fees: walkData.estimatedBrokerFeeHigh + walkData.estimatedClosingCostsHigh,
      net: walkData.netWalkAwayHigh,
      down: walkData.buyerDownPaymentHigh,
      pmt: walkData.buyerMonthlyPaymentHigh,
    },
  ];

  walkRows.forEach((row, idx) => {
    const y = 636 - idx * 24;
    if (idx === 1) p.rect(37, y - 6, 538, 22, BG_SOFT);
    p.text(46, y, row.label, { font: 'F2', size: 7.8, rgb: NAVY });
    p.text(118, y, fmtUsd(row.sale), { font: 'F2', size: 7.8, rgb: NAVY });
    p.text(192, y, `-${fmtUsd(row.payoff)}`, { font: 'F1', size: 7.6, rgb: SLATE_MUTED });
    p.text(266, y, `-${fmtUsd(row.fees)}`, { font: 'F1', size: 7.6, rgb: SLATE_MUTED });
    p.text(350, y, fmtUsd(row.net), {
      font: 'F2',
      size: 8.1,
      rgb: row.net < 0 ? ROSE : EMERALD,
    });
    p.text(438, y, fmtUsd(row.down), { font: 'F1', size: 7.6, rgb: SLATE_DARK });
    p.text(510, y, `${fmtUsd(row.pmt)}/mo`, { font: 'F2', size: 7.8, rgb: TEAL });
    p.line(36, y - 7, 576, y - 7, BORDER_LIGHT, 0.4);
  });

  const walkNotes = wrapText(
    `${walkData.plainEnglishNote} ${walkData.closingFeeEstimateNote} Range note: ${result.rangeDriversNote}`,
    104
  );
  walkNotes.slice(0, 3).forEach((ln, idx) => {
    p.text(46, 568 - idx * 10, ln, { font: 'F1', size: 6.9, rgb: SLATE_MUTED });
  });

  // Section 2: Audit Appendix (Tool Version, Timestamp, Source Provenance & Every Entered/Live/Assumed Tag)
  p.rect(36, 62, 540, 464, WHITE, BORDER_LIGHT, 0.9);
  p.rect(36, 506, 540, 20, NAVY_MID);
  p.text(
    46,
    513,
    `AUDIT APPENDIX - SOURCE PROVENANCE & REPRODUCIBILITY (${result.auditTrail.toolVersion.toUpperCase()})`,
    { font: 'F2', size: 7.6, rgb: WHITE }
  );

  p.text(
    46,
    492,
    `Generated UTC: ${result.auditTrail.generatedAtIso.replace('T', ' ').slice(0, 19)} UTC  |  Arithmetic Integrity: ${result.arithmeticIntegrity.passed ? 'PASSED' : 'REVIEW'}  |  ${result.arithmeticIntegrity.roundingRule}`,
    { font: 'F2', size: 7.0, rgb: NAVY }
  );
  p.text(
    46,
    480,
    `Single-Source SBA Math: ${fmtUsd(result.dscrMathAudit.loanAmountUsd)} loan (${Math.max(0, Math.round(100 - result.dscrMathAudit.downPaymentPct))}% LTV${result.dscrMathAudit.sbaStatutoryCapApplied ? ', $5M Cap' : ''}) + ${fmtUsd(result.dscrMathAudit.downPaymentUsd)} down (${result.dscrMathAudit.downPaymentPct}%) @ ${result.dscrMathAudit.ratePct}% / ${result.dscrMathAudit.termYears} yrs = ${fmtUsd(result.dscrMathAudit.monthlyPaymentUsd)}/mo (${result.dscrMathAudit.dscr.toFixed(2)}x DSCR)`,
    { font: 'F1', size: 7.0, rgb: TEAL }
  );

  p.rect(36, 456, 540, 18, BG_SOFT);
  p.text(46, 462, 'Input / Telemetry Field', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(204, 462, 'Value Used in Model', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(436, 462, 'Source Tag', { font: 'F2', size: 7.2, rgb: NAVY });
  p.text(498, 462, 'Provenance', { font: 'F2', size: 7.2, rgb: NAVY });

  const entries = result.auditTrail.entries.slice(0, 18);
  entries.forEach((entry, idx) => {
    const y = 442 - idx * 20;
    const tagColor =
      entry.sourceType === 'ENTERED' || entry.sourceType === 'LIVE'
        ? EMERALD
        : entry.sourceType === 'ASSUMED' || entry.sourceType === 'EXAMPLE'
          ? ROSE
          : TEAL;
    p.text(46, y, entry.field.slice(0, 30), { font: 'F2', size: 6.9, rgb: NAVY });
    p.text(204, y, entry.value.slice(0, 44), { font: 'F1', size: 6.8, rgb: SLATE_DARK });
    p.text(436, y, `[${entry.sourceType}]`, { font: 'F2', size: 6.8, rgb: tagColor });
    p.text(498, y, entry.sourceDetail.slice(0, 16), { font: 'F1', size: 6.6, rgb: SLATE_MUTED });
    p.line(36, y - 6, 576, y - 6, BORDER_LIGHT, 0.35);
  });

  // Fix reconciliation footer inside Audit Appendix
  const ledger = result.fixReconciliationLedger;
  p.rect(46, 68, 520, 18, BG_SOFT, BORDER_LIGHT, 0.5);
  p.text(
    54,
    74,
    `Fix Ledger: Unscaled Confirmed +${fmtUsd(ledger.unscaledConfirmedSumUsd)} | Adj ${ledger.adjustmentUsd >= 0 ? '+' : '-'}${fmtUsd(Math.abs(ledger.adjustmentUsd))} = Confirmed Headline +${fmtUsd(ledger.confirmedHeadlineUpliftUsd)}${ledger.conditionalPotentialTotalUsd > 0 ? ` | Unconfirmed Conditional: up to +${fmtUsd(ledger.conditionalPotentialTotalUsd)}` : ''}`,
    { font: 'F2', size: 6.7, rgb: NAVY }
  );

  return p.toStream();
}

export function generateBovDossierPdfBytes(
  input: BovValuationInput,
  result: BovValuationResult,
  enrichment?: BovEnrichmentResponse | null,
  generatedDateIso = new Date().toISOString(),
  dossier?: ConsultantDossierResult | null
): Uint8Array {
  const baseDate = new Date(generatedDateIso);
  const safeDate = Number.isNaN(baseDate.getTime()) ? new Date() : baseDate;
  const dateStr = safeDate.toISOString().slice(0, 10);
  const encoder = new TextEncoder();
  const totalPages = dossier ? 5 : 4;
  const pageStreams = [
    buildBovPage1(input, result, enrichment, dateStr, totalPages),
    buildBovPage2(input, result, dateStr, totalPages),
    buildBovPage3(input, result, safeDate, dateStr, totalPages),
  ];
  if (dossier) {
    pageStreams.push(buildBovPage4ConsultantMemo(result, dossier, dateStr, 4, totalPages));
    pageStreams.push(buildBovAuditAndWalkAwayPage(result, dateStr, 5, totalPages));
  } else {
    pageStreams.push(buildBovAuditAndWalkAwayPage(result, dateStr, 4, totalPages));
  }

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

export function downloadBovDossierPdf(
  input: BovValuationInput,
  result: BovValuationResult,
  enrichment?: BovEnrichmentResponse | null,
  dossier?: ConsultantDossierResult | null
): string {
  if (!result.valuationReady) {
    throw new Error(
      `Enter this store's required numbers before downloading the BOV PDF (${result.readiness.missingFields.join(', ')}).`
    );
  }
  const dateStr = new Date().toISOString().slice(0, 10);
  const slug =
    sanitizeAscii(result.locationLabel)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'laundromat';
  const packetTypeSlug =
    result.underwritingMode === 'buyer_underwriting'
      ? 'Buyer-Underwriting-Packet'
      : 'Seller-Valuation-Packet';
  const filename = `GrandStageExits-WashBizHub-${packetTypeSlug}-${slug}-${dateStr}.pdf`;
  const bytes = generateBovDossierPdfBytes(input, result, enrichment, undefined, dossier);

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
