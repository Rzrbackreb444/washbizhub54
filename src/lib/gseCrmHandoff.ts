import { GSE_CRM_INTAKE_URL } from '../config/grand-stage-exits';
import {
  createBlankBovInputForAddress,
  DEFAULT_BOV_VALUATION_INPUT,
  evaluateBovValuation,
  isExampleBovInput,
  type BovDealStructure,
  type BovLeaseTermBand,
  type BovValuationInput,
  type BovValuationResult,
} from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';

export interface GseCrmBovParams {
  address?: string;
  isExample?: boolean;
  underwritingModeLabel?: string;
  confidencePct?: number;
  confidenceTier?: string;
  waterAuditStatusLabel?: string;
  gross?: number;
  sde?: number;
  recastSde?: number;
  asIsBov?: number;
  asIsLow?: number;
  asIsHigh?: number;
  optimizedBov?: number;
  multiple?: number;
  multipleBandLabel?: string;
  leaseYears?: string;
  monthlyRent?: number;
  dealStructure?: BovDealStructure;
  cleanbiGrade?: string;
  cleanbiScore?: number;
  competitorsWithin1_5Miles?: number | null;
  sbaBankabilityStatus?: string;
  sbaBuyerPoolPct?: number;
  sharedBovUrl?: string;
  source?: string;
}

const LEASE_BAND_TO_PARAM: Record<BovLeaseTermBand, string> = {
  under_7: '<7',
  '7_10': '7-10',
  '10_15': '10-15',
  '15_plus': '15+',
};

const LEASE_BAND_TO_HUMAN: Record<BovLeaseTermBand, string> = {
  under_7: 'Under 7 yrs',
  '7_10': '7–10 yrs',
  '10_15': '10–15 yrs',
  '15_plus': '15+ yrs',
};

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function cleanString(value: string | undefined, maxLen: number): string {
  if (!value) return '';
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function cleanPositiveInt(value: number | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value);
}

export function leaseBandToYearsParam(
  band: BovLeaseTermBand | undefined,
  dealStructure?: BovDealStructure
): string {
  if (dealStructure === 'business_and_real_estate') return 'owned_re';
  if (!band) return '10-15';
  return LEASE_BAND_TO_PARAM[band] ?? '10-15';
}

export function leaseBandToHumanLabel(
  band: BovLeaseTermBand | undefined,
  dealStructure?: BovDealStructure
): string {
  if (dealStructure === 'business_and_real_estate') return 'Owned Real Estate';
  if (!band) return '10–15 yrs';
  return LEASE_BAND_TO_HUMAN[band] ?? '10–15 yrs';
}

export function buildGseCrmParamsFromBov(
  input: BovValuationInput,
  result: BovValuationResult,
  options?: { sharedBovUrl?: string; source?: string }
): GseCrmBovParams {
  const isOwnedRe = input.dealStructure === 'business_and_real_estate' || input.annualRent <= 0;
  const leaseKnown =
    input.dealStructure === 'business_and_real_estate' ||
    Boolean(input.leaseTermConfirmed) ||
    result.isExample;
  return {
    address: input.locationQuery || result.locationLabel,
    isExample: result.isExample,
    underwritingModeLabel: result.underwritingModeLabel,
    confidencePct: result.explainableConfidence.scorePct,
    confidenceTier: result.explainableConfidence.tierLabel,
    waterAuditStatusLabel: result.waterAuditStatusLabel,
    gross: result.valuationReady ? input.annualGrossRevenue : undefined,
    sde: result.valuationReady ? input.sellerReportedSde : undefined,
    recastSde: result.valuationReady ? result.sdeBreakdown.normalizedSde : undefined,
    asIsBov: result.valuationReady ? result.asIsTarget : undefined,
    asIsLow: result.valuationReady ? result.asIsLow : undefined,
    asIsHigh: result.valuationReady ? result.asIsHigh : undefined,
    optimizedBov: result.valuationReady ? result.exitOptimizedTarget : undefined,
    multiple: result.valuationReady ? result.impliedMultiple : undefined,
    multipleBandLabel: result.canonicalMarket.multipleBandLabel,
    leaseYears:
      result.valuationReady && leaseKnown
        ? leaseBandToYearsParam(input.leaseTermBand, input.dealStructure)
        : undefined,
    monthlyRent: result.valuationReady ? (isOwnedRe ? 0 : Math.round(input.annualRent / 12)) : undefined,
    dealStructure: input.dealStructure,
    cleanbiGrade: result.canonicalMarket.cleanbiGrade,
    cleanbiScore: result.canonicalMarket.cleanbiScore,
    competitorsWithin1_5Miles: result.canonicalMarket.competitorsWithin1_5Miles,
    sbaBankabilityStatus: result.valuationReady ? result.sbaBankabilityStatus : undefined,
    sbaBuyerPoolPct: result.valuationReady ? result.buyerPoolReach.asIsBuyerPoolPct : undefined,
    sharedBovUrl: options?.sharedBovUrl,
    source: options?.source,
  };
}

