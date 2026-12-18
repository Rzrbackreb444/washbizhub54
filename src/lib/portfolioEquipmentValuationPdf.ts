/**
 * WashBizHub Portfolio Equipment Depreciation & Valuation PDF Report Generator
 *
 * Pure TypeScript PDF 1.4 binary vector generator (zero external runtime dependencies):
 *  - Page 1: Portfolio Equipment Executive Summary, 4-KPI Valuation Strip,
 *            Location-by-Location Fleet Rollup Table, and Vector 5-Year Depreciation Cliff Chart.
 *  - Page 2+: Auto-paginated Itemized Schedule A Tracked Machine Depreciation Ledger
 *             with OEM piecewise residual curves, 5-year retool CapEx exposure, and
 *             explicit estimated-pricing & SBA No-Double-Counting underwriting disclosures.
 */

import {
  EQUIPMENT_BRAND_PROFILES,
  evaluateMixedFleetManifest,
  type EquipmentBrandId,
  type EquipmentConditionId,
  type FleetBankEntry,
  type FleetMachineCategory,
  type MixedFleetManifestResult,
} from '../engines/equipmentValuation';
import { inferEquipmentBrandIdFromLabel } from '../utils/machineQrHelper';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';

export interface PortfolioEquipmentValuationPdfInput {
  locations: readonly LocationRecord[];
  equipment: readonly EquipmentRecord[];
  portfolioTitle?: string;
  preparedFor?: string;
  /** Default installed age in years for tracked units when not individually stamped (default 6 yrs) */
  assumedFleetAgeYears?: number;
  /** Leasehold mechanical/plumbing/electrical buildout floor per active store (default $115,000) */
  infrastructurePerLocationUsd?: number;
  generatedDateIso?: string;
}

export interface LocationEquipmentRollup {
  locationId: string;
  locationName: string;
  machineCount: number;
  operationalCount: number;
  serviceDueCount: number;
  outOfServiceCount: number;
  replacementCost: number;
  depreciatedFmv: number;
  residualPct: number;
  fiveYearRetoolLiability: number;
  annualMaintenance: number;
}

export interface TrackedEquipmentValuationRow {
  record: EquipmentRecord;
  locationName: string;
  brandId: EquipmentBrandId;
  brandLabel: string;
  machineType: FleetMachineCategory;
  condition: EquipmentConditionId;
  ageYears: number;
  unitReplacementCost: number;
  depreciatedFmv: number;
  residualPct: number;
  remainingUsefulLifeYears: number;
  fiveYearRetoolLiability: number;
}

export interface PortfolioEquipmentValuationSummary {
  manifest: MixedFleetManifestResult;
  rows: TrackedEquipmentValuationRow[];
  locationRollups: LocationEquipmentRollup[];
  operationalCount: number;
  serviceDueCount: number;
  outOfServiceCount: number;
  assumedFleetAgeYears: number;
}

type Rgb = readonly [number, number, number];

const NAVY: Rgb = [0.039, 0.086, 0.157]; // #0A1628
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

function parseCapacityLbs(capacity: string, label: string): number | null {
  const combined = `${capacity || ''} ${label || ''}`;
  const match = combined.match(/(\d{2,3})\s*(?:lb|lbs|#)/i);
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val >= 10 && val <= 200) return val;
  }
  return null;
}

/**
 * Estimates 2025/2026 commercial new replacement cost for a tracked unit
 * based on equipment category and pound capacity tier.
 */
