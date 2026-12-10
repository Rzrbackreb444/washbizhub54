import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  FileSearch,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  parseRawBrokerListing,
  SAMPLE_BROKER_LISTINGS,
  type ListingForensicAudit,
} from '../engines/listing-forensic-parser';

export interface ListingForensicPasteBarProps {
  audit: ListingForensicAudit | null;
  onApplyAudit: (audit: ListingForensicAudit) => void;
  onClearAudit: () => void;
}

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export default function ListingForensicPasteBar({
  audit,
  onApplyAudit,
  onClearAudit,
}: ListingForensicPasteBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [rawText, setRawText] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  function handleRunParse(textToParse?: string) {
    const source = (textToParse ?? rawText).trim();
    if (source.length < 20) {
      setValidationError(
        'Paste at least a few lines of listing details (asking price, gross, cash flow, or rent).'
      );
      return;
    }
    setValidationError(null);
    const parsed = parseRawBrokerListing(source);
    onApplyAudit(parsed);
    setExpanded(true);
  }

  function handleLoadSample(sampleText: string) {
    setRawText(sampleText);
    handleRunParse(sampleText);
  }

  function handleClear() {
    setRawText('');
    setValidationError(null);
    onClearAudit();
  }

  return (
    <div
      data-testid="listing-forensic-paste-bar"
      className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"
    >
      {/* Slim Collapsible Header Row */}
      <button
        type="button"
        data-testid="listing-paste-toggle-btn"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-4 py-3 flex items-center justify-between gap-2.5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <ClipboardPaste
            className="w-4 h-4 text-[#1B7A78] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#0A1628] leading-snug">
              Paste Any BizBuySell, LoopNet or Broker Listing
            </div>
            <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
              {audit ? (
                <span className="font-mono tabular-nums">
                  Credibility {audit.brokerCredibilityScore}/100 ·{' '}
                  {audit.criticalFlagCount} critical flag{audit.criticalFlagCount === 1 ? '' : 's'} ·{' '}
                  {audit.extractedCount} fields loaded
                </span>
              ) : (
                'Instant deterministic audit — extracts numbers & flags broker BS in milliseconds.'
              )}
            </div>
          </div>
        </div>

        <ChevronDown
          className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
            expanded ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Expandable Paste & Instant Forensic Teardown Drawer */}
      {expanded && (
        <div className="border-t border-slate-200 p-4 space-y-3 bg-[#F8FAFC]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-600">
              Load a real-world test listing:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {SAMPLE_BROKER_LISTINGS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  data-testid={`listing-sample-${sample.id}`}
                  onClick={() => handleLoadSample(sample.text)}
                  className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:border-[#C8A661] text-[11px] font-bold text-[#0A1628] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            id="listing-forensic-textarea"
            data-testid="listing-forensic-textarea"
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Paste raw listing text here (Asking Price, Gross Revenue, Cash Flow / SDE, Monthly Rent, Lease Years, Equipment Age, Seller Notes)..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs text-[#0A1628] placeholder:text-slate-400 focus:border-[#0A1628] focus:ring-2 focus:ring-[#C8A661]/40 leading-relaxed resize-y"
          />

          {validationError && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-950">
              {validationError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              data-testid="listing-run-forensic-btn"
              onClick={() => handleRunParse()}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0A1628] hover:bg-[#1B365D] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSearch className="w-3.5 h-3.5 text-[#C8A661] shrink-0" aria-hidden="true" />
              <span>Audit Listing &amp; Load Into BOV</span>
            </button>

            {(rawText.length > 0 || audit) && (
              <button
                type="button"
                onClick={handleClear}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
          </div>

          {/* Instant Deterministic Extraction & Broker BS Report */}
          {audit && (
            <div
              data-testid="listing-forensic-results"
              className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="text-xs font-extrabold text-[#0A1628] flex items-center gap-1.5">
                  {audit.criticalFlagCount > 0 ? (
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  )}
                  <span>Forensic Listing Audit Loaded</span>
                </div>
                <div className="text-[11px] font-mono font-bold tabular-nums text-slate-700">
                  Broker Credibility:{' '}
                  <span
                    className={
                      audit.brokerCredibilityScore >= 75
                        ? 'text-emerald-700'
                        : audit.brokerCredibilityScore >= 50
                          ? 'text-amber-700'
                          : 'text-red-700'
                    }
                  >
                    {audit.brokerCredibilityScore}/100
                  </span>
                </div>
              </div>

              {/* Compact Extracted Numbers Row */}
              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                {audit.fields.askingPrice !== null && (
                  <div className="rounded-md bg-[#F8FAFC] border border-slate-200 px-2.5 py-1.5">
                    <div className="text-[10px] font-sans text-slate-500">Asking Price</div>
                    <div className="font-extrabold text-[#0A1628]">
                      {fmtUsd(audit.fields.askingPrice)}
                    </div>
                  </div>
                )}
                {audit.fields.annualGrossRevenue !== null && (
                  <div className="rounded-md bg-[#F8FAFC] border border-slate-200 px-2.5 py-1.5">
                    <div className="text-[10px] font-sans text-slate-500">Claimed Gross</div>
                    <div className="font-extrabold text-[#0A1628]">
                      {fmtUsd(audit.fields.annualGrossRevenue)}/yr
                    </div>
                  </div>
                )}
                {audit.fields.sellerReportedSde !== null && (
                  <div className="rounded-md bg-[#F8FAFC] border border-slate-200 px-2.5 py-1.5">
                    <div className="text-[10px] font-sans text-slate-500">Claimed SDE</div>
                    <div className="font-extrabold text-[#0A1628]">
                      {fmtUsd(audit.fields.sellerReportedSde)}/yr
                    </div>
                  </div>
                )}
                {audit.fields.monthlyRent !== null && (
                  <div className="rounded-md bg-[#F8FAFC] border border-slate-200 px-2.5 py-1.5">
                    <div className="text-[10px] font-sans text-slate-500">Monthly Rent</div>
                    <div className="font-extrabold text-[#0A1628]">
                      {fmtUsd(audit.fields.monthlyRent)}/mo
                      {audit.fields.leaseYearsRemaining !== null
                        ? ` · ${audit.fields.leaseYearsRemaining} yr`
                        : ''}
                    </div>
                  </div>
                )}
              </div>

              {/* Detected Broker BS & Red Flags */}
              {audit.brokerRedFlags.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-slate-700">
                    Broker Claims Flagged ({audit.brokerRedFlags.length})
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {audit.brokerRedFlags.map((flag) => (
                      <div
                        key={flag.id}
                        className={`rounded-md border px-2.5 py-2 text-[11px] space-y-0.5 ${
                          flag.severity === 'critical'
                            ? 'bg-red-50 border-red-200 text-red-950'
                            : flag.severity === 'warning'
                              ? 'bg-amber-50 border-amber-200 text-amber-950'
                              : 'bg-slate-50 border-slate-200 text-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 font-bold">
                          <span className="inline-flex items-start gap-1.5">
                            <AlertTriangle
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                flag.severity === 'critical'
                                  ? 'text-red-600'
                                  : flag.severity === 'warning'
                                    ? 'text-amber-600'
                                    : 'text-slate-500'
                              }`}
                              aria-hidden="true"
                            />
                            <span>{flag.title}</span>
                          </span>
                          <span className="font-mono text-[10px] uppercase shrink-0">
                            {flag.severity}
                          </span>
                        </div>
                        <p className="leading-snug opacity-90 pl-5">{flag.consultantTakeaway}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-950">
                  No major broker text contradictions detected. Proceed to 12-month municipal water CCF and IRS Form 4506-C verification in the Consultant War Room.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
