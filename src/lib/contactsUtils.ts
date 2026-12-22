import type { Contact, SortMode } from '../types/contacts';

export function getInitials(name: string): string {
  const withoutParens = name.replace(/\([^)]*\)/g, ' ');
  const parts = withoutParens
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/[^a-zA-ZäöüÄÖÜß]/g, ''))
    .filter((p) => p.length > 0 && !/^(dr|prof|herr|frau)$/i.test(p));
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_TONES = [
  'bg-sky-100 text-sky-900 dark:bg-sky-900/60 dark:text-sky-100',
  'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-100',
  'bg-indigo-100 text-indigo-900 dark:bg-indigo-900/60 dark:text-indigo-100',
  'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100',
  'bg-rose-100 text-rose-900 dark:bg-rose-900/60 dark:text-rose-100',
  'bg-teal-100 text-teal-900 dark:bg-teal-900/60 dark:text-teal-100',
];

export function getAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function sanitizeHref(raw: string | undefined, kind: 'web' | 'tel' | 'mailto'): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (kind === 'tel') {
    const cleaned = trimmed.replace(/[^0-9+*#,;]/g, '');
    return cleaned ? `tel:${cleaned}` : undefined;
  }
  if (kind === 'mailto') {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? `mailto:${encodeURIComponent(trimmed)}` : undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function filterAndSortContacts(
  contacts: Contact[],
  options: {
    query: string;
    groupFilter: string | null;
    onlyStarred?: boolean;
    sortMode: SortMode;
  }
): Contact[] {
  const q = options.query.trim().toLowerCase();

  const filtered = contacts.filter((c) => {
    if (options.onlyStarred && !c.starred) return false;
    if (options.groupFilter && !c.groups.includes(options.groupFilter)) return false;
    if (!q) return true;

    const haystack = [
      c.fullName,
      c.firstName,
      c.lastName,
      c.nickname || '',
      c.organization || '',
      c.jobTitle || '',
      c.notes || '',
      ...c.phones.map((p) => p.value),
      ...c.emails.map((e) => e.value),
      ...c.addresses.map((a) => `${a.street} ${a.postalCode} ${a.city} ${a.country}`),
      ...c.groups,
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });

  return [...filtered].sort((a, b) => {
    if (options.sortMode === 'recent') {
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    }
    const keyA = options.sortMode === 'lastName' ? a.lastName || a.fullName : a.firstName || a.fullName;
    const keyB = options.sortMode === 'lastName' ? b.lastName || b.fullName : b.firstName || b.fullName;
    return keyA.localeCompare(keyB, 'de', { sensitivity: 'base' });
  });
}

export function groupContactsByInitial(contacts: Contact[], sortMode: SortMode): Array<{ letter: string; items: Contact[] }> {
  if (sortMode === 'recent') {
    return [{ letter: 'Zuletzt aktualisiert', items: contacts }];
  }
  const map = new Map<string, Contact[]>();
  for (const contact of contacts) {
    const basis = sortMode === 'lastName' ? contact.lastName || contact.fullName : contact.firstName || contact.fullName;
    const ch = (basis.trim().charAt(0) || '#').toUpperCase();
    const letter = /[A-ZÄÖÜ]/.test(ch) ? ch : '#';
    const existing = map.get(letter);
    if (existing) existing.push(contact);
    else map.set(letter, [contact]);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b, 'de'))
    .map(([letter, items]) => ({ letter, items }));
}

const GERMAN_MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

export function formatGermanDate(dateStr: string | undefined): string {
  if (!dateStr) return '';
  // Yearless vCard 4.0 calendar date (--MM-DD)
  const yearless = dateStr.match(/^--(\d{2})-(\d{2})$/);
  if (yearless) {
    const mIdx = Number(yearless[1]) - 1;
    const day = Number(yearless[2]);
    if (mIdx >= 0 && mIdx < 12) return `${day}. ${GERMAN_MONTHS[mIdx]}`;
    return dateStr;
  }
  // Full pure calendar date (YYYY-MM-DD) — construct from numeric parts, never UTC ISO string
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
  if (match) {
    const isTimestamp = /T\d{2}:\d{2}/.test(dateStr);
    if (!isTimestamp) {
      const mIdx = Number(match[2]) - 1;
      const day = Number(match[3]);
      if (mIdx >= 0 && mIdx < 12) return `${day}. ${GERMAN_MONTHS[mIdx]} ${match[1]}`;
    }
  }
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return dateStr;
  return new Date(parsed).toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeSync(iso: string | undefined): string {
  if (!iso) return 'Noch nicht synchronisiert';
  const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 45) return 'Gerade eben';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `vor ${diffMin} Min.`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `vor ${diffHr} Std.`;
  return formatGermanDate(iso);
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
