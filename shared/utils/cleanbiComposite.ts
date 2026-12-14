/**
 * The single source of truth for a CLEANBI score once live market signals are available.
 *
 * Before this module, the valuation engine blended four signals while the market badge
 * showed the address-only baseline grade, so one store could read "B (70)" in the results
 * and "B+ (84)" in the badge beside it. Both now call this.
 */

export type CleanbiLetterGrade = 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C';

export interface CleanbiSignalScores {
  /** Renters, income and density around the store (0-100). */
  catchment: number;
  /** Competition pressure, higher is better for the subject store (0-100). */
  rivalPressure: number;
  /** Utility cost and solar offset (0-100). */
  utilitySolar: number;
  /** Building format and lease fit (0-100). */
  buildingLease: number;
}

export const CLEANBI_SIGNAL_WEIGHTS = {
  catchment: 0.4,
  rivalPressure: 0.3,
  utilitySolar: 0.15,
  buildingLease: 0.15,
} as const;

/** Weighted CLEANBI score, clamped to the published 35-98 band. */
export function cleanbiCompositeScore(scores: CleanbiSignalScores): number {
  const raw =
    scores.catchment * CLEANBI_SIGNAL_WEIGHTS.catchment +
    scores.rivalPressure * CLEANBI_SIGNAL_WEIGHTS.rivalPressure +
    scores.utilitySolar * CLEANBI_SIGNAL_WEIGHTS.utilitySolar +
    scores.buildingLease * CLEANBI_SIGNAL_WEIGHTS.buildingLease;
  return Math.round(Math.min(98, Math.max(35, raw)));
}

/**
 * Letter grade bands used everywhere a CLEANBI score is shown. They follow the published
 * CLEANBI Location Scorecard (The Laundromat Doctrine, Chapter 4): 85-100 is an A,
 * 70-84 a B, under 70 a C. Plus/minus split each band for finer reading.
 */
export function cleanbiLetterGrade(score: number): CleanbiLetterGrade {
  if (score >= 90) return 'A';
  if (score >= 85) return 'A-';
  if (score >= 80) return 'B+';
  if (score >= 75) return 'B';
  if (score >= 70) return 'B-';
  if (score >= 65) return 'C+';
  return 'C';
}
