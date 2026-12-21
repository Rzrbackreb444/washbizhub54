import { useEffect, useState } from 'react';
import {
  Check,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  Printer,
  X,
} from 'lucide-react';
import {
  ANALYSIS_THEME_PALETTES,
  buildAnalysisExportCsv,
  buildAnalysisExportFilename,
  buildAnalysisExportHtml,
  buildAnalysisExportPdfBytes,
  formatAnalysisDateDisplay,
  triggerAnalysisBlobDownload,
  type AnalysisExportDocument,
  type AnalysisSemanticTone,
} from '../lib/analysisExportEngine';

export interface AnalysisExportModalProps {
  open: boolean;
  onClose: () => void;
  document: AnalysisExportDocument | null;
}

function getToneClasses(tone: AnalysisSemanticTone | undefined) {
  if (tone === 'positive') {
    return {
      text: 'text-emerald-700',
      surface: 'bg-emerald-50 border-emerald-200',
      bar: 'bg-emerald-600',
      heroValue: 'text-emerald-300',
    };
  }
  if (tone === 'warning') {
    return {
      text: 'text-amber-700',
      surface: 'bg-amber-50 border-amber-200',
      bar: 'bg-amber-500',
      heroValue: 'text-amber-300',
    };
  }
  if (tone === 'danger') {
    return {
      text: 'text-red-700',
      surface: 'bg-red-50 border-red-200',
      bar: 'bg-red-600',
      heroValue: 'text-red-300',
    };
  }
  return {
    text: 'text-[#0A1628]',
    surface: 'bg-slate-50 border-slate-200',
    bar: 'bg-[#1B7A78]',
    heroValue: 'text-[#E5C989]',
  };
}

