import type { EquipmentRecord, LocationRecord, LocationStatus } from '../types/washbiz';
import {
  getLeaseCountdownStatus,
  LEASE_IMMEDIATE_THRESHOLD_DAYS,
  type LeaseCountdownStatus,
} from './portfolio-lease';

export interface ParsedLocationImportRow {
  rowNumber: number;
  name: string;
  address: string;
  status: LocationStatus;
  monthlyRent: number;
}

export interface RejectedLocationImportRow {
  rowNumber: number;
  rawName: string;
  rawAddress: string;
  reason: string;
}

export interface LocationColumnMapping {
  nameColumnIndex: number | null;
  addressColumnIndex: number | null;
  statusColumnIndex: number | null;
  rentColumnIndex: number | null;
}

export type BulkImportStep = 'upload' | 'map' | 'review';

export interface CsvColumnInspectionResult {
  headers: string[];
  detectedMapping: LocationColumnMapping;
  dataRowCount: number;
  sampleValuesByColumn: string[][];
}

export interface DuplicateColumnConflict {
  columnIndex: number;
  fields: Array<keyof LocationColumnMapping>;
}

export interface ColumnMappingValidationResult {
  isValid: boolean;
  missingRequiredFields: Array<'name' | 'address'>;
  duplicateColumnConflicts: DuplicateColumnConflict[];
}

export interface CsvLocationImportResult {
  validRows: ParsedLocationImportRow[];
  duplicateRows: RejectedLocationImportRow[];
  errorRows: RejectedLocationImportRow[];
  totalDataRows: number;
}

export const LOCATION_CSV_TEMPLATE = [
  'Store Name,Address,Status,Monthly Rent',
  '"Midtown Express Wash","410 Oak Ave, Dallas, TX 75201",active,4200',
  '"Oak Cliff Coin & Wash-Dry-Fold","1820 W Jefferson Blvd, Dallas, TX 75208",setup,3650',
  '"Lakewood 24Hr Laundromat","6434 E Mockingbird Ln, Dallas, TX 75214",maintenance,5100',
].join('\n');

const FORMULA_INJECTION_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV DDE / Excel =cmd / +SUM attacks)
 * and applies RFC-4180 quoting.
 */
export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = FORMULA_INJECTION_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Full RFC-4180 CSV parser supporting UTF-8 BOM, CRLF/LF newlines, quoted cells,
 * embedded commas/newlines inside quotes, and escaped double-quotes ("").
 */
export function parseCsvRows(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  if (!cleaned.trim()) return [];

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];

    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField);
  if (currentRow.some((cell) => cell.trim() !== '')) {
    rows.push(currentRow);
  }

  return rows;
}

function normalizeHeaderKey(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

export function normalizeLocationStatus(raw: string): LocationStatus | null {
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!cleaned) return 'active';
  if (cleaned === 'active' || cleaned === 'open' || cleaned === 'operating') {
    return 'active';
  }
  if (
    cleaned === 'setup' ||
    cleaned === 'in_setup' ||
    cleaned === 'pending' ||
    cleaned === 'buildout'
  ) {
    return 'setup';
  }
  if (
    cleaned === 'maintenance' ||
    cleaned === 'service' ||
    cleaned === 'service_due' ||
    cleaned === 'retool' ||
    cleaned === 'repair'
  ) {
    return 'maintenance';
  }
  return null;
}

export function parseCurrencyNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const normalized = trimmed.replace(/[$,\s]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0 || value > 1_000_000) {
    return null;
  }
  return Math.round(value * 100) / 100;
}

function normalizeDedupeKey(name: string, address: string): string {
  return `${name.trim().toLowerCase().replace(/\s+/g, ' ')}|${address
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')}`;
}

const NAME_ALIASES = new Set([
  'name',
  'storename',
  'locationname',
  'location',
  'store',
  'title',
  'propertyname',
]);

const ADDRESS_ALIASES = new Set([
  'address',
  'streetaddress',
  'storeaddress',
  'locationaddress',
  'street',
  'fulladdress',
]);

const STATUS_ALIASES = new Set(['status', 'storestatus', 'locationstatus', 'state']);

const RENT_ALIASES = new Set([
  'monthlyrent',
  'rent',
  'monthlylease',
  'lease',
  'monthlyrentusd',
  'rentusd',
  'leaserate',
]);

