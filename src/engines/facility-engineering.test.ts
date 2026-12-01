import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDryerVentAndGasSizing,
  calculateFoundationAndComplianceSpecs,
  calculateWaterHeaterSizing,
  DEFAULT_DRYER_FLEET,
  DEFAULT_WASHER_FLEET,
  estimateNaturalGasMainNpt,
  mapActiveDealTiersToFleet,
} from './facility-engineering';
import { DEFAULT_EQUIPMENT_TIERS } from './equipmentValuation';

describe('facility-engineering: Water Heater & Commercial Tankless BTU Sizing', () => {
  it('matches exact thermodynamic physics for the 36-washer default fleet (13.69 GPM, 488,733 BTU/hr, 3x 199k BTU units)', () => {
    const res = calculateWaterHeaterSizing({
      fleet: DEFAULT_WASHER_FLEET, // 8x24g, 8x34g, 6x48g, 8x52g, 6x66g = 36 washers (1,564 gal/cycle)
      hotWaterRatio: 0.35,
      cyclesPerHour: 1.5,
      incomingWaterTempF: 65,
      targetWaterTempF: 125,
      thermalEfficiency: 0.84,
      unitInputBtuHr: 199_000,
    });

    assert.equal(res.totalWashers, 36);
    assert.equal(res.tempRiseF, 60);
    assert.equal(res.peakHotGpm, 13.69);
    assert.equal(res.requiredOutputBtuHr, 410_536);
    assert.equal(res.requiredInputBtuHr, 488_733);
    assert.equal(res.tanklessUnitsRequired, 3);
    assert.equal(res.tanklessUnitsWithRedundancy, 4);
    assert.ok(res.recommendedBufferTankGallons >= 120);
  });

  it('scales required tankless units upward in 40°F Northern Winter groundwater climates', () => {
    const sunbelt = calculateWaterHeaterSizing({
      fleet: DEFAULT_WASHER_FLEET,
      hotWaterRatio: 0.35,
      cyclesPerHour: 1.5,
      incomingWaterTempF: 65,
      targetWaterTempF: 125,
      thermalEfficiency: 0.84,
      unitInputBtuHr: 199_000,
    });

    const northernWinter = calculateWaterHeaterSizing({
      fleet: DEFAULT_WASHER_FLEET,
      hotWaterRatio: 0.35,
      cyclesPerHour: 1.5,
      incomingWaterTempF: 40,
      targetWaterTempF: 125,
      thermalEfficiency: 0.84,
      unitInputBtuHr: 199_000,
    });

    assert.equal(northernWinter.tempRiseF, 85);
    assert.ok(northernWinter.requiredInputBtuHr > sunbelt.requiredInputBtuHr);
    assert.equal(northernWinter.tanklessUnitsRequired, 4);
    assert.ok(
      northernWinter.warnings.some((w) => w.includes('85°F winter groundwater rise'))
    );
  });

  it('reduces input BTU load when switching to 95% condensing commercial tankless heaters', () => {
    const standard = calculateWaterHeaterSizing({
      fleet: DEFAULT_WASHER_FLEET,
      hotWaterRatio: 0.35,
      cyclesPerHour: 1.5,
      incomingWaterTempF: 65,
      targetWaterTempF: 125,
      thermalEfficiency: 0.84,
      unitInputBtuHr: 199_000,
    });

    const condensing = calculateWaterHeaterSizing({
      fleet: DEFAULT_WASHER_FLEET,
      hotWaterRatio: 0.35,
      cyclesPerHour: 1.5,
      incomingWaterTempF: 65,
      targetWaterTempF: 125,
      thermalEfficiency: 0.95,
      unitInputBtuHr: 199_000,
    });

    assert.ok(condensing.requiredInputBtuHr < standard.requiredInputBtuHr);
    assert.equal(condensing.requiredOutputBtuHr, standard.requiredOutputBtuHr);
  });

  it('handles an empty fleet gracefully with zero units and zero warnings', () => {
    const res = calculateWaterHeaterSizing({
      fleet: {},
      hotWaterRatio: 0.35,
      cyclesPerHour: 1.5,
      incomingWaterTempF: 65,
      targetWaterTempF: 125,
      thermalEfficiency: 0.84,
      unitInputBtuHr: 199_000,
    });

    assert.equal(res.totalWashers, 0);
    assert.equal(res.peakHotGpm, 0);
    assert.equal(res.tanklessUnitsRequired, 0);
    assert.equal(res.tanklessUnitsWithRedundancy, 0);
    assert.equal(res.recommendedBufferTankGallons, 0);
  });
});

