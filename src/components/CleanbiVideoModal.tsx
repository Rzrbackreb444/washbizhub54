import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Loader2, PlayCircle, RefreshCw, X } from 'lucide-react';
import { auth } from '../lib/firebase';

export interface CleanbiVideoModalProps {
  open: boolean;
  onClose: () => void;
}

interface CleanbiVideoStatusPayload {
  ok?: boolean;
  available?: boolean;
  generating?: boolean;
  videoUrl?: string;
  duration?: string;
  error?: string;
}

const DEFAULT_VIDEO_URL = '/assets/video/cleanbi-grading-guide.mp4';

const VIDEO_CHAPTERS = [
  {
    timestamp: '0:00 – 0:05',
    title: 'CLEANBI™ Location Weight',
    weight: '50% · 0–50 pts',
    toneClass: 'text-[#1D8F8C]',
    detail: 'Trade-area demographics, competition radius, site visibility, and fleet readiness.',
  },
  {
    timestamp: '0:05 – 0:10',
    title: 'Monthly Revenue Velocity',
    weight: '35% · 0–35 pts',
    toneClass: 'text-[#9A742B]',
    detail: 'Piecewise commercial benchmark: $15k/mo median earns 22 pts; $30k+/mo earns 35 pts.',
  },
  {
    timestamp: '0:10 – 0:15',
    title: 'Rent-to-Revenue & Tiers',
    weight: '15% · 0–15 pts',
    toneClass: 'text-emerald-700',
    detail: '≤18% rent earns 15 pts; scores map to Top (82+), Strong (68–81), Watch (52–67), At Risk.',
  },
] as const;

