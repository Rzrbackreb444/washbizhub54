import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFleetManifestCsv,
  calculateDepreciatedUnitValue,
  calculatePiecewiseResidualRatio,
  DEFAULT_EQUIPMENT_VALUATION_INPUT,
  EQUIPMENT_BRAND_PROFILES,
  evaluateAssetWeightedFleetDepreciation,
  evaluateEquipmentFleetValuation,
  evaluateMixedFleetManifest,
  sanitizeFleetBankEntries,
  SALVAGE_FLOOR_RATIO,
  SAMPLE_MIXED_FLEET_MANIFEST,
} from './equipmentValuation';
import { DEFAULT_DEAL_LEVERS, evaluateActiveDealPricing } from './active-deal-pricing';
import { DEFAULT_DEAL_SIMULATOR_PRO_INPUT } from './deal-simulator-pro';

test('Piecewise brand depreciation matches exact curves for Speed Queen, Dexter, and Other at ages 3, 7, and 13', () => {
  const cost = 100_000;

  // Age 3 (<= 5): cost * (residualAt5)^(3/5)
  const sq3 = calculateDepreciatedUnitValue({ replacementCost: cost, brand: 'speed_queen', ageYears: 3 });
  const dex3 = calculateDepreciatedUnitValue({ replacementCost: cost, brand: 'dexter', ageYears: 3 });
  const oth3 = calculateDepreciatedUnitValue({ replacementCost: cost, brand: 'other', ageYears: 3 });

  assert.equal(sq3, Math.round(cost * Math.pow(0.7, 3 / 5)));
  assert.equal(dex3, Math.round(cost * Math.pow(0.65, 3 / 5)));
  assert.equal(oth3, Math.round(cost * Math.pow(0.5, 3 / 5)));
  assert.ok(sq3 > dex3 && dex3 > oth3);

  // Age 7 (5 < age <= 10): cost * residualAt5 * (residualAt10/residualAt5)^(2/5)
  const sq7 = calculateDepreciatedUnitValue({ replacementCost: cost, brand: 'speed_queen', ageYears: 7 });
  const dex7 = calculateDepreciatedUnitValue({ replacementCost: cost, brand: 'dexter', ageYears: 7 });
  const oth7 = calculateDepreciatedUnitValue({ replacementCost: cost, brand: 'other', ageYears: 7 });

  assert.equal(sq7, Math.round(cost * 0.7 * Math.pow(0.45 / 0.7, 2 / 5)));
  assert.equal(dex7, Math.round(cost * 0.65 * Math.pow(0.4 / 0.65, 2 / 5)));
  assert.equal(oth7, Math.round(cost * 0.5 * Math.pow(0.25 / 0.5, 2 / 5)));
  assert.ok(sq7 > dex7 && dex7 > oth7);

  // Age 13 (> 10): linear decline from residualAt10 to 12% salvage floor at usefulLife
  // Speed Queen (usefulLife 15): 0.45 - ((13-10)/(15-10))*(0.45 - 0.12) = 0.252 -> $25,200
  const sq13 = calculateDepreciatedUnitValue({ replacementCost: cost, brand: 'speed_queen', ageYears: 13 });
  assert.equal(sq13, 25_200);

  // Dexter (usefulLife 14): 0.40 - ((13-10)/(14-10))*(0.40 - 0.12) = 0.19 -> $19,000
  const dex13 = calculateDepreciatedUnitValue({ replacementCost: cost, brand: 'dexter', ageYears: 13 });
  assert.equal(dex13, 19_000);

  // Other (usefulLife 10): clamped cleanly at 12% salvage floor -> $12,000
  const oth13 = calculateDepreciatedUnitValue({ replacementCost: cost, brand: 'other', ageYears: 13 });
  assert.equal(oth13, Math.round(cost * SALVAGE_FLOOR_RATIO));
  assert.equal(calculatePiecewiseResidualRatio('other', 13), SALVAGE_FLOOR_RATIO);
});

