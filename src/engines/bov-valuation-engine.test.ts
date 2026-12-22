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
  // Final business-only valuation aligns with real broker / 2025-2026 BizBuySell 4.1x+ market multiples
  assert.ok(kyStore.impliedMultiple >= 4.2 && kyStore.impliedMultiple <= 5.1);
  assert.ok(kyStore.asIsTarget >= 530_000 && kyStore.asIsTarget <= 660_000);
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
  assert.equal(riverdaleGated.explainableConfidence.scorePct, 15);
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
  // Riverdale $232k/$76.6k/$5k rent business-only = 3.3x-4.0x, ~$253k-$306k, NEVER Dallas $524k or invented $463k!
  assert.ok(res.impliedMultiple >= 3.3 && res.impliedMultiple <= 4.0, `Expected 3.3-4.0x, got ${res.impliedMultiple}`);
  assert.ok(res.asIsLow >= 245_000 && res.asIsLow <= 265_000, `Expected low ~$253k, got ${res.asIsLow}`);
  assert.ok(res.asIsHigh >= 295_000 && res.asIsHigh <= 315_000, `Expected high ~$306k, got ${res.asIsHigh}`);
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

  // Adding optional water bills (+12%) & P&L/tax (+10%) raises explainable confidence by exact matching points (50 -> 72%)
  const riverdaleWithProof = evaluateBovValuation(
    {
      ...riverdaleBusinessOnlyInput,
      monthlyWaterCcf: 120,
      taxReturnGrossAnnual: 230_000,
    },
    riverdaleEnrichment
  );
  assert.equal(riverdaleWithProof.explainableConfidence.scorePct, 72);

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
  // Side-by-side comparison always populated for both structures
  assert.ok(res.sideBySideComparison !== null);
  assert.ok(
    res.sideBySideComparison.businessAndBuilding.appraisalCaveat.includes('MAI') &&
      res.sideBySideComparison.businessAndBuilding.appraisalCaveat.includes('Phase I')
  );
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
  assert.equal(riverdaleWithBuildingBeforeRent.sdeBreakdown.imputedMarketRentDeduction, 60_000);
  assert.equal(riverdaleWithBuildingBeforeRent.sdeBreakdown.normalizedSde, 76_600);
  assert.equal(riverdaleWithBuildingBeforeRent.realEstateValue, 635_000);
  assert.ok(
    riverdaleWithBuildingBeforeRent.businessValueTarget <
      136_600 * riverdaleWithBuildingBeforeRent.impliedMultiple
  );

  // Canonical parity across Briefing, LOI, SBA Brief, PDF, Excel, CSV, and Shared Snapshot
  const cm = res.canonicalMarket;
  const briefing = translateCleanbiResult({
    address: riverdaleBusinessOnlyInput.locationQuery,
    score: cm.cleanbiScore,
    grade: cm.cleanbiGrade,
    renterDensityPercent: res.renterDensityPercent,
    medianHouseholdIncome: res.medianHouseholdIncome,
    competitorsWithin1_5Miles: cm.competitorsWithin1_5Miles ?? 0,
    canonicalMultipleBandLabel: cm.multipleBandLabel,
    impliedMultiple: cm.impliedMultiple,
    liveProvidersCount: cm.liveProvidersCount,
    totalProvidersChecked: cm.totalProvidersChecked,
    dataTimestampIso: cm.dataTimestampIso,
    sourceCoverageNote: cm.sourceCoverageNote,
    isExample: res.isExample,
  });
  assert.ok(briefing.plainEnglishVerdict.includes(cm.multipleBandLabel));
  assert.ok(briefing.plainEnglishVerdict.includes(`Grade ${cm.cleanbiGrade}`));
  assert.ok(briefing.plainEnglishVerdict.includes(`${cm.competitorsWithin1_5Miles} rivals`));

  const dossier = evaluateConsultantDossier(riverdaleBusinessOnlyInput, res);
  const loiText = buildDealPopulatedLoiText(riverdaleBusinessOnlyInput, res, dossier);
  const sbaBrief = buildSbaBankPackageBriefText(riverdaleBusinessOnlyInput, res, dossier);
  assert.ok(loiText.includes(`CLEANBI™ ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`));
  assert.ok(loiText.includes(`${cm.competitorsWithin1_5Miles} rivals within 1.5 mi`));
  assert.ok(loiText.includes(cm.multipleBandLabel));
  assert.ok(loiText.includes('50%') && loiText.includes('Medium'));
  assert.ok(loiText.includes('Not provided — verification owed'));
  assert.ok(sbaBrief.includes(`Grade ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`));
  assert.ok(sbaBrief.includes('6 of 13 sources live'));

  const pdfBytes = generateBovDossierPdfBytes(riverdaleBusinessOnlyInput, res, riverdaleEnrichment, undefined, dossier);
  const pdfText = new TextDecoder('latin1')
    .decode(pdfBytes)
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')');
  assert.ok(pdfText.includes(`CANONICAL CLEANBI ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`));
  assert.ok(pdfText.includes(`${cm.competitorsWithin1_5Miles} RIVALS WITHIN 1.5 MI`));
  assert.ok(pdfText.includes(cm.multipleBandLabel.replace(/[–—]/g, '-')));
  assert.ok(pdfText.includes('MODE: BUSINESS-ONLY'));
  assert.ok(pdfText.includes('50%') && pdfText.includes('Medium'));
  assert.ok(pdfText.includes('1. WHAT WE USED'));
  assert.ok(pdfText.includes('2. WHAT WOULD MAKE THIS STRONGER'));
  assert.ok(!pdfText.includes('429,996'));
  assert.ok(!pdfText.includes('123,552'));
  assert.ok(!pdfText.includes('750,000'));

  const csv = buildBovCsvContent(riverdaleBusinessOnlyInput, res, riverdaleEnrichment);
  assert.ok(csv.includes(`CLEANBI ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)`));
  assert.ok(csv.includes(`${cm.competitorsWithin1_5Miles} rivals (1.5 mi)`));
  assert.ok(csv.includes(cm.multipleBandLabel));
  assert.ok(csv.includes('Underwriting Mode'));
  assert.ok(csv.includes('What We Used'));
  assert.ok(csv.includes('What Would Make This Stronger'));

  const wb = buildBovExcelWorkbook(riverdaleBusinessOnlyInput, res, riverdaleEnrichment, null, dossier);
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
  assert.ok(sheetText.includes('50%') && sheetText.includes('Medium'));
  assert.ok(sheetText.includes('WHAT WOULD MAKE THIS STRONGER') || sheetText.includes('What Would Make This Stronger'));

  const sharedPayload = buildSharedBovFirestorePayload(
    'bov_0123456789abcdef0123456789abcdef0123',
    riverdaleBusinessOnlyInput,
    res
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




