import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  buildBasicAuth,
  discoverAddressbooks,
  fetchAddressbookDelta,
  fetchCurrentEtag,
  fetchSingleVCard,
  resolveSameOriginUrl,
  runWithConcurrency,
  safeDavFetch,
  validateSafeServerUrl,
  type DiscoveredAddressbook,
} from './server/carddav.ts';

interface EncryptedSession {
  serverUrl: string;
  origin: string;
  username: string;
  addressbooks: DiscoveredAddressbook[];
  encryptedAuth: string;
  iv: string;
  tag: string;
  expiresAt: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sessions = new Map<string, EncryptedSession>();

// Derive ephemeral AES-256-GCM key from env var or secure random startup secret
const rawSecret =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');
const encKey = crypto.createHash('sha256').update(rawSecret).digest();

function encryptSecret(plain: string): { encryptedAuth: string; iv: string; tag: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return {
    encryptedAuth: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  };
}

function decryptSecret(session: EncryptedSession): string {
  const decipher = crypto.createDecipheriv('aes-256-gcm', encKey, Buffer.from(session.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(session.tag, 'base64'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(session.encryptedAuth, 'base64')),
    decipher.final(),
  ]);
  return plain.toString('utf8');
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function requireSession(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Keine aktive Nextcloud-Sitzung vorhanden.', code: 'auth_expired' });
    return;
  }
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) sessions.delete(token);
    res.status(401).json({ error: 'Die Nextcloud-Sitzung ist abgelaufen. Bitte erneut anmelden.', code: 'auth_expired' });
    return;
  }
  (req as Request & { davSession: EncryptedSession; davToken: string }).davSession = session;
  (req as Request & { davSession: EncryptedSession; davToken: string }).davToken = token;
  next();
}

function sanitizeUidForHref(uid: string): string {
  const cleaned = uid.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 96);
  if (!cleaned) throw new Error('Ungültige Kontakt-UID.');
  return cleaned;
}

interface UpsertResult {
  status: 'ok' | 'conflict' | 'not_found' | 'forbidden' | 'auth_expired' | 'error';
  httpStatus: number;
  href?: string;
  etag?: string;
  serverVCard?: string;
  serverEtag?: string;
  error?: string;
}

async function performUpsert(
  davSession: EncryptedSession,
  params: {
    addressbookUrl: string;
    uid: string;
    vcard: string;
    existingHref?: string;
    etag?: string;
    forceOverwrite?: boolean;
  }
): Promise<UpsertResult> {
  const book = davSession.addressbooks.find((b) => b.url === params.addressbookUrl);
  if (!book) {
    return { status: 'forbidden', httpStatus: 403, error: 'Unzulässiges Adressbuch für diese Sitzung.' };
  }
  if (book.readOnly) {
    return {
      status: 'forbidden',
      httpStatus: 403,
      error: `Das Adressbuch „${book.displayName}“ ist schreibgeschützt.`,
    };
  }

  const normalizedBook = book.url.endsWith('/') ? book.url : `${book.url}/`;
  const targetUrl = params.existingHref
    ? resolveSameOriginUrl(davSession.origin, params.existingHref)
    : resolveSameOriginUrl(davSession.origin, `${normalizedBook}${sanitizeUidForHref(params.uid)}.vcf`);

  const authHeader = decryptSecret(davSession);
  const headers: Record<string, string> = {
    'Content-Type': 'text/vcard; charset=utf-8',
  };

  if (!params.forceOverwrite && params.existingHref && params.etag) {
    // Optimistic concurrency check: prevents silent overwrite when modified on mobile/web
    headers['If-Match'] = params.etag;
  } else if (!params.existingHref && !params.forceOverwrite) {
    // Avoid accidentally clobbering an existing UID on first create
    headers['If-None-Match'] = '*';
  }

  const davRes = await safeDavFetch(targetUrl, davSession.origin, {
    method: 'PUT',
    authHeader,
    headers,
    body: params.vcard,
  });

  if (davRes.status === 401) {
    return { status: 'auth_expired', httpStatus: 401, error: 'Nextcloud-Sitzung abgelaufen.' };
  }
  if (davRes.status === 403) {
    return { status: 'forbidden', httpStatus: 403, error: 'Keine Schreibberechtigung für diesen Kontakt.' };
  }
  if (davRes.status === 404 && params.existingHref) {
    return {
      status: 'not_found',
      httpStatus: 404,
      href: targetUrl,
      error: 'Der Kontakt wurde auf dem Server zwischenzeitlich gelöscht.',
    };
  }
  if (davRes.status === 412) {
    // Immediately pull the latest server vCard + ETag so frontend can render an instant diff
    const latest = await fetchSingleVCard(targetUrl, davSession.origin, authHeader).catch(() => null);
    return {
      status: latest ? 'conflict' : 'not_found',
      httpStatus: latest ? 409 : 404,
      href: targetUrl,
      serverVCard: latest?.vcard,
      serverEtag: latest?.etag,
      error: latest
        ? 'Konflikt: Der Kontakt wurde parallel auf einem anderen Gerät geändert.'
        : 'Der Kontakt wurde extern entfernt.',
    };
  }
  if (!davRes.ok && davRes.status !== 201 && davRes.status !== 204) {
    return {
      status: 'error',
      httpStatus: 502,
      error: `Speichern auf Nextcloud fehlgeschlagen (HTTP ${davRes.status}).`,
    };
  }

  // Always return fresh ETag — Nextcloud/SabreDAV occasionally omits ETag on 204
  let nextEtag = davRes.headers.get('etag') || undefined;
  if (!nextEtag) {
    nextEtag = await fetchCurrentEtag(targetUrl, davSession.origin, authHeader).catch(() => undefined);
  }

  return { status: 'ok', httpStatus: 200, href: targetUrl, etag: nextEtag };
}

