import { z } from 'zod';

/** Standard conversion factor: 1 CCF (100 cubic feet) = 748.052 U.S. gallons. */
export const CCF_TO_GALLONS = 748.052;

/** Variance threshold (%) beyond which water-bill audit flags a discrepancy. */
export const WATER_AUDIT_VARIANCE_THRESHOLD_PCT = 15;

export const US_STATE_CODES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL',
  'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME',
  'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH',
  'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI',
  'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI',
  'WY',
] as const;

export type UsStateCode = (typeof US_STATE_CODES)[number];

const US_STATE_SET = new Set<string>(US_STATE_CODES);

const US_STATE_NAME_TO_CODE: Record<string, UsStateCode> = {
  alabama: 'AL',
  alaska: 'AK',
  arizona: 'AZ',
  arkansas: 'AR',
  california: 'CA',
  colorado: 'CO',
  connecticut: 'CT',
  delaware: 'DE',
  'district of columbia': 'DC',
  florida: 'FL',
  georgia: 'GA',
  hawaii: 'HI',
  idaho: 'ID',
  illinois: 'IL',
  indiana: 'IN',
  iowa: 'IA',
  kansas: 'KS',
  kentucky: 'KY',
  louisiana: 'LA',
  maine: 'ME',
  maryland: 'MD',
  massachusetts: 'MA',
  michigan: 'MI',
  minnesota: 'MN',
  mississippi: 'MS',
  missouri: 'MO',
  montana: 'MT',
  nebraska: 'NE',
  nevada: 'NV',
  'new hampshire': 'NH',
  'new jersey': 'NJ',
  'new mexico': 'NM',
  'new york': 'NY',
  'north carolina': 'NC',
  'north dakota': 'ND',
  ohio: 'OH',
  oklahoma: 'OK',
  oregon: 'OR',
  pennsylvania: 'PA',
  'rhode island': 'RI',
  'south carolina': 'SC',
  'south dakota': 'SD',
  tennessee: 'TN',
  texas: 'TX',
  utah: 'UT',
  vermont: 'VT',
  virginia: 'VA',
  washington: 'WA',
  'west virginia': 'WV',
  wisconsin: 'WI',
  wyoming: 'WY',
};

export const usStateCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((val): val is UsStateCode => US_STATE_SET.has(val), {
    message: 'State must be a valid 2-letter U.S. state or DC code (e.g. TX, CA, NY).',
  });

/**
 * Extracts a 2-letter U.S. state code from a formatted street address such as
 * "2100 Ross Ave, Dallas, TX 75201, USA" or "Austin, Texas".
 */
export function extractUsStateCode(address: string | null | undefined): UsStateCode | null {
  if (!address || typeof address !== 'string') return null;
  const trimmed = address.trim();
  if (!trimmed) return null;

  if (trimmed.length === 2 && US_STATE_SET.has(trimmed.toUpperCase())) {
    return trimmed.toUpperCase() as UsStateCode;
  }

  // Match ", TX 75201" or ", TX," or ", TX" at end (case-insensitive)
  const commaCodeMatch = trimmed.match(/,\s*([A-Za-z]{2})(?:\s+\d{5}(?:-\d{4})?)?(?:\s*,\s*(?:USA|US|United States))?\s*$/i);
  if (commaCodeMatch) {
    const candidate = commaCodeMatch[1].toUpperCase();
    if (US_STATE_SET.has(candidate)) {
      return candidate as UsStateCode;
    }
  }

  // Match any standalone 2-letter state code immediately followed by a 5-digit ZIP
  const zipMatch = trimmed.match(/\b([A-Za-z]{2})\s+\d{5}(?:-\d{4})?\b/);
  if (zipMatch) {
    const candidate = zipMatch[1].toUpperCase();
    if (US_STATE_SET.has(candidate)) {
      return candidate as UsStateCode;
    }
  }

  // Fallback: match full state name in comma-separated segments
  const lowered = trimmed.toLowerCase();
  for (const [name, code] of Object.entries(US_STATE_NAME_TO_CODE)) {
    const re = new RegExp(`(?:^|,|\\s)${name}(?:$|,|\\s|\\d)`, 'i');
    if (re.test(lowered)) {
      return code;
    }
  }

  return null;
}

export const utilityRatesSourceSchema = z.enum([
  'eia_live',
  'eia_cached_stale',
  'eia_partial_live',
  'eia_published_baseline',
  'user_bill_override',
]);

export type UtilityRatesSource = z.infer<typeof utilityRatesSourceSchema>;

