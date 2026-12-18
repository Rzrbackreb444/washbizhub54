import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocationEquipmentMaintenanceSummary,
  generateLocationEquipmentMaintenancePdfBytes,
} from './locationEquipmentMaintenancePdf';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';

const SAMPLE_LOCATION: LocationRecord = {
  id: 'loc-midtown',
  name: 'Midtown Express Wash',
  address: '410 Oak Ave, Suite B, Dallas, TX 75201',
  status: 'active',
  monthlyRent: 4800,
  leaseExpirationDate: '2034-06-30',
  cleanbiScore: 86,
};

const OTHER_LOCATION: LocationRecord = {
  id: 'loc-other',
  name: 'Westside Coin Laundry',
  address: '900 Pine St, Fort Worth, TX 76102',
  status: 'active',
  monthlyRent: 3900,
};

const SAMPLE_EQUIPMENT: EquipmentRecord[] = [
  {
    id: 'eq-1',
    locationId: 'loc-midtown',
    label: 'Dexter T-600 Washer #1',
    category: 'Washer',
    capacity: '40 lb',
    status: 'operational',
    vendPrice: 6.5,
    operatingHours: 1620,
    serviceIntervalHours: 1500,
  },
  {
    id: 'eq-2',
    locationId: 'loc-midtown',
    label: 'Speed Queen Stack Dryer #3',
    category: 'Dryer',
    capacity: '30 lb stack',
    status: 'service_due',
    vendPrice: 0.75,
    operatingHours: 1120,
    serviceIntervalHours: 1000,
  },
  {
    id: 'eq-3',
    locationId: 'loc-midtown',
    label: 'Lochinvar Boiler Bank',
    category: 'Water Heater',
    capacity: '500k BTU',
    status: 'out_of_service',
    vendPrice: 0,
  },
  {
    id: 'eq-other',
    locationId: 'loc-other',
    label: 'Unrelated Store Washer #9',
    category: 'Washer',
    capacity: '60 lb',
    status: 'operational',
    vendPrice: 8.0,
  },
];

describe('locationEquipmentMaintenancePdf', () => {
  it('scopes equipment and maintenance report strictly to the requested location', () => {
    const summary = buildLocationEquipmentMaintenanceSummary({
      location: SAMPLE_LOCATION,
      equipment: SAMPLE_EQUIPMENT,
      preparedFor: 'operator@washbizhub.com',
      generatedDateIso: '2026-12-17T12:00:00.000Z',
    });

    assert.equal(summary.locationEquipment.length, 3);
    assert.ok(summary.locationEquipment.every((eq) => eq.locationId === SAMPLE_LOCATION.id));
    assert.equal(summary.maintenanceReport.totalMachines, 3);
    assert.equal(summary.maintenanceReport.operationalCount, 1);
    assert.equal(summary.maintenanceReport.serviceDueCount, 1);
    assert.equal(summary.maintenanceReport.outOfServiceCount, 1);
    assert.equal(summary.maintenanceReport.overdueIntervalCount, 2);
    assert.ok(summary.depreciatedFmv > 0);
    assert.ok(summary.preventiveTasks.length >= 5);
  });

  it('generates a valid multi-page PDF 1.4 binary containing equipment ledger and maintenance schedule', () => {
    const bytes = generateLocationEquipmentMaintenancePdfBytes({
      location: SAMPLE_LOCATION,
      equipment: SAMPLE_EQUIPMENT,
      preparedFor: 'operator@washbizhub.com',
      generatedDateIso: '2026-12-17T12:00:00.000Z',
    });

    const text = Buffer.from(bytes).toString('latin1');
    assert.ok(text.startsWith('%PDF-1.4\n'), 'PDF should start with %PDF-1.4 header');
    assert.ok(text.includes('%%EOF'), 'PDF should end with %%EOF marker');
    assert.ok(text.includes('Midtown Express Wash'), 'PDF should include location name');
    assert.ok(text.includes('Dexter T-600 Washer #1'), 'PDF should include location washer');
    assert.ok(text.includes('Speed Queen Stack Dryer #3'), 'PDF should include location dryer');
    assert.ok(
      !text.includes('Unrelated Store Washer #9'),
      'PDF must not leak equipment from other locations'
    );
    assert.ok(
      text.includes('RECURRING PREVENTIVE MAINTENANCE SCHEDULE'),
      'PDF should include preventive maintenance schedule section'
    );
    assert.ok(
      text.includes('TECHNICIAN & OPERATOR PM SIGN-OFF'),
      'PDF should include technician sign-off block'
    );
  });

  it('handles locations with zero logged equipment gracefully and still emits PM schedule', () => {
    const bytes = generateLocationEquipmentMaintenancePdfBytes({
      location: OTHER_LOCATION,
      equipment: [],
      generatedDateIso: '2026-12-17T12:00:00.000Z',
    });

    const text = Buffer.from(bytes).toString('latin1');
    assert.ok(text.startsWith('%PDF-1.4\n'));
    assert.ok(text.includes('Westside Coin Laundry'));
    assert.ok(text.includes('No machines have been logged for this store yet'));
    assert.ok(text.includes('RECURRING PREVENTIVE MAINTENANCE SCHEDULE'));
  });
});
