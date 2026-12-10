import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'footer' | 'sidebar';
  className?: string;
}

export default function PWAInstallButton({
  variant = 'footer',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Never display once running as an installed standalone app
  if (isInstalled) return null;

  // Render on Chromium (beforeinstallprompt ready) or iOS Safari
  const canShow = isInstallable || isIOS;
  if (!canShow) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await promptInstall();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonClasses =
    variant === 'sidebar'
      ? `w-full min-h-[34px] px-2.5 py-1.5 rounded-md border border-[#C8A661]/50 bg-[#0A1628] text-[#C8A661] hover:bg-[#132542] text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${className}`
      : `inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-md border border-[#C8A661]/45 bg-[#10213A] hover:bg-[#183052] text-[#C8A661] text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A661] ${className}`;

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={buttonClasses}
        aria-label="Install WashBizHub field app"
      >
        {isIOS ? (
          <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>Install Field App</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 bg-[#0A1628]/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-guide-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-sm w-full p-5 space-y-4 text-slate-900 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="ios-install-guide-title" className="text-base font-bold text-[#0A1628]">
                  Install WashBizHub on iOS
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Use Machine Scanner, Error Codes, and Valuation Calculators offline during store walkthroughs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="space-y-2.5 text-xs text-slate-700 list-decimal list-inside">
              <li>
                Tap the{' '}
                <span className="inline-flex items-center gap-1 font-semibold text-[#0A1628]">
                  <Share className="w-3.5 h-3.5 inline" aria-hidden="true" />
                  Share
                </span>{' '}
                button in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and select{' '}
                <span className="font-semibold text-[#0A1628]">Add to Home Screen</span>.
              </li>
              <li>
                Tap <span className="font-semibold text-[#0A1628]">Add</span> to launch WashBizHub full-screen.
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[38px] px-4 py-2 rounded-md bg-[#0A1628] text-white text-xs font-semibold hover:bg-[#132542]"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