test('All 11 commercial laundry brands and 4 condition multipliers behave deterministically', () => {
  assert.equal(Object.keys(EQUIPMENT_BRAND_PROFILES).length, 11);

  const excellent = evaluateEquipmentFleetValuation({
    ...DEFAULT_EQUIPMENT_VALUATION_INPUT,
    brand: 'speed_queen',
    averageAgeYears: 6,
    condition: 'excellent',
  });
  const good = evaluateEquipmentFleetValuation({
    ...DEFAULT_EQUIPMENT_VALUATION_INPUT,
    brand: 'speed_queen',
    averageAgeYears: 6,
    condition: 'good',
  });
  const fair = evaluateEquipmentFleetValuation({
    ...DEFAULT_EQUIPMENT_VALUATION_INPUT,
    brand: 'speed_queen',
    averageAgeYears: 6,
    condition: 'fair',
  });
  const poor = evaluateEquipmentFleetValuation({
    ...DEFAULT_EQUIPMENT_VALUATION_INPUT,
    brand: 'speed_queen',
    averageAgeYears: 6,
    condition: 'poor',
  });

  assert.ok(excellent.depreciatedEquipmentFmv > good.depreciatedEquipmentFmv);
  assert.ok(good.depreciatedEquipmentFmv > fair.depreciatedEquipmentFmv);
  assert.ok(fair.depreciatedEquipmentFmv > poor.depreciatedEquipmentFmv);
  assert.equal(
    good.assetFloorValue,
    good.depreciatedEquipmentFmv + good.infrastructureBuildoutValue
  );
});

test('Strict No Double-Counting on profitable stores vs Asset-Floor override on turnaround deals', () => {
  // 1. Profitable store: Cash-Flow Valuation ($674k) exceeds Asset Floor (~$357k)
  // NEVER add Depreciated Equipment FMV on top of (SDE x Multiple)
  const profitable = evaluateActiveDealPricing(
    DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    { ...DEFAULT_DEAL_LEVERS, valueAddChips: [] },
    DEFAULT_EQUIPMENT_VALUATION_INPUT
  );

  assert.equal(profitable.assetFloorTriggered, false);
  assert.equal(profitable.assetFloorBanner, null);
  assert.equal(
    profitable.recommendedAskingPrice,
    profitable.cashFlowBusinessValuation,
    'Profitable store MUST NOT double-count depreciated equipment FMV on top of SDE x Multiple'
  );
  assert.ok(profitable.equipmentValuation.depreciatedEquipmentFmv > 100_000);

  // 2. Turnaround / Low-Cash-Flow store: Cash-Flow Valuation drops below Asset / Infrastructure Floor
  const turnaroundInput = {
    ...DEFAULT_DEAL_SIMULATOR_PRO_INPUT,
    monthlyGrossRevenue: 11_000,
    monthlyRent: 3_500,
    monthlyWaterSewerBill: 1_200,
    monthlyGasElectricBill: 1_100,
    monthlyPayroll: 1_500,
    retoolEnabled: false,
  };
  const turnaroundEquip = {
    ...DEFAULT_EQUIPMENT_VALUATION_INPUT,
    brand: 'speed_queen' as const,
    averageAgeYears: 4,
    condition: 'good' as const,
    infrastructureBuildoutValue: 120_000,
  };
  const turnaround = evaluateActiveDealPricing(
    turnaroundInput,
    { ...DEFAULT_DEAL_LEVERS, equipmentAge: '0_5', valueAddChips: [] },
    turnaroundEquip
  );

  assert.ok(turnaround.cashFlowBusinessValuation < turnaround.equipmentValuation.assetFloorValue);
  assert.equal(turnaround.assetFloorTriggered, true);
  assert.equal(turnaround.recommendedAskingPrice, turnaround.equipmentValuation.assetFloorValue);
  assert.ok(
    turnaround.assetFloorBanner &&
      turnaround.assetFloorBanner.includes('Asset-Floor / Turnaround Deal')
  );
});

test('Fleet age 11+ flags explicit 5-Year Retool CapEx Liability while 0-5 yrs has $0 liability', () => {
  const modern = evaluateEquipmentFleetValuation({
    ...DEFAULT_EQUIPMENT_VALUATION_INPUT,
    brand: 'dexter',
    averageAgeYears: 3,
  });
  const aging = evaluateEquipmentFleetValuation({
    ...DEFAULT_EQUIPMENT_VALUATION_INPUT,
    brand: 'dexter',
    averageAgeYears: 13,
  });

  assert.equal(modern.fiveYearRetoolCapexLiability, 0);
  assert.ok(aging.fiveYearRetoolCapexLiability > 100_000);
});

