/**
 * FEMA National Flood Hazard Layer (NFHL) result for one point.
 * Shared by the server flood service, the deal dossier and the valuation enrichment.
 */

export type FloodRiskLevel =
  /** Special Flood Hazard Area, A zones (1% annual chance flood) */
  | 'high'
  /** Special Flood Hazard Area, V zones (1% annual chance flood plus wave action) */
  | 'coastal_high'
  /** Shaded X / B zone (0.2% annual chance, the "500-year" floodplain) */
  | 'moderate'
  /** Unshaded X / C zone */
  | 'minimal'
  /** Zone D or an area FEMA has not studied */
  | 'undetermined'
  /** No digital NFHL polygon covers this point (paper maps only, or unmapped community) */
  | 'unmapped';

export interface FloodZoneData {
  /** FEMA zone code exactly as published (X, AE, A, AO, AH, VE, D, ...) */
  floodZone: string | null;
  /** FEMA zone subtype, e.g. "0.2 PCT ANNUAL CHANCE FLOOD HAZARD" */
  zoneSubtype: string | null;
  /** True when FEMA marks the point inside a Special Flood Hazard Area (SFHA_TF = T) */
  inSpecialFloodHazardArea: boolean | null;
  riskLevel: FloodRiskLevel;
  /** Plain-English risk label for display */
  riskLabel: string;
  /** Static base flood elevation in feet, when FEMA publishes one for the zone */
  baseFloodElevationFt: number | null;
  /** FIRM panel number, e.g. 48113C0345J */
  firmPanel: string | null;
  /** FIRM panel effective date, YYYY-MM-DD */
  firmEffectiveDate: string | null;
  /** FEMA DFIRM study identifier, e.g. 48113C */
  dfirmId: string | null;
  /** What the zone means for an SBA-financed laundromat purchase */
  lenderNote: string;
  /** Link to the official FEMA Flood Map Service Center for this address */
  femaMapUrl: string;
  source: 'fema_nfhl';
  fetchedAt: string;
}
