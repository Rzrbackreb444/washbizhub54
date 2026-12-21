import type { EquipmentRecord, EquipmentStatus, LocationRecord } from '../types/washbiz';
import { filterLocations, type LocationStatusFilter } from './portfolio-batch';
import {
  matchesLeaseRenewalFilter,
  type LeaseRenewalFilterWindow,
} from './portfolio-lease';

export interface FilteredDashboardInput {
  locations: readonly LocationRecord[];
  equipment: readonly EquipmentRecord[];
  searchQuery: string;
  locationStatusFilter: LocationStatusFilter;
  locationTagFilter?: string;
  leaseRenewalFilter?: LeaseRenewalFilterWindow;
  referenceDate?: Date | string;
  equipmentFilter: 'all' | EquipmentStatus;
}

export interface FilteredDashboardKpis {
  locationCount: number;
  totalLocationCount: number;
  equipmentCount: number;
  totalEquipmentCount: number;
  serviceNeeded: number;
  totalRent: number;
  totalPortfolioRent: number;
}

export interface FilteredDashboardState {
  filteredLocations: LocationRecord[];
  /** Equipment scoped to filtered locations + active equipment status filter (for charts & valuation) */
  chartEquipment: EquipmentRecord[];
  /** Equipment shown in the Tracked Floor Equipment table and KPI equipment cards */
  filteredEquipment: EquipmentRecord[];
  isLocationFiltered: boolean;
  isEquipmentFiltered: boolean;
  isFiltered: boolean;
  kpis: FilteredDashboardKpis;
}

/**
 * Computes deterministic, real-time filtered locations, scoped equipment, and KPI summary
 * metrics for the 'My Stores' dashboard.
 *
 * Ensures that search queries, location status filters, equipment status filters, and
 * any add/edit/delete/import mutation to `locations` immediately propagate to KPI cards,
 * PortfolioRevenueTrendChart, RevenueToRentEfficiencyChart, and PortfolioSummaryCards.
 */
export function buildFilteredDashboardState(
  input: FilteredDashboardInput
): FilteredDashboardState {
  const {
    locations,
    equipment,
    searchQuery,
    locationStatusFilter,
    locationTagFilter = 'all',
    leaseRenewalFilter = 'all',
    referenceDate,
    equipmentFilter,
  } = input;
  const q = searchQuery.trim().toLowerCase();

  const baseFilteredLocations = filterLocations(
    locations,
    searchQuery,
    locationStatusFilter,
    locationTagFilter
  );
  const filteredLocations =
    leaseRenewalFilter !== 'all'
      ? baseFilteredLocations.filter((loc) =>
          matchesLeaseRenewalFilter(loc, leaseRenewalFilter, referenceDate)
        )
      : baseFilteredLocations;
  const filteredLocationIds = new Set(filteredLocations.map((loc) => loc.id));
  const locationById = new Map(locations.map((loc) => [loc.id, loc]));

  const isTagFiltered = locationTagFilter !== 'all' && locationTagFilter.trim().length > 0;
  const isLeaseFiltered = leaseRenewalFilter !== 'all';
  const isLocationFiltered =
    locationStatusFilter !== 'all' || isTagFiltered || isLeaseFiltered || q.length > 0;
  const isEquipmentFiltered = equipmentFilter !== 'all' || q.length > 0;
  const isFiltered = isLocationFiltered || isEquipmentFiltered;

  // Equipment tied directly to the visible filtered locations (respecting equipment status filter)
  const chartEquipment = equipment.filter((item) => {
    if (equipmentFilter !== 'all' && item.status !== equipmentFilter) {
      return false;
    }
    if (isLocationFiltered) {
      return Boolean(item.locationId && filteredLocationIds.has(item.locationId));
    }
    return true;
  });

  // Equipment table + KPI count: respects location status/tag/lease filter, equipment status filter, and search query
  const filteredEquipment = equipment.filter((item) => {
    if (equipmentFilter !== 'all' && item.status !== equipmentFilter) {
      return false;
    }
    if (locationStatusFilter !== 'all' || isTagFiltered || isLeaseFiltered) {
      if (!item.locationId || !filteredLocationIds.has(item.locationId)) {
        return false;
      }
    }
    if (!q) return true;
    if (item.locationId && filteredLocationIds.has(item.locationId)) {
      return true;
    }
    const locationName = locationById.get(item.locationId)?.name.toLowerCase() ?? '';
    return (
      item.label.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.capacity.toLowerCase().includes(q) ||
      locationName.includes(q)
    );
  });

  const totalRent = filteredLocations.reduce(
    (sum, loc) => sum + (Number.isFinite(loc.monthlyRent) ? loc.monthlyRent : 0),
    0
  );
  const totalPortfolioRent = locations.reduce(
    (sum, loc) => sum + (Number.isFinite(loc.monthlyRent) ? loc.monthlyRent : 0),
    0
  );
  const serviceNeeded = filteredEquipment.filter(
    (item) => item.status === 'service_due' || item.status === 'out_of_service'
  ).length;

  return {
    filteredLocations,
    chartEquipment,
    filteredEquipment,
    isLocationFiltered,
    isEquipmentFiltered,
    isFiltered,
    kpis: {
      locationCount: filteredLocations.length,
      totalLocationCount: locations.length,
      equipmentCount: filteredEquipment.length,
      totalEquipmentCount: equipment.length,
      serviceNeeded,
      totalRent,
      totalPortfolioRent,
    },
  };
}

/**
 * Generates a compact, deterministic revision signature for `locations` and `equipment`.
 *
 * Used as a reactive Recharts key so charts dynamically recalculate scales, animations,
 * bars, and trend paths whenever any location is added, edited, removed, imported,
 * reordered, or filtered.
 */
export function buildPortfolioChartSignature(
  locations: readonly LocationRecord[],
  equipment: readonly EquipmentRecord[]
): string {
  const locPart = locations
    .map((loc) =>
      [
        loc.id,
        loc.name,
        loc.status,
        Math.round(Number.isFinite(loc.monthlyRent) ? loc.monthlyRent : 0),
        typeof loc.monthlyRevenue === 'number' && Number.isFinite(loc.monthlyRevenue)
          ? Math.round(loc.monthlyRevenue)
          : 'n',
        typeof loc.cleanbiScore === 'number' && Number.isFinite(loc.cleanbiScore)
          ? Math.round(loc.cleanbiScore)
          : 'n',
        typeof loc.estimatedValue === 'number' && Number.isFinite(loc.estimatedValue)
          ? Math.round(loc.estimatedValue)
          : 'n',
        (loc.tags ?? []).join(','),
        loc.leaseExpirationDate ?? '',
      ].join(':')
    )
    .join('|');

  const eqPart = equipment
    .map((eq) =>
      [
        eq.id,
        eq.locationId,
        eq.status,
        Math.round((Number.isFinite(eq.vendPrice) ? eq.vendPrice : 0) * 100),
      ].join(':')
    )
    .join('|');

  return `${locations.length}:${equipment.length}:${locPart}#${eqPart}`;
}