/**
 * Reads active BOV session storage (if present) and computes live GSE CRM params
 * so /sell, /broker, and embedded cards forward exact user BOV metrics automatically
 * without ever leaking example defaults into a real address.
 */
export function buildGseCrmParamsFromActiveSession(
  bovSession: Partial<BovValuationInput> | null,
  enrichment: BovEnrichmentResponse | null,
  overrides?: Partial<GseCrmBovParams>
): GseCrmBovParams | null {
  if (!bovSession && !overrides?.address && !overrides?.gross && !overrides?.asIsBov) {
    return null;
  }
  const targetAddress = (overrides?.address ?? bovSession?.locationQuery ?? '').trim();
  const baseTemplate = isExampleBovInput({
    locationQuery: targetAddress,
    isExample: bovSession?.isExample,
  })
    ? DEFAULT_BOV_VALUATION_INPUT
    : createBlankBovInputForAddress(targetAddress);
  const mergedInput: BovValuationInput = {
    ...baseTemplate,
    ...(bovSession ?? {}),
    ...(overrides?.address ? { locationQuery: overrides.address } : {}),
    ...(typeof overrides?.gross === 'number' && overrides.gross > 0
      ? { annualGrossRevenue: overrides.gross, financialsConfirmed: true }
      : {}),
    ...(typeof overrides?.sde === 'number' && overrides.sde > 0
      ? { sellerReportedSde: overrides.sde, financialsConfirmed: true }
      : {}),
    ...(overrides?.dealStructure ? { dealStructure: overrides.dealStructure } : {}),
  };
  const result = evaluateBovValuation(mergedInput, enrichment);
  return {
    ...buildGseCrmParamsFromBov(mergedInput, result),
    ...overrides,
  };
}

/**
 * Builds the official Grand Stage Exits CRM intake URL with active BOV metrics
 * safely URL-encoded as query parameters alongside `b=Nick%20Kremers`.
 */
export function buildGseCrmIntakeUrl(params?: GseCrmBovParams | null): string {
  if (!params) return GSE_CRM_INTAKE_URL;

  const queryParts: string[] = ['b=Nick%20Kremers'];
  const pushParam = (key: string, val: string) => {
    if (!val) return;
    queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(val)}`);
  };

  const address = cleanString(params.address, 180);
  if (address) pushParam('address', address);

  const gross = cleanPositiveInt(params.gross);
  if (gross !== null && gross > 0) pushParam('gross', String(gross));

  const sde = cleanPositiveInt(params.sde ?? params.recastSde);
  if (sde !== null && sde > 0) pushParam('sde', String(sde));

  const recastSde = cleanPositiveInt(params.recastSde);
  if (recastSde !== null && recastSde > 0 && recastSde !== sde) {
    pushParam('recast_sde', String(recastSde));
  }

  const asIsBov = cleanPositiveInt(params.asIsBov);
  if (asIsBov !== null && asIsBov > 0) pushParam('as_is_bov', String(asIsBov));

  const optimizedBov = cleanPositiveInt(params.optimizedBov);
  if (optimizedBov !== null && optimizedBov > 0) {
    pushParam('optimized_bov', String(optimizedBov));
  }

  const leaseYears = cleanString(params.leaseYears, 24);
  if (leaseYears) pushParam('lease_years', leaseYears);

  if (typeof params.multiple === 'number' && Number.isFinite(params.multiple) && params.multiple > 0) {
    pushParam('multiple', params.multiple.toFixed(2));
  }

  const monthlyRent = cleanPositiveInt(params.monthlyRent);
  if (monthlyRent !== null) pushParam('monthly_rent', String(monthlyRent));

  if (params.dealStructure) {
    pushParam('structure', params.dealStructure);
  }

  const cleanbiGrade = cleanString(params.cleanbiGrade, 16);
  if (cleanbiGrade) pushParam('cleanbi', cleanbiGrade);

  const sharedUrl = cleanString(params.sharedBovUrl, 300);
  if (sharedUrl && (sharedUrl.startsWith('https://') || sharedUrl.startsWith('http://'))) {
    pushParam('bov_link', sharedUrl);
  }

  const source = cleanString(params.source, 48);
  if (source) pushParam('source', source);

  return `https://grandstageexitscrm.com/intake.html?${queryParts.join('&')}`;
}

/**
 * Formats a clean, plain-text BOV summary ready for 1-click clipboard copy
 * into Grand Stage Exits CRM notes, broker emails, or SMS handoffs.
 */
