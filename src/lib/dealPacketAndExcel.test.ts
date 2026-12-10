import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  estimateLeaseYearsFromExpirationString,
  normalizeParsedDealPacket,
} from '../../shared/schemas/dealPacket';
import {
  DEFAULT_BOV_VALUATION_INPUT,
  evaluateBovValuation,
} from '../engines/bov-valuation-engine';
import {
  BOV_WORKBOOK_SHEET_NAMES,
  buildBovCsvContent,
  buildBovExcelWorkbook,
} from './bovSpreadsheetExport';

test('normalizeParsedDealPacket annualizes 11-month P&L, flags missing Dec & low repairs, and builds styled 4-tab Excel workbook', async () => {
  const packet = normalizeParsedDealPacket({
    modelUsed: 'gemini-4-hydrogen',
    filesMeta: [
      { name: 'CIM.pdf', mimeType: 'application/pdf', sizeBytes: 120_000 },
      { name: 'Lavanderia_2025.pdf', mimeType: 'application/pdf', sizeBytes: 42_000 },
      { name: 'Estimate.pdf', mimeType: 'application/pdf', sizeBytes: 88_000 },
    ],
    extracted: {
      filesProcessed: [
        { name: 'CIM.pdf', detectedDocType: 'cim', summary: '14-page CIM deck' },
        { name: 'Lavanderia_2025.pdf', detectedDocType: 'pnl', summary: '11-month 2025 P&L' },
        { name: 'Estimate.pdf', detectedDocType: 'equipment_quote', summary: 'Atlas quote' },
      ],
      storeProfile: {
        storeName: 'Lavanderia-Tek, LLC',
        address: '3401 Altamesa Blvd, Fort Worth, TX 76133',
        city: 'Fort Worth',
        state: 'TX',
        zipCode: '76133',
        fleetAgeYears: 5,
        washerCount: 50,
        dryerPockets: 56,
        highSpeed200GMixPct: 100,
        equipmentBrand: 'Huebsch Galaxy 600',
        leaseMonthlyRent: 3000,
        leaseExpirationDate: 'April 2026',
        leaseYearsRemaining: 0.4,
        leaseType: 'NNN',
        cimAskingPrice: 768105,
        cimClaimedEbitda: 170690,
      },
      monthlyPnl: {
        year: 2025,
        monthsReported: 11,
        debtServiceExcluded: 60006.98,
        rows: [
          { month: 'January', revenue: 19627.75, payroll: 2000, rent: 3000, water: 1059.51, electricity: 912.07, gas: 1013.09, security: 66.87, repairs: 175, internet: 363.42, insurance: 390, totalExpenses: 8979.96, netIncome: 10647.79 },
          { month: 'February', revenue: 18277.4, payroll: 2000, rent: 3000, water: 1328.26, electricity: 1062.98, gas: 2273.16, security: 66.87, repairs: 0, internet: 363.52, insurance: 0, totalExpenses: 10094.79, netIncome: 8182.61 },
          { month: 'March', revenue: 19360.35, payroll: 2000, rent: 3000, water: 1152.92, electricity: 1174.98, gas: 2028.83, security: 66.87, repairs: 0, internet: 378.25, insurance: 0, totalExpenses: 9801.85, netIncome: 9558.5 },
          { month: 'April', revenue: 20484.24, payroll: 2000, rent: 3000, water: 1278.36, electricity: 1391.73, gas: 1918.35, security: 66.87, repairs: 0, internet: 378.24, insurance: 888.4, totalExpenses: 10921.95, netIncome: 9562.29 },
          { month: 'May', revenue: 18624.01, payroll: 2000, rent: 3000, water: 1081.54, electricity: 1451.41, gas: 1689.83, security: 66.87, repairs: 89.3, internet: 378.24, insurance: 398.17, totalExpenses: 10155.36, netIncome: 8468.65 },
          { month: 'June', revenue: 19391.88, payroll: 2000, rent: 3000, water: 1093.33, electricity: 1840.09, gas: 1469.01, security: 72.21, repairs: 0, internet: 378.24, insurance: 398.17, totalExpenses: 10251.05, netIncome: 9140.83 },
          { month: 'July', revenue: 19066.24, payroll: 2000, rent: 3000, water: 1134.91, electricity: 1703.12, gas: 1243.97, security: 72.21, repairs: 0, internet: 378.24, insurance: 398.17, totalExpenses: 9930.62, netIncome: 9135.62 },
          { month: 'August', revenue: 18947.49, payroll: 2000, rent: 3000, water: 962.34, electricity: 1735.04, gas: 1124.71, security: 72.21, repairs: 538, internet: 378.24, insurance: 398.17, totalExpenses: 10208.71, netIncome: 8738.78 },
          { month: 'September', revenue: 19447.73, payroll: 2000, rent: 3000, water: 1029.57, electricity: 1751.78, gas: 1243.83, security: 72.21, repairs: 0, internet: 378.24, insurance: 398.17, totalExpenses: 9873.8, netIncome: 9573.93 },
          { month: 'October', revenue: 18354.13, payroll: 2000, rent: 3000, water: 979.67, electricity: 1523.02, gas: 1128.91, security: 72.21, repairs: 0, internet: 378.24, insurance: 398.18, totalExpenses: 9082.05, netIncome: 9272.08 },
          { month: 'November', revenue: 18436.54, payroll: 2000, rent: 3000, water: 977.47, electricity: 1153.29, gas: 1122.03, security: 72.21, repairs: 150, internet: 378.24, insurance: 398.18, totalExpenses: 9251.42, netIncome: 9185.12 },
        ],
      },
      equipmentSchedule: {
        vendor: 'Atlas International Laundry Equipment',
        estimateDate: '8/7/2020',
        equipmentSubtotal: 916440,
        constructionCost: 300000,
        salesTax: 100356.3,
        totalReplacementCost: 1316796.3,
        items: [
          { itemCode: 'HCN020', description: 'Huebsch Galaxy 600 20lb Washer', category: 'washer', quantity: 21, unitCost: 7500, totalCost: 157500 },
          { itemCode: 'HT030', description: 'Huebsch 30lb Stack Gas Dryer', category: 'dryer', quantity: 19, unitCost: 9200, totalCost: 174800 },
        ],
      },
      discrepancies: [],
    },
  });

  assert.equal(packet.monthlyPnl.isPartialYear, true);
  assert.equal(packet.monthlyPnl.monthsReported, 11);
  assert.deepEqual(packet.monthlyPnl.missingMonths, ['December']);
  assert.equal(packet.monthlyPnl.reportedTotals.revenue, 210017.76);
  assert.equal(packet.monthlyPnl.annualizedTotals.revenue, 229110);
  assert.equal(packet.monthlyPnl.annualizedTotals.netIncome, 110690);
  assert.equal(packet.monthlyPnl.reportedTotals.debtServiceExcluded, 60006.98);

  // Automatic guardrails should add partial_year and low repairs flags
  assert.ok(packet.discrepancies.some((d) => d.category === 'partial_year'));
  assert.ok(packet.discrepancies.some((d) => d.category === 'expense_anomaly'));

  // BOV patch auto-populates cleanly
  assert.equal(packet.bovInputPatch.annualGrossRevenue, 229110);
  assert.equal(packet.bovInputPatch.sellerReportedSde, 110690);
  assert.equal(packet.bovInputPatch.annualRent, 36000);
  assert.equal(packet.bovInputPatch.leaseTermBand, 'under_7');
  assert.equal(packet.bovInputPatch.totalMachines, 106);

  // Build styled 4-tab ExcelJS workbook and verify binary round-trip
  const mergedInput = { ...DEFAULT_BOV_VALUATION_INPUT, ...packet.bovInputPatch };
  const bovResult = evaluateBovValuation(mergedInput, null);
  const wb = buildBovExcelWorkbook(mergedInput, bovResult, null, packet);

  assert.deepEqual(
    wb.worksheets.map((ws) => ws.name),
    [...BOV_WORKBOOK_SHEET_NAMES]
  );

  const xlsxBuf = await wb.xlsx.writeBuffer();
  assert.ok(xlsxBuf.byteLength > 5_000);

  // Re-read workbook to confirm Tab 2 contains annualized run-rate and Tab 3 has replacement cost
  const reloaded = new ExcelJS.Workbook();
  await reloaded.xlsx.load(xlsxBuf);
  const tab2Values: string[] = [];
  reloaded.getWorksheet('Monthly P&L & Recast SDE')?.eachRow((r) => {
    tab2Values.push(JSON.stringify(r.values));
  });
  const tab2Joined = tab2Values.join('\n');
  assert.ok(tab2Joined.includes('Annualized 12-Month Run-Rate'));
  assert.ok(tab2Joined.includes('229110'));

  const tab3Values: string[] = [];
  reloaded.getWorksheet('Equipment & Replacement Cost')?.eachRow((r) => {
    tab3Values.push(JSON.stringify(r.values));
  });
  assert.ok(tab3Values.join('\n').includes('1316796.3'));

  // Verify CSV summary export
  const csv = buildBovCsvContent(mergedInput, bovResult, null, packet);
  assert.ok(csv.includes('New-Build Replacement Cost'));
  assert.ok(csv.includes('1316796'));
});

