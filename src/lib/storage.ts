import type {
  AppSettings,
  BackupSnapshot,
  Contact,
  ContactGroup,
  SyncQueueItem,
} from '../types/contacts';
import { DEFAULT_SETTINGS, INITIAL_BACKUPS, INITIAL_CONTACTS, INITIAL_GROUPS } from './seedData';

const DB_NAME = 'kontakte_dav_offline_v1';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const FALLBACK_PREFIX = 'kontakte_dav_';

export interface PersistedState {
  contacts: Contact[];
  groups: ContactGroup[];
  syncQueue: SyncQueueItem[];
  dismissedDuplicates: string[];
  backups: BackupSnapshot[];
  settings: AppSettings;
  lastSyncAt?: string;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDatabase();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }
  try {
    const raw = localStorage.getItem(FALLBACK_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDatabase();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  try {
    localStorage.setItem(FALLBACK_PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage quota exceeded or unavailable
  }
}

export async function loadPersistedState(): Promise<PersistedState> {
  const [contacts, groups, syncQueue, dismissedDuplicates, backups, settings, lastSyncAt] = await Promise.all([
    idbGet<Contact[]>('contacts'),
    idbGet<ContactGroup[]>('groups'),
    idbGet<SyncQueueItem[]>('syncQueue'),
    idbGet<string[]>('dismissedDuplicates'),
    idbGet<BackupSnapshot[]>('backups'),
    idbGet<AppSettings>('settings'),
    idbGet<string>('lastSyncAt'),
  ]);

  return {
    contacts: Array.isArray(contacts) ? contacts : INITIAL_CONTACTS,
    groups: Array.isArray(groups) ? groups : INITIAL_GROUPS,
    syncQueue: Array.isArray(syncQueue) ? syncQueue : [],
    dismissedDuplicates: Array.isArray(dismissedDuplicates) ? dismissedDuplicates : [],
    backups: Array.isArray(backups) ? backups : INITIAL_BACKUPS,
    settings: settings ? { ...DEFAULT_SETTINGS, ...settings } : DEFAULT_SETTINGS,
    lastSyncAt: lastSyncAt || '2026-12-21T07:00:00.000Z',
  };
}

export async function savePersistedKey<K extends keyof PersistedState>(
  key: K,
  value: PersistedState[K]
): Promise<void> {
  await idbSet(key, value);
}

export function applyDemoReset(): PersistedState {
  return {
    contacts: INITIAL_CONTACTS,
    groups: INITIAL_GROUPS,
    syncQueue: [],
    dismissedDuplicates: [],
    backups: INITIAL_BACKUPS,
    settings: DEFAULT_SETTINGS,
    lastSyncAt: new Date().toISOString(),
  };
}
