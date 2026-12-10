/**
 * Nationwide U.S. Commercial Laundry Market Calibration Table (All 50 States + DC).
 *
 * Pure, zero-dependency, browser- and Node-safe source of truth unifying:
 * - U.S. Census ACS 5-Year state renter density & median household income baselines
 * - FY2025/2026 HUD 2BR Fair Market Rent (FMR) baselines for relative local pricing power
 * - Commercial laundry attendant hourly wages (BLS + statutory 2025/2026 floors)
 * - Retail strip-center NNN rent benchmarks ($/sq ft/yr)
 * - Commercial laundromat real-estate cap rates (%)
 * - Official U.S. EIA commercial electric & gas tariffs (via eiaStateBaselines.ts)
 * - Dynamic tariff-adjusted utility audit thresholds (preventing false leak flags in CA/NY/HI
 *   and false low-utility flags in KY/TX/AR/WA)
 * - Full 3-digit U.S. ZIP-prefix + state name + state abbreviation resolver
 */

import type { UsStateCode } from '../schemas/underwritingIntel.ts';
import { EIA_STATE_COMMERCIAL_BASELINES } from './eiaStateBaselines.ts';
import {
  DEFAULT_WATER_SEWER_PER_CCF_BY_ARCHETYPE,
  resolveMetroCalibration,
} from './usMetroCalibration.ts';

export type UsMarketArchetype =
  | 'urban_coastal'
  | 'sunbelt_growth'
  | 'midwest_suburban'
  | 'mountain_west'
  | 'rural_regional';

export type UtilityTariffTier = 'Low Tariff' | 'Moderate Tariff' | 'High Tariff';

export interface UsStateMarketCalibration {
  stateCode: UsStateCode;
  stateName: string;
  marketArchetype: UsMarketArchetype;
  /** Typical commercial laundromat trade-area renter share (%) in this state */
  baselineRenterPct: number;
  /** State median household income ($) */
  baselineMedianIncome: number;
  /** FY2025/2026 state median HUD 2BR Fair Market Rent ($/mo) */
  hud2BrFmrBaseline: number;
  /** Realistic commercial laundry attendant hourly wage ($/hr, incl. statutory floors) */
  attendantWageUsd: number;
  /** Typical neighborhood strip-center NNN retail rent ($/sq ft/yr) */
  retailNnnRentPerSqFt: number;
  /** Typical laundromat / strip-center real estate cap rate (%) */
  typicalReCapRatePct: number;
  /** Active SBA-qualified buyers tracking this state on WashBizHub / Grand Stage Exits */
  activeSbaBuyers: number;
  /** 30-day underwriting scan baseline */
  baseScans30d: number;
  /** Market clearing business-only SDE multiple band */
  medianMultipleRange: string;
  /** Share of transactions financed via SBA 7(a)/504 */
  sbaDemandSharePct: number;
  /** Typical days from listing to executed LOI */
  avgDaysToLoi: number;
  /** Primary metro corridors */
  hotMetros: string[];
  /** Optional matched intra-state metro/CBSA overlay name (e.g., "Seattle–Tacoma–Bellevue") */
  metroName?: string;
  /** Municipal combined water + sewer tariff ($/CCF; 1 CCF = 748.052 gal) */
  waterSewerPerCcfUsd?: number;
}

