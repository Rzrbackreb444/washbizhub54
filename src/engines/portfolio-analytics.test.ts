import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMaintenanceChecklistPdfBytes,
  buildMaintenanceHealthReport,
  buildPortfolioHistoricalTrend,
  buildPortfolioSummaryMetrics,
  buildPortfolioThreeYearForecast,
  buildRevenueToRentEfficiencyMetrics,
  buildSparklineGeometry,
  calculateLocationPerformanceScore,
  calculateStorePerformanceTrend,
  classifyLocationPerformanceTier,
  evaluateServiceIntervalAlerts,
  filterEquipmentByOverduePmHours,
  formatPortfolioTooltipCurrency,
  formatSignedPortfolioCurrency,
  isEquipmentPmServiceOverdue,
  resolveEquipmentServiceIntervalHours,
  scoreToPortfolioCleanbiGrade,
} from './portfolio-analytics';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';

const SAMPLE_LOCATIONS: LocationRecord[] = [
  {
    id: 'loc-1',
    name: 'Midtown Express Wash',
    address: '410 Oak Ave, Dallas, TX',
    status: 'active',
    monthlyRent: 3600,
    createdAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'loc-2',
    name: 'Westside Coin Laundry',
    address: '880 West Ave, Dallas, TX',
    status: 'maintenance',
    monthlyRent: 4800,
    createdAt: '2026-11-02T00:00:00.000Z',
  },
  {
    id: 'loc-3',
    name: 'Uptown Empty Shell',
    address: '210 Cedar St, Dallas, TX',
    status: 'setup',
    monthlyRent: 2500,
    createdAt: '2026-11-03T00:00:00.000Z',
  },
];

const SAMPLE_EQUIPMENT: EquipmentRecord[] = [
  {
    id: 'eq-1',
    locationId: 'loc-1',
    label: 'Washer 01',
    category: 'Washer',
    capacity: '40 lb',
    status: 'operational',
    vendPrice: 5.5,
    createdAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'eq-2',
    locationId: 'loc-1',
    label: 'Washer 02',
    category: 'Washer',
    capacity: '40 lb',
    status: 'service_due',
    vendPrice: 5.5,
    createdAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'eq-3',
    locationId: 'loc-2',
    label: 'Dryer 09',
    category: 'Dryer',
    capacity: '45 lb',
    status: 'out_of_service',
    vendPrice: 2.25,
    createdAt: '2026-11-02T00:00:00.000Z',
  },
];

test('buildMaintenanceHealthReport summarizes service_due and out_of_service across portfolio and per store', () => {
  const allReport = buildMaintenanceHealthReport(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, 'all');
  assert.equal(allReport.totalMachines, 3);
  assert.equal(allReport.operationalCount, 1);
  assert.equal(allReport.serviceDueCount, 1);
  assert.equal(allReport.outOfServiceCount, 1);
  assert.equal(allReport.flaggedCount, 2);
  assert.equal(allReport.healthPercent, 33);
  // Out of service sorted first
  assert.equal(allReport.flaggedItems[0].label, 'Dryer 09');
  assert.equal(allReport.flaggedItems[0].status, 'out_of_service');
  assert.equal(allReport.flaggedItems[1].label, 'Washer 02');

  const store1Report = buildMaintenanceHealthReport(
    SAMPLE_LOCATIONS,
    SAMPLE_EQUIPMENT,
    'loc-1'
  );
  assert.equal(store1Report.scopeLabel, 'Midtown Express Wash');
  assert.equal(store1Report.totalMachines, 2);
  assert.equal(store1Report.flaggedCount, 1);
  assert.equal(store1Report.healthPercent, 50);
});

test('buildRevenueToRentEfficiencyMetrics flags over-leased and no-equipment stores cleanly', () => {
  const metrics = buildRevenueToRentEfficiencyMetrics(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT);
  assert.equal(metrics.length, 3);
  const byId = new Map(metrics.map((m) => [m.locationId, m]));

  // loc-2: $4,800 / 1 machine = $4,800/machine -> over_leased
  assert.equal(byId.get('loc-2')?.rentPerMachine, 4800);
  assert.equal(byId.get('loc-2')?.efficiencyVerdict, 'over_leased');

  // loc-3: 0 machines -> no_equipment
  assert.equal(byId.get('loc-3')?.machineCount, 0);
  assert.equal(byId.get('loc-3')?.efficiencyVerdict, 'no_equipment');

  // loc-1: $3,600 / 2 machines = $1,800/machine -> over_leased
  assert.equal(byId.get('loc-1')?.rentPerMachine, 1800);
});

