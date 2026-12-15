/**
 * Unit tests for the free public data sources behind valuations and the deal dossier:
 * Census trade-area rings, Census geography, HUD FMR, FEMA flood zones, FHWA traffic
 * counts and Google drive time. No network: every call uses a stub fetch.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  aggregateRing,
  haversineMiles,
  interpolateMedianIncome,
  parseAcsBlockGroupTable,
  parseAcsNumber,
  TRADE_AREA_ACS_VARIABLES,
} from './tradeAreaDemographics.ts';
import { parseCensusGeographyResponse } from './censusGeography.ts';
import { buildHudFmrEntityId, parseHudFmrResponse } from './hudFmrService.ts';
import {
  buildFloodZoneData,
  classifyFloodZone,
  clearFloodZoneCache,
  fetchFemaFloodZone,
} from './femaFloodZone.ts';
import {
  clearTrafficCountCaches,
  distanceToPolylineFeet,
  fetchTrafficCounts,
  parseHpmsCatalog,
  summarizeTrafficSegments,
} from './trafficCounts.ts';
import { fetchDriveTime } from './driveTime.ts';
import { bearingDegrees, buildStateEnergyRates } from '../dossier-recon.ts';

// ------------------------------------------------------------------
// Census trade area
// ------------------------------------------------------------------

/** 16 B19001 brackets (002..017) with all households in one bracket. */
function oneBracket(index: number, count: number): number[] {
  return Array.from({ length: 16 }, (_, i) => (i === index ? count : 0));
}

test('interpolateMedianIncome interpolates linearly inside the median bracket', () => {
  // All 100 households in $50k-$60k: the median sits halfway, $55,000
  assert.deepEqual(interpolateMedianIncome(oneBracket(9, 100)), { median: 55_000, topCoded: false });
  // 25 under $10k, 75 in $75k-$100k: half = 50, 25 into a 75-household bracket = 1/3 of $25k
  const mixed = oneBracket(0, 25);
  mixed[11] = 75;
  assert.deepEqual(interpolateMedianIncome(mixed), { median: 83_333, topCoded: false });
  // Median in the open-ended $200k+ bracket is reported as top-coded at $200k
  assert.deepEqual(interpolateMedianIncome(oneBracket(15, 10)), { median: 200_000, topCoded: true });
  assert.deepEqual(interpolateMedianIncome([]), { median: null, topCoded: false });
});

test('parseAcsNumber turns ACS annotation sentinels into null', () => {
  assert.equal(parseAcsNumber('1234'), 1234);
  assert.equal(parseAcsNumber('-666666666'), null);
  assert.equal(parseAcsNumber(null), null);
  assert.equal(parseAcsNumber('abc'), null);
});

test('parseAcsBlockGroupTable builds 12-digit GEOIDs and skips malformed rows', () => {
  const header = [...TRADE_AREA_ACS_VARIABLES, 'state', 'county', 'tract', 'block group'];
  const row = (tract: string, bg: string, pop: string) => [
    ...TRADE_AREA_ACS_VARIABLES.map((v) => (v === 'B01003_001E' ? pop : '0')),
    '48',
    '113',
    tract,
    bg,
  ];
  const table = parseAcsBlockGroupTable([header, row('001800', '1', '1500'), row('BAD', '2', '9')]);
  assert.equal(table.size, 1);
  assert.equal(table.get('481130018001')?.B01003_001E, 1500);
  assert.equal(parseAcsBlockGroupTable('not a table').size, 0);
});

test('aggregateRing sums counts, combines MOEs in quadrature and weights rent by renters', () => {
  const point = (geoid: string) => ({ geoid, lat: 32.8, lng: -96.8, landAreaSqMeters: 2_589_988.110336 / 2 });
  const brackets = (n: number) => Object.fromEntries(oneBracket(9, n).map((c, i) => [`B19001_0${String(i + 2).padStart(2, '0')}E`, c]));
  const ring = aggregateRing(1, [
    {
      point: point('481130018001'),
      values: {
        B01003_001E: 3000, B01003_001M: 300, B25003_001E: 1200, B25003_002E: 300, B25003_003E: 900,
        B25003_003M: 120, B25008_001E: 2400, B25024_001E: 1300, B25024_008E: 800, B25024_009E: 100,
        B25044_009E: 900, B25044_010E: 90, B25064_001E: 1500, ...brackets(1200),
      },
    },
    {
      point: point('481130018002'),
      values: {
        B01003_001E: 1000, B01003_001M: 400, B25003_001E: 400, B25003_002E: 300, B25003_003E: 100,
        B25003_003M: 50, B25008_001E: 1000, B25024_001E: 420, B25024_006E: 20,
        B25044_009E: 100, B25044_010E: 10, B25064_001E: 2500, ...brackets(400),
      },
    },
  ]);
  assert.equal(ring.population, 4000);
  assert.equal(ring.populationMoe, 500); // sqrt(300^2 + 400^2)
  assert.equal(ring.households, 1600);
  assert.equal(ring.renterHouseholds, 1000);
  assert.equal(ring.renterOccupiedPct, 62.5);
  assert.equal(ring.housingUnits, 1720);
  assert.equal(ring.multifamily5PlusPct, 53.5); // (800 + 100 + 20) / 1720
  assert.equal(ring.renterNoVehiclePct, 10);
  assert.equal(ring.avgHouseholdSize, 2.13); // 3400 / 1600
  assert.equal(ring.renterWeightedMedianGrossRent, 1600); // (1500*900 + 2500*100) / 1000
  assert.equal(ring.medianHouseholdIncome, 55_000);
  assert.equal(ring.landAreaSqMi, 1);
  assert.equal(ring.populationPerSqMi, 4000);
});