export const US_STATE_MARKET_CALIBRATION: Record<UsStateCode, UsStateMarketCalibration> = {
  AL: {
    stateCode: 'AL',
    stateName: 'Alabama',
    marketArchetype: 'sunbelt_growth',
    baselineRenterPct: 38,
    baselineMedianIncome: 62_000,
    hud2BrFmrBaseline: 1_120,
    attendantWageUsd: 14,
    retailNnnRentPerSqFt: 16,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 52,
    baseScans30d: 138,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 86,
    avgDaysToLoi: 36,
    hotMetros: ['Birmingham', 'Huntsville', 'Mobile', 'Montgomery'],
  },
  AK: {
    stateCode: 'AK',
    stateName: 'Alaska',
    marketArchetype: 'rural_regional',
    baselineRenterPct: 40,
    baselineMedianIncome: 86_000,
    hud2BrFmrBaseline: 1_620,
    attendantWageUsd: 19,
    retailNnnRentPerSqFt: 24,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 22,
    baseScans30d: 58,
    medianMultipleRange: '3.4x – 4.3x SDE',
    sbaDemandSharePct: 82,
    avgDaysToLoi: 48,
    hotMetros: ['Anchorage', 'Fairbanks', 'Juneau'],
  },
  AZ: {
    stateCode: 'AZ',
    stateName: 'Arizona',
    marketArchetype: 'sunbelt_growth',
    baselineRenterPct: 42,
    baselineMedianIncome: 76_000,
    hud2BrFmrBaseline: 1_720,
    attendantWageUsd: 18,
    retailNnnRentPerSqFt: 24,
    typicalReCapRatePct: 7.0,
    activeSbaBuyers: 88,
    baseScans30d: 235,
    medianMultipleRange: '3.7x – 4.6x SDE',
    sbaDemandSharePct: 84,
    avgDaysToLoi: 34,
    hotMetros: ['Phoenix Metro', 'Tucson', 'Mesa–Gilbert'],
  },
  AR: {
    stateCode: 'AR',
    stateName: 'Arkansas',
    marketArchetype: 'rural_regional',
    baselineRenterPct: 40,
    baselineMedianIncome: 58_000,
    hud2BrFmrBaseline: 1_040,
    attendantWageUsd: 15,
    retailNnnRentPerSqFt: 15,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 54,
    baseScans30d: 142,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 86,
    avgDaysToLoi: 32,
    hotMetros: ['Northwest Arkansas', 'Little Rock', 'Fort Smith'],
  },
  CA: {
    stateCode: 'CA',
    stateName: 'California',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 54,
    baselineMedianIncome: 95_000,
    hud2BrFmrBaseline: 2_550,
    attendantWageUsd: 22,
    retailNnnRentPerSqFt: 36,
    typicalReCapRatePct: 6.25,
    activeSbaBuyers: 164,
    baseScans30d: 446,
    medianMultipleRange: '3.9x – 4.9x SDE',
    sbaDemandSharePct: 80,
    avgDaysToLoi: 39,
    hotMetros: ['Los Angeles Basin', 'Inland Empire', 'San Diego', 'Sacramento'],
  },
  CO: {
    stateCode: 'CO',
    stateName: 'Colorado',
    marketArchetype: 'mountain_west',
    baselineRenterPct: 43,
    baselineMedianIncome: 92_000,
    hud2BrFmrBaseline: 1_960,
    attendantWageUsd: 19,
    retailNnnRentPerSqFt: 26,
    typicalReCapRatePct: 6.75,
    activeSbaBuyers: 78,
    baseScans30d: 210,
    medianMultipleRange: '3.7x – 4.6x SDE',
    sbaDemandSharePct: 84,
    avgDaysToLoi: 36,
    hotMetros: ['Denver Metro', 'Colorado Springs', 'Aurora', 'Fort Collins'],
  },
  CT: {
    stateCode: 'CT',
    stateName: 'Connecticut',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 45,
    baselineMedianIncome: 91_000,
    hud2BrFmrBaseline: 1_880,
    attendantWageUsd: 20,
    retailNnnRentPerSqFt: 26,
    typicalReCapRatePct: 7.0,
    activeSbaBuyers: 62,
    baseScans30d: 168,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 81,
    avgDaysToLoi: 40,
    hotMetros: ['Hartford', 'New Haven', 'Bridgeport–Stamford'],
  },
  DE: {
    stateCode: 'DE',
    stateName: 'Delaware',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 38,
    baselineMedianIncome: 82_000,
    hud2BrFmrBaseline: 1_580,
    attendantWageUsd: 17,
    retailNnnRentPerSqFt: 22,
    typicalReCapRatePct: 7.25,
    activeSbaBuyers: 38,
    baseScans30d: 96,
    medianMultipleRange: '3.6x – 4.4x SDE',
    sbaDemandSharePct: 84,
    avgDaysToLoi: 38,
    hotMetros: ['Wilmington', 'Newark', 'Dover'],
  },
  DC: {
    stateCode: 'DC',
    stateName: 'District of Columbia',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 62,
    baselineMedianIncome: 106_000,
    hud2BrFmrBaseline: 2_380,
    attendantWageUsd: 22,
    retailNnnRentPerSqFt: 42,
    typicalReCapRatePct: 6.25,
    activeSbaBuyers: 68,
    baseScans30d: 185,
    medianMultipleRange: '3.8x – 4.8x SDE',
    sbaDemandSharePct: 80,
    avgDaysToLoi: 38,
    hotMetros: ['Washington DC Core', 'Capitol Hill', 'Columbia Heights'],
  },
  FL: {
    stateCode: 'FL',
    stateName: 'Florida',
    marketArchetype: 'sunbelt_growth',
    baselineRenterPct: 43,
    baselineMedianIncome: 72_000,
    hud2BrFmrBaseline: 1_920,
    attendantWageUsd: 17,
    retailNnnRentPerSqFt: 28,
    typicalReCapRatePct: 6.75,
    activeSbaBuyers: 132,
    baseScans30d: 368,
    medianMultipleRange: '3.6x – 4.6x SDE',
    sbaDemandSharePct: 82,
    avgDaysToLoi: 36,
    hotMetros: ['Tampa Bay', 'Orlando', 'Miami–Ft. Lauderdale', 'Jacksonville'],
  },
  GA: {
    stateCode: 'GA',
    stateName: 'Georgia',
    marketArchetype: 'sunbelt_growth',
    baselineRenterPct: 43,
    baselineMedianIncome: 74_000,
    hud2BrFmrBaseline: 1_560,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 22,
    typicalReCapRatePct: 7.0,
    activeSbaBuyers: 98,
    baseScans30d: 264,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 36,
    hotMetros: ['Metro Atlanta', 'Savannah', 'Augusta'],
  },
  HI: {
    stateCode: 'HI',
    stateName: 'Hawaii',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 50,
    baselineMedianIncome: 95_000,
    hud2BrFmrBaseline: 2_620,
    attendantWageUsd: 21,
    retailNnnRentPerSqFt: 40,
    typicalReCapRatePct: 6.25,
    activeSbaBuyers: 34,
    baseScans30d: 92,
    medianMultipleRange: '3.7x – 4.7x SDE',
    sbaDemandSharePct: 78,
    avgDaysToLoi: 44,
    hotMetros: ['Honolulu', 'Pearl City', 'Kahului'],
  },
  ID: {
    stateCode: 'ID',
    stateName: 'Idaho',
    marketArchetype: 'mountain_west',
    baselineRenterPct: 36,
    baselineMedianIncome: 75_000,
    hud2BrFmrBaseline: 1_420,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 20,
    typicalReCapRatePct: 7.25,
    activeSbaBuyers: 44,
    baseScans30d: 118,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 36,
    hotMetros: ['Boise–Nampa', 'Meridian', 'Idaho Falls'],
  },
  IL: {
    stateCode: 'IL',
    stateName: 'Illinois',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 44,
    baselineMedianIncome: 80_000,
    hud2BrFmrBaseline: 1_580,
    attendantWageUsd: 19,
    retailNnnRentPerSqFt: 24,
    typicalReCapRatePct: 7.25,
    activeSbaBuyers: 86,
    baseScans30d: 219,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 83,
    avgDaysToLoi: 42,
    hotMetros: ['Chicagoland', 'Aurora–Naperville', 'Rockford'],
  },
  IN: {
    stateCode: 'IN',
    stateName: 'Indiana',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 38,
    baselineMedianIncome: 69_000,
    hud2BrFmrBaseline: 1_180,
    attendantWageUsd: 15,
    retailNnnRentPerSqFt: 17,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 72,
    baseScans30d: 192,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 86,
    avgDaysToLoi: 35,
    hotMetros: ['Indianapolis', 'Fort Wayne', 'Evansville', 'South Bend'],
  },
  IA: {
    stateCode: 'IA',
    stateName: 'Iowa',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 36,
    baselineMedianIncome: 72_000,
    hud2BrFmrBaseline: 1_090,
    attendantWageUsd: 15,
    retailNnnRentPerSqFt: 16,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 46,
    baseScans30d: 122,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 87,
    avgDaysToLoi: 38,
    hotMetros: ['Des Moines', 'Cedar Rapids', 'Davenport', 'Iowa City'],
  },
  KS: {
    stateCode: 'KS',
    stateName: 'Kansas',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 39,
    baselineMedianIncome: 70_000,
    hud2BrFmrBaseline: 1_140,
    attendantWageUsd: 15,
    retailNnnRentPerSqFt: 16,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 48,
    baseScans30d: 128,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 86,
    avgDaysToLoi: 37,
    hotMetros: ['Wichita', 'Overland Park–KC', 'Topeka', 'Lawrence'],
  },
  KY: {
    stateCode: 'KY',
    stateName: 'Kentucky',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 40,
    baselineMedianIncome: 61_000,
    hud2BrFmrBaseline: 1_160,
    attendantWageUsd: 15,
    retailNnnRentPerSqFt: 16,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 68,
    baseScans30d: 184,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 86,
    avgDaysToLoi: 34,
    hotMetros: ['Louisville', 'Lexington', 'Northern Kentucky', 'Bowling Green'],
  },
  LA: {
    stateCode: 'LA',
    stateName: 'Louisiana',
    marketArchetype: 'sunbelt_growth',
    baselineRenterPct: 42,
    baselineMedianIncome: 58_000,
    hud2BrFmrBaseline: 1_180,
    attendantWageUsd: 14,
    retailNnnRentPerSqFt: 17,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 56,
    baseScans30d: 148,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 84,
    avgDaysToLoi: 38,
    hotMetros: ['New Orleans', 'Baton Rouge', 'Lafayette', 'Shreveport'],
  },
  ME: {
    stateCode: 'ME',
    stateName: 'Maine',
    marketArchetype: 'rural_regional',
    baselineRenterPct: 35,
    baselineMedianIncome: 71_000,
    hud2BrFmrBaseline: 1_540,
    attendantWageUsd: 18,
    retailNnnRentPerSqFt: 20,
    typicalReCapRatePct: 7.5,
    activeSbaBuyers: 32,
    baseScans30d: 84,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 83,
    avgDaysToLoi: 43,
    hotMetros: ['Portland', 'Bangor', 'Lewiston'],
  },
  MD: {
    stateCode: 'MD',
    stateName: 'Maryland',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 43,
    baselineMedianIncome: 98_000,
    hud2BrFmrBaseline: 1_940,
    attendantWageUsd: 19,
    retailNnnRentPerSqFt: 28,
    typicalReCapRatePct: 6.75,
    activeSbaBuyers: 76,
    baseScans30d: 204,
    medianMultipleRange: '3.7x – 4.6x SDE',
    sbaDemandSharePct: 83,
    avgDaysToLoi: 37,
    hotMetros: ['Baltimore Metro', 'Silver Spring–Bethesda', 'Frederick'],
  },
  MA: {
    stateCode: 'MA',
    stateName: 'Massachusetts',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 47,
    baselineMedianIncome: 99_000,
    hud2BrFmrBaseline: 2_320,
    attendantWageUsd: 21,
    retailNnnRentPerSqFt: 32,
    typicalReCapRatePct: 6.5,
    activeSbaBuyers: 84,
    baseScans30d: 226,
    medianMultipleRange: '3.7x – 4.7x SDE',
    sbaDemandSharePct: 80,
    avgDaysToLoi: 40,
    hotMetros: ['Greater Boston', 'Worcester', 'Springfield', 'Lowell'],
  },
  MI: {
    stateCode: 'MI',
    stateName: 'Michigan',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 37,
    baselineMedianIncome: 69_000,
    hud2BrFmrBaseline: 1_240,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 18,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 74,
    baseScans30d: 198,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 38,
    hotMetros: ['Metro Detroit', 'Grand Rapids', 'Ann Arbor', 'Lansing'],
  },
  MN: {
    stateCode: 'MN',
    stateName: 'Minnesota',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 37,
    baselineMedianIncome: 85_000,
    hud2BrFmrBaseline: 1_480,
    attendantWageUsd: 18,
    retailNnnRentPerSqFt: 21,
    typicalReCapRatePct: 7.25,
    activeSbaBuyers: 64,
    baseScans30d: 172,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 37,
    hotMetros: ['Minneapolis–St. Paul', 'Rochester', 'Duluth'],
  },
  MS: {
    stateCode: 'MS',
    stateName: 'Mississippi',
    marketArchetype: 'rural_regional',
    baselineRenterPct: 37,
    baselineMedianIncome: 54_000,
    hud2BrFmrBaseline: 1_040,
    attendantWageUsd: 14,
    retailNnnRentPerSqFt: 14,
    typicalReCapRatePct: 8.0,
    activeSbaBuyers: 40,
    baseScans30d: 108,
    medianMultipleRange: '3.4x – 4.3x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 40,
    hotMetros: ['Jackson', 'Gulfport–Biloxi', 'Hattiesburg', 'DeSoto County'],
  },
  MO: {
    stateCode: 'MO',
    stateName: 'Missouri',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 39,
    baselineMedianIncome: 68_000,
    hud2BrFmrBaseline: 1_190,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 17,
    typicalReCapRatePct: 7.5,
    activeSbaBuyers: 66,
    baseScans30d: 176,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 36,
    hotMetros: ['Kansas City', 'St. Louis', 'Springfield', 'Columbia'],
  },
  MT: {
    stateCode: 'MT',
    stateName: 'Montana',
    marketArchetype: 'mountain_west',
    baselineRenterPct: 36,
    baselineMedianIncome: 70_000,
    hud2BrFmrBaseline: 1_360,
    attendantWageUsd: 17,
    retailNnnRentPerSqFt: 19,
    typicalReCapRatePct: 7.5,
    activeSbaBuyers: 30,
    baseScans30d: 78,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 84,
    avgDaysToLoi: 42,
    hotMetros: ['Billings', 'Bozeman', 'Missoula', 'Great Falls'],
  },
  NE: {
    stateCode: 'NE',
    stateName: 'Nebraska',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 38,
    baselineMedianIncome: 74_000,
    hud2BrFmrBaseline: 1_160,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 17,
    typicalReCapRatePct: 7.5,
    activeSbaBuyers: 44,
    baseScans30d: 116,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 86,
    avgDaysToLoi: 37,
    hotMetros: ['Omaha', 'Lincoln', 'Grand Island'],
  },
  NV: {
    stateCode: 'NV',
    stateName: 'Nevada',
    marketArchetype: 'sunbelt_growth',
    baselineRenterPct: 46,
    baselineMedianIncome: 76_000,
    hud2BrFmrBaseline: 1_720,
    attendantWageUsd: 17,
    retailNnnRentPerSqFt: 24,
    typicalReCapRatePct: 7.0,
    activeSbaBuyers: 74,
    baseScans30d: 196,
    medianMultipleRange: '3.7x – 4.6x SDE',
    sbaDemandSharePct: 83,
    avgDaysToLoi: 35,
    hotMetros: ['Las Vegas Valley', 'Henderson', 'Reno–Sparks'],
  },
  NH: {
    stateCode: 'NH',
    stateName: 'New Hampshire',
    marketArchetype: 'rural_regional',
    baselineRenterPct: 34,
    baselineMedianIncome: 95_000,
    hud2BrFmrBaseline: 1_780,
    attendantWageUsd: 18,
    retailNnnRentPerSqFt: 22,
    typicalReCapRatePct: 7.25,
    activeSbaBuyers: 38,
    baseScans30d: 98,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 84,
    avgDaysToLoi: 40,
    hotMetros: ['Manchester', 'Nashua', 'Concord', 'Portsmouth'],
  },
  NJ: {
    stateCode: 'NJ',
    stateName: 'New Jersey',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 46,
    baselineMedianIncome: 99_000,
    hud2BrFmrBaseline: 2_180,
    attendantWageUsd: 20,
    retailNnnRentPerSqFt: 30,
    typicalReCapRatePct: 6.75,
    activeSbaBuyers: 102,
    baseScans30d: 278,
    medianMultipleRange: '3.7x – 4.7x SDE',
    sbaDemandSharePct: 80,
    avgDaysToLoi: 39,
    hotMetros: ['Northern NJ / Hudson', 'Newark–Jersey City', 'Central NJ', 'Cherry Hill'],
  },
  NM: {
    stateCode: 'NM',
    stateName: 'New Mexico',
    marketArchetype: 'mountain_west',
    baselineRenterPct: 39,
    baselineMedianIncome: 62_000,
    hud2BrFmrBaseline: 1_240,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 18,
    typicalReCapRatePct: 7.5,
    activeSbaBuyers: 42,
    baseScans30d: 112,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 84,
    avgDaysToLoi: 40,
    hotMetros: ['Albuquerque', 'Las Cruces', 'Santa Fe'],
  },
  NY: {
    stateCode: 'NY',
    stateName: 'New York',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 54,
    baselineMedianIncome: 82_000,
    hud2BrFmrBaseline: 2_350,
    attendantWageUsd: 21,
    retailNnnRentPerSqFt: 36,
    typicalReCapRatePct: 6.5,
    activeSbaBuyers: 118,
    baseScans30d: 324,
    medianMultipleRange: '3.6x – 4.6x SDE',
    sbaDemandSharePct: 78,
    avgDaysToLoi: 43,
    hotMetros: ['NYC Outer Boroughs', 'Long Island', 'Westchester', 'Buffalo–Rochester'],
  },
  NC: {
    stateCode: 'NC',
    stateName: 'North Carolina',
    marketArchetype: 'sunbelt_growth',
    baselineRenterPct: 41,
    baselineMedianIncome: 70_000,
    hud2BrFmrBaseline: 1_460,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 22,
    typicalReCapRatePct: 7.0,
    activeSbaBuyers: 92,
    baseScans30d: 248,
    medianMultipleRange: '3.7x – 4.6x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 35,
    hotMetros: ['Charlotte', 'Raleigh–Durham', 'Greensboro', 'Fayetteville'],
  },
  ND: {
    stateCode: 'ND',
    stateName: 'North Dakota',
    marketArchetype: 'rural_regional',
    baselineRenterPct: 39,
    baselineMedianIncome: 75_000,
    hud2BrFmrBaseline: 1_080,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 16,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 26,
    baseScans30d: 68,
    medianMultipleRange: '3.4x – 4.3x SDE',
    sbaDemandSharePct: 86,
    avgDaysToLoi: 42,
    hotMetros: ['Fargo', 'Bismarck', 'Grand Forks', 'Minot'],
  },
  OH: {
    stateCode: 'OH',
    stateName: 'Ohio',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 40,
    baselineMedianIncome: 68_000,
    hud2BrFmrBaseline: 1_220,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 18,
    typicalReCapRatePct: 7.5,
    activeSbaBuyers: 79,
    baseScans30d: 206,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 86,
    avgDaysToLoi: 37,
    hotMetros: ['Columbus', 'Cincinnati', 'Cleveland', 'Dayton'],
  },
  OK: {
    stateCode: 'OK',
    stateName: 'Oklahoma',
    marketArchetype: 'rural_regional',
    baselineRenterPct: 40,
    baselineMedianIncome: 62_000,
    hud2BrFmrBaseline: 1_120,
    attendantWageUsd: 15,
    retailNnnRentPerSqFt: 16,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 58,
    baseScans30d: 154,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 86,
    avgDaysToLoi: 35,
    hotMetros: ['Oklahoma City', 'Tulsa', 'Norman', 'Lawton'],
  },
  OR: {
    stateCode: 'OR',
    stateName: 'Oregon',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 44,
    baselineMedianIncome: 80_000,
    hud2BrFmrBaseline: 1_840,
    attendantWageUsd: 19,
    retailNnnRentPerSqFt: 25,
    typicalReCapRatePct: 6.75,
    activeSbaBuyers: 64,
    baseScans30d: 170,
    medianMultipleRange: '3.6x – 4.6x SDE',
    sbaDemandSharePct: 83,
    avgDaysToLoi: 38,
    hotMetros: ['Portland Metro', 'Salem', 'Eugene', 'Bend'],
  },
  PA: {
    stateCode: 'PA',
    stateName: 'Pennsylvania',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 39,
    baselineMedianIncome: 74_000,
    hud2BrFmrBaseline: 1_460,
    attendantWageUsd: 17,
    retailNnnRentPerSqFt: 20,
    typicalReCapRatePct: 7.5,
    activeSbaBuyers: 94,
    baseScans30d: 252,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 83,
    avgDaysToLoi: 38,
    hotMetros: ['Philadelphia Metro', 'Pittsburgh', 'Lehigh Valley', 'Harrisburg'],
  },
  RI: {
    stateCode: 'RI',
    stateName: 'Rhode Island',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 46,
    baselineMedianIncome: 84_000,
    hud2BrFmrBaseline: 1_780,
    attendantWageUsd: 19,
    retailNnnRentPerSqFt: 24,
    typicalReCapRatePct: 7.0,
    activeSbaBuyers: 38,
    baseScans30d: 102,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 81,
    avgDaysToLoi: 40,
    hotMetros: ['Providence', 'Warwick', 'Cranston', 'Pawtucket'],
  },
  SC: {
    stateCode: 'SC',
    stateName: 'South Carolina',
    marketArchetype: 'sunbelt_growth',
    baselineRenterPct: 38,
    baselineMedianIncome: 67_000,
    hud2BrFmrBaseline: 1_420,
    attendantWageUsd: 15,
    retailNnnRentPerSqFt: 20,
    typicalReCapRatePct: 7.25,
    activeSbaBuyers: 70,
    baseScans30d: 186,
    medianMultipleRange: '3.6x – 4.5x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 35,
    hotMetros: ['Charleston', 'Greenville–Spartanburg', 'Columbia', 'Myrtle Beach'],
  },
  SD: {
    stateCode: 'SD',
    stateName: 'South Dakota',
    marketArchetype: 'rural_regional',
    baselineRenterPct: 37,
    baselineMedianIncome: 72_000,
    hud2BrFmrBaseline: 1_110,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 16,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 28,
    baseScans30d: 72,
    medianMultipleRange: '3.5x – 4.3x SDE',
    sbaDemandSharePct: 86,
    avgDaysToLoi: 41,
    hotMetros: ['Sioux Falls', 'Rapid City', 'Aberdeen'],
  },
  TN: {
    stateCode: 'TN',
    stateName: 'Tennessee',
    marketArchetype: 'sunbelt_growth',
    baselineRenterPct: 40,
    baselineMedianIncome: 67_000,
    hud2BrFmrBaseline: 1_420,
    attendantWageUsd: 15,
    retailNnnRentPerSqFt: 20,
    typicalReCapRatePct: 7.25,
    activeSbaBuyers: 84,
    baseScans30d: 224,
    medianMultipleRange: '3.6x – 4.6x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 33,
    hotMetros: ['Nashville', 'Knoxville', 'Memphis', 'Chattanooga'],
  },
  TX: {
    stateCode: 'TX',
    stateName: 'Texas',
    marketArchetype: 'sunbelt_growth',
    baselineRenterPct: 44,
    baselineMedianIncome: 75_000,
    hud2BrFmrBaseline: 1_560,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 23,
    typicalReCapRatePct: 7.0,
    activeSbaBuyers: 148,
    baseScans30d: 412,
    medianMultipleRange: '3.7x – 4.7x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 33,
    hotMetros: ['Dallas–Fort Worth', 'Houston', 'Austin', 'San Antonio'],
  },
  UT: {
    stateCode: 'UT',
    stateName: 'Utah',
    marketArchetype: 'mountain_west',
    baselineRenterPct: 37,
    baselineMedianIncome: 91_000,
    hud2BrFmrBaseline: 1_640,
    attendantWageUsd: 17,
    retailNnnRentPerSqFt: 22,
    typicalReCapRatePct: 7.0,
    activeSbaBuyers: 58,
    baseScans30d: 156,
    medianMultipleRange: '3.7x – 4.6x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 35,
    hotMetros: ['Salt Lake City', 'Provo–Orem', 'Ogden', 'St. George'],
  },
  VT: {
    stateCode: 'VT',
    stateName: 'Vermont',
    marketArchetype: 'rural_regional',
    baselineRenterPct: 35,
    baselineMedianIncome: 78_000,
    hud2BrFmrBaseline: 1_620,
    attendantWageUsd: 18,
    retailNnnRentPerSqFt: 20,
    typicalReCapRatePct: 7.5,
    activeSbaBuyers: 24,
    baseScans30d: 64,
    medianMultipleRange: '3.5x – 4.4x SDE',
    sbaDemandSharePct: 83,
    avgDaysToLoi: 44,
    hotMetros: ['Burlington', 'Rutland', 'Montpelier'],
  },
  VA: {
    stateCode: 'VA',
    stateName: 'Virginia',
    marketArchetype: 'sunbelt_growth',
    baselineRenterPct: 40,
    baselineMedianIncome: 89_000,
    hud2BrFmrBaseline: 1_760,
    attendantWageUsd: 17,
    retailNnnRentPerSqFt: 24,
    typicalReCapRatePct: 7.0,
    activeSbaBuyers: 82,
    baseScans30d: 218,
    medianMultipleRange: '3.7x – 4.6x SDE',
    sbaDemandSharePct: 84,
    avgDaysToLoi: 36,
    hotMetros: ['Northern Virginia', 'Richmond', 'Hampton Roads'],
  },
  WA: {
    stateCode: 'WA',
    stateName: 'Washington',
    marketArchetype: 'urban_coastal',
    baselineRenterPct: 44,
    baselineMedianIncome: 94_000,
    hud2BrFmrBaseline: 2_080,
    attendantWageUsd: 21,
    retailNnnRentPerSqFt: 29,
    typicalReCapRatePct: 6.5,
    activeSbaBuyers: 86,
    baseScans30d: 230,
    medianMultipleRange: '3.7x – 4.7x SDE',
    sbaDemandSharePct: 83,
    avgDaysToLoi: 37,
    hotMetros: ['Seattle–Tacoma', 'Spokane', 'Vancouver WA', 'Bellevue'],
  },
  WV: {
    stateCode: 'WV',
    stateName: 'West Virginia',
    marketArchetype: 'rural_regional',
    baselineRenterPct: 33,
    baselineMedianIncome: 55_000,
    hud2BrFmrBaseline: 980,
    attendantWageUsd: 14,
    retailNnnRentPerSqFt: 14,
    typicalReCapRatePct: 8.0,
    activeSbaBuyers: 34,
    baseScans30d: 88,
    medianMultipleRange: '3.4x – 4.3x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 41,
    hotMetros: ['Charleston', 'Morgantown', 'Huntington'],
  },
  WI: {
    stateCode: 'WI',
    stateName: 'Wisconsin',
    marketArchetype: 'midwest_suburban',
    baselineRenterPct: 39,
    baselineMedianIncome: 74_000,
    hud2BrFmrBaseline: 1_240,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 18,
    typicalReCapRatePct: 7.5,
    activeSbaBuyers: 64,
    baseScans30d: 170,
    medianMultipleRange: '3.6x – 4.4x SDE',
    sbaDemandSharePct: 86,
    avgDaysToLoi: 37,
    hotMetros: ['Milwaukee', 'Madison', 'Green Bay', 'Kenosha'],
  },
  WY: {
    stateCode: 'WY',
    stateName: 'Wyoming',
    marketArchetype: 'mountain_west',
    baselineRenterPct: 35,
    baselineMedianIncome: 72_000,
    hud2BrFmrBaseline: 1_140,
    attendantWageUsd: 16,
    retailNnnRentPerSqFt: 17,
    typicalReCapRatePct: 7.75,
    activeSbaBuyers: 22,
    baseScans30d: 58,
    medianMultipleRange: '3.4x – 4.3x SDE',
    sbaDemandSharePct: 85,
    avgDaysToLoi: 43,
    hotMetros: ['Cheyenne', 'Casper', 'Laramie'],
  },
};

