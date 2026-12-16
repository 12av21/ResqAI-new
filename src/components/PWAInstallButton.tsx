import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'light' | 'dark' }> = ({
  variant = 'light',
}) => {
  const { canInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosHelp, setShowIosHelp] = useState(false);

  if (isInstalled) return null;
  if (!canInstall && !isIOS) return null;

  const baseClass =
    variant === 'dark'
      ? 'border border-white/25 text-white hover:bg-white/10'
      : 'border border-slate-300 text-[#0A223C] bg-white hover:bg-slate-50';

  if (canInstall) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${baseClass}`}
      >
        <Download className="w-3.5 h-3.5" />
        Install App
      </button>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setShowIosHelp((prev) => !prev)}
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${baseClass}`}
      >
        <Share className="w-3.5 h-3.5" />
        Install iOS App
      </button>
      {showIosHelp && (
        <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-xl p-4 shadow-lg z-50 text-left">
          <div className="flex items-start justify-between gap-2 mb-1.5">
            <p className="text-xs font-bold text-[#0A223C]">Install ResQAI on iOS</p>
            <button
              type="button"
              onClick={() => setShowIosHelp(false)}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="Close instructions"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Tap the Safari <strong>Share</strong> button and choose{' '}
            <strong>Add to Home Screen</strong> for offline SOS queue support.
          </p>
        </div>
      )}
    </div>
  );
};
