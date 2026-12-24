import { Component, type ErrorInfo, type ReactNode } from 'react';
import WasherLoader from './WasherLoader';
import { resolveErrorDisplay } from '../lib/errorDisplay';

const RELOAD_STORAGE_KEY = 'wbh_chunk_reload_ts';
const RELOAD_COOLDOWN_MS = 15_000;

function isStaleChunkOrReactMismatchError(error: Error): boolean {
  const msg = error?.message || '';
  return (
    /Cannot read properties of null \(reading ['"]?(?:useState|useEffect|useContext|useMemo|useRef|useCallback|useReducer|useLayoutEffect)['"]?\)/i.test(
      msg
    ) ||
    /Invalid hook call/i.test(msg) ||
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /Loading chunk [\d\w-]+ failed/i.test(msg)
  );
}

function canAttemptGuardedReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const now = Date.now();
    const lastTs = Number(window.sessionStorage.getItem(RELOAD_STORAGE_KEY) || '0');
    return !(Number.isFinite(lastTs) && now - lastTs < RELOAD_COOLDOWN_MS);
  } catch {
    return false;
  }
}

function triggerGuardedReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const now = Date.now();
    const lastTs = Number(window.sessionStorage.getItem(RELOAD_STORAGE_KEY) || '0');
    if (Number.isFinite(lastTs) && now - lastTs < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_STORAGE_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  errorReference: string | null;
  recovering: boolean;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '', errorReference: null, recovering: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    // Production renders only a generic, customer-safe message plus a
    // short reference code; the raw error (including any Firestore
    // operation/path details) goes to the console in componentDidCatch.
    const display = resolveErrorDisplay(error);
    if (display.reference) {
      console.error(`Application error (ref ${display.reference}):`, error);
    }
    const recovering = isStaleChunkOrReactMismatchError(error) && canAttemptGuardedReload();
    return { hasError: true, message: display.message, errorReference: display.reference, recovering };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '', errorReference: null, recovering: false });
    }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    if (isStaleChunkOrReactMismatchError(error) && triggerGuardedReload()) {
      console.warn('Recovering from stale module bundle with automatic reload:', error.message);
      return;
    }
    console.error('Application ErrorBoundary caught:', error, errorInfo);
  }

  render(): ReactNode {
    if (this.state.hasError && this.state.recovering) {
      return (
        <div className="min-h-screen bg-[#07101F] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#0F172A] border border-slate-700 rounded-xl p-6 text-center space-y-3 shadow-2xl">
            <WasherLoader size="medium" announce={false} className="wbh2-on-dark" />
            <h1 className="text-base font-bold text-white">Refreshing updated workspace…</h1>
            <p className="text-xs text-slate-400">
              Syncing the latest application modules automatically.
            </p>
          </div>
        </div>
      );
    }

    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#07101F] text-white flex items-center justify-center p-6">
          <div
            role="alert"
            className="max-w-lg w-full bg-[#0F172A] border border-slate-700 rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <h1 className="text-lg font-bold text-white">Something went wrong loading this view</h1>
            <p className="text-sm text-slate-300">
              The page hit an unexpected error. Reloading usually fixes it — if it keeps
              happening, jump straight to one of the tools below or call (833) 473-9487
              ext. 1008.
            </p>
            <p className="text-sm text-slate-300 break-words">{this.state.message}</p>
            {this.state.errorReference && (
              <p className="text-xs text-slate-400">
                Reference: <span className="font-mono font-semibold text-slate-200">{this.state.errorReference}</span>
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '', errorReference: null, recovering: false });
                  window.location.reload();
                }}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#C8A661] text-[#0A1628] text-sm font-extrabold hover:bg-[#d8b873]"
              >
                Reload Page
              </button>
              <a
                href="/"
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-700 text-slate-200 text-sm font-semibold hover:text-white inline-flex items-center"
              >
                Return Home
              </a>
            </div>
            <nav aria-label="Popular tools" className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              <a href="/laundromat-valuation-calculator" className="text-[#C8A661] font-semibold hover:underline">
                Valuation Calculator
              </a>
              <a href="/sell-your-laundromat" className="text-[#C8A661] font-semibold hover:underline">
                Sell Your Laundromat
              </a>
              <a href="/buy" className="text-[#C8A661] font-semibold hover:underline">
                Buyer Intake
              </a>
              <a href="/funding" className="text-[#C8A661] font-semibold hover:underline">
                Funding
              </a>
              <a href="/templates" className="text-[#C8A661] font-semibold hover:underline">
                Templates
              </a>
            </nav>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
