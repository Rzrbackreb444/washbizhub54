/**
 * 1-mile / 3-mile trade-area demographics built from U.S. Census ACS 5-Year
 * block groups (see server/services/tradeAreaDemographics.ts for the method).
 * Shared by the server and the browser so both read the same shape.
 */

export interface TradeAreaRing {
  radiusMiles: number;
  blockGroupCount: number;
  population: number;
  populationMoe: number | null;
  households: number;
  renterHouseholds: number;
  renterHouseholdsMoe: number | null;
  ownerHouseholds: number;
  renterOccupiedPct: number | null;
  medianHouseholdIncome: number | null;
  /** true when the interpolated median falls in the open-ended $200k+ bracket */
  medianHouseholdIncomeIsTopCoded: boolean;
  avgHouseholdSize: number | null;
  housingUnits: number;
  /** Share of housing units in buildings with 5+ units (apartments, the classic laundromat customer) */
  multifamily5PlusPct: number | null;
  /** Share of renter households with no vehicle (walk-in demand, delivery upside) */
  renterNoVehiclePct: number | null;
  /** Renter-weighted average of block-group median gross rents (medians cannot be summed) */
  renterWeightedMedianGrossRent: number | null;
  landAreaSqMi: number;
  populationPerSqMi: number | null;
}

export interface TradeAreaDemographics {
  source: 'census_acs_block_groups';
  acsYear: number;
  vintageLabel: string;
  method: string;
  center: { lat: number; lng: number };
  rings: TradeAreaRing[];
  subjectBlockGroupGeoid: string | null;
  subjectBlockGroupMedianIncome: number | null;
  countyFips: string[];
  fetchedAt: string;
}
