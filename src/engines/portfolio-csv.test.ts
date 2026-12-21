import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLeaseScheduleExportCsv,
  buildPortfolioExportCsv,
  inspectCsvLocationColumns,
  LOCATION_CSV_TEMPLATE,
  normalizeLocationStatus,
  parseCsvRows,
  parseCurrencyNumber,
  parseLocationsCsv,
  sanitizeCsvCell,
  validateColumnMapping,
} from './portfolio-csv';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';

test('parseCsvRows handles BOM, CRLF, quoted commas, and escaped quotes', () => {
  const raw =
    '\uFEFF"Store Name",Address,Status,"Monthly Rent"\r\n' +
    '"Northside ""Mega"" Wash","410 Oak Ave, Suite B, Dallas, TX",active,"$4,250.50"\r\n';
  const rows = parseCsvRows(raw);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], ['Store Name', 'Address', 'Status', 'Monthly Rent']);
  assert.deepEqual(rows[1], [
    'Northside "Mega" Wash',
    '410 Oak Ave, Suite B, Dallas, TX',
    'active',
    '$4,250.50',
  ]);
});

test('normalizeLocationStatus maps valid variants and rejects unknown statuses', () => {
  assert.equal(normalizeLocationStatus(''), 'active');
  assert.equal(normalizeLocationStatus('In Setup'), 'setup');
  assert.equal(normalizeLocationStatus('buildout'), 'setup');
  assert.equal(normalizeLocationStatus('Maintenance'), 'maintenance');
  assert.equal(normalizeLocationStatus('closed_permanently'), null);
});

test('parseCurrencyNumber accepts formatted USD and rejects negative or over-ceiling rent', () => {
  assert.equal(parseCurrencyNumber('$3,500.75'), 3500.75);
  assert.equal(parseCurrencyNumber(''), 0);
  assert.equal(parseCurrencyNumber('-100'), null);
  assert.equal(parseCurrencyNumber('1000001'), null);
  assert.equal(parseCurrencyNumber('TBD'), null);
});

test('LOCATION_CSV_TEMPLATE round-trips cleanly with zero errors', () => {
  const result = parseLocationsCsv(LOCATION_CSV_TEMPLATE);
  assert.equal(result.validRows.length, 3);
  assert.equal(result.errorRows.length, 0);
  assert.equal(result.duplicateRows.length, 0);
  assert.equal(result.validRows[0].name, 'Midtown Express Wash');
  assert.equal(result.validRows[0].monthlyRent, 4200);
});

test('inspectCsvLocationColumns and custom mappingOverride map arbitrary headers cleanly', () => {
  const customCsv = [
    'Site Nickname,Physical Street,Monthly Overhead,Ops Stage',
    '"Southside Suds","900 S Lamar St, Dallas, TX","$5,400",setup',
  ].join('\n');

  const inspection = inspectCsvLocationColumns(customCsv);
  assert.deepEqual(inspection.headers, [
    'Site Nickname',
    'Physical Street',
    'Monthly Overhead',
    'Ops Stage',
  ]);
  assert.equal(inspection.dataRowCount, 1);

  const parsed = parseLocationsCsv(customCsv, [], {
    nameColumnIndex: 0,
    addressColumnIndex: 1,
    rentColumnIndex: 2,
    statusColumnIndex: 3,
  });
  assert.equal(parsed.errorRows.length, 0);
  assert.equal(parsed.validRows.length, 1);
  assert.deepEqual(parsed.validRows[0], {
    rowNumber: 2,
    name: 'Southside Suds',
    address: '900 S Lamar St, Dallas, TX',
    status: 'setup',
    monthlyRent: 5400,
  });
});

test('parseLocationsCsv flags duplicates and validation errors with 1-indexed CSV row numbers', () => {
  const existing: Pick<LocationRecord, 'name' | 'address'>[] = [
    { name: 'Existing Store', address: '100 Main St, Austin, TX' },
  ];
  const csv = [
    'location,street_address,store_status,monthly_lease',
    'Existing Store,100 Main St Austin TX,active,3000',
    '"Existing Store","100 Main St, Austin, TX",active,3000',
    '"","200 Pine St",active,2000',
    '"Bad Status Store","300 Elm St",sold,2000',
    '"Bad Rent Store","400 Maple St",setup,-250',
  ].join('\n');

  const result = parseLocationsCsv(csv, existing);
  assert.equal(result.validRows.length, 1);
  assert.equal(result.duplicateRows.length, 1);
  assert.equal(result.duplicateRows[0].rowNumber, 3);
  assert.equal(result.errorRows.length, 3);
  assert.deepEqual(
    result.errorRows.map((e) => e.rowNumber),
    [4, 5, 6]
  );
});

