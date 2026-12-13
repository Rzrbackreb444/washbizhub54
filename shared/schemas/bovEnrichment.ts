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
  drive5MinPopulation: number;
  medianHouseholdIncome: number;
  hudOneBrFmr: number | null;
  hudTwoBrFmr: number | null;
  hudAreaName: string | null;
  hudLive: boolean;
  vendPriceCeilingIndex: 'Premium' | 'Strong' | 'Moderate';
  wdfDemandTier: 'High' | 'Moderate' | 'Standard';
  liveSources: string[];
}

export interface BovRivalPressureSignal {
  indexScore: number; // 0-100 (higher = better / less saturated)
  competitorsWithin1Mile: number;
  competitorsWithin1_5Miles: number;
  competitorsWithin3Miles: number;
  competitorsWithin5Miles: number;
  totalNearbyCompetitors: number;
  avgRivalRating: number | null;
  nearestTopRivalName: string | null;
  nearestTopRivalRating: number | null;
  nearestTopRivalDriveMinutes: number | null;
  nearestTopRivalDistanceMiles: number | null;
  pressureLabel: 'Low Pressure' | 'Moderate Pressure' | 'High Saturation';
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
