/**
 * Client-side persistence for Head-to-Head Deal Showdown (pin up to 3 stores side-by-side).
 */

export interface PinnedShowdownDeal {
  id: string;
  pinnedAtIso: string;
  label: string;
  locationLabel: string;
  dealStructure: 'business_only' | 'business_and_real_estate';
  askingPriceUsd: number | null;
  defensibleBovUsd: number;
  targetOfferUsd: number;
  recastSdeUsd: number;
  impliedMultiple: number;
  dscrAtTarget: number;
  trueCashToCloseUsd: number;
  year1FreeCashFlowUsd: number;
  tenYearIrrPct: number;
  sbaBankabilityScore: number;
  sbaBankabilityStatus: string;
  brokerCredibilityScore: number | null;
  recommendedStructureLabel: string;
}

const SHOWDOWN_STORAGE_KEY = 'wbh_consultant_showdown_v1';
export const MAX_SHOWDOWN_DEALS = 3;

export function readPinnedShowdownDeals(): PinnedShowdownDeal[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SHOWDOWN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PinnedShowdownDeal[]).slice(0, MAX_SHOWDOWN_DEALS) : [];
  } catch {
    return [];
  }
}

export function savePinnedShowdownDeals(deals: PinnedShowdownDeal[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SHOWDOWN_STORAGE_KEY,
      JSON.stringify(deals.slice(0, MAX_SHOWDOWN_DEALS))
    );
  } catch {
    // Non-blocking storage fallback
  }
}

/** Deterministic composite Consultant Score (0-100) to declare an objective Head-to-Head Winner */
export function scoreShowdownDeal(deal: PinnedShowdownDeal): number {
  let score = 50;
  // Valuation edge vs asking price
  if (deal.askingPriceUsd && deal.askingPriceUsd > 0) {
    const spreadPct = ((deal.askingPriceUsd - deal.defensibleBovUsd) / Math.max(1, deal.defensibleBovUsd)) * 100;
    if (spreadPct <= -5) score += 16;
    else if (spreadPct <= 8) score += 8;
    else if (spreadPct > 25) score -= 18;
    else if (spreadPct > 15) score -= 9;
  }
  // DSCR strength
  if (deal.dscrAtTarget >= 1.55) score += 14;
  else if (deal.dscrAtTarget >= 1.35) score += 9;
  else if (deal.dscrAtTarget < 1.25) score -= 14;

  // SBA Bankability
  score += Math.round((deal.sbaBankabilityScore - 60) * 0.35);

  // 10-Yr IRR
  if (deal.tenYearIrrPct >= 35) score += 10;
  else if (deal.tenYearIrrPct >= 24) score += 6;
  else if (deal.tenYearIrrPct < 14) score -= 8;

  // Cash flow positivity
  if (deal.year1FreeCashFlowUsd <= 0) score -= 15;

  return Math.max(10, Math.min(100, Math.round(score)));
}
