import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOV_MAX_MULTIPLE,
  BOV_MIN_MULTIPLE,
  BOV_RENT_TRAP_MULTIPLE_CAP,
  DEFAULT_BOV_VALUATION_INPUT,
  WDF_BREAK_EVEN_LBS_PER_SHIFT,
  createBlankBovInputForAddress,
  evaluateBovValuation,
  formatMissingCoreInputsPrompt,
  isKnownExampleAddress,
  sanitizeBovValuationInput,
} from './bov-valuation-engine';
import { translateCleanbiResult } from './plain-english-translator';
import {
  buildDealPopulatedLoiText,
  buildSbaBankPackageBriefText,
  evaluateConsultantDossier,
} from './consultant-dossier-engine';
import { generateBovDossierPdfBytes } from '../lib/bovPdfExport';
import { buildBovCsvContent, buildBovExcelWorkbook } from '../lib/bovSpreadsheetExport';
import { buildSharedBovFirestorePayload } from '../lib/sharedBovSnapshot';
import { matchComparableClosedDeals } from '../../shared/data/closedComps';

test('evaluateBovValuation avoids double-deducting repairs already in P&L and applies >15 hrs/wk owner labor recast (plus 6% reserve only when P&L excludes repairs)', () => {
  const pnlIncludesRepairs = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: '2100 Ross Ave, Dallas, TX 75201',
    annualGrossRevenue: 400_000,
    sellerReportedSde: 150_000,
    verifiedAddBacksAnnual: 12_000,
    ownerWeeklyHours: 25, // 10 excess hours over 15 hr/wk threshold * 52 * local wage
    repairsAlreadyInPnl: true,
  });

  assert.equal(pnlIncludesRepairs.sdeBreakdown.repairsAlreadyInPnl, true);
  assert.equal(pnlIncludesRepairs.sdeBreakdown.maintenanceCapexReserve6Pct, 0);
  assert.equal(pnlIncludesRepairs.sdeBreakdown.verifiedAddBacksAnnual, 12_000);
  assert.equal(pnlIncludesRepairs.sdeBreakdown.ownerLaborBillableHoursPerWeek, 10);
  const expectedDeduction =
    Math.round((10 * 52 * pnlIncludesRepairs.sdeBreakdown.ownerLaborHourlyWage) / 100) * 100;
  assert.equal(pnlIncludesRepairs.sdeBreakdown.ownerLaborReplacementDeduction, expectedDeduction);
  assert.equal(
    pnlIncludesRepairs.sdeBreakdown.normalizedSde,
    150_000 + 12_000 - expectedDeduction
  );
  assert.equal(pnlIncludesRepairs.retoolCapexDeduction, 0); // 5-9 yr fleet has $0 lump-sum haircut
  assert.ok(
    pnlIncludesRepairs.impliedMultiple >= BOV_MIN_MULTIPLE &&
      pnlIncludesRepairs.impliedMultiple <= BOV_MAX_MULTIPLE
  );
  assert.ok(pnlIncludesRepairs.asIsLow < pnlIncludesRepairs.asIsTarget);
  assert.ok(pnlIncludesRepairs.asIsTarget < pnlIncludesRepairs.asIsHigh);

  const pnlExcludesRepairs = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: '2100 Ross Ave, Dallas, TX 75201',
    annualGrossRevenue: 400_000,
    sellerReportedSde: 150_000,
    verifiedAddBacksAnnual: 12_000,
    ownerWeeklyHours: 25,
    repairsAlreadyInPnl: false,
  });

  assert.equal(pnlExcludesRepairs.sdeBreakdown.maintenanceCapexReserve6Pct, 24_000);
  assert.equal(
    pnlExcludesRepairs.sdeBreakdown.normalizedSde,
    150_000 + 12_000 - 24_000 - expectedDeduction
  );
});

test('evaluateBovValuation enforces hard 3.10x multiple cap when Rent/Gross > 25% and -0.65x non-SBA lease discount when <10 yrs', () => {
  const shortLease = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    leaseTermBand: '7_10',
  });
  const longLease = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    leaseTermBand: '15_plus',
  });
  const rentTrap = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    annualGrossRevenue: 400_000,
    annualRent: 112_000, // 28% > 25%
    leaseTermBand: '15_plus',
    equipmentAgeBand: '0_4',
    highSpeed200GMixPct: 75,
    ownerWeeklyHours: 3,
    ownerInvolvement: 'true_absentee',
    revenueVerification: 'utility_card_verified',
  });

  const leaseMod = shortLease.modifiers.find((m) => m.id === 'lease_term');
  assert.equal(leaseMod?.deltaMultiple, -0.65);
  assert.ok(shortLease.impliedMultiple < longLease.impliedMultiple);
  assert.ok(shortLease.buyerPoolReach.asIsBuyerPoolPct <= 25);
  assert.ok(shortLease.buyerPoolReach.exitOptimizedBuyerPoolPct >= 80);
  assert.equal(rentTrap.rentCap310Applied, true);
  assert.equal(rentTrap.impliedMultiple, BOV_RENT_TRAP_MULTIPLE_CAP);
});

test('evaluateBovValuation flags utilities >28% as leak alert and <14% as -0.25x unverified cash haircut', () => {
  const verified = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    revenueVerification: 'utility_card_verified',
    annualUtilities: 72_000,
  });
  const unverifiedLeaky = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    revenueVerification: 'unverified_cash',
    annualUtilities: 120_000, // 31.3% > 28%
  });
  const lowUtil = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    annualGrossRevenue: 400_000,
    annualUtilities: 40_000, // 10% < 14%
    revenueVerification: 'hybrid_partial',
  });

  assert.equal(verified.confidenceSpreadPct, 8);
  assert.equal(unverifiedLeaky.confidenceSpreadPct, 20);
  assert.ok(unverifiedLeaky.alerts.some((a) => a.id === 'alert_utility'));
  assert.ok(unverifiedLeaky.alerts.some((a) => a.id === 'alert_unverified'));
  assert.ok(lowUtil.alerts.some((a) => a.id === 'alert_utility_low'));
  const lowUtilMod = lowUtil.modifiers.find((m) => m.id === 'utility_ratio');
  assert.equal(lowUtilMod?.deltaMultiple, -0.25);
  assert.equal(lowUtil.confidenceSpreadPct, 16);
});

test('evaluateBovValuation adds separate real estate NOI / Cap Rate value and uses 25-year SBA term', () => {
  const withRe = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    dealStructure: 'business_and_real_estate',
    realEstateNoiAnnual: 75_000,
    realEstateCapRatePct: 7.5,
  });

  assert.equal(withRe.realEstateValue, 1_000_000);
  assert.equal(withRe.sbaTermYears, 25);
  assert.equal(withRe.asIsTarget, withRe.businessValueTarget + 1_000_000);
  assert.equal(withRe.equationAudit.realEstateValue, 1_000_000);
  assert.ok(withRe.maxSbaSupportableLoan > 0);
});

test('evaluateBovValuation computes equipment 24-month CapEx haircut and HUD-powered Vend + WDF (115 lbs/shift) + Lease upside simulator', () => {
  const oldFleetShortLease = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    leaseTermBand: 'under_7',
    equipmentAgeBand: '15_plus',
    highSpeed200GMixPct: 10,
  });

  assert.ok(oldFleetShortLease.retoolCapexDeduction > 100_000);
  assert.ok(oldFleetShortLease.fleetRemainingLifePct <= 40);
  assert.equal(oldFleetShortLease.upsideSimulator.wdfBreakEvenLbsPerShift, WDF_BREAK_EVEN_LBS_PER_SHIFT);
  assert.equal(oldFleetShortLease.upsideSimulator.levers.length, 3);
  assert.ok(oldFleetShortLease.upsideSimulator.totalAnnualSdeLiftUsd > 15_000);
  assert.ok(oldFleetShortLease.upsideSimulator.totalExitPriceLiftUsd > 60_000);
  assert.equal(oldFleetShortLease.buyerPoolReach.asIsBuyerPoolPct, 18);
  assert.ok(oldFleetShortLease.buyerPoolReach.exitOptimizedBuyerPoolPct >= 82);
});

test('evaluateBovValuation calibrates from 10-API enrichment: competitive moat +0.30x, HUD FMR +0.45x demand boost, below-market Google Solar/Perplexity rent, and Gemini moves', () => {
  const enriched = evaluateBovValuation(
    {
      ...DEFAULT_BOV_VALUATION_INPUT,
      annualGrossRevenue: 420_000,
      annualRent: 56_000, // $18.7/sf on 3,000 sf vs $28/sf local comp -> below-market boost
      annualUtilities: 82_000,
    },
    {
      checkedAt: new Date().toISOString(),
      cached: false,
      inputAddress: '2100 Ross Ave, Dallas, TX 75201',
      formattedAddress: '2100 Ross Ave, Dallas, TX 75201, USA',
      city: 'Dallas',
      state: 'TX',
      zipCode: '75201',
      coordinates: { lat: 32.787, lng: -96.798 },
      liveProvidersCount: 10,
      totalProvidersChecked: 10,
      summaryBadgeText: '68% Renters · HUD 2BR $2,150 · 2 Rivals (1.5mi) · $14k/yr Solar',
      geminiLive: true,
      aiPreListingMoves: [
        {
          priority: 1,
          title: 'Lift 60lb–80lb Vends to Match $2,150 HUD 2BR Market',
          timeframe: 'Days 1–30',
          estimatedCost: 500,
          estimatedEquityLift: 58_000,
          rationale: 'HUD 2BR FMR of $2,150 supports $1.00 vend lift on anchor washers.',
          dataSources: ['HUD SAFMR', 'Google Places'],
        },
      ],
      signals: {
        catchment: {
          indexScore: 91,
          renterPct: 68,
          walkScore: 84,
          walkDescription: 'Very Walkable',
          transitScore: 68,
          drive5MinPopulation: 52_000,
          medianHouseholdIncome: 74_000,
          hudOneBrFmr: 1_780,
          hudTwoBrFmr: 2_150,
          hudAreaName: 'Dallas, TX HUD Metro FMR Area',
          hudLive: true,
          vendPriceCeilingIndex: 'Premium',
          wdfDemandTier: 'High',
          liveSources: ['U.S. Census ACS', 'HUD SAFMR', 'Walk Score'],
        },
        rivalPressure: {
          indexScore: 86,
          competitorsWithin1Mile: 1,
          competitorsWithin1_5Miles: 2,
          competitorsWithin3Miles: 4,
          competitorsWithin5Miles: 7,
          totalNearbyCompetitors: 7,
          avgRivalRating: 3.4,
          nearestTopRivalName: 'Metro Wash',
          nearestTopRivalRating: 4.1,
          nearestTopRivalDriveMinutes: 9,
          nearestTopRivalDistanceMiles: 3.1,
          pressureLabel: 'Low Pressure',
          distanceMatrixLive: true,
          aerialVideoUrl: null,
          satelliteImageDataUrl: null,
          streetViewImageDataUrl: null,
          googleMapsSatelliteUrl: null,
          googleMapsStreetUrl: null,
          aerialLive: true,
          streetViewLive: true,
        },
        utilitySolar: {
          indexScore: 88,
          electricCentsPerKwh: 12.1,
          gasDollarsPerMcf: 9.2,
          utilityProviderName: 'Oncor Electric',
          tariffTier: 'Low Tariff',
          solarPotentialKw: 42.5,
          solarYearlyKwh: 64_000,
          solarOffsetAnnualUsd: 14_200,
          solarTier: 'High Solar Offset',
          recommendedUtilityPctLow: 14,
          recommendedUtilityPctHigh: 28,
          nrelLive: true,
          eiaLive: true,
          solarLive: true,
        },
        buildingLease: {
          indexScore: 90,
          buildingSqFt: 3_000,
          yearBuilt: 2004,
          assessedTotalValue: 740_000,
          marketTotalValue: 960_000,
          benchmarkRentPerSqFtAnnual: 28,
          perplexityRentRange: '$25–$31/sq ft NNN',
          perplexitySummary: 'Tight retail strip occupancy near Uptown Dallas.',
          localDemandSignals: ['High multifamily pipeline'],
          solarFootprintLive: true,
          perplexityLive: true,
        },
      },
      telemetryRows: [],
    }
  );

  // The grade shown in results equals the shared composite the market badge uses (91/86/88/90 -> 89, A-)
  assert.equal(enriched.cleanbiScore, 89);
  assert.equal(enriched.cleanbiGrade, 'A-');
  assert.equal(enriched.modifiers.find((m) => m.id === 'location_cleanbi')?.deltaMultiple, 0.45);
  assert.equal(enriched.modifiers.find((m) => m.id === 'competitive_moat')?.deltaMultiple, 0.3);
  assert.ok(enriched.modifiers.some((m) => m.label.includes('Below-Market Lease Advantage')));
  assert.equal(enriched.upsideSimulator.recommendedVendLiftPerTurn, 1.0);
  assert.equal(enriched.exitRoadmap[0]?.id, 'gemini_move_1');
});

