import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bucketCompetitorsByRadius,
  computeEnrichedCleanbiGrade,
  haversineMiles,
  isLikelyLaundromat,
  resolveMapsApiKeyCandidates,
  runLiveCleanbiLookup,
} from './cleanbi-maps.ts';
import { evaluateAddressFreeGrade } from '../src/engines/cleanbi-free-grade.ts';

test('haversineMiles calculates accurate statute mile distances', () => {
  // Dallas downtown to roughly 1 mile north
  const d = haversineMiles(32.7767, -96.797, 32.7912, -96.797);
  assert.ok(d > 0.95 && d < 1.05, `Expected ~1.0 mile, got ${d}`);
  assert.equal(haversineMiles(32.7767, -96.797, 32.7767, -96.797), 0);
});

test('isLikelyLaundromat excludes carpet, gutter, insulation, dry-cleaner-only, and janitorial contractors', () => {
  assert.equal(isLikelyLaundromat('Midtown Coin Laundry'), true);
  assert.equal(isLikelyLaundromat('Washateria Express & Wash-Dry-Fold'), true);
  assert.equal(isLikelyLaundromat('Bluegrass Laundromat & Dry Cleaning'), true);
  assert.equal(isLikelyLaundromat('Prestige Dry Cleaners'), false);
  assert.equal(isLikelyLaundromat('Apex Tailors & Alterations'), false);
  assert.equal(isLikelyLaundromat('Cintas Uniform Rental'), false);
  assert.equal(isLikelyLaundromat('Gold Star Carpet Service'), false);
  assert.equal(isLikelyLaundromat('Sunset Gutter Cleaning Dallas'), false);
  assert.equal(isLikelyLaundromat('Dallas PrairieShield Insulation Contractor'), false);
  assert.equal(isLikelyLaundromat('Texas Cleaning Services'), false);
});

test('bucketCompetitorsByRadius sorts by distance, excludes subject store itself + closed/non-laundromat/out-of-range, and counts 1/3/5 mi', () => {
  const origin = { lat: 32.7767, lng: -96.797 };
  const rawPlaces = [
    {
      id: 'p-self',
      displayName: { text: 'Subject Store Coin Laundry' },
      formattedAddress: '100 Subject Blvd, Dallas, TX',
      location: { latitude: 32.7768, longitude: -96.797 }, // ~0.01 mi — subject property itself!
      rating: 4.8,
      userRatingCount: 150,
      businessStatus: 'OPERATIONAL',
    },
    {
      id: 'p-3mi',
      displayName: { text: 'Midtown Coin Laundry' },
      formattedAddress: '100 Main St, Dallas, TX',
      location: { latitude: 32.812, longitude: -96.797 }, // ~2.44 mi
      rating: 4.3,
      userRatingCount: 112,
      businessStatus: 'OPERATIONAL',
    },
    {
      id: 'p-1mi',
      displayName: { text: 'Oak Express Wash' },
      formattedAddress: '500 Oak Ave, Dallas, TX',
      location: { latitude: 32.785, longitude: -96.797 }, // ~0.57 mi
      rating: 4.7,
      userRatingCount: 84,
      businessStatus: 'OPERATIONAL',
    },
    {
      id: 'p-carpet',
      displayName: { text: 'Gold Star Carpet Service' },
      formattedAddress: '200 Elm St, Dallas, TX',
      location: { latitude: 32.779, longitude: -96.797 },
      businessStatus: 'OPERATIONAL',
    },
    {
      id: 'p-5mi',
      displayName: { text: 'Northside Suds' },
      formattedAddress: '900 North St, Dallas, TX',
      location: { latitude: 32.842, longitude: -96.797 }, // ~4.51 mi
      rating: 3.9,
      userRatingCount: 42,
      businessStatus: 'OPERATIONAL',
    },
    {
      id: 'p-closed',
      displayName: { text: 'Old Closed Mat' },
      formattedAddress: '10 Closed St, Dallas, TX',
      location: { latitude: 32.778, longitude: -96.797 },
      businessStatus: 'CLOSED_PERMANENTLY',
    },
    {
      id: 'p-too-far',
      displayName: { text: 'Far Away Wash' },
      formattedAddress: '999 Far Rd, Plano, TX',
      location: { latitude: 32.95, longitude: -96.797 }, // >11 mi
      businessStatus: 'OPERATIONAL',
    },
  ];

  const { competitors, radiusCounts } = bucketCompetitorsByRadius(origin, rawPlaces, {
    subjectAddress: '100 Subject Blvd, Dallas, TX',
  });
  assert.equal(competitors.length, 3);
  assert.equal(competitors[0].placeId, 'p-1mi');
  assert.equal(competitors[1].placeId, 'p-3mi');
  assert.equal(competitors[2].placeId, 'p-5mi');
  assert.deepEqual(radiusCounts, {
    within1Mile: 1,
    within3Miles: 2,
    within5Miles: 3,
  });
});

