import { z } from 'zod';

export const NATIVE_BUYER_FINANCING_TYPES = [
  'sba_7a',
  'cash',
  'seller_finance',
  'equipment_combo',
] as const;

export type NativeBuyerFinancingType = (typeof NATIVE_BUYER_FINANCING_TYPES)[number];

export const NATIVE_BUYER_FINANCING_LABELS: Readonly<Record<NativeBuyerFinancingType, string>> = {
  sba_7a: 'SBA 7(a) Acquisition Loan',
  cash: 'All-Cash Purchase',
  seller_finance: 'Seller Financing',
  equipment_combo: 'Equipment + SBA / Bridge Combo',
};

export const nativeBuyerIntakeSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(120, 'Full name must be 120 characters or fewer.'),
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address.')
    .max(160, 'Email must be 160 characters or fewer.'),
  phone: z
    .string()
    .trim()
    .min(7, 'Phone number must be at least 7 characters.')
    .max(40, 'Phone number must be 40 characters or fewer.'),
  targetMarket: z
    .string()
    .trim()
    .min(2, 'Please specify your target city, metro, or state.')
    .max(180, 'Target market must be 180 characters or fewer.'),
  targetBudget: z.coerce
    .number({
      message: 'Target budget must be a valid dollar amount greater than $0.',
    })
    .finite('Target budget must be a finite number.')
    .gt(0, 'Target budget must be greater than $0.')
    .max(100_000_000, 'Target budget cannot exceed $100,000,000.'),
  financingType: z.enum(NATIVE_BUYER_FINANCING_TYPES, {
    message: 'Please select a financing structure.',
  }),
  notes: z
    .string()
    .trim()
    .max(2000, 'Notes must be 2,000 characters or fewer.')
    .optional()
    .default(''),
  confidentialityAck: z.literal(true, {
    message: 'You must acknowledge confidential Grand Stage Exits buyer intake handling.',
  }),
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
});

export type NativeBuyerIntakeInput = z.infer<typeof nativeBuyerIntakeSchema>;