test('evaluateBovValuation fairly values suburban Kentucky business-only stores without urban Walk-Score or low-tariff verified utility penalties', () => {
  const kyStore = evaluateBovValuation(
    {
      ...DEFAULT_BOV_VALUATION_INPUT,
      locationQuery: '1420 Bardstown Rd, Louisville, KY 40204',
      dealStructure: 'business_only',
      annualGrossRevenue: 340_000,
      sellerReportedSde: 128_000,
      annualRent: 54_000, // 15.9% of gross
      annualUtilities: 44_200, // 13.0% in low-tariff KY with verified books
      ownerWeeklyHours: 12,
      leaseTermBand: '10_15',
      equipmentAgeBand: '5_9',
      highSpeed200GMixPct: 50,
      ownerInvolvement: 'semi_absentee',
      revenueVerification: 'utility_card_verified',
      totalMachines: 46,
      repairsAlreadyInPnl: true,
    },
    {
      checkedAt: new Date().toISOString(),
      cached: false,
      inputAddress: '1420 Bardstown Rd, Louisville, KY 40204',
      formattedAddress: '1420 Bardstown Rd, Louisville, KY 40204, USA',
      city: 'Louisville',
      state: 'KY',
      zipCode: '40204',
      coordinates: { lat: 38.234, lng: -85.716 },
      liveProvidersCount: 8,
      totalProvidersChecked: 10,
      summaryBadgeText: '42% Renters · HUD 2BR $1,240 · 1 Rival (1.5mi) · 10.9¢/kWh',
      geminiLive: false,
      aiPreListingMoves: [],
      signals: {
        catchment: {
          indexScore: 76,
          renterPct: 42,
          walkScore: 38,
          walkDescription: 'Car-Dependent',
          transitScore: 22,
          drive5MinPopulation: 24_500,
          medianHouseholdIncome: 58_000,
          hudOneBrFmr: 1_020,
          hudTwoBrFmr: 1_240,
          hudAreaName: 'Louisville, KY HUD Metro FMR Area',
          hudLive: true,
          vendPriceCeilingIndex: 'Strong',
          wdfDemandTier: 'Moderate',
          liveSources: ['U.S. Census ACS', 'HUD SAFMR', 'Walk Score'],
        },
        rivalPressure: {
          indexScore: 84,
          competitorsWithin1Mile: 0,
          competitorsWithin1_5Miles: 1,
          competitorsWithin3Miles: 3,
          competitorsWithin5Miles: 6,
          totalNearbyCompetitors: 6,
          avgRivalRating: 4.1,
          nearestTopRivalName: 'Highlands Coin Wash',
          nearestTopRivalRating: 4.1,
          nearestTopRivalDriveMinutes: 8,
          nearestTopRivalDistanceMiles: 1.4,
          pressureLabel: 'Low Pressure',
          distanceMatrixLive: true,
          aerialVideoUrl: null,
          satelliteImageDataUrl: null,
          streetViewImageDataUrl: null,
          googleMapsSatelliteUrl: null,
          googleMapsStreetUrl: null,
          aerialLive: false,
          streetViewLive: false,
        },
        utilitySolar: {
          indexScore: 84,
          electricCentsPerKwh: 10.9,
          gasDollarsPerMcf: 8.8,
          utilityProviderName: 'LG&E',
          tariffTier: 'Low Tariff',
          solarPotentialKw: null,
          solarYearlyKwh: null,
          solarOffsetAnnualUsd: null,
          solarTier: 'Standard Roof',
          recommendedUtilityPctLow: 12,
          recommendedUtilityPctHigh: 28,
          nrelLive: true,
          eiaLive: true,
          solarLive: false,
        },
        buildingLease: {
          indexScore: 80,
          buildingSqFt: 2_800,
          yearBuilt: 1998,
          assessedTotalValue: null,
          marketTotalValue: null,
          benchmarkRentPerSqFtAnnual: 20,
          perplexityRentRange: null,
          perplexitySummary: null,
          localDemandSignals: [],
          solarFootprintLive: false,
          perplexityLive: false,
        },
      },
      telemetryRows: [],
    }
  );

  // Recast SDE stays intact at $128,000 (no silent 6% double-cut, 12 hrs <= 15 hr exempt threshold)
  assert.equal(kyStore.sdeBreakdown.normalizedSde, 128_000);
  // Zero mid-life lump-sum CapEx haircut on 5-9 yr fleet
  assert.equal(kyStore.retoolCapexDeduction, 0);
  // No low-utility false penalty in low-tariff KY with verified books
  assert.equal(kyStore.modifiers.find((m) => m.id === 'utility_ratio')?.deltaMultiple, 0.1);
  // Suburban drive-up KY demand earns positive credit instead of urban Walk-Score penalty
  assert.ok((kyStore.modifiers.find((m) => m.id === 'location_cleanbi')?.deltaMultiple ?? -1) >= 0.15);
  // Final business-only valuation aligns with real broker / 2025-2026 BizBuySell multiples (capped at 5.25x ceiling under V5 scale tier)
  assert.ok(kyStore.impliedMultiple >= 4.2 && kyStore.impliedMultiple <= 5.25, `Expected 4.2-5.25x, got ${kyStore.impliedMultiple}`);
  assert.ok(kyStore.asIsTarget >= 530_000 && kyStore.asIsTarget <= 680_000, `Expected $530k-$680k, got ${kyStore.asIsTarget}`);
});

test('evaluateBovValuation calibrates high-tariff coastal markets (CA/HI) without false leak penalties at 28.5% UPG and enforces real leaks >31%', () => {
  const caEfficient = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: '1800 Sunset Blvd, Los Angeles, CA 90026',
    annualGrossRevenue: 500_000,
    sellerReportedSde: 165_000,
    annualRent: 88_000, // 17.6%
    annualUtilities: 142_500, // 28.5% in High-Tariff CA (under 31% high-tariff leak ceiling)
    ownerWeeklyHours: 25,
    leaseTermBand: '10_15',
    equipmentAgeBand: '5_9',
    revenueVerification: 'utility_card_verified',
    repairsAlreadyInPnl: true,
  });

  // High-tariff CA wage reflects California statutory/market floor ($21-$22/hr) vs $15/hr KY
  assert.ok(caEfficient.sdeBreakdown.ownerLaborHourlyWage >= 21);
  // 28.5% utilities in CA should NOT trigger the -0.40x water leak penalty
  assert.equal(caEfficient.alerts.some((a) => a.id === 'alert_utility'), false);
  assert.ok((caEfficient.modifiers.find((m) => m.id === 'utility_ratio')?.deltaMultiple ?? -1) >= 0);

  const caActualLeak = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: '1800 Sunset Blvd, Los Angeles, CA 90026',
    annualGrossRevenue: 500_000,
    sellerReportedSde: 165_000,
    annualRent: 88_000,
    annualUtilities: 165_000, // 33.0% > 31% high-tariff ceiling -> real leak alert!
    revenueVerification: 'utility_card_verified',
    repairsAlreadyInPnl: true,
  });

  assert.equal(caActualLeak.alerts.some((a) => a.id === 'alert_utility'), true);
  assert.equal(caActualLeak.modifiers.find((m) => m.id === 'utility_ratio')?.deltaMultiple, -0.4);
});

test('evaluateBovValuation resolves bare 5-digit ZIP codes and calibrates rural WV/ND vs urban NY/CA consistently nationwide', () => {
  const wvStore = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: '25301', // Charleston, WV
    annualGrossRevenue: 280_000,
    sellerReportedSde: 110_000,
    annualRent: 38_000, // 13.6%
    annualUtilities: 36_400, // 13.0% in Low-Tariff WV with verified books
    ownerWeeklyHours: 25,
    leaseTermBand: '10_15',
    equipmentAgeBand: '5_9',
    revenueVerification: 'utility_card_verified',
    repairsAlreadyInPnl: true,
  });

  const nycStore = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: '10001', // New York, NY
    annualGrossRevenue: 620_000,
    sellerReportedSde: 210_000,
    annualRent: 110_000, // 17.7%
    annualUtilities: 148_800, // 24.0% in High-Tariff NY (under 26% efficient ceiling)
    ownerWeeklyHours: 25,
    leaseTermBand: '10_15',
    equipmentAgeBand: '5_9',
    revenueVerification: 'utility_card_verified',
    repairsAlreadyInPnl: true,
  });

  // WV uses lower local wage ($14/hr) while NYC uses higher metro wage ($21+/hr)
  assert.equal(wvStore.sdeBreakdown.ownerLaborHourlyWage, 14);
  assert.ok(nycStore.sdeBreakdown.ownerLaborHourlyWage >= 21);
  // Both healthy stores earn efficient utility bonus and land in realistic 4.0x–5.0x SDE clearing range
  assert.equal(wvStore.modifiers.find((m) => m.id === 'utility_ratio')?.deltaMultiple, 0.1);
  assert.equal(nycStore.modifiers.find((m) => m.id === 'utility_ratio')?.deltaMultiple, 0.1);
  assert.ok(wvStore.impliedMultiple >= 3.9 && wvStore.impliedMultiple <= 5.1);
  assert.ok(nycStore.impliedMultiple >= 3.9 && nycStore.impliedMultiple <= 5.1);
});

test('Direct Water-Meter CCF physics reconciles verified TPD and tightens confidence spread to ±8% when clean, or flags overstatement', () => {
  // 50 machines (~26 washers), 60% 200G (~25.6 gal/load), $4.75 avg wash vend:
  // ~135 CCF/mo -> ~100,987 gal/mo -> ~90,888 washable gal -> ~3,550 loads/mo -> $23,946/mo gross -> ~$287k/yr
  const reconciled = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: 'Louisville, KY 40204',
    annualGrossRevenue: 290_000,
    sellerReportedSde: 118_000,
    annualRent: 38_000,
    annualUtilities: 48_000,
    totalMachines: 50,
    highSpeed200GMixPct: 60,
    revenueVerification: 'utility_card_verified',
    monthlyWaterCcf: 135,
    averageWashVendUsd: 4.75,
  });

  assert.ok(reconciled.waterPhysicsAudit);
  assert.equal(reconciled.waterPhysicsAudit.status, 'verified_match');
  assert.equal(reconciled.confidenceSpreadPct, 8);
  assert.ok(
    reconciled.waterPhysicsAudit.verifiedTurnsPerDay >= 3.5 &&
      reconciled.waterPhysicsAudit.verifiedTurnsPerDay <= 6.5
  );

  // Claiming $520k gross on only 110 CCF/mo -> severe overstatement flag & widened spread
  const overstated = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: 'Louisville, KY 40204',
    annualGrossRevenue: 520_000,
    sellerReportedSde: 185_000,
    annualRent: 54_000,
    annualUtilities: 65_000,
    totalMachines: 50,
    highSpeed200GMixPct: 60,
    revenueVerification: 'hybrid_partial',
    monthlyWaterCcf: 110,
    averageWashVendUsd: 4.5,
  });

  assert.ok(overstated.waterPhysicsAudit);
  assert.equal(overstated.waterPhysicsAudit.status, 'overstated_revenue_risk');
  assert.ok(overstated.confidenceSpreadPct >= 14);
  assert.ok(overstated.sbaBankabilityScore < reconciled.sbaBankabilityScore);
});

test('IRS Schedule C / 1120-S and Nayax/CCI card-processor tie-out tightens spread to ±8% when bankable or flags major discrepancy', () => {
  const bankable = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: 'Dallas, TX 75201',
    annualGrossRevenue: 440_000,
    sellerReportedSde: 168_000,
    annualRent: 62_000,
    annualUtilities: 76_000,
    revenueVerification: 'hybrid_partial',
    taxReturnGrossAnnual: 432_000, // within 1.8%
    cardProcessorAnnualDeposits: 320_000, // 72.7% card share
  });

  assert.ok(bankable.taxCardTieOut);
  assert.equal(bankable.taxCardTieOut.status, 'lender_verified');
  assert.equal(bankable.confidenceSpreadPct, 8);

  const discrepancy = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    locationQuery: 'Dallas, TX 75201',
    annualGrossRevenue: 440_000,
    sellerReportedSde: 168_000,
    annualRent: 62_000,
    annualUtilities: 76_000,
    revenueVerification: 'hybrid_partial',
    taxReturnGrossAnnual: 295_000, // 33% below claimed P&L gross
  });

  assert.ok(discrepancy.taxCardTieOut);
  assert.equal(discrepancy.taxCardTieOut.status, 'discrepancy_flagged');
  assert.ok(discrepancy.confidenceSpreadPct >= 14);
  assert.ok(discrepancy.sbaBankabilityScore < bankable.sbaBankabilityScore);
});

