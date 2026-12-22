import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  ChevronRight,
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

interface HubCategory {
  title: string;
  subtitle: string;
  tools: HubToolCard[];
}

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
        title: 'Duplikate & Datenhygiene',
        subtitle: 'Linter und automatische Formatierung für saubere vCards',
        tools: [
          {
            id: 'duplicates',
            title: 'Duplikate finden',
            description: 'Abgleich über E-Mail, Rufnummer und Namensähnlichkeit mit Merge.',
            metric: duplicates.length === 0 ? 'Sauber' : `${duplicates.length} Paare`,
            hasAttention: duplicates.length > 0,
            icon: GitMerge,
          },
          {
            id: 'phone-normalize',
            title: 'Telefonnummern (E.164)',
            description: `Normalisiert lokale Nummern auf ${countryCode} und erkennt fehlerhafte Einträge.`,
            metric: metrics.phoneFixes === 0 ? 'Sauber' : `${metrics.phoneFixes} offen`,
            hasAttention: metrics.phoneFixes > 0,
            icon: Phone,
          },
          {
            id: 'name-hygiene',
            title: 'Namen & Schreibweise',
            description: 'Korrigiert Groß-/Kleinschreibung, Partikel, Komma-Namen und Firmenfelder.',
            metric: metrics.nameFixes === 0 ? 'Sauber' : `${metrics.nameFixes} Hinweise`,
            hasAttention: metrics.nameFixes > 0,
            icon: UserCheck,
          },
          {
            id: 'address-date',
            title: 'Adressen & Geburtstage',
            description: 'Prüft DACH-PLZ, Länderkürzel und Platzhalter-Jahre (1900/1970).',
            metric: metrics.addrDateFixes === 0 ? 'Sauber' : `${metrics.addrDateFixes} Hinweise`,
            hasAttention: metrics.addrDateFixes > 0,
            icon: Calendar,
          },
          {
            id: 'vcard-cleanup',
            title: 'vCard-Bereinigung',
            description: 'Version 3.0 ↔ 4.0, leere Felder und Hersteller-X-Properties aufräumen.',
            metric: metrics.vcardFixes === 0 ? 'Aktuell' : `${metrics.vcardFixes} optimierbar`,
            hasAttention: false,
            icon: FileCode2,
          },
        ],
      },
      {
        title: 'Massenbearbeitung & Adressbücher',
        subtitle: 'Regelbasierte Änderungen über viele Kontakte hinweg',
        tools: [
          {
            id: 'bulk-edit',
            title: 'Bulk-Edit & Regex',
            description: 'Domain-Wechsel, Präfixe/Suffixe sowie sicheres Suchen & Ersetzen.',
            metric: `${contacts.length} durchsuchbar`,
            icon: Replace,
          },
          {
            id: 'addressbook-split',
            title: 'Adressbuch-Splitter',
            description: 'Kontakte nach Kategorie, Organisation oder Domain verschieben.',
            metric: `${addressbooks.filter((b) => !b.readOnly).length} beschreibbar`,
            icon: FolderSync,
          },
          {
            id: 'group-hygiene',
            title: 'Gruppen & Kategorien',
            description: 'Verwaiste Tags, Tippfehler-Merges und automatische Zuweisung.',
            metric: metrics.groupIssues === 0 ? `${groups.length} gepflegt` : `${metrics.groupIssues} Hinweise`,
            hasAttention: metrics.groupIssues > 0,
            icon: Tags,
          },
        ],
      },
      {
        title: 'Datenabgleich & Anreicherung',
        subtitle: 'Änderungen vergleichen, Lücken schließen und Fotos pflegen',
        tools: [
          {
            id: 'snapshot-diff',
            title: 'Snapshot- & Diff-Vergleich',
            description: 'Vergleicht den aktuellen Stand mit Backups inklusive Ein-Klick-Rollback.',
            metric: `${backups.length} Snapshots`,
            icon: History,
          },
          {
            id: 'completeness',
            title: 'Feld-Lücken-Scanner',
            description: 'Zeigt Kontakte ohne Telefon, E-Mail, Adresse oder Geburtstag.',
            metric: `${metrics.incompleteCount} unvollständig`,
            icon: ListChecks,
          },
          {
            id: 'photo-manager',
            title: 'Kontaktfoto-Manager',
            description: 'Erkennt zu große oder beschädigte Avatare und komprimiert auf 512px.',
            metric: metrics.photoIssues === 0 ? 'Optimal' : `${metrics.photoIssues} auffällig`,
            hasAttention: metrics.photoIssues > 0,
            icon: Camera,
          },
        ],
      },
      {
        title: 'Sync- & Client-Diagnose',
        subtitle: 'Kompatibilität mit Smartphone und Desktop sicherstellen',
        tools: [
          {
            id: 'client-compat',
            title: 'Client-Kompatibilität',
            description: 'Warnt vor Verlusten zwischen Thunderbird, Android/DAVx⁵ und iOS.',
            metric: metrics.compatCount === 0 ? 'Kompatibel' : `${metrics.compatCount} Hinweise`,
            hasAttention: metrics.compatCount > 0,
            icon: ShieldAlert,
          },
          {
            id: 'zombies',
            title: 'Zombie-Kontakte',
            description: 'Leere Einträge ohne Name, E-Mail oder Telefonnummer aufspüren.',
            metric: metrics.zombieCount === 0 ? 'Keine' : `${metrics.zombieCount} gefunden`,
            hasAttention: metrics.zombieCount > 0,
            icon: Ghost,
          },
          {
            id: 'recently-contacted',
            title: 'System-Adressbücher',
            description: 'Kontakte aus Read-Only- oder „Zuletzt kontaktiert“-Büchern übernehmen.',
            metric: connected ? `${addressbooks.filter((b) => b.readOnly || b.isSystemBook).length} verbunden` : 'Demo-Modus',
            icon: Inbox,
          },
        ],
      },
      {
        title: 'Import, Export & Berichte',
        subtitle: 'Strukturierte Datenübernahme und auswertbare Protokolle',
        tools: [
          {
            id: 'csv-mapper',
            title: 'CSV- & JSON-Mapper',
            description: 'Beliebige Spalten interaktiv zuordnen und mit Vorschau importieren.',
            metric: 'Interaktiv',
            icon: FileSpreadsheet,
          },
          {
            id: 'hygiene-report',
            title: 'Hygiene-Bericht',
            description: 'Auswertbare Übersicht als Markdown, JSON oder Druckansicht.',
            metric: `${metrics.totalFindings} Punkte`,
            hasAttention: metrics.totalFindings > 0,
            icon: FileText,
          },
        ],
      },
    ],
    [duplicates.length, countryCode, metrics, contacts.length, addressbooks, groups.length, backups.length, connected]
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

  return (
    <div
      className={`mx-auto max-w-6xl px-5 py-6 md:px-8 md:py-8 space-y-8 ${
        navDir === 'back' ? 'm3-nav-backward' : 'm3-nav-forward'
      }`}
    >
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-5">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-[var(--m3-on-surface)]">
            Tools &amp; Datenhygiene
          </h1>
          <p className="mt-1.5 text-sm text-[var(--m3-on-surface-variant)] tabular-nums">
            {contacts.length} Kontakte · {groups.length} Gruppen · {metrics.totalFindings}{' '}
            {metrics.totalFindings === 1 ? 'Hinweis' : 'Hinweise'} erkannt
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-3xl bg-[var(--m3-surface-container-low)] px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs text-[var(--m3-on-surface-variant)]">
            <ShieldCheck className="h-4 w-4 text-[var(--m3-success)] shrink-0" />
            <span>Automatisches Backup vor jedem Speichervorgang</span>
          </div>
          <div className="h-px sm:h-5 sm:w-px bg-[var(--m3-outline-variant)]/50" aria-hidden="true" />
          <M3Switch
            inline
            checked={dryRunEnabled}
            onChange={(val) => onUpdateSettings({ dryRunEnabled: val })}
            label="Dry-Run Diff"
            ariaLabel="Dry-Run Diff Vorschau vor Änderungen aktivieren"
          />
        </div>
      </header>

      <div className="space-y-8">
        {categories.map((cat) => (
          <section key={cat.title} className="space-y-3.5">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-[var(--m3-on-surface)]">{cat.title}</h2>
              <p className="text-xs text-[var(--m3-on-surface-variant)]">{cat.subtitle}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {cat.tools.map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => openTool(tool.id)}
                    className="m3-transition group rounded-3xl bg-[var(--m3-surface-container-low)] hover:bg-[var(--m3-surface-container)] p-5 text-left flex flex-col justify-between gap-4 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--m3-primary)]"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="h-10 w-10 rounded-2xl bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] flex items-center justify-center shrink-0">
                          <Icon className="h-5 w-5" />
                        </div>
                        <ChevronRight className="h-4 w-4 text-[var(--m3-on-surface-variant)] transition-transform group-hover:translate-x-0.5 shrink-0 mt-1" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-[var(--m3-on-surface)]">{tool.title}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--m3-on-surface-variant)]">
                          {tool.description}
                        </p>
                      </div>
                    </div>

                    <div
                      className={`text-xs font-semibold tabular-nums ${
                        tool.hasAttention ? 'text-[var(--m3-primary)]' : 'text-[var(--m3-on-surface-variant)]'
                      }`}
                    >
                      {tool.metric}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};