export function estimateTrackedUnitReplacementCost(item: EquipmentRecord): number {
  const lbs = parseCapacityLbs(item.capacity, item.label);
  const combined = `${item.label} ${item.capacity}`.toLowerCase();

  if (item.category === 'Washer') {
    if (/top\s*load/i.test(combined)) return 2_100;
    if (lbs !== null) {
      if (lbs >= 80) return 26_500;
      if (lbs >= 60) return 20_500;
      if (lbs >= 40) return 14_200;
      if (lbs >= 30) return 10_200;
      return 6_800;
    }
    return 11_500;
  }

  if (item.category === 'Dryer') {
    const isStack = /stack|double|2x|pocket/i.test(combined);
    if (lbs !== null) {
      if (lbs >= 75) return 12_800;
      if (lbs >= 45) return isStack ? 13_400 : 9_200;
      if (lbs >= 30) return isStack ? 9_600 : 6_900;
      return isStack ? 8_400 : 5_800;
    }
    return isStack ? 9_600 : 7_200;
  }

  if (item.category === 'Payment Terminal') {
    if (/kiosk|changer|center/i.test(combined)) return 6_500;
    return 850;
  }

  if (item.category === 'Water Heater') {
    if (/boiler|tankless|system|bank/i.test(combined)) return 14_500;
    return 8_500;
  }

  return 3_500;
}

function mapEquipmentCategoryToFleetType(item: EquipmentRecord): FleetMachineCategory {
  if (item.category === 'Washer') return 'washer';
  if (item.category === 'Dryer') {
    return /stack|double|2x|pocket/i.test(`${item.label} ${item.capacity}`)
      ? 'stack'
      : 'dryer';
  }
  return 'ancillary';
}

function mapStatusToCondition(status: EquipmentRecord['status']): EquipmentConditionId {
  if (status === 'operational') return 'good';
  if (status === 'service_due') return 'fair';
  return 'poor';
}