test('Regression (Dec 21, 2026): Example stores are clearly labeled EXAMPLE and switching to 160 W 144th St, Riverdale, IL 60827 clears financials and gates valuation', () => {
  // 1. Default Dallas example must be clearly flagged as EXAMPLE
  const dallasExample = evaluateBovValuation(DEFAULT_BOV_VALUATION_INPUT);
  assert.equal(dallasExample.isExample, true);
  assert.equal(dallasExample.valuationReady, true);
  assert.ok(dallasExample.exampleLabel && dallasExample.exampleLabel.includes('EXAMPLE'));

  // 2. Switching address to real store resets all Dallas example financials and blocks valuation
  const riverdaleBlank = createBlankBovInputForAddress('160 W 144th St, Riverdale, IL 60827');
  assert.equal(riverdaleBlank.isExample, false);
  assert.equal(riverdaleBlank.annualGrossRevenue, 0);
  assert.equal(riverdaleBlank.sellerReportedSde, 0);
  assert.equal(riverdaleBlank.annualRent, 0);
  assert.equal(riverdaleBlank.financialsConfirmed, false);
  assert.equal(riverdaleBlank.leaseTermConfirmed, false);

  const riverdaleGated = evaluateBovValuation(riverdaleBlank);
  assert.equal(riverdaleGated.isExample, false);
  assert.equal(riverdaleGated.valuationReady, false);
  assert.equal(riverdaleGated.asIsTarget, 0);
  assert.equal(riverdaleGated.asIsLow, 0);
  assert.equal(riverdaleGated.asIsHigh, 0);
  assert.equal(riverdaleGated.maxSbaSupportablePurchasePrice, 0);
  assert.equal(riverdaleGated.dscrAtTargetPrice, 0);
  assert.equal(riverdaleGated.totalEquityUplift, 0);
  assert.equal(riverdaleGated.exitRoadmap.length, 0);
  assert.equal(riverdaleGated.sideBySideComparison, null);
  assert.ok(
    riverdaleGated.readiness.headline.toLowerCase().includes("enter this store's numbers")
  );
  assert.ok(riverdaleGated.readiness.missingFields.length >= 3);
  assert.equal(riverdaleGated.explainableConfidence.scorePct, 0);
  assert.equal(riverdaleGated.canonicalMarket.cleanbiScore, 0);
  assert.equal(riverdaleGated.canonicalMarket.multipleBandLabel, '—');
  assert.equal(riverdaleGated.waterAuditStatusLabel, 'Not provided — verification owed');

  // LOI text also gates rather than producing fake numbers
  const gatedDossier = evaluateConsultantDossier(riverdaleBlank, riverdaleGated);
  const gatedLoi = buildDealPopulatedLoiText(riverdaleBlank, riverdaleGated, gatedDossier);
  assert.ok(gatedLoi.includes("ENTER THIS STORE'S NUMBERS TO VALUE IT"));
});

test('Regression (Dec 21, 2026): Riverdale $232k gross / $76.6k SDE / $5,000/mo rent flags 25.9% rent burden, enforces 3.10x cap, prevents Business+Building double-count, and keeps canonical grade/rivals/multiple consistent across every output', () => {
  const riverdaleEnrichment = {
    checkedAt: '2026-12-21T12:00:00.000Z',
    cached: false,
    inputAddress: '160 W 144th St, Riverdale, IL 60827',
    formattedAddress: '160 W 144th St, Riverdale, IL 60827, USA',
    city: 'Riverdale',
    state: 'IL',
    zipCode: '60827',
    coordinates: { lat: 41.633, lng: -87.632 },
    liveProvidersCount: 6,
    totalProvidersChecked: 13,
    summaryBadgeText: '52% Renters · 6 Rivals (1.5mi) · 6/13 sources live',
    geminiLive: false,
    aiPreListingMoves: [],
    signals: {
      catchment: {
        indexScore: 76,
        renterPct: 52,
        walkScore: 68,
        walkDescription: 'Somewhat Walkable',
        transitScore: 45,
        population1Mile: 14_200,
        population3Mile: 68_500,
        multifamily5PlusPct: 38,
        demographicsVintage: 'ACS 2020-2024 5-Year',
        medianHouseholdIncome: 46_000,
        hudOneBrFmr: 1_240,
        hudTwoBrFmr: 1_480,
        hudAreaName: 'Chicago-Joliet-Naperville, IL HUD Metro FMR Area',
        hudLive: true,
        vendPriceCeilingIndex: 'Standard' as const,
        wdfDemandTier: 'Moderate' as const,
        liveSources: ['U.S. Census ACS', 'HUD SAFMR'],
      },
      rivalPressure: {
        indexScore: 70,
        competitorsWithin1Mile: 3,
        competitorsWithin1_5Miles: 6,
        competitorsWithin3Miles: 12,
        competitorsWithin5Miles: 20,
        totalNearbyCompetitors: 20,
        avgRivalRating: 3.9,
        nearestTopRivalName: 'South Suburban Wash',
        nearestTopRivalRating: 4.0,
        nearestTopRivalDriveMinutes: 4,
        nearestTopRivalDistanceMiles: 0.9,
        pressureLabel: 'Moderate Pressure' as const,
        distanceMatrixLive: true,
        aerialVideoUrl: null,
        satelliteImageDataUrl: null,
        streetViewImageDataUrl: null,
        googleMapsSatelliteUrl: null,
        googleMapsStreetUrl: null,
        aerialLive: false,
        streetViewLive: false,
      },
      utilitySolar: {
        indexScore: 74,
        electricCentsPerKwh: 13.8,
        gasDollarsPerMcf: 9.8,
        utilityProviderName: 'ComEd',
        tariffTier: 'Moderate Tariff' as const,
        solarPotentialKw: null,
        solarYearlyKwh: null,
        solarOffsetAnnualUsd: null,
        solarTier: 'Standard Roof' as const,
        recommendedUtilityPctLow: 14,
        recommendedUtilityPctHigh: 26,
        nrelLive: true,
        eiaLive: true,
        solarLive: false,
      },
      buildingLease: {
        indexScore: 72,
        buildingSqFt: 2_600,
        yearBuilt: 1978,
        assessedTotalValue: null,
        marketTotalValue: null,
        benchmarkRentPerSqFtAnnual: 22,
        perplexityRentRange: null,
        perplexitySummary: null,
        localDemandSignals: [],
        solarFootprintLive: false,
        perplexityLive: false,
      },
    },
    telemetryRows: [],
  };

  // Riverdale runs basic analysis with ONLY required core inputs (ZERO optional boxes filled!)
  const riverdaleBusinessOnlyInput = {
    ...createBlankBovInputForAddress('160 W 144th St, Riverdale, IL 60827'),
    underwritingMode: 'business_only' as const,
    dealStructure: 'business_only' as const,
    annualGrossRevenue: 232_000,
    sellerReportedSde: 76_600,
    sdeRentBasis: 'after_rent' as const,
    annualRent: 60_000, // $5,000/mo -> 25.9% rent burden
    financialsConfirmed: true,
  };

  const res = evaluateBovValuation(riverdaleBusinessOnlyInput, riverdaleEnrichment);
  assert.equal(res.isExample, false);
  assert.equal(res.valuationReady, true);
  assert.equal(res.underwritingMode, 'business_only');
  // Rent burden = 60,000 / 232,000 = 25.86% -> 25.9%, explicitly flagged danger
  assert.equal(res.rentToRevenuePct, 25.9);
  assert.ok(
    res.inputSanityChecks.some((c) => c.id === 'rent_burden_high' && c.severity === 'danger')
  );
  // Riverdale $232k/$76.6k/$5k rent business-only = 3.3x-4.0x (V5: zero double-counted rent penalty at 25.9% after-rent SDE)
  assert.ok(res.impliedMultiple >= 3.3 && res.impliedMultiple <= 4.0, `Expected 3.3-4.0x, got ${res.impliedMultiple}`);
  assert.ok(res.asIsLow >= 245_000 && res.asIsLow <= 270_000, `Expected low ~$253k-$265k, got ${res.asIsLow}`);
  assert.ok(res.asIsHigh >= 295_000 && res.asIsHigh <= 325_000, `Expected high ~$306k-$317k, got ${res.asIsHigh}`);
  // ZERO invented water audit or machine count when optional boxes are blank
  assert.equal(res.waterPhysicsAudit, null);
  assert.equal(res.waterAuditStatusLabel, 'Not provided — verification owed');
  assert.equal(res.estimatedMachineCount, 0);
  // Explainable layman confidence: 50% (Medium) with exact missing-box weights totaling +50%
  assert.equal(res.explainableConfidence.scorePct, 50);
  assert.equal(res.explainableConfidence.tierLabel, 'Medium');
  assert.ok(res.explainableConfidence.plainEnglishSummary.includes('Confidence is 50%'));
  assert.ok(res.explainableConfidence.plainEnglishSummary.includes('+12%'));
  assert.equal(
    res.explainableConfidence.whatWouldMakeThisStronger.reduce((s, i) => s + i.impactPct, 0),
    50
  );
  assert.ok(res.explainableConfidence.whatWeUsed.length >= 4);

  // Adding optional self-typed metered water CCF (+8/12%) & self-typed P&L/tax (+6/10%) earns prorated credit (50 -> 64%, remaining = 36%, sum = 100%)
  const riverdaleWithSelfTypedProof = evaluateBovValuation(
    {
      ...riverdaleBusinessOnlyInput,
      monthlyWaterCcf: 120,
      taxReturnGrossAnnual: 230_000,
    },
    riverdaleEnrichment
  );
  assert.equal(riverdaleWithSelfTypedProof.explainableConfidence.scorePct, 64);
  assert.equal(
    riverdaleWithSelfTypedProof.explainableConfidence.scorePct +
      riverdaleWithSelfTypedProof.explainableConfidence.whatWouldMakeThisStronger.reduce(
        (s, i) => s + i.impactPct,
        0
      ),
    100
  );
  // Uploading verified docs unlocks full +12% water & +10% P&L/tax credit (50 -> 72%, remaining = 28%, sum = 100%)
  const riverdaleWithUploadedProof = evaluateBovValuation(
    {
      ...riverdaleBusinessOnlyInput,
      monthlyWaterCcf: 120,
      taxReturnGrossAnnual: 230_000,
      uploadedDocsVerified: true,
    },
    riverdaleEnrichment
  );
  assert.equal(riverdaleWithUploadedProof.explainableConfidence.scorePct, 72);
  assert.equal(
    riverdaleWithUploadedProof.explainableConfidence.scorePct +
      riverdaleWithUploadedProof.explainableConfidence.whatWouldMakeThisStronger.reduce(
        (s, i) => s + i.impactPct,
        0
      ),
    100
  );

  // Buyer Underwriting mode requires user-entered asking price (never invents $750k)
  const buyerModeMissingAsk = evaluateBovValuation(
    {
      ...riverdaleBusinessOnlyInput,
      underwritingMode: 'buyer_underwriting',
      buyerAskingPrice: undefined,
    },
    riverdaleEnrichment
  );
  assert.equal(buyerModeMissingAsk.valuationReady, false);
  assert.ok(buyerModeMissingAsk.readiness.missingFields.includes('buyerAskingPrice'));

  // Partial live coverage (6 of 13) triggers explicit coverage notice
  assert.equal(res.canonicalMarket.liveProvidersCount, 6);
  assert.equal(res.canonicalMarket.totalProvidersChecked, 13);
  assert.ok(res.canonicalMarket.sourceCoverageNote?.includes('6 of 13'));
  // Business-only mode must NOT invent a building bucket (businessAndBuilding === null)
  assert.ok(res.sideBySideComparison !== null);
  assert.equal(res.sideBySideComparison.businessAndBuilding, null);
  // Fixes impact is defensibly capped
  assert.ok(res.totalEquityUplift <= res.fixImpactCapMaxUsd);

  // Business+Building Clean Exit ($1M min, no seller financing): separates Business Bucket & Building Bucket, no rent double-count!
  const riverdaleWithBuildingBeforeRent = evaluateBovValuation(
    {
      ...riverdaleBusinessOnlyInput,
      underwritingMode: 'business_and_building_clean_exit',
      dealStructure: 'business_and_real_estate',
      sdeRentBasis: 'before_rent',
      sellerReportedSde: 136_600, // $76.6k + $60k rent before occupancy
      marketRentAnnual: 60_000,
      realEstateNoiAnnual: 54_000,
      realEstateCapRatePct: 8.5,
      sellerMinimumPrice: 1_000_000,
      noSellerFinancing: true,
    },
    riverdaleEnrichment
  );
  assert.equal(riverdaleWithBuildingBeforeRent.underwritingMode, 'business_and_building_clean_exit');
  assert.ok(riverdaleWithBuildingBeforeRent.sideBySideComparison?.businessAndBuilding !== null);
  assert.ok(
    riverdaleWithBuildingBeforeRent.sideBySideComparison!.businessAndBuilding!.appraisalCaveat.includes('MAI') &&
      riverdaleWithBuildingBeforeRent.sideBySideComparison!.businessAndBuilding!.appraisalCaveat.includes('Phase I')
  );
  assert.equal(riverdaleWithBuildingBeforeRent.sdeBreakdown.imputedMarketRentDeduction, 60_000);
  assert.equal(riverdaleWithBuildingBeforeRent.sdeBreakdown.normalizedSde, 76_600);
  assert.equal(riverdaleWithBuildingBeforeRent.realEstateValue, 635_000);
  assert.ok(
    riverdaleWithBuildingBeforeRent.businessValueTarget <
      136_600 * riverdaleWithBuildingBeforeRent.impliedMultiple
  );

  // V8 FIX 1: Partial core-only inputs (no lease/fleet entered yet) MUST NOT leak a store CLEANBI grade
  assert.equal(res.cleanbiGradeReady, false);
  assert.equal(res.canonicalMarket.cleanbiGradeReady, false);
  assert.equal(res.canonicalMarket.cleanbiScore, 0);
  assert.equal(res.canonicalMarket.cleanbiGrade, '—');
  assert.equal(res.canonicalMarket.cleanbiGradeLabel, 'Grade pending full inputs');

  // Once Deep lease & fleet inputs are entered alongside live enrichment, CLEANBI settles with 100% parity across all surfaces
  const riverdaleSettledInput = {
    ...riverdaleBusinessOnlyInput,
    leaseTermBand: '10_15' as const,
    leaseTermConfirmed: true,
    totalMachines: 32,
  };
  const resSettled = evaluateBovValuation(riverdaleSettledInput, riverdaleEnrichment);
  assert.equal(resSettled.cleanbiGradeReady, true);
  assert.ok(resSettled.canonicalMarket.cleanbiScore > 0);

  // Canonical parity across Briefing, LOI, SBA Brief, PDF, Excel, CSV, and Shared Snapshot
  const cm = resSettled.canonicalMarket;
  const briefing = translateCleanbiResult({
    address: riverdaleSettledInput.locationQuery,
    score: cm.cleanbiScore,
    grade: cm.cleanbiGrade,
    renterDensityPercent: resSettled.renterDensityPercent,
    medianHouseholdIncome: resSettled.medianHouseholdIncome,
    competitorsWithin1_5Miles: cm.competitorsWithin1_5Miles ?? 0,
    canonicalMultipleBandLabel: cm.multipleBandLabel,
    impliedMultiple: cm.impliedMultiple,
    liveProvidersCount: cm.liveProvidersCount,
    totalProvidersChecked: cm.totalProvidersChecked,
    dataTimestampIso: cm.dataTimestampIso,
    sourceCoverageNote: cm.sourceCoverageNote,
    isExample: resSettled.isExample,
  });
  assert.ok(briefing.plainEnglishVerdict.includes(cm.multipleBandLabel));
  assert.ok(briefing.plainEnglishVerdict.includes(`Grade ${cm.cleanbiGrade}`));
  assert.ok(briefing.plainEnglishVerdict.includes(`${cm.competitorsWithin1_5Miles} rivals`));

  const dossier = evaluateConsultantDossier(riverdaleSettledInput, resSettled);
  const loiText = buildDealPopulatedLoiText(riverdaleSettledInput, resSettled, dossier);
  const sbaBrief = buildSbaBankPackageBriefText(riverdaleSettledInput, resSettled, dossier);
  assert.ok(loiText.includes(`CLEANBI™ ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`));
  assert.ok(loiText.includes(`${cm.competitorsWithin1_5Miles} rivals within 1.5 mi`));
  assert.ok(loiText.includes(cm.multipleBandLabel));
  assert.ok(loiText.includes(`${resSettled.explainableConfidence.scorePct}%`));
  assert.ok(loiText.includes('Not provided — verification owed'));
  assert.ok(sbaBrief.includes(`Grade ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`));
  assert.ok(sbaBrief.includes('6 of 13 sources live'));

  const pdfBytes = generateBovDossierPdfBytes(
    riverdaleSettledInput,
    resSettled,
    riverdaleEnrichment,
    undefined,
    dossier
  );
  const pdfText = new TextDecoder('latin1')
    .decode(pdfBytes)
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')');
  assert.ok(pdfText.includes(`CANONICAL CLEANBI ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`));
  assert.ok(pdfText.includes(`${cm.competitorsWithin1_5Miles} RIVALS WITHIN 1.5 MI`));
  assert.ok(pdfText.includes(cm.multipleBandLabel.replace(/[–—]/g, '-')));
  assert.ok(pdfText.includes('MODE: BUSINESS-ONLY'));
  assert.ok(pdfText.includes(`${resSettled.explainableConfidence.scorePct}%`));
  assert.ok(pdfText.includes('1. WHAT WE USED'));
  assert.ok(pdfText.includes('2. WHAT WOULD MAKE THIS STRONGER'));
  assert.ok(!pdfText.includes('429,996'));
  assert.ok(!pdfText.includes('123,552'));
  assert.ok(!pdfText.includes('750,000'));

  const csv = buildBovCsvContent(riverdaleSettledInput, resSettled, riverdaleEnrichment);
  assert.ok(csv.includes(`CLEANBI ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`));
  assert.ok(csv.includes(`${cm.competitorsWithin1_5Miles} rivals (1.5 mi)`));
  assert.ok(csv.includes(cm.multipleBandLabel));
  assert.ok(csv.includes('Underwriting Mode'));
  assert.ok(csv.includes('What We Used'));
  assert.ok(csv.includes('What Would Make This Stronger'));

  const wb = buildBovExcelWorkbook(riverdaleSettledInput, resSettled, riverdaleEnrichment, null, dossier);
  const summarySheet = wb.getWorksheet('Executive BOV Summary');
  assert.ok(summarySheet);
  const sheetDump: string[] = [];
  summarySheet.eachRow((row) => {
    sheetDump.push(String(row.values));
  });
  const sheetText = sheetDump.join('\n');
  assert.ok(sheetText.includes(`CLEANBI™ ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`));
  assert.ok(sheetText.includes(`${cm.competitorsWithin1_5Miles} rivals (1.5 mi)`));
  assert.ok(sheetText.includes(cm.multipleBandLabel));
  assert.ok(sheetText.includes(`${resSettled.explainableConfidence.scorePct}%`));
  assert.ok(sheetText.includes('WHAT WOULD MAKE THIS STRONGER') || sheetText.includes('What Would Make This Stronger'));

  const sharedPayload = buildSharedBovFirestorePayload(
    'bov_0123456789abcdef0123456789abcdef0123',
    riverdaleSettledInput,
    resSettled
  );
  assert.equal(sharedPayload.cleanbiGrade, cm.cleanbiGrade);
  assert.equal(sharedPayload.cleanbiScore, cm.cleanbiScore);
  assert.ok(String(sharedPayload.worthRightNowSummary).includes(cm.multipleBandLabel));
  assert.ok(!String(sharedPayload.locationLabel).includes('[EXAMPLE]'));

  // And verify EXAMPLE store stamps [EXAMPLE] across PDF, CSV, Excel, LOI, and Shared Snapshot
  const dallasExample = evaluateBovValuation(DEFAULT_BOV_VALUATION_INPUT);
  const dallasDossier = evaluateConsultantDossier(DEFAULT_BOV_VALUATION_INPUT, dallasExample);
  assert.ok(
    buildDealPopulatedLoiText(DEFAULT_BOV_VALUATION_INPUT, dallasExample, dallasDossier).includes(
      'EXAMPLE STORE'
    )
  );
  assert.ok(buildBovCsvContent(DEFAULT_BOV_VALUATION_INPUT, dallasExample).includes('EXAMPLE'));
  const dallasPdf = new TextDecoder('latin1').decode(
    generateBovDossierPdfBytes(DEFAULT_BOV_VALUATION_INPUT, dallasExample)
  );
  assert.ok(dallasPdf.includes('EXAMPLE STORE'));
  const dallasShared = buildSharedBovFirestorePayload(
    'bov_0123456789abcdef0123456789abcdef0123',
    DEFAULT_BOV_VALUATION_INPUT,
    dallasExample
  );
  assert.ok(String(dallasShared.locationLabel).startsWith('[EXAMPLE]'));
});