test('runLiveCleanbiLookup fails cleanly with transparent fallback when API key is missing', async () => {
  const result = await runLiveCleanbiLookup('410 Oak Ave, Dallas, TX 75201', '');
  assert.equal(result.enrichmentMode, 'fallback_no_key');
  assert.equal(result.coordinates, null);
  assert.equal(result.competitors.length, 0);
  assert.equal(result.radiusCounts, null);
  assert.match(result.statusMessage, /GOOGLE_MAPS_API_KEY/);
  assert.ok(result.gradeResult.score >= 58 && result.gradeResult.score <= 94);
});

test('runLiveCleanbiLookup executes geocoding + Places API (New) Text Search and enriches CLEANBI grade', async () => {
  const calls: Array<{ url: string; method: string; fieldMask?: string; body?: string }> = [];
  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({
      url,
      method: init?.method || 'GET',
      fieldMask: headers['X-Goog-FieldMask'],
      body: typeof init?.body === 'string' ? init.body : undefined,
    });

    if (url.includes('maps.googleapis.com/maps/api/geocode/json')) {
      return new Response(
        JSON.stringify({
          status: 'OK',
          results: [
            {
              formatted_address: '410 Oak Ave, Dallas, TX 75201, USA',
              geometry: { location: { lat: 32.7815, lng: -96.7995 } },
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (url.includes('places.googleapis.com/v1/places:searchText')) {
      return new Response(
        JSON.stringify({
          places: [
            {
              id: 'place_1',
              displayName: { text: 'Dallas Spin & Fold Laundromat' },
              formattedAddress: '455 Oak Ave, Dallas, TX 75201',
              location: { latitude: 32.785, longitude: -96.7995 },
              rating: 4.5,
              userRatingCount: 95,
              businessStatus: 'OPERATIONAL',
            },
            {
              id: 'place_noise',
              displayName: { text: 'Sunset Gutter Cleaning Dallas' },
              formattedAddress: '460 Oak Ave, Dallas, TX 75201',
              location: { latitude: 32.784, longitude: -96.7995 },
              rating: 4.9,
              userRatingCount: 120,
              businessStatus: 'OPERATIONAL',
            },
          ],
        }),
        { status: 200 }
      );
    }

    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  const result = await runLiveCleanbiLookup(
    '410 Oak Ave, Dallas, TX',
    'test-key-123',
    mockFetch
  );

  assert.equal(result.enrichmentMode, 'live_google_maps');
  assert.equal(result.formattedAddress, '410 Oak Ave, Dallas, TX 75201, USA');
  assert.deepEqual(result.coordinates, { lat: 32.7815, lng: -96.7995 });
  assert.deepEqual(result.radiusCounts, {
    within1Mile: 1,
    within3Miles: 1,
    within5Miles: 1,
  });
  assert.equal(result.competitors.length, 1);
  assert.equal(result.competitors[0].name, 'Dallas Spin & Fold Laundromat');
  assert.ok(result.gradeResult.verifyNext.some((v) => v.includes('Dallas Spin & Fold Laundromat')));
  const googleCalls = calls.filter((c) => /googleapis\.com/.test(c.url));
  assert.equal(googleCalls.length, 2);
  assert.ok(googleCalls[1].url.includes('places:searchText'));
  assert.ok(googleCalls[1].fieldMask?.includes('places.displayName'));
  assert.ok(googleCalls[1].fieldMask?.includes('places.pureServiceAreaBusiness'));
  assert.ok(googleCalls[1].fieldMask?.includes('nextPageToken'));
  const placesBody = JSON.parse(googleCalls[1].body ?? '{}');
  assert.equal(placesBody.textQuery, 'laundromat');
  assert.equal(placesBody.pageSize, 20);
  assert.equal(placesBody.rankPreference, 'DISTANCE');
  assert.ok(placesBody.locationRestriction?.rectangle, 'restricts results to a box around the 5-mile circle');
  // The free Census Geocoder resolves county/tract/block group for the point (no key)
  assert.ok(calls.some((c) => c.url.includes('geocoding.geo.census.gov/geocoder/geographies/coordinates')));
  assert.equal(result.competitorScan?.pagesFetched, 1);
  assert.equal(result.competitorScan?.capped, false);
});

test('computeEnrichedCleanbiGrade penalizes hyper-saturated 1-mile markets vs low-saturation markets', () => {
  const base = evaluateAddressFreeGrade('100 Test St, Austin, TX 78701');
  const lowSat = computeEnrichedCleanbiGrade(
    '100 Test St, Austin, TX 78701',
    base,
    { within1Mile: 1, within3Miles: 2, within5Miles: 4 },
    []
  );
  const highSat = computeEnrichedCleanbiGrade(
    '100 Test St, Austin, TX 78701',
    base,
    { within1Mile: 6, within3Miles: 12, within5Miles: 18 },
    []
  );
  assert.ok(lowSat.score > highSat.score);
  // A competitor scan alone does not make state-average renter % and income address-specific
  assert.equal(lowSat.dataBasis, 'state_benchmark');
});

test('resolveMapsApiKeyCandidates prioritizes VITE_GOOGLE_MAPS_API_KEY and deduplicates', () => {
  assert.deepEqual(
    resolveMapsApiKeyCandidates({
      VITE_GOOGLE_MAPS_API_KEY: 'new-vite-key',
      GOOGLE_MAPS_API_KEY: 'old-server-key',
    }),
    ['new-vite-key', 'old-server-key']
  );
  assert.deepEqual(
    resolveMapsApiKeyCandidates({
      VITE_GOOGLE_MAPS_API_KEY: 'same-key',
      GOOGLE_MAPS_API_KEY: 'same-key',
    }),
    ['same-key']
  );
});

test('runLiveCleanbiLookup falls back across Maps keys on REQUEST_DENIED and integrates live Census ACS data', async () => {
  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;

    if (url.includes('maps.googleapis.com/maps/api/geocode/json')) {
      if (url.includes('key=dead-key')) {
        return new Response(
          JSON.stringify({
            status: 'REQUEST_DENIED',
            error_message: 'Google has disabled the use of APIs from this API project.',
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          status: 'OK',
          results: [
            {
              formatted_address: '2100 Ross Ave, Dallas, TX 75201, USA',
              geometry: { location: { lat: 32.7859, lng: -96.7989 } },
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (url.includes('places.googleapis.com/v1/places:searchText')) {
      if (headers['X-Goog-Api-Key'] === 'dead-key') {
        return new Response(JSON.stringify({ error: { message: 'API disabled' } }), { status: 403 });
      }
      return new Response(
        JSON.stringify({
          places: [
            {
              id: 'p1',
              displayName: { text: 'Downtown Wash House' },
              formattedAddress: '2000 Bryan St, Dallas, TX 75201',
              location: { latitude: 32.783, lng: -96.798, longitude: -96.798 },
              rating: 4.4,
              userRatingCount: 70,
              businessStatus: 'OPERATIONAL',
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (url.includes('geocoding.geo.census.gov/geocoder/geographies/coordinates')) {
      return new Response(
        JSON.stringify({
          result: {
            geographies: {
              'Census Tracts': [
                { STATE: '48', COUNTY: '113', TRACT: '002100', GEOID: '48113002100' },
              ],
            },
          },
        }),
        { status: 200 }
      );
    }

    if (url.includes('api.census.gov/data/2023/acs/acs5')) {
      return new Response(
        JSON.stringify([
          ['B25003_001E', 'B25003_003E', 'B19013_001E', 'B25010_001E'],
          ['2000', '1600', '62000', '1.85'],
        ]),
        { status: 200 }
      );
    }

    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  const result = await runLiveCleanbiLookup('2100 Ross Ave, Dallas, TX 75201', {
    apiKeys: ['dead-key', 'working-key'],
    censusApiKey: 'test-census-key',
    fetchImpl: mockFetch,
  });

  assert.equal(result.enrichmentMode, 'live_google_maps');
  assert.deepEqual(result.liveSources, { googleMaps: true, censusAcs: true });
  assert.equal(result.gradeResult.renterDensityPercent, 80);
  assert.equal(result.gradeResult.medianHouseholdIncome, 62000);
  assert.equal(result.censusDemographics?.tractFips, '48113002100');
  assert.equal(result.competitors.length, 1);
});

test('computeEnrichedCleanbiGrade marks income as state average when the ring has no ACS income', () => {
  const base = evaluateAddressFreeGrade('100 Test St, Austin, TX 78701');
  const ring = {
    radiusMiles: 1,
    blockGroupCount: 5,
    population: 9000,
    populationMoe: 600,
    households: 4000,
    renterHouseholds: 2600,
    renterHouseholdsMoe: 200,
    ownerHouseholds: 1400,
    renterOccupiedPct: 65,
    medianHouseholdIncome: null,
    medianHouseholdIncomeIsTopCoded: false,
    avgHouseholdSize: 2.1,
    housingUnits: 4300,
    multifamily5PlusPct: 60,
    renterNoVehiclePct: 9,
    renterWeightedMedianGrossRent: 1400,
    landAreaSqMi: 2,
    populationPerSqMi: 4500,
  };
  const graded = computeEnrichedCleanbiGrade('100 Test St, Austin, TX 78701', base, null, [], null, {
    source: 'census_acs_block_groups',
    acsYear: 2024,
    vintageLabel: 'ACS 2020-2024 5-Year',
    method: 'test',
    center: { lat: 30.27, lng: -97.74 },
    rings: [ring, { ...ring, radiusMiles: 3 }],
    subjectBlockGroupGeoid: null,
    subjectBlockGroupMedianIncome: null,
    countyFips: '48453',
    fetchedAt: '2026-12-14T00:00:00.000Z',
  });
  assert.equal(graded.renterIsLive, true);
  assert.equal(graded.renterDensityPercent, 65);
  assert.equal(graded.incomeIsLive, false);
  assert.equal(graded.medianHouseholdIncome, base.medianHouseholdIncome);
  assert.equal(graded.dataBasis, 'state_benchmark');
});
