import ExcelJS from 'exceljs';
import type { BovValuationInput, BovValuationResult } from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';
import type { ConsultantDossierResult } from '../engines/consultant-dossier-engine';

export const BOV_WORKBOOK_SHEET_NAMES = [
  'Executive BOV Summary',
  'Monthly P&L & Recast SDE',
  'Equipment & Replacement Cost',
  '10-API Market & Utility Audit',
] as const;

function slugifyFilename(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'laundromat-bov'
  );
}

function fmtUsd(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(val));
}

const SYNTHETIC_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const SEASONAL_WEIGHTS = [
  0.085, 0.079, 0.084, 0.087, 0.082, 0.085, 0.084, 0.083, 0.085, 0.081, 0.081, 0.084,
];

function styleInstitutionalSheet(
  sheet: ExcelJS.Worksheet,
  rows: Array<Array<string | number>>,
  widths: number[],
  headerRowIndices: number[]
): void {
  sheet.addRows(rows);
  widths.forEach((width, idx) => {
    sheet.getColumn(idx + 1).width = width;
  });

  // Navy institutional banner on Row 1
  const bannerRow = sheet.getRow(1);
  bannerRow.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  bannerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0A1628' },
  };
  bannerRow.height = 24;

  // Section header rows in slate/gold styling
  for (const rowIdx of headerRowIndices) {
    const r = sheet.getRow(rowIdx);
    r.font = { bold: true, size: 10, color: { argb: 'FF0A1628' } };
    r.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF1E8D6' },
    };
    r.height = 20;
  }
}

/**
 * Builds an institutional styled 4-tab ExcelJS Workbook (testable in Node & downloadable in browser).
 */
