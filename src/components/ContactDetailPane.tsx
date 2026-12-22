import React, { useState, useRef, useEffect } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Building2,
  Cake,
  Check,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Heart,
  Info,
  Lock,
  Mail,
  MapPin,
  MoreVertical,
  Pencil,
  Phone,
  Star,
  StickyNote,
  Trash2,
  Users,
} from 'lucide-react';
import type { AddressbookInfo, Contact } from '../types/contacts';
import { downloadTextFile, formatGermanDate, sanitizeHref } from '../lib/contactsUtils';
import { contactToVCard } from '../lib/vcard';
import { Avatar } from './Avatar';
import { M3Select } from './m3';

interface ContactDetailPaneProps {
  contact: Contact;
  transitionClass?: string;
  readOnly?: boolean;
  addressbooks?: AddressbookInfo[];
  activeAddressbookUrl?: string;
  onBackMobile?: () => void;
  onEdit: (contact: Contact) => void;
  onDelete: (uid: string) => void;
  onToggleStar: (uid: string) => void;
  onSelectGroup?: (groupName: string) => void;
  onMoveContact?: (contact: Contact, targetAddressbookUrl: string) => void;
  onResolveConflict?: (uid: string) => void;
  onNotify: (msg: string) => void;
}

const PHONE_LABEL: Record<string, string> = {
  cell: 'Mobil',
  work: 'Arbeit',
  home: 'Privat',
  other: 'Sonstige',
};

const EMAIL_LABEL: Record<string, string> = {
  work: 'Arbeit',
  home: 'Privat',
  other: 'Sonstige',
};

const ADR_LABEL: Record<string, string> = {
  home: 'Privatadresse',
  work: 'Geschäftsadresse',
  other: 'Weitere Adresse',
};