test('Mixed-fleet manifest computes cost-weighted age, seller age-claim lie detector, 5-year cliff forecast, and Schedule A CSV', () => {
  const result = evaluateMixedFleetManifest({
    banks: SAMPLE_MIXED_FLEET_MANIFEST,
    infrastructureBuildoutValue: 120_000,
    sellerClaimedAvgAgeYears: 5,
  });

  assert.equal(result.bankCount, SAMPLE_MIXED_FLEET_MANIFEST.length);
  assert.equal(result.totalWashers, 28); // 8 + 4 + 10 + 6
  assert.equal(result.totalDryerPockets, 28); // 14 stack cabinets x 2 pockets
  assert.equal(result.totalMachines, 42); // 28 washers + 14 stack cabinets
  assert.equal(result.totalAncillaryUnits, 1);
  assert.ok(result.costWeightedAvgAgeYears > 7.5 && result.costWeightedAvgAgeYears < 10.5);
  assert.equal(
    result.assetFloorValue,
    result.depreciatedEquipmentFmv + result.infrastructureBuildoutValue
  );
  assert.ok(result.serialVerifiedPct >= 90);

  // 5-year forecast must strictly decline in FMV (or hold at salvage floor) across Today..Year+5
  assert.equal(result.fiveYearForecast.length, 6);
  assert.equal(result.fiveYearForecast[0].depreciatedFmvUsd, result.depreciatedEquipmentFmv);
  for (let i = 1; i < result.fiveYearForecast.length; i += 1) {
    assert.ok(
      result.fiveYearForecast[i].depreciatedFmvUsd <= result.fiveYearForecast[i - 1].depreciatedFmvUsd
    );
  }

  // Seller claimed 5 yrs vs ~8.6 yrs verified -> material/critical discrepancy with exact FMV overstatement
  assert.ok(result.ageDiscrepancy !== null);
  assert.ok(result.ageDiscrepancy!.ageGapYears > 2.5);
  assert.ok(result.ageDiscrepancy!.fmvOverstatementUsd > 30_000);
  assert.ok(result.ageDiscrepancy!.recommendedPriceAdjustmentUsd >= result.ageDiscrepancy!.fmvOverstatementUsd);
  assert.ok(result.ageDiscrepancy!.severity === 'material' || result.ageDiscrepancy!.severity === 'critical');
  assert.ok(result.ageDiscrepancy!.loiClauseSummary.includes('Schedule A Equipment Audit Adjustment'));

  // Schedule A CSV contains serials, disclaimer, and totals
  const csv = buildFleetManifestCsv(result, 'Main St Coin Laundry');
  assert.ok(csv.includes('Main St Coin Laundry'));
  assert.ok(csv.includes('2110003250'));
  assert.ok(csv.includes('estimated commercial benchmarks'));
  assert.ok(csv.includes('SELLER AGE-CLAIM AUDIT'));
});


