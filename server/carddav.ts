import dns from 'node:dns/promises';
import net from 'node:net';

export interface DiscoveredAddressbook {
  url: string;
  displayName: string;
  ctag?: string;
  readOnly?: boolean;
  isSystemBook?: boolean;
}

export interface RemoteVCardItem {
  href: string;
  etag?: string;
  vcard: string;
}

export interface DeltaSyncResult {
  mode: 'ctag-skip' | 'delta' | 'full';
  ctag?: string;
  items: RemoteVCardItem[];
  deletedHrefs: string[];
  unchangedCount: number;
  durationMs: number;
}

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIP(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  const ver = net.isIP(normalized);
  if (ver === 4) return isPrivateIPv4(normalized);
  if (ver === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIPv4(normalized.slice(7));
    }
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true;
    }
    return false;
  }
  return true;
}

export async function validateSafeServerUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  if (!trimmed) throw new Error('Bitte eine gültige Nextcloud-URL angeben.');

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error('Die angegebene Server-URL ist ungültig.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Es werden nur HTTP- und HTTPS-Adressen unterstützt.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Zugangsdaten bitte nicht direkt in der URL übergeben.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Lokale oder interne Server-Adressen sind aus Sicherheitsgründen blockiert.');
  }

  if (net.isIP(host)) {
    if (isPrivateIP(host)) {
      throw new Error('Private oder lokale IP-Adressen sind aus Sicherheitsgründen nicht erlaubt.');
    }
  } else {
    let records: Array<{ address: string }>;
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      throw new Error(`Hostname „${host}“ konnte nicht aufgelöst werden.`);
    }
    if (!records.length || records.some((r) => isPrivateIP(r.address))) {
      throw new Error('Die Zieladresse verweist auf ein privates oder nicht erreichbares Netzwerk.');
    }
  }

  parsed.hash = '';
  return parsed;
}

export function normalizeBasePath(baseUrl: URL): string {
  const cleanPath = baseUrl.pathname.replace(/\/+$/, '');
  return `${baseUrl.origin}${cleanPath}`;
}

export function resolveSameOriginUrl(baseOrigin: string, hrefOrUrl: string): string {
  const resolved = new URL(hrefOrUrl, baseOrigin);
  if (resolved.origin !== baseOrigin) {
    throw new Error('Antwort enthält eine unzulässige Weiterleitung auf einen anderen Server.');
  }
  return resolved.toString();
}

