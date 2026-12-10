import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  FolderUp,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  MAX_DEAL_PACKET_FILES,
  MAX_DEAL_PACKET_SINGLE_FILE_BYTES,
  MAX_DEAL_PACKET_TOTAL_BYTES,
  type DealDocumentType,
  type ParsedDealPacket,
} from '../../shared/schemas/dealPacket';

export interface DealPacketDropzoneProps {
  packet: ParsedDealPacket | null;
  onPacketParsed: (packet: ParsedDealPacket) => void;
  onClearPacket: () => void;
  variant?: 'light' | 'dark';
  compactHeader?: boolean;
  slimBar?: boolean;
}

const DOC_TYPE_LABELS: Record<DealDocumentType, string> = {
  pnl: 'Monthly P&L',
  cim: 'CIM / Offering Deck',
  equipment_quote: 'Equipment & Buildout Quote',
  utility_bill: 'Utility / Water CCF Bill',
  lease: 'Commercial Lease',
  tax_return: 'IRS Tax Return',
  card_processor: 'Card Processor Statement',
  other: 'Deal Document',
};

function fmtUsd(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(val));
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function inferMimeType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  return 'application/octet-stream';
}

export default function DealPacketDropzone({
  packet,
  onPacketParsed,
  onClearPacket,
  variant = 'light',
  compactHeader = false,
  slimBar = false,
}: DealPacketDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parsingLabel, setParsingLabel] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(true);

  const isDark = variant === 'dark';

  async function processSelectedFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setError(null);
    if (files.length > MAX_DEAL_PACKET_FILES) {
      setError(`Please upload up to ${MAX_DEAL_PACKET_FILES} files at once.`);
      return;
    }

    let totalBytes = 0;
    for (const f of files) {
      if (f.size > MAX_DEAL_PACKET_SINGLE_FILE_BYTES) {
        setError(`"${f.name}" is larger than 14 MB. Compress or split large PDFs and retry.`);
        return;
      }
      totalBytes += f.size;
    }
    if (totalBytes > MAX_DEAL_PACKET_TOTAL_BYTES) {
      setError('Total deal packet size exceeds 32 MB. Please upload fewer or smaller files.');
      return;
    }

    setParsing(true);
    setParsingLabel(
      `Reading & cross-auditing ${files.length} file${files.length === 1 ? '' : 's'} with Gemini multimodal extraction...`
    );

    try {
      const encoded = await Promise.all(
        files.map(async (f) => ({
          name: f.name,
          mimeType: inferMimeType(f),
          sizeBytes: f.size,
          base64Data: await readFileAsBase64(f),
        }))
      );

      const res = await fetch('/api/bov/parse-packet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: encoded }),
      });

      const data = (await res.json().catch(() => ({}))) as ParsedDealPacket & { error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Deal packet parsing failed (HTTP ${res.status}).`);
      }

      onPacketParsed(data);
      setDetailsOpen(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not extract deal packet right now. Please try again.'
      );
    } finally {
      setParsing(false);
      setParsingLabel('');
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function handleRunSamplePacket() {
    setError(null);
    setParsing(true);
    setParsingLabel(
      'Auditing 3 real deal PDFs (Lavanderia-Tek CIM, 2025 Monthly P&L & Atlas Equipment Quote)...'
    );
    try {
      const res = await fetch('/api/bov/parse-sample-packet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as ParsedDealPacket & { error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Sample deal packet audit failed (HTTP ${res.status}).`);
      }
      onPacketParsed(data);
      setDetailsOpen(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to run live sample deal packet audit.'
      );
    } finally {
      setParsing(false);
      setParsingLabel('');
    }
  }

  const criticalCount =
    packet?.discrepancies.filter((d) => d.severity === 'critical').length ?? 0;
  const warningCount =
    packet?.discrepancies.filter((d) => d.severity === 'warning').length ?? 0;

  if (slimBar && !packet && !parsing && !error) {
    return (
      <div
        data-testid="deal-packet-dropzone"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length > 0) {
            void processSelectedFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-xl border border-dashed px-4 py-3 transition-colors ${
          dragging
            ? 'border-[#C8A661] bg-amber-50/80'
            : 'border-slate-300 hover:border-[#C8A661] bg-white'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.xlsx,.xls,application/pdf,image/png,image/jpeg,image/webp,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void processSelectedFiles(e.target.files);
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer group"
          >
            <span className="w-8 h-8 rounded-lg bg-[#0A1628] text-[#C8A661] flex items-center justify-center shrink-0">
              <FolderUp className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-extrabold text-[#0A1628] group-hover:text-[#1B7A78] transition-colors truncate">
                Drop Deal Files (P&amp;L, Tax Return, Card, Water, Lease)
              </span>
              <span className="block text-[11px] text-slate-500 truncate">
                PDF, scan, or Excel/CSV · Auto-verifies &amp; fills your BOV
              </span>
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#0A1628] hover:bg-[#1B365D] text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#C8A661]" aria-hidden="true" />
              <span>Upload</span>
            </button>
            <button
              type="button"
              data-testid="deal-packet-sample-btn"
              onClick={handleRunSamplePacket}
              className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#C8A661]/70 bg-amber-50 hover:bg-[#C8A661] text-[#7A5B1E] hover:text-[#0A1628] text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Case Study</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="deal-packet-dropzone"
      className={`rounded-xl border transition-colors ${
        isDark
          ? 'bg-[#0B172B] border-[#C59B5F]/45 text-white shadow-lg'
          : 'bg-white border-slate-200 text-[#0A1628] shadow-sm'
      }`}
    >
      {/* Top Bar */}
      <div
        className={`px-4 sm:px-5 py-4 flex flex-col ${
          slimBar || compactHeader ? '' : 'md:flex-row md:items-start md:justify-between'
        } gap-3 ${
          packet ? (isDark ? 'border-b border-slate-800' : 'border-b border-slate-200') : ''
        }`}
      >
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              isDark
                ? 'bg-[#C59B5F]/15 border border-[#C59B5F]/50 text-[#E5C989]'
                : 'bg-[#0A1628] text-[#C8A661]'
            }`}
          >
            <FolderUp className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <div
              className={`text-[11px] font-bold uppercase tracking-wider leading-snug ${
                isDark ? 'text-[#C59B5F]' : 'text-[#9E7C38]'
              }`}
            >
              AI Deal Packet Vault · Multi-File Cross-Audit
            </div>
            <h2
              className={`${compactHeader || slimBar ? 'text-sm sm:text-base' : 'text-base sm:text-lg'} font-extrabold leading-snug mt-0.5 ${
                isDark ? 'text-white' : 'text-[#0A1628]'
              }`}
            >
              Drop Deal Files (P&amp;L, IRS Tax Return, Nayax/Card, Water CCF, Lease)
            </h2>
            <p className={`text-xs mt-1 leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Upload Schedule C/1120-S, card processor settlements, water bills, leases, or P&amp;Ls together—we cross-audit discrepancies, tighten your BOV spread to ±8%, and build a 4-tab Excel workbook.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={parsing}
            data-testid="deal-packet-sample-btn"
            onClick={handleRunSamplePacket}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 text-center leading-snug ${
              isDark
                ? 'bg-[#C59B5F]/15 hover:bg-[#C59B5F] border border-[#C59B5F]/60 text-[#E5C989] hover:text-[#0A1628]'
                : 'bg-amber-50 hover:bg-[#C8A661] border border-[#C8A661]/70 text-[#7A5B1E] hover:text-[#0A1628]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Load Verified 3-PDF Case Study</span>
          </button>

          {packet && (
            <button
              type="button"
              onClick={onClearPacket}
              disabled={parsing}
              aria-label="Clear parsed deal packet"
              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                isDark
                  ? 'border-slate-700 text-slate-300 hover:text-white hover:border-slate-500'
                  : 'border-slate-200 text-slate-600 hover:text-red-700 hover:border-red-300'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Drop Area */}
      <div className="p-5 pt-3 space-y-4">
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload multiple deal files (PDF, PNG, JPG, WEBP, CSV, XLSX)"
          onClick={() => !parsing && inputRef.current?.click()}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !parsing) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!parsing) setDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!parsing && e.dataTransfer.files.length > 0) {
              void processSelectedFiles(e.dataTransfer.files);
            }
          }}
          className={`rounded-lg border-2 border-dashed px-4 py-4 transition-colors cursor-pointer ${
            dragging
              ? isDark
                ? 'border-[#C59B5F] bg-[#C59B5F]/10'
                : 'border-[#C8A661] bg-amber-50/70'
              : isDark
                ? 'border-slate-700 hover:border-[#C59B5F]/70 bg-[#081121]/70'
                : 'border-slate-300 hover:border-[#C8A661] bg-[#F8FAFC]'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.xlsx,.xls,application/pdf,image/png,image/jpeg,image/webp,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void processSelectedFiles(e.target.files);
              }
            }}
          />

          {parsing ? (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 py-2 text-center sm:text-left">
              <Loader2
                className={`w-5 h-5 animate-spin shrink-0 ${
                  isDark ? 'text-[#C59B5F]' : 'text-[#1B7A78]'
                }`}
                aria-hidden="true"
              />
              <div>
                <div className={`text-xs sm:text-sm font-extrabold ${isDark ? 'text-white' : 'text-[#0A1628]'}`}>
                  {parsingLabel || 'Analyzing Deal Packet...'}
                </div>
                <div className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Cross-checking P&amp;L months, lease expiry, CIM claims, equipment quotes, and floor photos.
                </div>
              </div>
            </div>
          ) : (
            <div
              className={`flex flex-col ${
                slimBar || compactHeader ? '' : 'md:flex-row md:items-center md:justify-between'
              } gap-3`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <Upload
                  className={`w-5 h-5 shrink-0 mt-0.5 ${isDark ? 'text-[#C59B5F]' : 'text-[#1D3461]'}`}
                  aria-hidden="true"
                />
                <div className="text-left min-w-0">
                  <div className={`text-xs sm:text-sm font-bold leading-snug ${isDark ? 'text-white' : 'text-[#0A1628]'}`}>
                    Drag &amp; drop up to {MAX_DEAL_PACKET_FILES} files here, or{' '}
                    <span className={isDark ? 'text-[#E5C989] underline' : 'text-[#1D3461] underline'}>
                      browse your computer
                    </span>
                  </div>
                  <div className={`text-[11px] mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    <span className="inline-flex items-center gap-1">
                      <FileText className="w-3 h-3 shrink-0" aria-hidden="true" /> PDFs (P&amp;L, Sched C/1120-S, Lease, Water)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <FileSpreadsheet className="w-3 h-3 shrink-0" aria-hidden="true" /> Nayax/CCI CSV &amp; Excel (.xlsx)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="w-3 h-3 shrink-0" aria-hidden="true" /> Scans &amp; Floor Photos (PNG/JPG/WEBP)
                    </span>
                  </div>
                </div>
              </div>
              <span
                className={`self-start ${
                  slimBar || compactHeader ? '' : 'md:self-center'
                } px-3 py-1.5 rounded-md text-xs font-extrabold whitespace-nowrap shrink-0 ${
                  isDark
                    ? 'bg-[#C59B5F] text-[#0A1628]'
                    : 'bg-[#0A1628] text-white'
                }`}
              >
                Select Files
              </span>
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-900 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Parsed Packet Summary Strip */}
        {packet && (
          <div
            data-testid="deal-packet-parsed-summary"
            className={`rounded-lg border overflow-hidden ${
              isDark ? 'border-slate-700/80 bg-[#081121]' : 'border-slate-200 bg-[#F8FAFC]'
            }`}
          >
            <button
              type="button"
              onClick={() => setDetailsOpen((prev) => !prev)}
              aria-expanded={detailsOpen}
              className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2
                  className="w-4 h-4 text-emerald-500 shrink-0"
                  aria-hidden="true"
                />
                <span className={`text-xs sm:text-sm font-extrabold truncate ${isDark ? 'text-white' : 'text-[#0A1628]'}`}>
                  {packet.storeProfile.storeName}
                  {packet.storeProfile.address ? ` · ${packet.storeProfile.address}` : ''}
                </span>
                <span className={`text-[11px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  ({packet.filesProcessed.length} file{packet.filesProcessed.length === 1 ? '' : 's'})
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {criticalCount > 0 && (
                  <span className="px-2 py-0.5 rounded bg-red-500/15 border border-red-400/40 text-[11px] font-bold text-red-600 dark:text-red-300">
                    {criticalCount} Critical Flag{criticalCount === 1 ? '' : 's'}
                  </span>
                )}
                {warningCount > 0 && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-[11px] font-bold text-amber-700">
                    {warningCount} Warning{warningCount === 1 ? '' : 's'}
                  </span>
                )}
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${detailsOpen ? 'rotate-180' : ''} ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                  aria-hidden="true"
                />
              </div>
            </button>

            {detailsOpen && (
              <div
                className={`px-4 pb-4 pt-2 border-t space-y-3 ${
                  isDark ? 'border-slate-800' : 'border-slate-200'
                }`}
              >
                {/* Extracted KPI Row */}
                <div
                  className={`grid grid-cols-2 ${
                    slimBar || compactHeader ? '' : 'sm:grid-cols-4'
                  } gap-2 text-xs`}
                >
                  <div
                    className={`rounded-md p-2.5 border ${
                      isDark ? 'bg-[#0F1E36] border-slate-700' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className={`text-[10px] uppercase font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {packet.monthlyPnl.isPartialYear
                        ? `Annualized Gross (${packet.monthlyPnl.monthsReported}m)`
                        : 'Extracted Gross'}
                    </div>
                    <div className={`font-mono font-extrabold text-sm tabular-nums mt-0.5 ${isDark ? 'text-white' : 'text-[#0A1628]'}`}>
                      {packet.monthlyPnl.annualizedTotals.revenue > 0
                        ? fmtUsd(packet.monthlyPnl.annualizedTotals.revenue)
                        : packet.storeProfile.cimClaimedGross
                          ? fmtUsd(packet.storeProfile.cimClaimedGross)
                          : '—'}
                    </div>
                  </div>

                  <div
                    className={`rounded-md p-2.5 border ${
                      isDark ? 'bg-[#0F1E36] border-slate-700' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className={`text-[10px] uppercase font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {packet.monthlyPnl.isPartialYear ? 'Annualized P&L Net' : 'Extracted Net'}
                    </div>
                    <div className={`font-mono font-extrabold text-sm tabular-nums mt-0.5 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {packet.monthlyPnl.annualizedTotals.netIncome > 0
                        ? fmtUsd(packet.monthlyPnl.annualizedTotals.netIncome)
                        : packet.storeProfile.cimClaimedNet
                          ? fmtUsd(packet.storeProfile.cimClaimedNet)
                          : '—'}
                    </div>
                  </div>

                  <div
                    className={`rounded-md p-2.5 border ${
                      isDark ? 'bg-[#0F1E36] border-slate-700' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className={`text-[10px] uppercase font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Lease Expiry / Rent
                    </div>
                    <div className={`font-mono font-extrabold text-sm tabular-nums mt-0.5 ${isDark ? 'text-[#E5C989]' : 'text-[#0A1628]'}`}>
                      {packet.storeProfile.leaseExpirationDate ||
                        (packet.storeProfile.leaseYearsRemaining !== null
                          ? `${packet.storeProfile.leaseYearsRemaining} yrs`
                          : '—')}
                    </div>
                  </div>

                  <div
                    className={`rounded-md p-2.5 border ${
                      isDark ? 'bg-[#0F1E36] border-slate-700' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className={`text-[10px] uppercase font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Replacement Cost
                    </div>
                    <div className={`font-mono font-extrabold text-sm tabular-nums mt-0.5 ${isDark ? 'text-white' : 'text-[#0A1628]'}`}>
                      {packet.equipmentSchedule.totalReplacementCost > 0
                        ? fmtUsd(packet.equipmentSchedule.totalReplacementCost)
                        : '—'}
                    </div>
                  </div>
                </div>

                {/* Files Audited List */}
                <div
                  className={`grid grid-cols-1 ${
                    slimBar || compactHeader ? '' : 'md:grid-cols-3'
                  } gap-2`}
                >
                  {packet.filesProcessed.map((f, idx) => (
                    <div
                      key={`${f.name}-${idx}`}
                      className={`rounded-md px-3 py-2 border text-[11px] ${
                        isDark ? 'bg-[#0F1E36]/70 border-slate-800' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-bold truncate ${isDark ? 'text-white' : 'text-[#0A1628]'}`}>
                          {f.name}
                        </span>
                        <span
                          className={`text-[10px] font-mono font-bold uppercase shrink-0 ${
                            isDark ? 'text-[#C59B5F]' : 'text-[#1B7A78]'
                          }`}
                        >
                          {DOC_TYPE_LABELS[f.detectedDocType]}
                        </span>
                      </div>
                      <p className={`mt-1 leading-snug ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {f.summary}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
