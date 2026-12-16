import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocationFormValues,
  countLocationsByStatus,
  cyclePortfolioMapType,
  filterLocations,
  formatBatchDeleteNotice,
  formatBatchStatusNotice,
  getVisibleSelectionState,
  LOCATION_STATUS_LEGEND_ITEMS,
  normalizePortfolioMapType,
  planBatchDeleteLocations,
  planBatchStatusUpdate,
  PORTFOLIO_MAP_TYPE_OPTIONS,
  reconcileSelectedLocationIds,
  sortLocations,
  toggleLocationSelection,
  toggleLocationSort,
  toggleLocationStatusFilter,
  toggleSelectAllVisible,
  validateLocationFormInput,
} from './portfolio-batch';
import type { LocationRecord } from '../types/washbiz';

function makeLocation(
  id: string,
  status: LocationRecord['status'] = 'active'
): Pick<LocationRecord, 'id' | 'name' | 'status'> {
  return { id, name: `Store ${id}`, status };
}

function makeFullLocation(
  id: string,
  name: string,
  address: string,
  status: LocationRecord['status']
): LocationRecord {
  return {
    id,
    name,
    address,
    status,
    monthlyRent: 4500,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('portfolio-batch map type helpers', () => {
  it('exposes roadmap, satellite, and terrain options in order', () => {
    assert.deepEqual(
      PORTFOLIO_MAP_TYPE_OPTIONS.map((o) => o.id),
      ['roadmap', 'satellite', 'terrain']
    );
  });

  it('normalizes valid and invalid map types safely', () => {
    assert.equal(normalizePortfolioMapType('roadmap'), 'roadmap');
    assert.equal(normalizePortfolioMapType('satellite'), 'satellite');
    assert.equal(normalizePortfolioMapType('terrain'), 'terrain');
    assert.equal(normalizePortfolioMapType('hybrid'), 'roadmap');
    assert.equal(normalizePortfolioMapType(null), 'roadmap');
  });

  it('cycles through roadmap -> satellite -> terrain -> roadmap', () => {
    assert.equal(cyclePortfolioMapType('roadmap'), 'satellite');
    assert.equal(cyclePortfolioMapType('satellite'), 'terrain');
    assert.equal(cyclePortfolioMapType('terrain'), 'roadmap');
  });
});

describe('portfolio-batch location selection helpers', () => {
  it('toggles individual location selection on and off', () => {
    const added = toggleLocationSelection(['loc-1'], 'loc-2');
    assert.deepEqual(added, ['loc-1', 'loc-2']);

    const removed = toggleLocationSelection(added, 'loc-1');
    assert.deepEqual(removed, ['loc-2']);
  });

  it('reconciles selected IDs by removing deleted stores and deduplicating', () => {
    const reconciled = reconcileSelectedLocationIds(
      ['loc-1', 'loc-deleted', 'loc-2', 'loc-1'],
      ['loc-1', 'loc-2', 'loc-3']
    );
    assert.deepEqual(reconciled, ['loc-1', 'loc-2']);
  });

  it('selects all visible locations and deselects visible while preserving off-filter selections', () => {
    const visible = ['loc-2', 'loc-3'];
    // Start with off-filter loc-1 and partial visible loc-2 selected
    const afterSelectAll = toggleSelectAllVisible(['loc-1', 'loc-2'], visible);
    assert.deepEqual(afterSelectAll, ['loc-1', 'loc-2', 'loc-3']);

    // Now all visible are selected -> toggling again removes visible only, preserving loc-1
    const afterDeselectVisible = toggleSelectAllVisible(afterSelectAll, visible);
    assert.deepEqual(afterDeselectVisible, ['loc-1']);
  });

  it('computes allSelected, someSelected (indeterminate), and hiddenSelectedCount accurately', () => {
    const visible = ['loc-1', 'loc-2', 'loc-3'];

    const none = getVisibleSelectionState([], visible);
    assert.equal(none.allSelected, false);
    assert.equal(none.someSelected, false);
    assert.equal(none.selectedVisibleCount, 0);

    const partial = getVisibleSelectionState(['loc-2', 'loc-hidden'], visible);
    assert.equal(partial.allSelected, false);
    assert.equal(partial.someSelected, true);
    assert.equal(partial.selectedVisibleCount, 1);
    assert.equal(partial.totalSelectedCount, 2);
    assert.equal(partial.hiddenSelectedCount, 1);

    const all = getVisibleSelectionState(['loc-1', 'loc-2', 'loc-3'], visible);
    assert.equal(all.allSelected, true);
    assert.equal(all.someSelected, false);
    assert.equal(all.selectedVisibleCount, 3);
    assert.equal(all.hiddenSelectedCount, 0);

    const emptyVisible = getVisibleSelectionState(['loc-1'], []);
    assert.equal(emptyVisible.allSelected, false);
    assert.equal(emptyVisible.someSelected, false);
    assert.equal(emptyVisible.hiddenSelectedCount, 1);
  });
});

describe('portfolio-batch status update planner', () => {
  it('skips locations already at target status and chunks writes safely', () => {
    const stores = [
      makeLocation('loc-1', 'active'),
      makeLocation('loc-2', 'maintenance'),
      makeLocation('loc-3', 'setup'),
      makeLocation('loc-4', 'active'),
      makeLocation('loc-5', 'active'),
    ];

    const plan = planBatchStatusUpdate(
      stores,
      ['loc-1', 'loc-2', 'loc-3', 'loc-4', 'loc-unknown'],
      'maintenance',
      2
    );

    assert.deepEqual(plan.targetIds, ['loc-1', 'loc-3', 'loc-4']);
    assert.equal(plan.unchangedCount, 1);
    assert.deepEqual(plan.chunkedBatches, [['loc-1', 'loc-3'], ['loc-4']]);
  });

  it('returns empty batches when every selected store already has target status', () => {
    const stores = [
      makeLocation('loc-1', 'maintenance'),
      makeLocation('loc-2', 'maintenance'),
    ];

    const plan = planBatchStatusUpdate(stores, ['loc-1', 'loc-2'], 'maintenance');
    assert.deepEqual(plan.targetIds, []);
    assert.equal(plan.unchangedCount, 2);
    assert.deepEqual(plan.chunkedBatches, []);
  });

  it('formats clear human-readable confirmation notices', () => {
    assert.equal(
      formatBatchStatusNotice(3, 0, 'Maintenance'),
      'Updated 3 stores to Maintenance.'
    );
    assert.equal(
      formatBatchStatusNotice(1, 2, 'Active'),
      'Updated 1 store to Active (2 already Active).'
    );
    assert.equal(
      formatBatchStatusNotice(0, 1, 'In Setup'),
      'The selected store is already set to In Setup.'
    );
    assert.equal(
      formatBatchStatusNotice(0, 4, 'Maintenance'),
      'All 4 selected stores are already set to Maintenance.'
    );
  });
});

describe('portfolio-batch status legend and filtering', () => {
  it('defines Active, In Setup, and Maintenance legend entries in order', () => {
    assert.deepEqual(
      LOCATION_STATUS_LEGEND_ITEMS.map((item) => ({ status: item.status, label: item.label })),
      [
        { status: 'active', label: 'Active' },
        { status: 'setup', label: 'In Setup' },
        { status: 'maintenance', label: 'Maintenance' },
      ]
    );
  });

  it('toggles status filter on click and resets to all when clicking the active status again', () => {
    assert.equal(toggleLocationStatusFilter('all', 'maintenance'), 'maintenance');
    assert.equal(toggleLocationStatusFilter('maintenance', 'active'), 'active');
    assert.equal(toggleLocationStatusFilter('active', 'active'), 'all');
  });

  it('counts locations per status accurately', () => {
    const counts = countLocationsByStatus([
      makeLocation('1', 'active'),
      makeLocation('2', 'active'),
      makeLocation('3', 'setup'),
      makeLocation('4', 'maintenance'),
    ]);
    assert.deepEqual(counts, { active: 2, setup: 1, maintenance: 1 });
  });

  it('filters locations by status and search query together', () => {
    const stores = [
      makeFullLocation('1', 'Midtown Wash', '100 Main St, Dallas TX', 'active'),
      makeFullLocation('2', 'Midtown Express', '200 Oak Ave, Dallas TX', 'maintenance'),
      makeFullLocation('3', 'Westside Spin', '300 Pine Rd, Austin TX', 'setup'),
    ];

    assert.deepEqual(
      filterLocations(stores, '', 'maintenance').map((s) => s.id),
      ['2']
    );
    assert.deepEqual(
      filterLocations(stores, 'midtown', 'active').map((s) => s.id),
      ['1']
    );
    assert.deepEqual(
      filterLocations(stores, 'in setup', 'all').map((s) => s.id),
      ['3']
    );
    assert.deepEqual(
      filterLocations(stores, 'austin', 'active').map((s) => s.id),
      []
    );
  });
});

describe('portfolio-batch location table sorting', () => {
  const stores: LocationRecord[] = [
    {
      id: 'loc-1',
      name: 'Southside Wash',
      address: '100 Main St',
      status: 'maintenance',
      monthlyRent: 6200,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'loc-2',
      name: 'Apex Laundromat',
      address: '200 Oak Ave',
      status: 'setup',
      monthlyRent: 3400,
      createdAt: '2026-01-02T00:00:00.000Z',
    },
    {
      id: 'loc-3',
      name: 'Midtown Spin',
      address: '300 Pine Rd',
      status: 'active',
      monthlyRent: 8900,
      createdAt: '2026-01-03T00:00:00.000Z',
    },
    {
      id: 'loc-4',
      name: 'Broad Street Wash',
      address: '400 Broad St',
      status: 'active',
      monthlyRent: 3400,
      createdAt: '2026-01-04T00:00:00.000Z',
    },
  ];

  it('toggles sort direction asc -> desc -> asc on same column and resets to asc on column switch', () => {
    const first = toggleLocationSort(null, 'name');
    assert.deepEqual(first, { column: 'name', direction: 'asc' });

    const second = toggleLocationSort(first, 'name');
    assert.deepEqual(second, { column: 'name', direction: 'desc' });

    const switched = toggleLocationSort(second, 'monthlyRent');
    assert.deepEqual(switched, { column: 'monthlyRent', direction: 'asc' });

    const toggledRent = toggleLocationSort(switched, 'monthlyRent');
    assert.deepEqual(toggledRent, { column: 'monthlyRent', direction: 'desc' });
  });

  it('sorts by Name ascending and descending without mutating input array', () => {
    const originalIds = stores.map((s) => s.id);

    const asc = sortLocations(stores, { column: 'name', direction: 'asc' });
    assert.deepEqual(
      asc.map((s) => s.name),
      ['Apex Laundromat', 'Broad Street Wash', 'Midtown Spin', 'Southside Wash']
    );

    const desc = sortLocations(stores, { column: 'name', direction: 'desc' });
    assert.deepEqual(
      desc.map((s) => s.name),
      ['Southside Wash', 'Midtown Spin', 'Broad Street Wash', 'Apex Laundromat']
    );

    assert.deepEqual(
      stores.map((s) => s.id),
      originalIds
    );
  });

  it('sorts by Monthly Rent ascending and descending with deterministic name tiebreaker', () => {
    const asc = sortLocations(stores, { column: 'monthlyRent', direction: 'asc' });
    assert.deepEqual(
      asc.map((s) => s.id),
      ['loc-2', 'loc-4', 'loc-1', 'loc-3']
    );

    const desc = sortLocations(stores, { column: 'monthlyRent', direction: 'desc' });
    assert.deepEqual(
      desc.map((s) => s.id),
      ['loc-3', 'loc-1', 'loc-2', 'loc-4']
    );
  });

  it('sorts by Status (Active -> In Setup -> Maintenance) ascending and descending', () => {
    const asc = sortLocations(stores, { column: 'status', direction: 'asc' });
    assert.deepEqual(
      asc.map((s) => s.id),
      ['loc-4', 'loc-3', 'loc-2', 'loc-1']
    );

    const desc = sortLocations(stores, { column: 'status', direction: 'desc' });
    assert.deepEqual(
      desc.map((s) => s.id),
      ['loc-1', 'loc-2', 'loc-4', 'loc-3']
    );
  });

  it('preserves original order when sortConfig is null', () => {
    const unsorted = sortLocations(stores, null);
    assert.deepEqual(
      unsorted.map((s) => s.id),
      stores.map((s) => s.id)
    );
  });
});

describe('portfolio-batch delete locations planner', () => {
  it('plans equipment unassignments before location deletions and chunks batches safely', () => {
    const locs = [{ id: 'loc-1' }, { id: 'loc-2' }, { id: 'loc-3' }];
    const eq = [
      { id: 'eq-1', locationId: 'loc-1' },
      { id: 'eq-2', locationId: 'loc-2' },
      { id: 'eq-3', locationId: 'loc-3' },
      { id: 'eq-4', locationId: '' },
    ];

    const plan = planBatchDeleteLocations(locs, eq, ['loc-1', 'loc-2', 'loc-missing'], 2);
    assert.deepEqual(plan.locationIds, ['loc-1', 'loc-2']);
    assert.deepEqual(plan.unassignedEquipmentIds, ['eq-1', 'eq-2']);
    assert.deepEqual(plan.chunkedBatches, [
      [
        { type: 'unassign_equipment', equipmentId: 'eq-1' },
        { type: 'unassign_equipment', equipmentId: 'eq-2' },
      ],
      [
        { type: 'delete_location', locationId: 'loc-1' },
        { type: 'delete_location', locationId: 'loc-2' },
      ],
    ]);
  });

  it('returns empty plan when no selected IDs match existing locations', () => {
    const plan = planBatchDeleteLocations([{ id: 'loc-1' }], [], ['loc-unknown']);
    assert.deepEqual(plan.locationIds, []);
    assert.deepEqual(plan.unassignedEquipmentIds, []);
    assert.deepEqual(plan.chunkedBatches, []);
  });

  it('formats clear human-readable batch delete confirmation notices', () => {
    assert.equal(formatBatchDeleteNotice(1, 0), 'Deleted 1 store.');
    assert.equal(formatBatchDeleteNotice(3, 0), 'Deleted 3 stores.');
    assert.equal(
      formatBatchDeleteNotice(2, 1),
      'Deleted 2 stores and unassigned 1 linked machine.'
    );
    assert.equal(
      formatBatchDeleteNotice(2, 5),
      'Deleted 2 stores and unassigned 5 linked machines.'
    );
  });
});

describe('portfolio-batch location edit & validation helpers', () => {
  it('pre-fills form values from an existing location record cleanly', () => {
    const prefilled = buildLocationFormValues({
      name: 'Midtown Express Wash',
      address: '410 Oak Ave, Dallas, TX',
      status: 'maintenance',
      monthlyRent: 4750.5,
    });
    assert.deepEqual(prefilled, {
      name: 'Midtown Express Wash',
      address: '410 Oak Ave, Dallas, TX',
      status: 'maintenance',
      monthlyRentInput: '4750.5',
    });

    const zeroRent = buildLocationFormValues({
      name: 'Owned Real Estate Store',
      address: '100 Main St',
      status: 'active',
      monthlyRent: 0,
    });
    assert.equal(zeroRent.monthlyRentInput, '0');
  });

  it('validates and normalizes location payloads within Firestore rules bounds', () => {
    const valid = validateLocationFormInput({
      name: '  Oak Cliff Spin  ',
      address: '  500 Jefferson Blvd, Dallas, TX  ',
      status: 'setup',
      monthlyRentInput: '4250.556',
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.data.name, 'Oak Cliff Spin');
      assert.equal(valid.data.address, '500 Jefferson Blvd, Dallas, TX');
      assert.equal(valid.data.status, 'setup');
      assert.equal(valid.data.monthlyRent, 4250.56);
    }

    const emptyName = validateLocationFormInput({
      name: '   ',
      address: '100 Main St',
      status: 'active',
      monthlyRentInput: '3000',
    });
    assert.equal(emptyName.ok, false);

    const emptyAddress = validateLocationFormInput({
      name: 'Store A',
      address: '',
      status: 'active',
      monthlyRentInput: '3000',
    });
    assert.equal(emptyAddress.ok, false);

    const negativeRent = validateLocationFormInput({
      name: 'Store A',
      address: '100 Main St',
      status: 'active',
      monthlyRentInput: '-50',
    });
    assert.equal(negativeRent.ok, false);

    const overCeilingRent = validateLocationFormInput({
      name: 'Store A',
      address: '100 Main St',
      status: 'active',
      monthlyRentInput: '2000000',
    });
    assert.equal(overCeilingRent.ok, false);
  });
});

describe('portfolio-batch performanceScore sorting', () => {
  it('defaults performanceScore first click to descending and toggles to ascending cleanly', () => {
    const first = toggleLocationSort(null, 'performanceScore');
    assert.deepEqual(first, { column: 'performanceScore', direction: 'desc' });

    const second = toggleLocationSort(first, 'performanceScore');
    assert.deepEqual(second, { column: 'performanceScore', direction: 'asc' });

    const switchToName = toggleLocationSort(second, 'name');
    assert.deepEqual(switchToName, { column: 'name', direction: 'asc' });
  });

  it('sorts locations accurately by performanceScore map with deterministic name tiebreakers', () => {
    const locations = [
      makeFullLocation('loc-a', 'Alpha Wash', '100 Main St', 'active', 4000),
      makeFullLocation('loc-b', 'Bravo Suds', '200 Oak St', 'active', 3500),
      makeFullLocation('loc-c', 'Charlie Express', '300 Elm St', 'maintenance', 5000),
      makeFullLocation('loc-d', 'Delta Laundromat', '400 Pine St', 'setup', 2500),
    ];
    const scores = new Map<string, number>([
      ['loc-a', 74],
      ['loc-b', 93],
      ['loc-c', 74],
      ['loc-d', 41],
    ]);

    const desc = sortLocations(locations, { column: 'performanceScore', direction: 'desc' }, scores);
    assert.deepEqual(
      desc.map((l) => l.id),
      ['loc-b', 'loc-a', 'loc-c', 'loc-d']
    );

    const asc = sortLocations(locations, { column: 'performanceScore', direction: 'asc' }, scores);
    assert.deepEqual(
      asc.map((l) => l.id),
      ['loc-d', 'loc-a', 'loc-c', 'loc-b']
    );
  });
});

describe('portfolio-batch leaseExpirationDate handling & sorting', () => {
  it('prefills and validates valid/empty/invalid lease expiration dates', () => {
    const prefilled = buildLocationFormValues({
      name: 'Midtown Express Wash',
      address: '410 Oak Ave, Dallas, TX',
      status: 'active',
      monthlyRent: 4500,
      leaseExpirationDate: '2027-09-30',
    });
    assert.equal(prefilled.leaseExpirationDate, '2027-09-30');

    const valid = validateLocationFormInput({
      name: 'Midtown Express Wash',
      address: '410 Oak Ave, Dallas, TX',
      status: 'active',
      monthlyRentInput: '4500',
      leaseExpirationDate: '2027-09-30',
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.data.leaseExpirationDate, '2027-09-30');
    }

    const cleared = validateLocationFormInput({
      name: 'Midtown Express Wash',
      address: '410 Oak Ave, Dallas, TX',
      status: 'active',
      monthlyRentInput: '4500',
      leaseExpirationDate: '',
    });
    assert.equal(cleared.ok, true);
    if (cleared.ok) {
      assert.equal(cleared.data.leaseExpirationDate, '');
    }

    const invalid = validateLocationFormInput({
      name: 'Midtown Express Wash',
      address: '410 Oak Ave, Dallas, TX',
      status: 'active',
      monthlyRentInput: '4500',
      leaseExpirationDate: '2026-02-30',
    });
    assert.equal(invalid.ok, false);
  });

  it('sorts locations by leaseExpiration soonest-first ascending and furthest-first descending with undated at bottom', () => {
    const stores: LocationRecord[] = [
      { ...makeFullLocation('loc-none', 'Alpha No Lease', '100 Main St', 'active'), leaseExpirationDate: undefined },
      { ...makeFullLocation('loc-late', 'Late Lease', '200 Oak St', 'active'), leaseExpirationDate: '2030-05-01' },
      { ...makeFullLocation('loc-soon', 'Soon Lease', '300 Elm St', 'active'), leaseExpirationDate: '2026-09-15' },
    ];

    const asc = sortLocations(stores, { column: 'leaseExpiration', direction: 'asc' });
    assert.deepEqual(
      asc.map((s) => s.id),
      ['loc-soon', 'loc-late', 'loc-none']
    );

    const desc = sortLocations(stores, { column: 'leaseExpiration', direction: 'desc' });
    assert.deepEqual(
      desc.map((s) => s.id),
      ['loc-late', 'loc-soon', 'loc-none']
    );
  });
});



