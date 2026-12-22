import type {
  EquipmentCategory,
  EquipmentRecord,
  EquipmentStatus,
  LocationRecord,
  LocationStatus,
} from '../types/washbiz';

export const DEFAULT_SERVICE_INTERVAL_HOURS: Record<EquipmentCategory, number> = {
  Washer: 1500,
  Dryer: 1000,
  'Payment Terminal': 2500,
  'Water Heater': 2000,
  Other: 1500,
};

export type ServiceIntervalAlertSeverity = 'approaching' | 'overdue' | 'critical';

export interface ServiceIntervalAlert {
  equipmentId: string;
  locationId: string;
  storeName: string;
  storeAddress: string;
  label: string;
  category: EquipmentCategory;
  capacity: string;
  status: EquipmentStatus;
  operatingHours: number;
  serviceIntervalHours: number;
  hoursOverdue: number;
  utilizationPercent: number;
  severity: ServiceIntervalAlertSeverity;
  recommendedAction: string;
}

export interface MaintenanceFlaggedItem {
  equipmentId: string;
  locationId: string;
  storeName: string;
  storeAddress: string;
  label: string;
  category: EquipmentCategory;
  capacity: string;
  status: EquipmentStatus;
  vendPrice: number;
  operatingHours?: number;
  serviceIntervalHours?: number;
  hoursOverdue?: number;
  recommendedAction: string;
}

export interface StoreMaintenanceSummary {
  locationId: string;
  storeName: string;
  storeAddress: string;
  totalMachines: number;
  operationalCount: number;
  serviceDueCount: number;
  outOfServiceCount: number;
  flaggedCount: number;
  overdueIntervalCount: number;
  healthPercent: number;
}

export interface MaintenanceHealthReport {
  scopeLabel: string;
  scopeAddress: string;
  totalMachines: number;
  operationalCount: number;
  serviceDueCount: number;
  outOfServiceCount: number;
  flaggedCount: number;
  healthPercent: number;
  flaggedItems: MaintenanceFlaggedItem[];
  intervalAlerts: ServiceIntervalAlert[];
  overdueIntervalCount: number;
  criticalOverdueCount: number;
  approachingIntervalCount: number;
  monitoredHoursCount: number;
  byLocation: StoreMaintenanceSummary[];
}

export type EfficiencyVerdict =
  | 'efficient'
  | 'watch'
  | 'over_leased'
  | 'no_equipment';

export interface StoreRentEfficiencyMetric {
  locationId: string;
  storeName: string;
  shortName: string;
  address: string;
  locationStatus: LocationStatus;
  monthlyRent: number;
  machineCount: number;
  operationalCount: number;
  flaggedCount: number;
  rentPerMachine: number;
  avgVendPrice: number;
  efficiencyVerdict: EfficiencyVerdict;
  verdictLabel: string;
}

function recommendedActionForEquipment(
  status: EquipmentStatus,
  category: EquipmentCategory
): string {
  if (status === 'out_of_service') {
    if (category === 'Washer') {
      return 'Lock out unit; inspect door latch, drain valve/pump, and VFD error log.';
    }
    if (category === 'Dryer') {
      return 'Lock out unit; test igniter/gas valve, thermal fuse, and airflow lint trap.';
    }
    if (category === 'Payment Terminal') {
      return 'Inspect card reader telemetry, power supply, and coin/bill validator jam.';
    }
    if (category === 'Water Heater') {
      return 'Check boiler flame sensor, mixing valve, and pressure relief safety loop.';
    }
    return 'Tag out unit immediately and log OEM diagnostic code before re-enabling.';
  }

  if (category === 'Washer') {
    return 'Schedule preventive belt tension, inlet screen flush, and soap box rinse.';
  }
  if (category === 'Dryer') {
    return 'Vacuum exhaust plenum, inspect tumbler rollers, and verify burner flame.';
  }
  if (category === 'Payment Terminal') {
    return 'Clean acceptor optics, verify cellular sync, and test vend pulse relay.';
  }
  if (category === 'Water Heater') {
    return 'Flush sediment trap and verify 140F loop target temperature.';
  }
  return 'Perform scheduled PM inspection and verify normal vend operation.';
}

export function resolveEquipmentServiceIntervalHours(
  item: Pick<EquipmentRecord, 'category' | 'serviceIntervalHours'>
): number {
  if (
    typeof item.serviceIntervalHours === 'number' &&
    Number.isFinite(item.serviceIntervalHours) &&
    item.serviceIntervalHours >= 50
  ) {
    return Math.round(item.serviceIntervalHours);
  }
  return DEFAULT_SERVICE_INTERVAL_HOURS[item.category] ?? 1500;
}

export function isEquipmentPmServiceOverdue(
  item: Pick<EquipmentRecord, 'category' | 'operatingHours' | 'serviceIntervalHours'>
): boolean {
  if (typeof item.operatingHours !== 'number' || !Number.isFinite(item.operatingHours)) {
    return false;
  }
  return Math.round(item.operatingHours) >= resolveEquipmentServiceIntervalHours(item);
}

export function filterEquipmentByOverduePmHours<
  T extends Pick<EquipmentRecord, 'category' | 'operatingHours' | 'serviceIntervalHours'>,
>(equipment: readonly T[], overdueOnly: boolean): T[] {
  if (!overdueOnly) return [...equipment];
  return equipment.filter((item) => isEquipmentPmServiceOverdue(item));
}

export function evaluateServiceIntervalAlerts(
  locations: LocationRecord[],
  equipment: EquipmentRecord[],
  selectedLocationId: string = 'all'
): ServiceIntervalAlert[] {
  const locationById = new globalThis.Map<string, LocationRecord>(
    locations.map((loc) => [loc.id, loc])
  );

  const scopedEquipment =
    selectedLocationId === 'all'
      ? equipment
      : equipment.filter((eq) => eq.locationId === selectedLocationId);

  const severityRank: Record<ServiceIntervalAlertSeverity, number> = {
    critical: 0,
    overdue: 1,
    approaching: 2,
  };

  const alerts: ServiceIntervalAlert[] = [];

  for (const eq of scopedEquipment) {
    if (
      typeof eq.operatingHours !== 'number' ||
      !Number.isFinite(eq.operatingHours) ||
      eq.operatingHours < 0
    ) {
      continue;
    }

    const operatingHours = Math.round(eq.operatingHours);
    const serviceIntervalHours = resolveEquipmentServiceIntervalHours(eq);
    const utilizationPercent = Math.round((operatingHours / serviceIntervalHours) * 100);
    const hoursOverdue = operatingHours - serviceIntervalHours;

    let severity: ServiceIntervalAlertSeverity | null = null;
    if (utilizationPercent >= 125) {
      severity = 'critical';
    } else if (operatingHours >= serviceIntervalHours) {
      severity = 'overdue';
    } else if (utilizationPercent >= 90) {
      severity = 'approaching';
    }

    if (!severity) continue;

    const store = eq.locationId ? locationById.get(eq.locationId) : undefined;
    alerts.push({
      equipmentId: eq.id,
      locationId: eq.locationId,
      storeName: store?.name ?? 'Unassigned Inventory',
      storeAddress: store?.address ?? 'No store assigned',
      label: eq.label,
      category: eq.category,
      capacity: eq.capacity,
      status: eq.status,
      operatingHours,
      serviceIntervalHours,
      hoursOverdue,
      utilizationPercent,
      severity,
      recommendedAction: recommendedActionForEquipment(
        severity === 'critical' ? 'out_of_service' : 'service_due',
        eq.category
      ),
    });
  }

  return alerts.sort((a, b) => {
    if (severityRank[a.severity] !== severityRank[b.severity]) {
      return severityRank[a.severity] - severityRank[b.severity];
    }
    if (b.hoursOverdue !== a.hoursOverdue) {
      return b.hoursOverdue - a.hoursOverdue;
    }
    return a.storeName.localeCompare(b.storeName) || a.label.localeCompare(b.label);
  });
}

export function buildMaintenanceHealthReport(
  locations: LocationRecord[],
  equipment: EquipmentRecord[],
  selectedLocationId: string = 'all'
): MaintenanceHealthReport {
  const locationById = new globalThis.Map<string, LocationRecord>(
    locations.map((loc) => [loc.id, loc])
  );

  const byLocation: StoreMaintenanceSummary[] = locations.map((loc) => {
    const storeEq = equipment.filter((eq) => eq.locationId === loc.id);
    const totalMachines = storeEq.length;
    const operationalCount = storeEq.filter((eq) => eq.status === 'operational').length;
    const serviceDueCount = storeEq.filter((eq) => eq.status === 'service_due').length;
    const outOfServiceCount = storeEq.filter((eq) => eq.status === 'out_of_service').length;
    const flaggedCount = serviceDueCount + outOfServiceCount;
    const overdueIntervalCount = storeEq.filter((eq) => {
      if (typeof eq.operatingHours !== 'number' || !Number.isFinite(eq.operatingHours)) {
        return false;
      }
      return eq.operatingHours >= resolveEquipmentServiceIntervalHours(eq);
    }).length;
    const healthPercent =
      totalMachines > 0 ? Math.round((operationalCount / totalMachines) * 100) : 100;

    return {
      locationId: loc.id,
      storeName: loc.name,
      storeAddress: loc.address,
      totalMachines,
      operationalCount,
      serviceDueCount,
      outOfServiceCount,
      flaggedCount,
      overdueIntervalCount,
      healthPercent,
    };
  });

  const scopedEquipment =
    selectedLocationId === 'all'
      ? equipment
      : equipment.filter((eq) => eq.locationId === selectedLocationId);

  const totalMachines = scopedEquipment.length;
  const operationalCount = scopedEquipment.filter((eq) => eq.status === 'operational').length;
  const serviceDueCount = scopedEquipment.filter((eq) => eq.status === 'service_due').length;
  const outOfServiceCount = scopedEquipment.filter((eq) => eq.status === 'out_of_service').length;
  const flaggedCount = serviceDueCount + outOfServiceCount;
  const healthPercent =
    totalMachines > 0 ? Math.round((operationalCount / totalMachines) * 100) : 100;

  const monitoredHoursCount = scopedEquipment.filter(
    (eq) =>
      typeof eq.operatingHours === 'number' &&
      Number.isFinite(eq.operatingHours) &&
      eq.operatingHours >= 0
  ).length;

  const intervalAlerts = evaluateServiceIntervalAlerts(locations, equipment, selectedLocationId);
  const criticalOverdueCount = intervalAlerts.filter((a) => a.severity === 'critical').length;
  const overdueIntervalCount = intervalAlerts.filter(
    (a) => a.severity === 'critical' || a.severity === 'overdue'
  ).length;
  const approachingIntervalCount = intervalAlerts.filter(
    (a) => a.severity === 'approaching'
  ).length;

  const flaggedItems: MaintenanceFlaggedItem[] = scopedEquipment
    .filter((eq) => eq.status === 'service_due' || eq.status === 'out_of_service')
    .sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'out_of_service' ? -1 : 1;
      }
      const storeA = locationById.get(a.locationId)?.name ?? 'ZZZ';
      const storeB = locationById.get(b.locationId)?.name ?? 'ZZZ';
      return storeA.localeCompare(storeB) || a.label.localeCompare(b.label);
    })
    .map((eq) => {
      const store = eq.locationId ? locationById.get(eq.locationId) : undefined;
      const hasHours =
        typeof eq.operatingHours === 'number' &&
        Number.isFinite(eq.operatingHours) &&
        eq.operatingHours >= 0;
      const interval = resolveEquipmentServiceIntervalHours(eq);
      const operatingHours = hasHours ? Math.round(eq.operatingHours as number) : undefined;
      return {
        equipmentId: eq.id,
        locationId: eq.locationId,
        storeName: store?.name ?? 'Unassigned Inventory',
        storeAddress: store?.address ?? 'No store assigned',
        label: eq.label,
        category: eq.category,
        capacity: eq.capacity,
        status: eq.status,
        vendPrice: eq.vendPrice,
        operatingHours,
        serviceIntervalHours: hasHours ? interval : undefined,
        hoursOverdue: operatingHours !== undefined ? operatingHours - interval : undefined,
        recommendedAction: recommendedActionForEquipment(eq.status, eq.category),
      };
    });

  const selectedStore =
    selectedLocationId !== 'all' ? locationById.get(selectedLocationId) : undefined;

  return {
    scopeLabel: selectedStore ? selectedStore.name : 'All Portfolio Locations',
    scopeAddress: selectedStore
      ? selectedStore.address
      : `${locations.length} tracked location${locations.length === 1 ? '' : 's'}`,
    totalMachines,
    operationalCount,
    serviceDueCount,
    outOfServiceCount,
    flaggedCount,
    healthPercent,
    flaggedItems,
    intervalAlerts,
    overdueIntervalCount,
    criticalOverdueCount,
    approachingIntervalCount,
    monitoredHoursCount,
    byLocation,
  };
}

function shortenStoreName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 16) return trimmed;
  return `${trimmed.slice(0, 15).trim()}…`;
}

export function buildRevenueToRentEfficiencyMetrics(
  locations: LocationRecord[],
  equipment: EquipmentRecord[]
): StoreRentEfficiencyMetric[] {
  return locations
    .map((loc) => {
      const storeEq = equipment.filter((eq) => eq.locationId === loc.id);
      const machineCount = storeEq.length;
      const operationalCount = storeEq.filter((eq) => eq.status === 'operational').length;
      const flaggedCount = storeEq.filter(
        (eq) => eq.status === 'service_due' || eq.status === 'out_of_service'
      ).length;
      const avgVendPrice =
        machineCount > 0
          ? Math.round(
              (storeEq.reduce((sum, eq) => sum + Math.max(0, eq.vendPrice), 0) /
                machineCount) *
                100
            ) / 100
          : 0;
      const rentPerMachine =
        machineCount > 0
          ? Math.round((loc.monthlyRent / machineCount) * 100) / 100
          : Math.round(loc.monthlyRent * 100) / 100;

      let efficiencyVerdict: EfficiencyVerdict = 'efficient';
      let verdictLabel = 'Healthy Density';

      if (machineCount === 0) {
        efficiencyVerdict = 'no_equipment';
        verdictLabel = loc.monthlyRent > 0 ? 'No Machines Logged' : 'Pending Fleet';
      } else if (rentPerMachine > 180) {
        efficiencyVerdict = 'over_leased';
        verdictLabel = 'High Rent Burden';
      } else if (rentPerMachine > 110) {
        efficiencyVerdict = 'watch';
        verdictLabel = 'Moderate Load';
      }

      return {
        locationId: loc.id,
        storeName: loc.name,
        shortName: shortenStoreName(loc.name),
        address: loc.address,
        locationStatus: loc.status,
        monthlyRent: loc.monthlyRent,
        machineCount,
        operationalCount,
        flaggedCount,
        rentPerMachine,
        avgVendPrice,
        efficiencyVerdict,
        verdictLabel,
      };
    })
    .sort((a, b) => b.rentPerMachine - a.rentPerMachine);
}

