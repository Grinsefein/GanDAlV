import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { normalizeNextcloudBaseUrl } from '../src/lib/nextcloudUrl.ts';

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

export interface ValidatedServerTarget {
  url: URL;
  pinnedAddress: string;
  pinnedFamily: 4 | 6;
}

export interface DiscoveryResult {
  addressbooks: DiscoveredAddressbook[];
  origin: string;
  serverUrl: string;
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
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function validateSafeTargetUrl(rawUrl: string | URL): Promise<ValidatedServerTarget> {
  let parsed: URL;
  try {
    parsed = rawUrl instanceof URL ? new URL(rawUrl.toString()) : new URL(rawUrl);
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
    host.endsWith('.home.arpa') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error(
      `„${host}“ ist eine lokale Adresse und kann vom Cloud-Backend nicht erreicht werden. Bitte eine öffentlich erreichbare HTTPS-Domain verwenden.`
    );
  }

  const ipLiteralHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  const ipVer = net.isIP(ipLiteralHost);
  if (ipVer === 4 || ipVer === 6) {
    if (isPrivateIP(ipLiteralHost)) {
      throw new Error(
        `Die IP-Adresse „${ipLiteralHost}“ liegt in einem privaten oder lokalen Netzwerk und ist aus Sicherheitsgründen blockiert. Bitte eine öffentlich erreichbare HTTPS-Domain verwenden.`
      );
    }
    parsed.hash = '';
    return { url: parsed, pinnedAddress: ipLiteralHost, pinnedFamily: ipVer };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(host, { all: true });
  } catch {
    throw new Error(
      `Hostname „${host}“ konnte nicht aufgelöst werden. Bitte Schreibweise der Domain prüfen.`
    );
  }

  if (!records.length) {
    throw new Error(`Für „${host}“ wurde keine IP-Adresse gefunden.`);
  }

  // Keep only strictly public IP records (fixes false positives on dual-stack DNS while still blocking private targets)
  const publicRecords = records.filter(
    (r) => !isPrivateIP(r.address) && (r.family === 4 || r.family === 6)
  );
  if (publicRecords.length === 0) {
    throw new Error(
      `„${host}“ verweist auf ein privates/lokales Netzwerk (z. B. Heimnetz oder VPN) und kann von diesem Server nicht erreicht werden. Bitte eine öffentlich erreichbare HTTPS-Domain verwenden (z. B. Reverse Proxy, Cloudflare Tunnel oder Managed Nextcloud).`
    );
  }

  // Prefer IPv4 when both exist for broadest container/VPS routing reliability
  const chosen = publicRecords.find((r) => r.family === 4) || publicRecords[0];
  parsed.hash = '';
  return {
    url: parsed,
    pinnedAddress: chosen.address,
    pinnedFamily: chosen.family === 6 ? 6 : 4,
  };
}

export async function validateSafeServerUrl(rawUrl: string): Promise<ValidatedServerTarget> {
  const normalized = normalizeNextcloudBaseUrl(rawUrl);
  if (!normalized.ok) {
    throw new Error(normalized.error);
  }
  return validateSafeTargetUrl(normalized.normalizedUrl);
}

export function normalizeBasePath(baseUrl: URL): string {
  const cleanPath = baseUrl.pathname.replace(/\/+$/, '');
  return `${baseUrl.origin}${cleanPath}`;
}

export function resolveSameOriginUrl(baseOrigin: string, hrefOrUrl: string): string {
  const base = new URL(baseOrigin);
  const resolved = new URL(hrefOrUrl, baseOrigin);
  // Reverse proxies sometimes make Nextcloud emit absolute http:// DAV hrefs on an
  // HTTPS deployment. Treat same-host http URLs as https instead of rejecting them.
  if (
    resolved.origin !== base.origin &&
    base.protocol === 'https:' &&
    resolved.protocol === 'http:' &&
    resolved.hostname.toLowerCase() === base.hostname.toLowerCase() &&
    (resolved.port === '' || resolved.port === '80' || resolved.port === base.port)
  ) {
    resolved.protocol = 'https:';
    resolved.port = base.port;
  }
  if (resolved.origin !== base.origin) {
    throw new Error('Antwort enthält eine unzulässige Weiterleitung auf einen anderen Server.');
  }
  return resolved.toString();
}

function formatNetworkError(err: unknown, hostname: string): Error {
  const e = err as { name?: string; code?: string; message?: string };
  if (e?.name === 'AbortError' || e?.code === 'ETIMEDOUT') {
    return new Error(`Zeitüberschreitung beim Verbinden mit „${hostname}“. Ist der Server von außen erreichbar?`);
  }
  if (e?.code === 'ECONNREFUSED') {
    return new Error(`Verbindung zu „${hostname}“ wurde abgelehnt. Bitte Port und HTTPS-Erreichbarkeit prüfen.`);
  }
  if (e?.code === 'ENOTFOUND' || e?.code === 'EAI_AGAIN') {
    return new Error(`Domain „${hostname}“ konnte nicht gefunden werden.`);
  }
  if (
    e?.code === 'CERT_HAS_EXPIRED' ||
    e?.code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    e?.code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    e?.code === 'ERR_TLS_CERT_ALTNAME_INVALID'
  ) {
    return new Error(
      `Das SSL-/TLS-Zertifikat von „${hostname}“ ist ungültig oder selbstsigniert. Bitte ein gültiges Zertifikat (z. B. Let's Encrypt) verwenden.`
    );
  }
  return new Error(e?.message || `Verbindung zu „${hostname}“ fehlgeschlagen.`);
}

interface RawHttpResult {
  response: Response;
  finalUrl: string;
}

function pinnedHttpRequest(
  target: ValidatedServerTarget,
  method: string,
  headers: Record<string, string>,
  body: string | undefined,
  timeoutMs = 15000
): Promise<Response> {
  const { url, pinnedAddress, pinnedFamily } = target;
  const isHttps = url.protocol === 'https:';
  const transport = isHttps ? https : http;
  const bodyBuf = body !== undefined ? Buffer.from(body, 'utf8') : undefined;

  const reqHeaders: Record<string, string> = { ...headers };
  if (bodyBuf && !reqHeaders['Content-Length'] && !reqHeaders['content-length']) {
    reqHeaders['Content-Length'] = String(bodyBuf.length);
  }

  return new Promise<Response>((resolve, reject) => {
    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port ? Number(url.port) : isHttps ? 443 : 80,
        path: `${url.pathname}${url.search}`,
        method,
        headers: reqHeaders,
        servername: isHttps && !net.isIP(url.hostname.replace(/^\[|\]$/g, '')) ? url.hostname : undefined,
        // Pin directly to the SSRF-validated public IP to prevent DNS rebinding / dual-stack private hops
        lookup: (_hostname, opts, cb) => {
          if (opts && typeof opts === 'object' && 'all' in opts && opts.all) {
            (cb as unknown as (err: NodeJS.ErrnoException | null, addresses: Array<{ address: string; family: number }>) => void)(
              null,
              [{ address: pinnedAddress, family: pinnedFamily }]
            );
            return;
          }
          cb(null, pinnedAddress, pinnedFamily);
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const outHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) {
              for (const item of v) outHeaders.append(k, item);
            } else if (v !== undefined) {
              outHeaders.set(k, v);
            }
          }
          const status = res.statusCode || 502;
          const noBody = status === 204 || status === 304 || method.toUpperCase() === 'HEAD';
          resolve(
            new Response(noBody ? null : Buffer.concat(chunks), {
              status,
              statusText: res.statusMessage || '',
              headers: outHeaders,
            })
          );
        });
      }
    );

    req.on('timeout', () => {
      const abortErr = new Error('Timeout');
      abortErr.name = 'AbortError';
      req.destroy(abortErr);
    });
    req.on('error', (err) => reject(formatNetworkError(err, url.hostname)));

    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