test('buildMaintenanceChecklistPdfBytes emits valid PDF 1.4 header, pages, and equipment items', () => {
  const report = buildMaintenanceHealthReport(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, 'loc-2');
  const pdfBytes = buildMaintenanceChecklistPdfBytes(report, '2026-11-28');
  const decoded = new TextDecoder().decode(pdfBytes);

  assert.ok(decoded.startsWith('%PDF-1.4'));
  assert.ok(decoded.includes('%%EOF'));
  assert.ok(decoded.includes('Westside Coin Laundry'));
  assert.ok(decoded.includes('Dryer 09'));
  assert.ok(decoded.includes('OUT OF SERVICE'));
});

test('buildPortfolioSummaryMetrics handles empty portfolio cleanly with zero totals and null CLEANBI score', () => {
  const summary = buildPortfolioSummaryMetrics([], []);
  assert.equal(summary.locationCount, 0);
  assert.equal(summary.activeLocationCount, 0);
  assert.equal(summary.totalPortfolioValue, 0);
  assert.equal(summary.averageStoreValue, 0);
  assert.equal(summary.averageCleanbiScore, null);
  assert.equal(summary.averageCleanbiGrade, null);
  assert.equal(summary.totalAnnualRevenue, 0);
  assert.equal(summary.totalMonthlyRevenue, 0);
  assert.equal(summary.totalMonthlyRent, 0);
  assert.equal(summary.rentToRevenuePercent, 0);
});

test('buildPortfolioSummaryMetrics computes dynamic portfolio value, average CLEANBI score, and annual revenue', () => {
  const summary = buildPortfolioSummaryMetrics(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
    syncedAddress: '410 Oak Ave, Dallas, TX',
    syncedCleanbiScore: 88,
  });

  assert.equal(summary.locationCount, 3);
  assert.equal(summary.activeLocationCount, 1);
  assert.equal(summary.totalMonthlyRent, 3600 + 4800 + 2500);
  assert.ok(summary.totalAnnualRevenue > 0);
  assert.equal(summary.totalAnnualRevenue, summary.totalMonthlyRevenue * 12);
  assert.ok(summary.totalPortfolioValue > 0);
  assert.ok(summary.averageCleanbiScore !== null);
  assert.ok(summary.averageCleanbiScore >= 30 && summary.averageCleanbiScore <= 100);

  // Synced CLEANBI address matches loc-1 exactly
  const loc1 = summary.stores.find((s) => s.locationId === 'loc-1');
  assert.equal(loc1?.cleanbiScore, 88);
  assert.equal(loc1?.cleanbiGrade, 'A');

  // Explicit persisted financial & CLEANBI fields override estimates cleanly
  const explicitLocations: LocationRecord[] = [
    {
      ...SAMPLE_LOCATIONS[0],
      monthlyRevenue: 24_000,
      cleanbiScore: 91,
      estimatedValue: 480_000,
    },
    {
      ...SAMPLE_LOCATIONS[1],
      monthlyRevenue: 16_000,
      cleanbiScore: 73,
      estimatedValue: 310_000,
    },
  ];
  const explicitSummary = buildPortfolioSummaryMetrics(explicitLocations, []);
  assert.equal(explicitSummary.totalPortfolioValue, 790_000);
  assert.equal(explicitSummary.averageStoreValue, 395_000);
  assert.equal(explicitSummary.averageCleanbiScore, 82);
  assert.equal(explicitSummary.averageCleanbiGrade, scoreToPortfolioCleanbiGrade(82));
  assert.equal(explicitSummary.totalMonthlyRevenue, 40_000);
  assert.equal(explicitSummary.totalAnnualRevenue, 480_000);
});

test('buildPortfolioHistoricalTrend generates 12 reconciled monthly points for revenue and rental cost', () => {
  const locationsWithRevenue: LocationRecord[] = [
    {
      ...SAMPLE_LOCATIONS[0],
      monthlyRevenue: 22_000,
      monthlyRent: 3_600,
    },
    {
      ...SAMPLE_LOCATIONS[1],
      status: 'active',
      monthlyRevenue: 18_000,
      monthlyRent: 3_400,
    },
  ];

  const trend = buildPortfolioHistoricalTrend(locationsWithRevenue, [], {
    referenceMonthIndex: 10, // Nov
  });

  assert.equal(trend.series.length, 12);
  assert.equal(trend.series[0].period, 'Dec');
  assert.equal(trend.series[11].period, 'Nov');
  assert.equal(trend.ttmRevenue, 40_000 * 12);
  assert.equal(trend.ttmRentalCost, 7_000 * 12);
  assert.equal(trend.averageMonthlyRevenue, 40_000);
  assert.equal(trend.averageMonthlyRent, 7_000);
  assert.equal(trend.sbaRentCeilingMonthly, 8_000);
  assert.equal(trend.series[0].revenueMomPercent, null);
  assert.ok(typeof trend.series[1].revenueMomPercent === 'number');
  assert.equal(trend.series[11].netAfterRent, trend.series[11].monthlyRevenue - 7_000);

  // Empty portfolio returns 12 zeroed points without NaN
  const emptyTrend = buildPortfolioHistoricalTrend([], [], { referenceMonthIndex: 5 });
  assert.equal(emptyTrend.series.length, 12);
  assert.equal(emptyTrend.ttmRevenue, 0);
  assert.equal(emptyTrend.ttmRentalCost, 0);
  assert.equal(emptyTrend.peakRevenuePeriod, null);
  for (const pt of emptyTrend.series) {
    assert.equal(Number.isNaN(pt.monthlyRevenue), false);
    assert.equal(Number.isNaN(pt.monthlyRent), false);
    assert.equal(Number.isNaN(pt.rentToRevenuePercent), false);
  }
});