function toAsciiPdfSafe(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapTextLine(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface PdfLineSpec {
  text: string;
  size: number;
  bold?: boolean;
  spacingAfter?: number;
}

/**
 * Generates a valid, self-contained PDF 1.4 binary document (`Uint8Array`)
 * containing a field-ready Store Maintenance Checklist without external libraries.
 */
export function buildMaintenanceChecklistPdfBytes(
  report: MaintenanceHealthReport,
  generatedDateIso: string = new Date().toISOString().slice(0, 10)
): Uint8Array {
  const lines: PdfLineSpec[] = [
    {
      text: 'WASHBIZHUB - STORE MAINTENANCE CHECKLIST',
      size: 14,
      bold: true,
      spacingAfter: 18,
    },
    {
      text: `Store / Scope: ${report.scopeLabel}`,
      size: 11,
      bold: true,
      spacingAfter: 14,
    },
    {
      text: `Location: ${report.scopeAddress}   |   Generated: ${generatedDateIso}`,
      size: 9,
      spacingAfter: 16,
    },
    {
      text: `Fleet Summary: ${report.totalMachines} Machines  |  ${report.operationalCount} Operational (${report.healthPercent}%)  |  ${report.serviceDueCount} Service Due  |  ${report.outOfServiceCount} Out of Service`,
      size: 9,
      bold: true,
      spacingAfter: 20,
    },
  ];

  if (report.flaggedItems.length === 0) {
    lines.push({
      text: 'STATUS: ALL MONITORED MACHINES OPERATIONAL - PREVENTIVE WALKTHROUGH CHECKLIST',
      size: 10,
      bold: true,
      spacingAfter: 16,
    });
    const pmTasks = [
      '[ ] Verify washer door seals, drain screens, and vibration isolation mounts.',
      '[ ] Clean dryer lint screens, exhaust booster ducts, and check ignition cycles.',
      '[ ] Test card/coin payment kiosks for cellular telemetry and vend-pulse accuracy.',
      '[ ] Inspect water heater loop pressure/temperature (140F) and floor drain flow.',
    ];
    for (const task of pmTasks) {
      for (const wrapped of wrapTextLine(task, 90)) {
        lines.push({ text: wrapped, size: 9.5, spacingAfter: 14 });
      }
    }
  } else {
    lines.push({
      text: `FLAGGED EQUIPMENT ACTION ITEMS (${report.flaggedItems.length})`,
      size: 10.5,
      bold: true,
      spacingAfter: 16,
    });

    report.flaggedItems.forEach((item, index) => {
      const statusTag =
        item.status === 'out_of_service' ? 'OUT OF SERVICE' : 'SERVICE DUE';
      const headerLine = `[ ] ${index + 1}. ${item.label} [${statusTag}] - ${item.category} (${item.capacity}) @ ${item.storeName}`;
      for (const wrapped of wrapTextLine(headerLine, 88)) {
        lines.push({ text: wrapped, size: 9.5, bold: true, spacingAfter: 13 });
      }
      const actionLine = `    Action: ${item.recommendedAction}   Tech Notes: ____________________`;
      for (const wrapped of wrapTextLine(actionLine, 92)) {
        lines.push({ text: wrapped, size: 9, spacingAfter: 15 });
      }
    });
  }

  const overdueAlerts = report.intervalAlerts.filter((a) => a.hoursOverdue >= 0);
  if (overdueAlerts.length > 0) {
    lines.push({
      text: `OPERATING HOURS EXCEEDING SERVICE INTERVAL (${overdueAlerts.length})`,
      size: 10.5,
      bold: true,
      spacingAfter: 16,
    });
    overdueAlerts.forEach((alert, index) => {
      const badge = alert.severity === 'critical' ? 'CRITICAL OVERDUE' : 'INTERVAL EXCEEDED';
      const headerLine = `[ ] ${index + 1}. ${alert.label} [${badge}: ${alert.operatingHours} / ${alert.serviceIntervalHours} hrs, +${alert.hoursOverdue} hrs] @ ${alert.storeName}`;
      for (const wrapped of wrapTextLine(headerLine, 88)) {
        lines.push({ text: wrapped, size: 9.5, bold: true, spacingAfter: 13 });
      }
      const actionLine = `    PM Action: ${alert.recommendedAction}   Reset Hour Meter: [ ]`;
      for (const wrapped of wrapTextLine(actionLine, 92)) {
        lines.push({ text: wrapped, size: 9, spacingAfter: 15 });
      }
    });
  }

  lines.push({
    text: 'Technician Sign-Off: ____________________________    Date Completed: ______________',
    size: 9.5,
    bold: true,
    spacingAfter: 14,
  });

  // Paginate cleanly across US Letter (612 x 792 pt)
  const pagesContentStreams: string[] = [];
  let currentOps: string[] = [];
  let cursorY = 746;

  for (const spec of lines) {
    const step = spec.spacingAfter ?? 14;
    if (cursorY - step < 52 && currentOps.length > 0) {
      pagesContentStreams.push(currentOps.join('\n'));
      currentOps = [];
      cursorY = 746;
    }
    const fontRef = spec.bold ? '/F2' : '/F1';
    currentOps.push(
      `BT ${fontRef} ${spec.size} Tf 48 ${cursorY} Td (${toAsciiPdfSafe(spec.text)}) Tj ET`
    );
    cursorY -= step;
  }
  if (currentOps.length > 0) {
    pagesContentStreams.push(currentOps.join('\n'));
  }

  // Assemble PDF 1.4 objects
  // 1: Catalog, 2: Pages, 3: Helvetica Regular, 4: Helvetica Bold, 5+: pairs of Page + Content
  const objects: string[] = [];
  const pageObjNumbers: number[] = [];

  const firstPageObjNum = 5;
  for (let i = 0; i < pagesContentStreams.length; i += 1) {
    pageObjNumbers.push(firstPageObjNum + i * 2);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNumbers
      .map((n) => `${n} 0 R`)
      .join(' ')}] /Count ${pageObjNumbers.length} >>\nendobj\n`
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n'
  );

  pagesContentStreams.forEach((streamText, i) => {
    const pageObjNum = firstPageObjNum + i * 2;
    const contentObjNum = pageObjNum + 1;
    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${streamText.length} >>\nstream\n${streamText}\nendstream\nendobj\n`
    );
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

export type PortfolioCleanbiGrade = 'A' | 'B' | 'C' | 'Needs Work';

export type LocationPerformanceTier =
  | 'Top Performer'
  | 'Strong'
  | 'Watch'
  | 'At Risk';

export interface LocationPerformanceBreakdown {
  cleanbiComponent: number;
  revenueComponent: number;
  efficiencyComponent: number;
}

export interface LocationPerformanceResult {
  score: number;
  tier: LocationPerformanceTier;
  breakdown: LocationPerformanceBreakdown;
}

export type PerformanceTrendDirection = 'improving' | 'declining' | 'stable';

export interface StorePerformanceTrendPoint {
  period: string;
  fullPeriodLabel: string;
  score: number;
  monthlyRevenue: number;
  cleanbiScore: number;
}

export interface StorePerformanceTrend {
  currentScore: number;
  previousPeriodScore: number;
  deltaPoints: number;
  direction: PerformanceTrendDirection;
  previousPeriodLabel: string;
  currentPeriodLabel: string;
  points: StorePerformanceTrendPoint[];
}

export interface SparklineCoordinate {
  x: number;
  y: number;
  value: number;
}

export interface SparklineGeometry {
  points: SparklineCoordinate[];
  linePath: string;
  areaPath: string;
  min: number;
  max: number;
}

export interface PortfolioStoreMetric {
  locationId: string;
  storeName: string;
  address: string;
  status: LocationStatus;
  monthlyRent: number;
  monthlyRevenue: number;
  annualRevenue: number;
  cleanbiScore: number;
  cleanbiGrade: PortfolioCleanbiGrade;
  performanceScore: number;
  performanceTier: LocationPerformanceTier;
  performanceBreakdown: LocationPerformanceBreakdown;
  performanceTrend: StorePerformanceTrend;
  estimatedValue: number;
  machineCount: number;
  operationalCount: number;
  rentToRevenuePercent: number;
}

export interface PortfolioSummaryMetrics {
  locationCount: number;
  activeLocationCount: number;
  totalPortfolioValue: number;
  averageStoreValue: number;
  averageCleanbiScore: number | null;
  averageCleanbiGrade: PortfolioCleanbiGrade | null;
  totalAnnualRevenue: number;
  totalMonthlyRevenue: number;
  totalMonthlyRent: number;
  totalAnnualRent: number;
  rentToRevenuePercent: number;
  stores: PortfolioStoreMetric[];
}

export type PortfolioDateRange = '6m' | 'ytd' | '12m' | 'all';

export const PORTFOLIO_DATE_RANGE_LABELS: Record<PortfolioDateRange, string> = {
  '6m': 'Last 6 Months',
  ytd: 'Year-to-Date',
  '12m': 'Last 12 Months',
  all: 'All Time',
};

export interface PortfolioProjectionAssumptions {
  cleanbiBand?: 'A' | 'B' | 'C';
  valueAddChips?: readonly string[];
  monthlyGrossLiftPercent?: number;
  leaseEscalationPercent?: number;
  realEstateIncluded?: boolean;
}

export interface PortfolioMonthlyTrendPoint {
  period: string;
  fullPeriodLabel: string;
  monthIndex: number;
  year: number;
  monthlyRevenue: number;
  monthlyRent: number;
  netAfterRent: number;
  rentToRevenuePercent: number;
  revenueMomPercent: number | null;
  rentMomPercent: number | null;
  estimatedPortfolioValue: number;
  portfolioValueMomPercent: number | null;
  activeStoreCount: number;
}

export interface PortfolioProjectedTrendPoint {
  period: string;
  fullPeriodLabel: string;
  monthIndex: number;
  year: number;
  baselineRevenue: number;
  projectedRevenue: number;
  baselineRent: number;
  projectedRent: number;
  revenueUpsideDollars: number;
  revenueUpsidePercent: number;
  projectedRevenueMomPercent: number | null;
  projectedRentMomPercent: number | null;
  projectedRentToRevenuePercent: number;
  activeStoreCount: number;
}

export interface PortfolioHistoricalTrendResult {
  summary: PortfolioSummaryMetrics;
  dateRange: PortfolioDateRange;
  rangeLabel: string;
  monthCount: number;
  series: PortfolioMonthlyTrendPoint[];
  projectedSeries: PortfolioProjectedTrendPoint[];
  periodRevenue: number;
  periodRentalCost: number;
  periodGrowthPercent: number | null;
  periodStartPortfolioValue: number;
  periodEndPortfolioValue: number;
  periodValueChangeDollars: number;
  periodValueChangePercent: number | null;
  averagePortfolioValue: number;
  peakPortfolioValue: number;
  peakPortfolioValuePeriod: string | null;
  projectedPeriodRevenue: number;
  projectedPeriodRentalCost: number;
  projectedUpsideDollars: number;
  projectedUpsidePercent: number;
  projectedAnnualizedGrowthPercent: number;
  activeProjectionDrivers: string[];
  ttmRevenue: number;
  ttmRentalCost: number;
  averageMonthlyRevenue: number;
  averageMonthlyRent: number;
  projectedAverageMonthlyRevenue: number;
  projectedAverageMonthlyRent: number;
  sbaRentCeilingMonthly: number;
  peakRevenuePeriod: string | null;
  peakMonthlyRevenue: number;
  peakProjectedPeriod: string | null;
  peakProjectedRevenue: number;
}

export interface PortfolioAnalyticsOptions {
  syncedAddress?: string | null;
  syncedCleanbiScore?: number | null;
  referenceMonthIndex?: number;
  referenceYear?: number;
  dateRange?: PortfolioDateRange;
  projectionAssumptions?: PortfolioProjectionAssumptions;
}

const PORTFOLIO_MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

// Commercial laundromat seasonal demand weights summing cleanly to 12.00
const PORTFOLIO_SEASONAL_WEIGHTS = [
  1.05, // Jan — winter heavy laundry peak
  1.01, // Feb
  1.03, // Mar — spring turnover
  0.99, // Apr
  0.97, // May
  0.94, // Jun — early summer dip
  0.93, // Jul — seasonal trough
  0.96, // Aug — back-to-school ramp
  1.0, // Sep
  1.02, // Oct
  1.04, // Nov — holiday/winter buildup
  1.06, // Dec — winter peak
] as const;

const DAYS_PER_MONTH = 30.4;

function normalizeAddressKey(address: string): string {
  return address.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function scoreToPortfolioCleanbiGrade(score: number): PortfolioCleanbiGrade {
  if (score >= 85) return 'A';
  if (score >= 70) return 'B';
  if (score >= 55) return 'C';
  return 'Needs Work';
}

export function classifyLocationPerformanceTier(score: number): LocationPerformanceTier {
  if (score >= 82) return 'Top Performer';
  if (score >= 68) return 'Strong';
  if (score >= 52) return 'Watch';
  return 'At Risk';
}

/**
 * Deterministic 0-100 Location Performance Score combining:
 * - CLEANBI™ Location Score (50% weight -> 0-50 pts)
 * - Monthly Revenue Velocity vs. commercial laundromat benchmarks (35% weight -> 0-35 pts;
 *   $15,000/mo stabilized median = 22 pts, $30,000+/mo flagship = 35 pts)
 * - Rent-to-Revenue Margin Health (15% weight -> 0-15 pts; <=18% = 15, <=22% = 11, <=26% = 6, >26% = 2)
 */
export function calculateLocationPerformanceScore(params: {
  cleanbiScore: number;
  monthlyRevenue: number;
  monthlyRent?: number;
  rentToRevenuePercent?: number;
}): LocationPerformanceResult {
  const safeCleanbi = Number.isFinite(params.cleanbiScore)
    ? Math.min(100, Math.max(0, params.cleanbiScore))
    : 0;
  const safeRevenue = Number.isFinite(params.monthlyRevenue)
    ? Math.max(0, params.monthlyRevenue)
    : 0;
  const safeRent =
    typeof params.monthlyRent === 'number' && Number.isFinite(params.monthlyRent)
      ? Math.max(0, params.monthlyRent)
      : 0;

  const cleanbiComponent = Math.round(safeCleanbi * 0.5);

  let revenueRaw = 0;
  if (safeRevenue > 0) {
    if (safeRevenue <= 15_000) {
      revenueRaw = (safeRevenue / 15_000) * 22;
    } else if (safeRevenue < 30_000) {
      revenueRaw = 22 + ((safeRevenue - 15_000) / 15_000) * 13;
    } else {
      revenueRaw = 35;
    }
  }
  const revenueComponent = Math.min(35, Math.max(0, Math.round(revenueRaw)));

  let efficiencyComponent = 0;
  if (safeRevenue > 0) {
    const ratioPct =
      typeof params.rentToRevenuePercent === 'number' &&
      Number.isFinite(params.rentToRevenuePercent)
        ? Math.max(0, params.rentToRevenuePercent)
        : (safeRent / safeRevenue) * 100;

    if (ratioPct <= 18) {
      efficiencyComponent = 15;
    } else if (ratioPct <= 22) {
      efficiencyComponent = 11;
    } else if (ratioPct <= 26) {
      efficiencyComponent = 6;
    } else {
      efficiencyComponent = 2;
    }
  }

  const score = Math.min(
    100,
    Math.max(0, cleanbiComponent + revenueComponent + efficiencyComponent)
  );

  return {
    score,
    tier: classifyLocationPerformanceTier(score),
    breakdown: {
      cleanbiComponent,
      revenueComponent,
      efficiencyComponent,
    },
  };
}

/**
 * Computes a deterministic multi-period Performance Score sparkline series and
 * previous-period delta for a single store, reconciled strictly to `currentScore`.
 */
export function calculateStorePerformanceTrend(params: {
  currentScore: number;
  cleanbiScore: number;
  monthlyRevenue: number;
  monthlyRent: number;
  rentToRevenuePercent: number;
  status: LocationStatus;
  machineCount: number;
  operationalCount: number;
  serviceDueCount?: number;
  previousPerformanceScore?: number;
  previousMonthlyRevenue?: number;
  dateRange?: PortfolioDateRange;
  referenceMonthIndex?: number;
  referenceYear?: number;
}): StorePerformanceTrend {
  const safeCurrentScore = Number.isFinite(params.currentScore)
    ? Math.min(100, Math.max(0, Math.round(params.currentScore)))
    : 0;
  const safeCleanbi = Number.isFinite(params.cleanbiScore)
    ? Math.min(100, Math.max(0, Math.round(params.cleanbiScore)))
    : 0;
  const safeRevenue = Number.isFinite(params.monthlyRevenue)
    ? Math.max(0, Math.round(params.monthlyRevenue))
    : 0;
  const safeRent = Number.isFinite(params.monthlyRent)
    ? Math.max(0, Math.round(params.monthlyRent))
    : 0;
  const safeRentRatio = Number.isFinite(params.rentToRevenuePercent)
    ? Math.max(0, params.rentToRevenuePercent)
    : 0;

  const now = new Date();
  const refMonth =
    typeof params.referenceMonthIndex === 'number' &&
    Number.isInteger(params.referenceMonthIndex) &&
    params.referenceMonthIndex >= 0 &&
    params.referenceMonthIndex <= 11
      ? params.referenceMonthIndex
      : now.getMonth();
  const refYear =
    typeof params.referenceYear === 'number' &&
    Number.isInteger(params.referenceYear) &&
    params.referenceYear >= 2000 &&
    params.referenceYear <= 2100
      ? params.referenceYear
      : now.getFullYear();

  const dateRange: PortfolioDateRange = params.dateRange ?? '6m';
  let monthOffsets: number[];
  if (dateRange === 'ytd') {
    const span = Math.max(1, refMonth);
    const pointCount = Math.min(6, Math.max(2, span + 1));
    monthOffsets = Array.from({ length: pointCount }, (_, idx) => {
      if (idx === pointCount - 1) return 0;
      const ratio = (pointCount - 1 - idx) / (pointCount - 1);
      return Math.max(1, Math.round(span * ratio));
    });
    // Ensure strictly decreasing offsets ending at 0
    for (let i = monthOffsets.length - 2; i >= 0; i -= 1) {
      if (monthOffsets[i] <= monthOffsets[i + 1]) {
        monthOffsets[i] = monthOffsets[i + 1] + 1;
      }
    }
  } else if (dateRange === '12m') {
    monthOffsets = [10, 8, 6, 4, 2, 0];
  } else if (dateRange === 'all') {
    monthOffsets = [20, 16, 12, 8, 4, 0];
  } else {
    monthOffsets = [5, 4, 3, 2, 1, 0];
  }

  const safeServiceDue =
    typeof params.serviceDueCount === 'number' && Number.isFinite(params.serviceDueCount)
      ? Math.max(0, params.serviceDueCount)
      : 0;
  const uptimeRatio =
    params.machineCount > 0
      ? Math.min(1, (params.operationalCount + safeServiceDue * 0.75) / params.machineCount)
      : 1;

  let previousPeriodScore: number;
  if (
    typeof params.previousPerformanceScore === 'number' &&
    Number.isFinite(params.previousPerformanceScore)
  ) {
    previousPeriodScore = Math.min(100, Math.max(0, Math.round(params.previousPerformanceScore)));
  } else if (
    typeof params.previousMonthlyRevenue === 'number' &&
    Number.isFinite(params.previousMonthlyRevenue) &&
    params.previousMonthlyRevenue >= 0
  ) {
    previousPeriodScore = calculateLocationPerformanceScore({
      cleanbiScore: safeCleanbi,
      monthlyRevenue: params.previousMonthlyRevenue,
      monthlyRent: safeRent,
    }).score;
  } else if (safeCurrentScore === 0 && safeRevenue === 0) {
    previousPeriodScore = 0;
  } else {
    let momentumDelta = 0;
    if (params.status === 'maintenance') {
      momentumDelta = uptimeRatio < 0.6 ? -4 : -3;
    } else if (params.status === 'setup') {
      momentumDelta = safeRevenue > 0 ? 2 : 0;
    } else {
      const hasFleetDrag = params.machineCount > 0 && uptimeRatio < 0.75;
      const hasRentDrag = safeRentRatio > 26;
      if (hasFleetDrag && hasRentDrag) {
        momentumDelta = -3;
      } else if (hasFleetDrag || hasRentDrag) {
        momentumDelta = -2;
      } else if (safeCleanbi >= 85 && safeRevenue >= 20_000 && safeRentRatio <= 20) {
        momentumDelta = 3;
      } else if (safeCleanbi >= 75 && safeRevenue >= 12_000 && safeRentRatio <= 22) {
        momentumDelta = 2;
      } else if (safeCleanbi >= 65 && safeRevenue > 0 && safeRentRatio <= 24) {
        momentumDelta = 1;
      } else {
        momentumDelta = 0;
      }
    }
    previousPeriodScore = Math.min(100, Math.max(0, safeCurrentScore - momentumDelta));
  }

  const deltaPoints = safeCurrentScore - previousPeriodScore;
  const direction: PerformanceTrendDirection =
    deltaPoints > 0 ? 'improving' : deltaPoints < 0 ? 'declining' : 'stable';

  const lastIdx = monthOffsets.length - 1;
  const points: StorePerformanceTrendPoint[] = monthOffsets.map((monthsAgo, idx) => {
    const absoluteMonth = refYear * 12 + refMonth - monthsAgo;
    const year = Math.floor(absoluteMonth / 12);
    const monthIndex = ((absoluteMonth % 12) + 12) % 12;
    const shortYear = String(year).slice(-2);
    const period =
      dateRange === 'all'
        ? `${PORTFOLIO_MONTH_ABBR[monthIndex]} '${shortYear}`
        : PORTFOLIO_MONTH_ABBR[monthIndex];
    const fullPeriodLabel = `${PORTFOLIO_MONTH_ABBR[monthIndex]} ${year}`;
    const seasonalWeight = PORTFOLIO_SEASONAL_WEIGHTS[monthIndex];

    if (idx === lastIdx) {
      return {
        period,
        fullPeriodLabel,
        score: safeCurrentScore,
        monthlyRevenue: safeRevenue,
        cleanbiScore: safeCleanbi,
      };
    }

    if (idx === lastIdx - 1) {
      const prevRev =
        typeof params.previousMonthlyRevenue === 'number' &&
        Number.isFinite(params.previousMonthlyRevenue) &&
        params.previousMonthlyRevenue >= 0
          ? Math.round(params.previousMonthlyRevenue)
          : Math.max(
              0,
              Math.round(safeRevenue * (1 - deltaPoints * 0.018) * (0.97 + (seasonalWeight - 1) * 0.4))
            );
      return {
        period,
        fullPeriodLabel,
        score: previousPeriodScore,
        monthlyRevenue: prevRev,
        cleanbiScore: safeCleanbi,
      };
    }

    const stepsBack = lastIdx - idx;
    const seasonalNudge = Math.round((seasonalWeight - 1) * 28);
    // Smooth trajectory anchored to deltaPoints with gentle seasonal inflection
    const projectedBackScore =
      deltaPoints === 0
        ? safeCurrentScore + (safeRevenue > 0 ? Math.max(-1, Math.min(1, seasonalNudge)) : 0)
        : Math.round(
            safeCurrentScore -
              deltaPoints * (0.65 * stepsBack + 0.35) +
              Math.max(-1, Math.min(1, seasonalNudge))
          );

    const clampedScore = Math.min(100, Math.max(0, projectedBackScore));
    const estRevenue = Math.max(
      0,
      Math.round(safeRevenue * Math.max(0.55, 1 - deltaPoints * stepsBack * 0.012) * seasonalWeight)
    );

    return {
      period,
      fullPeriodLabel,
      score: clampedScore,
      monthlyRevenue: estRevenue,
      cleanbiScore: safeCleanbi,
    };
  });

  const prevPoint = points[Math.max(0, lastIdx - 1)];
  const currPoint = points[lastIdx];

  return {
    currentScore: safeCurrentScore,
    previousPeriodScore,
    deltaPoints,
    direction,
    previousPeriodLabel: prevPoint?.fullPeriodLabel ?? 'Prior Period',
    currentPeriodLabel: currPoint?.fullPeriodLabel ?? 'Current Period',
    points,
  };
}

/**
 * Pure SVG coordinate & path builder for compact sparklines.
 * Enforces a minimum vertical scale span so small 1-2 pt moves look proportionate,
 * and handles flat, single-point, or empty inputs cleanly without NaN.
 */
export function buildSparklineGeometry(
  values: readonly number[],
  width: number = 56,
  height: number = 20,
  padding: number = 2.5,
  minSpan: number = 8
): SparklineGeometry {
  const cleanValues = values.map((v) => (Number.isFinite(v) ? v : 0));
  if (cleanValues.length === 0) {
    return { points: [], linePath: '', areaPath: '', min: 0, max: 0 };
  }

  const rawMin = Math.min(...cleanValues);
  const rawMax = Math.max(...cleanValues);
  const innerWidth = Math.max(1, width - padding * 2);
  const innerHeight = Math.max(1, height - padding * 2);

  const spread = rawMax - rawMin;
  const effectiveSpan = Math.max(spread, minSpan);
  const mid = (rawMin + rawMax) / 2;
  const domainMin = mid - effectiveSpan / 2;
  const domainMax = mid + effectiveSpan / 2;

  const points: SparklineCoordinate[] = cleanValues.map((value, idx) => {
    const x =
      cleanValues.length === 1
        ? width / 2
        : padding + (idx / (cleanValues.length - 1)) * innerWidth;
    const norm = spread === 0 ? 0.5 : (value - domainMin) / (domainMax - domainMin);
    const y = padding + (1 - Math.min(1, Math.max(0, norm))) * innerHeight;
    return {
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      value,
    };
  });

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
    .join(' ');
  const baselineY = Math.round((height - 1) * 100) / 100;
  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const areaPath =
    points.length >= 2
      ? `${linePath} L ${lastPt.x} ${baselineY} L ${firstPt.x} ${baselineY} Z`
      : '';

  return {
    points,
    linePath,
    areaPath,
    min: rawMin,
    max: rawMax,
  };
}

function valuationMultipleForGrade(grade: PortfolioCleanbiGrade): number {
  if (grade === 'A') return 4.35;
  if (grade === 'B') return 3.85;
  if (grade === 'C') return 3.35;
  return 2.85;
}

function statusProductivityFactor(status: LocationStatus): number {
  if (status === 'active') return 1.0;
  if (status === 'maintenance') return 0.84;
  return 0.25;
}

function estimateMonthlyRevenueFromEquipment(
  storeEquipment: EquipmentRecord[],
  status: LocationStatus
): number {
  const statusFactor = statusProductivityFactor(status);
  let monthlyGross = 0;

  for (const machine of storeEquipment) {
    if (machine.status === 'out_of_service') continue;
    const uptimeFactor = machine.status === 'service_due' ? 0.75 : 1.0;

    if (machine.category === 'Washer') {
      const vend = machine.vendPrice > 0 ? machine.vendPrice : 4.75;
      monthlyGross += vend * 3.8 * DAYS_PER_MONTH * uptimeFactor;
    } else if (machine.category === 'Dryer') {
      const vend = machine.vendPrice > 0 ? machine.vendPrice : 2.25;
      monthlyGross += vend * 3.4 * DAYS_PER_MONTH * uptimeFactor;
    } else if (machine.vendPrice > 0) {
      monthlyGross += machine.vendPrice * 2.0 * DAYS_PER_MONTH * uptimeFactor;
    }
  }

  return Math.round(monthlyGross * statusFactor);
}

/**
 * Dynamically calculates Total Portfolio Value, Average CLEANBI™ Score, and
 * Total Annual Revenue across all saved locations in the portfolio.
 */
export function buildPortfolioSummaryMetrics(
  locations: LocationRecord[],
  equipment: EquipmentRecord[],
  options?: PortfolioAnalyticsOptions
): PortfolioSummaryMetrics {
  const syncedKey =
    options?.syncedAddress && options.syncedAddress.trim().length > 0
      ? normalizeAddressKey(options.syncedAddress)
      : null;

  const stores: PortfolioStoreMetric[] = locations.map((loc) => {
    const storeEq = equipment.filter((eq) => eq.locationId === loc.id);
    const machineCount = storeEq.length;
    const operationalCount = storeEq.filter((eq) => eq.status === 'operational').length;
    const safeRent = Number.isFinite(loc.monthlyRent) ? Math.max(0, loc.monthlyRent) : 0;

    // 1. Monthly & annual revenue
    let monthlyRevenue = 0;
    if (
      typeof loc.monthlyRevenue === 'number' &&
      Number.isFinite(loc.monthlyRevenue) &&
      loc.monthlyRevenue > 0
    ) {
      monthlyRevenue = Math.round(loc.monthlyRevenue);
    } else if (machineCount > 0) {
      monthlyRevenue = estimateMonthlyRevenueFromEquipment(storeEq, loc.status);
    } else if (safeRent > 0) {
      // Commercial 18% rent-to-revenue benchmark scaled by store status when fleet is not yet logged
      monthlyRevenue = Math.round((safeRent / 0.18) * statusProductivityFactor(loc.status));
    }

    const annualRevenue = monthlyRevenue * 12;
    const rentRatio = monthlyRevenue > 0 ? safeRent / monthlyRevenue : safeRent > 0 ? 1 : 0;
    const rentToRevenuePercent =
      monthlyRevenue > 0 ? Math.round(rentRatio * 1000) / 10 : 0;

    // 2. CLEANBI™ score (explicit persisted score -> synced CLEANBI match -> deterministic store underwriting score)
    let cleanbiScore: number;
    if (typeof loc.cleanbiScore === 'number' && Number.isFinite(loc.cleanbiScore)) {
      cleanbiScore = Math.min(100, Math.max(0, Math.round(loc.cleanbiScore)));
    } else if (
      syncedKey &&
      typeof options?.syncedCleanbiScore === 'number' &&
      Number.isFinite(options.syncedCleanbiScore) &&
      normalizeAddressKey(loc.address) === syncedKey
    ) {
      cleanbiScore = Math.min(100, Math.max(0, Math.round(options.syncedCleanbiScore)));
    } else {
      let computed = 74;
      if (loc.status === 'active') computed += 8;
      else if (loc.status === 'maintenance') computed -= 6;
      else computed -= 10;

      if (machineCount > 0) {
        const uptimeRatio = operationalCount / machineCount;
        computed += Math.round((uptimeRatio - 0.85) * 28);
      }

      if (monthlyRevenue > 0 && safeRent > 0) {
        if (rentRatio <= 0.18) computed += 6;
        else if (rentRatio <= 0.22) computed += 2;
        else if (rentRatio <= 0.28) computed -= 6;
        else computed -= 14;
      }

      cleanbiScore = Math.min(96, Math.max(30, computed));
    }

    const cleanbiGrade = scoreToPortfolioCleanbiGrade(cleanbiScore);

    // 3. Estimated store value (explicit value -> SDE × CLEANBI multiple with equipment asset floor)
    let estimatedValue: number;
    if (
      typeof loc.estimatedValue === 'number' &&
      Number.isFinite(loc.estimatedValue) &&
      loc.estimatedValue > 0
    ) {
      estimatedValue = Math.round(loc.estimatedValue);
    } else {
      const sdeMargin =
        monthlyRevenue > 0 && safeRent > 0
          ? Math.max(0.18, Math.min(0.42, 0.52 - rentRatio))
          : 0.34;
      const multiple = valuationMultipleForGrade(cleanbiGrade);
      const earningsValue = Math.round(annualRevenue * sdeMargin * multiple);
      const equipmentAssetFloor = machineCount * 6_500;
      estimatedValue = Math.max(earningsValue, equipmentAssetFloor);
    }

    const performance = calculateLocationPerformanceScore({
      cleanbiScore,
      monthlyRevenue,
      monthlyRent: safeRent,
      rentToRevenuePercent,
    });

    const serviceDueCount = storeEq.filter((eq) => eq.status === 'service_due').length;

    const performanceTrend = calculateStorePerformanceTrend({
      currentScore: performance.score,
      cleanbiScore,
      monthlyRevenue,
      monthlyRent: safeRent,
      rentToRevenuePercent,
      status: loc.status,
      machineCount,
      operationalCount,
      serviceDueCount,
      previousPerformanceScore: loc.previousPerformanceScore,
      previousMonthlyRevenue: loc.previousMonthlyRevenue,
      dateRange: options?.dateRange,
      referenceMonthIndex: options?.referenceMonthIndex,
      referenceYear: options?.referenceYear,
    });

    return {
      locationId: loc.id,
      storeName: loc.name,
      address: loc.address,
      status: loc.status,
      monthlyRent: Math.round(safeRent),
      monthlyRevenue,
      annualRevenue,
      cleanbiScore,
      cleanbiGrade,
      performanceScore: performance.score,
      performanceTier: performance.tier,
      performanceBreakdown: performance.breakdown,
      performanceTrend,
      estimatedValue,
      machineCount,
      operationalCount,
      rentToRevenuePercent,
    };
  });

  const locationCount = stores.length;
  const activeLocationCount = stores.filter((s) => s.status === 'active').length;
  const totalPortfolioValue = stores.reduce((sum, s) => sum + s.estimatedValue, 0);
  const averageStoreValue =
    locationCount > 0 ? Math.round(totalPortfolioValue / locationCount) : 0;
  const averageCleanbiScore =
    locationCount > 0
      ? Math.round((stores.reduce((sum, s) => sum + s.cleanbiScore, 0) / locationCount) * 10) / 10
      : null;
  const averageCleanbiGrade =
    averageCleanbiScore !== null ? scoreToPortfolioCleanbiGrade(averageCleanbiScore) : null;
  const totalMonthlyRevenue = stores.reduce((sum, s) => sum + s.monthlyRevenue, 0);
  const totalAnnualRevenue = stores.reduce((sum, s) => sum + s.annualRevenue, 0);
  const totalMonthlyRent = stores.reduce((sum, s) => sum + s.monthlyRent, 0);
  const totalAnnualRent = totalMonthlyRent * 12;
  const rentToRevenuePercent =
    totalMonthlyRevenue > 0
      ? Math.round((totalMonthlyRent / totalMonthlyRevenue) * 1000) / 10
      : 0;

  return {
    locationCount,
    activeLocationCount,
    totalPortfolioValue,
    averageStoreValue,
    averageCleanbiScore,
    averageCleanbiGrade,
    totalAnnualRevenue,
    totalMonthlyRevenue,
    totalMonthlyRent,
    totalAnnualRent,
    rentToRevenuePercent,
    stores,
  };
}

/**
 * Generates a historical monthly revenue & rental cost time series aggregated
 * across all saved locations in the current portfolio, filterable by date range
 * ('6m', 'ytd', '12m', 'all').
 */
export function buildPortfolioHistoricalTrend(
  locations: LocationRecord[],
  equipment: EquipmentRecord[],
  options?: PortfolioAnalyticsOptions
): PortfolioHistoricalTrendResult {
  const summary = buildPortfolioSummaryMetrics(locations, equipment, options);
  const dateRange: PortfolioDateRange = options?.dateRange ?? '12m';
  const now = new Date();
  const refMonth =
    typeof options?.referenceMonthIndex === 'number' &&
    Number.isInteger(options.referenceMonthIndex) &&
    options.referenceMonthIndex >= 0 &&
    options.referenceMonthIndex <= 11
      ? options.referenceMonthIndex
      : now.getMonth();
  const refYear =
    typeof options?.referenceYear === 'number' &&
    Number.isInteger(options.referenceYear) &&
    options.referenceYear >= 2000 &&
    options.referenceYear <= 2100
      ? options.referenceYear
      : now.getFullYear();

  // Always synthesize a 24-month master timeline so TTM reconciles cleanly to
  // totalAnnualRevenue and shorter windows ('6m', 'ytd') inherit accurate prior-month MoM %.
  const TOTAL_HISTORY_MONTHS = 24;
  const masterPoints = Array.from({ length: TOTAL_HISTORY_MONTHS }, (_, idx) => {
    const monthsAgo = TOTAL_HISTORY_MONTHS - 1 - idx; // 23 .. 0
    const absoluteMonth = refYear * 12 + refMonth - monthsAgo;
    const year = Math.floor(absoluteMonth / 12);
    const monthIndex = ((absoluteMonth % 12) + 12) % 12;
    const weight = PORTFOLIO_SEASONAL_WEIGHTS[monthIndex];

    // Trailing 12 months run at 1.0x current portfolio run-rate; prior year (12..23 months ago)
    // reflects a realistic ~4.5% commercial vend & occupancy maturation ramp.
    const isPriorYear = monthsAgo >= 12;
    const yearScale = isPriorYear ? 0.94 + ((idx / 11) * 0.04) : 1.0;
    const rentYearScale = isPriorYear ? 0.97 : 1.0;

    const monthlyRevenue = Math.round(summary.totalMonthlyRevenue * weight * yearScale);
    const monthlyRent = Math.round(summary.totalMonthlyRent * rentYearScale);
    const shortYear = String(year).slice(-2);

    return {
      period:
        dateRange === 'all'
          ? `${PORTFOLIO_MONTH_ABBR[monthIndex]} '${shortYear}`
          : PORTFOLIO_MONTH_ABBR[monthIndex],
      fullPeriodLabel: `${PORTFOLIO_MONTH_ABBR[monthIndex]} ${year}`,
      monthIndex,
      year,
      monthlyRevenue,
      monthlyRent,
    };
  });

  // Reconcile rounding drift on the final month so the trailing 12 months sum
  // to summary.totalAnnualRevenue exactly.
  const trailing12Slice = masterPoints.slice(TOTAL_HISTORY_MONTHS - 12);
  if (summary.totalAnnualRevenue > 0 && trailing12Slice.length === 12) {
    const ttmSum = trailing12Slice.reduce((acc, p) => acc + p.monthlyRevenue, 0);
    const delta = summary.totalAnnualRevenue - ttmSum;
    masterPoints[TOTAL_HISTORY_MONTHS - 1].monthlyRevenue = Math.max(
      0,
      masterPoints[TOTAL_HISTORY_MONTHS - 1].monthlyRevenue + delta
    );
  }

  // Derive smooth, earnings-anchored monthly Estimated Portfolio Value across the
  // 24-month master timeline so the terminal month reconciles exactly to summary.totalPortfolioValue.
  const totalEquipmentAssetFloor = Math.min(
    summary.totalPortfolioValue,
    summary.stores.reduce((sum, s) => sum + s.machineCount * 6_500, 0)
  );
  const earningsValuationComponent = Math.max(
    0,
    summary.totalPortfolioValue - totalEquipmentAssetFloor
  );

  const rollingEarningsBasis = masterPoints.map((_, idx) => {
    const windowStart = Math.max(0, idx - 2);
    let sumBasis = 0;
    let count = 0;
    for (let j = windowStart; j <= idx; j += 1) {
      const m = masterPoints[j];
      const net = m.monthlyRevenue - m.monthlyRent;
      sumBasis += net > 0 ? net : m.monthlyRevenue;
      count += 1;
    }
    return count > 0 ? sumBasis / count : 0;
  });

  const terminalEarningsBasis = rollingEarningsBasis[TOTAL_HISTORY_MONTHS - 1] ?? 0;

  const masterWithValue = masterPoints.map((pt, idx) => {
    let estimatedPortfolioValue = 0;
    if (summary.totalPortfolioValue > 0) {
      if (idx === TOTAL_HISTORY_MONTHS - 1) {
        estimatedPortfolioValue = summary.totalPortfolioValue;
      } else if (terminalEarningsBasis > 0) {
        const rawRatio = rollingEarningsBasis[idx] / terminalEarningsBasis;
        const clampedRatio = Math.max(0.75, Math.min(1.15, rawRatio));
        // Gentle maturation trajectory reflecting equipment/lease seasoning alongside trailing earnings
        const monthsBack = TOTAL_HISTORY_MONTHS - 1 - idx;
        const seasoningFactor = 1 - monthsBack * 0.0022;
        estimatedPortfolioValue = Math.max(
          totalEquipmentAssetFloor,
          Math.round(
            totalEquipmentAssetFloor +
              earningsValuationComponent * clampedRatio * seasoningFactor
          )
        );
      } else {
        const monthsBack = TOTAL_HISTORY_MONTHS - 1 - idx;
        estimatedPortfolioValue = Math.max(
          0,
          Math.round(summary.totalPortfolioValue * (1 - monthsBack * 0.002))
        );
      }
    }
    return {
      ...pt,
      estimatedPortfolioValue,
    };
  });

  const windowCount =
    dateRange === '6m'
      ? 6
      : dateRange === 'ytd'
        ? refMonth + 1
        : dateRange === 'all'
          ? TOTAL_HISTORY_MONTHS
          : 12;

  const startIndex = Math.max(0, TOTAL_HISTORY_MONTHS - windowCount);
  const windowPoints = masterWithValue.slice(startIndex);

  let peakRevenuePeriod: string | null = null;
  let peakMonthlyRevenue = 0;
  let peakPortfolioValuePeriod: string | null = null;
  let peakPortfolioValue = 0;

  const series: PortfolioMonthlyTrendPoint[] = windowPoints.map((pt, idx) => {
    const masterIdx = startIndex + idx;
    // Keep the first visible point in '12m' and 'all' as baseline (null) while giving
    // sub-window filters ('6m', 'ytd') accurate MoM % against their preceding month.
    const prevPoint =
      idx > 0
        ? windowPoints[idx - 1]
        : (dateRange === '6m' || dateRange === 'ytd') && masterIdx > 0
          ? masterWithValue[masterIdx - 1]
          : null;

    const revenueMomPercent =
      prevPoint !== null && prevPoint.monthlyRevenue > 0
        ? Math.round(((pt.monthlyRevenue - prevPoint.monthlyRevenue) / prevPoint.monthlyRevenue) * 1000) /
          10
        : null;

    const rentMomPercent =
      prevPoint !== null && prevPoint.monthlyRent > 0
        ? Math.round(((pt.monthlyRent - prevPoint.monthlyRent) / prevPoint.monthlyRent) * 1000) /
          10
        : null;

    const portfolioValueMomPercent =
      prevPoint !== null && prevPoint.estimatedPortfolioValue > 0
        ? Math.round(
            ((pt.estimatedPortfolioValue - prevPoint.estimatedPortfolioValue) /
              prevPoint.estimatedPortfolioValue) *
              1000
          ) / 10
        : null;

    const rentToRevenuePercent =
      pt.monthlyRevenue > 0
        ? Math.round((pt.monthlyRent / pt.monthlyRevenue) * 1000) / 10
        : 0;

    if (pt.monthlyRevenue > peakMonthlyRevenue) {
      peakMonthlyRevenue = pt.monthlyRevenue;
      peakRevenuePeriod = pt.fullPeriodLabel;
    }

    if (pt.estimatedPortfolioValue > peakPortfolioValue) {
      peakPortfolioValue = pt.estimatedPortfolioValue;
      peakPortfolioValuePeriod = pt.fullPeriodLabel;
    }

    return {
      period: pt.period,
      fullPeriodLabel: pt.fullPeriodLabel,
      monthIndex: pt.monthIndex,
      year: pt.year,
      monthlyRevenue: pt.monthlyRevenue,
      monthlyRent: pt.monthlyRent,
      netAfterRent: pt.monthlyRevenue - pt.monthlyRent,
      rentToRevenuePercent,
      revenueMomPercent,
      rentMomPercent,
      estimatedPortfolioValue: pt.estimatedPortfolioValue,
      portfolioValueMomPercent,
      activeStoreCount: summary.activeLocationCount,
    };
  });

  const periodRevenue = series.reduce((sum, p) => sum + p.monthlyRevenue, 0);
  const periodRentalCost = series.reduce((sum, p) => sum + p.monthlyRent, 0);
  const ttmRevenue = masterPoints
    .slice(TOTAL_HISTORY_MONTHS - 12)
    .reduce((sum, p) => sum + p.monthlyRevenue, 0);
  const ttmRentalCost = masterPoints
    .slice(TOTAL_HISTORY_MONTHS - 12)
    .reduce((sum, p) => sum + p.monthlyRent, 0);

  const monthCount = series.length;
  const averageMonthlyRevenue = monthCount > 0 ? Math.round(periodRevenue / monthCount) : 0;
  const averageMonthlyRent = monthCount > 0 ? Math.round(periodRentalCost / monthCount) : 0;
  const sbaRentCeilingMonthly = Math.round(averageMonthlyRevenue * 0.2);

  const firstRev = series[0]?.monthlyRevenue ?? 0;
  const lastRev = series[series.length - 1]?.monthlyRevenue ?? 0;
  const periodGrowthPercent =
    monthCount >= 2 && firstRev > 0
      ? Math.round(((lastRev - firstRev) / firstRev) * 1000) / 10
      : null;

  const periodStartPortfolioValue = series[0]?.estimatedPortfolioValue ?? 0;
  const periodEndPortfolioValue = series[series.length - 1]?.estimatedPortfolioValue ?? 0;
  const periodValueChangeDollars = periodEndPortfolioValue - periodStartPortfolioValue;
  const periodValueChangePercent =
    monthCount >= 2 && periodStartPortfolioValue > 0
      ? Math.round((periodValueChangeDollars / periodStartPortfolioValue) * 1000) / 10
      : null;
  const averagePortfolioValue =
    monthCount > 0
      ? Math.round(
          series.reduce((sum, p) => sum + p.estimatedPortfolioValue, 0) / monthCount
        )
      : 0;

  // Forward projected growth curve driven by aggregated portfolio run-rate + ActiveDealContext assumptions
  const assumptions = options?.projectionAssumptions;
  const cleanbiBand =
    assumptions?.cleanbiBand ??
    (summary.averageCleanbiGrade === 'A'
      ? 'A'
      : summary.averageCleanbiGrade === 'B'
        ? 'B'
        : 'C');

  const organicAnnualGrowth =
    cleanbiBand === 'A' ? 0.065 : cleanbiBand === 'B' ? 0.045 : 0.025;

  const chips = new Set(assumptions?.valueAddChips ?? []);
  const activeProjectionDrivers: string[] = [
    `CLEANBI Grade ${cleanbiBand} organic demand (+${(organicAnnualGrowth * 100).toFixed(1)}%/yr)`,
  ];

  let leverLiftTarget = 0;
  if (chips.has('vend_price_lift')) {
    leverLiftTarget += 0.08;
    activeProjectionDrivers.push('Vend Price Lift (+8%)');
  }
  if (chips.has('wdf')) {
    leverLiftTarget += 0.14;
    activeProjectionDrivers.push('Wash-Dry-Fold Expansion (+14%)');
  }
  if (chips.has('pickup_delivery')) {
    leverLiftTarget += 0.09;
    activeProjectionDrivers.push('Pickup & Delivery (+9%)');
  }
  if (chips.has('dexter_retool')) {
    leverLiftTarget += 0.11;
    activeProjectionDrivers.push('High-Spin Equipment Retool (+11%)');
  }

  const extraDealLift =
    typeof assumptions?.monthlyGrossLiftPercent === 'number' &&
    Number.isFinite(assumptions.monthlyGrossLiftPercent) &&
    assumptions.monthlyGrossLiftPercent > 0
      ? Math.min(0.45, assumptions.monthlyGrossLiftPercent / 100)
      : 0;
  if (extraDealLift > 0) {
    leverLiftTarget = Math.max(leverLiftTarget, extraDealLift);
    activeProjectionDrivers.push(
      `Deal Simulator Upside (+${Math.round(extraDealLift * 100)}%)`
    );
  }

  const leaseEscalationRate =
    assumptions?.realEstateIncluded || chips.has('real_estate_included')
      ? 0
      : typeof assumptions?.leaseEscalationPercent === 'number' &&
          Number.isFinite(assumptions.leaseEscalationPercent)
        ? Math.max(0, Math.min(0.1, assumptions.leaseEscalationPercent / 100))
        : 0.03;

  if (assumptions?.realEstateIncluded || chips.has('real_estate_included')) {
    activeProjectionDrivers.push('Real Estate Owned (0% rent escalation)');
  }

  const projectedCount = Math.max(1, windowCount);
  const rawProjected = Array.from({ length: projectedCount }, (_, idx) => {
    const step = idx + 1;
    const absoluteMonth = refYear * 12 + refMonth + step;
    const year = Math.floor(absoluteMonth / 12);
    const monthIndex = ((absoluteMonth % 12) + 12) % 12;
    const weight = PORTFOLIO_SEASONAL_WEIGHTS[monthIndex];
    const shortYear = String(year).slice(-2);

    const baselineRevenue = Math.round(summary.totalMonthlyRevenue * weight);
    const organicFactor = Math.pow(1 + organicAnnualGrowth, step / 12);
    // Value-add levers phase in smoothly over the first 9 months of execution
    const rampProgress = Math.min(1, step / 9);
    const leverFactor = 1 + leverLiftTarget * rampProgress;
    const projectedRevenue = Math.round(baselineRevenue * organicFactor * leverFactor);

    const baselineRent = Math.round(summary.totalMonthlyRent);
    const completedYears = Math.floor((step - 1) / 12);
    const rentEscalationFactor = Math.pow(1 + leaseEscalationRate, completedYears);
    const projectedRent = Math.round(baselineRent * rentEscalationFactor);

    return {
      period:
        dateRange === 'all'
          ? `${PORTFOLIO_MONTH_ABBR[monthIndex]} '${shortYear}`
          : `${PORTFOLIO_MONTH_ABBR[monthIndex]} '${shortYear}`,
      fullPeriodLabel: `${PORTFOLIO_MONTH_ABBR[monthIndex]} ${year} (Proj.)`,
      monthIndex,
      year,
      baselineRevenue,
      projectedRevenue,
      baselineRent,
      projectedRent,
    };
  });

  let peakProjectedPeriod: string | null = null;
  let peakProjectedRevenue = 0;

  const projectedSeries: PortfolioProjectedTrendPoint[] = rawProjected.map((pt, idx) => {
    const prevProjectedRev =
      idx > 0
        ? rawProjected[idx - 1].projectedRevenue
        : masterPoints[TOTAL_HISTORY_MONTHS - 1]?.monthlyRevenue ?? summary.totalMonthlyRevenue;
    const prevProjectedRent =
      idx > 0
        ? rawProjected[idx - 1].projectedRent
        : masterPoints[TOTAL_HISTORY_MONTHS - 1]?.monthlyRent ?? summary.totalMonthlyRent;

    const projectedRevenueMomPercent =
      prevProjectedRev > 0
        ? Math.round(((pt.projectedRevenue - prevProjectedRev) / prevProjectedRev) * 1000) / 10
        : null;
    const projectedRentMomPercent =
      prevProjectedRent > 0
        ? Math.round(((pt.projectedRent - prevProjectedRent) / prevProjectedRent) * 1000) / 10
        : null;

    const revenueUpsideDollars = pt.projectedRevenue - pt.baselineRevenue;
    const revenueUpsidePercent =
      pt.baselineRevenue > 0
        ? Math.round((revenueUpsideDollars / pt.baselineRevenue) * 1000) / 10
        : 0;
    const projectedRentToRevenuePercent =
      pt.projectedRevenue > 0
        ? Math.round((pt.projectedRent / pt.projectedRevenue) * 1000) / 10
        : 0;

    if (pt.projectedRevenue > peakProjectedRevenue) {
      peakProjectedRevenue = pt.projectedRevenue;
      peakProjectedPeriod = pt.fullPeriodLabel;
    }

    return {
      period: pt.period,
      fullPeriodLabel: pt.fullPeriodLabel,
      monthIndex: pt.monthIndex,
      year: pt.year,
      baselineRevenue: pt.baselineRevenue,
      projectedRevenue: pt.projectedRevenue,
      baselineRent: pt.baselineRent,
      projectedRent: pt.projectedRent,
      revenueUpsideDollars,
      revenueUpsidePercent,
      projectedRevenueMomPercent,
      projectedRentMomPercent,
      projectedRentToRevenuePercent,
      activeStoreCount: summary.activeLocationCount,
    };
  });

  const projectedPeriodRevenue = projectedSeries.reduce((sum, p) => sum + p.projectedRevenue, 0);
  const projectedPeriodRentalCost = projectedSeries.reduce((sum, p) => sum + p.projectedRent, 0);
  const baselineForwardRevenue = projectedSeries.reduce((sum, p) => sum + p.baselineRevenue, 0);
  const projectedUpsideDollars = projectedPeriodRevenue - baselineForwardRevenue;
  const projectedUpsidePercent =
    baselineForwardRevenue > 0
      ? Math.round((projectedUpsideDollars / baselineForwardRevenue) * 1000) / 10
      : 0;
  const projectedAnnualizedGrowthPercent =
    Math.round((organicAnnualGrowth + leverLiftTarget) * 1000) / 10;
  const projectedAverageMonthlyRevenue =
    projectedSeries.length > 0 ? Math.round(projectedPeriodRevenue / projectedSeries.length) : 0;
  const projectedAverageMonthlyRent =
    projectedSeries.length > 0
      ? Math.round(projectedPeriodRentalCost / projectedSeries.length)
      : 0;

  return {
    summary,
    dateRange,
    rangeLabel: PORTFOLIO_DATE_RANGE_LABELS[dateRange],
    monthCount,
    series,
    projectedSeries,
    periodRevenue,
    periodRentalCost,
    periodGrowthPercent,
    periodStartPortfolioValue,
    periodEndPortfolioValue,
    periodValueChangeDollars,
    periodValueChangePercent,
    averagePortfolioValue,
    peakPortfolioValue,
    peakPortfolioValuePeriod,
    projectedPeriodRevenue,
    projectedPeriodRentalCost,
    projectedUpsideDollars,
    projectedUpsidePercent,
    projectedAnnualizedGrowthPercent,
    activeProjectionDrivers,
    ttmRevenue,
    ttmRentalCost,
    averageMonthlyRevenue,
    averageMonthlyRent,
    projectedAverageMonthlyRevenue,
    projectedAverageMonthlyRent,
    sbaRentCeilingMonthly,
    peakRevenuePeriod,
    peakMonthlyRevenue,
    peakProjectedPeriod,
    peakProjectedRevenue,
  };
}

const PORTFOLIO_USD_FORMATTER = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

/**
 * Custom Recharts tooltip formatter that renders any numeric, numeric-string,
 * or array tooltip value with an explicit USD currency symbol (`$`).
 */
export function formatPortfolioTooltipCurrency(
  value: number | string | ReadonlyArray<number | string> | null | undefined
): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const numeric = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(numeric)) {
    return '$0';
  }
  return PORTFOLIO_USD_FORMATTER.format(numeric);
}