function buildHeadersRecord(initHeaders?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!initHeaders) return out;
  if (initHeaders instanceof Headers) {
    initHeaders.forEach((v, k) => {
      out[k] = v;
    });
  } else if (Array.isArray(initHeaders)) {
    for (const [k, v] of initHeaders) out[k] = v;
  } else {
    Object.assign(out, initHeaders);
  }
  return out;
}

async function fetchWithValidatedRedirects(
  targetUrl: string,
  allowedOrigin: string,
  init: RequestInit & { authHeader: string },
  options: { allowSameHostHttpsUpgrade?: boolean } = {}
): Promise<RawHttpResult> {
  const allowedParsed = new URL(allowedOrigin);
  let currentOrigin = allowedOrigin;
  let currentUrl = new URL(targetUrl, currentOrigin).toString();
  const initialCheck = new URL(currentUrl);
  if (initialCheck.origin !== currentOrigin) {
    throw new Error('Antwort enthält eine unzulässige Weiterleitung auf einen anderen Server.');
  }

  const { authHeader, ...rest } = init;
  const method = (rest.method || 'GET').toUpperCase();
  const body = typeof rest.body === 'string' ? rest.body : undefined;
  const baseHeaders = buildHeadersRecord(rest.headers);

  for (let hop = 0; hop <= 5; hop++) {
    const validated = await validateSafeTargetUrl(currentUrl);
    const res = await pinnedHttpRequest(
      validated,
      method,
      {
        ...baseHeaders,
        Authorization: authHeader,
        'User-Agent': 'KontakteDAV-Nextcloud-Client/2.0',
        Accept: baseHeaders.Accept || 'application/xml, text/xml;q=0.9, */*;q=0.5',
      },
      body
    );

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) throw new Error('Ungültige Weiterleitung vom Server erhalten.');
      let nextUrl = new URL(location, currentUrl);

      // Some Nextcloud reverse proxies redirect to absolute http:// URLs even when the
      // client connected via https (e.g. /.well-known/carddav). Upgrade same-host
      // http redirects back to https instead of rejecting them or downgrading.
      const currentParsed = new URL(currentUrl);
      const isSameHostHttpRedirect =
        currentParsed.protocol === 'https:' &&
        nextUrl.protocol === 'http:' &&
        nextUrl.hostname.toLowerCase() === allowedParsed.hostname.toLowerCase() &&
        (nextUrl.port === '' || nextUrl.port === '80' || nextUrl.port === allowedParsed.port);
      if (isSameHostHttpRedirect) {
        nextUrl.protocol = 'https:';
        nextUrl.port = allowedParsed.port;
      }

      const isSameOrigin = nextUrl.origin === currentOrigin;
      const isHttpsUpgradeSameHost =
        Boolean(options.allowSameHostHttpsUpgrade) &&
        nextUrl.hostname.toLowerCase() === allowedParsed.hostname.toLowerCase() &&
        nextUrl.protocol === 'https:';

      if (!isSameOrigin && !isHttpsUpgradeSameHost) {
        throw new Error('Antwort enthält eine unzulässige Weiterleitung auf einen anderen Server.');
      }

      if (isHttpsUpgradeSameHost) {
        currentOrigin = nextUrl.origin;
      }
      currentUrl = nextUrl.toString();
      continue;
    }

    return { response: res, finalUrl: currentUrl };
  }

  throw new Error('Zu viele Weiterleitungen vom Nextcloud-Server.');
}

