import test from 'node:test';
import assert from 'node:assert/strict';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import {
  buildFilteredDashboardState,
  buildPortfolioChartSignature,
} from './portfolio-dashboard-metrics';
import {
  buildPortfolioHistoricalTrend,
  buildRevenueToRentEfficiencyMetrics,
} from './portfolio-analytics';

const SAMPLE_LOCATIONS: LocationRecord[] = [
  {
    id: 'loc-1',
    name: 'Dallas Flagship Wash',
    address: '2100 Ross Ave, Dallas, TX 75201',
    status: 'active',
    monthlyRent: 4_800,
    monthlyRevenue: 31_000,
    cleanbiScore: 91,
    estimatedValue: 680_000,
    createdAt: '2025-01-15T00:00:00.000Z',
  },
  {
    id: 'loc-2',
    name: 'Austin Midtown Coin-Op',
    address: '800 Congress Ave, Austin, TX 78701',
    status: 'maintenance',
    monthlyRent: 6_200,
    monthlyRevenue: 22_000,
    cleanbiScore: 74,
    estimatedValue: 410_000,
    createdAt: '2025-04-10T00:00:00.000Z',
  },
  {
    id: 'loc-3',
    name: 'Fort Worth Express Buildout',
    address: '500 Main St, Fort Worth, TX 76102',
    status: 'setup',
    monthlyRent: 3_500,
    monthlyRevenue: 14_000,
    cleanbiScore: 83,
    estimatedValue: 290_000,
    createdAt: '2025-08-20T00:00:00.000Z',
  },
];

const SAMPLE_EQUIPMENT: EquipmentRecord[] = [
  {
    id: 'eq-1',
    locationId: 'loc-1',
    label: 'Dexter T-600 #1',
    category: 'Washer',
    capacity: '40 lb',
    status: 'operational',
    vendPrice: 6.5,
    createdAt: '2025-01-20T00:00:00.000Z',
  },
  {
    id: 'eq-2',
    locationId: 'loc-1',
    label: 'Dexter T-900 #2',
    category: 'Washer',
    capacity: '60 lb',
    status: 'service_due',
    vendPrice: 8.5,
    createdAt: '2025-01-20T00:00:00.000Z',
  },
  {
    id: 'eq-3',
    locationId: 'loc-2',
    label: 'Huebsch Stack Dryer #1',
    category: 'Dryer',
    capacity: '45 lb',
    status: 'out_of_service',
    vendPrice: 1.75,
    createdAt: '2025-04-15T00:00:00.000Z',
  },
  {
    id: 'eq-4',
    locationId: 'loc-3',
    label: 'Speed Queen 20lb #1',
    category: 'Washer',
    capacity: '20 lb',
    status: 'operational',
    vendPrice: 4.0,
    createdAt: '2025-08-25T00:00:00.000Z',
  },
];

test('buildFilteredDashboardState returns full portfolio totals when no filters are active', () => {
  const state = buildFilteredDashboardState({
    locations: SAMPLE_LOCATIONS,
    equipment: SAMPLE_EQUIPMENT,
    searchQuery: '',
    locationStatusFilter: 'all',
    equipmentFilter: 'all',
  });

  assert.equal(state.isFiltered, false);
  assert.equal(state.filteredLocations.length, 3);
  assert.equal(state.kpis.locationCount, 3);
  assert.equal(state.kpis.equipmentCount, 4);
  assert.equal(state.kpis.serviceNeeded, 2);
  assert.equal(state.kpis.totalRent, 14_500);
});

test('buildFilteredDashboardState updates KPIs, chartEquipment, and chart datasets when filtering by location status', () => {
  const state = buildFilteredDashboardState({
    locations: SAMPLE_LOCATIONS,
    equipment: SAMPLE_EQUIPMENT,
    searchQuery: '',
    locationStatusFilter: 'active',
    equipmentFilter: 'all',
  });

  assert.equal(state.isFiltered, true);
  assert.equal(state.isLocationFiltered, true);
  assert.deepEqual(
    state.filteredLocations.map((l) => l.id),
    ['loc-1']
  );
  assert.equal(state.kpis.locationCount, 1);
  assert.equal(state.kpis.totalLocationCount, 3);
  assert.equal(state.kpis.equipmentCount, 2);
  assert.equal(state.kpis.serviceNeeded, 1);
  assert.equal(state.kpis.totalRent, 4_800);
  assert.equal(state.kpis.totalPortfolioRent, 14_500);

  // Verify downstream chart engines compute strictly filtered metrics
  const efficiency = buildRevenueToRentEfficiencyMetrics(
    state.filteredLocations,
    state.chartEquipment
  );
  assert.equal(efficiency.length, 1);
  assert.equal(efficiency[0].locationId, 'loc-1');
  assert.equal(efficiency[0].machineCount, 2);
  assert.equal(efficiency[0].monthlyRent, 4_800);

  const trend = buildPortfolioHistoricalTrend(state.filteredLocations, state.chartEquipment, {
    dateRange: 'all',
  });
  assert.equal(trend.summary.locationCount, 1);
  assert.equal(trend.summary.totalMonthlyRent, 4_800);
  assert.equal(trend.summary.totalAnnualRevenue, 31_000 * 12);
});

