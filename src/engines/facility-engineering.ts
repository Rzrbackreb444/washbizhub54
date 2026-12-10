/**
 * WashBizHub Commercial Laundromat Buildout & Mechanical Engineering Sizing Engine.
 *
 * Pure, deterministic TypeScript physics & commercial laundry installation math:
 * 1. Water Heater & Commercial Tankless BTU Sizing (GPM, temp rise, efficiency, N+1 redundancy)
 * 2. Dryer Exhaust Manifold, Make-Up Air Free Area & Natural Gas Supply Pipe Sizing
 * 3. Hard-Mount Concrete Slab, Anchor Bolt Torque, ADA Clearances & Agitator-to-200G NOI Uplift
 */

import type { EquipmentCapacityTierRow } from './equipmentValuation';

export type WasherClassId =
  | 'top_load_he'
  | 'top_load_standard'
  | 'front_20'
  | 'front_30'
  | 'front_40'
  | 'front_50'
  | 'front_60'
  | 'front_80'
  | 'front_100';

export type DryerClassId =
  | 'single_30'
  | 'single_35'
  | 'single_55'
  | 'stack_30'
  | 'stack_45';

export interface WasherClassSpec {
  id: WasherClassId;
  label: string;
  capacityLbs: number;
  category: 'top_load' | 'front_load';
  totalGalPerCycle: number;
  isHeavyCapacity: boolean;
  /** Peak simultaneous drain dump flow rate (GPM) during rinse/extract discharge */
  peakDrainGpm: number;
  /** Typical 208V 3-phase full-load operating amperage (A) */
  threePhase208vAmps: number;
}

export interface DryerClassSpec {
  id: DryerClassId;
  label: string;
  pocketsPerUnit: number;
  /** Laundry poundage capacity per cabinet (all pockets combined) */
  totalCapacityLbs: number;
  btuHr: number;
  makeupAirSqIn: number;
  /** Rated exhaust airflow per dryer cabinet (CFM) */
  exhaustCfmPerUnit: number;
  /** Typical 208V 3-phase blower/drive amperage per cabinet (A) */
  threePhase208vAmps: number;
  exhaustDiameterIn: 8 | 10;
}

export const WASHER_CLASS_SPECS: readonly WasherClassSpec[] = [
  {
    id: 'top_load_he',
    label: 'Top-Load (Compact / Low-Water)',
    capacityLbs: 14,
    category: 'top_load',
    totalGalPerCycle: 24,
    isHeavyCapacity: false,
    peakDrainGpm: 10,
    threePhase208vAmps: 2.8,
  },
  {
    id: 'top_load_standard',
    label: 'Top-Load (Standard Agitator)',
    capacityLbs: 16,
    category: 'top_load',
    totalGalPerCycle: 36,
    isHeavyCapacity: false,
    peakDrainGpm: 12,
    threePhase208vAmps: 3.2,
  },
  {
    id: 'front_20',
    label: '20 lb Front-Load (Double)',
    capacityLbs: 20,
    category: 'front_load',
    totalGalPerCycle: 34,
    isHeavyCapacity: false,
    peakDrainGpm: 14,
    threePhase208vAmps: 3.6,
  },
  {
    id: 'front_30',
    label: '30 lb Front-Load (Triple)',
    capacityLbs: 30,
    category: 'front_load',
    totalGalPerCycle: 48,
    isHeavyCapacity: false,
    peakDrainGpm: 18,
    threePhase208vAmps: 4.8,
  },
  {
    id: 'front_40',
    label: '40 lb Front-Load (Quad)',
    capacityLbs: 40,
    category: 'front_load',
    totalGalPerCycle: 52,
    isHeavyCapacity: true,
    peakDrainGpm: 22,
    threePhase208vAmps: 6.2,
  },
  {
    id: 'front_50',
    label: '50 lb Front-Load',
    capacityLbs: 50,
    category: 'front_load',
    totalGalPerCycle: 58,
    isHeavyCapacity: true,
    peakDrainGpm: 25,
    threePhase208vAmps: 7.4,
  },
  {
    id: 'front_60',
    label: '60 lb Front-Load',
    capacityLbs: 60,
    category: 'front_load',
    totalGalPerCycle: 66,
    isHeavyCapacity: true,
    peakDrainGpm: 28,
    threePhase208vAmps: 8.8,
  },
  {
    id: 'front_80',
    label: '80 lb Front-Load (Giant)',
    capacityLbs: 80,
    category: 'front_load',
    totalGalPerCycle: 78,
    isHeavyCapacity: true,
    peakDrainGpm: 34,
    threePhase208vAmps: 11.5,
  },
  {
    id: 'front_100',
    label: '100 lb Front-Load (Mega)',
    capacityLbs: 100,
    category: 'front_load',
    totalGalPerCycle: 92,
    isHeavyCapacity: true,
    peakDrainGpm: 40,
    threePhase208vAmps: 14.2,
  },
] as const;