test('sanitizeCsvCell prevents formula injection and escapes commas/quotes', () => {
  assert.equal(sanitizeCsvCell('=cmd|"/C calc"!A0'), `"'=cmd|""/C calc""!A0"`);
  assert.equal(sanitizeCsvCell('+1+1'), "'+1+1");
  assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(sanitizeCsvCell('410 Oak Ave, Suite B'), '"410 Oak Ave, Suite B"');
});

test('buildPortfolioExportCsv exports locations and associated equipment with store context', () => {
  const locations: LocationRecord[] = [
    {
      id: 'loc-1',
      name: 'Midtown Express',
      address: '410 Oak Ave, Dallas, TX',
      status: 'active',
      monthlyRent: 4200,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
  ];
  const equipment: EquipmentRecord[] = [
    {
      id: 'eq-1',
      locationId: 'loc-1',
      label: 'Speed Queen SC40 #1',
      category: 'Washer',
      capacity: '40 lb',
      status: 'service_due',
      vendPrice: 6.5,
      createdAt: '2026-11-02T00:00:00.000Z',
    },
  ];

  const csv = buildPortfolioExportCsv(locations, equipment);
  const parsed = parseCsvRows(csv);
  assert.equal(parsed.length, 3);
  // Location row
  assert.equal(parsed[1][0], 'Location');
  assert.equal(parsed[1][1], 'Midtown Express');
  assert.equal(parsed[1][2], '410 Oak Ave, Dallas, TX');
  assert.equal(parsed[1][3], 'Active');
  assert.equal(parsed[1][4], '4200.00');
  assert.equal(parsed[1][5], '1');
  // Equipment row preserves store context without duplicating monthly rent
  assert.equal(parsed[2][0], 'Equipment');
  assert.equal(parsed[2][1], 'Midtown Express');
  assert.equal(parsed[2][2], '410 Oak Ave, Dallas, TX');
  assert.equal(parsed[2][4], '');
  assert.equal(parsed[2][6], 'Speed Queen SC40 #1');
  assert.equal(parsed[2][7], 'Washer');
  assert.equal(parsed[2][9], 'Service Due');
  assert.equal(parsed[2][10], '6.50');
});

test('inspectCsvLocationColumns extracts up to 3 non-empty sample values per column', () => {
  const inspection = inspectCsvLocationColumns(LOCATION_CSV_TEMPLATE);
  assert.equal(inspection.sampleValuesByColumn.length, 4);
  assert.deepEqual(inspection.sampleValuesByColumn[0], [
    'Midtown Express Wash',
    'Oak Cliff Coin & Wash-Dry-Fold',
    'Lakewood 24Hr Laundromat',
  ]);
  assert.deepEqual(inspection.sampleValuesByColumn[3], ['4200', '3650', '5100']);
});

test('validateColumnMapping checks required fields and detects duplicate column assignments', () => {
  const valid = validateColumnMapping(
    {
      nameColumnIndex: 0,
      addressColumnIndex: 1,
      statusColumnIndex: 2,
      rentColumnIndex: 3,
    },
    4
  );
  assert.equal(valid.isValid, true);
  assert.deepEqual(valid.missingRequiredFields, []);
  assert.deepEqual(valid.duplicateColumnConflicts, []);

  const missingAddress = validateColumnMapping(
    {
      nameColumnIndex: 0,
      addressColumnIndex: null,
      statusColumnIndex: null,
      rentColumnIndex: null,
    },
    4
  );
  assert.equal(missingAddress.isValid, false);
  assert.deepEqual(missingAddress.missingRequiredFields, ['address']);

  const requiredConflict = validateColumnMapping(
    {
      nameColumnIndex: 1,
      addressColumnIndex: 1,
      statusColumnIndex: 2,
      rentColumnIndex: null,
    },
    4
  );
  assert.equal(requiredConflict.isValid, false);
  assert.equal(requiredConflict.duplicateColumnConflicts.length, 1);
  assert.deepEqual(requiredConflict.duplicateColumnConflicts[0].fields, [
    'nameColumnIndex',
    'addressColumnIndex',
  ]);
});

test('buildLeaseScheduleExportCsv sorts by expiration urgency and exports landlord notes safely', () => {
  const referenceDate = '2026-06-01';
  const locations: LocationRecord[] = [
    {
      id: 'loc-unset',
      name: 'Cedar Park Unset',
      address: '100 Ranch Rd, Cedar Park, TX',
      status: 'setup',
      monthlyRent: 3100,
      leaseNotes: 'Pending final lease draft',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'loc-healthy',
      name: 'Plano Long Term',
      address: '820 Legacy Dr, Plano, TX',
      status: 'active',
      monthlyRent: 5400,
      leaseExpirationDate: '2029-06-01',
      leaseNotes: 'LL: Jane Doe (214-555-0101), 3% annual escalation; 2x5yr options',
      tags: ['Flagship', '24-Hour'],
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'loc-30d',
      name: 'Midtown Urgent 30d',
      address: '410 Oak Ave, Dallas, TX',
      status: 'active',
      monthlyRent: 4200,
      leaseExpirationDate: '2026-06-21',
      leaseNotes: '+1-214-555-0199 — Call Mike; 4% CPI cap\nNotice due 15 days prior',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'loc-expired',
      name: 'Oak Cliff Overdue',
      address: '900 Davis St, Dallas, TX',
      status: 'maintenance',
      monthlyRent: 3600,
      leaseExpirationDate: '2026-05-15',
      leaseNotes: '=HYPERLINK("http://evil") holdover 125% rent clause',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'loc-90d',
      name: 'Lakewood Warning 90d',
      address: '2100 Abrams Rd, Dallas, TX',
      status: 'active',
      monthlyRent: 4800,
      leaseExpirationDate: '2026-08-15',
      leaseNotes: 'Renewal option: 5yr at $5,050/mo, landlord Sarah Kim',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const csv = buildLeaseScheduleExportCsv(locations, referenceDate);
  const parsed = parseCsvRows(csv);

  assert.equal(parsed.length, 6);
  assert.deepEqual(parsed[0], [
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
  ]);

  // Verify urgency-first ordering: Expired -> <=30d -> <=90d -> Healthy -> Unset
  assert.deepEqual(
    parsed.slice(1).map((row) => row[10]),
    ['loc-expired', 'loc-30d', 'loc-90d', 'loc-healthy', 'loc-unset']
  );

  // Row 1: Expired + formula injection neutralized on negative daysRemaining & leaseNotes
  assert.equal(parsed[1][4], '2026-05-15');
  assert.equal(parsed[1][5], "'-17");
  assert.equal(parsed[1][6], 'Expired');
  assert.equal(parsed[1][8], `'=HYPERLINK("http://evil") holdover 125% rent clause`);

  // Row 2: Urgent <=30d + leading '+' phone number safely neutralized + newline preserved
  assert.equal(parsed[2][4], '2026-06-21');
  assert.equal(parsed[2][5], '20');
  assert.equal(parsed[2][6], 'Urgent (<=30d)');
  assert.equal(
    parsed[2][8],
    `'+1-214-555-0199 — Call Mike; 4% CPI cap\nNotice due 15 days prior`
  );

  // Row 3: Warning <=90d
  assert.equal(parsed[3][6], 'Warning (<=90d)');
  assert.equal(parsed[3][8], 'Renewal option: 5yr at $5,050/mo, landlord Sarah Kim');

  // Row 4: Healthy + serialized tags
  assert.equal(parsed[4][6], 'Healthy');
  assert.equal(parsed[4][9], 'Flagship; 24-Hour');

  // Row 5: Unset lease date still preserves escalation/draft notes
  assert.equal(parsed[5][4], '');
  assert.equal(parsed[5][5], '');
  assert.equal(parsed[5][6], 'Unset');
  assert.equal(parsed[5][8], 'Pending final lease draft');
});
