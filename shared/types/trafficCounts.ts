/**
 * Road traffic volumes near a site, from FHWA's Highway Performance Monitoring System
 * (HPMS), the federal road inventory every state DOT submits each year.
 */

export interface TrafficRoadSegment {
  /** Average annual daily traffic, vehicles per day, both directions */
  aadt: number;
  /** Shortest distance from the site to the road segment, in feet */
  distanceFeet: number;
  /** HPMS functional class code 1-7 */
  functionalClass: number | null;
  /** Plain-English class, e.g. "Minor arterial" */
  functionalClassLabel: string;
  throughLanes: number | null;
  /** Street or route name when the state publishes one (several states, including TX, do not) */
  routeName: string | null;
}

export interface TrafficCountData {
  /** Closest road with a published count */
  nearestCountedRoad: TrafficRoadSegment | null;
  /** Busiest counted road within 500 ft (usually the frontage road or the corner arterial) */
  busiestWithin500Ft: TrafficRoadSegment | null;
  /** Busiest counted road within a quarter mile */
  busiestWithinQuarterMile: TrafficRoadSegment | null;
  /** Number of distinct counted segments within a quarter mile */
  countedSegmentsWithinQuarterMile: number;
  /** HPMS submission year the counts come from */
  dataYear: number;
  stateCode: string;
  source: 'fhwa_hpms';
  fetchedAt: string;
}
