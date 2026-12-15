import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCensusEnvelopeFromTradeArea,
  parseUsAddressParts,
  runLiveDealDossierRecon,
} from './dossier-recon.ts';
import {
  AADVANTAGE_DEXTER_QUOTE_URL,
  buildStrategistPrompt,
  generateDealStrategyWithGemini,
} from './dossier-strategist.ts';
import {
  DEFAULT_LIVE_CALL_INPUTS,
  evaluateLiveDealUnderwriting,
} from '../src/engines/dossier-underwriting.ts';
import { resetTradeAreaCaches, TRADE_AREA_ACS_VARIABLES } from './services/tradeAreaDemographics.ts';
import { clearCensusGeographyCache } from './services/censusGeography.ts';
import { clearHudFmrCache } from './services/hudFmrService.ts';
import { clearFloodZoneCache } from './services/femaFloodZone.ts';
import { clearTrafficCountCaches } from './services/trafficCounts.ts';

/** Builds a Census block-group table (the shape api.census.gov returns) for test mocks. */
function acsBlockGroupRows(
  groups: Array<{ tract: string; bg: string; values: Record<string, number> }>
): string[][] {
  const header = [...TRADE_AREA_ACS_VARIABLES, 'state', 'county', 'tract', 'block group'];
  const rows = groups.map((g) => [
    ...TRADE_AREA_ACS_VARIABLES.map((v) => String(g.values[v] ?? 0)),
    '48',
    '113',
    g.tract,
    g.bg,
  ]);
  return [header, ...rows];
}

test('parseUsAddressParts extracts street, city, state, and 5-digit ZIP cleanly', () => {
  const parsed = parseUsAddressParts('2100 Ross Ave, Dallas, TX 75201, USA');
  assert.equal(parsed.streetLine, '2100 Ross Ave');
  assert.equal(parsed.city, 'Dallas');
  assert.equal(parsed.state, 'TX');
  assert.equal(parsed.zipCode, '75201');
});

test('runLiveDealDossierRecon returns transparent not_configured badges when keys are omitted (never fabricates data)', async () => {
  const result = await runLiveDealDossierRecon('2100 Ross Ave, Dallas, TX 75201', {});
  assert.equal(result.cleanbi.enrichmentMode, 'fallback_no_key');
  assert.equal(result.solar.status, 'not_configured');
  assert.equal(result.solar.data, null);
  assert.equal(result.census.status, 'not_configured');
  assert.equal(result.census.data, null);
  assert.equal(result.hudSafmr.status, 'not_configured');
  assert.equal(result.walkScore.status, 'not_configured');
  assert.equal(result.utilityRates.status, 'not_configured');
  assert.equal(result.attomParcel.status, 'not_configured');
  assert.equal(result.perplexityResearch.status, 'not_configured');
});