export function buildPortfolioEquipmentValuationSummary(
  input: PortfolioEquipmentValuationPdfInput
): PortfolioEquipmentValuationSummary {
  const assumedFleetAgeYears = Math.max(
    0,
    Math.min(25, Number.isFinite(input.assumedFleetAgeYears ?? 6) ? (input.assumedFleetAgeYears ?? 6) : 6)
  );
  const infraPerLocation = Math.max(
    0,
    Math.round(
      Number.isFinite(input.infrastructurePerLocationUsd ?? 115_000)
        ? (input.infrastructurePerLocationUsd ?? 115_000)
        : 115_000
    )
  );

  const locationMap = new Map<string, LocationRecord>(
    input.locations.map((loc) => [loc.id, loc])
  );

  let operationalCount = 0;
  let serviceDueCount = 0;
  let outOfServiceCount = 0;

  const banks: FleetBankEntry[] = input.equipment.map((item) => {
    if (item.status === 'operational') operationalCount += 1;
    else if (item.status === 'service_due') serviceDueCount += 1;
    else outOfServiceCount += 1;

    const brand = inferEquipmentBrandIdFromLabel(item.label);
    const machineType = mapEquipmentCategoryToFleetType(item);
    const unitCost = estimateTrackedUnitReplacementCost(item);
    const condition = mapStatusToCondition(item.status);

    return {
      id: item.id,
      label: item.label,
      brand,
      machineType,
      capacityLabel: item.capacity,
      quantity: 1,
      unitReplacementCost: unitCost,
      ageYears: assumedFleetAgeYears,
      condition,
      serialVerified: false,
      isHighSpeed200G:
        machineType === 'washer' && unitCost >= 8_000 && !/top\s*load/i.test(item.label),
    };
  });

  const activeLocationCount = Math.max(
    input.locations.length,
    input.equipment.length > 0 ? 1 : 0
  );
  const totalInfrastructureBuildout = activeLocationCount * infraPerLocation;

  const manifest = evaluateMixedFleetManifest({
    banks,
    infrastructureBuildoutValue: totalInfrastructureBuildout,
  });

  const evalById = new Map(manifest.banks.map((b) => [b.entry.id, b]));

  const rows: TrackedEquipmentValuationRow[] = input.equipment.map((record) => {
    const evalRow = evalById.get(record.id);
    const brandId = evalRow?.brandProfile.id ?? inferEquipmentBrandIdFromLabel(record.label);
    const brandProfile = EQUIPMENT_BRAND_PROFILES[brandId] ?? EQUIPMENT_BRAND_PROFILES.other;
    return {
      record,
      locationName: locationMap.get(record.locationId)?.name ?? 'Unassigned',
      brandId,
      brandLabel: brandProfile.label,
      machineType: evalRow?.entry.machineType ?? mapEquipmentCategoryToFleetType(record),
      condition: evalRow?.entry.condition ?? mapStatusToCondition(record.status),
      ageYears: evalRow?.entry.ageYears ?? assumedFleetAgeYears,
      unitReplacementCost: evalRow?.replacementCost ?? estimateTrackedUnitReplacementCost(record),
      depreciatedFmv: evalRow?.depreciatedFmv ?? 0,
      residualPct: evalRow?.residualPct ?? 0,
      remainingUsefulLifeYears: evalRow?.remainingUsefulLifeYears ?? 0,
      fiveYearRetoolLiability: evalRow?.fiveYearRetoolCapexLiability ?? 0,
    };
  });

  // Build per-location rollups
  const rollupMap = new Map<string, LocationEquipmentRollup>();
  for (const loc of input.locations) {
    rollupMap.set(loc.id, {
      locationId: loc.id,
      locationName: loc.name,
      machineCount: 0,
      operationalCount: 0,
      serviceDueCount: 0,
      outOfServiceCount: 0,
      replacementCost: 0,
      depreciatedFmv: 0,
      residualPct: 0,
      fiveYearRetoolLiability: 0,
      annualMaintenance: 0,
    });
  }

  for (const row of rows) {
    const locKey = locationMap.has(row.record.locationId)
      ? row.record.locationId
      : '__unassigned__';
    if (!rollupMap.has(locKey)) {
      rollupMap.set(locKey, {
        locationId: locKey,
        locationName: 'Unassigned Equipment',
        machineCount: 0,
        operationalCount: 0,
        serviceDueCount: 0,
        outOfServiceCount: 0,
        replacementCost: 0,
        depreciatedFmv: 0,
        residualPct: 0,
        fiveYearRetoolLiability: 0,
        annualMaintenance: 0,
      });
    }
    const bucket = rollupMap.get(locKey)!;
    const evalRow = evalById.get(row.record.id);
    bucket.machineCount += 1;
    if (row.record.status === 'operational') bucket.operationalCount += 1;
    else if (row.record.status === 'service_due') bucket.serviceDueCount += 1;
    else bucket.outOfServiceCount += 1;
    bucket.replacementCost += row.unitReplacementCost;
    bucket.depreciatedFmv += row.depreciatedFmv;
    bucket.fiveYearRetoolLiability += row.fiveYearRetoolLiability;
    bucket.annualMaintenance += evalRow?.estimatedAnnualMaintenanceDollars ?? 0;
  }

  const locationRollups = Array.from(rollupMap.values()).map((r) => ({
    ...r,
    residualPct:
      r.replacementCost > 0 ? Math.round((r.depreciatedFmv / r.replacementCost) * 100) : 0,
  }));

  return {
    manifest,
    rows,
    locationRollups,
    operationalCount,
    serviceDueCount,
    outOfServiceCount,
    assumedFleetAgeYears,
  };
}

// ============================================================================
// Pure TypeScript PDF 1.4 Binary Vector Builder
// ============================================================================

