import React, { useState } from 'react';
import {
  Accessibility,
  Cloud,
  CloudOff,
  LogOut,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type {
  AddressbookInfo,
  AppSettings,
  DynamicPaletteId,
  FontScaleId,
  SyncQueueItem,
  SyncSummary,
  ThemeMode,
} from '../types/contacts';
import { formatRelativeSync } from '../lib/contactsUtils';
import { normalizeNextcloudBaseUrl } from '../lib/nextcloudUrl';
import { PWAInstallButton } from './PWAInstallButton';
import { M3Select, M3Switch } from './m3';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  isOnline: boolean;
  connectedServer: {
    serverUrl: string;
    username: string;
    addressbooks: AddressbookInfo[];
    activeAddressbookUrl: string;
  } | null;
  lastSyncAt?: string;
  lastSyncSummary?: SyncSummary | null;
  syncQueue: SyncQueueItem[];
  syncing: boolean;
  onConnect: (serverUrl: string, username: string, appPassword: string) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onSelectAddressbook: (url: string) => void;
  onSyncNow: () => Promise<void>;
  onResetDemoData: () => void;
}

const PALETTES: Array<{ id: DynamicPaletteId; label: string; swatch: string }> = [
  { id: 'fjord', label: 'Fjord', swatch: 'bg-[#2e5c8f]' },
  { id: 'sage', label: 'Salbei', swatch: 'bg-[#286652]' },
  { id: 'iris', label: 'Iris', swatch: 'bg-[#4e4b99]' },
  { id: 'berry', label: 'Beere', swatch: 'bg-[#8a3454]' },
];

