/**
 * WashBizHub Single-Location Equipment Report & Maintenance Schedule PDF Generator
 *
 * Pure TypeScript PDF 1.4 binary vector generator (zero external runtime dependencies):
 *  - Page 1: Location Executive Banner, 4-KPI Fleet & PM Readiness Strip,
 *            Itemized Location Equipment Inventory Table (auto-paginated if large),
 *            and Priority Maintenance Alerts & Flagged Work Orders.
 *  - Following Page(s): Complete Location Preventive Maintenance Schedule (Daily, Weekly,
 *            Monthly, Quarterly, and OEM Hour-Meter PM Cadence) + Technician Sign-Off Block.
 */

import {
  buildMaintenanceHealthReport,
  resolveEquipmentServiceIntervalHours,
  type MaintenanceHealthReport,
} from '../engines/portfolio-analytics';
import {
  buildPortfolioEquipmentValuationSummary,
  type TrackedEquipmentValuationRow,
} from './portfolioEquipmentValuationPdf';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';

export interface LocationEquipmentMaintenancePdfInput {
  location: LocationRecord;
  equipment: readonly EquipmentRecord[];
  preparedFor?: string;
  generatedDateIso?: string;
}

export interface LocationPreventiveScheduleTask {
  cadence: 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly' | 'OEM Hour-Meter';
  categoryScope: string;
  task: string;
}

export interface LocationEquipmentMaintenanceSummary {
  location: LocationRecord;
  locationEquipment: EquipmentRecord[];
  valuationRows: TrackedEquipmentValuationRow[];
  totalReplacementCost: number;
  depreciatedFmv: number;
  maintenanceReport: MaintenanceHealthReport;
  preventiveTasks: LocationPreventiveScheduleTask[];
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
const BG_AMBER_SOFT: Rgb = [0.996, 0.976, 0.925];
const BG_ROSE_SOFT: Rgb = [0.996, 0.949, 0.953];
const WHITE: Rgb = [1, 1, 1];

const LOCATION_STATUS_DISPLAY: Record<LocationRecord['status'], string> = {
  active: 'Active Operations',
  setup: 'In Setup / Buildout',
  maintenance: 'Maintenance Hold',
};

function sanitizePdfText(raw: string): string {
  return String(raw ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022|\u00B7/g, '|')
    .replace(/\u2026/g, '...')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u00B0/g, ' deg ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\s+/g, ' ')
    .trim();
}

function fmtUsd(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(safe));
}

function fmtCurrencyExact(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `$${safe.toFixed(2)}`;
}

function fmtRgb(rgb: Rgb): string {
  return `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)}`;
}

class VectorPdfPage {
  private ops: string[] = [];

  rect(
    x: number,
    y: number,
    w: number,
    h: number,
    fillRgb?: Rgb,
    strokeRgb?: Rgb,
    lineWidth = 0.75
  ): void {
    this.ops.push('q');
    if (fillRgb) this.ops.push(`${fmtRgb(fillRgb)} rg`);
    if (strokeRgb) {
      this.ops.push(`${fmtRgb(strokeRgb)} RG`);
      this.ops.push(`${lineWidth.toFixed(2)} w`);
    }
    this.ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
    if (fillRgb && strokeRgb) this.ops.push('B');
    else if (fillRgb) this.ops.push('f');
    else if (strokeRgb) this.ops.push('S');
    this.ops.push('Q');
  }

  line(x1: number, y1: number, x2: number, y2: number, strokeRgb: Rgb, lineWidth = 0.75): void {
    this.ops.push(
      `q ${fmtRgb(strokeRgb)} RG ${lineWidth.toFixed(2)} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`
    );
  }

  text(
    x: number,
    y: number,
    value: string,
    opts?: { font?: 'F1' | 'F2' | 'F3'; size?: number; rgb?: Rgb }
  ): void {
    const font = opts?.font ?? 'F1';
    const size = opts?.size ?? 9;
    const rgb = opts?.rgb ?? SLATE_DARK;
    this.ops.push(
      `BT /${font} ${size.toFixed(2)} Tf ${fmtRgb(rgb)} rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${sanitizePdfText(value)}) Tj ET`
    );
  }