export async function safeDavFetch(
  targetUrl: string,
  allowedOrigin: string,
  init: RequestInit & { authHeader: string }
): Promise<Response> {
  const { response } = await fetchWithValidatedRedirects(targetUrl, allowedOrigin, init);
  return response;
}

export function decodeXmlEntities(text: string): string {
  // Decode named and numeric XML character references (e.g. &#13; used by SabreDAV
  // inside <card:address-data> for carriage returns) in a single pass.
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|quot|apos|amp);/g, (entity, body: string) => {
    if (body[0] === '#') {
      const isHex = body[1] === 'x' || body[1] === 'X';
      const codePoint = parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) return entity;
      if (codePoint >= 0xd800 && codePoint <= 0xdfff) return entity;
      try {
        return String.fromCodePoint(codePoint);
      } catch {
        return entity;
      }
    }
    switch (body) {
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      case 'amp':
        return '&';
      default:
        return entity;
    }
  });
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
  const pattern = new RegExp(
    `<(?:[a-zA-Z0-9_-]+:)?${localTagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${localTagName}>`,
    'i'
  );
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

function parseAddressbooksFromXml(xml: string, origin: string): DiscoveredAddressbook[] {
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

export function buildBasicAuth(username: string, appPassword: string): string {
  return `Basic ${Buffer.from(`${username}:${appPassword}`, 'utf8').toString('base64')}`;
}

const PRINCIPAL_PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:">
  <d:prop>
    <d:current-user-principal />
  </d:prop>
</d:propfind>`;

const HOME_SET_PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav">
  <d:prop>
    <card:addressbook-home-set />
  </d:prop>
</d:propfind>`;

const ADDRESSBOOK_LIST_PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8" ?>
<d:propfind xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav" xmlns:cs="http://calendarserver.org/ns/">
  <d:prop>
    <d:resourcetype />
    <d:displayname />
    <d:current-user-privilege-set />
    <cs:getctag />
  </d:prop>
</d:propfind>`;

/**
 * RFC 6764 CardDAV discovery supporting:
 * 1) /.well-known/carddav -> current-user-principal -> addressbook-home-set
 * 2) /remote.php/dav/ -> current-user-principal -> addressbook-home-set
 * 3) Direct /remote.php/dav/addressbooks/users/<username>/
 * Works reliably even when logging in with an email address or LDAP UID.
 */
export async function discoverAddressbooks(
  serverUrl: URL,
  username: string,
  authHeader: string
): Promise<DiscoveryResult> {
  let activeOrigin = serverUrl.origin;
  let activeBase = normalizeBasePath(serverUrl);
  let sawAuthError = false;
  let lastHttpStatus = 0;

  const tryPrincipalFrom = async (entryUrl: string): Promise<string | undefined> => {
    const res = await fetchWithValidatedRedirects(
      entryUrl,
      activeOrigin,
      {
        method: 'PROPFIND',
        authHeader,
        headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
        body: PRINCIPAL_PROPFIND_BODY,
      },
      { allowSameHostHttpsUpgrade: true }
    );
    const finalParsed = new URL(res.finalUrl);
    if (finalParsed.origin !== activeOrigin) {
      activeOrigin = finalParsed.origin;
      activeBase = `${activeOrigin}${serverUrl.pathname.replace(/\/+$/, '')}`;
    }
    if (res.response.status === 401) {
      sawAuthError = true;
      return undefined;
    }
    lastHttpStatus = res.response.status;
    if (res.response.status !== 207 && !res.response.ok) return undefined;
    const xml = await res.response.text();
    const principalBlock = extractTagContent(xml, 'current-user-principal');
    const principalHref = principalBlock ? extractTagContent(principalBlock, 'href') : undefined;
    return principalHref ? resolveSameOriginUrl(activeOrigin, principalHref) : undefined;
  };

  // Step 1: Standard /.well-known/carddav discovery (then /remote.php/dav/)
  let principalUrl: string | undefined;
  for (const entry of [`${activeBase}/.well-known/carddav`, `${activeBase}/remote.php/dav/`]) {
    try {
      principalUrl = await tryPrincipalFrom(entry);
      if (principalUrl) break;
      if (sawAuthError) break;
    } catch (err) {
      // Only stop immediately on network/TLS/SSRF failure at the first probe if it wasn't a path miss
      if (entry === `${activeBase}/remote.php/dav/`) throw err;
    }
  }

  if (sawAuthError) {
    throw new Error('Anmeldung fehlgeschlagen (401). Bitte Benutzername und Nextcloud-App-Passwort prüfen.');
  }

  // Step 2: Query addressbook-home-set from principal (works for email/LDAP usernames)
  if (principalUrl) {
    const homeRes = await safeDavFetch(principalUrl, activeOrigin, {
      method: 'PROPFIND',
      authHeader,
      headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      body: HOME_SET_PROPFIND_BODY,
    });
    if (homeRes.status === 401) {
      throw new Error('Anmeldung fehlgeschlagen (401). Bitte Benutzername und Nextcloud-App-Passwort prüfen.');
    }
    if (homeRes.status === 207 || homeRes.ok) {
      const homeXml = await homeRes.text();
      const homeSet = extractTagContent(homeXml, 'addressbook-home-set');
      const homeHref = homeSet ? extractTagContent(homeSet, 'href') : undefined;
      if (homeHref) {
        const homeUrl = resolveSameOriginUrl(activeOrigin, homeHref);
        const listRes = await safeDavFetch(homeUrl, activeOrigin, {
          method: 'PROPFIND',
          authHeader,
          headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
          body: ADDRESSBOOK_LIST_PROPFIND_BODY,
        });
        if (listRes.status === 207 || listRes.ok) {
          const books = parseAddressbooksFromXml(await listRes.text(), activeOrigin);
          if (books.length > 0) {
            return { addressbooks: books, origin: activeOrigin, serverUrl: activeBase };
          }
        }
      }
    }
  }

  // Step 3: Direct fallback /remote.php/dav/addressbooks/users/<username>/
  const directCandidate = `${activeBase}/remote.php/dav/addressbooks/users/${encodeURIComponent(username)}/`;
  const directRes = await fetchWithValidatedRedirects(
    directCandidate,
    activeOrigin,
    {
      method: 'PROPFIND',
      authHeader,
      headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
      body: ADDRESSBOOK_LIST_PROPFIND_BODY,
    },
    { allowSameHostHttpsUpgrade: true }
  );
  const finalDirect = new URL(directRes.finalUrl);
  if (finalDirect.origin !== activeOrigin) {
    activeOrigin = finalDirect.origin;
    activeBase = `${activeOrigin}${serverUrl.pathname.replace(/\/+$/, '')}`;
  }

  if (directRes.response.status === 401) {
    throw new Error('Anmeldung fehlgeschlagen (401). Bitte Benutzername und Nextcloud-App-Passwort prüfen.');
  }
  if (directRes.response.status === 207 || directRes.response.ok) {
    const books = parseAddressbooksFromXml(await directRes.response.text(), activeOrigin);
    if (books.length > 0) {
      return { addressbooks: books, origin: activeOrigin, serverUrl: activeBase };
    }
  }

  const statusHint = directRes.response.status || lastHttpStatus;
  if (statusHint === 403) {
    throw new Error(
      'Zugriff verweigert (403). Bitte prüfe, ob ein Nextcloud-App-Passwort verwendet wird und die Kontakte-App aktiv ist.'
    );
  }
  throw new Error(
    `CardDAV-Endpunkt unter „${activeBase}“ nicht gefunden${statusHint ? ` (HTTP ${statusHint})` : ''}. Prüfe ggf., ob deine Nextcloud in einem Unterordner (z. B. /nextcloud) läuft.`
  );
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