test('haversineMiles measures a known distance', () => {
  // One degree of latitude on a 3,958.76-mile-radius Earth is 2 * pi * R / 360 = 69.09 miles
  const miles = haversineMiles(32, -96, 33, -96);
  assert.ok(Math.abs(miles - 69.09) < 0.01, `got ${miles}`);
});

// ------------------------------------------------------------------
// Census geography
// ------------------------------------------------------------------

test('parseCensusGeographyResponse derives the block group from the 2020 block GEOID', () => {
  const geo = parseCensusGeographyResponse({
    result: {
      geographies: {
        Counties: [{ STATE: '48', COUNTY: '113', NAME: 'Dallas County' }],
        'Census Tracts': [{ STATE: '48', COUNTY: '113', TRACT: '000405', GEOID: '48113000405' }],
        '2020 Census Blocks': [{ GEOID: '481130004052007' }],
        'Incorporated Places': [{ NAME: 'Dallas city' }],
      },
    },
  });
  assert.ok(geo);
  assert.equal(geo.stateFips, '48');
  assert.equal(geo.countyFips, '113');
  assert.equal(geo.countyName, 'Dallas County');
  assert.equal(geo.tractGeoid, '48113000405');
  assert.equal(geo.blockGroupGeoid, '481130004052');
  assert.equal(geo.placeName, 'Dallas city');
  // Layers were not requested in this fixture, so a missing Urban Areas row proves nothing
  assert.equal(geo.inCensusUrbanArea, null);
  assert.equal(parseCensusGeographyResponse({ result: { geographies: {} } }), null);
});

test('parseCensusGeographyResponse flags points inside and outside 2020 Census urban areas', () => {
  const base = {
    Counties: [{ STATE: '05', COUNTY: '101', NAME: 'Newton County' }],
    'Census Tracts': [{ STATE: '05', COUNTY: '101', TRACT: '180200', GEOID: '05101180200' }],
    'Census Block Groups': [{ GEOID: '051011802002' }],
  };
  const rural = parseCensusGeographyResponse({ result: { geographies: base } }, { urbanAreasRequested: true });
  assert.equal(rural?.inCensusUrbanArea, false);
  assert.equal(rural?.urbanAreaName, null);
  assert.equal(rural?.blockGroupGeoid, '051011802002');

  const urban = parseCensusGeographyResponse(
    {
      result: {
        geographies: { ...base, 'Urban Areas': [{ NAME: 'Fayetteville--Springdale--Rogers, AR Urban Area' }] },
      },
    },
    { urbanAreasRequested: true }
  );
  assert.equal(urban?.inCensusUrbanArea, true);
  assert.equal(urban?.urbanAreaName, 'Fayetteville--Springdale--Rogers, AR Urban Area');
});

// ------------------------------------------------------------------
// HUD Fair Market Rents
// ------------------------------------------------------------------

test('buildHudFmrEntityId uses county codes, and town codes in New England', () => {
  assert.equal(buildHudFmrEntityId('48', '113'), '4811399999');
  // Massachusetts (25) FMRs are published by town
  assert.equal(buildHudFmrEntityId('25', '017', '07000'), '2501707000');
  // A non-New England state ignores the town code
  assert.equal(buildHudFmrEntityId('48', '113', '90000'), '4811399999');
  assert.equal(buildHudFmrEntityId('4', '113'), null);
});

