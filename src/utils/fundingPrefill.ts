import type { FundingPurpose } from '../../shared/schemas/fundingInquiry';

export interface SanitizedFundingPrefill {
  address: string | null;
  price: number | null;
  purpose: FundingPurpose | null;
  partnerTag: string;
  hasPrefill: boolean;
}

const MAX_ADDRESS_LEN = 200;
const MIN_PRICE = 5_000;
const MAX_PRICE = 50_000_000;

/**
 * Strips HTML angle brackets, control characters, and dangerous URI schemes
 * from untrusted query parameters before hydrating `/funding` form fields.
 */
export function sanitizeQueryText(raw: string | null | undefined, maxLen = MAX_ADDRESS_LEN): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  if (/^(?:javascript|data|vbscript):/i.test(cleaned)) {
    return null;
  }
  return cleaned.slice(0, maxLen).trim() || null;
}

/**
 * Parses and clamps a numeric price query parameter into a safe commercial range.
 */
export function sanitizeQueryPrice(raw: string | null | undefined): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Reject strings with letters/scripts mixed in; allow digits, commas, $, decimals
  if (!/^\$?[0-9,]+(?:\.[0-9]{1,2})?$/.test(trimmed)) {
    return null;
  }
  const numeric = Number(trimmed.replace(/[$,]/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const rounded = Math.round(numeric);
  return Math.max(MIN_PRICE, Math.min(MAX_PRICE, rounded));
}

/**
 * Maps deep-link `type` query param to a validated `FundingPurpose`.
 */
export function mapFundingQueryType(raw: string | null | undefined): FundingPurpose | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  switch (normalized) {
    case 'acquisition':
    case 'sba':
    case 'sba_7a':
      return 'Acquisition';
    case 'equipment':
    case 'dexter':
    case 'continental':
      return 'Equipment';
    case 'retool':
      return 'Retool';
    case 'working_capital':
    case 'working-capital':
    case 'capital':
      return 'Working Capital';
    case 'real_estate':
    case 'real-estate':
      return 'Acquisition';
    default:
      return null;
  }
}

/**
 * Parses and sanitizes `/funding?address=...&price=...&type=...` query parameters.
 */
export function parseFundingQueryParams(search: string): SanitizedFundingPrefill {
  const query = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(query);

  const address = sanitizeQueryText(params.get('address'), MAX_ADDRESS_LEN);
  const price = sanitizeQueryPrice(params.get('price'));
  const purpose = mapFundingQueryType(params.get('type'));

  const partnerTag =
    purpose === 'Equipment' || purpose === 'Retool'
      ? 'AAdvantage Laundry Systems'
      : purpose === 'Working Capital'
        ? 'David Allen Capital'
        : 'SBA 7(a) Acquisition Match';

  return {
    address,
    price,
    purpose,
    partnerTag,
    hasPrefill: Boolean(address || price !== null || purpose !== null),
  };
}

/**
 * Builds a clean internal deep-link to `/funding` with sanitized query parameters.
 */
export function buildFundingDeepLink(params: {
  address?: string | null;
  price?: number | null;
  type: 'acquisition' | 'equipment' | 'retool' | 'working_capital';
}): string {
  const qs = new URLSearchParams();
  const safeAddress = sanitizeQueryText(params.address, MAX_ADDRESS_LEN);
  if (safeAddress) {
    qs.set('address', safeAddress);
  }
  if (typeof params.price === 'number' && Number.isFinite(params.price) && params.price > 0) {
    const clamped = Math.max(MIN_PRICE, Math.min(MAX_PRICE, Math.round(params.price)));
    qs.set('price', String(clamped));
  }
  qs.set('type', params.type);
  return `/funding?${qs.toString()}`;
}
