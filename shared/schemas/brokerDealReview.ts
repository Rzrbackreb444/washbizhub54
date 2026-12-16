import { z } from 'zod';

/**
 * Strict Zod schema for the inline "Request Broker Deal Review" drawer
 * rendered from the Contextual Deal Action Bar below analyzed stores.
 *
 * Persisted to Firestore `brokerLeads` (`source: 'deal_analyzer_review'`)
 * and routed via Resend to `nick@washbizhub.com`.
 */
export const brokerDealReviewSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Please enter your full name.')
      .max(120, 'Name must be 120 characters or fewer.'),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Please enter a valid email address.')
      .max(160, 'Email must be 160 characters or fewer.'),
    phone: z
      .string()
      .trim()
      .min(7, 'Please enter a valid phone number.')
      .max(40, 'Phone number must be 40 characters or fewer.')
      .refine((v) => v.replace(/\D/g, '').length >= 7, 'Please enter a valid phone number.'),
    askingPrice: z
      .number({ message: 'Asking price must be a valid number.' })
      .finite('Asking price must be a valid number.')
      .min(0, 'Asking price cannot be negative.')
      .max(50_000_000, 'Asking price exceeds maximum supported threshold ($50M).'),
    address: z
      .string()
      .trim()
      .min(3, 'Property address is required.')
      .max(220, 'Property address must be 220 characters or fewer.'),
    cleanbiGrade: z
      .string()
      .trim()
      .max(16, 'Grade label is too long.')
      .optional()
      .default(''),
    cleanbiScore: z
      .number()
      .finite()
      .min(0)
      .max(100)
      .optional()
      .default(0),
    targetState: z
      .string()
      .trim()
      .max(80, 'Target state must be 80 characters or fewer.')
      .optional()
      .default(''),
    timeline: z
      .string()
      .trim()
      .max(80, 'Timeline must be 80 characters or fewer.')
      .optional()
      .default(''),
    notes: z
      .string()
      .trim()
      .max(2000, 'Notes must be 2,000 characters or fewer.')
      .optional()
      .default(''),
    source: z
      .enum(['deal_analyzer_review', 'broker_desk_inquiry', 'broker_elite_inquiry'])
      .default('deal_analyzer_review'),
  })
  .strict();

export type BrokerDealReviewInput = z.infer<typeof brokerDealReviewSchema>;