test('Kacie SF store acceptance test (1306 Ocean Ave, San Francisco, CA) + all 25 valuation calculator fixes', () => {
  const baseSfInput = {
    ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
    underwritingMode: 'business_only' as const,
    dealStructure: 'business_only' as const,
    annualGrossRevenue: 115_000,
    annualRent: 28_800, // $2,400/mo (25.04% of gross)
    sdeRentBasis: 'after_rent' as const,
    leaseTermBand: '10_15' as const,
    leaseTermConfirmed: true,
    totalMachines: 36,
    financialsConfirmed: true,
    optionalAuditInputs: {
      newMachinesCount: 25,
      newMachinesAgeYears: 1.5,
      olderDryersCount: 6,
      olderWashersCount: 5,
      olderMachinesAgeYears: 12,
      recentRemodelCostUsd: 80_000,
      recentRemodelYear: 2025,
    },
  };

  // Scenario A: SDE $24,000 after rent -> value ~$98k, range $89k-$106k
  const scenarioA = evaluateBovValuation({
    ...baseSfInput,
    sellerReportedSde: 24_000,
  });
  assert.equal(scenarioA.valuationReady, true);
  assert.equal(scenarioA.isExample, false);
  // Defect #1: Business-only mode MUST NOT invent a building bucket
  assert.equal(scenarioA.sideBySideComparison?.businessAndBuilding, null);
  assert.equal(scenarioA.realEstateValue, 0);
  // Valuation accuracy check for Scenario A (~$96k-$98k target, range ~$88k-$106k)
  assert.ok(
    scenarioA.asIsTarget >= 92_000 && scenarioA.asIsTarget <= 104_000,
    `Expected Scenario A target near $98k, got ${scenarioA.asIsTarget}`
  );
  assert.ok(
    scenarioA.asIsLow >= 84_000 && scenarioA.asIsHigh <= 112_000,
    `Expected Scenario A range near $89k-$106k, got ${scenarioA.asIsLow}-${scenarioA.asIsHigh}`
  );

  // Scenario B (offline, no live enrichment, no leaseOptionsSummary): V5 non-double-counted driver table lands ~$213k
  const scenarioB = evaluateBovValuation({
    ...baseSfInput,
    sellerReportedSde: 50_000,
  });
  assert.equal(scenarioB.valuationReady, true);
  assert.ok(
    scenarioB.asIsTarget >= 200_000 && scenarioB.asIsTarget <= 225_000,
    `Expected Scenario B target near $213k offline, got ${scenarioB.asIsTarget}`
  );
  assert.ok(
    scenarioB.asIsLow >= 175_000 && scenarioB.asIsHigh <= 255_000,
    `Expected Scenario B widened implausible-margin range around $213k, got ${scenarioB.asIsLow}-${scenarioB.asIsHigh}`
  );

  // Defect #16: Multiple MUST respond to risk (Scenario A with rent=120% of SDE gets compressed multiple vs Scenario B)
  assert.ok(
    scenarioA.impliedMultiple < scenarioB.impliedMultiple,
    `Expected Scenario A multiple (${scenarioA.impliedMultiple}) < Scenario B (${scenarioB.impliedMultiple})`
  );

  // Defect #3: Mixed fleet (25 new / 11 older) + $80k remodel get visible credit in modifiers
  assert.ok(
    scenarioB.modifiers.some((m) => m.id === 'equipment_fleet' && m.deltaMultiple > 0 && /mixed fleet/i.test(m.detail)),
    'Mixed fleet must receive visible credit in modifiers'
  );
  assert.ok(
    scenarioB.modifiers.some((m) => m.id === 'recent_remodel' && m.deltaMultiple > 0),
    'Recent $80k remodel must receive visible credit in modifiers'
  );

  // Defect #15: Margin sanity check fires on Scenario B ($50k SDE on $115k gross with $28.8k rent in SF)
  assert.ok(
    scenarioB.inputSanityChecks.some((c) => c.id === 'margin_unrealistic_for_market'),
    'Expected margin sanity warning on SF $50k SDE / $115k gross'
  );

  // Defect #6: Rent warnings fire on Scenario A (rent = 120% of SDE)
  assert.ok(
    scenarioA.inputSanityChecks.some((c) => c.id === 'rent_to_sde_high' && c.severity === 'danger'),
    'Expected rent_to_sde_high danger warning on Scenario A'
  );

  // Defect #2: Entering machine count 36 WITHOUT fleet age must NOT label fleet age as user-entered
  const noAgeInput = {
    ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
    annualGrossRevenue: 115_000,
    sellerReportedSde: 50_000,
    annualRent: 28_800,
    totalMachines: 36,
    leaseTermBand: '10_15' as const,
    leaseTermConfirmed: true,
    financialsConfirmed: true,
  };
  const noAgeResult = evaluateBovValuation(noAgeInput);
  assert.ok(
    noAgeResult.explainableConfidence.whatWouldMakeThisStronger.some(
      (item) => item.id === 'machine_audit' && /fleet age/i.test(item.label)
    ),
    'Missing fleet age must prompt user to add it'
  );
  assert.ok(
    !noAgeResult.explainableConfidence.whatWeUsed.some(
      (item) => /5–9 yrs|5-9 yrs/i.test(item.value) && item.sourceTag === 'ENTERED'
    ),
    'Auto-filled fleet age must NEVER be tagged ENTERED'
  );

  // Defect #4: Silent defaults tagged ASSUMED and upside levers unchecked by default on real stores
  assert.ok(
    noAgeResult.explainableConfidence.whatWeUsed.some((item) => item.sourceTag === 'ASSUMED'),
    'Unconfirmed defaults must be explicitly tagged ASSUMED'
  );
  assert.ok(
    noAgeResult.upsideSimulator.levers.every((l) => l.appliedByDefault === false),
    'Upside simulator levers must be unchecked by default on real stores'
  );

  // Defect #5 & #22: Fixes never assume down machines or top-loaders without input, and step lifts sum EXACTLY to totalEquityUplift
  const stepSumA = scenarioA.exitRoadmap.reduce((sum, s) => sum + s.estimatedEquityLift, 0);
  assert.equal(stepSumA, scenarioA.totalEquityUplift);
  const stepSumB = scenarioB.exitRoadmap.reduce((sum, s) => sum + s.estimatedEquityLift, 0);
  assert.equal(stepSumB, scenarioB.totalEquityUplift);
  assert.ok(
    !scenarioB.exitRoadmap.some((s) => /down machine|top-loader/i.test(s.title)),
    'Must not assume down machines or top-loaders without user input'
  );

  // Defect #12 & #24: SDE after loan payment add-back + Seller Walk-Away & Buyer Payment table
  const afterLoanScenario = evaluateBovValuation({
    ...baseSfInput,
    sellerReportedSde: 24_000,
    sdeDebtBasis: 'after_loan',
    existingAnnualLoanPayments: 26_000, // $24k + $26k = $50k bankable SDE
    existingLoanBalanceUsd: 110_000,
  });
  assert.equal(afterLoanScenario.sdeBreakdown.loanPaymentAddBackAnnual, 26_000);
  assert.equal(afterLoanScenario.sdeBreakdown.normalizedSde, 50_000);
  assert.equal(afterLoanScenario.asIsTarget, scenarioB.asIsTarget);
  assert.ok(afterLoanScenario.walkAwayMath !== null);
  const walk = afterLoanScenario.walkAwayMath!;
  assert.equal(
    walk.netWalkAwayTarget,
    walk.salePriceTarget - walk.loanPayoffUsd - walk.estimatedBrokerFeeAtTarget - walk.estimatedClosingCostsAtTarget
  );
  assert.ok(walk.buyerMonthlyPaymentTarget > 0);

  // Defect #13 & #14: SBA limit capped at 90% LTV of appraised value with full DSCR math
  assert.equal(scenarioB.dscrMathAudit.loanAmountUsd, Math.round(scenarioB.asIsTarget * 0.9));
  assert.equal(
    scenarioB.dscrMathAudit.loanAmountUsd + scenarioB.dscrMathAudit.downPaymentUsd,
    scenarioB.asIsTarget
  );
  assert.ok(scenarioB.dscrMathAudit.monthlyPaymentUsd > 0);
  assert.ok(scenarioB.dscrMathAudit.sbaLimitCappedByValue === true && Boolean(scenarioB.dscrMathAudit.sbaLimitDisplayNote));

  // Defect #17: Confidence spread matches printed Low–High range width
  const actualHalfWidthPct = Math.round(
    ((scenarioB.asIsHigh - scenarioB.asIsLow) / (2 * scenarioB.asIsTarget)) * 100
  );
  assert.ok(
    Math.abs(scenarioB.confidenceSpreadPct - actualHalfWidthPct) <= 1,
    `Stated spread ±${scenarioB.confidenceSpreadPct}% must match actual range ±${actualHalfWidthPct}%`
  );

  // Defect #20: Revenue proof status = CLAIMED when no water/tax/card proof supplied
  assert.equal(scenarioB.revenueProofStatus, 'CLAIMED');

  // Defect #22 & #25: Arithmetic integrity passes & Audit Trail populated with version v6.5
  assert.equal(scenarioB.arithmeticIntegrity.passed, true);
  assert.ok(scenarioB.auditTrail.toolVersion.includes('v6.5'));
  assert.ok(scenarioB.auditTrail.entries.length >= 6);

  // Defect #8: Closed comps scale filter rejects oversized LA/Seattle/NYC stores for a $115k / 36-machine store
  const compsForSf = matchComparableClosedDeals({
    stateCode: 'CA',
    marketArchetype: 'urban_coastal',
    dealStructure: 'business_only',
    annualGross: 115_000,
    annualSde: 50_000,
    impliedMultiple: scenarioB.impliedMultiple,
    leaseYearsRemaining: 10,
    machineCount: 36,
  });
  assert.equal(compsForSf.hasCloseComps, false);
  assert.equal(compsForSf.medianCompMultiple, null);
  assert.equal(compsForSf.alignmentLabel, 'No Close Comps');
  assert.ok(compsForSf.noCloseCompsNote && compsForSf.noCloseCompsNote.includes('NOT applied'));
  assert.ok(compsForSf.matches.every((m) => m.sizeComparable === false));
});