const FULL_NAME_TO_STATE_CODE: ReadonlyArray<[RegExp, UsStateCode]> = [
  [/\bDISTRICT\s+OF\s+COLUMBIA\b|\bWASHINGTON[\s,]+D\.?C\.?\b/i, 'DC'],
  [/\bWEST\s+VIRGINIA\b/i, 'WV'],
  [/\bNORTH\s+CAROLINA\b/i, 'NC'],
  [/\bSOUTH\s+CAROLINA\b/i, 'SC'],
  [/\bNORTH\s+DAKOTA\b/i, 'ND'],
  [/\bSOUTH\s+DAKOTA\b/i, 'SD'],
  [/\bNEW\s+HAMPSHIRE\b/i, 'NH'],
  [/\bNEW\s+JERSEY\b/i, 'NJ'],
  [/\bNEW\s+MEXICO\b/i, 'NM'],
  [/\bNEW\s+YORK\b/i, 'NY'],
  [/\bRHODE\s+ISLAND\b/i, 'RI'],
  [/\bALABAMA\b/i, 'AL'],
  [/\bALASKA\b/i, 'AK'],
  [/\bARIZONA\b/i, 'AZ'],
  [/\bARKANSAS\b/i, 'AR'],
  [/\bCALIFORNIA\b/i, 'CA'],
  [/\bCOLORADO\b/i, 'CO'],
  [/\bCONNECTICUT\b/i, 'CT'],
  [/\bDELAWARE\b/i, 'DE'],
  [/\bFLORIDA\b/i, 'FL'],
  [/\bGEORGIA\b/i, 'GA'],
  [/\bHAWAII\b/i, 'HI'],
  [/\bIDAHO\b/i, 'ID'],
  [/\bILLINOIS\b/i, 'IL'],
  [/\bINDIANA\b/i, 'IN'],
  [/\bIOWA\b/i, 'IA'],
  [/\bKANSAS\b/i, 'KS'],
  [/\bKENTUCKY\b/i, 'KY'],
  [/\bLOUISIANA\b/i, 'LA'],
  [/\bMAINE\b/i, 'ME'],
  [/\bMARYLAND\b/i, 'MD'],
  [/\bMASSACHUSETTS\b/i, 'MA'],
  [/\bMICHIGAN\b/i, 'MI'],
  [/\bMINNESOTA\b/i, 'MN'],
  [/\bMISSISSIPPI\b/i, 'MS'],
  [/\bMISSOURI\b/i, 'MO'],
  [/\bMONTANA\b/i, 'MT'],
  [/\bNEBRASKA\b/i, 'NE'],
  [/\bNEVADA\b/i, 'NV'],
  [/\bOHIO\b/i, 'OH'],
  [/\bOKLAHOMA\b/i, 'OK'],
  [/\bOREGON\b/i, 'OR'],
  [/\bPENNSYLVANIA\b/i, 'PA'],
  [/\bTENNESSEE\b/i, 'TN'],
  [/\bTEXAS\b/i, 'TX'],
  [/\bUTAH\b/i, 'UT'],
  [/\bVERMONT\b/i, 'VT'],
  [/\bVIRGINIA\b/i, 'VA'],
  [/\bWASHINGTON\b/i, 'WA'],
  [/\bWISCONSIN\b/i, 'WI'],
  [/\bWYOMING\b/i, 'WY'],
];

