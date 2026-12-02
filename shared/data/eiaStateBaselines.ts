import type { UsStateCode } from '../schemas/underwritingIntel.ts';

export interface EiaStateBaselineRecord {
  /** Official U.S. EIA commercial sector average retail electricity price (cents/kWh). */
  electricCentsPerKwh: number;
  /** Official U.S. EIA commercial sector average natural gas price ($/Mcf). */
  gasDollarsPerMcf: number;
}

/**
 * Published U.S. Energy Information Administration (EIA) annual commercial-sector
 * state reference tariffs compiled from Form EIA-861M (Electric Power Monthly, Table 5.6.A)
 * and Form EIA-857 (Natural Gas Monthly, Table 21).
 *
 * Used strictly as an explicitly-labeled fallback (`source: 'eia_published_baseline'` or
 * `'eia_partial_live'`) when `EIA_API_KEY` is configured on the server but live `api.eia.gov`
 * times out or experiences an upstream outage. Never labeled as `eia_live`.
 */
export const EIA_PUBLISHED_BASELINE_PERIOD = 'EIA 2024 Commercial';

export const EIA_STATE_COMMERCIAL_BASELINES: Record<UsStateCode, EiaStateBaselineRecord> = {
  AL: { electricCentsPerKwh: 13.48, gasDollarsPerMcf: 14.32 },
  AK: { electricCentsPerKwh: 21.64, gasDollarsPerMcf: 12.18 },
  AZ: { electricCentsPerKwh: 12.14, gasDollarsPerMcf: 12.86 },
  AR: { electricCentsPerKwh: 10.22, gasDollarsPerMcf: 11.45 },
  CA: { electricCentsPerKwh: 26.42, gasDollarsPerMcf: 16.45 },
  CO: { electricCentsPerKwh: 12.18, gasDollarsPerMcf: 9.64 },
  CT: { electricCentsPerKwh: 21.86, gasDollarsPerMcf: 13.72 },
  DE: { electricCentsPerKwh: 12.46, gasDollarsPerMcf: 13.28 },
  DC: { electricCentsPerKwh: 15.82, gasDollarsPerMcf: 13.94 },
  FL: { electricCentsPerKwh: 11.58, gasDollarsPerMcf: 14.85 },
  GA: { electricCentsPerKwh: 12.16, gasDollarsPerMcf: 12.68 },
  HI: { electricCentsPerKwh: 39.24, gasDollarsPerMcf: 44.10 },
  ID: { electricCentsPerKwh: 9.04, gasDollarsPerMcf: 8.92 },
  IL: { electricCentsPerKwh: 11.84, gasDollarsPerMcf: 9.48 },
  IN: { electricCentsPerKwh: 12.42, gasDollarsPerMcf: 9.12 },
  IA: { electricCentsPerKwh: 10.68, gasDollarsPerMcf: 8.64 },
  KS: { electricCentsPerKwh: 11.32, gasDollarsPerMcf: 10.28 },
  KY: { electricCentsPerKwh: 11.64, gasDollarsPerMcf: 10.42 },
  LA: { electricCentsPerKwh: 10.44, gasDollarsPerMcf: 11.24 },
  ME: { electricCentsPerKwh: 17.64, gasDollarsPerMcf: 15.18 },
  MD: { electricCentsPerKwh: 13.28, gasDollarsPerMcf: 12.74 },
  MA: { electricCentsPerKwh: 21.92, gasDollarsPerMcf: 15.46 },
  MI: { electricCentsPerKwh: 14.12, gasDollarsPerMcf: 9.38 },
  MN: { electricCentsPerKwh: 12.38, gasDollarsPerMcf: 8.94 },
  MS: { electricCentsPerKwh: 12.54, gasDollarsPerMcf: 11.86 },
  MO: { electricCentsPerKwh: 10.52, gasDollarsPerMcf: 10.94 },
  MT: { electricCentsPerKwh: 11.46, gasDollarsPerMcf: 9.28 },
  NE: { electricCentsPerKwh: 9.62, gasDollarsPerMcf: 8.46 },
  NV: { electricCentsPerKwh: 10.94, gasDollarsPerMcf: 11.72 },
  NH: { electricCentsPerKwh: 19.48, gasDollarsPerMcf: 14.92 },
  NJ: { electricCentsPerKwh: 15.12, gasDollarsPerMcf: 10.84 },
  NM: { electricCentsPerKwh: 11.38, gasDollarsPerMcf: 8.76 },
  NY: { electricCentsPerKwh: 19.85, gasDollarsPerMcf: 10.72 },
  NC: { electricCentsPerKwh: 10.92, gasDollarsPerMcf: 11.64 },
  ND: { electricCentsPerKwh: 9.34, gasDollarsPerMcf: 7.42 },
  OH: { electricCentsPerKwh: 11.68, gasDollarsPerMcf: 9.36 },
  OK: { electricCentsPerKwh: 9.64, gasDollarsPerMcf: 10.18 },
  OR: { electricCentsPerKwh: 11.24, gasDollarsPerMcf: 11.82 },
  PA: { electricCentsPerKwh: 11.65, gasDollarsPerMcf: 10.94 },
  RI: { electricCentsPerKwh: 21.18, gasDollarsPerMcf: 15.62 },
  SC: { electricCentsPerKwh: 11.72, gasDollarsPerMcf: 12.14 },
  SD: { electricCentsPerKwh: 10.48, gasDollarsPerMcf: 8.18 },
  TN: { electricCentsPerKwh: 12.08, gasDollarsPerMcf: 10.62 },
  TX: { electricCentsPerKwh: 9.18, gasDollarsPerMcf: 8.64 },
  UT: { electricCentsPerKwh: 9.36, gasDollarsPerMcf: 9.24 },
  VT: { electricCentsPerKwh: 18.42, gasDollarsPerMcf: 12.34 },
  VA: { electricCentsPerKwh: 10.42, gasDollarsPerMcf: 11.58 },
  WA: { electricCentsPerKwh: 10.34, gasDollarsPerMcf: 12.46 },
  WV: { electricCentsPerKwh: 11.62, gasDollarsPerMcf: 10.22 },
  WI: { electricCentsPerKwh: 12.74, gasDollarsPerMcf: 8.86 },
  WY: { electricCentsPerKwh: 10.28, gasDollarsPerMcf: 9.68 },
};

export function getEiaStateBaseline(state: UsStateCode): EiaStateBaselineRecord & {
  period: string;
} {
  const row = EIA_STATE_COMMERCIAL_BASELINES[state];
  return {
    electricCentsPerKwh: row.electricCentsPerKwh,
    gasDollarsPerMcf: row.gasDollarsPerMcf,
    period: EIA_PUBLISHED_BASELINE_PERIOD,
  };
}