function detectMappingFromHeaders(headers: string[]): LocationColumnMapping {
  const headerKeys = headers.map(normalizeHeaderKey);
  const nameIdx = headerKeys.findIndex((k) => NAME_ALIASES.has(k));
  const addressIdx = headerKeys.findIndex((k) => ADDRESS_ALIASES.has(k));
  const statusIdx = headerKeys.findIndex((k) => STATUS_ALIASES.has(k));
  const rentIdx = headerKeys.findIndex((k) => RENT_ALIASES.has(k));

  return {
    nameColumnIndex: nameIdx >= 0 ? nameIdx : null,
    addressColumnIndex: addressIdx >= 0 ? addressIdx : null,
    statusColumnIndex: statusIdx >= 0 ? statusIdx : null,
    rentColumnIndex: rentIdx >= 0 ? rentIdx : null,
  };
}

export function inspectCsvLocationColumns(csvText: string): CsvColumnInspectionResult {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) {
    return {
      headers: [],
      detectedMapping: {
        nameColumnIndex: null,
        addressColumnIndex: null,
        statusColumnIndex: null,
        rentColumnIndex: null,
      },
      dataRowCount: 0,
      sampleValuesByColumn: [],
    };
  }

  const headers = rows[0].map((header, idx) => header.trim() || `Column ${idx + 1}`);
  const sampleValuesByColumn: string[][] = headers.map((_, colIdx) => {
    const samples: string[] = [];
    for (let r = 1; r < rows.length && samples.length < 3; r += 1) {
      const cell = (rows[r][colIdx] ?? '').trim();
      if (cell) {
        samples.push(cell);
      }
    }
    return samples;
  });

  return {
    headers,
    detectedMapping: detectMappingFromHeaders(headers),
    dataRowCount: Math.max(0, rows.length - 1),
    sampleValuesByColumn,
  };
}

export function validateColumnMapping(
  mapping: LocationColumnMapping,
  headerCount: number
): ColumnMappingValidationResult {
  const isValidIdx = (idx: number | null): idx is number =>
    idx !== null && Number.isInteger(idx) && idx >= 0 && idx < headerCount;

  const missingRequiredFields: Array<'name' | 'address'> = [];
  if (!isValidIdx(mapping.nameColumnIndex)) {
    missingRequiredFields.push('name');
  }
  if (!isValidIdx(mapping.addressColumnIndex)) {
    missingRequiredFields.push('address');
  }

  const fieldsByColumn = new globalThis.Map<number, Array<keyof LocationColumnMapping>>();
  const entries: Array<[keyof LocationColumnMapping, number | null]> = [
    ['nameColumnIndex', mapping.nameColumnIndex],
    ['addressColumnIndex', mapping.addressColumnIndex],
    ['statusColumnIndex', mapping.statusColumnIndex],
    ['rentColumnIndex', mapping.rentColumnIndex],
  ];

  for (const [field, idx] of entries) {
    if (!isValidIdx(idx)) continue;
    const list = fieldsByColumn.get(idx) ?? [];
    list.push(field);
    fieldsByColumn.set(idx, list);
  }

  const duplicateColumnConflicts: DuplicateColumnConflict[] = [];
  for (const [columnIndex, fields] of fieldsByColumn.entries()) {
    if (fields.length > 1) {
      duplicateColumnConflicts.push({ columnIndex, fields });
    }
  }

  const hasRequiredConflict =
    isValidIdx(mapping.nameColumnIndex) &&
    isValidIdx(mapping.addressColumnIndex) &&
    mapping.nameColumnIndex === mapping.addressColumnIndex;

  return {
    isValid: missingRequiredFields.length === 0 && !hasRequiredConflict,
    missingRequiredFields,
    duplicateColumnConflicts,
  };
}

