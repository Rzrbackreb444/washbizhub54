import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Printer,
  QrCode,
  Wrench,
  X,
} from 'lucide-react';
import { getErrorCodeBrands } from '../config/error-code-slugs';
import {
  buildMachineFaultCodesUrl,
  generateMachineQrDataUrl,
  inferFaultCodeBrandFromLabel,
  renderPrintableMachineQrStickerDataUrl,
  type MachineQrDescriptor,
} from '../utils/machineQrHelper';

interface MachineQrCodeModalProps {
  /** Single machine for cabinet sticker preview, or multiple machines for batch printable sheet */
  machines: readonly MachineQrDescriptor[];
  onClose: () => void;
  onNavigate?: (path: string) => void;
}

interface GeneratedBatchItem {
  machine: MachineQrDescriptor;
  brand: string | null;
  url: string;
  qrDataUrl: string;
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Prints an HTML document cleanly via a temporary hidden iframe so we never invoke window.open().
 */
function printHtmlInHiddenFrame(html: string): void {
  if (typeof document === 'undefined') return;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.className = 'fixed -left-[9999px] top-0 w-0 h-0 border-0 opacity-0 pointer-events-none';
  document.body.appendChild(iframe);
  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!frameDoc) {
    document.body.removeChild(iframe);
    return;
  }
  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();
  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1000);
    }
  }, 250);
}