test('buildPortfolioHistoricalTrend filters series and summary metrics for Last 6 Months, Year-to-Date, and All Time', () => {
  const locationsWithRevenue: LocationRecord[] = [
    {
      ...SAMPLE_LOCATIONS[0],
      monthlyRevenue: 30_000,
      monthlyRent: 4_500,
    },
  ];

  // Last 6 Months ending Nov 2026 -> Jun..Nov (6 points), all points have real MoM % vs prior month
  const sixMonth = buildPortfolioHistoricalTrend(locationsWithRevenue, [], {
    dateRange: '6m',
    referenceMonthIndex: 10,
    referenceYear: 2026,
  });
  assert.equal(sixMonth.dateRange, '6m');
  assert.equal(sixMonth.rangeLabel, 'Last 6 Months');
  assert.equal(sixMonth.series.length, 6);
  assert.equal(sixMonth.series[0].fullPeriodLabel, 'Jun 2026');
  assert.equal(sixMonth.series[5].fullPeriodLabel, 'Nov 2026');
  assert.ok(typeof sixMonth.series[0].revenueMomPercent === 'number');
  assert.equal(
    sixMonth.periodRevenue,
    sixMonth.series.reduce((sum, p) => sum + p.monthlyRevenue, 0)
  );
  assert.equal(sixMonth.periodRentalCost, 4_500 * 6);

  // Year-to-Date in Nov 2026 -> Jan..Nov (11 points)
  const ytd = buildPortfolioHistoricalTrend(locationsWithRevenue, [], {
    dateRange: 'ytd',
    referenceMonthIndex: 10,
    referenceYear: 2026,
  });
  assert.equal(ytd.dateRange, 'ytd');
  assert.equal(ytd.rangeLabel, 'Year-to-Date');
  assert.equal(ytd.series.length, 11);
  assert.equal(ytd.series[0].fullPeriodLabel, 'Jan 2026');
  assert.equal(ytd.series[10].fullPeriodLabel, 'Nov 2026');
  assert.ok(ytd.periodRevenue > sixMonth.periodRevenue);

  // All Time -> 24 months (Dec 2024 .. Nov 2026), baseline first point has null MoM, trailing 12M reconciles to annual revenue
  const allTime = buildPortfolioHistoricalTrend(locationsWithRevenue, [], {
    dateRange: 'all',
    referenceMonthIndex: 10,
    referenceYear: 2026,
  });
  assert.equal(allTime.dateRange, 'all');
  assert.equal(allTime.rangeLabel, 'All Time');
  assert.equal(allTime.series.length, 24);
  assert.equal(allTime.series[0].fullPeriodLabel, 'Dec 2024');
  assert.equal(allTime.series[0].revenueMomPercent, null);
  assert.equal(allTime.series[23].fullPeriodLabel, 'Nov 2026');
  assert.equal(allTime.ttmRevenue, 30_000 * 12);
  assert.ok(allTime.periodRevenue > allTime.ttmRevenue);
  assert.ok(typeof allTime.periodGrowthPercent === 'number');
});

