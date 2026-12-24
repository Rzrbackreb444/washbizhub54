import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { BillingStatusNotice } from '../hooks/useJourneyEntitlements';

/**
 * Renders the billing notice produced by useJourneyEntitlements —
 * checkout-return confirmation / cancellation, and the past-due,
 * refunded or canceled states found by the entitlement re-verification.
 *
 * Before this banner existed the hook computed the notice on every
 * gated tool surface but nothing ever rendered it, so a user whose
 * subscription went past due (or whose order was refunded) just saw
 * locked features with no explanation. Styled to match the credit-pack
 * sync banner on /pricing; dismiss is local to the notice text, so a
 * new notice always shows.
 */
export default function BillingNoticeBanner({
  notice,
}: {
  notice: BillingStatusNotice | null;
}) {
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  if (!notice) return null;
  const key = `${notice.kind}:${notice.message}`;
  if (dismissedKey === key) return null;

  const isSuccess = notice.kind === 'purchased';
  const isUrgent = notice.kind === 'past_due' || notice.kind === 'refunded';
  const Icon = isSuccess ? CheckCircle2 : isUrgent ? AlertTriangle : Info;

  return (
    <div
      role={isUrgent ? 'alert' : 'status'}
      data-testid="billing-notice-banner"
      className={`border-b text-white ${
        isUrgent
          ? 'bg-[#2A0F14] border-red-400/50'
          : 'bg-[#0A1628] border-[#C8A661]/45'
      }`}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm">
        <div className="flex items-center gap-2">
          <Icon
            className={`w-4 h-4 shrink-0 ${isUrgent ? 'text-red-300' : 'text-[#C8A661]'}`}
            aria-hidden="true"
          />
          <span>{notice.message}</span>
        </div>
        <button
          type="button"
          onClick={() => setDismissedKey(key)}
          aria-label="Dismiss billing notification"
          className="p-1 text-slate-300 hover:text-white"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