export async function safeDavFetch(
  targetUrl: string,
  allowedOrigin: string,
  init: RequestInit & { authHeader: string }
): Promise<Response> {
  let currentUrl = resolveSameOriginUrl(allowedOrigin, targetUrl);
  const { authHeader, ...rest } = init;

  for (let hop = 0; hop <= 3; hop++) {
    await validateSafeServerUrl(currentUrl);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(currentUrl, {
        ...rest,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          ...(rest.headers || {}),
          Authorization: authHeader,
          'User-Agent': 'KontakteDAV-Nextcloud-Client/2.0',
          Connection: 'keep-alive',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) throw new Error('Ungültige Weiterleitung vom Server erhalten.');
        currentUrl = resolveSameOriginUrl(allowedOrigin, new URL(location, currentUrl).toString());
        continue;
      }
      return res;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error('Zu viele Weiterleitungen vom Nextcloud-Server.');
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function extractTagContent(block: string, localTagName: string): string | undefined {
  const pattern = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${localTagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${localTagName}>`, 'i');
  const match = block.match(pattern);
  return match ? decodeXmlEntities(match[1].trim()) : undefined;
}

function extractResponses(xml: string): string[] {
  const blocks: string[] = [];
  const regex = /<(?:[a-zA-Z0-9_-]+:)?response(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?response>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    blocks.push(match[1]);
  }
  return blocks;
}

export function buildBasicAuth(username: string, appPassword: string): string {
  return `Basic ${Buffer.from(`${username}:${appPassword}`, 'utf8').toString('base64')}`;
}

export async function discoverAddressbooks(
  serverUrl: URL,
  username: string,
  authHeader: string
): Promise<DiscoveredAddressbook[]> {
  const origin = serverUrl.origin;
  const base = normalizeBasePath(serverUrl);
  const directCandidate = `${base}/remote.php/dav/addressbooks/users/${encodeURIComponent(username)}/`;

  const propfindBody = `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav" xmlns:cs="http://calendarserver.org/ns/">
  <d:prop>
    <d:resourcetype />
    <d:displayname />
    <d:current-user-privilege-set />
    <cs:getctag />
  </d:prop>
</d:propfind>`;

  let homeUrl = directCandidate;
  let res = await safeDavFetch(homeUrl, origin, {
    method: 'PROPFIND',
    authHeader,
    headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
    body: propfindBody,
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error('Anmeldung fehlgeschlagen. Bitte Benutzername und Nextcloud-App-Passwort prüfen.');
  }

  if (!res.ok && res.status !== 207) {
    const wellKnown = `${base}/.well-known/carddav`;
    const wkRes = await safeDavFetch(wellKnown, origin, {
      method: 'PROPFIND',
      authHeader,
      headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      body: `<?xml version="1.0" encoding="utf-8" ?><d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>`,
    });
    if (wkRes.status === 401 || wkRes.status === 403) {
      throw new Error('Anmeldung fehlgeschlagen. Bitte Benutzername und Nextcloud-App-Passwort prüfen.');
    }
    const wkXml = await wkRes.text();
    const principalBlock = extractTagContent(wkXml, 'current-user-principal');
    const principalHref = principalBlock ? extractTagContent(principalBlock, 'href') : undefined;
    if (!principalHref) {
      throw new Error(`CardDAV-Endpunkt nicht gefunden (HTTP ${res.status}).`);
    }
    const homeRes = await safeDavFetch(principalHref, origin, {
      method: 'PROPFIND',
      authHeader,
      headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      body: `<?xml version="1.0" encoding="utf-8" ?><d:propfind xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav"><d:prop><card:addressbook-home-set/></d:prop></d:propfind>`,
    });
    const homeXml = await homeRes.text();
    const homeSet = extractTagContent(homeXml, 'addressbook-home-set');
    const discoveredHomeHref = homeSet ? extractTagContent(homeSet, 'href') : undefined;
    if (!discoveredHomeHref) {
      throw new Error('Kein Adressbuch-Verzeichnis in der Nextcloud-Antwort gefunden.');
    }
    homeUrl = resolveSameOriginUrl(origin, discoveredHomeHref);
    res = await safeDavFetch(homeUrl, origin, {
      method: 'PROPFIND',
      authHeader,
      headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
      body: propfindBody,
    });
  }

  if (res.status !== 207 && !res.ok) {
    throw new Error(`Nextcloud antwortete mit HTTP ${res.status}.`);
  }

  const xml = await res.text();
  const responses = extractResponses(xml);
  const books: DiscoveredAddressbook[] = [];

  for (const block of responses) {
    const resourceType = extractTagContent(block, 'resourcetype') || '';
    if (!/addressbook/i.test(resourceType)) continue;
    const href = extractTagContent(block, 'href');
    if (!href) continue;
    const fullUrl = resolveSameOriginUrl(origin, href);
    const displayName =
      extractTagContent(block, 'displayname') ||
      decodeURIComponent(href.split('/').filter(Boolean).pop() || 'Kontakte');
    const ctag = extractTagContent(block, 'getctag');
    const privXml = extractTagContent(block, 'current-user-privilege-set') || '';
    const isSystemBook = /z-server-generated--system|\/system\/?$/i.test(href);
    const hasWritePriv = privXml
      ? /<(?:[a-zA-Z0-9_-]+:)?(?:write|write-content|bind|all)\b/i.test(privXml)
      : !isSystemBook;
    books.push({
      url: fullUrl,
      displayName,
      ctag,
      readOnly: isSystemBook || !hasWritePriv,
      isSystemBook,
    });
  }

  return books;
}

export async function fetchAddressbookCtag(
  addressbookUrl: string,
  allowedOrigin: string,
  authHeader: string
): Promise<string | undefined> {
  const res = await safeDavFetch(addressbookUrl, allowedOrigin, {
    method: 'PROPFIND',
    authHeader,
    headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
    body: `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:" xmlns:cs="http://calendarserver.org/ns/">
  <d:prop><cs:getctag /></d:prop>
</d:propfind>`,
  });
  if (!res.ok && res.status !== 207) return undefined;
  const xml = await res.text();
  return extractTagContent(xml, 'getctag');
}