test('Round 4 acceptance test: single SBA source, zero invented fleet math, fix reconciliation ledger, 4-part lease credit, dynamic range/confidence/SBA score, and Seller Packet PDF', () => {
  const sfNoAgeInput = {
    ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
    underwritingMode: 'business_only' as const,
    dealStructure: 'business_only' as const,
    annualGrossRevenue: 115_000,
    annualRent: 28_800, // 25.04% -> "at/above", not "exceeds"
    sdeRentBasis: 'after_rent' as const,
    leaseTermBand: '10_15' as const,
    leaseTermConfirmed: true,
    totalMachines: 36,
    financialsConfirmed: true,
    optionalAuditInputs: {
      newMachinesCount: 25,
      olderDryersCount: 6,
      olderWashersCount: 5,
      recentRemodelCostUsd: 80_000,
    },
  };

  const scenA = evaluateBovValuation({ ...sfNoAgeInput, sellerReportedSde: 24_000 });
  const scenB = evaluateBovValuation({ ...sfNoAgeInput, sellerReportedSde: 50_000 });

  // 1. ONE SBA NUMBER, NEVER ABOVE VALUE & OFFER-TAB DSCR/PAYMENT EXACT MATCH
  for (const [label, inp, res] of [
    ['A', { ...sfNoAgeInput, sellerReportedSde: 24_000 }, scenA],
    ['B', { ...sfNoAgeInput, sellerReportedSde: 50_000 }, scenB],
  ] as const) {
    assert.ok(
      res.dscrMathAudit.loanAmountUsd <= res.asIsTarget,
      `Scenario ${label}: SBA loan must never exceed appraised value`
    );
    assert.equal(res.buyerPoolReach.asIsValueCappedMaxLoanUsd, res.dscrMathAudit.loanAmountUsd);
    const dossier = evaluateConsultantDossier(inp, res, null, null);
    const sbaStruct = dossier.structures.find((s) => s.id === 'sba_7a')!;
    assert.equal(
      dossier.offerLadder.target.dscrAtPrice,
      res.dscrMathAudit.dscr,
      `Scenario ${label}: Offer-tab target DSCR must match main DSCR exactly`
    );
    assert.equal(
      sbaStruct.dscr,
      res.dscrMathAudit.dscr,
      `Scenario ${label}: Structure A SBA DSCR must match main DSCR exactly`
    );
    assert.equal(
      sbaStruct.monthlyDebtServiceUsd,
      res.dscrMathAudit.monthlyPaymentUsd,
      `Scenario ${label}: Structure A SBA monthly payment must match main monthly payment to the dollar`
    );
  }

  // 2. ZERO INVENTED FLEET MATH when ages/200G omitted
  assert.equal(scenB.fleetRemainingLifePct, 0);
  const fleetMod = scenB.modifiers.find((m) => m.id === 'equipment_fleet')!;
  assert.ok(fleetMod.deltaMultiple > 0, 'Mixed fleet counts still earn multiple credit');
  assert.ok(
    !/weighted age|remaining life|high-spin/i.test(fleetMod.detail),
    `Fleet modifier must not invent age/spin claims: ${fleetMod.detail}`
  );

  // 3. FIX RECONCILIATION LEDGER & CONDITIONAL WDF EXCLUDED UNTIL CONFIRMED
  const ledgerB = scenB.fixReconciliationLedger;
  assert.equal(
    ledgerB.unscaledConfirmedSumUsd + ledgerB.adjustmentUsd,
    ledgerB.confirmedHeadlineUpliftUsd,
    'Fix reconciliation ledger must sum exactly'
  );
  assert.equal(ledgerB.confirmedHeadlineUpliftUsd, scenB.totalEquityUplift);
  assert.ok(
    ledgerB.conditionalItems.some((c) => c.id === 'wdf_margin_lift'),
    'Unconfirmed WDF uplift must sit in conditionalItems, OUT of headline'
  );
  assert.ok(
    !scenB.exitRoadmap.some((s) => s.id === 'wdf_margin_lift'),
    'Unconfirmed WDF uplift must NOT appear in confirmed exitRoadmap headline'
  );
  const scenBNoWdfConfirmed = evaluateBovValuation({
    ...sfNoAgeInput,
    sellerReportedSde: 50_000,
    optionalAuditInputs: { ...sfNoAgeInput.optionalAuditInputs, offersWdf: false },
  });
  assert.ok(
    scenBNoWdfConfirmed.exitRoadmap.some((s) => s.id === 'wdf_margin_lift'),
    'Once user confirms no WDF, WDF uplift moves into confirmed roadmap'
  );

  // 4. LEASE COMPLIANCE NEEDS THE PAPER (years-only = partial +2%, NOT +8% & NOT SBA Compliant)
  assert.notEqual(scenA.sbaBankabilityStatus, 'SBA 7(a) Bankable');
  assert.notEqual(scenB.sbaBankabilityStatus, 'SBA 7(a) Bankable');
  const leaseModB = scenB.modifiers.find((m) => m.id === 'lease_term')!;
  assert.ok(/unverified/i.test(leaseModB.label) || /unverified/i.test(leaseModB.detail));
  const missingLeaseItem = scenB.explainableConfidence.whatWouldMakeThisStronger.find(
    (w) => w.id === 'lease_building_docs'
  );
  assert.ok(missingLeaseItem && missingLeaseItem.impactPct === 6, 'Years-only leaves 6% lease paper credit remaining');

  // 5. RANGE / CONFIDENCE / SBA SCORE MOVE WITH QUALITY
  assert.ok(
    scenB.confidenceSpreadPct > scenA.confidenceSpreadPct,
    `Implausible-margin Scenario B spread (${scenB.confidenceSpreadPct}%) must be wider than Scenario A (${scenA.confidenceSpreadPct}%)`
  );
  assert.ok(
    scenB.explainableConfidence.scorePct < scenA.explainableConfidence.scorePct,
    `Implausible-margin Scenario B confidence (${scenB.explainableConfidence.scorePct}%) must be lower than Scenario A (${scenA.explainableConfidence.scorePct}%)`
  );
  assert.notEqual(scenA.sbaBankabilityScore, scenB.sbaBankabilityScore);
  assert.ok(scenB.rangeDriversNote.length > 20);

  // 6. COPY PRECISION: Rent 25.0% says "at/above", unconfirmed 0 owner hrs says "Not provided (owner hours unknown)"
  const rentCheck = scenA.inputSanityChecks.find((c) => c.id === 'rent_burden_high');
  assert.ok(rentCheck && /at\/above/i.test(rentCheck.detail), '25.0% rent must say at/above, not exceeds');
  const ownerUsed = scenA.explainableConfidence.whatWeUsed.find((u) => /owner hours/i.test(u.label));
  assert.ok(
    ownerUsed && /Not provided.*unknown/i.test(ownerUsed.value),
    'Unconfirmed 0 owner hrs must say Not provided (unknown), not Absentee or Semi-Absentee'
  );
  const confirmedAbsentee = evaluateBovValuation(
    { ...sfNoAgeInput, sellerReportedSde: 24_000, ownerInvolvementConfirmed: true, ownerWeeklyHours: 0 },
    null
  );
  const confirmedOwnerUsed = confirmedAbsentee.explainableConfidence.whatWeUsed.find((u) =>
    /owner hours/i.test(u.label)
  );
  assert.ok(
    confirmedOwnerUsed && /^Absentee\b/i.test(confirmedOwnerUsed.value),
    'Confirmed 0 owner hrs must say Absentee (0 hrs/wk confirmed)'
  );

  // 7. SELLER VALUATION PACKET PDF includes title, 3-price walk-away table, and Audit Appendix
  const pdfBytes = generateBovDossierPdfBytes({ ...sfNoAgeInput, sellerReportedSde: 50_000 }, scenB, null);
  const pdfText = new TextDecoder('latin1').decode(pdfBytes).replace(/\\\(/g, '(').replace(/\\\)/g, ')');
  assert.ok(pdfText.includes('SELLER VALUATION PACKET'));
  assert.ok(pdfText.includes('SELLER WALK-AWAY & BUYER MONTHLY PAYMENT AT 3 PRICES'));
  assert.ok(pdfText.includes('AUDIT APPENDIX'));
  assert.ok(pdfText.includes('[ENTERED]') && pdfText.includes('[ASSUMED]'));
});