export function buildGseCrmSummaryText(params: GseCrmBovParams): string {
  const intakeUrl = buildGseCrmIntakeUrl(params);
  const lines: string[] = [
    params.isExample
      ? 'WASHBIZHUB × GRAND STAGE EXITS — [EXAMPLE STORE] BOV DEAL SUMMARY'
      : 'WASHBIZHUB × GRAND STAGE EXITS — BOV DEAL SUMMARY',
    'Broker: Nick Kremers | GSE Desk: (833) 473-9487 ext. 1008',
    '----------------------------------------------------------------',
  ];

  const address = cleanString(params.address, 220);
  if (address) lines.push(`Store Address: ${address}`);

  if (params.underwritingModeLabel) {
    lines.push(`Underwriting Mode: ${params.underwritingModeLabel}`);
  }

  const structureLabel =
    params.dealStructure === 'business_and_real_estate'
      ? 'Business + Real Estate Owned'
      : 'Business Only (Leased)';
  const leaseLabel = params.leaseYears
    ? params.leaseYears === 'owned_re'
      ? 'Owned Real Estate'
      : `${params.leaseYears} yrs`
    : 'Not provided';
  lines.push(`Deal Structure: ${structureLabel} | Lease Term: ${leaseLabel}`);

  if (typeof params.confidencePct === 'number') {
    const tierPart = params.confidenceTier ? ` (${params.confidenceTier})` : '';
    lines.push(`Valuation Confidence: ${Math.round(params.confidencePct)}%${tierPart}`);
  }
  if (params.waterAuditStatusLabel) {
    lines.push(`Water Audit: ${params.waterAuditStatusLabel}`);
  }

  if (typeof params.gross === 'number' && params.gross > 0) {
    const rentStr =
      typeof params.monthlyRent === 'number'
        ? params.monthlyRent === 0
          ? ' | Rent: $0/mo (Owned RE)'
          : ` | Rent: ${fmtUsd(params.monthlyRent)}/mo`
        : '';
    lines.push(`Annual Gross Revenue: ${fmtUsd(params.gross)}${rentStr}`);
  }

  if (typeof params.sde === 'number' && params.sde > 0) {
    const recastNote =
      typeof params.recastSde === 'number' && params.recastSde > 0
        ? ` | Bankable Recast SDE: ${fmtUsd(params.recastSde)}`
        : '';
    lines.push(`Reported Cash Flow (SDE): ${fmtUsd(params.sde)}${recastNote}`);
  }

  if (typeof params.asIsBov === 'number' && params.asIsBov > 0) {
    const rangeNote =
      typeof params.asIsLow === 'number' &&
      typeof params.asIsHigh === 'number' &&
      params.asIsLow > 0 &&
      params.asIsHigh > 0
        ? ` (Range: ${fmtUsd(params.asIsLow)} – ${fmtUsd(params.asIsHigh)})`
        : '';
    const multNote =
      typeof params.multiple === 'number' && params.multiple > 0
        ? ` @ ${params.multiple.toFixed(2)}x`
        : '';
    lines.push(`Defensible As-Is BOV: ${fmtUsd(params.asIsBov)}${multNote}${rangeNote}`);
  }

  if (typeof params.optimizedBov === 'number' && params.optimizedBov > 0) {
    const uplift =
      typeof params.asIsBov === 'number' && params.optimizedBov > params.asIsBov
        ? ` (+${fmtUsd(params.optimizedBov - params.asIsBov)} Pre-Listing Uplift)`
        : '';
    lines.push(`Exit-Optimized BOV Target: ${fmtUsd(params.optimizedBov)}${uplift}`);
  }

  if (params.cleanbiGrade || params.sbaBankabilityStatus) {
    const parts: string[] = [];
    if (params.cleanbiGrade) {
      const scoreText =
        typeof params.cleanbiScore === 'number' ? ` (${Math.round(params.cleanbiScore)}/100)` : '';
      parts.push(`CLEANBI™ Grade: ${params.cleanbiGrade}${scoreText}`);
    }
    if (params.sbaBankabilityStatus) {
      const poolText =
        typeof params.sbaBuyerPoolPct === 'number'
          ? ` · ${Math.round(params.sbaBuyerPoolPct)}% Buyer Pool`
          : '';
      parts.push(`SBA 7(a): ${params.sbaBankabilityStatus}${poolText}`);
    }
    lines.push(parts.join(' | '));
  }

  if (params.sharedBovUrl) {
    lines.push(`Private Shared BOV Dossier: ${params.sharedBovUrl}`);
  }

  lines.push(`Grand Stage Exits CRM Intake: ${intakeUrl}`);

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