test('buildPortfolioHistoricalTrend computes forward projectedSeries driven by ActiveDealContext assumptions and date range', () => {
  const locationsWithRevenue: LocationRecord[] = [
    {
      ...SAMPLE_LOCATIONS[0],
      monthlyRevenue: 40_000,
      monthlyRent: 6_000,
    },
  ];

  // Date range synchronization: 6m -> 6, ytd (Nov) -> 11, all -> 24 projected points
  const proj6m = buildPortfolioHistoricalTrend(locationsWithRevenue, [], {
    dateRange: '6m',
    referenceMonthIndex: 10,
    referenceYear: 2026,
    projectionAssumptions: { cleanbiBand: 'B', valueAddChips: [] },
  });
  const projYtd = buildPortfolioHistoricalTrend(locationsWithRevenue, [], {
    dateRange: 'ytd',
    referenceMonthIndex: 10,
    referenceYear: 2026,
    projectionAssumptions: { cleanbiBand: 'B', valueAddChips: [] },
  });
  const projAll = buildPortfolioHistoricalTrend(locationsWithRevenue, [], {
    dateRange: 'all',
    referenceMonthIndex: 10,
    referenceYear: 2026,
    projectionAssumptions: { cleanbiBand: 'B', valueAddChips: [] },
  });

  assert.equal(proj6m.projectedSeries.length, 6);
  assert.equal(projYtd.projectedSeries.length, 11);
  assert.equal(projAll.projectedSeries.length, 24);
  assert.equal(proj6m.projectedSeries[0].fullPeriodLabel, 'Dec 2026 (Proj.)');

  // Higher CLEANBI band + value-add levers strictly increase projected upside over baseline
  const conservative = buildPortfolioHistoricalTrend(locationsWithRevenue, [], {
    dateRange: '12m',
    referenceMonthIndex: 10,
    referenceYear: 2026,
    projectionAssumptions: { cleanbiBand: 'C', valueAddChips: [] },
  });
  const valueAdd = buildPortfolioHistoricalTrend(locationsWithRevenue, [], {
    dateRange: '12m',
    referenceMonthIndex: 10,
    referenceYear: 2026,
    projectionAssumptions: {
      cleanbiBand: 'A',
      valueAddChips: ['vend_price_lift', 'wdf', 'dexter_retool'],
    },
  });

  assert.ok(valueAdd.projectedPeriodRevenue > conservative.projectedPeriodRevenue);
  assert.ok(valueAdd.projectedUpsideDollars > conservative.projectedUpsideDollars);
  assert.ok(valueAdd.projectedUpsidePercent > conservative.projectedUpsidePercent);
  assert.ok(valueAdd.activeProjectionDrivers.some((d) => d.includes('Vend Price Lift')));
  assert.ok(valueAdd.activeProjectionDrivers.some((d) => d.includes('Wash-Dry-Fold')));

  // Real estate owned holds rent flat (0% escalation) across 24 months vs 3% escalation when leased
  const leased24m = buildPortfolioHistoricalTrend(locationsWithRevenue, [], {
    dateRange: 'all',
    referenceMonthIndex: 10,
    referenceYear: 2026,
    projectionAssumptions: { cleanbiBand: 'B', realEstateIncluded: false },
  });
  const owned24m = buildPortfolioHistoricalTrend(locationsWithRevenue, [], {
    dateRange: 'all',
    referenceMonthIndex: 10,
    referenceYear: 2026,
    projectionAssumptions: { cleanbiBand: 'B', realEstateIncluded: true },
  });

  assert.equal(owned24m.projectedSeries[0].projectedRent, 6_000);
  assert.equal(owned24m.projectedSeries[23].projectedRent, 6_000);
  assert.ok(leased24m.projectedSeries[23].projectedRent > owned24m.projectedSeries[23].projectedRent);
});

test('formatPortfolioTooltipCurrency and formatSignedPortfolioCurrency format all tooltip payloads with explicit USD symbols', () => {
  assert.equal(formatPortfolioTooltipCurrency(34_250), '$34,250');
  assert.equal(formatPortfolioTooltipCurrency('18400'), '$18,400');
  assert.equal(formatPortfolioTooltipCurrency([9_500, 12_000]), '$9,500');
  assert.equal(formatPortfolioTooltipCurrency(-1_250), '-$1,250');
  assert.equal(formatPortfolioTooltipCurrency(0), '$0');
  assert.equal(formatPortfolioTooltipCurrency(undefined), '$0');
  assert.equal(formatPortfolioTooltipCurrency(Number.NaN), '$0');

  assert.equal(formatSignedPortfolioCurrency(4_200), '+$4,200');
  assert.equal(formatSignedPortfolioCurrency(-450), '-$450');
  assert.equal(formatSignedPortfolioCurrency(0), '$0');
});