/**
 * Deterministic 3-digit U.S. ZIP prefix range table covering all 50 states + DC.
 */
const ZIP3_STATE_RANGES: ReadonlyArray<[number, number, UsStateCode]> = [
  [10, 27, 'MA'],
  [28, 29, 'RI'],
  [30, 38, 'NH'],
  [39, 49, 'ME'],
  [50, 59, 'VT'],
  [60, 69, 'CT'],
  [70, 89, 'NJ'],
  [100, 149, 'NY'],
  [150, 196, 'PA'],
  [197, 199, 'DE'],
  [200, 200, 'DC'],
  [202, 205, 'DC'],
  [201, 201, 'VA'],
  [206, 219, 'MD'],
  [220, 246, 'VA'],
  [247, 268, 'WV'],
  [270, 289, 'NC'],
  [290, 299, 'SC'],
  [300, 319, 'GA'],
  [398, 399, 'GA'],
  [320, 349, 'FL'],
  [350, 369, 'AL'],
  [370, 385, 'TN'],
  [386, 397, 'MS'],
  [400, 427, 'KY'],
  [430, 459, 'OH'],
  [460, 479, 'IN'],
  [480, 499, 'MI'],
  [500, 528, 'IA'],
  [530, 549, 'WI'],
  [550, 567, 'MN'],
  [570, 577, 'SD'],
  [580, 588, 'ND'],
  [590, 599, 'MT'],
  [600, 629, 'IL'],
  [630, 658, 'MO'],
  [660, 679, 'KS'],
  [680, 693, 'NE'],
  [700, 714, 'LA'],
  [716, 729, 'AR'],
  [730, 749, 'OK'],
  [750, 799, 'TX'],
  [885, 885, 'TX'],
  [800, 816, 'CO'],
  [820, 831, 'WY'],
  [832, 838, 'ID'],
  [840, 847, 'UT'],
  [850, 865, 'AZ'],
  [870, 884, 'NM'],
  [889, 898, 'NV'],
  [900, 961, 'CA'],
  [967, 968, 'HI'],
  [970, 979, 'OR'],
  [980, 994, 'WA'],
  [995, 999, 'AK'],
];