test('parseHudFmrResponse prefers the subject ZIP row in a Small Area FMR area', () => {
  const json = {
    data: {
      metro_name: 'Dallas, TX HUD Metro FMR Area',
      year: '2026',
      basicdata: [
        { zip_code: 'MSA level', 'One-Bedroom': 1500, 'Two-Bedroom': 1800 },
        { zip_code: '75235', Efficiency: 1300, 'One-Bedroom': 1480, 'Two-Bedroom': 1760 },
      ],
    },
  };
  const zip = parseHudFmrResponse(json, '4811399999', '75235');
  assert.equal(zip?.areaType, 'small_area_zip');
  assert.equal(zip?.twoBr, 1760);
  assert.equal(zip?.areaTwoBr, 1800);
  assert.equal(zip?.fiscalYear, '2026');
  // A ZIP outside the table falls back to the metro-wide row
  const area = parseHudFmrResponse(json, '4811399999', '99999');
  assert.equal(area?.areaType, 'metro');
  assert.equal(area?.twoBr, 1800);
});

test('parseHudFmrResponse reads county and New England town objects', () => {
  const county = parseHudFmrResponse(
    { data: { county_name: 'Benton County', metro_status: '0', basicdata: { 'One-Bedroom': 820, 'Two-Bedroom': 1010, year: '2026' } } },
    '0500799999',
    null
  );
  assert.equal(county?.areaType, 'county');
  assert.equal(county?.areaName, 'Benton County');
  assert.equal(county?.twoBr, 1010);
  const town = parseHudFmrResponse(
    { data: { town_name: 'Cambridge city', county_name: 'Middlesex County', basicdata: { 'Two-Bedroom': 3100 } } },
    '2501711000',
    null
  );
  assert.equal(town?.areaType, 'town');
  assert.equal(town?.areaName, 'Cambridge city, Middlesex County');
  assert.equal(parseHudFmrResponse({ data: { basicdata: {} } }, 'x', null), null);
});

// ------------------------------------------------------------------
// FEMA flood zones
// ------------------------------------------------------------------

test('classifyFloodZone maps FEMA zones to risk levels', () => {
  assert.equal(classifyFloodZone('AE', null, 'T'), 'high');
  assert.equal(classifyFloodZone('A', null, null), 'high');
  assert.equal(classifyFloodZone('VE', null, 'T'), 'coastal_high');
  assert.equal(classifyFloodZone('X', '0.2 PCT ANNUAL CHANCE FLOOD HAZARD', 'F'), 'moderate');
  assert.equal(classifyFloodZone('X', 'AREA OF MINIMAL FLOOD HAZARD', 'F'), 'minimal');
  assert.equal(classifyFloodZone('D', null, 'F'), 'undetermined');
  assert.equal(classifyFloodZone(null, null, null), 'unmapped');
});

test('buildFloodZoneData lets the highest-risk polygon govern and reads the FIRM panel', () => {
  const data = buildFloodZoneData(
    [
      { FLD_ZONE: 'X', ZONE_SUBTY: 'AREA OF MINIMAL FLOOD HAZARD', SFHA_TF: 'F', STATIC_BFE: -9999, DFIRM_ID: '48113C' },
      { FLD_ZONE: 'AE', ZONE_SUBTY: null, SFHA_TF: 'T', STATIC_BFE: 412.5, DFIRM_ID: '48113C' },
    ],
    [{ FIRM_PAN: '48113C0345J', EFF_DATE: 998524800000, DFIRM_ID: '48113C' }],
    '100 Main St, Dallas, TX 75201',
    '2026-12-14T00:00:00.000Z'
  );
  assert.equal(data.floodZone, 'AE');
  assert.equal(data.inSpecialFloodHazardArea, true);
  assert.equal(data.riskLevel, 'high');
  assert.equal(data.baseFloodElevationFt, 412.5);
  assert.equal(data.firmPanel, '48113C0345J');
  assert.equal(data.firmEffectiveDate, '2001-08-23');
  assert.match(data.lenderNote, /13 CFR 120\.170/);
  assert.ok(data.femaMapUrl.startsWith('https://msc.fema.gov/portal/search?AddressQuery='));

  const unmapped = buildFloodZoneData([], [], '1 Rural Rd', '2026-12-14T00:00:00.000Z');
  assert.equal(unmapped.riskLevel, 'unmapped');
  assert.equal(unmapped.inSpecialFloodHazardArea, null);
});