export function buildBovExcelWorkbook(
  input: BovValuationInput,
  result: BovValuationResult,
  enrichment?: BovEnrichmentResponse | null,
  packet?: ParsedDealPacket | null,
  dossier?: ConsultantDossierResult | null
): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'WashBizHub × Grand Stage Exits';
  wb.created = new Date();

  const generatedDate = new Date().toISOString().slice(0, 10);
  const storeName = packet?.storeProfile.storeName || result.locationLabel;
  const address =
    enrichment?.formattedAddress || packet?.storeProfile.address || result.locationLabel;

  // =========================================================================
  // TAB 1: Executive BOV Summary
  // =========================================================================
  const tab1Rows: Array<Array<string | number>> = [
    ['WASHBIZHUB × GRAND STAGE EXITS — INSTITUTIONAL BOV & EXIT WORKBOOK'],
    [
      'Confidential Broker Opinion of Value & SBA 7(a) Underwriting Model',
      '',
      '',
      `Generated: ${generatedDate}`,
    ],
    [
      'Commercial Broker Advisory: Nicholas Kremers · Grand Stage Exits · (833) 473-9487 ext. 1008 · nick@washbizhub.com',
    ],
    [],
    ['SUBJECT PROPERTY PROFILE', 'VALUE', 'NOTES / BENCHMARK'],
    [
      'Store Name',
      storeName,
      packet
        ? `${packet.filesProcessed.length} Deal Packet file(s) audited`
        : 'Direct Seller / Buyer Input',
    ],
    ['Address', address, `CLEANBI™ Grade ${result.cleanbiGrade} (${result.cleanbiScore}/100)`],
    [
      'Deal Structure',
      input.dealStructure === 'business_and_real_estate'
        ? 'Business + Real Estate'
        : 'Business Only (Leased)',
      `Lease Term Band: ${input.leaseTermBand.replace('_', '–').replace('plus', '+')} yrs`,
    ],
    [
      'Annual Gross Revenue',
      Math.round(input.annualGrossRevenue),
      packet?.monthlyPnl.isPartialYear
        ? `Annualized from ${packet.monthlyPnl.monthsReported} reported months`
        : 'Full 12-Month Run-Rate',
    ],
    [
      'Reported Seller Net / SDE',
      Math.round(input.sellerReportedSde),
      `${result.sdeBreakdown.normalizedSdeMarginPct.toFixed(1)}% recast SDE margin`,
    ],
    [
      'Recast SDE (Bankable Cash Flow)',
      Math.round(result.sdeBreakdown.normalizedSde),
      'After owner labor recast & 6% mandatory CapEx reserve',
    ],
    [],
    ['HEADLINE VALUATION & SBA 7(a) METRICS', 'AMOUNT ($)', 'MULTIPLE / METRIC'],
    ['Defensible As-Is Value (Target)', result.asIsTarget, `${result.impliedMultiple.toFixed(2)}x Recast SDE`],
    [
      'Defensible As-Is Range (Low – High)',
      `${fmtUsd(result.asIsLow)} – ${fmtUsd(result.asIsHigh)}`,
      `±${result.confidenceSpreadPct}% confidence spread`,
    ],
    [
      'Exit-Optimized Target Value',
      result.exitOptimizedTarget,
      `${result.exitOptimizedMultiple.toFixed(2)}x (+${fmtUsd(result.totalEquityUplift)} uplift)`,
    ],
    [
      'SBA 7(a) Max Supportable Loan (1.25x DSCR)',
      result.maxSbaSupportableLoan,
      `${result.sbaTermYears}-yr @ ${result.sbaRatePct.toFixed(2)}%`,
    ],
    [
      'SBA 7(a) Max Purchase Price (90% LTV)',
      result.maxSbaSupportablePurchasePrice,
      `${result.sbaBankabilityStatus} (${result.sbaBankabilityScore}/100)`,
    ],
    [
      'Buyer Pool Reach (As-Is vs. Exit-Optimized)',
      `${result.buyerPoolReach.asIsBuyerPoolPct}% → ${result.buyerPoolReach.exitOptimizedBuyerPoolPct}%`,
      result.buyerPoolReach.primaryUnlockNote,
    ],
  ];

  if (packet?.equipmentSchedule.totalReplacementCost && packet.equipmentSchedule.totalReplacementCost > 0) {
    const replCost = Math.round(packet.equipmentSchedule.totalReplacementCost);
    const discountPct = Math.round(((replCost - result.asIsTarget) / replCost) * 100);
    tab1Rows.push([
      'New-Build Replacement Cost (Quote)',
      replCost,
      `As-Is BOV is ${discountPct}% below replacement cost`,
    ]);
  }

  const eqHeaderRowIdx = tab1Rows.length + 2;
  tab1Rows.push(
    [],
    ['EXACT CLEANBI™ BOV EQUATION AUDIT', 'VALUE', 'DETAIL'],
    [
      'Formula',
      'Defensible BOV = (Recast SDE × M_CLEANBI) − CapEx_Haircuts + V_RealEstate',
      'The Laundromat Doctrine + SBA SOP 50 10 8.1',
    ],
    [
      'Base CLEANBI™ Multiple',
      result.equationAudit.baseMultiple,
      'Clamped 2.40x – 5.25x; hard-capped 3.10x if Rent > 25%',
    ]
  );

  for (const mod of result.modifiers) {
    tab1Rows.push([
      `Modifier: ${mod.label}`,
      `${mod.deltaMultiple >= 0 ? '+' : ''}${mod.deltaMultiple.toFixed(2)}x`,
      `${mod.dollarImpact >= 0 ? '+' : ''}${fmtUsd(mod.dollarImpact)} — ${mod.detail}`,
    ]);
  }

  tab1Rows.push(
    [
      'Final CLEANBI™ Multiple (M_CLEANBI)',
      `${result.equationAudit.finalMultiple.toFixed(2)}x`,
      result.rentCap310Applied ? 'Hard 3.10x Rent-Trap Cap Applied' : 'Within normal bounds',
    ],
    [
      '24-Month Equipment CapEx Haircut',
      -result.equationAudit.capExHaircut,
      `${result.fleetRemainingLifePct}% estimated remaining fleet life`,
    ],
    [
      'Real Estate Valuation (V_RealEstate)',
      result.equationAudit.realEstateValue,
      result.realEstateValue > 0
        ? `NOI ${fmtUsd(result.equationAudit.realEstateNoiUsed)} @ ${result.equationAudit.realEstateCapRateUsed}% cap`
        : 'Leased Store ($0 Real Estate)',
    ]
  );

  const recHeaderRowIdx = tab1Rows.length + 2;
  tab1Rows.push([], ['PLAIN-ENGLISH RECOMMENDATIONS & TOP PRE-LISTING MOVES', 'EST. EQUITY LIFT ($)', 'ACTION PLAN']);

  if (packet?.plainEnglishVerdict.topThreeMoves.length) {
    for (const move of packet.plainEnglishVerdict.topThreeMoves) {
      tab1Rows.push([move.title, move.estimatedGainUsd, move.plainEnglishAction]);
    }
  } else {
    for (const step of result.exitRoadmap.slice(0, 3)) {
      tab1Rows.push([`${step.timeframe}: ${step.title}`, step.estimatedEquityLift, step.actionPlan]);
    }
  }

  const tab1HeaderRows = [5, 13, eqHeaderRowIdx, recHeaderRowIdx];
  if (packet?.discrepancies.length) {
    tab1HeaderRows.push(tab1Rows.length + 2);
    tab1Rows.push([], ['CROSS-DOCUMENT AUDIT FLAGS & DISCREPANCIES', 'SEVERITY / IMPACT', 'PLAIN-ENGLISH EXPLANATION']);
    for (const d of packet.discrepancies) {
      tab1Rows.push([
        d.title,
        `${d.severity.toUpperCase()}${d.dollarImpactUsd ? ` (${fmtUsd(d.dollarImpactUsd)})` : ''}`,
        `${d.plainEnglishExplanation} [Sources: ${d.sourcesCompared}]`,
      ]);
    }
  }

  const ws1 = wb.addWorksheet(BOV_WORKBOOK_SHEET_NAMES[0]);
  styleInstitutionalSheet(ws1, tab1Rows, [44, 28, 66, 22], tab1HeaderRows);

  // =========================================================================
  // TAB 2: Monthly P&L & Recast SDE
  // =========================================================================
  const hasParsedRows = Boolean(packet && packet.monthlyPnl.rows.length > 0);
  const tab2Rows: Array<Array<string | number>> = [
    ['MONTHLY P&L & RECAST SDE SCHEDULE'],
    [
      hasParsedRows
        ? `Source: Extracted from Deal Packet (${packet!.monthlyPnl.monthsReported} months reported${packet!.monthlyPnl.isPartialYear ? `; annualized ×${packet!.monthlyPnl.annualizationFactor.toFixed(3)}` : ''})`
        : 'Source: Seasonalized 12-Month Projection from BOV Inputs',
    ],
    [],
    [
      'Month',
      'Gross Revenue',
      'Payroll',
      'Rent',
      'Water',
      'Electricity',
      'Gas',
      'Repairs',
      'Insurance',
      'Security & Internet',
      'Other Exp.',
      'Total Operating Exp.',
      'Net Operating Cash Flow',
    ],
  ];

  if (hasParsedRows && packet) {
    for (const r of packet.monthlyPnl.rows) {
      tab2Rows.push([
        r.month,
        Math.round(r.revenue * 100) / 100,
        Math.round(r.payroll * 100) / 100,
        Math.round(r.rent * 100) / 100,
        Math.round(r.water * 100) / 100,
        Math.round(r.electricity * 100) / 100,
        Math.round(r.gas * 100) / 100,
        Math.round(r.repairs * 100) / 100,
        Math.round(r.insurance * 100) / 100,
        Math.round((r.security + r.internet) * 100) / 100,
        Math.round(r.otherExpenses * 100) / 100,
        Math.round(r.totalExpenses * 100) / 100,
        Math.round(r.netIncome * 100) / 100,
      ]);
    }
    const rep = packet.monthlyPnl.reportedTotals;
    const ann = packet.monthlyPnl.annualizedTotals;
    tab2Rows.push([
      `Reported Subtotal (${packet.monthlyPnl.monthsReported} mos)`,
      rep.revenue,
      rep.payroll,
      rep.rent,
      rep.water,
      rep.electricity,
      rep.gas,
      rep.repairs,
      rep.insurance,
      Math.round((rep.security + rep.internet) * 100) / 100,
      rep.otherExpenses,
      rep.totalExpenses,
      rep.netIncome,
    ]);
    if (packet.monthlyPnl.isPartialYear) {
      tab2Rows.push([
        'Annualized 12-Month Run-Rate',
        ann.revenue,
        ann.payroll,
        ann.rent,
        ann.water,
        ann.electricity,
        ann.gas,
        ann.repairs,
        ann.insurance,
        Math.round(ann.security + ann.internet),
        ann.otherExpenses,
        ann.totalExpenses,
        ann.netIncome,
      ]);
    }
    if (rep.debtServiceExcluded > 0) {
      tab2Rows.push([
        'Excluded Below-the-Line Debt Service (Loan P&I)',
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        rep.debtServiceExcluded,
      ]);
    }
  } else {
    const gross = input.annualGrossRevenue;
    const rent = input.dealStructure === 'business_and_real_estate' ? 0 : input.annualRent;
    const util = input.annualUtilities;
    const payroll = input.attendantPayrollAnnual;
    const otherTotal = Math.max(0, gross - input.sellerReportedSde - rent - util - payroll);

    SYNTHETIC_MONTH_NAMES.forEach((month, idx) => {
      const w = SEASONAL_WEIGHTS[idx];
      const mRev = Math.round(gross * w);
      const mPay = Math.round(payroll / 12);
      const mRent = Math.round(rent / 12);
      const mWater = Math.round(util * w * 0.3);
      const mElec = Math.round(util * w * 0.35);
      const mGas = Math.round(util * w * 0.35);
      const mRepairs = Math.round(otherTotal * w * 0.35);
      const mIns = Math.round(otherTotal * w * 0.25);
      const mSecInt = Math.round(otherTotal * w * 0.2);
      const mOther = Math.round(otherTotal * w * 0.2);
      const mExp = mPay + mRent + mWater + mElec + mGas + mRepairs + mIns + mSecInt + mOther;
      tab2Rows.push([
        month,
        mRev,
        mPay,
        mRent,
        mWater,
        mElec,
        mGas,
        mRepairs,
        mIns,
        mSecInt,
        mOther,
        mExp,
        mRev - mExp,
      ]);
    });
  }

  const recastHeaderIdx = tab2Rows.length + 2;
  tab2Rows.push(
    [],
    ['RECAST SDE BRIDGE (BANKABLE CASH FLOW)', 'ANNUAL AMOUNT ($)'],
    ['Reported Seller Net / SDE', result.sdeBreakdown.sellerReportedSde],
    ['+ Verified Add-Backs', result.sdeBreakdown.verifiedAddBacksAnnual],
    [
      `− Excess Owner Labor (>15 hrs/wk: ${result.sdeBreakdown.ownerLaborBillableHoursPerWeek} hrs/wk @ $${result.sdeBreakdown.ownerLaborHourlyWage}/hr)`,
      -result.sdeBreakdown.ownerLaborReplacementDeduction,
    ],
    [
      result.sdeBreakdown.repairsAlreadyInPnl
        ? '− Maintenance Reserve (Repairs Already in P&L)'
        : '− 6% Maintenance Reserve (P&L Excludes Repairs)',
      -result.sdeBreakdown.maintenanceCapexReserve6Pct,
    ],
    ['= Recast SDE (Used in BOV & SBA 7(a) DSCR)', result.sdeBreakdown.normalizedSde]
  );

  const ws2 = wb.addWorksheet(BOV_WORKBOOK_SHEET_NAMES[1]);
  styleInstitutionalSheet(
    ws2,
    tab2Rows,
    [36, 15, 13, 13, 13, 13, 13, 13, 13, 18, 13, 18, 22],
    [4, recastHeaderIdx]
  );

  // =========================================================================
  // TAB 3: Equipment & Replacement Cost
  // =========================================================================
  const eq = packet?.equipmentSchedule;
  const tab3Rows: Array<Array<string | number>> = [
    ['EQUIPMENT FLEET SCHEDULE & NEW-BUILD REPLACEMENT COST AUDIT'],
    [
      'Vendor / Source',
      eq?.vendor || 'Estimated from BOV Fleet Parameters',
      'Quote Date',
      eq?.estimateDate || generatedDate,
    ],
    [
      'Equipment Brand',
      packet?.storeProfile.equipmentBrand || 'Commercial Laundry Fleet',
      'Fleet Age Band',
      `${input.equipmentAgeBand.replace('_', '–').replace('plus', '+')} yrs (~${result.fleetRemainingLifePct}% remaining life)`,
    ],
    [
      'Total Machines',
      packet?.storeProfile.totalMachines ?? result.estimatedMachineCount,
      '200G+ High-Speed Mix',
      `${Math.round(input.highSpeed200GMixPct)}%`,
    ],
    [],
    ['REPLACEMENT COST ROLL-UP', 'AMOUNT ($)', 'NOTES'],
    [
      'Equipment & Fixtures Subtotal',
      eq?.equipmentSubtotal ?? Math.round(result.estimatedMachineCount * 11_500),
      eq?.equipmentSubtotal ? 'Extracted from equipment quote' : 'Estimated @ $11,500/machine',
    ],
    [
      'Infrastructure / Construction Buildout',
      eq?.constructionCost ?? Math.round(result.estimatedMachineCount * 4_500),
      eq?.constructionCost
        ? 'Extracted from construction quote'
        : 'Estimated plumbing, electrical, gas, bulkheads',
    ],
    [
      'Sales Tax',
      eq?.salesTax ?? 0,
      eq?.salesTax ? 'Per vendor quote' : 'Estimated separately',
    ],
    [
      'Total Turnkey Replacement Cost',
      eq?.totalReplacementCost || Math.round(result.estimatedMachineCount * 16_000),
      'Cost to build an equivalent new store from bare concrete today',
    ],
    [
      '24-Month Buyer CapEx Haircut (Applied in BOV)',
      -result.retoolCapexDeduction,
      `Based on ${result.fleetRemainingLifePct}% remaining fleet life`,
    ],
    [],
    ['ITEM CODE', 'EQUIPMENT / LINE ITEM DESCRIPTION', 'CATEGORY', 'QTY', 'UNIT COST ($)', 'TOTAL COST ($)'],
  ];

  if (eq && eq.items.length > 0) {
    for (const item of eq.items) {
      tab3Rows.push([
        item.itemCode || '—',
        item.description,
        item.category.replace('_', ' '),
        item.quantity,
        item.unitCost,
        item.totalCost,
      ]);
    }
  } else {
    const estWashers = Math.round(result.estimatedMachineCount * 0.5);
    const estDryers = Math.max(1, result.estimatedMachineCount - estWashers);
    tab3Rows.push(
      ['EST-W', 'Commercial Front-Load Washers (Estimated Fleet)', 'washer', estWashers, 12_500, estWashers * 12_500],
      ['EST-D', 'Commercial Stack Gas Dryer Pockets (Estimated Fleet)', 'dryer', estDryers, 6_500, estDryers * 6_500]
    );
  }

  const ws3 = wb.addWorksheet(BOV_WORKBOOK_SHEET_NAMES[2]);
  styleInstitutionalSheet(ws3, tab3Rows, [18, 48, 16, 10, 16, 18], [6, 13]);

  // =========================================================================
  // TAB 4: 10-API Market & Utility Audit
  // =========================================================================
  const tab4Rows: Array<Array<string | number>> = [
    ['10-API SILENT MARKET, DEMOGRAPHIC & UTILITY AUDIT'],
    ['Subject Address', address, 'CLEANBI™ Score', `${result.cleanbiGrade} (${result.cleanbiScore}/100)`],
    [],
    ['INSTITUTIONAL INDEX', 'SCORE / VALUE', 'KEY TELEMETRY'],
    [
      'Demand & Pricing Power (Census ACS + HUD SAFMR + Walk Score)',
      enrichment ? `${enrichment.signals.catchment.indexScore}/100` : `${result.cleanbiScore}/100`,
      `${result.renterDensityPercent}% Renters · Median HH Income ${fmtUsd(result.medianHouseholdIncome)} · HUD 2BR FMR ${fmtUsd(result.upsideSimulator.hudTwoBrFmrUsed)}/mo`,
    ],
    [
      'Competitive Moat (Google Places + Routes)',
      enrichment ? `${enrichment.signals.rivalPressure.indexScore}/100` : 'Benchmarked',
      enrichment
        ? enrichment.signals.rivalPressure.competitorsWithin1Mile === null
          ? 'Competitor scan unavailable for this address (not scored)'
          : `${enrichment.signals.rivalPressure.competitorsWithin1Mile} rivals (1mi) · ${enrichment.signals.rivalPressure.competitorsWithin3Miles} (3mi) · ${enrichment.signals.rivalPressure.competitorsWithin5Miles}${enrichment.signals.rivalPressure.competitorCountsCapped ? '+' : ''} (5mi)`
        : 'Local radius benchmarked via CLEANBI™ engine',
    ],
    [
      'Utility & Solar Margin Factor (NREL/EIA + Google Solar)',
      enrichment ? `${enrichment.signals.utilitySolar.indexScore}/100` : result.utilityBenchmarkTier,
      enrichment
        ? `${enrichment.signals.utilitySolar.electricCentsPerKwh.toFixed(1)}¢/kWh · Est. Solar Offset ${fmtUsd(enrichment.signals.utilitySolar.solarOffsetAnnualUsd ?? 0)}/yr · Store Utility Ratio ${result.utilityToRevenuePct.toFixed(1)}%`
        : `Store Utility Ratio ${result.utilityToRevenuePct.toFixed(1)}% of gross (${result.utilityBenchmarkTier})`,
    ],
    [
      'Building & Lease Benchmark (Google Solar Footprint + Perplexity NNN Comps)',
      enrichment ? `${enrichment.signals.buildingLease.indexScore}/100` : 'Benchmarked',
      enrichment
        ? `Benchmark NNN $${enrichment.signals.buildingLease.benchmarkRentPerSqFtAnnual}/sf · Store Rent Ratio ${result.rentToRevenuePct.toFixed(1)}%`
        : `Store Rent Ratio ${result.rentToRevenuePct.toFixed(1)}% of gross`,
    ],
    [],
    ['PROVIDER', 'SIGNAL AUDITED', 'LIVE VALUE', 'STATUS'],
  ];

  if (enrichment?.telemetryRows.length) {
    for (const row of enrichment.telemetryRows) {
      tab4Rows.push([row.provider, row.signal, row.value, row.status.toUpperCase()]);
    }
  } else {
    tab4Rows.push(
      ['CLEANBI™ Engine', 'Composite Market Grade', `${result.cleanbiGrade} (${result.cleanbiScore}/100)`, 'BENCHMARK'],
      ['U.S. Census ACS', 'Renter Density & Median Income', `${result.renterDensityPercent}% / ${fmtUsd(result.medianHouseholdIncome)}`, 'BENCHMARK'],
      ['HUD SAFMR', '2BR Fair Market Rent Pricing Power', `${fmtUsd(result.upsideSimulator.hudTwoBrFmrUsed)}/mo`, 'BENCHMARK'],
      ['NREL / EIA Tariff', 'Regional Utility Tariff Tier', result.utilityBenchmarkTier, 'BENCHMARK']
    );
  }

  const ws4 = wb.addWorksheet(BOV_WORKBOOK_SHEET_NAMES[3]);
  styleInstitutionalSheet(ws4, tab4Rows, [34, 34, 52, 14], [4, 10]);

  // =========================================================================
  // TAB 5 (OPTIONAL): Consultant War Room, Stress Test & 10-Yr Pro Forma
  // =========================================================================
  if (dossier) {
    const tab5Rows: Array<Array<string | number>> = [
      ['WASHBIZHUB MASTER CONSULTANT WAR ROOM — OFFER LADDER, STRESS TEST & 10-YR PRO FORMA'],
      [`Subject Store: ${storeName}`, '', '', `Generated: ${generatedDate}`],
      [],
      ['NEGOTIATION OFFER LADDER', 'PRICE ($)', 'MULTIPLE', 'DSCR', 'RATIONALE'],
      [
        dossier.offerLadder.openAt.label,
        dossier.offerLadder.openAt.priceUsd,
        `${dossier.offerLadder.openAt.impliedMultiple.toFixed(2)}x`,
        `${dossier.offerLadder.openAt.dscrAtPrice.toFixed(2)}x`,
        dossier.offerLadder.openAt.rationale,
      ],
      [
        dossier.offerLadder.target.label,
        dossier.offerLadder.target.priceUsd,
        `${dossier.offerLadder.target.impliedMultiple.toFixed(2)}x`,
        `${dossier.offerLadder.target.dscrAtPrice.toFixed(2)}x`,
        dossier.offerLadder.target.rationale,
      ],
      [
        dossier.offerLadder.walkAway.label,
        dossier.offerLadder.walkAway.priceUsd,
        `${dossier.offerLadder.walkAway.impliedMultiple.toFixed(2)}x`,
        `${dossier.offerLadder.walkAway.dscrAtPrice.toFixed(2)}x`,
        dossier.offerLadder.walkAway.rationale,
      ],
      [],
      [
        'CAPITAL STRUCTURE MATRIX',
        'OFFER ($)',
        'CASH TO CLOSE ($)',
        'MO. DEBT ($)',
        'YR-1 FCF ($)',
        'COC ROI',
        'DSCR',
      ],
    ];

    const structHeaderIdx = tab5Rows.length;
    for (const st of dossier.structures) {
      tab5Rows.push([
        `${st.label}${st.recommended ? ' [RECOMMENDED]' : ''}`,
        st.offerPriceUsd,
        st.totalCashToCloseUsd,
        st.monthlyDebtServiceUsd,
        st.year1FreeCashFlowUsd,
        `${st.cashOnCashRoiPct.toFixed(1)}%`,
        st.id === 'all_cash' ? 'Debt-Free' : `${st.dscr.toFixed(2)}x`,
      ]);
    }

    tab5Rows.push(
      [],
      [
        'SBA CREDIT-COMMITTEE DOWNSIDE STRESS TEST',
        '0% REV',
        '-10% REV',
        '-15% REV',
        '-20% REV',
        'BREAK-EVEN NOTES',
      ]
    );
    const stressHeaderIdx = tab5Rows.length;
    for (const sc of dossier.stressTest.scenarios) {
      const cells = dossier.stressTest.revenueShocks.map((shock) => {
        const c = dossier.stressTest.cells.find(
          (item) => item.costRateScenarioId === sc.id && item.revenueShockPct === shock
        );
        return c ? `${c.dscr.toFixed(2)}x (${fmtUsd(c.annualFreeCashFlowUsd)})` : '—';
      });
      tab5Rows.push([
        sc.label,
        ...cells,
        sc.id === 'base'
          ? `Max Drop to 1.00x: -${dossier.stressTest.maxRevenueDropBeforeCashCallPct}% | Break-Even TPD: ${dossier.stressTest.breakEvenTpd}`
          : '',
      ]);
    }

    tab5Rows.push(
      [],
      [
        '10-YEAR OPERATING PRO FORMA (BASE CASE)',
        'GROSS REV ($)',
        'OPEX ($)',
        'CAPEX RES ($)',
        'EBITDA ($)',
        'DEBT SVC ($)',
        'FREE CASH ($)',
        'LOAN BAL ($)',
        'NET EQUITY ($)',
      ]
    );
    const pfHeaderIdx = tab5Rows.length;
    for (const r of dossier.proFormaBase.rows) {
      tab5Rows.push([
        `Year ${r.year}`,
        r.grossRevenueUsd,
        r.operatingExpensesUsd,
        r.capExReserveUsd,
        r.recastEbitdaUsd,
        r.annualDebtServiceUsd,
        r.preTaxCashFlowUsd,
        r.endingLoanBalanceUsd,
        r.netEquityUsd,
      ]);
    }
    tab5Rows.push([
      '10-YEAR SUMMARY (BASE CASE)',
      `Cum. Cash: ${fmtUsd(dossier.proFormaBase.total10YrCashFlowUsd)}`,
      `Yr-10 Equity: ${fmtUsd(dossier.proFormaBase.year10NetEquityUsd)}`,
      `MOIC: ${dossier.proFormaBase.equityMultipleMoic.toFixed(2)}x`,
      `IRR: ${dossier.proFormaBase.estimatedIrrPct.toFixed(1)}%`,
      '',
      '',
      '',
      '',
    ]);

    const ws5 = wb.addWorksheet('Consultant War Room & 10-Yr');
    styleInstitutionalSheet(
      ws5,
      tab5Rows,
      [34, 18, 18, 18, 18, 18, 16, 16, 16],
      [4, structHeaderIdx, stressHeaderIdx, pfHeaderIdx]
    );
  }

  return wb;
}

