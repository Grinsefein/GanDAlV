import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Cloud,
  CloudOff,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Star,
  Sun,
  Users,
  UserRound,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AddressbookInfo,
  AppSettings,
  BackupSnapshot,
  Contact,
  ContactGroup,
  DuplicatePair,
  NavSection,
  SortMode,
  SyncConflictInfo,
  SyncQueueItem,
  SyncSummary,
  ToolChangePreview,
} from './types/contacts';
import { DEFAULT_SETTINGS } from './lib/seedData';
import { applyDemoReset, loadPersistedState, savePersistedKey } from './lib/storage';
import { filterAndSortContacts, formatRelativeSync, groupContactsByInitial } from './lib/contactsUtils';
import { findDuplicates, mergeContacts } from './lib/duplicates';
import { buildHygieneReport } from './lib/toolsEngine';
import { contactToVCard, createBackupPayload, parseVCards } from './lib/vcard';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { ContactListItem } from './components/ContactListItem';
import { ContactDetailPane } from './components/ContactDetailPane';
import { ContactEditorModal } from './components/ContactEditorModal';
import { ConflictModal } from './components/ConflictModal';
import { ReAuthModal } from './components/ReAuthModal';
import { GroupsView } from './components/GroupsView';
import { ToolsHubView } from './components/tools/ToolsHubView';
import { DataBackupView } from './components/DataBackupView';
import { SettingsView } from './components/SettingsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { M3Select } from './components/m3';

interface ConnectedSession {
  token: string; // Held strictly in JS memory, never persisted to localStorage
  serverUrl: string;
  username: string;
  addressbooks: AddressbookInfo[];
  activeAddressbookUrl: string;
}

