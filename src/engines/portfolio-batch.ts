import type { EquipmentRecord, LocationRecord, LocationStatus } from '../types/washbiz';
import {
  compareLocationsByLeaseExpiration,
  parseLeaseExpirationDate,
  validateLeaseExpirationInput,
} from './portfolio-lease';
import { locationHasTag, normalizeLocationTags } from './portfolio-tags';

export type PortfolioMapTypeId = 'roadmap' | 'satellite' | 'terrain';

export interface PortfolioMapTypeOption {
  id: PortfolioMapTypeId;
  label: string;
  description: string;
}

export const PORTFOLIO_MAP_TYPE_OPTIONS: readonly PortfolioMapTypeOption[] = [
  {
    id: 'roadmap',
    label: 'Roadmap',
    description: 'Standard street grid, intersections, and traffic corridors',
  },
  {
    id: 'satellite',
    label: 'Satellite',
    description: 'Aerial imagery for parking lots, frontage, and facility layout',
  },
  {
    id: 'terrain',
    label: 'Terrain',
    description: 'Topographic contour and elevation view of the surrounding site',
  },
] as const;

export const DEFAULT_PORTFOLIO_MAP_TYPE: PortfolioMapTypeId = 'roadmap';
export const FIRESTORE_SAFE_BATCH_LIMIT = 400;

export function normalizePortfolioMapType(value: unknown): PortfolioMapTypeId {
  if (value === 'roadmap' || value === 'satellite' || value === 'terrain') {
    return value;
  }
  return DEFAULT_PORTFOLIO_MAP_TYPE;
}

export function cyclePortfolioMapType(current: PortfolioMapTypeId): PortfolioMapTypeId {
  const index = PORTFOLIO_MAP_TYPE_OPTIONS.findIndex((opt) => opt.id === current);
  if (index === -1) return DEFAULT_PORTFOLIO_MAP_TYPE;
  return PORTFOLIO_MAP_TYPE_OPTIONS[(index + 1) % PORTFOLIO_MAP_TYPE_OPTIONS.length].id;
}

export function reconcileSelectedLocationIds(
  selectedIds: readonly string[],
  existingLocationIds: readonly string[]
): string[] {
  const existingSet = new Set(existingLocationIds);
  const seen = new Set<string>();
  const next: string[] = [];

  for (const id of selectedIds) {
    if (existingSet.has(id) && !seen.has(id)) {
      seen.add(id);
      next.push(id);
    }
  }
  return next;
}

export function toggleLocationSelection(
  selectedIds: readonly string[],
  locationId: string
): string[] {
  if (selectedIds.includes(locationId)) {
    return selectedIds.filter((id) => id !== locationId);
  }
  return [...selectedIds, locationId];
}

export function toggleSelectAllVisible(
  selectedIds: readonly string[],
  visibleLocationIds: readonly string[]
): string[] {
  if (visibleLocationIds.length === 0) {
    return [...selectedIds];
  }

  const selectedSet = new Set(selectedIds);
  const allVisibleSelected = visibleLocationIds.every((id) => selectedSet.has(id));

  if (allVisibleSelected) {
    const visibleSet = new Set(visibleLocationIds);
    return selectedIds.filter((id) => !visibleSet.has(id));
  }

  const merged = [...selectedIds];
  for (const id of visibleLocationIds) {
    if (!selectedSet.has(id)) {
      selectedSet.add(id);
      merged.push(id);
    }
  }
  return merged;
}

export interface VisibleSelectionState {
  allSelected: boolean;
  someSelected: boolean;
  selectedVisibleCount: number;
  totalSelectedCount: number;
  hiddenSelectedCount: number;
}

export function getVisibleSelectionState(
  selectedIds: readonly string[],
  visibleLocationIds: readonly string[]
): VisibleSelectionState {
  const selectedSet = new Set(selectedIds);
  let selectedVisibleCount = 0;

  for (const id of visibleLocationIds) {
    if (selectedSet.has(id)) {
      selectedVisibleCount += 1;
    }
  }

  const totalSelectedCount = selectedSet.size;
  const allSelected =
    visibleLocationIds.length > 0 && selectedVisibleCount === visibleLocationIds.length;
  const someSelected = selectedVisibleCount > 0 && !allSelected;
  const hiddenSelectedCount = Math.max(0, totalSelectedCount - selectedVisibleCount);

  return {
    allSelected,
    someSelected,
    selectedVisibleCount,
    totalSelectedCount,
    hiddenSelectedCount,
  };
}