export const utilityFeedMetricSourceSchema = z.enum([
  'eia_live',
  'eia_cached_stale',
  'eia_published_baseline',
  'user_bill_override',
]);

export type UtilityFeedMetricSource = z.infer<typeof utilityFeedMetricSourceSchema>;

export const utilityRatesResultSchema = z.object({
  state: usStateCodeSchema,
  electricCentsPerKwh: z.number().finite().nonnegative(),
  gasDollarsPerMcf: z.number().finite().nonnegative(),
  period: z.string().min(1),
  source: utilityRatesSourceSchema,
  fetchedAt: z.string().min(1),
  electricSource: utilityFeedMetricSourceSchema.optional(),
  gasSource: utilityFeedMetricSourceSchema.optional(),
  electricPeriod: z.string().min(1).optional(),
  gasPeriod: z.string().min(1).optional(),
  fallbackNote: z.string().min(1).optional(),
});

export type UtilityRatesResult = z.infer<typeof utilityRatesResultSchema>;

export const censusDemographicsResultSchema = z.object({
  tractFips: z.string().min(5),
  renterOccupiedPct: z.number().finite().min(0).max(100),
  medianHouseholdIncome: z.number().finite().nonnegative(),
  avgHouseholdSize: z.number().finite().nonnegative(),
  totalHousingUnits: z.number().int().nonnegative(),
  vintage: z.string().min(1),
  source: z.literal('census_acs_live'),
});

export type CensusDemographicsResult = z.infer<typeof censusDemographicsResultSchema>;

export const waterBillAuditInputSchema = z.object({
  monthlyWaterSpend: z.number().finite().min(0, 'Monthly water spend must be $0 or greater.'),
  monthlyUsage: z.number().finite().positive('Monthly water usage must be greater than 0.'),
  unit: z.enum(['gallons', 'ccf']),
  avgVendPrice: z.number().finite().positive('Average vend price must be greater than $0.').max(100),
  avgGallonsPerTurn: z
    .number()
    .finite()
    .min(5, 'Average gallons per turn must be at least 5.')
    .max(120, 'Average gallons per turn cannot exceed 120.'),
  statedMonthlyRevenue: z.number().finite().positive().optional(),
});

export type WaterBillAuditInput = z.infer<typeof waterBillAuditInputSchema>;

export const waterAuditStatusSchema = z.enum([
  'Verified',
  'Under-Reported',
  'Over-Stated Red Flag',
  'Baseline Calculated',
]);

export type WaterAuditStatus = z.infer<typeof waterAuditStatusSchema>;

export const waterBillAuditResultSchema = z.object({
  monthlyWaterSpend: z.number().finite().nonnegative(),
  monthlyUsage: z.number().finite().positive(),
  unit: z.enum(['gallons', 'ccf']),
  monthlyGallons: z.number().finite().positive(),
  impliedMonthlyTurns: z.number().finite().positive(),
  impliedMonthlyRevenue: z.number().finite().positive(),
  impliedAnnualRevenue: z.number().finite().positive(),
  effectiveCostPerKGal: z.number().finite().nonnegative(),
  avgVendPrice: z.number().finite().positive(),
  avgGallonsPerTurn: z.number().finite().positive(),
  statedMonthlyRevenue: z.number().finite().positive().nullable(),
  varianceDollars: z.number().finite().nullable(),
  variancePct: z.number().finite().nullable(),
  status: waterAuditStatusSchema,
  summary: z.string().min(1),
  auditedAt: z.string().min(1),
});

export type WaterBillAuditResult = z.infer<typeof waterBillAuditResultSchema>;

export const confidenceTierSchema = z.enum([
  'Listing Estimate',
  'Pre-Underwritten',
  'Asset-Verified',
  'Water-Verified',
  'Lender-Ready',
]);

export type ConfidenceTier = z.infer<typeof confidenceTierSchema>;

export const confidenceItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  points: z.number().int().positive(),
  verified: z.boolean(),
  targetTab: z.string().min(1),
  actionLabel: z.string().min(1),
});

export type ConfidenceItem = z.infer<typeof confidenceItemSchema>;

export const confidenceScoreBreakdownSchema = z.object({
  totalPct: z.number().int().min(0).max(96),
  tier: confidenceTierSchema,
  items: z.array(confidenceItemSchema),
  disclaimer: z.string().min(1),
});

export type ConfidenceScoreBreakdown = z.infer<typeof confidenceScoreBreakdownSchema>;

