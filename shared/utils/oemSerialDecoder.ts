/**
 * Deterministic Commercial Laundry OEM Serial-Number & Data-Plate Date Decoder.
 *
 * Shared cleanly between browser (instant offline decoding, zero sign-in) and server
 * (automatically verifies Gemini Vision OCR text so AI never guesses build dates).
 *
 * Zero-BS Policy:
 * - Decodes published OEM serial date formats deterministically (Alliance Laundry Systems:
 *   Speed Queen / Huebsch / UniMac / IPSO / Primus; Maytag Commercial / Whirlpool;
 *   Electrolux Professional / Wascomat; LG Commercial; ADC).
 * - Parses explicit MFG DATE / DOM stamps printed on any manufacturer's rating plate.
 * - For proprietary factory-logged serials (Dexter Laundry, Continental Girbau when no
 *   explicit MFG date stamp is present), NEVER fabricates a build year—instead returns
 *   actionable factory lookup links (e.g. prefilled partslookup@dexter.com) and exact
 *   on-site component date-code checks.
 */

export type SerialDecoderBrandId =
  | 'auto'
  | 'speed_queen'
  | 'dexter'
  | 'continental_girbau'
  | 'huebsch'
  | 'alliance'
  | 'unimac'
  | 'wascomat'
  | 'electrolux'
  | 'maytag'
  | 'lg'
  | 'adc'
  | 'other';

export type SerialDecodeStatus =
  | 'exact'
  | 'decade_candidate'
  | 'factory_lookup_required'
  | 'unrecognized';

