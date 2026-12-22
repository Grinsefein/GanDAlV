import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' }> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`m3-transition m3-press inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold cursor-pointer ${
          variant === 'card'
            ? 'rounded-2xl bg-[var(--m3-primary)] px-5 py-2.5 text-sm text-[var(--m3-on-primary)] hover:opacity-92'
            : 'rounded-full bg-[var(--m3-secondary-container)] px-4 py-2 text-xs text-[var(--m3-on-secondary-container)] hover:bg-[var(--m3-primary-container)]'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" />
        App installieren
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="m3-transition inline-flex items-center justify-center gap-2 rounded-full bg-[var(--m3-secondary-container)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-secondary-container)] whitespace-nowrap cursor-pointer"
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          Zum Home-Bildschirm
        </button>
        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-3xl bg-[var(--m3-surface-container-lowest)] p-6 text-[var(--m3-on-surface)] shadow-xl border border-[var(--m3-outline-variant)]">
              <div className="flex items-start justify-between gap-4">
                <h3 id="ios-install-title" className="text-lg font-bold">
                  Auf iPhone / iPad installieren
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Anleitung schließen"
                  className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-sm text-[var(--m3-on-surface-variant)] leading-relaxed list-decimal list-inside">
                <li>Tippe in Safari unten auf das <strong>Teilen</strong>-Symbol.</li>
                <li>Scrolle nach unten und wähle <strong>Zum Home-Bildschirm</strong>.</li>
                <li>Bestätige oben rechts mit <strong>Hinzufügen</strong>.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full rounded-full bg-[var(--m3-primary)] py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] cursor-pointer"
              >
                Verstanden
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
