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

export const FUNDING_INQUIRY_STATUSES = [
  'new',
  'contacted',
  'submitted',
  'funded',
  'closed',
] as const;

export type FundingInquiryStatus = (typeof FUNDING_INQUIRY_STATUSES)[number];

export const FUNDING_INQUIRY_STATUS_LABELS: Record<FundingInquiryStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  submitted: 'Submitted',
  funded: 'Funded',
  closed: 'Closed',
};

export const fundingInquiryStatusSchema = z.enum(FUNDING_INQUIRY_STATUSES, {
  error: 'Select a valid status (new, contacted, submitted, funded, or closed).',
});

export const fundingInquiryIdSchema = z
  .string()
  .trim()
  .min(1, 'Inquiry ID is required.')
  .max(128, 'Inquiry ID must be 128 characters or fewer.')
  .regex(/^[a-zA-Z0-9_-]+$/, 'Inquiry ID contains invalid characters.');

export const fundingInquiryStatusUpdateSchema = z.object({
  inquiryId: fundingInquiryIdSchema,
  status: fundingInquiryStatusSchema,
});

export type FundingInquiryStatusUpdateInput = z.infer<typeof fundingInquiryStatusUpdateSchema>;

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
    .toLowerCase()
    .email('Enter a valid email address.')
    .max(160, 'Email must be 160 characters or fewer.'),
  phone: z
    .string()
    .trim()
    .min(7, 'Enter a valid phone number.')
    .max(40, 'Phone must be 40 characters or fewer.')
    .refine((v) => v.replace(/\D/g, '').length >= 7, 'Enter a valid phone number.'),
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
}).strict();

export type FundingInquiryInput = z.infer<typeof fundingInquirySchema>;

export interface FundingInquiryRecord extends FundingInquiryInput {
  id: string;
  source: 'funding_hub';
  status: FundingInquiryStatus;
  createdAtIso: string;
  updatedAtIso?: string;
}

export interface FundingEmailLogSummary {
  id: string;
  inquiryId?: string;
  templateKey: string;
  to: string;
  subject: string;
  status: 'sent' | 'failed' | 'queued';
  provider: string;
  providerMessageId: string;
  errorMessage: string;
  metadataSummary: string;
  createdAtIso: string;
}

export interface FundingLeadWithEmails extends FundingInquiryRecord {
  emailLogs: FundingEmailLogSummary[];
  latestEmailLog: FundingEmailLogSummary | null;
}

export interface FundingLeadFilterOptions {
  status?: FundingInquiryStatus | '';
  partnerTag?: string;
  search?: string;
}

export interface FundingLeadsKpis {
  totalLeads: number;
  activePipelineCount: number;
  totalRequestedVolume: number;
  fundedVolume: number;
  fundedCount: number;
  emailsDeliveredCount: number;
  emailsFailedCount: number;
}

export function normalizeFundingInquiryStatus(raw: unknown): FundingInquiryStatus {
  const parsed = fundingInquiryStatusSchema.safeParse(
    typeof raw === 'string' ? raw.trim().toLowerCase() : raw
  );
  return parsed.success ? parsed.data : 'new';
}

/**
 * Joins Firestore `fundingInquiries` with `email_logs` primarily by exact `emailLog.inquiryId === inquiry.id`,
 * with a fallback match for legacy funding inquiry email logs that embed the inquiry ID inside
 * `metadataSummary` or `subject`.
 */
export function joinFundingInquiriesWithEmailLogs(
  inquiries: readonly FundingInquiryRecord[],
  emailLogs: readonly FundingEmailLogSummary[]
): FundingLeadWithEmails[] {
  const byInquiryId = new Map<string, FundingEmailLogSummary[]>();
  const legacyFundingLogs: FundingEmailLogSummary[] = [];

  for (const log of emailLogs) {
    const cleanId = typeof log.inquiryId === 'string' ? log.inquiryId.trim() : '';
    if (cleanId) {
      const bucket = byInquiryId.get(cleanId) ?? [];
      bucket.push(log);
      byInquiryId.set(cleanId, bucket);
    } else if (log.templateKey === 'funding_inquiry_admin_alert') {
      legacyFundingLogs.push(log);
    }
  }

  return [...inquiries]
    .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
    .map((inq) => {
      const matched = [...(byInquiryId.get(inq.id) ?? [])];
      if (matched.length === 0 && legacyFundingLogs.length > 0) {
        for (const legacy of legacyFundingLogs) {
          if (
            legacy.metadataSummary.includes(inq.id) ||
            legacy.subject.includes(inq.id)
          ) {
            matched.push(legacy);
          }
        }
      }
      matched.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
      return {
        ...inq,
        emailLogs: matched,
        latestEmailLog: matched[0] ?? null,
      };
    });
}

export function collectFundingPartnerTags(
  leads: readonly FundingInquiryRecord[]
): string[] {
  const unique = new Set<string>();
  for (const lead of leads) {
    const tag = lead.partnerTag.trim();
    if (tag) unique.add(tag);
  }
  return Array.from(unique).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );
}

