import type { AuditStateMap } from '../engines/due-diligence-auditor';

export const FUNNEL_HANDOFF_SESSION_KEY = 'wbh_funnel_handoff_v1';

/**
 * Maps each compact 5-category homepage "Before You Sign" preview trap ID
 * directly to its canonical 19-point checklist item ID in due-diligence-auditor.ts.
 */
export const PREVIEW_TRAP_TO_AUDIT_ITEM_ID = {
  lease: 'lease_term_sub_10',
  mechanicals: 'mech_hot_water_boiler',
  equipment: 'equip_serial_age',
  competition: 'comp_building_permits',
  water_pnl: 'fin_water_variance',
} as const;

export type PreviewTrapId = keyof typeof PREVIEW_TRAP_TO_AUDIT_ITEM_ID;

export interface FunnelHandoffPayload {
  address?: string;
  askingPrice?: number;
  annualGrossRevenue?: number;
  monthlyRent?: number;
  downPaymentPercent?: number;
  sbaRatePercent?: number;
  capexDeduction?: number;
  originalAskingPrice?: number;
  riskScore?: number;
  flaggedCount?: number;
  previewFlags?: PreviewTrapId[];
  ddAdjusted?: boolean;
  updatedAt?: string;
}

const VALID_PREVIEW_TRAP_IDS = new Set<string>(Object.keys(PREVIEW_TRAP_TO_AUDIT_ITEM_ID));

function sanitizeText(raw: string | null | undefined, maxLen = 140): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const cleaned = raw
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : undefined;
}

function parseFiniteNumber(
  raw: string | number | null | undefined,
  min: number,
  max: number
): number | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) return undefined;
  return num;
}

export function sanitizePreviewFlags(raw: string[] | string | null | undefined): PreviewTrapId[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : raw.split(',');
  const out: PreviewTrapId[] = [];
  for (const entry of list) {
    const token = entry.trim().toLowerCase();
    if (VALID_PREVIEW_TRAP_IDS.has(token) && !out.includes(token as PreviewTrapId)) {
      out.push(token as PreviewTrapId);
    }
  }
  return out;
}

/**
 * Serializes active deal + due-diligence state into a clean canonical URL with query params
 * so deep-links between /, /due-diligence, and /deal-analyzer pre-populate seamlessly.
 */
export function buildFunnelHandoffUrl(
  targetPath: '/due-diligence' | '/deal-analyzer',
  payload: FunnelHandoffPayload
): string {
  const params = new URLSearchParams();

  const address = sanitizeText(payload.address, 140);
  if (address) params.set('address', address);

  const ask = parseFiniteNumber(payload.askingPrice, 25_000, 3_500_000);
  if (ask !== undefined) params.set('ask', String(Math.round(ask)));

  const rev = parseFiniteNumber(payload.annualGrossRevenue, 24_000, 3_000_000);
  if (rev !== undefined) params.set('rev', String(Math.round(rev)));

  const rent = parseFiniteNumber(payload.monthlyRent, 500, 50_000);
  if (rent !== undefined) params.set('rent', String(Math.round(rent)));

  const down = parseFiniteNumber(payload.downPaymentPercent, 5, 100);
  if (down !== undefined) params.set('down', String(Math.round(down * 10) / 10));

  const rate = parseFiniteNumber(payload.sbaRatePercent, 3, 18);
  if (rate !== undefined) params.set('rate', String(Math.round(rate * 100) / 100));

  const capex = parseFiniteNumber(payload.capexDeduction, 0, 2_000_000);
  if (capex !== undefined && capex > 0) params.set('capex', String(Math.round(capex)));

  const previewFlags = sanitizePreviewFlags(payload.previewFlags);
  if (previewFlags.length > 0) params.set('flags', previewFlags.join(','));

  if (payload.ddAdjusted) {
    params.set('ddAdjusted', '1');
    const origAsk = parseFiniteNumber(payload.originalAskingPrice, 25_000, 3_500_000);
    if (origAsk !== undefined) params.set('ddOrigAsk', String(Math.round(origAsk)));
    if (capex !== undefined) params.set('ddDeduction', String(Math.round(capex)));
    const risk = parseFiniteNumber(payload.riskScore, 0, 100);
    if (risk !== undefined) params.set('ddRisk', String(Math.round(risk)));
    const flagsCount = parseFiniteNumber(payload.flaggedCount, 0, 30);
    if (flagsCount !== undefined) params.set('ddFlags', String(Math.round(flagsCount)));
  }

  const query = params.toString();
  return query ? `${targetPath}?${query}` : targetPath;
}

/**
 * Parses both modern funnel query params (`address`, `ask`, `rev`, `capex`, `flags`, `ddAdjusted`)
 * and legacy simulator params (`label`, `price`, `gross`) safely with strict bounds.
 */
