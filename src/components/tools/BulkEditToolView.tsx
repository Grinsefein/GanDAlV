import React, { useMemo, useState } from 'react';
import { FolderSync, Replace, Tags, Trash2 } from 'lucide-react';
import type { AddressbookInfo, Contact, ContactGroup, ToolChangePreview } from '../../types/contacts';
import {
  analyzeGroups,
  buildBulkEditChanges,
  buildGroupAutoAssignChanges,
  buildGroupMergeChanges,
  buildSplitMoveChanges,
  type BulkEditField,
  type BulkEditMode,
} from '../../lib/toolsEngine';
import { M3Select, M3Switch } from '../m3';
import { DryRunDiffPanel } from './DryRunDiffPanel';

interface BulkEditToolViewProps {
  toolId: 'bulk-edit' | 'addressbook-split' | 'group-hygiene';
  contacts: Contact[];
  groups: ContactGroup[];
  addressbooks: AddressbookInfo[];
  connected: boolean;
  dryRunEnabled: boolean;
  onApplyChanges: (label: string, previews: ToolChangePreview[]) => void;
  onApplyMoves: (label: string, moves: ToolChangePreview[]) => void;
  onDeleteUnusedGroups: (names: string[]) => void;
}

export const BulkEditToolView: React.FC<BulkEditToolViewProps> = ({
  toolId,
  contacts,
  groups,
  addressbooks,
  connected,
  dryRunEnabled,
  onApplyChanges,
  onApplyMoves,
  onDeleteUnusedGroups,
}) => {
  // Bulk edit state
  const [field, setField] = useState<BulkEditField>('domain');
  const [mode, setMode] = useState<BulkEditMode>('replace');
  const [search, setSearch] = useState('@altefirma.de');
  const [replacement, setReplacement] = useState('@neuefirma.de');
  const [useRegex, setUseRegex] = useState(false);
  const [groupFilter, setGroupFilter] = useState('__all__');

  // Split / move state
  const writableBooks = useMemo(() => addressbooks.filter((b) => !b.readOnly), [addressbooks]);
  const [matchBy, setMatchBy] = useState<'category' | 'organization' | 'domain'>('category');
  const [splitQuery, setSplitQuery] = useState(groups[0]?.name || 'Arbeit');
  const [targetBookUrl, setTargetBookUrl] = useState(writableBooks[0]?.url || '');

  // Group auto-assign state
  const [assignMatchBy, setAssignMatchBy] = useState<'domain' | 'organization'>('domain');
  const [assignQuery, setAssignQuery] = useState('');
  const [assignGroup, setAssignGroup] = useState(groups[0]?.name || 'Arbeit');

  const bulkResult = useMemo(() => {
    if (toolId !== 'bulk-edit') return { previews: [] };
    if (mode === 'replace' && !search.trim()) return { previews: [] };
    return buildBulkEditChanges(contacts, {
      field,
      mode,
      search,
      replacement,
      useRegex,
      groupFilter,
    });
  }, [toolId, contacts, field, mode, search, replacement, useRegex, groupFilter]);

  const splitPreviews = useMemo(() => {
    if (toolId !== 'addressbook-split') return [];
    const targetBook = writableBooks.find((b) => b.url === targetBookUrl);
    if (!targetBook || !splitQuery.trim()) return [];
    return buildSplitMoveChanges(contacts, { matchBy, query: splitQuery }, targetBook.url, targetBook.displayName);
  }, [toolId, contacts, matchBy, splitQuery, targetBookUrl, writableBooks]);

  const groupStats = useMemo(
    () => (toolId === 'group-hygiene' ? analyzeGroups(contacts, groups) : null),
    [toolId, contacts, groups]
  );

  const assignPreviews = useMemo(
    () =>
      toolId === 'group-hygiene' && assignQuery.trim() && assignGroup.trim()
        ? buildGroupAutoAssignChanges(contacts, assignMatchBy, assignQuery, assignGroup)
        : [],
    [toolId, contacts, assignMatchBy, assignQuery, assignGroup]
  );

  if (toolId === 'bulk-edit') {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-4">
          <div className="flex items-start gap-3">
            <Replace className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Bulk-Edit & Suchen / Ersetzen</h2>
              <p className="text-sm text-[var(--m3-on-surface-variant)]">
                Tausche Domains (z. B. @altefirma.de → @neuefirma.de), füge Präfixe/Suffixe hinzu oder setze Felder für viele Kontakte gleichzeitig.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--m3-on-surface-variant)] mb-1.5">Zielfeld</label>
              <M3Select
                ariaLabel="Zielfeld wählen"
                value={field}
                onChange={(v) => setField(v as BulkEditField)}
                options={[
                  { value: 'domain', label: 'E-Mail-Domain' },
                  { value: 'email', label: 'E-Mail-Adresse' },
                  { value: 'organization', label: 'Organisation' },
                  { value: 'jobTitle', label: 'Position / Beruf' },
                  { value: 'phone', label: 'Telefonnummer' },
                  { value: 'website', label: 'Website' },
                  { value: 'notes', label: 'Notizen' },
                  { value: 'nickname', label: 'Spitzname' },
                  { value: 'fullName', label: 'Anzeigename' },
                ]}
                variant="filled"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--m3-on-surface-variant)] mb-1.5">Aktion</label>
              <M3Select
                ariaLabel="Aktion wählen"
                value={mode}
                onChange={(v) => setMode(v as BulkEditMode)}
                options={[
                  { value: 'replace', label: 'Suchen & Ersetzen' },
                  { value: 'prefix', label: 'Präfix voranstellen' },
                  { value: 'suffix', label: 'Suffix anhängen' },
                  { value: 'set', label: 'Wert komplett setzen' },
                  { value: 'clear', label: 'Feld leeren' },
                ]}
                variant="filled"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--m3-on-surface-variant)] mb-1.5">Filter (Gruppe)</label>
              <M3Select
                ariaLabel="Nach Gruppe filtern"
                value={groupFilter}
                onChange={setGroupFilter}
                options={[
                  { value: '__all__', label: 'Alle Kontakte' },
                  ...groups.map((g) => ({ value: g.name, label: g.name })),
                ]}
                variant="filled"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {mode === 'replace' && (
              <div>
                <label htmlFor="bulk-search" className="block text-xs font-semibold text-[var(--m3-on-surface-variant)] mb-1.5">
                  Suchen nach
                </label>
                <input
                  id="bulk-search"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="@altefirma.de"
                  className="w-full rounded-2xl bg-[var(--m3-surface-container-lowest)] border border-[var(--m3-outline-variant)] px-4 py-2.5 text-sm text-[var(--m3-on-surface)] focus:border-[var(--m3-primary)] focus:outline-none"
                />
              </div>
            )}
            {mode !== 'clear' && (
              <div>
                <label htmlFor="bulk-replace" className="block text-xs font-semibold text-[var(--m3-on-surface-variant)] mb-1.5">
                  {mode === 'replace' ? 'Ersetzen durch' : mode === 'prefix' ? 'Präfix' : mode === 'suffix' ? 'Suffix' : 'Neuer Wert'}
                </label>
                <input
                  id="bulk-replace"
                  type="text"
                  value={replacement}
                  onChange={(e) => setReplacement(e.target.value)}
                  placeholder="@neuefirma.de"
                  className="w-full rounded-2xl bg-[var(--m3-surface-container-lowest)] border border-[var(--m3-outline-variant)] px-4 py-2.5 text-sm text-[var(--m3-on-surface)] focus:border-[var(--m3-primary)] focus:outline-none"
                />
              </div>
            )}
          </div>

          {mode === 'replace' && (
            <M3Switch
              checked={useRegex}
              onChange={setUseRegex}
              label="Regulären Ausdruck (Regex) verwenden"
              description="Sicherheitsgeprüft gegen ungültige oder übermäßig langsame Muster"
            />
          )}

          {bulkResult.error && (
            <p className="text-xs font-semibold text-[var(--m3-error)]">{bulkResult.error}</p>
          )}
        </div>

        <DryRunDiffPanel
          previews={bulkResult.previews}
          dryRunEnabled={dryRunEnabled}
          onApply={(sel) => onApplyChanges('Massenbearbeitung', sel)}
          emptyDescription="Kein Kontakt passt auf das aktuelle Such- und Filterkriterium."
        />
      </div>
    );
  }

  if (toolId === 'addressbook-split') {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-4">
          <div className="flex items-start gap-3">
            <FolderSync className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Adressbuch-Splitter & -Merger</h2>
              <p className="text-sm text-[var(--m3-on-surface-variant)]">
                Verschiebt passende Kontakte sauber zwischen beschreibbaren Nextcloud-Adressbüchern (sicheres PUT ins Ziel, dann DELETE an der Quelle).
              </p>
            </div>
          </div>

          {!connected || writableBooks.length < 2 ? (
            <div className="rounded-2xl bg-[var(--m3-surface-container-lowest)] p-4 text-sm text-[var(--m3-on-surface-variant)]">
              {connected
                ? 'In deinem Nextcloud-Konto wurde aktuell nur ein beschreibbares Adressbuch gefunden. Lege in Nextcloud ein zweites Adressbuch (z. B. Arbeit oder Verein) an, um Kontakte per Regel aufzuteilen.'
                : 'Du befindest dich im Demo-/Offline-Modus. Verbinde dein Nextcloud-Konto unter „Einstellungen“, um Kontakte live zwischen mehreren Adressbüchern zu verschieben.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--m3-on-surface-variant)] mb-1.5">Regel nach</label>
                <M3Select
                  ariaLabel="Verschieberegel"
                  value={matchBy}
                  onChange={(v) => setMatchBy(v as 'category' | 'organization' | 'domain')}
                  options={[
                    { value: 'category', label: 'Kategorie / Gruppe' },
                    { value: 'organization', label: 'Organisation' },
                    { value: 'domain', label: 'E-Mail-Domain' },
                  ]}
                  variant="filled"
                />
              </div>
              <div>
                <label htmlFor="split-query" className="block text-xs font-semibold text-[var(--m3-on-surface-variant)] mb-1.5">
                  Suchwert
                </label>
                <input
                  id="split-query"
                  type="text"
                  value={splitQuery}
                  onChange={(e) => setSplitQuery(e.target.value)}
                  placeholder="z. B. Arbeit oder nordlicht.de"
                  className="w-full rounded-2xl bg-[var(--m3-surface-container-lowest)] border border-[var(--m3-outline-variant)] px-4 py-2.5 text-sm text-[var(--m3-on-surface)] focus:border-[var(--m3-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--m3-on-surface-variant)] mb-1.5">Ziel-Adressbuch</label>
                <M3Select
                  ariaLabel="Ziel-Adressbuch wählen"
                  value={targetBookUrl}
                  onChange={setTargetBookUrl}
                  options={writableBooks.map((b) => ({ value: b.url, label: b.displayName }))}
                  variant="filled"
                />
              </div>
            </div>
          )}
        </div>

        {connected && writableBooks.length >= 2 && (
          <DryRunDiffPanel
            previews={splitPreviews}
            dryRunEnabled={dryRunEnabled}
            actionLabel={`Backup & ${splitPreviews.length} verschieben`}
            onApply={(sel) => onApplyMoves('Adressbuch-Splitter', sel)}
            emptyDescription="Keine Kontakte außerhalb des Ziel-Adressbuchs entsprechen der Regel."
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 flex items-start gap-3">
        <Tags className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
        <div>
          <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Kategorien- & Gruppen-Hygiene</h2>
          <p className="text-sm text-[var(--m3-on-surface-variant)] tabular-nums">
            {groupStats?.counts.length || 0} Gruppen geprüft · {groupStats?.unusedGroups.length || 0} unbenutzt · {groupStats?.typoPairs.length || 0} ähnliche Paare · {groupStats?.unassignedContactsCount || 0} Kontakte ohne Gruppe
          </p>
        </div>
      </div>

      {groupStats && groupStats.typoPairs.length > 0 && (
        <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--m3-on-surface)]">Mögliche Tippfehler bei Gruppennamen</h3>
          <div className="space-y-2">
            {groupStats.typoPairs.map((pair) => {
              const target = pair.countA >= pair.countB ? pair.a : pair.b;
              const source = pair.countA >= pair.countB ? pair.b : pair.a;
              return (
                <div
                  key={`${pair.a}-${pair.b}`}
                  className="rounded-2xl bg-[var(--m3-surface-container-lowest)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <span className="font-semibold text-[var(--m3-on-surface)]">{source}</span>
                    <span className="mx-2 text-[var(--m3-on-surface-variant)]">→</span>
                    <span className="font-semibold text-[var(--m3-primary)]">{target}</span>
                    <span className="ml-2 text-xs text-[var(--m3-on-surface-variant)] tabular-nums">
                      ({pair.countA} vs. {pair.countB} Kontakte)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyChanges('Gruppen zusammenführen', buildGroupMergeChanges(contacts, source, target))}
                    className="rounded-full bg-[var(--m3-primary-container)] px-3.5 py-1.5 text-xs font-semibold text-[var(--m3-on-primary-container)] hover:opacity-90 cursor-pointer"
                  >
                    Zusammenführen
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {groupStats && groupStats.unusedGroups.length > 0 && (
        <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--m3-on-surface)]">Unbenutzte Gruppen ({groupStats.unusedGroups.length})</h3>
            <p className="text-xs text-[var(--m3-on-surface-variant)] mt-0.5">
              {groupStats.unusedGroups.join(', ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onDeleteUnusedGroups(groupStats.unusedGroups)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-error-container)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-error-container)] hover:opacity-90 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Unbenutzte entfernen
          </button>
        </section>
      )}

      <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-4">
        <h3 className="text-sm font-bold text-[var(--m3-on-surface)]">Gruppen automatisch zuweisen</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <M3Select
            ariaLabel="Kriterium"
            value={assignMatchBy}
            onChange={(v) => setAssignMatchBy(v as 'domain' | 'organization')}
            options={[
              { value: 'domain', label: 'E-Mail-Domain' },
              { value: 'organization', label: 'Organisation' },
            ]}
            variant="filled"
          />
          <input
            type="text"
            value={assignQuery}
            onChange={(e) => setAssignQuery(e.target.value)}
            placeholder="z. B. nordlicht.example"
            aria-label="Domain oder Organisation"
            className="w-full rounded-2xl bg-[var(--m3-surface-container-lowest)] border border-[var(--m3-outline-variant)] px-4 py-2.5 text-sm text-[var(--m3-on-surface)] focus:border-[var(--m3-primary)] focus:outline-none"
          />
          <M3Select
            ariaLabel="Ziel-Gruppe"
            value={assignGroup}
            onChange={setAssignGroup}
            options={groups.map((g) => ({ value: g.name, label: g.name }))}
            variant="filled"
          />
        </div>
        {assignQuery.trim() && (
          <DryRunDiffPanel
            previews={assignPreviews}
            dryRunEnabled={dryRunEnabled}
            onApply={(sel) => onApplyChanges('Gruppen-Zuweisung', sel)}
            emptyDescription="Alle passenden Kontakte sind bereits in dieser Gruppe."
          />
        )}
      </section>
    </div>
  );
};
