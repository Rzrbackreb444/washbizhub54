/**
 * Grand Stage Exits Server-Side CRM Webhook Forwarder
 *
 * Pushes structured lead payloads from WashBizHub's three brokerage intake funnels:
 *  1. Buyer-match intake (/due-diligence "Walking Away From a Bad Deal?" modal & /buy-a-laundromat)
 *  2. Seller valuation intake (/sell & /sell-your-laundromat)
 *  3. Broker / Elite desk inquiries (/api/broker/deal-review-lead & /api/broker/elite-inquiry)
 *
 * Reads the optional `GRAND_STAGE_EXITS_CRM_WEBHOOK_URL` environment variable.
 * When unset (or on delivery error), returns cleanly so callers fall back to
 * Firestore persistence + admin email notifications without interrupting the user.
 */

import {
  validateWebhookUrlWithDns,
  type WebhookValidationResult,
} from '../webhook-dispatcher.ts';

export type GrandStageLeadType =
  | 'buyer_mandate'
  | 'buyer_match'
  | 'seller_valuation'
  | 'broker_elite_inquiry';

export interface GrandStageLeadInput {
  leadType: GrandStageLeadType;
  leadId: string;
  source: string;
  name: string;
  email: string;
  phone: string;
  targetState: string;
  budget: string;
  timeline: string;
  cleanbiGrade: string;
  propertyAddress: string;
  metadata?: Record<string, unknown>;
}

export interface GrandStageLeadFields {
  name: string;
  email: string;
  phone: string;
  targetState: string;
  budget: string;
  timeline: string;
  cleanbiGrade: string;
  propertyAddress: string;
}

export interface GrandStageLeadPayload extends GrandStageLeadFields {
  event: 'grand_stage_exits.lead';
  leadType: GrandStageLeadType;
  leadId: string;
  source: string;
  submittedAt: string;
  lead: GrandStageLeadFields;
  metadata: Record<string, unknown>;
}

export interface GrandStageWebhookDispatchResult {
  status: 'sent' | 'failed' | 'skipped';
  forwarded: boolean;
  fallbackActive: boolean;
  reason: 'delivered' | 'webhook_unset' | 'invalid_url' | 'http_error' | 'timeout' | 'network_error';
  httpStatus?: number;
  targetHost?: string;
  errorMessage: string;
}

export interface ForwardLeadOptions {
  /** Override env var for testing */
  webhookUrl?: string;
  /** Injectable fetch for unit testing */
  fetchImpl?: typeof fetch;
  /** Injectable URL validator for unit testing */
  validateUrl?: (rawUrl: string) => Promise<WebhookValidationResult>;
  /** Request timeout in ms (defaults to 5000ms) */
  timeoutMs?: number;
}

const US_STATE_CODES = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
  'DC',
]);

function cleanField(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

/**
 * Extracts a 2-letter US state code from a formatted street address or market string
 * (e.g. "2100 Ross Ave, Dallas, TX 75201" -> "TX"). Returns "" if none found.
 */
export function extractStateCodeFromAddress(address: string): string {
  const trimmed = address.trim();
  if (!trimmed) return '';

  // Match ", TX 75201" or ", TX" near the end first
  const commaStateMatch = trimmed.match(/,\s*([A-Za-z]{2})(?:\s+\d{5}(?:-\d{4})?)?(?:\s*,?\s*USA?)?$/i);
  if (commaStateMatch) {
    const candidate = commaStateMatch[1].toUpperCase();
    if (US_STATE_CODES.has(candidate)) return candidate;
  }

  // Fallback: scan uppercase 2-letter tokens
  const tokens = trimmed.toUpperCase().split(/[^A-Z]+/);
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const tok = tokens[i];
    if (tok.length === 2 && US_STATE_CODES.has(tok)) {
      return tok;
    }
  }
  return '';
}

