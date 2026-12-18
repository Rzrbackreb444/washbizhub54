import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPortfolioEquipmentValuationSummary,
  generatePortfolioEquipmentValuationPdfBytes,
} from './portfolioEquipmentValuationPdf.ts';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';

const SAMPLE_LOCATIONS: LocationRecord[] = [
  {
    id: 'loc-1',
    name: 'Fort Smith Main St',
    address: '1420 Garrison Ave, Fort Smith, AR',
    status: 'active',
    monthlyRent: 4200,
    createdAt: '2024-01-10',
  },
  {
    id: 'loc-2',
    name: 'Rogers Express Wash',
    address: '800 W Walnut St, Rogers, AR',
    status: 'active',
    monthlyRent: 5100,
    createdAt: '2024-06-15',
  },
];

const SAMPLE_EQUIPMENT: EquipmentRecord[] = [
  {
    id: 'eq-1',
    locationId: 'loc-1',
    label: 'Speed Queen SC40 #01',
    category: 'Washer',
    capacity: '40 lb',
    status: 'operational',
    vendPrice: 6.5,
    createdAt: '2024-01-12',
  },
  {
    id: 'eq-2',
    locationId: 'loc-1',
    label: 'Dexter T-900 Express #02',
    category: 'Washer',
    capacity: '60 lb',
    status: 'service_due',
    vendPrice: 8.75,
    createdAt: '2024-01-12',
  },
  {
    id: 'eq-3',
    locationId: 'loc-2',
    label: 'Huebsch 30lb Stack Dryer #05',
    category: 'Dryer',
    capacity: '30 lb stack',
    status: 'out_of_service',
    vendPrice: 0.5,
    createdAt: '2024-06-20',
  },
];

test('buildPortfolioEquipmentValuationSummary maps tracked machines onto piecewise brand depreciation curves and per-store rollups', () => {
  const summary = buildPortfolioEquipmentValuationSummary({
    locations: SAMPLE_LOCATIONS,
    equipment: SAMPLE_EQUIPMENT,
    assumedFleetAgeYears: 7,
    infrastructurePerLocationUsd: 110_000,
  });

  assert.equal(summary.rows.length, 3);
  assert.equal(summary.operationalCount, 1);
  assert.equal(summary.serviceDueCount, 1);
  assert.equal(summary.outOfServiceCount, 1);

  assert.equal(summary.rows[0].brandId, 'speed_queen');
  assert.equal(summary.rows[0].condition, 'good');
  assert.equal(summary.rows[1].brandId, 'dexter');
  assert.equal(summary.rows[1].condition, 'fair');
  assert.equal(summary.rows[2].brandId, 'huebsch');
  assert.equal(summary.rows[2].condition, 'poor');

  assert.ok(summary.manifest.totalReplacementCost > 40_000);
  assert.ok(summary.manifest.depreciatedEquipmentFmv > 10_000);
  assert.equal(
    summary.manifest.assetFloorValue,
    summary.manifest.depreciatedEquipmentFmv + 220_000
  );
  assert.equal(summary.locationRollups.length, 2);
  assert.equal(summary.locationRollups[0].machineCount, 2);
  assert.equal(summary.locationRollups[1].machineCount, 1);
});

test('generatePortfolioEquipmentValuationPdfBytes builds a valid multi-page PDF 1.4 binary with Schedule A tables and disclaimer', () => {
  const pdfBytes = generatePortfolioEquipmentValuationPdfBytes({
    locations: SAMPLE_LOCATIONS,
    equipment: SAMPLE_EQUIPMENT,
    portfolioTitle: 'Arkansas Store Group',
    preparedFor: 'Nick Kremers',
    generatedDateIso: '2026-12-15',
  });

  const text = new TextDecoder().decode(pdfBytes);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.includes('%%EOF'));
  assert.ok(text.includes('EQUIPMENT DEPRECIATION & VALUATION REPORT'));
  assert.ok(text.includes('Fort Smith Main St'));
  assert.ok(text.includes('Speed Queen SC40 #01'));
  assert.ok(text.includes('Dexter T-900 Express #02'));
  assert.ok(text.includes('AAdvantage Laundry Systems'));
});