test('buildPortfolioHistoricalTrend computes reconciled Estimated Portfolio Value series across date ranges', () => {
  const locationsWithValue: LocationRecord[] = [
    {
      ...SAMPLE_LOCATIONS[0],
      monthlyRevenue: 26_000,
      monthlyRent: 4_200,
      estimatedValue: 540_000,
    },
    {
      ...SAMPLE_LOCATIONS[1],
      status: 'active',
      monthlyRevenue: 19_000,
      monthlyRent: 3_400,
      estimatedValue: 380_000,
    },
  ];

  const trend6m = buildPortfolioHistoricalTrend(locationsWithValue, SAMPLE_EQUIPMENT, {
    dateRange: '6m',
    referenceMonthIndex: 10,
    referenceYear: 2026,
  });
  const trendYtd = buildPortfolioHistoricalTrend(locationsWithValue, SAMPLE_EQUIPMENT, {
    dateRange: 'ytd',
    referenceMonthIndex: 10,
    referenceYear: 2026,
  });
  const trendAll = buildPortfolioHistoricalTrend(locationsWithValue, SAMPLE_EQUIPMENT, {
    dateRange: 'all',
    referenceMonthIndex: 10,
    referenceYear: 2026,
  });

  // Series lengths match date ranges cleanly
  assert.equal(trend6m.series.length, 6);
  assert.equal(trendYtd.series.length, 11);
  assert.equal(trendAll.series.length, 24);

  // Terminal month reconciles exactly to summary.totalPortfolioValue ($920,000)
  assert.equal(trend6m.periodEndPortfolioValue, 920_000);
  assert.equal(trendYtd.periodEndPortfolioValue, 920_000);
  assert.equal(trendAll.periodEndPortfolioValue, 920_000);
  assert.equal(trendAll.series[23].estimatedPortfolioValue, 920_000);

  // All-Time shows positive appreciation from prior-year ramp to current portfolio value
  assert.ok(trendAll.periodValueChangeDollars > 0);
  assert.ok(
    trendAll.periodValueChangePercent !== null && trendAll.periodValueChangePercent > 0
  );
  assert.equal(trendAll.series[0].portfolioValueMomPercent, null);
  assert.ok(typeof trend6m.series[0].portfolioValueMomPercent === 'number');
  assert.ok(trendAll.peakPortfolioValue >= 920_000);
  assert.ok(trendAll.peakPortfolioValuePeriod !== null);
  assert.ok(trendAll.averagePortfolioValue > 0);

  // Empty portfolio produces zeroed valuation points with zero NaNs
  const emptyTrend = buildPortfolioHistoricalTrend([], [], {
    dateRange: '6m',
    referenceMonthIndex: 10,
    referenceYear: 2026,
  });
  assert.equal(emptyTrend.periodEndPortfolioValue, 0);
  assert.equal(emptyTrend.periodValueChangeDollars, 0);
  assert.equal(emptyTrend.periodValueChangePercent, null);
  assert.equal(emptyTrend.peakPortfolioValuePeriod, null);
  for (const pt of emptyTrend.series) {
    assert.equal(pt.estimatedPortfolioValue, 0);
    assert.equal(pt.portfolioValueMomPercent, null);
  }
});

test('calculateLocationPerformanceScore combines CLEANBI, revenue velocity, and rent efficiency deterministically', () => {
  // Flagship A-grade store: CLEANBI 92 (46/50) + $32k/mo (35/35) + 15% rent (15/15) = 96
  const flagship = calculateLocationPerformanceScore({
    cleanbiScore: 92,
    monthlyRevenue: 32_000,
    monthlyRent: 4_800,
  });
  assert.equal(flagship.breakdown.cleanbiComponent, 46);
  assert.equal(flagship.breakdown.revenueComponent, 35);
  assert.equal(flagship.breakdown.efficiencyComponent, 15);
  assert.equal(flagship.score, 96);
  assert.equal(flagship.tier, 'Top Performer');

  // Stabilized neighborhood store: CLEANBI 78 (39/50) + $15k/mo (22/35) + 20% rent (11/15) = 72
  const stabilized = calculateLocationPerformanceScore({
    cleanbiScore: 78,
    monthlyRevenue: 15_000,
    monthlyRent: 3_000,
  });
  assert.equal(stabilized.score, 72);
  assert.equal(stabilized.tier, 'Strong');

  // Watch store: CLEANBI 68 (34/50) + $9k/mo (13/35) + 25% rent (6/15) = 53
  const watchStore = calculateLocationPerformanceScore({
    cleanbiScore: 68,
    monthlyRevenue: 9_000,
    monthlyRent: 2_250,
  });
  assert.equal(watchStore.tier, 'Watch');
  assert.ok(watchStore.score >= 52 && watchStore.score < 68);

  // Zero-revenue setup store: only CLEANBI contributes, zero NaNs
  const zeroRev = calculateLocationPerformanceScore({
    cleanbiScore: 60,
    monthlyRevenue: 0,
    monthlyRent: 3_500,
  });
  assert.equal(zeroRev.breakdown.cleanbiComponent, 30);
  assert.equal(zeroRev.breakdown.revenueComponent, 0);
  assert.equal(zeroRev.breakdown.efficiencyComponent, 0);
  assert.equal(zeroRev.score, 30);
  assert.equal(zeroRev.tier, 'At Risk');

  assert.equal(classifyLocationPerformanceTier(82), 'Top Performer');
  assert.equal(classifyLocationPerformanceTier(68), 'Strong');
  assert.equal(classifyLocationPerformanceTier(52), 'Watch');
  assert.equal(classifyLocationPerformanceTier(51), 'At Risk');

  const summary = buildPortfolioSummaryMetrics(
    [
      {
        ...SAMPLE_LOCATIONS[0],
        cleanbiScore: 91,
        monthlyRevenue: 28_500,
        monthlyRent: 4_500,
      },
      {
        ...SAMPLE_LOCATIONS[1],
        cleanbiScore: 54,
        monthlyRevenue: 8_000,
        monthlyRent: 2_600,
      },
    ],
    SAMPLE_EQUIPMENT
  );

  const highStore = summary.stores.find((s) => s.locationId === 'loc-1');
  const lowStore = summary.stores.find((s) => s.locationId === 'loc-2');
  assert.ok(highStore && lowStore);
  assert.ok(highStore.performanceScore > lowStore.performanceScore);
  assert.equal(highStore.performanceTier, 'Top Performer');
  assert.equal(lowStore.performanceTier, 'At Risk');
  assert.equal(highStore.performanceTrend.direction, 'improving');
  assert.equal(lowStore.performanceTrend.direction, 'declining');
});

