import React, { useEffect, useRef, useState } from 'react';
import { Camera, Info, Plus, Trash2, X } from 'lucide-react';
import type {
  AddressType,
  Contact,
  ContactAddress,
  ContactEmail,
  ContactGroup,
  ContactPhone,
  EmailType,
  PhoneType,
} from '../types/contacts';
import { generateUid, normalizeCalendarDate } from '../lib/vcard';
import { compressAvatarImage } from '../lib/imageUtils';
import { Avatar } from './Avatar';
import { M3Select, M3Switch } from './m3';

interface ContactEditorModalProps {
  open: boolean;
  initialContact: Contact | null;
  groups: ContactGroup[];
  onClose: () => void;
  onSave: (contact: Contact, isNew: boolean) => void;
  inline?: boolean;
}

type EditorTab = 'base' | 'contact' | 'details';

const TABS: Array<{ id: EditorTab; label: string }> = [
  { id: 'base', label: 'Basis' },
  { id: 'contact', label: 'Kontaktwege' },
  { id: 'details', label: 'Details' },
];

const makeItemId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;

export const ContactEditorModal: React.FC<ContactEditorModalProps> = ({
  open,
  initialContact,
  groups,
  onClose,
  onSave,
  inline = false,
}) => {
  const isNew = !initialContact;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<EditorTab>('base');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [nickname, setNickname] = useState('');
  const [organization, setOrganization] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [birthday, setBirthday] = useState('');
  const [anniversary, setAnniversary] = useState('');
  const [website, setWebsite] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [starred, setStarred] = useState(false);
  const [phones, setPhones] = useState<ContactPhone[]>([]);
  const [emails, setEmails] = useState<ContactEmail[]>([]);
  const [addresses, setAddresses] = useState<ContactAddress[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTab('base');
    if (initialContact) {
      setFirstName(initialContact.firstName);
      setLastName(initialContact.lastName);
      setNickname(initialContact.nickname || '');
      setOrganization(initialContact.organization || '');
      setJobTitle(initialContact.jobTitle || '');
      setBirthday(initialContact.birthday || '');
      setAnniversary(initialContact.anniversary || '');
      setWebsite(initialContact.website || '');
      setNotes(initialContact.notes || '');
      setPhotoUrl(initialContact.photoUrl);
      setPhotoRemoved(false);
      setStarred(Boolean(initialContact.starred));
      setPhones(initialContact.phones.length ? initialContact.phones : [{ id: makeItemId('tel'), value: '', type: 'cell' }]);
      setEmails(initialContact.emails.length ? initialContact.emails : [{ id: makeItemId('em'), value: '', type: 'home' }]);
      setAddresses(initialContact.addresses);
      setSelectedGroups(initialContact.groups);
    } else {
      setFirstName('');
      setLastName('');
      setNickname('');
      setOrganization('');
      setJobTitle('');
      setBirthday('');
      setAnniversary('');
      setWebsite('');
      setNotes('');
      setPhotoUrl(undefined);
      setPhotoRemoved(false);
      setStarred(false);
      setPhones([{ id: makeItemId('tel'), value: '', type: 'cell' }]);
      setEmails([{ id: makeItemId('em'), value: '', type: 'home' }]);
      setAddresses([]);
      setSelectedGroups([]);
    }
    setError(null);
  }, [open, initialContact]);

  if (!open) return null;

  const toggleGroup = (name: string) => {
    setSelectedGroups((prev) => (prev.includes(name) ? prev.filter((g) => g !== name) : [...prev, name]));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fn = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ').trim();
    const cleanPhones = phones.filter((p) => p.value.trim().length > 0).map((p) => ({ ...p, value: p.value.trim() }));
    const cleanEmails = emails.filter((em) => em.value.trim().length > 0).map((em) => ({ ...em, value: em.value.trim() }));
    const cleanAddresses = addresses.filter(
      (a) => a.street.trim() || a.city.trim() || a.postalCode.trim()
    );

    if (!fn && !organization.trim() && cleanPhones.length === 0 && cleanEmails.length === 0) {
      setError('Bitte Name, Organisation, Telefonnummer oder E-Mail angeben.');
      setActiveTab('base');
      return;
    }

    const webTrim = website.trim();
    if (webTrim && !/^https?:\/\//i.test(webTrim)) {
      setError('Die Webseite muss mit https:// oder http:// beginnen.');
      setActiveTab('details');
      return;
    }

    const fullName = fn || organization.trim() || cleanEmails[0]?.value || cleanPhones[0]?.value || 'Unbenannt';

    const saved: Contact = {
      uid: initialContact?.uid || generateUid(),
      etag: initialContact?.etag,
      href: initialContact?.href,
      addressbookUrl: initialContact?.addressbookUrl,
      kind: initialContact?.kind,
      vcardVersion: initialContact?.vcardVersion,
      middleName: initialContact?.middleName,
      namePrefix: initialContact?.namePrefix,
      nameSuffix: initialContact?.nameSuffix,
      extraProperties: initialContact?.extraProperties,
      members: initialContact?.members,
      photoUrl: photoRemoved ? undefined : photoUrl,
      photoRemoved: photoRemoved || undefined,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      fullName,
      nickname: nickname.trim() || undefined,
      organization: organization.trim() || undefined,
      jobTitle: jobTitle.trim() || undefined,
      birthday: birthday.trim() ? normalizeCalendarDate(birthday.trim()) : undefined,
      anniversary: anniversary.trim() ? normalizeCalendarDate(anniversary.trim()) : undefined,
      website: webTrim || undefined,
      notes: notes.trim() || undefined,
      phones: cleanPhones,
      emails: cleanEmails,
      addresses: cleanAddresses,
      groups: selectedGroups,
      starred,
      updatedAt: new Date().toISOString(),
      dirty: true,
    };
    onSave(saved, isNew);
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setError(null);
    try {
      const compressed = await compressAvatarImage(file, 512, 0.82);
      setPhotoUrl(compressed);
      setPhotoRemoved(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Foto konnte nicht verarbeitet werden.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const inputClass =
    'w-full rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-low)] px-4 py-2.5 text-sm text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-variant)]/60 focus:border-[var(--m3-primary)] focus:outline-none m3-transition';
  const rowInputClass =
    'min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-variant)]/55 focus:outline-none';
  const extraPropertiesCount = initialContact?.extraProperties?.length || 0;
  const contactWayCount =
    phones.filter((p) => p.value.trim()).length +
    emails.filter((em) => em.value.trim()).length +
    addresses.length;

  if (inline) {
    return (
      <form
        onSubmit={handleSubmit}
        className="flex h-full flex-col overflow-hidden"
      >
        {/* Fixed header with tabs */}
        <div className="shrink-0 border-b border-[var(--m3-outline-variant)]/60 px-5 pt-3 pb-3 sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <h2 id="editor-title" className="text-lg font-bold">
              Neuer Kontakt
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Abbrechen"
              className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Kontaktbereiche"
            className="mt-3 flex gap-1 rounded-full bg-[var(--m3-surface-container-low)] p-1"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`editor-tab-${tab.id}`}
                  aria-selected={active}
                  aria-controls={`editor-panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`m3-transition flex-1 rounded-full px-3 py-2 text-xs font-semibold cursor-pointer ${
                    active
                      ? 'bg-[var(--m3-surface-container-lowest)] text-[var(--m3-on-surface)] shadow-sm'
                      : 'text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]'
                  }`}
                >
                  {tab.label}
                  {tab.id === 'contact' && contactWayCount > 0 && (
                    <span className="ml-1.5 text-[0.65rem] font-bold tabular-nums text-[var(--m3-primary)]">
                      {contactWayCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-4 sm:px-6 sm:py-5">
          {error && (
            <div role="alert" className="rounded-2xl bg-[var(--m3-error-container)] px-4 py-3 text-sm font-medium text-[var(--m3-on-error-container)]">
              {error}
            </div>
          )}

          {activeTab === 'base' && (
            <div
              id="editor-panel-base"
              role="tabpanel"
              aria-labelledby="editor-tab-base"
              className="space-y-4"
            >
              {/* Avatar */}
              <div className="flex flex-wrap items-center gap-3.5 rounded-2xl bg-[var(--m3-surface-container-low)] p-3">
                <Avatar name={`${firstName} ${lastName}`.trim() || organization || '?'} photoUrl={photoRemoved ? undefined : photoUrl} size="lg" expressive />
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handlePhotoSelect}
                  />
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="m3-press inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-secondary-container)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-secondary-container)] cursor-pointer disabled:opacity-50"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {photoBusy ? 'Komprimiere …' : photoUrl && !photoRemoved ? 'Foto ändern' : 'Foto wählen'}
                  </button>
                  {photoUrl && !photoRemoved && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoUrl(undefined);
                        setPhotoRemoved(true);
                      }}
                      className="rounded-full px-3 py-2 text-xs font-semibold text-[var(--m3-error)] hover:bg-[var(--m3-error-container)] cursor-pointer"
                    >
                      Entfernen
                    </button>
                  )}
                </div>
              </div>

              {/* Name & organization */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="ed-first" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Vorname
                  </label>
                  <input id="ed-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} className={inputClass} placeholder="Vorname" />
                </div>
                <div>
                  <label htmlFor="ed-last" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Nachname
                  </label>
                  <input id="ed-last" value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputClass} placeholder="Nachname" />
                </div>
                <div>
                  <label htmlFor="ed-org" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Organisation / Firma
                  </label>
                  <input id="ed-org" value={organization} onChange={(e) => setOrganization(e.target.value)} className={inputClass} placeholder="Firma" />
                </div>
                <div>
                  <label htmlFor="ed-title" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Position
                  </label>
                  <input id="ed-title" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className={inputClass} placeholder="Position" />
                </div>
              </div>

              {/* Groups */}
              {groups.length > 0 && (
                <div>
                  <span className="mb-2 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">Gruppen</span>
                  <div className="flex flex-wrap gap-2">
                    {groups.map((grp) => {
                      const active = selectedGroups.includes(grp.name);
                      return (
                        <button
                          key={grp.id}
                          type="button"
                          onClick={() => toggleGroup(grp.name)}
                          aria-pressed={active}
                          className={`m3-transition rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                            active
                              ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                              : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]'
                          }`}
                        >
                          {active ? `✓ ${grp.name}` : grp.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <M3Switch
                inline
                checked={starred}
                onChange={setStarred}
                label="Als Favorit markieren"
              />
            </div>
          )}

          {activeTab === 'contact' && (
            <div
              id="editor-panel-contact"
              role="tabpanel"
              aria-labelledby="editor-tab-contact"
              className="space-y-5"
            >
              {/* Phones */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">Telefon</span>
                  <button
                    type="button"
                    onClick={() => setPhones((prev) => [...prev, { id: makeItemId('tel'), value: '', type: 'cell' }])}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-[var(--m3-primary)] hover:bg-[var(--m3-primary-container)]/50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Hinzufügen
                  </button>
                </div>
                <div className="space-y-1.5">
                  {phones.map((p, idx) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-2 rounded-xl border border-[var(--m3-outline-variant)]/40 bg-[var(--m3-surface-container-low)]/50 px-2 py-1.5 focus-within:border-[var(--m3-primary)] m3-transition"
                    >
                      <M3Select
                        variant="ghost"
                        ariaLabel={`Typ für Telefonnummer ${idx + 1}`}
                        value={p.type}
                        onChange={(val) =>
                          setPhones((prev) =>
                            prev.map((item) => (item.id === p.id ? { ...item, type: val as PhoneType } : item))
                          )
                        }
                        options={[
                          { value: 'cell', label: 'Mobil' },
                          { value: 'work', label: 'Arbeit' },
                          { value: 'home', label: 'Privat' },
                          { value: 'other', label: 'Sonstige' },
                        ]}
                        className="shrink-0 w-[5rem] text-xs"
                      />
                      <input
                        type="tel"
                        aria-label={`Telefonnummer ${idx + 1}`}
                        value={p.value}
                        onChange={(e) =>
                          setPhones((prev) => prev.map((item) => (item.id === p.id ? { ...item, value: e.target.value } : item)))
                        }
                        className={`${rowInputClass} font-mono-tabular text-sm`}
                        placeholder="+49 …"
                      />
                      <button
                        type="button"
                        aria-label={`Telefonnummer ${idx + 1} entfernen`}
                        onClick={() => setPhones((prev) => prev.filter((item) => item.id !== p.id))}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--m3-on-surface-variant)]/40 hover:bg-[var(--m3-error-container)]/60 hover:text-[var(--m3-error)] cursor-pointer transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Emails */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">E-Mail</span>
                  <button
                    type="button"
                    onClick={() => setEmails((prev) => [...prev, { id: makeItemId('em'), value: '', type: 'home' }])}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-[var(--m3-primary)] hover:bg-[var(--m3-primary-container)]/50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Hinzufügen
                  </button>
                </div>
                <div className="space-y-1.5">
                  {emails.map((em, idx) => (
                    <div
                      key={em.id}
                      className="flex items-center gap-2 rounded-xl border border-[var(--m3-outline-variant)]/40 bg-[var(--m3-surface-container-low)]/50 px-2 py-1.5 focus-within:border-[var(--m3-primary)] m3-transition"
                    >
                      <M3Select
                        variant="ghost"
                        ariaLabel={`Typ für E-Mail ${idx + 1}`}
                        value={em.type}
                        onChange={(val) =>
                          setEmails((prev) =>
                            prev.map((item) => (item.id === em.id ? { ...item, type: val as EmailType } : item))
                          )
                        }
                        options={[
                          { value: 'home', label: 'Privat' },
                          { value: 'work', label: 'Arbeit' },
                          { value: 'other', label: 'Sonstige' },
                        ]}
                        className="shrink-0 w-[5rem] text-xs"
                      />
                      <input
                        type="email"
                        aria-label={`E-Mail-Adresse ${idx + 1}`}
                        value={em.value}
                        onChange={(e) =>
                          setEmails((prev) => prev.map((item) => (item.id === em.id ? { ...item, value: e.target.value } : item)))
                        }
                        className={`${rowInputClass} text-sm`}
                        placeholder="name@…"
                      />
                      <button
                        type="button"
                        aria-label={`E-Mail-Adresse ${idx + 1} entfernen`}
                        onClick={() => setEmails((prev) => prev.filter((item) => item.id !== em.id))}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--m3-on-surface-variant)]/40 hover:bg-[var(--m3-error-container)]/60 hover:text-[var(--m3-error)] cursor-pointer transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Addresses */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">Adressen</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAddresses((prev) => [
                        ...prev,
                        { id: makeItemId('adr'), street: '', postalCode: '', city: '', region: '', country: 'Deutschland', type: 'home' },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-[var(--m3-primary)] hover:bg-[var(--m3-primary-container)]/50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Hinzufügen
                  </button>
                </div>
                {addresses.length === 0 ? (
                  <p className="text-xs text-[var(--m3-on-surface-variant)]">
                    Noch keine Adresse hinterlegt.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {addresses.map((adr, idx) => (
                      <div key={adr.id} className="rounded-2xl bg-[var(--m3-surface-container-low)] p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <M3Select
                            variant="ghost"
                            ariaLabel={`Adresstyp ${idx + 1}`}
                            value={adr.type}
                            onChange={(val) =>
                              setAddresses((prev) =>
                                prev.map((item) => (item.id === adr.id ? { ...item, type: val as AddressType } : item))
                              )
                            }
                            options={[
                              { value: 'home', label: 'Privatadresse' },
                              { value: 'work', label: 'Geschäftsadresse' },
                              { value: 'other', label: 'Sonstige' },
                            ]}
                          />
                          <button
                            type="button"
                            onClick={() => setAddresses((prev) => prev.filter((item) => item.id !== adr.id))}
                            aria-label={`Adresse ${idx + 1} entfernen`}
                            className="text-xs font-semibold text-[var(--m3-error)] hover:underline cursor-pointer"
                          >
                            Entfernen
                          </button>
                        </div>
                        <input
                          value={adr.street}
                          onChange={(e) =>
                            setAddresses((prev) => prev.map((item) => (item.id === adr.id ? { ...item, street: e.target.value } : item)))
                          }
                          className={inputClass}
                          placeholder="Straße & Hausnummer"
                        />
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            value={adr.postalCode}
                            onChange={(e) =>
                              setAddresses((prev) => prev.map((item) => (item.id === adr.id ? { ...item, postalCode: e.target.value } : item)))
                            }
                            className={`${inputClass} tabular-nums`}
                            placeholder="PLZ"
                          />
                          <input
                            value={adr.city}
                            onChange={(e) =>
                              setAddresses((prev) => prev.map((item) => (item.id === adr.id ? { ...item, city: e.target.value } : item)))
                            }
                            className={`${inputClass} col-span-2`}
                            placeholder="Stadt"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'details' && (
            <div
              id="editor-panel-details"
              role="tabpanel"
              aria-labelledby="editor-tab-details"
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="ed-bday" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Geburtstag
                  </label>
                  <input
                    id="ed-bday"
                    type="text"
                    value={birthday}
                    onChange={(e) => setBirthday(e.target.value)}
                    className={`${inputClass} font-mono-tabular`}
                    placeholder="JJJJ-MM-TT"
                    title="Format: JJJJ-MM-TT"
                  />
                </div>
                <div>
                  <label htmlFor="ed-anniv" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Jahrestag
                  </label>
                  <input
                    id="ed-anniv"
                    type="text"
                    value={anniversary}
                    onChange={(e) => setAnniversary(e.target.value)}
                    className={`${inputClass} font-mono-tabular`}
                    placeholder="JJJJ-MM-TT"
                    title="Format: JJJJ-MM-TT"
                  />
                </div>
              </div>
              <p className="text-[0.7rem] text-[var(--m3-on-surface-variant)]">
                Format: JJJJ-MM-TT
              </p>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="ed-nick" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Spitzname
                  </label>
                  <input id="ed-nick" value={nickname} onChange={(e) => setNickname(e.target.value)} className={inputClass} placeholder="Spitzname" />
                </div>
                <div>
                  <label htmlFor="ed-web" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Webseite
                  </label>
                  <input id="ed-web" type="url" value={website} onChange={(e) => setWebsite(e.target.value)} className={inputClass} placeholder="https://…" />
                </div>
              </div>

              <div>
                <label htmlFor="ed-notes" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                  Notizen
                </label>
                <textarea
                  id="ed-notes"
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={inputClass}
                  placeholder="Notizen …"
                />
              </div>
            </div>
          )}
        </div>

        {/* Fixed footer actions */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface-container-lowest)] px-5 py-3.5 pb-safe sm:px-6">
          <div className="min-w-0 flex-1 text-[0.65rem] text-[var(--m3-on-surface-variant)]/60">
            {extraPropertiesCount > 0 && (
              <span
                className="inline-flex items-center gap-1"
                title={`${extraPropertiesCount} unbekannte vCard-Zusatzfelder bleiben beim Speichern verlustfrei erhalten.`}
              >
                <Info className="h-3 w-3 shrink-0" />
                {extraPropertiesCount} vCard-Felder erhalten
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="m3-transition rounded-full px-4 py-2.5 text-sm font-semibold text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container)] cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="m3-transition m3-press rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] hover:opacity-92 cursor-pointer"
            >
              Kontakt erstellen
            </button>
          </div>
        </div>
      </form>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4 m3-animate-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="m3-animate-modal flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-lowest)] text-[var(--m3-on-surface)] shadow-2xl sm:rounded-3xl"
      >
        {/* Drag handle on mobile */}
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-[var(--m3-outline-variant)] sm:hidden" aria-hidden="true" />

        {/* Fixed header with tabs */}
        <div className="shrink-0 border-b border-[var(--m3-outline-variant)]/60 px-5 pt-3 pb-3 sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <h2 id="editor-title" className="text-lg font-bold">
              {isNew ? 'Neuer Kontakt' : 'Kontakt bearbeiten'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Dialog schließen"
              className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Kontaktbereiche"
            className="mt-3 flex gap-1 rounded-full bg-[var(--m3-surface-container-low)] p-1"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`editor-tab-${tab.id}`}
                  aria-selected={active}
                  aria-controls={`editor-panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`m3-transition flex-1 rounded-full px-3 py-2 text-xs font-semibold cursor-pointer ${
                    active
                      ? 'bg-[var(--m3-surface-container-lowest)] text-[var(--m3-on-surface)] shadow-sm'
                      : 'text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]'
                  }`}
                >
                  {tab.label}
                  {tab.id === 'contact' && contactWayCount > 0 && (
                    <span className="ml-1.5 text-[0.65rem] font-bold tabular-nums text-[var(--m3-primary)]">
                      {contactWayCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable body */}
        <div className="max-lg:no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-4 sm:px-6 sm:py-5">
          {error && (
            <div role="alert" className="rounded-2xl bg-[var(--m3-error-container)] px-4 py-3 text-sm font-medium text-[var(--m3-on-error-container)]">
              {error}
            </div>
          )}

          {activeTab === 'base' && (
            <div
              id="editor-panel-base"
              role="tabpanel"
              aria-labelledby="editor-tab-base"
              className="space-y-4"
            >
              {/* Avatar */}
              <div className="flex flex-wrap items-center gap-3.5 rounded-2xl bg-[var(--m3-surface-container-low)] p-3">
                <Avatar name={`${firstName} ${lastName}`.trim() || organization || '?'} photoUrl={photoRemoved ? undefined : photoUrl} size="lg" expressive />
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handlePhotoSelect}
                  />
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="m3-press inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-secondary-container)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-secondary-container)] cursor-pointer disabled:opacity-50"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {photoBusy ? 'Komprimiere …' : photoUrl && !photoRemoved ? 'Foto ändern' : 'Foto wählen'}
                  </button>
                  {photoUrl && !photoRemoved && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoUrl(undefined);
                        setPhotoRemoved(true);
                      }}
                      className="rounded-full px-3 py-2 text-xs font-semibold text-[var(--m3-error)] hover:bg-[var(--m3-error-container)] cursor-pointer"
                    >
                      Entfernen
                    </button>
                  )}
                </div>
              </div>

              {/* Name & organization */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="ed-first" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Vorname
                  </label>
                  <input id="ed-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} className={inputClass} placeholder="Vorname" />
                </div>
                <div>
                  <label htmlFor="ed-last" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Nachname
                  </label>
                  <input id="ed-last" value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputClass} placeholder="Nachname" />
                </div>
                <div>
                  <label htmlFor="ed-org" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Organisation / Firma
                  </label>
                  <input id="ed-org" value={organization} onChange={(e) => setOrganization(e.target.value)} className={inputClass} placeholder="Firma" />
                </div>
                <div>
                  <label htmlFor="ed-title" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Position
                  </label>
                  <input id="ed-title" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className={inputClass} placeholder="Position" />
                </div>
              </div>

              {/* Groups */}
              {groups.length > 0 && (
                <div>
                  <span className="mb-2 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">Gruppen</span>
                  <div className="flex flex-wrap gap-2">
                    {groups.map((grp) => {
                      const active = selectedGroups.includes(grp.name);
                      return (
                        <button
                          key={grp.id}
                          type="button"
                          onClick={() => toggleGroup(grp.name)}
                          aria-pressed={active}
                          className={`m3-transition rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                            active
                              ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                              : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]'
                          }`}
                        >
                          {active ? `✓ ${grp.name}` : grp.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <M3Switch
                inline
                checked={starred}
                onChange={setStarred}
                label="Als Favorit markieren"
              />
            </div>
          )}

          {activeTab === 'contact' && (
            <div
              id="editor-panel-contact"
              role="tabpanel"
              aria-labelledby="editor-tab-contact"
              className="space-y-5"
            >
              {/* Phones */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">Telefon</span>
                  <button
                    type="button"
                    onClick={() => setPhones((prev) => [...prev, { id: makeItemId('tel'), value: '', type: 'cell' }])}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-[var(--m3-primary)] hover:bg-[var(--m3-primary-container)]/50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Hinzufügen
                  </button>
                </div>
                <div className="space-y-1.5">
                  {phones.map((p, idx) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-2 rounded-xl border border-[var(--m3-outline-variant)]/40 bg-[var(--m3-surface-container-low)]/50 px-2 py-1.5 focus-within:border-[var(--m3-primary)] m3-transition"
                    >
                      <M3Select
                        variant="ghost"
                        ariaLabel={`Typ für Telefonnummer ${idx + 1}`}
                        value={p.type}
                        onChange={(val) =>
                          setPhones((prev) =>
                            prev.map((item) => (item.id === p.id ? { ...item, type: val as PhoneType } : item))
                          )
                        }
                        options={[
                          { value: 'cell', label: 'Mobil' },
                          { value: 'work', label: 'Arbeit' },
                          { value: 'home', label: 'Privat' },
                          { value: 'other', label: 'Sonstige' },
                        ]}
                        className="shrink-0 w-[5rem] text-xs"
                      />
                      <input
                        type="tel"
                        aria-label={`Telefonnummer ${idx + 1}`}
                        value={p.value}
                        onChange={(e) =>
                          setPhones((prev) => prev.map((item) => (item.id === p.id ? { ...item, value: e.target.value } : item)))
                        }
                        className={`${rowInputClass} font-mono-tabular text-sm`}
                        placeholder="+49 …"
                      />
                      <button
                        type="button"
                        aria-label={`Telefonnummer ${idx + 1} entfernen`}
                        onClick={() => setPhones((prev) => prev.filter((item) => item.id !== p.id))}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--m3-on-surface-variant)]/40 hover:bg-[var(--m3-error-container)]/60 hover:text-[var(--m3-error)] cursor-pointer transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Emails */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">E-Mail</span>
                  <button
                    type="button"
                    onClick={() => setEmails((prev) => [...prev, { id: makeItemId('em'), value: '', type: 'home' }])}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-[var(--m3-primary)] hover:bg-[var(--m3-primary-container)]/50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Hinzufügen
                  </button>
                </div>
                <div className="space-y-1.5">
                  {emails.map((em, idx) => (
                    <div
                      key={em.id}
                      className="flex items-center gap-2 rounded-xl border border-[var(--m3-outline-variant)]/40 bg-[var(--m3-surface-container-low)]/50 px-2 py-1.5 focus-within:border-[var(--m3-primary)] m3-transition"
                    >
                      <M3Select
                        variant="ghost"
                        ariaLabel={`Typ für E-Mail ${idx + 1}`}
                        value={em.type}
                        onChange={(val) =>
                          setEmails((prev) =>
                            prev.map((item) => (item.id === em.id ? { ...item, type: val as EmailType } : item))
                          )
                        }
                        options={[
                          { value: 'home', label: 'Privat' },
                          { value: 'work', label: 'Arbeit' },
                          { value: 'other', label: 'Sonstige' },
                        ]}
                        className="shrink-0 w-[5rem] text-xs"
                      />
                      <input
                        type="email"
                        aria-label={`E-Mail-Adresse ${idx + 1}`}
                        value={em.value}
                        onChange={(e) =>
                          setEmails((prev) => prev.map((item) => (item.id === em.id ? { ...item, value: e.target.value } : item)))
                        }
                        className={`${rowInputClass} text-sm`}
                        placeholder="name@…"
                      />
                      <button
                        type="button"
                        aria-label={`E-Mail-Adresse ${idx + 1} entfernen`}
                        onClick={() => setEmails((prev) => prev.filter((item) => item.id !== em.id))}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--m3-on-surface-variant)]/40 hover:bg-[var(--m3-error-container)]/60 hover:text-[var(--m3-error)] cursor-pointer transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Addresses */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">Adressen</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAddresses((prev) => [
                        ...prev,
                        { id: makeItemId('adr'), street: '', postalCode: '', city: '', region: '', country: 'Deutschland', type: 'home' },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-[var(--m3-primary)] hover:bg-[var(--m3-primary-container)]/50 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Hinzufügen
                  </button>
                </div>
                {addresses.length === 0 ? (
                  <p className="text-xs text-[var(--m3-on-surface-variant)]">
                    Noch keine Adresse hinterlegt.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {addresses.map((adr, idx) => (
                      <div key={adr.id} className="rounded-2xl bg-[var(--m3-surface-container-low)] p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <M3Select
                            variant="ghost"
                            ariaLabel={`Adresstyp ${idx + 1}`}
                            value={adr.type}
                            onChange={(val) =>
                              setAddresses((prev) =>
                                prev.map((item) => (item.id === adr.id ? { ...item, type: val as AddressType } : item))
                              )
                            }
                            options={[
                              { value: 'home', label: 'Privatadresse' },
                              { value: 'work', label: 'Geschäftsadresse' },
                              { value: 'other', label: 'Sonstige' },
                            ]}
                          />
                          <button
                            type="button"
                            onClick={() => setAddresses((prev) => prev.filter((item) => item.id !== adr.id))}
                            aria-label={`Adresse ${idx + 1} entfernen`}
                            className="text-xs font-semibold text-[var(--m3-error)] hover:underline cursor-pointer"
                          >
                            Entfernen
                          </button>
                        </div>
                        <input
                          value={adr.street}
                          onChange={(e) =>
                            setAddresses((prev) => prev.map((item) => (item.id === adr.id ? { ...item, street: e.target.value } : item)))
                          }
                          className={inputClass}
                          placeholder="Straße & Hausnummer"
                        />
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            value={adr.postalCode}
                            onChange={(e) =>
                              setAddresses((prev) => prev.map((item) => (item.id === adr.id ? { ...item, postalCode: e.target.value } : item)))
                            }
                            className={`${inputClass} tabular-nums`}
                            placeholder="PLZ"
                          />
                          <input
                            value={adr.city}
                            onChange={(e) =>
                              setAddresses((prev) => prev.map((item) => (item.id === adr.id ? { ...item, city: e.target.value } : item)))
                            }
                            className={`${inputClass} col-span-2`}
                            placeholder="Stadt"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'details' && (
            <div
              id="editor-panel-details"
              role="tabpanel"
              aria-labelledby="editor-tab-details"
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="ed-bday" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Geburtstag
                  </label>
                  <input
                    id="ed-bday"
                    type="text"
                    value={birthday}
                    onChange={(e) => setBirthday(e.target.value)}
                    className={`${inputClass} font-mono-tabular`}
                    placeholder="JJJJ-MM-TT"
                    title="Format: JJJJ-MM-TT"
                  />
                </div>
                <div>
                  <label htmlFor="ed-anniv" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Jahrestag
                  </label>
                  <input
                    id="ed-anniv"
                    type="text"
                    value={anniversary}
                    onChange={(e) => setAnniversary(e.target.value)}
                    className={`${inputClass} font-mono-tabular`}
                    placeholder="JJJJ-MM-TT"
                    title="Format: JJJJ-MM-TT"
                  />
                </div>
              </div>
              <p className="text-[0.7rem] text-[var(--m3-on-surface-variant)]">
                Format: JJJJ-MM-TT
              </p>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="ed-nick" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Spitzname
                  </label>
                  <input id="ed-nick" value={nickname} onChange={(e) => setNickname(e.target.value)} className={inputClass} placeholder="Spitzname" />
                </div>
                <div>
                  <label htmlFor="ed-web" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                    Webseite
                  </label>
                  <input id="ed-web" type="url" value={website} onChange={(e) => setWebsite(e.target.value)} className={inputClass} placeholder="https://…" />
                </div>
              </div>

              <div>
                <label htmlFor="ed-notes" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                  Notizen
                </label>
                <textarea
                  id="ed-notes"
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={inputClass}
                  placeholder="Notizen …"
                />
              </div>
            </div>
          )}
        </div>

        {/* Fixed footer actions */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface-container-lowest)] px-5 py-3.5 pb-safe sm:px-6">
          <div className="min-w-0 flex-1 text-[0.65rem] text-[var(--m3-on-surface-variant)]/60">
            {extraPropertiesCount > 0 && (
              <span
                className="inline-flex items-center gap-1"
                title={`${extraPropertiesCount} unbekannte vCard-Zusatzfelder bleiben beim Speichern verlustfrei erhalten.`}
              >
                <Info className="h-3 w-3 shrink-0" />
                {extraPropertiesCount} vCard-Felder erhalten
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="m3-transition rounded-full px-4 py-2.5 text-sm font-semibold text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container)] cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="m3-transition m3-press rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] hover:opacity-92 cursor-pointer"
            >
              {isNew ? 'Kontakt erstellen' : 'Änderungen speichern'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