export async function fetchSingleVCard(
  href: string,
  allowedOrigin: string,
  authHeader: string
): Promise<{ vcard: string; etag?: string } | null> {
  const res = await safeDavFetch(href, allowedOrigin, {
    method: 'GET',
    authHeader,
    headers: { Accept: 'text/vcard, text/x-vcard;q=0.9, */*;q=0.1' },
  });
  if (res.status === 404) return null;
  if (!res.ok) return null;
  const vcard = await res.text();
  const etag = res.headers.get('etag') || undefined;
  return { vcard, etag };
}

export async function fetchCurrentEtag(
  href: string,
  allowedOrigin: string,
  authHeader: string
): Promise<string | undefined> {
  const headRes = await safeDavFetch(href, allowedOrigin, { method: 'HEAD', authHeader });
  const headEtag = headRes.headers.get('etag');
  if (headEtag) return headEtag;

  const propRes = await safeDavFetch(href, allowedOrigin, {
    method: 'PROPFIND',
    authHeader,
    headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
    body: `<?xml version="1.0" encoding="utf-8" ?><d:propfind xmlns:d="DAV:"><d:prop><d:getetag/></d:prop></d:propfind>`,
  });
  if (propRes.ok || propRes.status === 207) {
    const xml = await propRes.text();
    return extractTagContent(xml, 'getetag');
  }
  return undefined;
}

async function fetchMultiGetBatch(
  addressbookUrl: string,
  hrefPaths: string[],
  allowedOrigin: string,
  authHeader: string
): Promise<RemoteVCardItem[]> {
  const hrefTags = hrefPaths.map((h) => `  <d:href>${escapeXml(h)}</d:href>`).join('\n');
  const body = `<?xml version="1.0" encoding="utf-8" ?>
<card:addressbook-multiget xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav">
  <d:prop>
    <d:getetag />
    <card:address-data />
  </d:prop>
${hrefTags}
</card:addressbook-multiget>`;

  const res = await safeDavFetch(addressbookUrl, allowedOrigin, {
    method: 'REPORT',
    authHeader,
    headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
    body,
  });
  if (res.status !== 207 && !res.ok) {
    throw new Error(`Multiget fehlgeschlagen (HTTP ${res.status})`);
  }
  const xml = await res.text();
  const responses = extractResponses(xml);
  const items: RemoteVCardItem[] = [];
  for (const block of responses) {
    const href = extractTagContent(block, 'href');
    const addressData = extractTagContent(block, 'address-data');
    if (!href || !addressData) continue;
    items.push({
      href: resolveSameOriginUrl(allowedOrigin, href),
      etag: extractTagContent(block, 'getetag'),
      vcard: addressData,
    });
  }
  return items;
}

export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * High-performance CardDAV sync:
 * 1) CTag check -> instant zero-bandwidth skip if unchanged
 * 2) Lightweight PROPFIND Depth:1 (href + etag only)
 * 3) Batched addressbook-multiget (chunks of 50, concurrency 4) ONLY for added/changed ETags
 */