export interface BatchStatusUpdatePlan {
  targetIds: string[];
  unchangedCount: number;
  chunkedBatches: string[][];
}

export function planBatchStatusUpdate(
  locations: readonly Pick<LocationRecord, 'id' | 'name' | 'status'>[],
  selectedIds: readonly string[],
  nextStatus: LocationStatus,
  maxBatchSize: number = FIRESTORE_SAFE_BATCH_LIMIT
): BatchStatusUpdatePlan {
  const safeBatchSize = Math.max(1, Math.floor(maxBatchSize));
  const selectedSet = new Set(selectedIds);
  const targetIds: string[] = [];
  let unchangedCount = 0;

  for (const loc of locations) {
    if (!selectedSet.has(loc.id)) continue;
    if (loc.status === nextStatus) {
      unchangedCount += 1;
    } else {
      targetIds.push(loc.id);
    }
  }

  const chunkedBatches: string[][] = [];
  for (let i = 0; i < targetIds.length; i += safeBatchSize) {
    chunkedBatches.push(targetIds.slice(i, i + safeBatchSize));
  }

  return {
    targetIds,
    unchangedCount,
    chunkedBatches,
  };
}

export function formatBatchStatusNotice(
  updatedCount: number,
  unchangedCount: number,
  statusLabel: string
): string {
  if (updatedCount === 0) {
    if (unchangedCount === 1) {
      return `The selected store is already set to ${statusLabel}.`;
    }
    return `All ${unchangedCount} selected stores are already set to ${statusLabel}.`;
  }

  const updatedPhrase = `Updated ${updatedCount} store${updatedCount === 1 ? '' : 's'} to ${statusLabel}`;
  if (unchangedCount > 0) {
    return `${updatedPhrase} (${unchangedCount} already ${statusLabel}).`;
  }
  return `${updatedPhrase}.`;
}

export type LocationStatusFilter = 'all' | LocationStatus;

export interface LocationStatusLegendItem {
  status: LocationStatus;
  label: string;
  description: string;
}

export const LOCATION_STATUS_LEGEND_ITEMS: readonly LocationStatusLegendItem[] = [
  {
    status: 'active',
    label: 'Active',
    description: 'Open and generating daily vend revenue under normal floor operations.',
  },
  {
    status: 'setup',
    label: 'In Setup',
    description: 'Under buildout, equipment retooling, or pre-opening lease onboarding.',
  },
  {
    status: 'maintenance',
    label: 'Maintenance',
    description: 'Temporary service hold, utility work, or multi-unit floor repairs underway.',
  },
] as const;

export function toggleLocationStatusFilter(
  current: LocationStatusFilter,
  clicked: LocationStatus
): LocationStatusFilter {
  return current === clicked ? 'all' : clicked;
}

export function countLocationsByStatus(
  locations: readonly Pick<LocationRecord, 'status'>[]
): Record<LocationStatus, number> {
  const counts: Record<LocationStatus, number> = {
    active: 0,
    setup: 0,
    maintenance: 0,
  };
  for (const loc of locations) {
    if (loc.status in counts) {
      counts[loc.status] += 1;
    }
  }
  return counts;
}

export function filterLocations(
  locations: readonly LocationRecord[],
  searchQuery: string,
  statusFilter: LocationStatusFilter,
  tagFilter: string = 'all'
): LocationRecord[] {
  const q = searchQuery.trim().toLowerCase();
  const labelByStatus: Record<LocationStatus, string> = {
    active: 'active',
    setup: 'in setup',
    maintenance: 'maintenance',
  };

  return locations.filter((loc) => {
    if (statusFilter !== 'all' && loc.status !== statusFilter) {
      return false;
    }
    if (tagFilter !== 'all' && !locationHasTag(loc, tagFilter)) {
      return false;
    }
    if (!q) return true;
    const matchesTag = (loc.tags ?? []).some((tag) => tag.toLowerCase().includes(q));
    return (
      loc.name.toLowerCase().includes(q) ||
      loc.address.toLowerCase().includes(q) ||
      labelByStatus[loc.status].includes(q) ||
      matchesTag
    );
  });
}