export function filterFundingLeads<T extends FundingInquiryRecord>(
  leads: readonly T[],
  options: FundingLeadFilterOptions
): T[] {
  const targetStatus = options.status?.trim() || '';
  const targetPartner = options.partnerTag?.trim().toLowerCase() || '';
  const query = options.search?.trim().toLowerCase() || '';

  return leads.filter((lead) => {
    if (targetStatus && lead.status !== targetStatus) return false;
    if (targetPartner && lead.partnerTag.trim().toLowerCase() !== targetPartner) {
      return false;
    }
    if (query) {
      const haystack = [
        lead.id,
        lead.name,
        lead.email,
        lead.phone,
        lead.partnerTag,
        lead.purpose,
        lead.creditTier,
        lead.propertyLabel,
        lead.notes,
        lead.status,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function computeFundingLeadsKpis(
  leads: readonly FundingLeadWithEmails[]
): FundingLeadsKpis {
  let activePipelineCount = 0;
  let totalRequestedVolume = 0;
  let fundedVolume = 0;
  let fundedCount = 0;
  let emailsDeliveredCount = 0;
  let emailsFailedCount = 0;

  for (const lead of leads) {
    const amount = Number.isFinite(lead.targetAmount) ? lead.targetAmount : 0;
    totalRequestedVolume += amount;
    if (lead.status === 'new' || lead.status === 'contacted' || lead.status === 'submitted') {
      activePipelineCount += 1;
    }
    if (lead.status === 'funded') {
      fundedCount += 1;
      fundedVolume += amount;
    }
    if (lead.latestEmailLog?.status === 'sent') {
      emailsDeliveredCount += 1;
    } else if (lead.latestEmailLog?.status === 'failed') {
      emailsFailedCount += 1;
    }
  }

  return {
    totalLeads: leads.length,
    activePipelineCount,
    totalRequestedVolume,
    fundedVolume,
    fundedCount,
    emailsDeliveredCount,
    emailsFailedCount,
  };
}

/**
 * Builds the `/laundromat-valuation-calculator` path with query parameters so opening a
 * funding lead hydrates the exact synced deal inside Deal Simulator Pro.
 */
export function buildValuationCalculatorUrlForLead(
  lead: Pick<
    FundingInquiryRecord,
    | 'id'
    | 'name'
    | 'partnerTag'
    | 'purpose'
    | 'propertyLabel'
    | 'targetAmount'
    | 'activeAskingPrice'
    | 'activeRetoolCapex'
  >
): string {
  const params = new URLSearchParams();
  const label =
    lead.propertyLabel.trim() ||
    `${lead.name.trim()} — ${lead.partnerTag.trim()} (${lead.purpose})`;
  params.set('address', label.slice(0, 140));

  const resolvedAsk =
    typeof lead.activeAskingPrice === 'number' &&
    Number.isFinite(lead.activeAskingPrice) &&
    lead.activeAskingPrice >= 25_000
      ? Math.round(lead.activeAskingPrice)
      : lead.purpose === 'Acquisition' && lead.targetAmount >= 25_000
        ? Math.round(lead.targetAmount / 0.85)
        : lead.targetAmount >= 25_000
          ? Math.round(lead.targetAmount)
          : null;

  if (resolvedAsk !== null) {
    params.set('ask', String(resolvedAsk));
  }

  const resolvedCapex =
    typeof lead.activeRetoolCapex === 'number' &&
    Number.isFinite(lead.activeRetoolCapex) &&
    lead.activeRetoolCapex > 0
      ? Math.round(lead.activeRetoolCapex)
      : (lead.purpose === 'Retool' || lead.purpose === 'Equipment') && lead.targetAmount > 0
        ? Math.round(lead.targetAmount)
        : null;

  if (resolvedCapex !== null) {
    params.set('capex', String(resolvedCapex));
  }

  params.set('inquiryId', lead.id);
  return `/laundromat-valuation-calculator?${params.toString()}`;
}

export const fundingPartnerClickSchema = z.object({
  partnerId: z
    .string()
    .trim()
    .min(1, 'Partner ID is required.')
    .max(64, 'Partner ID must be 64 characters or fewer.')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Partner ID contains invalid characters.'),
  dealValue: z.coerce
    .number()
    .finite('Deal value must be a valid number.')
    .min(0, 'Deal value cannot be negative.')
    .max(100_000_000, 'Deal value cannot exceed $100,000,000.')
    .optional()
    .default(0),
  source: z
    .string()
    .trim()
    .min(1, 'Source route is required.')
    .max(200, 'Source route must be 200 characters or fewer.')
    .optional()
    .default('/funding'),
  sessionId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
});

export type FundingPartnerClickInput = z.infer<typeof fundingPartnerClickSchema>;

/**
 * Resolves the numeric deal value associated with an outbound funding partner click
 * from the active Deal Simulator context (or 0 when no deal is synced).
 */
export function resolveFundingPartnerDealValue(params: {
  hasActiveDeal: boolean;
  defaultPurpose: FundingPurpose;
  activeAskingPrice: number;
  activeMaxSbaLoan: number;
  activeRetoolCapex: number;
}): number {
  if (!params.hasActiveDeal) return 0;

  const sanitize = (n: number): number =>
    Number.isFinite(n) && n > 0 ? Math.min(100_000_000, Math.round(n)) : 0;

  if (params.defaultPurpose === 'Equipment' || params.defaultPurpose === 'Retool') {
    const capex = sanitize(params.activeRetoolCapex);
    if (capex > 0) return capex;
    return sanitize(params.activeAskingPrice);
  }

  const ask = sanitize(params.activeAskingPrice);
  if (ask > 0) return ask;
  return sanitize(params.activeMaxSbaLoan);
}