test('estimateLeaseYearsFromExpirationString parses month-year lease dates accurately', () => {
  const refDate = new Date('2025-10-01T00:00:00Z');
  const yrs = estimateLeaseYearsFromExpirationString('April 2026', refDate);
  assert.ok(yrs !== null && yrs >= 0.4 && yrs <= 0.6);
});

test('normalizeParsedDealPacket patches IRS tax return, card-processor deposits, and water CCF directly into BOV input', () => {
  const packet = normalizeParsedDealPacket({
    modelUsed: 'gemini-2.5-flash',
    filesMeta: [
      { name: '2025_1120S.pdf', mimeType: 'application/pdf', sizeBytes: 95_000 },
      { name: 'nayax_2025.csv', mimeType: 'text/csv', sizeBytes: 18_000 },
      { name: 'water_oct_2025.pdf', mimeType: 'application/pdf', sizeBytes: 44_000 },
    ],
    extracted: {
      filesProcessed: [
        { name: '2025_1120S.pdf', detectedDocType: 'tax_return', summary: 'Form 1120-S gross receipts $418,000' },
        { name: 'nayax_2025.csv', detectedDocType: 'card_processor', summary: 'Nayax deposits $312,000' },
        { name: 'water_oct_2025.pdf', detectedDocType: 'utility_bill', summary: 'Municipal water usage 188 CCF/mo' },
      ],
      storeProfile: {
        storeName: 'Bluegrass Coin & Card Laundry',
        address: '1420 Bardstown Rd, Louisville, KY 40204',
        city: 'Louisville',
        state: 'KY',
        zipCode: '40204',
        leaseMonthlyRent: 4_500,
        leaseYearsRemaining: 12,
        taxReturnFormType: '1120-S',
        taxReturnYear: 2025,
        taxReturnGrossAnnual: 418_000,
        taxReturnNetIncome: 158_000,
        cardProcessorVendor: 'Nayax',
        cardProcessorAnnualDeposits: 312_000,
        monthlyWaterCcf: 188,
      },
      monthlyPnl: {
        year: 2025,
        monthsReported: 12,
        rows: [
          { month: 'January', revenue: 35000, rent: 4500, payroll: 2400, repairs: 1100, netIncome: 20400 },
          { month: 'February', revenue: 34500, rent: 4500, payroll: 2400, repairs: 900, netIncome: 20200 },
          { month: 'March', revenue: 36000, rent: 4500, payroll: 2400, repairs: 1000, netIncome: 21400 },
          { month: 'April', revenue: 35500, rent: 4500, payroll: 2400, repairs: 1000, netIncome: 21000 },
          { month: 'May', revenue: 35200, rent: 4500, payroll: 2400, repairs: 1000, netIncome: 20700 },
          { month: 'June', revenue: 35800, rent: 4500, payroll: 2400, repairs: 1000, netIncome: 21200 },
          { month: 'July', revenue: 35400, rent: 4500, payroll: 2400, repairs: 1000, netIncome: 20900 },
          { month: 'August', revenue: 35600, rent: 4500, payroll: 2400, repairs: 1000, netIncome: 21100 },
          { month: 'September', revenue: 35000, rent: 4500, payroll: 2400, repairs: 1000, netIncome: 20600 },
          { month: 'October', revenue: 35500, rent: 4500, payroll: 2400, repairs: 1000, netIncome: 21000 },
          { month: 'November', revenue: 35200, rent: 4500, payroll: 2400, repairs: 1000, netIncome: 20700 },
          { month: 'December', revenue: 36300, rent: 4500, payroll: 2400, repairs: 1000, netIncome: 21600 },
        ],
      },
      equipmentSchedule: { items: [] },
      discrepancies: [],
    },
  });

  assert.equal(packet.bovInputPatch.monthlyWaterCcf, 188);
  assert.equal(packet.bovInputPatch.taxReturnGrossAnnual, 418_000);
  assert.equal(packet.bovInputPatch.cardProcessorAnnualDeposits, 312_000);
  assert.equal(packet.bovInputPatch.revenueVerification, 'utility_card_verified');
});