test('calculateStorePerformanceTrend produces improving, declining, stable, and explicit previous-period trends reconciled to currentScore', () => {
  // Active flagship store -> improving trajectory reconciled to 92
  const improving = calculateStorePerformanceTrend({
    currentScore: 92,
    cleanbiScore: 90,
    monthlyRevenue: 28_000,
    monthlyRent: 4_200,
    rentToRevenuePercent: 15,
    status: 'active',
    machineCount: 24,
    operationalCount: 24,
    dateRange: '6m',
    referenceMonthIndex: 10,
    referenceYear: 2026,
  });
  assert.equal(improving.direction, 'improving');
  assert.ok(improving.deltaPoints > 0);
  assert.equal(improving.points.length, 6);
  assert.equal(improving.points[improving.points.length - 1].score, 92);
  assert.equal(improving.points[improving.points.length - 2].score, improving.previousPeriodScore);
  assert.equal(improving.currentPeriodLabel, 'Nov 2026');
  assert.equal(improving.previousPeriodLabel, 'Oct 2026');

  // Maintenance store with downed fleet -> declining trajectory
  const declining = calculateStorePerformanceTrend({
    currentScore: 61,
    cleanbiScore: 70,
    monthlyRevenue: 11_000,
    monthlyRent: 3_400,
    rentToRevenuePercent: 30.9,
    status: 'maintenance',
    machineCount: 10,
    operationalCount: 5,
    dateRange: '12m',
    referenceMonthIndex: 10,
    referenceYear: 2026,
  });
  assert.equal(declining.direction, 'declining');
  assert.ok(declining.deltaPoints < 0);
  assert.equal(declining.points[declining.points.length - 1].score, 61);
  assert.equal(declining.previousPeriodLabel, 'Sep 2026');

  // Explicit previousPerformanceScore takes exact precedence
  const explicitDrop = calculateStorePerformanceTrend({
    currentScore: 74,
    cleanbiScore: 80,
    monthlyRevenue: 18_000,
    monthlyRent: 3_200,
    rentToRevenuePercent: 17.8,
    status: 'active',
    machineCount: 15,
    operationalCount: 15,
    previousPerformanceScore: 81,
    dateRange: 'all',
    referenceMonthIndex: 10,
    referenceYear: 2026,
  });
  assert.equal(explicitDrop.previousPeriodScore, 81);
  assert.equal(explicitDrop.deltaPoints, -7);
  assert.equal(explicitDrop.direction, 'declining');

  // Pre-revenue setup store -> stable zero delta
  const stable = calculateStorePerformanceTrend({
    currentScore: 30,
    cleanbiScore: 60,
    monthlyRevenue: 0,
    monthlyRent: 2_500,
    rentToRevenuePercent: 0,
    status: 'setup',
    machineCount: 0,
    operationalCount: 0,
    dateRange: 'ytd',
    referenceMonthIndex: 10,
    referenceYear: 2026,
  });
  assert.equal(stable.direction, 'stable');
  assert.equal(stable.deltaPoints, 0);
  assert.ok(stable.points.length >= 2);
});

test('buildSparklineGeometry generates valid non-NaN SVG paths for improving, declining, flat, single, and empty series', () => {
  const rising = buildSparklineGeometry([72, 74, 77, 80, 84, 88], 56, 20, 2.5);
  assert.equal(rising.points.length, 6);
  assert.ok(rising.linePath.startsWith('M '));
  assert.ok(rising.areaPath.endsWith('Z'));
  // Higher score sits closer to top (smaller Y coordinate in SVG)
  assert.ok(rising.points[5].y < rising.points[0].y);

  const flat = buildSparklineGeometry([60, 60, 60, 60], 56, 20, 2.5);
  assert.equal(flat.points.length, 4);
  for (const pt of flat.points) {
    assert.equal(Number.isNaN(pt.x), false);
    assert.equal(Number.isNaN(pt.y), false);
    assert.equal(pt.y, flat.points[0].y);
  }

  const single = buildSparklineGeometry([80], 56, 20, 2.5);
  assert.equal(single.points.length, 1);
  assert.equal(single.areaPath, '');

  const empty = buildSparklineGeometry([], 56, 20, 2.5);
  assert.equal(empty.points.length, 0);
  assert.equal(empty.linePath, '');
});

