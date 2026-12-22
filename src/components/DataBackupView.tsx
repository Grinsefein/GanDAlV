import React, { useRef, useState } from 'react';
import {
  Archive,
  Check,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BackupSnapshot, Contact, ContactGroup } from '../types/contacts';
import { downloadTextFile, formatGermanDate } from '../lib/contactsUtils';
import {
  exportContactsToCsv,
  exportContactsToVCard,
  parseCsvContacts,
  parseJsonBackup,
  parseVCards,
} from '../lib/vcard';

interface DataBackupViewProps {
  contacts: Contact[];
  groups: ContactGroup[];
  backups: BackupSnapshot[];
  onImportContacts: (incoming: Contact[], newGroups?: ContactGroup[]) => void;
  onCreateBackup: (label: string) => void;
  onRestoreBackup: (snapshot: BackupSnapshot) => void;
  onDeleteBackup: (id: string) => void;
  onNotify: (msg: string) => void;
}

export const DataBackupView: React.FC<DataBackupViewProps> = ({
  contacts,
  groups,
  backups,
  onImportContacts,
  onCreateBackup,
  onRestoreBackup,
  onDeleteBackup,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pasteText, setPasteText] = useState('');
  const [previewContacts, setPreviewContacts] = useState<Contact[] | null>(null);
  const [previewGroups, setPreviewGroups] = useState<ContactGroup[] | undefined>(undefined);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSource, setImportSource] = useState('');
  const [backupLabel, setBackupLabel] = useState('');
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);

  const dateStamp = new Date().toISOString().slice(0, 10);

  const handleExportVCard = () => {
    downloadTextFile(`nextcloud-kontakte-${dateStamp}.vcf`, exportContactsToVCard(contacts), 'text/vcard;charset=utf-8');
    onNotify(`${contacts.length} Kontakte als vCard (.vcf) exportiert`);
  };

  const handleExportCsv = () => {
    downloadTextFile(`nextcloud-kontakte-${dateStamp}.csv`, exportContactsToCsv(contacts), 'text/csv;charset=utf-8');
    onNotify(`${contacts.length} Kontakte als CSV exportiert`);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        format: 'kontakte-dav-backup-v1',
        contacts,
        groups,
      },
      null,
      2
    );
    downloadTextFile(`nextcloud-backup-${dateStamp}.json`, payload, 'application/json;charset=utf-8');
    onNotify(`Vollständiges JSON-Backup heruntergeladen`);
  };

  const parseRawInput = (content: string, sourceName: string) => {
    setImportError(null);
    const trimmed = content.trim();
    if (!trimmed) {
      setImportError('Die Datei oder Eingabe enthält keine Daten.');
      return;
    }

    if (trimmed.includes('BEGIN:VCARD')) {
      const parsed = parseVCards(trimmed);
      if (parsed.length === 0) {
        setImportError('Es konnten keine gültigen vCard-Einträge erkannt werden.');
        return;
      }
      setPreviewContacts(parsed.map((c) => ({ ...c, dirty: true })));
      setPreviewGroups(undefined);
      setImportSource(`${sourceName} (vCard)`);
      return;
    }

    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      const parsed = parseJsonBackup(trimmed);
      if (!parsed || parsed.contacts.length === 0) {
        setImportError('Die JSON-Datei enthält kein gültiges Kontakt-Format.');
        return;
      }
      setPreviewContacts(parsed.contacts.map((c) => ({ ...c, dirty: true })));
      setPreviewGroups(parsed.groups.length > 0 ? parsed.groups : undefined);
      setImportSource(`${sourceName} (JSON)`);
      return;
    }

    const csvParsed = parseCsvContacts(trimmed);
    if (csvParsed.length > 0) {
      setPreviewContacts(csvParsed);
      setPreviewGroups(undefined);
      setImportSource(`${sourceName} (CSV)`);
      return;
    }

    setImportError('Format nicht erkannt. Unterstützt werden vCard (.vcf), CSV (.csv) und JSON-Backups (.json).');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setImportError('Die Datei ist größer als 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        parseRawInput(reader.result, file.name);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const confirmImport = () => {
    if (!previewContacts) return;
    onImportContacts(previewContacts, previewGroups);
    setPreviewContacts(null);
    setPreviewGroups(undefined);
    setPasteText('');
    setImportSource('');
  };

  const handleCreateSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    const label = backupLabel.trim() || `Manuelle Sicherung (${formatGermanDate(new Date().toISOString())})`;
    onCreateBackup(label);
    setBackupLabel('');
  };

  return (
    <div className="mx-auto max-w-5xl px-5 py-6 md:px-8 md:py-8 space-y-6">
      <header>
        <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">Import, Export & Backup</h1>
        <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)] tabular-nums">
          Aktuell {contacts.length} Kontakte und {groups.length} Gruppen lokal verfügbar
        </p>
      </header>

      {/* Export Section */}
      <section aria-labelledby="exp-heading" className="space-y-3">
        <h2 id="exp-heading" className="text-base font-bold">Kontakte exportieren</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {[
            {
              title: 'vCard (.vcf)',
              desc: 'Ideal für Nextcloud, Android, iOS und Thunderbird.',
              icon: FileText,
              action: handleExportVCard,
              btn: 'vCard laden',
            },
            {
              title: 'CSV-Tabelle (.csv)',
              desc: 'Excel- und LibreOffice-kompatibel mit Formelschutz.',
              icon: FileSpreadsheet,
              action: handleExportCsv,
              btn: 'CSV laden',
            },
            {
              title: 'Voll-Backup (.json)',
              desc: 'Enthält alle Kontakte, Gruppen und Metadaten.',
              icon: FileJson,
              action: handleExportJson,
              btn: 'JSON laden',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex flex-col justify-between rounded-3xl bg-[var(--m3-surface-container-low)] p-5 gap-4"
              >
                <div>
                  <Icon className="h-6 w-6 text-[var(--m3-primary)]" aria-hidden="true" />
                  <h3 className="mt-3 font-display text-base font-bold">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--m3-on-surface-variant)]">{item.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={item.action}
                  className="m3-transition m3-press inline-flex items-center justify-center gap-2 rounded-full bg-[var(--m3-secondary-container)] px-4 py-2.5 text-xs font-semibold text-[var(--m3-on-secondary-container)] hover:bg-[var(--m3-primary-container)] cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  {item.btn}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Import Section */}
      <section aria-labelledby="imp-heading" className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="imp-heading" className="text-base font-bold">Kontakte importieren</h2>
            <p className="text-xs text-[var(--m3-on-surface-variant)] mt-0.5">
              Unterstützt vCard (.vcf), CSV (.csv) und JSON-Backups. Vor jedem Import wird automatisch ein lokales Backup erstellt.
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".vcf,.vcard,.csv,.json,text/vcard,text/csv,application/json"
            className="hidden"
            onChange={handleFileChange}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="m3-transition m3-press inline-flex items-center gap-2 rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] hover:opacity-92 cursor-pointer whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Datei wählen
          </button>
        </div>

        <div>
          <label htmlFor="imp-paste" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
            Oder vCard / CSV / JSON direkt einfügen
          </label>
          <textarea
            id="imp-paste"
            rows={4}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="BEGIN:VCARD&#10;VERSION:3.0&#10;FN:Clara Muster&#10;TEL:+49 170 5550100&#10;END:VCARD"
            className="w-full rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-lowest)] px-4 py-3 font-mono-tabular text-xs"
          />
          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              disabled={!pasteText.trim()}
              onClick={() => parseRawInput(pasteText, 'Zwischenablage')}
              className="rounded-full bg-[var(--m3-secondary-container)] px-5 py-2 text-xs font-semibold text-[var(--m3-on-secondary-container)] disabled:opacity-40 cursor-pointer"
            >
              Vorschau prüfen
            </button>
          </div>
        </div>

        {importError && (
          <p role="alert" className="rounded-2xl bg-[var(--m3-error-container)] px-4 py-3 text-xs font-semibold text-[var(--m3-on-error-container)]">
            {importError}
          </p>
        )}

        {previewContacts && (
          <div className="m3-animate-expand rounded-2xl bg-[var(--m3-surface-container-lowest)] p-4 space-y-3 border border-[var(--m3-outline-variant)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold tabular-nums">
                Vorschau: {previewContacts.length} Kontakte aus {importSource}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewContacts(null)}
                  className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-[var(--m3-on-surface-variant)] cursor-pointer"
                >
                  Verwerfen
                </button>
                <button
                  type="button"
                  onClick={confirmImport}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--m3-on-primary)] cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  Jetzt importieren
                </button>
              </div>
            </div>
            <ul className="max-lg:no-scrollbar divide-y divide-[var(--m3-outline-variant)]/40 text-xs max-h-40 overflow-y-auto">
              {previewContacts.slice(0, 10).map((c, i) => (
                <li key={`${c.uid}-${i}`} className="flex items-center justify-between py-2 gap-3">
                  <span className="font-semibold truncate">{c.fullName}</span>
                  <span className="text-[var(--m3-on-surface-variant)] truncate font-mono-tabular">
                    {c.emails[0]?.value || c.phones[0]?.value || '—'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Backups Section */}
      <section aria-labelledby="bak-heading" className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="bak-heading" className="text-base font-bold flex items-center gap-2">
              <Archive className="h-4 w-4 text-[var(--m3-primary)]" />
              Lokale Wiederherstellungspunkte
            </h2>
            <p className="text-xs text-[var(--m3-on-surface-variant)] mt-0.5">
              Sicherungen werden offline im Browser (IndexedDB) gespeichert und können jederzeit heruntergeladen oder wiederhergestellt werden.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateSnapshot} className="flex flex-col sm:flex-row gap-2.5">
          <input
            value={backupLabel}
            onChange={(e) => setBackupLabel(e.target.value)}
            placeholder="Bezeichnung, z. B. Vor Bereinigung"
            aria-label="Bezeichnung für neues Backup"
            className="flex-1 rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-lowest)] px-4 py-2.5 text-sm"
          />
          <button
            type="submit"
            className="m3-transition m3-press rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] whitespace-nowrap cursor-pointer"
          >
            Sicherung erstellen
          </button>
        </form>

        <div className="divide-y divide-[var(--m3-outline-variant)]/40 rounded-2xl bg-[var(--m3-surface-container-lowest)] px-4">
          {backups.map((bak) => (
            <div key={bak.id} className="py-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{bak.label}</p>
                  <p className="text-xs text-[var(--m3-on-surface-variant)] tabular-nums mt-0.5">
                    {formatGermanDate(bak.createdAt)} · {bak.contactCount} Kontakte · {bak.groupCount} Gruppen
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `backup-${bak.createdAt.slice(0, 10)}.json`,
                        JSON.stringify({ contacts: bak.contacts, groups: bak.groups }, null, 2),
                        'application/json;charset=utf-8'
                      )
                    }
                    aria-label={`Backup ${bak.label} herunterladen`}
                    className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRestoreId(bak.id)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--m3-secondary-container)] px-3.5 text-xs font-semibold text-[var(--m3-on-secondary-container)] hover:bg-[var(--m3-primary-container)] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Wiederherstellen
                  </button>
                  {backups.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteBackup(bak.id)}
                      aria-label={`Backup ${bak.label} löschen`}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-error)] hover:bg-[var(--m3-error-container)] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {confirmRestoreId === bak.id && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--m3-warning-container)] px-3.5 py-2.5 text-xs text-[var(--m3-on-warning-container)]">
                  <span>Aktuellen Stand durch diese Sicherung ersetzen?</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmRestoreId(null)}
                      className="rounded-full bg-[var(--m3-surface-container-lowest)] px-3 py-1 font-semibold text-[var(--m3-on-surface)] cursor-pointer"
                    >
                      Abbrechen
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreBackup(bak);
                        setConfirmRestoreId(null);
                      }}
                      className="rounded-full bg-[var(--m3-warning)] px-3 py-1 font-semibold text-white cursor-pointer"
                    >
                      Ja, wiederherstellen
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