const VALID_STATE_SET = new Set<string>(Object.keys(US_STATE_MARKET_CALIBRATION));

export function resolveStateCodeFromZip(zipLike: string): UsStateCode | null {
  const match = zipLike.match(/\b(\d{5})(?:-\d{4})?\b/);
  if (!match) return null;
  const prefix = Number.parseInt(match[1].slice(0, 3), 10);
  if (!Number.isFinite(prefix)) return null;
  for (const [low, high, code] of ZIP3_STATE_RANGES) {
    if (prefix >= low && prefix <= high) return code;
  }
  return null;
}

/**
 * Resolves a 2-letter U.S. state code from ANY address format:
 * 1. Explicit 2-letter state code after comma or before ZIP (e.g. "Louisville, KY 40204")
 * 2. Full state name (e.g. "Louisville, Kentucky")
 * 3. Standalone 2-letter state code token at end of string
 * 4. 5-digit U.S. ZIP code prefix (e.g. "40204" -> "KY")
 */
export function resolveUsStateCode(rawInput: string | null | undefined): UsStateCode | null {
  if (!rawInput) return null;
  const text = rawInput.trim();
  if (!text) return null;

  // Direct 2-letter input
  const upperDirect = text.toUpperCase();
  if (upperDirect.length === 2 && VALID_STATE_SET.has(upperDirect)) {
    return upperDirect as UsStateCode;
  }

  // Prefer state abbreviation anchored after a comma or immediately before a 5-digit ZIP
  const commaOrZipMatch = text.match(/(?:,\s*|\s)([A-Za-z]{2})(?=\s+\d{5}(?:-\d{4})?\b|\s*(?:,\s*USA)?\s*$)/);
  if (commaOrZipMatch) {
    const candidate = commaOrZipMatch[1].toUpperCase();
    if (VALID_STATE_SET.has(candidate)) {
      return candidate as UsStateCode;
    }
  }

  // Full state name match: take the rightmost (and longest on tie) match so city names
  // like "Kansas City, Missouri" or "Washington, Pennsylvania" never shadow the actual state.
  let bestFullMatch: { endIndex: number; length: number; code: UsStateCode } | null = null;
  for (const [re, code] of FULL_NAME_TO_STATE_CODE) {
    const globalRe = new RegExp(re.source, 'gi');
    let m: RegExpExecArray | null;
    while ((m = globalRe.exec(text)) !== null) {
      const endIndex = m.index + m[0].length;
      const length = m[0].length;
      if (
        !bestFullMatch ||
        endIndex > bestFullMatch.endIndex ||
        (endIndex === bestFullMatch.endIndex && length > bestFullMatch.length)
      ) {
        bestFullMatch = { endIndex, length, code };
      }
    }
  }
  if (bestFullMatch) return bestFullMatch.code;

  // 5-digit ZIP prefix fallback (works even for bare ZIP inputs like "40204")
  const zipResolved = resolveStateCodeFromZip(text);
  if (zipResolved) return zipResolved;

  // Last-resort standalone 2-letter token scan from right to left (excluding common street suffixes like ST, DR, RD, LN, CT, NE, IN)
  const streetAmbiguous = new Set(['ST', 'DR', 'RD', 'LN', 'AV', 'PL', 'CT', 'NE', 'IN', 'DE', 'LA', 'ME', 'OR', 'OH', 'HI', 'OK', 'PA', 'CO']);
  const tokens = text.toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const tok = tokens[i];
    if (tok.length === 2 && VALID_STATE_SET.has(tok) && !streetAmbiguous.has(tok)) {
      return tok as UsStateCode;
    }
  }

  return null;
}

