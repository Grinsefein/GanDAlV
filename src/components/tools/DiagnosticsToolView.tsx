import React, { useMemo, useState } from 'react';
import { Ghost, Inbox, ShieldAlert, Trash2 } from 'lucide-react';
import type { AddressbookInfo, Contact, ToolChangePreview } from '../../types/contacts';
import { analyzeClientCompatibility, findZombieContacts } from '../../lib/toolsEngine';
import { M3Select } from '../m3';
import { DryRunDiffPanel } from './DryRunDiffPanel';

interface DiagnosticsToolViewProps {
  toolId: 'client-compat' | 'zombies' | 'recently-contacted';
  contacts: Contact[];
  addressbooks: AddressbookInfo[];
  connected: boolean;
  dryRunEnabled: boolean;
  onApplyChanges: (label: string, previews: ToolChangePreview[]) => void;
  onOpenContact: (uid: string) => void;
  onImportFromReadOnlyBook?: (sourceBookUrl: string, targetBookUrl: string) => Promise<void>;
}

export const DiagnosticsToolView: React.FC<DiagnosticsToolViewProps> = ({
  toolId,
  contacts,
  addressbooks,
  connected,
  dryRunEnabled,
  onApplyChanges,
  onOpenContact,
  onImportFromReadOnlyBook,
}) => {
  const compatFindings = useMemo(
    () => (toolId === 'client-compat' ? analyzeClientCompatibility(contacts) : []),
    [toolId, contacts]
  );

  const zombies = useMemo(
    () => (toolId === 'zombies' ? findZombieContacts(contacts) : []),
    [toolId, contacts]
  );

  const zombiePreviews: ToolChangePreview[] = useMemo(
    () =>
      zombies.map((z) => ({
        uid: z.uid,
        fullName: z.fullName || 'Leerer Kontakt',
        action: 'delete',
        fieldDiffs: [
          {
            field: 'Eintrag',
            before: z.organization || z.notes?.slice(0, 40) || 'Ohne Name/Telefon/E-Mail',
            after: '(löschen)',
          },
        ],
        reason: 'Zombie-Kontakt',
      })),
    [zombies]
  );

  const readOnlyBooks = useMemo(() => addressbooks.filter((b) => b.readOnly || b.isSystemBook), [addressbooks]);
  const writableBooks = useMemo(() => addressbooks.filter((b) => !b.readOnly), [addressbooks]);
  const [sourceUrl, setSourceUrl] = useState(readOnlyBooks[0]?.url || '');
  const [targetUrl, setTargetUrl] = useState(writableBooks[0]?.url || '');
  const [scanning, setScanning] = useState(false);

  if (toolId === 'client-compat') {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
          <div>
            <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Client-Kompatibilitäts-Prüfung</h2>
            <p className="text-sm text-[var(--m3-on-surface-variant)] tabular-nums">
              {compatFindings.length} Hinweise für Thunderbird, Android / DAVx⁵ und Apple iOS erkannt.
            </p>
          </div>
        </div>

        {compatFindings.length === 0 ? (
          <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-10 text-center text-sm text-[var(--m3-on-surface-variant)]">
            Alle Kontakte sind gut kompatibel mit Thunderbird, DAVx⁵ und iOS.
          </div>
        ) : (
          <div className="space-y-2 max-h-[58vh] overflow-y-auto max-lg:no-scrollbar">
            {compatFindings.map((f, idx) => (
              <div
                key={`${f.uid}-${f.client}-${idx}`}
                className="rounded-2xl bg-[var(--m3-surface-container-low)] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-sm font-semibold text-[var(--m3-on-surface)]">{f.fullName}</span>
                    <span
                      className={`text-xs font-semibold ${
                        f.severity === 'warn' ? 'text-[var(--m3-warning)]' : 'text-[var(--m3-on-surface-variant)]'
                      }`}
                    >
                      {f.client}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--m3-on-surface-variant)] mt-0.5">{f.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenContact(f.uid)}
                  className="text-xs font-semibold text-[var(--m3-primary)] hover:underline cursor-pointer"
                >
                  Öffnen
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (toolId === 'zombies') {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 flex items-start gap-3">
          <Ghost className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
          <div>
            <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Zombie- & Leerkontakte</h2>
            <p className="text-sm text-[var(--m3-on-surface-variant)]">
              Findet verwaiste Einträge ohne E-Mail-Adresse, ohne Telefonnummer und ohne vollständigen Namen.
            </p>
          </div>
        </div>

        <DryRunDiffPanel
          previews={zombiePreviews}
          dryRunEnabled={dryRunEnabled}
          actionLabel={`Backup & ${zombiePreviews.length} entfernen`}
          onApply={(sel) => onApplyChanges('Zombie-Kontakte entfernen', sel)}
          emptyDescription="Keine leeren oder verwaisten Kontakte gefunden."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-4">
        <div className="flex items-start gap-3">
          <Inbox className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
          <div>
            <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">System- & „Zuletzt kontaktiert“-Abgleich</h2>
            <p className="text-sm text-[var(--m3-on-surface-variant)]">
              Liest schreibgeschützte Nextcloud-Adressbücher (z. B. System-Adressbuch oder „Kürzlich kontaktiert“) aus und übernimmt fehlende Kontakte in dein Hauptadressbuch.
            </p>
          </div>
        </div>

        {!connected || readOnlyBooks.length === 0 ? (
          <div className="rounded-2xl bg-[var(--m3-surface-container-lowest)] p-4 text-sm text-[var(--m3-on-surface-variant)]">
            {connected
              ? 'Aktuell wurden keine schreibgeschützten System- oder „Zuletzt kontaktiert“-Adressbücher gemeldet.'
              : 'Im Demo-/Offline-Modus sind keine Nextcloud-Systemadressbücher verbunden. Verbinde dich unter „Einstellungen“, um Kontakte gezielt zu übernehmen.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-[var(--m3-on-surface-variant)] mb-1.5">Quell-Adressbuch</label>
              <M3Select
                ariaLabel="Quell-Adressbuch"
                value={sourceUrl}
                onChange={setSourceUrl}
                options={readOnlyBooks.map((b) => ({ value: b.url, label: b.displayName }))}
                variant="filled"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--m3-on-surface-variant)] mb-1.5">Ziel-Adressbuch</label>
              <M3Select
                ariaLabel="Ziel-Adressbuch"
                value={targetUrl}
                onChange={setTargetUrl}
                options={writableBooks.map((b) => ({ value: b.url, label: b.displayName }))}
                variant="filled"
              />
            </div>
            <button
              type="button"
              disabled={scanning || !sourceUrl || !targetUrl || !onImportFromReadOnlyBook}
              onClick={async () => {
                if (!onImportFromReadOnlyBook) return;
                setScanning(true);
                try {
                  await onImportFromReadOnlyBook(sourceUrl, targetUrl);
                } finally {
                  setScanning(false);
                }
              }}
              className="rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] hover:opacity-92 disabled:opacity-50 cursor-pointer"
            >
              {scanning ? 'Scanne…' : 'Fehlende Kontakte übernehmen'}
            </button>
          </div>
        )}
      </div>

      {zombies.length > 0 && toolId === 'recently-contacted' && (
        <div className="text-xs text-[var(--m3-on-surface-variant)] flex items-center gap-1.5">
          <Trash2 className="h-3.5 w-3.5" />
          Tipp: Leere Einträge kannst du im Tool „Zombie-Kontakte“ bereinigen.
        </div>
      )}
    </div>
  );
};
