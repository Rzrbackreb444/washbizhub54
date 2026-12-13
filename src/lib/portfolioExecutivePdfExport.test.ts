import assert from 'node:assert/strict';
import test from 'node:test';
import type { EquipmentRecord, LocationRecord } from '../types/washbiz';
import { buildMaintenanceHealthReport } from '../engines/portfolio-analytics';
import { evaluatePortfolioRoiProjection } from '../engines/portfolio-roi-projection';
import { generatePortfolioExecutivePdfBytes } from './portfolioExecutivePdfExport';

const LOCATIONS: LocationRecord[] = [
  {
    id: 'loc-a',
    name: 'Phoenix Ave Express Wash',
    address: '3113 Phoenix Ave, Fort Smith, AR 72903',
    status: 'active',
    monthlyRent: 4_800,
    monthlyRevenue: 29_500,
    cleanbiScore: 86,
    estimatedValue: 540_000,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'loc-b',
    name: 'Rogers Town Center Laundry',
    address: '1420 W Walnut St, Rogers, AR 72756',
    status: 'active',
    monthlyRent: 5_200,
    monthlyRevenue: 32_000,
    cleanbiScore: 82,
    estimatedValue: 585_000,
    createdAt: '2026-01-12T00:00:00.000Z',
  },
];

const EQUIPMENT: EquipmentRecord[] = [
  {
    id: 'eq-a',
    locationId: 'loc-a',
    label: 'Dexter T-600 #1',
    category: 'Washer',
    capacity: '40 lb',
    status: 'operational',
    vendPrice: 6.5,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

test('generatePortfolioExecutivePdfBytes builds a valid 3-page PDF 1.4 containing portfolio NOI, ROI schedule, and live deal dossier metrics', () => {
  const projection = evaluatePortfolioRoiProjection(LOCATIONS, EQUIPMENT, {
    projectionYears: 5,
    portfolioDebtLtvPct: 65,
  });
  const maintenanceReport = buildMaintenanceHealthReport(LOCATIONS, EQUIPMENT, 'all');

  const bytes = generatePortfolioExecutivePdfBytes({
    portfolioTitle: 'Arkansas Multi-Store Portfolio',
    preparedFor: 'Nicholas Kremers',
    dateRangeLabel: 'Last 12 Months',
    isSubsetFiltered: false,
    totalPortfolioLocationCount: 2,
    projection,
    maintenanceReport,
    liveDealDossier: {
      propertyLabel: '3113 Phoenix Ave, Fort Smith, AR 72903',
      cleanbiGrade: 'A-',
      cleanbiScore: 86,
      askingPrice: 540_000,
      recommendedAskingPrice: 555_000,
      maxSbaBankableOffer: 572_000,
      targetNegotiationPrice: 525_000,
      annualGrossRevenue: 354_000,
      annualSde: 138_000,
      annualDebtService: 76_200,
      year1NetCashFlow: 61_800,
      dscr: 1.81,
      dscrBankable: true,
      rentToRevenuePct: 16.3,
      cashOnCashRoiPct: 48.2,
      dataConfidencePct: 94,
      dataConfidenceLabel: 'Bank-Grade Verified',
      waterAuditVerdictLabel: 'Aligned (+1.8% variance)',
      electricCentsPerKwh: 10.1,
      gasDollarsPerMcf: 10.85,
      renterDensityPct: 61.2,
      medianHouseholdIncome: 51_400,
      underwritingNotes: ['Rent ratio 16.3% clears 20% SBA target', 'Water meter reconciles cleanly'],
    },
    generatedDateIso: '2026-12-09T18:00:00.000Z',
  });

  const text = new TextDecoder().decode(bytes);
  assert.ok(text.startsWith('%PDF-1.4\n'), 'PDF must start with %PDF-1.4 header');
  assert.ok(text.trimEnd().endsWith('%%EOF'), 'PDF must terminate with %%EOF');
  assert.ok(text.includes('/Count 3'), 'Executive report must have exactly 3 pages');
  assert.ok(text.includes('STORE-BY-STORE PORTFOLIO NOI & VALUATION LEDGER'));
  assert.ok(text.includes('Phoenix Ave Express Wash'));
  assert.ok(text.includes('AGGREGATED 5-YEAR CASH-FLOW'));
  assert.ok(text.includes('ACTIVE LIVE DEAL DOSSIER'));
  assert.ok(text.includes('1.81x DSCR'));
  assert.ok(!text.includes('NaN'), 'PDF must never render NaN');
  assert.ok(!text.includes('undefined'), 'PDF must never render undefined');
});
