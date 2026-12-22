import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calendar, FileCode2, Phone, UserCheck } from 'lucide-react';
import type { AppSettings, Contact, ToolChangePreview } from '../../types/contacts';
import {
  COUNTRY_CODES,
  buildAddressDateChanges,
  buildNameHygieneChanges,
  buildPhoneNormalizationChanges,
  buildVCardCleanupChanges,
} from '../../lib/toolsEngine';
import { M3Select, M3Switch } from '../m3';
import { DryRunDiffPanel } from './DryRunDiffPanel';

interface HygieneToolViewProps {
  toolId: 'phone-normalize' | 'name-hygiene' | 'address-date' | 'vcard-cleanup';
  contacts: Contact[];
  settings: AppSettings;
  dryRunEnabled: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onApplyChanges: (label: string, previews: ToolChangePreview[]) => void;
  onOpenContact: (uid: string) => void;
}

export const HygieneToolView: React.FC<HygieneToolViewProps> = ({
  toolId,
  contacts,
  settings,
  dryRunEnabled,
  onUpdateSettings,
  onApplyChanges,
  onOpenContact,
}) => {
  const countryCode = settings.defaultCountryCode || '+49';

  // Name hygiene toggles
  const [fixCasing, setFixCasing] = useState(true);
  const [fixOrgFields, setFixOrgFields] = useState(true);
  const [fixSwapped, setFixSwapped] = useState(true);

  // vCard cleanup options
  const [targetVersion, setTargetVersion] = useState<'keep' | '3.0' | '4.0'>('4.0');
  const [removeJunkXProps, setRemoveJunkXProps] = useState(true);
  const [removeEmptyFields, setRemoveEmptyFields] = useState(true);

  const phoneScan = useMemo(
    () => (toolId === 'phone-normalize' ? buildPhoneNormalizationChanges(contacts, countryCode) : null),
    [toolId, contacts, countryCode]
  );

  const nameScan = useMemo(
    () =>
      toolId === 'name-hygiene'
        ? buildNameHygieneChanges(contacts, { fixCasing, fixOrgFields, fixSwapped })
        : null,
    [toolId, contacts, fixCasing, fixOrgFields, fixSwapped]
  );

  const addrDateScan = useMemo(
    () => (toolId === 'address-date' ? buildAddressDateChanges(contacts) : null),
    [toolId, contacts]
  );

  const vcardPreviews = useMemo(
    () =>
      toolId === 'vcard-cleanup'
        ? buildVCardCleanupChanges(contacts, { targetVersion, removeJunkXProps, removeEmptyFields })
        : [],
    [toolId, contacts, targetVersion, removeJunkXProps, removeEmptyFields]
  );

  if (toolId === 'phone-normalize' && phoneScan) {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Phone className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Telefonnummern-Normalisierung (E.164)</h2>
              <p className="text-sm text-[var(--m3-on-surface-variant)]">
                Vereinheitlicht lokale Nummern, entfernt Trennzeichen und überflüssige Nullen nach der Landesvorwahl.
              </p>
            </div>
          </div>
          <div className="min-w-[200px]">
            <M3Select
              ariaLabel="Standard-Ländercode"
              value={countryCode}
              onChange={(val) => onUpdateSettings({ defaultCountryCode: val })}
              options={COUNTRY_CODES.map((cc) => ({ value: cc.value, label: cc.label }))}
              variant="filled"
            />
          </div>
        </div>

        <DryRunDiffPanel
          previews={phoneScan.previews}
          dryRunEnabled={dryRunEnabled}
          onApply={(sel) => onApplyChanges('Telefon-Normalisierung', sel)}
          emptyDescription="Alle gültigen Rufnummern liegen bereits im E.164-Format vor."
        />

        {phoneScan.invalidEntries.length > 0 && (
          <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--m3-on-surface)]">
              <AlertTriangle className="h-4 w-4 text-[var(--m3-warning)]" />
              Ungültige oder unvollständige Nummern ({phoneScan.invalidEntries.length})
            </div>
            <div className="divide-y divide-[var(--m3-outline-variant)]/40">
              {phoneScan.invalidEntries.map((inv, idx) => (
                <div key={`${inv.uid}-${idx}`} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <span className="font-semibold text-[var(--m3-on-surface)]">{inv.fullName}</span>
                    <span className="mx-1.5 text-[var(--m3-on-surface-variant)]">·</span>
                    <span className="font-mono text-xs text-[var(--m3-on-surface-variant)]">{inv.phone}</span>
                    <span className="mx-1.5 text-[var(--m3-on-surface-variant)]">·</span>
                    <span className="text-xs text-[var(--m3-warning)]">{inv.reason}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenContact(inv.uid)}
                    className="text-xs font-semibold text-[var(--m3-primary)] hover:underline cursor-pointer"
                  >
                    Kontakt öffnen
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  if (toolId === 'name-hygiene' && nameScan) {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-4">
          <div className="flex items-start gap-3">
            <UserCheck className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Namen & Groß-/Kleinschreibung</h2>
              <p className="text-sm text-[var(--m3-on-surface-variant)]">
                Korrigiert GROSS-/kleinschreibung unter Erhalt von Titeln (Dr., Prof.) und Partikeln (von, van, zu, de), erkennt vertauschte Felder und Firmen im Personenfeld.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            <M3Switch
              checked={fixCasing}
              onChange={setFixCasing}
              label="Schreibweise korrigieren"
              description="z. B. MAX MUSTER → Max Muster"
            />
            <M3Switch
              checked={fixOrgFields}
              onChange={setFixOrgFields}
              label="Firmen in Organisation"
              description="GmbH, UG, Praxis, Studio verschieben"
            />
            <M3Switch
              checked={fixSwapped}
              onChange={setFixSwapped}
              label="Komma-Namen tauschen"
              description="„Nachname, Vorname“ aufteilen"
            />
          </div>
        </div>

        <DryRunDiffPanel
          previews={nameScan.previews}
          dryRunEnabled={dryRunEnabled}
          onApply={(sel) => onApplyChanges('Namens-Hygiene', sel)}
          emptyDescription="Alle Namen sind sauber formatiert."
        />
      </div>
    );
  }

  if (toolId === 'address-date' && addrDateScan) {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 flex items-start gap-3">
          <Calendar className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
          <div>
            <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">Adress- & Datums-Validierung</h2>
            <p className="text-sm text-[var(--m3-on-surface-variant)]">
              Prüft DACH-Postleitzahlen, vereinheitlicht Länderkürzel (DE/AT/CH) und entfernt Platzhalter-Jahre (1900/1970) aus Geburtstagen.
            </p>
          </div>
        </div>

        <DryRunDiffPanel
          previews={addrDateScan.previews}
          dryRunEnabled={dryRunEnabled}
          onApply={(sel) => onApplyChanges('Adress- & Datums-Bereinigung', sel)}
          emptyDescription="Keine automatisch korrigierbaren Adress- oder Datumsfehler gefunden."
        />

        {addrDateScan.warnings.length > 0 && (
          <section className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[var(--m3-on-surface)] flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[var(--m3-warning)]" />
              Prüfhinweise ({addrDateScan.warnings.length})
            </h3>
            <div className="divide-y divide-[var(--m3-outline-variant)]/40">
              {addrDateScan.warnings.map((w, idx) => (
                <div key={`${w.uid}-${idx}`} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <span className="font-semibold text-[var(--m3-on-surface)]">{w.fullName}</span>
                    <span className="mx-1.5 text-[var(--m3-on-surface-variant)]">·</span>
                    <span className="text-xs text-[var(--m3-on-surface-variant)]">{w.field}: {w.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenContact(w.uid)}
                    className="text-xs font-semibold text-[var(--m3-primary)] hover:underline cursor-pointer"
                  >
                    Bearbeiten
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <FileCode2 className="h-5 w-5 text-[var(--m3-primary)] mt-0.5 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-[var(--m3-on-surface)]">vCard-Version & Feld-Bereinigung</h2>
              <p className="text-sm text-[var(--m3-on-surface-variant)]">
                Konvertiert zwischen vCard 3.0 und 4.0 und entfernt leere Einträge sowie überflüssige Hersteller-X-Properties.
              </p>
            </div>
          </div>
          <div className="min-w-[210px] shrink-0">
            <M3Select
              ariaLabel="Ziel-vCard-Version"
              value={targetVersion}
              onChange={(val) => setTargetVersion(val as 'keep' | '3.0' | '4.0')}
              options={[
                { value: '4.0', label: 'Auf vCard 4.0 vereinheitlichen' },
                { value: '3.0', label: 'Auf vCard 3.0 konvertieren' },
                { value: 'keep', label: 'Version unverändert lassen' },
              ]}
              variant="filled"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <M3Switch
            checked={removeJunkXProps}
            onChange={setRemoveJunkXProps}
            label="Hersteller-Müllfelder (X-*) entfernen"
            description="z. B. X-ABSHOWAS, X-MOZILLA-HTML, X-MS-*"
          />
          <M3Switch
            checked={removeEmptyFields}
            onChange={setRemoveEmptyFields}
            label="Leere Felder & doppelte Tags entfernen"
            description="Leere Nummern, Mails und Adresszeilen bereinigen"
          />
        </div>
      </div>

      <DryRunDiffPanel
        previews={vcardPreviews}
        dryRunEnabled={dryRunEnabled}
        onApply={(sel) => onApplyChanges('vCard-Bereinigung', sel)}
        emptyDescription="Alle vCards entsprechen bereits den gewählten Bereinigungsregeln."
      />
    </div>
  );
};