async function performDelete(
  davSession: EncryptedSession,
  href: string,
  etag?: string
): Promise<{ status: 'ok' | 'conflict' | 'forbidden' | 'auth_expired' | 'error'; httpStatus: number; error?: string }> {
  const targetUrl = resolveSameOriginUrl(davSession.origin, href);
  const book = davSession.addressbooks.find((b) =>
    targetUrl.startsWith(b.url.endsWith('/') ? b.url : `${b.url}/`)
  );
  if (!book) {
    return { status: 'forbidden', httpStatus: 403, error: 'Löschen außerhalb verbundener Adressbücher verboten.' };
  }
  if (book.readOnly) {
    return { status: 'forbidden', httpStatus: 403, error: `Das Adressbuch „${book.displayName}“ ist schreibgeschützt.` };
  }

  const authHeader = decryptSecret(davSession);
  const headers: Record<string, string> = {};
  if (etag) headers['If-Match'] = etag;

  const davRes = await safeDavFetch(targetUrl, davSession.origin, {
    method: 'DELETE',
    authHeader,
    headers,
  });

  if (davRes.status === 401) return { status: 'auth_expired', httpStatus: 401, error: 'Sitzung abgelaufen.' };
  if (davRes.status === 403) return { status: 'forbidden', httpStatus: 403, error: 'Keine Löschberechtigung.' };
  if (davRes.status === 412) return { status: 'conflict', httpStatus: 409, error: 'Kontakt wurde extern geändert.' };
  if (!davRes.ok && davRes.status !== 204 && davRes.status !== 404) {
    return { status: 'error', httpStatus: 502, error: `Löschen fehlgeschlagen (HTTP ${davRes.status}).` };
  }
  return { status: 'ok', httpStatus: 200 };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '12mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'kontakte-dav-backend', deltaSync: true });
  });

  app.post('/api/carddav/connect', async (req, res) => {
    try {
      const serverUrlRaw = typeof req.body?.serverUrl === 'string' ? req.body.serverUrl : '';
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const appPassword = typeof req.body?.appPassword === 'string' ? req.body.appPassword.trim() : '';

      if (!serverUrlRaw.trim() || !username || !appPassword) {
        res.status(400).json({ error: 'Bitte Domain/Server-URL, Benutzername und App-Passwort ausfüllen.' });
        return;
      }

      const validatedTarget = await validateSafeServerUrl(serverUrlRaw);
      const authHeader = buildBasicAuth(username, appPassword);
      const discovery = await discoverAddressbooks(validatedTarget.url, username, authHeader);

      if (discovery.addressbooks.length === 0) {
        res.status(404).json({ error: 'Verbindung erfolgreich, aber keine CardDAV-Adressbücher gefunden.' });
        return;
      }

      const token = crypto.randomBytes(32).toString('hex');
      const encrypted = encryptSecret(authHeader);
      const canonicalServerUrl = discovery.serverUrl.replace(/\/+$/, '');
      sessions.set(token, {
        serverUrl: canonicalServerUrl,
        origin: discovery.origin,
        username,
        addressbooks: discovery.addressbooks,
        ...encrypted,
        expiresAt: Date.now() + SESSION_TTL_MS,
      });

      res.json({
        token,
        serverUrl: canonicalServerUrl,
        username,
        addressbooks: discovery.addressbooks,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Verbindung zum Nextcloud-Server fehlgeschlagen.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/carddav/session', requireSession, (req, res) => {
    const { davSession } = req as Request & { davSession: EncryptedSession };
    res.json({
      connected: true,
      serverUrl: davSession.serverUrl,
      username: davSession.username,
      addressbooks: davSession.addressbooks,
    });
  });

  app.post('/api/carddav/disconnect', (req, res) => {
    const token = extractBearerToken(req);
    if (token) sessions.delete(token);
    res.json({ ok: true });
  });

  // High-performance CTag + ETag delta sync endpoint
  app.post('/api/carddav/sync', requireSession, async (req, res) => {
    try {
      const { davSession } = req as Request & { davSession: EncryptedSession };
      const addressbookUrl =
        typeof req.body?.addressbookUrl === 'string' ? req.body.addressbookUrl : davSession.addressbooks[0]?.url;
      if (!addressbookUrl || !davSession.addressbooks.some((b) => b.url === addressbookUrl)) {
        res.status(403).json({ error: 'Unzulässiges Adressbuch für diese Sitzung.' });
        return;
      }
      const knownEtags =
        req.body?.knownEtags && typeof req.body.knownEtags === 'object'
          ? (req.body.knownEtags as Record<string, string>)
          : undefined;
      const knownCtag = typeof req.body?.knownCtag === 'string' ? req.body.knownCtag : undefined;
      const forceFull = req.body?.forceFull === true;

      const authHeader = decryptSecret(davSession);
      const result = await fetchAddressbookDelta(addressbookUrl, davSession.origin, authHeader, {
        knownEtags,
        knownCtag,
        forceFull,
      });

      res.json({
        ...result,
        syncedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Synchronisation fehlgeschlagen.';
      res.status(502).json({ error: message });
    }
  });

  // Kept for backwards compatibility with older callers
  app.post('/api/carddav/fetch', requireSession, async (req, res) => {
    try {
      const { davSession } = req as Request & { davSession: EncryptedSession };
      const addressbookUrl =
        typeof req.body?.addressbookUrl === 'string' ? req.body.addressbookUrl : davSession.addressbooks[0]?.url;
      if (!addressbookUrl || !davSession.addressbooks.some((b) => b.url === addressbookUrl)) {
        res.status(403).json({ error: 'Unzulässiges Adressbuch für diese Sitzung.' });
        return;
      }
      const authHeader = decryptSecret(davSession);
      const result = await fetchAddressbookDelta(addressbookUrl, davSession.origin, authHeader, { forceFull: true });
      res.json({ items: result.items, ctag: result.ctag, syncedAt: new Date().toISOString() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Kontakte konnten nicht abgerufen werden.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/carddav/upsert', requireSession, async (req, res) => {
    try {
      const { davSession } = req as Request & { davSession: EncryptedSession };
      const addressbookUrl = typeof req.body?.addressbookUrl === 'string' ? req.body.addressbookUrl : '';
      const uid = typeof req.body?.uid === 'string' ? req.body.uid : '';
      const vcard = typeof req.body?.vcard === 'string' ? req.body.vcard : '';
      const existingHref = typeof req.body?.href === 'string' ? req.body.href : undefined;
      const etag = typeof req.body?.etag === 'string' ? req.body.etag : undefined;
      const forceOverwrite = req.body?.forceOverwrite === true;

      if (!addressbookUrl || !uid || !vcard.includes('BEGIN:VCARD')) {
        res.status(400).json({ error: 'Ungültige vCard-Daten für die Synchronisation.' });
        return;
      }

      const result = await performUpsert(davSession, {
        addressbookUrl,
        uid,
        vcard,
        existingHref,
        etag,
        forceOverwrite,
      });

      res.status(result.httpStatus).json({
        ok: result.status === 'ok',
        code: result.status,
        href: result.href,
        etag: result.etag,
        serverVCard: result.serverVCard,
        serverEtag: result.serverEtag,
        error: result.error,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Kontakt konnte nicht gespeichert werden.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/carddav/delete', requireSession, async (req, res) => {
    try {
      const { davSession } = req as Request & { davSession: EncryptedSession };
      const href = typeof req.body?.href === 'string' ? req.body.href : '';
      const etag = typeof req.body?.etag === 'string' ? req.body.etag : undefined;
      if (!href) {
        res.status(400).json({ error: 'Fehlende Kontakt-Ressourcenadresse.' });
        return;
      }
      const result = await performDelete(davSession, href, etag);
      res.status(result.httpStatus).json({ ok: result.status === 'ok', code: result.status, error: result.error });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Kontakt konnte nicht gelöscht werden.';
      res.status(502).json({ error: message });
    }
  });

  // Safe cross-addressbook move (PUT into destination -> verify -> DELETE from source)
  app.post('/api/carddav/move', requireSession, async (req, res) => {
    try {
      const { davSession } = req as Request & { davSession: EncryptedSession };
      const targetAddressbookUrl =
        typeof req.body?.targetAddressbookUrl === 'string' ? req.body.targetAddressbookUrl : '';
      const sourceHref = typeof req.body?.sourceHref === 'string' ? req.body.sourceHref : '';
      const sourceEtag = typeof req.body?.sourceEtag === 'string' ? req.body.sourceEtag : undefined;
      const uid = typeof req.body?.uid === 'string' ? req.body.uid : '';
      const vcard = typeof req.body?.vcard === 'string' ? req.body.vcard : '';

      if (!targetAddressbookUrl || !sourceHref || !uid || !vcard.includes('BEGIN:VCARD')) {
        res.status(400).json({ error: 'Ungültige Parameter für das Verschieben.' });
        return;
      }

      // 1. Write copy into destination addressbook first
      const putResult = await performUpsert(davSession, {
        addressbookUrl: targetAddressbookUrl,
        uid,
        vcard,
        forceOverwrite: true,
      });
      if (putResult.status !== 'ok') {
        res.status(putResult.httpStatus).json({
          ok: false,
          code: putResult.status,
          error: putResult.error || 'Kopieren ins Ziel-Adressbuch fehlgeschlagen.',
        });
        return;
      }

      // 2. Delete from source addressbook
      const delResult = await performDelete(davSession, sourceHref, sourceEtag);
      if (delResult.status !== 'ok') {
        // Report partial success clearly without losing the contact
        res.status(207).json({
          ok: false,
          partial: true,
          href: putResult.href,
          etag: putResult.etag,
          error: 'Im Ziel gespeichert, aber Löschen in der Quelle fehlgeschlagen (evtl. schreibgeschützt).',
        });
        return;
      }

      res.json({
        ok: true,
        href: putResult.href,
        etag: putResult.etag,
        addressbookUrl: targetAddressbookUrl,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Verschieben fehlgeschlagen.';
      res.status(502).json({ error: message });
    }
  });

  // High-throughput batch sync endpoint with per-item partial success reporting
  app.post('/api/carddav/batch', requireSession, async (req, res) => {
    try {
      const { davSession } = req as Request & { davSession: EncryptedSession };
      const operations = Array.isArray(req.body?.operations)
        ? (req.body.operations as Array<Record<string, unknown>>)
        : [];
      if (operations.length === 0) {
        res.json({ results: [] });
        return;
      }
      const capped = operations.slice(0, 100);
      const results = await runWithConcurrency(capped, 4, async (op) => {
        const uid = typeof op?.uid === 'string' ? op.uid : '';
        const id = typeof op?.id === 'string' ? op.id : undefined;
        try {
          if (op?.operation === 'delete' && typeof op.href === 'string') {
            const del = await performDelete(
              davSession,
              op.href,
              typeof op.etag === 'string' ? op.etag : undefined
            );
            return { uid, id, ...del };
          }
          if (
            op?.operation === 'upsert' &&
            typeof op.vcard === 'string' &&
            typeof op.addressbookUrl === 'string'
          ) {
            const up = await performUpsert(davSession, {
              addressbookUrl: op.addressbookUrl,
              uid,
              vcard: op.vcard,
              existingHref: typeof op.href === 'string' ? op.href : undefined,
              etag: typeof op.etag === 'string' ? op.etag : undefined,
              forceOverwrite: op.forceOverwrite === true,
            });
            return { uid, id, ...up };
          }
          return { uid, id, status: 'error', httpStatus: 400, error: 'Ungültige Operation' };
        } catch (err) {
          return {
            uid,
            id,
            status: 'error',
            httpStatus: 502,
            error: err instanceof Error ? err.message : 'Fehler',
          };
        }
      });

      res.json({ results });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Batch-Synchronisation fehlgeschlagen.';
      res.status(502).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');
  const httpServer = http.createServer(app);

  if (!isProd) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    if (disableHmr) {
      // Zero-WebSocket /@vite/client shim so Vite never opens failing HMR sockets when HMR is disabled.
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    accept() {}, acceptExports() {}, dispose() {}, prune() {}, invalidate() {},
    on() {}, off() {}, send() {}, data: {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url) return url;
  const hashIdx = url.indexOf('#');
  const hash = hashIdx >= 0 ? url.slice(hashIdx) : '';
  const base = hashIdx >= 0 ? url.slice(0, hashIdx) : url;
  const sep = base.includes('?') ? '&' : '?';
  return base + sep + queryToInject + hash;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Kontakte DAV server running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
