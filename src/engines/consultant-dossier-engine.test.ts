import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRawBrokerListing,
  SAMPLE_BROKER_LISTINGS,
} from './listing-forensic-parser';
import {
  DEFAULT_BOV_VALUATION_INPUT,
  evaluateBovValuation,
} from './bov-valuation-engine';
import {
  buildDealPopulatedLoiText,
  buildSbaBankPackageBriefText,
  buildSellerFinanceProposalText,
  evaluateConsultantDossier,
} from './consultant-dossier-engine';

test('parseRawBrokerListing extracts financials and catches classic BizBuySell cash/lease/labor traps deterministically', () => {
  const trap = SAMPLE_BROKER_LISTINGS[0];
  const audit = parseRawBrokerListing(trap.text);

  assert.equal(audit.fields.askingPrice, 545_000);
  assert.equal(audit.fields.annualGrossRevenue, 285_000);
  assert.equal(audit.fields.sellerReportedSde, 158_000);
  assert.equal(audit.fields.monthlyRent, 6_400);
  assert.equal(audit.fields.annualRent, 76_800);
  assert.equal(audit.fields.leaseYearsRemaining, 4);
  assert.equal(audit.fields.leaseTermBand, 'under_7');
  assert.equal(audit.fields.totalMachines, 50);
  assert.equal(audit.fields.equipmentAgeYears, 13);
  assert.equal(audit.fields.equipmentAgeBand, '10_14');
  assert.equal(audit.fields.attendantPayrollAnnual, 0);
  assert.equal(audit.fields.ownerWeeklyHours, 25);
  assert.equal(audit.fields.revenueVerification, 'unverified_cash');
  assert.equal(audit.fields.dealStructure, 'business_only');
  assert.ok(audit.fields.locationQuery?.includes('Dallas, TX'));

  // Must flag the exact critical traps
  const ids = new Set(audit.brokerRedFlags.map((f) => f.id));
  assert.ok(ids.has('flag_unverified_cash_claim'));
  assert.ok(ids.has('flag_lease_cliff'));
  assert.ok(ids.has('flag_impossible_margin'));
  assert.ok(ids.has('flag_rent_over_25'));
  assert.ok(ids.has('flag_absentee_contradiction'));
  assert.ok(ids.has('flag_blue_sky_fluff'));
  assert.ok(audit.criticalFlagCount >= 4);
  assert.ok(audit.brokerCredibilityScore <= 35);
});

test('parseRawBrokerListing parses Real Estate + Card Verified listing cleanly with high credibility', () => {
  const cleanListing = SAMPLE_BROKER_LISTINGS[1];
  const audit = parseRawBrokerListing(cleanListing.text);

  assert.equal(audit.fields.askingPrice, 1_180_000);
  assert.equal(audit.fields.annualGrossRevenue, 412_000);
  assert.equal(audit.fields.sellerReportedSde, 164_000);
  assert.equal(audit.fields.dealStructure, 'business_and_real_estate');
  assert.equal(audit.fields.revenueVerification, 'utility_card_verified');
  assert.equal(audit.fields.monthlyWaterCcf, 195);
  assert.equal(audit.fields.totalMachines, 62);
  assert.equal(audit.fields.equipmentAgeBand, '0_4');
  assert.equal(audit.fields.sellerFinancingMentioned, true);
  assert.equal(audit.criticalFlagCount, 0);
  assert.ok(audit.brokerCredibilityScore >= 90);
});

