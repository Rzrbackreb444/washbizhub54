import type { FreeGradeResult } from '../engines/cleanbi-free-grade';
import type { CensusDemographicsResult } from '../../shared/schemas/underwritingIntel';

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
  liveSources?: CleanbiLiveDataSources;
}