export function getStateMarketCalibration(
  stateOrAddress: string | null | undefined
): UsStateMarketCalibration | null {
  const code = resolveUsStateCode(stateOrAddress);
  const metro = resolveMetroCalibration(stateOrAddress, code);
  const effectiveCode = code ?? metro?.stateCode ?? null;
  if (!effectiveCode) return null;

  const base = US_STATE_MARKET_CALIBRATION[effectiveCode];
  const defaultWaterCcf = DEFAULT_WATER_SEWER_PER_CCF_BY_ARCHETYPE[base.marketArchetype] ?? 11.4;

  if (!metro) {
    return {
      ...base,
      waterSewerPerCcfUsd: defaultWaterCcf,
    };
  }

  return {
    ...base,
    metroName: metro.metroName,
    baselineRenterPct: metro.baselineRenterPct,
    baselineMedianIncome: metro.baselineMedianIncome,
    hud2BrFmrBaseline: metro.hud2BrFmr,
    attendantWageUsd: metro.attendantWageUsd,
    retailNnnRentPerSqFt: metro.retailNnnRentPerSqFt,
    typicalReCapRatePct: metro.typicalReCapRatePct,
    waterSewerPerCcfUsd: metro.waterSewerPerCcfUsd,
  };
}

export function getEffectiveWaterSewerRatePerCcf(
  stateOrAddress: string | null | undefined
): { ratePerCcfUsd: number; label: string } {
  const cal = getStateMarketCalibration(stateOrAddress);
  if (!cal) {
    return { ratePerCcfUsd: 11.4, label: 'U.S. national commercial average' };
  }
  return {
    ratePerCcfUsd: cal.waterSewerPerCcfUsd ?? 11.4,
    label: cal.metroName ? `${cal.metroName} municipal tariff` : `${cal.stateName} commercial baseline`,
  };
}

