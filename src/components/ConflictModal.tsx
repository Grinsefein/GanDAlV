import React from 'react';
import { AlertTriangle, CloudDownload, CloudUpload, GitMerge, Trash2, X } from 'lucide-react';
import type { SyncConflictInfo } from '../types/contacts';
import { formatGermanDate } from '../lib/contactsUtils';

interface ConflictModalProps {
  conflict: SyncConflictInfo | null;
  onClose: () => void;
  onUseServer: (conflict: SyncConflictInfo) => void;
  onOverwriteServer: (conflict: SyncConflictInfo) => void;
  onMergeBoth: (conflict: SyncConflictInfo) => void;
  onRecreateRemote: (conflict: SyncConflictInfo) => void;
  onDiscardLocal: (conflict: SyncConflictInfo) => void;
}

interface DiffField {
  label: string;
  local: string;
  server: string;
}

function buildDiff(conflict: SyncConflictInfo): DiffField[] {
  const a = conflict.localContact;
  const b = conflict.serverContact;
  if (!b) return [];
  const fields: DiffField[] = [
    { label: 'Name', local: a.fullName, server: b.fullName },
    { label: 'Organisation', local: a.organization || '—', server: b.organization || '—' },
    { label: 'Position', local: a.jobTitle || '—', server: b.jobTitle || '—' },
    {
      label: 'Telefon',
      local: a.phones.map((p) => p.value).join(', ') || '—',
      server: b.phones.map((p) => p.value).join(', ') || '—',
    },
    {
      label: 'E-Mail',
      local: a.emails.map((e) => e.value).join(', ') || '—',
      server: b.emails.map((e) => e.value).join(', ') || '—',
    },
    {
      label: 'Geburtstag',
      local: formatGermanDate(a.birthday) || '—',
      server: formatGermanDate(b.birthday) || '—',
    },
    {
      label: 'Gruppen',
      local: a.groups.join(', ') || '—',
      server: b.groups.join(', ') || '—',
    },
    { label: 'Notizen', local: a.notes || '—', server: b.notes || '—' },
  ];
  return fields.filter((f) => f.local !== f.server);
}

export const ConflictModal: React.FC<ConflictModalProps> = ({
  conflict,
  onClose,
  onUseServer,
  onOverwriteServer,
  onMergeBoth,
  onRecreateRemote,
  onDiscardLocal,
}) => {
  if (!conflict) return null;

  const isDeleted = conflict.kind === 'deleted_remote' || !conflict.serverContact;
  const diffs = buildDiff(conflict);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm sm:p-4 m3-animate-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="conflict-title"
    >
      <div className="m3-animate-modal flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--m3-surface-container-lowest)] text-[var(--m3-on-surface)] shadow-2xl border border-[var(--m3-outline-variant)]">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--m3-outline-variant)]/60 px-6 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--m3-warning-container)] text-[var(--m3-on-warning-container)]">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h2 id="conflict-title" className="text-lg font-bold">
                {isDeleted ? 'Kontakt extern gelöscht (404)' : 'Bearbeitungskonflikt erkannt (412)'}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--m3-on-surface-variant)]">
                {isDeleted
                  ? `„${conflict.localContact.fullName}“ wurde auf dem Nextcloud-Server oder Handy entfernt, während du bearbeitet hast.`
                  : `„${conflict.localContact.fullName}“ wurde gleichzeitig in Nextcloud oder auf deinem Smartphone geändert.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Konfliktdialog schließen"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="max-lg:no-scrollbar flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {isDeleted ? (
            <div className="rounded-2xl bg-[var(--m3-surface-container-low)] p-4 text-sm text-[var(--m3-on-surface-variant)]">
              Dein lokaler Entwurf ist vollständig erhalten. Du kannst den Kontakt als neuen Eintrag wieder in Nextcloud anlegen oder lokal entfernen.
            </div>
          ) : diffs.length === 0 ? (
            <div className="rounded-2xl bg-[var(--m3-surface-container-low)] p-4 text-sm text-[var(--m3-on-surface-variant)]">
              Der Server-ETag hat sich geändert (z. B. durch ein technisches Feld oder Foto), die Textfelder sind jedoch identisch.
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[var(--m3-outline-variant)]/70">
              <div className="grid grid-cols-12 bg-[var(--m3-surface-container-low)] px-4 py-2.5 text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                <span className="col-span-3">Feld</span>
                <span className="col-span-4">Dein Entwurf (Lokal)</span>
                <span className="col-span-5">Nextcloud-Stand (Server)</span>
              </div>
              <div className="divide-y divide-[var(--m3-outline-variant)]/50 text-xs">
                {diffs.map((d) => (
                  <div key={d.label} className="grid grid-cols-12 gap-2 px-4 py-3 items-start">
                    <span className="col-span-3 font-semibold text-[var(--m3-on-surface)]">{d.label}</span>
                    <span className="col-span-4 rounded-lg bg-[var(--m3-primary-container)]/50 px-2 py-1 text-[var(--m3-on-surface)] break-words">
                      {d.local}
                    </span>
                    <span className="col-span-5 rounded-lg bg-[var(--m3-warning-container)]/60 px-2 py-1 text-[var(--m3-on-surface)] break-words">
                      {d.server}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--m3-outline-variant)]/60 px-6 py-4 pb-safe">
          {isDeleted ? (
            <>
              <button
                type="button"
                onClick={() => onDiscardLocal(conflict)}
                className="m3-press inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-error-container)] px-4 py-2.5 text-xs font-semibold text-[var(--m3-on-error-container)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Lokal entfernen
              </button>
              <button
                type="button"
                onClick={() => onRecreateRemote(conflict)}
                className="m3-press inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--m3-on-primary)] cursor-pointer"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                Neu auf Nextcloud anlegen
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onUseServer(conflict)}
                className="m3-press inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-surface-container)] px-4 py-2.5 text-xs font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
              >
                <CloudDownload className="h-3.5 w-3.5" />
                Server-Stand übernehmen
              </button>
              <button
                type="button"
                onClick={() => onMergeBoth(conflict)}
                className="m3-press inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-primary-container)] px-4 py-2.5 text-xs font-semibold text-[var(--m3-on-primary-container)] cursor-pointer"
              >
                <GitMerge className="h-3.5 w-3.5" />
                Beide zusammenführen
              </button>
              <button
                type="button"
                onClick={() => onOverwriteServer(conflict)}
                className="m3-press inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--m3-on-primary)] cursor-pointer"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                Trotzdem überschreiben
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
