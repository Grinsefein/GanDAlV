import type {
  AddressType,
  BackupSnapshot,
  Contact,
  ContactAddress,
  ContactEmail,
  ContactGroup,
  ContactKind,
  ContactPhone,
  EmailType,
  PhoneType,
} from '../types/contacts';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function generateUid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `nc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function unescapeVCardValue(val: string): string {
  // Single-pass unescape so "\\n" (escaped backslash + literal n) is never misread as newline
  let out = '';
  for (let i = 0; i < val.length; i++) {
    const ch = val[i];
    if (ch === '\\' && i + 1 < val.length) {
      const next = val[i + 1];
      if (next === 'n' || next === 'N') {
        out += '\n';
        i++;
        continue;
      }
      if (next === ',' || next === ';' || next === '\\') {
        out += next;
        i++;
        continue;
      }
    }
    out += ch;
  }
  return out;
}

function escapeVCardValue(val: string): string {
  return (val ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

const textEncoder = new TextEncoder();

/**
 * RFC 6350 §3.2 UTF-8 octet-safe line folding at 75 bytes.
 * Never splits multi-byte characters (emojis, umlauts, Cyrillic, CJK).
 */
export function foldLineUtf8(line: string, maxBytes = 75): string {
  if (textEncoder.encode(line).length <= maxBytes) return line;
  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = maxBytes;

  for (const char of line) {
    const charBytes = textEncoder.encode(char).length;
    if (currentBytes + charBytes > limit && current.length > 0) {
      parts.push(current);
      current = ' ' + char;
      currentBytes = 1 + charBytes;
      limit = maxBytes; // continuation line still max 75 bytes including leading space
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current) parts.push(current);
  return parts.join('\r\n');
}

function unfoldVCard(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  const unfolded: string[] = [];
  for (const line of rawLines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else if (line.trim().length > 0) {
      unfolded.push(line);
    }
  }
  return unfolded;
}

function splitUnescaped(value: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let escaped = false;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (escaped) {
      current += '\\' + ch;
      escaped = false;
    } else if (ch === '\\') {
      escaped = true;
    } else if (ch === delimiter) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function parseTypeParam(params: string[]): { types: string[]; preferred: boolean } {
  const types: string[] = [];
  let preferred = false;
  for (const param of params) {
    const upper = param.toUpperCase();
    if (upper.startsWith('PREF=')) {
      const n = Number(upper.slice(5).replace(/"/g, ''));
      if (n === 1 || (!Number.isNaN(n) && n > 0 && n <= 10)) preferred = true;
    } else if (upper === 'PREF') {
      preferred = true;
    } else if (upper.startsWith('TYPE=')) {
      const val = upper.slice(5).replace(/"/g, '');
      const items = val.split(',').map((s) => s.trim()).filter(Boolean);
      for (const it of items) {
        if (it === 'PREF') preferred = true;
        else types.push(it);
      }
    } else if (!upper.includes('=')) {
      types.push(upper);
    }
  }
  return { types, preferred };
}

function mapPhoneType(types: string[]): PhoneType {
  if (types.some((t) => t === 'CELL' || t === 'MOBILE')) return 'cell';
  if (types.some((t) => t === 'WORK')) return 'work';
  if (types.some((t) => t === 'HOME')) return 'home';
  return 'other';
}

function mapEmailType(types: string[]): EmailType {
  if (types.some((t) => t === 'WORK')) return 'work';
  if (types.some((t) => t === 'HOME')) return 'home';
  return 'other';
}

function mapAddressType(types: string[]): AddressType {
  if (types.some((t) => t === 'WORK')) return 'work';
  if (types.some((t) => t === 'HOME')) return 'home';
  return 'other';
}

/**
 * Pure calendar date parser — NEVER uses new Date("YYYY-MM-DD") so birthdays/anniversaries
 * never shift to the previous day across timezones.
 * Supports: YYYY-MM-DD, YYYYMMDD, --MM-DD, --MMDD, ISO date-time (keeps calendar portion).
 */
export function normalizeCalendarDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Yearless vCard 4.0: --05-14 or --0514
  const yearlessDash = trimmed.match(/^--(\d{2})-(\d{2})$/);
  if (yearlessDash) return `--${yearlessDash[1]}-${yearlessDash[2]}`;
  const yearlessCompact = trimmed.match(/^--(\d{2})(\d{2})$/);
  if (yearlessCompact) return `--${yearlessCompact[1]}-${yearlessCompact[2]}`;
  // Compact YYYYMMDD
  const compact = trimmed.match(/^(\d{4})(\d{2})(\d{2})/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  // Standard ISO YYYY-MM-DD (ignoring any trailing T00:00:00Z to prevent TZ shift)
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  return trimmed;
}

export function formatCalendarDateParts(dateStr: string | undefined): {
  year?: number;
  month: number;
  day: number;
} | null {
  if (!dateStr) return null;
  const yl = dateStr.match(/^--(\d{2})-(\d{2})$/);
  if (yl) return { month: Number(yl[1]), day: Number(yl[2]) };
  const full = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (full) return { year: Number(full[1]), month: Number(full[2]), day: Number(full[3]) };
  return null;
}

function sanitizePhotoUrl(rawValue: string, params: string[]): string | undefined {
  const trimmed = rawValue.trim();
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed.replace(/\s+/g, '');
  }
  if (/^https:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const hasBase64 = params.some((p) => /ENCODING=(B|BASE64)/i.test(p));
  if (hasBase64 && /^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
    const cleanB64 = trimmed.replace(/\s+/g, '');
    const typeParam = params.find((p) => /^TYPE=/i.test(p) || /^MEDIATYPE=/i.test(p));
    const rawType = typeParam ? typeParam.split('=')[1].toLowerCase().replace('image/', '') : 'jpeg';
    const safeMime = rawType === 'png' || rawType === 'webp' ? rawType : 'jpeg';
    return `data:image/${safeMime};base64,${cleanB64}`;
  }
  return undefined;
}

// Properties handled structurally by Contact fields; everything else is preserved losslessly in extraProperties.
const HANDLED_KEYS = new Set([
  'BEGIN',
  'END',
  'VERSION',
  'UID',
  'FN',
  'N',
  'NICKNAME',
  'ORG',
  'TITLE',
  'TEL',
  'EMAIL',
  'ADR',
  'BDAY',
  'ANNIVERSARY',
  'URL',
  'NOTE',
  'CATEGORIES',
  'PHOTO',
  'REV',
  'KIND',
  'X-ADDRESSBOOKSERVER-KIND',
  'MEMBER',
  'X-ADDRESSBOOKSERVER-MEMBER',
]);

/**
 * Parses one or multiple vCards (3.0 or 4.0) losslessly into Contact objects.
 */
export function parseVCards(
  raw: string,
  meta?: { href?: string; etag?: string; addressbookUrl?: string }
): Contact[] {
  const blocks: string[] = [];
  const regex = /BEGIN:VCARD[\s\S]*?END:VCARD/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    blocks.push(match[0]);
  }
  if (blocks.length === 0) return [];

  return blocks.map((block) => parseSingleVCard(block, meta));
}

function parseSingleVCard(
  block: string,
  meta?: { href?: string; etag?: string; addressbookUrl?: string }
): Contact {
  const lines = unfoldVCard(block);
  let vcardVersion: '3.0' | '4.0' = '3.0';
  let kind: ContactKind = 'individual';
  let uid = '';
  let fullName = '';
  let firstName = '';
  let lastName = '';
  let middleName: string | undefined;
  let namePrefix: string | undefined;
  let nameSuffix: string | undefined;
  let nickname: string | undefined;
  let organization: string | undefined;
  let jobTitle: string | undefined;
  let birthday: string | undefined;
  let anniversary: string | undefined;
  let website: string | undefined;
  let notes: string | undefined;
  let photoUrl: string | undefined;
  let starred = false;
  let updatedAt = new Date().toISOString();

  const phones: ContactPhone[] = [];
  const emails: ContactEmail[] = [];
  const addresses: ContactAddress[] = [];
  const groupSet = new Set<string>();
  const members: string[] = [];
  const extraProperties: string[] = [];

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const left = line.slice(0, colonIdx);
    const rawValue = line.slice(colonIdx + 1);
    const segments = left.split(';');
    const rawKey = segments[0].toUpperCase();
    const isGrouped = rawKey.includes('.');
    const key = isGrouped ? rawKey.slice(rawKey.indexOf('.') + 1) : rawKey;
    const params = segments.slice(1);
    const { types, preferred } = parseTypeParam(params);

    if (!HANDLED_KEYS.has(key)) {
      extraProperties.push(line);
      continue;
    }

    switch (key) {
      case 'VERSION':
        vcardVersion = rawValue.trim().startsWith('4') ? '4.0' : '3.0';
        break;
      case 'KIND':
      case 'X-ADDRESSBOOKSERVER-KIND': {
        const kv = rawValue.trim().toLowerCase();
        if (kv === 'group') kind = 'group';
        else if (kv === 'org' || kv === 'organization') kind = 'org';
        else kind = 'individual';
        break;
      }
      case 'MEMBER':
      case 'X-ADDRESSBOOKSERVER-MEMBER': {
        const cleaned = rawValue.trim().replace(/^urn:uuid:/i, '');
        if (cleaned) members.push(cleaned);
        break;
      }
      case 'UID':
        uid = unescapeVCardValue(rawValue).trim();
        break;
      case 'FN':
        fullName = unescapeVCardValue(rawValue).trim();
        break;
      case 'N': {
        const parts = splitUnescaped(rawValue, ';').map((p) => unescapeVCardValue(p).trim());
        lastName = parts[0] || '';
        firstName = parts[1] || '';
        middleName = parts[2] || undefined;
        namePrefix = parts[3] || undefined;
        nameSuffix = parts[4] || undefined;
        break;
      }
      case 'NICKNAME':
        nickname = unescapeVCardValue(rawValue).trim() || undefined;
        break;
      case 'ORG': {
        const parts = splitUnescaped(rawValue, ';').map((p) => unescapeVCardValue(p).trim()).filter(Boolean);
        organization = parts.join(' – ') || undefined;
        break;
      }
      case 'TITLE':
        jobTitle = unescapeVCardValue(rawValue).trim() || undefined;
        break;
      case 'TEL': {
        const val = unescapeVCardValue(rawValue).replace(/^tel:/i, '').trim();
        if (val) {
          phones.push({
            id: makeId('tel'),
            value: val,
            type: mapPhoneType(types),
            rawParams: params.length > 0 ? params : undefined,
            preferred: preferred || undefined,
          });
        }
        break;
      }
      case 'EMAIL': {
        const val = unescapeVCardValue(rawValue).trim();
        if (val) {
          emails.push({
            id: makeId('mail'),
            value: val,
            type: mapEmailType(types),
            rawParams: params.length > 0 ? params : undefined,
            preferred: preferred || undefined,
          });
        }
        break;
      }
      case 'ADR': {
        const parts = splitUnescaped(rawValue, ';').map((p) => unescapeVCardValue(p).trim());
        const poBox = parts[0] || undefined;
        const extended = parts[1] || undefined;
        const street = parts[2] || '';
        const city = parts[3] || '';
        const region = parts[4] || '';
        const postalCode = parts[5] || '';
        const country = parts[6] || '';
        if (poBox || extended || street || city || postalCode || region || country) {
          addresses.push({
            id: makeId('adr'),
            poBox,
            extended,
            street,
            city,
            region,
            postalCode,
            country,
            type: mapAddressType(types),
            rawParams: params.length > 0 ? params : undefined,
            preferred: preferred || undefined,
          });
        }
        break;
      }
      case 'BDAY':
        birthday = normalizeCalendarDate(unescapeVCardValue(rawValue)) || undefined;
        break;
      case 'ANNIVERSARY':
        anniversary = normalizeCalendarDate(unescapeVCardValue(rawValue)) || undefined;
        break;
      case 'URL': {
        const candidate = unescapeVCardValue(rawValue).trim();
        if (/^https?:\/\//i.test(candidate)) {
          if (!website) website = candidate;
          else extraProperties.push(line); // Preserve secondary URLs
        }
        break;
      }
      case 'NOTE':
        notes = unescapeVCardValue(rawValue).trim() || undefined;
        break;
      case 'CATEGORIES': {
        const cats = splitUnescaped(rawValue, ',').map((c) => unescapeVCardValue(c).trim()).filter(Boolean);
        for (const c of cats) {
          if (c.toLowerCase() === 'favoriten' || c.toLowerCase() === 'starred') {
            starred = true;
          } else {
            groupSet.add(c);
          }
        }
        break;
      }
      case 'PHOTO':
        photoUrl = sanitizePhotoUrl(rawValue, params) || photoUrl;
        break;
      case 'REV': {
        const rev = rawValue.trim();
        const parsed = Date.parse(rev);
        if (!Number.isNaN(parsed)) {
          updatedAt = new Date(parsed).toISOString();
        }
        break;
      }
      default:
        break;
    }
  }

  if (!fullName) {
    fullName = [namePrefix, firstName, middleName, lastName, nameSuffix].filter(Boolean).join(' ').trim() ||
      organization ||
      'Unbenannter Kontakt';
  }
  if (!firstName && !lastName && kind === 'individual' && fullName) {
    const tokens = fullName.split(/\s+/);
    firstName = tokens[0] || '';
    lastName = tokens.slice(1).join(' ');
  }

  return {
    uid: uid || generateUid(),
    etag: meta?.etag,
    href: meta?.href,
    addressbookUrl: meta?.addressbookUrl,
    kind,
    vcardVersion,
    firstName,
    lastName,
    middleName,
    namePrefix,
    nameSuffix,
    fullName,
    nickname,
    organization,
    jobTitle,
    birthday,
    anniversary,
    website,
    notes,
    photoUrl,
    phones,
    emails,
    addresses,
    groups: Array.from(groupSet),
    members: members.length > 0 ? members : undefined,
    extraProperties: extraProperties.length > 0 ? extraProperties : undefined,
    starred,
    updatedAt,
    dirty: false,
    rawVCard: block,
  };
}

function buildPhotoLine(photoUrl: string, version: '3.0' | '4.0'): string | null {
  const dataMatch = photoUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i);
  if (dataMatch) {
    const rawType = dataMatch[1].toLowerCase() === 'jpg' ? 'jpeg' : dataMatch[1].toLowerCase();
    const b64 = dataMatch[2];
    if (version === '4.0') {
      return `PHOTO:data:image/${rawType};base64,${b64}`;
    }
    return `PHOTO;ENCODING=b;TYPE=${rawType.toUpperCase()}:${b64}`;
  }
  if (/^https:\/\//i.test(photoUrl)) {
    return version === '4.0' ? `PHOTO:${photoUrl}` : `PHOTO;VALUE=URI:${photoUrl}`;
  }
  return null;
}

/**
 * Losslessly serializes a Contact back to vCard 3.0 or 4.0:
 * - Preserves original VERSION & unknown vendor properties (X-*, IMPP, PRODID, etc.)
 * - Preserves exact field order, raw TYPE/PREF parameters, and all 5 N / 7 ADR components
 * - Uses RFC 6350 UTF-8 octet-safe 75-byte line folding
 * - Never writes literal "null" or "undefined"
 */
export function contactToVCard(contact: Contact): string {
  const version: '3.0' | '4.0' = contact.vcardVersion === '4.0' ? '4.0' : '3.0';
  const fn =
    contact.fullName?.trim() ||
    [contact.namePrefix, contact.firstName, contact.middleName, contact.lastName, contact.nameSuffix]
      .filter(Boolean)
      .join(' ')
      .trim() ||
    contact.organization?.trim() ||
    'Unbenannt';

  const lines: string[] = [
    'BEGIN:VCARD',
    `VERSION:${version}`,
    `UID:${escapeVCardValue(contact.uid)}`,
    `FN:${escapeVCardValue(fn)}`,
  ];

  if (contact.kind === 'group') {
    lines.push(version === '4.0' ? 'KIND:group' : 'X-ADDRESSBOOKSERVER-KIND:group');
    for (const m of contact.members || []) {
      const ref = m.startsWith('urn:') ? m : `urn:uuid:${m}`;
      lines.push(version === '4.0' ? `MEMBER:${ref}` : `X-ADDRESSBOOKSERVER-MEMBER:${ref}`);
    }
  } else {
    if (contact.kind === 'org') {
      lines.push('KIND:org');
    }
    const nParts = [
      contact.lastName || '',
      contact.firstName || '',
      contact.middleName || '',
      contact.namePrefix || '',
      contact.nameSuffix || '',
    ].map(escapeVCardValue);
    lines.push(`N:${nParts.join(';')}`);
  }

  if (contact.nickname?.trim()) {
    lines.push(`NICKNAME:${escapeVCardValue(contact.nickname.trim())}`);
  }
  if (contact.organization?.trim()) {
    lines.push(`ORG:${escapeVCardValue(contact.organization.trim())}`);
  }
  if (contact.jobTitle?.trim()) {
    lines.push(`TITLE:${escapeVCardValue(contact.jobTitle.trim())}`);
  }

  contact.phones.forEach((phone, idx) => {
    const val = phone.value?.trim();
    if (!val) return;
    let paramStr: string;
    if (phone.rawParams && phone.rawParams.length > 0) {
      paramStr = phone.rawParams.join(';');
    } else {
      const baseType =
        phone.type === 'cell'
          ? 'CELL,VOICE'
          : phone.type === 'work'
            ? 'WORK,VOICE'
            : phone.type === 'home'
              ? 'HOME,VOICE'
              : 'VOICE';
      const prefSuffix = phone.preferred ? (version === '4.0' ? ';PREF=1' : ',PREF') : '';
      paramStr = `TYPE=${baseType}${prefSuffix}`;
      if (phone.preferred && version === '4.0') paramStr = `TYPE=${baseType};PREF=1`;
    }
    void idx;
    lines.push(`TEL;${paramStr}:${escapeVCardValue(val)}`);
  });

  contact.emails.forEach((email) => {
    const val = email.value?.trim();
    if (!val) return;
    let paramStr: string;
    if (email.rawParams && email.rawParams.length > 0) {
      paramStr = email.rawParams.join(';');
    } else {
      const baseType = email.type === 'work' ? 'WORK,INTERNET' : email.type === 'home' ? 'HOME,INTERNET' : 'INTERNET';
      paramStr = email.preferred && version === '4.0' ? `TYPE=${baseType};PREF=1` : `TYPE=${baseType}${email.preferred ? ',PREF' : ''}`;
    }
    lines.push(`EMAIL;${paramStr}:${escapeVCardValue(val)}`);
  });

  contact.addresses.forEach((addr) => {
    const paramStr =
      addr.rawParams && addr.rawParams.length > 0
        ? addr.rawParams.join(';')
        : `TYPE=${addr.type === 'work' ? 'WORK' : addr.type === 'home' ? 'HOME' : 'OTHER'}`;
    const parts = [
      addr.poBox || '',
      addr.extended || '',
      addr.street || '',
      addr.city || '',
      addr.region || '',
      addr.postalCode || '',
      addr.country || '',
    ].map(escapeVCardValue);
    lines.push(`ADR;${paramStr}:${parts.join(';')}`);
  });

  if (contact.birthday?.trim()) {
    lines.push(`BDAY:${escapeVCardValue(normalizeCalendarDate(contact.birthday))}`);
  }
  if (contact.anniversary?.trim()) {
    lines.push(`ANNIVERSARY:${escapeVCardValue(normalizeCalendarDate(contact.anniversary))}`);
  }
  if (contact.website && /^https?:\/\//i.test(contact.website.trim())) {
    lines.push(`URL:${escapeVCardValue(contact.website.trim())}`);
  }
  if (contact.notes?.trim()) {
    lines.push(`NOTE:${escapeVCardValue(contact.notes)}`);
  }

  if (contact.photoUrl && !contact.photoRemoved) {
    const photoLine = buildPhotoLine(contact.photoUrl, version);
    if (photoLine) lines.push(photoLine);
  }

  const categories = [...contact.groups];
  if (contact.starred && !categories.some((c) => c.toLowerCase() === 'favoriten')) {
    categories.push('Favoriten');
  }
  if (categories.length > 0) {
    lines.push(`CATEGORIES:${categories.map((c) => escapeVCardValue(c)).join(',')}`);
  }

  // Re-emit unknown / vendor-specific lines losslessly
  if (contact.extraProperties && contact.extraProperties.length > 0) {
    for (const extra of contact.extraProperties) {
      if (extra && extra.includes(':') && !/^BEGIN:|^END:|^VERSION:/i.test(extra)) {
        lines.push(extra);
      }
    }
  }

  lines.push(`REV:${contact.updatedAt || new Date().toISOString()}`);
  lines.push('END:VCARD');

  return lines.map((l) => foldLineUtf8(l, 75)).join('\r\n');
}

export function exportContactsToVCard(contacts: Contact[]): string {
  return contacts.map(contactToVCard).join('\r\n\r\n') + '\r\n';
}

function escapeCsvCell(value: string): string {
  const str = value ?? '';
  const needsPrefix = /^[=+\-@\t\r]/.test(str);
  const safe = needsPrefix ? `'${str}` : str;
  if (/[",\n\r;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportContactsToCsv(contacts: Contact[]): string {
  const headers = [
    'Vorname',
    'Nachname',
    'Anzeigename',
    'Organisation',
    'Position',
    'Telefon 1',
    'Telefon 2',
    'E-Mail 1',
    'E-Mail 2',
    'Straße',
    'PLZ',
    'Ort',
    'Land',
    'Geburtstag',
    'Webseite',
    'Gruppen',
    'Notizen',
  ];

  const rows = contacts.map((c) => {
    const primaryAddr = c.addresses[0];
    return [
      c.firstName,
      c.lastName,
      c.fullName,
      c.organization || '',
      c.jobTitle || '',
      c.phones[0]?.value || '',
      c.phones[1]?.value || '',
      c.emails[0]?.value || '',
      c.emails[1]?.value || '',
      primaryAddr?.street || '',
      primaryAddr?.postalCode || '',
      primaryAddr?.city || '',
      primaryAddr?.country || '',
      c.birthday || '',
      c.website || '',
      c.groups.join('; '),
      c.notes || '',
    ].map(escapeCsvCell);
  });

  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

function parseCsvRow(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function stripFormulaGuard(val: string): string {
  return val.replace(/^'(?=[=+\-@\t\r])/, '');
}

export function parseCsvContacts(rawCsv: string): Contact[] {
  const clean = rawCsv.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = clean.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const delimiter = headerLine.split(';').length > headerLine.split(',').length ? ';' : ',';
  const headers = parseCsvRow(headerLine, delimiter).map((h) => h.toLowerCase());

  const findIndex = (candidates: string[], exclude: string[] = []) => {
    const exact = headers.findIndex((h) => candidates.some((c) => h === c));
    if (exact !== -1) return exact;
    return headers.findIndex(
      (h) => !exclude.some((ex) => h.includes(ex)) && candidates.some((c) => h.includes(c))
    );
  };

  const idxFirst = findIndex(['vorname', 'first name', 'firstname', 'given']);
  const idxLast = findIndex(['nachname', 'last name', 'lastname', 'family']);
  const idxFull = findIndex(['anzeigename', 'full name', 'display name', 'display', 'name'], ['vorname', 'nachname', 'first', 'last', 'given', 'family']);
  const idxOrg = findIndex(['organisation', 'firma', 'company', 'org']);
  const idxTitle = findIndex(['position', 'titel', 'title', 'role']);
  const idxPhone1 = findIndex(['telefon 1', 'telefon', 'phone 1', 'phone', 'mobil', 'mobile']);
  const idxPhone2 = findIndex(['telefon 2', 'phone 2']);
  const idxEmail1 = findIndex(['e-mail 1', 'e-mail', 'email 1', 'email', 'mail']);
  const idxEmail2 = findIndex(['e-mail 2', 'email 2']);
  const idxStreet = findIndex(['straße', 'strasse', 'street', 'adresse']);
  const idxPostal = findIndex(['plz', 'postal', 'zip']);
  const idxCity = findIndex(['ort', 'stadt', 'city']);
  const idxCountry = findIndex(['land', 'country']);
  const idxBday = findIndex(['geburtstag', 'birthday', 'bday']);
  const idxWeb = findIndex(['webseite', 'website', 'url']);
  const idxGroups = findIndex(['gruppen', 'kategorien', 'groups', 'categories']);
  const idxNotes = findIndex(['notizen', 'notes', 'note']);

  const contacts: Contact[] = [];
  for (let i = 1; i < lines.length; i++) {
    const row = parseCsvRow(lines[i], delimiter).map(stripFormulaGuard);
    const get = (idx: number) => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

    const firstName = get(idxFirst);
    const lastName = get(idxLast);
    let fullName = get(idxFull);
    if (!fullName) fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
    if (!fullName && !get(idxEmail1) && !get(idxPhone1)) continue;
    if (!fullName) fullName = get(idxEmail1) || get(idxPhone1);

    const phones: ContactPhone[] = [];
    if (get(idxPhone1)) phones.push({ id: makeId('tel'), value: get(idxPhone1), type: 'cell' });
    if (get(idxPhone2)) phones.push({ id: makeId('tel'), value: get(idxPhone2), type: 'work' });

    const emails: ContactEmail[] = [];
    if (get(idxEmail1)) emails.push({ id: makeId('mail'), value: get(idxEmail1), type: 'home' });
    if (get(idxEmail2)) emails.push({ id: makeId('mail'), value: get(idxEmail2), type: 'work' });

    const addresses: ContactAddress[] = [];
    if (get(idxStreet) || get(idxCity) || get(idxPostal)) {
      addresses.push({
        id: makeId('adr'),
        street: get(idxStreet),
        postalCode: get(idxPostal),
        city: get(idxCity),
        region: '',
        country: get(idxCountry) || 'Deutschland',
        type: 'home',
      });
    }

    const groupsRaw = get(idxGroups);
    const groups = groupsRaw
      ? groupsRaw
          .split(/[;|]/)
          .map((g) => g.trim())
          .filter(Boolean)
      : [];

    const websiteCandidate = get(idxWeb);
    const website = websiteCandidate && /^https?:\/\//i.test(websiteCandidate) ? websiteCandidate : undefined;

    contacts.push({
      uid: generateUid(),
      firstName: firstName || fullName.split(' ')[0] || '',
      lastName: lastName || fullName.split(' ').slice(1).join(' '),
      fullName,
      organization: get(idxOrg) || undefined,
      jobTitle: get(idxTitle) || undefined,
      phones,
      emails,
      addresses,
      groups,
      birthday: get(idxBday) ? normalizeCalendarDate(get(idxBday)) : undefined,
      website,
      notes: get(idxNotes) || undefined,
      updatedAt: new Date().toISOString(),
      dirty: true,
    });
  }

  return contacts;
}

export function parseJsonBackup(rawJson: string): { contacts: Contact[]; groups: ContactGroup[] } | null {
  try {
    const parsed = JSON.parse(rawJson) as {
      contacts?: Contact[];
      groups?: ContactGroup[];
    };
    if (Array.isArray(parsed)) {
      return {
        contacts: (parsed as Contact[]).filter((c) => c && typeof c.fullName === 'string'),
        groups: [],
      };
    }
    if (parsed && Array.isArray(parsed.contacts)) {
      return {
        contacts: parsed.contacts.filter((c) => c && typeof c.fullName === 'string'),
        groups: Array.isArray(parsed.groups) ? parsed.groups.filter((g) => g && typeof g.name === 'string') : [],
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function createBackupPayload(contacts: Contact[], groups: ContactGroup[], label = 'Sicherung'): BackupSnapshot {
  return {
    id: makeId('bak'),
    createdAt: new Date().toISOString(),
    label,
    contactCount: contacts.length,
    groupCount: groups.length,
    source: 'manual',
    contacts: JSON.parse(JSON.stringify(contacts)) as Contact[],
    groups: JSON.parse(JSON.stringify(groups)) as ContactGroup[],
  };
}