function sanitizeAscii(text: string): string {
  return String(text || '')
    .replace(/™/g, '(TM)')
    .replace(/—|–/g, '-')
    .replace(/·/g, ' | ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/×/g, 'x')
    .replace(/−/g, '-')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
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

class VectorPdfPage {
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
  p: VectorPdfPage,
  pageNum: number,
  totalPages: number,
  dateStr: string,
  subtitle: string
) {
  p.rect(0, 728, 612, 64, NAVY);
  p.rect(0, 724, 612, 4, GOLD);

  p.text(36, 764, 'WASHBIZHUB | EQUIPMENT DEPRECIATION & VALUATION REPORT', {
    font: 'F2',
    size: 10.5,
    rgb: GOLD,
  });
  p.text(36, 746, subtitle.slice(0, 74), {
    font: 'F2',
    size: 11,
    rgb: WHITE,
  });
  p.text(
    36,
    734,
    `Generated ${dateStr} | Piecewise Commercial OEM Depreciation & SBA Schedule A Audit`,
    {
      font: 'F1',
      size: 7.3,
      rgb: [0.76, 0.82, 0.9],
    }
  );

  p.text(468, 764, 'SCHEDULE A AUDIT', { font: 'F2', size: 8.2, rgb: WHITE });
  p.text(468, 751, `Page ${pageNum} of ${totalPages}`, {
    font: 'F1',
    size: 8,
    rgb: [0.85, 0.88, 0.92],
  });

  p.line(36, 42, 576, 42, BORDER_LIGHT, 0.6);
  p.text(
    36,
    29,
    'WashBizHub Equipment Valuation Report | Est. 2025/2026 Commercial Benchmarks (Not Binding Distributor Quotes) | washbizhub.com',
    { font: 'F1', size: 6.8, rgb: SLATE_MUTED }
  );
  p.text(534, 29, `Page ${pageNum}/${totalPages}`, {
    font: 'F2',
    size: 7.2,
    rgb: NAVY,
  });
}

function assemblePdfBytes(pageStreams: string[]): Uint8Array {
  const objects: string[] = [];
  const totalPages = pageStreams.length;

  // Object 1: Catalog
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Object 2: Pages
  const pageObjNums: number[] = [];
  for (let i = 0; i < totalPages; i += 1) {
    pageObjNums.push(6 + i * 2);
  }
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`
  );

  // Objects 3, 4, 5: Core Type1 Fonts
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n');

  // Page & Content Stream pairs
  for (let i = 0; i < totalPages; i += 1) {
    const pageNumObj = 6 + i * 2;
    const streamObj = pageNumObj + 1;
    const stream = pageStreams[i];
    const byteLength = new TextEncoder().encode(stream).length;

    objects.push(
      `${pageNumObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${streamObj} 0 R >>\nendobj\n`
    );
    objects.push(
      `${streamObj} 0 obj\n<< /Length ${byteLength} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  const encoder = new TextEncoder();
  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const chunks: Uint8Array[] = [encoder.encode(header)];
  let offset = chunks[0].length;
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(offset);
    const bytes = encoder.encode(obj);
    chunks.push(bytes);
    offset += bytes.length;
  }

  const xrefStart = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(encoder.encode(xref + trailer));

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

export function generatePortfolioEquipmentValuationPdfBytes(
  input: PortfolioEquipmentValuationPdfInput
): Uint8Array {
  const summary = buildPortfolioEquipmentValuationSummary(input);
  const { manifest, rows, locationRollups } = summary;
  const dateStr = (input.generatedDateIso || new Date().toISOString()).slice(0, 10);
  const title = input.portfolioTitle?.trim() || 'Portfolio Floor Fleet Valuation';
  const rowsPerSchedulePage = 21;
  const schedulePageCount = Math.max(1, Math.ceil(rows.length / rowsPerSchedulePage));
  const totalPages = 1 + schedulePageCount;

  const pageStreams: string[] = [];

  // =========================================================================
  // PAGE 1: Executive Equipment Valuation, Store Rollups & 5-Yr Cliff Chart
  // =========================================================================
  const p1 = new VectorPdfPage();
  drawHeaderFooter(
    p1,
    1,
    totalPages,
    dateStr,
    `${title} (${rows.length} Tracked Unit${rows.length === 1 ? '' : 's'} Across ${input.locations.length} Store${input.locations.length === 1 ? '' : 's'})`
  );

  // Scope bar
  p1.rect(36, 690, 540, 22, BG_SOFT, BORDER_LIGHT, 0.6);
  const preparedTag = input.preparedFor ? `Prepared for: ${input.preparedFor} | ` : '';
  p1.text(
    44,
    698,
    `${preparedTag}Baseline Age: ${summary.assumedFleetAgeYears.toFixed(1)} yrs | Operational: ${summary.operationalCount} | Service Due: ${summary.serviceDueCount} | Offline: ${summary.outOfServiceCount}`.slice(
      0,
      108
    ),
    { font: 'F2', size: 7.4, rgb: NAVY }
  );

  // 4-KPI Summary Strip
  const kpiCards = [
    {
      label: 'EST. REPLACEMENT COST',
      value: fmtUsd(manifest.totalReplacementCost),
      sub: `${rows.length} tracked units`,
      accent: NAVY,
    },
    {
      label: 'DEPRECIATED FLEET FMV',
      value: fmtUsd(manifest.depreciatedEquipmentFmv),
      sub: `${manifest.blendedResidualPct}% blended residual`,
      accent: TEAL,
    },
    {
      label: 'TOTAL ASSET FLOOR',
      value: fmtUsd(manifest.assetFloorValue),
      sub: `FMV + ${fmtUsd(manifest.infrastructureBuildoutValue)} buildout`,
      accent: EMERALD,
    },
    {
      label: '5-YR RETOOL CAPEX',
      value: fmtUsd(manifest.fiveYearRetoolCapexLiability),
      sub: `Est. Maint: ${fmtUsd(manifest.estimatedAnnualMaintenanceDollars)}/yr`,
      accent: manifest.fiveYearRetoolCapexLiability > 0 ? AMBER : EMERALD,
    },
  ];

  const cardW = 128;
  const cardGap = 9.3;
  kpiCards.forEach((card, idx) => {
    const cx = 36 + idx * (cardW + cardGap);
    p1.rect(cx, 622, cardW, 58, WHITE, BORDER_LIGHT, 0.75);
    p1.rect(cx, 676, cardW, 4, card.accent);
    p1.text(cx + 8, 664, card.label, { font: 'F2', size: 6.6, rgb: SLATE_MUTED });
    p1.text(cx + 8, 644, card.value, { font: 'F2', size: 13.5, rgb: NAVY });
    p1.text(cx + 8, 631, card.sub.slice(0, 26), { font: 'F1', size: 6.9, rgb: SLATE_MUTED });
  });

  // Location-by-Location Fleet Valuation Table
  p1.text(36, 598, '1. LOCATION-BY-LOCATION EQUIPMENT VALUATION ROLLUP', {
    font: 'F2',
    size: 9.2,
    rgb: NAVY,
  });

  const locTableTop = 574;
  p1.rect(36, locTableTop, 540, 18, NAVY);
  p1.text(42, locTableTop + 6, 'Store Location', { font: 'F2', size: 7.4, rgb: WHITE });
  p1.text(204, locTableTop + 6, 'Units', { font: 'F2', size: 7.4, rgb: WHITE });
  p1.text(244, locTableTop + 6, 'Uptime', { font: 'F2', size: 7.4, rgb: WHITE });
  p1.text(306, locTableTop + 6, 'Est. Repl.', { font: 'F2', size: 7.4, rgb: WHITE });
  p1.text(380, locTableTop + 6, 'Deprec. FMV', { font: 'F2', size: 7.4, rgb: WHITE });
  p1.text(456, locTableTop + 6, 'Res. %', { font: 'F2', size: 7.4, rgb: WHITE });
  p1.text(504, locTableTop + 6, '5-Yr Retool', { font: 'F2', size: 7.4, rgb: WHITE });

  const visibleRollups = locationRollups.slice(0, 8);
  let yCursor = locTableTop - 18;
  if (visibleRollups.length === 0) {
    p1.rect(36, yCursor, 540, 20, BG_SOFT, BORDER_LIGHT, 0.5);
    p1.text(44, yCursor + 7, 'No locations or floor equipment logged yet.', {
      font: 'F1',
      size: 7.8,
      rgb: SLATE_MUTED,
    });
    yCursor -= 22;
  } else {
    visibleRollups.forEach((loc, idx) => {
      const bg = idx % 2 === 0 ? WHITE : BG_SOFT;
      p1.rect(36, yCursor, 540, 18, bg, BORDER_LIGHT, 0.4);
      const uptimePct =
        loc.machineCount > 0 ? Math.round((loc.operationalCount / loc.machineCount) * 100) : 100;
      p1.text(42, yCursor + 6, loc.locationName.slice(0, 29), {
        font: 'F2',
        size: 7.6,
        rgb: NAVY,
      });
      p1.text(204, yCursor + 6, String(loc.machineCount), { font: 'F3', size: 7.6, rgb: SLATE_DARK });
      p1.text(244, yCursor + 6, `${uptimePct}% ok`, {
        font: 'F3',
        size: 7.5,
        rgb: uptimePct >= 90 ? EMERALD : uptimePct >= 75 ? AMBER : ROSE,
      });
      p1.text(306, yCursor + 6, fmtUsd(loc.replacementCost), {
        font: 'F3',
        size: 7.5,
        rgb: SLATE_DARK,
      });
      p1.text(380, yCursor + 6, fmtUsd(loc.depreciatedFmv), { font: 'F2', size: 7.6, rgb: NAVY });
      p1.text(456, yCursor + 6, `${loc.residualPct}%`, { font: 'F3', size: 7.5, rgb: TEAL });
      p1.text(504, yCursor + 6, fmtUsd(loc.fiveYearRetoolLiability), {
        font: 'F3',
        size: 7.5,
        rgb: loc.fiveYearRetoolLiability > 0 ? AMBER : SLATE_MUTED,
      });
      yCursor -= 18;
    });
  }

  // Vector 5-Year Fleet Depreciation Cliff Forecast Chart
  const chartTitleY = Math.min(yCursor - 18, 392);
  p1.text(36, chartTitleY, '2. FIVE-YEAR FLEET DEPRECIATION CLIFF & RETOOL RESERVE FORECAST', {
    font: 'F2',
    size: 9.2,
    rgb: NAVY,
  });

  const chartBoxY = chartTitleY - 154;
  p1.rect(36, chartBoxY, 540, 142, BG_SOFT, BORDER_LIGHT, 0.7);
  p1.text(
    46,
    chartBoxY + 126,
    'Projected depreciated FMV decay across Years 0-5 (assuming zero interim retool) and accruing 5-yr retool reserve:',
    { font: 'F1', size: 7.3, rgb: SLATE_MUTED }
  );

  const barMaxWidth = 250;
  manifest.fiveYearForecast.forEach((pt, idx) => {
    const rowY = chartBoxY + 104 - idx * 18;
    p1.text(46, rowY + 3, pt.label, { font: 'F2', size: 7.6, rgb: NAVY });
    // Track bar background
    p1.rect(96, rowY + 1, barMaxWidth, 10, WHITE, BORDER_LIGHT, 0.5);
    const barW = Math.max(4, (Math.min(100, pt.residualPctOfReplacement) / 100) * barMaxWidth);
    const barColor: Rgb =
      pt.residualPctOfReplacement <= 25
        ? ROSE
        : pt.residualPctOfReplacement <= 45
          ? AMBER
          : GOLD;
    p1.rect(96, rowY + 1, barW, 10, barColor);
    p1.text(356, rowY + 3, `${fmtUsd(pt.depreciatedFmvUsd)} (${pt.residualPctOfReplacement}%)`, {
      font: 'F3',
      size: 7.5,
      rgb: NAVY,
    });
    p1.text(468, rowY + 3, `Retool: ${fmtUsd(pt.cumulativeRetoolCapexUsd)}`, {
      font: 'F3',
      size: 7.3,
      rgb: pt.cumulativeRetoolCapexUsd > 0 ? AMBER : SLATE_MUTED,
    });
  });

  // Underwriting Guardrails & Estimated Pricing Notice Box
  const noteY = 66;
  p1.rect(36, noteY, 540, 74, WHITE, GOLD, 0.9);
  p1.text(46, noteY + 58, 'SBA UNDERWRITING & ESTIMATED PRICING DISCLOSURE', {
    font: 'F2',
    size: 7.8,
    rgb: NAVY,
  });
  p1.text(
    46,
    noteY + 45,
    '1. No Double-Counting Rule: On profitable laundromats, Depreciated FMV sits inside (Recast SDE x Multiple). On turnaround',
    { font: 'F1', size: 7.2, rgb: SLATE_DARK }
  );
  p1.text(
    46,
    noteY + 34,
    '   stores where Cash-Flow Value falls below Total Asset Floor, (Depreciated FMV + Leasehold Buildout) sets the asset floor.',
    { font: 'F1', size: 7.2, rgb: SLATE_DARK }
  );
  p1.text(
    46,
    noteY + 21,
    '2. Estimated Pricing Only: Unit replacement costs are estimated 2025/2026 commercial benchmarks, not binding quotes.',
    { font: 'F1', size: 7.2, rgb: SLATE_DARK }
  );
  p1.text(
    46,
    noteY + 10,
    '   Request formal Dexter/Continental Girbau quotes via AAdvantage Laundry Systems; email nick@washbizhub.com for other OEMs.',
    { font: 'F1', size: 7.2, rgb: SLATE_MUTED }
  );

  pageStreams.push(p1.toStream());

  // =========================================================================
  // PAGE 2+: Itemized Schedule A Tracked Machine Depreciation Ledger
  // =========================================================================
  for (let pageIdx = 0; pageIdx < schedulePageCount; pageIdx += 1) {
    const p = new VectorPdfPage();
    const pageNum = 2 + pageIdx;
    const slice = rows.slice(
      pageIdx * rowsPerSchedulePage,
      (pageIdx + 1) * rowsPerSchedulePage
    );

    drawHeaderFooter(
      p,
      pageNum,
      totalPages,
      dateStr,
      `Schedule A Itemized Machine Depreciation Ledger (${pageIdx * rowsPerSchedulePage + 1}-${Math.min(rows.length, (pageIdx + 1) * rowsPerSchedulePage)} of ${rows.length})`
    );

    p.text(36, 700, 'SCHEDULE A — TRACKED FLOOR EQUIPMENT PIECEWISE DEPRECIATION LEDGER', {
      font: 'F2',
      size: 9.2,
      rgb: NAVY,
    });

    const headerY = 676;
    p.rect(36, headerY, 540, 18, NAVY);
    p.text(40, headerY + 6, 'Unit / Model', { font: 'F2', size: 7.1, rgb: WHITE });
    p.text(162, headerY + 6, 'Location', { font: 'F2', size: 7.1, rgb: WHITE });
    p.text(246, headerY + 6, 'OEM Curve', { font: 'F2', size: 7.1, rgb: WHITE });
    p.text(318, headerY + 6, 'Status', { font: 'F2', size: 7.1, rgb: WHITE });
    p.text(370, headerY + 6, 'Est. New', { font: 'F2', size: 7.1, rgb: WHITE });
    p.text(426, headerY + 6, 'Deprec. FMV', { font: 'F2', size: 7.1, rgb: WHITE });
    p.text(490, headerY + 6, 'Res%', { font: 'F2', size: 7.1, rgb: WHITE });
    p.text(524, headerY + 6, 'Vend', { font: 'F2', size: 7.1, rgb: WHITE });

    let ry = headerY - 24;
    if (slice.length === 0) {
      p.rect(36, ry, 540, 24, BG_SOFT, BORDER_LIGHT, 0.5);
      p.text(44, ry + 8, 'No tracked equipment units have been logged in this portfolio yet.', {
        font: 'F1',
        size: 8,
        rgb: SLATE_MUTED,
      });
    } else {
      slice.forEach((row, idx) => {
        const bg = idx % 2 === 0 ? WHITE : BG_SOFT;
        p.rect(36, ry, 540, 24, bg, BORDER_LIGHT, 0.4);
        p.text(40, ry + 13, row.record.label.slice(0, 24), { font: 'F2', size: 7.3, rgb: NAVY });
        p.text(40, ry + 4, `${row.record.category} | ${row.record.capacity}`.slice(0, 26), {
          font: 'F1',
          size: 6.4,
          rgb: SLATE_MUTED,
        });
        p.text(162, ry + 9, row.locationName.slice(0, 16), {
          font: 'F1',
          size: 7.1,
          rgb: SLATE_DARK,
        });
        p.text(246, ry + 9, row.brandLabel.slice(0, 13), {
          font: 'F1',
          size: 7.1,
          rgb: SLATE_DARK,
        });
        const statusColor: Rgb =
          row.record.status === 'operational'
            ? EMERALD
            : row.record.status === 'service_due'
              ? AMBER
              : ROSE;
        const statusLabel =
          row.record.status === 'operational'
            ? 'Oper.'
            : row.record.status === 'service_due'
              ? 'Service'
              : 'Offline';
        p.text(318, ry + 9, statusLabel, { font: 'F2', size: 7.1, rgb: statusColor });
        p.text(370, ry + 9, fmtUsd(row.unitReplacementCost), {
          font: 'F3',
          size: 7.1,
          rgb: SLATE_DARK,
        });
        p.text(426, ry + 9, fmtUsd(row.depreciatedFmv), { font: 'F2', size: 7.3, rgb: NAVY });
        p.text(490, ry + 9, `${row.residualPct}%`, { font: 'F3', size: 7.1, rgb: TEAL });
        p.text(524, ry + 9, `$${Number(row.record.vendPrice || 0).toFixed(2)}`, {
          font: 'F3',
          size: 7.1,
          rgb: SLATE_DARK,
        });
        ry -= 24;
      });
    }

    // Grand totals strip on final schedule page
    if (pageIdx === schedulePageCount - 1) {
      const totY = Math.max(66, ry - 4);
      p.rect(36, totY, 540, 22, NAVY);
      p.text(42, totY + 7, `PORTFOLIO FLEET TOTAL (${rows.length} TRACKED UNITS)`, {
        font: 'F2',
        size: 7.6,
        rgb: GOLD,
      });
      p.text(364, totY + 7, fmtUsd(manifest.totalReplacementCost), {
        font: 'F3',
        size: 7.6,
        rgb: WHITE,
      });
      p.text(424, totY + 7, fmtUsd(manifest.depreciatedEquipmentFmv), {
        font: 'F2',
        size: 7.8,
        rgb: GOLD,
      });
      p.text(490, totY + 7, `${manifest.blendedResidualPct}%`, {
        font: 'F3',
        size: 7.6,
        rgb: WHITE,
      });
    }

    pageStreams.push(p.toStream());
  }

  return assemblePdfBytes(pageStreams);
}

export function downloadPortfolioEquipmentValuationPdf(
  input: PortfolioEquipmentValuationPdfInput
): string {
  const bytes = generatePortfolioEquipmentValuationPdfBytes(input);
  const safeSlug = (input.portfolioTitle || 'washbizhub-equipment-valuation')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const datePart = (input.generatedDateIso || new Date().toISOString()).slice(0, 10);
  const filename = `${safeSlug || 'washbizhub-equipment-valuation'}-${datePart}.pdf`;

  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}