test('fetchFemaFloodZone retries once, then caches; a dead service throws instead of guessing', async () => {
  clearFloodZoneCache();
  let zoneCalls = 0;
  const flaky: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/MapServer/28/query')) {
      zoneCalls += 1;
      if (zoneCalls === 1) throw new Error('socket hang up');
      return new Response(JSON.stringify({ features: [{ attributes: { FLD_ZONE: 'X', ZONE_SUBTY: 'AREA OF MINIMAL FLOOD HAZARD', SFHA_TF: 'F' } }] }));
    }
    return new Response(JSON.stringify({ features: [{ attributes: { FIRM_PAN: '48113C0330J', EFF_DATE: 998524800000 } }] }));
  };
  const first = await fetchFemaFloodZone(32.8229, -96.8387, { fetchImpl: flaky });
  assert.equal(first.cached, false);
  assert.equal(first.data.floodZone, 'X');
  assert.equal(first.data.riskLevel, 'minimal');
  assert.equal(zoneCalls, 2);
  const second = await fetchFemaFloodZone(32.8229, -96.8387, { fetchImpl: flaky });
  assert.equal(second.cached, true);

  clearFloodZoneCache();
  const dead: typeof fetch = async () => new Response('Service Unavailable', { status: 503 });
  await assert.rejects(() => fetchFemaFloodZone(32.8229, -96.8387, { fetchImpl: dead }), /HTTP 503/);
});

// ------------------------------------------------------------------
// FHWA traffic counts
// ------------------------------------------------------------------

test('parseHpmsCatalog keeps the newest full HPMS service per state, any name case', () => {
  const byState = parseHpmsCatalog({
    services: [
      { name: 'Hosted/HPMS_FULL_TX_2024', type: 'FeatureServer' },
      { name: 'Hosted/HPMS_FULL_TX_2025', type: 'FeatureServer' },
      { name: 'Hosted/HPMS_Full_CA_2019', type: 'FeatureServer' },
      { name: 'Hosted/HPMS_TX_GeoIntersections_2019', type: 'FeatureServer' },
    ],
  });
  assert.deepEqual(byState.get('TX'), { service: 'HPMS_FULL_TX_2025', year: 2025 });
  assert.deepEqual(byState.get('CA'), { service: 'HPMS_Full_CA_2019', year: 2019 });
  assert.equal(byState.size, 2);
});

test('distanceToPolylineFeet measures to the closest point on a segment', () => {
  // A north-south road 0.001 degrees of longitude east of the site
  const lat = 32.8;
  const lng = -96.8;
  const feet = distanceToPolylineFeet(lat, lng, [[[lng + 0.001, lat - 0.01], [lng + 0.001, lat + 0.01]]]);
  const expected = 0.001 * 364_000 * Math.cos((lat * Math.PI) / 180);
  assert.ok(Math.abs(feet - expected) < 1, `got ${feet}, expected ${expected}`);
});

test('summarizeTrafficSegments dedupes split segments and picks the busiest road by radius', () => {
  const lat = 32.8;
  const lng = -96.8;
  const ft = (f: number) => f / (364_000 * Math.cos((lat * Math.PI) / 180));
  const road = (dxFeet: number) => ({ paths: [[[lng + ft(dxFeet), lat - 0.01], [lng + ft(dxFeet), lat + 0.01]]] });
  const data = summarizeTrafficSegments(
    [
      { attributes: { route_id: 'A', aadt: 18_000, f_system: 4, through_lanes: 4 }, geometry: road(120) },
      { attributes: { route_id: 'A', aadt: 18_000, f_system: 4, through_lanes: 4 }, geometry: road(200) },
      { attributes: { route_id: 'B', aadt: 42_000, f_system: 3, through_lanes: 6 }, geometry: road(900) },
      { attributes: { route_id: 'C', aadt: 0, f_system: 7 }, geometry: road(40) },
      { attributes: { route_id: 'D', aadt: 90_000, f_system: 1 }, geometry: road(5000) },
    ],
    lat,
    lng,
    'TX',
    2025,
    '2026-12-14T00:00:00.000Z'
  );
  assert.equal(data.countedSegmentsWithinQuarterMile, 2);
  assert.equal(data.nearestCountedRoad?.aadt, 18_000);
  assert.equal(data.nearestCountedRoad?.distanceFeet, 120);
  assert.equal(data.nearestCountedRoad?.functionalClassLabel, 'Minor arterial');
  assert.equal(data.busiestWithin500Ft?.aadt, 18_000);
  assert.equal(data.busiestWithinQuarterMile?.aadt, 42_000);
  assert.equal(data.dataYear, 2025);
});

