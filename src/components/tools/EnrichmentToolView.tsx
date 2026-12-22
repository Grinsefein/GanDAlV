import React, { useMemo, useState } from 'react';
import { ArrowRight, Camera, History, ListChecks, RotateCcw, Trash2 } from 'lucide-react';
import type { BackupSnapshot, Contact, ToolChangePreview } from '../../types/contacts';
import { analyzePhotos, diffSnapshots, scanCompleteness } from '../../lib/toolsEngine';
import { compressAvatarDataUrl, estimateDataUrlBytes } from '../../lib/imageUtils';
import { M3Select } from '../m3';

interface EnrichmentToolViewProps {
  toolId: 'snapshot-diff' | 'completeness' | 'photo-manager';
  contacts: Contact[];
  backups: BackupSnapshot[];
  onRestoreBackup: (snapshot: BackupSnapshot) => void;
  onApplyChanges: (label: string, previews: ToolChangePreview[]) => void;
  onOpenContact: (uid: string) => void;
}

export const EnrichmentToolView: React.FC<EnrichmentToolViewProps> = ({
  toolId,
  contacts,
  backups,
  onRestoreBackup,
  onApplyChanges,
  onOpenContact,
}) => {
  const [selectedSnapshotId, setSelectedSnapshotId] = useState(backups[0]?.id || '');
  const [compressing, setCompressing] = useState(false);

  const activeSnapshot = backups.find((b) => b.id === selectedSnapshotId) || backups[0];
  const diffSummary = useMemo(
    () => (toolId === 'snapshot-diff' && activeSnapshot ? diffSnapshots(contacts, activeSnapshot) : null),
    [toolId, contacts, activeSnapshot]
  );

  const completenessRows = useMemo(
    () => (toolId === 'completeness' ? scanCompleteness(contacts) : []),
    [toolId, contacts]
  );

  const photoReport = useMemo(
    () => (toolId === 'photo-manager' ? analyzePhotos(contacts) : null),
    [toolId, contacts]
  );

  const handleCompressOversized = async () => {
    if (!photoReport || photoReport.oversized.length === 0) return;
    setCompressing(true);
    try {
      const previews: ToolChangePreview[] = [];
      for (const item of photoReport.oversized) {
        const contact = contacts.find((c) => c.uid === item.uid);
        if (!contact || !contact.photoUrl) continue;
        try {
          const compressed = await compressAvatarDataUrl(contact.photoUrl, 512, 0.8);
          const newKb = Math.round(estimateDataUrlBytes(compressed) / 1024);
          previews.push({
            uid: contact.uid,
            fullName: item.fullName,
            action: 'update',
            fieldDiffs: [{ field: 'Foto-Größe', before: `${item.sizeKb} KB`, after: `${newKb} KB` }],
            nextContact: { ...contact, photoUrl: compressed, updatedAt: new Date().toISOString(), dirty: true },
            reason: 'Foto komprimiert (max. 512px JPEG)',
          });
        } catch {
          // Skip broken image gracefully
        }
      }
      if (previews.length > 0) {
        onApplyChanges('Kontaktfotos komprimieren', previews);
      }
    } finally {
      setCompressing(false);
    }
  };

  if (toolId === 'snapshot-diff') {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <History className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Snapshot- & Diff-Vergleich</h2>
                <p className="text-sm text-[var(--m3-on-surface-variant)]">
                  Vergleicht den aktuellen Stand Feld für Feld mit jedem lokalen Backup und erlaubt ein sofortiges Rollback.
                </p>
              </div>
            </div>
            {backups.length > 0 && (
              <div className="min-w-[240px] shrink-0">
                <M3Select
                  ariaLabel="Vergleichs-Snapshot wählen"
                  value={activeSnapshot?.id || ''}
                  onChange={setSelectedSnapshotId}
                  options={backups.map((b) => ({
                    value: b.id,
                    label: b.label,
                    hint: `${b.contactCount} Kontakte`,
                  }))}
                  variant="filled"
                />
              </div>
            )}
          </div>

          {diffSummary && activeSnapshot && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-sm text-[var(--m3-on-surface-variant)] tabular-nums">
                {diffSummary.added.length} neu · {diffSummary.modified.length} geändert · {diffSummary.removed.length} entfernt
              </p>
              <button
                type="button"
                onClick={() => onRestoreBackup(activeSnapshot)}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--m3-primary-container)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-primary-container)] hover:opacity-90 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Auf diesen Snapshot zurücksetzen
              </button>
            </div>
          )}
        </div>

        {!activeSnapshot ? (
          <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-10 text-center text-sm text-[var(--m3-on-surface-variant)]">
            Noch kein lokaler Snapshot vorhanden. Vor jeder Tool-Änderung oder unter „Daten“ wird automatisch einer erstellt.
          </div>
        ) : diffSummary && diffSummary.added.length + diffSummary.modified.length + diffSummary.removed.length === 0 ? (
          <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-10 text-center text-sm text-[var(--m3-on-surface-variant)]">
            Der aktuelle Stand ist identisch mit „{activeSnapshot.label}“.
          </div>
        ) : diffSummary ? (
          <div className="space-y-2.5 max-h-[54vh] overflow-y-auto max-lg:no-scrollbar">
            {[...diffSummary.added, ...diffSummary.modified, ...diffSummary.removed].map((entry) => (
              <div
                key={`${entry.status}-${entry.uid}`}
                className="rounded-2xl bg-[var(--m3-surface-container-low)] p-4 space-y-2"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--m3-on-surface)]">{entry.fullName}</span>
                  <span
                    className={`text-xs font-semibold ${
                      entry.status === 'added'
                        ? 'text-[var(--m3-success)]'
                        : entry.status === 'removed'
                          ? 'text-[var(--m3-error)]'
                          : 'text-[var(--m3-primary)]'
                    }`}
                  >
                    {entry.status === 'added' ? 'Hinzugefügt' : entry.status === 'removed' ? 'Entfernt' : 'Geändert'}
                  </span>
                </div>
                <div className="space-y-1">
                  {entry.diffs.map((d, idx) => (
                    <div key={`${d.field}-${idx}`} className="flex flex-wrap items-baseline gap-x-2 text-xs">
                      <span className="font-semibold text-[var(--m3-on-surface-variant)] min-w-[92px]">{d.field}:</span>
                      <span className="text-[var(--m3-on-surface-variant)] line-through">{d.before}</span>
                      <ArrowRight className="h-3 w-3 text-[var(--m3-primary)] self-center shrink-0" />
                      <span className="font-semibold text-[var(--m3-on-surface)]">{d.after}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  if (toolId === 'completeness') {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 flex items-start gap-3">
          <ListChecks className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
          <div>
            <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Feld-Lücken-Scanner</h2>
            <p className="text-sm text-[var(--m3-on-surface-variant)] tabular-nums">
              {completenessRows.length} von {contacts.length} Kontakten haben fehlende Felder (sortiert nach Priorität).
            </p>
          </div>
        </div>

        <div className="space-y-2 max-h-[58vh] overflow-y-auto max-lg:no-scrollbar">
          {completenessRows.slice(0, 80).map((row) => (
            <div
              key={row.uid}
              className="rounded-2xl bg-[var(--m3-surface-container-low)] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-sm font-semibold text-[var(--m3-on-surface)]">{row.fullName}</span>
                  <span className="text-xs text-[var(--m3-on-surface-variant)] tabular-nums">{row.score}% vollständig</span>
                </div>
                <p className="text-xs text-[var(--m3-on-surface-variant)] mt-0.5">
                  Fehlt: {row.missingFields.join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenContact(row.uid)}
                className="rounded-full bg-[var(--m3-surface-container-high)] px-3.5 py-1.5 text-xs font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-highest)] cursor-pointer"
              >
                Ergänzen
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Camera className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
          <div>
            <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Kontaktfoto-Manager</h2>
            <p className="text-sm text-[var(--m3-on-surface-variant)] tabular-nums">
              {photoReport?.healthyCount || 0} optimal · {photoReport?.oversized.length || 0} zu groß (&gt;150 KB) · {photoReport?.broken.length || 0} fehlerhaft · {photoReport?.missing.length || 0} ohne Foto
            </p>
          </div>
        </div>
        {photoReport && photoReport.oversized.length > 0 && (
          <button
            type="button"
            disabled={compressing}
            onClick={handleCompressOversized}
            className="rounded-full bg-[var(--m3-primary)] px-4 py-2.5 text-xs font-semibold text-[var(--m3-on-primary)] hover:opacity-92 disabled:opacity-50 cursor-pointer"
          >
            {compressing ? 'Komprimiere…' : `Alle zu großen (${photoReport.oversized.length}) komprimieren`}
          </button>
        )}
      </div>

      {photoReport && photoReport.broken.length > 0 && (
        <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--m3-on-surface)]">Fehlerhafte Bilddaten</h3>
          {photoReport.broken.map((b) => {
            const c = contacts.find((x) => x.uid === b.uid);
            return (
              <div key={b.uid} className="flex flex-wrap items-center justify-between gap-2 text-sm py-1.5">
                <div>
                  <span className="font-semibold text-[var(--m3-on-surface)]">{b.fullName}</span>
                  <span className="mx-1.5 text-[var(--m3-on-surface-variant)]">·</span>
                  <span className="text-xs text-[var(--m3-error)]">{b.reason}</span>
                </div>
                {c && (
                  <button
                    type="button"
                    onClick={() =>
                      onApplyChanges('Fehlerhaftes Foto entfernen', [
                        {
                          uid: c.uid,
                          fullName: b.fullName,
                          action: 'update',
                          fieldDiffs: [{ field: 'Foto', before: b.reason, after: '(entfernt)' }],
                          nextContact: { ...c, photoUrl: undefined, photoRemoved: true, updatedAt: new Date().toISOString(), dirty: true },
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--m3-error-container)] px-3 py-1 text-xs font-semibold text-[var(--m3-on-error-container)] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    Entfernen
                  </button>
                )}
              </div>
            );
          })}
        </section>
      )}

      {photoReport && photoReport.oversized.length > 0 && (
        <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-2.5">
          <h3 className="text-sm font-bold text-[var(--m3-on-surface)]">Große Fotos (&gt;150 KB)</h3>
          {photoReport.oversized.map((ov) => (
            <div key={ov.uid} className="flex items-center justify-between gap-3 text-sm py-1">
              <span className="font-semibold text-[var(--m3-on-surface)]">{ov.fullName}</span>
              <span className="text-xs text-[var(--m3-warning)] tabular-nums">{ov.sizeKb} KB</span>
            </div>
          ))}
        </section>
      )}

      {photoReport && photoReport.oversized.length === 0 && photoReport.broken.length === 0 && (
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-10 text-center text-sm text-[var(--m3-on-surface-variant)]">
          Alle vorhandenen Kontaktfotos sind kompakt und fehlerfrei. {photoReport.missing.length} Kontakte haben aktuell noch kein Bild.
        </div>
      )}
    </div>
  );
};
