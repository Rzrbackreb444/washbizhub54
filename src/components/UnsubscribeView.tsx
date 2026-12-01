import { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, ArrowLeft } from 'lucide-react';
import { LOGO_ASSETS, SUPPORT_EMAIL } from '../config/brand-constants';
import GlobalPublicFooter from './GlobalPublicFooter';

interface UnsubscribeViewProps {
  onNavigate: (path: string) => void;
}

export default function UnsubscribeView({ onNavigate }: UnsubscribeViewProps) {
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Processing your unsubscribe request...');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const email = params.get('email') || '';
    const token = params.get('token') || '';

    if (!token) {
      setStatus('error');
      setMessage(
        `Missing unsubscribe token. Email ${SUPPORT_EMAIL} and we will remove your address immediately.`
      );
      return;
    }

    const endpoint = email
      ? `/api/emails/unsubscribe?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`
      : `/api/emails/unsubscribe?token=${encodeURIComponent(token)}`;

    let cancelled = false;
    void fetch(endpoint, { headers: { Accept: 'application/json' } })
      .then(async (resp) => {
        const data = (await resp.json()) as {
          ok?: boolean;
          email?: string;
          message?: string;
          error?: string;
        };
        if (cancelled) return;
        if (resp.ok && data.ok) {
          setStatus('success');
          setMessage(
            data.message || `${data.email || email || 'Your email'} has been unsubscribed.`
          );
        } else {
          setStatus('error');
          setMessage(data.error || 'Could not verify this unsubscribe link.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus('error');
          setMessage(`Could not reach the unsubscribe server. Email ${SUPPORT_EMAIL} to opt out.`);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0A1628] flex flex-col">
      <header className="bg-white border-b border-slate-200 h-14">
        <div className="max-w-3xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="h-10 w-40 overflow-hidden flex items-center"
            aria-label="WashBizHub Home"
          >
            <img
              src={LOGO_ASSETS.horizontal}
              alt="WashBizHub"
              className="w-full h-full object-contain object-left"
            />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="text-xs font-semibold text-[#1D3461] flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Home</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <section className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-8 text-center space-y-4">
          {status === 'success' ? (
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" aria-hidden="true" />
          ) : status === 'error' ? (
            <AlertTriangle className="w-10 h-10 text-amber-600 mx-auto" aria-hidden="true" />
          ) : null}

          <h1 className="text-xl font-bold text-[#0A1628]">
            {status === 'success'
              ? 'You Are Unsubscribed'
              : status === 'error'
                ? 'Unsubscribe Link Issue'
                : 'Updating Email Preferences'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">{message}</p>

          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="min-h-[40px] px-5 py-2 rounded-md bg-[#0A1628] text-white text-xs font-semibold"
            >
              Return to WashBizHub
            </button>
          </div>
        </section>
      </main>

      <GlobalPublicFooter onNavigate={onNavigate} />
    </div>
  );
}
