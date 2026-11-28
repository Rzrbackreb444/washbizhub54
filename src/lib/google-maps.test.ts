import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDistanceMiles,
  haversineMiles,
  MAPS_ATTRIBUTION_ID,
  MAPS_MAP_ID,
  milesToMeters,
  sortCompetitorsByDistance,
  type NearbyLaundromat,
} from './google-maps';

test('MAPS_ATTRIBUTION_ID uses required AI Studio attribution override', () => {
  assert.equal(MAPS_ATTRIBUTION_ID, 'gmp_mcp_codeassist_v1_aistudio');
  assert.equal(MAPS_MAP_ID, 'DEMO_MAP_ID');
});

test('milesToMeters converts 1.5 miles accurately', () => {
  assert.equal(milesToMeters(1.5), 2414);
  assert.equal(milesToMeters(0), 0);
  assert.equal(milesToMeters(-2), 0);
});

test('haversineMiles computes known U.S. coordinates accurately', () => {
  const dallas = { lat: 32.7767, lng: -96.797 };
  const fortWorth = { lat: 32.7555, lng: -97.3308 };
  const distance = haversineMiles(dallas, fortWorth);
  assert.ok(distance > 29 && distance < 33, `Expected ~31 miles, got ${distance}`);
  assert.equal(haversineMiles(dallas, dallas), 0);
});

test('formatDistanceMiles formats close and normal distances cleanly', () => {
  assert.equal(formatDistanceMiles(0.04), '<0.1 mi');
  assert.equal(formatDistanceMiles(0.76), '0.8 mi');
  assert.equal(formatDistanceMiles(1.5), '1.5 mi');
});

test('sortCompetitorsByDistance sorts ascending and applies radius filter', () => {
  const items: NearbyLaundromat[] = [
    {
      id: 'c2',
      name: 'Far Wash',
      address: '200 Elm St',
      location: { lat: 32.8, lng: -96.8 },
      distanceMiles: 2.4,
      rating: 4.1,
      userRatingCount: 40,
      businessStatus: 'OPERATIONAL',
      googleMapsURI: null,
    },
    {
      id: 'c1',
      name: 'Near Wash',
      address: '100 Main St',
      location: { lat: 32.78, lng: -96.79 },
      distanceMiles: 0.4,
      rating: 4.6,
      userRatingCount: 112,
      businessStatus: 'OPERATIONAL',
      googleMapsURI: null,
    },
    {
      id: 'c3',
      name: 'Mid Wash',
      address: '150 Oak St',
      location: { lat: 32.79, lng: -96.79 },
      distanceMiles: 1.1,
      rating: 4.3,
      userRatingCount: 65,
      businessStatus: 'OPERATIONAL',
      googleMapsURI: null,
    },
  ];

  const withinRadius = sortCompetitorsByDistance(items, 1.5);
  assert.deepEqual(
    withinRadius.map((c) => c.id),
    ['c1', 'c3']
  );
});
