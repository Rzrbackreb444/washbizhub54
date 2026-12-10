import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export default function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-sm z-50 rounded-md border border-[#C8A661] bg-[#0A1628] text-white px-3.5 py-2.5 shadow-lg flex items-center gap-2.5 text-xs"
    >
      <WifiOff className="w-4 h-4 text-[#C8A661] shrink-0" aria-hidden="true" />
      <p className="leading-snug text-slate-100">
        <span className="font-semibold text-white">Offline field mode:</span> Cached calculators,
        error codes, and machine scanner remain available. Live sync resumes when reconnected.
      </p>
    </div>
  );
}
