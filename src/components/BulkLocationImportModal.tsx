import { useMemo, useState, type ChangeEvent } from 'react';
import { useFocusTrap } from '../lib/useFocusTrap';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import {
  inspectCsvLocationColumns,
  LOCATION_CSV_TEMPLATE,
  parseLocationsCsv,
  validateColumnMapping,
  type BulkImportStep,
  type LocationColumnMapping,
  type ParsedLocationImportRow,
} from '../engines/portfolio-csv';
import { LocationStatusBadge } from './LocationStatusLegend';
import type { LocationRecord } from '../types/washbiz';

interface BulkLocationImportModalProps {
  existingLocations: LocationRecord[];
  onClose: () => void;
  onImport: (rows: ParsedLocationImportRow[]) => Promise<void>;
}

const EMPTY_MAPPING: LocationColumnMapping = {
  nameColumnIndex: null,
  addressColumnIndex: null,
  statusColumnIndex: null,
  rentColumnIndex: null,
};

interface SchemaFieldDefinition {
  key: keyof LocationColumnMapping;
  label: string;
  required: boolean;
  emptyOptionLabel: string;
  helperText: string;
}

const WASHBIZ_SCHEMA_FIELDS: readonly SchemaFieldDefinition[] = [
  {
    key: 'nameColumnIndex',
    label: 'Store Name',
    required: true,
    emptyOptionLabel: '-- Select CSV column --',
    helperText: 'Location title or DBA name (up to 120 characters).',
  },
  {
    key: 'addressColumnIndex',
    label: 'Address',
    required: true,
    emptyOptionLabel: '-- Select CSV column --',
    helperText: 'Full street address, city, state, and ZIP for mapping.',
  },
  {
    key: 'statusColumnIndex',
    label: 'Status',
    required: false,
    emptyOptionLabel: 'Default to Active',
    helperText: 'Accepts Active, In Setup / Buildout, or Maintenance.',
  },
  {
    key: 'rentColumnIndex',
    label: 'Monthly Rent',
    required: false,
    emptyOptionLabel: 'Default to $0.00',
    helperText: 'Monthly base + NNN lease amount (USD, commas/$ allowed).',
  },
] as const;

const STEP_ITEMS: ReadonlyArray<{ id: BulkImportStep; number: number; label: string }> = [
  { id: 'upload', number: 1, label: 'Upload CSV' },
  { id: 'map', number: 2, label: 'Map Columns' },
  { id: 'review', number: 3, label: 'Review & Import' },
];

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatImportError(err: unknown): string {
  const fallback = 'Unable to save imported locations. Check permissions and try again.';
  if (!(err instanceof Error) || !err.message) return fallback;
  if (err.message.trim().startsWith('{')) {
    return 'Firestore rejected this import batch due to permission or schema validation rules. Please verify your admin session and row values.';
  }
  return err.message;
}

