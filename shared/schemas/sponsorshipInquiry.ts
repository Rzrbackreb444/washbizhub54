import { z } from 'zod';
import { SPONSOR_CATEGORIES } from '../../src/config/sponsorship-packages.ts';

function isSafeHttpUrl(raw: string): boolean {
  if (!raw) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const SPONSORSHIP_START_WINDOWS = [
  'Immediate (Next 7 Days)',
  'Next Month',
  'Next Quarter',
  'Planning / Requesting Media Kit',
] as const;

export type SponsorshipStartWindow = (typeof SPONSORSHIP_START_WINDOWS)[number];

export const sponsorshipInquirySchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, 'Please enter your company or brand name.')
    .max(120, 'Company name must be 120 characters or fewer.'),
  contactName: z
    .string()
    .trim()
    .min(2, 'Please enter your full name.')
    .max(120, 'Name must be 120 characters or fewer.'),
  email: z
    .string()
    .trim()
    .email('Please enter a valid work email address.')
    .max(160, 'Email must be 160 characters or fewer.'),
  phone: z
    .string()
    .trim()
    .max(40, 'Phone number must be 40 characters or fewer.')
    .optional()
    .default(''),
  websiteUrl: z
    .string()
    .trim()
    .max(240, 'Website URL must be 240 characters or fewer.')
    .optional()
    .default('')
    .refine((val) => isSafeHttpUrl(val), {
      message: 'Website URL must start with https:// or http://.',
    }),
  category: z.enum(SPONSOR_CATEGORIES),
  networkScope: z.enum(['flagship_84k', 'full_network_117k']),
  termMonths: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]),
  estimatedMonthlyUsd: z
    .number()
    .finite('Estimated monthly budget must be a valid number.')
    .min(0)
    .max(100000),
  estimatedContractTotalUsd: z
    .number()
    .finite('Estimated contract total must be a valid number.')
    .min(0)
    .max(1200000),
  packageSummary: z
    .string()
    .trim()
    .min(3, 'Please select at least one placement or describe your package.')
    .max(1200, 'Package summary must be 1,200 characters or fewer.'),
  targetStartWindow: z.enum(SPONSORSHIP_START_WINDOWS),
  notes: z
    .string()
    .trim()
    .max(2000, 'Campaign notes must be 2,000 characters or fewer.')
    .optional()
    .default(''),
});

export type SponsorshipInquiryInput = z.infer<typeof sponsorshipInquirySchema>;