export function parseLocationsCsv(
  csvText: string,
  existingLocations: Pick<LocationRecord, 'name' | 'address'>[] = [],
  mappingOverride?: LocationColumnMapping
): CsvLocationImportResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return {
      validRows: [],
      duplicateRows: [],
      errorRows:
        rows.length === 1
          ? [
              {
                rowNumber: 1,
                rawName: '',
                rawAddress: '',
                reason: 'CSV file only contains a header row with no location records.',
              },
            ]
          : [],
      totalDataRows: 0,
    };
  }

  const mapping = mappingOverride ?? detectMappingFromHeaders(rows[0]);
  const { nameColumnIndex, addressColumnIndex, statusColumnIndex, rentColumnIndex } = mapping;

  if (nameColumnIndex === null || addressColumnIndex === null) {
    return {
      validRows: [],
      duplicateRows: [],
      errorRows: [
        {
          rowNumber: 1,
          rawName: '',
          rawAddress: '',
          reason:
            'Map both "Store Name" and "Address" columns to preview and import locations.',
        },
      ],
      totalDataRows: rows.length - 1,
    };
  }

  const seenKeys = new Set(
    existingLocations.map((loc) => normalizeDedupeKey(loc.name, loc.address))
  );

  const validRows: ParsedLocationImportRow[] = [];
  const duplicateRows: RejectedLocationImportRow[] = [];
  const errorRows: RejectedLocationImportRow[] = [];

  for (let idx = 1; idx < rows.length; idx += 1) {
    const row = rows[idx];
    const rowNumber = idx + 1;
    const rawName = (row[nameColumnIndex] ?? '').trim();
    const rawAddress = (row[addressColumnIndex] ?? '').trim();
    const rawStatus =
      statusColumnIndex !== null ? (row[statusColumnIndex] ?? '').trim() : '';
    const rawRent = rentColumnIndex !== null ? (row[rentColumnIndex] ?? '').trim() : '';

    if (!rawName) {
      errorRows.push({
        rowNumber,
        rawName,
        rawAddress,
        reason: 'Missing store name.',
      });
      continue;
    }

    if (rawName.length > 120) {
      errorRows.push({
        rowNumber,
        rawName: rawName.slice(0, 40),
        rawAddress,
        reason: 'Store name exceeds 120-character limit.',
      });
      continue;
    }

    if (!rawAddress) {
      errorRows.push({
        rowNumber,
        rawName,
        rawAddress,
        reason: 'Missing street address.',
      });
      continue;
    }

    if (rawAddress.length > 200) {
      errorRows.push({
        rowNumber,
        rawName,
        rawAddress: rawAddress.slice(0, 40),
        reason: 'Address exceeds 200-character limit.',
      });
      continue;
    }

    const parsedStatus = normalizeLocationStatus(rawStatus);
    if (!parsedStatus) {
      errorRows.push({
        rowNumber,
        rawName,
        rawAddress,
        reason: `Unrecognized status "${rawStatus}". Use active, setup, or maintenance.`,
      });
      continue;
    }

    const parsedRent = parseCurrencyNumber(rawRent);
    if (parsedRent === null) {
      errorRows.push({
        rowNumber,
        rawName,
        rawAddress,
        reason: `Invalid monthly rent "${rawRent}". Use a number between 0 and 1,000,000.`,
      });
      continue;
    }

    const dedupeKey = normalizeDedupeKey(rawName, rawAddress);
    if (seenKeys.has(dedupeKey)) {
      duplicateRows.push({
        rowNumber,
        rawName,
        rawAddress,
        reason: 'Duplicate store name and address already in portfolio or earlier in CSV.',
      });
      continue;
    }

    seenKeys.add(dedupeKey);
    validRows.push({
      rowNumber,
      name: rawName,
      address: rawAddress,
      status: parsedStatus,
      monthlyRent: parsedRent,
    });
  }

  return {
    validRows,
    duplicateRows,
    errorRows,
    totalDataRows: rows.length - 1,
  };
}

const LOCATION_STATUS_EXPORT_LABELS: Record<LocationStatus, string> = {
  active: 'Active',
  setup: 'In Setup',
  maintenance: 'Maintenance',
};

const EQUIPMENT_STATUS_EXPORT_LABELS: Record<EquipmentRecord['status'], string> = {
  operational: 'Operational',
  service_due: 'Service Due',
  out_of_service: 'Out of Service',
};

/**
 * Serializes the entire 'My Stores' inventory (Locations & associated Equipment)
 * into a unified, Excel-safe UTF-8 CSV file.
 */