export default function BulkLocationImportModal({
  existingLocations,
  onClose,
  onImport,
}: BulkLocationImportModalProps) {
  const [step, setStep] = useState<BulkImportStep>('upload');
  const [fileName, setFileName] = useState<string>('');
  const [csvText, setCsvText] = useState<string>('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [sampleValuesByColumn, setSampleValuesByColumn] = useState<string[][]>([]);
  const [dataRowCount, setDataRowCount] = useState<number>(0);
  const [detectedMapping, setDetectedMapping] = useState<LocationColumnMapping>(EMPTY_MAPPING);
  const [columnMapping, setColumnMapping] = useState<LocationColumnMapping>(EMPTY_MAPPING);
  const [importing, setImporting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const dialogRef = useFocusTrap<HTMLDivElement>(true, onClose);

  const mappingValidation = useMemo(
    () => validateColumnMapping(columnMapping, headers.length),
    [columnMapping, headers.length]
  );

  const parsedResult = useMemo(
    () =>
      csvText && mappingValidation.isValid
        ? parseLocationsCsv(csvText, existingLocations, columnMapping)
        : null,
    [csvText, existingLocations, columnMapping, mappingValidation.isValid]
  );

  function handleDownloadTemplate() {
    const blob = new Blob([`\uFEFF${LOCATION_CSV_TEMPLATE}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'washbizhub-locations-template.csv';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setSubmitError(null);
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.csv') && file.type && !file.type.includes('csv')) {
      setSubmitError('Please select a valid .csv file.');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setSubmitError('CSV file must be 2 MB or smaller.');
      return;
    }

    try {
      const content = await file.text();
      const inspection = inspectCsvLocationColumns(content);
      if (inspection.headers.length === 0) {
        setSubmitError('This CSV file appears to be empty. Upload a file with a header row and store data.');
        return;
      }
      setFileName(file.name);
      setCsvText(content);
      setHeaders(inspection.headers);
      setSampleValuesByColumn(inspection.sampleValuesByColumn);
      setDataRowCount(inspection.dataRowCount);
      setDetectedMapping(inspection.detectedMapping);
      setColumnMapping(inspection.detectedMapping);
      setStep('map');
    } catch {
      setSubmitError('Could not read the selected CSV file.');
    }
  }

  function updateMappingField(field: keyof LocationColumnMapping, rawValue: string) {
    setSubmitError(null);
    const parsedIndex = rawValue === '' ? null : Number(rawValue);
    setColumnMapping((prev) => ({
      ...prev,
      [field]: Number.isInteger(parsedIndex) ? parsedIndex : null,
    }));
  }

  async function handleCommitImport() {
    if (!parsedResult || parsedResult.validRows.length === 0 || importing) return;
    setSubmitError(null);
    setImporting(true);
    try {
      await onImport(parsedResult.validRows);
    } catch (err) {
      setSubmitError(formatImportError(err));
      setImporting(false);
    }
  }

  const activeStepIndex = STEP_ITEMS.findIndex((item) => item.id === step);

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-50 bg-[#0A1628]/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-import-locations-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2
              id="bulk-import-locations-title"
              className="text-lg font-semibold text-[#0A1628]"
            >
              Bulk Import Locations (CSV)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Upload your spreadsheet, manually verify or remap CSV headers to the WashBizHub schema, and review rows before saving.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bulk import modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Stepper Bar */}
        <nav
          aria-label="Bulk import steps"
          data-testid="bulk-import-stepper"
          className="px-6 py-3 border-b border-slate-200 bg-[#F8FAFC] shrink-0"
        >
          <ol className="flex items-center gap-2 sm:gap-4 overflow-x-auto">
            {STEP_ITEMS.map((item, idx) => {
              const isCurrent = item.id === step;
              const isCompleted = idx < activeStepIndex;
              const canJump =
                item.id === 'upload' ||
                (item.id === 'map' && headers.length > 0) ||
                (item.id === 'review' && headers.length > 0 && mappingValidation.isValid);

              return (
                <li key={item.id} className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!canJump || importing}
                    onClick={() => canJump && setStep(item.id)}
                    data-testid={`bulk-import-step-${item.id}`}
                    className={`inline-flex items-center gap-2 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                      isCurrent
                        ? 'bg-[#0A1628] text-white'
                        : isCompleted
                          ? 'text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100/70'
                          : 'text-slate-500 disabled:opacity-50'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full text-[10px] font-mono font-bold inline-flex items-center justify-center ${
                        isCurrent
                          ? 'bg-[#C8A661] text-[#0A1628]'
                          : isCompleted
                            ? 'bg-emerald-700 text-white'
                            : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {isCompleted ? <Check className="w-2.5 h-2.5" aria-hidden="true" /> : item.number}
                    </span>
                    <span>{item.label}</span>
                  </button>
                  {idx < STEP_ITEMS.length - 1 && (
                    <span className="text-slate-300 text-xs select-none" aria-hidden="true">
                      /
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>

        {/* Body Content */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {step === 'upload' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg border border-slate-200 bg-slate-50">
                <div className="flex items-start gap-3">
                  <FileSpreadsheet
                    className="w-5 h-5 text-[#2BB5B2] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="text-xs text-slate-700 space-y-1">
                    <div className="font-semibold text-[#0A1628]">WashBizHub Location Schema</div>
                    <div>
                      Required: <span className="font-mono">Store Name</span>,{' '}
                      <span className="font-mono">Address</span>. Optional:{' '}
                      <span className="font-mono">Status</span> (Active, In Setup, Maintenance),{' '}
                      <span className="font-mono">Monthly Rent</span>.
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-[#0A1628] hover:bg-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sample Template</span>
                </button>
              </div>

              <div>
                <label
                  htmlFor="bulk-location-csv-input"
                  className="block text-xs font-medium text-slate-700 mb-2"
                >
                  Upload Portfolio CSV File
                </label>
                <label
                  htmlFor="bulk-location-csv-input"
                  className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 hover:border-[#0A1628] rounded-lg p-8 text-center cursor-pointer bg-white transition-colors"
                >
                  <Upload className="w-6 h-6 text-[#0A1628]" aria-hidden="true" />
                  <span className="text-sm font-medium text-[#0A1628]">
                    {fileName
                      ? `Loaded: ${fileName} (${dataRowCount} row${dataRowCount === 1 ? '' : 's'}) — click to replace`
                      : 'Select a .csv portfolio file from your computer'}
                  </span>
                  <span className="text-xs text-slate-500">
                    UTF-8 CSV up to 2 MB · Any header names supported via Step 2 column mapping
                  </span>
                  <input
                    id="bulk-location-csv-input"
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => void handleFileChange(e)}
                    className="sr-only"
                  />
                </label>
              </div>
            </>
          )}

          {step === 'map' && (
            <div data-testid="bulk-import-mapping-step" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50">
                <div className="text-xs text-slate-700">
                  <span className="font-semibold text-[#0A1628]">{fileName}</span>
                  <span className="text-slate-500 ml-2 font-mono tabular-nums">
                    {headers.length} column{headers.length === 1 ? '' : 's'} · {dataRowCount} data row
                    {dataRowCount === 1 ? '' : 's'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setColumnMapping(detectedMapping)}
                  className="min-h-[32px] px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-[#0A1628] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  <span>Reset Auto-Match</span>
                </button>
              </div>

              {mappingValidation.duplicateColumnConflicts.length > 0 && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-md border border-amber-200 bg-amber-50 text-xs text-amber-900"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <div className="font-semibold">Duplicate column assignment detected</div>
                    <p className="mt-0.5 text-amber-800">
                      Column{' '}
                      <span className="font-mono font-semibold">
                        "{headers[mappingValidation.duplicateColumnConflicts[0].columnIndex]}"
                      </span>{' '}
                      is currently mapped to multiple WashBizHub fields. Assign each required field to a distinct CSV column before continuing.
                    </p>
                  </div>
                </div>
              )}

              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 bg-white overflow-hidden">
                <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-4 py-2.5 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <div className="col-span-4">WashBizHub Schema Field</div>
                  <div className="col-span-4">Uploaded CSV Column</div>
                  <div className="col-span-4">Live Sample Values</div>
                </div>

                {WASHBIZ_SCHEMA_FIELDS.map((field) => {
                  const selectedIdx = columnMapping[field.key];
                  const samples =
                    selectedIdx !== null ? sampleValuesByColumn[selectedIdx] ?? [] : [];
                  const isMissingRequired =
                    field.required && selectedIdx === null;
                  const isAutoMatched =
                    selectedIdx !== null && detectedMapping[field.key] === selectedIdx;

                  return (
                    <div
                      key={field.key}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-4 items-start"
                    >
                      <div className="sm:col-span-4 space-y-1">
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={`map-${field.key}`}
                            className="text-xs font-semibold text-[#0A1628]"
                          >
                            {field.label}
                          </label>
                          {field.required ? (
                            <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200">
                              Required
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              Optional
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 leading-snug">
                          {field.helperText}
                        </p>
                      </div>

                      <div className="sm:col-span-4 space-y-1.5">
                        <select
                          id={`map-${field.key}`}
                          data-testid={`map-select-${field.key}`}
                          value={selectedIdx ?? ''}
                          onChange={(e) => updateMappingField(field.key, e.target.value)}
                          className={`w-full min-h-[38px] px-2.5 py-1.5 text-xs rounded-md bg-white border focus:outline-none focus:ring-2 focus:ring-[#C8A661] ${
                            isMissingRequired
                              ? 'border-red-300 text-red-900'
                              : 'border-slate-300 text-[#0A1628]'
                          }`}
                        >
                          <option value="">{field.emptyOptionLabel}</option>
                          {headers.map((header, idx) => (
                            <option key={`${header}-${idx}`} value={idx}>
                              {header} (Col {idx + 1})
                            </option>
                          ))}
                        </select>
                        {isAutoMatched && (
                          <div className="text-[11px] text-emerald-700 font-medium">
                            Auto-matched from header
                          </div>
                        )}
                      </div>

                      <div className="sm:col-span-4">
                        {selectedIdx === null ? (
                          <div className="text-[11px] text-slate-400 italic py-1.5">
                            {field.required
                              ? 'Select a CSV column to preview values'
                              : field.emptyOptionLabel}
                          </div>
                        ) : samples.length > 0 ? (
                          <ul className="space-y-1 text-[11px] font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded px-2.5 py-2">
                            {samples.map((sample, sIdx) => (
                              <li key={`${field.key}-${sIdx}`} className="truncate" title={sample}>
                                {sample}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-2">
                            No non-empty values found in first rows
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 'review' && parsedResult && (
            <div data-testid="bulk-import-review-step" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700">
                  <span className="font-semibold text-[#0A1628]">{fileName}</span>
                  <span>
                    Name:{' '}
                    <span className="font-mono text-[#0A1628]">
                      {columnMapping.nameColumnIndex !== null
                        ? headers[columnMapping.nameColumnIndex]
                        : '—'}
                    </span>
                  </span>
                  <span>
                    Address:{' '}
                    <span className="font-mono text-[#0A1628]">
                      {columnMapping.addressColumnIndex !== null
                        ? headers[columnMapping.addressColumnIndex]
                        : '—'}
                    </span>
                  </span>
                  <span>
                    Status:{' '}
                    <span className="font-mono text-[#0A1628]">
                      {columnMapping.statusColumnIndex !== null
                        ? headers[columnMapping.statusColumnIndex]
                        : 'Default (Active)'}
                    </span>
                  </span>
                  <span>
                    Rent:{' '}
                    <span className="font-mono text-[#0A1628]">
                      {columnMapping.rentColumnIndex !== null
                        ? headers[columnMapping.rentColumnIndex]
                        : 'Default ($0.00)'}
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => setStep('map')}
                  className="text-xs font-semibold text-[#0A1628] underline underline-offset-4 hover:text-[#C8A661] whitespace-nowrap"
                >
                  Edit Mapping
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-md border border-emerald-200 bg-emerald-50">
                  <div className="text-[11px] font-medium text-emerald-800">Ready to Import</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-emerald-900">
                    {parsedResult.validRows.length}
                  </div>
                </div>
                <div className="p-3 rounded-md border border-amber-200 bg-amber-50">
                  <div className="text-[11px] font-medium text-amber-800">Duplicates Skipped</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-amber-900">
                    {parsedResult.duplicateRows.length}
                  </div>
                </div>
                <div className="p-3 rounded-md border border-red-200 bg-red-50">
                  <div className="text-[11px] font-medium text-red-800">Invalid Rows</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-red-900">
                    {parsedResult.errorRows.length}
                  </div>
                </div>
              </div>

              {parsedResult.errorRows.length > 0 && (
                <div className="border border-red-200 rounded-md bg-red-50/70 p-3 space-y-1.5">
                  <div className="text-xs font-semibold text-red-900">
                    Rows Requiring Attention
                  </div>
                  <ul className="text-xs text-red-800 space-y-1 max-h-28 overflow-y-auto">
                    {parsedResult.errorRows.map((err) => (
                      <li key={`${err.rowNumber}-${err.reason}`}>
                        <span className="font-mono font-semibold">Row {err.rowNumber}:</span>{' '}
                        {err.rawName ? `${err.rawName} — ` : ''}
                        {err.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {parsedResult.validRows.length > 0 && (
                <div className="border border-slate-200 rounded-md overflow-x-auto max-h-56">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Row</th>
                        <th className="py-2 px-3">Store Name</th>
                        <th className="py-2 px-3">Address</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3 text-right">Monthly Rent</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {parsedResult.validRows.map((row) => (
                        <tr key={`${row.rowNumber}-${row.name}`}>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                            {row.rowNumber}
                          </td>
                          <td className="py-2 px-3 font-medium text-[#0A1628]">{row.name}</td>
                          <td className="py-2 px-3 text-slate-600">{row.address}</td>
                          <td className="py-2 px-3">
                            <LocationStatusBadge status={row.status} />
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatCurrency(row.monthlyRent)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {submitError && (
            <p
              role="alert"
              className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
            >
              {submitError}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div>
            {step === 'map' && (
              <button
                type="button"
                onClick={() => setStep('upload')}
                className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Change File</span>
              </button>
            )}
            {step === 'review' && (
              <button
                type="button"
                disabled={importing}
                onClick={() => setStep('map')}
                className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-md hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to Mapping</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={importing}
              className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 bg-white rounded-md hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>

            {step === 'upload' && (
              <button
                type="button"
                onClick={() => setStep('map')}
                disabled={headers.length === 0}
                className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#0A1628] rounded-md hover:bg-[#132542] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Map Columns</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {step === 'map' && (
              <button
                type="button"
                data-testid="bulk-import-continue-review"
                onClick={() => setStep('review')}
                disabled={!mappingValidation.isValid}
                className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#0A1628] rounded-md hover:bg-[#132542] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Continue to Review</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {step === 'review' && (
              <button
                type="button"
                data-testid="bulk-import-commit-btn"
                onClick={() => void handleCommitImport()}
                disabled={!parsedResult || parsedResult.validRows.length === 0 || importing}
                className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#0A1628] rounded-md hover:bg-[#132542] disabled:opacity-50 whitespace-nowrap"
              >
                {importing
                  ? 'Importing Locations...'
                  : `Import ${parsedResult?.validRows.length ?? 0} Location${
                      parsedResult?.validRows.length === 1 ? '' : 's'
                    }`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
