import { ArrowLeft, Calculator, Compass, DollarSign, SearchX, Store } from 'lucide-react';
import Header from './Header';
import GlobalPublicFooter from './GlobalPublicFooter';

interface NotFoundViewProps {
  pathname: string;
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  userEmail?: string | null;
}

export default function NotFoundView({
  pathname,
  onNavigate,
  isAdmin = false,
  userEmail = null,
}: NotFoundViewProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7FA] text-slate-900">
      <Header
        activePath={pathname}
        onNavigate={onNavigate}
        isAdmin={isAdmin}
        userEmail={userEmail}
      />

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-14">
        <section
          aria-labelledby="wbh-404-heading"
          data-testid="not-found-page"
          className="max-w-xl w-full rounded-xl bg-white border border-slate-200 shadow-sm overflow-hidden"
        >
          <div className="bg-[#0A1628] text-white px-6 py-6 border-b border-[#C8A661]/35 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-[#C8A661]">
                <SearchX className="w-4 h-4" aria-hidden="true" />
                <span>HTTP 404 · Page Not Found</span>
              </div>
              <h1 id="wbh-404-heading" className="text-xl sm:text-2xl font-extrabold tracking-tight">
                This laundromat route doesn&apos;t exist
              </h1>
            </div>
            <div className="font-mono text-3xl font-extrabold text-[#C8A661]/90 tabular-nums shrink-0">
              404
            </div>
          </div>

          <div className="p-6 space-y-5">
            <p className="text-sm text-slate-600 leading-relaxed">
              We couldn&apos;t find a live WashBizHub page at{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-xs text-[#0A1628]">
                {pathname}
              </code>
              . Jump straight back into our live CLEANBI™ grading and SBA 7(a) valuation tools below.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="min-h-[44px] px-4 py-2.5 rounded-md bg-[#0A1628] hover:bg-[#132542] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Compass className="w-4 h-4 text-[#C8A661]" aria-hidden="true" />
                <span>CLEANBI™ Address Grader</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/laundromat-valuation-calculator')}
                className="min-h-[44px] px-4 py-2.5 rounded-md bg-[#C8A661] hover:bg-[#b8954d] text-[#0A1628] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Calculator className="w-4 h-4" aria-hidden="true" />
                <span>Valuation Calculator</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/buy-a-laundromat')}
                className="min-h-[42px] px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Store className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                <span>Buy a Laundromat</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/funding')}
                className="min-h-[42px] px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[#0A1628] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <DollarSign className="w-3.5 h-3.5 text-[#2BB5B2]" aria-hidden="true" />
                <span>Funding &amp; SBA Hub</span>
              </button>
            </div>

            <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="inline-flex items-center gap-1.5 font-semibold text-[#0A1628] hover:text-[#C8A661]"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to WashBizHub Home</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/pricing')}
                className="font-semibold text-[#0A1628] hover:text-[#C8A661]"
              >
                Plans &amp; Credit Packs
              </button>
            </div>
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