export function parseFunnelHandoffParams(search: string): FunnelHandoffPayload {
  if (!search || search.length <= 1) return {};
  const params = new URLSearchParams(search);

  const address = sanitizeText(params.get('address') ?? params.get('label'), 140);
  const askingPrice = parseFiniteNumber(params.get('ask') ?? params.get('price'), 25_000, 3_500_000);
  const annualGrossRevenue = parseFiniteNumber(
    params.get('rev') ?? params.get('gross'),
    24_000,
    3_000_000
  );
  const monthlyRent = parseFiniteNumber(params.get('rent'), 500, 50_000);
  const downPaymentPercent = parseFiniteNumber(params.get('down'), 5, 100);
  const sbaRatePercent = parseFiniteNumber(params.get('rate'), 3, 18);
  const capexDeduction = parseFiniteNumber(
    params.get('capex') ?? params.get('ddDeduction'),
    0,
    2_000_000
  );
  const originalAskingPrice = parseFiniteNumber(params.get('ddOrigAsk'), 25_000, 3_500_000);
  const riskScore = parseFiniteNumber(params.get('ddRisk'), 0, 100);
  const flaggedCount = parseFiniteNumber(params.get('ddFlags'), 0, 30);
  const previewFlags = sanitizePreviewFlags(params.get('flags'));
  const ddAdjusted = params.get('ddAdjusted') === '1';

  const result: FunnelHandoffPayload = {};
  if (address) result.address = address;
  if (askingPrice !== undefined) result.askingPrice = Math.round(askingPrice);
  if (annualGrossRevenue !== undefined) result.annualGrossRevenue = Math.round(annualGrossRevenue);
  if (monthlyRent !== undefined) result.monthlyRent = Math.round(monthlyRent);
  if (downPaymentPercent !== undefined) result.downPaymentPercent = downPaymentPercent;
  if (sbaRatePercent !== undefined) result.sbaRatePercent = sbaRatePercent;
  if (capexDeduction !== undefined) result.capexDeduction = Math.round(capexDeduction);
  if (originalAskingPrice !== undefined) result.originalAskingPrice = Math.round(originalAskingPrice);
  if (riskScore !== undefined) result.riskScore = Math.round(riskScore);
  if (flaggedCount !== undefined) result.flaggedCount = Math.round(flaggedCount);
  if (previewFlags.length > 0) result.previewFlags = previewFlags;
  if (ddAdjusted) result.ddAdjusted = true;

  return result;
}

export function saveFunnelHandoffSession(patch: FunnelHandoffPayload): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readFunnelHandoffSession();
    const merged: FunnelHandoffPayload = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    window.sessionStorage.setItem(FUNNEL_HANDOFF_SESSION_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function clearFunnelHandoffSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(FUNNEL_HANDOFF_SESSION_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

export function readFunnelHandoffSession(): FunnelHandoffPayload {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(FUNNEL_HANDOFF_SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};

    const out: FunnelHandoffPayload = {};
    const address = sanitizeText(typeof parsed.address === 'string' ? parsed.address : undefined, 140);
    if (address) out.address = address;
    const ask = parseFiniteNumber(parsed.askingPrice as number, 25_000, 3_500_000);
    if (ask !== undefined) out.askingPrice = Math.round(ask);
    const rev = parseFiniteNumber(parsed.annualGrossRevenue as number, 24_000, 3_000_000);
    if (rev !== undefined) out.annualGrossRevenue = Math.round(rev);
    const rent = parseFiniteNumber(parsed.monthlyRent as number, 500, 50_000);
    if (rent !== undefined) out.monthlyRent = Math.round(rent);
    const down = parseFiniteNumber(parsed.downPaymentPercent as number, 5, 100);
    if (down !== undefined) out.downPaymentPercent = down;
    const rate = parseFiniteNumber(parsed.sbaRatePercent as number, 3, 18);
    if (rate !== undefined) out.sbaRatePercent = rate;
    const capex = parseFiniteNumber(parsed.capexDeduction as number, 0, 2_000_000);
    if (capex !== undefined) out.capexDeduction = Math.round(capex);
    if (Array.isArray(parsed.previewFlags)) {
      const sanitized = sanitizePreviewFlags(parsed.previewFlags.map(String));
      if (sanitized.length > 0) out.previewFlags = sanitized;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Merges homepage "Before You Sign" preview trap IDs into an existing 19-point AuditStateMap,
 * marking each selected preview trap's canonical checklist item as `flagged` while preserving
 * any existing field notes or custom CapEx deductions.
 */
export function applyPreviewFlagsToAuditState(
  baseState: AuditStateMap,
  previewFlags: PreviewTrapId[]
): AuditStateMap {
  if (previewFlags.length === 0) return baseState;
  const next: AuditStateMap = { ...baseState };
  for (const trapId of previewFlags) {
    const itemId = PREVIEW_TRAP_TO_AUDIT_ITEM_ID[trapId];
    if (!itemId || !next[itemId]) continue;
    next[itemId] = {
      ...next[itemId],
      status: 'flagged',
    };
  }
  return next;
}