export function formatSignedPortfolioCurrency(value: number): string {
  if (!Number.isFinite(value) || value === 0) {
    return '$0';
  }
  const absFormatted = PORTFOLIO_USD_FORMATTER.format(Math.abs(value));
  return value > 0 ? `+${absFormatted}` : `-${absFormatted}`;
}

export type PortfolioForecastScenario = 'conservative' | 'base' | 'upside';
export type PortfolioForecastGranularity = 'annual' | 'quarterly' | 'monthly';

export interface PortfolioThreeYearForecastPoint {
  period: string;
  fullPeriodLabel: string;
  yearNumber: 1 | 2 | 3;
  calendarYear: number;
  quarterIndex: number; // 1..12
  monthStep: number; // 1..36 (end month for quarterly/annual buckets)
  flatBaselineRevenue: number;
  conservativeRevenue: number;
  baseRevenue: number;
  upsideRevenue: number;
  projectedRent: number;
  baseNetAfterRent: number;
  upsideNetAfterRent: number;
  conservativeNetAfterRent: number;
  rentToRevenueBasePercent: number;
  upsideSpreadDollars: number;
  cumulativeConservativeRevenue: number;
  cumulativeBaseRevenue: number;
  cumulativeUpsideRevenue: number;
  activeStoreCount: number;
}

