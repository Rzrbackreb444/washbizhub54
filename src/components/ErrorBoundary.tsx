import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        readable = `Database ${parsed.operationType ?? 'operation'} failed${
          parsed.path ? ` on ${parsed.path}` : ''
        }: ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: readable };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, errorInfo);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#07101F] text-white flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#0F172A] border border-slate-700 rounded-xl p-6 space-y-4 shadow-2xl">
            <h1 className="text-lg font-bold text-white">Something went wrong loading this view</h1>
            <p className="text-sm text-slate-300 break-words">{this.state.message}</p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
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
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