export interface SerialDecodeResult {
  status: SerialDecodeStatus;
  confidence: 'high' | 'medium' | 'low';
  brandMatched: string;
  suggestedBrandId: Exclude<SerialDecoderBrandId, 'auto' | 'adc'> | null;
  normalizedSerial: string;
  manufactureYear: number | null;
  manufactureMonth: number | null;
  manufactureWeek: number | null;
  manufactureLabel: string;
  ageYearsExact: number | null;
  ageYearsRounded: number | null;
  candidateYears: number[];
  decodingRule: string;
  fieldCheckTips: string[];
  factoryLookupMailto: string | null;
  factoryLookupLabel: string | null;
  explicitDateDetected: boolean;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const ALLIANCE_BRANDS = new Set<SerialDecoderBrandId>([
  'speed_queen',
  'huebsch',
  'alliance',
  'unimac',
]);

// Whirlpool / Post-2006 Maytag Commercial year code mapping
const WHIRLPOOL_YEAR_MAP: Readonly<Record<string, number>> = {
  '0': 2010,
  '1': 2011,
  '2': 2012,
  '3': 2013,
  '4': 2014,
  '5': 2015,
  '6': 2016,
  '7': 2017,
  '8': 2018,
  '9': 2019,
  X: 2020,
  A: 2021,
  B: 2022,
  C: 2023,
  D: 2024,
  E: 2025,
  F: 2026,
  G: 2027,
  // Legacy pre-2010 Whirlpool commercial letters
  M: 2002,
  P: 2003,
  R: 2004,
  S: 2005,
  T: 2006,
  U: 2007,
  W: 2008,
  Y: 2009,
};

// Pre-2006 Legacy Maytag 2-letter suffix (Year letter + Month letter)
const LEGACY_MAYTAG_YEAR_MAP: Readonly<Record<string, number>> = {
  W: 1999,
  Y: 2000,
  Z: 2001,
  A: 2002,
  C: 2003,
  E: 2004,
  G: 2005,
  J: 2006,
};

const LEGACY_MAYTAG_MONTH_MAP: Readonly<Record<string, number>> = {
  A: 1,
  B: 1,
  C: 2,
  D: 2,
  E: 3,
  F: 3,
  G: 4,
  H: 4,
  J: 5,
  K: 5,
  L: 6,
  M: 6,
  N: 7,
  P: 7,
  Q: 8,
  R: 8,
  S: 9,
  T: 9,
  U: 10,
  V: 10,
  W: 11,
  X: 11,
  Y: 12,
  Z: 12,
};

function computeAgeFromYearMonth(
  year: number,
  month: number | null,
  week: number | null,
  referenceDate: Date
): { exact: number; rounded: number } {
  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const effectiveMonth =
    month ?? (week ? Math.min(12, Math.max(1, Math.ceil((week / 52) * 12))) : 6);
  const diffMonths = Math.max(0, (refYear - year) * 12 + (refMonth - effectiveMonth));
  const exact = Number((diffMonths / 12).toFixed(1));
  const rounded = Math.max(0, Math.round(diffMonths / 12));
  return { exact, rounded };
}

function sanitizeReferenceDate(referenceDate: Date | undefined): Date {
  return referenceDate instanceof Date && Number.isFinite(referenceDate.getTime())
    ? referenceDate
    : new Date();
}

/** Approximate current production week (1-53); OEM week numbering varies by a week. */
function currentWeekApprox(referenceDate: Date): number {
  const start = Date.UTC(referenceDate.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((referenceDate.getTime() - start) / 86_400_000);
  return Math.min(53, Math.floor(dayOfYear / 7) + 1);
}

/**
 * True when a decoded build date is still in the future at the reference date.
 * A future plate/serial date is a misread (or a wrong device clock), never an
 * age-0 machine, so callers must flag it instead of reporting "exact".
 * Week codes get a one-week tolerance for OEM week-numbering differences.
 */
function isFutureBuildDate(
  year: number,
  month: number | null,
  week: number | null,
  referenceDate: Date
): boolean {
  const refYear = referenceDate.getUTCFullYear();
  if (year > refYear) return true;
  if (year < refYear) return false;
  if (month !== null) return month > referenceDate.getUTCMonth() + 1;
  if (week !== null) return week > currentWeekApprox(referenceDate) + 1;
  return false;
}

function buildCandidateYearsForSingleDigit(
  yearDigit: number,
  referenceDate: Date,
  month: number | null = null,
  week: number | null = null
): number[] {
  const currentYear = referenceDate.getUTCFullYear();
  const candidates: number[] = [];
  for (const baseDecade of [2020, 2010, 2000, 1990]) {
    const y = baseDecade + yearDigit;
    // Exclude the current decade when its month/week has not happened yet:
    // e.g. a December code read in January belongs to the prior decade.
    if (y <= currentYear && y >= 1995 && !isFutureBuildDate(y, month, week, referenceDate)) {
      candidates.push(y);
    }
  }
  return candidates;
}

function expandTwoDigitYear(yy: number, referenceDate: Date): number | null {
  const currentYear = referenceDate.getUTCFullYear();
  const currentTwoDigit = currentYear % 100;
  if (yy >= 0 && yy <= currentTwoDigit) {
    return 2000 + yy;
  }
  if (yy >= 85 && yy <= 99) {
    return 1900 + yy;
  }
  return null;
}

function formatBrandDisplay(brandId: SerialDecoderBrandId | null | undefined): string {
  switch (brandId) {
    case 'speed_queen':
      return 'Speed Queen (Alliance)';
    case 'huebsch':
      return 'Huebsch (Alliance)';
    case 'unimac':
      return 'UniMac (Alliance)';
    case 'alliance':
      return 'Alliance / IPSO / Primus';
    case 'dexter':
      return 'Dexter Laundry';
    case 'continental_girbau':
      return 'Continental Girbau';
    case 'wascomat':
      return 'Wascomat';
    case 'electrolux':
      return 'Electrolux Professional';
    case 'maytag':
      return 'Maytag Commercial / Whirlpool';
    case 'lg':
      return 'LG Commercial';
    case 'adc':
      return 'ADC (American Dryer Corp.)';
    default:
      return 'Commercial Laundry Unit';
  }
}

function buildDexterMailto(serial: string, model?: string | null): string {
  const subject = encodeURIComponent(
    `Manufacture Date Lookup — ${model ? `Model ${model} / ` : ''}Serial ${serial || '[Serial]'}`
  );
  const body = encodeURIComponent(
    `Hello Dexter Parts & Technical Support,\n\nCould you please confirm the original manufacture date for this commercial unit?\n\nModel Number: ${model || '(see attached plate)'}\nSerial Number: ${serial || '(enter serial)'}\n\nThank you!`
  );
  return `mailto:partslookup@dexter.com?subject=${subject}&body=${body}`;
}

/**
 * Extracts a likely serial number from raw Gemini Vision OCR or pasted data-plate text.
 */
export function extractSerialNumberFromOcrText(rawText: string): string | null {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;

  // 1. Explicit labeled serial number: "S/N: 2110003250", "SERIAL NO. W1.482910", "SER # 1805080016"
  // The captured token must contain a digit so plate headings such as
  // "SERIAL NUMBER PLATE" do not yield the word "NUMBER" as a serial.
  const labeledMatch = rawText.match(
    /(?:serial\s*(?:no\.?|number|#)?|s\/n|ser\.?\s*(?:no\.?|#)?)\s*[:#\-]?\s*([A-Z0-9][A-Z0-9.\-]{5,18})/i
  );
  if (labeledMatch?.[1] && /\d/.test(labeledMatch[1])) {
    return labeledMatch[1].trim().toUpperCase().replace(/[.\-]+$/, '');
  }

  // 2. Dexter dotted serial prefix anywhere in OCR text (e.g. W1.482910 or D1.293841)
  const dexterMatch = rawText.match(/\b([WD][1-9]\.[0-9A-Z]{4,12})\b/i);
  if (dexterMatch?.[1]) {
    return dexterMatch[1].trim().toUpperCase();
  }

  // 3. Standalone 10-digit Alliance numeric serial (starting with plausible YYMM)
  const allianceMatch = rawText.match(/\b((?:9[0-9]|[012][0-9])(?:0[1-9]|1[0-2])\d{6})\b/);
  if (allianceMatch?.[1]) {
    return allianceMatch[1];
  }

  return null;
}

interface ExplicitStamp {
  year: number;
  month: number | null;
  matchedToken: string;
  future: boolean;
}

const MONTH_NAME_TO_NUMBER: Readonly<Record<string, number>> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/**
 * Parses explicit manufacture date stamps printed on commercial data plates:
 * e.g. "MFG DATE: 04/2019", "DOM 2021-10", "DATE OF MFG: 11-18", "BUILT 03/2022",
 * "MFG DATE: 04/15/2019", "DOM: Apr 2019".
 *
 * A stamp dated after the reference date returns null here (it is a misread
 * plate or a wrong device clock, not a brand-new machine); the decoder uses
 * the internal variant to surface that future date explicitly.
 */
function parseExplicitStampInternal(
  rawText: string,
  referenceDate: Date
): ExplicitStamp | null {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  const refDate = sanitizeReferenceDate(referenceDate);
  // Word boundary keeps "REBUILT 04/2019" (a rebuild date) from matching "built".
  const label = String.raw`\b(?:mfg\.?\s*date|date\s*of\s*mfg\.?|mfd(?![a-z])|dom(?![a-z])|manufactur(?:ed|e)\s*date|built)`;
  const yearPat = String.raw`(?:19|20)\d\d`;

  const finish = (year: number, month: number | null, token: string): ExplicitStamp | null => {
    if (year < 1990 || (month !== null && (month < 1 || month > 12))) return null;
    return {
      year,
      month,
      matchedToken: token.trim(),
      future: isFutureBuildDate(year, month, null, refDate),
    };
  };

  // Pattern A: "MFG DATE: YYYY-MM" / "DOM: 2021/10" / full ISO "2021-10-15"
  const isoLabeled = rawText.match(
    new RegExp(`${label}\\s*[:#\\-]?\\s*((${yearPat})[-\/](0?[1-9]|1[0-2]))(?:[-\/](?:0?[1-9]|[12]\\d|3[01]))?\\b`, 'i')
  );
  if (isoLabeled) return finish(Number(isoLabeled[2]), Number(isoLabeled[3]), isoLabeled[0]);

  // Pattern B: full US date "MFG DATE: 04/15/2019" — must run before MM/YY,
  // which would otherwise misread the day "15" as the year 2015.
  const usFullLabeled = rawText.match(
    new RegExp(`${label}\\s*[:#\\-]?\\s*((0?[1-9]|1[0-2])[-\/](?:0?[1-9]|[12]\\d|3[01])[-\/]((${yearPat})))\\b`, 'i')
  );
  if (usFullLabeled) return finish(Number(usFullLabeled[3]), Number(usFullLabeled[2]), usFullLabeled[0]);

  // Pattern C: "MFG DATE: MM/YYYY" or "DOM: 04-2019"
  const usLabeled = rawText.match(
    new RegExp(`${label}\\s*[:#\\-]?\\s*((0?[1-9]|1[0-2])[-\/]((${yearPat})))\\b`, 'i')
  );
  if (usLabeled) return finish(Number(usLabeled[3]), Number(usLabeled[2]), usLabeled[0]);

  // Pattern D: "MFG DATE: Apr 2019" / "DOM: September-2019"
  const monthNameLabeled = rawText.match(
    new RegExp(
      `${label}\\s*[:#\\-]?\\s*((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?[\\s\\-/]+(${yearPat}))\\b`,
      'i'
    )
  );
  if (monthNameLabeled) {
    return finish(
      Number(monthNameLabeled[3]),
      MONTH_NAME_TO_NUMBER[monthNameLabeled[2].toLowerCase()],
      monthNameLabeled[0]
    );
  }

  // Pattern E: "MFG DATE: MM/YY" or "DOM 11-18". The trailing lookahead stops
  // a full date with an out-of-range year ("04/15/2099") parsing as MM/YY.
  const shortUsLabeled = rawText.match(
    new RegExp(`${label}\\s*[:#\\-]?\\s*((0?[1-9]|1[0-2])[-\/](\\d{2}))(?![-\/]\\d)`, 'i')
  );
  if (shortUsLabeled) {
    const expanded = expandTwoDigitYear(Number(shortUsLabeled[3]), refDate);
    if (expanded) return finish(expanded, Number(shortUsLabeled[2]), shortUsLabeled[0]);
    return null;
  }

  // Pattern F: "MFG DATE: 2019" (year only)
  const yearOnlyLabeled = rawText.match(
    new RegExp(`${label}\\s*[:#\\-]?\\s*(${yearPat})\\b`, 'i')
  );
  if (yearOnlyLabeled) return finish(Number(yearOnlyLabeled[1]), null, yearOnlyLabeled[0]);

  return null;
}

export function parseExplicitManufactureDateStamp(
  rawText: string,
  referenceDate: Date = new Date()
): { year: number; month: number | null; matchedToken: string } | null {
  const stamp = parseExplicitStampInternal(rawText, referenceDate);
  if (!stamp || stamp.future) return null;
  return { year: stamp.year, month: stamp.month, matchedToken: stamp.matchedToken };
}

export interface DecodeOemSerialParams {
  serialNumber: string;
  brandId?: SerialDecoderBrandId | null;
  modelHint?: string | null;
  rawPlateText?: string | null;
  referenceDate?: Date;
}

/**
 * Decodes commercial laundry manufacture year & age deterministically.
 */
export function decodeOemSerialNumber(params: DecodeOemSerialParams): SerialDecodeResult {
  const refDate = sanitizeReferenceDate(params?.referenceDate);
  const requestedBrand: SerialDecoderBrandId = params?.brandId ?? 'auto';
  // OCR / JSON callers can hand us non-strings at runtime; coerce, never throw.
  const serialText = typeof params?.serialNumber === 'string' ? params.serialNumber : '';
  const plateText = typeof params?.rawPlateText === 'string' ? params.rawPlateText : '';
  const modelHint = typeof params?.modelHint === 'string' ? params.modelHint : null;
  const rawCombinedText = [plateText, serialText].join('\n');

  const cleanedSerial = serialText.trim().toUpperCase().replace(/\s+/g, '');
  const extractedFromPlate =
    cleanedSerial || extractSerialNumberFromOcrText(plateText) || '';

  const futureDateResult = (
    brandMatched: string,
    suggestedBrandId: SerialDecodeResult['suggestedBrandId'],
    decodedLabel: string,
    detail: string
  ): SerialDecodeResult => ({
    status: 'unrecognized',
    confidence: 'low',
    brandMatched,
    suggestedBrandId,
    normalizedSerial: extractedFromPlate,
    manufactureYear: null,
    manufactureMonth: null,
    manufactureWeek: null,
    manufactureLabel: `Future Build Date (${decodedLabel}) — Re-Read the Plate`,
    ageYearsExact: null,
    ageYearsRounded: null,
    candidateYears: [],
    decodingRule: `${detail} That date is after today (${refDate.toISOString().slice(0, 10)}), so no age was calculated — a future date is a misread plate/serial or a wrong device clock, not a brand-new machine.`,
    fieldCheckTips: [
      'Re-read the rating plate digit by digit (OCR commonly swaps 1/7, 3/8, and 5/6) and confirm the device date is correct.',
      'If the plate genuinely shows a future date, photograph it and verify with the OEM/distributor before pricing the machine as new.',
    ],
    factoryLookupMailto: null,
    factoryLookupLabel: null,
    explicitDateDetected: false,
  });

  // 0. Check explicit MFG DATE / DOM stamp on plate text first (authoritative for ALL brands)
  const explicitStamp = parseExplicitStampInternal(rawCombinedText, refDate);
  if (explicitStamp && !explicitStamp.future) {
    const age = computeAgeFromYearMonth(explicitStamp.year, explicitStamp.month, null, refDate);
    const monthLabel = explicitStamp.month ? `${MONTH_NAMES[explicitStamp.month - 1]} ` : '';
    const suggestedBrand =
      requestedBrand !== 'auto' && requestedBrand !== 'adc' ? requestedBrand : null;
    return {
      status: 'exact',
      confidence: 'high',
      brandMatched: formatBrandDisplay(requestedBrand),
      suggestedBrandId: suggestedBrand,
      normalizedSerial: extractedFromPlate,
      manufactureYear: explicitStamp.year,
      manufactureMonth: explicitStamp.month,
      manufactureWeek: null,
      manufactureLabel: `${monthLabel}${explicitStamp.year}`,
      ageYearsExact: age.exact,
      ageYearsRounded: age.rounded,
      candidateYears: [explicitStamp.year],
      decodingRule: `Direct rating-plate date stamp parsed verbatim ("${explicitStamp.matchedToken}").`,
      fieldCheckTips: [
        'Cross-check that the plate is riveted cleanly to the cabinet frame and matches the machine bank.',
      ],
      factoryLookupMailto: null,
      factoryLookupLabel: null,
      explicitDateDetected: true,
    };
  }

  // 1. Dexter Laundry — NEVER fabricate a build year. The dotted W/D chassis
  // prefix routes to the factory lookup even when another brand was selected,
  // so a Dexter can never be misdecoded by a wrong dropdown choice.
  const looksLikeDexterSerial = /^[WD][1-9]\.[0-9A-Z]{3,}/i.test(extractedFromPlate);
  if (requestedBrand === 'dexter' || looksLikeDexterSerial) {
    return {
      status: 'factory_lookup_required',
      confidence: 'high',
      brandMatched: 'Dexter Laundry',
      suggestedBrandId: 'dexter',
      normalizedSerial: extractedFromPlate,
      manufactureYear: null,
      manufactureMonth: null,
      manufactureWeek: null,
      manufactureLabel: 'Dexter Factory Log Verification Required',
      ageYearsExact: null,
      ageYearsRounded: null,
      candidateYears: [],
      decodingRule:
        'Dexter Laundry uses internal factory bill-of-materials serial logs (no public YYMM algorithm). Never trust a guess—verify directly with Dexter Parts Lookup or check the 3 internal component date stamps.' +
        (looksLikeDexterSerial && requestedBrand !== 'dexter' && requestedBrand !== 'auto'
          ? ` The dotted chassis prefix identifies this as Dexter even though ${formatBrandDisplay(requestedBrand)} was selected.`
          : '') +
        (explicitStamp?.future
          ? ` Note: the plate stamp read "${explicitStamp.matchedToken}", which is in the future and was not used.`
          : ''),
      fieldCheckTips: [
        'Email partslookup@dexter.com with Model + Serial for exact factory build date (typically replies same/next business day).',
        'On-site instant check #1: Open front service panel and read the YYYY/WW sticker on the main control board / VFD drive.',
        'On-site instant check #2: Check the date stamp on the drive motor nameplate or gas valve body (original units match chassis build within ~60 days).',
      ],
      factoryLookupMailto: buildDexterMailto(extractedFromPlate, modelHint),
      factoryLookupLabel: 'Email Dexter Factory Lookup (partslookup@dexter.com)',
      explicitDateDetected: false,
    };
  }

  // 1b. A future explicit stamp means the plate was misread; flag it rather
  // than silently falling through to a serial decode that contradicts it.
  if (explicitStamp?.future) {
    const stampLabel = explicitStamp.month
      ? `${MONTH_NAMES[explicitStamp.month - 1]} ${explicitStamp.year}`
      : `${explicitStamp.year}`;
    return {
      ...futureDateResult(
        formatBrandDisplay(requestedBrand),
        requestedBrand !== 'auto' && requestedBrand !== 'adc' ? requestedBrand : null,
        stampLabel,
        `Rating-plate stamp read "${explicitStamp.matchedToken}" (${stampLabel}).`
      ),
      explicitDateDetected: true,
    };
  }

  // 2. Continental Girbau — checks explicit date stamp first; serial-only requires Girbau/distributor lookup
  if (requestedBrand === 'continental_girbau') {
    return {
      status: 'factory_lookup_required',
      confidence: 'medium',
      brandMatched: 'Continental Girbau',
      suggestedBrandId: 'continental_girbau',
      normalizedSerial: extractedFromPlate,
      manufactureYear: null,
      manufactureMonth: null,
      manufactureWeek: null,
      manufactureLabel: 'Continental Girbau Plate / Factory Verification',
      ageYearsExact: null,
      ageYearsRounded: null,
      candidateYears: [],
      decodingRule:
        'Modern Continental Girbau units print an explicit "Manufacture Date" alongside the serial on the rear rating plate. If only the serial is visible, verify build year through Continental Girbau or your distributor (AAdvantage).',
      fieldCheckTips: [
        'Look directly below the serial number on the rear stainless plate for the explicit MM/YYYY manufacture date stamp—paste "MFG DATE: MM/YYYY" above to auto-calculate age.',
        'Check the inverter drive / microprocessor board sticker inside the top cabinet for the factory production week/year.',
      ],
      factoryLookupMailto: null,
      factoryLookupLabel: null,
      explicitDateDetected: false,
    };
  }

  const alnum = extractedFromPlate.replace(/[^A-Z0-9]/g, '');
  if (alnum.length < 6) {
    return {
      status: 'unrecognized',
      confidence: 'low',
      brandMatched: formatBrandDisplay(requestedBrand),
      suggestedBrandId:
        requestedBrand !== 'auto' && requestedBrand !== 'adc' ? requestedBrand : null,
      normalizedSerial: extractedFromPlate,
      manufactureYear: null,
      manufactureMonth: null,
      manufactureWeek: null,
      manufactureLabel: 'Enter at least 6 serial characters (or MFG DATE: MM/YYYY)',
      ageYearsExact: null,
      ageYearsRounded: null,
      candidateYears: [],
      decodingRule:
        'Input is too short to match a commercial OEM serial format. Enter the full 8–12 character serial number or paste an explicit "MFG DATE: MM/YYYY" stamp.',
      fieldCheckTips: [
        'Alliance / Speed Queen / Huebsch / UniMac: 10-digit numeric serial starting with YYMM (e.g., 2110003250).',
        'Maytag Commercial / Whirlpool: 9–10 char alphanumeric (e.g., W11548291 or CS22140912).',
        'Electrolux / Wascomat: 10-char serial with factory + type + year digit + week (e.g., 4D72910421).',
      ],
      factoryLookupMailto: null,
      factoryLookupLabel: null,
      explicitDateDetected: false,
    };
  }

  // 3. Alliance Laundry Systems (Speed Queen, Huebsch, UniMac, Alliance, IPSO, Primus)
  // Standard 8-11 digit numeric YYMMxxxxxx (or legacy Raytheon YYWWxxxxxx when digits 3-4 are 13-52)
  const isPureNumeric = /^\d{8,11}$/.test(alnum);
  if (
    (ALLIANCE_BRANDS.has(requestedBrand) || requestedBrand === 'auto') &&
    isPureNumeric
  ) {
    const yy = Number(alnum.slice(0, 2));
    const mmOrWw = Number(alnum.slice(2, 4));
    const year = expandTwoDigitYear(yy, refDate);

    if (year !== null && mmOrWw >= 1 && mmOrWw <= 12) {
      if (isFutureBuildDate(year, mmOrWw, null, refDate)) {
        return futureDateResult(
          requestedBrand === 'auto'
            ? 'Alliance (Speed Queen / Huebsch / UniMac)'
            : formatBrandDisplay(requestedBrand),
          requestedBrand === 'auto'
            ? 'speed_queen'
            : (requestedBrand as Exclude<SerialDecoderBrandId, 'auto' | 'adc'>),
          `${MONTH_NAMES[mmOrWw - 1]} ${year}`,
          `Alliance YYMM serial "${alnum}" decodes to ${MONTH_NAMES[mmOrWw - 1]} ${year}.`
        );
      }
      const age = computeAgeFromYearMonth(year, mmOrWw, null, refDate);
      const matchedBrand =
        requestedBrand === 'auto' ? 'Alliance (Speed Queen / Huebsch / UniMac)' : formatBrandDisplay(requestedBrand);
      const suggestedBrandId =
        requestedBrand === 'auto' ? 'speed_queen' : (requestedBrand as Exclude<SerialDecoderBrandId, 'auto' | 'adc'>);
      return {
        status: 'exact',
        confidence: 'high',
        brandMatched: matchedBrand,
        suggestedBrandId,
        normalizedSerial: alnum,
        manufactureYear: year,
        manufactureMonth: mmOrWw,
        manufactureWeek: null,
        manufactureLabel: `${MONTH_NAMES[mmOrWw - 1]} ${year}`,
        ageYearsExact: age.exact,
        ageYearsRounded: age.rounded,
        candidateYears: [year],
        decodingRule: `Alliance Laundry YYMM format: digits 1–2 ("${alnum.slice(0, 2)}") = ${year}, digits 3–4 ("${alnum.slice(2, 4)}") = ${MONTH_NAMES[mmOrWw - 1]}.`,
        fieldCheckTips: [
          'Applies identically across Alliance Laundry Systems brands: Speed Queen, Huebsch, UniMac, IPSO, and Primus.',
          'Compare against seller claim: a 3+ year gap triggers immediate CapEx deduction in underwriting.',
        ],
        factoryLookupMailto: null,
        factoryLookupLabel: null,
        explicitDateDetected: false,
      };
    }

    // Legacy Raytheon / Pre-2000s Alliance YYWW format (when digits 3-4 are 13..52)
    if (year !== null && mmOrWw >= 13 && mmOrWw <= 52 && ALLIANCE_BRANDS.has(requestedBrand)) {
      if (isFutureBuildDate(year, null, mmOrWw, refDate)) {
        return futureDateResult(
          formatBrandDisplay(requestedBrand),
          requestedBrand as Exclude<SerialDecoderBrandId, 'auto' | 'adc'>,
          `Week ${mmOrWw}, ${year}`,
          `Legacy Alliance/Raytheon YYWW serial "${alnum}" decodes to Week ${mmOrWw}, ${year}.`
        );
      }
      const age = computeAgeFromYearMonth(year, null, mmOrWw, refDate);
      return {
        status: 'exact',
        confidence: 'medium',
        brandMatched: formatBrandDisplay(requestedBrand),
        suggestedBrandId: requestedBrand as Exclude<SerialDecoderBrandId, 'auto' | 'adc'>,
        normalizedSerial: alnum,
        manufactureYear: year,
        manufactureMonth: null,
        manufactureWeek: mmOrWw,
        manufactureLabel: `Week ${mmOrWw}, ${year} (Legacy YYWW)`,
        ageYearsExact: age.exact,
        ageYearsRounded: age.rounded,
        candidateYears: [year],
        decodingRule: `Legacy Alliance/Raytheon YYWW format: digits 1–2 ("${alnum.slice(0, 2)}") = ${year}, digits 3–4 ("${alnum.slice(2, 4)}") = Week ${mmOrWw}.`,
        fieldCheckTips: [
          'Verify rear drum bearings and cabinet rust closely on legacy YYWW chassis—often beyond 15-year useful life.',
        ],
        factoryLookupMailto: null,
        factoryLookupLabel: null,
        explicitDateDetected: false,
      };
    }
  }

  // 4. Electrolux Professional / Wascomat
  // Format A: Modern 4-digit year + 2-digit week (YYYYWWxxxx, e.g., 2019420015)
  if (
    (requestedBrand === 'wascomat' || requestedBrand === 'electrolux' || requestedBrand === 'auto') &&
    /^(?:199\d|20[0-2]\d)(?:0[1-9]|[1-4]\d|5[0-2])\d{2,6}$/.test(alnum)
  ) {
    const year = Number(alnum.slice(0, 4));
    const week = Number(alnum.slice(4, 6));
    if (isFutureBuildDate(year, null, week, refDate)) {
      return futureDateResult(
        requestedBrand === 'auto' ? 'Electrolux / Wascomat' : formatBrandDisplay(requestedBrand),
        requestedBrand === 'electrolux' ? 'electrolux' : 'wascomat',
        `Week ${week}, ${year}`,
        `Electrolux/Wascomat YYYYWW serial "${alnum}" decodes to Week ${week}, ${year}.`
      );
    }
    if (year <= refDate.getUTCFullYear()) {
      const age = computeAgeFromYearMonth(year, null, week, refDate);
      return {
        status: 'exact',
        confidence: 'high',
        brandMatched:
          requestedBrand === 'auto' ? 'Electrolux / Wascomat' : formatBrandDisplay(requestedBrand),
        suggestedBrandId: requestedBrand === 'electrolux' ? 'electrolux' : 'wascomat',
        normalizedSerial: alnum,
        manufactureYear: year,
        manufactureMonth: null,
        manufactureWeek: week,
        manufactureLabel: `Week ${week}, ${year}`,
        ageYearsExact: age.exact,
        ageYearsRounded: age.rounded,
        candidateYears: [year],
        decodingRule: `Electrolux/Wascomat YYYYWW format: digits 1–4 ("${year}") = build year, digits 5–6 ("${alnum.slice(4, 6)}") = production week ${week}.`,
        fieldCheckTips: [
          'Verify Compass Pro / Clarus control generation and drain-valve diaphragm wear during floor inspection.',
        ],
        factoryLookupMailto: null,
        factoryLookupLabel: null,
        explicitDateDetected: false,
      };
    }
  }

  // Format B: Standard 10-char North American Electrolux/Wascomat: [Factory digit][Product letter][Year digit][Week 01-52][Seq]
  // e.g., 4D72910421 -> Dryer, Year ending in 7 (2017 / 2007), Week 29
  if (
    (requestedBrand === 'wascomat' || requestedBrand === 'electrolux' || requestedBrand === 'auto') &&
    /^[0-9][A-Z]([0-9])(0[1-9]|[1-4][0-9]|5[0-2])[0-9A-Z]{4,6}$/.test(alnum)
  ) {
    const yearDigit = Number(alnum[2]);
    const week = Number(alnum.slice(3, 5));
    const candidates = buildCandidateYearsForSingleDigit(yearDigit, refDate, null, week);
    // Prefer the most likely commercial decade (pick 2010s if 2020s would be <0 or pick latest valid)
    const primaryYear = candidates[0] ?? null;
    if (primaryYear !== null) {
      const age = computeAgeFromYearMonth(primaryYear, null, week, refDate);
      return {
        status: candidates.length > 1 ? 'decade_candidate' : 'exact',
        confidence: candidates.length > 1 ? 'medium' : 'high',
        brandMatched:
          requestedBrand === 'auto' ? 'Electrolux / Wascomat' : formatBrandDisplay(requestedBrand),
        suggestedBrandId: requestedBrand === 'electrolux' ? 'electrolux' : 'wascomat',
        normalizedSerial: alnum,
        manufactureYear: primaryYear,
        manufactureMonth: null,
        manufactureWeek: week,
        manufactureLabel:
          candidates.length > 1
            ? `Week ${week}, ${primaryYear} (or ${candidates[1]})`
            : `Week ${week}, ${primaryYear}`,
        ageYearsExact: age.exact,
        ageYearsRounded: age.rounded,
        candidateYears: candidates,
        decodingRule: `Electrolux/Wascomat 10-char format: char 3 ("${yearDigit}") = year digit, chars 4–5 ("${alnum.slice(3, 5)}") = Week ${week}. Confirm decade by control panel generation.`,
        fieldCheckTips: [
          'Single-digit year code repeats every 10 years—use the decade toggle below if this is an older Generation-4/5 cabinet.',
        ],
        factoryLookupMailto: null,
        factoryLookupLabel: null,
        explicitDateDetected: false,
      };
    }
  }

  // 5. Maytag Commercial / Whirlpool
  // Format A: Pre-2006 Legacy Maytag — 8–10 chars ending in 2 letters [digits][YearLetter][MonthLetter]
  if (
    (requestedBrand === 'maytag' || requestedBrand === 'auto') &&
    /^\d{6,8}([WYACEGJZ])([A-HJ-NP-Z])$/.test(alnum)
  ) {
    const yearLetter = alnum[alnum.length - 2];
    const monthLetter = alnum[alnum.length - 1];
    const year = LEGACY_MAYTAG_YEAR_MAP[yearLetter];
    const month = LEGACY_MAYTAG_MONTH_MAP[monthLetter];
    if (year && month) {
      const age = computeAgeFromYearMonth(year, month, null, refDate);
      return {
        status: 'exact',
        confidence: 'high',
        brandMatched: 'Maytag Commercial (Legacy Pre-2006)',
        suggestedBrandId: 'maytag',
        normalizedSerial: alnum,
        manufactureYear: year,
        manufactureMonth: month,
        manufactureWeek: null,
        manufactureLabel: `${MONTH_NAMES[month - 1]} ${year}`,
        ageYearsExact: age.exact,
        ageYearsRounded: age.rounded,
        candidateYears: [year],
        decodingRule: `Legacy Maytag suffix format: second-to-last letter ("${yearLetter}") = ${year}, final letter ("${monthLetter}") = ${MONTH_NAMES[month - 1]}.`,
        fieldCheckTips: [
          'Pre-2006 Maytag units are well beyond 12-year commercial useful life—price strictly at 12% salvage floor + full retool CapEx.',
        ],
        factoryLookupMailto: null,
        factoryLookupLabel: null,
        explicitDateDetected: false,
      };
    }
  }

  // Format B: Post-2006 Whirlpool / Maytag Commercial (9–10 char: [1–2 Plant Letters][YearCode][Week 01-52][4-5 digits])
  if (requestedBrand === 'maytag' || requestedBrand === 'auto') {
    const wpMatch = alnum.match(/^([A-Z]{1,2})([0-9XABCDEFGMPRSTUWY])(0[1-9]|[1-4][0-9]|5[0-2])\d{4,6}$/);
    if (wpMatch) {
      const plant = wpMatch[1];
      const yearCode = wpMatch[2];
      const week = Number(wpMatch[3]);
      const year = WHIRLPOOL_YEAR_MAP[yearCode];
      if (year && isFutureBuildDate(year, null, week, refDate)) {
        return futureDateResult(
          'Maytag Commercial / Whirlpool',
          'maytag',
          `Week ${week}, ${year}`,
          `Whirlpool/Maytag Commercial serial "${alnum}" decodes to Week ${week}, ${year} (year code "${yearCode}").`
        );
      }
      if (year && year <= refDate.getUTCFullYear()) {
        const age = computeAgeFromYearMonth(year, null, week, refDate);
        return {
          status: 'exact',
          confidence: 'high',
          brandMatched: 'Maytag Commercial / Whirlpool',
          suggestedBrandId: 'maytag',
          normalizedSerial: alnum,
          manufactureYear: year,
          manufactureMonth: null,
          manufactureWeek: week,
          manufactureLabel: `Week ${week}, ${year}`,
          ageYearsExact: age.exact,
          ageYearsRounded: age.rounded,
          candidateYears: [year],
          decodingRule: `Whirlpool/Maytag Commercial format: plant "${plant}", year code "${yearCode}" = ${year}, week "${wpMatch[3]}" = Week ${week}.`,
          fieldCheckTips: [
            'Check spider/bearing play on front-load Maytag Commercial units past year 7 and factor 12-year useful life into SBA reserves.',
          ],
          factoryLookupMailto: null,
          factoryLookupLabel: null,
          explicitDateDetected: false,
        };
      }
    }
  }

  // 6. LG Commercial — 12-char alphanumeric: [YearDigit][MM][2-letter Factory][6-7 alnum]
  if (
    (requestedBrand === 'lg' || requestedBrand === 'auto') &&
    /^([0-9])(0[1-9]|1[0-2])[A-Z]{2}[A-Z0-9]{5,8}$/.test(alnum)
  ) {
    const yearDigit = Number(alnum[0]);
    const month = Number(alnum.slice(1, 3));
    const candidates = buildCandidateYearsForSingleDigit(yearDigit, refDate, month, null);
    const primaryYear = candidates[0] ?? null;
    if (primaryYear !== null) {
      const age = computeAgeFromYearMonth(primaryYear, month, null, refDate);
      return {
        status: candidates.length > 1 ? 'decade_candidate' : 'exact',
        confidence: candidates.length > 1 ? 'medium' : 'high',
        brandMatched: 'LG Commercial',
        suggestedBrandId: 'lg',
        normalizedSerial: alnum,
        manufactureYear: primaryYear,
        manufactureMonth: month,
        manufactureWeek: null,
        manufactureLabel:
          candidates.length > 1
            ? `${MONTH_NAMES[month - 1]} ${primaryYear} (or ${candidates[1]})`
            : `${MONTH_NAMES[month - 1]} ${primaryYear}`,
        ageYearsExact: age.exact,
        ageYearsRounded: age.rounded,
        candidateYears: candidates,
        decodingRule: `LG Commercial serial format: digit 1 ("${yearDigit}") = year digit, digits 2–3 ("${alnum.slice(1, 3)}") = ${MONTH_NAMES[month - 1]}.`,
        fieldCheckTips: [
          'LG Commercial units carry a 10-year commercial benchmark life—confirm decade via the Giant-C / Titan-C control bezel generation.',
        ],
        factoryLookupMailto: null,
        factoryLookupLabel: null,
        explicitDateDetected: false,
      };
    }
  }

  // 7. ADC (American Dryer Corporation) — numeric [YearDigit][MM][Seq]
  if (requestedBrand === 'adc' && /^([0-9])(0[1-9]|1[0-2])\d{4,8}$/.test(alnum)) {
    const yearDigit = Number(alnum[0]);
    const month = Number(alnum.slice(1, 3));
    const candidates = buildCandidateYearsForSingleDigit(yearDigit, refDate, month, null);
    const primaryYear = candidates[0] ?? null;
    if (primaryYear !== null) {
      const age = computeAgeFromYearMonth(primaryYear, month, null, refDate);
      return {
        status: candidates.length > 1 ? 'decade_candidate' : 'exact',
        confidence: 'medium',
        brandMatched: 'ADC (American Dryer Corp.)',
        suggestedBrandId: 'other',
        normalizedSerial: alnum,
        manufactureYear: primaryYear,
        manufactureMonth: month,
        manufactureWeek: null,
        manufactureLabel:
          candidates.length > 1
            ? `${MONTH_NAMES[month - 1]} ${primaryYear} (or ${candidates[1]})`
            : `${MONTH_NAMES[month - 1]} ${primaryYear}`,
        ageYearsExact: age.exact,
        ageYearsRounded: age.rounded,
        candidateYears: candidates,
        decodingRule: `ADC numeric prefix: digit 1 ("${yearDigit}") = year digit, digits 2–3 ("${alnum.slice(1, 3)}") = ${MONTH_NAMES[month - 1]}. Verify decade against the physical rating plate.`,
        fieldCheckTips: [
          'Inspect ADC burner tubes, sail switch, and blower housing bearing wear—stack dryers commonly outlast washers if lint traps were maintained.',
        ],
        factoryLookupMailto: null,
        factoryLookupLabel: null,
        explicitDateDetected: false,
      };
    }
  }

  // Fallback: Unrecognized — stay strictly honest
  return {
    status: 'unrecognized',
    confidence: 'low',
    brandMatched: formatBrandDisplay(requestedBrand),
    suggestedBrandId:
      requestedBrand !== 'auto' && requestedBrand !== 'adc' ? requestedBrand : null,
    normalizedSerial: extractedFromPlate,
    manufactureYear: null,
    manufactureMonth: null,
    manufactureWeek: null,
    manufactureLabel: 'Format Not Matched — Check Rating Plate Date Stamp',
    ageYearsExact: null,
    ageYearsRounded: null,
    candidateYears: [],
    decodingRule:
      'Serial number did not match a verified public OEM date-encoding rule. Rather than guessing, check the rating plate for an explicit "MFG DATE: MM/YYYY" stamp or select the specific manufacturer above.',
    fieldCheckTips: [
      'Select the exact brand in the dropdown (Dexter, Speed Queen/Alliance, Maytag, Wascomat/Electrolux, LG, ADC) if Auto-Detect missed.',
      'Or paste the rating-plate stamp directly (e.g., "MFG DATE: 06/2019") to calculate exact age.',
    ],
    factoryLookupMailto: null,
    factoryLookupLabel: null,
    explicitDateDetected: false,
  };
}
