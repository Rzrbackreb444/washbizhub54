import { z } from 'zod';

export const BUYER_FINANCING_TYPES = [
  'SBA 7(a)',
  'Cash',
  'Seller Financing',
  'Conventional',
  'Undecided',
] as const;

export type BuyerFinancingType = (typeof BUYER_FINANCING_TYPES)[number];

export const BUYER_EXPERIENCE_LEVELS = [
  'First-Time Buyer',
  'Existing Operator',
  'Multi-Store / Investor',
] as const;

export type BuyerExperienceLevel = (typeof BUYER_EXPERIENCE_LEVELS)[number];

export const BUYER_TIMELINES = [
  'Immediate (0-30d)',
  '1-3 Months',
  '3-6 Months',
  '6+ Months',
] as const;

export type BuyerLeadTimeline = (typeof BUYER_TIMELINES)[number];

export const BUYER_CRM_STAGES = [
  'New',
  'Contacted',
  'NDA Signed',
  'Pre-Qualified',
  'Touring',
  'Under LOI',
  'Closed',
  'Archived',
] as const;

export type BuyerCrmStage = (typeof BUYER_CRM_STAGES)[number];

export const BUYER_LEAD_SOURCES = [
  'Website Intake',
  'Facebook Group',
  'Manual Entry',
  'Referral',
  'Broker Desk',
  'Other',
] as const;

export const BUYER_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export const US_STATE_CODES = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'DC',
]);

export function normalizeTargetStatesInput(
  input: string | string[] | null | undefined
): string[] {
  if (!input) return [];
  const rawParts = Array.isArray(input)
    ? input
    : input.split(/[,;\n/|]+/);
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const part of rawParts) {
    const trimmed = String(part ?? '').trim().slice(0, 64);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(trimmed);
    if (normalized.length >= 12) break;
  }
  return normalized;
}

/**
 * Extracts valid 2-3 character uppercase state codes for legacy `verified_buyers.targetStates`
 * compatibility with BrokerDeskView matching and Firestore rules.
 */
export function extractLegacyStateCodes(targetStates: string[]): string[] {
  const found: string[] = [];
  for (const entry of targetStates) {
    const upper = entry.toUpperCase();
    if (upper === 'NAT' || upper.includes('NATIONWIDE') || upper.includes('ANY US')) {
      if (!found.includes('NAT')) found.push('NAT');
      continue;
    }
    const tokens = upper.match(/\b[A-Z]{2}\b/g) ?? [];
    for (const token of tokens) {
      if (US_STATE_CODES.has(token) && !found.includes(token)) {
        found.push(token);
      }
    }
  }
  return found.length > 0 ? found.slice(0, 12) : ['NAT'];
}

export function mapStageToLegacyPipeline(
  stage: BuyerCrmStage
): 'new' | 'contacted' | 'pof_verified' | 'matched' {
  switch (stage) {
    case 'New':
      return 'new';
    case 'Contacted':
    case 'NDA Signed':
    case 'Archived':
      return 'contacted';
    case 'Pre-Qualified':
      return 'pof_verified';
    case 'Touring':
    case 'Under LOI':
    case 'Closed':
      return 'matched';
  }
}

export function mapLegacyPipelineToStage(
  pipelineStatus?: string | null,
  qualification?: string | null
): BuyerCrmStage {
  if (pipelineStatus === 'matched') return 'Touring';
  if (pipelineStatus === 'pof_verified') return 'Pre-Qualified';
  if (pipelineStatus === 'contacted') return 'Contacted';
  if (qualification === 'sba_prequal' || qualification === 'pof_verified') {
    return 'Pre-Qualified';
  }
  return 'New';
}

export function mapTimelineToLegacy(
  timeline: BuyerLeadTimeline
): 'immediate_30d' | '1_3_months' | '3_6_months' | '6_12_months' {
  switch (timeline) {
    case 'Immediate (0-30d)':
      return 'immediate_30d';
    case '1-3 Months':
      return '1_3_months';
    case '3-6 Months':
      return '3_6_months';
    case '6+ Months':
      return '6_12_months';
  }
}

export function mapLegacyTimelineToCrm(timeline?: string | null): BuyerLeadTimeline {
  switch (timeline) {
    case 'immediate_30d':
    case 'Immediate (0-30d)':
      return 'Immediate (0-30d)';
    case '1_3_months':
    case '1-3 Months':
      return '1-3 Months';
    case '3_6_months':
    case '3-6 Months':
      return '3-6 Months';
    case '6_12_months':
    case 'exploring':
    case 'flexible':
    case '6+ Months':
      return '6+ Months';
    default:
      return '1-3 Months';
  }
}

export function mapLegacySourceToCrm(source?: string | null): string {
  if (!source || !source.trim()) return 'Website Intake';
  if (source === 'public_intake') return 'Website Intake';
  if (source === 'broker_desk') return 'Broker Desk';
  return source.trim().slice(0, 80);
}

