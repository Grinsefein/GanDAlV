import React from 'react';
import { CheckCircle2, EyeOff, GitMerge, Sparkles } from 'lucide-react';
import type { Contact, DuplicatePair } from '../types/contacts';
import { Avatar } from './Avatar';

interface DuplicatesViewProps {
  contacts: Contact[];
  duplicates: DuplicatePair[];
  dismissedCount: number;
  onMergePair: (pair: DuplicatePair) => void;
  onDismissPair: (pairId: string) => void;
  onMergeAll: () => void;
  onResetDismissed: () => void;
}

export const DuplicatesView: React.FC<DuplicatesViewProps> = ({
  contacts,
  duplicates,
  dismissedCount,
  onMergePair,
  onDismissPair,
  onMergeAll,
  onResetDismissed,
}) => {
  const byUid = new Map(contacts.map((c) => [c.uid, c]));

  return (
    <div className="m3-animate-view mx-auto max-w-5xl px-5 py-6 md:px-8 md:py-8 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">Duplikate finden</h1>
          <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)] tabular-nums">
            {duplicates.length} {duplicates.length === 1 ? 'mögliches Duplikat' : 'mögliche Duplikate'} erkannt · Abgleich über E-Mail, Rufnummer und Namensähnlichkeit
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dismissedCount > 0 && (
            <button
              type="button"
              onClick={onResetDismissed}
              className="rounded-full bg-[var(--m3-surface-container)] px-4 py-2.5 text-xs font-semibold text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
            >
              Ignorierte zurücksetzen ({dismissedCount})
            </button>
          )}
          {duplicates.length > 1 && (
            <button
              type="button"
              onClick={onMergeAll}
              className="m3-transition m3-press inline-flex items-center gap-2 rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] hover:opacity-92 cursor-pointer whitespace-nowrap"
            >
              <GitMerge className="h-4 w-4" />
              Alle zusammenführen
            </button>
          )}
        </div>
      </header>

      {duplicates.length === 0 ? (
        <div className="rounded-3xl bg-[var(--m3-surface-container-low)] px-6 py-14 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-[var(--m3-success)]" />
          <h2 className="mt-4 text-xl font-bold">Dein Adressbuch ist aufgeräumt</h2>
          <p className="mt-1.5 mx-auto max-w-md text-sm text-[var(--m3-on-surface-variant)]">
            Es wurden keine doppelten Kontakte anhand von Telefonnummern, E-Mail-Adressen oder ähnlichen Namen gefunden.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {duplicates.map((pair) => {
            const primary = byUid.get(pair.primaryUid);
            const secondary = byUid.get(pair.secondaryUid);
            if (!primary || !secondary) return null;

            return (
              <section
                key={pair.id}
                aria-label={`Duplikat-Vorschlag: ${primary.fullName} und ${secondary.fullName}`}
                className="rounded-3xl bg-[var(--m3-surface-container-low)] p-5 md:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start sm:items-center gap-2 text-xs text-[var(--m3-on-surface-variant)]">
                    <Sparkles className="h-4 w-4 text-[var(--m3-primary)] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                    <p className="leading-relaxed">
                      <span className="font-semibold text-[var(--m3-on-surface)] tabular-nums">
                        {pair.score}% Übereinstimmung
                      </span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{pair.explanation}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onDismissPair(pair.id)}
                      className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-highest)] cursor-pointer"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      Ignorieren
                    </button>
                    <button
                      type="button"
                      onClick={() => onMergePair(pair)}
                      className="m3-transition m3-press inline-flex items-center gap-1.5 rounded-full bg-[var(--m3-primary)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-primary)] hover:opacity-92 cursor-pointer whitespace-nowrap"
                    >
                      <GitMerge className="h-3.5 w-3.5" />
                      Zusammenführen
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {[
                    { c: primary, roleLabel: 'Hauptkontakt (bleibt erhalten)' },
                    { c: secondary, roleLabel: 'Zweiter Eintrag (wird ergänzt)' },
                  ].map(({ c, roleLabel }) => (
                    <div
                      key={c.uid}
                      className="rounded-2xl bg-[var(--m3-surface-container-lowest)] p-4 flex items-start gap-3.5"
                    >
                      <Avatar name={c.fullName} photoUrl={c.photoUrl} size="md" expressive />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-[0.7rem] font-semibold text-[var(--m3-on-surface-variant)]">{roleLabel}</p>
                        <p className="font-display text-base font-bold truncate">{c.fullName}</p>
                        {c.organization && (
                          <p className="text-xs text-[var(--m3-on-surface-variant)] truncate">{c.organization}</p>
                        )}
                        <div className="pt-1 space-y-0.5 text-xs font-mono-tabular text-[var(--m3-on-surface)]">
                          {c.phones.map((p) => (
                            <p key={p.id}>{p.value}</p>
                          ))}
                          {c.emails.map((e) => (
                            <p key={e.id} className="break-all font-sans">{e.value}</p>
                          ))}
                        </div>
                        {c.groups.length > 0 && (
                          <p className="pt-1 text-xs text-[var(--m3-on-surface-variant)]">
                            Gruppen: {c.groups.join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
