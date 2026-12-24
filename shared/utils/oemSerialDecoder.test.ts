import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeOemSerialNumber,
  extractSerialNumberFromOcrText,
  parseExplicitManufactureDateStamp,
} from './oemSerialDecoder.ts';

const REF_DATE = new Date('2026-12-15T00:00:00Z');

test('Alliance Laundry (Speed Queen / Huebsch / UniMac) YYMM serials decode with exact month and year', () => {
  const sq = decodeOemSerialNumber({
    serialNumber: '2110003250',
    brandId: 'speed_queen',
    referenceDate: REF_DATE,
  });
  assert.equal(sq.status, 'exact');
  assert.equal(sq.confidence, 'high');
  assert.equal(sq.manufactureYear, 2021);
  assert.equal(sq.manufactureMonth, 10);
  assert.equal(sq.manufactureLabel, 'October 2021');
  assert.equal(sq.ageYearsExact, 5.2);

  // Auto-detect on Huebsch / Alliance 10-digit serial
  const autoSq = decodeOemSerialNumber({
    serialNumber: '1805080016',
    brandId: 'auto',
    referenceDate: REF_DATE,
  });
  assert.equal(autoSq.status, 'exact');
  assert.equal(autoSq.manufactureYear, 2018);
  assert.equal(autoSq.manufactureMonth, 5);
  assert.equal(autoSq.suggestedBrandId, 'speed_queen');
});

test('Dexter serials NEVER fabricate a build date and return prefilled factory lookup mailto + field tips', () => {
  const dex = decodeOemSerialNumber({
    serialNumber: 'W1.482910',
    brandId: 'auto',
    modelHint: 'T-600',
    referenceDate: REF_DATE,
  });
  assert.equal(dex.status, 'factory_lookup_required');
  assert.equal(dex.brandMatched, 'Dexter Laundry');
  assert.equal(dex.manufactureYear, null);
  assert.ok(dex.factoryLookupMailto?.startsWith('mailto:partslookup@dexter.com?'));
  assert.ok(dex.factoryLookupMailto?.includes('W1.482910'));
  assert.ok(dex.fieldCheckTips.length >= 3);
});

test('Explicit rating-plate MFG DATE / DOM stamps override proprietary serials for any brand (including Dexter)', () => {
  const dexPlate = decodeOemSerialNumber({
    serialNumber: 'W1.482910',
    brandId: 'dexter',
    rawPlateText: 'DEXTER LAUNDRY INC.\nMODEL: T-600\nS/N: W1.482910\nMFG DATE: 04/2019',
    referenceDate: REF_DATE,
  });
  assert.equal(dexPlate.status, 'exact');
  assert.equal(dexPlate.explicitDateDetected, true);
  assert.equal(dexPlate.manufactureYear, 2019);
  assert.equal(dexPlate.manufactureMonth, 4);
  assert.equal(dexPlate.manufactureLabel, 'April 2019');
});

test('Maytag Commercial / Whirlpool post-2006 and pre-2006 serials decode accurately', () => {
  const post2006 = decodeOemSerialNumber({
    serialNumber: 'W11548291',
    brandId: 'maytag',
    referenceDate: REF_DATE,
  });
  assert.equal(post2006.status, 'exact');
  assert.equal(post2006.manufactureYear, 2011);
  assert.equal(post2006.manufactureWeek, 15);

  const modern2023 = decodeOemSerialNumber({
    serialNumber: 'CS C2409812'.replace(/\s+/g, ''),
    brandId: 'maytag',
    referenceDate: REF_DATE,
  });
  assert.equal(modern2023.status, 'exact');
  assert.equal(modern2023.manufactureYear, 2023);
  assert.equal(modern2023.manufactureWeek, 24);

  const legacy = decodeOemSerialNumber({
    serialNumber: '12345678EC',
    brandId: 'maytag',
    referenceDate: REF_DATE,
  });
  assert.equal(legacy.status, 'exact');
  assert.equal(legacy.manufactureYear, 2004);
  assert.equal(legacy.manufactureMonth, 2);
});

test('Electrolux / Wascomat and LG Commercial decode with honest decade candidates when 1-digit year is used', () => {
  const wasc = decodeOemSerialNumber({
    serialNumber: '4D72910421',
    brandId: 'wascomat',
    referenceDate: REF_DATE,
  });
  assert.equal(wasc.status, 'decade_candidate');
  assert.equal(wasc.manufactureWeek, 29);
  assert.ok(wasc.candidateYears.includes(2017));
  assert.ok(wasc.candidateYears.includes(2007));

  const lg = decodeOemSerialNumber({
    serialNumber: '205KW1234567',
    brandId: 'lg',
    referenceDate: REF_DATE,
  });
  assert.equal(lg.status, 'decade_candidate');
  assert.equal(lg.manufactureYear, 2022);
  assert.equal(lg.manufactureMonth, 5);
  assert.ok(lg.candidateYears.includes(2012));
});