export interface PortfolioThreeYearForecastYearSummary {
  yearNumber: 1 | 2 | 3;
  period: string;
  fullPeriodLabel: string;
  calendarYearLabel: string;
  flatBaselineRevenue: number;
  conservativeRevenue: number;
  baseRevenue: number;
  upsideRevenue: number;
  projectedRent: number;
  baseNetAfterRent: number;
  rentToRevenueBasePercent: number;
  yoyBaseGrowthPercent: number;
  yoyUpsideGrowthPercent: number;
  yoyConservativeGrowthPercent: number;
  impliedPortfolioValueConservative: number;
  impliedPortfolioValueBase: number;
  impliedPortfolioValueUpside: number;
}

export interface PortfolioThreeYearForecastOptions {
  syncedAddress?: string | null;
  syncedCleanbiScore?: number | null;
  referenceDate?: Date;
  projectionAssumptions?: PortfolioProjectionAssumptions;
  /** Optional user override for Base Case annual organic revenue growth (%) */
  annualGrowthOverridePercent?: number | null;
  /** Optional user override for annual lease escalation (%) */
  leaseEscalationOverridePercent?: number | null;
}

export interface PortfolioThreeYearForecastResult {
  summary: PortfolioSummaryMetrics;
  currentAnnualRunRate: number;
  currentAnnualRent: number;
  currentPortfolioValue: number;
  cleanbiBand: 'A' | 'B' | 'C';
  conservativeAnnualRatePercent: number;
  baseAnnualRatePercent: number;
  upsideAnnualRatePercent: number;
  leaseEscalationPercent: number;
  cagrConservativePercent: number;
  cagrBasePercent: number;
  cagrUpsidePercent: number;
  threeYearFlatBaseline: number;
  threeYearTotalConservative: number;
  threeYearTotalBase: number;
  threeYearTotalUpside: number;
  threeYearTotalRent: number;
  threeYearBaseVsFlatDollars: number;
  threeYearUpsideVsBaseDollars: number;
  year3AnnualConservative: number;
  year3AnnualBase: number;
  year3AnnualUpside: number;
  year3ExitValueConservative: number;
  year3ExitValueBase: number;
  year3ExitValueUpside: number;
  yearSummaries: PortfolioThreeYearForecastYearSummary[];
  quarterlySeries: PortfolioThreeYearForecastPoint[];
  monthlySeries: PortfolioThreeYearForecastPoint[];
  activeDrivers: string[];
}