export function buildGrandStageLeadPayload(
  input: GrandStageLeadInput,
  submittedAtIso = new Date().toISOString()
): GrandStageLeadPayload {
  const fields: GrandStageLeadFields = {
    name: cleanField(input.name, 140),
    email: cleanField(input.email, 160),
    phone: cleanField(input.phone, 40),
    targetState: cleanField(input.targetState, 120),
    budget: cleanField(input.budget, 120),
    timeline: cleanField(input.timeline, 80),
    cleanbiGrade: cleanField(input.cleanbiGrade, 32),
    propertyAddress: cleanField(input.propertyAddress, 240),
  };

  return {
    event: 'grand_stage_exits.lead',
    leadType: input.leadType,
    leadId: cleanField(input.leadId, 128),
    source: cleanField(input.source, 80),
    submittedAt: submittedAtIso,
    ...fields,
    lead: fields,
    metadata: input.metadata ?? {},
  };
}

export function isGrandStageCrmWebhookConfigured(): boolean {
  return Boolean(process.env.GRAND_STAGE_EXITS_CRM_WEBHOOK_URL?.trim());
}

/**
 * Forwards a normalized lead payload to `GRAND_STAGE_EXITS_CRM_WEBHOOK_URL`.
 * Never throws; always returns a structured status so Firestore persistence
 * and Resend admin notifications continue cleanly as fallback.
 */
export async function forwardLeadToGrandStageCrm(
  input: GrandStageLeadInput,
  options: ForwardLeadOptions = {}
): Promise<GrandStageWebhookDispatchResult> {
  const rawUrl = (
    options.webhookUrl !== undefined
      ? options.webhookUrl
      : process.env.GRAND_STAGE_EXITS_CRM_WEBHOOK_URL ?? ''
  ).trim();

  if (!rawUrl) {
    return {
      status: 'skipped',
      forwarded: false,
      fallbackActive: true,
      reason: 'webhook_unset',
      errorMessage: '',
    };
  }

  const validator = options.validateUrl ?? validateWebhookUrlWithDns;
  const validation = await validator(rawUrl);
  if (!validation.valid || !validation.normalizedUrl) {
    const errMsg = validation.error || 'Configured CRM webhook URL failed security validation.';
    console.warn(
      `[GrandStageCRM Webhook BLOCKED] leadType=${input.leadType} leadId=${input.leadId}: ${errMsg}`
    );
    return {
      status: 'failed',
      forwarded: false,
      fallbackActive: true,
      reason: 'invalid_url',
      errorMessage: errMsg,
    };
  }

  const parsed = new URL(validation.normalizedUrl);
  const payload = buildGrandStageLeadPayload(input);
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 5000;

  try {
    const resp = await fetchFn(validation.normalizedUrl, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'WashBizHub-GrandStageCRM/1.0',
        'X-WashBizHub-Event': payload.event,
        'X-WashBizHub-Lead-Type': payload.leadType,
      },
      body: JSON.stringify(payload),
    });

    if (!resp.ok) {
      const errMsg = `Grand Stage Exits CRM webhook returned HTTP ${resp.status}.`;
      console.warn(
        `[GrandStageCRM Webhook FAIL] leadType=${input.leadType} leadId=${input.leadId} host=${parsed.hostname} status=${resp.status}`
      );
      return {
        status: 'failed',
        forwarded: false,
        fallbackActive: true,
        reason: 'http_error',
        httpStatus: resp.status,
        targetHost: parsed.hostname,
        errorMessage: errMsg,
      };
    }

    return {
      status: 'sent',
      forwarded: true,
      fallbackActive: false,
      reason: 'delivered',
      httpStatus: resp.status,
      targetHost: parsed.hostname,
      errorMessage: '',
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    const msg = isTimeout
      ? `Grand Stage Exits CRM webhook timed out after ${timeoutMs}ms.`
      : err instanceof Error
        ? err.message
        : 'Grand Stage Exits CRM webhook delivery failed.';

    console.warn(
      `[GrandStageCRM Webhook ERROR] leadType=${input.leadType} leadId=${input.leadId} host=${parsed.hostname}: ${msg.slice(0, 160)}`
    );

    return {
      status: 'failed',
      forwarded: false,
      fallbackActive: true,
      reason: isTimeout ? 'timeout' : 'network_error',
      targetHost: parsed.hostname,
      errorMessage: msg.slice(0, 300),
    };
  }
}