export const DRYER_CLASS_SPECS: readonly DryerClassSpec[] = [
  {
    id: 'single_30',
    label: '30 lb Single Pocket Dryer',
    pocketsPerUnit: 1,
    totalCapacityLbs: 30,
    btuHr: 73_000,
    makeupAirSqIn: 110,
    exhaustCfmPerUnit: 400,
    threePhase208vAmps: 2.5,
    exhaustDiameterIn: 8,
  },
  {
    id: 'single_35',
    label: '35 lb Single Pocket Dryer',
    pocketsPerUnit: 1,
    totalCapacityLbs: 35,
    btuHr: 90_000,
    makeupAirSqIn: 144,
    exhaustCfmPerUnit: 500,
    threePhase208vAmps: 3.0,
    exhaustDiameterIn: 8,
  },
  {
    id: 'single_55',
    label: '55 lb Single Pocket Dryer',
    pocketsPerUnit: 1,
    totalCapacityLbs: 55,
    btuHr: 112_000,
    makeupAirSqIn: 144,
    exhaustCfmPerUnit: 650,
    threePhase208vAmps: 3.8,
    exhaustDiameterIn: 8,
  },
  {
    id: 'stack_30',
    label: '30 lb Stack Dryer (2×30)',
    pocketsPerUnit: 2,
    totalCapacityLbs: 60,
    btuHr: 146_000,
    makeupAirSqIn: 220,
    exhaustCfmPerUnit: 800,
    threePhase208vAmps: 4.6,
    exhaustDiameterIn: 8,
  },
  {
    id: 'stack_45',
    label: '45/50 lb Stack Dryer (2×45/50)',
    pocketsPerUnit: 2,
    totalCapacityLbs: 90,
    btuHr: 190_000,
    makeupAirSqIn: 288,
    exhaustCfmPerUnit: 1_100,
    threePhase208vAmps: 5.8,
    exhaustDiameterIn: 10,
  },
] as const;

export type WasherFleetCounts = Record<WasherClassId, number>;
export type DryerFleetCounts = Record<DryerClassId, number>;

export const DEFAULT_WASHER_FLEET: WasherFleetCounts = {
  top_load_he: 8,
  top_load_standard: 0,
  front_20: 8,
  front_30: 6,
  front_40: 8,
  front_50: 0,
  front_60: 6,
  front_80: 0,
  front_100: 0,
};

export const DEFAULT_DRYER_FLEET: DryerFleetCounts = {
  single_30: 0,
  single_35: 0,
  single_55: 0,
  stack_30: 14,
  stack_45: 4,
};

export interface ClimatePreset {
  id: string;
  label: string;
  region: string;
  incomingTempF: number;
}

export const GROUNDWATER_CLIMATE_PRESETS: readonly ClimatePreset[] = [
  { id: 'northern_winter', label: '40°F — Northern Winter', region: 'MN, WI, MI, NY, New England', incomingTempF: 40 },
  { id: 'midwest_mid_atlantic', label: '55°F — Midwest / Mid-Atlantic', region: 'OH, IL, PA, MO, VA, PNW', incomingTempF: 55 },
  { id: 'sunbelt_socal', label: '65°F — Sunbelt / SoCal', region: 'CA, TX, AZ, GA, NC', incomingTempF: 65 },
  { id: 'deep_south', label: '70°F — Deep South / Gulf', region: 'FL, LA, South TX, HI', incomingTempF: 70 },
] as const;

export interface WaterHeaterSizingInput {
  fleet: Partial<WasherFleetCounts>;
  /** Share of total cycle water drawn from hot line (0.25 HE microprocessor to 0.35 conservative peak) */
  hotWaterRatio: number;
  /** Peak continuous cycles per hour per washer (1.5 = weekend rush ~30m wash + 10m turnover) */
  cyclesPerHour: number;
  /** Incoming cold municipal water temperature (°F) */
  incomingWaterTempF: number;
  /** Desired hot water supply temperature (°F, commercial vended code max typically 125°F) */
  targetWaterTempF: number;
  /** Water heater thermal efficiency (0.84 non-condensing commercial; 0.95 condensing tankless) */
  thermalEfficiency: number;
  /** Input BTU/hr rating per commercial tankless heater (standard 199,000 BTU/hr) */
  unitInputBtuHr: number;
}

export interface WasherWaterLineItem {
  id: WasherClassId;
  label: string;
  count: number;
  totalGalPerCycle: number;
  hotGalPerCycle: number;
  hotGph: number;
  totalGph: number;
}

export interface WaterHeaterSizingResult {
  lineItems: WasherWaterLineItem[];
  totalWashers: number;
  totalPeakWaterGph: number;
  totalHotGph: number;
  peakHotGpm: number;
  tempRiseF: number;
  requiredOutputBtuHr: number;
  requiredInputBtuHr: number;
  tanklessUnitsRequired: number;
  tanklessUnitsWithRedundancy: number;
  recommendedBufferTankGallons: number;
  estimatedPeakHotWaterPercent: number;
  warnings: string[];
}

const BTU_PER_GALLON_PER_DEGREE_F = 8.33;

function clampNonNegativeInt(val: number | undefined, max = 200): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.min(max, Math.max(0, Math.round(val)));
}

