import React, { useState } from 'react';
import { ArrowRight, Check, Pencil, Plus, Trash2, UserMinus, UserPlus, Users, X } from 'lucide-react';
import type { Contact, ContactGroup } from '../types/contacts';
import { Avatar } from './Avatar';

interface GroupsViewProps {
  contacts: Contact[];
  groups: ContactGroup[];
  onCreateGroup: (name: string, description: string, colorToken: ContactGroup['colorToken']) => void;
  onRenameGroup: (id: string, newName: string, description: string) => void;
  onDeleteGroup: (id: string) => void;
  onToggleMember: (groupName: string, contactUid: string) => void;
  onOpenGroupContacts: (groupName: string) => void;
}

const COLOR_DOT: Record<ContactGroup['colorToken'], string> = {
  blue: 'bg-sky-500',
  sage: 'bg-emerald-600',
  indigo: 'bg-indigo-500',
  berry: 'bg-rose-600',
  amber: 'bg-amber-600',
};

const COLOR_LABEL: Record<ContactGroup['colorToken'], string> = {
  blue: 'Fjordblau',
  sage: 'Salbeigrün',
  indigo: 'Irisviolett',
  berry: 'Beerenrot',
  amber: 'Bernstein',
};

export const GroupsView: React.FC<GroupsViewProps> = ({
  contacts,
  groups,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
  onToggleMember,
  onOpenGroupContacts,
}) => {
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(groups[0]?.id || null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newColor, setNewColor] = useState<ContactGroup['colorToken']>('blue');
  const [formError, setFormError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState('');

  const activeGroup = groups.find((g) => g.id === selectedGroupId) || groups[0] || null;
  const members = activeGroup ? contacts.filter((c) => c.groups.includes(activeGroup.name)) : [];
  const nonMembers = activeGroup
    ? contacts.filter(
        (c) =>
          !c.groups.includes(activeGroup.name) &&
          (!memberSearch.trim() || c.fullName.toLowerCase().includes(memberSearch.trim().toLowerCase()))
      )
    : [];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setFormError('Bitte einen Gruppennamen eingeben.');
      return;
    }
    if (groups.some((g) => g.name.toLowerCase() === trimmed.toLowerCase())) {
      setFormError('Eine Gruppe mit diesem Namen existiert bereits.');
      return;
    }
    onCreateGroup(trimmed, newDesc.trim(), newColor);
    setNewName('');
    setNewDesc('');
    setFormError(null);
    setShowCreateForm(false);
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editName.trim()) return;
    onRenameGroup(editingId, editName.trim(), editDesc.trim());
    setEditingId(null);
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-6 md:px-8 md:py-8 space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">Gruppen</h1>
          <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)]">
            {groups.length} Kategorien · synchronisierbar über vCard CATEGORIES mit Nextcloud und Android
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowCreateForm((v) => !v);
            setFormError(null);
          }}
          className="m3-transition m3-press inline-flex items-center gap-2 rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] hover:opacity-92 whitespace-nowrap cursor-pointer"
        >
          {showCreateForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showCreateForm ? 'Schließen' : 'Neue Gruppe'}
        </button>
      </header>

      {/* Create form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          className="m3-animate-expand rounded-3xl bg-[var(--m3-surface-container-low)] p-5 md:p-6 space-y-4"
        >
          <h2 className="text-base font-bold">Neue Kontaktgruppe anlegen</h2>
          {formError && (
            <p role="alert" className="rounded-2xl bg-[var(--m3-error-container)] px-4 py-2.5 text-xs font-semibold text-[var(--m3-on-error-container)]">
              {formError}
            </p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="grp-name" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                Gruppenname
              </label>
              <input
                id="grp-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="z. B. Projektteam"
                className="w-full rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-lowest)] px-4 py-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="grp-desc" className="mb-1.5 block text-xs font-semibold text-[var(--m3-on-surface-variant)]">
                Beschreibung (optional)
              </label>
              <input
                id="grp-desc"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Kurzer Hinweis zur Verwendung"
                className="w-full rounded-2xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-lowest)] px-4 py-2.5 text-sm"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[var(--m3-on-surface-variant)] mr-1">Farbe:</span>
              {(['blue', 'sage', 'indigo', 'berry', 'amber'] as const).map((token) => (
                <button
                  key={token}
                  type="button"
                  onClick={() => setNewColor(token)}
                  aria-label={`Farbe ${COLOR_LABEL[token]} wählen`}
                  aria-pressed={newColor === token}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border-2 cursor-pointer m3-transition ${
                    newColor === token ? 'border-[var(--m3-on-surface)] scale-105' : 'border-transparent'
                  }`}
                >
                  <span className={`h-6 w-6 rounded-full ${COLOR_DOT[token]}`} />
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="rounded-full bg-[var(--m3-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] cursor-pointer"
            >
              Gruppe speichern
            </button>
          </div>
        </form>
      )}

      {/* Groups master-detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 space-y-2.5">
          {groups.map((grp) => {
            const count = contacts.filter((c) => c.groups.includes(grp.name)).length;
            const active = activeGroup?.id === grp.id;
            return (
              <div
                key={grp.id}
                className={`rounded-3xl p-4 m3-transition ${
                  active
                    ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                    : 'bg-[var(--m3-surface-container-lowest)] hover:bg-[var(--m3-surface-container-low)]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedGroupId(grp.id)}
                    aria-pressed={active}
                    className="flex min-w-0 flex-1 items-center gap-3.5 text-left cursor-pointer"
                  >
                    <span className={`h-3.5 w-3.5 shrink-0 rounded-full ${COLOR_DOT[grp.colorToken]}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-display font-bold truncate">{grp.name}</p>
                      <p className="text-xs text-[var(--m3-on-surface-variant)] mt-0.5 tabular-nums">
                        {count} {count === 1 ? 'Kontakt' : 'Kontakte'}
                        {grp.description ? ` · ${grp.description}` : ''}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(grp.id);
                        setEditName(grp.name);
                        setEditDesc(grp.description || '');
                      }}
                      aria-label={`Gruppe ${grp.name} umbenennen`}
                      className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(grp.id)}
                      aria-label={`Gruppe ${grp.name} löschen`}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--m3-error)] hover:bg-[var(--m3-error-container)] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {confirmDeleteId === grp.id && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--m3-error-container)] px-3.5 py-2.5 text-xs text-[var(--m3-on-error-container)]">
                    <span>Nur die Gruppe entfernen (Kontakte bleiben erhalten)?</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-full bg-[var(--m3-surface-container-lowest)] px-3 py-1 font-semibold text-[var(--m3-on-surface)] cursor-pointer"
                      >
                        Abbrechen
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteGroup(grp.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-full bg-[var(--m3-error)] px-3 py-1 font-semibold text-[var(--m3-on-error)] cursor-pointer"
                      >
                        Löschen
                      </button>
                    </div>
                  </div>
                )}

                {editingId === grp.id && (
                  <form onSubmit={handleRenameSubmit} className="mt-3 space-y-2 border-t border-[var(--m3-outline-variant)]/50 pt-3">
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      aria-label="Neuer Gruppenname"
                      className="w-full rounded-xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-lowest)] px-3 py-2 text-xs text-[var(--m3-on-surface)]"
                    />
                    <input
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      aria-label="Neue Beschreibung"
                      placeholder="Beschreibung"
                      className="w-full rounded-xl border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-lowest)] px-3 py-2 text-xs text-[var(--m3-on-surface)]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer"
                      >
                        Abbrechen
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--m3-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--m3-on-primary)] cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" /> Speichern
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}

          {groups.length === 0 && (
            <div className="rounded-3xl bg-[var(--m3-surface-container-low)] p-8 text-center">
              <Users className="mx-auto h-8 w-8 text-[var(--m3-on-surface-variant)]" />
              <p className="mt-3 text-sm font-semibold">Noch keine Gruppen angelegt</p>
              <p className="mt-1 text-xs text-[var(--m3-on-surface-variant)]">
                Erstelle eine Gruppe wie „Familie“ oder „Arbeit“, um Kontakte zu organisieren.
              </p>
            </div>
          )}
        </div>

        {/* Members Panel */}
        <section className="lg:col-span-7 rounded-3xl bg-[var(--m3-surface-container-low)] p-5 md:p-6 space-y-5">
          {activeGroup ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold">{activeGroup.name}</h2>
                  <p className="text-xs text-[var(--m3-on-surface-variant)] mt-0.5 tabular-nums">
                    {members.length} zugeordnete {members.length === 1 ? 'Person' : 'Personen'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenGroupContacts(activeGroup.name)}
                  className="m3-transition inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-surface-container-lowest)] px-4 py-2 text-xs font-semibold text-[var(--m3-primary)] hover:bg-[var(--m3-primary-container)] cursor-pointer"
                >
                  In Kontakten öffnen
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Current members */}
              <div>
                <h3 className="mb-2.5 text-xs font-semibold text-[var(--m3-on-surface-variant)]">Aktuelle Mitglieder</h3>
                {members.length === 0 ? (
                  <p className="rounded-2xl bg-[var(--m3-surface-container-lowest)] p-4 text-sm text-[var(--m3-on-surface-variant)]">
                    Dieser Gruppe sind noch keine Kontakte zugeordnet.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--m3-outline-variant)]/40 rounded-2xl bg-[var(--m3-surface-container-lowest)] px-4">
                    {members.map((c) => (
                      <div key={c.uid} className="flex items-center justify-between gap-3 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar name={c.fullName} photoUrl={c.photoUrl} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{c.fullName}</p>
                            <p className="truncate text-xs text-[var(--m3-on-surface-variant)]">
                              {c.emails[0]?.value || c.phones[0]?.value || c.organization || 'Keine weiteren Angaben'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleMember(activeGroup.name, c.uid)}
                          aria-label={`${c.fullName} aus ${activeGroup.name} entfernen`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[var(--m3-error)] hover:bg-[var(--m3-error-container)] cursor-pointer whitespace-nowrap"
                        >
                          <UserMinus className="h-3.5 w-3.5" /> Entfernen
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Add members */}
              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[var(--m3-on-surface-variant)]">Kontakte hinzufügen</h3>
                  <input
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Name filtern..."
                    aria-label="Nicht zugeordnete Kontakte filtern"
                    className="rounded-full border border-[var(--m3-outline-variant)] bg-[var(--m3-surface-container-lowest)] px-3.5 py-1.5 text-xs"
                  />
                </div>
                {nonMembers.length === 0 ? (
                  <p className="text-xs text-[var(--m3-on-surface-variant)] py-2">
                    Alle passenden Kontakte sind bereits in dieser Gruppe.
                  </p>
                ) : (
                  <div className="max-lg:no-scrollbar divide-y divide-[var(--m3-outline-variant)]/40 rounded-2xl bg-[var(--m3-surface-container-lowest)] px-4 max-h-64 overflow-y-auto">
                    {nonMembers.slice(0, 12).map((c) => (
                      <div key={c.uid} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar name={c.fullName} photoUrl={c.photoUrl} size="sm" />
                          <span className="truncate text-sm font-medium">{c.fullName}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleMember(activeGroup.name, c.uid)}
                          aria-label={`${c.fullName} zu ${activeGroup.name} hinzufügen`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--m3-primary-container)] px-3 text-xs font-semibold text-[var(--m3-on-primary-container)] hover:opacity-90 cursor-pointer whitespace-nowrap"
                        >
                          <UserPlus className="h-3.5 w-3.5" /> Hinzufügen
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-[var(--m3-on-surface-variant)]">Wähle links eine Gruppe aus.</p>
          )}
        </section>
      </div>
    </div>
  );
};