  toStream(): string {
    return this.ops.join('\n');
  }
}

function assemblePdfBytes(pageStreams: string[]): Uint8Array {
  const objects: string[] = [];
  const totalPages = pageStreams.length;
  const kidsRefs: string[] = [];

  for (let i = 0; i < totalPages; i += 1) {
    kidsRefs.push(`${6 + i * 2} 0 R`);
  }

  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold, 5: Courier
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [ ${kidsRefs.join(' ')} ] /Count ${totalPages} >>\nendobj\n`
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n'
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n'
  );
  objects.push(
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n'
  );

  for (let i = 0; i < totalPages; i += 1) {
    const pageObjId = 6 + i * 2;
    const contentObjId = 7 + i * 2;
    const stream = pageStreams[i];
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i += 1) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function buildPreventiveTasksForLocation(
  locationEquipment: readonly EquipmentRecord[]
): LocationPreventiveScheduleTask[] {
  const categories = new Set(locationEquipment.map((eq) => eq.category));
  const includeAll = categories.size === 0;

  const tasks: LocationPreventiveScheduleTask[] = [
    {
      cadence: 'Daily',
      categoryScope: 'All Dryers & Floor',
      task: 'Clear all dryer lint drawers, inspect door glass gaskets, and verify coin/card vend readiness.',
    },
    {
      cadence: 'Weekly',
      categoryScope: 'Washers & Drains',
      task: 'Flush washer soap dispensers, inspect drain troughs/hair traps, and verify cold/hot fill valve speed.',
    },
  ];

  if (includeAll || categories.has('Dryer')) {
    tasks.push({
      cadence: 'Monthly',
      categoryScope: 'Commercial Dryers',
      task: 'Vacuum rear blower housings, test airflow sail switches, and inspect drum drive belts & idlers.',
    });
  }

  if (includeAll || categories.has('Washer')) {
    tasks.push({
      cadence: 'Monthly',
      categoryScope: 'Front-Load Washers',
      task: 'Inspect door interlock pins, test 200G extract vibration balance, and flush drain valve diaphragms.',
    });
  }

  if (includeAll || categories.has('Water Heater')) {
    tasks.push({
      cadence: 'Monthly',
      categoryScope: 'Water Heaters / Boilers',
      task: 'Verify 140 deg F delivery loop temperature, flush tank sediment, and inspect recirculating pump pressure.',
    });
  }

  if (includeAll || categories.has('Payment Terminal')) {
    tasks.push({
      cadence: 'Monthly',
      categoryScope: 'Payment Terminals / Changers',
      task: 'Clean bill validator optics, verify cellular/Wi-Fi settlement telemetry, and test hopper payouts.',
    });
  }

  tasks.push(
    {
      cadence: 'Quarterly',
      categoryScope: 'Exhaust & Fire Safety',
      task: 'Deep-clean main dryer exhaust ducts to roof cap, verify make-up air dampers, and test gas shutoff valves.',
    },
    {
      cadence: 'OEM Hour-Meter',
      categoryScope: '1,000h Dryers / 1,500h Washers',
      task: 'Perform OEM PM kit overhaul: bearings, shaft seals, belts, drain valves, and reset hour meter upon sign-off.',
    }
  );

  return tasks;
}

export function buildLocationEquipmentMaintenanceSummary(
  input: LocationEquipmentMaintenancePdfInput
): LocationEquipmentMaintenanceSummary {
  const locationEquipment = input.equipment
    .filter((eq) => eq.locationId === input.location.id)
    .sort((a, b) => a.category.localeCompare(b.category) || a.label.localeCompare(b.label));

  const valuationSummary = buildPortfolioEquipmentValuationSummary({
    locations: [input.location],
    equipment: locationEquipment,
    portfolioTitle: `${input.location.name} Equipment Report`,
    preparedFor: input.preparedFor,
    generatedDateIso: input.generatedDateIso,
  });

  const maintenanceReport = buildMaintenanceHealthReport(
    [input.location],
    locationEquipment,
    input.location.id
  );

  const preventiveTasks = buildPreventiveTasksForLocation(locationEquipment);

  return {
    location: input.location,
    locationEquipment,
    valuationRows: valuationSummary.rows,
    totalReplacementCost: valuationSummary.manifest.totalReplacementCost,
    depreciatedFmv: valuationSummary.manifest.depreciatedEquipmentFmv,
    maintenanceReport,
    preventiveTasks,
  };
}

function drawHeaderFooter(
  page: VectorPdfPage,
  location: LocationRecord,
  pageNumber: number,
  totalPages: number,
  dateStr: string,
  subtitle: string
): void {
  page.rect(0, 728, 612, 64, NAVY);
  page.rect(0, 725, 612, 3, GOLD);
  page.text(36, 766, 'WASHBIZHUB', { font: 'F2', size: 13.5, rgb: WHITE });
  page.text(132, 766, '| LOCATION EQUIPMENT REPORT & MAINTENANCE SCHEDULE', {
    font: 'F2',
    size: 8.8,
    rgb: GOLD,
  });
  page.text(36, 748, `${location.name} — ${subtitle}`.slice(0, 88), {
    font: 'F1',
    size: 8.6,
    rgb: [0.84, 0.88, 0.94],
  });
  page.text(470, 766, `Issued ${dateStr}`, {
    font: 'F3',
    size: 8,
    rgb: [0.84, 0.88, 0.94],
  });
  page.text(470, 748, `Page ${pageNumber} of ${totalPages}`, {
    font: 'F3',
    size: 8,
    rgb: GOLD,
  });

  page.line(36, 44, 576, 44, BORDER_LIGHT, 0.75);
  page.text(
    36,
    30,
    'WashBizHub Operations & Fleet Ledger | Equipment Report + Preventive Maintenance Schedule',
    { font: 'F1', size: 7.2, rgb: SLATE_MUTED }
  );
  page.text(458, 30, 'washbizhub.com', { font: 'F2', size: 7.5, rgb: NAVY });
}

export function generateLocationEquipmentMaintenancePdfBytes(
  input: LocationEquipmentMaintenancePdfInput
): Uint8Array {
  const summary = buildLocationEquipmentMaintenanceSummary(input);
  const { location, valuationRows, maintenanceReport, preventiveTasks } = summary;
  const dateStr = (input.generatedDateIso || new Date().toISOString()).slice(0, 10);
  const preparedFor = input.preparedFor || 'Store Operator';

  const valuationById = new Map(valuationRows.map((r) => [r.record.id, r]));

  // Equipment ledger pagination: up to 12 units on Page 1, 22 units on overflow pages
  const page1EquipmentLimit = 12;
  const overflowPerPage = 22;
  const page1Equipment = summary.locationEquipment.slice(0, page1EquipmentLimit);
  const remainingEquipment = summary.locationEquipment.slice(page1EquipmentLimit);
  const overflowPagesCount =
    remainingEquipment.length > 0 ? Math.ceil(remainingEquipment.length / overflowPerPage) : 0;

  // Final page is always the dedicated Maintenance Schedule, Alerts & Technician Sign-Off sheet
  const totalPages = 1 + overflowPagesCount + 1;
  const pageStreams: string[] = [];

  // =========================================================================
  // PAGE 1: Location Profile + 4-KPI Strip + Equipment Inventory Ledger
  // =========================================================================
  const p1 = new VectorPdfPage();
  drawHeaderFooter(
    p1,
    location,
    1,
    totalPages,
    dateStr,
    'Fleet Inventory & Operational Readiness Summary'
  );

  // Location Profile Metadata Bar
  p1.rect(36, 650, 540, 62, BG_SOFT, BORDER_LIGHT, 0.75);
  p1.rect(36, 650, 4, 62, GOLD);
  p1.text(48, 695, location.name.slice(0, 56), { font: 'F2', size: 12.5, rgb: NAVY });
  p1.text(48, 680, location.address.slice(0, 74), { font: 'F1', size: 8.5, rgb: SLATE_DARK });
  const leaseLabel = location.leaseExpirationDate
    ? `Lease Exp: ${location.leaseExpirationDate}`
    : 'Lease Exp: Not set';
  p1.text(
    48,
    663,
    `Status: ${LOCATION_STATUS_DISPLAY[location.status]}  |  Monthly Rent: ${fmtUsd(location.monthlyRent)}  |  ${leaseLabel}`,
    { font: 'F1', size: 7.8, rgb: SLATE_MUTED }
  );
  p1.text(426, 695, `Prepared: ${preparedFor.slice(0, 24)}`, {
    font: 'F1',
    size: 7.4,
    rgb: SLATE_MUTED,
  });
  if (typeof location.cleanbiScore === 'number') {
    p1.text(426, 680, `CLEANBI Score: ${location.cleanbiScore}/100`, {
      font: 'F2',
      size: 7.8,
      rgb: TEAL,
    });
  }

  // 4-KPI Fleet & Maintenance Strip
  const kpiY = 576;
  const kpiW = 128;
  const kpiGap = 9.33;
  const kpis: { label: string; value: string; sub: string; accent: Rgb }[] = [
    {
      label: 'FLEET HEALTH',
      value: `${maintenanceReport.healthPercent}%`,
      sub: `${maintenanceReport.operationalCount} of ${maintenanceReport.totalMachines} operational`,
      accent:
        maintenanceReport.healthPercent >= 90
          ? EMERALD
          : maintenanceReport.healthPercent >= 70
            ? AMBER
            : ROSE,
    },
    {
      label: 'SERVICE / OFFLINE',
      value: `${maintenanceReport.serviceDueCount} / ${maintenanceReport.outOfServiceCount}`,
      sub: `${maintenanceReport.flaggedCount} machine${maintenanceReport.flaggedCount === 1 ? '' : 's'} needing tech`,
      accent: maintenanceReport.outOfServiceCount > 0 ? ROSE : maintenanceReport.serviceDueCount > 0 ? AMBER : EMERALD,
    },
    {
      label: 'PM HOUR ALERTS',
      value: `${maintenanceReport.overdueIntervalCount} overdue`,
      sub:
        maintenanceReport.approachingIntervalCount > 0
          ? `${maintenanceReport.approachingIntervalCount} approaching >=90%`
          : `${maintenanceReport.monitoredHoursCount} meter${maintenanceReport.monitoredHoursCount === 1 ? '' : 's'} logged`,
      accent:
        maintenanceReport.overdueIntervalCount > 0
          ? ROSE
          : maintenanceReport.approachingIntervalCount > 0
            ? AMBER
            : TEAL,
    },
    {
      label: 'EST. FLEET FMV',
      value: fmtUsd(summary.depreciatedFmv),
      sub: `Est. New: ${fmtUsd(summary.totalReplacementCost)}`,
      accent: NAVY,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = 36 + idx * (kpiW + kpiGap);
    p1.rect(x, kpiY, kpiW, 62, WHITE, BORDER_LIGHT, 0.75);
    p1.rect(x, kpiY + 58, kpiW, 4, kpi.accent);
    p1.text(x + 8, kpiY + 46, kpi.label, { font: 'F2', size: 6.8, rgb: SLATE_MUTED });
    p1.text(x + 8, kpiY + 25, kpi.value, { font: 'F2', size: 12.2, rgb: kpi.accent });
    p1.text(x + 8, kpiY + 10, kpi.sub.slice(0, 24), { font: 'F1', size: 6.7, rgb: SLATE_MUTED });
  });

  // Equipment Inventory Ledger Header
  p1.text(
    36,
    556,
    `LOCATION EQUIPMENT INVENTORY (${summary.locationEquipment.length} TRACKED UNIT${summary.locationEquipment.length === 1 ? '' : 'S'})`,
    { font: 'F2', size: 9.2, rgb: NAVY }
  );

  const drawEquipmentTableHeader = (page: VectorPdfPage, y: number) => {
    page.rect(36, y, 540, 18, NAVY);
    page.text(41, y + 6, 'Unit / Model', { font: 'F2', size: 7.2, rgb: WHITE });
    page.text(176, y + 6, 'Category & Cap.', { font: 'F2', size: 7.2, rgb: WHITE });
    page.text(286, y + 6, 'Hour Meter / PM', { font: 'F2', size: 7.2, rgb: WHITE });
    page.text(384, y + 6, 'Status', { font: 'F2', size: 7.2, rgb: WHITE });
    page.text(456, y + 6, 'Vend', { font: 'F2', size: 7.2, rgb: WHITE });
    page.text(508, y + 6, 'Est. FMV', { font: 'F2', size: 7.2, rgb: WHITE });
  };

  const drawEquipmentRow = (
    page: VectorPdfPage,
    item: EquipmentRecord,
    y: number,
    zebra: boolean
  ) => {
    const valRow = valuationById.get(item.id);
    const interval = resolveEquipmentServiceIntervalHours(item);
    const hasHours =
      typeof item.operatingHours === 'number' && Number.isFinite(item.operatingHours);
    const logged = hasHours ? Math.round(item.operatingHours as number) : null;
    const isOverdue = logged !== null && logged >= interval;
    const isApproaching = logged !== null && logged < interval && logged / interval >= 0.9;

    page.rect(36, y, 540, 22, zebra ? BG_SOFT : WHITE, BORDER_LIGHT, 0.4);
    page.text(41, y + 8, item.label.slice(0, 28), { font: 'F2', size: 7.4, rgb: NAVY });
    page.text(176, y + 8, `${item.category} | ${item.capacity}`.slice(0, 22), {
      font: 'F1',
      size: 7.1,
      rgb: SLATE_DARK,
    });

    const meterText =
      logged !== null
        ? `${logged.toLocaleString('en-US')} / ${interval.toLocaleString('en-US')}h`
        : `-- / ${interval.toLocaleString('en-US')}h`;
    const meterColor: Rgb = isOverdue ? ROSE : isApproaching ? AMBER : SLATE_DARK;
    page.text(286, y + 8, meterText, {
      font: 'F3',
      size: 7.0,
      rgb: meterColor,
    });

    const statusColor: Rgb =
      item.status === 'operational'
        ? EMERALD
        : item.status === 'service_due'
          ? AMBER
          : ROSE;
    const statusLabel =
      item.status === 'operational'
        ? 'Operational'
        : item.status === 'service_due'
          ? 'Service Due'
          : 'Out of Service';
    page.text(384, y + 8, statusLabel, { font: 'F2', size: 7.1, rgb: statusColor });
    page.text(456, y + 8, fmtCurrencyExact(item.vendPrice), {
      font: 'F3',
      size: 7.2,
      rgb: SLATE_DARK,
    });
    page.text(508, y + 8, fmtUsd(valRow?.depreciatedFmv ?? 0), {
      font: 'F2',
      size: 7.2,
      rgb: NAVY,
    });
  };

  drawEquipmentTableHeader(p1, 532);

  if (page1Equipment.length === 0) {
    p1.rect(36, 498, 540, 34, BG_SOFT, BORDER_LIGHT, 0.5);
    p1.text(
      46,
      516,
      'No machines have been logged for this store yet. Add units in Tracked Floor Equipment to populate',
      { font: 'F1', size: 7.8, rgb: SLATE_MUTED }
    );
    p1.text(
      46,
      505,
      'unit-level valuations and automated operating-hour alerts. See Page 2 for standard PM schedule.',
      { font: 'F1', size: 7.8, rgb: SLATE_MUTED }
    );
  } else {
    let rowY = 510;
    page1Equipment.forEach((item, idx) => {
      drawEquipmentRow(p1, item, rowY, idx % 2 === 1);
      rowY -= 22;
    });

    if (overflowPagesCount > 0) {
      p1.text(
        36,
        Math.max(210, rowY - 4),
        `Continued on Page 2 (${remainingEquipment.length} additional unit${remainingEquipment.length === 1 ? '' : 's'}).`,
        { font: 'F1', size: 7.4, rgb: TEAL }
      );
    }
  }

  // Bottom callout box on Page 1: Immediate Action Summary
  const summaryBoxY = 66;
  const hasUrgent =
    maintenanceReport.outOfServiceCount > 0 || maintenanceReport.overdueIntervalCount > 0;
  p1.rect(
    36,
    summaryBoxY,
    540,
    92,
    hasUrgent ? BG_ROSE_SOFT : BG_SOFT,
    hasUrgent ? ROSE : BORDER_LIGHT,
    0.8
  );
  p1.text(
    46,
    summaryBoxY + 76,
    hasUrgent
      ? 'PRIORITY MAINTENANCE DISPATCH SUMMARY (ACTION REQUIRED)'
      : 'PREVENTIVE MAINTENANCE READINESS SUMMARY',
    { font: 'F2', size: 8.2, rgb: hasUrgent ? ROSE : NAVY }
  );

  if (maintenanceReport.flaggedItems.length === 0 && maintenanceReport.intervalAlerts.length === 0) {
    p1.text(
      46,
      summaryBoxY + 58,
      'All tracked units at this location are currently operational and within preventive service intervals.',
      { font: 'F1', size: 7.8, rgb: EMERALD }
    );
    p1.text(
      46,
      summaryBoxY + 43,
      'Proceed with standard Daily / Weekly / Monthly / Quarterly preventive maintenance schedule on final page.',
      { font: 'F1', size: 7.5, rgb: SLATE_DARK }
    );
  } else {
    const topLines: string[] = [];
    for (const item of maintenanceReport.flaggedItems.slice(0, 3)) {
      const tag = item.status === 'out_of_service' ? 'OUT OF SERVICE' : 'SERVICE DUE';
      topLines.push(`[${tag}] ${item.label} (${item.category}) - ${item.recommendedAction}`);
    }
    for (const alert of maintenanceReport.intervalAlerts.slice(0, 3)) {
      if (topLines.length >= 4) break;
      const sev =
        alert.severity === 'critical'
          ? 'CRITICAL PM'
          : alert.severity === 'overdue'
            ? 'INTERVAL EXCEEDED'
            : 'APPROACHING PM';
      topLines.push(
        `[${sev}] ${alert.label} (${alert.operatingHours}/${alert.serviceIntervalHours}h) - ${alert.recommendedAction}`
      );
    }
    topLines.slice(0, 4).forEach((line, idx) => {
      p1.text(46, summaryBoxY + 60 - idx * 14, line.slice(0, 96), {
        font: 'F1',
        size: 7.3,
        rgb: SLATE_DARK,
      });
    });
  }
  p1.text(
    46,
    summaryBoxY + 10,
    `See Page ${totalPages} for full prioritized service work orders, recurring PM schedule & technician sign-off.`,
    { font: 'F2', size: 7.2, rgb: NAVY }
  );

  pageStreams.push(p1.toStream());

  // =========================================================================
  // OVERFLOW EQUIPMENT PAGES (if store has > 12 machines)
  // =========================================================================
  for (let i = 0; i < overflowPagesCount; i += 1) {
    const p = new VectorPdfPage();
    const pageNum = 2 + i;
    const slice = remainingEquipment.slice(i * overflowPerPage, (i + 1) * overflowPerPage);
    drawHeaderFooter(
      p,
      location,
      pageNum,
      totalPages,
      dateStr,
      `Equipment Inventory Ledger (Continued ${i * overflowPerPage + page1EquipmentLimit + 1}-${Math.min(summary.locationEquipment.length, (i + 1) * overflowPerPage + page1EquipmentLimit)} of ${summary.locationEquipment.length})`
    );
    p.text(36, 700, 'LOCATION EQUIPMENT INVENTORY (CONTINUED)', {
      font: 'F2',
      size: 9.2,
      rgb: NAVY,
    });
    drawEquipmentTableHeader(p, 676);
    let ry = 654;
    slice.forEach((item, idx) => {
      drawEquipmentRow(p, item, ry, idx % 2 === 1);
      ry -= 22;
    });
    pageStreams.push(p.toStream());
  }

  // =========================================================================
  // FINAL PAGE: Maintenance Schedule, Service Interval Alerts & Sign-Off
  // =========================================================================
  const pmPage = new VectorPdfPage();
  drawHeaderFooter(
    pmPage,
    location,
    totalPages,
    totalPages,
    dateStr,
    'Preventive Maintenance Schedule & Technician Checklist'
  );

  let cursorY = 700;

  // Section A: Active Flagged Units & Operating-Hour Interval Work Orders
  pmPage.text(36, cursorY, 'SECTION 1 — PRIORITY WORK ORDERS & OPERATING-HOUR ALERTS', {
    font: 'F2',
    size: 9.2,
    rgb: NAVY,
  });
  cursorY -= 16;

  interface WorkOrderRow {
    badge: string;
    badgeColor: Rgb;
    bgColor: Rgb;
    title: string;
    detail: string;
  }

  const workOrders: WorkOrderRow[] = [];
  const seenWorkOrderEqIds = new Set<string>();

  for (const item of maintenanceReport.flaggedItems) {
    seenWorkOrderEqIds.add(item.equipmentId);
    const hoursNote =
      typeof item.operatingHours === 'number' && typeof item.serviceIntervalHours === 'number'
        ? ` | ${item.operatingHours.toLocaleString('en-US')}/${item.serviceIntervalHours.toLocaleString('en-US')}h`
        : '';
    workOrders.push({
      badge: item.status === 'out_of_service' ? 'OUT OF SERVICE' : 'SERVICE DUE',
      badgeColor: item.status === 'out_of_service' ? ROSE : AMBER,
      bgColor: item.status === 'out_of_service' ? BG_ROSE_SOFT : BG_AMBER_SOFT,
      title: `${item.label} (${item.category} | ${item.capacity}${hoursNote})`,
      detail: item.recommendedAction,
    });
  }

  for (const alert of maintenanceReport.intervalAlerts) {
    if (seenWorkOrderEqIds.has(alert.equipmentId)) continue;
    workOrders.push({
      badge:
        alert.severity === 'critical'
          ? 'CRITICAL PM'
          : alert.severity === 'overdue'
            ? 'INTERVAL OVERDUE'
            : 'APPROACHING PM',
      badgeColor: alert.severity === 'approaching' ? AMBER : ROSE,
      bgColor: alert.severity === 'approaching' ? BG_AMBER_SOFT : BG_ROSE_SOFT,
      title: `${alert.label} (${alert.operatingHours.toLocaleString('en-US')} / ${alert.serviceIntervalHours.toLocaleString('en-US')}h · ${alert.utilizationPercent}%)`,
      detail: alert.recommendedAction,
    });
  }

  if (workOrders.length === 0) {
    pmPage.rect(36, cursorY - 26, 540, 26, BG_SOFT, BORDER_LIGHT, 0.5);
    pmPage.text(
      46,
      cursorY - 16,
      'No open service-due flags or overdue hour meters. Complete routine preventive schedule below.',
      { font: 'F1', size: 7.8, rgb: EMERALD }
    );
    cursorY -= 40;
  } else {
    const displayedOrders = workOrders.slice(0, 7);
    for (const order of displayedOrders) {
      pmPage.rect(36, cursorY - 28, 540, 28, order.bgColor, BORDER_LIGHT, 0.5);
      // Checkbox square
      pmPage.rect(44, cursorY - 19, 9, 9, WHITE, NAVY, 0.8);
      pmPage.text(60, cursorY - 12, order.title.slice(0, 62), {
        font: 'F2',
        size: 7.6,
        rgb: NAVY,
      });
      pmPage.text(468, cursorY - 12, order.badge, {
        font: 'F2',
        size: 7.1,
        rgb: order.badgeColor,
      });
      pmPage.text(60, cursorY - 23, order.detail.slice(0, 92), {
        font: 'F1',
        size: 7.0,
        rgb: SLATE_DARK,
      });
      cursorY -= 32;
    }
    if (workOrders.length > displayedOrders.length) {
      pmPage.text(
        36,
        cursorY - 4,
        `+ ${workOrders.length - displayedOrders.length} additional service item(s) logged in WashBizHub Maintenance Health.`,
        { font: 'F1', size: 7.2, rgb: SLATE_MUTED }
      );
      cursorY -= 14;
    }
    cursorY -= 8;
  }

  // Section B: Recurring Preventive Maintenance Schedule Table
  pmPage.text(36, cursorY, 'SECTION 2 — RECURRING PREVENTIVE MAINTENANCE SCHEDULE', {
    font: 'F2',
    size: 9.2,
    rgb: NAVY,
  });
  cursorY -= 20;

  pmPage.rect(36, cursorY, 540, 18, NAVY);
  pmPage.text(42, cursorY + 6, 'Done', { font: 'F2', size: 7.1, rgb: WHITE });
  pmPage.text(72, cursorY + 6, 'Cadence', { font: 'F2', size: 7.1, rgb: WHITE });
  pmPage.text(148, cursorY + 6, 'Equipment Scope', { font: 'F2', size: 7.1, rgb: WHITE });
  pmPage.text(266, cursorY + 6, 'Preventive Maintenance Procedure', {
    font: 'F2',
    size: 7.1,
    rgb: WHITE,
  });

  cursorY -= 24;
  preventiveTasks.forEach((task, idx) => {
    if (cursorY < 130) return;
    pmPage.rect(36, cursorY, 540, 24, idx % 2 === 0 ? WHITE : BG_SOFT, BORDER_LIGHT, 0.4);
    pmPage.rect(47, cursorY + 7, 9, 9, WHITE, SLATE_MUTED, 0.75);
    pmPage.text(72, cursorY + 9, task.cadence, { font: 'F2', size: 7.2, rgb: TEAL });
    pmPage.text(148, cursorY + 9, task.categoryScope.slice(0, 22), {
      font: 'F1',
      size: 7.1,
      rgb: NAVY,
    });
    // Wrap long procedure into two clean lines if needed
    const rawTask = task.task;
    if (rawTask.length <= 58) {
      pmPage.text(266, cursorY + 9, rawTask, { font: 'F1', size: 7.0, rgb: SLATE_DARK });
    } else {
      const splitIdx = rawTask.lastIndexOf(' ', 58);
      const cut = splitIdx > 30 ? splitIdx : 58;
      pmPage.text(266, cursorY + 13, rawTask.slice(0, cut), {
        font: 'F1',
        size: 6.9,
        rgb: SLATE_DARK,
      });
      pmPage.text(266, cursorY + 4, rawTask.slice(cut).trim().slice(0, 62), {
        font: 'F1',
        size: 6.9,
        rgb: SLATE_DARK,
      });
    }
    cursorY -= 24;
  });

  // Technician Verification & Sign-Off Block
  const signY = 62;
  pmPage.rect(36, signY, 540, 56, BG_SOFT, GOLD, 0.85);
  pmPage.text(46, signY + 40, 'TECHNICIAN & OPERATOR PM SIGN-OFF', {
    font: 'F2',
    size: 8.0,
    rgb: NAVY,
  });
  pmPage.text(
    46,
    signY + 23,
    'Technician Name / Signature: __________________________________    Date: ________________',
    { font: 'F1', size: 7.6, rgb: SLATE_DARK }
  );
  pmPage.text(
    46,
    signY + 9,
    'Notes / Parts Ordered: _________________________________________________________________',
    { font: 'F1', size: 7.4, rgb: SLATE_MUTED }
  );

  pageStreams.push(pmPage.toStream());

  return assemblePdfBytes(pageStreams);
}

export function downloadLocationEquipmentMaintenancePdf(
  input: LocationEquipmentMaintenancePdfInput
): string {
  const bytes = generateLocationEquipmentMaintenancePdfBytes(input);
  const safeSlug = input.location.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 44);
  const datePart = (input.generatedDateIso || new Date().toISOString()).slice(0, 10);
  const filename = `washbizhub-${safeSlug || 'location'}-equipment-maintenance-${datePart}.pdf`;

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
