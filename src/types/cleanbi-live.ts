import type { FreeGradeResult } from '../engines/cleanbi-free-grade';
import type { CensusDemographicsResult } from '../../shared/schemas/underwritingIntel';
import type { TradeAreaDemographics } from '../../shared/types/tradeArea';

export interface GeoCoordinates {
  lat: number;
  lng: number;
}

export interface NearbyCompetitor {
  placeId: string;
  name: string;
  formattedAddress: string;
  distanceMiles: number;
  rating: number | null;
  userRatingCount: number | null;
  businessStatus: string;
  lat: number;
  lng: number;
}

export interface CompetitorRadiusCounts {
  within1Mile: number;
  within3Miles: number;
  within5Miles: number;
}

export type CleanbiEnrichmentMode =
  | 'live_google_maps'
  | 'fallback_no_key'
  | 'fallback_api_error';

export interface CleanbiLiveDataSources {
  googleMaps: boolean;
  censusAcs: boolean;
}

export interface CleanbiLiveLookupResponse {
  enrichmentMode: CleanbiEnrichmentMode;
  statusMessage: string;
  formattedAddress: string;
  coordinates: GeoCoordinates | null;
  radiusCounts: CompetitorRadiusCounts | null;
  competitors: NearbyCompetitor[];
  gradeResult: FreeGradeResult;
  censusDemographics?: CensusDemographicsResult | null;
  /** 1-mile and 3-mile ACS block-group trade-area demographics */
  tradeArea?: TradeAreaDemographics | null;
  censusGeography?: {
    stateFips: string;
    countyFips: string;
    countyName: string | null;
    countySubdivisionFips: string | null;
    countySubdivisionName: string | null;
    tractGeoid: string | null;
    blockGroupGeoid: string | null;
    placeName: string | null;
    urbanAreaName: string | null;
    /** true inside a 2020 Census Urban Area, false outside every one, null when unknown */
    inCensusUrbanArea: boolean | null;
  } | null;
  /** `area` = only a ZIP/city centroid matched, so radius figures describe that area */
  locationPrecision?: 'rooftop' | 'street' | 'place' | 'area' | 'census_street' | null;
  competitorScan?: { pagesFetched: number; capped: boolean; serviceAreaOnlyExcluded: number } | null;
  liveSources?: CleanbiLiveDataSources;
}