/**
 * Triggers browser download of the styled Excel (.xlsx) valuation & underwriting workbook.
 */
export function downloadBovExcelWorkbook(
  input: BovValuationInput,
  result: BovValuationResult,
  enrichment?: BovEnrichmentResponse | null,
  packet?: ParsedDealPacket | null,
  dossier?: ConsultantDossierResult | null
): string {
  const wb = buildBovExcelWorkbook(input, result, enrichment, packet, dossier);
  const slug = slugifyFilename(packet?.storeProfile.storeName || result.locationLabel);
  const filename = `washbizhub-bov-underwriting-${slug}.xlsx`;

  void wb.xlsx.writeBuffer().then((buffer) => {
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  });

  return filename;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Generates a clean CSV summary string (Executive BOV + Monthly P&L + Discrepancies).
 */
export function buildBovCsvContent(
  input: BovValuationInput,
  result: BovValuationResult,
  enrichment?: BovEnrichmentResponse | null,
  packet?: ParsedDealPacket | null
): string {
  const rows: Array<Array<string | number>> = [
    ['Section', 'Metric', 'Value', 'Notes'],
    ['Summary', 'Store / Address', enrichment?.formattedAddress || result.locationLabel, `CLEANBI ${result.cleanbiGrade} (${result.cleanbiScore}/100)`],
    ['Summary', 'Annual Gross Revenue', Math.round(input.annualGrossRevenue), packet?.monthlyPnl.isPartialYear ? `Annualized from ${packet.monthlyPnl.monthsReported} mos` : '12-month run-rate'],
    ['Summary', 'Reported Seller Net / SDE', Math.round(input.sellerReportedSde), 'Pre-recast'],
    ['Summary', 'Recast SDE', Math.round(result.sdeBreakdown.normalizedSde), 'After owner labor & 6% CapEx reserve'],
    ['Valuation', 'Defensible As-Is Target', result.asIsTarget, `${result.impliedMultiple.toFixed(2)}x Recast SDE`],
    ['Valuation', 'As-Is Range Low', result.asIsLow, `±${result.confidenceSpreadPct}% spread`],
    ['Valuation', 'As-Is Range High', result.asIsHigh, `±${result.confidenceSpreadPct}% spread`],
    ['Valuation', 'Exit-Optimized Target', result.exitOptimizedTarget, `+${fmtUsd(result.totalEquityUplift)} uplift`],
    ['SBA 7(a)', 'Max Supportable Loan (1.25x DSCR)', result.maxSbaSupportableLoan, `${result.sbaTermYears} yrs @ ${result.sbaRatePct}%`],
    ['SBA 7(a)', 'Max Purchase Price (90% LTV)', result.maxSbaSupportablePurchasePrice, result.sbaBankabilityStatus],
    ['Ratios', 'Rent / Gross %', `${result.rentToRevenuePct.toFixed(1)}%`, 'Doctrine target <= 20%'],
    ['Ratios', 'Utilities / Gross %', `${result.utilityToRevenuePct.toFixed(1)}%`, 'Doctrine band 14%-25%'],
    ['Ratios', 'Payroll / Gross %', `${result.payrollToRevenuePct.toFixed(1)}%`, 'Attendant coverage'],
  ];

  if (packet?.equipmentSchedule.totalReplacementCost) {
    rows.push([
      'Equipment',
      'New-Build Replacement Cost',
      Math.round(packet.equipmentSchedule.totalReplacementCost),
      `${packet.equipmentSchedule.vendor || 'Vendor Quote'} (${packet.equipmentSchedule.estimateDate || 'Quoted'})`,
    ]);
  }

  if (packet?.monthlyPnl.rows.length) {
    for (const r of packet.monthlyPnl.rows) {
      rows.push([
        'Monthly P&L',
        r.month,
        Math.round(r.revenue),
        `Expenses: $${Math.round(r.totalExpenses).toLocaleString()} | Net: $${Math.round(r.netIncome).toLocaleString()}`,
      ]);
    }
  }

  if (packet?.discrepancies.length) {
    for (const d of packet.discrepancies) {
      rows.push([
        `Audit Flag (${d.severity.toUpperCase()})`,
        d.title,
        d.dollarImpactUsd ?? '',
        d.plainEnglishExplanation,
      ]);
    }
  }

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function downloadBovCsv(
  input: BovValuationInput,
  result: BovValuationResult,
  enrichment?: BovEnrichmentResponse | null,
  packet?: ParsedDealPacket | null
): string {
  const csv = buildBovCsvContent(input, result, enrichment, packet);
  const slug = slugifyFilename(packet?.storeProfile.storeName || result.locationLabel);
  const filename = `washbizhub-bov-summary-${slug}.csv`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