function clampRange(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export function calculateWaterHeaterSizing(
  input: WaterHeaterSizingInput
): WaterHeaterSizingResult {
  const hotWaterRatio = clampRange(input.hotWaterRatio, 0.15, 0.65);
  const cyclesPerHour = clampRange(input.cyclesPerHour, 0.5, 2.5);
  const incomingWaterTempF = clampRange(input.incomingWaterTempF, 32, 85);
  const targetWaterTempF = clampRange(input.targetWaterTempF, 100, 160);
  const thermalEfficiency = clampRange(input.thermalEfficiency, 0.65, 0.99);
  const unitInputBtuHr = clampRange(input.unitInputBtuHr, 80_000, 1_000_000);

  const lineItems: WasherWaterLineItem[] = [];
  let totalWashers = 0;
  let totalHotGph = 0;
  let totalPeakWaterGph = 0;

  for (const spec of WASHER_CLASS_SPECS) {
    const count = clampNonNegativeInt(input.fleet[spec.id]);
    const hotGalPerCycle = Number((spec.totalGalPerCycle * hotWaterRatio).toFixed(2));
    const hotGph = Number((count * hotGalPerCycle * cyclesPerHour).toFixed(2));
    const totalGph = Number((count * spec.totalGalPerCycle * cyclesPerHour).toFixed(2));
    totalWashers += count;
    totalHotGph += hotGph;
    totalPeakWaterGph += totalGph;
    if (count > 0) {
      lineItems.push({
        id: spec.id,
        label: spec.label,
        count,
        totalGalPerCycle: spec.totalGalPerCycle,
        hotGalPerCycle,
        hotGph,
        totalGph,
      });
    }
  }

  totalHotGph = Number(totalHotGph.toFixed(2));
  totalPeakWaterGph = Number(totalPeakWaterGph.toFixed(2));
  const peakHotGpm = Number((totalHotGph / 60).toFixed(2));
  const tempRiseF = Math.max(0, Math.round(targetWaterTempF - incomingWaterTempF));

  // Physics: Output BTU/hr = GPM * 60 min/hr * 8.33 lb/gal * ΔT(°F)
  const requiredOutputBtuHr = Math.round(peakHotGpm * 60 * BTU_PER_GALLON_PER_DEGREE_F * tempRiseF);
  const requiredInputBtuHr = Math.round(requiredOutputBtuHr / thermalEfficiency);

  const tanklessUnitsRequired =
    totalWashers > 0 && requiredInputBtuHr > 0
      ? Math.ceil(requiredInputBtuHr / unitInputBtuHr)
      : 0;
  const tanklessUnitsWithRedundancy = tanklessUnitsRequired > 0 ? tanklessUnitsRequired + 1 : 0;

  // Commercial surge buffer tank (covers simultaneous fill-valve spikes & recirculation loop stability)
  const recommendedBufferTankGallons =
    peakHotGpm <= 0 ? 0 : Math.max(80, Math.ceil((peakHotGpm * 8) / 20) * 20);

  const warnings: string[] = [];
  if (targetWaterTempF > 125) {
    warnings.push(
      'Supply temperatures above 125°F exceed typical vended laundry scald-prevention code limits — install an ASSE 1017 commercial thermostatic mixing valve.'
    );
  }
  if (tempRiseF >= 75) {
    warnings.push(
      `High ${tempRiseF}°F winter groundwater rise severely reduces per-unit tankless GPM — verify incoming cold-water winter minimums before finalizing unit count.`
    );
  }
  if (tanklessUnitsRequired >= 3) {
    warnings.push(
      'Cascade 3+ commercial tankless heaters with an automatic lead-lag controller and an insulated buffer tank to prevent weekend cold-wash complaints.'
    );
  }

  return {
    lineItems,
    totalWashers,
    totalPeakWaterGph,
    totalHotGph,
    peakHotGpm,
    tempRiseF,
    requiredOutputBtuHr,
    requiredInputBtuHr,
    tanklessUnitsRequired,
    tanklessUnitsWithRedundancy,
    recommendedBufferTankGallons,
    estimatedPeakHotWaterPercent: Math.round(hotWaterRatio * 100),
    warnings,
  };
}

// ============================================================================
// 2. DRYER EXHAUST MANIFOLD, MAKE-UP AIR & GAS SUPPLY SIZING
// ============================================================================

const MANIFOLD_DIAMETER_8_IN_START = [8, 12, 15, 17, 19, 21, 23, 24, 26, 27, 28, 30] as const;
const MANIFOLD_DIAMETER_10_IN_START = [10, 15, 18, 21, 24, 26, 28, 30, 32, 33, 35, 36] as const;

export interface DryerVentAndGasInput {
  fleet: Partial<DryerFleetCounts>;
  /** Additional facility water heater gas load (BTU/hr input) */
  waterHeaterInputBtuHr: number;
  /** Whether make-up air travels through ductwork (+25% area penalty) */
  isMakeupAirDucted: boolean;
  /** Whether make-up air opening is covered by louvers/screens (+30% free-area compensation) */
  hasLouversOrScreens: boolean;
  /** Equivalent rigid exhaust run length in feet (standard baseline 14 ft + two 90° elbows) */
  exhaustRunLengthFt: number;
  /** Gas meter to mechanical room main run length in feet */
  gasMainRunLengthFt: number;
}

export interface DryerVentAndGasResult {
  totalDryerUnits: number;
  totalDryerPockets: number;
  dryerTotalBtuHr: number;
  waterHeaterInputBtuHr: number;
  combinedFacilityBtuHr: number;
  designGasLoadBtuHr: number;
  baseMakeupAirSqIn: number;
  adjustedMakeupAirSqIn: number;
  adjustedMakeupAirSqFt: number;
  /** Exact required make-up air airflow (CFM) combining dryer exhaust + combustion air */
  totalMakeupAirCfm: number;
  recommendedManifoldCount: number;
  stationsPerManifold: number;
  baseExhaustStartIn: 8 | 10;
  recommendedManifoldDiameterIn: number;
  recommendedGasMainNpt: string;
  recommendedGasLoopNpt: string;
  minDuctAirVelocityFpm: number;
  cleanoutIntervalFt: number;
  safetyRules: string[];
  warnings: string[];
}

/**
 * Estimates Schedule 40 black-iron natural gas main NPT diameter using NFPA 54
 * capacity bands (0.5" w.c. drop, 0.60 specific gravity natural gas, 1,000 BTU/cf).
 */
export function estimateNaturalGasMainNpt(designBtuHr: number, runLengthFt: number): string {
  if (designBtuHr <= 0) return 'N/A';
  const length = clampRange(runLengthFt, 10, 300);

  // Conservative NFPA 54 Schedule 40 natural gas BTU/hr capacities (0.5" w.c. drop)
  const table: { npt: string; cap50: number; cap100: number; cap150: number; cap200: number }[] = [
    { npt: '1-1/4" NPT', cap50: 440_000, cap100: 305_000, cap150: 245_000, cap200: 210_000 },
    { npt: '1-1/2" NPT', cap50: 660_000, cap100: 455_000, cap150: 365_000, cap200: 315_000 },
    { npt: '2" NPT', cap50: 1_270_000, cap100: 875_000, cap150: 705_000, cap200: 605_000 },
    { npt: '2-1/2" NPT', cap50: 2_030_000, cap100: 1_400_000, cap150: 1_125_000, cap200: 965_000 },
    { npt: '3" NPT', cap50: 3_580_000, cap100: 2_470_000, cap150: 1_990_000, cap200: 1_700_000 },
    { npt: '4" NPT', cap50: 7_300_000, cap100: 5_040_000, cap150: 4_060_000, cap200: 3_480_000 },
  ];

  for (const row of table) {
    const cap =
      length <= 50
        ? row.cap50
        : length <= 100
          ? row.cap100
          : length <= 150
            ? row.cap150
            : row.cap200;
    if (designBtuHr <= cap) {
      return row.npt;
    }
  }
  return '4"+ Commercial Medium-Pressure (2 PSI Regulated)';
}

export function calculateDryerVentAndGasSizing(
  input: DryerVentAndGasInput
): DryerVentAndGasResult {
  let totalDryerUnits = 0;
  let totalDryerPockets = 0;
  let dryerTotalBtuHr = 0;
  let baseMakeupAirSqIn = 0;
  let dryerExhaustCfm = 0;
  let hasTenInchDryers = false;

  for (const spec of DRYER_CLASS_SPECS) {
    const count = clampNonNegativeInt(input.fleet[spec.id]);
    totalDryerUnits += count;
    totalDryerPockets += count * spec.pocketsPerUnit;
    dryerTotalBtuHr += count * spec.btuHr;
    baseMakeupAirSqIn += count * spec.makeupAirSqIn;
    dryerExhaustCfm += count * spec.exhaustCfmPerUnit;
    if (count > 0 && spec.exhaustDiameterIn === 10) {
      hasTenInchDryers = true;
    }
  }

  const waterHeaterInputBtuHr = Math.max(0, Math.round(input.waterHeaterInputBtuHr || 0));
  const combinedFacilityBtuHr = dryerTotalBtuHr + waterHeaterInputBtuHr;
  // +15% peak sizing headroom for simultaneous cold-start ignition across burners
  const designGasLoadBtuHr = Math.round(combinedFacilityBtuHr * 1.15);

  let makeupFactor = 1;
  if (input.isMakeupAirDucted) makeupFactor *= 1.25;
  if (input.hasLouversOrScreens) makeupFactor *= 1.3;
  const adjustedMakeupAirSqIn = Math.ceil(baseMakeupAirSqIn * makeupFactor);
  const adjustedMakeupAirSqFt = Number((adjustedMakeupAirSqIn / 144).toFixed(2));
  // Combustion air (~10 CFM per 40,000 BTU/hr) + 100% dryer exhaust replacement CFM
  const combustionAirCfm = Math.round((combinedFacilityBtuHr / 40_000) * 10);
  const totalMakeupAirCfm = Math.round(dryerExhaustCfm + combustionAirCfm);

  const recommendedManifoldCount = totalDryerUnits === 0 ? 0 : Math.ceil(totalDryerUnits / 12);
  const stationsPerManifold =
    recommendedManifoldCount === 0
      ? 0
      : Math.ceil(totalDryerUnits / recommendedManifoldCount);

  const baseExhaustStartIn: 8 | 10 = hasTenInchDryers ? 10 : 8;
  const lookupTable = hasTenInchDryers
    ? MANIFOLD_DIAMETER_10_IN_START
    : MANIFOLD_DIAMETER_8_IN_START;

  let recommendedManifoldDiameterIn = 0;
  if (stationsPerManifold > 0) {
    const baseDiam = lookupTable[Math.min(12, stationsPerManifold) - 1];
    const runFt = clampRange(input.exhaustRunLengthFt, 4, 120);
    // Beyond 14 ft baseline run + two 90° elbows, increase diameter +10% per additional 20 ft
    const extra20FtBlocks = runFt > 14 ? Math.ceil((runFt - 14) / 20) : 0;
    recommendedManifoldDiameterIn = Math.ceil(baseDiam * Math.pow(1.1, extra20FtBlocks));
  }

  const recommendedGasMainNpt = estimateNaturalGasMainNpt(
    designGasLoadBtuHr,
    input.gasMainRunLengthFt
  );

  const warnings: string[] = [];
  if (totalDryerUnits > 12) {
    warnings.push(
      `${totalDryerUnits} dryer cabinets exceed a single 12-station exhaust collector — split into ${recommendedManifoldCount} balanced manifolds (${stationsPerManifold} cabinets per bank).`
    );
  }
  if (input.exhaustRunLengthFt > 14) {
    warnings.push(
      `Exhaust run (${input.exhaustRunLengthFt} ft) exceeds the 14 ft standard baseline — manifold diameter is automatically upsized to preserve back-pressure margins.`
    );
  }
  if (combinedFacilityBtuHr >= 2_000_000) {
    warnings.push(
      'Combined gas load exceeds 2,000,000 BTU/hr — confirm utility gas meter capacity and evaluate a 2 PSI regulated commercial service line with step-down regulators.'
    );
  }

  const safetyRules = [
    'Use rigid galvanized sheet metal (min 0.02" / 24–26 ga) with smooth internal joints — NEVER use plastic, flexible foil, or protruding sheet-metal screws that snag lint.',
    'Connect individual dryer vents into collector manifolds via 45° wye entries pointing downstream — NEVER use 90° tees or opposite-facing entries.',
    'Maintain at least 1,200 FPM exhaust duct air velocity with cleanout access doors every 6 ft to prevent lint accumulation and dryer fires.',
    'Install a 1" closed gas pipe loop behind each dryer bank with 1/2" NPT drops, sediment traps, and shut-off valves so dynamic pressure stays 6.5" ± 1.5" w.c. at 100% load.',
    'Connect water heaters and HVAC upstream of the dryer loop and isolate gravity-vented gas water heaters in a separate room with dedicated combustion air to prevent CO downdrafting.',
  ];

  return {
    totalDryerUnits,
    totalDryerPockets,
    dryerTotalBtuHr,
    waterHeaterInputBtuHr,
    combinedFacilityBtuHr,
    designGasLoadBtuHr,
    baseMakeupAirSqIn,
    adjustedMakeupAirSqIn,
    adjustedMakeupAirSqFt,
    totalMakeupAirCfm,
    recommendedManifoldCount,
    stationsPerManifold,
    baseExhaustStartIn,
    recommendedManifoldDiameterIn,
    recommendedGasMainNpt,
    recommendedGasLoopNpt: '1" Closed Equalization Loop (1/2" NPT Drops)',
    minDuctAirVelocityFpm: 1_200,
    cleanoutIntervalFt: 6,
    safetyRules,
    warnings,
  };
}

// ============================================================================
// 3. FOUNDATION SLAB, ANCHOR BOLTS, ADA & AGITATOR NOI UPLIFT ENGINE
// ============================================================================

export interface FoundationAndAgitatorInput {
  fleet: Partial<WasherFleetCounts>;
  /** Whether the fleet uses high-extract 200G variable-speed hard-mount washers */
  highGExtract200G: boolean;
  /** Number of legacy agitator top-loaders being evaluated for 200G front-load replacement */
  agitatorCount: number;
  /** Average turns per day per machine */
  turnsPerDay: number;
  /** Combined water + sewer cost per 1,000 gallons ($) */
  waterCostPerKGal: number;
  /** Current vend price on top-loader agitators ($) */
  agitatorVendPrice: number;
  /** Target vend price on replacement 200G 20 lb front-loaders ($) */
  replacementFrontLoadVendPrice: number;
  /** Store valuation multiple used to calculate implied equity uplift */
  valuationMultiple: number;
}

export interface AdaSpecItem {
  area: string;
  requirement: string;
  spec: string;
}

export interface FoundationAndComplianceResult {
  maxWasherCapacityLbs: number;
  minConcretePsi: number;
  minExistingSlabInches: 4 | 6;
  monolithicExcavationInches: 8 | 10 | 12;
  anchorBoltSpec: string;
  anchorBoltEmbedmentIn: number;
  groutSpec: string;
  torqueSpecFtLbs: string;
  steelBaseAllowed: boolean;
  elevatedPadRule: string;
  foundationWarnings: string[];
  adaChecklist: readonly AdaSpecItem[];
  agitatorAnalysis: {
    agitatorCount: number;
    annualWaterGallonsSaved: number;
    annualWaterSavingsDollars: number;
    annualDryerGasSavingsDollars: number;
    annualVendRevenueUpliftDollars: number;
    totalAnnualNoiUpliftDollars: number;
    impliedStoreValueUpliftDollars: number;
  };
}

export const ADA_FACILITY_SPECS: readonly AdaSpecItem[] = [
  {
    area: 'Restroom Turning Radius',
    requirement: 'Unobstructed wheelchair turning circle',
    spec: '60" (5 ft) clear diameter',
  },
  {
    area: 'Toilet Clear Floor Space',
    requirement: 'Transfer clearance & centerline offset',
    spec: '36" × 60" clear; 18" centerline from side wall',
  },
  {
    area: 'Lavatory / Sink Approach',
    requirement: 'Forward approach clear floor space',
    spec: '30" × 48" clear; 8 ft 10 in min room width',
  },
  {
    area: 'Aisles & Stack Dryers',
    requirement: 'Accessible path & control reach height',
    spec: '36" min aisle (48"–60" ideal); 4" riser on 30 lb stacks where required',
  },
] as const;

export function calculateFoundationAndComplianceSpecs(
  input: FoundationAndAgitatorInput
): FoundationAndComplianceResult {
  let maxWasherCapacityLbs = 0;
  for (const spec of WASHER_CLASS_SPECS) {
    const count = clampNonNegativeInt(input.fleet[spec.id]);
    if (count > 0 && spec.capacityLbs > maxWasherCapacityLbs) {
      maxWasherCapacityLbs = spec.capacityLbs;
    }
  }

  const requiresSixInchSlab =
    maxWasherCapacityLbs >= 80 || (maxWasherCapacityLbs >= 40 && input.highGExtract200G);

  const minExistingSlabInches: 4 | 6 = requiresSixInchSlab ? 6 : 4;
  const monolithicExcavationInches: 8 | 10 | 12 =
    maxWasherCapacityLbs >= 80 ? 12 : requiresSixInchSlab ? 10 : 8;

  const isGiant = maxWasherCapacityLbs >= 80;
  const anchorBoltSpec = isGiant
    ? '3/4" Grade 5 SAE (3 radial head marks) cast-in-place J-bolts or vibratory-rated acrylic adhesive anchors'
    : '5/8" × 6" Grade 5 SAE (3 radial head marks) cast-in-place J-bolts or vibratory-rated acrylic adhesive anchors';

  const foundationWarnings: string[] = [
    'NEVER install hard-mount washers on wood floors, ceramic tile, elevated decks, or over basements/crawlspaces — slab must be 3,500+ PSI concrete at grade over 6"+ compacted fill.',
    'Do NOT rely on light-duty hardware-store wedge/expansion bolts under 200G cyclic dynamic extract loads (630–1,260+ lbs dynamic force, up to 2,770 ft-lbs moment) — bolts loosen and crack concrete.',
  ];

  if (isGiant) {
    foundationWarnings.push(
      '80 lb–100 lb giant washers MUST NOT be mounted on steel base frames — pour a monolithic reinforced 6"+ slab (12" excavation) or bonded pad.'
    );
  }

  // Agitator-to-200G Front-Load Upgrade Math
  const agitatorCount = clampNonNegativeInt(input.agitatorCount);
  const turnsPerDay = clampRange(input.turnsPerDay, 0.5, 10);
  const waterCostPerKGal = clampRange(input.waterCostPerKGal, 2, 45);
  const agitatorVendPrice = clampRange(input.agitatorVendPrice, 1, 15);
  const replacementFrontLoadVendPrice = clampRange(input.replacementFrontLoadVendPrice, 1, 20);
  const valuationMultiple = clampRange(input.valuationMultiple, 1, 8);

  const annualTurns = agitatorCount * turnsPerDay * 365;
  // Standard agitator (~36 gal) vs HE 200G 20 lb front-load (~21 gal actual fill) = 15 gal/turn saved
  const annualWaterGallonsSaved = Math.round(annualTurns * 15);
  const annualWaterSavingsDollars = Math.round((annualWaterGallonsSaved / 1000) * waterCostPerKGal);
  // 200G extract removes ~25% more moisture than ~100G agitator spin -> ~$0.12/turn dryer gas savings
  const annualDryerGasSavingsDollars = Math.round(annualTurns * 0.12);
  const vendDelta = Math.max(0, replacementFrontLoadVendPrice - agitatorVendPrice);
  const annualVendRevenueUpliftDollars = Math.round(annualTurns * vendDelta);
  const totalAnnualNoiUpliftDollars =
    annualWaterSavingsDollars + annualDryerGasSavingsDollars + annualVendRevenueUpliftDollars;
  const impliedStoreValueUpliftDollars = Math.round(
    totalAnnualNoiUpliftDollars * valuationMultiple
  );

  return {
    maxWasherCapacityLbs,
    minConcretePsi: 3_500,
    minExistingSlabInches,
    monolithicExcavationInches,
    anchorBoltSpec,
    anchorBoltEmbedmentIn: isGiant ? 4.5 : 3.5,
    groutSpec: '1/2" full-perimeter non-shrink commercial machinery precision grout',
    torqueSpecFtLbs: '90 ± 9 ft-lbs dry (re-torque at 5–10 days and monthly)',
    steelBaseAllowed: !isGiant,
    elevatedPadRule:
      'Max 8" above floor; poured monolithically with #4 (60 ksi) rebar on 12" centers epoxied >= 2.5" into existing slab (never pour an unbonded pad).',
    foundationWarnings,
    adaChecklist: ADA_FACILITY_SPECS,
    agitatorAnalysis: {
      agitatorCount,
      annualWaterGallonsSaved,
      annualWaterSavingsDollars,
      annualDryerGasSavingsDollars,
      annualVendRevenueUpliftDollars,
      totalAnnualNoiUpliftDollars,
      impliedStoreValueUpliftDollars,
    },
  };
}

/**
 * Maps ActiveDealContext equipment tiers into mechanical engineering fleet counts
 * so operators can sync their live underwriting store with one click.
 */
export function mapActiveDealTiersToFleet(
  tiers: readonly EquipmentCapacityTierRow[]
): { washers: WasherFleetCounts; dryers: DryerFleetCounts } {
  const washers: WasherFleetCounts = {
    top_load_he: 0,
    top_load_standard: 0,
    front_20: 0,
    front_30: 0,
    front_40: 0,
    front_50: 0,
    front_60: 0,
    front_80: 0,
    front_100: 0,
  };
  const dryers: DryerFleetCounts = {
    single_30: 0,
    single_35: 0,
    single_55: 0,
    stack_30: 0,
    stack_45: 0,
  };

  for (const tier of tiers) {
    const w = clampNonNegativeInt(tier.washerCount);
    const d = clampNonNegativeInt(tier.dryerCount);
    switch (tier.id) {
      case 'small':
        washers.front_20 += w;
        // Treat pair of small dryer pockets as 30 lb stacks (ceiling for cabinet count)
        dryers.stack_30 += Math.ceil(d / 2);
        break;
      case 'medium':
        washers.front_30 += w;
        dryers.stack_30 += Math.ceil(d / 2);
        break;
      case 'large':
        washers.front_40 += w;
        dryers.stack_45 += Math.ceil(d / 2);
        break;
      case 'extra_large':
        washers.front_60 += w;
        dryers.stack_45 += Math.ceil(d / 2);
        break;
      case 'mega':
        washers.front_80 += w;
        dryers.single_55 += d;
        break;
    }
  }

  return { washers, dryers };
}

// ============================================================================
// 4. FACILITY BALANCE (1.5x–2.0x DRYER:WASHER RATIO), SANITARY DRAIN GPM & 3-PHASE ELECTRICAL
// ============================================================================

export const MIN_OPTIMAL_DRYER_WASHER_RATIO = 1.5;
export const MAX_OPTIMAL_DRYER_WASHER_RATIO = 2.0;

export interface FacilityBalanceAndUtilitiesInput {
  washerFleet: Partial<WasherFleetCounts>;
  dryerFleet: Partial<DryerFleetCounts>;
  waterHeaterInputBtuHr?: number;
  /** Simultaneous washer dump diversity factor (default 0.35 = 35% of washers dumping simultaneously on peak Sunday) */
  drainSimultaneityFactor?: number;
  /** Store HVAC + lighting + auxiliary 208V 3-phase amperage allowance (default 65A) */
  auxiliaryStoreAmps208v?: number;
}

export interface FacilityBalanceAndUtilitiesResult {
  totalWasherCapacityLbs: number;
  totalDryerCapacityLbs: number;
  dryerToWasherRatio: number;
  ratioStatus: 'optimal_1_5_to_2_0' | 'undersized_dryers' | 'oversized_dryers';
  recommendedDryerLbsMin: number;
  recommendedDryerLbsMax: number;
  dryerCapacityAdjustmentLbs: number;
  ratioGuidance: string;
  // Makeup Air CFM
  dryerExhaustCfm: number;
  combustionAirCfm: number;
  totalMakeupAirCfm: number;
  // Sanitary Drain GPM
  connectedPeakDrainGpm: number;
  peakSanitaryDrainGpm: number;
  recommendedTroughSpec: string;
  recommendedSewerMainIn: 4 | 6 | 8;
  minLintInterceptorGal: number;
  // 3-Phase Electrical Amperage (208V & 240V)
  washerConnected208vAmps: number;
  dryerConnected208vAmps: number;
  auxiliary208vAmps: number;
  threePhase208vAmps: number;
  threePhase240vAmps: number;
  recommendedMainPanelAmps: 200 | 400 | 600 | 800;
  electricalSpecSummary: string;
}

export function calculateFacilityBalanceAndUtilities(
  input: FacilityBalanceAndUtilitiesInput
): FacilityBalanceAndUtilitiesResult {
  const simultaneity = clampRange(input.drainSimultaneityFactor ?? 0.35, 0.2, 0.75);
  const auxiliary208vAmps = clampRange(input.auxiliaryStoreAmps208v ?? 65, 20, 250);

  let totalWasherCapacityLbs = 0;
  let connectedPeakDrainGpm = 0;
  let washerConnected208vAmps = 0;

  for (const spec of WASHER_CLASS_SPECS) {
    const count = clampNonNegativeInt(input.washerFleet[spec.id]);
    totalWasherCapacityLbs += count * spec.capacityLbs;
    connectedPeakDrainGpm += count * spec.peakDrainGpm;
    washerConnected208vAmps += count * spec.threePhase208vAmps;
  }

  let totalDryerCapacityLbs = 0;
  let dryerExhaustCfm = 0;
  let dryerTotalBtuHr = 0;
  let dryerConnected208vAmps = 0;

  for (const spec of DRYER_CLASS_SPECS) {
    const count = clampNonNegativeInt(input.dryerFleet[spec.id]);
    totalDryerCapacityLbs += count * spec.totalCapacityLbs;
    dryerExhaustCfm += count * spec.exhaustCfmPerUnit;
    dryerTotalBtuHr += count * spec.btuHr;
    dryerConnected208vAmps += count * spec.threePhase208vAmps;
  }

  // 1.5x – 2.0x Dryer-to-Washer Poundage Capacity Ratio Enforcement
  const dryerToWasherRatio =
    totalWasherCapacityLbs > 0
      ? Number((totalDryerCapacityLbs / totalWasherCapacityLbs).toFixed(2))
      : 0;
  const recommendedDryerLbsMin = Math.round(totalWasherCapacityLbs * MIN_OPTIMAL_DRYER_WASHER_RATIO);
  const recommendedDryerLbsMax = Math.round(totalWasherCapacityLbs * MAX_OPTIMAL_DRYER_WASHER_RATIO);

  let ratioStatus: FacilityBalanceAndUtilitiesResult['ratioStatus'] = 'optimal_1_5_to_2_0';
  let dryerCapacityAdjustmentLbs = 0;
  let ratioGuidance = `Balanced at ${dryerToWasherRatio.toFixed(2)}× dryer-to-washer poundage (within institutional 1.5×–2.0× target band).`;

  if (totalWasherCapacityLbs > 0 && dryerToWasherRatio < MIN_OPTIMAL_DRYER_WASHER_RATIO) {
    ratioStatus = 'undersized_dryers';
    dryerCapacityAdjustmentLbs = Math.max(0, recommendedDryerLbsMin - totalDryerCapacityLbs);
    const stacksToAdd = Math.ceil(dryerCapacityAdjustmentLbs / 60);
    ratioGuidance = `Dryer bottleneck (${dryerToWasherRatio.toFixed(2)}× < 1.50× floor). Add ~${dryerCapacityAdjustmentLbs} lbs of dryer capacity (~${stacksToAdd} × 30 lb stacks) to prevent weekend queue stalls.`;
  } else if (totalWasherCapacityLbs > 0 && dryerToWasherRatio > MAX_OPTIMAL_DRYER_WASHER_RATIO) {
    ratioStatus = 'oversized_dryers';
    dryerCapacityAdjustmentLbs = -Math.max(0, totalDryerCapacityLbs - recommendedDryerLbsMax);
    ratioGuidance = `Dryer floor overbuilt (${dryerToWasherRatio.toFixed(2)}× > 2.00× ceiling). Reallocating ~${Math.abs(dryerCapacityAdjustmentLbs)} lbs of excess dryer capacity toward 40–60 lb washers increases revenue/sq ft.`;
  }

  // Exact Makeup Air CFM
  const combinedBtuHr = dryerTotalBtuHr + Math.max(0, Math.round(input.waterHeaterInputBtuHr ?? 0));
  const combustionAirCfm = Math.round((combinedBtuHr / 40_000) * 10);
  const totalMakeupAirCfm = Math.round(dryerExhaustCfm + combustionAirCfm);

  // Exact Sanitary Drain GPM & Sewer Main Sizing
  const peakSanitaryDrainGpm = Number((connectedPeakDrainGpm * simultaneity).toFixed(1));
  const recommendedSewerMainIn: 4 | 6 | 8 =
    peakSanitaryDrainGpm > 320 ? 8 : peakSanitaryDrainGpm > 135 ? 6 : 4;
  const recommendedTroughSpec =
    peakSanitaryDrainGpm > 250
      ? '12" W × 14" D sloped concrete drain trough (dual 4" traps into 6"–8" main)'
      : peakSanitaryDrainGpm > 110
        ? '10" W × 12" D sloped concrete drain trough (4" traps into 6" main)'
        : '8" W × 10" D sloped drain trough (3"–4" traps into 4" main)';
  const minLintInterceptorGal = Math.max(
    100,
    Math.ceil((peakSanitaryDrainGpm * 1.5) / 50) * 50
  );

  // Exact 3-Phase Electrical Amperage (208V & 240V) with 125% NEC Continuous Load Factor
  const raw208vAmps = washerConnected208vAmps + dryerConnected208vAmps + auxiliary208vAmps;
  const threePhase208vAmps = Math.ceil(raw208vAmps * 1.25);
  const threePhase240vAmps = Math.ceil(threePhase208vAmps * (208 / 240));
  const recommendedMainPanelAmps: 200 | 400 | 600 | 800 =
    threePhase208vAmps <= 185
      ? 200
      : threePhase208vAmps <= 370
        ? 400
        : threePhase208vAmps <= 560
          ? 600
          : 800;

  return {
    totalWasherCapacityLbs,
    totalDryerCapacityLbs,
    dryerToWasherRatio,
    ratioStatus,
    recommendedDryerLbsMin,
    recommendedDryerLbsMax,
    dryerCapacityAdjustmentLbs,
    ratioGuidance,
    dryerExhaustCfm,
    combustionAirCfm,
    totalMakeupAirCfm,
    connectedPeakDrainGpm: Math.round(connectedPeakDrainGpm),
    peakSanitaryDrainGpm,
    recommendedTroughSpec,
    recommendedSewerMainIn,
    minLintInterceptorGal,
    washerConnected208vAmps: Number(washerConnected208vAmps.toFixed(1)),
    dryerConnected208vAmps: Number(dryerConnected208vAmps.toFixed(1)),
    auxiliary208vAmps: Math.round(auxiliary208vAmps),
    threePhase208vAmps,
    threePhase240vAmps,
    recommendedMainPanelAmps,
    electricalSpecSummary: `${recommendedMainPanelAmps}A 208Y/120V 3-Phase Main (${threePhase208vAmps}A NEC 125% demand · ${threePhase240vAmps}A @ 240V 3Φ)`,
  };
}