test('evaluateConsultantDossier produces ordered Offer Ladder, flags overpriced traps, recommends Seller Finance on short leases, and generates 10-year pro forma + 35-point DD', () => {
  const trapAudit = parseRawBrokerListing(SAMPLE_BROKER_LISTINGS[0].text);
  const input = {
    ...DEFAULT_BOV_VALUATION_INPUT,
    ...trapAudit.bovInputPatch,
  };
  const bovResult = evaluateBovValuation(input, null);
  const dossier = evaluateConsultantDossier(
    input,
    bovResult,
    trapAudit.fields.askingPrice,
    trapAudit
  );

  // Offer ladder strictly ordered: Open-At < Target < Walk-Away
  assert.ok(dossier.offerLadder.openAt.priceUsd < dossier.offerLadder.target.priceUsd);
  assert.ok(dossier.offerLadder.target.priceUsd < dossier.offerLadder.walkAway.priceUsd);

  // Asking price audit must identify heavy overpricing
  assert.ok(dossier.askingAudit !== null);
  assert.ok(dossier.askingAudit.spreadUsd > 100_000);
  assert.equal(dossier.askingAudit.verdictCode, 'walk_away_trap');

  // Short lease (< 7 yrs) blocks SBA -> Consultant engine must recommend Seller Financing
  assert.equal(dossier.recommendedStructureId, 'seller_finance');
  const sf = dossier.structures.find((s) => s.id === 'seller_finance');
  assert.ok(sf && sf.recommended === true && (sf.sellerTotalPayoutUsd ?? 0) > sf.offerPriceUsd);

  // 10-year Pro Forma has 10 rows, realistic Year 5 & Year 8 CapEx reserves, and Turnaround > Base
  assert.equal(dossier.proFormaBase.rows.length, 10);
  assert.equal(dossier.proFormaTurnaround.rows.length, 10);
  assert.ok(dossier.proFormaBase.rows[4].capExReserveUsd > dossier.proFormaBase.rows[1].capExReserveUsd);
  assert.ok(
    dossier.proFormaTurnaround.total10YrCashFlowUsd >= dossier.proFormaBase.total10YrCashFlowUsd
  );

  // Exactly 35-point forensic DD checklist with critical auto-flags
  assert.equal(dossier.ddChecklist.length, 35);
  assert.ok(dossier.criticalDdCount >= 5);

  // Dynamic closing documents populate real deal figures
  const loi = buildDealPopulatedLoiText(input, bovResult, dossier, {
    buyerEntityName: 'Lone Star Laundry Holdings LLC',
  });
  assert.ok(loi.includes('Lone Star Laundry Holdings LLC'));
  assert.ok(loi.includes('Dallas, TX'));
  assert.ok(loi.includes('municipal water/sewer utility bills'));

  const sfDoc = buildSellerFinanceProposalText(input, bovResult, dossier);
  assert.ok(sfDoc.includes('STRUCTURED SELLER-FINANCING ACQUISITION PROPOSAL'));
  assert.ok(sfDoc.includes('Monthly Check Paid to Seller'));

  const sbaDoc = buildSbaBankPackageBriefText(input, bovResult, dossier);
  assert.ok(sbaDoc.includes('SBA 7(a) ACQUISITION UNDERWRITING EXECUTIVE BRIEF'));
  assert.ok(sbaDoc.includes('1.25x'));

  // Downside Stress-Test Matrix has 16 cells (4 revenue shocks x 4 cost/rate scenarios) & valid TPD math
  assert.equal(dossier.stressTest.cells.length, 16);
  assert.ok(dossier.stressTest.maxRevenueDropBeforeCashCallPct >= dossier.stressTest.maxRevenueDropBefore125xPct);
  assert.ok(dossier.stressTest.currentImpliedTpd > 0 && dossier.stressTest.breakEvenTpd > 0);
});

test('auditCommercialLeaseText detects lethal demolition, relocation, fixture forfeiture, FMV reset, and assignment recapture clauses', async () => {
  const { auditCommercialLeaseText, SAMPLE_PREDATORY_LEASE_TEXT } = await import(
    './lease-redline-engine'
  );
  const audit = auditCommercialLeaseText(SAMPLE_PREDATORY_LEASE_TEXT);

  assert.equal(audit.leaseGrade, 'F');
  assert.ok(audit.criticalCount >= 5);
  assert.ok(audit.totalEstimatedRiskUsd >= 900_000);
  const ids = new Set(audit.flags.map((f) => f.id));
  assert.ok(ids.has('trap_demolition'));
  assert.ok(ids.has('trap_relocation'));
  assert.ok(ids.has('trap_trade_fixtures'));
  assert.ok(ids.has('trap_fmv_option_reset'));
  assert.ok(ids.has('trap_assignment_recapture'));
  assert.ok(audit.combinedAttorneyMemo.includes('REDLINE:'));
});

