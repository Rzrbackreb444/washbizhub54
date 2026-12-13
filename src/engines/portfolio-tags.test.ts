import test from 'node:test';
import assert from 'node:assert/strict';
import type { LocationRecord } from '../types/washbiz';
import {
  collectPortfolioTagFacets,
  groupLocationsByTag,
  locationHasTag,
  MAX_LOCATION_TAG_LENGTH,
  MAX_LOCATION_TAGS,
  normalizeLocationTag,
  normalizeLocationTags,
  parseLocationTag,
  planBatchTagUpdate,
  UNTAGGED_GROUP_KEY,
} from './portfolio-tags';

const SAMPLE_LOCATIONS: LocationRecord[] = [
  {
    id: 'loc-1',
    name: 'Midtown Express',
    address: '410 Oak Ave, Dallas, TX',
    status: 'active',
    monthlyRent: 4200,
    createdAt: '2026-01-01T00:00:00.000Z',
    tags: ['Region: Southwest', 'Franchise: Express Wash', 'Tier: Flagship (A)'],
  },
  {
    id: 'loc-2',
    name: 'Oak Cliff Coin',
    address: '1820 W Jefferson Blvd, Dallas, TX',
    status: 'active',
    monthlyRent: 3600,
    createdAt: '2026-01-02T00:00:00.000Z',
    tags: ['Region: Southwest', 'Franchise: Independent', 'Tier: Core (B)'],
  },
  {
    id: 'loc-3',
    name: 'Buckhead Suds',
    address: '3090 Peachtree Rd, Atlanta, GA',
    status: 'setup',
    monthlyRent: 5100,
    createdAt: '2026-01-03T00:00:00.000Z',
    tags: ['Region: Southeast', 'Franchise: Express Wash', 'Tier: Turnaround (C)'],
  },
  {
    id: 'loc-4',
    name: 'Harbor Street Wash',
    address: '100 Harbor St, Boston, MA',
    status: 'maintenance',
    monthlyRent: 4800,
    createdAt: '2026-01-04T00:00:00.000Z',
  },
];

test('normalizeLocationTag and normalizeLocationTags enforce Firestore prefix, length, dedupe, and count caps', () => {
  assert.equal(normalizeLocationTag('  region:   Texas  '), 'Region: Texas');
  assert.equal(normalizeLocationTag('brand: Dexter Pro'), 'Franchise: Dexter Pro');
  assert.equal(normalizeLocationTag('mgmt:   Flagship'), 'Tier: Flagship');

  const overlong = normalizeLocationTag(`Region: ${'X'.repeat(80)}`);
  assert.equal(overlong.length, MAX_LOCATION_TAG_LENGTH);

  const manyTags = Array.from({ length: 15 }, (_, idx) => `Custom Tag ${idx + 1}`);
  const normalized = normalizeLocationTags([
    'region: southwest',
    'Region: Southwest',
    '   ',
    ...manyTags,
  ]);
  assert.equal(normalized.length, MAX_LOCATION_TAGS);
  assert.equal(normalized[0], 'Region: southwest');
});

test('parseLocationTag classifies region, franchise, tier, and custom categories cleanly', () => {
  assert.deepEqual(parseLocationTag('Region: Midwest'), {
    full: 'Region: Midwest',
    category: 'region',
    categoryLabel: 'Region',
    value: 'Midwest',
  });
  assert.equal(parseLocationTag('Franchise: Co-Op').category, 'franchise');
  assert.equal(parseLocationTag('Tier: Attended').category, 'tier');
  assert.equal(parseLocationTag('24-Hour Store').category, 'custom');
});

test('collectPortfolioTagFacets and locationHasTag aggregate counts and filter accurately', () => {
  const facets = collectPortfolioTagFacets(SAMPLE_LOCATIONS);
  const swFacet = facets.find((f) => f.tag === 'Region: Southwest');
  assert.ok(swFacet);
  assert.equal(swFacet.count, 2);
  assert.equal(swFacet.category, 'region');

  assert.equal(locationHasTag(SAMPLE_LOCATIONS[0], 'Region: Southwest'), true);
  assert.equal(locationHasTag(SAMPLE_LOCATIONS[0], 'region: southwest'), true);
  assert.equal(locationHasTag(SAMPLE_LOCATIONS[2], 'Region: Southwest'), false);
  assert.equal(locationHasTag(SAMPLE_LOCATIONS[3], UNTAGGED_GROUP_KEY), true);
  assert.equal(locationHasTag(SAMPLE_LOCATIONS[0], UNTAGGED_GROUP_KEY), false);
});

test('groupLocationsByTag groups by Region, Franchise Group, and Management Tier with trailing untagged bucket', () => {
  const byRegion = groupLocationsByTag(SAMPLE_LOCATIONS, 'region');
  assert.equal(byRegion.length, 3);
  assert.equal(byRegion[0].groupLabel, 'Southwest');
  assert.equal(byRegion[0].locations.length, 2);
  assert.equal(byRegion[0].totalMonthlyRent, 7800);
  assert.equal(byRegion[0].activeCount, 2);
  assert.equal(byRegion[2].isUntagged, true);
  assert.equal(byRegion[2].locations[0].id, 'loc-4');

  const byFranchise = groupLocationsByTag(SAMPLE_LOCATIONS, 'franchise');
  assert.equal(byFranchise[0].groupLabel, 'Express Wash');
  assert.equal(byFranchise[0].locations.length, 2);
  assert.equal(byFranchise[byFranchise.length - 1].isUntagged, true);

  const byTier = groupLocationsByTag(SAMPLE_LOCATIONS, 'tier');
  assert.equal(byTier.some((g) => g.groupLabel === 'Flagship (A)'), true);
  assert.equal(byTier[byTier.length - 1].isUntagged, true);
});

test('planBatchTagUpdate adds and removes tags safely while skipping duplicates and 10-tag cap', () => {
  const addPlan = planBatchTagUpdate(
    SAMPLE_LOCATIONS,
    ['loc-1', 'loc-3', 'loc-4'],
    'Region: Southwest',
    'add'
  );
  assert.equal(addPlan.unchangedCount, 1); // loc-1 already has Region: Southwest
  assert.equal(addPlan.updates.length, 2);
  assert.deepEqual(addPlan.updates.find((u) => u.locationId === 'loc-4')?.nextTags, [
    'Region: Southwest',
  ]);

  const removePlan = planBatchTagUpdate(
    SAMPLE_LOCATIONS,
    ['loc-1', 'loc-4'],
    'Franchise: Express Wash',
    'remove'
  );
  assert.equal(removePlan.unchangedCount, 1);
  assert.equal(removePlan.updates.length, 1);
  assert.equal(
    removePlan.updates[0].nextTags.includes('Franchise: Express Wash'),
    false
  );
});
