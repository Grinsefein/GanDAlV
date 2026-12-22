import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';

interface ReAuthModalProps {
  open: boolean;
  serverUrl: string;
  username: string;
  pendingCount: number;
  onClose: () => void;
  onReAuthenticate: (appPassword: string) => Promise<void>;
}

export const ReAuthModal: React.FC<ReAuthModalProps> = ({
  open,
  serverUrl,
  username,
  pendingCount,
  onClose,
  onReAuthenticate,
}) => {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('Bitte dein Nextcloud-App-Passwort eingeben.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await onReAuthenticate(password.trim());
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4 m3-animate-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reauth-title"
    >
      <form
        onSubmit={handleSubmit}
        className="m3-animate-modal w-full max-w-md rounded-3xl bg-[var(--m3-surface-container-lowest)] p-6 text-[var(--m3-on-surface)] shadow-2xl border border-[var(--m3-outline-variant)] space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">
              <Lock className="h-5 w-5" />
            </span>
            <div>
              <h2 id="reauth-title" className="text-lg font-bold">
                Sitzung abgelaufen
              </h2>
              <p className="mt-0.5 text-xs text-[var(--m3-on-surface-variant)]">
                Deine {pendingCount} gespeicherten Entwürfe bleiben erhalten. Melde dich kurz erneut an, um sie zu synchronisieren.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Später anmelden"
            className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="rounded-2xl bg-[var(--m3-surface-container-low)] px-4 py-3 text-xs space-y-0.5">
          <p className="font-semibold truncate">{serverUrl}</p>
          <p className="text-[var(--m3-on-surface-variant)]">Benutzer: {username}</p>
        </div>

        {error && (
          <p role="alert" className="rounded-2xl bg-[var(--m3-error-container)] px-4 py-2.5 text-xs font-semibold text-[var(--m3-on-error-container)]">
            {error}
          </p>
        )}

        <div>
          <label htmlFor="reauth-pass" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
            Nextcloud-App-Passwort
          </label>
          <input
            id="reauth-pass"
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="•••••-•••••-•••••-•••••"
            className="w-full rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-low)] px-4 py-2.5 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-2.5 text-xs font-semibold text-[var(--m3-on-surface-variant)] cursor-pointer"
          >
            Offline weiterarbeiten
          </button>
          <button
            type="submit"
            disabled={loading}
            className="m3-press rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--m3-on-primary)] disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Verbinde …' : 'Anmelden & senden'}
          </button>
        </div>
      </form>
    </div>
  );
};
