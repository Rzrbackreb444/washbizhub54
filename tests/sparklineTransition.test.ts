import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKpiCardStaggerDelayMs,
  buildResampledSparklineGeometry,
  easeOutQuart,
  interpolateSparklineGeometry,
  resampleSparklineValues,
  SPARKLINE_RESAMPLE_COUNT,
} from '../src/engines/sparkline-transition';
import { buildMyStoresKpiMonthlySparklines } from '../src/engines/portfolio-analytics';
import type { EquipmentRecord, LocationRecord } from '../src/types/washbiz';

const SAMPLE_LOCATIONS: LocationRecord[] = [
  {
    id: 'loc-a',
    name: 'Westheimer Coin & Wash',
    address: '3400 Westheimer Rd, Houston, TX 77027',
    status: 'active',
    monthlyRent: 4600,
    monthlyRevenue: 31000,
    cleanbiScore: 87,
    createdAt: '2025-01-10T00:00:00.000Z',
  },
  {
    id: 'loc-b',
    name: 'Midtown Express Laundry',
    address: '1900 Bagby St, Houston, TX 77002',
    status: 'active',
    monthlyRent: 3800,
    monthlyRevenue: 24500,
    cleanbiScore: 83,
    createdAt: '2025-10-15T00:00:00.000Z',
  },
];

const SAMPLE_EQUIPMENT: EquipmentRecord[] = [
  {
    id: 'eq-a',
    locationId: 'loc-a',
    label: 'Dexter T-600 #1',
    category: 'Washer',
    capacity: '40 lb',
    status: 'operational',
    vendPrice: 6.25,
    createdAt: '2025-01-12T00:00:00.000Z',
  },
  {
    id: 'eq-b',
    locationId: 'loc-b',
    label: 'Speed Queen #2',
    category: 'Washer',
    capacity: '60 lb',
    status: 'service_due',
    vendPrice: 8.0,
    createdAt: '2025-10-20T00:00:00.000Z',
  },
];

test('resampleSparklineValues normalizes arbitrary date-range series lengths onto a fixed vertex grid', () => {
  const sixMonth = resampleSparklineValues([10, 14, 18, 22, 26, 30]);
  const twelveMonth = resampleSparklineValues([5, 6, 8, 9, 10, 12, 14, 16, 18, 22, 26, 30]);
  const single = resampleSparklineValues([42]);
  const empty = resampleSparklineValues([]);

  assert.equal(sixMonth.length, SPARKLINE_RESAMPLE_COUNT);
  assert.equal(twelveMonth.length, SPARKLINE_RESAMPLE_COUNT);
  assert.equal(single.length, SPARKLINE_RESAMPLE_COUNT);
  assert.equal(empty.length, SPARKLINE_RESAMPLE_COUNT);

  assert.equal(sixMonth[0], 10);
  assert.equal(sixMonth[sixMonth.length - 1], 30);
  assert.equal(twelveMonth[0], 5);
  assert.equal(twelveMonth[twelveMonth.length - 1], 30);
  assert.ok(single.every((v) => v === 42));
  assert.ok(empty.every((v) => v === 0));
});

test('interpolateSparklineGeometry smoothly morphs 6m to 12m KPI sparklines with ease-out quartic settling', () => {
  const sixMonthData = buildMyStoresKpiMonthlySparklines(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
    dateRange: '6m',
    referenceMonthIndex: 2,
    referenceYear: 2026,
  });
  const twelveMonthData = buildMyStoresKpiMonthlySparklines(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
    dateRange: '12m',
    referenceMonthIndex: 2,
    referenceYear: 2026,
  });

  const fromGeo = buildResampledSparklineGeometry(
    sixMonthData.lease.points.map((p) => p.value),
    76,
    28
  );
  const toGeo = buildResampledSparklineGeometry(
    twelveMonthData.lease.points.map((p) => p.value),
    76,
    28
  );

  assert.equal(fromGeo.points.length, SPARKLINE_RESAMPLE_COUNT);
  assert.equal(toGeo.points.length, SPARKLINE_RESAMPLE_COUNT);

  const frameStart = interpolateSparklineGeometry(fromGeo.points, toGeo.points, 0, 28);
  const frameMid = interpolateSparklineGeometry(fromGeo.points, toGeo.points, 0.5, 28);
  const frameEnd = interpolateSparklineGeometry(fromGeo.points, toGeo.points, 1, 28);

  assert.equal(frameStart.linePath, fromGeo.linePath);
  assert.equal(frameEnd.linePath, toGeo.linePath);
  assert.ok(frameMid.linePath.startsWith('M '));
  assert.ok(frameMid.areaPath.endsWith('Z'));
  assert.ok(!frameMid.linePath.includes('NaN'));
  assert.ok(frameMid.lastPoint !== null);

  // Ease-out quartic at t=0.5 should be 0.9375 (fast launch, smooth settle)
  assert.equal(easeOutQuart(0.5), 0.9375);
});

test('buildKpiCardStaggerDelayMs produces deterministic progressive delays for summary cards', () => {
  assert.deepEqual(
    [0, 1, 2, 3].map((idx) => buildKpiCardStaggerDelayMs(idx, 70)),
    [0, 70, 140, 210]
  );
  assert.equal(buildKpiCardStaggerDelayMs(-2, 70), 0);
});
