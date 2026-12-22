import React, { useEffect, useRef, useState } from 'react';
import { Star, Trash2, CloudUpload } from 'lucide-react';
import type { Contact } from '../types/contacts';
import { Avatar } from './Avatar';

interface ContactListItemProps {
  contact: Contact;
  selected: boolean;
  entryIndex?: number;
  onSelect: (uid: string, ctrlKey?: boolean, shiftKey?: boolean) => void;
  onToggleStar: (uid: string) => void;
  onDelete: (uid: string) => void;
}

const SWIPE_THRESHOLD = 72;

export const ContactListItem: React.FC<ContactListItemProps> = ({
  contact,
  selected,
  entryIndex,
  onSelect,
  onToggleStar,
  onDelete,
}) => {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [starPop, setStarPop] = useState(false);
  const prevStarredRef = useRef(Boolean(contact.starred));
  const startXRef = useRef<number | null>(null);
  const movedRef = useRef(false);

  useEffect(() => {
    const nowStarred = Boolean(contact.starred);
    if (nowStarred && !prevStarredRef.current) {
      setStarPop(true);
      const t = window.setTimeout(() => setStarPop(false), 380);
      prevStarredRef.current = nowStarred;
      return () => window.clearTimeout(t);
    }
    prevStarredRef.current = nowStarred;
  }, [contact.starred]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return; // Swipe gesture focused on touch/pen; mouse uses click/buttons
    startXRef.current = e.clientX;
    movedRef.current = false;
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startXRef.current === null) return;
    const dx = e.clientX - startXRef.current;
    if (Math.abs(dx) > 8) movedRef.current = true;
    const clamped = Math.max(-108, Math.min(108, dx));
    setOffsetX(clamped);
  };

  const handlePointerEnd = () => {
    if (startXRef.current === null) return;
    if (offsetX >= SWIPE_THRESHOLD) {
      onToggleStar(contact.uid);
    } else if (offsetX <= -SWIPE_THRESHOLD) {
      onDelete(contact.uid);
    }
    startXRef.current = null;
    setIsDragging(false);
    setOffsetX(0);
  };

  const metaLine = [
    contact.organization || contact.phones[0]?.value || contact.emails[0]?.value,
    contact.groups[0],
  ]
    .filter(Boolean)
    .join(' · ');

  const staggerStyle =
    entryIndex !== undefined && entryIndex < 10
      ? { animationDelay: `${entryIndex * 28}ms` }
      : undefined;

  return (
    <div
      style={staggerStyle}
      className={`relative overflow-hidden rounded-2xl ${
        entryIndex !== undefined && entryIndex < 10 ? 'm3-animate-item' : ''
      }`}
    >
      {/* Touch swipe background reveals */}
      {Math.abs(offsetX) > 6 && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 flex items-center px-5 text-sm font-semibold ${
            offsetX > 0
              ? 'justify-start bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
              : 'justify-end bg-[var(--m3-error-container)] text-[var(--m3-on-error-container)]'
          }`}
        >
          {offsetX > 0 ? (
            <span className="inline-flex items-center gap-2">
              <Star className="h-4 w-4" />
              {contact.starred ? 'Favorit entfernen' : 'Favorit'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-2">
              Löschen
              <Trash2 className="h-4 w-4" />
            </span>
          )}
        </div>
      )}

      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          transform: offsetX !== 0 ? `translateX(${offsetX}px)` : undefined,
          transition: isDragging ? 'none' : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className={`group relative flex items-center gap-3 rounded-2xl px-3 py-2.5 m3-transition ${
          selected
            ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
            : 'bg-[var(--m3-surface-container-lowest)] hover:bg-[var(--m3-surface-container-low)] text-[var(--m3-on-surface)]'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            if (movedRef.current) {
              movedRef.current = false;
              return;
            }
            onSelect(contact.uid, e.ctrlKey || e.metaKey, e.shiftKey);
          }}
          aria-pressed={selected}
          aria-label={`Kontakt ${contact.fullName} öffnen`}
          className="flex min-w-0 flex-1 items-center gap-3.5 text-left min-h-[44px] cursor-pointer focus-visible:rounded-xl"
        >
          <Avatar name={contact.fullName} photoUrl={contact.photoUrl} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate font-display text-[0.95rem] font-semibold">
                {contact.fullName}
              </span>
              {contact.dirty && (
                <CloudUpload
                  className="h-3.5 w-3.5 shrink-0 text-[var(--m3-warning)]"
                  aria-label="Ausstehende Synchronisation"
                />
              )}
            </div>
            <p className="truncate text-xs text-[var(--m3-on-surface-variant)] mt-0.5 tabular-nums">
              {metaLine || 'Keine weiteren Details'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onToggleStar(contact.uid)}
          aria-label={contact.starred ? `${contact.fullName} aus Favoriten entfernen` : `${contact.fullName} als Favorit markieren`}
          aria-pressed={Boolean(contact.starred)}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full m3-transition cursor-pointer ${
            contact.starred
              ? 'text-[var(--m3-primary)] opacity-100'
              : 'text-[var(--m3-on-surface-variant)] opacity-40 hover:opacity-100 focus-visible:opacity-100'
          }`}
        >
          <Star
            className={`h-4 w-4 ${contact.starred ? 'fill-current' : ''} ${
              starPop ? 'm3-star-pop' : ''
            }`}
          />
        </button>
      </div>
    </div>
  );
};