export type LocationSortColumn =
  | 'name'
  | 'monthlyRent'
  | 'status'
  | 'leaseExpiration'
  | 'performanceScore';
export type SortDirection = 'asc' | 'desc';

export interface LocationSortConfig {
  column: LocationSortColumn;
  direction: SortDirection;
}

export const LOCATION_STATUS_SORT_ORDER: Record<LocationStatus, number> = {
  active: 0,
  setup: 1,
  maintenance: 2,
};

export function toggleLocationSort(
  current: LocationSortConfig | null,
  column: LocationSortColumn
): LocationSortConfig {
  if (current && current.column === column) {
    return {
      column,
      direction: current.direction === 'asc' ? 'desc' : 'asc',
    };
  }
  return {
    column,
    direction: column === 'performanceScore' ? 'desc' : 'asc',
  };
}

export function sortLocations(
  locations: readonly LocationRecord[],
  sortConfig: LocationSortConfig | null,
  performanceScoreById?: ReadonlyMap<string, number> | Readonly<Record<string, number>>
): LocationRecord[] {
  if (!sortConfig) {
    return [...locations];
  }

  const multiplier = sortConfig.direction === 'asc' ? 1 : -1;

  const resolvePerformanceScore = (loc: LocationRecord): number => {
    if (performanceScoreById) {
      const value =
        performanceScoreById instanceof Map
          ? performanceScoreById.get(loc.id)
          : (performanceScoreById as Readonly<Record<string, number>>)[loc.id];
      if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
      }
    }
    return typeof loc.cleanbiScore === 'number' && Number.isFinite(loc.cleanbiScore)
      ? loc.cleanbiScore
      : 0;
  };

  return [...locations].sort((a, b) => {
    if (sortConfig.column === 'leaseExpiration') {
      const leaseCmp = compareLocationsByLeaseExpiration(a, b, sortConfig.direction);
      if (leaseCmp !== 0) {
        return leaseCmp;
      }
      return a.id.localeCompare(b.id);
    }

    let comparison = 0;
    if (sortConfig.column === 'name') {
      comparison = a.name.localeCompare(b.name, undefined, {
        sensitivity: 'base',
        numeric: true,
      });
    } else if (sortConfig.column === 'monthlyRent') {
      const rentA = Number.isFinite(a.monthlyRent) ? a.monthlyRent : 0;
      const rentB = Number.isFinite(b.monthlyRent) ? b.monthlyRent : 0;
      comparison = rentA - rentB;
    } else if (sortConfig.column === 'status') {
      const rankA = LOCATION_STATUS_SORT_ORDER[a.status] ?? 99;
      const rankB = LOCATION_STATUS_SORT_ORDER[b.status] ?? 99;
      comparison = rankA - rankB;
    } else if (sortConfig.column === 'performanceScore') {
      comparison = resolvePerformanceScore(a) - resolvePerformanceScore(b);
    }

    if (comparison !== 0) {
      return comparison * multiplier;
    }

    const nameTiebreaker = a.name.localeCompare(b.name, undefined, {
      sensitivity: 'base',
      numeric: true,
    });
    if (nameTiebreaker !== 0) {
      return nameTiebreaker;
    }
    return a.id.localeCompare(b.id);
  });
}

export type BatchDeleteOperation =
  | { type: 'unassign_equipment'; equipmentId: string }
  | { type: 'delete_location'; locationId: string };

export interface BatchDeleteLocationsPlan {
  locationIds: string[];
  unassignedEquipmentIds: string[];
  chunkedBatches: BatchDeleteOperation[][];
}

