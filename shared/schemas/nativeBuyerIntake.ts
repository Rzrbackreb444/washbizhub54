import { z } from 'zod';

export const NATIVE_BUYER_FINANCING_TYPES = [
  'sba_7a',
  'conventional',
  'seller_finance',
  'cash',
  'equipment_combo',
] as const;

export type NativeBuyerFinancingType = (typeof NATIVE_BUYER_FINANCING_TYPES)[number];

export const NATIVE_BUYER_FINANCING_LABELS: Readonly<Record<NativeBuyerFinancingType, string>> = {
  sba_7a: 'SBA 7(a) Acquisition Loan',
  conventional: 'Conventional / Bank Loan',
  seller_finance: 'Seller Financing',
  cash: 'All-Cash Purchase',
  equipment_combo: 'Equipment + SBA / Bridge Combo',
};

export const NATIVE_BUYER_BUDGET_RANGES = [
  'Under $150k',
  '$150k–$300k',
  '$300k–$500k',
  '$500k–$750k',
  '$750k–$1,000,000',
  'Over $1,000,000',
  'Not sure yet',
] as const;

export type NativeBuyerBudgetRange = (typeof NATIVE_BUYER_BUDGET_RANGES)[number];

export const NATIVE_BUYER_CASH_DOWN_RANGES = [
  'Under $50k',
  '$50k–$100k',
  '$100k–$200k',
  '$200k–$400k',
  'Over $400k',
  'Paying cash in full',
  'Not sure yet',
] as const;

export type NativeBuyerCashDownRange = (typeof NATIVE_BUYER_CASH_DOWN_RANGES)[number];

export const NATIVE_BUYER_TIMELINES = [
  'Ready now',
  'Within 1–3 months',
  'Within 3–6 months',
  '6+ months out',
  'Just researching for now',
] as const;

export type NativeBuyerTimeline = (typeof NATIVE_BUYER_TIMELINES)[number];

export const NATIVE_BUYER_EXPERIENCE_OPTIONS = [
  'First laundromat',
  'I own one laundromat now',
  'I own multiple laundromats',
  'Investor — looking for a store to add to a portfolio',
] as const;

export type NativeBuyerExperience = (typeof NATIVE_BUYER_EXPERIENCE_OPTIONS)[number];

export function budgetRangeToNumericUsd(range?: string): number {
  switch (range) {
    case 'Under $150k':
      return 150_000;
    case '$150k–$300k':
      return 300_000;
    case '$300k–$500k':
      return 500_000;
    case '$500k–$750k':
      return 750_000;
    case '$750k–$1,000,000':
      return 1_000_000;
    case 'Over $1,000,000':
      return 1_500_000;
    default:
      return 500_000;
  }
}

export function cashDownRangeToNumericUsd(range?: string, fallbackBudget = 500_000): number {
  switch (range) {
    case 'Under $50k':
      return 40_000;
    case '$50k–$100k':
      return 75_000;
    case '$100k–$200k':
      return 150_000;
    case '$200k–$400k':
      return 300_000;
    case 'Over $400k':
      return 500_000;
    case 'Paying cash in full':
      return fallbackBudget;
    default:
      return Math.round(fallbackBudget * 0.25);
  }
}

export const nativeBuyerIntakeSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(120, 'Full name must be 120 characters or fewer.'),
    email: z
      .string()
      .trim()
      .max(160, 'Email must be 160 characters or fewer.')
      .optional()
      .default('')
      .refine(
        (v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
        'Please enter a valid email address.'
      ),
    phone: z
      .string()
      .trim()
      .max(40, 'Phone number must be 40 characters or fewer.')
      .optional()
      .default('')
      .refine(
        (v) => v === '' || v.length >= 7,
        'Phone number must be at least 7 characters.'
      ),
    targetMarket: z
      .string()
      .trim()
      .min(2, 'Please specify your target city, metro, or state.')
      .max(180, 'Target market must be 180 characters or fewer.'),
    budgetRange: z.enum(NATIVE_BUYER_BUDGET_RANGES).optional(),
    targetBudget: z
      .union([z.number(), z.string()])
      .optional()
      .transform((val) => {
        if (val === undefined || val === null || val === '') return undefined;
        const n = typeof val === 'number' ? val : Number(String(val).replace(/[$,\s]/g, ''));
        return Number.isFinite(n) ? n : Number.NaN;
      }),
    cashDownAvailable: z.enum(NATIVE_BUYER_CASH_DOWN_RANGES).optional(),
    financingType: z
      .enum(NATIVE_BUYER_FINANCING_TYPES, {
        message: 'Please select a financing structure.',
      })
      .optional()
      .default('sba_7a'),
    timeline: z.enum(NATIVE_BUYER_TIMELINES).optional(),
    storeExperience: z.enum(NATIVE_BUYER_EXPERIENCE_OPTIONS).optional(),
    notes: z
      .string()
      .trim()
      .max(2000, 'Notes must be 2,000 characters or fewer.')
      .optional()
      .default(''),
    confidentialityAck: z
      .literal(true, {
        message: 'You must acknowledge confidential Grand Stage Exits buyer intake handling.',
      })
      .optional()
      .default(true),
    sourceRoute: z
      .string()
      .trim()
      .max(200)
      .optional()
      .default('/buyer-intake'),
    /** Hidden anti-bot honeypot field; must remain blank for real submissions. */
    website: z
      .string()
      .trim()
      .max(200)
      .optional()
      .default(''),
  })
  .superRefine((data, ctx) => {
    if (!data.email && !data.phone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['email'],
        message: 'Please provide at least an email address or a phone number.',
      });
    }
    if (data.targetBudget !== undefined) {
      if (!Number.isFinite(data.targetBudget) || data.targetBudget <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['targetBudget'],
          message: 'Target budget must be a valid dollar amount greater than $0.',
        });
      } else if (data.targetBudget > 100_000_000) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['targetBudget'],
          message: 'Target budget cannot exceed $100,000,000.',
        });
      }
    }
  })
  .transform((data) => ({
    ...data,
    targetBudget:
      data.targetBudget !== undefined && Number.isFinite(data.targetBudget) && data.targetBudget > 0
        ? data.targetBudget
        : budgetRangeToNumericUsd(data.budgetRange),
  }));

export type NativeBuyerIntakeInput = z.infer<typeof nativeBuyerIntakeSchema>;