export function deriveTariffTierFromRates(
  electricCentsPerKwh: number,
  gasDollarsPerMcf?: number
): UtilityTariffTier {
  if (electricCentsPerKwh >= 18.5 || (typeof gasDollarsPerMcf === 'number' && gasDollarsPerMcf >= 16)) {
    return 'High Tariff';
  }
  if (
    electricCentsPerKwh <= 12.0 &&
    (typeof gasDollarsPerMcf !== 'number' || gasDollarsPerMcf <= 12.5)
  ) {
    return 'Low Tariff';
  }
  return 'Moderate Tariff';
}

export function getStateUtilityProfile(stateOrAddress: string | null | undefined): {
  stateCode: UsStateCode | null;
  electricCentsPerKwh: number;
  gasDollarsPerMcf: number;
  tariffTier: UtilityTariffTier;
} {
  const code = resolveUsStateCode(stateOrAddress);
  if (code) {
    const eia = EIA_STATE_COMMERCIAL_BASELINES[code];
    return {
      stateCode: code,
      electricCentsPerKwh: eia.electricCentsPerKwh,
      gasDollarsPerMcf: eia.gasDollarsPerMcf,
      tariffTier: deriveTariffTierFromRates(eia.electricCentsPerKwh, eia.gasDollarsPerMcf),
    };
  }
  return {
    stateCode: null,
    electricCentsPerKwh: 13.2,
    gasDollarsPerMcf: 11.2,
    tariffTier: 'Moderate Tariff',
  };
}