test('buildFilteredDashboardState updates KPIs and scoped equipment when filtering by search query and equipment status', () => {
  const searchState = buildFilteredDashboardState({
    locations: SAMPLE_LOCATIONS,
    equipment: SAMPLE_EQUIPMENT,
    searchQuery: 'austin',
    locationStatusFilter: 'all',
    equipmentFilter: 'all',
  });

  assert.equal(searchState.kpis.locationCount, 1);
  assert.equal(searchState.kpis.totalRent, 6_200);
  assert.equal(searchState.kpis.equipmentCount, 1);
  assert.equal(searchState.kpis.serviceNeeded, 1);

  const equipOnlyState = buildFilteredDashboardState({
    locations: SAMPLE_LOCATIONS,
    equipment: SAMPLE_EQUIPMENT,
    searchQuery: '',
    locationStatusFilter: 'all',
    equipmentFilter: 'operational',
  });

  assert.equal(equipOnlyState.isFiltered, true);
  assert.equal(equipOnlyState.kpis.locationCount, 3);
  assert.equal(equipOnlyState.kpis.equipmentCount, 2);
  assert.equal(equipOnlyState.kpis.serviceNeeded, 0);
});

test('buildPortfolioChartSignature changes whenever locations are added, edited, deleted, or filtered', () => {
  const baseSig = buildPortfolioChartSignature(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT);

  // Editing monthlyRent on one location changes the signature
  const rentEdited = SAMPLE_LOCATIONS.map((loc) =>
    loc.id === 'loc-1' ? { ...loc, monthlyRent: 5_400 } : loc
  );
  assert.notEqual(buildPortfolioChartSignature(rentEdited, SAMPLE_EQUIPMENT), baseSig);

  // Editing monthlyRevenue on one location changes the signature
  const revEdited = SAMPLE_LOCATIONS.map((loc) =>
    loc.id === 'loc-1' ? { ...loc, monthlyRevenue: 36_000 } : loc
  );
  assert.notEqual(buildPortfolioChartSignature(revEdited, SAMPLE_EQUIPMENT), baseSig);

  // Changing status changes the signature
  const statusEdited = SAMPLE_LOCATIONS.map((loc) =>
    loc.id === 'loc-2' ? { ...loc, status: 'active' as const } : loc
  );
  assert.notEqual(buildPortfolioChartSignature(statusEdited, SAMPLE_EQUIPMENT), baseSig);

  // Removing a location changes the signature
  assert.notEqual(
    buildPortfolioChartSignature(SAMPLE_LOCATIONS.slice(0, 2), SAMPLE_EQUIPMENT),
    baseSig
  );
});

test('buildFilteredDashboardState recalculates KPI strip totals when leaseRenewalFilter is toggled', () => {
  const datedLocations: LocationRecord[] = [
    { ...SAMPLE_LOCATIONS[0], leaseExpirationDate: '2026-06-20' }, // 19d from 2026-06-01 (<=30d)
    { ...SAMPLE_LOCATIONS[1], leaseExpirationDate: '2026-08-10' }, // 70d from 2026-06-01 (<=90d)
    { ...SAMPLE_LOCATIONS[2], leaseExpirationDate: '2028-06-01' }, // Healthy (>1yr)
  ];

  const state30d = buildFilteredDashboardState({
    locations: datedLocations,
    equipment: SAMPLE_EQUIPMENT,
    searchQuery: '',
    locationStatusFilter: 'all',
    leaseRenewalFilter: '30d',
    referenceDate: '2026-06-01',
    equipmentFilter: 'all',
  });

  assert.equal(state30d.isLocationFiltered, true);
  assert.equal(state30d.isFiltered, true);
  assert.deepEqual(
    state30d.filteredLocations.map((l) => l.id),
    ['loc-1']
  );
  assert.equal(state30d.kpis.locationCount, 1);
  assert.equal(state30d.kpis.equipmentCount, 2);
  assert.equal(state30d.kpis.serviceNeeded, 1);
  assert.equal(state30d.kpis.totalRent, 4_800);

  const state90d = buildFilteredDashboardState({
    locations: datedLocations,
    equipment: SAMPLE_EQUIPMENT,
    searchQuery: '',
    locationStatusFilter: 'all',
    leaseRenewalFilter: '90d',
    referenceDate: '2026-06-01',
    equipmentFilter: 'all',
  });

  assert.equal(state90d.isLocationFiltered, true);
  assert.deepEqual(
    state90d.filteredLocations.map((l) => l.id),
    ['loc-1', 'loc-2']
  );
  assert.equal(state90d.kpis.locationCount, 2);
  assert.equal(state90d.kpis.equipmentCount, 3);
  assert.equal(state90d.kpis.serviceNeeded, 2);
  assert.equal(state90d.kpis.totalRent, 11_000);
});
