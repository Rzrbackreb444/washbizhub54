import {
  confidenceScoreBreakdownSchema,
  type ConfidenceItem,
  type ConfidenceScoreBreakdown,
  type ConfidenceTier,
  type CensusDemographicsResult,
  type UtilityRatesResult,
  type WaterBillAuditResult,
} from '../schemas/underwritingIntel.ts';

export const DATA_CONFIDENCE_BASE_PCT = 45;
export const DATA_CONFIDENCE_MAX_PCT = 96;

export const DATA_CONFIDENCE_DISCLAIMER =
  'Capped at 96% — 100% requires physical site inspection and certified bank appraisal.';

export interface ConfidenceDealState {
  /** Base 45% Listing Estimate layer (Address + CLEANBI + Census + EIA Commercial Rates). */
  hasAddressAndCleanbi?: boolean;
  utilityRates?: UtilityRatesResult | null;
  censusDemographics?: CensusDemographicsResult | null;

  /** Layer 2 (+17% -> 62%): Gross Revenue + Rent + SBA Terms entered. */
  hasFinancialsAndSbaTerms?: boolean;

  /** Layer 3 (+12% -> 74%): Exact Machine Mix (brand, count, age) entered. */
  hasExactMachineMix?: boolean;

  /** Layer 4 (+14% -> 88%): 12-Month Water Bill (Spend + Gallons/CCF) audited. */
  waterAudit?: WaterBillAuditResult | null;
  hasWaterBillAudit?: boolean;

  /** Layer 5 (+8% -> 96%): Lease Term + Tax Return / P&L confirmed. */
  leaseAndTaxConfirmed?: boolean;

  /** Optional books verification mode — lowers confidence dynamically when unverified cash is tested. */
  booksVerification?: 'card_verified' | 'hybrid' | 'coin_unverified';
}

function resolveConfidenceTier(totalPct: number): ConfidenceTier {
  if (totalPct >= 94) return 'Lender-Ready';
  if (totalPct >= 88) return 'Water-Verified';
  if (totalPct >= 74) return 'Asset-Verified';
  if (totalPct >= 62) return 'Pre-Underwritten';
  return 'Listing Estimate';
}

/**
 * Deterministic Data Confidence / Accuracy Meter (45% -> 96% hard cap).
 *
 * Progression:
 * - Base 45% (Listing Estimate): Address + CLEANBI™ + Census + EIA Commercial Electric/Gas
 * - +17% -> 62% (Pre-Underwritten): Gross Revenue + Rent + SBA Terms entered
 * - +12% -> 74% (Asset-Verified): Exact Machine Mix (brand, count, age) entered
 * - +14% -> 88% (Water-Verified): 12-Month Water Bill (Spend + Gallons/CCF) audited
 * - +8%  -> 96% (Lender-Ready): Lease Term + Tax Return / P&L confirmed (94% for hybrid coin/card)
 * - Unverified cash ('coin_unverified') applies a dynamic -20% confidence haircut (floor 45%).
 *
 * Hard-capped at 96% — never returns 100%.
 */
export function calculateDataConfidence(dealState: ConfidenceDealState): ConfidenceScoreBreakdown {
  const hasBaseLivePull = Boolean(
    dealState.hasAddressAndCleanbi ||
      dealState.utilityRates ||
      dealState.censusDemographics
  );

  const financialsVerified = Boolean(dealState.hasFinancialsAndSbaTerms);
  const machineMixVerified = Boolean(dealState.hasExactMachineMix);
  const waterAuditVerified = Boolean(dealState.hasWaterBillAudit || dealState.waterAudit);
  const leaseAndTaxVerified = Boolean(dealState.leaseAndTaxConfirmed);

  const items: ConfidenceItem[] = [
    {
      id: 'base_location_intel',
      label: 'Address + CLEANBI™ + Census + EIA Commercial Rates',
      points: DATA_CONFIDENCE_BASE_PCT,
      verified: hasBaseLivePull,
      targetTab: 'location_intel',
      actionLabel: hasBaseLivePull ? 'Synced' : 'Grade Address',
    },
    {
      id: 'financials_sba_terms',
      label: 'Gross Revenue + Rent + SBA Terms Entered',
      points: 17,
      verified: financialsVerified,
      targetTab: 'deal_financing',
      actionLabel: 'Add Now (+17%)',
    },
    {
      id: 'exact_machine_mix',
      label: 'Exact Machine Mix (Brand, Count, Age)',
      points: 12,
      verified: machineMixVerified,
      targetTab: 'equipment_retool',
      actionLabel: 'Add Now (+12%)',
    },
    {
      id: 'water_bill_audit',
      label: '12-Month Water Bill Audited (Spend + Gal/CCF)',
      points: 14,
      verified: waterAuditVerified,
      targetTab: 'water_audit',
      actionLabel: 'Add Now (+14%)',
    },
    {
      id: 'lease_tax_confirmed',
      label: 'Lease Term + Tax Return / P&L Confirmed',
      points: 8,
      verified: leaseAndTaxVerified,
      targetTab: 'lease_tax_confirm',
      actionLabel: 'Add Now (+8%)',
    },
  ];

  // Listing Estimate starts at 45% base; each verified verification layer adds its exact boost, hard-capped at 96%.
  const rawTotal =
    DATA_CONFIDENCE_BASE_PCT +
    (financialsVerified ? 17 : 0) +
    (machineMixVerified ? 12 : 0) +
    (waterAuditVerified ? 14 : 0) +
    (leaseAndTaxVerified ? 8 : 0);

  const booksAdjustment =
    dealState.booksVerification === 'coin_unverified'
      ? -20
      : dealState.booksVerification === 'hybrid' && rawTotal >= DATA_CONFIDENCE_MAX_PCT
        ? -2
        : 0;

  const totalPct = Math.min(
    DATA_CONFIDENCE_MAX_PCT,
    Math.max(DATA_CONFIDENCE_BASE_PCT, rawTotal + booksAdjustment)
  );
  const tier = resolveConfidenceTier(totalPct);

  return confidenceScoreBreakdownSchema.parse({
    totalPct,
    tier,
    items,
    disclaimer: DATA_CONFIDENCE_DISCLAIMER,
  });
}