export function planBatchDeleteLocations(
  locations: readonly Pick<LocationRecord, 'id'>[],
  equipment: readonly Pick<EquipmentRecord, 'id' | 'locationId'>[],
  selectedIds: readonly string[],
  maxBatchSize: number = FIRESTORE_SAFE_BATCH_LIMIT
): BatchDeleteLocationsPlan {
  const safeBatchSize = Math.max(1, Math.floor(maxBatchSize));
  const selectedSet = new Set(selectedIds);
  const locationIds: string[] = [];

  for (const loc of locations) {
    if (selectedSet.has(loc.id)) {
      locationIds.push(loc.id);
    }
  }

  const deleteLocationSet = new Set(locationIds);
  const unassignedEquipmentIds: string[] = [];
  for (const item of equipment) {
    if (item.locationId && deleteLocationSet.has(item.locationId)) {
      unassignedEquipmentIds.push(item.id);
    }
  }

  // Unassign linked equipment before deleting location documents so chunked batches leave zero broken references
  const operations: BatchDeleteOperation[] = [
    ...unassignedEquipmentIds.map((equipmentId): BatchDeleteOperation => ({
      type: 'unassign_equipment',
      equipmentId,
    })),
    ...locationIds.map((locationId): BatchDeleteOperation => ({
      type: 'delete_location',
      locationId,
    })),
  ];

  const chunkedBatches: BatchDeleteOperation[][] = [];
  for (let i = 0; i < operations.length; i += safeBatchSize) {
    chunkedBatches.push(operations.slice(i, i + safeBatchSize));
  }

  return {
    locationIds,
    unassignedEquipmentIds,
    chunkedBatches,
  };
}

export function formatBatchDeleteNotice(
  deletedCount: number,
  unassignedEquipmentCount: number
): string {
  const storePhrase = `Deleted ${deletedCount} store${deletedCount === 1 ? '' : 's'}`;
  if (unassignedEquipmentCount > 0) {
    return `${storePhrase} and unassigned ${unassignedEquipmentCount} linked machine${
      unassignedEquipmentCount === 1 ? '' : 's'
    }.`;
  }
  return `${storePhrase}.`;
}

export const MAX_LOCATION_NAME_LENGTH = 120;
export const MAX_LOCATION_ADDRESS_LENGTH = 200;
export const MAX_LOCATION_MONTHLY_RENT = 1_000_000;
export const MAX_LOCATION_LEASE_NOTES_LENGTH = 1000;

export interface LeaseNotesTemplate {
  id: string;
  label: string;
  snippet: string;
}

export const LEASE_NOTES_QUICK_FILL_TEMPLATES: readonly LeaseNotesTemplate[] = [
  {
    id: 'fixed_3pct_cap',
    label: '3% Annual Rent Cap + Two 5-Yr Options',
    snippet:
      'Escalation: Fixed 3.0% annual base rent increase cap. Renewal Options: Two 5-year options at same 3% cap. Written notice due 180 days prior to expiration.',
  },
  {
    id: 'cpi_capped_4pct',
    label: 'CPI Adjustment (2% Floor / 4% Cap)',
    snippet:
      'Escalation: Annual CPI-U adjustment with 2.0% floor and 4.0% maximum cap. Landlord must provide 30-day written CPI calculation prior to adjustment.',
  },
  {
    id: 'cpi_uncapped_negotiate',
    label: 'Uncapped CPI — Negotiate 3% Ceiling',
    snippet:
      'Escalation: Currently tied to uncapped annual CPI — negotiate a hard 3.0% annual cap at renewal and cap controllable CAM/NNN increases at ≤5% annually.',
  },
  {
    id: 'flat_5yr_10pct_step',
    label: 'Flat 5-Yr Term + 10% Option Step',
    snippet:
      'Escalation: Base rent stays flat during each 5-year term with a 10% step at each 5-year renewal option exercise. No mid-term annual escalators.',
  },
  {
    id: 'nnn_cam_assignment',
    label: '3% Cap + CAM Cap & SBA Assignment Rights',
    snippet:
      'Escalation: 3.0% annual base rent cap; controllable NNN/CAM capped at 5% non-cumulative. Lease assignable to qualified SBA buyer with no profit-share transfer fee.',
  },
  {
    id: 'landlord_contact_checklist',
    label: 'Landlord Contact & Notice Checklist',
    snippet:
      'Landlord / PM: [Name] · Phone: [Phone] · Email: [Email] · Escalation Cap: 3% annual / CPI · Written Option Notice Deadline: [Date] (certified mail).',
  },
] as const;