test('buildPortfolioThreeYearForecast reconciles 36 monthly, 12 quarterly, and 3 annual buckets identically', () => {
  const forecast = buildPortfolioThreeYearForecast(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
    referenceDate: new Date(2026, 10, 15),
    projectionAssumptions: {
      cleanbiBand: 'A',
      valueAddChips: ['wdf', 'vend_price_lift'],
    },
  });

  assert.equal(forecast.monthlySeries.length, 36);
  assert.equal(forecast.quarterlySeries.length, 12);
  assert.equal(forecast.yearSummaries.length, 3);
  assert.ok(forecast.currentAnnualRunRate > 0);

  // Sum of monthly buckets must match quarterly and annual totals to the exact dollar
  const sumMonthlyBase = forecast.monthlySeries.reduce((s, p) => s + p.baseRevenue, 0);
  const sumQuarterlyBase = forecast.quarterlySeries.reduce((s, p) => s + p.baseRevenue, 0);
  const sumAnnualBase = forecast.yearSummaries.reduce((s, y) => s + y.baseRevenue, 0);
  assert.equal(sumMonthlyBase, forecast.threeYearTotalBase);
  assert.equal(sumQuarterlyBase, forecast.threeYearTotalBase);
  assert.equal(sumAnnualBase, forecast.threeYearTotalBase);

  const sumMonthlyUpside = forecast.monthlySeries.reduce((s, p) => s + p.upsideRevenue, 0);
  const sumQuarterlyUpside = forecast.quarterlySeries.reduce((s, p) => s + p.upsideRevenue, 0);
  assert.equal(sumMonthlyUpside, forecast.threeYearTotalUpside);
  assert.equal(sumQuarterlyUpside, forecast.threeYearTotalUpside);

  // Monotonic scenario ordering: upside >= base >= conservative at every period
  for (const pt of forecast.monthlySeries) {
    assert.ok(pt.upsideRevenue >= pt.baseRevenue);
    assert.ok(pt.baseRevenue >= pt.conservativeRevenue);
  }
  assert.ok(forecast.threeYearTotalUpside > forecast.threeYearTotalBase);
  assert.ok(forecast.threeYearTotalBase > forecast.threeYearTotalConservative);
  assert.ok(forecast.year3AnnualBase > forecast.yearSummaries[0].baseRevenue);
  assert.ok(forecast.cagrUpsidePercent > forecast.cagrBasePercent);
  assert.ok(forecast.cagrBasePercent > forecast.cagrConservativePercent);
  assert.ok(forecast.year3ExitValueUpside >= forecast.year3ExitValueBase);
  assert.ok(forecast.year3ExitValueBase >= forecast.year3ExitValueConservative);
  assert.ok(forecast.activeDrivers.some((d) => d.includes('Wash-Dry-Fold')));
});

test('buildPortfolioThreeYearForecast respects growth overrides, owned real estate, and empty portfolios', () => {
  const ownedReForecast = buildPortfolioThreeYearForecast(SAMPLE_LOCATIONS, SAMPLE_EQUIPMENT, {
    referenceDate: new Date(2026, 10, 15),
    annualGrowthOverridePercent: 10,
    projectionAssumptions: {
      realEstateIncluded: true,
    },
  });

  assert.equal(ownedReForecast.leaseEscalationPercent, 0);
  assert.equal(ownedReForecast.baseAnnualRatePercent, 10);
  // Rent stays flat across all 3 years when lease escalation is 0%
  assert.equal(
    ownedReForecast.yearSummaries[0].projectedRent,
    ownedReForecast.yearSummaries[2].projectedRent
  );

  // Empty portfolio produces finite zeroes with zero NaN/Infinity
  const emptyForecast = buildPortfolioThreeYearForecast([], [], {
    referenceDate: new Date(2026, 10, 15),
  });
  assert.equal(emptyForecast.currentAnnualRunRate, 0);
  assert.equal(emptyForecast.threeYearTotalBase, 0);
  assert.equal(emptyForecast.threeYearTotalUpside, 0);
  assert.equal(emptyForecast.cagrBasePercent, 0);
  assert.equal(emptyForecast.monthlySeries.length, 36);
  assert.equal(emptyForecast.quarterlySeries.length, 12);
  assert.equal(emptyForecast.yearSummaries.length, 3);
  for (const pt of emptyForecast.quarterlySeries) {
    assert.equal(Number.isFinite(pt.baseRevenue), true);
    assert.equal(Number.isFinite(pt.rentToRevenueBasePercent), true);
  }
});

