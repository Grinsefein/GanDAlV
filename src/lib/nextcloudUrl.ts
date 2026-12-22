export type NormalizedNextcloudUrlResult =
  | {
      ok: true;
      normalizedUrl: string;
      origin: string;
      basePath: string;
      hostname: string;
      wasUpgraded: boolean;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Known Nextcloud browser/DAV sub-paths that users often paste accidentally.
 * Stripping them recovers the clean installation root (including optional subfolders like /nextcloud).
 */
const NEXTCLOUD_SUFFIX_PATTERNS = [
  /\/remote\.php(?:\/.*)?$/i,
  /\/public\.php(?:\/.*)?$/i,
  /\/\.well-known\/(?:carddav|caldav|webfinger)(?:\/.*)?$/i,
  /\/index\.php(?:\/.*)?$/i,
  /\/apps\/(?:contacts|dashboard|files|settings|calendar|login)(?:\/.*)?$/i,
  /\/login(?:\/.*)?$/i,
  /\/settings(?:\/.*)?$/i,
  /\/status\.php$/i,
];

/**
 * Normalizes a bare domain, domain with trailing slashes, subpath, or full pasted Nextcloud URL
 * into a clean base URL (defaulting to https:// when no scheme is entered).
 */
export function normalizeNextcloudBaseUrl(rawInput: string): NormalizedNextcloudUrlResult {
  const cleaned = (rawInput || '')
    .trim()
    .replace(/^["'<]+|["'>]+$/g, '')
    .trim();

  if (!cleaned) {
    return { ok: false, error: 'Bitte eine Nextcloud-Domain oder Server-URL eingeben.' };
  }

  // Reject clearly unsupported explicit schemes early (before prepending https://)
  const schemeMatch = cleaned.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//);
  let candidate = cleaned;
  let wasUpgraded = false;

  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'https' && scheme !== 'http') {
      return { ok: false, error: 'Es werden nur HTTP- und HTTPS-Adressen unterstützt.' };
    }
  } else {
    // Reject non-http colon schemes like javascript:, ftp:, data:, mailto:
    const nonSlashScheme = cleaned.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):(?!\d+(?:\/|$))/);
    if (nonSlashScheme) {
      return { ok: false, error: 'Es werden nur HTTP- und HTTPS-Adressen unterstützt.' };
    }
    // Strip accidental leading slashes (e.g. "//cloud.example.com")
    candidate = `https://${cleaned.replace(/^\/+/, '')}`;
    wasUpgraded = true;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'Die eingegebene Server-Adresse ist ungültig.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Es werden nur HTTP- und HTTPS-Adressen unterstützt.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Zugangsdaten bitte nicht direkt in der URL übergeben.' };
  }
  if (!parsed.hostname || /\s/.test(parsed.hostname)) {
    return { ok: false, error: 'Die eingegebene Domain enthält ungültige Zeichen.' };
  }

  // Strip known Nextcloud app/DAV suffixes while keeping subfolder installs (e.g. /nextcloud)
  let basePath = parsed.pathname.replace(/\/{2,}/g, '/');
  for (const pattern of NEXTCLOUD_SUFFIX_PATTERNS) {
    if (pattern.test(basePath)) {
      basePath = basePath.replace(pattern, '');
      break;
    }
  }
  basePath = basePath.replace(/\/+$/, '');

  const normalizedUrl = `${parsed.origin}${basePath}`;
  return {
    ok: true,
    normalizedUrl,
    origin: parsed.origin,
    basePath,
    hostname: parsed.hostname.toLowerCase(),
    wasUpgraded,
  };
}