export default function CleanbiVideoModal({ open, onClose }: CleanbiVideoModalProps) {
  const [statusLoading, setStatusLoading] = useState(false);
  const [videoAvailable, setVideoAvailable] = useState<boolean | null>(null);
  const [videoUrl, setVideoUrl] = useState(DEFAULT_VIDEO_URL);
  const [cacheBust, setCacheBust] = useState<string>('');
  const [generating, setGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const checkVideoStatus = useCallback(async () => {
    setStatusLoading(true);
    setErrorMessage(null);
    setPlaybackError(null);
    try {
      const resp = await fetch('/api/video/cleanbi-guide/status', {
        headers: { Accept: 'application/json' },
      });
      if (!resp.ok) {
        throw new Error(`Unable to check walkthrough video status (HTTP ${resp.status}).`);
      }
      const data = (await resp.json()) as CleanbiVideoStatusPayload;
      setVideoAvailable(Boolean(data.available));
      if (data.videoUrl) {
        setVideoUrl(data.videoUrl);
      }
      if (data.generating) {
        setGenerating(true);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to check CLEANBI™ video availability.'
      );
      setVideoAvailable(false);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const handleGenerateVideo = useCallback(async () => {
    setGenerating(true);
    setErrorMessage(null);
    setPlaybackError(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (auth.currentUser) {
        const idToken = await auth.currentUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }
      const resp = await fetch('/api/video/cleanbi-guide/generate', {
        method: 'POST',
        headers,
        body: JSON.stringify({ forceRegenerate: false }),
      });
      const data = (await resp.json().catch(() => ({}))) as CleanbiVideoStatusPayload;
      if (!resp.ok || !data.ok) {
        throw new Error(
          data.error || `Video generation failed (HTTP ${resp.status}). Please retry.`
        );
      }
      setVideoUrl(data.videoUrl || DEFAULT_VIDEO_URL);
      setCacheBust(`?v=${Date.now()}`);
      setVideoAvailable(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to generate CLEANBI™ walkthrough video.'
      );
    } finally {
      setGenerating(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void checkVideoStatus();
    const rafId = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, checkVideoStatus, onClose]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const effectiveVideoSrc = `${videoUrl}${cacheBust}`;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cleanbi-video-modal-title"
      data-testid="cleanbi-video-modal"
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 sm:p-6 bg-[#0A1628]/70 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl text-left">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0A1628] text-[#C8A661] flex items-center justify-center shrink-0 mt-0.5">
              <PlayCircle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="cleanbi-video-modal-title"
                className="text-base font-bold tracking-tight text-[#0A1628]"
              >
                CLEANBI™ Grading &amp; Performance Score Walkthrough
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                15-second overview of how CLEANBI™ site quality, revenue velocity, and rent health
                combine into a 0–100 score.
              </p>
            </div>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            data-testid="cleanbi-video-close-x"
            onClick={onClose}
            aria-label="Close CLEANBI video walkthrough"
            className="p-1.5 rounded-md text-slate-400 hover:text-[#0A1628] hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* 16:9 Video Stage */}
        <div className="p-5 space-y-4">
          <div className="relative aspect-video w-full rounded-lg overflow-hidden bg-[#0A1628] border border-slate-200">
            {statusLoading && videoAvailable === null ? (
              <div className="absolute inset-0 flex flex-col justify-between p-6 text-left">
                <div className="space-y-2">
                  <div className="h-3 w-36 rounded wbh-skeleton-dark" />
                  <div className="h-5 w-full max-w-[16rem] rounded wbh-skeleton-dark" />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {['50% Location', '35% Revenue', '15% Rent Health'].map((ch) => (
                    <div
                      key={ch}
                      className="rounded border border-slate-800 bg-slate-900/60 p-3 space-y-2"
                    >
                      <div className="text-[11px] font-mono text-slate-400">{ch}</div>
                      <div className="h-2.5 w-full rounded wbh-skeleton-dark" />
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C8A661]" aria-hidden="true" />
                  <span>Checking cached CLEANBI™ walkthrough video...</span>
                </div>
              </div>
            ) : videoAvailable ? (
              <video
                key={effectiveVideoSrc}
                data-testid="cleanbi-guide-video"
                src={effectiveVideoSrc}
                controls
                playsInline
                preload="metadata"
                onError={() =>
                  setPlaybackError(
                    'The walkthrough video could not be decoded in this browser. Try regenerating or refreshing.'
                  )
                }
                className="w-full h-full object-contain bg-[#0A1628]"
              >
                Your browser does not support embedded MP4 playback.
              </video>
            ) : (
              <div className="absolute inset-0 flex flex-col justify-between p-5 sm:p-6">
                {generating && (
                  <div className="absolute top-0 inset-x-0 h-1 bg-slate-800 overflow-hidden" aria-hidden="true">
                    <div className="h-full w-1/2 bg-[#C8A661] animate-[wbh-shimmer-slide_1.5s_ease-in-out_infinite]" />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2.5 text-left">
                  {[
                    { idx: '01', label: 'Location Weight', weight: '50 pts', window: '0–5s' },
                    { idx: '02', label: 'Revenue Velocity', weight: '35 pts', window: '5–10s' },
                    { idx: '03', label: 'Rent-to-Rev Health', weight: '15 pts', window: '10–15s' },
                  ].map((chapter) => (
                    <div
                      key={chapter.idx}
                      className="rounded border border-slate-800 bg-slate-900/70 px-3 py-2 space-y-0.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                        <span>{chapter.idx}.</span>
                        <span className="text-[#C8A661]">{chapter.window}</span>
                      </div>
                      <div className="text-xs font-semibold text-white truncate">
                        {chapter.label}
                      </div>
                      <div className="text-[11px] font-mono text-[#2BB5B2] tabular-nums">
                        {chapter.weight}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col items-center justify-center gap-3 text-center my-auto py-3">
                  <div className="max-w-md space-y-1">
                    <p className="text-sm font-semibold text-white">
                      {generating
                        ? 'Rendering 15-Second CLEANBI™ Walkthrough Video...'
                        : 'CLEANBI™ Video Walkthrough Ready to Generate'}
                    </p>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {generating
                        ? 'Rendering the 16:9 720p instructional walkthrough via Gemini Omni Flash. Cached automatically for instant repeat playback.'
                        : 'Generate the 15-second executive walkthrough covering location quality, revenue velocity, and rent-to-revenue health.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="cleanbi-video-generate-btn"
                    disabled={generating}
                    onClick={() => void handleGenerateVideo()}
                    className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#C8A661] hover:bg-[#b8954f] disabled:opacity-60 text-[#0A1628] text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    {generating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Rendering Walkthrough...</span>
                      </>
                    ) : (
                      <>
                        <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Generate Walkthrough Video</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {(errorMessage || playbackError) && (
            <div
              role="alert"
              data-testid="cleanbi-video-error"
              className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                <span>{errorMessage || playbackError}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleGenerateVideo()}
                disabled={generating}
                className="inline-flex items-center gap-1 font-semibold text-red-900 hover:underline whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* 3-Pillar Chapter Reference */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            {VIDEO_CHAPTERS.map((chapter) => (
              <div
                key={chapter.title}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                  <span className="text-slate-500">{chapter.timestamp}</span>
                  <span className={`font-semibold ${chapter.toneClass}`}>{chapter.weight}</span>
                </div>
                <div className="text-xs font-semibold text-[#0A1628]">{chapter.title}</div>
                <p className="text-[11px] text-slate-600 leading-relaxed">{chapter.detail}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-200 bg-slate-50/60">
          <span className="text-[11px] text-slate-500">
            WashBizHub Institutional Underwriting Guide · 0–100 Composite Scale
          </span>
          <button
            type="button"
            data-testid="cleanbi-video-close-btn"
            onClick={onClose}
            className="min-h-[36px] px-4 py-1.5 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661]"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