test('Returning-user saved state migration & zero Fort Smith/Dallas example leaks on real stores', () => {
  assert.equal(isKnownExampleAddress('3113 Phoenix Ave, Fort Smith, AR 72903'), true);
  assert.equal(isKnownExampleAddress('1306 Ocean Ave, San Francisco, CA'), false);

  // Poisoned legacy saved state where Fort Smith example fields (200G 55%, utilities $69k,
  // payroll $28.8k, owner hrs 8, P&L verified) rode along onto a real store
  const poisonedLegacySave = {
    locationQuery: '1306 Ocean Ave, San Francisco, CA',
    isExample: false,
    annualGrossRevenue: 115_000,
    sellerReportedSde: 24_000,
    annualRent: 28_800,
    annualUtilities: 69_000,
    attendantPayrollAnnual: 28_800,
    ownerWeeklyHours: 8,
    highSpeed200GMixPct: 55,
    highSpeedMixConfirmed: true,
    revenueVerification: 'utility_card_verified',
    revenueVerificationConfirmed: true,
    totalMachines: 52,
    repairsAlreadyInPnl: true,
    repairsInPnlConfirmed: true,
  };

  const cleaned = sanitizeBovValuationInput(poisonedLegacySave);
  assert.equal(cleaned.isExample, false);
  assert.equal(cleaned.locationQuery, '1306 Ocean Ave, San Francisco, CA');
  assert.equal(cleaned.annualGrossRevenue, 115_000);
  assert.equal(cleaned.sellerReportedSde, 24_000);
  assert.equal(cleaned.annualRent, 28_800);
  assert.equal(cleaned.annualUtilities, 0, 'Must strip leaked Fort Smith $69k utilities');
  assert.equal(cleaned.attendantPayrollAnnual, 0, 'Must strip leaked Fort Smith $28.8k payroll');
  assert.equal(cleaned.ownerWeeklyHours, 0, 'Must strip leaked Fort Smith 8 owner hrs');
  assert.equal(cleaned.highSpeed200GMixPct, 0, 'Must strip leaked Fort Smith 55% 200G+');
  assert.equal(cleaned.highSpeedMixConfirmed, false);
  assert.equal(cleaned.revenueVerificationConfirmed, false);
  assert.equal(cleaned.totalMachines, undefined, 'Must strip leaked Fort Smith 52 machines');

  const evaluated = evaluateBovValuation(cleaned, null);
  assert.equal(evaluated.readiness.ready, true);
  assert.ok(Array.isArray(evaluated.inputSanityChecks), 'inputSanityChecks must always be an array');
  assert.ok(
    !evaluated.explainableConfidence.whatWeUsed.some(
      (u) => /55%\s*200G|69,000|28,800.*Payroll|P&L \/ Tax Verification Confirmed/i.test(u.value)
    ),
    'Leaked Fort Smith example data must never appear as ENTERED on a real store'
  );
  assert.equal(
    evaluated.dscrMathAudit.loanAmountUsd,
    Math.round(evaluated.asIsTarget * 0.9),
    '90% LTV SBA loan must always equal 90% of appraised value'
  );

  // Corrupted / null saved state resets cleanly without throwing
  const fromCorrupt = sanitizeBovValuationInput({ annualGrossRevenue: 'not-a-number', leaseTermBand: 'invalid' });
  assert.equal(fromCorrupt.annualGrossRevenue, 0);
  assert.equal(fromCorrupt.leaseTermBand, '10_15');
  assert.doesNotThrow(() => evaluateBovValuation(fromCorrupt, null));
});

test('8-Pillar Audit Matrix: Tests A–D, Proof Hierarchy, Symmetric Range, Building NOI Gate, SBA $5M Cap, Negative/Huge Inputs & Stress Test Parity', () => {
  // TEST C: Blank input = no value, no grade score, no multiple band
  const blankInput = createBlankBovInputForAddress('');
  const blankRes = evaluateBovValuation(blankInput, null);
  assert.equal(blankRes.valuationReady, false);
  assert.equal(blankRes.asIsTarget, 0);
  assert.equal(blankRes.canonicalMarket.cleanbiScore, 0);
  assert.equal(blankRes.canonicalMarket.multipleBandLabel, '—');
  assert.equal(blankRes.canonicalMarket.impliedMultiple, 0);

  // TEST A & B: 1306 Ocean Ave SF — symmetric range (midpoint === (low+high)/2) & zero invented proof
  const baseSf = createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
    annualGrossRevenue: 115_000,
    sellerReportedSde: 24_000,
    annualRent: 28_800,
    sdeRentBasis: 'after_rent',
    leaseTermBand: '10_15',
    leaseTermConfirmed: true,
    totalMachines: 36,
    financialsConfirmed: true,
    optionalAuditInputs: {
      exactLeaseYearsRemaining: 10,
      newMachinesCount: 25,
      olderDryersCount: 6,
      olderWashersCount: 5,
      recentRemodelCostUsd: 80_000,
    },
  });
  const testA = evaluateBovValuation(baseSf, null);
  const testB = evaluateBovValuation({ ...baseSf, sellerReportedSde: 50_000 }, null);
  assert.ok(testA.asIsTarget >= 90_000 && testA.asIsTarget <= 110_000, `Test A offline target: ${testA.asIsTarget}`);
  assert.ok(testB.asIsTarget >= 195_000 && testB.asIsTarget <= 230_000, `Test B offline target: ${testB.asIsTarget}`);
  assert.equal((testA.asIsLow + testA.asIsHigh) / 2, testA.asIsTarget, 'Test A midpoint must equal (low+high)/2');
  assert.equal((testB.asIsLow + testB.asIsHigh) / 2, testB.asIsTarget, 'Test B midpoint must equal (low+high)/2');

  // PILLAR 1 (PROOF): Self-typed water/tax/card is NEVER PROVEN without uploadedDocsVerified === true
  const selfTypedProof = evaluateBovValuation(
    { ...baseSf, monthlyWaterCcf: 220, taxReturnGrossAnnual: 115_000, uploadedDocsVerified: false },
    null
  );
  assert.notEqual(selfTypedProof.revenueProofStatus, 'PROVEN', 'Self-typed numbers must NEVER be marked PROVEN');
  assert.equal(selfTypedProof.revenueProofStatus, 'PARTIALLY_PROVEN');
  assert.match(selfTypedProof.revenueProofLabel, /SELF-REPORTED/i);

  const uploadedDocProof = evaluateBovValuation(
    { ...baseSf, monthlyWaterCcf: 220, taxReturnGrossAnnual: 115_000, uploadedDocsVerified: true },
    null
  );
  assert.equal(uploadedDocProof.revenueProofStatus, 'PROVEN', 'Uploaded verified docs unlock PROVEN');

  // PILLAR 2 (STRESS TEST): Utility spike shock moves cash/DSCR even when utilities = 0 & baseline DSCR matches Hero
  const dossierA = evaluateConsultantDossier(baseSf, testA, null, null);
  const baseCell = dossierA.stressTest.cells.find(
    (c) => c.costRateScenarioId === 'base' && c.revenueShockPct === 0
  )!;
  const utilSpikeCell = dossierA.stressTest.cells.find(
    (c) => c.costRateScenarioId === 'utilities_plus_20' && c.revenueShockPct === 0
  )!;
  assert.equal(baseCell.dscr, testA.dscrMathAudit.dscr, 'Baseline stress DSCR must match Hero dscrMathAudit exactly');
  assert.ok(
    utilSpikeCell.stressedSdeUsd < baseCell.stressedSdeUsd,
    'Utility +20% spike must reduce cash flow even when annualUtilities = 0 (18% benchmark)'
  );
  assert.match(utilSpikeCell.costRateScenarioLabel, /ASSUMED 18% Util/i);

  // TEST D & PILLAR 3 (BUILDING): +0.40x gated on NOI/appraisal; total range = bizLow+RE to bizHigh+RE; 25-yr amort
  const reWithoutNoi = createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
    dealStructure: 'business_and_real_estate',
    underwritingMode: 'business_and_building_clean_exit',
    annualGrossRevenue: 300_000,
    sellerReportedSde: 110_000,
    realEstateNoiAnnual: 0,
    marketRentAnnual: 0,
    buildingAppraisedValue: null,
    financialsConfirmed: true,
  });
  const resReNoNoi = evaluateBovValuation(reWithoutNoi, null);
  const reModNoNoi = resReNoNoi.modifiers.find((m) => m.id === 'real_estate_control');
  assert.ok(!reModNoNoi || reModNoNoi.deltaMultiple === 0, 'No +0.40x building multiple without NOI or appraisal');

  const testDInput = createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
    dealStructure: 'business_and_real_estate',
    underwritingMode: 'business_and_building_clean_exit',
    annualGrossRevenue: 420_000,
    sellerReportedSde: 120_000,
    sdeRentBasis: 'after_rent',
    realEstateNoiAnnual: 60_000,
    realEstateCapRatePct: 7.5,
    financialsConfirmed: true,
  });
  const testD = evaluateBovValuation(testDInput, null);
  assert.equal(testD.realEstateValue, 800_000, '60k NOI / 7.5% = $800k');
  assert.equal(testD.asIsLow, testD.businessValueLow + testD.realEstateValue, 'Total low = bizLow + RE');
  assert.equal(testD.asIsHigh, testD.businessValueHigh + testD.realEstateValue, 'Total high = bizHigh + RE');
  assert.equal((testD.asIsLow + testD.asIsHigh) / 2, testD.asIsTarget, 'Test D midpoint exact');
  assert.equal(testD.sbaAmortizationAudit.amortizationMode, 'real_estate_300m', 'RE >= 51% gets 25-yr amort');
  assert.equal(testD.dscrMathAudit.termYears, 25);
  assert.ok(
    testD.explainableConfidence.whatWeUsed.some((u) => /ASSUMED benchmark cap rate/i.test(u.value)),
    'Unconfirmed 7.5% cap rate must be tagged ASSUMED'
  );

  // PILLAR 2 & 4 (EDGE CASES): Negative rejected, SDE > gross flagged, subcount mismatch flagged, Huge >$5M SBA 7(a) cap
  const negRes = evaluateBovValuation({ ...baseSf, annualGrossRevenue: -50_000 }, null);
  assert.equal(negRes.valuationReady, false, 'Negative gross must block readiness');
  assert.ok(negRes.inputSanityChecks.some((c) => c.id === 'negative_input_rejected'));

  const invertedRes = evaluateBovValuation(
    {
      ...baseSf,
      annualGrossRevenue: 100_000,
      sellerReportedSde: 150_000,
      totalMachines: 40,
      optionalAuditInputs: { newMachinesCount: 25, olderMachinesCount: 5 },
    },
    null
  );
  assert.ok(invertedRes.inputSanityChecks.some((c) => c.id === 'sde_exceeds_gross'));
  assert.ok(invertedRes.inputSanityChecks.some((c) => c.id === 'machine_subcounts_mismatch'));

  const hugeRes = evaluateBovValuation(
    createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
      annualGrossRevenue: 12_000_000,
      sellerReportedSde: 2_500_000,
      annualRent: 600_000,
      financialsConfirmed: true,
    }),
    null
  );
  assert.ok(hugeRes.inputSanityChecks.some((c) => c.id === 'outlier_huge_input'));
  assert.ok(hugeRes.inputSanityChecks.some((c) => c.id === 'sba_7a_5m_cap_exceeded'));
  assert.equal(hugeRes.dscrMathAudit.loanAmountUsd, 5_000_000, 'SBA 7(a) loan MUST cap at $5,000,000');
  assert.equal(hugeRes.dscrMathAudit.sbaStatutoryCapApplied, true);
  assert.equal(
    hugeRes.dscrMathAudit.downPaymentUsd,
    hugeRes.asIsTarget - 5_000_000,
    'Down payment equals value minus $5M SBA cap'
  );

  // CLEAR-FIELD REVERSIBILITY: Adding remodel + mixed fleet then clearing returns IDENTICAL valuation
  const cleanBefore = evaluateBovValuation(
    createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
      annualGrossRevenue: 115_000,
      sellerReportedSde: 24_000,
      annualRent: 28_800,
      financialsConfirmed: true,
    }),
    null
  );
  const withExtras = evaluateBovValuation(
    createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
      annualGrossRevenue: 115_000,
      sellerReportedSde: 24_000,
      annualRent: 28_800,
      totalMachines: 36,
      financialsConfirmed: true,
      optionalAuditInputs: { newMachinesCount: 25, olderMachinesCount: 11, recentRemodelCostUsd: 80_000 },
    }),
    null
  );
  const afterClear = evaluateBovValuation(
    createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
      annualGrossRevenue: 115_000,
      sellerReportedSde: 24_000,
      annualRent: 28_800,
      totalMachines: undefined,
      financialsConfirmed: true,
      optionalAuditInputs: {},
    }),
    null
  );
  assert.ok(withExtras.asIsTarget >= cleanBefore.asIsTarget);
  assert.equal(afterClear.asIsTarget, cleanBefore.asIsTarget, 'Clearing fields fully reverses their value effects');
  assert.equal(afterClear.impliedMultiple, cleanBefore.impliedMultiple);
  assert.equal(afterClear.explainableConfidence.scorePct, cleanBefore.explainableConfidence.scorePct);
});