const makeQueueId = () => `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

export default function App() {
  const isOnline = useOnlineStatus();
  const [hydrated, setHydrated] = useState(false);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [dismissedDuplicates, setDismissedDuplicates] = useState<string[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [lastSyncAt, setLastSyncAt] = useState<string | undefined>(undefined);

  // Navigation & UI state
  const [activeNav, setActiveNav] = useState<NavSection>('contacts');
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<string | null>(null);
  const [onlyStarred, setOnlyStarred] = useState(false);

  // Helper to get single selected UID for detail view (backward compatibility)
  const selectedUid = selectedUids.size === 1 ? Array.from(selectedUids)[0] : null;
  const setSelectedUid = (uid: string | null) => {
    setSelectedUids(uid ? new Set([uid]) : new Set());
  };

  // Editor modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  
  // Inline editing state
  const [isInlineEditing, setIsInlineEditing] = useState(false);
  const [inlineEditingContact, setInlineEditingContact] = useState<Contact | null>(null);

  // Nextcloud live CardDAV session (in-memory token)
  const [session, setSession] = useState<ConnectedSession | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [ctagByBook, setCtagByBook] = useState<Record<string, string>>({});
  const [lastSyncSummary, setLastSyncSummary] = useState<SyncSummary | null>(null);
  const [activeConflict, setActiveConflict] = useState<SyncConflictInfo | null>(null);
  const [reAuthOpen, setReAuthOpen] = useState(false);

  // Refs for fresh values inside async sync callbacks
  const contactsRef = useRef<Contact[]>(contacts);
  const groupsRef = useRef<ContactGroup[]>(groups);
  const syncQueueRef = useRef<SyncQueueItem[]>(syncQueue);
  const ctagByBookRef = useRef<Record<string, string>>(ctagByBook);
  useEffect(() => {
    contactsRef.current = contacts;
  }, [contacts]);
  useEffect(() => {
    groupsRef.current = groups;
  }, [groups]);
  useEffect(() => {
    syncQueueRef.current = syncQueue;
  }, [syncQueue]);
  useEffect(() => {
    ctagByBookRef.current = ctagByBook;
  }, [ctagByBook]);

  // Spatial navigation & context-aware motion state
  const [navDirection, setNavDirection] = useState<'none' | 'forward' | 'backward'>('none');
  const [detailTransition, setDetailTransition] = useState<
    'm3-animate-detail' | 'm3-detail-next' | 'm3-detail-prev' | 'm3-detail-push'
  >('m3-animate-detail');
  const [syncDoneFlash, setSyncDoneFlash] = useState(false);
  const wasSyncingRef = useRef(false);
  useEffect(() => {
    if (wasSyncingRef.current && !syncing) {
      setSyncDoneFlash(true);
      const t = window.setTimeout(() => setSyncDoneFlash(false), 980);
      wasSyncingRef.current = syncing;
      return () => window.clearTimeout(t);
    }
    wasSyncingRef.current = syncing;
  }, [syncing]);

  // Feedback snackbar & screenreader live region
  const [toast, setToast] = useState<string | null>(null);
  const [toastClosing, setToastClosing] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const toastTimerRef = useRef<number | null>(null);
  const toastExitTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const notify = useCallback(
    (msg: string) => {
      setToastClosing(false);
      setToast(msg);
      if (settings.screenReaderHints) {
        setLiveAnnouncement(msg);
      }
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (toastExitTimerRef.current) window.clearTimeout(toastExitTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setToastClosing(true);
        toastExitTimerRef.current = window.setTimeout(() => {
          setToast(null);
          setToastClosing(false);
        }, 190);
      }, 3000);
    },
    [settings.screenReaderHints]
  );

  const NAV_ORDER: NavSection[] = ['contacts', 'groups', 'duplicates', 'data', 'settings'];
  const navigateTo = useCallback(
    (target: NavSection) => {
      setActiveNav((current) => {
        if (current === target) return current;
        const fromIdx = NAV_ORDER.indexOf(current);
        const toIdx = NAV_ORDER.indexOf(target);
        setNavDirection(toIdx > fromIdx ? 'forward' : 'backward');
        return target;
      });
    },
    []
  );

  // Load persisted offline data on mount
  useEffect(() => {
    let active = true;
    loadPersistedState().then((data) => {
      if (!active) return;
      setContacts(data.contacts);
      setGroups(data.groups);
      setSyncQueue(data.syncQueue);
      setDismissedDuplicates(data.dismissedDuplicates);
      setBackups(data.backups);
      setSettings(data.settings);
      setLastSyncAt(data.lastSyncAt);
      if (data.contacts.length > 0) {
        setSelectedUid(data.contacts[0].uid);
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist changes to IndexedDB
  useEffect(() => {
    if (!hydrated) return;
    void savePersistedKey('contacts', contacts);
  }, [contacts, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void savePersistedKey('groups', groups);
  }, [groups, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void savePersistedKey('syncQueue', syncQueue);
  }, [syncQueue, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void savePersistedKey('dismissedDuplicates', dismissedDuplicates);
  }, [dismissedDuplicates, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void savePersistedKey('backups', backups);
  }, [backups, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void savePersistedKey('settings', settings);
  }, [settings, hydrated]);

  useEffect(() => {
    if (!hydrated || !lastSyncAt) return;
    void savePersistedKey('lastSyncAt', lastSyncAt);
  }, [lastSyncAt, hydrated]);

  // Apply theme, palette, font scale, contrast, and reduced motion on <html>
  const [resolvedDark, setResolvedDark] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const compute = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && mq.matches);
      setResolvedDark(dark);
      document.documentElement.classList.toggle('dark', dark);
    };
    compute();
    mq.addEventListener('change', compute);
    return () => mq.removeEventListener('change', compute);
  }, [settings.theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-palette', settings.palette);
    root.setAttribute('data-font-scale', settings.fontScale);
    root.setAttribute('data-contrast', settings.highContrast ? 'high' : 'normal');
    root.setAttribute('data-motion', settings.reduceMotion ? 'reduced' : 'normal');
  }, [settings.palette, settings.fontScale, settings.highContrast, settings.reduceMotion]);

  // Derived lists
  const filteredContacts = useMemo(
    () =>
      filterAndSortContacts(contacts, {
        query: searchQuery,
        groupFilter,
        onlyStarred,
        sortMode: settings.sortMode,
      }),
    [contacts, searchQuery, groupFilter, onlyStarred, settings.sortMode]
  );

  // Multi-selection handlers
  const handleSelectContact = (uid: string, ctrlKey: boolean = false, shiftKey: boolean = false) => {
    if (ctrlKey) {
      // Toggle selection
      setSelectedUids((prev) => {
        const next = new Set(prev);
        if (next.has(uid)) {
          next.delete(uid);
        } else {
          next.add(uid);
        }
        return next;
      });
    } else if (shiftKey && selectedUids.size > 0) {
      // Range selection
      const lastSelected = Array.from(selectedUids).pop();
      if (lastSelected) {
        const lastIndex = filteredContacts.findIndex((c) => c.uid === lastSelected);
        const currentIndex = filteredContacts.findIndex((c) => c.uid === uid);
        if (lastIndex !== -1 && currentIndex !== -1) {
          const start = Math.min(lastIndex, currentIndex);
          const end = Math.max(lastIndex, currentIndex);
          const rangeUids = filteredContacts.slice(start, end + 1).map((c) => c.uid);
          setSelectedUids((prev) => new Set([...prev, ...rangeUids]));
          return;
        }
      }
      setSelectedUids(new Set([uid]));
    } else {
      // Single selection
      setSelectedUids(new Set([uid]));
    }
  };

  const handleSelectAll = () => {
    setSelectedUids(new Set(filteredContacts.map((c) => c.uid)));
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'a' && activeNav === 'contacts') {
        e.preventDefault();
        handleSelectAll();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredContacts, activeNav]);

  const groupedSections = useMemo(
    () => groupContactsByInitial(filteredContacts, settings.sortMode),
    [filteredContacts, settings.sortMode]
  );

  const duplicates = useMemo(
    () => findDuplicates(contacts, dismissedDuplicates),
    [contacts, dismissedDuplicates]
  );

  const toolsBadgeCount = useMemo(
    () =>
      buildHygieneReport(contacts, groups, duplicates, settings.defaultCountryCode || '+49').issues.length,
    [contacts, groups, duplicates, settings.defaultCountryCode]
  );

  const selectedContact = useMemo(
    () => contacts.find((c) => c.uid === selectedUid) || filteredContacts[0] || null,
    [contacts, selectedUid, filteredContacts]
  );

  const activeBook = useMemo(
    () => session?.addressbooks.find((b) => b.url === session.activeAddressbookUrl) || null,
    [session]
  );
  const isActiveReadOnly = Boolean(activeBook?.readOnly);

  // Sync keyboard shortcuts: "/" focuses search, "Escape" closes editor
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === 'Escape' && editorOpen) {
        setEditorOpen(false);
        return;
      }
      if (!typing && e.key === '/' && activeNav === 'contacts') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editorOpen, activeNav]);

  // Announce search results gently for screen readers
  useEffect(() => {
    if (!hydrated || !settings.screenReaderHints) return;
    if (searchQuery.trim()) {
      setLiveAnnouncement(`${filteredContacts.length} Treffer für ${searchQuery}`);
    }
  }, [filteredContacts.length, searchQuery, hydrated, settings.screenReaderHints]);

  // Queue helper
  const enqueueOperation = useCallback((item: Omit<SyncQueueItem, 'id' | 'queuedAt' | 'attempts'>) => {
    setSyncQueue((prev) => {
      const withoutPrev = prev.filter((q) => q.uid !== item.uid);
      return [
        ...withoutPrev,
        {
          ...item,
          id: makeQueueId(),
          queuedAt: new Date().toISOString(),
          attempts: 0,
        },
      ];
    });
  }, []);

  // High-performance CardDAV batch + CTag/ETag delta sync runner
  const runCardDavSync = useCallback(
    async (
      activeSession: ConnectedSession | null = session,
      silent = false,
      options?: { forceFull?: boolean }
    ) => {
      if (!activeSession || !isOnline) {
        if (!silent) {
          notify(
            isOnline
              ? 'Kein Nextcloud-Server verbunden – lokal gespeichert'
              : 'Offline – Änderungen werden vorgemerkt'
          );
        }
        return;
      }
      const forceFull = options?.forceFull === true;
      const targetBookUrl = activeSession.activeAddressbookUrl;
      setSyncing(true);
      try {
        const headers = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeSession.token}`,
        };

        // 1. Batch-flush queued offline mutations (skip already-conflicted items until resolved)
        const currentQueue = syncQueueRef.current;
        const currentContacts = contactsRef.current;
        const toSend = currentQueue.filter(
          (item) => item.status !== 'conflict' && item.status !== 'not_found'
        );
        const keptAsIs = currentQueue.filter(
          (item) => item.status === 'conflict' || item.status === 'not_found'
        );

        let updatedContactsSnapshot = currentContacts;
        const remainingQueue: SyncQueueItem[] = [...keptAsIs];
        let firstConflictToShow: SyncConflictInfo | null = null;
        let authExpired = false;
        let flushedCount = 0;

        if (toSend.length > 0) {
          const operations = toSend
            .map((item) => {
              const target = currentContacts.find((c) => c.uid === item.uid);
              const bookUrl = item.addressbookUrl || target?.addressbookUrl || targetBookUrl;
              if (item.operation === 'delete') {
                if (!item.href) return null;
                return {
                  id: item.id,
                  uid: item.uid,
                  operation: 'delete' as const,
                  href: item.href,
                  etag: item.etag,
                };
              }
              if (!target) return null;
              return {
                id: item.id,
                uid: item.uid,
                operation: 'upsert' as const,
                addressbookUrl: bookUrl,
                href: target.href,
                etag: target.etag,
                vcard: contactToVCard(target),
              };
            })
            .filter((op): op is NonNullable<typeof op> => op !== null);

          if (operations.length > 0) {
            const batchRes = await fetch('/api/carddav/batch', {
              method: 'POST',
              headers,
              body: JSON.stringify({ operations }),
            });

            if (batchRes.status === 401) {
              setReAuthOpen(true);
              if (!silent) notify('Sitzung abgelaufen – Entwürfe bleiben lokal erhalten');
              return;
            }

            if (!batchRes.ok) {
              const errJson = (await batchRes.json().catch(() => ({}))) as { error?: string };
              throw new Error(errJson.error || 'Batch-Synchronisation fehlgeschlagen');
            }

            const batchData = (await batchRes.json()) as {
              results: Array<{
                id?: string;
                uid: string;
                status: 'ok' | 'conflict' | 'not_found' | 'forbidden' | 'auth_expired' | 'error';
                href?: string;
                etag?: string;
                serverVCard?: string;
                serverEtag?: string;
                error?: string;
              }>;
            };

            const resultsById = new Map(batchData.results.map((r) => [r.id || r.uid, r]));
            const patchedContacts = new Map<string, Partial<Contact>>();

            for (const item of toSend) {
              const r = resultsById.get(item.id) || resultsById.get(item.uid);
              if (!r) continue;
              if (r.status === 'ok') {
                flushedCount++;
                if (item.operation === 'upsert') {
                  patchedContacts.set(item.uid, {
                    href: r.href ?? item.href,
                    etag: r.etag,
                    addressbookUrl: item.addressbookUrl || targetBookUrl,
                    dirty: false,
                    conflictState: undefined,
                  });
                }
              } else if (r.status === 'auth_expired') {
                authExpired = true;
                remainingQueue.push({ ...item, status: 'auth_expired', lastError: r.error });
              } else if (r.status === 'conflict') {
                remainingQueue.push({
                  ...item,
                  status: 'conflict',
                  serverVCard: r.serverVCard,
                  serverEtag: r.serverEtag,
                  lastError: r.error,
                });
                patchedContacts.set(item.uid, { conflictState: 'etag_mismatch' });
                const localTarget = currentContacts.find((c) => c.uid === item.uid);
                if (localTarget && !firstConflictToShow) {
                  const serverParsed = r.serverVCard
                    ? parseVCards(r.serverVCard, { href: r.href, etag: r.serverEtag })[0] || null
                    : null;
                  firstConflictToShow = {
                    uid: item.uid,
                    localContact: localTarget,
                    serverContact: serverParsed,
                    kind: 'etag_mismatch',
                    href: r.href || localTarget.href,
                    serverEtag: r.serverEtag,
                    addressbookUrl: item.addressbookUrl || localTarget.addressbookUrl || targetBookUrl,
                  };
                }
              } else if (r.status === 'not_found') {
                remainingQueue.push({
                  ...item,
                  status: 'not_found',
                  lastError: r.error,
                });
                patchedContacts.set(item.uid, { conflictState: 'deleted_remote' });
                const localTarget = currentContacts.find((c) => c.uid === item.uid);
                if (localTarget && !firstConflictToShow) {
                  firstConflictToShow = {
                    uid: item.uid,
                    localContact: localTarget,
                    serverContact: null,
                    kind: 'deleted_remote',
                    href: r.href || localTarget.href,
                    addressbookUrl: item.addressbookUrl || localTarget.addressbookUrl || targetBookUrl,
                  };
                }
              } else {
                remainingQueue.push({
                  ...item,
                  attempts: item.attempts + 1,
                  status: r.status === 'forbidden' ? 'forbidden' : 'error',
                  lastError: r.error || 'Synchronisationsfehler',
                });
              }
            }

            if (patchedContacts.size > 0) {
              updatedContactsSnapshot = currentContacts.map((c) => {
                const patch = patchedContacts.get(c.uid);
                return patch ? { ...c, ...patch } : c;
              });
              setContacts(updatedContactsSnapshot);
            }
          }
        }

        setSyncQueue(remainingQueue);
        if (firstConflictToShow) {
          setActiveConflict(firstConflictToShow);
        }
        if (authExpired) {
          setReAuthOpen(true);
          if (!silent) notify('Sitzung abgelaufen – bitte erneut anmelden');
          return;
        }

        // 2. High-speed CTag + ETag delta sync
        const knownEtags: Record<string, string> = {};
        if (!forceFull) {
          for (const c of updatedContactsSnapshot) {
            if (c.href && c.etag && (!c.addressbookUrl || c.addressbookUrl === targetBookUrl)) {
              knownEtags[c.href] = c.etag;
            }
          }
          for (const g of groupsRef.current) {
            if (g.href && g.etag) {
              knownEtags[g.href] = g.etag;
            }
          }
        }
        const knownCtag = forceFull ? undefined : ctagByBookRef.current[targetBookUrl];

        const syncRes = await fetch('/api/carddav/sync', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            addressbookUrl: targetBookUrl,
            knownEtags,
            knownCtag,
            forceFull,
          }),
        });

        if (syncRes.status === 401) {
          setReAuthOpen(true);
          if (!silent) notify('Sitzung abgelaufen – Entwürfe bleiben erhalten');
          return;
        }
        if (!syncRes.ok) {
          const errJson = (await syncRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || 'Abruf vom Nextcloud-Server fehlgeschlagen');
        }

        const data = (await syncRes.json()) as {
          mode: 'ctag-skip' | 'delta' | 'full';
          ctag?: string;
          items: Array<{ href: string; etag?: string; vcard: string }>;
          deletedHrefs: string[];
          unchangedCount: number;
          durationMs: number;
          syncedAt: string;
        };

        if (data.ctag) {
          setCtagByBook((prev) => ({ ...prev, [targetBookUrl]: data.ctag! }));
        }

        setLastSyncAt(data.syncedAt);
        setLastSyncSummary({
          mode: data.mode,
          fetchedCount: data.items.length,
          deletedCount: data.deletedHrefs.length,
          unchangedCount: data.unchangedCount,
          durationMs: data.durationMs,
        });

        if (data.mode === 'ctag-skip') {
          if (!silent) {
            notify(
              flushedCount > 0
                ? `${flushedCount} Änderungen übertragen · Server unverändert (${data.durationMs} ms)`
                : `Bereits aktuell (CTag unverändert, ${data.durationMs} ms)`
            );
          }
          return;
        }

        const deletedSet = new Set(data.deletedHrefs);
        const fetchedContacts: Contact[] = [];
        const fetchedGroupVCards: Contact[] = [];
        const discoveredGroupNames = new Set<string>();

        for (const entry of data.items) {
          const parsedList = parseVCards(entry.vcard, { href: entry.href, etag: entry.etag });
          for (const parsed of parsedList) {
            if (parsed.kind === 'group') {
              fetchedGroupVCards.push({ ...parsed, addressbookUrl: targetBookUrl, dirty: false });
            } else {
              fetchedContacts.push({ ...parsed, addressbookUrl: targetBookUrl, dirty: false });
              parsed.groups.forEach((g) => discoveredGroupNames.add(g));
            }
          }
        }

        setContacts((prev) => {
          // On full sync (e.g. switching addressbook), replace remote clean records for that book
          const byKey = new Map<string, Contact>();
          if (data.mode === 'delta') {
            for (const existing of prev) {
              if (existing.href && deletedSet.has(existing.href) && !existing.dirty && !existing.conflictState) {
                continue;
              }
              byKey.set(existing.href || existing.uid, existing);
            }
          } else {
            // Preserve local unsaved drafts & conflicts
            for (const existing of prev) {
              if (existing.dirty || existing.conflictState) {
                byKey.set(existing.href || existing.uid, existing);
              }
            }
          }

          for (const remote of fetchedContacts) {
            const key = remote.href || remote.uid;
            const localMatch =
              byKey.get(key) ||
              Array.from(byKey.values()).find((c) => c.uid === remote.uid);
            // Never overwrite unsaved local drafts or unresolved conflicts silently
            if (localMatch && (localMatch.dirty || localMatch.conflictState)) {
              continue;
            }
            if (localMatch && localMatch.href && localMatch.href !== remote.href) {
              byKey.delete(localMatch.href);
            }
            byKey.set(key, remote);
          }

          return Array.from(byKey.values());
        });

        setGroups((prev) => {
          const paletteCycle: ContactGroup['colorToken'][] = ['blue', 'sage', 'indigo', 'berry', 'amber'];
          const next = prev.filter((g) => !(g.href && deletedSet.has(g.href)));
          const existingByName = new Map(next.map((g) => [g.name.toLowerCase(), g]));
          let idx = next.length;

          // Register KIND:group vCards separately so they never clutter the people list
          for (const gv of fetchedGroupVCards) {
            const nameKey = gv.fullName.toLowerCase();
            const existing = existingByName.get(nameKey);
            if (existing) {
              existing.vcardUid = gv.uid;
              existing.href = gv.href;
              existing.etag = gv.etag;
              existing.memberUids = gv.members;
            } else {
              const newGrp: ContactGroup = {
                id: `grp_v_${gv.uid}`,
                name: gv.fullName,
                description: gv.notes,
                colorToken: paletteCycle[idx % paletteCycle.length],
                vcardUid: gv.uid,
                href: gv.href,
                etag: gv.etag,
                memberUids: gv.members,
              };
              next.push(newGrp);
              existingByName.set(nameKey, newGrp);
              idx++;
            }
          }

          discoveredGroupNames.forEach((name) => {
            if (!existingByName.has(name.toLowerCase())) {
              const newGrp: ContactGroup = {
                id: `grp_${name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${idx}`,
                name,
                colorToken: paletteCycle[idx % paletteCycle.length],
              };
              next.push(newGrp);
              existingByName.set(name.toLowerCase(), newGrp);
              idx++;
            }
          });

          return next;
        });

        if (!silent) {
          if (firstConflictToShow) {
            notify('Konflikt erkannt – bitte im Vergleichsdialog auflösen');
          } else if (data.mode === 'delta') {
            notify(
              `Delta-Sync (${data.durationMs} ms): ${fetchedContacts.length} aktualisiert · ${data.unchangedCount} unverändert`
            );
          } else {
            notify(`Synchronisiert (${data.durationMs} ms): ${fetchedContacts.length} Kontakte geladen`);
          }
        }
      } catch (err) {
        if (!silent) notify(err instanceof Error ? err.message : 'Synchronisation fehlgeschlagen');
      } finally {
        setSyncing(false);
      }
    },
    [session, isOnline, notify]
  );

  // Auto-sync when reconnecting online (only when pending non-conflicted items exist)
  const pendingUploadCount = useMemo(
    () => syncQueue.filter((q) => q.status !== 'conflict' && q.status !== 'not_found').length,
    [syncQueue]
  );
  useEffect(() => {
    if (isOnline && session && pendingUploadCount > 0 && !reAuthOpen) {
      void runCardDavSync(session, false);
    }
  }, [isOnline, session, pendingUploadCount, reAuthOpen, runCardDavSync]);

  // Periodic auto-sync timer
  useEffect(() => {
    if (!session || settings.autoSyncMinutes <= 0 || reAuthOpen) return;
    const ms = settings.autoSyncMinutes * 60 * 1000;
    const timer = window.setInterval(() => {
      if (navigator.onLine) void runCardDavSync(session, true);
    }, ms);
    return () => window.clearInterval(timer);
  }, [session, settings.autoSyncMinutes, reAuthOpen, runCardDavSync]);

  // Handlers
  const handleConnect = async (serverUrl: string, username: string, appPassword: string) => {
    const res = await fetch('/api/carddav/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverUrl, username, appPassword }),
    });
    const payload = (await res.json()) as {
      token?: string;
      serverUrl?: string;
      username?: string;
      addressbooks?: AddressbookInfo[];
      error?: string;
    };
    if (!res.ok || !payload.token || !payload.addressbooks?.length) {
      throw new Error(payload.error || 'Verbindung fehlgeschlagen.');
    }
    const defaultBook =
      payload.addressbooks.find((b) => !b.readOnly) || payload.addressbooks[0];
    const newSession: ConnectedSession = {
      token: payload.token,
      serverUrl: payload.serverUrl || serverUrl,
      username: payload.username || username,
      addressbooks: payload.addressbooks,
      activeAddressbookUrl: defaultBook.url,
    };
    setSession(newSession);
    notify(`Verbunden mit ${defaultBook.displayName}`);
    await runCardDavSync(newSession, false, { forceFull: true });
  };

  const handleReAuthenticate = async (appPassword: string) => {
    if (!session) return;
    const res = await fetch('/api/carddav/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serverUrl: session.serverUrl,
        username: session.username,
        appPassword,
      }),
    });
    const payload = (await res.json()) as {
      token?: string;
      serverUrl?: string;
      username?: string;
      addressbooks?: AddressbookInfo[];
      error?: string;
    };
    if (!res.ok || !payload.token || !payload.addressbooks?.length) {
      throw new Error(payload.error || 'Erneute Anmeldung fehlgeschlagen.');
    }
    const keptUrl = payload.addressbooks.some((b) => b.url === session.activeAddressbookUrl)
      ? session.activeAddressbookUrl
      : payload.addressbooks[0].url;
    const refreshed: ConnectedSession = {
      token: payload.token,
      serverUrl: payload.serverUrl || session.serverUrl,
      username: payload.username || session.username,
      addressbooks: payload.addressbooks,
      activeAddressbookUrl: keptUrl,
    };
    setSession(refreshed);
    setReAuthOpen(false);
    notify('Sitzung erneuert – ausstehende Änderungen werden übertragen');
    await runCardDavSync(refreshed, false);
  };

  const handleDisconnect = async () => {
    if (session) {
      await fetch('/api/carddav/disconnect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      }).catch(() => {});
    }
    setSession(null);
    setReAuthOpen(false);
    setLastSyncSummary(null);
    notify('Nextcloud-Verbindung getrennt');
  };

  const handleSaveContact = (saved: Contact, isNew: boolean) => {
    if (isActiveReadOnly) {
      notify('Dieses Adressbuch ist schreibgeschützt.');
      return;
    }
    const enriched: Contact = {
      ...saved,
      addressbookUrl: saved.addressbookUrl || session?.activeAddressbookUrl,
      conflictState: undefined,
      dirty: true,
      updatedAt: new Date().toISOString(),
      isUnsaved: undefined, // Remove unsaved flag when saved
    };
    setContacts((prev) => {
      if (isNew) return [enriched, ...prev];
      return prev.map((c) => (c.uid === enriched.uid ? enriched : c));
    });
    enqueueOperation({
      uid: enriched.uid,
      operation: 'upsert',
      contactName: enriched.fullName,
      href: enriched.href,
      etag: enriched.etag,
      addressbookUrl: enriched.addressbookUrl,
      status: 'pending',
    });
    setSelectedUid(enriched.uid);
    setEditorOpen(false);
    setEditingContact(null);
    setIsInlineEditing(false);
    setInlineEditingContact(null);
    setMobileShowDetail(true);
    notify(isNew ? `Kontakt „${enriched.fullName}“ angelegt` : `Änderungen für „${enriched.fullName}“ gespeichert`);
  };

  const handleStartInlineEdit = () => {
    if (isActiveReadOnly) {
      notify('Dieses Adressbuch ist schreibgeschützt.');
      return;
    }
    
    // Check if there's already an unsaved contact with no actual content
    const existingUnsaved = contacts.find((c) => 
      c.isUnsaved && 
      !c.firstName && 
      !c.lastName && 
      !c.organization &&
      c.phones.every((p) => !p.value) &&
      c.emails.every((e) => !e.value) &&
      c.addresses.length === 0
    );
    
    if (existingUnsaved) {
      // Reuse existing empty unsaved contact
      setInlineEditingContact(existingUnsaved);
      setIsInlineEditing(true);
      setSelectedUid(existingUnsaved.uid);
      setMobileShowDetail(true);
      return;
    }
    
    const newUid = `new_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    
    // Auto-increment name if "Neuer Kontakt" already exists
    let fullName = 'Neuer Kontakt';
    let counter = 1;
    while (contacts.some((c) => c.fullName === fullName)) {
      counter++;
      fullName = `Neuer Kontakt ${counter}`;
    }
    
    const newContact: Contact = {
      uid: newUid,
      firstName: '',
      lastName: '',
      fullName,
      phones: [{ id: `tel_${Date.now()}`, value: '', type: 'cell' }],
      emails: [{ id: `em_${Date.now()}`, value: '', type: 'home' }],
      addresses: [],
      groups: [],
      dirty: false,
      updatedAt: new Date().toISOString(),
      isUnsaved: true,
    };
    setContacts((prev) => [newContact, ...prev]);
    setInlineEditingContact(newContact);
    setIsInlineEditing(true);
    setSelectedUid(newUid);
    setMobileShowDetail(true);
  };

  const handleCancelInlineEdit = () => {
    setIsInlineEditing(false);
    setInlineEditingContact(null);
    setSelectedUid(null);
    setMobileShowDetail(false);
    // Remove unsaved contact from contacts array
    setContacts((prev) => prev.filter((c) => !c.isUnsaved));
  };

  const handleDeleteContact = (uid: string) => {
    if (isActiveReadOnly) {
      notify('Dieses Adressbuch ist schreibgeschützt.');
      return;
    }
    const target = contacts.find((c) => c.uid === uid);
    if (!target) return;
    setContacts((prev) => prev.filter((c) => c.uid !== uid));
    enqueueOperation({
      uid: target.uid,
      operation: 'delete',
      contactName: target.fullName,
      href: target.href,
      etag: target.etag,
      addressbookUrl: target.addressbookUrl || session?.activeAddressbookUrl,
      status: 'pending',
    });
    if (selectedUid === uid) {
      setSelectedUid(null);
      setMobileShowDetail(false);
    }
    notify(`„${target.fullName}“ gelöscht`);
  };

  const handleToggleStar = (uid: string) => {
    if (isActiveReadOnly) {
      notify('Dieses Adressbuch ist schreibgeschützt.');
      return;
    }
    setContacts((prev) =>
      prev.map((c) =>
        c.uid === uid
          ? { ...c, starred: !c.starred, dirty: true, updatedAt: new Date().toISOString() }
          : c
      )
    );
    const target = contacts.find((c) => c.uid === uid);
    if (target) {
      enqueueOperation({
        uid,
        operation: 'upsert',
        contactName: target.fullName,
        href: target.href,
        etag: target.etag,
        addressbookUrl: target.addressbookUrl || session?.activeAddressbookUrl,
        status: 'pending',
      });
      notify(target.starred ? 'Aus Favoriten entfernt' : `„${target.fullName}“ als Favorit markiert`);
    }
  };

  // Conflict Resolution Handlers (412 ETag mismatch & 404 delete-vs-edit)
  const openConflictForUid = (uid: string) => {
    const localContact = contacts.find((c) => c.uid === uid);
    if (!localContact) return;
    const qItem = syncQueue.find((q) => q.uid === uid);
    const isDeleted = qItem?.status === 'not_found' || localContact.conflictState === 'deleted_remote';
    const serverContact =
      !isDeleted && qItem?.serverVCard
        ? parseVCards(qItem.serverVCard, { href: qItem.href || localContact.href, etag: qItem.serverEtag })[0] || null
        : null;
    setActiveConflict({
      uid,
      localContact,
      serverContact,
      kind: isDeleted ? 'deleted_remote' : 'etag_mismatch',
      href: qItem?.href || localContact.href,
      serverEtag: qItem?.serverEtag,
      addressbookUrl: qItem?.addressbookUrl || localContact.addressbookUrl || session?.activeAddressbookUrl,
    });
  };

  const handleConflictUseServer = (conflict: SyncConflictInfo) => {
    if (conflict.serverContact) {
      setContacts((prev) =>
        prev.map((c) =>
          c.uid === conflict.uid
            ? {
                ...conflict.serverContact!,
                addressbookUrl: conflict.addressbookUrl || c.addressbookUrl,
                dirty: false,
                conflictState: undefined,
              }
            : c
        )
      );
    }
    setSyncQueue((prev) => prev.filter((q) => q.uid !== conflict.uid));
    setActiveConflict(null);
    notify('Server-Stand übernommen');
  };

  const handleConflictOverwriteServer = async (conflict: SyncConflictInfo) => {
    if (!session) {
      setActiveConflict(null);
      return;
    }
    try {
      const res = await fetch('/api/carddav/upsert', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          addressbookUrl: conflict.addressbookUrl || session.activeAddressbookUrl,
          uid: conflict.uid,
          href: conflict.href,
          vcard: contactToVCard(conflict.localContact),
          forceOverwrite: true,
        }),
      });
      if (res.status === 401) {
        setReAuthOpen(true);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        href?: string;
        etag?: string;
        error?: string;
      };
      if (!res.ok) {
        notify(data.error || 'Überschreiben fehlgeschlagen');
        return;
      }
      setContacts((prev) =>
        prev.map((c) =>
          c.uid === conflict.uid
            ? { ...c, href: data.href || c.href, etag: data.etag, dirty: false, conflictState: undefined }
            : c
        )
      );
      setSyncQueue((prev) => prev.filter((q) => q.uid !== conflict.uid));
      setActiveConflict(null);
      notify('Lokale Version auf Nextcloud gespeichert');
    } catch {
      notify('Netzwerkfehler beim Überschreiben');
    }
  };

  const handleConflictMergeBoth = async (conflict: SyncConflictInfo) => {
    if (!conflict.serverContact) {
      setActiveConflict(null);
      return;
    }
    const merged = mergeContacts(conflict.localContact, conflict.serverContact);
    merged.href = conflict.href || conflict.localContact.href;
    merged.etag = conflict.serverEtag;
    merged.addressbookUrl = conflict.addressbookUrl || conflict.localContact.addressbookUrl;
    merged.conflictState = undefined;
    merged.dirty = true;
    setContacts((prev) => prev.map((c) => (c.uid === conflict.uid ? merged : c)));
    setSyncQueue((prev) => prev.filter((q) => q.uid !== conflict.uid));
    setActiveConflict(null);
    if (session && isOnline) {
      await handleConflictOverwriteServer({
        ...conflict,
        localContact: merged,
      });
    } else {
      enqueueOperation({
        uid: merged.uid,
        operation: 'upsert',
        contactName: merged.fullName,
        href: merged.href,
        etag: merged.etag,
        addressbookUrl: merged.addressbookUrl,
        status: 'pending',
      });
      notify('Beide Versionen zusammengeführt und vorgemerkt');
    }
  };

  const handleConflictRecreateRemote = async (conflict: SyncConflictInfo) => {
    const freshLocal: Contact = {
      ...conflict.localContact,
      href: undefined,
      etag: undefined,
      conflictState: undefined,
      dirty: true,
    };
    setContacts((prev) => prev.map((c) => (c.uid === conflict.uid ? freshLocal : c)));
    setSyncQueue((prev) => prev.filter((q) => q.uid !== conflict.uid));
    setActiveConflict(null);
    if (session && isOnline) {
      await handleConflictOverwriteServer({
        ...conflict,
        localContact: freshLocal,
        href: undefined,
      });
    } else {
      enqueueOperation({
        uid: freshLocal.uid,
        operation: 'upsert',
        contactName: freshLocal.fullName,
        addressbookUrl: conflict.addressbookUrl || session?.activeAddressbookUrl,
        status: 'pending',
      });
      notify('Kontakt zum erneuten Anlegen vorgemerkt');
    }
  };

  const handleConflictDiscardLocal = (conflict: SyncConflictInfo) => {
    setContacts((prev) => prev.filter((c) => c.uid !== conflict.uid));
    setSyncQueue((prev) => prev.filter((q) => q.uid !== conflict.uid));
    setActiveConflict(null);
    if (selectedUid === conflict.uid) {
      setSelectedUid(null);
      setMobileShowDetail(false);
    }
    notify('Lokale Änderung verworfen');
  };

  // Safe cross-addressbook move (PUT target -> verify -> DELETE source)
  const handleMoveContact = async (contact: Contact, targetAddressbookUrl: string) => {
    if (!session || !contact.href) {
      notify('Verschieben ist nur für synchronisierte Nextcloud-Kontakte möglich.');
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch('/api/carddav/move', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          targetAddressbookUrl,
          sourceHref: contact.href,
          sourceEtag: contact.etag,
          uid: contact.uid,
          vcard: contactToVCard(contact),
        }),
      });
      if (res.status === 401) {
        setReAuthOpen(true);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        partial?: boolean;
        href?: string;
        etag?: string;
        error?: string;
      };
      if (res.status === 207 && data.partial) {
        setContacts((prev) =>
          prev.map((c) =>
            c.uid === contact.uid
              ? { ...c, href: data.href || c.href, etag: data.etag, addressbookUrl: targetAddressbookUrl, dirty: false }
              : c
          )
        );
        notify(data.error || 'Kopiert, aber Löschen im Quell-Adressbuch fehlgeschlagen.');
        return;
      }
      if (!res.ok || !data.ok) {
        notify(data.error || 'Verschieben fehlgeschlagen.');
        return;
      }
      const targetName =
        session.addressbooks.find((b) => b.url === targetAddressbookUrl)?.displayName || 'Ziel-Adressbuch';
      setContacts((prev) =>
        prev.map((c) =>
          c.uid === contact.uid
            ? {
                ...c,
                href: data.href || c.href,
                etag: data.etag,
                addressbookUrl: targetAddressbookUrl,
                dirty: false,
                conflictState: undefined,
              }
            : c
        )
      );
      notify(`„${contact.fullName}“ nach „${targetName}“ verschoben`);
    } catch {
      notify('Netzwerkfehler beim Verschieben');
    } finally {
      setSyncing(false);
    }
  };

  // Groups
  const handleCreateGroup = (name: string, description: string, colorToken: ContactGroup['colorToken']) => {
    const newGroup: ContactGroup = {
      id: `grp_${Date.now()}`,
      name,
      description: description || undefined,
      colorToken,
    };
    setGroups((prev) => [...prev, newGroup]);
    notify(`Gruppe „${name}“ erstellt`);
  };

  const handleRenameGroup = (id: string, newName: string, description: string) => {
    const old = groups.find((g) => g.id === id);
    if (!old) return;
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, name: newName, description: description || undefined } : g)));
    if (old.name !== newName) {
      setContacts((prev) =>
        prev.map((c) =>
          c.groups.includes(old.name)
            ? {
                ...c,
                groups: c.groups.map((gn) => (gn === old.name ? newName : gn)),
                dirty: true,
                updatedAt: new Date().toISOString(),
              }
            : c
        )
      );
      if (groupFilter === old.name) setGroupFilter(newName);
    }
    notify(`Gruppe „${newName}“ aktualisiert`);
  };

  const handleDeleteGroup = (id: string) => {
    const target = groups.find((g) => g.id === id);
    if (!target) return;
    setGroups((prev) => prev.filter((g) => g.id !== id));
    setContacts((prev) =>
      prev.map((c) =>
        c.groups.includes(target.name)
          ? { ...c, groups: c.groups.filter((gn) => gn !== target.name), dirty: true }
          : c
      )
    );
    if (groupFilter === target.name) setGroupFilter(null);
    notify(`Gruppe „${target.name}“ entfernt`);
  };

  const handleToggleMember = (groupName: string, contactUid: string) => {
    setContacts((prev) =>
      prev.map((c) => {
        if (c.uid !== contactUid) return c;
        const has = c.groups.includes(groupName);
        return {
          ...c,
          groups: has ? c.groups.filter((g) => g !== groupName) : [...c.groups, groupName],
          dirty: true,
          updatedAt: new Date().toISOString(),
        };
      })
    );
    const target = contacts.find((c) => c.uid === contactUid);
    if (target) {
      enqueueOperation({ uid: contactUid, operation: 'upsert', contactName: target.fullName, href: target.href, etag: target.etag });
    }
  };

  // Duplicates
  const handleMergePair = (pair: DuplicatePair) => {
    const primary = contacts.find((c) => c.uid === pair.primaryUid);
    const secondary = contacts.find((c) => c.uid === pair.secondaryUid);
    if (!primary || !secondary) return;
    const merged = mergeContacts(primary, secondary);
    setContacts((prev) =>
      prev.filter((c) => c.uid !== secondary.uid).map((c) => (c.uid === primary.uid ? merged : c))
    );
    enqueueOperation({ uid: primary.uid, operation: 'upsert', contactName: merged.fullName, href: merged.href, etag: merged.etag });
    enqueueOperation({ uid: secondary.uid, operation: 'delete', contactName: secondary.fullName, href: secondary.href, etag: secondary.etag });
    setSelectedUid(merged.uid);
    notify(`„${primary.fullName}“ und „${secondary.fullName}“ zusammengeführt`);
  };

  const handleMergeAll = () => {
    let working = [...contacts];
    let mergedCount = 0;
    const activePairs = findDuplicates(working, dismissedDuplicates);
    for (const pair of activePairs) {
      const p = working.find((c) => c.uid === pair.primaryUid);
      const s = working.find((c) => c.uid === pair.secondaryUid);
      if (!p || !s) continue;
      const merged = mergeContacts(p, s);
      working = working.filter((c) => c.uid !== s.uid).map((c) => (c.uid === p.uid ? merged : c));
      enqueueOperation({ uid: p.uid, operation: 'upsert', contactName: merged.fullName, href: merged.href, etag: merged.etag });
      enqueueOperation({ uid: s.uid, operation: 'delete', contactName: s.fullName, href: s.href, etag: s.etag });
      mergedCount++;
    }
    setContacts(working);
    notify(`${mergedCount} Duplikat-Paare zusammengeführt`);
  };

  // Import / Backup
  const handleImportContacts = (incoming: Contact[], newGroups?: ContactGroup[]) => {
    // Automatic pre-import snapshot
    const preSnap = createBackupPayload(contacts, groups, 'Automatische Sicherung vor Import');
    preSnap.source = 'pre-import';
    setBackups((prev) => [preSnap, ...prev].slice(0, 15));

    setContacts((prev) => {
      const existingUids = new Set(prev.map((c) => c.uid));
      const sanitizedIncoming = incoming.map((c) =>
        existingUids.has(c.uid)
          ? { ...c, uid: `${c.uid}_imp_${Math.random().toString(36).slice(2, 6)}`, dirty: true }
          : c
      );
      return [...sanitizedIncoming, ...prev];
    });

    if (newGroups && newGroups.length > 0) {
      setGroups((prev) => {
        const names = new Set(prev.map((g) => g.name.toLowerCase()));
        return [...prev, ...newGroups.filter((g) => !names.has(g.name.toLowerCase()))];
      });
    }
    navigateTo('contacts');
    notify(`${incoming.length} Kontakte importiert (Backup vor Import gespeichert)`);
  };

  const handleCreateBackup = (label: string) => {
    const snap = createBackupPayload(contacts, groups, label);
    setBackups((prev) => [snap, ...prev].slice(0, 20));
    notify(`Sicherung „${label}“ erstellt`);
  };

  const handleRestoreBackup = (snapshot: BackupSnapshot) => {
    setContacts(snapshot.contacts);
    setGroups(snapshot.groups);
    setSelectedUid(snapshot.contacts[0]?.uid || null);
    notify(`Sicherung „${snapshot.label}“ wiederhergestellt`);
  };

  const handleResetDemoData = () => {
    const fresh = applyDemoReset();
    setContacts(fresh.contacts);
    setGroups(fresh.groups);
    setSyncQueue(fresh.syncQueue);
    setDismissedDuplicates(fresh.dismissedDuplicates);
    setBackups(fresh.backups);
    setSettings(fresh.settings);
    setLastSyncAt(fresh.lastSyncAt);
    setSelectedUid(fresh.contacts[0]?.uid || null);
    setGroupFilter(null);
    setOnlyStarred(false);
    setSearchQuery('');
    notify('Demo-Daten wiederhergestellt');
  };

  const createPreToolBackup = (label: string) => {
    const preSnap = createBackupPayload(contacts, groups, `Vor Tool: ${label}`);
    preSnap.source = 'pre-tool';
    setBackups((prev) => [preSnap, ...prev].slice(0, 25));
  };

  const handleApplyToolChanges = (label: string, previews: ToolChangePreview[]) => {
    if (previews.length === 0) return;
    createPreToolBackup(label);

    const updateMap = new Map<string, Contact>();
    const deleteSet = new Set<string>();
    for (const p of previews) {
      if (p.action === 'delete') {
        deleteSet.add(p.uid);
      } else if (p.action === 'update' && p.nextContact) {
        updateMap.set(p.uid, p.nextContact);
      }
    }

    const byUid = new Map(contacts.map((c) => [c.uid, c]));
    setContacts((prev) =>
      prev
        .filter((c) => !deleteSet.has(c.uid))
        .map((c) => updateMap.get(c.uid) || c)
    );

    if (selectedUid && deleteSet.has(selectedUid)) {
      setSelectedUid(null);
    }

    for (const uid of deleteSet) {
      const target = byUid.get(uid);
      if (target) {
        enqueueOperation({
          uid: target.uid,
          operation: 'delete',
          contactName: target.fullName,
          href: target.href,
          etag: target.etag,
        });
      }
    }
    for (const next of updateMap.values()) {
      enqueueOperation({
        uid: next.uid,
        operation: 'upsert',
        contactName: next.fullName,
        href: next.href,
        etag: next.etag,
        addressbookUrl: next.addressbookUrl,
      });
    }

    notify(
      `${previews.length} ${previews.length === 1 ? 'Änderung' : 'Änderungen'} angewendet (Backup automatisch gespeichert)`
    );
  };

  const handleApplyToolMoves = async (label: string, moves: ToolChangePreview[]) => {
    if (moves.length === 0) return;
    if (!session) {
      notify('Verschieben ist nur mit verbundener Nextcloud möglich.');
      return;
    }
    createPreToolBackup(label);
    const byUid = new Map(contacts.map((c) => [c.uid, c]));
    let moved = 0;
    for (const m of moves) {
      const c = byUid.get(m.uid);
      if (!c || !m.targetAddressbookUrl) continue;
      await handleMoveContact(c, m.targetAddressbookUrl);
      moved++;
    }
    notify(`${moved} ${moved === 1 ? 'Kontakt' : 'Kontakte'} verschoben (Backup gespeichert)`);
  };

  const handleDeleteUnusedGroups = (names: string[]) => {
    if (names.length === 0) return;
    createPreToolBackup('Unbenutzte Gruppen entfernen');
    const removeSet = new Set(names);
    setGroups((prev) => prev.filter((g) => !removeSet.has(g.name)));
    notify(`${names.length} unbenutzte Gruppen entfernt`);
  };

  const handleImportFromReadOnlyBook = async (sourceBookUrl: string, targetBookUrl: string) => {
    if (!session) {
      notify('Bitte zuerst mit Nextcloud verbinden.');
      return;
    }
    try {
      const res = await fetch('/api/carddav/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          addressbookUrl: sourceBookUrl,
          knownEtags: {},
          forceFull: true,
        }),
      });
      if (res.status === 401) {
        setReAuthOpen(true);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        contacts?: Array<{ vcard?: string }>;
        error?: string;
      };
      if (!res.ok) {
        notify(data.error || 'System-Adressbuch konnte nicht gelesen werden.');
        return;
      }
      const existingEmails = new Set(
        contacts.flatMap((c) => c.emails.map((e) => e.value.toLowerCase().trim())).filter(Boolean)
      );
      const parsed: Contact[] = [];
      for (const item of data.contacts || []) {
        if (!item.vcard) continue;
        parsed.push(...parseVCards(item.vcard));
      }
      const fresh = parsed
        .filter((c) => {
          const emailHit = c.emails.some((e) => existingEmails.has(e.value.toLowerCase().trim()));
          return !emailHit;
        })
        .map((c) => ({
          ...c,
          uid: `sys-${c.uid}-${Math.random().toString(36).slice(2, 6)}`,
          href: undefined,
          etag: undefined,
          addressbookUrl: targetBookUrl,
          dirty: true,
        }));
      if (fresh.length === 0) {
        notify('Alle Kontakte aus diesem System-Adressbuch sind bereits vorhanden.');
        return;
      }
      handleImportContacts(fresh);
    } catch {
      notify('Netzwerkfehler beim Lesen des System-Adressbuchs.');
    }
  };

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'contacts', label: 'Kontakte', icon: UserRound },
    { id: 'groups', label: 'Gruppen', icon: Users },
    { id: 'duplicates', label: 'Tools', icon: Wrench, badge: toolsBadgeCount || undefined },
    { id: 'data', label: 'Backup', icon: Archive },
    { id: 'settings', label: 'Einstellungen', icon: Settings },
  ];

  const openNewEditor = () => {
    handleStartInlineEdit();
  };

  return (
    <div className="min-h-screen bg-[var(--m3-surface)] text-[var(--m3-on-surface)] flex flex-col lg:flex-row">
      {/* Skip link for keyboard/screenreader users */}
      <a href="#main-content" className="skip-link">
        Zum Hauptinhalt springen
      </a>

      {/* ARIA live region */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      {/* Desktop M3 Expressive Navigation Rail / Sidebar */}
      <aside
        aria-label="Hauptnavigation"
        className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between border-r border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface-container-low)] px-4 py-6 h-screen sticky top-0"
      >
        <div className="space-y-6">
          <div className="px-2">
            <a
              href="#contacts"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('contacts');
              }}
              className="font-display text-xl font-extrabold tracking-tight text-[var(--m3-on-surface)] whitespace-nowrap"
            >
              Kontakte DAV
            </a>
          </div>

          <button
            type="button"
            disabled={isActiveReadOnly}
            onClick={openNewEditor}
            className="m3-transition m3-press flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[var(--m3-primary-container)] px-4 py-3.5 text-sm font-bold text-[var(--m3-on-primary-container)] hover:opacity-92 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <Plus className="h-5 w-5" />
            Neuer Kontakt
          </button>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`m3-transition flex w-full items-center justify-between gap-3 rounded-full px-4 py-2.5 text-sm font-semibold cursor-pointer ${
                    active
                      ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                      : 'text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)] hover:text-[var(--m3-on-surface)]'
                  }`}
                >
                  <span className="flex items-center gap-3 whitespace-nowrap">
                    <Icon className="h-4.5 w-4.5 shrink-0" />
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span className="tabular-nums text-xs font-bold text-[var(--m3-primary)]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Rail utilities */}
        <div className="space-y-3 border-t border-[var(--m3-outline-variant)]/50 pt-4">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => {
              if (session) void runCardDavSync(session, false);
              else navigateTo('settings');
            }}
            className="m3-transition flex w-full items-center justify-between gap-2 rounded-2xl bg-[var(--m3-surface-container)] px-3.5 py-2.5 text-left text-xs hover:bg-[var(--m3-surface-container-high)] cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              {isOnline && session ? (
                <Cloud className="h-4 w-4 shrink-0 text-[var(--m3-success)]" />
              ) : (
                <CloudOff className="h-4 w-4 shrink-0 text-[var(--m3-on-surface-variant)]" />
              )}
              <div className="min-w-0">
                <p className="font-semibold truncate text-[var(--m3-on-surface)]">
                  {session ? (isOnline ? 'Nextcloud verbunden' : 'Offline-Modus') : 'Lokal / Demo'}
                </p>
                <p className="text-[0.7rem] text-[var(--m3-on-surface-variant)] truncate tabular-nums">
                  {syncQueue.length > 0 ? `${syncQueue.length} ausstehend` : formatRelativeSync(lastSyncAt)}
                </p>
              </div>
            </div>
            {session && <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${syncing ? 'animate-spin' : ''}`} />}
          </button>

          <button
            type="button"
            onClick={() => setSettings((prev) => ({ ...prev, theme: resolvedDark ? 'light' : 'dark' }))}
            className="m3-transition flex w-full items-center gap-2.5 rounded-full px-3.5 py-2 text-xs font-semibold text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)] hover:text-[var(--m3-on-surface)] cursor-pointer"
          >
            {resolvedDark ? (
              <Sun key="sun" className="m3-icon-swap h-4 w-4" />
            ) : (
              <Moon key="moon" className="m3-icon-swap h-4 w-4" />
            )}
            {resolvedDark ? 'Helles Design' : 'Dunkles Design'}
          </button>
        </div>
      </aside>

      {/* Mobile Compact Header (<= 56px, respects 15% combined sticky cap) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[var(--m3-outline-variant)]/50 bg-[var(--m3-surface)]/92 px-4 backdrop-blur-md lg:hidden">
        <span className="font-display text-lg font-extrabold tracking-tight whitespace-nowrap shrink-0">
          Kontakte DAV
        </span>
        <div className="flex items-center gap-1.5">
          {session && (
            <button
              type="button"
              onClick={() => void runCardDavSync(session, false)}
              aria-label="Jetzt synchronisieren"
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-[var(--m3-surface-container)] cursor-pointer"
            >
              <RefreshCw className={`h-4.5 w-4.5 ${syncing ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setSettings((prev) => ({ ...prev, theme: resolvedDark ? 'light' : 'dark' }))}
            aria-label={resolvedDark ? 'Helles Design aktivieren' : 'Dunkles Design aktivieren'}
            className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-[var(--m3-surface-container)] cursor-pointer"
          >
            {resolvedDark ? (
              <Sun key="msun" className="m3-icon-swap h-5 w-5" />
            ) : (
              <Moon key="mmoon" className="m3-icon-swap h-5 w-5" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main id="main-content" className="relative flex-1 min-w-0 pb-20 lg:pb-0">
        {syncing ? (
          <div
            role="progressbar"
            aria-label="Synchronisation läuft"
            className="m3-sync-bar sticky top-0 z-30 w-full"
          />
        ) : syncDoneFlash ? (
          <div
            aria-hidden="true"
            className="m3-sync-done sticky top-0 z-30 w-full"
          />
        ) : null}

        {!isOnline && (
          <div
            role="status"
            className="m3-animate-expand flex items-center justify-center gap-2 bg-[var(--m3-warning-container)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-warning-container)]"
          >
            <CloudOff className="h-4 w-4 shrink-0" />
            Offline-Modus aktiv — Änderungen werden lokal gespeichert und automatisch synchronisiert.
          </div>
        )}

        <div
          key={activeNav}
          className={
            navDirection === 'forward'
              ? 'm3-nav-forward'
              : navDirection === 'backward'
                ? 'm3-nav-backward'
                : 'm3-animate-view'
          }
        >
        {activeNav === 'contacts' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 h-full lg:h-screen">
            {/* Master List Column */}
            <section
              aria-label="Kontaktliste"
              className={`lg:col-span-5 xl:col-span-4 flex flex-col lg:border-r lg:border-[var(--m3-outline-variant)]/60 bg-[var(--m3-surface)] lg:h-screen ${
                mobileShowDetail ? 'hidden lg:flex' : 'flex'
              }`}
            >
              {/* Search & Filter Toolbar */}
              <div className="p-4 md:p-5 space-y-3 border-b border-[var(--m3-outline-variant)]/40">
                <div className="flex items-center justify-between gap-2">
                  <h1 className="text-xl font-extrabold tracking-tight">Kontakte</h1>
                  {hydrated && (
                    <span className="text-xs text-[var(--m3-on-surface-variant)] tabular-nums">
                      {filteredContacts.length} von {contacts.length}
                    </span>
                  )}
                </div>

                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--m3-on-surface-variant)]"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Suchen (Name, Nummer, Ort …)"
                    aria-label="Kontakte durchsuchen"
                    className="w-full rounded-full bg-[var(--m3-surface-container-high)] py-2.5 pl-11 pr-10 text-sm text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-variant)]/80 focus:outline-none focus:ring-2 focus:ring-[var(--m3-primary)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Suche leeren"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Interactive Filter Buttons (wrap on desktop, scroll smoothly without visible bar on mobile) */}
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto lg:flex-wrap lg:overflow-visible pb-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setGroupFilter(null);
                      setOnlyStarred(false);
                    }}
                    aria-pressed={!groupFilter && !onlyStarred}
                    className={`whitespace-nowrap shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer m3-transition ${
                      !groupFilter && !onlyStarred
                        ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                        : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]'
                    }`}
                  >
                    Alle
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyStarred((v) => !v)}
                    aria-pressed={onlyStarred}
                    className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer m3-transition ${
                      onlyStarred
                        ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                        : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]'
                    }`}
                  >
                    <Star className="h-3.5 w-3.5" />
                    Favoriten
                  </button>
                  {groups.map((grp) => {
                    const active = groupFilter === grp.name;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => setGroupFilter(active ? null : grp.name)}
                        aria-pressed={active}
                        className={`whitespace-nowrap shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer m3-transition ${
                          active
                            ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                            : 'bg-[var(--m3-surface-container)] text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]'
                        }`}
                      >
                        {grp.name}
                      </button>
                    );
                  })}
                </div>

                {/* Sort Selector (M3 Expressive Dropdown Menu) */}
                <div className="flex items-center justify-between text-xs text-[var(--m3-on-surface-variant)]">
                  <span>Sortierung</span>
                  <M3Select
                    variant="ghost"
                    align="right"
                    ariaLabel="Kontakte sortieren nach"
                    value={settings.sortMode}
                    onChange={(val) => setSettings((prev) => ({ ...prev, sortMode: val as SortMode }))}
                    options={[
                      { value: 'firstName', label: 'Vorname (A–Z)' },
                      { value: 'lastName', label: 'Nachname (A–Z)' },
                      { value: 'recent', label: 'Zuletzt geändert' },
                    ]}
                  />
                </div>
              </div>

              {/* Scrollable Contact Rows (no visible scrollbar on mobile) */}
              <div className="max-lg:no-scrollbar flex-1 overflow-y-auto px-3 py-3 pb-24 lg:pb-4 space-y-4">
                {!hydrated ? (
                  <div className="space-y-2.5 px-1" aria-label="Kontakte werden geladen">
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <div
                        key={n}
                        style={{ animationDelay: `${n * 45}ms` }}
                        className="m3-shimmer m3-animate-item flex items-center gap-3.5 rounded-2xl bg-[var(--m3-surface-container-low)] p-3"
                      >
                        <div className="h-11 w-11 shrink-0 rounded-full bg-[var(--m3-surface-container-highest)]" />
                        <div className="flex-1 space-y-2">
                          <div
                            className="h-3.5 rounded-full bg-[var(--m3-surface-container-highest)]"
                            style={{ width: `${55 + ((n * 17) % 30)}%` }}
                          />
                          <div
                            className="h-3 rounded-full bg-[var(--m3-surface-container-highest)]/80"
                            style={{ width: `${40 + ((n * 13) % 35)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : groupedSections.length === 0 ? (
                  <div className="m3-animate-view px-4 py-12 text-center">
                    <p className="text-sm font-bold">Keine Kontakte gefunden</p>
                    <p className="mt-1 text-xs text-[var(--m3-on-surface-variant)]">
                      Passe Suchbegriff oder Gruppenfilter an oder erstelle einen neuen Eintrag.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setGroupFilter(null);
                        setOnlyStarred(false);
                      }}
                      className="m3-transition m3-press mt-4 rounded-full bg-[var(--m3-secondary-container)] px-4 py-2 text-xs font-semibold text-[var(--m3-on-secondary-container)] cursor-pointer"
                    >
                      Filter zurücksetzen
                    </button>
                  </div>
                ) : (
                  (() => {
                    let rowCounter = 0;
                    return groupedSections.map((sec) => (
                      <div key={sec.letter} className="space-y-1">
                        <h2 className="px-3 text-xs font-bold text-[var(--m3-primary)] font-display">
                          {sec.letter}
                        </h2>
                        <div className="space-y-1">
                          {sec.items.map((contact) => {
                            const entryIndex = rowCounter++;
                            return (
                              <ContactListItem
                                key={contact.uid}
                                contact={contact}
                                entryIndex={entryIndex}
                                selected={selectedUids.has(contact.uid)}
                                onSelect={handleSelectContact}
                                onToggleStar={handleToggleStar}
                                onDelete={handleDeleteContact}
                              />
                            );
                          })}
                        </div>
                      </div>
                    ));
                  })()
                )}
              </div>
            </section>

            {/* Detail Column */}
            <section
              aria-label="Kontaktansicht"
              className={`lg:col-span-7 xl:col-span-8 bg-[var(--m3-surface-container-lowest)] lg:h-screen lg:overflow-hidden ${
                mobileShowDetail ? 'block' : 'hidden lg:block'
              }`}
            >
              {isInlineEditing && inlineEditingContact ? (
                <ContactEditorModal
                  open={true}
                  initialContact={inlineEditingContact}
                  groups={groups}
                  onClose={handleCancelInlineEdit}
                  onSave={(contact) => handleSaveContact(contact, true)}
                  inline={true}
                />
              ) : selectedContact ? (
                <ContactDetailPane
                  contact={selectedContact}
                  transitionClass={detailTransition}
                  readOnly={isActiveReadOnly}
                  addressbooks={session?.addressbooks}
                  activeAddressbookUrl={session?.activeAddressbookUrl}
                  onBackMobile={() => setMobileShowDetail(false)}
                  onEdit={(c) => {
                    if (isActiveReadOnly) {
                      notify('Dieses Adressbuch ist schreibgeschützt.');
                      return;
                    }
                    setEditingContact(c);
                    setEditorOpen(true);
                  }}
                  onDelete={handleDeleteContact}
                  onToggleStar={handleToggleStar}
                  onSelectGroup={(grpName) => {
                    setGroupFilter(grpName);
                    setMobileShowDetail(false);
                  }}
                  onMoveContact={handleMoveContact}
                  onResolveConflict={openConflictForUid}
                  onNotify={notify}
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center px-6 py-20 text-center">
                  <UserRound className="h-12 w-12 text-[var(--m3-on-surface-variant)]/60" />
                  <p className="mt-3 font-display text-lg font-bold">Kein Kontakt ausgewählt</p>
                  <p className="mt-1 text-sm text-[var(--m3-on-surface-variant)]">
                    Wähle links einen Eintrag aus oder lege einen neuen Kontakt an.
                  </p>
                </div>
              )}
            </section>
          </div>
        )}

        {activeNav === 'groups' && (
          <GroupsView
            contacts={contacts}
            groups={groups}
            onCreateGroup={handleCreateGroup}
            onRenameGroup={handleRenameGroup}
            onDeleteGroup={handleDeleteGroup}
            onToggleMember={handleToggleMember}
            onOpenGroupContacts={(grpName) => {
              setGroupFilter(grpName);
              setOnlyStarred(false);
              navigateTo('contacts');
            }}
          />
        )}

        {activeNav === 'duplicates' && (
          <ToolsHubView
            contacts={contacts}
            groups={groups}
            duplicates={duplicates}
            dismissedDuplicateCount={dismissedDuplicates.length}
            backups={backups}
            addressbooks={session?.addressbooks || []}
            connected={Boolean(session)}
            settings={settings}
            onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            onMergePair={handleMergePair}
            onDismissPair={(pairId) => {
              setDismissedDuplicates((prev) => [...prev, pairId]);
              notify('Vorschlag ignoriert');
            }}
            onMergeAllDuplicates={handleMergeAll}
            onResetDismissedDuplicates={() => {
              setDismissedDuplicates([]);
              notify('Ignorierte Duplikat-Vorschläge wieder eingeblendet');
            }}
            onApplyChanges={handleApplyToolChanges}
            onApplyMoves={handleApplyToolMoves}
            onDeleteUnusedGroups={handleDeleteUnusedGroups}
            onRestoreBackup={handleRestoreBackup}
            onImportContacts={(imported, _label) => handleImportContacts(imported)}
            onOpenContact={(uid) => {
              setSelectedUid(uid);
              setMobileShowDetail(true);
              navigateTo('contacts');
            }}
            onImportFromReadOnlyBook={handleImportFromReadOnlyBook}
          />
        )}

        {activeNav === 'data' && (
          <DataBackupView
            contacts={contacts}
            groups={groups}
            backups={backups}
            onImportContacts={handleImportContacts}
            onCreateBackup={handleCreateBackup}
            onRestoreBackup={handleRestoreBackup}
            onDeleteBackup={(id) => {
              setBackups((prev) => prev.filter((b) => b.id !== id));
              notify('Sicherung entfernt');
            }}
            onNotify={notify}
          />
        )}

        {activeNav === 'settings' && (
          <SettingsView
            settings={settings}
            onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            isOnline={isOnline}
            connectedServer={
              session
                ? {
                    serverUrl: session.serverUrl,
                    username: session.username,
                    addressbooks: session.addressbooks,
                    activeAddressbookUrl: session.activeAddressbookUrl,
                  }
                : null
            }
            lastSyncAt={lastSyncAt}
            lastSyncSummary={lastSyncSummary}
            syncQueue={syncQueue}
            syncing={syncing}
            onConnect={handleConnect}
            onDisconnect={handleDisconnect}
            onSelectAddressbook={(url) => {
              if (!session) return;
              const next = { ...session, activeAddressbookUrl: url };
              setSession(next);
              void runCardDavSync(next, false, { forceFull: true });
            }}
            onSyncNow={() => runCardDavSync(session, false)}
            onResetDemoData={handleResetDemoData}
          />
        )}
        </div>
      </main>

      {/* Mobile Floating Action Button (Contacts View) */}
      {activeNav === 'contacts' && !mobileShowDetail && !isActiveReadOnly && (
        <button
          type="button"
          onClick={openNewEditor}
          aria-label="Neuen Kontakt erstellen"
          className="fixed bottom-20 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--m3-primary)] text-[var(--m3-on-primary)] shadow-lg m3-transition m3-press lg:hidden cursor-pointer"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      {/* Mobile M3 Expressive Bottom Navigation Bar (<= 64px) */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 h-16 pb-safe border-t border-[var(--m3-outline-variant)]/50 bg-[var(--m3-surface-container-low)]/95 backdrop-blur-md lg:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                navigateTo(item.id);
                setMobileShowDetail(false);
              }}
              aria-current={active ? 'page' : undefined}
              className="flex flex-col items-center justify-center gap-0.5 cursor-pointer"
            >
              <span
                className={`relative flex h-7 w-12 items-center justify-center rounded-full m3-transition ${
                  active
                    ? 'bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]'
                    : 'text-[var(--m3-on-surface-variant)]'
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
                {item.badge !== undefined && (
                  <span className="absolute -top-0.5 right-1 text-[0.65rem] font-bold text-[var(--m3-primary)] tabular-nums">
                    {item.badge}
                  </span>
                )}
              </span>
              <span
                className={`text-[0.65rem] leading-none tracking-tight ${
                  active ? 'font-bold text-[var(--m3-on-surface)]' : 'font-medium text-[var(--m3-on-surface-variant)]'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Contact Editor Modal / Sheet */}
      <ContactEditorModal
        open={editorOpen}
        initialContact={editingContact}
        groups={groups}
        onClose={() => {
          setEditorOpen(false);
          setEditingContact(null);
        }}
        onSave={handleSaveContact}
      />

      {/* Conflict Resolution Modal (412 ETag Mismatch / 404 Delete-vs-Edit) */}
      <ConflictModal
        conflict={activeConflict}
        onClose={() => setActiveConflict(null)}
        onUseServer={handleConflictUseServer}
        onOverwriteServer={handleConflictOverwriteServer}
        onMergeBoth={handleConflictMergeBoth}
        onRecreateRemote={handleConflictRecreateRemote}
        onDiscardLocal={handleConflictDiscardLocal}
      />

      {/* Session Expiry (401) Re-Auth Modal preserving local drafts */}
      <ReAuthModal
        open={reAuthOpen && Boolean(session)}
        serverUrl={session?.serverUrl || ''}
        username={session?.username || ''}
        pendingCount={syncQueue.length}
        onClose={() => setReAuthOpen(false)}
        onReAuthenticate={handleReAuthenticate}
      />

      {/* M3 Snackbar Toast (spring entrance + graceful exit) */}
      {toast && (
        <div
          role="status"
          className={`${
            toastClosing ? 'm3-animate-toast-out' : 'm3-animate-toast'
          } fixed bottom-20 left-1/2 z-50 -translate-x-1/2 lg:bottom-6 lg:left-72 lg:translate-x-0 rounded-2xl bg-[var(--m3-on-surface)] px-5 py-3 text-sm font-medium text-[var(--m3-surface)] shadow-xl max-w-[calc(100vw-2rem)]`}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