export default function AnalysisExportModal({
  open,
  onClose,
  document: doc,
}: AnalysisExportModalProps) {
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setExportStatus(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open || !doc) return null;

  const palette = ANALYSIS_THEME_PALETTES[doc.theme];
  const dateDisplay = formatAnalysisDateDisplay(doc.generatedAtIso);
  const heroTone = getToneClasses(doc.heroScore?.tone);

  const handleDownloadPdf = () => {
    const bytes = buildAnalysisExportPdfBytes(doc);
    const filename = buildAnalysisExportFilename(doc, 'pdf');
    triggerAnalysisBlobDownload(bytes, 'application/pdf', filename);
    setExportStatus(`Downloaded ${filename}`);
  };

  const handleDownloadHtml = () => {
    const html = buildAnalysisExportHtml(doc);
    const filename = buildAnalysisExportFilename(doc, 'html');
    triggerAnalysisBlobDownload(html, 'text/html;charset=utf-8;', filename);
    setExportStatus(`Downloaded ${filename}`);
  };

  const handleDownloadCsv = () => {
    const csv = buildAnalysisExportCsv(doc);
    const filename = buildAnalysisExportFilename(doc, 'csv');
    triggerAnalysisBlobDownload(`\uFEFF${csv}`, 'text/csv;charset=utf-8;', filename);
    setExportStatus(`Downloaded ${filename}`);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="analysis-export-modal-title"
      data-testid="analysis-export-modal"
      className="analysis-export-print-overlay fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#040914]/80 backdrop-blur-sm overflow-y-auto"
    >
      <div
        className="fixed inset-0 no-print"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-4xl max-h-[92vh] bg-[#F1F5F9] text-[#0A1628] rounded-xl border border-slate-300 shadow-2xl flex flex-col overflow-hidden">
        {/* Studio Toolbar */}
        <div className="no-print px-5 py-3.5 bg-[#0A1628] text-white border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#C8A661] flex items-center gap-2">
              <span>Export Analysis Studio</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="text-slate-300 font-normal">{palette.label}</span>
            </div>
            <h2
              id="analysis-export-modal-title"
              className="text-sm sm:text-base font-bold text-white truncate mt-0.5"
            >
              {doc.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="analysis-export-pdf-btn"
              onClick={handleDownloadPdf}
              className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              data-testid="analysis-export-html-btn"
              onClick={handleDownloadHtml}
              className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-600 bg-[#132542] hover:bg-[#1B365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5 text-[#2BB5B2] shrink-0" aria-hidden="true" />
              <span>Visual Report (.html)</span>
            </button>
            <button
              type="button"
              data-testid="analysis-export-csv-btn"
              onClick={handleDownloadCsv}
              className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-600 bg-[#0F172A] hover:bg-[#162542] text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              data-testid="analysis-export-print-btn"
              onClick={handlePrint}
              className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-600 bg-[#0F172A] hover:bg-[#162542] text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close export analysis modal"
              className="min-h-[38px] min-w-[38px] rounded-md border border-slate-700 bg-[#0F172A] hover:bg-[#162542] text-slate-300 hover:text-white inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {exportStatus && (
          <div
            role="status"
            data-testid="analysis-export-status"
            className="no-print px-5 py-2 bg-emerald-50 border-b border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2 shrink-0"
          >
            <span className="inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>{exportStatus}</span>
            </span>
            <button
              type="button"
              onClick={() => setExportStatus(null)}
              className="text-emerald-700 hover:text-emerald-950 text-xs underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Live WYSIWYG Themed Report Sheet */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <article
            data-testid="analysis-export-preview-sheet"
            className="analysis-export-print-sheet max-w-3xl mx-auto bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
          >
            {/* Theme Accent Bar */}
            <div
              className="h-1.5 w-full"
              style={{
                background: `linear-gradient(90deg, ${palette.accentHex}, ${palette.secondaryHex})`,
              }}
            />

            {/* Branded Report Header matching the Analysis Theme */}
            <header
              className="px-6 py-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-5"
              style={{ backgroundColor: palette.headerBg }}
            >
              <div className="min-w-0 space-y-1.5">
                <div
                  className="text-[11px] font-bold tracking-wider uppercase"
                  style={{ color: palette.secondaryHex }}
                >
                  WashBizHub · {doc.kicker}
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-tight">
                  {doc.title}
                </h1>
                {doc.subtitle && (
                  <p className="text-xs sm:text-sm text-slate-300 max-w-xl leading-relaxed">
                    {doc.subtitle}
                  </p>
                )}
              </div>

              {doc.heroScore && (
                <div className="shrink-0 min-w-[146px] rounded-lg border border-white/20 bg-white/6 px-4 py-3 text-center">
                  <div
                    className={`text-2xl sm:text-3xl font-extrabold font-mono tabular-nums leading-none ${heroTone.heroValue}`}
                  >
                    {doc.heroScore.value}
                  </div>
                  <div className="mt-1.5 text-xs font-bold text-white">
                    {doc.heroScore.caption}
                  </div>
                  {doc.heroScore.sublabel && (
                    <div className="mt-0.5 text-[11px] text-slate-300">
                      {doc.heroScore.sublabel}
                    </div>
                  )}
                </div>
              )}
            </header>

            <div className="p-6 space-y-5">
              {/* Verdict Callout */}
              {doc.verdict && (
                <section
                  className={`rounded-lg border p-4 space-y-1.5 ${getToneClasses(doc.verdict.tone).surface}`}
                >
                  <div className={`text-xs font-extrabold ${getToneClasses(doc.verdict.tone).text}`}>
                    {doc.verdict.label}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                    {doc.verdict.summary}
                  </p>
                  {doc.verdict.nextMove && (
                    <p className="text-xs text-slate-700 pt-1">
                      <strong className="text-[#0A1628]">Recommended Next Move:</strong>{' '}
                      {doc.verdict.nextMove}
                    </p>
                  )}
                </section>
              )}

              {/* KPI Grid */}
              {doc.kpis.length > 0 && (
                <section
                  aria-label="Key analysis metrics"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-3"
                >
                  {doc.kpis.map((kpi, idx) => (
                    <div
                      key={`${kpi.label}-${idx}`}
                      className="rounded-lg border border-slate-200 bg-white p-3.5"
                    >
                      <div className="text-[11px] font-medium text-slate-500">{kpi.label}</div>
                      <div
                        className={`mt-1.5 text-lg font-extrabold font-mono tabular-nums leading-tight ${
                          getToneClasses(kpi.tone).text
                        }`}
                      >
                        {kpi.value}
                      </div>
                      {kpi.subtext && (
                        <div className="mt-1 text-[11px] text-slate-500 leading-snug">
                          {kpi.subtext}
                        </div>
                      )}
                    </div>
                  ))}
                </section>
              )}

              {/* Weighted Factor Bars */}
              {doc.bars && doc.bars.length > 0 && (
                <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5">
                  <h3 className="text-sm font-bold text-[#0A1628]">Weighted Factor Breakdown</h3>
                  <div className="space-y-3">
                    {doc.bars.map((bar, idx) => {
                      const pct = Math.max(0, Math.min(100, Math.round(bar.percent)));
                      return (
                        <div key={`${bar.label}-${idx}`} className="space-y-1">
                          <div className="flex items-baseline justify-between gap-3 text-xs">
                            <span className="font-semibold text-[#0A1628]">{bar.label}</span>
                            <span className="font-mono font-bold tabular-nums text-[#0A1628]">
                              {bar.valueLabel}
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                bar.tone ? getToneClasses(bar.tone).bar : ''
                              }`}
                              style={{
                                width: `${pct}%`,
                                backgroundColor: bar.tone ? undefined : palette.accentHex,
                              }}
                            />
                          </div>
                          {bar.note && (
                            <div className="text-[11px] text-slate-500">{bar.note}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Dynamic Analysis Sections */}
              {(doc.sections ?? []).map((section, sIdx) => (
                <section
                  key={`${section.title}-${sIdx}`}
                  className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-3"
                >
                  <div>
                    <h3 className="text-sm font-bold text-[#0A1628]">{section.title}</h3>
                    {section.subtitle && (
                      <p className="text-xs text-slate-500 mt-0.5">{section.subtitle}</p>
                    )}
                  </div>

                  {section.type === 'table' && (
                    <div className="overflow-x-auto rounded-md border border-slate-200">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                            {section.columns.map((col, cIdx) => (
                              <th key={`${col}-${cIdx}`} className="py-2.5 px-3 font-semibold">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {section.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-slate-50/60">
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className={`py-2 px-3 align-top ${
                                    cIdx === 0
                                      ? 'font-semibold text-[#0A1628]'
                                      : 'text-slate-700 font-mono tabular-nums'
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {section.type === 'callout_grid' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {section.items.map((item, iIdx) => {
                        const t = getToneClasses(item.tone);
                        return (
                          <div
                            key={`${item.label}-${iIdx}`}
                            className={`rounded-md border p-3 space-y-1 ${t.surface}`}
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-xs font-bold text-[#0A1628]">{item.label}</span>
                              {item.badge && (
                                <span className={`text-[11px] font-mono font-bold ${t.text}`}>
                                  {item.badge}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-700 leading-relaxed">{item.body}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {section.type === 'checklist' && (
                    <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-700">
                      {section.items.map((item, iIdx) => (
                        <li key={iIdx} className="leading-relaxed">
                          {item}
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              ))}
            </div>

            {/* Branded Report Footer */}
            <footer className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                {doc.footerNote ||
                  'Prepared by WashBizHub Institutional Analytics — Verify all figures with primary tax, utility, and lease records.'}
              </span>
              <span className="font-mono tabular-nums shrink-0">Generated {dateDisplay}</span>
            </footer>
          </article>
        </div>
      </div>
    </div>
  );
}