test('Corrupt/negative/NaN inputs never poison depreciation or manifest totals', () => {
  // NaN age must not price as brand-new; NaN/Infinity cost must not propagate
  assert.ok(
    calculateDepreciatedUnitValue({ replacementCost: 10_000, brand: 'dexter', ageYears: NaN }) < 10_000
  );
  assert.equal(
    calculateDepreciatedUnitValue({ replacementCost: NaN, brand: 'dexter', ageYears: 5 }),
    0
  );
  assert.ok(
    Number.isFinite(
      calculateDepreciatedUnitValue({ replacementCost: Infinity, brand: 'dexter', ageYears: 5 })
    )
  );
  assert.ok(
    calculateDepreciatedUnitValue({ replacementCost: -5_000, brand: 'dexter', ageYears: -2 }) >= 0
  );

  const corrupt = [
    { id: 'a', label: 'Missing cost', brand: 'dexter', machineType: 'washer', quantity: 2, condition: 'good', ageYears: 5 },
    { id: 'a', label: 'Duplicate id', brand: 'nope', machineType: 'washer', quantity: Infinity, unitReplacementCost: 1_000, ageYears: NaN, condition: 'x', serialVerified: 'false' },
    { id: 'b', label: 42, brand: 'dexter', machineType: 'bogus', quantity: -3, unitReplacementCost: 1_000, ageYears: 5, condition: 'good' },
    null,
    'garbage',
  ] as unknown as Parameters<typeof evaluateMixedFleetManifest>[0]['banks'];
  const result = evaluateMixedFleetManifest({
    banks: corrupt,
    infrastructureBuildoutValue: Infinity,
    sellerClaimedAvgAgeYears: NaN,
  });
  assert.ok(Number.isFinite(result.totalReplacementCost));
  assert.ok(Number.isFinite(result.depreciatedEquipmentFmv));
  assert.ok(Number.isFinite(result.assetFloorValue));
  assert.equal(result.ageDiscrepancy, null);
  // Duplicate ids are made unique so quantity edits cannot hit two banks
  const ids = result.banks.map((b) => b.entry.id);
  assert.equal(new Set(ids).size, ids.length);
  // A truthy string "false" is not serial verification
  assert.equal(result.serialVerifiedMachineCount, 0);

  assert.deepEqual(sanitizeFleetBankEntries('not-an-array'), []);
  assert.deepEqual(sanitizeFleetBankEntries(null), []);
});

test('Zero-cost manifest still reports quantity-weighted age, not age 0', () => {
  const result = evaluateMixedFleetManifest({
    banks: [
      {
        id: 'old',
        label: 'Old washers, costs not entered',
        brand: 'maytag',
        machineType: 'washer',
        quantity: 10,
        unitReplacementCost: 0,
        ageYears: 14,
        condition: 'poor',
      },
    ],
    infrastructureBuildoutValue: 0,
  });
  assert.equal(result.costWeightedAvgAgeYears, 14);
  assert.equal(result.bovEquipmentAgeBand, '10_14');
});

test('Schedule A CSV neutralizes spreadsheet formula injection in seller-supplied text', () => {
  const result = evaluateMixedFleetManifest({
    banks: [
      {
        id: 'evil',
        label: '=HYPERLINK("https://example.invalid","x")',
        brand: 'dexter',
        machineType: 'washer',
        quantity: 1,
        unitReplacementCost: 1_000,
        ageYears: 5,
        condition: 'good',
        serialNumber: '@SUM(A1:A9)',
      },
    ],
    infrastructureBuildoutValue: 0,
  });
  const csv = buildFleetManifestCsv(result, ' +cmd');
  assert.ok(csv.includes(`"'=HYPERLINK`));
  assert.ok(csv.includes(`'@SUM(A1:A9)`));
  assert.ok(csv.includes(`' +cmd`));
  assert.ok(!/(^|,)=HYPERLINK/m.test(csv));
});

test('Asset-weighted depreciation survives NaN explicit counts/ages and honors explicit zero/small fleets', () => {
  const nanExplicit = evaluateAssetWeightedFleetDepreciation({
    totalMachines: 48,
    averageAgeYears: 8,
    highSpeed200GMixPct: 50,
    explicitCounts: { front_load_200g: NaN },
    explicitAges: { stack_dryer: NaN },
  });
  assert.ok(Number.isFinite(nanExplicit.totalReplacementCostUsd));
  assert.ok(Number.isFinite(nanExplicit.totalDepreciatedFmvUsd));
  assert.ok(nanExplicit.classes.every((c) => Number.isFinite(c.depreciatedFmvUsd)));

  const noSystems = evaluateAssetWeightedFleetDepreciation({
    totalMachines: 48,
    averageAgeYears: 8,
    highSpeed200GMixPct: 50,
    explicitCounts: { water_heaters_payment: 0 },
  });
  assert.equal(
    noSystems.classes.find((c) => c.classId === 'water_heaters_payment')?.unitCount,
    0
  );

  const small = evaluateAssetWeightedFleetDepreciation({
    totalMachines: 8,
    averageAgeYears: 8,
    highSpeed200GMixPct: 50,
  });
  assert.equal(small.totalMachines, 8);
});
