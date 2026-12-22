import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderSync,
  Ghost,
  GitMerge,
  History,
  Inbox,
  ListChecks,
  Phone,
  Replace,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tags,
  UserCheck,
} from 'lucide-react';
import type {
  AddressbookInfo,
  AppSettings,
  BackupSnapshot,
  Contact,
  ContactGroup,
  DuplicatePair,
  ToolChangePreview,
  ToolId,
} from '../../types/contacts';
import {
  analyzeClientCompatibility,
  analyzeGroups,
  analyzePhotos,
  buildAddressDateChanges,
  buildNameHygieneChanges,
  buildPhoneNormalizationChanges,
  buildVCardCleanupChanges,
  findZombieContacts,
  scanCompleteness,
} from '../../lib/toolsEngine';
import { M3Switch } from '../m3';
import { DuplicatesView } from '../DuplicatesView';
import { HygieneToolView } from './HygieneToolView';
import { BulkEditToolView } from './BulkEditToolView';
import { EnrichmentToolView } from './EnrichmentToolView';
import { DiagnosticsToolView } from './DiagnosticsToolView';
import { MapperReportToolView } from './MapperReportToolView';

interface ToolsHubViewProps {
  contacts: Contact[];
  groups: ContactGroup[];
  duplicates: DuplicatePair[];
  dismissedDuplicateCount: number;
  backups: BackupSnapshot[];
  addressbooks: AddressbookInfo[];
  connected: boolean;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onMergePair: (pair: DuplicatePair) => void;
  onDismissPair: (pairId: string) => void;
  onMergeAllDuplicates: () => void;
  onResetDismissedDuplicates: () => void;
  onApplyChanges: (label: string, previews: ToolChangePreview[]) => void;
  onApplyMoves: (label: string, moves: ToolChangePreview[]) => void;
  onDeleteUnusedGroups: (names: string[]) => void;
  onRestoreBackup: (snapshot: BackupSnapshot) => void;
  onImportContacts: (newContacts: Contact[], label: string) => void;
  onOpenContact: (uid: string) => void;
  onImportFromReadOnlyBook?: (sourceBookUrl: string, targetBookUrl: string) => Promise<void>;
}