describe('facility-engineering: Dryer Exhaust, Make-Up Air & Gas Loop Sizing', () => {
  it('computes exact BTU, make-up air free area, and dual-manifold split for >12 dryer stations', () => {
    const res = calculateDryerVentAndGasSizing({
      fleet: DEFAULT_DRYER_FLEET, // 14x 30lb stack (28 pockets) + 4x 45lb stack (8 pockets) = 18 cabinets, 36 pockets
      waterHeaterInputBtuHr: 552_279,
      isMakeupAirDucted: false,
      hasLouversOrScreens: false,
      exhaustRunLengthFt: 14,
      gasMainRunLengthFt: 75,
    });

    assert.equal(res.totalDryerUnits, 18);
    assert.equal(res.totalDryerPockets, 36);
    assert.equal(res.dryerTotalBtuHr, 14 * 146_000 + 4 * 190_000);
    assert.equal(res.baseMakeupAirSqIn, 14 * 220 + 4 * 288);
    assert.equal(res.adjustedMakeupAirSqIn, res.baseMakeupAirSqIn);
    assert.equal(res.recommendedManifoldCount, 2);
    assert.equal(res.stationsPerManifold, 9);
    assert.equal(res.baseExhaustStartIn, 10);
    assert.equal(res.recommendedManifoldDiameterIn, 32); // 9 stations on 10" start table
    assert.equal(res.minDuctAirVelocityFpm, 1_200);
    assert.equal(res.cleanoutIntervalFt, 6);
  });

  it('applies +25% ducted and +30% louver/screen make-up air penalties cumulatively', () => {
    const base = calculateDryerVentAndGasSizing({
      fleet: { stack_30: 10 },
      waterHeaterInputBtuHr: 400_000,
      isMakeupAirDucted: false,
      hasLouversOrScreens: false,
      exhaustRunLengthFt: 14,
      gasMainRunLengthFt: 50,
    });

    const penalized = calculateDryerVentAndGasSizing({
      fleet: { stack_30: 10 },
      waterHeaterInputBtuHr: 400_000,
      isMakeupAirDucted: true,
      hasLouversOrScreens: true,
      exhaustRunLengthFt: 34, // +20 ft over 14 ft baseline -> +10% manifold upsize
      gasMainRunLengthFt: 50,
    });

    assert.equal(base.baseMakeupAirSqIn, 2_200);
    assert.equal(penalized.adjustedMakeupAirSqIn, Math.ceil(2_200 * 1.25 * 1.3));
    assert.equal(base.recommendedManifoldDiameterIn, 27); // 10 stations on 8" start
    assert.equal(penalized.recommendedManifoldDiameterIn, Math.ceil(27 * 1.1));
  });

  it('scales natural gas NPT pipe recommendation with load and run length', () => {
    assert.equal(estimateNaturalGasMainNpt(350_000, 40), '1-1/4" NPT');
    assert.equal(estimateNaturalGasMainNpt(1_100_000, 50), '2" NPT');
    assert.equal(estimateNaturalGasMainNpt(1_100_000, 100), '2-1/2" NPT');
    assert.equal(estimateNaturalGasMainNpt(3_000_000, 100), '4" NPT');
  });
});

describe('facility-engineering: Foundation Slab, Anchor Bolts, ADA & Agitator Uplift', () => {
  it('enforces 6" concrete slab & 10"–12" excavation for 40–60 lb 200G and 80+ lb giant washers', () => {
    const smallOnly = calculateFoundationAndComplianceSpecs({
      fleet: { front_20: 10, front_30: 6 },
      highGExtract200G: true,
      agitatorCount: 0,
      turnsPerDay: 3.5,
      waterCostPerKGal: 14,
      agitatorVendPrice: 3.25,
      replacementFrontLoadVendPrice: 5.0,
      valuationMultiple: 4.0,
    });
    assert.equal(smallOnly.minExistingSlabInches, 4);
    assert.equal(smallOnly.steelBaseAllowed, true);

    const giantFleet = calculateFoundationAndComplianceSpecs({
      fleet: { front_40: 6, front_80: 4 },
      highGExtract200G: true,
      agitatorCount: 0,
      turnsPerDay: 3.5,
      waterCostPerKGal: 14,
      agitatorVendPrice: 3.25,
      replacementFrontLoadVendPrice: 5.0,
      valuationMultiple: 4.0,
    });
    assert.equal(giantFleet.minExistingSlabInches, 6);
    assert.equal(giantFleet.monolithicExcavationInches, 12);
    assert.equal(giantFleet.steelBaseAllowed, false);
    assert.ok(giantFleet.anchorBoltSpec.includes('3/4" Grade 5 SAE'));
  });

  it('quantifies agitator-to-200G water savings, dryer gas savings, and store valuation uplift', () => {
    const res = calculateFoundationAndComplianceSpecs({
      fleet: DEFAULT_WASHER_FLEET,
      highGExtract200G: true,
      agitatorCount: 10,
      turnsPerDay: 4.0,
      waterCostPerKGal: 15,
      agitatorVendPrice: 3.25,
      replacementFrontLoadVendPrice: 5.0,
      valuationMultiple: 4.0,
    });

    // 10 machines * 4 turns * 365 = 14,600 turns/yr
    // 14,600 * 15 gal = 219,000 gal saved -> 219 * $15 = $3,285 water saved
    assert.equal(res.agitatorAnalysis.annualWaterGallonsSaved, 219_000);
    assert.equal(res.agitatorAnalysis.annualWaterSavingsDollars, 3_285);
    assert.equal(res.agitatorAnalysis.annualDryerGasSavingsDollars, Math.round(14_600 * 0.12));
    assert.equal(res.agitatorAnalysis.annualVendRevenueUpliftDollars, Math.round(14_600 * 1.75));
    assert.equal(
      res.agitatorAnalysis.impliedStoreValueUpliftDollars,
      res.agitatorAnalysis.totalAnnualNoiUpliftDollars * 4
    );
  });

  it('maps ActiveDealContext equipment tiers into mechanical engineering fleet counts', () => {
    const mapped = mapActiveDealTiersToFleet(DEFAULT_EQUIPMENT_TIERS);
    const totalWashers = Object.values(mapped.washers).reduce((a, b) => a + b, 0);
    const expectedWashers = DEFAULT_EQUIPMENT_TIERS.reduce((a, r) => a + r.washerCount, 0);
    assert.equal(totalWashers, expectedWashers);
    assert.ok(mapped.dryers.stack_30 + mapped.dryers.stack_45 + mapped.dryers.single_55 > 0);
  });
});
