import { z } from 'zod';

export const BROKER_INQUIRY_PROPERTY_TYPES = ['leased_store', 'store_plus_real_estate'] as const;
export type BrokerInquiryPropertyType = (typeof BROKER_INQUIRY_PROPERTY_TYPES)[number];

export const BROKER_INQUIRY_TIMELINES = [
  'ready_now',
  '3_6_months',
  '6_12_plus_months',
  'confidential_valuation',
] as const;
export type BrokerInquiryTimeline = (typeof BROKER_INQUIRY_TIMELINES)[number];

export const brokerInquiryBovSnapshotSchema = z
  .object({
    asIsLow: z.number().min(0).max(100_000_000),
    asIsTarget: z.number().min(0).max(100_000_000),
    asIsHigh: z.number().min(0).max(100_000_000),
    exitOptimizedTarget: z.number().min(0).max(100_000_000),
    impliedMultiple: z.number().min(0).max(20),
    sbaBankabilityScore: z.number().min(0).max(100),
    sbaBankabilityStatus: z.string().trim().max(80),
    cleanbiGrade: z.string().trim().max(10),
    cleanbiScore: z.number().min(0).max(100),
    leaseTermBand: z.string().trim().max(32),
    assumptionsDisclosure: z.string().trim().max(300).optional(),
    verifiedSignalsSummary: z.string().trim().max(260).optional(),
    redFlags: z.array(z.string().trim().max(180)).max(8).optional(),
    topMoves: z.array(z.string().trim().max(180)).max(3).optional(),
    liveProvidersCount: z.number().min(0).max(20).optional(),
    totalProvidersChecked: z.number().min(0).max(20).optional(),
    demandIndex: z.number().min(0).max(100).optional(),
    rivalIndex: z.number().min(0).max(100).optional(),
    utilitySolarIndex: z.number().min(0).max(100).optional(),
    buildingLeaseIndex: z.number().min(0).max(100).optional(),
    hudTwoBrFmr: z.number().min(0).max(25_000).nullable().optional(),
    walkScore: z.number().min(0).max(100).nullable().optional(),
    electricCentsKwh: z.number().min(0).max(200).nullable().optional(),
    solarOffsetAnnualUsd: z.number().min(0).max(500_000).nullable().optional(),
    buildingSqFt: z.number().min(0).max(500_000).nullable().optional(),
    benchmarkRentPerSqFt: z.number().min(0).max(500).nullable().optional(),
    perplexityRentRange: z.string().trim().max(140).nullable().optional(),
  })
  .strict()
  .optional();

export type BrokerInquiryBovSnapshot = z.infer<typeof brokerInquiryBovSnapshotSchema>;

export const brokerInquirySchema = z.object({
  inquiryId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]+$/)
    .min(4)
    .max(128)
    .optional(),
  ownerName: z.string().trim().min(2, 'Please enter your name.').max(120),
  phone: z
    .string()
    .trim()
    .min(7, 'Please enter a valid phone number for call/text.')
    .max(40)
    .refine((v) => v.replace(/\D/g, '').length >= 7, 'Please enter a valid phone number for call/text.'),
  email: z.string().trim().toLowerCase().email('Please enter a valid email address.').max(160),
  storeLocation: z
    .string()
    .trim()
    .min(2, 'Please enter your store city/state or street address.')
    .max(220),
  annualGross: z.number().min(0).max(100_000_000),
  annualCashFlow: z.number().min(0).max(100_000_000),
  propertyType: z.enum(BROKER_INQUIRY_PROPERTY_TYPES),
  exitTimeline: z.enum(BROKER_INQUIRY_TIMELINES),
  notes: z.string().trim().max(2000).default(''),
  sourceRoute: z.string().trim().min(1).max(120).default('/sell'),
  bovSnapshot: brokerInquiryBovSnapshotSchema,
}).strict();

export type BrokerInquiryPayload = z.infer<typeof brokerInquirySchema>;
