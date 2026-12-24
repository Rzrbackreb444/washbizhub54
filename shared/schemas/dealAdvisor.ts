import { z } from 'zod';

export const dealAdvisorModeSchema = z.enum(['buyer', 'seller']);
export type DealAdvisorMode = z.infer<typeof dealAdvisorModeSchema>;

export const dealAdvisorInputSchema = z.object({
  propertyLabel: z.string().trim().min(1).default('Subject Laundromat'),
  askingPrice: z.number().finite().min(0),
  annualSde: z.number().finite().min(0),
  monthlyGrossRevenue: z.number().finite().min(0),
  monthlyRent: z.number().finite().min(0),
  monthlyUtilities: z.number().finite().min(0).default(0),
  leaseRemainingYears: z.number().finite().min(0).max(99),
  realEstateIncluded: z.boolean().default(false),
  realEstateValue: z.number().finite().min(0).default(0),
  assetFloorValue: z.number().finite().min(0).default(0),
  fiveYearRetoolCapex: z.number().finite().min(0).default(0),
  equipmentAgeYears: z.number().finite().min(0).max(50).default(8),
  equipmentBrand: z.string().trim().default('Speed Queen'),
  washerCount: z.number().int().min(1).max(300).default(28),
  baseAvgVendPrice: z.number().finite().min(0.5).max(50).default(4.75),
  baseTpd: z.number().finite().min(0.5).max(15).default(4.0),
  adjustedMultiple: z.number().finite().min(1.0).max(8.0).default(3.75),
  maxSbaBankableOffer: z.number().finite().min(0).default(0),
  sbaThresholdIfLeaseExtended: z.number().finite().min(0).optional(),
  effectiveDscr: z.number().finite().min(0).default(0),
  cleanbiScore: z.number().finite().min(0).max(100).nullable().optional().default(null),
  cleanbiGrade: z.string().trim().default('B'),
  booksVerified: z.boolean().default(false),
  waterAuditVariancePct: z.number().finite().nullable().optional().default(null),
  waterAuditStatus: z
    .enum(['Verified', 'Under-Reported', 'Over-Stated Red Flag', 'Baseline Calculated'])
    .nullable()
    .optional()
    .default(null),
  waterImpliedMonthlyRevenue: z.number().finite().positive().nullable().optional().default(null),
  eiaElectricCentsPerKwh: z.number().finite().nonnegative().nullable().optional().default(null),
  eiaGasDollarsPerMcf: z.number().finite().nonnegative().nullable().optional().default(null),
  eiaState: z.string().trim().nullable().optional().default(null),
  dataConfidencePct: z.number().finite().min(0).max(96).default(45),
  /**
   * Canonical BOV scenario anchors (single source of truth). When canonicalValue > 0,
   * the advisor band and Open/Target/Walk figures are pinned to canonical numbers only:
   * Target/Walk/Close may only be the ask, the canonical value, or the canonical SBA
   * support — the advisor never invents its own price points.
   */
  canonicalValue: z.number().finite().min(0).optional(),
  canonicalSbaSupport: z.number().finite().min(0).optional(),
  /** Verbatim canonical lease structure, e.g. "10 yrs + 2×5yr options (ASSUMED 5 yrs/option)" */
  leaseStructureLabel: z.string().trim().optional(),
});

export type DealAdvisorInput = z.input<typeof dealAdvisorInputSchema>;
export type ParsedDealAdvisorInput = z.output<typeof dealAdvisorInputSchema>;

export const valuationBandSchema = z.object({
  low: z.number().finite().min(0),
  mid: z.number().finite().min(0),
  high: z.number().finite().min(0),
  assetFloorApplied: z.boolean(),
  sbaCapApplied: z.boolean(),
  lowRationale: z.string().min(1),
  midRationale: z.string().min(1),
  highRationale: z.string().min(1),
});

export type ValuationBand = z.infer<typeof valuationBandSchema>;

export const askingVerdictStatusSchema = z.enum([
  'no_asking_price',
  'underpriced',
  'fairly_priced',
  'overpriced',
  'sba_unbankable',
]);

export type AskingVerdictStatus = z.infer<typeof askingVerdictStatusSchema>;

export const askingPriceVerdictSchema = z.object({
  status: askingVerdictStatusSchema,
  label: z.string().min(1),
  varianceDollars: z.number().finite(),
  variancePct: z.number().finite(),
  tone: z.enum(['emerald', 'amber', 'red', 'slate']),
  summary: z.string().min(1),
});

export type AskingPriceVerdict = z.infer<typeof askingPriceVerdictSchema>;

export const advisoryBulletSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  detail: z.string().min(1),
  metricTag: z.string().min(1),
  tone: z.enum(['positive', 'warning', 'danger', 'neutral']),
  dollarImpact: z.number().finite().optional(),
});

export type AdvisoryBullet = z.infer<typeof advisoryBulletSchema>;

export const buyerPlaybookSchema = z.object({
  headlineVerdict: z.string().min(1),
  openingOffer: z.number().finite().min(0),
  targetClose: z.number().finite().min(0),
  hardWalkAway: z.number().finite().min(0),
  recommendedStructure: z.string().min(1),
  structureRationale: z.string().min(1),
  leveragePoints: z.array(advisoryBulletSchema).min(1),
  nextSteps: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]),
});

export type BuyerPlaybook = z.infer<typeof buyerPlaybookSchema>;

export const sellerPlaybookSchema = z.object({
  headlineVerdict: z.string().min(1),
  recommendedListPrice: z.number().finite().min(0),
  expectedClosePrice: z.number().finite().min(0),
  walkAwayFloor: z.number().finite().min(0),
  recommendedStructure: z.string().min(1),
  structureRationale: z.string().min(1),
  valueBoosters: z.array(advisoryBulletSchema).min(1),
  buyerObjections: z.array(advisoryBulletSchema).min(1),
});

export type SellerPlaybook = z.infer<typeof sellerPlaybookSchema>;

export const dealAdvisoryResultSchema = z.object({
  band: valuationBandSchema,
  askingVerdict: askingPriceVerdictSchema,
  whatNumbersTellYou: z.array(advisoryBulletSchema).min(3).max(5),
  buyer: buyerPlaybookSchema,
  seller: sellerPlaybookSchema,
  briefText: z.object({
    buyer: z.string().min(1),
    seller: z.string().min(1),
  }),
});

export type DealAdvisoryResult = z.infer<typeof dealAdvisoryResultSchema>;