export function applyLeaseNotesTemplate(existingNotes: string, templateId: string): string {
  const template = LEASE_NOTES_QUICK_FILL_TEMPLATES.find((item) => item.id === templateId);
  if (!template) return existingNotes;

  const trimmedExisting = existingNotes.trim();
  if (!trimmedExisting) {
    return template.snippet.slice(0, MAX_LOCATION_LEASE_NOTES_LENGTH);
  }
  if (trimmedExisting.includes(template.snippet)) {
    return trimmedExisting.slice(0, MAX_LOCATION_LEASE_NOTES_LENGTH);
  }
  return `${trimmedExisting}\n${template.snippet}`.slice(0, MAX_LOCATION_LEASE_NOTES_LENGTH);
}

export interface LocationFormInput {
  name: string;
  address: string;
  status: LocationStatus;
  monthlyRentInput: string;
  leaseExpirationDate?: string;
  leaseNotes?: string;
  tags?: string[];
}

export interface NormalizedLocationPayload {
  name: string;
  address: string;
  status: LocationStatus;
  monthlyRent: number;
  leaseExpirationDate: string;
  leaseNotes: string;
  tags: string[];
}

export function buildLocationFormValues(
  location: Pick<
    LocationRecord,
    'name' | 'address' | 'status' | 'monthlyRent' | 'leaseExpirationDate' | 'leaseNotes' | 'tags'
  >
): LocationFormInput {
  const base: LocationFormInput = {
    name: location.name,
    address: location.address,
    status: location.status,
    monthlyRentInput: Number.isFinite(location.monthlyRent)
      ? String(location.monthlyRent)
      : '0',
  };
  const normalizedLeaseDate = parseLeaseExpirationDate(location.leaseExpirationDate);
  if (normalizedLeaseDate) {
    base.leaseExpirationDate = normalizedLeaseDate;
  }
  if (typeof location.leaseNotes === 'string' && location.leaseNotes.trim().length > 0) {
    base.leaseNotes = location.leaseNotes.trim().slice(0, MAX_LOCATION_LEASE_NOTES_LENGTH);
  }
  if (Array.isArray(location.tags)) {
    base.tags = normalizeLocationTags(location.tags);
  }
  return base;
}

export function validateLocationFormInput(
  input: LocationFormInput
): { ok: true; data: NormalizedLocationPayload } | { ok: false; error: string } {
  const trimmedName = input.name.trim();
  const trimmedAddress = input.address.trim();
  const trimmedRent = input.monthlyRentInput.trim();
  const trimmedLeaseNotes = (input.leaseNotes ?? '').trim();
  const parsedRent = trimmedRent === '' ? 0 : Number(trimmedRent);

  if (!trimmedName) {
    return { ok: false, error: 'Enter a location name.' };
  }
  if (!trimmedAddress) {
    return { ok: false, error: 'Enter a street address or market area.' };
  }
  if (input.status !== 'active' && input.status !== 'setup' && input.status !== 'maintenance') {
    return { ok: false, error: 'Select a valid store status.' };
  }
  if (!Number.isFinite(parsedRent) || parsedRent < 0) {
    return { ok: false, error: 'Monthly rent must be a valid non-negative number.' };
  }
  if (parsedRent > MAX_LOCATION_MONTHLY_RENT) {
    return {
      ok: false,
      error: `Monthly rent cannot exceed $${MAX_LOCATION_MONTHLY_RENT.toLocaleString('en-US')}.`,
    };
  }
  if (trimmedLeaseNotes.length > MAX_LOCATION_LEASE_NOTES_LENGTH) {
    return {
      ok: false,
      error: `Landlord contact and renewal notes cannot exceed ${MAX_LOCATION_LEASE_NOTES_LENGTH.toLocaleString('en-US')} characters.`,
    };
  }

  const leaseCheck = validateLeaseExpirationInput(input.leaseExpirationDate);
  if (!leaseCheck.ok) {
    return { ok: false, error: leaseCheck.error };
  }

  return {
    ok: true,
    data: {
      name: trimmedName.slice(0, MAX_LOCATION_NAME_LENGTH),
      address: trimmedAddress.slice(0, MAX_LOCATION_ADDRESS_LENGTH),
      status: input.status,
      monthlyRent: Math.round(parsedRent * 100) / 100,
      leaseExpirationDate: leaseCheck.value,
      leaseNotes: trimmedLeaseNotes,
      tags: normalizeLocationTags(input.tags),
    },
  };
}