test('evaluateServiceIntervalAlerts flags approaching, overdue, and critical operating hours in priority order and emits them in checklist PDF', () => {
  const meteredEquipment: EquipmentRecord[] = [
    {
      id: 'eq-ok',
      locationId: 'loc-1',
      label: 'Washer 01',
      category: 'Washer',
      capacity: '40 lb',
      status: 'operational',
      vendPrice: 5.5,
      operatingHours: 800,
      serviceIntervalHours: 1500,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: 'eq-approaching',
      locationId: 'loc-1',
      label: 'Dryer 04',
      category: 'Dryer',
      capacity: '45 lb',
      status: 'operational',
      vendPrice: 2.5,
      operatingHours: 940,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: 'eq-overdue',
      locationId: 'loc-1',
      label: 'Washer 07',
      category: 'Washer',
      capacity: '60 lb',
      status: 'operational',
      vendPrice: 7.5,
      operatingHours: 1650,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: 'eq-critical',
      locationId: 'loc-2',
      label: 'Dryer 12',
      category: 'Dryer',
      capacity: '75 lb',
      status: 'service_due',
      vendPrice: 3.0,
      operatingHours: 1400,
      serviceIntervalHours: 1000,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
  ];

  assert.equal(resolveEquipmentServiceIntervalHours(meteredEquipment[1]), 1000);
  assert.equal(resolveEquipmentServiceIntervalHours(meteredEquipment[2]), 1500);

  const alerts = evaluateServiceIntervalAlerts(SAMPLE_LOCATIONS, meteredEquipment, 'all');
  assert.equal(alerts.length, 3);
  assert.equal(alerts[0].equipmentId, 'eq-critical');
  assert.equal(alerts[0].severity, 'critical');
  assert.equal(alerts[0].hoursOverdue, 400);
  assert.equal(alerts[1].equipmentId, 'eq-overdue');
  assert.equal(alerts[1].severity, 'overdue');
  assert.equal(alerts[1].hoursOverdue, 150);
  assert.equal(alerts[2].equipmentId, 'eq-approaching');
  assert.equal(alerts[2].severity, 'approaching');
  assert.equal(alerts[2].hoursOverdue, -60);

  const report = buildMaintenanceHealthReport(SAMPLE_LOCATIONS, meteredEquipment, 'all');
  assert.equal(report.monitoredHoursCount, 4);
  assert.equal(report.criticalOverdueCount, 1);
  assert.equal(report.overdueIntervalCount, 2);
  assert.equal(report.approachingIntervalCount, 1);

  const pdfBytes = buildMaintenanceChecklistPdfBytes(report, '2026-12-16');
  const decoded = new TextDecoder().decode(pdfBytes);
  assert.ok(decoded.includes('OPERATING HOURS EXCEEDING SERVICE INTERVAL'));
  assert.ok(decoded.includes('Dryer 12'));
  assert.ok(decoded.includes('Washer 07'));
});

test('isEquipmentPmServiceOverdue and filterEquipmentByOverduePmHours isolate machines meeting or exceeding PM hour intervals', () => {
  const fleet: EquipmentRecord[] = [
    {
      id: 'eq-under',
      locationId: 'loc-1',
      label: 'Washer 01',
      category: 'Washer',
      capacity: '40 lb',
      status: 'operational',
      vendPrice: 5.5,
      operatingHours: 1499,
      serviceIntervalHours: 1500,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: 'eq-boundary',
      locationId: 'loc-1',
      label: 'Dryer 02',
      category: 'Dryer',
      capacity: '45 lb',
      status: 'operational',
      vendPrice: 2.5,
      operatingHours: 1000, // exact default Dryer interval (1000h)
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: 'eq-over',
      locationId: 'loc-2',
      label: 'Washer 03',
      category: 'Washer',
      capacity: '60 lb',
      status: 'service_due',
      vendPrice: 7.5,
      operatingHours: 1850,
      serviceIntervalHours: 1500,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: 'eq-unmetered',
      locationId: 'loc-2',
      label: 'Changer 01',
      category: 'Changer',
      capacity: 'Dual Hopper',
      status: 'service_due',
      vendPrice: 0,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
  ];

  assert.equal(isEquipmentPmServiceOverdue(fleet[0]), false);
  assert.equal(isEquipmentPmServiceOverdue(fleet[1]), true);
  assert.equal(isEquipmentPmServiceOverdue(fleet[2]), true);
  assert.equal(isEquipmentPmServiceOverdue(fleet[3]), false);

  // When toggle is off, return full list unchanged
  assert.deepEqual(
    filterEquipmentByOverduePmHours(fleet, false).map((item) => item.id),
    ['eq-under', 'eq-boundary', 'eq-over', 'eq-unmetered']
  );

  // When toggle is on, return only machines at or above PM service hour interval
  assert.deepEqual(
    filterEquipmentByOverduePmHours(fleet, true).map((item) => item.id),
    ['eq-boundary', 'eq-over']
  );
});