export interface UtilityAuditThresholds {
  lowFloorPct: number;
  efficientCeilingPct: number;
  leakCeilingPct: number;
  tariffTier: UtilityTariffTier;
}

/**
 * Tariff-calibrated commercial laundry utility ratio guardrails:
 * - Low Tariff states (KY, TX, AR, WA, ID, UT, OK, OH, etc.): 12%–22% efficient, >27% leak alert
 * - Moderate Tariff states (FL, GA, NC, AZ, CO, PA, IL, VA, etc.): 14%–23% efficient, >28% leak alert
 * - High Tariff states (CA, NY, MA, CT, RI, NH, VT, ME, HI, AK): 15%–26% efficient, >31% leak alert
 *   (Prevents false leak penalties on efficient California/Hawaii/New England stores running 26%–30% UPG.)
 */
export function deriveUtilityAuditThresholds(
  tariffTier: UtilityTariffTier
): UtilityAuditThresholds {
  if (tariffTier === 'Low Tariff') {
    return {
      lowFloorPct: 12,
      efficientCeilingPct: 22,
      leakCeilingPct: 27,
      tariffTier,
    };
  }
  if (tariffTier === 'High Tariff') {
    return {
      lowFloorPct: 15,
      efficientCeilingPct: 26,
      leakCeilingPct: 31,
      tariffTier,
    };
  }
  return {
    lowFloorPct: 14,
    efficientCeilingPct: 23,
    leakCeilingPct: 28,
    tariffTier,
  };
}

/**
 * Evaluates local vend-price ceiling relative to BOTH state cost-of-living baseline
 * and national HUD 2BR Fair Market Rent so strong Midwest/South corridors (e.g., Louisville KY,
 * Fayetteville AR, Columbus OH) are scored fairly against their actual market rather than Manhattan.
 */
export function classifyLocalVendCeiling(params: {
  hudTwoBrFmr: number | null;
  medianIncome: number;
  stateCode: UsStateCode | null;
}): 'Premium' | 'Strong' | 'Moderate' {
  const stateCal = params.stateCode ? US_STATE_MARKET_CALIBRATION[params.stateCode] : null;
  const stateHudBase = stateCal?.hud2BrFmrBaseline ?? 1_450;
  const stateIncomeBase = stateCal?.baselineMedianIncome ?? 72_000;

  if (params.hudTwoBrFmr !== null && params.hudTwoBrFmr > 400) {
    const relativeHudRatio = params.hudTwoBrFmr / stateHudBase;
    if (params.hudTwoBrFmr >= 1_850 || relativeHudRatio >= 1.15) {
      return 'Premium';
    }
    if (params.hudTwoBrFmr >= 1_100 || relativeHudRatio >= 0.92) {
      return 'Strong';
    }
    return 'Moderate';
  }

  const relativeIncomeRatio = params.medianIncome / stateIncomeBase;
  if (params.medianIncome >= 80_000 || relativeIncomeRatio >= 1.15) {
    return 'Premium';
  }
  if (params.medianIncome >= 48_000 || relativeIncomeRatio >= 0.88) {
    return 'Strong';
  }
  return 'Moderate';
}
