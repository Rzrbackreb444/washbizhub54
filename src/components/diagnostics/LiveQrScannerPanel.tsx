import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  ImageUp,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  SwitchCamera,
  Wrench,
} from 'lucide-react';
import { PUBLIC_ERROR_CODES } from '../../config/error-code-slugs';
import {
  parseScannedQrPayload,
  queryFaultCodesForScannedMachine,
  type ScannedQrDecodeResult,
} from '../../utils/machineQrHelper';

export interface SimulatedQrScanRequest {
  id: number;
  rawPayload: string;
}

export interface LiveQrScannerPanelProps {
  onNavigate: (path: string) => void;
  /** Called immediately when a QR tag is decoded so parent views can sync filters or serials */
  onScanned?: (decoded: ScannedQrDecodeResult) => void;
  /** Optional callback to apply decoded machine context directly to parent catalog filters */
  onApplyToCatalog?: (decoded: ScannedQrDecodeResult) => void;
  /** Optional simulated scan payload injected by the modal test harness (bypasses camera hardware) */
  simulatedScanRequest?: SimulatedQrScanRequest | null;
  /** Auto-start mobile rear camera when mounted (ideal for modal scanner) */
  autoStart?: boolean;
  compact?: boolean;
}

type CameraStatus = 'idle' | 'starting' | 'scanning' | 'decoded' | 'error';

function severityTextTone(severity: string): string {
  const s = severity.toLowerCase();
  if (s === 'critical') return 'text-red-300';
  if (s === 'high') return 'text-amber-300';
  return 'text-[#2BB5B2]';
}