interface HubToolCard {
  id: ToolId;
  title: string;
  description: string;
  metric: string;
  hasAttention?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

type HubCategoryId = 'cleanup' | 'bulk' | 'enrich' | 'diagnose' | 'io';
type HubFilter = 'all' | 'cleanup' | 'bulk' | 'diagnose' | 'io';

interface HubCategory {
  id: HubCategoryId;
  title: string;
  tools: HubToolCard[];
}

const FILTER_OPTIONS: Array<{ id: HubFilter; label: string }> = [
  { id: 'all', label: 'Alle' },
  { id: 'cleanup', label: 'Bereinigen' },
  { id: 'bulk', label: 'Massenänderungen' },
  { id: 'diagnose', label: 'Diagnose' },
  { id: 'io', label: 'Import/Export' },
];

const SECONDARY_CATEGORIES = new Set<HubCategoryId>(['diagnose', 'io']);

export const ToolsHubView: React.FC<ToolsHubViewProps> = ({
  contacts,
  groups,
  duplicates,
  dismissedDuplicateCount,
  backups,
  addressbooks,
  connected,
  settings,
  onUpdateSettings,
  onMergePair,
  onDismissPair,
  onMergeAllDuplicates,
  onResetDismissedDuplicates,
  onApplyChanges,
  onApplyMoves,
  onDeleteUnusedGroups,
  onRestoreBackup,
  onImportContacts,
  onOpenContact,
  onImportFromReadOnlyBook,
}) => {
  const [activeTool, setActiveTool] = useState<ToolId | null>(null);
  const [navDir, setNavDir] = useState<'forward' | 'back'>('forward');
  const [activeFilter, setActiveFilter] = useState<HubFilter>('all');
  const [showMoreTools, setShowMoreTools] = useState(false);

  const countryCode = settings.defaultCountryCode || '+49';
  const dryRunEnabled = settings.dryRunEnabled !== false;

  const metrics = useMemo(() => {
    const phone = buildPhoneNormalizationChanges(contacts, countryCode);
    const name = buildNameHygieneChanges(contacts, { fixCasing: true });
    const addrDate = buildAddressDateChanges(contacts);
    const vcard = buildVCardCleanupChanges(contacts, {
      targetVersion: '4.0',
      removeJunkXProps: true,
      removeEmptyFields: true,
    });
    const grp = analyzeGroups(contacts, groups);
    const comp = scanCompleteness(contacts);
    const photos = analyzePhotos(contacts);
    const compat = analyzeClientCompatibility(contacts);
    const zombies = findZombieContacts(contacts);

    const totalFindings =
      duplicates.length +
      phone.previews.length +
      phone.invalidEntries.length +
      name.previews.length +
      name.orgInPersonCandidates.length +
      addrDate.warnings.length +
      zombies.length +
      photos.oversized.length +
      photos.broken.length +
      compat.length +
      grp.typoPairs.length;

    return {
      phoneFixes: phone.previews.length + phone.invalidEntries.length,
      nameFixes: name.previews.length + name.orgInPersonCandidates.length + name.swappedCandidates.length,
      addrDateFixes: addrDate.previews.length + addrDate.warnings.length,
      vcardFixes: vcard.length,
      groupIssues: grp.unusedGroups.length + grp.typoPairs.length,
      incompleteCount: comp.length,
      photoIssues: photos.oversized.length + photos.broken.length,
      compatCount: compat.length,
      zombieCount: zombies.length,
      totalFindings,
    };
  }, [contacts, groups, duplicates.length, countryCode]);

  const categories: HubCategory[] = useMemo(
    () => [
      {
        id: 'cleanup',
        title: 'Duplikate & Datenhygiene',
        tools: [
          {
            id: 'duplicates',
            title: 'Duplikate finden',
            description: 'E-Mail, Telefon & Namen zusammenführen',
            metric: duplicates.length === 0 ? 'Sauber' : `${duplicates.length} Paare`,
            hasAttention: duplicates.length > 0,
            icon: GitMerge,
          },
          {
            id: 'phone-normalize',
            title: 'Telefonnummern (E.164)',
            description: `Lokale Nummern auf ${countryCode} formatieren`,
            metric: metrics.phoneFixes === 0 ? 'Sauber' : `${metrics.phoneFixes} offen`,
            hasAttention: metrics.phoneFixes > 0,
            icon: Phone,
          },
          {
            id: 'name-hygiene',
            title: 'Namen & Schreibweise',
            description: 'Schreibweise & Firmenfelder korrigieren',
            metric: metrics.nameFixes === 0 ? 'Sauber' : `${metrics.nameFixes} Hinweise`,
            hasAttention: metrics.nameFixes > 0,
            icon: UserCheck,
          },
          {
            id: 'address-date',
            title: 'Adressen & Geburtstage',
            description: 'PLZ, Länder & Geburtsdaten prüfen',
            metric: metrics.addrDateFixes === 0 ? 'Sauber' : `${metrics.addrDateFixes} Hinweise`,
            hasAttention: metrics.addrDateFixes > 0,
            icon: Calendar,
          },
          {
            id: 'vcard-cleanup',
            title: 'vCard-Bereinigung',
            description: 'vCard 4.0 & X-Properties aufräumen',
            metric: metrics.vcardFixes === 0 ? 'Aktuell' : `${metrics.vcardFixes} optimierbar`,
            hasAttention: false,
            icon: FileCode2,
          },
        ],
      },
      {
        id: 'bulk',
        title: 'Massenbearbeitung & Adressbücher',
        tools: [
          {
            id: 'bulk-edit',
            title: 'Bulk-Edit & Regex',
            description: 'Felder suchen & massenhaft ersetzen',
            metric: `${contacts.length} durchsuchbar`,
            icon: Replace,
          },
          {
            id: 'addressbook-split',
            title: 'Adressbuch-Splitter',
            description: 'Kontakte regelbasiert verschieben',
            metric: `${addressbooks.filter((b) => !b.readOnly).length} beschreibbar`,
            icon: FolderSync,
          },
          {
            id: 'group-hygiene',
            title: 'Gruppen & Kategorien',
            description: 'Tags aufräumen & automatisch zuweisen',
            metric: metrics.groupIssues === 0 ? `${groups.length} gepflegt` : `${metrics.groupIssues} Hinweise`,
            hasAttention: metrics.groupIssues > 0,
            icon: Tags,
          },
        ],
      },
      {
        id: 'enrich',
        title: 'Datenabgleich & Anreicherung',
        tools: [
          {
            id: 'snapshot-diff',
            title: 'Snapshot- & Diff-Vergleich',
            description: 'Mit Backups vergleichen & zurückrollen',
            metric: `${backups.length} Snapshots`,
            icon: History,
          },
          {
            id: 'completeness',
            title: 'Feld-Lücken-Scanner',
            description: 'Fehlende Kontaktdaten finden',
            metric: `${metrics.incompleteCount} unvollständig`,
            hasAttention: metrics.incompleteCount > 0,
            icon: ListChecks,
          },
          {
            id: 'photo-manager',
            title: 'Kontaktfoto-Manager',
            description: 'Avatare prüfen & komprimieren',
            metric: metrics.photoIssues === 0 ? 'Optimal' : `${metrics.photoIssues} auffällig`,
            hasAttention: metrics.photoIssues > 0,
            icon: Camera,
          },
        ],
      },
      {
        id: 'diagnose',
        title: 'Sync- & Client-Diagnose',
        tools: [
          {
            id: 'client-compat',
            title: 'Client-Kompatibilität',
            description: 'Verluste auf Mobil & Desktop vermeiden',
            metric: metrics.compatCount === 0 ? 'Kompatibel' : `${metrics.compatCount} Hinweise`,
            hasAttention: metrics.compatCount > 0,
            icon: ShieldAlert,
          },
          {
            id: 'zombies',
            title: 'Zombie-Kontakte',
            description: 'Leere Einträge aufspüren',
            metric: metrics.zombieCount === 0 ? 'Keine' : `${metrics.zombieCount} gefunden`,
            hasAttention: metrics.zombieCount > 0,
            icon: Ghost,
          },
          {
            id: 'recently-contacted',
            title: 'System-Adressbücher',
            description: 'Kontakte aus Systembüchern übernehmen',
            metric: connected ? `${addressbooks.filter((b) => b.readOnly || b.isSystemBook).length} verbunden` : 'Demo-Modus',
            icon: Inbox,
          },
        ],
      },
      {
        id: 'io',
        title: 'Import, Export & Berichte',
        tools: [
          {
            id: 'csv-mapper',
            title: 'CSV- & JSON-Mapper',
            description: 'Spalten zuordnen & Vorschau importieren',
            metric: 'Interaktiv',
            icon: FileSpreadsheet,
          },
          {
            id: 'hygiene-report',
            title: 'Hygiene-Bericht',
            description: 'Prüfbericht als Markdown oder JSON',
            metric: `${metrics.totalFindings} Punkte`,
            hasAttention: metrics.totalFindings > 0,
            icon: FileText,
          },
        ],
      },
    ],
    [duplicates.length, countryCode, metrics, contacts.length, addressbooks, groups.length, backups.length, connected]
  );

  const allTools = useMemo(() => categories.flatMap((cat) => cat.tools), [categories]);
  const attentionTools = useMemo(
    () => allTools.filter((t) => t.hasAttention).slice(0, 4),
    [allTools]
  );
  const totalActionable = allTools.filter((t) => t.hasAttention).length;
  const secondaryCount = categories
    .filter((cat) => SECONDARY_CATEGORIES.has(cat.id))
    .reduce((sum, cat) => sum + cat.tools.length, 0);

  const visibleCategories = useMemo(() => {
    if (activeFilter === 'all') {
      return categories.filter((cat) => !SECONDARY_CATEGORIES.has(cat.id));
    }
    if (activeFilter === 'cleanup') {
      return categories.filter((cat) => cat.id === 'cleanup' || cat.id === 'enrich');
    }
    return categories.filter((cat) => cat.id === activeFilter);
  }, [activeFilter, categories]);

  const secondaryCategories = useMemo(
    () => categories.filter((cat) => SECONDARY_CATEGORIES.has(cat.id)),
    [categories]
  );

  const openTool = (id: ToolId) => {
    setNavDir('forward');
    setActiveTool(id);
  };

  const backToHub = () => {
    setNavDir('back');
    setActiveTool(null);
  };

  if (activeTool) {
    return (
      <div className="mx-auto max-w-5xl px-5 py-6 md:px-8 md:py-8 space-y-5 m3-detail-push">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={backToHub}
            className="m3-transition inline-flex items-center gap-2 rounded-full bg-[var(--m3-surface-container)] px-4 py-2 text-sm font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Tools
          </button>

          <div className="flex items-center gap-3 text-xs text-[var(--m3-on-surface-variant)]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[var(--m3-success)]" />
              Auto-Backup aktiv
            </span>
            <M3Switch
              inline
              checked={dryRunEnabled}
              onChange={(val) => onUpdateSettings({ dryRunEnabled: val })}
              label="Dry-Run"
              ariaLabel="Dry-Run Diff vor dem Speichern anzeigen"
            />
          </div>
        </div>

        {activeTool === 'duplicates' ? (
          <div className="-mx-5 md:-mx-8 -my-4">
            <DuplicatesView
              contacts={contacts}
              duplicates={duplicates}
              dismissedCount={dismissedDuplicateCount}
              onMergePair={onMergePair}
              onDismissPair={onDismissPair}
              onMergeAll={onMergeAllDuplicates}
              onResetDismissed={onResetDismissedDuplicates}
            />
          </div>
        ) : activeTool === 'phone-normalize' ||
          activeTool === 'name-hygiene' ||
          activeTool === 'address-date' ||
          activeTool === 'vcard-cleanup' ? (
          <HygieneToolView
            toolId={activeTool}
            contacts={contacts}
            settings={settings}
            dryRunEnabled={dryRunEnabled}
            onUpdateSettings={onUpdateSettings}
            onApplyChanges={onApplyChanges}
            onOpenContact={onOpenContact}
          />
        ) : activeTool === 'bulk-edit' ||
          activeTool === 'addressbook-split' ||
          activeTool === 'group-hygiene' ? (
          <BulkEditToolView
            toolId={activeTool}
            contacts={contacts}
            groups={groups}
            addressbooks={addressbooks}
            connected={connected}
            dryRunEnabled={dryRunEnabled}
            onApplyChanges={onApplyChanges}
            onApplyMoves={onApplyMoves}
            onDeleteUnusedGroups={onDeleteUnusedGroups}
          />
        ) : activeTool === 'snapshot-diff' ||
          activeTool === 'completeness' ||
          activeTool === 'photo-manager' ? (
          <EnrichmentToolView
            toolId={activeTool}
            contacts={contacts}
            backups={backups}
            onRestoreBackup={onRestoreBackup}
            onApplyChanges={onApplyChanges}
            onOpenContact={onOpenContact}
          />
        ) : activeTool === 'client-compat' ||
          activeTool === 'zombies' ||
          activeTool === 'recently-contacted' ? (
          <DiagnosticsToolView
            toolId={activeTool}
            contacts={contacts}
            addressbooks={addressbooks}
            connected={connected}
            dryRunEnabled={dryRunEnabled}
            onApplyChanges={onApplyChanges}
            onOpenContact={onOpenContact}
            onImportFromReadOnlyBook={onImportFromReadOnlyBook}
          />
        ) : (
          <MapperReportToolView
            toolId={activeTool}
            contacts={contacts}
            groups={groups}
            duplicates={duplicates}
            defaultCountryCode={countryCode}
            onImportContacts={onImportContacts}
          />
        )}
      </div>
    );
  }

  const renderToolCard = (tool: HubToolCard) => {
    const Icon = tool.icon;
    return (
      <button
        key={tool.id}
        type="button"
        onClick={() => openTool(tool.id)}
        className="m3-transition group flex items-center gap-3.5 rounded-2xl bg-[var(--m3-surface-container-low)] hover:bg-[var(--m3-surface-container)] px-4 py-3.5 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--m3-primary)]"
      >
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
            tool.hasAttention
              ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
              : 'bg-[var(--m3-surface-container-high)] text-[var(--m3-on-surface-variant)]'
          }`}
        >
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-bold text-[var(--m3-on-surface)]">{tool.title}</h3>
          <p className="truncate text-xs text-[var(--m3-on-surface-variant)]">{tool.description}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[0.7rem] font-semibold tabular-nums ${
            tool.hasAttention
              ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
              : 'bg-[var(--m3-surface-container-high)] text-[var(--m3-on-surface-variant)]'
          }`}
        >
          {tool.metric}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--m3-on-surface-variant)] transition-transform group-hover:translate-x-0.5" />
      </button>
    );
  };

  return (
    <div
      className={`mx-auto max-w-6xl px-5 py-6 md:px-8 md:py-8 space-y-6 ${
        navDir === 'back' ? 'm3-nav-backward' : 'm3-nav-forward'
      }`}
    >
      <header className="space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-[var(--m3-on-surface)]">
              Tools &amp; Datenhygiene
            </h1>
            <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)] tabular-nums">
              {contacts.length} Kontakte · {groups.length} Gruppen · {metrics.totalFindings}{' '}
              {metrics.totalFindings === 1 ? 'Hinweis' : 'Hinweise'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--m3-on-surface-variant)]">
            <span
              className="inline-flex items-center gap-1.5"
              title="Automatisches Backup vor jedem Speichervorgang"
            >
              <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--m3-success)]" />
              Auto-Backup
            </span>
            <M3Switch
              inline
              checked={dryRunEnabled}
              onChange={(val) => onUpdateSettings({ dryRunEnabled: val })}
              label="Dry-Run Diff"
              ariaLabel="Dry-Run Diff Vorschau vor Änderungen aktivieren"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tools filtern">
          {FILTER_OPTIONS.map((option) => {
            const active = activeFilter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setActiveFilter(option.id)}
                aria-pressed={active}
                className={`m3-transition rounded-full px-4 py-2 text-xs font-semibold cursor-pointer ${
                  active
                    ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)]'
                    : 'bg-[var(--m3-surface-container-low)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </header>

      {activeFilter === 'all' && (
        <section
          aria-labelledby="next-steps-heading"
          className="rounded-3xl bg-[var(--m3-surface-container-low)] p-4 md:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="next-steps-heading"
              className="inline-flex items-center gap-2 text-sm font-bold text-[var(--m3-on-surface)]"
            >
              <Sparkles className="h-4 w-4 text-[var(--m3-primary)]" />
              Empfohlen · Nächste Schritte
            </h2>
            <span className="text-xs text-[var(--m3-on-surface-variant)]">
              {totalActionable > 0
                ? `${totalActionable} ${totalActionable === 1 ? 'Bereich' : 'Bereiche'} mit Handlungsbedarf`
                : 'Alles sauber'}
            </span>
          </div>

          {attentionTools.length > 0 ? (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {attentionTools.map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={`recommended-${tool.id}`}
                    type="button"
                    onClick={() => openTool(tool.id)}
                    className="m3-transition group flex items-center gap-3 rounded-2xl bg-[var(--m3-surface-container-lowest)] hover:bg-[var(--m3-surface-container)] px-3.5 py-2.5 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--m3-primary)]"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-[var(--m3-on-surface)]">
                        {tool.title}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-[var(--m3-primary-container)] px-2.5 py-1 text-[0.7rem] font-semibold tabular-nums text-[var(--m3-on-primary-container)]">
                      {tool.metric}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--m3-on-surface-variant)] transition-transform group-hover:translate-x-0.5" />
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[var(--m3-on-surface-variant)]">
              Keine offenen Punkte – deine Kontakte sind sauber und vollständig.
            </p>
          )}
        </section>
      )}

      {activeFilter === 'all' && (
        <div className="space-y-6">
          {visibleCategories.map((cat) => (
            <section key={cat.id} aria-labelledby={`cat-${cat.id}`} className="space-y-2.5">
              <h2
                id={`cat-${cat.id}`}
                className="text-sm font-bold tracking-tight text-[var(--m3-on-surface)]"
              >
                {cat.title}
              </h2>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {cat.tools.map(renderToolCard)}
              </div>
            </section>
          ))}

          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowMoreTools((v) => !v)}
              aria-expanded={showMoreTools}
              className="m3-transition flex w-full items-center justify-between gap-3 rounded-2xl bg-[var(--m3-surface-container-low)] px-4 py-3 text-left text-sm font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container)] cursor-pointer"
            >
              <span>
                Weitere Tools
                <span className="ml-2 text-xs font-normal text-[var(--m3-on-surface-variant)]">
                  Diagnose, Import &amp; Berichte · {secondaryCount}
                </span>
              </span>
              {showMoreTools ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-[var(--m3-on-surface-variant)]" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-[var(--m3-on-surface-variant)]" />
              )}
            </button>

            {showMoreTools && (
              <div className="mt-5 space-y-6">
                {secondaryCategories.map((cat) => (
                  <section key={cat.id} aria-labelledby={`cat-${cat.id}`} className="space-y-2.5">
                    <h2
                      id={`cat-${cat.id}`}
                      className="text-sm font-bold tracking-tight text-[var(--m3-on-surface)]"
                    >
                      {cat.title}
                    </h2>
                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                      {cat.tools.map(renderToolCard)}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeFilter !== 'all' && (
        <div className="space-y-6">
          {visibleCategories.map((cat) => (
            <section key={cat.id} aria-labelledby={`cat-${cat.id}`} className="space-y-2.5">
              <h2
                id={`cat-${cat.id}`}
                className="text-sm font-bold tracking-tight text-[var(--m3-on-surface)]"
              >
                {cat.title}
              </h2>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {cat.tools.map(renderToolCard)}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