const nullableMoneySchema = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val, ctx): number | null => {
    if (val === null || val === undefined) return null;
    if (typeof val === 'string') {
      const cleaned = val.replace(/[$,\s]/g, '').trim();
      if (!cleaned) return null;
      const parsed = Number(cleaned);
      if (!Number.isFinite(parsed)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Enter a valid dollar amount.',
        });
        return z.NEVER;
      }
      return Math.round(parsed);
    }
    if (!Number.isFinite(val)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter a valid dollar amount.',
      });
      return z.NEVER;
    }
    return Math.round(val);
  })
  .refine((val) => val === null || (val >= 0 && val <= 100_000_000), {
    message: 'Amount must be between $0 and $100,000,000.',
  });

const targetStatesInputSchema = z
  .union([z.array(z.string()), z.string()])
  .transform((val) => normalizeTargetStatesInput(val));

export const buyerLeadSchema = z.object({
  id: z.string().regex(BUYER_ID_REGEX, 'Invalid buyer ID format.'),
  fullName: z.string().trim().min(1, 'Full name is required.').max(120, 'Name must be 120 characters or fewer.'),
  email: z.string().trim().email('Enter a valid email address.').max(160),
  phone: z.string().trim().max(40).default(''),
  targetStates: z.array(z.string().trim().min(1).max(64)).max(12).default([]),
  minBudget: z.number().min(0).max(100_000_000).nullable(),
  maxBudget: z.number().min(0).max(100_000_000).nullable(),
  liquidCapital: z.number().min(0).max(100_000_000).nullable(),
  financingType: z.enum(BUYER_FINANCING_TYPES).default('Undecided'),
  preApproved: z.boolean().default(false),
  experienceLevel: z.enum(BUYER_EXPERIENCE_LEVELS).default('First-Time Buyer'),
  timeline: z.enum(BUYER_TIMELINES).default('1-3 Months'),
  stage: z.enum(BUYER_CRM_STAGES).default('New'),
  source: z.string().trim().max(80).default('Manual Entry'),
  criteriaNotes: z.string().trim().max(2000).default(''),
  brokerNotes: z.string().trim().max(4000).default(''),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type BuyerLead = z.infer<typeof buyerLeadSchema>;

export const createBuyerLeadInputSchema = z
  .object({
    fullName: z.string().trim().min(1, 'Full name is required.').max(120, 'Name must be 120 characters or fewer.'),
    email: z.string().trim().email('Enter a valid email address.').max(160),
    phone: z.string().trim().max(40).optional().default(''),
    targetStates: targetStatesInputSchema.optional().default([]),
    minBudget: nullableMoneySchema.optional().default(null),
    maxBudget: nullableMoneySchema.optional().default(null),
    liquidCapital: nullableMoneySchema.optional().default(null),
    financingType: z.enum(BUYER_FINANCING_TYPES).optional().default('Undecided'),
    preApproved: z.boolean().optional().default(false),
    experienceLevel: z.enum(BUYER_EXPERIENCE_LEVELS).optional().default('First-Time Buyer'),
    timeline: z.enum(BUYER_TIMELINES).optional().default('1-3 Months'),
    stage: z.enum(BUYER_CRM_STAGES).optional().default('New'),
    source: z.string().trim().min(1).max(80).optional().default('Manual Entry'),
    criteriaNotes: z.string().trim().max(2000).optional().default(''),
    brokerNotes: z.string().trim().max(4000).optional().default(''),
  })
  .superRefine((data, ctx) => {
    if (
      data.minBudget !== null &&
      data.maxBudget !== null &&
      data.maxBudget < data.minBudget
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxBudget'],
        message: 'Max budget must be greater than or equal to min budget.',
      });
    }
  });

export type CreateBuyerLeadInput = z.infer<typeof createBuyerLeadInputSchema>;

export const updateBuyerLeadInputSchema = z
  .object({
    fullName: z.string().trim().min(1, 'Full name is required.').max(120).optional(),
    email: z.string().trim().email('Enter a valid email address.').max(160).optional(),
    phone: z.string().trim().max(40).optional(),
    targetStates: targetStatesInputSchema.optional(),
    minBudget: nullableMoneySchema.optional(),
    maxBudget: nullableMoneySchema.optional(),
    liquidCapital: nullableMoneySchema.optional(),
    financingType: z.enum(BUYER_FINANCING_TYPES).optional(),
    preApproved: z.boolean().optional(),
    experienceLevel: z.enum(BUYER_EXPERIENCE_LEVELS).optional(),
    timeline: z.enum(BUYER_TIMELINES).optional(),
    stage: z.enum(BUYER_CRM_STAGES).optional(),
    source: z.string().trim().min(1).max(80).optional(),
    criteriaNotes: z.string().trim().max(2000).optional(),
    brokerNotes: z.string().trim().max(4000).optional(),
  })
  .superRefine((data, ctx) => {
    const definedKeys = Object.keys(data).filter(
      (k) => data[k as keyof typeof data] !== undefined
    );
    if (definedKeys.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide at least one field to update.',
      });
    }
    if (
      data.minBudget !== undefined &&
      data.maxBudget !== undefined &&
      data.minBudget !== null &&
      data.maxBudget !== null &&
      data.maxBudget < data.minBudget
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxBudget'],
        message: 'Max budget must be greater than or equal to min budget.',
      });
    }
  });

