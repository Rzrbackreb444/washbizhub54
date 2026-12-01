import { z } from 'zod';

export const FUNDING_PURPOSES = [
  'Acquisition',
  'Retool',
  'Working Capital',
  'Equipment',
] as const;

export type FundingPurpose = (typeof FUNDING_PURPOSES)[number];

export const FUNDING_CREDIT_TIERS = [
  '720+ (Excellent)',
  '680-719 (Good)',
  '640-679 (Fair)',
  'Under 640',
] as const;

export type FundingCreditTier = (typeof FUNDING_CREDIT_TIERS)[number];

export const fundingInquirySchema = z.object({
  partnerTag: z
    .string()
    .trim()
    .min(1, 'Partner selection is required.')
    .max(120, 'Partner tag must be 120 characters or fewer.')
    .default('General Lender Match'),
  name: z
    .string()
    .trim()
    .min(2, 'Full name is required.')
    .max(120, 'Name must be 120 characters or fewer.'),
  email: z
    .string()
    .trim()
    .email('Enter a valid email address.')
    .max(160, 'Email must be 160 characters or fewer.'),
  phone: z
    .string()
    .trim()
    .min(7, 'Enter a valid phone number.')
    .max(40, 'Phone must be 40 characters or fewer.'),
  targetAmount: z.coerce
    .number()
    .finite('Enter a valid dollar amount.')
    .min(5_000, 'Target funding amount must be at least $5,000.')
    .max(50_000_000, 'Target funding amount cannot exceed $50,000,000.'),
  purpose: z.enum(FUNDING_PURPOSES, {
    error: 'Select a funding purpose (Acquisition, Retool, Working Capital, or Equipment).',
  }),
  creditTier: z.enum(FUNDING_CREDIT_TIERS, {
    error: 'Select your credit tier.',
  }),
  notes: z
    .string()
    .trim()
    .max(2000, 'Notes must be 2,000 characters or fewer.')
    .optional()
    .default(''),
  propertyLabel: z.string().trim().max(220).optional().default(''),
  activeAskingPrice: z.coerce.number().min(0).max(100_000_000).optional(),
  activeMaxSbaLoan: z.coerce.number().min(0).max(100_000_000).optional(),
  activeRetoolCapex: z.coerce.number().min(0).max(50_000_000).optional(),
});

export type FundingInquiryInput = z.infer<typeof fundingInquirySchema>;

export interface FundingInquiryRecord extends FundingInquiryInput {
  id: string;
  source: 'funding_hub';
  createdAtIso: string;
}
