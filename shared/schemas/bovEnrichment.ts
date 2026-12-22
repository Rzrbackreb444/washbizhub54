import { z } from 'zod';

export const bovEnrichSellerContextSchema = z
  .object({
    annualGrossRevenue: z.number().min(0).max(20_000_000).optional(),
    sellerReportedSde: z.number().min(0).max(20_000_000).optional(),
    annualRent: z.number().min(0).max(5_000_000).optional(),
    annualUtilities: z.number().min(0).max(5_000_000).optional(),
    leaseTermBand: z.enum(['under_7', '7_10', '10_15', '15_plus']).optional(),
    dealStructure: z.enum(['business_only', 'business_and_real_estate']).optional(),
  })
  .optional();

export type BovEnrichSellerContext = z.infer<typeof bovEnrichSellerContextSchema>;

export const bovEnrichRequestSchema = z.object({
  address: z.string().trim().min(3, 'Enter a U.S. street address, city/state, or ZIP code.').max(220),
  sellerContext: bovEnrichSellerContextSchema,
});

export type BovEnrichRequest = z.infer<typeof bovEnrichRequestSchema>;

export interface BovTelemetryRow {
  provider: string;
  signal: string;
  value: string;
  status: 'live' | 'benchmark';
}

export interface BovAiPreListingMove {
  priority: 1 | 2 | 3;
  title: string;
  timeframe: string;
  estimatedCost: number;
  estimatedEquityLift: number;
  rationale: string;
  dataSources: string[];
}

export interface BovCatchmentSignal {
  indexScore: number; // 0-100
  renterPct: number;
  walkScore: number | null;
  walkDescription: string;
  transitScore: number | null;
  /** ACS block-group population inside 1 mile (null when Census data is unavailable) */
  population1Mile: number | null;
  /** ACS block-group population inside 3 miles */
  population3Mile: number | null;
  /** Share of housing units in 5+ unit buildings inside 1 mile */
  multifamily5PlusPct: number | null;
  /** Census vintage behind the demand figures, e.g. "ACS 2020-2024 5-Year", or "State benchmark" */
  demographicsVintage: string;
  medianHouseholdIncome: number;
  hudOneBrFmr: number | null;
  hudTwoBrFmr: number | null;
  hudAreaName: string | null;
  hudLive: boolean;
  /** 2020 Census Urban Area containing the site (null outside every urban area or when unknown) */
  censusUrbanAreaName?: string | null;
  /**
   * true when the site is outside every 2020 Census Urban Area: a hint that SBA may waive the
   * FY2027 upfront fee on loans of $700,000 or less. SBA decides rurality in E-Tran.
   */
  outsideCensusUrbanArea?: boolean | null;
  /** Busiest FHWA-counted road within 500 ft, vehicles/day (null when none is counted) */
  trafficAadtWithin500Ft?: number | null;
  /** Busiest FHWA-counted road within a quarter mile, vehicles/day */
  trafficAadtWithinQuarterMile?: number | null;
  /** Plain-English traffic summary with distances */
  trafficSummary?: string | null;
  trafficLive?: boolean;
  vendPriceCeilingIndex: 'Premium' | 'Strong' | 'Moderate';
  wdfDemandTier: 'High' | 'Moderate' | 'Standard';
  liveSources: string[];
}

export interface BovRivalPressureSignal {
  indexScore: number; // 0-100 (higher = better / less saturated); 60 = neutral when not scanned
  /** Counts are null when no live Google Places scan ran (never estimated) */
  competitorsWithin1Mile: number | null;
  competitorsWithin1_5Miles: number | null;
  competitorsWithin3Miles: number | null;
  competitorsWithin5Miles: number | null;
  totalNearbyCompetitors: number | null;
  /** true when Google's result limit was reached, so counts are a minimum */
  competitorCountsCapped: boolean;
  placesLive: boolean;
  avgRivalRating: number | null;
  nearestTopRivalName: string | null;
  nearestTopRivalRating: number | null;
  nearestTopRivalDriveMinutes: number | null;
  nearestTopRivalDistanceMiles: number | null;
  pressureLabel: 'Low Pressure' | 'Moderate Pressure' | 'High Saturation' | 'Not Scanned';
  distanceMatrixLive: boolean;
  aerialVideoUrl: string | null;
  satelliteImageDataUrl: string | null;
  streetViewImageDataUrl: string | null;
  googleMapsSatelliteUrl: string | null;
  googleMapsStreetUrl: string | null;
  aerialLive: boolean;
  streetViewLive: boolean;
}

export interface BovUtilitySolarSignal {
  indexScore: number; // 0-100
  electricCentsPerKwh: number;
  gasDollarsPerMcf: number;
  utilityProviderName: string | null;
  tariffTier: 'Low Tariff' | 'Moderate Tariff' | 'High Tariff';
  solarPotentialKw: number | null;
  solarYearlyKwh: number | null;
  solarOffsetAnnualUsd: number | null;
  solarTier: 'High Solar Offset' | 'Moderate Solar Offset' | 'Standard Roof';
  recommendedUtilityPctLow: number;
  recommendedUtilityPctHigh: number;
  nrelLive: boolean;
  eiaLive: boolean;
  solarLive: boolean;
}

export interface BovBuildingLeaseSignal {
  indexScore: number; // 0-100
  buildingSqFt: number | null;
  roofAreaSqFt?: number | null;
  buildingFormat?: 'standalone' | 'strip_center' | 'unknown';
  yearBuilt: number | null;
  assessedTotalValue: number | null;
  marketTotalValue: number | null;
  benchmarkRentPerSqFtAnnual: number;
  perplexityRentRange: string | null;
  perplexitySummary: string | null;
  localDemandSignals: string[];
  solarFootprintLive: boolean;
  perplexityLive: boolean;
  /** FEMA NFHL flood zone code (X, AE, VE, ...); null when FEMA could not be reached */
  floodZone?: string | null;
  floodRiskLabel?: string | null;
  /** True inside a Special Flood Hazard Area: SBA requires flood insurance on financed equipment */
  inSpecialFloodHazardArea?: boolean | null;
  floodLenderNote?: string | null;
  femaFloodMapUrl?: string | null;
  floodLive?: boolean;
}

export interface BovEnrichmentResponse {
  checkedAt: string;
  cached: boolean;
  inputAddress: string;
  formattedAddress: string;
  city: string;
  state: string;
  zipCode: string;
  coordinates: { lat: number; lng: number } | null;
  liveProvidersCount: number;
  totalProvidersChecked: number;
  summaryBadgeText: string;
  canonicalCleanbiScore?: number;
  canonicalCleanbiGrade?: 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C';
  sourceDisagreementNote?: string | null;
  geminiLive: boolean;
  aiPreListingMoves: BovAiPreListingMove[];
  signals: {
    catchment: BovCatchmentSignal;
    rivalPressure: BovRivalPressureSignal;
    utilitySolar: BovUtilitySolarSignal;
    buildingLease: BovBuildingLeaseSignal;
  };
  telemetryRows: BovTelemetryRow[];
}