export default function LiveQrScannerPanel({
  onNavigate,
  onScanned,
  onApplyToCatalog,
  simulatedScanRequest = null,
  autoStart = false,
  compact = false,
}: LiveQrScannerPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastDecodeTsRef = useRef<number>(0);
  const lastSimulatedIdRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [decoded, setDecoded] = useState<ScannedQrDecodeResult | null>(null);
  const [faultSearch, setFaultSearch] = useState<string>('');

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const handleDecodedRawText = useCallback(
    (rawText: string) => {
      const parsed = parseScannedQrPayload(rawText);
      if (!parsed) {
        setErrorMessage('QR code was read, but no machine identifier or fault data was found.');
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(60);
        } catch {
          // Ignore vibration errors on unsupported browsers
        }
      }
      stopCamera();
      setErrorMessage(null);
      setDecoded(parsed);
      setFaultSearch(parsed.detectedFaultToken ?? '');
      setCameraStatus('decoded');
      onScanned?.(parsed);
    },
    [onScanned, stopCamera]
  );

  useEffect(() => {
    if (!simulatedScanRequest) return;
    if (lastSimulatedIdRef.current === simulatedScanRequest.id) return;
    lastSimulatedIdRef.current = simulatedScanRequest.id;
    handleDecodedRawText(simulatedScanRequest.rawPayload);
  }, [simulatedScanRequest, handleDecodedRawText]);

  const startCamera = useCallback(
    async (requestedFacing: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setErrorMessage(null);
      setDecoded(null);
      setFaultSearch('');

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraStatus('error');
        setErrorMessage(
          'Live camera access is unavailable in this browser context. Use "Scan QR from Photo" below to decode any machine sticker image.'
        );
        return;
      }

      setCameraStatus('starting');

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          setTorchSupported(Boolean(caps?.torch));
        }

        const videoEl = videoRef.current;
        if (!videoEl) {
          stopCamera();
          setCameraStatus('idle');
          return;
        }

        videoEl.srcObject = stream;
        await videoEl.play();
        setCameraStatus('scanning');

        const scanFrame = (timestamp: number) => {
          if (!streamRef.current || !videoRef.current) return;

          // Throttle frame analysis to ~10 fps for smooth mobile battery usage
          if (timestamp - lastDecodeTsRef.current >= 100) {
            lastDecodeTsRef.current = timestamp;
            const v = videoRef.current;
            const c = canvasRef.current;
            if (v.readyState === v.HAVE_ENOUGH_DATA && c && v.videoWidth > 0 && v.videoHeight > 0) {
              const targetW = Math.min(720, v.videoWidth);
              const scale = targetW / v.videoWidth;
              const targetH = Math.round(v.videoHeight * scale);
              if (c.width !== targetW || c.height !== targetH) {
                c.width = targetW;
                c.height = targetH;
              }
              const ctx = c.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, targetW, targetH);
                const imgData = ctx.getImageData(0, 0, targetW, targetH);
                const result = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (result?.data) {
                  handleDecodedRawText(result.data);
                  return;
                }
              }
            }
          }

          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        stopCamera();
        setCameraStatus('error');
        const msg = err instanceof Error ? err.message : '';
        if (/NotAllowedError|Permission|denied/i.test(msg)) {
          setErrorMessage(
            'Camera permission was denied. Allow camera access in your browser settings, or use "Scan QR from Photo" below.'
          );
        } else if (/NotFoundError|DevicesNotFound/i.test(msg)) {
          setErrorMessage(
            'No camera was detected on this device. Use "Scan QR from Photo" below to decode any downloaded QR sticker.'
          );
        } else {
          setErrorMessage(
            'Could not start live camera feed. Retry camera access or upload a QR sticker photo below.'
          );
        }
      }
    },
    [facingMode, handleDecodedRawText, stopCamera]
  );

  // Stop camera reliably on unmount
  useEffect(() => {
    if (autoStart) {
      void startCamera(facingMode);
    }
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  async function handleToggleTorch(): Promise<void> {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  }

  function handleFlipCamera(): void {
    const next: 'environment' | 'user' = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraStatus === 'scanning' || cameraStatus === 'starting') {
      void startCamera(next);
    }
  }

  function handleUploadQrImage(event: React.ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        setErrorMessage('Could not read the selected image file.');
        return;
      }
      const img = new Image();
      img.onload = () => {
        const c = canvasRef.current || document.createElement('canvas');
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setErrorMessage('Canvas image decoding is unavailable in this browser.');
          return;
        }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const imageData = ctx.getImageData(0, 0, c.width, c.height);
        const result = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (!result?.data) {
          setErrorMessage(
            'No QR code could be decoded from that photo. Ensure the sticker is well-lit and in focus.'
          );
          return;
        }
        handleDecodedRawText(result.data);
      };
      img.onerror = () => {
        setErrorMessage('Selected file is not a valid image.');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  const matchedFaultCodes = useMemo(() => {
    if (!decoded) return [];
    return queryFaultCodesForScannedMachine(decoded, PUBLIC_ERROR_CODES, {
      searchFilter: faultSearch,
      limit: 12,
    });
  }, [decoded, faultSearch]);

  const isCameraActive = cameraStatus === 'scanning' || cameraStatus === 'starting';

  return (
    <div
      className={`rounded-xl bg-[#0A1628] border border-slate-800 ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-7'
      } space-y-5`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-[#C8A661]">
            <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Real-Time Mobile Camera QR Decoder · Instant Offline Fault Lookup</span>
          </div>
          <h3 className="text-lg font-bold text-white">
            Scan Machine QR Tag for Instant Fault Codes
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isCameraActive ? (
            <button
              type="button"
              onClick={() => void startCamera(facingMode)}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>{decoded ? 'Scan Another Machine' : 'Start Live Camera'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setCameraStatus('idle');
              }}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-red-500/40 bg-red-950/30 hover:bg-red-950/50 text-red-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <CameraOff className="w-4 h-4" aria-hidden="true" />
              <span>Stop Camera</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-700 hover:border-[#C8A661] bg-[#07101F] text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <ImageUp className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
            <span>Scan QR from Photo</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadQrImage}
            className="sr-only"
            aria-label="Upload QR sticker photo to decode"
          />
        </div>
      </div>

      {/* Hidden processing canvas */}
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      {/* Error Message */}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg bg-amber-950/30 border border-amber-500/45 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-medium">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Live Camera Viewfinder */}
      {!decoded && (
        <div className="relative rounded-xl overflow-hidden bg-[#07101F] border border-slate-800 aspect-[16/10] sm:aspect-[16/9] max-h-[380px] w-full flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${isCameraActive ? 'block' : 'hidden'}`}
          />

          {isCameraActive ? (
            <>
              {/* High-contrast viewfinder reticle overlay */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <div className="relative w-52 h-52 sm:w-60 sm:h-60">
                  <div className="absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 border-[#C8A661] rounded-tl-md" />
                  <div className="absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 border-[#C8A661] rounded-tr-md" />
                  <div className="absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 border-[#C8A661] rounded-bl-md" />
                  <div className="absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 border-[#C8A661] rounded-br-md" />
                  <div className="absolute inset-x-3 top-1/2 h-0.5 bg-[#2BB5B2]/80 motion-reduce:hidden animate-pulse" />
                </div>
              </div>

              {/* Camera hardware controls bar */}
              <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-2">
                <span className="px-3 py-1.5 rounded-md bg-[#07101F]/85 border border-slate-700/80 text-[11px] font-mono text-slate-200">
                  {cameraStatus === 'starting'
                    ? 'Starting camera...'
                    : 'Aim at WashBizHub or OEM machine QR sticker'}
                </span>

                <div className="flex items-center gap-2">
                  {torchSupported && (
                    <button
                      type="button"
                      onClick={() => void handleToggleTorch()}
                      aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
                      className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg bg-[#07101F]/85 border border-slate-700 hover:border-[#C8A661] text-white inline-flex items-center justify-center"
                    >
                      {torchOn ? (
                        <FlashlightOff className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                      ) : (
                        <Flashlight className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleFlipCamera}
                    aria-label="Switch front or rear camera"
                    className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg bg-[#07101F]/85 border border-slate-700 hover:border-[#C8A661] text-white inline-flex items-center justify-center"
                  >
                    <SwitchCamera className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="p-6 text-center space-y-3 max-w-md">
              <div className="w-12 h-12 rounded-xl bg-[#C8A661]/15 border border-[#C8A661]/35 mx-auto flex items-center justify-center">
                <QrCode className="w-6 h-6 text-[#C8A661]" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  Point your phone camera at any machine QR label
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Decodes WashBizHub cabinet stickers, JSON asset tags, and OEM QR strings
                  instantly in-browser—then pulls matching fault codes from our verified catalog.
                </p>
              </div>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>Open Rear Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <ImageUp className="w-4 h-4 text-[#2BB5B2]" aria-hidden="true" />
                  <span>Upload Sticker Image</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Decoded Machine Tag + Instant Catalog Fault-Code Results */}
      {decoded && (
        <div className="space-y-5">
          <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/40 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <CheckCircle2
                className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-mono text-emerald-300">
                  Machine QR Decoded · {matchedFaultCodes.length} Catalog Fault Code
                  {matchedFaultCodes.length === 1 ? '' : 's'} Ready
                </div>
                <div className="text-base sm:text-lg font-extrabold text-white truncate">
                  {decoded.context.machineLabel || decoded.context.brand || 'Tracked Commercial Unit'}
                </div>
                <div className="text-xs text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{decoded.context.brand || 'All OEM Brands'}</span>
                  {decoded.context.machineType && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{decoded.context.machineType}</span>
                    </>
                  )}
                  {decoded.context.capacity && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{decoded.context.capacity}</span>
                    </>
                  )}
                  {decoded.context.locationName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Store: {decoded.context.locationName}</span>
                    </>
                  )}
                  {decoded.context.serialNumber && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[#E5C989]">
                        S/N {decoded.context.serialNumber}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onApplyToCatalog && (
                <button
                  type="button"
                  onClick={() => onApplyToCatalog(decoded)}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#C8A661] hover:bg-[#d8b873] text-[#07101F] text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <span>Apply to Full Catalog</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDecoded(null);
                  setFaultSearch('');
                  void startCamera(facingMode);
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Scan Next</span>
              </button>
            </div>
          </div>

          {/* Instant Fault Code Filter & Matches */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-sm font-bold text-white">
                Matched {decoded.context.brand || 'Commercial'} Fault Codes
              </div>
              <div className="relative w-full sm:w-72">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={faultSearch}
                  onChange={(e) => setFaultSearch(e.target.value)}
                  placeholder="Filter flashing code (e.g., dL, drain, heat)..."
                  aria-label="Filter matched fault codes"
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-lg bg-[#07101F] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#C8A661]"
                />
              </div>
            </div>

            {matchedFaultCodes.length === 0 ? (
              <div className="rounded-lg bg-[#07101F] border border-slate-800 p-5 text-center space-y-2">
                <p className="text-xs text-slate-300">
                  No fault codes matched &ldquo;{faultSearch}&rdquo; for this machine.
                </p>
                <button
                  type="button"
                  onClick={() => setFaultSearch('')}
                  className="text-xs font-semibold text-[#C8A661] hover:underline inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset filter</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-[#07101F] overflow-hidden">
                {matchedFaultCodes.map((item) => (
                  <div
                    key={item.slug}
                    className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-900/60 transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                        <span className="font-mono font-extrabold text-[#E5C989]">{item.code}</span>
                        <span className="font-semibold text-white">{item.title}</span>
                      </div>
                      <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{item.manufacturer}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.machineType}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold capitalize ${severityTextTone(item.severity)}`}>
                          {item.severity} severity
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">~{item.estimatedRepairTime} min</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate(`/error-codes/${item.slug}`)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-700 hover:border-[#2BB5B2] bg-[#0A1628] text-xs font-semibold text-slate-100 hover:text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Wrench className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                      <span>Open Fix Guide</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