export function buildPortfolioExportCsv(
  locations: LocationRecord[],
  equipment: EquipmentRecord[],
  allLocationsForLookup: LocationRecord[] = locations
): string {
  const locationsById = new globalThis.Map<string, LocationRecord>(
    allLocationsForLookup.map((loc) => [loc.id, loc])
  );
  const equipmentCountByLocationId = new globalThis.Map<string, number>();
  for (const eq of equipment) {
    if (!eq.locationId) continue;
    equipmentCountByLocationId.set(
      eq.locationId,
      (equipmentCountByLocationId.get(eq.locationId) ?? 0) + 1
    );
  }

  const header = [
    'Record Type',
    'Store Name',
    'Address',
    'Store Status',
    'Monthly Rent (USD)',
    'Associated Equipment Count',
    'Unit Label',
    'Equipment Category',
    'Capacity / Spec',
    'Equipment Status',
    'Vend Price (USD)',
    'Created At',
    'Record ID',
    'Lease Expiration',
  ];

  const lines: string[] = [header.map(sanitizeCsvCell).join(',')];

  for (const loc of locations) {
    lines.push(
      [
        'Location',
        loc.name,
        loc.address,
        LOCATION_STATUS_EXPORT_LABELS[loc.status] ?? loc.status,
        loc.monthlyRent.toFixed(2),
        String(equipmentCountByLocationId.get(loc.id) ?? 0),
        '',
        '',
        '',
        '',
        '',
        loc.createdAt,
        loc.id,
        loc.leaseExpirationDate ?? '',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }

  for (const eq of equipment) {
    const parentLoc = eq.locationId ? locationsById.get(eq.locationId) : undefined;
    lines.push(
      [
        'Equipment',
        parentLoc?.name ?? 'Unassigned',
        parentLoc?.address ?? '',
        parentLoc ? LOCATION_STATUS_EXPORT_LABELS[parentLoc.status] ?? parentLoc.status : '',
        '',
        '',
        eq.label,
        eq.category,
        eq.capacity,
        EQUIPMENT_STATUS_EXPORT_LABELS[eq.status] ?? eq.status,
        eq.vendPrice.toFixed(2),
        eq.createdAt,
        eq.id,
        '',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }

  return lines.join('\r\n');
}

function formatLeaseUrgencyExportLabel(countdown: LeaseCountdownStatus): string {
  if (countdown.urgency === 'unset') return 'Unset';
  if (countdown.urgency === 'expired') return 'Expired';
  if (
    countdown.daysRemaining !== null &&
    countdown.daysRemaining <= LEASE_IMMEDIATE_THRESHOLD_DAYS
  ) {
    return 'Urgent (<=30d)';
  }
  if (countdown.urgency === 'critical') return 'Warning (<=90d)';
  if (countdown.urgency === 'warning') return 'Upcoming (<=180d)';
  if (countdown.urgency === 'upcoming') return 'Within 12 mo';
  return 'Healthy';
}

/**
 * Exports all store lease expiration dates, countdown urgency tiers, landlord contact
 * details, and escalation notes into an urgency-sorted, Excel-safe UTF-8 CSV report.
 * Expired and soonest-expiring leases appear first; locations without a lease date appear last.
 */
export function buildLeaseScheduleExportCsv(
  locations: readonly LocationRecord[],
  referenceDate?: Date | string
): string {
  const header = [
    'Store Name',
    'Address',
    'Store Status',
    'Monthly Rent (USD)',
    'Lease Expiration Date',
    'Days Remaining',
    'Renewal Urgency',
    'Countdown Summary',
    'Landlord Contact & Escalation Notes',
    'Store Tags',
    'Record ID',
  ];

  const rowsWithCountdown = locations.map((loc) => ({
    loc,
    countdown: getLeaseCountdownStatus(loc.leaseExpirationDate, referenceDate),
  }));

  rowsWithCountdown.sort((a, b) => {
    const aDays = a.countdown.daysRemaining ?? Number.POSITIVE_INFINITY;
    const bDays = b.countdown.daysRemaining ?? Number.POSITIVE_INFINITY;
    if (aDays !== bDays) return aDays - bDays;
    return a.loc.name.localeCompare(b.loc.name, undefined, { sensitivity: 'base' });
  });

  const lines: string[] = [header.map(sanitizeCsvCell).join(',')];

  for (const { loc, countdown } of rowsWithCountdown) {
    const safeRent = Number.isFinite(loc.monthlyRent) ? loc.monthlyRent : 0;
    lines.push(
      [
        loc.name,
        loc.address,
        LOCATION_STATUS_EXPORT_LABELS[loc.status] ?? loc.status,
        safeRent.toFixed(2),
        countdown.leaseExpirationDate ?? '',
        countdown.daysRemaining !== null ? String(countdown.daysRemaining) : '',
        formatLeaseUrgencyExportLabel(countdown),
        countdown.shortLabel,
        loc.leaseNotes ?? '',
        (loc.tags ?? []).join('; '),
        loc.id,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }

  return lines.join('\r\n');
}
