import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Printer, Upload } from 'lucide-react';
import type { Contact, ContactGroup, DuplicatePair } from '../../types/contacts';
import {
  buildHygieneReport,
  guessColumnMapping,
  hygieneReportToMarkdown,
  mapCsvRowsToContacts,
  parseCsvTable,
  type CsvTargetField,
} from '../../lib/toolsEngine';
import { M3Select } from '../m3';

interface MapperReportToolViewProps {
  toolId: 'csv-mapper' | 'hygiene-report';
  contacts: Contact[];
  groups: ContactGroup[];
  duplicates: DuplicatePair[];
  defaultCountryCode: string;
  onImportContacts: (newContacts: Contact[], label: string) => void;
}

const CSV_FIELD_OPTIONS: Array<{ value: CsvTargetField; label: string }> = [
  { value: 'ignore', label: 'Ignorieren' },
  { value: 'firstName', label: 'Vorname' },
  { value: 'lastName', label: 'Nachname' },
  { value: 'fullName', label: 'Anzeigename' },
  { value: 'organization', label: 'Organisation' },
  { value: 'jobTitle', label: 'Position' },
  { value: 'phoneCell', label: 'Telefon (Mobil)' },
  { value: 'phoneWork', label: 'Telefon (Arbeit)' },
  { value: 'email', label: 'E-Mail' },
  { value: 'street', label: 'Straße' },
  { value: 'postalCode', label: 'PLZ' },
  { value: 'city', label: 'Stadt' },
  { value: 'country', label: 'Land' },
  { value: 'birthday', label: 'Geburtstag' },
  { value: 'website', label: 'Website' },
  { value: 'notes', label: 'Notizen' },
  { value: 'groups', label: 'Gruppen / Kategorien' },
];

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const MapperReportToolView: React.FC<MapperReportToolViewProps> = ({
  toolId,
  contacts,
  groups,
  duplicates,
  defaultCountryCode,
  onImportContacts,
}) => {
  const [rawText, setRawText] = useState(
    'Vorname;Nachname;E-Mail;Mobil;Firma;Gruppen\nLukas;Berger;lukas.berger@example.de;0172 4411990;Alpen Studio GmbH;Arbeit'
  );
  const [mapping, setMapping] = useState<CsvTargetField[]>(() =>
    guessColumnMapping(parseCsvTable('Vorname;Nachname;E-Mail;Mobil;Firma;Gruppen').headers)
  );

  const parsed = useMemo(() => {
    const trimmed = rawText.trim();
    if (!trimmed) return { headers: [] as string[], rows: [] as string[][], delimiter: ';' as const };
    // Allow JSON array paste as well
    if (trimmed.startsWith('[')) {
      try {
        const arr = JSON.parse(trimmed) as Array<Record<string, unknown>>;
        if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === 'object' && arr[0]) {
          const headers = Array.from(new Set(arr.flatMap((o) => Object.keys(o))));
          const rows = arr.map((o) => headers.map((h) => String(o[h] ?? '')));
          return { headers, rows, delimiter: ',' as const };
        }
      } catch {
        // Fallback to CSV parsing
      }
    }
    return parseCsvTable(rawText);
  }, [rawText]);

  const effectiveMapping = useMemo(() => {
    if (mapping.length === parsed.headers.length) return mapping;
    return guessColumnMapping(parsed.headers);
  }, [mapping, parsed.headers]);

  const previewContacts = useMemo(
    () => mapCsvRowsToContacts(parsed.rows.slice(0, 5), effectiveMapping),
    [parsed.rows, effectiveMapping]
  );

  const report = useMemo(
    () =>
      toolId === 'hygiene-report'
        ? buildHygieneReport(contacts, groups, duplicates, defaultCountryCode)
        : null,
    [toolId, contacts, groups, duplicates, defaultCountryCode]
  );

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawText(content);
      const tbl = parseCsvTable(content);
      setMapping(guessColumnMapping(tbl.headers));
    };
    reader.readAsText(file, 'utf-8');
  };

  if (toolId === 'csv-mapper') {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <FileSpreadsheet className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
              <div>
                <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Interaktiver CSV- & JSON-Mapper</h2>
                <p className="text-sm text-[var(--m3-on-surface-variant)]">
                  Ordne fremde Spalten per Dropdown direkt vCard-Feldern zu. Vor dem Import wird automatisch ein Backup erstellt.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 rounded-full bg-[var(--m3-surface-container-high)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-highest)] cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              CSV/JSON laden
              <input
                type="file"
                accept=".csv,.tsv,.json,.txt"
                className="sr-only"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
            </label>
          </div>

          <textarea
            value={rawText}
            onChange={(e) => {
              const val = e.target.value;
              setRawText(val);
              const p = parseCsvTable(val);
              setMapping(guessColumnMapping(p.headers));
            }}
            rows={4}
            aria-label="CSV oder JSON Rohdaten"
            placeholder="CSV oder JSON-Array hier einfügen…"
            className="w-full rounded-2xl bg-[var(--m3-surface-container-lowest)] border border-[var(--m3-outline-variant)] p-3.5 font-mono text-xs text-[var(--m3-on-surface)] focus:border-[var(--m3-primary)] focus:outline-none"
          />
        </div>

        {parsed.headers.length > 0 && (
          <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-4">
            <h3 className="text-sm font-bold text-[var(--m3-on-surface)] tabular-nums">
              Spaltenzuordnung ({parsed.headers.length} Spalten · {parsed.rows.length} Zeilen erkannt)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {parsed.headers.map((header, idx) => (
                <div key={`${header}-${idx}`} className="rounded-2xl bg-[var(--m3-surface-container-lowest)] p-3 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--m3-on-surface)] truncate">{header}</span>
                    <span className="text-[11px] text-[var(--m3-on-surface-variant)] truncate max-w-[120px]">
                      {parsed.rows[0]?.[idx] || '—'}
                    </span>
                  </div>
                  <M3Select
                    ariaLabel={`Ziel für Spalte ${header}`}
                    value={effectiveMapping[idx] || 'ignore'}
                    onChange={(val) => {
                      const next = [...effectiveMapping];
                      next[idx] = val as CsvTargetField;
                      setMapping(next);
                    }}
                    options={CSV_FIELD_OPTIONS}
                    variant="compact"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--m3-outline-variant)]/40">
              <div className="text-xs text-[var(--m3-on-surface-variant)] tabular-nums">
                Vorschau: {previewContacts.map((c) => c.fullName || c.emails[0]?.value).filter(Boolean).join(', ') || 'Keine Zeilen'}
              </div>
              <button
                type="button"
                disabled={parsed.rows.length === 0}
                onClick={() => {
                  const mapped = mapCsvRowsToContacts(parsed.rows, effectiveMapping);
                  if (mapped.length > 0) {
                    onImportContacts(mapped, `CSV/JSON-Mapper (${mapped.length})`);
                  }
                }}
                className="rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] hover:opacity-92 disabled:opacity-45 cursor-pointer"
              >
                Backup & {parsed.rows.length} {parsed.rows.length === 1 ? 'Kontakt' : 'Kontakte'} importieren
              </button>
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <FileText className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
          <div>
            <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Datenhygiene-Bericht</h2>
            <p className="text-sm text-[var(--m3-on-surface-variant)] tabular-nums">
              {report?.issues.length || 0} Hinweise · {report?.countsBySeverity.error || 0} kritisch · {report?.countsBySeverity.warn || 0} Warnungen · {report?.countsBySeverity.info || 0} Infos
            </p>
          </div>
        </div>
        {report && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadBlob(hygieneReportToMarkdown(report), 'carddav-hygiene-bericht.md', 'text/markdown;charset=utf-8')}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-surface-container-high)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-highest)] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Markdown
            </button>
            <button
              type="button"
              onClick={() => downloadBlob(JSON.stringify(report, null, 2), 'carddav-hygiene-bericht.json', 'application/json;charset=utf-8')}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-surface-container-high)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-highest)] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-primary)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-primary)] hover:opacity-92 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Drucken
            </button>
          </div>
        )}
      </div>

      {report && report.sharedPhones.length > 0 && (
        <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-2.5">
          <h3 className="text-sm font-bold text-[var(--m3-on-surface)]">Gemeinsam genutzte Rufnummern</h3>
          {report.sharedPhones.map((sp) => (
            <div key={sp.normalized} className="text-sm flex flex-wrap items-baseline gap-2">
              <span className="font-mono text-xs text-[var(--m3-primary)]">{sp.normalized}</span>
              <span className="text-[var(--m3-on-surface-variant)]">{sp.names.join(', ')}</span>
            </div>
          ))}
        </section>
      )}

      {report && report.outdatedDomains.length > 0 && (
        <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-2.5">
          <h3 className="text-sm font-bold text-[var(--m3-on-surface)]">Häufigste E-Mail-Domains</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-sm">
            {report.outdatedDomains.map((d) => (
              <div key={d.domain} className="flex items-center justify-between gap-2 py-1 border-b border-[var(--m3-outline-variant)]/30">
                <span className="truncate text-[var(--m3-on-surface)]">@{d.domain}</span>
                <span className="text-xs text-[var(--m3-on-surface-variant)] tabular-nums">{d.count}×</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {report && (
        <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-2.5 max-h-[42vh] overflow-y-auto max-lg:no-scrollbar">
          <h3 className="text-sm font-bold text-[var(--m3-on-surface)]">Alle Hinweise ({report.issues.length})</h3>
          {report.issues.length === 0 ? (
            <p className="text-sm text-[var(--m3-on-surface-variant)]">Dein Adressbuch ist in bestem Zustand.</p>
          ) : (
            <div className="divide-y divide-[var(--m3-outline-variant)]/35">
              {report.issues.map((iss) => (
                <div key={iss.id} className="py-2.5 text-sm">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-semibold text-[var(--m3-on-surface)]">{iss.fullName}</span>
                    <span
                      className={`text-xs font-semibold ${
                        iss.severity === 'error'
                          ? 'text-[var(--m3-error)]'
                          : iss.severity === 'warn'
                            ? 'text-[var(--m3-warning)]'
                            : 'text-[var(--m3-on-surface-variant)]'
                      }`}
                    >
                      {iss.category}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--m3-on-surface-variant)]">{iss.message}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
