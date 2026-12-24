/**
 * CSV export for the BOV valuation — deliberately free of any ExcelJS
 * import so the lazy CSV download loads a tiny chunk instead of the
 * ~950 KB ExcelJS bundle that the .xlsx export needs.
 */
import type { BovValuationInput, BovValuationResult } from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';
import { fmtUsd, slugifyFilename } from './bovExportFormat';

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
  const cm = result.canonicalMarket;
  const rivalsText =
    cm.competitorsWithin1_5Miles !== null
      ? `${cm.competitorsWithin1_5Miles} rivals (1.5 mi)`
      : 'Rivals pending scan';
  const sourcesText =
    cm.totalProvidersChecked > 0
      ? `${cm.liveProvidersCount}/${cm.totalProvidersChecked} sources live (${cm.dataTimestampIso.slice(0, 10)})`
      : `Baseline (${cm.dataTimestampIso.slice(0, 10)})`;
  const rows: Array<Array<string | number>> = [
    ['Section', 'Metric', 'Value', 'Notes'],
    ...(result.isExample
      ? [['Status', 'Example Store Flag', 'EXAMPLE — SAMPLE DATA', result.exampleLabel ?? 'Illustrative sample store only']]
      : []),
    [
      'Summary',
      'Store / Address',
      enrichment?.formattedAddress || result.locationLabel,
      `${result.cleanbiGradeReady && cm.cleanbiScore > 0 ? `CLEANBI ${cm.cleanbiGrade} (${cm.cleanbiScore}/100)` : cm.cleanbiGradeLabel} | ${rivalsText} | Band ${cm.multipleBandLabel} | ${sourcesText}`,
    ],
    [
      'Summary',
      'Underwriting Mode',
      result.underwritingModeLabel,
      `${result.noSellerFinancing ? 'No Seller Financing | ' : ''}${result.sellerMinimumPrice ? `Seller Minimum ${fmtUsd(result.sellerMinimumPrice)}` : 'Standard Terms'}`,
    ],
    [
      'Confidence',
      'Explainable Confidence Score',
      `${result.explainableConfidence.scorePct}% (${result.explainableConfidence.tierLabel})`,
      result.explainableConfidence.plainEnglishSummary,
    ],
    [
      'Water Audit',
      'Metered Water-Bill Audit',
      result.waterPhysicsAudit ? `${result.waterPhysicsAudit.verifiedTurnsPerDay} TPD` : result.waterAuditStatusLabel,
      result.waterPhysicsAudit
        ? `Implied ${fmtUsd(result.waterPhysicsAudit.impliedAnnualGrossUsd)}/yr (${result.waterPhysicsAudit.variancePct}% variance)`
        : 'No metered water bills entered — zero implied turns or revenue calculated',
    ],
    ['Summary', 'Annual Gross Revenue', Math.round(input.annualGrossRevenue), packet?.monthlyPnl.isPartialYear ? `Annualized from ${packet.monthlyPnl.monthsReported} mos` : '12-month run-rate'],
    ['Summary', 'Reported Seller Net / SDE', Math.round(input.sellerReportedSde), `SDE basis: ${result.sdeBreakdown.sdeRentBasis}`],
    ['Summary', 'Recast SDE', Math.round(result.sdeBreakdown.normalizedSde), 'After market rent recast (if applicable), owner labor & maintenance reserve'],
    ['Valuation', 'Business Bucket (Operating)', result.businessValueTarget, `${result.impliedMultiple.toFixed(2)}x Recast SDE (Band ${cm.multipleBandLabel})`],
    ['Valuation', 'Building Bucket (Real Estate)', result.realEstateValue > 0 ? result.realEstateValue : 'Not provided', result.realEstateValue > 0 ? 'Separate RE bucket — MAI appraisal & Phase I required' : 'Not included / leased'],
    ['Valuation', 'Defensible As-Is Target', result.asIsTarget, `${result.impliedMultiple.toFixed(2)}x Recast SDE (Band ${cm.multipleBandLabel})`],
    ['Valuation', 'As-Is Range Low', result.asIsLow, `Band ${cm.multipleBandLabel}`],
    ['Valuation', 'As-Is Range High', result.asIsHigh, `Band ${cm.multipleBandLabel}`],
    ['Valuation', 'Exit-Optimized Target', result.exitOptimizedTarget, `+${fmtUsd(result.totalEquityUplift)} capped uplift`],
    ...(result.sideBySideComparison
      ? [
          [
            'Structure Comparison',
            'Business Only (Leased)',
            result.sideBySideComparison.businessOnly.businessValueTarget,
            `${result.sideBySideComparison.businessOnly.impliedMultiple.toFixed(2)}x SDE | DSCR ${result.sideBySideComparison.businessOnly.dscrAtTarget.toFixed(2)}x`,
          ],
          ...(result.sideBySideComparison.businessAndBuilding
            ? [
                [
                  'Structure Comparison',
                  'Business + Building (No Double-Count)',
                  result.sideBySideComparison.businessAndBuilding.realEstateComponentValue > 0
                    ? result.sideBySideComparison.businessAndBuilding.combinedTargetValue
                    : 'Building Not provided',
                  result.sideBySideComparison.businessAndBuilding.realEstateComponentValue > 0
                    ? `Business ${fmtUsd(result.sideBySideComparison.businessAndBuilding.businessComponentValue)} + RE ${fmtUsd(result.sideBySideComparison.businessAndBuilding.realEstateComponentValue)} | ${result.sideBySideComparison.businessAndBuilding.appraisalCaveat}`
                    : `Business ${fmtUsd(result.sideBySideComparison.businessAndBuilding.businessComponentValue)} + Building Not provided (enter NNN NOI or MAI appraisal)`,
                ],
              ]
            : []),
        ]
      : []),
    ['SBA 7(a)', 'Max SBA Loan (90% LTV · Value-Capped)', result.dscrMathAudit.loanAmountUsd, `${result.dscrMathAudit.dscr.toFixed(2)}x DSCR · 10% down ${fmtUsd(result.dscrMathAudit.downPaymentUsd)}`],
    ['SBA 7(a)', 'Cash-Flow Support Ceiling (Informational)', result.maxSbaSupportablePurchasePrice, result.dscrMathAudit.sbaLimitCappedByValue ? 'Lender caps at appraised value' : result.sbaBankabilityStatus],
    ['Ratios', 'Rent / Gross %', `${result.rentToRevenuePct.toFixed(1)}%`, 'Doctrine target <= 20%'],
    ['Ratios', 'Utilities / Gross %', input.annualUtilities > 0 ? `${result.utilityToRevenuePct.toFixed(1)}%` : 'Not provided', 'Doctrine band 14%-25%'],
    ['Ratios', 'Payroll / Gross %', input.attendantPayrollAnnual > 0 ? `${result.payrollToRevenuePct.toFixed(1)}%` : 'Not provided', 'Attendant coverage'],
    ...result.explainableConfidence.whatWeUsed.map((u) => [
      '1. What We Used',
      u.label,
      u.value,
      `${u.source} (${u.date})`,
    ]),
    ...result.explainableConfidence.whatWouldMakeThisStronger.map((m) => [
      '2. What Would Make This Stronger',
      m.label,
      `+${m.impactPct}% confidence`,
      m.plainEnglishWhy,
    ]),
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
  if (!result.valuationReady) {
    throw new Error(
      `Enter this store's required numbers before exporting CSV (${result.readiness.missingFields.join(', ')}).`
    );
  }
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