export type UpdateBuyerLeadInput = z.infer<typeof updateBuyerLeadInputSchema>;

export const buyerLeadFilterQuerySchema = z.object({
  search: z.string().trim().max(160).optional(),
  stage: z.enum(BUYER_CRM_STAGES).optional(),
  financingType: z.enum(BUYER_FINANCING_TYPES).optional(),
  minCapital: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    }),
  state: z.string().trim().max(64).optional(),
  preApproved: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') return undefined;
      if (typeof v === 'boolean') return v;
      if (v.toLowerCase() === 'true' || v === '1') return true;
      if (v.toLowerCase() === 'false' || v === '0') return false;
      return undefined;
    }),
});

export type BuyerLeadFilterParams = z.infer<typeof buyerLeadFilterQuerySchema>;

export function filterBuyerLeads(
  leads: BuyerLead[],
  filters: BuyerLeadFilterParams
): BuyerLead[] {
  const searchTerm = filters.search?.trim().toLowerCase() ?? '';
  const stateTerm = filters.state?.trim().toLowerCase() ?? '';

  return leads.filter((lead) => {
    if (filters.stage && lead.stage !== filters.stage) {
      return false;
    }
    if (filters.financingType && lead.financingType !== filters.financingType) {
      return false;
    }
    if (filters.preApproved !== undefined && lead.preApproved !== filters.preApproved) {
      return false;
    }
    if (
      filters.minCapital !== undefined &&
      (lead.liquidCapital === null || lead.liquidCapital < filters.minCapital)
    ) {
      return false;
    }
    if (stateTerm) {
      const targetMatch = lead.targetStates.some((loc) =>
        loc.toLowerCase().includes(stateTerm)
      );
      if (!targetMatch) return false;
    }
    if (searchTerm) {
      const haystack = [
        lead.fullName,
        lead.email,
        lead.phone,
        lead.targetStates.join(' '),
        lead.financingType,
        lead.experienceLevel,
        lead.source,
        lead.criteriaNotes,
        lead.brokerNotes,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchTerm)) {
        return false;
      }
    }
    return true;
  });
}

export interface BuyerCrmKpis {
  totalBuyers: number;
  totalLiquidCapital: number;
  preQualifiedOrNdaCount: number;
  newLeadsLast7Days: number;
}

export function computeBuyerCrmKpis(
  leads: BuyerLead[],
  nowMs: number = Date.now()
): BuyerCrmKpis {
  const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  let totalLiquidCapital = 0;
  let preQualifiedOrNdaCount = 0;
  let newLeadsLast7Days = 0;

  for (const lead of leads) {
    if (typeof lead.liquidCapital === 'number' && Number.isFinite(lead.liquidCapital)) {
      totalLiquidCapital += lead.liquidCapital;
    }
    if (
      lead.stage === 'Pre-Qualified' ||
      lead.stage === 'NDA Signed' ||
      lead.preApproved
    ) {
      preQualifiedOrNdaCount += 1;
    }
    const createdMs = Date.parse(lead.createdAt);
    if (Number.isFinite(createdMs) && createdMs >= sevenDaysAgoMs) {
      newLeadsLast7Days += 1;
    }
  }

  return {
    totalBuyers: leads.length,
    totalLiquidCapital,
    preQualifiedOrNdaCount,
    newLeadsLast7Days,
  };
}

/**
 * RFC-4180 CSV cell escaping with spreadsheet formula-injection neutralization.
 */
export function escapeBuyerCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent CSV spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const BUYER_CSV_HEADERS = [
  'ID',
  'Full Name',
  'Email',
  'Phone',
  'Target Markets',
  'Min Budget',
  'Max Budget',
  'Liquid Capital',
  'Financing Type',
  'Pre-Approved',
  'Experience Level',
  'Timeline',
  'Stage',
  'Source',
  'Criteria Notes',
  'Broker Notes',
  'Created At',
  'Updated At',
] as const;

export function serializeBuyerLeadsToCsv(leads: BuyerLead[]): string {
  const rows: string[] = [BUYER_CSV_HEADERS.map(escapeBuyerCsvCell).join(',')];
  for (const lead of leads) {
    rows.push(
      [
        lead.id,
        lead.fullName,
        lead.email,
        lead.phone,
        lead.targetStates.join('; '),
        lead.minBudget ?? '',
        lead.maxBudget ?? '',
        lead.liquidCapital ?? '',
        lead.financingType,
        lead.preApproved ? 'Yes' : 'No',
        lead.experienceLevel,
        lead.timeline,
        lead.stage,
        lead.source,
        lead.criteriaNotes,
        lead.brokerNotes,
        lead.createdAt,
        lead.updatedAt,
      ]
        .map(escapeBuyerCsvCell)
        .join(',')
    );
  }
  return rows.join('\r\n');
}

export function formatBuyerExportFilename(date: Date = new Date()): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `washbizhub-buyers-${yyyy}-${mm}-${dd}.csv`;
}
