import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../../lib/useFocusTrap';
import { ChevronDown, ChevronUp, FlaskConical, Play, QrCode, X } from 'lucide-react';
import LiveQrScannerPanel, { type SimulatedQrScanRequest } from './LiveQrScannerPanel';
import {
  MOCK_QR_SCAN_PRESETS,
  type MockQrScanPreset,
  type ScannedQrDecodeResult,
} from '../../utils/machineQrHelper';

interface LiveQrScannerModalProps {
  onClose: () => void;
  onNavigate: (path: string) => void;
  onScanned?: (decoded: ScannedQrDecodeResult) => void;
}

export default function LiveQrScannerModal({
  onClose,
  onNavigate,
  onScanned,
}: LiveQrScannerModalProps) {
  const [isEntered, setIsEntered] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [harnessExpanded, setHarnessExpanded] = useState(true);
  const [simulatedScan, setSimulatedScan] = useState<SimulatedQrScanRequest | null>(null);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [customPayload, setCustomPayload] = useState('');
  const [customPayloadError, setCustomPayloadError] = useState<string | null>(null);

  const closeTimerRef = useRef<number | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const simCounterRef = useRef<number>(0);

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

  // Focus trap + Escape (routed through the animated close, like every
  // other dismissal path in this modal)
  const dialogRef = useFocusTrap<HTMLDivElement>(true, handleRequestClose);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => setIsEntered(true));
    return () => {
      window.cancelAnimationFrame(rafId);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const triggerSimulatedScan = useCallback((rawPayload: string, presetId: string | null) => {
    const trimmed = rawPayload.trim();
    if (!trimmed) {
      setCustomPayloadError('Enter a machine QR URL, JSON asset tag, or OEM sticker string.');
      return;
    }
    setCustomPayloadError(null);
    simCounterRef.current += 1;
    setActivePresetId(presetId);
    setSimulatedScan({
      id: simCounterRef.current,
      rawPayload: trimmed,
    });
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleRunPreset = useCallback(
    (preset: MockQrScanPreset) => {
      triggerSimulatedScan(preset.rawPayload, preset.id);
    },
    [triggerSimulatedScan]
  );

  const handleRunCustomPayload = (event: React.FormEvent) => {
    event.preventDefault();
    triggerSimulatedScan(customPayload, 'custom');
  };

  return (
    <div
      ref={dialogRef}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleRequestClose();
      }}
      className={`fixed inset-0 z-50 bg-[#0A1628]/70 backdrop-blur-[2px] flex items-center justify-center p-4 transition-opacity duration-200 ease-out motion-reduce:transition-none ${
        isEntered && !isClosing ? 'opacity-100' : 'opacity-0'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-qr-scanner-modal-title"
    >
      <div
        className={`bg-[#07101F] border border-slate-700 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl transform transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
          isEntered && !isClosing
            ? 'opacity-100 scale-100 translate-y-0'
            : 'opacity-0 scale-95 translate-y-2'
        }`}
      >
        <div className="px-5 py-3.5 bg-[#0A1628] border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <QrCode className="w-5 h-5 text-[#C8A661] shrink-0" aria-hidden="true" />
            <h2
              id="live-qr-scanner-modal-title"
              className="text-sm sm:text-base font-bold text-white truncate"
            >
              Live Machine QR Scanner · Instant Fault Codes
            </h2>
          </div>
          <button
            type="button"
            onClick={() => handleRequestClose()}
            aria-label="Close live QR scanner"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div ref={scrollBodyRef} className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          <LiveQrScannerPanel
            compact
            simulatedScanRequest={simulatedScan}
            onNavigate={(path) => handleRequestClose(() => onNavigate(path))}
            onScanned={onScanned}
          />

          {/* Mock QR Code Test Harness (Simulates Real Machine Fault-Code Scans Without Camera Hardware) */}
          <section
            data-testid="qr-mock-test-harness"
            aria-label="Mock QR code test harness"
            className="rounded-xl bg-[#0A1628] border border-slate-800 overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setHarnessExpanded((prev) => !prev)}
              aria-expanded={harnessExpanded}
              data-testid="qr-mock-harness-toggle"
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-900/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FlaskConical className="w-4 h-4 text-[#2BB5B2] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white">
                    Mock QR Test Harness
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    Simulate machine fault-code scans across all 4 tag formats without a camera
                  </div>
                </div>
              </div>
              {harnessExpanded ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              )}
            </button>

            {harnessExpanded && (
              <div className="px-4 pb-4 pt-1 border-t border-slate-800/80 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                  {MOCK_QR_SCAN_PRESETS.map((preset) => {
                    const isActive = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`mock-qr-preset-${preset.id}`}
                        onClick={() => handleRunPreset(preset)}
                        className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                          isActive
                            ? 'border-[#C8A661] bg-[#C8A661]/10'
                            : 'border-slate-800 bg-[#07101F] hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white truncate">
                            {preset.label}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C8A661] whitespace-nowrap shrink-0">
                            <Play className="w-3 h-3" aria-hidden="true" />
                            <span>Simulate</span>
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>{preset.subtitle}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[#2BB5B2]">{preset.payloadFormat}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <form
                  onSubmit={handleRunCustomPayload}
                  className="pt-2 border-t border-slate-800/80 space-y-2"
                >
                  <label
                    htmlFor="mock-qr-custom-payload"
                    className="block text-[11px] font-medium text-slate-300"
                  >
                    Custom QR Payload (WashBizHub URL, JSON Tag, or Raw OEM String)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="mock-qr-custom-payload"
                      data-testid="mock-qr-custom-input"
                      type="text"
                      value={customPayload}
                      onChange={(e) => {
                        setCustomPayload(e.target.value);
                        if (customPayloadError) setCustomPayloadError(null);
                      }}
                      placeholder='e.g. Speed Queen SC40 Washer S/N 2110003250 Er_dr'
                      className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg bg-[#07101F] border border-slate-700 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
                    />
                    <button
                      type="submit"
                      data-testid="mock-qr-custom-submit"
                      className="min-h-[40px] px-4 py-1.5 rounded-lg bg-[#2BB5B2] hover:bg-[#35c8c5] text-[#07101F] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Simulate Scan</span>
                    </button>
                  </div>
                  {customPayloadError && (
                    <p role="alert" className="text-[11px] text-amber-300">
                      {customPayloadError}
                    </p>
                  )}
                </form>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