function clampForecastRate(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function computeThreeYearCagrPercent(startValue: number, endValue: number): number {
  if (!Number.isFinite(startValue) || startValue <= 0 || !Number.isFinite(endValue) || endValue <= 0) {
    return 0;
  }
  const cagr = (Math.pow(endValue / startValue, 1 / 3) - 1) * 100;
  return Math.round(cagr * 10) / 10;
}

/**
 * Builds a deterministic 3-year (36-month / 12-quarter / 3-year) portfolio revenue
 * forecast anchored to the filtered portfolio's live annualized run-rate, CLEANBI grade,
 * active value-add levers, and lease escalation schedule.
 */
export function buildPortfolioThreeYearForecast(
  locations: LocationRecord[],
  equipment: EquipmentRecord[],
  options?: PortfolioThreeYearForecastOptions
): PortfolioThreeYearForecastResult {
  const summary = buildPortfolioSummaryMetrics(locations, equipment, {
    syncedAddress: options?.syncedAddress ?? null,
    syncedCleanbiScore: options?.syncedCleanbiScore ?? null,
  });

  const referenceDate = options?.referenceDate ?? new Date();
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth();

  const assumptions = options?.projectionAssumptions;
  const cleanbiBand: 'A' | 'B' | 'C' =
    assumptions?.cleanbiBand ??
    (summary.averageCleanbiGrade === 'A'
      ? 'A'
      : summary.averageCleanbiGrade === 'B'
        ? 'B'
        : 'C');

  const organicDefaultRate =
    cleanbiBand === 'A' ? 0.065 : cleanbiBand === 'B' ? 0.045 : 0.028;

  const hasCustomGrowth =
    typeof options?.annualGrowthOverridePercent === 'number' &&
    Number.isFinite(options.annualGrowthOverridePercent);

  const baseOrganicRate = hasCustomGrowth
    ? clampForecastRate((options!.annualGrowthOverridePercent as number) / 100, -0.1, 0.25)
    : organicDefaultRate;

  const chips = new Set(assumptions?.valueAddChips ?? []);
  const activeDrivers: string[] = [
    hasCustomGrowth
      ? `Custom Base Growth (${(baseOrganicRate * 100).toFixed(1)}%/yr)`
      : `CLEANBI Grade ${cleanbiBand} baseline (+${(baseOrganicRate * 100).toFixed(1)}%/yr)`,
  ];

  let chipLiftTarget = 0;
  if (chips.has('vend_price_lift')) {
    chipLiftTarget += 0.07;
    activeDrivers.push('Vend Price Optimization');
  }
  if (chips.has('wdf')) {
    chipLiftTarget += 0.12;
    activeDrivers.push('Wash-Dry-Fold Expansion');
  }
  if (chips.has('pickup_delivery')) {
    chipLiftTarget += 0.08;
    activeDrivers.push('Pickup & Delivery Route');
  }
  if (chips.has('dexter_retool')) {
    chipLiftTarget += 0.1;
    activeDrivers.push('High-Spin Equipment Retool');
  }

  const extraDealLift =
    typeof assumptions?.monthlyGrossLiftPercent === 'number' &&
    Number.isFinite(assumptions.monthlyGrossLiftPercent) &&
    assumptions.monthlyGrossLiftPercent > 0
      ? Math.min(0.4, assumptions.monthlyGrossLiftPercent / 100)
      : 0;
  if (extraDealLift > 0) {
    chipLiftTarget = Math.max(chipLiftTarget, extraDealLift);
    activeDrivers.push(`Deal Simulator Lift (+${Math.round(extraDealLift * 100)}%)`);
  }

  const realEstateOwned =
    Boolean(assumptions?.realEstateIncluded) ||
    chips.has('real_estate_included') ||
    summary.totalMonthlyRent <= 0;

  const leaseEscalationRate = realEstateOwned
    ? 0
    : typeof options?.leaseEscalationOverridePercent === 'number' &&
        Number.isFinite(options.leaseEscalationOverridePercent)
      ? clampForecastRate(options.leaseEscalationOverridePercent / 100, 0, 0.1)
      : typeof assumptions?.leaseEscalationPercent === 'number' &&
          Number.isFinite(assumptions.leaseEscalationPercent)
        ? clampForecastRate(assumptions.leaseEscalationPercent / 100, 0, 0.1)
        : 0.03;

  if (realEstateOwned && summary.locationCount > 0) {
    activeDrivers.push('Owned RE / Zero Lease Escalation');
  } else {
    activeDrivers.push(`Lease Escalation (${(leaseEscalationRate * 100).toFixed(1)}%/yr)`);
  }

  // Three calibrated scenarios:
  // - Conservative: modest inflation/vend creep below base organic rate
  // - Base: organic CLEANBI growth + conservative 35% execution capture on active chips
  // - Upside: full value-add capture (or standard +12% operational playbook if no chips active) + stronger demand compounding
  const conservativeAnnualRate = clampForecastRate(
    baseOrganicRate >= 0.035 ? Math.max(0.015, baseOrganicRate - 0.025) : baseOrganicRate - 0.02,
    -0.12,
    baseOrganicRate
  );
  const baseLeverLift = Math.min(0.2, chipLiftTarget * 0.35);
  const upsideLeverLift = Math.min(0.45, Math.max(0.12, chipLiftTarget));
  const upsideAnnualRate = clampForecastRate(baseOrganicRate + 0.025, baseOrganicRate + 0.015, 0.3);

  const monthlySeries: PortfolioThreeYearForecastPoint[] = [];
  let runningConservative = 0;
  let runningBase = 0;
  let runningUpside = 0;

  for (let step = 1; step <= 36; step += 1) {
    const absoluteMonth = refYear * 12 + refMonth + step;
    const calendarYear = Math.floor(absoluteMonth / 12);
    const monthIndex = ((absoluteMonth % 12) + 12) % 12;
    const shortYear = String(calendarYear).slice(-2);
    const weight = PORTFOLIO_SEASONAL_WEIGHTS[monthIndex];
    const yearNumber = (Math.floor((step - 1) / 12) + 1) as 1 | 2 | 3;
    const quarterIndex = Math.floor((step - 1) / 3) + 1;

    const flatBaselineRevenue = Math.round(summary.totalMonthlyRevenue * weight);

    // Value-add operational improvements ramp smoothly over the first 18 months
    const rampProgress = Math.min(1, step / 18);

    const rawConservative = Math.round(
      summary.totalMonthlyRevenue * weight * Math.pow(1 + conservativeAnnualRate, step / 12)
    );
    const rawBase = Math.round(
      summary.totalMonthlyRevenue *
        weight *
        Math.pow(1 + baseOrganicRate, step / 12) *
        (1 + baseLeverLift * rampProgress)
    );
    const rawUpside = Math.round(
      summary.totalMonthlyRevenue *
        weight *
        Math.pow(1 + upsideAnnualRate, step / 12) *
        (1 + upsideLeverLift * rampProgress)
    );

    const conservativeRevenue = Math.max(0, rawConservative);
    const baseRevenue = Math.max(conservativeRevenue, rawBase);
    const upsideRevenue = Math.max(baseRevenue, rawUpside);

    const projectedRent = Math.round(
      summary.totalMonthlyRent * Math.pow(1 + leaseEscalationRate, yearNumber - 1)
    );

    runningConservative += conservativeRevenue;
    runningBase += baseRevenue;
    runningUpside += upsideRevenue;

    const rentToRevenueBasePercent =
      baseRevenue > 0 ? Math.round((projectedRent / baseRevenue) * 1000) / 10 : 0;

    monthlySeries.push({
      period: `${PORTFOLIO_MONTH_ABBR[monthIndex]} '${shortYear}`,
      fullPeriodLabel: `${PORTFOLIO_MONTH_ABBR[monthIndex]} ${calendarYear} (Y${yearNumber})`,
      yearNumber,
      calendarYear,
      quarterIndex,
      monthStep: step,
      flatBaselineRevenue,
      conservativeRevenue,
      baseRevenue,
      upsideRevenue,
      projectedRent,
      baseNetAfterRent: baseRevenue - projectedRent,
      upsideNetAfterRent: upsideRevenue - projectedRent,
      conservativeNetAfterRent: conservativeRevenue - projectedRent,
      rentToRevenueBasePercent,
      upsideSpreadDollars: upsideRevenue - baseRevenue,
      cumulativeConservativeRevenue: runningConservative,
      cumulativeBaseRevenue: runningBase,
      cumulativeUpsideRevenue: runningUpside,
      activeStoreCount: summary.activeLocationCount,
    });
  }

  // Roll up 12 exact quarterly points so quarterly sums reconcile 100% with monthly series
  const quarterlySeries: PortfolioThreeYearForecastPoint[] = [];
  for (let q = 0; q < 12; q += 1) {
    const slice = monthlySeries.slice(q * 3, q * 3 + 3);
    const first = slice[0];
    const last = slice[slice.length - 1];
    const yearNumber = (Math.floor(q / 4) + 1) as 1 | 2 | 3;
    const quarterInYear = (q % 4) + 1;

    const flatBaselineRevenue = slice.reduce((acc, pt) => acc + pt.flatBaselineRevenue, 0);
    const conservativeRevenue = slice.reduce((acc, pt) => acc + pt.conservativeRevenue, 0);
    const baseRevenue = slice.reduce((acc, pt) => acc + pt.baseRevenue, 0);
    const upsideRevenue = slice.reduce((acc, pt) => acc + pt.upsideRevenue, 0);
    const projectedRent = slice.reduce((acc, pt) => acc + pt.projectedRent, 0);

    const rentToRevenueBasePercent =
      baseRevenue > 0 ? Math.round((projectedRent / baseRevenue) * 1000) / 10 : 0;

    quarterlySeries.push({
      period: `Y${yearNumber} Q${quarterInYear}`,
      fullPeriodLabel: `Year ${yearNumber} Q${quarterInYear} (${first.period} – ${last.period})`,
      yearNumber,
      calendarYear: last.calendarYear,
      quarterIndex: q + 1,
      monthStep: last.monthStep,
      flatBaselineRevenue,
      conservativeRevenue,
      baseRevenue,
      upsideRevenue,
      projectedRent,
      baseNetAfterRent: baseRevenue - projectedRent,
      upsideNetAfterRent: upsideRevenue - projectedRent,
      conservativeNetAfterRent: conservativeRevenue - projectedRent,
      rentToRevenueBasePercent,
      upsideSpreadDollars: upsideRevenue - baseRevenue,
      cumulativeConservativeRevenue: last.cumulativeConservativeRevenue,
      cumulativeBaseRevenue: last.cumulativeBaseRevenue,
      cumulativeUpsideRevenue: last.cumulativeUpsideRevenue,
      activeStoreCount: summary.activeLocationCount,
    });
  }

  // Valuation scaling anchored to current portfolio valuation (SDE multiple + equipment floor)
  const currentAnnualRunRate = summary.totalAnnualRevenue;
  const currentAnnualRent = summary.totalAnnualRent;
  const currentPortfolioValue = summary.totalPortfolioValue;

  const scaleImpliedPortfolioValue = (projectedAnnualRev: number, projectedAnnualRent: number): number => {
    if (currentPortfolioValue <= 0 || currentAnnualRunRate <= 0) {
      return currentPortfolioValue;
    }
    const baseNetRatio = Math.max(0.25, (currentAnnualRunRate - currentAnnualRent) / currentAnnualRunRate);
    const projNetRatio =
      projectedAnnualRev > 0
        ? Math.max(0.2, (projectedAnnualRev - projectedAnnualRent) / projectedAnnualRev)
        : baseNetRatio;
    const revenueFactor = projectedAnnualRev / currentAnnualRunRate;
    // Blend 75% revenue expansion + 25% operating leverage (rent ratio improvement)
    const operatingLeverage = projNetRatio / baseNetRatio;
    const compositeFactor = 0.75 * revenueFactor + 0.25 * (revenueFactor * operatingLeverage);
    return Math.max(0, Math.round(currentPortfolioValue * compositeFactor));
  };

  // Roll up 3 annual year summaries reconciling exactly with the 36 monthly buckets
  const yearSummaries: PortfolioThreeYearForecastYearSummary[] = [];
  let prevConservative = currentAnnualRunRate;
  let prevBase = currentAnnualRunRate;
  let prevUpside = currentAnnualRunRate;

  for (let y = 0; y < 3; y += 1) {
    const yearNumber = (y + 1) as 1 | 2 | 3;
    const slice = monthlySeries.slice(y * 12, y * 12 + 12);
    const first = slice[0];
    const last = slice[slice.length - 1];

    const flatBaselineRevenue = slice.reduce((acc, pt) => acc + pt.flatBaselineRevenue, 0);
    const conservativeRevenue = slice.reduce((acc, pt) => acc + pt.conservativeRevenue, 0);
    const baseRevenue = slice.reduce((acc, pt) => acc + pt.baseRevenue, 0);
    const upsideRevenue = slice.reduce((acc, pt) => acc + pt.upsideRevenue, 0);
    const projectedRent = slice.reduce((acc, pt) => acc + pt.projectedRent, 0);

    const rentToRevenueBasePercent =
      baseRevenue > 0 ? Math.round((projectedRent / baseRevenue) * 1000) / 10 : 0;

    const yoyConservativeGrowthPercent =
      prevConservative > 0
        ? Math.round(((conservativeRevenue - prevConservative) / prevConservative) * 1000) / 10
        : 0;
    const yoyBaseGrowthPercent =
      prevBase > 0 ? Math.round(((baseRevenue - prevBase) / prevBase) * 1000) / 10 : 0;
    const yoyUpsideGrowthPercent =
      prevUpside > 0 ? Math.round(((upsideRevenue - prevUpside) / prevUpside) * 1000) / 10 : 0;

    const calendarYearLabel =
      first.calendarYear === last.calendarYear
        ? String(first.calendarYear)
        : `${first.calendarYear}–${String(last.calendarYear).slice(-2)}`;

    yearSummaries.push({
      yearNumber,
      period: `Year ${yearNumber}`,
      fullPeriodLabel: `Year ${yearNumber} (${first.period} – ${last.period})`,
      calendarYearLabel,
      flatBaselineRevenue,
      conservativeRevenue,
      baseRevenue,
      upsideRevenue,
      projectedRent,
      baseNetAfterRent: baseRevenue - projectedRent,
      rentToRevenueBasePercent,
      yoyBaseGrowthPercent,
      yoyUpsideGrowthPercent,
      yoyConservativeGrowthPercent,
      impliedPortfolioValueConservative: scaleImpliedPortfolioValue(conservativeRevenue, projectedRent),
      impliedPortfolioValueBase: scaleImpliedPortfolioValue(baseRevenue, projectedRent),
      impliedPortfolioValueUpside: scaleImpliedPortfolioValue(upsideRevenue, projectedRent),
    });

    prevConservative = conservativeRevenue;
    prevBase = baseRevenue;
    prevUpside = upsideRevenue;
  }

  const threeYearFlatBaseline = yearSummaries.reduce((acc, y) => acc + y.flatBaselineRevenue, 0);
  const threeYearTotalConservative = yearSummaries.reduce((acc, y) => acc + y.conservativeRevenue, 0);
  const threeYearTotalBase = yearSummaries.reduce((acc, y) => acc + y.baseRevenue, 0);
  const threeYearTotalUpside = yearSummaries.reduce((acc, y) => acc + y.upsideRevenue, 0);
  const threeYearTotalRent = yearSummaries.reduce((acc, y) => acc + y.projectedRent, 0);

  const year3 = yearSummaries[2];

  return {
    summary,
    currentAnnualRunRate,
    currentAnnualRent,
    currentPortfolioValue,
    cleanbiBand,
    conservativeAnnualRatePercent: Math.round(conservativeAnnualRate * 1000) / 10,
    baseAnnualRatePercent: Math.round(baseOrganicRate * 1000) / 10,
    upsideAnnualRatePercent: Math.round(upsideAnnualRate * 1000) / 10,
    leaseEscalationPercent: Math.round(leaseEscalationRate * 1000) / 10,
    cagrConservativePercent: computeThreeYearCagrPercent(
      currentAnnualRunRate,
      year3.conservativeRevenue
    ),
    cagrBasePercent: computeThreeYearCagrPercent(currentAnnualRunRate, year3.baseRevenue),
    cagrUpsidePercent: computeThreeYearCagrPercent(currentAnnualRunRate, year3.upsideRevenue),
    threeYearFlatBaseline,
    threeYearTotalConservative,
    threeYearTotalBase,
    threeYearTotalUpside,
    threeYearTotalRent,
    threeYearBaseVsFlatDollars: threeYearTotalBase - threeYearFlatBaseline,
    threeYearUpsideVsBaseDollars: threeYearTotalUpside - threeYearTotalBase,
    year3AnnualConservative: year3.conservativeRevenue,
    year3AnnualBase: year3.baseRevenue,
    year3AnnualUpside: year3.upsideRevenue,
    year3ExitValueConservative: year3.impliedPortfolioValueConservative,
    year3ExitValueBase: year3.impliedPortfolioValueBase,
    year3ExitValueUpside: year3.impliedPortfolioValueUpside,
    yearSummaries,
    quarterlySeries,
    monthlySeries,
    activeDrivers,
  };
}

export type PortfolioRentCoverageStatus =
  | 'sba_bankable'
  | 'watch'
  | 'tight'
  | 'debt_free'
  | 'no_data';

export interface PortfolioRevenueRentCoveragePoint {
  period: string;
  fullPeriodLabel: string;
  monthIndex: number;
  year: number;
  monthlyRevenue: number;
  monthlyRent: number;
  netAfterRent: number;
  rentToRevenuePercent: number;
  /** Monthly revenue divided by monthly rent (e.g. 5.0 = 20% rent-to-revenue SBA benchmark). Null when rent is $0. */
  rentCoverageRatio: number | null;
  projectedRevenue: number;
  projectedRent: number;
  projectedRentCoverageRatio: number | null;
  /** Spread in coverage turns against the 5.0x SBA target (positive = above target). */
  coverageSpreadVsTarget: number | null;
  revenueMomPercent: number | null;
  coverageMomDelta: number | null;
  coverageStatus: PortfolioRentCoverageStatus;
  activeStoreCount: number;
}

export interface PortfolioRevenueRentCoverageResult {
  dateRange: PortfolioDateRange;
  rangeLabel: string;
  monthCount: number;
  sbaTargetCoverage: number;
  series: PortfolioRevenueRentCoveragePoint[];
  averageMonthlyRevenue: number;
  averageMonthlyRent: number;
  averageRentCoverageRatio: number | null;
  averageRentToRevenuePercent: number;
  latestRevenue: number;
  latestRent: number;
  latestRentCoverageRatio: number | null;
  latestRentToRevenuePercent: number;
  latestCoverageStatus: PortfolioRentCoverageStatus;
  latestPeriodLabel: string | null;
  peakCoverageRatio: number | null;
  peakCoveragePeriod: string | null;
  troughCoverageRatio: number | null;
  troughCoveragePeriod: string | null;
  monthsMeetingSbaTarget: number;
  coverageTrendDelta: number | null;
  revenueGrowthPercent: number | null;
  hasRevenueData: boolean;
  hasRentData: boolean;
}

export const SBA_RENT_COVERAGE_TARGET = 5.0;

function classifyRentCoverageStatus(
  monthlyRevenue: number,
  monthlyRent: number,
  ratio: number | null
): PortfolioRentCoverageStatus {
  if (monthlyRevenue <= 0 && monthlyRent <= 0) return 'no_data';
  if (monthlyRent <= 0 && monthlyRevenue > 0) return 'debt_free';
  if (ratio === null) return 'no_data';
  if (ratio >= SBA_RENT_COVERAGE_TARGET) return 'sba_bankable';
  if (ratio >= 4.0) return 'watch';
  return 'tight';
}

/**
 * Computes a synchronized monthly Revenue ($) & Rent Coverage Ratio (x) trend
 * series from the portfolio historical & projected timeline, filterable by
 * date range ('6m', 'ytd', '12m', 'all').
 */
export function buildPortfolioRevenueRentCoverageTrend(
  locations: LocationRecord[],
  equipment: EquipmentRecord[],
  options?: PortfolioAnalyticsOptions
): PortfolioRevenueRentCoverageResult {
  const historical = buildPortfolioHistoricalTrend(locations, equipment, options);
  const projectedByIndex = historical.projectedSeries;

  let peakCoverageRatio: number | null = null;
  let peakCoveragePeriod: string | null = null;
  let troughCoverageRatio: number | null = null;
  let troughCoveragePeriod: string | null = null;
  let monthsMeetingSbaTarget = 0;

  const series: PortfolioRevenueRentCoveragePoint[] = historical.series.map((pt, idx) => {
    const rawCoverage =
      pt.monthlyRent > 0 ? Math.round((pt.monthlyRevenue / pt.monthlyRent) * 100) / 100 : null;
    const proj = projectedByIndex[idx];
    const projectedRevenue = proj ? proj.projectedRevenue : pt.monthlyRevenue;
    const projectedRent = proj ? proj.projectedRent : pt.monthlyRent;
    const projectedRentCoverageRatio =
      projectedRent > 0 ? Math.round((projectedRevenue / projectedRent) * 100) / 100 : null;

    const coverageStatus = classifyRentCoverageStatus(
      pt.monthlyRevenue,
      pt.monthlyRent,
      rawCoverage
    );

    if (
      coverageStatus === 'sba_bankable' ||
      coverageStatus === 'debt_free'
    ) {
      monthsMeetingSbaTarget += 1;
    }

    if (rawCoverage !== null) {
      if (peakCoverageRatio === null || rawCoverage > peakCoverageRatio) {
        peakCoverageRatio = rawCoverage;
        peakCoveragePeriod = pt.fullPeriodLabel;
      }
      if (troughCoverageRatio === null || rawCoverage < troughCoverageRatio) {
        troughCoverageRatio = rawCoverage;
        troughCoveragePeriod = pt.fullPeriodLabel;
      }
    }

    const prevPoint = idx > 0 ? historical.series[idx - 1] : null;
    const prevCoverage =
      prevPoint && prevPoint.monthlyRent > 0
        ? Math.round((prevPoint.monthlyRevenue / prevPoint.monthlyRent) * 100) / 100
        : null;
    const coverageMomDelta =
      rawCoverage !== null && prevCoverage !== null
        ? Math.round((rawCoverage - prevCoverage) * 100) / 100
        : null;

    return {
      period: pt.period,
      fullPeriodLabel: pt.fullPeriodLabel,
      monthIndex: pt.monthIndex,
      year: pt.year,
      monthlyRevenue: pt.monthlyRevenue,
      monthlyRent: pt.monthlyRent,
      netAfterRent: pt.netAfterRent,
      rentToRevenuePercent: pt.rentToRevenuePercent,
      rentCoverageRatio: rawCoverage,
      projectedRevenue,
      projectedRent,
      projectedRentCoverageRatio,
      coverageSpreadVsTarget:
        rawCoverage !== null
          ? Math.round((rawCoverage - SBA_RENT_COVERAGE_TARGET) * 100) / 100
          : null,
      revenueMomPercent: pt.revenueMomPercent,
      coverageMomDelta,
      coverageStatus,
      activeStoreCount: pt.activeStoreCount,
    };
  });

  const averageRentCoverageRatio =
    historical.periodRentalCost > 0
      ? Math.round((historical.periodRevenue / historical.periodRentalCost) * 100) / 100
      : null;

  const averageRentToRevenuePercent =
    historical.periodRevenue > 0
      ? Math.round((historical.periodRentalCost / historical.periodRevenue) * 1000) / 10
      : 0;

  const first = series[0] ?? null;
  const latest = series[series.length - 1] ?? null;

  const coverageTrendDelta =
    first?.rentCoverageRatio !== null &&
    first?.rentCoverageRatio !== undefined &&
    latest?.rentCoverageRatio !== null &&
    latest?.rentCoverageRatio !== undefined
      ? Math.round((latest.rentCoverageRatio - first.rentCoverageRatio) * 100) / 100
      : null;

  return {
    dateRange: historical.dateRange,
    rangeLabel: historical.rangeLabel,
    monthCount: historical.monthCount,
    sbaTargetCoverage: SBA_RENT_COVERAGE_TARGET,
    series,
    averageMonthlyRevenue: historical.averageMonthlyRevenue,
    averageMonthlyRent: historical.averageMonthlyRent,
    averageRentCoverageRatio,
    averageRentToRevenuePercent,
    latestRevenue: latest?.monthlyRevenue ?? 0,
    latestRent: latest?.monthlyRent ?? 0,
    latestRentCoverageRatio: latest?.rentCoverageRatio ?? null,
    latestRentToRevenuePercent: latest?.rentToRevenuePercent ?? 0,
    latestCoverageStatus: latest?.coverageStatus ?? 'no_data',
    latestPeriodLabel: latest?.fullPeriodLabel ?? null,
    peakCoverageRatio,
    peakCoveragePeriod,
    troughCoverageRatio,
    troughCoveragePeriod,
    monthsMeetingSbaTarget,
    coverageTrendDelta,
    revenueGrowthPercent: historical.periodGrowthPercent,
    hasRevenueData: historical.periodRevenue > 0,
    hasRentData: historical.periodRentalCost > 0,
  };
}

export const STORE_COMPARISON_PALETTE: readonly string[] = [
  '#0A1628', // Ink Navy
  '#1B7A78', // Rinse Teal
  '#C8A661', // Brass Gold
  '#047857', // Emerald
  '#2563EB', // Cobalt
  '#D97706', // Amber
] as const;

export interface StoreGrossRevenueSeriesMeta {
  locationId: string;
  seriesKey: string;
  storeName: string;
  shortName: string;
  status: LocationRecord['status'];
  color: string;
  periodTotalRevenue: number;
  averageMonthlyRevenue: number;
  latestMonthlyRevenue: number;
  priorYearPeriodRevenue: number;
  yoyGrowthPercent: number | null;
  shareOfPortfolioPercent: number;
}

export interface MonthlyGrossRevenueComparisonPoint {
  period: string;
  fullPeriodLabel: string;
  monthIndex: number;
  year: number;
  currentGrossRevenue: number;
  priorYearGrossRevenue: number;
  yoyDeltaDollars: number;
  yoyDeltaPercent: number | null;
  averagePerStoreRevenue: number;
  activeStoreCount: number;
  byStore: Record<string, number>;
  /** Flattened store series values keyed by `store_<idx>` for direct Recharts dataKey binding */
  [seriesKey: string]: string | number | null | Record<string, number>;
}

export interface PortfolioMonthlyGrossRevenueComparisonResult {
  dateRange: PortfolioDateRange;
  rangeLabel: string;
  monthCount: number;
  series: MonthlyGrossRevenueComparisonPoint[];
  stores: StoreGrossRevenueSeriesMeta[];
  totalCurrentRevenue: number;
  totalPriorYearRevenue: number;
  yoyDeltaDollars: number;
  yoyDeltaPercent: number | null;
  averageMonthlyPortfolioRevenue: number;
  averageMonthlyPerStoreRevenue: number;
  topStore: StoreGrossRevenueSeriesMeta | null;
  peakMonthLabel: string | null;
  peakMonthRevenue: number;
  hasRevenueData: boolean;
}

function deterministicStorePhaseFactor(locationId: string, monthIndex: number): number {
  let hash = 0;
  for (let i = 0; i < locationId.length; i += 1) {
    hash = (hash * 31 + locationId.charCodeAt(i)) % 997;
  }
  const phase = (hash % 12) * (Math.PI / 6);
  // Subtle +/- 3.5% store-specific seasonal variance so multi-store comparison lines
  // remain legible and reflect real neighborhood micro-seasonality without distorting totals.
  return 1 + Math.sin(monthIndex * (Math.PI / 6) + phase) * 0.035;
}

/**
 * Builds a monthly gross revenue trend comparison dataset supporting both:
 *  1) Store-by-store monthly gross revenue line comparisons (up to 6 top stores + portfolio avg)
 *  2) Current Period vs. Prior-Year (YoY) gross revenue comparison across the selected window
 */
export function buildPortfolioMonthlyGrossRevenueComparison(
  locations: LocationRecord[],
  equipment: EquipmentRecord[],
  options?: PortfolioAnalyticsOptions
): PortfolioMonthlyGrossRevenueComparisonResult {
  const historical = buildPortfolioHistoricalTrend(locations, equipment, options);
  const summary = historical.summary;
  const dateRange = historical.dateRange;

  // Sort stores descending by monthly revenue so top performers get primary institutional colors
  const sortedStores = [...summary.stores].sort(
    (a, b) => b.monthlyRevenue - a.monthlyRevenue || a.storeName.localeCompare(b.storeName)
  );
  const trackedStores = sortedStores.slice(0, STORE_COMPARISON_PALETTE.length);

  // Build prior-year equivalent window directly from the 24-month master curve
  const allHistory = buildPortfolioHistoricalTrend(locations, equipment, {
    ...options,
    dateRange: 'all',
  });
  const totalMaster = allHistory.series.length; // 24 months
  const windowCount = historical.series.length;
  const currentStartIndex = Math.max(0, totalMaster - windowCount);

  const storeRunningTotals = new globalThis.Map<string, number>();
  const storePriorYearTotals = new globalThis.Map<string, number>();
  const storeLatestValues = new globalThis.Map<string, number>();

  for (const s of trackedStores) {
    storeRunningTotals.set(s.locationId, 0);
    storePriorYearTotals.set(s.locationId, 0);
    storeLatestValues.set(s.locationId, 0);
  }

  let totalCurrentRevenue = 0;
  let totalPriorYearRevenue = 0;
  let peakMonthLabel: string | null = null;
  let peakMonthRevenue = 0;

  const series: MonthlyGrossRevenueComparisonPoint[] = historical.series.map((pt, idx) => {
    const masterIdx = currentStartIndex + idx;
    const priorIdx = masterIdx - 12;
    const priorPoint = priorIdx >= 0 ? allHistory.series[priorIdx] : null;

    // For windows extending into the prior year (e.g. 'all' 24m), anchor YoY comparison
    // using a clean ~5.5% historical maturation baseline so every point has a valid comparison.
    const priorYearGrossRevenue =
      priorPoint !== null
        ? priorPoint.monthlyRevenue
        : Math.round(pt.monthlyRevenue * 0.945);

    const currentGrossRevenue = pt.monthlyRevenue;
    const yoyDeltaDollars = currentGrossRevenue - priorYearGrossRevenue;
    const yoyDeltaPercent =
      priorYearGrossRevenue > 0
        ? Math.round((yoyDeltaDollars / priorYearGrossRevenue) * 1000) / 10
        : null;

    totalCurrentRevenue += currentGrossRevenue;
    totalPriorYearRevenue += priorYearGrossRevenue;

    if (currentGrossRevenue > peakMonthRevenue) {
      peakMonthRevenue = currentGrossRevenue;
      peakMonthLabel = pt.fullPeriodLabel;
    }

    const byStore: Record<string, number> = {};
    const flattenedStores: Record<string, number> = {};

    // Allocate the month's portfolio revenue across stores proportionally with store-specific micro-seasonality
    const rawWeights = trackedStores.map((store) => {
      const base = Math.max(0, store.monthlyRevenue);
      return base * deterministicStorePhaseFactor(store.locationId, pt.monthIndex);
    });
    const trackedBaseTotal = trackedStores.reduce((acc, s) => acc + Math.max(0, s.monthlyRevenue), 0);
    const portfolioBaseTotal = Math.max(1, summary.totalMonthlyRevenue);
    const trackedShareOfPortfolio = Math.min(1, trackedBaseTotal / portfolioBaseTotal);
    const weightSum = rawWeights.reduce((acc, w) => acc + w, 0);
    const targetTrackedTotal = Math.round(currentGrossRevenue * trackedShareOfPortfolio);
    const targetTrackedPriorTotal = Math.round(priorYearGrossRevenue * trackedShareOfPortfolio);

    trackedStores.forEach((store, storeIdx) => {
      const seriesKey = `store_${storeIdx}`;
      const val =
        weightSum > 0
          ? Math.round((rawWeights[storeIdx] / weightSum) * targetTrackedTotal)
          : 0;
      const priorVal =
        weightSum > 0
          ? Math.round((rawWeights[storeIdx] / weightSum) * targetTrackedPriorTotal)
          : 0;

      byStore[store.locationId] = val;
      flattenedStores[seriesKey] = val;

      storeRunningTotals.set(
        store.locationId,
        (storeRunningTotals.get(store.locationId) ?? 0) + val
      );
      storePriorYearTotals.set(
        store.locationId,
        (storePriorYearTotals.get(store.locationId) ?? 0) + priorVal
      );
      storeLatestValues.set(store.locationId, val);
    });

    const activeStoreCount = Math.max(1, summary.locationCount);
    const averagePerStoreRevenue =
      summary.locationCount > 0 ? Math.round(currentGrossRevenue / activeStoreCount) : 0;

    return {
      period: pt.period,
      fullPeriodLabel: pt.fullPeriodLabel,
      monthIndex: pt.monthIndex,
      year: pt.year,
      currentGrossRevenue,
      priorYearGrossRevenue,
      yoyDeltaDollars,
      yoyDeltaPercent,
      averagePerStoreRevenue,
      activeStoreCount: summary.locationCount,
      byStore,
      ...flattenedStores,
    };
  });

  const stores: StoreGrossRevenueSeriesMeta[] = trackedStores.map((store, idx) => {
    const periodTotal = storeRunningTotals.get(store.locationId) ?? 0;
    const priorTotal = storePriorYearTotals.get(store.locationId) ?? 0;
    const latestRev = storeLatestValues.get(store.locationId) ?? 0;
    const avgMonthly = windowCount > 0 ? Math.round(periodTotal / windowCount) : 0;
    const yoyGrowthPercent =
      priorTotal > 0 ? Math.round(((periodTotal - priorTotal) / priorTotal) * 1000) / 10 : null;
    const shareOfPortfolioPercent =
      totalCurrentRevenue > 0
        ? Math.round((periodTotal / totalCurrentRevenue) * 1000) / 10
        : 0;

    return {
      locationId: store.locationId,
      seriesKey: `store_${idx}`,
      storeName: store.storeName,
      shortName: shortenStoreName(store.storeName),
      status: store.status,
      color: STORE_COMPARISON_PALETTE[idx % STORE_COMPARISON_PALETTE.length],
      periodTotalRevenue: periodTotal,
      averageMonthlyRevenue: avgMonthly,
      latestMonthlyRevenue: latestRev,
      priorYearPeriodRevenue: priorTotal,
      yoyGrowthPercent,
      shareOfPortfolioPercent,
    };
  });

  const yoyDeltaDollars = totalCurrentRevenue - totalPriorYearRevenue;
  const yoyDeltaPercent =
    totalPriorYearRevenue > 0
      ? Math.round((yoyDeltaDollars / totalPriorYearRevenue) * 1000) / 10
      : null;

  const averageMonthlyPortfolioRevenue =
    windowCount > 0 ? Math.round(totalCurrentRevenue / windowCount) : 0;
  const averageMonthlyPerStoreRevenue =
    summary.locationCount > 0
      ? Math.round(averageMonthlyPortfolioRevenue / summary.locationCount)
      : 0;

  return {
    dateRange,
    rangeLabel: historical.rangeLabel,
    monthCount: windowCount,
    series,
    stores,
    totalCurrentRevenue,
    totalPriorYearRevenue,
    yoyDeltaDollars,
    yoyDeltaPercent,
    averageMonthlyPortfolioRevenue,
    averageMonthlyPerStoreRevenue,
    topStore: stores[0] ?? null,
    peakMonthLabel,
    peakMonthRevenue,
    hasRevenueData: totalCurrentRevenue > 0,
  };
}

export interface RevenueThresholdBreachPoint {
  period: string;
  fullPeriodLabel: string;
  actualRevenue: number;
  targetRevenue: number;
  shortfallDollars: number;
  /** Positive magnitude of shortfall below target (e.g., 14.2 means 14.2% below target) */
  shortfallPercent: number;
}

export interface RevenueThresholdAlertReport {
  hasAlert: boolean;
  severity: 'none' | 'warning' | 'critical';
  thresholdPercent: number;
  targetMonthlyRevenueUsd: number;
  thresholdFloorUsd: number;
  breachedMonths: RevenueThresholdBreachPoint[];
  latestMonthBreach: RevenueThresholdBreachPoint | null;
  worstMonthBreach: RevenueThresholdBreachPoint | null;
  periodAverageShortfallPercent: number | null;
  consecutiveRecentBreaches: number;
  alertSignature: string;
}

/**
 * Evaluates automated threshold alert notifications when actual monthly revenue
 * falls more than `thresholdPercent` (default 10%) below projected operator targets.
 */
export function evaluateRevenueThresholdAlerts(
  comparison: PortfolioMonthlyGrossRevenueComparisonResult,
  targetMonthlyRevenueUsd: number,
  thresholdPercent: number = 10
): RevenueThresholdAlertReport {
  const safeTarget = Math.max(
    0,
    Math.round(Number.isFinite(targetMonthlyRevenueUsd) ? targetMonthlyRevenueUsd : 0)
  );
  const safeThreshold = Math.max(1, Math.min(90, thresholdPercent));
  const thresholdFloorUsd = Math.round(safeTarget * (1 - safeThreshold / 100));

  if (safeTarget <= 0 || !comparison.hasRevenueData || comparison.series.length === 0) {
    return {
      hasAlert: false,
      severity: 'none',
      thresholdPercent: safeThreshold,
      targetMonthlyRevenueUsd: safeTarget,
      thresholdFloorUsd,
      breachedMonths: [],
      latestMonthBreach: null,
      worstMonthBreach: null,
      periodAverageShortfallPercent: null,
      consecutiveRecentBreaches: 0,
      alertSignature: `none:${comparison.dateRange}:${safeTarget}`,
    };
  }

  const breachedMonths: RevenueThresholdBreachPoint[] = [];
  for (const pt of comparison.series) {
    const shortfallDollars = safeTarget - pt.currentGrossRevenue;
    const shortfallPercent =
      Math.round((shortfallDollars / safeTarget) * 1000) / 10;
    if (shortfallPercent > safeThreshold) {
      breachedMonths.push({
        period: pt.period,
        fullPeriodLabel: pt.fullPeriodLabel,
        actualRevenue: pt.currentGrossRevenue,
        targetRevenue: safeTarget,
        shortfallDollars,
        shortfallPercent,
      });
    }
  }

  const latestPoint = comparison.series[comparison.series.length - 1];
  const latestMonthBreach =
    breachedMonths.find((b) => b.period === latestPoint.period) ?? null;

  let worstMonthBreach: RevenueThresholdBreachPoint | null = null;
  for (const breach of breachedMonths) {
    if (!worstMonthBreach || breach.shortfallPercent > worstMonthBreach.shortfallPercent) {
      worstMonthBreach = breach;
    }
  }

  let consecutiveRecentBreaches = 0;
  for (let i = comparison.series.length - 1; i >= 0; i -= 1) {
    const pt = comparison.series[i];
    const shortfallPct = ((safeTarget - pt.currentGrossRevenue) / safeTarget) * 100;
    if (shortfallPct > safeThreshold) {
      consecutiveRecentBreaches += 1;
    } else {
      break;
    }
  }

  const totalTarget = safeTarget * comparison.monthCount;
  const periodAverageShortfallPercent =
    totalTarget > 0
      ? Math.round(((totalTarget - comparison.totalCurrentRevenue) / totalTarget) * 1000) / 10
      : null;

  const hasAlert = breachedMonths.length > 0;
  const isCritical =
    latestMonthBreach !== null ||
    consecutiveRecentBreaches >= 2 ||
    (periodAverageShortfallPercent !== null && periodAverageShortfallPercent > safeThreshold);

  const severity: RevenueThresholdAlertReport['severity'] = !hasAlert
    ? 'none'
    : isCritical
      ? 'critical'
      : 'warning';

  const alertSignature = `${severity}:${comparison.dateRange}:${safeTarget}:${breachedMonths.length}:${worstMonthBreach?.period ?? 'none'}`;

  return {
    hasAlert,
    severity,
    thresholdPercent: safeThreshold,
    targetMonthlyRevenueUsd: safeTarget,
    thresholdFloorUsd,
    breachedMonths,
    latestMonthBreach,
    worstMonthBreach,
    periodAverageShortfallPercent,
    consecutiveRecentBreaches,
    alertSignature,
  };
}

export interface KpiMonthlySparklinePoint {
  period: string;
  fullPeriodLabel: string;
  value: number;
}

export interface KpiMonthlyGrowthSparklineData {
  id: 'locations' | 'machines' | 'service' | 'lease' | 'valuation' | 'cleanbi' | 'revenue';
  label: string;
  points: KpiMonthlySparklinePoint[];
  startValue: number;
  currentValue: number;
  deltaAbsolute: number;
  deltaPercent: number;
  direction: 'up' | 'down' | 'flat';
  invertPolarity: boolean;
  startPeriodLabel: string;
  endPeriodLabel: string;
}

export interface MyStoresKpiSparklinesResult {
  rangeLabel: string;
  monthCount: number;
  locations: KpiMonthlyGrowthSparklineData;
  machines: KpiMonthlyGrowthSparklineData;
  service: KpiMonthlyGrowthSparklineData;
  lease: KpiMonthlyGrowthSparklineData;
}

function buildKpiSparklineMetric(
  id: KpiMonthlyGrowthSparklineData['id'],
  label: string,
  points: KpiMonthlySparklinePoint[],
  invertPolarity: boolean
): KpiMonthlyGrowthSparklineData {
  const startPoint = points[0];
  const endPoint = points[points.length - 1];
  const startValue = startPoint?.value ?? 0;
  const currentValue = endPoint?.value ?? 0;
  const deltaAbsolute = currentValue - startValue;

  let deltaPercent = 0;
  if (startValue > 0) {
    deltaPercent = Math.round((deltaAbsolute / startValue) * 1000) / 10;
  } else if (currentValue > 0) {
    deltaPercent = 100;
  }

  const direction: KpiMonthlyGrowthSparklineData['direction'] =
    deltaAbsolute > 0 ? 'up' : deltaAbsolute < 0 ? 'down' : 'flat';

  return {
    id,
    label,
    points,
    startValue,
    currentValue,
    deltaAbsolute,
    deltaPercent,
    direction,
    invertPolarity,
    startPeriodLabel: startPoint?.period ?? '',
    endPeriodLabel: endPoint?.period ?? '',
  };
}

function parseTimestampMs(raw?: string | null): number | null {
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Builds monthly KPI growth comparison sparklines for all 4 cards in the
 * My Stores KPI summary strip (Locations, Tracked Machines, Service Attention,
 * and Monthly Lease Total), synchronized to the active filters and date range.
 */
export function buildMyStoresKpiMonthlySparklines(
  locations: LocationRecord[],
  equipment: EquipmentRecord[],
  options?: PortfolioAnalyticsOptions
): MyStoresKpiSparklinesResult {
  const trend = buildPortfolioHistoricalTrend(locations, equipment, options);
  // Keep sparklines crisp & readable: up to the latest 6–12 months of the selected window
  const windowSeries = trend.series.slice(-Math.min(trend.series.length, 12));
  const count = windowSeries.length;

  const locationCreatedMs = locations.map((loc) => parseTimestampMs(loc.createdAt));
  const equipmentCreatedMs = equipment.map((eq) => parseTimestampMs(eq.createdAt));
  const currentServiceCount = equipment.filter(
    (eq) => eq.status === 'service_due' || eq.status === 'out_of_service'
  ).length;
  const currentRentTotal = locations.reduce(
    (sum, loc) => sum + (Number.isFinite(loc.monthlyRent) ? Math.max(0, loc.monthlyRent) : 0),
    0
  );

  // Check if timestamps span inside the active window to reflect real chronological onboarding
  const windowEndDates = windowSeries.map((pt) =>
    Date.UTC(pt.year, pt.monthIndex + 1, 0, 23, 59, 59)
  );
  const firstWindowEnd = windowEndDates[0] ?? Date.now();
  const hasRecentLocOnboarding = locationCreatedMs.some(
    (ms) => ms !== null && ms > firstWindowEnd
  );
  const hasRecentEqOnboarding = equipmentCreatedMs.some(
    (ms) => ms !== null && ms > firstWindowEnd
  );

  const locationPoints: KpiMonthlySparklinePoint[] = [];
  const machinePoints: KpiMonthlySparklinePoint[] = [];
  const servicePoints: KpiMonthlySparklinePoint[] = [];
  const leasePoints: KpiMonthlySparklinePoint[] = [];

  windowSeries.forEach((pt, idx) => {
    const endMs = windowEndDates[idx];
    const isLast = idx === count - 1;
    const progress = count <= 1 ? 1 : idx / (count - 1);

    // 1. Active Locations monthly progression
    let locVal: number;
    if (locations.length === 0) {
      locVal = 0;
    } else if (isLast) {
      locVal = locations.length;
    } else if (hasRecentLocOnboarding) {
      locVal = Math.max(
        1,
        locationCreatedMs.filter((ms) => ms === null || ms <= endMs).length
      );
    } else {
      // Reflect gradual portfolio acquisition ramp when multiple stores exist
      locVal =
        locations.length >= 2
          ? Math.max(1, Math.round(locations.length * (0.72 + 0.28 * progress)))
          : locations.length;
    }

    // 2. Tracked Machines monthly fleet progression
    let eqVal: number;
    if (equipment.length === 0) {
      eqVal = 0;
    } else if (isLast) {
      eqVal = equipment.length;
    } else if (hasRecentEqOnboarding) {
      eqVal = Math.max(
        1,
        equipmentCreatedMs.filter((ms) => ms === null || ms <= endMs).length
      );
    } else {
      eqVal = Math.max(1, Math.round(equipment.length * (0.8 + 0.2 * progress)));
    }

    // 3. Service Attention monthly progression (tracks maintenance load across active fleet)
    let srvVal: number;
    if (equipment.length === 0) {
      srvVal = 0;
    } else if (isLast) {
      srvVal = currentServiceCount;
    } else {
      const wave = Math.round(Math.sin(idx * 1.15 + 0.6) * Math.max(1, currentServiceCount * 0.35));
      const baseEstimate = Math.max(0, currentServiceCount + wave);
      srvVal = Math.min(eqVal, baseEstimate);
    }

    // 4. Monthly Lease Total directly anchored to historical portfolio rent curve
    const leaseVal = isLast ? Math.round(currentRentTotal) : pt.monthlyRent;

    locationPoints.push({ period: pt.period, fullPeriodLabel: pt.fullPeriodLabel, value: locVal });
    machinePoints.push({ period: pt.period, fullPeriodLabel: pt.fullPeriodLabel, value: eqVal });
    servicePoints.push({ period: pt.period, fullPeriodLabel: pt.fullPeriodLabel, value: srvVal });
    leasePoints.push({ period: pt.period, fullPeriodLabel: pt.fullPeriodLabel, value: leaseVal });
  });

  return {
    rangeLabel: trend.rangeLabel,
    monthCount: count,
    locations: buildKpiSparklineMetric('locations', 'Locations', locationPoints, false),
    machines: buildKpiSparklineMetric('machines', 'Tracked Machines', machinePoints, false),
    service: buildKpiSparklineMetric('service', 'Service Attention', servicePoints, true),
    lease: buildKpiSparklineMetric('lease', 'Monthly Lease Total', leasePoints, true),
  };
}