export const demographicsQuerySchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});

/**
 * Deterministic reverse-engineering of laundromat gross revenue from municipal water consumption.
 * - Converts CCF to gallons using 1 CCF = 748.052 gallons.
 * - Computes implied turns = monthlyGallons / avgGallonsPerTurn.
 * - Computes implied revenue = impliedTurns * avgVendPrice.
 * - Flags > +15% stated vs. water-implied revenue as "Over-Stated Red Flag",
 *   < -15% as "Under-Reported", and within +/-15% as "Verified".
 */
export function runWaterBillRevenueAudit(rawInput: WaterBillAuditInput): WaterBillAuditResult {
  const input = waterBillAuditInputSchema.parse(rawInput);

  const monthlyGallons =
    input.unit === 'ccf' ? input.monthlyUsage * CCF_TO_GALLONS : input.monthlyUsage;
  const impliedMonthlyTurns = monthlyGallons / input.avgGallonsPerTurn;
  const impliedMonthlyRevenue = impliedMonthlyTurns * input.avgVendPrice;
  const impliedAnnualRevenue = impliedMonthlyRevenue * 12;
  const effectiveCostPerKGal =
    monthlyGallons > 0 ? (input.monthlyWaterSpend / monthlyGallons) * 1000 : 0;

  let statedMonthlyRevenue: number | null = null;
  let varianceDollars: number | null = null;
  let variancePct: number | null = null;
  let status: WaterAuditStatus = 'Baseline Calculated';
  let summary = `Water usage implies ${Math.round(impliedMonthlyTurns).toLocaleString('en-US')} monthly turns and $${Math.round(impliedMonthlyRevenue).toLocaleString('en-US')}/mo in wash revenue. Add seller's stated monthly revenue to run variance detection.`;

  if (typeof input.statedMonthlyRevenue === 'number' && input.statedMonthlyRevenue > 0) {
    statedMonthlyRevenue = input.statedMonthlyRevenue;
    varianceDollars = statedMonthlyRevenue - impliedMonthlyRevenue;
    variancePct = (varianceDollars / impliedMonthlyRevenue) * 100;

    if (variancePct > WATER_AUDIT_VARIANCE_THRESHOLD_PCT) {
      status = 'Over-Stated Red Flag';
      summary = `Seller's stated revenue exceeds water-implied volume by +${variancePct.toFixed(1)}% (+$${Math.round(varianceDollars).toLocaleString('en-US')}/mo). Demand 12 months of utility bills and bank statements before LOI.`;
    } else if (variancePct < -WATER_AUDIT_VARIANCE_THRESHOLD_PCT) {
      status = 'Under-Reported';
      summary = `Water consumption implies $${Math.round(impliedMonthlyRevenue).toLocaleString('en-US')}/mo, which is ${Math.abs(variancePct).toFixed(1)}% above seller's stated revenue. Check for water leaks, unrecorded cash, or higher-gallon top loaders.`;
    } else {
      status = 'Verified';
      const signedPct = `${variancePct >= 0 ? '+' : ''}${variancePct.toFixed(1)}%`;
      summary = `Seller's stated revenue aligns within ${signedPct} of water-implied wash volume (within +/-${WATER_AUDIT_VARIANCE_THRESHOLD_PCT}% underwriting tolerance).`;
    }
  }

  return waterBillAuditResultSchema.parse({
    monthlyWaterSpend: Math.round(input.monthlyWaterSpend * 100) / 100,
    monthlyUsage: Math.round(input.monthlyUsage * 100) / 100,
    unit: input.unit,
    monthlyGallons: Math.round(monthlyGallons * 100) / 100,
    impliedMonthlyTurns: Math.round(impliedMonthlyTurns * 10) / 10,
    impliedMonthlyRevenue: Math.round(impliedMonthlyRevenue * 100) / 100,
    impliedAnnualRevenue: Math.round(impliedAnnualRevenue * 100) / 100,
    effectiveCostPerKGal: Math.round(effectiveCostPerKGal * 100) / 100,
    avgVendPrice: Math.round(input.avgVendPrice * 100) / 100,
    avgGallonsPerTurn: Math.round(input.avgGallonsPerTurn * 10) / 10,
    statedMonthlyRevenue,
    varianceDollars: varianceDollars !== null ? Math.round(varianceDollars * 100) / 100 : null,
    variancePct: variancePct !== null ? Math.round(variancePct * 10) / 10 : null,
    status,
    summary,
    auditedAt: new Date().toISOString(),
  });
}