test('Dec 22 Night 5-Flag Acceptance Suite: prorated proof + 100% live sum, Building DSCR < 1.25x failure + Market Rent + honest range + WDF, hard-stopped negatives/SDE>gross/rent>=gross, and $44M SBA cap', () => {
  const baseSfA = createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
    annualGrossRevenue: 115_000,
    sellerReportedSde: 24_000,
    annualRent: 28_800,
    sdeRentBasis: 'after_rent',
    leaseTermBand: '10_15',
    leaseTermConfirmed: true,
    totalMachines: 36,
    financialsConfirmed: true,
    optionalAuditInputs: {
      exactLeaseYearsRemaining: 10,
      newMachinesCount: 25,
      olderDryersCount: 6,
      olderWashersCount: 5,
      recentRemodelCostUsd: 80_000,
    },
  });

  // FLAG 1: Self-typed water $ only earns +4/12% (NOT +12%), lease years alone earns +2/8% (Partial (+2/8%)), and score + remaining ALWAYS equals 100
  const testA = evaluateBovValuation(baseSfA, null);
  const testB = evaluateBovValuation({ ...baseSfA, sellerReportedSde: 50_000 }, null);
  const testAWithWaterDollars = evaluateBovValuation(
    {
      ...baseSfA,
      optionalAuditInputs: { ...baseSfA.optionalAuditInputs, waterSewerBillMonthly: 950 },
    },
    null
  );

  for (const [name, res] of [
    ['Test A', testA],
    ['Test A + water $', testAWithWaterDollars],
    ['Test B', testB],
  ] as const) {
    const remaining = res.explainableConfidence.whatWouldMakeThisStronger.reduce(
      (sum, item) => sum + item.impactPct,
      0
    );
    assert.equal(
      res.explainableConfidence.scorePct + remaining,
      100,
      `${name}: confidence (${res.explainableConfidence.scorePct}%) + remaining (${remaining}%) must equal 100%`
    );
  }

  const waterCredit = testAWithWaterDollars.explainableConfidence.boxCredits!.water_bills;
  assert.equal(waterCredit.earnedPts, 4);
  assert.equal(waterCredit.maxPts, 12);
  assert.equal(waterCredit.tier, 'self_typed');
  assert.ok(waterCredit.statusLabel.includes('+4/12%'));
  assert.equal(
    testAWithWaterDollars.explainableConfidence.scorePct,
    testA.explainableConfidence.scorePct + 4,
    'Self-typed water $ adds +4% immediately (not +12%)'
  );

  const leaseCredit = testA.explainableConfidence.boxCredits!.lease_building_docs;
  assert.equal(leaseCredit.earnedPts, 2);
  assert.equal(leaseCredit.maxPts, 8);
  assert.equal(leaseCredit.tier, 'partial');
  assert.ok(leaseCredit.statusLabel.includes('Partial (+2/8%)'));

  // Anchors A & B preserved
  assert.ok(testA.asIsTarget >= 92_000 && testA.asIsTarget <= 104_000);
  assert.ok(testB.asIsTarget >= 195_000 && testB.asIsTarget <= 225_000);

  // FLAG 2: Building mode tight DSCR (< 1.25x) MUST FAIL (never Financeable), Market Rent alongside NOI warns visibly, honest total range spread, WDF lever present
  const tightBuilding = evaluateBovValuation(
    createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
      dealStructure: 'business_and_real_estate',
      underwritingMode: 'business_and_building_clean_exit',
      annualGrossRevenue: 240_000,
      sellerReportedSde: 55_000,
      sdeRentBasis: 'after_rent',
      marketRentAnnual: 48_000,
      realEstateNoiAnnual: 42_000,
      realEstateCapRatePct: 5.0, // $840k building -> heavy debt service, DSCR < 1.25x
      financialsConfirmed: true,
    }),
    null
  );
  assert.ok(
    tightBuilding.dscrMathAudit.dscr < 1.25,
    `Expected tight building DSCR < 1.25x, got ${tightBuilding.dscrMathAudit.dscr}`
  );
  assert.equal(tightBuilding.sbaBankabilityStatus, 'Non-Bankable As-Is');
  assert.ok(
    tightBuilding.sbaBankabilityHeadline.includes('Fails SBA 1.25x DSCR floor'),
    `Headline must declare DSCR failure: ${tightBuilding.sbaBankabilityHeadline}`
  );
  assert.ok(
    !tightBuilding.sbaBankabilityHeadline.toLowerCase().includes('financeable'),
    'Headline must NEVER call a <1.25x DSCR deal Financeable'
  );
  assert.ok(
    tightBuilding.inputSanityChecks.some((c) => c.id === 'market_rent_ignored_after_rent'),
    'Market rent entered with after-rent NOI must surface visible sanity warning'
  );
  assert.ok(
    tightBuilding.totalRangeSpreadPct < tightBuilding.confidenceSpreadPct,
    `Building mode total spread (±${tightBuilding.totalRangeSpreadPct}%) must honestly reflect smaller spread than business-only (±${tightBuilding.confidenceSpreadPct}%)`
  );
  assert.ok(
    tightBuilding.fixReconciliationLedger.conditionalItems.some((c) => c.id === 'wdf_margin_lift'),
    'Building mode must include conditional WDF lever when WDF status is unconfirmed'
  );
  const tightBuildingConfirmedNoWdf = evaluateBovValuation(
    createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
      dealStructure: 'business_and_real_estate',
      underwritingMode: 'business_and_building_clean_exit',
      annualGrossRevenue: 240_000,
      sellerReportedSde: 55_000,
      sdeRentBasis: 'after_rent',
      realEstateNoiAnnual: 42_000,
      realEstateCapRatePct: 5.0,
      financialsConfirmed: true,
      optionalAuditInputs: { offersWdf: false },
    }),
    null
  );
  assert.ok(
    tightBuildingConfirmedNoWdf.exitRoadmap.some((s) => s.id === 'wdf_margin_lift'),
    'Building mode must activate WDF fix in roadmap when user confirms no WDF'
  );

  // FLAG 3: Negative inputs, SDE > gross, leased rent >= gross hard-stop & block exports; machine subcounts mismatch blocks exports; $44M triggers $5M cap & dynamic LTV
  const sdeOverGross = evaluateBovValuation(
    { ...baseSfA, annualGrossRevenue: 100_000, sellerReportedSde: 150_000 },
    null
  );
  assert.equal(sdeOverGross.valuationReady, false);
  assert.equal(sdeOverGross.asIsTarget, 0);
  assert.ok(sdeOverGross.blockingExportErrors.length > 0);

  const rentOverGross = evaluateBovValuation(
    { ...baseSfA, annualGrossRevenue: 100_000, sellerReportedSde: 20_000, annualRent: 105_000 },
    null
  );
  assert.equal(rentOverGross.valuationReady, false);
  assert.equal(rentOverGross.asIsTarget, 0);
  assert.ok(rentOverGross.blockingExportErrors.length > 0);

  const subcountMismatch = evaluateBovValuation(
    {
      ...baseSfA,
      totalMachines: 40,
      optionalAuditInputs: { newMachinesCount: 25, olderMachinesCount: 5 },
    },
    null
  );
  assert.ok(
    subcountMismatch.blockingExportErrors.some((msg) => /Machine Breakdown/i.test(msg)),
    `Machine subcounts mismatch must populate blockingExportErrors: ${subcountMismatch.blockingExportErrors.join('; ')}`
  );

  const huge44m = evaluateBovValuation(
    createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA', {
      annualGrossRevenue: 32_000_000,
      sellerReportedSde: 10_000_000,
      annualRent: 2_400_000,
      financialsConfirmed: true,
    }),
    null
  );
  assert.equal(huge44m.dscrMathAudit.loanAmountUsd, 5_000_000);
  assert.equal(huge44m.dscrMathAudit.sbaStatutoryCapApplied, true);
  assert.ok(huge44m.dscrMathAudit.downPaymentPct > 50, 'Dynamic down payment % must exceed 50% on $40M+ store');
  assert.ok(
    huge44m.auditTrail.entries.some(
      (e) =>
        e.field === 'SBA 7(a) Underwriting Terms' &&
        e.value.includes('$5M SBA 7(a) Cap') &&
        !e.value.includes('90% LTV')
    ),
    'Audit trail must display dynamic LTV % and $5M SBA 7(a) Cap, never hardcoded 90% LTV'
  );
});

