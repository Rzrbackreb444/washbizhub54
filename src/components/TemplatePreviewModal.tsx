import { useEffect } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Download,
  FileText,
  Layers,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  OPERATOR_VAULT_BUNDLE,
  type OperatorWorkbook,
} from '../config/operator-workbooks';
import type { TemplatePricingTierId } from '../config/pricing';
import { BrandedPrice } from './BrandedPrice';

export interface TemplatePreviewModalProps {
  workbook: OperatorWorkbook | null;
  onClose: () => void;
  onBuyTier: (tierId: TemplatePricingTierId) => void;
  unlockedDownloadUrl?: string | null;
}

export default function TemplatePreviewModal({
  workbook,
  onClose,
  onBuyTier,
  unlockedDownloadUrl = null,
}: TemplatePreviewModalProps) {
  useEffect(() => {
    if (!workbook) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [workbook, onClose]);

  if (!workbook) return null;

  const singleTierId: TemplatePricingTierId =
    workbook.pricingTierId ?? 'template_business_plan';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-preview-title"
      data-testid="template-preview-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
    >
      <div
        className="fixed inset-0 bg-[#040914]/80 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-3xl max-h-[92dvh] overflow-y-auto rounded-xl bg-[#0A1628] border border-slate-700/90 text-white shadow-2xl">
        {/* Sticky Header */}
        <div className="sticky top-0 z-10 bg-[#0A1628]/98 backdrop-blur-md px-5 sm:px-6 py-4 border-b border-slate-800 flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[#C8A661]">
              <span>{workbook.category}</span>
              <span aria-hidden="true" className="text-slate-600">
                &middot;
              </span>
              <span>
                {workbook.pageCount} Pages · {workbook.sectionCount} Sections
              </span>
            </div>
            <h2
              id="template-preview-title"
              className="text-lg sm:text-xl font-extrabold tracking-tight text-white leading-snug"
            >
              {workbook.title}
            </h2>
            <p className="text-xs text-slate-400">{workbook.formatLabel}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close workbook preview"
            className="min-w-[38px] min-h-[38px] rounded-md border border-slate-700 bg-[#0F172A] text-slate-300 hover:text-white flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          {/* Summary & Best-For Strip */}
          <div className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-2.5">
            <p className="text-sm text-slate-200 leading-relaxed">{workbook.summary}</p>
            <div className="text-xs text-slate-400 pt-1 border-t border-slate-800/80">
              <span className="font-semibold text-[#E5C989]">Built for:</span>{' '}
              {workbook.bestFor}
            </div>
          </div>

          {/* Worked Sample Benchmarks From Inside the PDF */}
          {workbook.sampleInsights.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#2BB5B2] font-bold">
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Benchmarks &amp; Worked Tables Inside This Workbook</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {workbook.sampleInsights.map((metric) => (
                  <div
                    key={metric.label}
                    className="rounded-lg bg-[#0F172A] border border-slate-800 p-3.5 space-y-1"
                  >
                    <div className="text-[11px] text-slate-400">{metric.label}</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-[#C8A661]">
                      {metric.value}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">{metric.note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Complete Part-by-Part Table of Contents */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#C8A661] font-bold">
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Complete Inside Table of Contents ({workbook.sectionCount} Sections)</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {workbook.tableOfContents.map((part) => (
                <div
                  key={`${part.part}-${part.title}`}
                  className="rounded-lg bg-[#0F172A] border border-slate-800 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#C8A661]">
                      {part.part}
                    </span>
                    <span className="text-xs font-bold text-white">{part.title}</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    {part.sections.map((section) => (
                      <li key={section} className="flex items-start gap-2">
                        <Check
                          className="w-3.5 h-3.5 text-[#2BB5B2] mt-0.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{section}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* Doctrine Excerpt */}
          {workbook.doctrineQuote && (
            <blockquote className="rounded-lg bg-[#111F36] border-l-4 border-[#C8A661] px-4 py-3.5 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#C8A661]">
                <BookOpen className="w-3 h-3" aria-hidden="true" />
                <span>From The Laundromat Doctrine Inside This Edition</span>
              </div>
              <p className="text-xs sm:text-sm italic text-slate-200 leading-relaxed">
                &ldquo;{workbook.doctrineQuote}&rdquo;
              </p>
            </blockquote>
          )}

          {/* Purchase / Instant Download Footer Actions */}
          <div className="pt-4 border-t border-slate-800 space-y-3">
            {unlockedDownloadUrl ? (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="text-xs text-emerald-300 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Unlocked on your account — ready for immediate PDF download.</span>
                </div>
                <a
                  href={unlockedDownloadUrl}
                  download={workbook.downloadFilename}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-sm font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download Full PDF</span>
                </a>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="preview-modal-buy-single"
                  onClick={() => {
                    onClose();
                    onBuyTier(singleTierId);
                  }}
                  className="min-h-[46px] px-4 py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#162542] border border-[#C8A661]/70 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    Buy This Workbook — <BrandedPrice>{workbook.priceDisplay}</BrandedPrice>
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-testid="preview-modal-buy-vault"
                  onClick={() => {
                    onClose();
                    onBuyTier('template_operator_vault');
                  }}
                  className="min-h-[46px] px-4 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#0A1628] text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                    Get All 3 in Vault —{' '}
                    <BrandedPrice>{OPERATOR_VAULT_BUNDLE.priceDisplay}</BrandedPrice> (Save $
                    {OPERATOR_VAULT_BUNDLE.savingsDollars})
                  </span>
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>Instant Stripe-verified PDF download + emailed backup link</span>
              <span>30-day money-back guarantee · Included free with Pro ($149/mo)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