export async function fetchAddressbookDelta(
  addressbookUrl: string,
  allowedOrigin: string,
  authHeader: string,
  options: { knownEtags?: Record<string, string>; knownCtag?: string; forceFull?: boolean }
): Promise<DeltaSyncResult> {
  const start = Date.now();
  const knownEtags = options.knownEtags || {};
  const hasKnown = !options.forceFull && Object.keys(knownEtags).length > 0;

  // Step 1: Fast CTag short-circuit
  const remoteCtag = await fetchAddressbookCtag(addressbookUrl, allowedOrigin, authHeader).catch(() => undefined);
  if (hasKnown && options.knownCtag && remoteCtag && remoteCtag === options.knownCtag) {
    return {
      mode: 'ctag-skip',
      ctag: remoteCtag,
      items: [],
      deletedHrefs: [],
      unchangedCount: Object.keys(knownEtags).length,
      durationMs: Date.now() - start,
    };
  }

  // Step 2: Lightweight ETag index fetch
  const indexRes = await safeDavFetch(addressbookUrl, allowedOrigin, {
    method: 'PROPFIND',
    authHeader,
    headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
    body: `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:">
  <d:prop>
    <d:getetag />
    <d:resourcetype />
  </d:prop>
</d:propfind>`,
  });

  if (indexRes.status === 401 || indexRes.status === 403) {
    throw new Error('Sitzung abgelaufen oder Zugriff verweigert.');
  }

  // Fallback to full addressbook-query REPORT if PROPFIND index isn't supported
  if (indexRes.status !== 207 && !indexRes.ok) {
    const items = await fetchRemoteVCards(addressbookUrl, allowedOrigin, authHeader);
    return {
      mode: 'full',
      ctag: remoteCtag,
      items,
      deletedHrefs: [],
      unchangedCount: 0,
      durationMs: Date.now() - start,
    };
  }

  const indexXml = await indexRes.text();
  const responses = extractResponses(indexXml);
  const remoteMap = new Map<string, string | undefined>();
  for (const block of responses) {
    const resType = extractTagContent(block, 'resourcetype') || '';
    if (/collection/i.test(resType)) continue;
    const href = extractTagContent(block, 'href');
    if (!href || !href.toLowerCase().endsWith('.vcf')) continue;
    const fullUrl = resolveSameOriginUrl(allowedOrigin, href);
    remoteMap.set(fullUrl, extractTagContent(block, 'getetag'));
  }

  const toFetchPaths: string[] = [];
  let unchangedCount = 0;

  for (const [fullUrl, remoteEtag] of remoteMap.entries()) {
    if (hasKnown && knownEtags[fullUrl] && remoteEtag && knownEtags[fullUrl] === remoteEtag) {
      unchangedCount++;
    } else {
      toFetchPaths.push(new URL(fullUrl).pathname);
    }
  }

  const deletedHrefs: string[] = [];
  if (hasKnown) {
    for (const localHref of Object.keys(knownEtags)) {
      if (!remoteMap.has(localHref)) deletedHrefs.push(localHref);
    }
  }

  if (toFetchPaths.length === 0) {
    return {
      mode: hasKnown ? 'delta' : 'full',
      ctag: remoteCtag,
      items: [],
      deletedHrefs,
      unchangedCount,
      durationMs: Date.now() - start,
    };
  }

  // Step 3: Batched multiget (50 per batch, 4 parallel workers)
  const chunks: string[][] = [];
  for (let i = 0; i < toFetchPaths.length; i += 50) {
    chunks.push(toFetchPaths.slice(i, i + 50));
  }

  let items: RemoteVCardItem[];
  try {
    const batchResults = await runWithConcurrency(chunks, 4, (chunk) =>
      fetchMultiGetBatch(addressbookUrl, chunk, allowedOrigin, authHeader)
    );
    items = batchResults.flat();
  } catch {
    // Graceful fallback if multiget isn't supported
    items = await fetchRemoteVCards(addressbookUrl, allowedOrigin, authHeader);
  }

  return {
    mode: hasKnown ? 'delta' : 'full',
    ctag: remoteCtag,
    items,
    deletedHrefs,
    unchangedCount,
    durationMs: Date.now() - start,
  };
}

export async function fetchRemoteVCards(
  addressbookUrl: string,
  allowedOrigin: string,
  authHeader: string
): Promise<RemoteVCardItem[]> {
  const reportBody = `<?xml version="1.0" encoding="utf-8" ?>
<card:addressbook-query xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav">
  <d:prop>
    <d:getetag />
    <card:address-data />
  </d:prop>
</card:addressbook-query>`;

  const res = await safeDavFetch(addressbookUrl, allowedOrigin, {
    method: 'REPORT',
    authHeader,
    headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
    body: reportBody,
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error('Sitzung abgelaufen oder Zugriff verweigert.');
  }
  if (res.status !== 207 && !res.ok) {
    throw new Error(`Fehler beim Abrufen der Kontakte (HTTP ${res.status}).`);
  }

  const xml = await res.text();
  const responses = extractResponses(xml);
  const items: RemoteVCardItem[] = [];

  for (const block of responses) {
    const href = extractTagContent(block, 'href');
    const addressData = extractTagContent(block, 'address-data');
    if (!href || !addressData) continue;
    const etag = extractTagContent(block, 'getetag');
    items.push({
      href: resolveSameOriginUrl(allowedOrigin, href),
      etag,
      vcard: addressData,
    });
  }

  return items;
}
