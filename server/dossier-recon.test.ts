import assert from 'node:assert/strict';
import test from 'node:test';
import {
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

    if (url.includes('api.census.gov/data/2023/acs/acs5')) {
      return new Response(
        JSON.stringify([
          ['NAME', 'B01003_001E', 'B19013_001E', 'B25003_001E', 'B25003_003E', 'B25064_001E', 'zip code tabulation area'],
          ['ZCTA5 75201', '18420', '74500', '10000', '7200', '1890', '75201'],
        ]),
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
  // Solar utility offset recalibrated using live 12.5c/kWh commercial rate (52000 * 0.125 = 6500)
  assert.equal(recon.solar.data?.estimatedAnnualUtilityOffsetUsd, 6500);
  assert.equal(recon.census.status, 'live');
  assert.equal(recon.census.data?.renterOccupiedPercent, 72);
  assert.equal(recon.hudSafmr.status, 'live');
  assert.equal(recon.hudSafmr.data?.twoBr, 1920);
  assert.equal(recon.walkScore.status, 'live');
  assert.equal(recon.walkScore.data?.walkScore, 84);
  assert.equal(recon.utilityRates.status, 'live');
  assert.equal(recon.utilityRates.data?.commercialElectricCentsKwh, 12.5);
  assert.equal(recon.attomParcel.status, 'live');
  assert.equal(recon.attomParcel.data?.buildingSqFt, 3600);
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