test('OCR extraction finds labeled serial numbers and explicit date stamps from raw plate text', () => {
  const text = 'SPEED QUEEN COMMERCIAL\nMODEL: SC40BC2OU60001\nSERIAL NO: 1908044120\n208-240V 3PH';
  assert.equal(extractSerialNumberFromOcrText(text), '1908044120');

  const stamp = parseExplicitManufactureDateStamp('DOM: 2020-09 | INSPECTED OK', REF_DATE);
  assert.equal(stamp?.year, 2020);
  assert.equal(stamp?.month, 9);
});

const JAN_2026 = new Date('2026-01-15T00:00:00Z');

test('Future build dates are flagged as misreads, never reported as exact age-0 machines', () => {
  // Alliance YYMM serial dated December of the current year, read in January
  const alliance = decodeOemSerialNumber({
    serialNumber: '2612003250',
    brandId: 'speed_queen',
    referenceDate: JAN_2026,
  });
  assert.equal(alliance.status, 'unrecognized');
  assert.equal(alliance.manufactureYear, null);
  assert.equal(alliance.ageYearsExact, null);
  assert.match(alliance.manufactureLabel, /Future Build Date/);

  // Explicit future plate stamp
  assert.equal(parseExplicitManufactureDateStamp('MFG DATE: 12/2026', JAN_2026), null);
  const stamp = decodeOemSerialNumber({
    serialNumber: 'MFG DATE: 12/2026',
    brandId: 'continental_girbau',
    referenceDate: JAN_2026,
  });
  assert.equal(stamp.status, 'unrecognized');
  assert.equal(stamp.explicitDateDetected, true);
  assert.match(stamp.decodingRule, /after today/);

  // Electrolux YYYYWW week 52 read in January; Maytag year code F (2026) week 52
  const electrolux = decodeOemSerialNumber({
    serialNumber: '2026520015',
    brandId: 'electrolux',
    referenceDate: JAN_2026,
  });
  assert.equal(electrolux.status, 'unrecognized');
  assert.match(electrolux.manufactureLabel, /Future Build Date/);

  const maytag = decodeOemSerialNumber({
    serialNumber: 'CF521234',
    brandId: 'maytag',
    referenceDate: JAN_2026,
  });
  assert.equal(maytag.status, 'unrecognized');
  assert.match(maytag.manufactureLabel, /Future Build Date/);

  // Same serials decode normally once the reference date reaches them
  const later = decodeOemSerialNumber({
    serialNumber: '2612003250',
    brandId: 'speed_queen',
    referenceDate: REF_DATE,
  });
  assert.equal(later.status, 'exact');
  assert.equal(later.manufactureLabel, 'December 2026');
});

test('Single-digit year codes skip a current decade whose month/week has not happened yet', () => {
  // LG December code read in January 2026: most recent possible is Dec 2016
  const lg = decodeOemSerialNumber({
    serialNumber: '612KW1234567',
    brandId: 'lg',
    referenceDate: JAN_2026,
  });
  assert.equal(lg.status, 'decade_candidate');
  assert.equal(lg.manufactureYear, 2016);
  assert.ok(!lg.candidateYears.includes(2026));
});

test('Explicit stamp parsing handles full US dates and month names without misreading the day as a year', () => {
  assert.deepEqual(parseExplicitManufactureDateStamp('MFG DATE: 04/15/2019', REF_DATE), {
    year: 2019,
    month: 4,
    matchedToken: 'MFG DATE: 04/15/2019',
  });
  assert.equal(parseExplicitManufactureDateStamp('DOM: Apr 2019', REF_DATE)?.month, 4);
  assert.equal(parseExplicitManufactureDateStamp('DOM: September-2019', REF_DATE)?.month, 9);
  // Out-of-range full date must not collapse to MM/YY (Apr 2015)
  assert.equal(parseExplicitManufactureDateStamp('MFG DATE: 04/15/2099', REF_DATE), null);
  // A rebuild date is not a manufacture date
  assert.equal(parseExplicitManufactureDateStamp('REBUILT 04/2019', REF_DATE), null);
});

test('Dexter dotted serial routes to factory lookup even when another brand is selected', () => {
  const dex = decodeOemSerialNumber({
    serialNumber: 'W1.482910',
    brandId: 'speed_queen',
    referenceDate: REF_DATE,
  });
  assert.equal(dex.status, 'factory_lookup_required');
  assert.equal(dex.manufactureYear, null);
  assert.ok(dex.factoryLookupMailto?.startsWith('mailto:partslookup@dexter.com?'));
  assert.match(dex.decodingRule, /identifies this as Dexter/);
});

test('OCR extraction ignores plate headings and invalid inputs never throw', () => {
  assert.equal(
    extractSerialNumberFromOcrText('SERIAL NUMBER PLATE\nMODEL SC40BC2OU60001'),
    null
  );
  assert.equal(extractSerialNumberFromOcrText('S/N: 2110003250.'), '2110003250');
  const garbage = decodeOemSerialNumber({
    serialNumber: undefined as unknown as string,
    brandId: 'auto',
    referenceDate: new Date('not-a-date'),
  });
  assert.equal(garbage.status, 'unrecognized');
});