test('evaluateRetoolRoi computes turnkey 200G retool CapEx, Section 179 tax shield, utility savings, and payback months', async () => {
  const { evaluateRetoolRoi, getRecommendedRetoolPreset } = await import('./retool-roi-engine');
  const bovResult = evaluateBovValuation(DEFAULT_BOV_VALUATION_INPUT, null);
  const preset = getRecommendedRetoolPreset(DEFAULT_BOV_VALUATION_INPUT, bovResult);
  const roi = evaluateRetoolRoi(DEFAULT_BOV_VALUATION_INPUT, bovResult, preset, null);

  assert.ok(roi.totalWashersReplaced >= 5);
  assert.ok(roi.grossTurnkeyCapexUsd > 100_000);
  assert.ok(roi.section179TaxShieldUsd > 30_000);
  assert.equal(roi.afterTaxNetCashCostUsd, roi.grossTurnkeyCapexUsd - roi.section179TaxShieldUsd);
  assert.ok(roi.totalAnnualSdeLiftUsd > 15_000);
  assert.ok(roi.afterTaxPaybackMonths > 0 && roi.afterTaxPaybackMonths < roi.preTaxPaybackMonths);
});

test('runLiveBacktestProofBench executes evaluateBovValuation live across 5 closed deals with tight MAPE', async () => {
  const { runLiveBacktestProofBench } = await import('./verified-backtest-bench');
  const proof = runLiveBacktestProofBench();

  assert.equal(proof.totalCases, 5);
  assert.equal(proof.rows.length, 5);
  assert.ok(proof.meanAbsoluteErrorPct < 10);
  assert.ok(proof.insideRangeCount >= 4);
});

test('Flag 5 & Flag 3: Walk-Away Ceiling derives independently from 1.25x SBA DSCR + discipline cap, and Financing Matrix itemizes True Cash to Close', () => {
  const sfInput = {
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: '1306 Ocean Ave, San Francisco, CA',
    isExample: false,
    annualGrossRevenue: 115_000,
    sellerReportedSde: 50_000,
    annualRent: 28_800,
    sdeRentBasis: 'after_rent' as const,
    leaseTermBand: '10_15' as const,
    leaseTermConfirmed: true,
    financialsConfirmed: true,
  };
  const bovResult = evaluateBovValuation(sfInput, null);
  const dossier = evaluateConsultantDossier(sfInput, bovResult, null, null);

  // Walk-away must be independently derived (NOT just echoing asIsHigh) and explain its DSCR ceiling formula
  assert.notEqual(
    dossier.offerLadder.walkAway.priceUsd,
    bovResult.asIsHigh,
    'Walk-Away price must not blindly copy asIsHigh'
  );
  assert.ok(dossier.offerLadder.walkAway.priceUsd > dossier.offerLadder.target.priceUsd);
  assert.match(dossier.offerLadder.walkAway.rationale, /1\.25x SBA DSCR ceiling/i);
  assert.match(dossier.offerLadder.walkAway.rationale, /target/i);

  // SBA 7(a) Financing Matrix itemization: Down + Closing + WC === totalCashToCloseUsd, SBA fee financed in loan
  const sba = dossier.structures.find((s) => s.id === 'sba_7a')!;
  assert.ok(sba);
  assert.equal(
    sba.downPaymentUsd + sba.closingCostsOnlyUsd + sba.workingCapitalUsd,
    sba.totalCashToCloseUsd,
    'True Cash to Close must equal Down + Closing + Working Capital exactly'
  );
  assert.ok(sba.sbaGuaranteeFeeFinancedUsd >= 0);
  assert.ok(sba.cashToCloseBreakdown.includes('Down') && sba.cashToCloseBreakdown.includes('WC'));
});