test('runLiveDealDossierRecon aggregates live Google Maps, Solar, Census, HUD, Walk Score, Utility Rates, ATTOM, and Street View', async () => {
  const tinyPng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  resetTradeAreaCaches();
  clearCensusGeographyCache();
  clearHudFmrCache();
  clearFloodZoneCache();
  clearTrafficCountCaches();
  // No EIA key in this test: solar output is priced at the published EIA state baseline.
  const savedEiaKey = process.env.EIA_API_KEY;
  delete process.env.EIA_API_KEY;

  // Three block groups within 1 mile of the subject: 6,000 people, 3,000 households, 2,160 renters (72%).
  const blockGroupValues = {
    B01003_001E: 2000,
    B01003_001M: 210,
    B25003_001E: 1000,
    B25003_002E: 280,
    B25003_003E: 720,
    B25003_003M: 90,
    B25008_001E: 1900,
    B19001_001E: 1000,
    B19001_011E: 500,
    B19001_013E: 500,
    B19013_001E: 74500,
    B25024_001E: 1100,
    B25024_008E: 600,
    B25024_009E: 200,
    B25064_001E: 1890,
  };

  const mockFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.includes('maps.googleapis.com/maps/api/geocode/json')) {
      return new Response(
        JSON.stringify({
          status: 'OK',
          results: [
            {
              formatted_address: '2100 Ross Ave, Dallas, TX 75201, USA',
              geometry: { location: { lat: 32.7875, lng: -96.7985 } },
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
              id: 'laundry-1',
              displayName: { text: 'Ross Ave Coin Laundry' },
              formattedAddress: '2400 Ross Ave, Dallas, TX 75201',
              location: { latitude: 32.7901, longitude: -96.7942 },
              rating: 4.4,
              userRatingCount: 118,
              businessStatus: 'OPERATIONAL',
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (url.includes('streetview/metadata')) {
      return new Response(
        JSON.stringify({ status: 'OK', date: '2025-08', pano_id: 'pano_123' }),
        { status: 200 }
      );
    }

    if (url.includes('maps.googleapis.com/maps/api/streetview?')) {
      return new Response(tinyPng, {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      });
    }

    if (url.includes('maps.googleapis.com/maps/api/staticmap?')) {
      return new Response(tinyPng, {
        status: 200,
        headers: { 'content-type': 'image/png' },
      });
    }

    if (url.includes('solar.googleapis.com/v1/buildingInsights:findClosest')) {
      return new Response(
        JSON.stringify({
          imageryQuality: 'HIGH',
          imageryDate: { year: 2025, month: 6, day: 12 },
          solarPotential: {
            maxArrayPanelsCount: 92,
            maxArrayAreaMeters2: 160,
            wholeRoofStats: { areaMeters2: 320 },
            solarPanelConfigs: [{ yearlyEnergyDcKwh: 52000 }],
          },
        }),
        { status: 200 }
      );
    }

    if (url.includes('geocoding.geo.census.gov/geocoder/geographies/coordinates')) {
      return new Response(
        JSON.stringify({
          result: {
            geographies: {
              Counties: [{ STATE: '48', COUNTY: '113', NAME: 'Dallas County' }],
              'Census Tracts': [{ STATE: '48', COUNTY: '113', TRACT: '001800', GEOID: '48113001800' }],
              '2020 Census Blocks': [{ GEOID: '481130018001003' }],
            },
          },
        }),
        { status: 200 }
      );
    }

    // ACS vintage probe: 2024 is the newest published 5-year release in this test
    if (url.includes('/acs/acs5/variables/B01003_001E.json')) {
      return new Response(url.includes('/data/2024/') ? '{"name":"B01003_001E"}' : 'Not Found', {
        status: url.includes('/data/2024/') ? 200 : 404,
      });
    }

    if (url.includes('tigerweb.geo.census.gov') && url.includes('/MapServer/10/query')) {
      return new Response(
        JSON.stringify({
          features: [
            { attributes: { GEOID: '481130018001', INTPTLAT: '+32.7880', INTPTLON: '-096.7990', AREALAND: 400000 } },
            { attributes: { GEOID: '481130018002', INTPTLAT: '+32.7920', INTPTLON: '-096.7950', AREALAND: 450000 } },
            { attributes: { GEOID: '481130019001', INTPTLAT: '+32.7830', INTPTLON: '-096.8040', AREALAND: 500000 } },
          ],
        }),
        { status: 200 }
      );
    }

    if (url.includes('api.census.gov/data/2024/acs/acs5?')) {
      return new Response(
        JSON.stringify(
          acsBlockGroupRows([
            { tract: '001800', bg: '1', values: blockGroupValues },
            { tract: '001800', bg: '2', values: blockGroupValues },
            { tract: '001900', bg: '1', values: blockGroupValues },
          ])
        ),
        { status: 200 }
      );
    }

    if (url.includes('huduser.gov/hudapi/public/fmr')) {
      return new Response(
        JSON.stringify({
          data: {
            year: '2025',
            basicdata: [
              {
                zip_code: '75201',
                metro_name: 'Dallas, TX HUD Metro FMR Area',
                Efficiency: 1410,
                'One-Bedroom': 1590,
                'Two-Bedroom': 1920,
                'Three-Bedroom': 2480,
                'Four-Bedroom': 2910,
              },
            ],
          },
        }),
        { status: 200 }
      );
    }

    if (url.includes('hazards.fema.gov') && url.includes('/MapServer/28/query')) {
      return new Response(
        JSON.stringify({
          features: [{ attributes: { FLD_ZONE: 'AE', ZONE_SUBTY: null, SFHA_TF: 'T', STATIC_BFE: 418, DFIRM_ID: '48113C' } }],
        }),
        { status: 200 }
      );
    }

    if (url.includes('hazards.fema.gov') && url.includes('/MapServer/3/query')) {
      return new Response(
        JSON.stringify({ features: [{ attributes: { FIRM_PAN: '48113C0345J', EFF_DATE: 998524800000 } }] }),
        { status: 200 }
      );
    }

    if (url.startsWith('https://geo.dot.gov/server/rest/services/Hosted?')) {
      return new Response(
        JSON.stringify({ services: [{ name: 'Hosted/HPMS_FULL_TX_2025', type: 'FeatureServer' }] }),
        { status: 200 }
      );
    }

    if (url.includes('geo.dot.gov') && url.includes('/HPMS_FULL_TX_2025/FeatureServer/0/query')) {
      // Ross Ave runs east-west about 100 ft north of the subject
      return new Response(
        JSON.stringify({
          features: [
            {
              attributes: { route_id: 'ROSS', route_name: 'ROSS AVE', aadt: 21400, f_system: 4, through_lanes: 4 },
              geometry: { paths: [[[-96.81, 32.78778], [-96.79, 32.78778]]] },
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (url.includes('api.walkscore.com/score')) {
      return new Response(
        JSON.stringify({
          status: 1,
          walkscore: 84,
          description: 'Very Walkable',
          transit: { score: 71, description: 'Excellent Transit' },
          bike: { score: 66, description: 'Bikeable' },
        }),
        { status: 200 }
      );
    }

    if (url.includes('developer.nrel.gov/api/utility_rates/v3.json')) {
      return new Response(
        JSON.stringify({
          outputs: {
            utility_name: 'Oncor Electric Delivery',
            commercial: 0.125,
            residential: 0.148,
            industrial: 0.089,
          },
        }),
        { status: 200 }
      );
    }

    if (url.includes('api.gateway.attomdata.com')) {
      return new Response(
        JSON.stringify({
          property: [
            {
              identifier: { apn: '00-0254-0001' },
              summary: { proptype: 'RETAIL', yearbuilt: 1998 },
              building: { size: { bldgsize: 3600 } },
              lot: { lotsize2: 14500 },
              assessment: { assessed: { assdttlvalue: 820000 }, market: { mktttlvalue: 940000 } },
              sale: { amount: { saleamt: 790000 }, saleTransDate: '2021-04-15' },
            },
          ],
        }),
        { status: 200 }
      );
    }

    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  const recon = await runLiveDealDossierRecon(
    '2100 Ross Ave, Dallas, TX 75201',
    {
      googleMapsApiKey: 'test-maps-key',
      solarApiKey: 'test-solar-key',
      censusApiKey: 'test-census-key',
      hudApiKey: 'test-hud-key',
      walkScoreApiKey: 'test-walk-key',
      utilityRateApiKey: 'test-nrel-key',
      attomApiKey: 'test-attom-key',
    },
    { fetchImpl: mockFetch }
  );

  assert.equal(recon.cleanbi.enrichmentMode, 'live_google_maps');
  assert.equal(recon.streetView.status, 'live');
  assert.ok(recon.streetView.data?.imageDataUrl?.startsWith('data:image/jpeg;base64,'));
  assert.equal(recon.aerialView.status, 'live');
  assert.ok(recon.staticMapDataUrl?.startsWith('data:image/png;base64,'));
  assert.equal(recon.solar.status, 'live');
  assert.equal(recon.solar.data?.roofAreaSqFt, 3444);
  // 52,000 kWh DC x 0.85 DC-to-AC derate = 44,200 kWh AC, priced at the published EIA TX
  // commercial baseline (9.18 c/kWh): 44,200 x 0.0918 = $4,058/yr.
  assert.equal(recon.solar.data?.yearlyEnergyKwh, 44200);
  assert.equal(recon.solar.data?.estimatedAnnualUtilityOffsetUsd, 4058);
  assert.equal(recon.census.status, 'live');
  assert.equal(recon.census.data?.geography, '1_mile_ring');
  assert.equal(recon.census.data?.totalPopulation, 6000);
  assert.equal(recon.census.data?.renterOccupiedPercent, 72);
  assert.equal(recon.census.data?.datasetYear, 'ACS 2020-2024 5-Year');
  assert.equal(recon.hudSafmr.status, 'live');
  assert.equal(recon.hudSafmr.data?.twoBr, 1920);
  assert.equal(recon.hudSafmr.data?.areaType, 'small_area_zip');
  assert.equal(recon.walkScore.status, 'live');
  assert.equal(recon.walkScore.data?.walkScore, 84);
  assert.equal(recon.utilityRates.status, 'live');
  assert.equal(recon.utilityRates.data?.commercialElectricCentsKwh, 12.5);
  assert.equal(recon.attomParcel.status, 'live');
  assert.equal(recon.attomParcel.data?.buildingSqFt, 3600);
  assert.equal(recon.floodZone.status, 'live');
  assert.equal(recon.floodZone.data?.floodZone, 'AE');
  assert.equal(recon.floodZone.data?.inSpecialFloodHazardArea, true);
  assert.equal(recon.floodZone.data?.firmPanel, '48113C0345J');
  assert.equal(recon.trafficCounts.status, 'live');
  assert.equal(recon.trafficCounts.data?.busiestWithin500Ft?.aadt, 21400);
  assert.equal(recon.trafficCounts.data?.busiestWithin500Ft?.routeName, 'ROSS AVE');
  assert.match(recon.trafficCounts.message, /21,400 vehicles\/day on ROSS AVE/);
  assert.equal(recon.stateEnergyRates?.source, 'eia_published_baseline');
  assert.equal(recon.stateEnergyRates?.electricCentsPerKwh, 9.18);

  if (savedEiaKey !== undefined) process.env.EIA_API_KEY = savedEiaKey;
});

test('buildStrategistPrompt embeds live recon + underwriting math and generateDealStrategyWithGemini fails loud without GEMINI_API_KEY', async () => {
  const underwriting = evaluateLiveDealUnderwriting(DEFAULT_LIVE_CALL_INPUTS);
  const ctx = {
    mode: 'consulting' as const,
    formattedAddress: '2100 Ross Ave, Dallas, TX 75201, USA',
    city: 'Dallas',
    state: 'TX',
    zipCode: '75201',
    cleanbiGrade: 'A',
    cleanbiScore: 93,
    competitors1Mi: 1,
    competitors3Mi: 14,
    competitors5Mi: 20,
    roofAreaSqFt: 3444,
    solarAnnualOffsetUsd: 6500,
    censusRenterPercent: 72,
    censusMedianIncome: 74500,
    hudTwoBrRent: 1920,
    walkScore: 84,
    commercialElectricCentsKwh: 12.5,
    attomSummary: null,
    perplexityNnnSummary: null,
    inputs: DEFAULT_LIVE_CALL_INPUTS,
    underwriting,
  };

  const prompt = buildStrategistPrompt(ctx);
  assert.match(prompt, /WashBizHub Funding & Equipment Hub/);
  assert.match(prompt, /CLEANBI Grade: A \(93\/100\)/);
  assert.match(prompt, /SBA 7\(a\) DSCR:/);
  assert.equal(AADVANTAGE_DEXTER_QUOTE_URL, 'https://washbizhub.com/funding');

  await assert.rejects(
    () => generateDealStrategyWithGemini(ctx, ''),
    /GEMINI_API_KEY is not configured/
  );
});

test('buildCensusEnvelopeFromTradeArea keeps figures ACS could not compute as null, never 0', () => {
  const ring = (radiusMiles: number) => ({
    radiusMiles,
    blockGroupCount: 4,
    population: 5200,
    populationMoe: 400,
    households: 0,
    renterHouseholds: 0,
    renterHouseholdsMoe: null,
    ownerHouseholds: 0,
    renterOccupiedPct: null,
    medianHouseholdIncome: null,
    medianHouseholdIncomeIsTopCoded: false,
    avgHouseholdSize: null,
    housingUnits: 0,
    multifamily5PlusPct: null,
    renterNoVehiclePct: null,
    renterWeightedMedianGrossRent: null,
    landAreaSqMi: 1.2,
    populationPerSqMi: 4333,
  });
  const envelope = buildCensusEnvelopeFromTradeArea(
    {
      source: 'census_acs_block_groups',
      acsYear: 2024,
      vintageLabel: 'ACS 2020-2024 5-Year',
      method: 'test',
      center: { lat: 32.8, lng: -96.8 },
      rings: [ring(1), ring(3)],
      subjectBlockGroupGeoid: null,
      subjectBlockGroupMedianIncome: null,
      countyFips: '48113',
      fetchedAt: '2026-12-14T00:00:00.000Z',
    },
    '75201',
    true
  );
  assert.equal(envelope.status, 'live');
  assert.equal(envelope.data?.totalPopulation, 5200);
  assert.equal(envelope.data?.renterOccupiedPercent, null);
  assert.equal(envelope.data?.medianHouseholdIncome, null);
  assert.equal(envelope.data?.medianGrossRent, null);
});
