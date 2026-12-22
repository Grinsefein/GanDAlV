export type PhoneType = 'cell' | 'work' | 'home' | 'other';
export type EmailType = 'home' | 'work' | 'other';
export type AddressType = 'home' | 'work' | 'other';

export interface ContactPhone {
  id: string;
  value: string;
  type: PhoneType;
  /** Preserved raw vCard parameters (e.g. TYPE=CELL,VOICE;PREF=1) for lossless round-trip */
  rawParams?: string[];
  preferred?: boolean;
}

export interface ContactEmail {
  id: string;
  value: string;
  type: EmailType;
  rawParams?: string[];
  preferred?: boolean;
}

export interface ContactAddress {
  id: string;
  poBox?: string;
  extended?: string;
  street: string;
  city: string;
  postalCode: string;
  region: string;
  country: string;
  type: AddressType;
  rawParams?: string[];
  preferred?: boolean;
}

export type ContactKind = 'individual' | 'group' | 'org';

export interface Contact {
  uid: string;
  etag?: string;
  href?: string;
  addressbookUrl?: string;
  kind?: ContactKind;
  /** Preserved vCard version ('3.0' | '4.0') */
  vcardVersion?: '3.0' | '4.0';
  firstName: string;
  lastName: string;
  middleName?: string;
  namePrefix?: string;
  nameSuffix?: string;
  fullName: string;
  nickname?: string;
  organization?: string;
  jobTitle?: string;
  /** Pure calendar date string: 'YYYY-MM-DD' or yearless '--MM-DD' (never timezone-shifted) */
  birthday?: string;
  /** Pure calendar date string: 'YYYY-MM-DD' or yearless '--MM-DD' */
  anniversary?: string;
  website?: string;
  notes?: string;
  photoUrl?: string; // data:image/(jpeg|png|webp);base64,... or safe https URL
  /** Signals that user explicitly removed photo so serializer strips stale PHOTO line */
  photoRemoved?: boolean;
  phones: ContactPhone[];
  emails: ContactEmail[];
  addresses: ContactAddress[];
  groups: string[];
  /** Preserved MEMBER references if kind === 'group' */
  members?: string[];
  /** Preserved unknown / vendor-specific vCard lines (X-*, PRODID, IMPP, GEO, etc.) */
  extraProperties?: string[];
  starred?: boolean;
  updatedAt: string; // ISO string
  dirty?: boolean; // pending offline sync
  /** Conflict metadata if server returned 412 or 404 */
  conflictState?: 'etag_mismatch' | 'deleted_remote' | 'read_only';
  rawVCard?: string;
}

export interface ContactGroup {
  id: string;
  name: string;
  description?: string;
  colorToken: 'blue' | 'sage' | 'indigo' | 'berry' | 'amber';
  /** Present if backed by a Nextcloud/Apple KIND:group vCard resource */
  vcardUid?: string;
  href?: string;
  etag?: string;
  memberUids?: string[];
}

export type DuplicateReason = 'email' | 'phone' | 'name';

export interface DuplicatePair {
  id: string;
  primaryUid: string;
  secondaryUid: string;
  score: number; // 0..100
  reasons: DuplicateReason[];
  explanation: string;
}

export type SyncOperationType = 'upsert' | 'delete';

export interface SyncQueueItem {
  id: string;
  uid: string;
  operation: SyncOperationType;
  contactName: string;
  href?: string;
  etag?: string;
  addressbookUrl?: string;
  queuedAt: string;
  attempts: number;
  lastError?: string;
  status?: 'pending' | 'conflict' | 'not_found' | 'forbidden' | 'auth_expired' | 'error';
  serverVCard?: string;
  serverEtag?: string;
}

export interface SyncConflictInfo {
  uid: string;
  localContact: Contact;
  serverContact: Contact | null;
  kind: 'etag_mismatch' | 'deleted_remote';
  href?: string;
  serverEtag?: string;
  addressbookUrl?: string;
}

export interface BackupSnapshot {
  id: string;
  createdAt: string;
  label: string;
  contactCount: number;
  groupCount: number;
  source: 'manual' | 'auto' | 'pre-import';
  contacts: Contact[];
  groups: ContactGroup[];
}

export interface AddressbookInfo {
  url: string;
  displayName: string;
  ctag?: string;
  readOnly?: boolean;
  isSystemBook?: boolean;
}

export interface NextcloudConnection {
  serverUrl: string;
  username: string;
  addressbookUrl: string;
  addressbookName: string;
  connected: boolean;
  lastSyncAt?: string;
  autoSyncMinutes: number;
}

export interface SyncSummary {
  mode: 'ctag-skip' | 'delta' | 'full';
  fetchedCount: number;
  deletedCount: number;
  unchangedCount: number;
  durationMs: number;
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type DynamicPaletteId = 'fjord' | 'sage' | 'iris' | 'berry';
export type FontScaleId = 'sm' | 'md' | 'lg' | 'xl';
export type NavSection = 'contacts' | 'groups' | 'duplicates' | 'data' | 'settings';
export type SortMode = 'firstName' | 'lastName' | 'recent';

export interface AppSettings {
  theme: ThemeMode;
  palette: DynamicPaletteId;
  fontScale: FontScaleId;
  highContrast: boolean;
  reduceMotion: boolean;
  screenReaderHints: boolean;
  sortMode: SortMode;
  autoSyncMinutes: number;
  defaultAddressbookUrl?: string;
}
