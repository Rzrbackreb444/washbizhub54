/**
 * Lazy entry points for spreadsheet exports.
 *
 * `bovSpreadsheetExport.ts` pulls in ExcelJS (~900 KB minified). Importing it statically put that
 * weight on every valuation page load even though most visitors never click "Download .xlsx".
 * These wrappers load it only on click.
 */
import type { BovValuationInput, BovValuationResult } from '../engines/bov-valuation-engine';
import type { BovEnrichmentResponse } from '../../shared/schemas/bovEnrichment';
import type { ParsedDealPacket } from '../../shared/schemas/dealPacket';
import type { ConsultantDossierResult } from '../engines/consultant-dossier-engine';

export async function downloadBovExcelWorkbookLazy(
  input: BovValuationInput,
  result: BovValuationResult,
  enrichment?: BovEnrichmentResponse | null,
  packet?: ParsedDealPacket | null,
  dossier?: ConsultantDossierResult | null
): Promise<string> {
  const mod = await import('./bovSpreadsheetExport');
  return mod.downloadBovExcelWorkbook(input, result, enrichment, packet, dossier);
}

export async function downloadBovCsvLazy(
  input: BovValuationInput,
  result: BovValuationResult,
  enrichment?: BovEnrichmentResponse | null,
  packet?: ParsedDealPacket | null
): Promise<string> {
  // CSV lives in its own ExcelJS-free module — this loads a tiny chunk,
  // not the ~950 KB spreadsheet bundle.
  const mod = await import('./bovCsvExport');
  return mod.downloadBovCsv(input, result, enrichment, packet);
}
