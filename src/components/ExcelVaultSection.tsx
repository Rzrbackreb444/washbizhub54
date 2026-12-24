import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Download,
  Eye,
  FileSpreadsheet,
  Layers,
  X,
} from 'lucide-react';
import {
  EXCEL_VAULT_BUNDLES,
  EXCEL_VAULT_DELIVERY_FILENAMES,
  EXCEL_VAULT_FREE_SKU,
  EXCEL_VAULT_ROLE_LABELS,
  EXCEL_VAULT_ROLE_ORDER,
  EXCEL_VAULT_TOTAL_FORMULAS,
  EXCEL_VAULT_WORKBOOKS,
  filterExcelVaultByRole,
  getExcelWorkbookByCode,
  type ExcelVaultRole,
  type ExcelVaultWorkbook,
} from '../config/excel-vault-catalog';
import {
  CLEANBI_SCORECARD_DOWNLOAD_FILENAME,
  CLEANBI_SCORECARD_FREE_PDF_URL,
} from '../config/laundromat-doctrine';
import { BrandedPrice } from './BrandedPrice';

export default function ExcelVaultSection() {
  const [selectedRole, setSelectedRole] = useState<ExcelVaultRole | 'all'>('all');
  const [inspectingWorkbook, setInspectingWorkbook] = useState<ExcelVaultWorkbook | null>(null);

  useEffect(() => {
    if (!inspectingWorkbook) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInspectingWorkbook(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inspectingWorkbook]);

  const visibleWorkbooks = useMemo(
    () => filterExcelVaultByRole(selectedRole),
    [selectedRole]
  );

  return (
    <section
      id="excel-vault"
      aria-labelledby="excel-vault-heading"
      data-testid="excel-vault-section"
      className="space-y-12 pt-8"
    >
      {/* Section Header */}
      <div className="rounded-2xl bg-gradient-to-br from-[#0A1628] via-[#0F1B33] to-[#0A1628] border border-[#C8A661]/35 p-8 sm:p-12 space-y-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
              <FileSpreadsheet className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>WashBizHub Excel Financial Model Vault · .XLSX Workbooks + Free PDF Scorecard</span>
            </div>
            <h2
              id="excel-vault-heading"
              className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight"
            >
              12 Live-Formula Spreadsheets Built for Every Stage of Ownership
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              The paid workbooks are built for Microsoft Excel and Google Sheets with unlocked formulas, print-ready lender summaries, and direct benchmarks from <em className="not-italic font-semibold text-white">The Laundromat Doctrine</em> — and the CLEANBI™ Location Scorecard is a free printable PDF. Buy individual models from $19 or save $57 with a Role Pack — or $159 with the Full Vault.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-mono shrink-0 border-t lg:border-t-0 border-slate-800 pt-3 lg:pt-0">
            <div>
              <div className="text-xl font-extrabold text-[#C8A661] tabular-nums">13</div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Workbooks</div>
            </div>
            <div className="h-8 w-px bg-slate-800" aria-hidden="true" />
            <div>
              <div className="text-xl font-extrabold text-white tabular-nums">
                {EXCEL_VAULT_TOTAL_FORMULAS.toLocaleString()}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Live Formulas</div>
            </div>
            <div className="h-8 w-px bg-slate-800" aria-hidden="true" />
            <div>
              <div className="text-xl font-extrabold text-[#2BB5B2] tabular-nums">4</div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Role Packs</div>
            </div>
          </div>
        </div>

        {/* 4 Role Bundles Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
          {EXCEL_VAULT_BUNDLES.map((bundle) => (
            <article
              key={bundle.sku}
              data-testid={`excel-bundle-${bundle.sku}`}
              className={`rounded-xl p-6 sm:p-7 flex flex-col justify-between gap-6 border transition-colors ${
                bundle.featured
                  ? 'bg-[#07101F] border-2 border-[#C8A661] shadow-lg'
                  : 'bg-[#07101F]/90 border-slate-800 hover:border-[#C8A661]/55'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div
                      className={`text-[10px] font-mono uppercase tracking-wider font-bold whitespace-nowrap ${
                        bundle.featured ? 'text-[#C8A661]' : 'text-[#2BB5B2]'
                      }`}
                    >
                      {bundle.sku === 'full-vault'
                        ? `All 13 · Save $${bundle.savingsDollars}`
                        : `${bundle.codes.length} Models · Save $${bundle.savingsDollars}`}
                    </div>
                    <h3 className="text-base font-extrabold text-white mt-0.5 leading-snug">
                      {bundle.name}
                    </h3>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-mono text-slate-400 line-through tabular-nums">
                      ${bundle.individualTotalDollars}
                    </div>
                    <div className="text-2xl font-extrabold font-mono text-[#C8A661] tabular-nums leading-none">
                      <BrandedPrice>{bundle.priceDisplay}</BrandedPrice>
                    </div>
                  </div>
                </div>
                <p className="text-[11px] font-semibold text-slate-200">{bundle.who}</p>
                <p className="text-xs text-slate-400 leading-relaxed">{bundle.pitch}</p>
                <div className="pt-3 border-t border-slate-800/80 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                    Includes
                  </div>
                  <ul className="space-y-1">
                    {(bundle.sku === 'full-vault'
                      ? EXCEL_VAULT_WORKBOOKS
                      : bundle.codes
                          .map((code) => getExcelWorkbookByCode(code))
                          .filter((wb): wb is ExcelVaultWorkbook => Boolean(wb))
                    ).map((wb) => (
                      <li
                        key={wb.code}
                        className="flex items-start gap-1.5 text-[11px] text-slate-300 leading-snug"
                      >
                        <Check className="w-3 h-3 text-[#2BB5B2] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          <span className="font-mono text-slate-500">{wb.code}</span> · {wb.title}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <a
                href={bundle.stripePaymentLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`w-full min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  bundle.featured
                    ? 'bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628]'
                    : 'bg-[#0F172A] hover:bg-[#162542] border border-slate-700 hover:border-[#C8A661] text-white'
                }`}
              >
                <span>Buy {bundle.name} — {bundle.priceDisplay}</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </a>
            </article>
          ))}
        </div>
      </div>

      {/* Role Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter Excel workbooks by owner stage">
          <button
            type="button"
            role="tab"
            aria-selected={selectedRole === 'all'}
            data-testid="excel-filter-all"
            onClick={() => setSelectedRole('all')}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              selectedRole === 'all'
                ? 'bg-[#C8A661] text-[#0A1628]'
                : 'bg-[#0F172A] text-slate-300 border border-slate-800 hover:border-slate-600 hover:text-white'
            }`}
          >
            All 13 Models
          </button>
          {EXCEL_VAULT_ROLE_ORDER.map((role) => (
            <button
              key={role}
              type="button"
              role="tab"
              aria-selected={selectedRole === role}
              data-testid={`excel-filter-${role}`}
              onClick={() => setSelectedRole(role)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                selectedRole === role
                  ? 'bg-[#C8A661] text-[#0A1628]'
                  : 'bg-[#0F172A] text-slate-300 border border-slate-800 hover:border-slate-600 hover:text-white'
              }`}
            >
              {EXCEL_VAULT_ROLE_LABELS[role]}
            </button>
          ))}
        </div>
        <div className="text-xs font-mono text-slate-400 tabular-nums">
          Showing {visibleWorkbooks.length} of {EXCEL_VAULT_WORKBOOKS.length} workbooks
        </div>
      </div>

      {/* 13 Individual Excel Workbooks Grid */}
      <div
        data-testid="excel-workbooks-grid"
        className="grid grid-cols-1 md:grid-cols-2 gap-6"
      >
        {visibleWorkbooks.map((wb) => (
          <article
            key={wb.code}
            data-testid={`excel-card-${wb.sku}`}
            className="rounded-xl bg-[#0F172A] border border-slate-800 hover:border-[#C8A661]/55 flex flex-col justify-between overflow-hidden transition-colors"
          >
            <div className="p-7 space-y-4">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                <span className="text-[#C8A661] font-bold tracking-wider">
                  {wb.code} · {wb.stripePaymentLinkUrl ? '.XLSX' : 'PDF'}
                </span>
                <span className="text-slate-400 tabular-nums">
                  {wb.stripePaymentLinkUrl
                    ? `${wb.tabs.length} tabs · ${wb.formulas} formulas`
                    : '1-page printable PDF'}
                </span>
              </div>

              <div className="flex items-start justify-between gap-3">
                <h3 className="text-lg font-extrabold text-white leading-snug">
                  {wb.title}
                </h3>
                <span
                  className={`text-xl font-extrabold font-mono tabular-nums shrink-0 ${
                    wb.priceDollars === 0 ? 'text-[#2BB5B2]' : 'text-[#C8A661]'
                  }`}
                >
                  <BrandedPrice>{wb.priceDisplay}</BrandedPrice>
                </span>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">{wb.blurb}</p>

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {wb.tabs.map((tab) => (
                  <span
                    key={tab.name}
                    className="px-2 py-0.5 rounded bg-[#0A1628] border border-slate-800 text-[10px] font-mono text-slate-300"
                  >
                    {tab.name}
                  </span>
                ))}
              </div>
            </div>

            <div className="px-7 pb-7 pt-4 border-t border-slate-800/80 grid grid-cols-2 gap-3">
              <button
                type="button"
                data-testid={`excel-inspect-${wb.sku}`}
                onClick={() => setInspectingWorkbook(wb)}
                className="min-h-[40px] px-3 py-2 rounded-lg bg-[#0A1628] hover:bg-[#162542] border border-slate-700 hover:border-slate-500 text-xs font-bold text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Eye className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                <span>Inspect Tabs</span>
              </button>

              {wb.stripePaymentLinkUrl ? (
                <a
                  href={wb.stripePaymentLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid={`excel-buy-${wb.sku}`}
                  className="min-h-[40px] px-3 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Buy {wb.priceDisplay}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <a
                  href={CLEANBI_SCORECARD_FREE_PDF_URL}
                  download={CLEANBI_SCORECARD_DOWNLOAD_FILENAME}
                  data-testid={`excel-free-${wb.sku}`}
                  className="min-h-[40px] px-3 py-2 rounded-lg bg-[#2BB5B2] hover:bg-[#239b98] text-[#0A1628] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Free Scorecard</span>
                </a>
              )}
            </div>

            {wb.sku === EXCEL_VAULT_FREE_SKU && (
              <div className="px-7 pb-7 -mt-3">
                <a
                  href={`/api/excel-vault/download/${EXCEL_VAULT_FREE_SKU}`}
                  download={EXCEL_VAULT_DELIVERY_FILENAMES[EXCEL_VAULT_FREE_SKU]}
                  data-testid="excel-free-xlsx"
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#2BB5B2] hover:text-white transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Prefer to score in a spreadsheet? The Excel version is free too (.xlsx)</span>
                </a>
              </div>
            )}
          </article>
        ))}
      </div>

      {/* Inspect Workbook Modal */}
      {inspectingWorkbook && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="excel-inspect-modal-title"
          data-testid="excel-inspect-modal"
          className="fixed inset-0 z-50 bg-[#040914]/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInspectingWorkbook(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden rounded-2xl bg-[#0A1628] border border-slate-700 shadow-2xl text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 bg-[#0A1628] border-b border-slate-800 px-6 py-4 flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                  {inspectingWorkbook.stripePaymentLinkUrl
                    ? `${inspectingWorkbook.code} · ${inspectingWorkbook.tabs.length} Tabs · ${inspectingWorkbook.formulas} Live Formulas`
                    : `${inspectingWorkbook.code} · Free Printable PDF Scorecard`}
                </div>
                <h3 id="excel-inspect-modal-title" className="text-xl font-extrabold text-white">
                  {inspectingWorkbook.title}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close workbook details"
                onClick={() => setInspectingWorkbook(null)}
                className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-700 bg-[#0F172A] text-slate-300 hover:text-white flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="space-y-2">
                <p className="text-sm text-slate-200 leading-relaxed">{inspectingWorkbook.promise}</p>
                <p className="text-xs text-slate-400">
                  <strong className="text-slate-200">Built for:</strong> {inspectingWorkbook.audience}
                </p>
              </div>

              {/* Tabs Inside */}
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {inspectingWorkbook.stripePaymentLinkUrl
                      ? `Tabs Inside ${inspectingWorkbook.filename}`
                      : `Inside ${inspectingWorkbook.filename}`}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {inspectingWorkbook.tabs.map((tab) => (
                    <div
                      key={tab.name}
                      className="rounded-lg bg-[#0F172A] border border-slate-800 p-3 space-y-1"
                    >
                      <div className="text-xs font-mono font-bold text-[#E5C989]">{tab.name}</div>
                      <p className="text-xs text-slate-300 leading-snug">{tab.description}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Workflow Steps */}
              <div className="space-y-2.5">
                <div className="text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
                  How Operators Use This Workbook
                </div>
                <ol className="space-y-2 text-xs text-slate-200">
                  {inspectingWorkbook.steps.map((step, idx) => (
                    <li key={step} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[#C8A661]/20 border border-[#C8A661]/45 text-[#E5C989] text-[10px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Doctrine Quote */}
              <blockquote className="rounded-xl bg-[#0F172A] border-l-2 border-[#C8A661] px-4 py-3 text-xs text-slate-200 italic flex items-start gap-2.5">
                <BookOpen className="w-4 h-4 text-[#C8A661] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{inspectingWorkbook.doctrineQuote}</span>
              </blockquote>

              {/* Included in Bundles */}
              <div className="rounded-xl bg-[#07101F] border border-slate-800 p-4 space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  Included in Role Packs
                </div>
                <div className="flex flex-wrap gap-2">
                  {EXCEL_VAULT_BUNDLES.filter((b) =>
                    b.codes.includes(inspectingWorkbook.code)
                  ).map((bundle) => (
                    <a
                      key={bundle.sku}
                      href={bundle.stripePaymentLinkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#162542] border border-slate-700 hover:border-[#C8A661] text-xs font-semibold text-slate-200 hover:text-white transition-colors"
                    >
                      <Check className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                      <span>
                        {bundle.name} ({bundle.priceDisplay} · Save ${bundle.savingsDollars})
                      </span>
                    </a>
                  ))}
                </div>
              </div>

            </div>

            {/* Sticky Primary CTA Footer */}
            <div className="shrink-0 bg-[#07101F] border-t border-slate-800 px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-400">
                {inspectingWorkbook.stripePaymentLinkUrl
                  ? 'Works in Excel & Google Sheets · Download on this page right after checkout, or recover anytime with your checkout email'
                  : 'Free printable PDF · No checkout required'}
              </div>
              {inspectingWorkbook.stripePaymentLinkUrl ? (
                <a
                  href={inspectingWorkbook.stripePaymentLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>
                    Buy {inspectingWorkbook.code} — {inspectingWorkbook.priceDisplay}
                  </span>
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </a>
              ) : (
                <a
                  href={CLEANBI_SCORECARD_FREE_PDF_URL}
                  download={CLEANBI_SCORECARD_DOWNLOAD_FILENAME}
                  className="min-h-[42px] px-5 py-2.5 rounded-lg bg-[#2BB5B2] hover:bg-[#239b98] text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download Free Scorecard PDF</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// Re-export helper for external consumers if needed
export { getExcelWorkbookByCode };