test('V5 Acceptance Suite: Live SF anchors A=$103k/4.30x & B=$220k/4.40x, Blank/Address-only 0% & no grade/band, Building-mode parity (no +0.40x uplift), and Confidence determinism', () => {
  // Real live /api/bov/enrich snapshot shape for 1306 Ocean Ave, San Francisco, CA
  const sfLiveEnrichment = {
    checkedAt: '2026-12-23T12:00:00.000Z',
    cached: false,
    inputAddress: '1306 Ocean Ave, San Francisco, CA',
    formattedAddress: '1306 Ocean Ave, San Francisco, CA 94112',
    city: 'San Francisco',
    state: 'CA',
    zipCode: '94112',
    coordinates: { lat: 37.7239, lng: -122.4561 },
    liveProvidersCount: 7,
    totalProvidersChecked: 13,
    summaryBadgeText: '28% Renters · HUD 2BR $3,697 · 11 Rivals (1.5mi)',
    geminiLive: false,
    aiPreListingMoves: [],
    signals: {
      catchment: {
        indexScore: 67,
        renterPct: 28,
        walkScore: 91,
        walkDescription: "Walker's Paradise",
        transitScore: 76,
        drive5MinPopulation: 54_604,
        medianHouseholdIncome: 151_839,
        hudOneBrFmr: 2_980,
        hudTwoBrFmr: 3_697,
        hudAreaName: 'San Francisco, CA HUD Metro FMR Area',
        hudLive: true,
        vendPriceCeilingIndex: 'Premium' as const,
        wdfDemandTier: 'High' as const,
        liveSources: ['U.S. Census ACS', 'HUD SAFMR', 'Walk Score'],
      },
      rivalPressure: {
        indexScore: 28,
        competitorsWithin1Mile: 6,
        competitorsWithin1_5Miles: 11,
        competitorsWithin3Miles: 24,
        competitorsWithin5Miles: 40,
        totalNearbyCompetitors: 40,
        avgRivalRating: 4.16,
        nearestTopRivalName: 'Ocean Wash',
        nearestTopRivalRating: 4.2,
        nearestTopRivalDriveMinutes: 6,
        nearestTopRivalDistanceMiles: 0.7,
        pressureLabel: 'Heavy Pressure' as const,
        distanceMatrixLive: true,
        aerialVideoUrl: null,
        satelliteImageDataUrl: null,
        streetViewImageDataUrl: null,
        googleMapsSatelliteUrl: null,
        googleMapsStreetUrl: null,
        aerialLive: false,
        streetViewLive: false,
      },
      utilitySolar: {
        indexScore: 42,
        electricCentsPerKwh: 32.1,
        gasDollarsPerMcf: 22.4,
        utilityProviderName: 'PG&E',
        tariffTier: 'High Tariff' as const,
        solarPotentialKw: null,
        solarYearlyKwh: null,
        solarOffsetAnnualUsd: null,
        solarTier: 'Standard Roof' as const,
        recommendedUtilityPctLow: 15,
        recommendedUtilityPctHigh: 31,
        nrelLive: true,
        eiaLive: true,
        solarLive: false,
      },
      buildingLease: {
        indexScore: 60,
        buildingSqFt: 2_100,
        yearBuilt: 1954,
        assessedTotalValue: null,
        marketTotalValue: null,
        benchmarkRentPerSqFtAnnual: 49,
        perplexityRentRange: null,
        perplexitySummary: null,
        localDemandSignals: [],
        solarFootprintLive: false,
        perplexityLive: false,
      },
    },
    telemetryRows: [],
  };

  const baseV5Sf = {
    ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
    annualGrossRevenue: 115_000,
    sellerReportedSde: 24_000,
    sdeRentBasis: 'after_rent' as const,
    annualRent: 28_800, // $2,400/mo -> 25.04%
    leaseTermBand: '10_15' as const,
    leaseTermConfirmed: true,
    totalMachines: 36,
    financialsConfirmed: true,
    dealStructure: 'business_only' as const,
    optionalAuditInputs: {
      leaseOptionsSummary: '2x5-year options',
      newMachinesCount: 25,
      newMachinesAgeYears: 1.5,
      olderDryersCount: 6,
      olderWashersCount: 5,
      olderMachinesAgeYears: 12,
      recentRemodelCostUsd: 80_000,
      recentRemodelYear: 2025,
    },
  };

  // Test A: $103,000 / 4.30x
  const testA = evaluateBovValuation(baseV5Sf, sfLiveEnrichment);
  assert.equal(testA.auditTrail.toolVersion, 'WashBizHub BOV Engine v6.5');
  assert.equal(testA.asIsTarget, 103_000);
  assert.equal(testA.impliedMultiple, 4.3);
  assert.equal(testA.modifiers.find((m) => m.id === 'rent_ratio')?.deltaMultiple, 0);
  assert.equal(testA.modifiers.find((m) => m.id === 'location_cleanbi')?.deltaMultiple, 0.3);
  assert.equal(testA.modifiers.find((m) => m.id === 'competitive_moat')?.deltaMultiple, -0.25);
  assert.equal(testA.modifiers.find((m) => m.id === 'lease_term')?.deltaMultiple, 0.25);
  assert.equal(testA.modifiers.find((m) => m.id === 'equipment_fleet')?.deltaMultiple, 0.3);
  assert.equal(testA.modifiers.find((m) => m.id === 'recent_remodel')?.deltaMultiple, 0.2);

  // Test B: $220,000 / 4.40x
  const testB = evaluateBovValuation({ ...baseV5Sf, sellerReportedSde: 50_000 }, sfLiveEnrichment);
  assert.equal(testB.asIsTarget, 220_000);
  assert.equal(testB.impliedMultiple, 4.4);
  assert.equal(testB.modifiers.find((m) => m.id === 'sde_scale_tier')?.deltaMultiple, 0.1);

  // Test C: Blank = $0, no grade, no band, 0% confidence
  const blank = evaluateBovValuation(createBlankBovInputForAddress(''), null);
  assert.equal(blank.valuationReady, false);
  assert.equal(blank.asIsTarget, 0);
  assert.equal(blank.canonicalMarket.cleanbiScore, 0);
  assert.equal(blank.canonicalMarket.multipleBandLabel, '—');
  assert.equal(blank.explainableConfidence.scorePct, 0);

  // Address-only = $0, no grade, no band, 0% confidence, benchmark note present
  const addrOnly = evaluateBovValuation(
    createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
    sfLiveEnrichment
  );
  assert.equal(addrOnly.valuationReady, false);
  assert.equal(addrOnly.asIsTarget, 0);
  assert.equal(addrOnly.canonicalMarket.cleanbiScore, 0);
  assert.equal(addrOnly.canonicalMarket.multipleBandLabel, '—');
  assert.equal(addrOnly.explainableConfidence.scorePct, 0);
  assert.ok(Boolean(addrOnly.canonicalMarket.locationBenchmarkNote));

  // Test D: Business + Building MUST use EXACT SAME business multiple as Business-Only (no +0.40x uplift)
  const testD = evaluateBovValuation(
    {
      ...baseV5Sf,
      sellerReportedSde: 50_000,
      dealStructure: 'business_and_real_estate',
      realEstateNoiAnnual: 40_000,
      realEstateCapRatePct: 6,
    },
    sfLiveEnrichment
  );
  assert.equal(testD.modifiers.find((m) => m.id === 'real_estate_control')?.deltaMultiple, 0);
  assert.equal(testD.impliedMultiple, testB.impliedMultiple);
  assert.equal(testD.businessValueTarget, testB.asIsTarget);
  assert.equal(testD.asIsTarget, testD.businessValueTarget + testD.realEstateValue);

  // Test A-variant (V7 Fix 2): Identical to Test A except leaseOptionCount: 2 with leaseOptionYearsEach BLANK
  // MUST still yield $103,000 / 4.30x AND visibly disclose ASSUMED 5 yrs/option
  const testAVariant = evaluateBovValuation(
    {
      ...baseV5Sf,
      optionalAuditInputs: {
        ...baseV5Sf.optionalAuditInputs,
        leaseOptionCount: 2,
        leaseOptionYearsEach: undefined,
        leaseOptionsSummary: undefined,
      },
    },
    sfLiveEnrichment
  );
  assert.equal(testAVariant.asIsTarget, 103_000);
  assert.equal(testAVariant.impliedMultiple, 4.3);
  assert.equal(testAVariant.asIsLow, testA.asIsLow);
  assert.equal(testAVariant.asIsHigh, testA.asIsHigh);
  assert.equal(testAVariant.explainableConfidence.scorePct, testA.explainableConfidence.scorePct);
  const variantLeaseMod = testAVariant.modifiers.find((m) => m.id === 'lease_term');
  assert.equal(variantLeaseMod?.deltaMultiple, 0.25);
  assert.ok(variantLeaseMod?.label.includes('ASSUMED 5 yrs/option'));
  const variantLeaseUsed = testAVariant.explainableConfidence.whatWeUsed.find((w) =>
    w.label.startsWith('Lease Paper')
  );
  assert.ok(variantLeaseUsed?.value.includes('ASSUMED 5 yrs/option'));

  // Test E (V7 canonical building anchor): $25,000 NOI @ 5.85% cap -> $220k biz (4.40x) + $427k bldg = $647k
  const testE = evaluateBovValuation(
    {
      ...baseV5Sf,
      sellerReportedSde: 50_000,
      dealStructure: 'business_and_real_estate',
      realEstateNoiAnnual: 25_000,
      realEstateCapRatePct: 5.85,
    },
    sfLiveEnrichment
  );
  assert.equal(testE.impliedMultiple, 4.4);
  assert.equal(testE.businessValueTarget, 220_000);
  assert.equal(testE.realEstateValue, 427_000);
  assert.equal(testE.asIsTarget, 647_000);
  assert.equal(testE.modifiers.find((m) => m.id === 'real_estate_control')?.deltaMultiple, 0);

  // V8 FIX 1: Partial Simple View inputs (address + gross + SDE, and + rent, before Deep lease/fleet & enrichment)
  // MUST NOT leak heuristic A (91) or any premature CLEANBI grade
  const partialStage1 = evaluateBovValuation(
    {
      ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
      annualGrossRevenue: 115_000,
      sellerReportedSde: 24_000,
    },
    null
  );
  assert.equal(partialStage1.cleanbiGradeReady, false);
  assert.equal(partialStage1.canonicalMarket.cleanbiScore, 0);
  assert.equal(partialStage1.canonicalMarket.cleanbiGrade, '—');
  assert.equal(partialStage1.canonicalMarket.cleanbiGradeLabel, 'Grade pending financials');

  const partialStage2NoEnrich = evaluateBovValuation(
    {
      ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
      annualGrossRevenue: 115_000,
      sellerReportedSde: 24_000,
      annualRent: 28_800,
      financialsConfirmed: true,
    },
    null
  );
  assert.equal(partialStage2NoEnrich.cleanbiGradeReady, false);
  assert.equal(partialStage2NoEnrich.canonicalMarket.cleanbiScore, 0);
  assert.notEqual(partialStage2NoEnrich.canonicalMarket.cleanbiGrade, 'A');
  assert.equal(partialStage2NoEnrich.canonicalMarket.cleanbiGradeLabel, 'Grade pending full inputs');

  const partialStage2WithEnrich = evaluateBovValuation(
    {
      ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
      annualGrossRevenue: 115_000,
      sellerReportedSde: 24_000,
      annualRent: 28_800,
      financialsConfirmed: true,
    },
    sfLiveEnrichment
  );
  assert.equal(partialStage2WithEnrich.cleanbiGradeReady, false);
  assert.equal(partialStage2WithEnrich.canonicalMarket.cleanbiScore, 0);
  assert.equal(partialStage2WithEnrich.canonicalMarket.cleanbiGradeLabel, 'Grade pending full inputs');

  // Settled Test A & Test B DO show settled CLEANBI C (identical across A & B, never premature A 91)
  assert.equal(testA.cleanbiGradeReady, true);
  assert.equal(testA.canonicalMarket.cleanbiGrade, 'C');
  assert.ok(testA.canonicalMarket.cleanbiScore >= 45 && testA.canonicalMarket.cleanbiScore <= 69);
  assert.equal(testB.cleanbiGradeReady, true);
  assert.equal(testB.canonicalMarket.cleanbiGrade, testA.canonicalMarket.cleanbiGrade);
  assert.equal(testB.canonicalMarket.cleanbiScore, testA.canonicalMarket.cleanbiScore);

  // V8 FIX 2: Single-source SBA cash-flow support parity across dscrMathAudit, maxSbaSupportablePurchasePrice, buyerPoolReach
  assert.equal(testA.dscrMathAudit.dscrSupportablePurchasePriceUsd, 131_000);
  assert.equal(testA.maxSbaSupportablePurchasePrice, 131_000);
  assert.equal(testA.buyerPoolReach.asIsMaxSbaPurchasePrice, 131_000);
  assert.equal(
    testB.dscrMathAudit.dscrSupportablePurchasePriceUsd,
    testB.maxSbaSupportablePurchasePrice
  );
  assert.equal(
    testB.dscrMathAudit.dscrSupportablePurchasePriceUsd,
    testB.buyerPoolReach.asIsMaxSbaPurchasePrice
  );
  assert.ok(testB.dscrMathAudit.dscrSupportablePurchasePriceUsd > 220_000);

  // Confidence determinism & 100% live sum (A x 2 and B x 2 identical)
  const testA2 = evaluateBovValuation(baseV5Sf, sfLiveEnrichment);
  const testB2 = evaluateBovValuation({ ...baseV5Sf, sellerReportedSde: 50_000 }, sfLiveEnrichment);
  assert.equal(testA.asIsTarget, testA2.asIsTarget);
  assert.equal(testA.impliedMultiple, testA2.impliedMultiple);
  assert.equal(testA.explainableConfidence.scorePct, testA2.explainableConfidence.scorePct);
  assert.equal(
    testA.dscrMathAudit.dscrSupportablePurchasePriceUsd,
    testA2.dscrMathAudit.dscrSupportablePurchasePriceUsd
  );
  assert.equal(testB.asIsTarget, testB2.asIsTarget);
  assert.equal(testB.impliedMultiple, testB2.impliedMultiple);
  assert.equal(testB.explainableConfidence.scorePct, testB2.explainableConfidence.scorePct);
  assert.equal(
    testB.dscrMathAudit.dscrSupportablePurchasePriceUsd,
    testB2.dscrMathAudit.dscrSupportablePurchasePriceUsd
  );
  for (const r of [testA, testAVariant, testB, testD, testE]) {
    const remaining = r.explainableConfidence.whatWouldMakeThisStronger.reduce(
      (sum, item) => sum + item.impactPct,
      0
    );
    assert.equal(r.explainableConfidence.scorePct + remaining, 100);
  }

  // V9 FIX 1: Exact Test B single-source SBA cash-flow support ($271,000) across all fields
  assert.equal(testB.dscrMathAudit.dscrSupportablePurchasePriceUsd, 271_000);
  assert.equal(testB.maxSbaSupportablePurchasePrice, 271_000);
  assert.equal(testB.buyerPoolReach.asIsMaxSbaPurchasePrice, 271_000);

  // V9 FIX 4: Dynamic missing-input prompts list ONLY actually missing inputs (never stale "Gross & SDE" when only Rent is missing)
  assert.equal(formatMissingCoreInputsPrompt(['annualRent']), 'Monthly Rent');
  assert.equal(
    formatMissingCoreInputsPrompt(['annualGrossRevenue', 'sellerReportedSde', 'annualRent']),
    'Annual Gross, Annual SDE & Monthly Rent'
  );
  const grossAndSdeNoRent = evaluateBovValuation(
    {
      ...createBlankBovInputForAddress('1306 Ocean Ave, San Francisco, CA'),
      annualGrossRevenue: 115_000,
      sellerReportedSde: 24_000,
      annualRent: 0,
    },
    sfLiveEnrichment
  );
  assert.equal(grossAndSdeNoRent.valuationReady, false);
  assert.deepEqual(grossAndSdeNoRent.readiness.missingFields, ['annualRent']);
  assert.ok(
    grossAndSdeNoRent.canonicalMarket.locationBenchmarkNote?.includes('Monthly Rent'),
    'locationBenchmarkNote should ask only for Monthly Rent'
  );
  assert.ok(
    !grossAndSdeNoRent.canonicalMarket.locationBenchmarkNote?.includes('Gross & SDE'),
    'locationBenchmarkNote must never ask for Gross & SDE when already entered'
  );
  assert.ok(
    grossAndSdeNoRent.canonicalMarket.sourceCoverageNote.includes('Monthly Rent') &&
      !grossAndSdeNoRent.canonicalMarket.sourceCoverageNote.includes('Gross & SDE')
  );
  // Audit list "whatWeUsed" must NEVER emit a letter grade or score while enrichment/Deep inputs are pending
  const addrRowPending = partialStage2NoEnrich.explainableConfidence.whatWeUsed.find((w) =>
    w.label.startsWith('Store Address')
  );
  assert.ok(addrRowPending, 'Store Address row exists in whatWeUsed');
  assert.ok(
    !addrRowPending.value.includes('CLEANBI A') && !addrRowPending.value.includes('/100'),
    `Audit list must never flash a grade before settled state, got: ${addrRowPending.value}`
  );
});







test('Corrupt/NaN/negative BOV inputs fall back neutrally instead of inventing value', () => {
  // NaN gross previously produced a ~$205k asset-floor valuation on $1 of SDE
  const nanGross = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    annualGrossRevenue: NaN,
  });
  assert.equal(nanGross.sdeBreakdown.normalizedSde, 0);
  assert.equal(nanGross.asIsTarget, 0);

  const negative = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    annualGrossRevenue: -5,
    sellerReportedSde: -1,
  });
  assert.equal(negative.asIsTarget, 0);

  // NaN cap rate falls back to the 7.5% default, not the 5.75% value-maximizing floor
  const nanCap = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    dealStructure: 'business_and_real_estate',
    realEstateCapRatePct: NaN,
  });
  assert.equal(nanCap.equationAudit.realEstateCapRateUsed, 7.5);
  assert.equal(nanCap.realEstateValue, 1_040_000);

  // NaN owner hours must not price as a true-absentee premium
  const nanHours = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    ownerWeeklyHours: NaN,
  });
  const defaultHours = evaluateBovValuation({ ...DEFAULT_BOV_VALUATION_INPUT });
  assert.equal(nanHours.impliedMultiple, defaultHours.impliedMultiple);
  assert.equal(nanHours.asIsTarget, defaultHours.asIsTarget);

  // Missing location / corrupt enums / partial enrichment never throw
  const corrupt = evaluateBovValuation(
    {
      ...DEFAULT_BOV_VALUATION_INPUT,
      locationQuery: undefined as unknown as string,
      leaseTermBand: 'bogus' as never,
      equipmentAgeBand: 'bogus' as never,
    },
    { signals: {} } as never
  );
  assert.ok(Number.isFinite(corrupt.asIsTarget));

  // Explicit small-store machine count is honored, not derived from gross
  const smallStore = evaluateBovValuation({
    ...DEFAULT_BOV_VALUATION_INPUT,
    totalMachines: 8,
  });
  assert.equal(smallStore.estimatedMachineCount, 8);
});