test('fetchTrafficCounts resolves the state service from the catalog and fails loud when missing', async () => {
  clearTrafficCountCaches();
  const urls: string[] = [];
  const stub: typeof fetch = async (input) => {
    const url = String(input);
    urls.push(url);
    if (url.endsWith('/Hosted?f=json')) {
      return new Response(JSON.stringify({ services: [{ name: 'Hosted/HPMS_FULL_TX_2025', type: 'FeatureServer' }] }));
    }
    return new Response(
      JSON.stringify({
        features: [
          {
            attributes: { route_id: 'A', aadt: 25_000, f_system: 3, through_lanes: 6 },
            geometry: { paths: [[[-96.7995, 32.79], [-96.7995, 32.81]]] },
          },
        ],
      })
    );
  };
  const res = await fetchTrafficCounts(32.8, -96.8, 'tx', { fetchImpl: stub });
  assert.equal(res.data.stateCode, 'TX');
  assert.equal(res.data.busiestWithinQuarterMile?.aadt, 25_000);
  assert.ok(urls.some((u) => u.includes('/HPMS_FULL_TX_2025/FeatureServer/0/query')));
  await assert.rejects(() => fetchTrafficCounts(32.8, -96.8, 'ZZ', { fetchImpl: stub }), /no HPMS road inventory/);
});

// ------------------------------------------------------------------
// Drive time
// ------------------------------------------------------------------

test('fetchDriveTime uses Routes API first and falls back to Distance Matrix per key', async () => {
  const origin = { lat: 32.8, lng: -96.8 };
  const dest = { lat: 32.81, lng: -96.79 };

  const routesOk: typeof fetch = async (input) => {
    if (String(input).includes('routes.googleapis.com')) {
      return new Response(JSON.stringify({ routes: [{ duration: '425s', distanceMeters: 3219 }] }));
    }
    throw new Error('should not reach Distance Matrix');
  };
  assert.deepEqual(await fetchDriveTime(origin, dest, ['k1'], routesOk), {
    driveMinutes: 7,
    driveMiles: 2,
    live: true,
    provider: 'routes_api',
  });

  const matrixOnly: typeof fetch = async (input) => {
    if (String(input).includes('routes.googleapis.com')) return new Response('denied', { status: 403 });
    return new Response(
      JSON.stringify({ status: 'OK', rows: [{ elements: [{ status: 'OK', duration: { value: 600 }, distance: { value: 4828 } }] }] })
    );
  };
  const viaMatrix = await fetchDriveTime(origin, dest, ['k1'], matrixOnly);
  assert.equal(viaMatrix.provider, 'distance_matrix');
  assert.equal(viaMatrix.driveMinutes, 10);
  assert.equal(viaMatrix.driveMiles, 3);

  const nothing: typeof fetch = async () => new Response('denied', { status: 403 });
  assert.equal((await fetchDriveTime(origin, dest, ['k1', 'k2'], nothing)).live, false);
  assert.equal((await fetchDriveTime(origin, dest, [], nothing)).live, false);
});

test('bearingDegrees points Street View from the panorama to the property', () => {
  assert.ok(Math.abs(bearingDegrees(32.8, -96.8, 32.81, -96.8) - 0) < 0.5); // due north
  assert.ok(Math.abs(bearingDegrees(32.8, -96.8, 32.8, -96.79) - 90) < 0.5); // due east
  assert.ok(Math.abs(bearingDegrees(32.8, -96.8, 32.79, -96.8) - 180) < 0.5); // due south
  assert.ok(Math.abs(bearingDegrees(32.8, -96.8, 32.8, -96.81) - 270) < 0.5); // due west
});

test('buildStateEnergyRates keeps each live EIA metric when only one feed answered', () => {
  const partial = buildStateEnergyRates('TX', {
    electricCentsPerKwh: 10.42,
    gasDollarsPerMcf: 8.64,
    period: '2026-09',
    electricPeriod: '2026-09',
    source: 'eia_partial_live',
    electricSource: 'eia_live',
    gasSource: 'eia_published_baseline',
  });
  assert.equal(partial?.electricCentsPerKwh, 10.42);
  assert.equal(partial?.period, '2026-09');
  assert.equal(partial?.source, 'eia_partial_live');
  assert.equal(partial?.electricSource, 'eia_api');
  assert.equal(partial?.gasSource, 'eia_published_baseline');

  const full = buildStateEnergyRates('TX', {
    electricCentsPerKwh: 10.42,
    gasDollarsPerMcf: 7.9,
    period: '2026-09',
    source: 'eia_live',
  });
  assert.equal(full?.source, 'eia_live');
  assert.equal(full?.gasDollarsPerMcf, 7.9);

  const baseline = buildStateEnergyRates('TX', null);
  assert.equal(baseline?.source, 'eia_published_baseline');
  assert.equal(baseline?.electricCentsPerKwh, 9.18);
  assert.equal(buildStateEnergyRates('ZZ', null), null);
});