const FONT_SCALES: Array<{ id: FontScaleId; label: string; sample: string }> = [
  { id: 'sm', label: 'Klein', sample: '14px' },
  { id: 'md', label: 'Normal', sample: '16px' },
  { id: 'lg', label: 'Groß', sample: '18px' },
  { id: 'xl', label: 'Sehr groß', sample: '20px' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  isOnline,
  connectedServer,
  lastSyncAt,
  lastSyncSummary,
  syncQueue,
  syncing,
  onConnect,
  onDisconnect,
  onSelectAddressbook,
  onSyncNow,
  onResetDemoData,
}) => {
  const [serverUrl, setServerUrl] = useState(connectedServer?.serverUrl || '');
  const [username, setUsername] = useState(connectedServer?.username || '');
  const [appPassword, setAppPassword] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const normalizedPreview = serverUrl.trim() ? normalizeNextcloudBaseUrl(serverUrl) : null;

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnectError(null);
    if (!serverUrl.trim() || !username.trim() || !appPassword.trim()) {
      setConnectError('Bitte Nextcloud-Domain, Benutzername und App-Passwort eingeben.');
      return;
    }
    const normalized = normalizeNextcloudBaseUrl(serverUrl);
    if (!normalized.ok) {
      setConnectError(normalized.error);
      return;
    }
    setServerUrl(normalized.normalizedUrl);
    setConnecting(true);
    try {
      await onConnect(normalized.normalizedUrl, username.trim(), appPassword.trim());
      setAppPassword('');
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : 'Verbindung fehlgeschlagen.');
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-5 py-6 md:px-8 md:py-8 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">Einstellungen</h1>
          <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)]">
            Nextcloud CardDAV Synchronisation, Erscheinungsbild und Barrierefreiheit
          </p>
        </div>
        <PWAInstallButton variant="card" />
      </header>

      {/* Nextcloud CardDAV Connection */}
      <section aria-labelledby="nc-heading" className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="nc-heading" className="text-base font-bold flex items-center gap-2">
              {connectedServer ? (
                <Cloud className="h-5 w-5 text-[var(--m3-success)]" />
              ) : (
                <CloudOff className="h-5 w-5 text-[var(--m3-on-surface-variant)]" />
              )}
              Nextcloud CardDAV Verbindung
            </h2>
            <p className="mt-1 text-xs text-[var(--m3-on-surface-variant)]">
              {connectedServer
                ? `Verbunden als ${connectedServer.username} · Letzter Abgleich: ${formatRelativeSync(lastSyncAt)}`
                : 'Derzeit im lokalen Offline-/Demo-Modus aktiv. Verbinde deinen Server für Live-Synchronisation mit dem Handy (z. B. über DAVx5).'}
            </p>
          </div>
          {connectedServer && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={syncing || !isOnline}
                onClick={onSyncNow}
                className="m3-transition inline-flex items-center gap-2 rounded-full bg-[var(--m3-primary)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-primary)] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Jetzt synchronisieren
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-surface-container)] px-4 py-2 text-xs font-semibold text-[var(--m3-error)] hover:bg-[var(--m3-error-container)] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Trennen
              </button>
            </div>
          )}
        </div>

        {connectedServer ? (
          <div className="space-y-3 rounded-2xl bg-[var(--m3-surface-container-lowest)] p-4">
            <div className="text-xs text-[var(--m3-on-surface-variant)]">
              <span className="font-semibold text-[var(--m3-on-surface)]">Server:</span> {connectedServer.serverUrl}
            </div>
            <div>
              <label htmlFor="ab-select" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                Aktives Adressbuch
              </label>
              <M3Select
                id="ab-select"
                ariaLabel="Aktives Adressbuch"
                value={connectedServer.activeAddressbookUrl}
                onChange={onSelectAddressbook}
                options={connectedServer.addressbooks.map((book) => {
                  const tags = [
                    book.readOnly ? 'Schreibgeschützt' : null,
                    book.isSystemBook ? 'System' : null,
                  ].filter(Boolean);
                  return {
                    value: book.url,
                    label: book.displayName,
                    hint: tags.length > 0 ? tags.join(' · ') : undefined,
                  };
                })}
              />
            </div>
            {lastSyncSummary && (
              <p className="text-xs text-[var(--m3-on-surface-variant)] tabular-nums">
                Letzter Abgleich:{' '}
                <span className="font-semibold text-[var(--m3-on-surface)]">
                  {lastSyncSummary.mode === 'ctag-skip'
                    ? 'CTag-Skip (unverändert)'
                    : lastSyncSummary.mode === 'delta'
                      ? 'Delta-Sync'
                      : 'Vollabgleich'}
                </span>{' '}
                · {lastSyncSummary.fetchedCount} geladen · {lastSyncSummary.unchangedCount} unverändert
                {lastSyncSummary.deletedCount > 0 ? ` · ${lastSyncSummary.deletedCount} entfernt` : ''} ·{' '}
                {lastSyncSummary.durationMs} ms
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={handleConnectSubmit} className="space-y-3.5">
            {connectError && (
              <p role="alert" className="rounded-2xl bg-[var(--m3-error-container)] px-4 py-3 text-xs font-semibold text-[var(--m3-on-error-container)]">
                {connectError}
              </p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="md:col-span-2">
                <label htmlFor="nc-url" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                  Nextcloud-Domain oder Server-URL
                </label>
                <input
                  id="nc-url"
                  type="text"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="cloud.deine-domain.de"
                  className="w-full rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-lowest)] px-4 py-2.5 text-sm"
                />
                {normalizedPreview && normalizedPreview.ok ? (
                  <p className="mt-1.5 text-xs text-[var(--m3-on-surface-variant)]">
                    Verbindungsziel:{' '}
                    <span className="font-semibold text-[var(--m3-on-surface)] break-all">
                      {normalizedPreview.normalizedUrl}
                    </span>
                    <span className="mx-1.5">·</span>
                    <span>CardDAV wird automatisch erkannt</span>
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-[var(--m3-on-surface-variant)]">
                    Domain genügt (z. B. <span className="font-medium">cloud.beispiel.de</span> oder <span className="font-medium">beispiel.de/nextcloud</span>) – <span className="font-medium">https://</span> und CardDAV-Pfad werden automatisch ergänzt.
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="nc-user" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                  Benutzername
                </label>
                <input
                  id="nc-user"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="max"
                  className="w-full rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-lowest)] px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="nc-pass" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                  App-Passwort (Sicherheit → Geräte & Sitzungen)
                </label>
                <input
                  id="nc-pass"
                  type="password"
                  autoComplete="current-password"
                  value={appPassword}
                  onChange={(e) => setAppPassword(e.target.value)}
                  placeholder="•••••-•••••-•••••-•••••"
                  className="w-full rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-lowest)] px-4 py-2.5 text-sm"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="inline-flex items-center gap-1.5 text-xs text-[var(--m3-on-surface-variant)]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--m3-success)]" />
                Passwörter werden nur verschlüsselt im Server-Speicher der aktuellen Sitzung gehalten.
              </p>
              <button
                type="submit"
                disabled={connecting}
                className="m3-transition m3-press rounded-full bg-[var(--m3-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {connecting ? 'Prüfe Verbindung...' : 'Mit Nextcloud verbinden'}
              </button>
            </div>
          </form>
        )}

        {/* Sync queue info & Auto sync interval */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--m3-outline-variant)]/50 pt-4">
          <div className="text-xs text-[var(--m3-on-surface-variant)] tabular-nums">
            <span className="font-semibold text-[var(--m3-on-surface)]">Offline-Warteschlange:</span>{' '}
            {syncQueue.length} ausstehende {syncQueue.length === 1 ? 'Änderung' : 'Änderungen'} · Status:{' '}
            {isOnline ? 'Online' : 'Offline'}
          </div>
          <div className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--m3-on-surface-variant)]">
            <span>Auto-Sync:</span>
            <M3Select
              variant="compact"
              align="right"
              ariaLabel="Auto-Sync-Intervall wählen"
              value={String(settings.autoSyncMinutes)}
              onChange={(val) => onUpdateSettings({ autoSyncMinutes: Number(val) })}
              options={[
                { value: '0', label: 'Manuell' },
                { value: '5', label: 'Alle 5 Min.' },
                { value: '15', label: 'Alle 15 Min.' },
                { value: '30', label: 'Alle 30 Min.' },
              ]}
            />
          </div>
        </div>
      </section>

      {/* Theme & Dynamic M3 Colors */}
      <section aria-labelledby="theme-heading" className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 md:p-6 space-y-5">
        <h2 id="theme-heading" className="text-base font-bold flex items-center gap-2">
          <Palette className="h-5 w-5 text-[var(--m3-primary)]" />
          Design & Farben (Material 3 Expressive)
        </h2>

        <div>
          <span className="mb-2 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">Farbmodus</span>
          <div className="grid grid-cols-3 gap-2.5 max-w-md" role="radiogroup" aria-label="Farbmodus wählen">
            {(
              [
                { id: 'light', label: 'Hell', icon: Sun },
                { id: 'dark', label: 'Dunkel', icon: Moon },
                { id: 'system', label: 'System', icon: Monitor },
              ] as Array<{ id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }>
            ).map(({ id, label, icon: Icon }) => {
              const active = settings.theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onUpdateSettings({ theme: id })}
                  className={`m3-transition flex items-center justify-center gap-2 rounded-2xl py-3 px-3 text-sm font-semibold cursor-pointer ${
                    active
                      ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                      : 'bg-[var(--m3-surface-container-lowest)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="mb-2 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">Dynamische Farbpalette</span>
          <div className="flex flex-wrap gap-2.5">
            {PALETTES.map((pal) => {
              const active = settings.palette === pal.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() => onUpdateSettings({ palette: pal.id })}
                  aria-pressed={active}
                  className={`m3-transition inline-flex items-center gap-2.5 rounded-full px-4 py-2 text-sm font-semibold cursor-pointer ${
                    active
                      ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                      : 'bg-[var(--m3-surface-container-lowest)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)]'
                  }`}
                >
                  <span className={`h-4 w-4 rounded-full ${pal.swatch}`} aria-hidden="true" />
                  {pal.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Accessibility */}
      <section aria-labelledby="a11y-heading" className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 md:p-6 space-y-5">
        <h2 id="a11y-heading" className="text-base font-bold flex items-center gap-2">
          <Accessibility className="h-5 w-5 text-[var(--m3-primary)]" />
          Barrierefreiheit
        </h2>

        <div>
          <span className="mb-2 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">Schriftgröße</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {FONT_SCALES.map((scale) => {
              const active = settings.fontScale === scale.id;
              return (
                <button
                  key={scale.id}
                  type="button"
                  onClick={() => onUpdateSettings({ fontScale: scale.id })}
                  aria-pressed={active}
                  className={`m3-transition rounded-2xl py-3 px-4 text-center cursor-pointer ${
                    active
                      ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] font-bold'
                      : 'bg-[var(--m3-surface-container-lowest)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)]'
                  }`}
                >
                  <span className="block text-sm font-semibold">{scale.label}</span>
                  <span className="block text-xs text-[var(--m3-on-surface-variant)] tabular-nums">{scale.sample}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="divide-y divide-[var(--m3-outline-variant)]/40 rounded-2xl bg-[var(--m3-surface-container-lowest)] px-4">
          <M3Switch
            checked={settings.highContrast}
            onChange={(checked) => onUpdateSettings({ highContrast: checked })}
            label="Hoher Kontrast"
            description="Verstärkt Text- und Rahmenkontraste für bessere Lesbarkeit."
          />
          <M3Switch
            checked={settings.reduceMotion}
            onChange={(checked) => onUpdateSettings({ reduceMotion: checked })}
            label="Bewegungen reduzieren"
            description="Minimiert Übergangsanimationen in der gesamten App."
          />
          <M3Switch
            checked={settings.screenReaderHints}
            onChange={(checked) => onUpdateSettings({ screenReaderHints: checked })}
            label="Screenreader-Ansagen"
            description="Liest Filterergebnisse, Synchronisation und Aktionen über ARIA-Live-Bereiche vor."
          />
        </div>
      </section>

      {/* Reset Demo Data */}
      <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold">Lokale Demo-Daten zurücksetzen</h2>
          <p className="text-xs text-[var(--m3-on-surface-variant)]">Setzt Kontakte, Gruppen und Duplikat-Status auf den Ausgangszustand zurück.</p>
        </div>
        {showResetConfirm ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowResetConfirm(false)}
              className="rounded-full px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={() => {
                onResetDemoData();
                setShowResetConfirm(false);
              }}
              className="rounded-full bg-[var(--m3-error)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-error)] cursor-pointer"
            >
              Jetzt zurücksetzen
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowResetConfirm(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-surface-container-lowest)] px-4 py-2 text-xs font-semibold text-[var(--m3-error)] hover:bg-[var(--m3-error-container)] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Zurücksetzen
          </button>
        )}
      </section>
    </div>
  );
};