export default function MachineQrCodeModal({
  machines,
  onClose,
  onNavigate,
}: MachineQrCodeModalProps) {
  const isSingle = machines.length === 1;
  const primaryMachine = machines[0];
  const allFaultBrands = useMemo(() => getErrorCodeBrands(), []);

  const [brandOverride, setBrandOverride] = useState<string>(() =>
    primaryMachine
      ? primaryMachine.brandOverride ||
        inferFaultCodeBrandFromLabel(primaryMachine.label, primaryMachine.category) ||
        ''
      : ''
  );
  const [singleQrDataUrl, setSingleQrDataUrl] = useState<string | null>(null);
  const [batchItems, setBatchItems] = useState<GeneratedBatchItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [downloadingPng, setDownloadingPng] = useState<boolean>(false);
  const [isEntered, setIsEntered] = useState<boolean>(false);
  const [isClosing, setIsClosing] = useState<boolean>(false);
  const closeTimerRef = useRef<number | null>(null);

  const handleRequestClose = useCallback(
    (afterClose?: () => void) => {
      if (isClosing) return;
      setIsClosing(true);
      setIsEntered(false);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      closeTimerRef.current = window.setTimeout(() => {
        onClose();
        afterClose?.();
      }, 200);
    },
    [isClosing, onClose]
  );

  // Trigger smooth scale + fade enter animation on next frame & support Escape dismissal
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setIsEntered(true);
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleRequestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, [handleRequestClose]);

  const effectiveSingleMachine: MachineQrDescriptor | null = useMemo(() => {
    if (!isSingle || !primaryMachine) return null;
    return {
      ...primaryMachine,
      brandOverride: brandOverride || null,
    };
  }, [isSingle, primaryMachine, brandOverride]);

  const singleTargetUrl = useMemo(() => {
    if (!effectiveSingleMachine) return '';
    return buildMachineFaultCodesUrl(effectiveSingleMachine);
  }, [effectiveSingleMachine]);

  useEffect(() => {
    let cancelled = false;
    async function generate() {
      setLoading(true);
      try {
        if (isSingle && singleTargetUrl) {
          const dataUrl = await generateMachineQrDataUrl(singleTargetUrl, 340);
          if (!cancelled) setSingleQrDataUrl(dataUrl);
        } else {
          const items = await Promise.all(
            machines.map(async (machine) => {
              const url = buildMachineFaultCodesUrl(machine);
              const qrDataUrl = await generateMachineQrDataUrl(url, 220);
              const brand =
                machine.brandOverride ||
                inferFaultCodeBrandFromLabel(machine.label, machine.category);
              return { machine, brand, url, qrDataUrl };
            })
          );
          if (!cancelled) setBatchItems(items);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void generate();
    return () => {
      cancelled = true;
    };
  }, [isSingle, singleTargetUrl, machines]);

  if (machines.length === 0) return null;

  async function handleCopyUrl(): Promise<void> {
    if (!singleTargetUrl) return;
    try {
      await navigator.clipboard.writeText(singleTargetUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  }

  async function handleDownloadStickerPng(): Promise<void> {
    if (!effectiveSingleMachine || !singleTargetUrl || downloadingPng) return;
    setDownloadingPng(true);
    try {
      const pngDataUrl = await renderPrintableMachineQrStickerDataUrl(
        effectiveSingleMachine,
        singleTargetUrl
      );
      const slug = effectiveSingleMachine.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const a = document.createElement('a');
      a.href = pngDataUrl;
      a.download = `${slug || 'machine'}-fault-codes-qr.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setDownloadingPng(false);
    }
  }

  function handlePrintLabels(): void {
    const cardsHtml = isSingle && effectiveSingleMachine && singleQrDataUrl
      ? `<div class="sticker">
          <div class="band">WASHBIZHUB · FAULT CODES</div>
          <img src="${singleQrDataUrl}" alt="Machine QR Code" />
          <div class="title">${escapeHtml(effectiveSingleMachine.label)}</div>
          <div class="meta">${escapeHtml(
            [brandOverride || 'All Brands', effectiveSingleMachine.category, effectiveSingleMachine.capacity]
              .filter(Boolean)
              .join(' · ')
          )}</div>
          <div class="store">${escapeHtml(
            effectiveSingleMachine.locationName || 'Scan with mobile camera for repair steps'
          )}</div>
        </div>`
      : batchItems
          .map(
            (item) => `<div class="sticker">
              <div class="band">WASHBIZHUB · FAULT CODES</div>
              <img src="${item.qrDataUrl}" alt="QR for ${escapeHtml(item.machine.label)}" />
              <div class="title">${escapeHtml(item.machine.label)}</div>
              <div class="meta">${escapeHtml(
                [item.brand || 'All Brands', item.machine.category, item.machine.capacity]
                  .filter(Boolean)
                  .join(' · ')
              )}</div>
              <div class="store">${escapeHtml(item.machine.locationName || 'Scan for fault codes')}</div>
            </div>`
          )
          .join('');

    const html = `<!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>WashBizHub Machine QR Labels</title>
          <style>
            * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
            body { margin: 16px; background: #fff; color: #0A1628; }
            .grid { display: grid; grid-template-columns: repeat(${isSingle ? 1 : 3}, minmax(0, 1fr)); gap: 16px; max-width: ${isSingle ? '280px' : '100%'}; }
            .sticker { border: 2px solid #0A1628; border-radius: 8px; padding: 12px; text-align: center; break-inside: avoid; page-break-inside: avoid; }
            .band { background: #0A1628; color: #C8A661; font-weight: 800; font-size: 10px; letter-spacing: 0.08em; padding: 6px; border-radius: 4px; margin-bottom: 8px; }
            .sticker img { width: 170px; height: 170px; display: block; margin: 0 auto 8px; }
            .title { font-weight: 800; font-size: 13px; margin-bottom: 2px; }
            .meta { font-size: 11px; color: #334155; margin-bottom: 4px; }
            .store { font-size: 10px; color: #64748B; font-family: monospace; }
            @media print { body { margin: 8mm; } }
          </style>
        </head>
        <body>
          <div class="grid">${cardsHtml}</div>
        </body>
      </html>`;

    printHtmlInHiddenFrame(html);
  }

  function handleOpenFaultCodesNow(): void {
    if (!singleTargetUrl || !onNavigate) return;
    try {
      const parsed = new URL(singleTargetUrl);
      handleRequestClose(() => onNavigate(`${parsed.pathname}${parsed.search}`));
    } catch {
      handleRequestClose(() => onNavigate('/error-codes'));
    }
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleRequestClose();
      }}
      className={`fixed inset-0 z-50 bg-[#0A1628]/65 backdrop-blur-[2px] flex items-center justify-center p-4 transition-opacity duration-200 ease-out motion-reduce:transition-none ${
        isEntered && !isClosing ? 'opacity-100' : 'opacity-0'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="machine-qr-modal-title"
    >
      <div
        className={`bg-white border border-slate-200 rounded-xl w-full ${
          isSingle ? 'max-w-lg' : 'max-w-4xl'
        } max-h-[90vh] flex flex-col overflow-hidden shadow-2xl transform transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
          isEntered && !isClosing
            ? 'opacity-100 scale-100 translate-y-0'
            : 'opacity-0 scale-95 translate-y-2'
        }`}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#0A1628] text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <QrCode className="w-5 h-5 text-[#C8A661] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="machine-qr-modal-title"
                className="text-base font-bold text-white truncate"
              >
                {isSingle
                  ? `Machine QR Sticker · ${primaryMachine.label}`
                  : `Printable Store QR Sticker Sheet (${machines.length} Machines)`}
              </h2>
              <p className="text-xs text-slate-300 truncate">
                Scan with any phone camera to open pre-filtered OEM fault codes &amp; repair steps.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleRequestClose()}
            aria-label="Close QR code modal"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5 bg-slate-50">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-[#0A1628]" aria-hidden="true" />
              <span className="text-sm font-medium">Generating scannable ISO QR matrix...</span>
            </div>
          ) : isSingle && effectiveSingleMachine ? (
            <div className="space-y-5">
              {/* Printable Cabinet Sticker Preview */}
              <div className="mx-auto max-w-[300px] bg-white border-2 border-[#0A1628] rounded-xl overflow-hidden shadow-sm">
                <div className="bg-[#0A1628] px-4 py-2.5 text-center border-b-2 border-[#C8A661]">
                  <div className="text-[11px] font-mono font-bold tracking-wider text-[#C8A661]">
                    WASHBIZHUB · FAULT CODES
                  </div>
                  <div className="text-[10px] text-white/90">
                    Scan with phone camera for diagnostics
                  </div>
                </div>

                <div className="p-5 flex items-center justify-center bg-white">
                  {singleQrDataUrl && (
                    <img
                      src={singleQrDataUrl}
                      alt={`QR code for ${effectiveSingleMachine.label} fault codes`}
                      className="w-56 h-56 block"
                    />
                  )}
                </div>

                <div className="px-4 py-3 border-t border-slate-200 text-center space-y-0.5 bg-white">
                  <div className="text-sm font-extrabold text-[#0A1628] truncate">
                    {effectiveSingleMachine.label}
                  </div>
                  <div className="text-xs text-slate-600">
                    {[
                      brandOverride || 'All OEM Brands',
                      effectiveSingleMachine.category,
                      effectiveSingleMachine.capacity,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                  {effectiveSingleMachine.locationName && (
                    <div className="text-[11px] font-mono text-slate-500 truncate">
                      Store: {effectiveSingleMachine.locationName}
                    </div>
                  )}
                </div>
              </div>

              {/* OEM Brand Filter Selector (for generic labels like "Washer 04") */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                <label
                  htmlFor="qr-oem-brand-select"
                  className="block text-xs font-semibold text-[#0A1628]"
                >
                  Target OEM Fault-Code Catalog
                </label>
                <select
                  id="qr-oem-brand-select"
                  value={brandOverride}
                  onChange={(e) => setBrandOverride(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-md bg-white text-[#0A1628] focus:outline-none focus:border-[#C8A661]"
                >
                  <option value="">All Commercial Brands (General Lookup)</option>
                  {allFaultBrands.map((b) => (
                    <option key={b} value={b}>
                      {b} Fault Codes
                    </option>
                  ))}
                </select>
                <div className="text-[11px] font-mono text-slate-500 break-all pt-1">
                  {singleTargetUrl}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {batchItems.map((item) => (
                <div
                  key={item.machine.id}
                  className="bg-white border border-slate-300 rounded-lg p-3.5 text-center space-y-2"
                >
                  <div className="bg-[#0A1628] text-[#C8A661] text-[10px] font-mono font-bold py-1 px-2 rounded">
                    WASHBIZHUB · FAULT CODES
                  </div>
                  <img
                    src={item.qrDataUrl}
                    alt={`QR code for ${item.machine.label}`}
                    className="w-36 h-36 mx-auto block"
                  />
                  <div className="text-xs font-bold text-[#0A1628] truncate">
                    {item.machine.label}
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">
                    {[item.brand || 'All Brands', item.machine.category, item.machine.capacity]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                  {item.machine.locationName && (
                    <div className="text-[10px] font-mono text-slate-500 truncate">
                      {item.machine.locationName}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintLabels}
              disabled={loading}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0A1628] hover:bg-[#132542] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
              <span>{isSingle ? 'Print Sticker' : `Print All ${machines.length} Stickers`}</span>
            </button>

            {isSingle && (
              <button
                type="button"
                onClick={() => void handleDownloadStickerPng()}
                disabled={loading || downloadingPng}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] disabled:opacity-50 text-[#0A1628] text-xs font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{downloadingPng ? 'Rendering...' : 'Download PNG Sticker'}</span>
              </button>
            )}
          </div>

          {isSingle && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-[#0A1628] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span className="text-emerald-700">Copied Link</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>

              {onNavigate ? (
                <button
                  type="button"
                  onClick={handleOpenFaultCodesNow}
                  className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-200 hover:border-[#2BB5B2] text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Wrench className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                  <span>Test Mobile View</span>
                </button>
              ) : (
                <a
                  href={singleTargetUrl}
                  className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-200 hover:border-[#2BB5B2] text-[#0A1628] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                  <span>Open Fault Codes</span>
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