export const ContactDetailPane: React.FC<ContactDetailPaneProps> = ({
  contact,
  transitionClass = 'm3-animate-detail',
  readOnly = false,
  addressbooks = [],
  activeAddressbookUrl,
  onBackMobile,
  onEdit,
  onDelete,
  onToggleStar,
  onSelectGroup,
  onMoveContact,
  onResolveConflict,
  onNotify,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [starPop, setStarPop] = useState(false);
  const [showContextMenu, setShowContextMenu] = useState(false);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  // Close context menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(event.target as Node)) {
        setShowContextMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const writableTargets = addressbooks.filter((b) => !b.readOnly && b.url !== activeAddressbookUrl);

  const handleCopy = async (id: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      onNotify(`${label} kopiert`);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      onNotify('Kopieren in die Zwischenablage nicht möglich');
    }
  };

  const handleExportSingle = () => {
    const safeFile = contact.fullName.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '_').replace(/^_|_$/g, '') || 'kontakt';
    downloadTextFile(`${safeFile}.vcf`, contactToVCard(contact), 'text/vcard;charset=utf-8');
    onNotify(`vCard für ${contact.fullName} exportiert`);
  };

  const primaryTelHref = sanitizeHref(contact.phones[0]?.value, 'tel');
  const primaryMailHref = sanitizeHref(contact.emails[0]?.value, 'mailto');
  const safeWebsite = sanitizeHref(contact.website, 'web');

  return (
    <article
      key={contact.uid}
      aria-label={`Kontaktdetails von ${contact.fullName}`}
      className={`${transitionClass} max-lg:no-scrollbar flex h-full flex-col overflow-y-auto px-5 py-5 md:px-8 md:py-7`}
    >
      {/* Top Action Row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              aria-label="Zurück zur Kontaktliste"
              className="m3-transition flex h-11 w-11 items-center justify-center rounded-full bg-[var(--m3-surface-container)] text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)] lg:hidden cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!contact.starred) {
                setStarPop(true);
                window.setTimeout(() => setStarPop(false), 380);
              }
              onToggleStar(contact.uid);
            }}
            aria-label={contact.starred ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'}
            aria-pressed={Boolean(contact.starred)}
            className={`m3-transition m3-press flex h-11 w-11 items-center justify-center rounded-full cursor-pointer ${
              contact.starred
                ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]'
            }`}
          >
            <Star
              className={`h-5 w-5 ${contact.starred ? 'fill-current' : ''} ${
                starPop ? 'm3-star-pop' : ''
              }`}
            />
          </button>
          <button
            type="button"
            onClick={handleExportSingle}
            aria-label={`${contact.fullName} als vCard exportieren`}
            className="m3-transition m3-press flex h-11 w-11 items-center justify-center rounded-full bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
          >
            <Download className="h-5 w-5" />
          </button>
          <div className="relative group">
            <button
              type="button"
              aria-label="Metadaten anzeigen"
              className="m3-transition flex h-11 w-11 items-center justify-center rounded-full bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
            >
              <Info className="h-5 w-5" />
            </button>
            <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl bg-[var(--m3-surface-container-lowest)] border border-[var(--m3-outline-variant)]/60 p-4 shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all">
              <div className="space-y-2 text-xs text-[var(--m3-on-surface-variant)] font-mono-tabular">
                <div><span className="font-semibold">UID:</span> {contact.uid}</div>
                {contact.etag && <div><span className="font-semibold">ETag:</span> {contact.etag}</div>}
                {contact.vcardVersion && <div><span className="font-semibold">vCard:</span> {contact.vcardVersion}</div>}
                {contact.extraProperties && contact.extraProperties.length > 0 && (
                  <div><span className="font-semibold">Zusatzfelder:</span> {contact.extraProperties.length}</div>
                )}
              </div>
            </div>
          </div>
          <div className="relative" ref={contextMenuRef}>
            <button
              type="button"
              onClick={() => setShowContextMenu(!showContextMenu)}
              aria-label="Mehr Optionen"
              className="m3-transition flex h-11 w-11 items-center justify-center rounded-full bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
            >
              <MoreVertical className="h-5 w-5" />
            </button>
            {showContextMenu && (
              <div className="absolute right-0 top-full z-50 mt-2 w-56 rounded-2xl bg-[var(--m3-surface-container-lowest)] border border-[var(--m3-outline-variant)]/60 shadow-xl overflow-hidden">
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => {
                    setConfirmDelete(true);
                    setShowContextMenu(false);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Trash2 className="h-4 w-4 text-[var(--m3-error)]" />
                  Löschen
                </button>
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => {
                    onEdit(contact);
                    setShowContextMenu(false);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Pencil className="h-4 w-4" />
                  Bearbeiten
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleExportSingle();
                    setShowContextMenu(false);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)] cursor-pointer transition-colors"
                >
                  <Download className="h-4 w-4" />
                  Als vCard exportieren
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => onEdit(contact)}
            className="m3-transition m3-press inline-flex h-11 items-center gap-2 rounded-full bg-[var(--m3-primary)] px-5 text-sm font-semibold text-[var(--m3-on-primary)] hover:opacity-92 disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <Pencil className="h-4 w-4" />
            Bearbeiten
          </button>
        </div>
      </div>

      {/* Read-only notice */}
      {readOnly && (
        <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-[var(--m3-surface-container)] px-4 py-3 text-xs font-medium text-[var(--m3-on-surface-variant)]">
          <Lock className="h-4 w-4 shrink-0" />
          Dieses Adressbuch ist schreibgeschützt. Exportiere den Kontakt oder kopiere ihn in ein eigenes Adressbuch.
        </div>
      )}

      {/* Conflict notice */}
      {contact.conflictState && contact.conflictState !== 'read_only' && onResolveConflict && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--m3-warning-container)] px-4 py-3 text-xs text-[var(--m3-on-warning-container)]">
          <span className="inline-flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {contact.conflictState === 'deleted_remote'
              ? 'Dieser Kontakt wurde auf dem Server gelöscht.'
              : 'Versionskonflikt (ETag 412) — lokal und auf dem Server geändert.'}
          </span>
          <button
            type="button"
            onClick={() => onResolveConflict(contact.uid)}
            className="rounded-full bg-[var(--m3-warning)] px-4 py-1.5 font-semibold text-white cursor-pointer"
          >
            Konflikt lösen
          </button>
        </div>
      )}

      {/* Inline delete confirmation bar */}
      {confirmDelete && (
        <div
          role="alertdialog"
          aria-labelledby="del-confirm-title"
          className="m3-animate-expand mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--m3-error-container)] px-5 py-3.5 text-[var(--m3-on-error-container)]"
        >
          <p id="del-confirm-title" className="text-sm font-medium">
            <strong>{contact.fullName}</strong> wirklich löschen? (Wird auch in die Nextcloud-Synchronisation eingereiht.)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded-full bg-[var(--m3-surface-container-lowest)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-surface)] cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                onDelete(contact.uid);
              }}
              className="rounded-full bg-[var(--m3-error)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-error)] cursor-pointer"
            >
              Endgültig löschen
            </button>
          </div>
        </div>
      )}

      {/* Hero Profile Header */}
      <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-center">
        <Avatar name={contact.fullName} photoUrl={contact.photoUrl} size="xl" expressive />
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight text-[var(--m3-on-surface)] break-words">
            {contact.fullName}
          </h2>
          {(contact.jobTitle || contact.organization || contact.nickname) && (
            <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)]">
              {[contact.jobTitle, contact.organization, contact.nickname ? `„${contact.nickname}“` : '']
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--m3-on-surface-variant)]">
            <span>Aktualisiert {formatGermanDate(contact.updatedAt)}</span>
            {contact.dirty && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-[var(--m3-warning)]">
                  <CloudUpload className="h-3.5 w-3.5" />
                  Wartet auf Synchronisation
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Expressive Quick Actions */}
      <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {primaryTelHref ? (
          <a
            href={primaryTelHref}
            className="m3-transition m3-press flex items-center justify-center gap-2 rounded-2xl bg-[var(--m3-primary-container)] px-4 py-3 text-sm font-semibold text-[var(--m3-on-primary-container)] hover:opacity-90"
          >
            <Phone className="h-4 w-4" />
            Anrufen
          </a>
        ) : (
          <span className="flex items-center justify-center gap-2 rounded-2xl bg-[var(--m3-surface-container)] px-4 py-3 text-sm font-medium text-[var(--m3-on-surface-variant)] opacity-55">
            <Phone className="h-4 w-4" />
            Keine Nummer
          </span>
        )}
        {primaryMailHref ? (
          <a
            href={primaryMailHref}
            className="m3-transition m3-press flex items-center justify-center gap-2 rounded-2xl bg-[var(--m3-secondary-container)] px-4 py-3 text-sm font-semibold text-[var(--m3-on-secondary-container)] hover:opacity-90"
          >
            <Mail className="h-4 w-4" />
            E-Mail
          </a>
        ) : (
          <span className="flex items-center justify-center gap-2 rounded-2xl bg-[var(--m3-surface-container)] px-4 py-3 text-sm font-medium text-[var(--m3-on-surface-variant)] opacity-55">
            <Mail className="h-4 w-4" />
            Keine E-Mail
          </span>
        )}
        {safeWebsite ? (
          <a
            href={safeWebsite}
            target="_blank"
            rel="noopener noreferrer"
            className="col-span-2 sm:col-span-1 m3-transition m3-press flex items-center justify-center gap-2 rounded-2xl bg-[var(--m3-surface-container)] px-4 py-3 text-sm font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)]"
          >
            <Globe className="h-4 w-4" />
            Webseite
          </a>
        ) : (
          <button
            type="button"
            onClick={handleExportSingle}
            className="col-span-2 sm:col-span-1 m3-transition m3-press flex items-center justify-center gap-2 rounded-2xl bg-[var(--m3-surface-container)] px-4 py-3 text-sm font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
          >
            <Download className="h-4 w-4" />
            vCard teilen
          </button>
        )}
      </div>

      {/* Contact Information Sections */}
      <div className="mt-7 space-y-5">
        {/* Phones */}
        {contact.phones.length > 0 && (
          <section aria-labelledby="sec-phones" className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5">
            <h3 id="sec-phones" className="text-xs font-semibold text-[var(--m3-on-surface-variant)] flex items-center gap-2">
              <Phone className="h-3.5 w-3.5" />
              Telefonnummern
            </h3>
            <div className="mt-3 divide-y divide-[var(--m3-outline-variant)]/50">
              {contact.phones.map((phone) => {
                const telHref = sanitizeHref(phone.value, 'tel');
                return (
                  <div key={phone.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      {telHref ? (
                        <a href={telHref} className="font-mono-tabular text-[0.95rem] font-medium text-[var(--m3-on-surface)] hover:text-[var(--m3-primary)] hover:underline">
                          {phone.value}
                        </a>
                      ) : (
                        <p className="font-mono-tabular text-[0.95rem] font-medium">{phone.value}</p>
                      )}
                      <p className="text-xs text-[var(--m3-on-surface-variant)]">{PHONE_LABEL[phone.type] || 'Telefon'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(phone.id, phone.value, 'Telefonnummer')}
                      aria-label={`Telefonnummer ${phone.value} kopieren`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-highest)] cursor-pointer"
                    >
                      {copiedId === phone.id ? <Check className="m3-icon-swap h-4 w-4 text-[var(--m3-success)]" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Emails */}
        {contact.emails.length > 0 && (
          <section aria-labelledby="sec-emails" className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5">
            <h3 id="sec-emails" className="text-xs font-semibold text-[var(--m3-on-surface-variant)] flex items-center gap-2">
              <Mail className="h-3.5 w-3.5" />
              E-Mail-Adressen
            </h3>
            <div className="mt-3 divide-y divide-[var(--m3-outline-variant)]/50">
              {contact.emails.map((email) => {
                const mailHref = sanitizeHref(email.value, 'mailto');
                return (
                  <div key={email.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      {mailHref ? (
                        <a href={mailHref} className="break-all text-[0.95rem] font-medium text-[var(--m3-on-surface)] hover:text-[var(--m3-primary)] hover:underline">
                          {email.value}
                        </a>
                      ) : (
                        <p className="break-all text-[0.95rem] font-medium">{email.value}</p>
                      )}
                      <p className="text-xs text-[var(--m3-on-surface-variant)]">{EMAIL_LABEL[email.type] || 'E-Mail'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(email.id, email.value, 'E-Mail')}
                      aria-label={`E-Mail-Adresse ${email.value} kopieren`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-highest)] cursor-pointer"
                    >
                      {copiedId === email.id ? <Check className="m3-icon-swap h-4 w-4 text-[var(--m3-success)]" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Addresses */}
        {contact.addresses.length > 0 && (
          <section aria-labelledby="sec-addr" className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5">
            <h3 id="sec-addr" className="text-xs font-semibold text-[var(--m3-on-surface-variant)] flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5" />
              Adressen
            </h3>
            <div className="mt-3 divide-y divide-[var(--m3-outline-variant)]/50">
              {contact.addresses.map((addr) => {
                const formatted = [addr.street, `${addr.postalCode} ${addr.city}`.trim(), addr.region, addr.country]
                  .filter(Boolean)
                  .join(', ');
                return (
                  <div key={addr.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="text-sm leading-relaxed">
                      <p className="font-medium text-[var(--m3-on-surface)]">{addr.street || '—'}</p>
                      <p className="text-[var(--m3-on-surface-variant)] tabular-nums">
                        {[addr.postalCode, addr.city].filter(Boolean).join(' ')}
                        {addr.region ? `, ${addr.region}` : ''}
                      </p>
                      {addr.country && <p className="text-[var(--m3-on-surface-variant)]">{addr.country}</p>}
                      <p className="mt-0.5 text-xs text-[var(--m3-on-surface-variant)]">{ADR_LABEL[addr.type] || 'Adresse'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(addr.id, formatted, 'Adresse')}
                      aria-label={`Adresse ${formatted} kopieren`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-highest)] cursor-pointer"
                    >
                      {copiedId === addr.id ? <Check className="m3-icon-swap h-4 w-4 text-[var(--m3-success)]" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Personal & Company Details */}
        {(contact.organization || contact.birthday || safeWebsite || contact.groups.length > 0) && (
          <section aria-labelledby="sec-meta" className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 space-y-4">
            <h3 id="sec-meta" className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">
              Weitere Angaben
            </h3>
            {contact.organization && (
              <div className="flex items-start gap-3">
                <Building2 className="h-4 w-4 mt-0.5 shrink-0 text-[var(--m3-on-surface-variant)]" />
                <div className="text-sm">
                  <p className="font-medium text-[var(--m3-on-surface)]">{contact.organization}</p>
                  {contact.jobTitle && <p className="text-xs text-[var(--m3-on-surface-variant)]">{contact.jobTitle}</p>}
                </div>
              </div>
            )}
            {contact.birthday && (
              <div className="flex items-center gap-3 text-sm">
                <Cake className="h-4 w-4 shrink-0 text-[var(--m3-on-surface-variant)]" />
                <span className="tabular-nums">{formatGermanDate(contact.birthday)}</span>
              </div>
            )}
            {contact.anniversary && (
              <div className="flex items-center gap-3 text-sm">
                <Heart className="h-4 w-4 shrink-0 text-[var(--m3-on-surface-variant)]" />
                <span className="tabular-nums">Jahrestag: {formatGermanDate(contact.anniversary)}</span>
              </div>
            )}
            {safeWebsite && (
              <div className="flex items-center gap-3 text-sm">
                <Globe className="h-4 w-4 shrink-0 text-[var(--m3-on-surface-variant)]" />
                <a
                  href={safeWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[var(--m3-primary)] hover:underline break-all"
                >
                  {safeWebsite.replace(/^https?:\/\//, '')}
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              </div>
            )}
            {contact.groups.length > 0 && (
              <div className="flex items-start gap-3">
                <Users className="h-4 w-4 mt-0.5 shrink-0 text-[var(--m3-on-surface-variant)]" />
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  {contact.groups.map((grp, idx) => (
                    <React.Fragment key={grp}>
                      {idx > 0 && <span aria-hidden="true" className="text-[var(--m3-on-surface-variant)]">·</span>}
                      {onSelectGroup ? (
                        <button
                          type="button"
                          onClick={() => onSelectGroup(grp)}
                          className="font-medium text-[var(--m3-primary)] hover:underline cursor-pointer"
                        >
                          {grp}
                        </button>
                      ) : (
                        <span className="font-medium">{grp}</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}
            {writableTargets.length > 0 && onMoveContact && contact.href && (
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--m3-outline-variant)]/40 pt-3">
                <ArrowRightLeft className="h-4 w-4 text-[var(--m3-on-surface-variant)]" />
                <span className="text-xs text-[var(--m3-on-surface-variant)]">Verschieben nach:</span>
                <M3Select
                  variant="compact"
                  ariaLabel="Kontakt in anderes Adressbuch verschieben"
                  placeholder="Adressbuch wählen …"
                  value=""
                  onChange={(targetUrl) => {
                    if (targetUrl) onMoveContact(contact, targetUrl);
                  }}
                  options={writableTargets.map((b) => ({
                    value: b.url,
                    label: b.displayName,
                    hint: b.isSystemBook ? 'System' : undefined,
                  }))}
                />
              </div>
            )}
          </section>
        )}

        {/* Notes */}
        {contact.notes && (
          <section aria-labelledby="sec-notes" className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5">
            <h3 id="sec-notes" className="text-xs font-semibold text-[var(--m3-on-surface-variant)] flex items-center gap-2">
              <StickyNote className="h-3.5 w-3.5" />
              Notizen
            </h3>
            <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-[var(--m3-on-surface)]">
              {contact.notes}
            </p>
          </section>
        )}
      </div>
    </article>
  );
};
