import type {
  BackupSnapshot,
  Contact,
  ContactAddress,
  ContactEmail,
  ContactGroup,
  ContactPhone,
  DuplicatePair,
  HygieneIssue,
  HygieneReport,
  HygieneSeverity,
  SnapshotDiffEntry,
  SnapshotDiffSummary,
  ToolChangePreview,
  ToolFieldDiff,
} from '../types/contacts';

export interface CountryCodeOption {
  value: string;
  label: string;
  short: string;
  countryNames: string[];
}

export const COUNTRY_CODES: CountryCodeOption[] = [
  { value: '+49', label: '+49 Deutschland', short: 'DE', countryNames: ['deutschland', 'germany', 'de'] },
  { value: '+43', label: '+43 Österreich', short: 'AT', countryNames: ['österreich', 'oesterreich', 'austria', 'at'] },
  { value: '+41', label: '+41 Schweiz', short: 'CH', countryNames: ['schweiz', 'switzerland', 'suisse', 'ch'] },
  { value: '+33', label: '+33 Frankreich', short: 'FR', countryNames: ['frankreich', 'france', 'fr'] },
  { value: '+31', label: '+31 Niederlande', short: 'NL', countryNames: ['niederlande', 'netherlands', 'nl'] },
  { value: '+44', label: '+44 Großbritannien', short: 'GB', countryNames: ['großbritannien', 'united kingdom', 'uk', 'gb'] },
  { value: '+1', label: '+1 USA / Kanada', short: 'US', countryNames: ['usa', 'united states', 'canada', 'kanada', 'us'] },
];

export const GERMAN_NAME_PARTICLES = new Set([
  'von',
  'vom',
  'van',
  'zu',
  'zum',
  'zur',
  'de',
  'del',
  'der',
  'den',
  'la',
  'le',
  'du',
  'di',
  'da',
  'und',
]);

export const NAME_TITLES = new Set([
  'dr.',
  'prof.',
  'dipl.-ing.',
  'dipl.-kfm.',
  'ing.',
  'med.',
  'rer.',
  'nat.',
  'm.a.',
  'm.sc.',
  'b.sc.',
  'b.a.',
  'jr.',
  'sr.',
]);

const ORG_KEYWORDS_REGEX =
  /\b(GmbH|UG|AG|e\.V\.|e\.K\.|GbR|KG|OHG|mbH|KGaA|SE|Ltd\.?|Inc\.?|Corp\.?|LLC|Studio|Praxis|Werkstatt|Agentur|Hausverwaltung|Biohof|Kanzlei|Apotheke|Bäckerei|Metzgerei|Autohaus|Gasthof|Hotel|Restaurant|Café|Verein|Stiftung|Institut|Verlag|Schule|Kindergarten|Klinik|Zentrum|Service|Technik|Solutions|Consulting)\b/i;

const JUNK_X_PROP_PREFIXES = [
  'X-ABSHOWAS',
  'X-ABLABEL',
  'X-PHONETIC-',
  'X-MOZILLA-HTML',
  'X-EVOLUTION-FILE-AS',
  'X-WA-BIZ-',
  'X-MS-',
  'X-KADDRESSBOOK-',
  'X-GROUP-MEMBERSHIP',
];

function cloneContact(c: Contact): Contact {
  return {
    ...c,
    phones: c.phones.map((p) => ({ ...p })),
    emails: c.emails.map((e) => ({ ...e })),
    addresses: c.addresses.map((a) => ({ ...a })),
    groups: [...c.groups],
    members: c.members ? [...c.members] : undefined,
    extraProperties: c.extraProperties ? [...c.extraProperties] : undefined,
  };
}

export function buildFullName(c: Partial<Contact>): string {
  const parts = [c.namePrefix, c.firstName, c.middleName, c.lastName, c.nameSuffix]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  if (parts.length > 0) return parts.join(' ');
  return (c.fullName || c.organization || c.nickname || c.emails?.[0]?.value || '').trim();
}

export function escapeCsvFormula(value: string): string {
  const s = value ?? '';
  if (/^[=+\-@\t\r]/.test(s)) return `'${s}`;
  return s;
}

// ---------------------------------------------------------------------------
// 1. Phone Normalization (E.164)
// ---------------------------------------------------------------------------

export function isValidPhoneNumber(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  if (/[a-zA-Z]{2,}/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 5 || digits.length > 15) return false;
  return true;
}

export function normalizePhoneE164(raw: string, defaultCountryCode = '+49'): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (!isValidPhoneNumber(trimmed)) return trimmed;

  const cc = defaultCountryCode.startsWith('+') ? defaultCountryCode : `+${defaultCountryCode}`;
  const ccDigits = cc.replace(/\D/g, '');

  // Handle extension suffixes like "ext. 12" or "x12" safely by keeping only the main number
  const withoutSpacesAndPunct = trimmed.replace(/[\s\-()./\\]+/g, '');

  if (withoutSpacesAndPunct.startsWith('+')) {
    const digits = withoutSpacesAndPunct.slice(1).replace(/\D/g, '');
    if (digits.startsWith(`${ccDigits}0`) && digits.length >= ccDigits.length + 6) {
      return `+${ccDigits}${digits.slice(ccDigits.length + 1)}`;
    }
    return `+${digits}`;
  }

  if (withoutSpacesAndPunct.startsWith('00')) {
    const digits = withoutSpacesAndPunct.slice(2).replace(/\D/g, '');
    if (digits.startsWith(`${ccDigits}0`) && digits.length >= ccDigits.length + 6) {
      return `+${ccDigits}${digits.slice(ccDigits.length + 1)}`;
    }
    return `+${digits}`;
  }

  const digits = withoutSpacesAndPunct.replace(/\D/g, '');

  // Handle redundant "(0)" after country code e.g. +49 (0) 170 ...
  if (digits.startsWith(`${ccDigits}0`) && digits.length >= ccDigits.length + 6) {
    return `+${ccDigits}${digits.slice(ccDigits.length + 1)}`;
  }

  if (digits.startsWith('0')) {
    return `+${ccDigits}${digits.slice(1)}`;
  }

  // Already contains country code without plus (e.g. 491701234567)
  if (digits.startsWith(ccDigits) && digits.length >= ccDigits.length + 7) {
    return `+${digits}`;
  }

  return `+${ccDigits}${digits}`;
}

export function normalizePhoneForCompare(raw: string, defaultCountryCode = '+49'): string {
  const e164 = normalizePhoneE164(raw, defaultCountryCode);
  return e164.replace(/\D/g, '');
}

export interface PhoneScanResult {
  previews: ToolChangePreview[];
  invalidEntries: Array<{ uid: string; fullName: string; phone: string; reason: string }>;
}

export function buildPhoneNormalizationChanges(
  contacts: Contact[],
  defaultCountryCode = '+49'
): PhoneScanResult {
  const previews: ToolChangePreview[] = [];
  const invalidEntries: PhoneScanResult['invalidEntries'] = [];

  for (const c of contacts) {
    const diffs: ToolFieldDiff[] = [];
    let changed = false;
    const nextPhones: ContactPhone[] = c.phones.map((p, idx) => {
      if (!p.value.trim()) return p;
      if (!isValidPhoneNumber(p.value)) {
        invalidEntries.push({
          uid: c.uid,
          fullName: c.fullName || c.organization || 'Unbenannt',
          phone: p.value,
          reason: p.value.replace(/\D/g, '').length < 5 ? 'Zu wenige Ziffern' : 'Ungültiges Format',
        });
        return p;
      }
      let nextVal = normalizePhoneE164(p.value, defaultCountryCode);
      // Fix "+490..." redundant trunk zero if present
      const ccDigits = defaultCountryCode.replace(/\D/g, '');
      if (nextVal.startsWith(`+${ccDigits}0`) && nextVal.length > ccDigits.length + 6) {
        nextVal = `+${ccDigits}${nextVal.slice(ccDigits.length + 2)}`;
      }
      if (nextVal !== p.value.trim()) {
        changed = true;
        diffs.push({
          field: `Telefon ${idx + 1}`,
          before: p.value,
          after: nextVal,
        });
        return { ...p, value: nextVal };
      }
      return p;
    });

    if (changed) {
      const next = cloneContact(c);
      next.phones = nextPhones;
      next.updatedAt = new Date().toISOString();
      next.dirty = true;
      previews.push({
        uid: c.uid,
        fullName: c.fullName || c.organization || 'Unbenannt',
        action: 'update',
        fieldDiffs: diffs,
        nextContact: next,
        reason: 'E.164-Normalisierung',
      });
    }
  }

  return { previews, invalidEntries };
}

// ---------------------------------------------------------------------------
// 2. Smart Name Hygiene
// ---------------------------------------------------------------------------

function capitalizeWordToken(token: string, isFirst: boolean): string {
  if (!token) return token;
  const lower = token.toLowerCase();

  // Keep titles formatted properly
  if (NAME_TITLES.has(lower)) {
    if (lower === 'm.sc.') return 'M.Sc.';
    if (lower === 'b.sc.') return 'B.Sc.';
    if (lower === 'm.a.') return 'M.A.';
    if (lower === 'b.a.') return 'B.A.';
    if (lower === 'dipl.-ing.') return 'Dipl.-Ing.';
    if (lower === 'dipl.-kfm.') return 'Dipl.-Kfm.';
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }

  // Keep German/European nobiliary particles lowercase unless first word
  if (!isFirst && GERMAN_NAME_PARTICLES.has(lower)) {
    return lower;
  }

  // Handle hyphenated names like "hans-peter" -> "Hans-Peter"
  if (token.includes('-')) {
    return token
      .split('-')
      .map((part, i) => capitalizeWordToken(part, isFirst && i === 0))
      .join('-');
  }

  // Handle apostrophes like "o'connor" -> "O'Connor"
  if (token.includes("'")) {
    return token
      .split("'")
      .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : part))
      .join("'");
  }

  // Keep Roman numerals / short legal suffixes untouched if uppercase
  if (/^(II|III|IV|V|GmbH|UG|AG|KG|OHG|GbR|SE|e\.V\.|e\.K\.)$/i.test(token)) {
    if (lower === 'gmbh') return 'GmbH';
    if (lower === 'e.v.') return 'e.V.';
    if (lower === 'e.k.') return 'e.K.';
    if (lower === 'gbr') return 'GbR';
    return token.toUpperCase();
  }

  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function formatSmartName(raw: string): string {
  const cleaned = (raw || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';

  // Only reformat if string is ALL CAPS, all lowercase, or has obvious stray whitespace/mixed anomalies
  const hasLower = /[a-zäöüß]/.test(cleaned);
  const hasUpper = /[A-ZÄÖÜ]/.test(cleaned);
  const needsCasing = (!hasLower && hasUpper) || (hasLower && !hasUpper);

  if (!needsCasing && cleaned === (raw || '').trim()) {
    return cleaned;
  }

  const tokens = cleaned.split(' ');
  return tokens.map((tok, i) => capitalizeWordToken(tok, i === 0)).join(' ');
}

export function looksLikeOrganization(name: string): boolean {
  const trimmed = (name || '').trim();
  if (!trimmed) return false;
  return ORG_KEYWORDS_REGEX.test(trimmed);
}

export interface NameHygieneScanResult {
  previews: ToolChangePreview[];
  swappedCandidates: Array<{ uid: string; fullName: string; firstName: string; lastName: string; reason: string }>;
  orgInPersonCandidates: Array<{ uid: string; fullName: string; detectedName: string }>;
}

export function buildNameHygieneChanges(
  contacts: Contact[],
  options: { fixCasing?: boolean; fixOrgFields?: boolean; fixSwapped?: boolean } = {
    fixCasing: true,
    fixOrgFields: false,
    fixSwapped: false,
  }
): NameHygieneScanResult {
  const previews: ToolChangePreview[] = [];
  const swappedCandidates: NameHygieneScanResult['swappedCandidates'] = [];
  const orgInPersonCandidates: NameHygieneScanResult['orgInPersonCandidates'] = [];

  for (const c of contacts) {
    const diffs: ToolFieldDiff[] = [];
    const next = cloneContact(c);
    let changed = false;

    const fullOrPerson = [c.firstName, c.lastName].filter(Boolean).join(' ').trim() || c.fullName;

    // 1. Detect organization placed inside person fields
    const isOrgCandidate =
      !c.organization &&
      c.kind !== 'org' &&
      looksLikeOrganization(fullOrPerson);
    if (isOrgCandidate) {
      orgInPersonCandidates.push({
        uid: c.uid,
        fullName: c.fullName || fullOrPerson,
        detectedName: fullOrPerson,
      });
      if (options.fixOrgFields) {
        next.organization = fullOrPerson;
        next.firstName = '';
        next.lastName = '';
        next.fullName = fullOrPerson;
        next.kind = 'org';
        diffs.push({ field: 'Organisation', before: '(leer)', after: fullOrPerson });
        diffs.push({ field: 'Personenfeld', before: fullOrPerson, after: '(geleert)' });
        changed = true;
      }
    }

    // 2. Detect swapped first/last names (e.g. "Müller, Hans" inside firstName or comma-separated fullName)
    if (c.firstName.includes(',') || (c.lastName.includes(',') && !c.firstName)) {
      const source = c.firstName.includes(',') ? c.firstName : c.lastName;
      const parts = source.split(',').map((s) => s.trim()).filter(Boolean);
      if (parts.length === 2) {
        const [maybeLast, maybeFirst] = parts;
        swappedCandidates.push({
          uid: c.uid,
          fullName: c.fullName || source,
          firstName: maybeFirst,
          lastName: maybeLast,
          reason: 'Komma-Schreibweise „Nachname, Vorname“ erkannt',
        });
        if (options.fixSwapped && !isOrgCandidate) {
          diffs.push({ field: 'Vorname', before: c.firstName || '(leer)', after: maybeFirst });
          diffs.push({ field: 'Nachname', before: c.lastName || '(leer)', after: maybeLast });
          next.firstName = maybeFirst;
          next.lastName = maybeLast;
          next.fullName = buildFullName(next);
          changed = true;
        }
      }
    } else if (c.firstName && c.lastName) {
      // Heuristic: title placed inside lastName (e.g., "Dr.") or lowercase German particle at end of firstName
      if (/^(dr\.|prof\.)$/i.test(c.lastName.trim())) {
        swappedCandidates.push({
          uid: c.uid,
          fullName: c.fullName,
          firstName: c.firstName,
          lastName: c.lastName,
          reason: 'Titel steht im Nachnamenfeld',
        });
      }
    }

    // 3. Smart casing
    if (options.fixCasing && !(options.fixOrgFields && isOrgCandidate)) {
      const formattedFirst = formatSmartName(next.firstName);
      const formattedLast = formatSmartName(next.lastName);
      const formattedFull =
        next.firstName || next.lastName
          ? buildFullName({ ...next, firstName: formattedFirst, lastName: formattedLast })
          : formatSmartName(next.fullName);

      if (formattedFirst !== c.firstName && next.firstName === c.firstName) {
        diffs.push({ field: 'Vorname', before: c.firstName, after: formattedFirst });
        next.firstName = formattedFirst;
        changed = true;
      }
      if (formattedLast !== c.lastName && next.lastName === c.lastName) {
        diffs.push({ field: 'Nachname', before: c.lastName, after: formattedLast });
        next.lastName = formattedLast;
        changed = true;
      }
      if (formattedFull !== c.fullName && !isOrgCandidate) {
        diffs.push({ field: 'Anzeigename', before: c.fullName, after: formattedFull });
        next.fullName = formattedFull;
        changed = true;
      }
    }

    if (changed && diffs.length > 0) {
      next.updatedAt = new Date().toISOString();
      next.dirty = true;
      previews.push({
        uid: c.uid,
        fullName: next.fullName || c.fullName || 'Unbenannt',
        action: 'update',
        fieldDiffs: diffs,
        nextContact: next,
        reason: 'Namens-Hygiene',
      });
    }
  }

  return { previews, swappedCandidates, orgInPersonCandidates };
}

// ---------------------------------------------------------------------------
// 3. Address & Date Validation
// ---------------------------------------------------------------------------

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return isLeap ? 29 : 28;
  }
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

export function validateCalendarDate(raw?: string): { valid: boolean; normalized?: string; issue?: string } {
  const s = (raw || '').trim();
  if (!s) return { valid: true };

  const currentYear = new Date().getFullYear();

  // Yearless vCard 4.0 format: --MM-DD or --MMDD
  const yearless = s.match(/^--(\d{2})-?(\d{2})$/);
  if (yearless) {
    const m = Number(yearless[1]);
    const d = Number(yearless[2]);
    if (m < 1 || m > 12) return { valid: false, issue: `Ungültiger Monat (${yearless[1]})` };
    const maxD = daysInMonth(2024, m); // allow Feb 29 for yearless birthdays
    if (d < 1 || d > maxD) return { valid: false, issue: `Ungültiger Tag (${yearless[2]}.${yearless[1]}.)` };
    const normalized = `--${yearless[1]}-${yearless[2]}`;
    return normalized !== s ? { valid: true, normalized } : { valid: true };
  }

  // Full date YYYY-MM-DD or YYYYMMDD
  const full = s.match(/^(\d{4})-?(\d{2})-?(\d{2})(?:T.*)?$/);
  if (!full) {
    return { valid: false, issue: `Ungewöhnliches Datumsformat „${s}“` };
  }
  const y = Number(full[1]);
  const m = Number(full[2]);
  const d = Number(full[3]);
  if (m < 1 || m > 12) return { valid: false, issue: `Ungültiger Monat (${full[2]})` };
  if (d < 1 || d > daysInMonth(y, m)) {
    return { valid: false, issue: `Kalenderdatum existiert nicht (${full[3]}.${full[2]}.${y})` };
  }
  if (y === 1900 || y === 1970 || y === 1800) {
    return { valid: false, normalized: `--${full[2]}-${full[3]}`, issue: `Platzhalter-Jahr ${y} erkannt` };
  }
  if (y > currentYear) {
    return { valid: false, issue: `Datum liegt in der Zukunft (${y})` };
  }
  if (y < 1905) {
    return { valid: false, issue: `Sehr altes Geburtsjahr (${y})` };
  }
  const normalized = `${full[1]}-${full[2]}-${full[3]}`;
  return normalized !== s ? { valid: true, normalized } : { valid: true };
}

export interface AddressDateScanResult {
  previews: ToolChangePreview[];
  warnings: Array<{ uid: string; fullName: string; field: string; message: string; autoFixable: boolean }>;
}

export function buildAddressDateChanges(contacts: Contact[]): AddressDateScanResult {
  const previews: ToolChangePreview[] = [];
  const warnings: AddressDateScanResult['warnings'] = [];

  for (const c of contacts) {
    const diffs: ToolFieldDiff[] = [];
    const next = cloneContact(c);
    let changed = false;

    // Validate birthday
    if (c.birthday) {
      const check = validateCalendarDate(c.birthday);
      if (!check.valid) {
        warnings.push({
          uid: c.uid,
          fullName: c.fullName || 'Unbenannt',
          field: 'Geburtstag',
          message: check.issue || 'Ungültiges Datum',
          autoFixable: Boolean(check.normalized),
        });
        if (check.normalized && check.normalized !== c.birthday) {
          diffs.push({ field: 'Geburtstag', before: c.birthday, after: check.normalized });
          next.birthday = check.normalized;
          changed = true;
        }
      } else if (check.normalized && check.normalized !== c.birthday) {
        diffs.push({ field: 'Geburtstag', before: c.birthday, after: check.normalized });
        next.birthday = check.normalized;
        changed = true;
      }
    }

    // Validate anniversary
    if (c.anniversary) {
      const check = validateCalendarDate(c.anniversary);
      if (!check.valid) {
        warnings.push({
          uid: c.uid,
          fullName: c.fullName || 'Unbenannt',
          field: 'Jahrestag',
          message: check.issue || 'Ungültiges Datum',
          autoFixable: Boolean(check.normalized),
        });
        if (check.normalized && check.normalized !== c.anniversary) {
          diffs.push({ field: 'Jahrestag', before: c.anniversary, after: check.normalized });
          next.anniversary = check.normalized;
          changed = true;
        }
      } else if (check.normalized && check.normalized !== c.anniversary) {
        diffs.push({ field: 'Jahrestag', before: c.anniversary, after: check.normalized });
        next.anniversary = check.normalized;
        changed = true;
      }
    }

    // Validate postal codes & country normalization for DACH
    next.addresses = c.addresses.map((addr: ContactAddress, idx: number) => {
      const updated = { ...addr };
      const plz = (addr.postalCode || '').trim();
      const countryLower = (addr.country || '').trim().toLowerCase();

      if (plz) {
        const isDE = !countryLower || ['deutschland', 'germany', 'de', 'd'].includes(countryLower);
        const isAT = ['österreich', 'oesterreich', 'austria', 'at', 'a'].includes(countryLower);
        const isCH = ['schweiz', 'switzerland', 'suisse', 'ch'].includes(countryLower);

        if (isDE && !/^\d{5}$/.test(plz)) {
          warnings.push({
            uid: c.uid,
            fullName: c.fullName || 'Unbenannt',
            field: `Adresse ${idx + 1} PLZ`,
            message: `Ungewöhnliche deutsche PLZ „${plz}“ (erwartet 5 Ziffern)`,
            autoFixable: false,
          });
        } else if ((isAT || isCH) && !/^\d{4}$/.test(plz)) {
          warnings.push({
            uid: c.uid,
            fullName: c.fullName || 'Unbenannt',
            field: `Adresse ${idx + 1} PLZ`,
            message: `Ungewöhnliche PLZ „${plz}“ für ${addr.country} (erwartet 4 Ziffern)`,
            autoFixable: false,
          });
        }
      }

      if (countryLower === 'de' || countryLower === 'germany' || countryLower === 'd') {
        updated.country = 'Deutschland';
        diffs.push({ field: `Adresse ${idx + 1} Land`, before: addr.country, after: 'Deutschland' });
        changed = true;
      } else if (countryLower === 'at' || countryLower === 'austria' || countryLower === 'oesterreich') {
        updated.country = 'Österreich';
        diffs.push({ field: `Adresse ${idx + 1} Land`, before: addr.country, after: 'Österreich' });
        changed = true;
      } else if (countryLower === 'ch' || countryLower === 'switzerland') {
        updated.country = 'Schweiz';
        diffs.push({ field: `Adresse ${idx + 1} Land`, before: addr.country, after: 'Schweiz' });
        changed = true;
      }

      return updated;
    });

    if (changed && diffs.length > 0) {
      next.updatedAt = new Date().toISOString();
      next.dirty = true;
      previews.push({
        uid: c.uid,
        fullName: c.fullName || 'Unbenannt',
        action: 'update',
        fieldDiffs: diffs,
        nextContact: next,
        reason: 'Adress- & Datums-Vereinheitlichung',
      });
    }
  }

  return { previews, warnings };
}

// ---------------------------------------------------------------------------
// 4. vCard Version & Field Cleanup
// ---------------------------------------------------------------------------

export interface VCardCleanupOptions {
  targetVersion: 'keep' | '3.0' | '4.0';
  removeJunkXProps: boolean;
  removeEmptyFields: boolean;
}

export function buildVCardCleanupChanges(
  contacts: Contact[],
  options: VCardCleanupOptions
): ToolChangePreview[] {
  const previews: ToolChangePreview[] = [];

  for (const c of contacts) {
    const diffs: ToolFieldDiff[] = [];
    const next = cloneContact(c);
    let changed = false;

    if (options.targetVersion !== 'keep') {
      const currentVer = c.vcardVersion || '4.0';
      if (currentVer !== options.targetVersion) {
        next.vcardVersion = options.targetVersion;
        diffs.push({ field: 'vCard-Version', before: currentVer, after: options.targetVersion });
        changed = true;
      }
    }

    if (options.removeJunkXProps && c.extraProperties && c.extraProperties.length > 0) {
      const removed: string[] = [];
      const kept = c.extraProperties.filter((line) => {
        const upper = line.toUpperCase();
        const isJunk = JUNK_X_PROP_PREFIXES.some((prefix) => upper.startsWith(prefix));
        if (isJunk) {
          removed.push(line.split(':')[0] || line);
          return false;
        }
        return true;
      });
      if (removed.length > 0) {
        next.extraProperties = kept;
        diffs.push({
          field: 'X-Müllfelder',
          before: `${removed.length} entfernt (${removed.slice(0, 3).join(', ')})`,
          after: `${kept.length} behalten`,
        });
        changed = true;
      }
    }

    if (options.removeEmptyFields) {
      const phones = next.phones.filter((p) => p.value.trim().length > 0);
      if (phones.length !== next.phones.length) {
        diffs.push({
          field: 'Leere Telefonfelder',
          before: `${next.phones.length} Einträge`,
          after: `${phones.length} Einträge`,
        });
        next.phones = phones;
        changed = true;
      }
      const emails = next.emails.filter((e) => e.value.trim().length > 0);
      if (emails.length !== next.emails.length) {
        diffs.push({
          field: 'Leere E-Mail-Felder',
          before: `${next.emails.length} Einträge`,
          after: `${emails.length} Einträge`,
        });
        next.emails = emails;
        changed = true;
      }
      const addresses = next.addresses.filter(
        (a) => a.street.trim() || a.city.trim() || a.postalCode.trim() || a.country.trim()
      );
      if (addresses.length !== next.addresses.length) {
        diffs.push({
          field: 'Leere Adressen',
          before: `${next.addresses.length} Einträge`,
          after: `${addresses.length} Einträge`,
        });
        next.addresses = addresses;
        changed = true;
      }
      const groups = next.groups.map((g) => g.trim()).filter(Boolean);
      const uniqueGroups = Array.from(new Set(groups));
      if (uniqueGroups.length !== next.groups.length) {
        diffs.push({
          field: 'Doppelte/leere Kategorien',
          before: `${next.groups.length}`,
          after: `${uniqueGroups.length}`,
        });
        next.groups = uniqueGroups;
        changed = true;
      }
    }

    if (changed) {
      next.updatedAt = new Date().toISOString();
      next.dirty = true;
      previews.push({
        uid: c.uid,
        fullName: c.fullName || 'Unbenannt',
        action: 'update',
        fieldDiffs: diffs,
        nextContact: next,
        reason: 'vCard-Bereinigung',
      });
    }
  }

  return previews;
}

// ---------------------------------------------------------------------------
// 5. Safe Regex & Bulk Edit
// ---------------------------------------------------------------------------

export function validateSafeRegex(pattern: string): { valid: boolean; regex?: RegExp; error?: string } {
  if (!pattern) return { valid: false, error: 'Suchmuster ist leer.' };
  if (pattern.length > 120) return { valid: false, error: 'Regex darf maximal 120 Zeichen lang sein.' };
  // Guard against catastrophic backtracking / ReDoS nested quantifiers
  if (/\([^)]*[+*][^)]*\)[+*?]|\([^)]*\|[^)]*\)[+*]{1,}/.test(pattern)) {
    return { valid: false, error: 'Muster aus Sicherheitsgründen blockiert (verschachtelte Quantoren).' };
  }
  if (/([+*?])\1+/.test(pattern)) {
    return { valid: false, error: 'Ungültige oder unsichere Quantor-Kombination.' };
  }
  try {
    return { valid: true, regex: new RegExp(pattern, 'gi') };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Ungültige Regex-Syntax.' };
  }
}

export type BulkEditField =
  | 'email'
  | 'domain'
  | 'organization'
  | 'jobTitle'
  | 'notes'
  | 'phone'
  | 'website'
  | 'nickname'
  | 'fullName';

export type BulkEditMode = 'replace' | 'prefix' | 'suffix' | 'set' | 'clear';

export interface BulkEditRule {
  field: BulkEditField;
  mode: BulkEditMode;
  search: string;
  replacement: string;
  useRegex?: boolean;
  groupFilter?: string;
}

export function buildBulkEditChanges(
  contacts: Contact[],
  rule: BulkEditRule
): { previews: ToolChangePreview[]; error?: string } {
  let compiled: RegExp | null = null;
  if (rule.mode === 'replace') {
    if (!rule.search) return { previews: [], error: 'Bitte einen Suchbegriff angeben.' };
    if (rule.useRegex) {
      const check = validateSafeRegex(rule.search);
      if (!check.valid || !check.regex) return { previews: [], error: check.error };
      compiled = check.regex;
    }
  }

  const applyTransform = (input: string): string => {
    const val = input || '';
    switch (rule.mode) {
      case 'replace':
        if (compiled) {
          compiled.lastIndex = 0;
          return val.replace(compiled, rule.replacement);
        }
        return val.split(rule.search).join(rule.replacement);
      case 'prefix':
        return val && !val.startsWith(rule.replacement) ? `${rule.replacement}${val}` : val;
      case 'suffix':
        return val && !val.endsWith(rule.replacement) ? `${val}${rule.replacement}` : val;
      case 'set':
        return rule.replacement;
      case 'clear':
        return '';
    }
  };

  const previews: ToolChangePreview[] = [];

  for (const c of contacts) {
    if (rule.groupFilter && rule.groupFilter !== '__all__' && !c.groups.includes(rule.groupFilter)) {
      continue;
    }

    const next = cloneContact(c);
    const diffs: ToolFieldDiff[] = [];

    if (rule.field === 'email' || rule.field === 'domain') {
      next.emails = c.emails.map((em: ContactEmail, idx: number) => {
        if (rule.field === 'domain') {
          const atIdx = em.value.indexOf('@');
          if (atIdx === -1) return em;
          const local = em.value.slice(0, atIdx);
          const domainPart = em.value.slice(atIdx); // includes '@'
          const updatedDomain =
            rule.mode === 'replace'
              ? (() => {
                  const s = rule.search.startsWith('@') ? rule.search : `@${rule.search}`;
                  const r = rule.replacement.startsWith('@') ? rule.replacement : `@${rule.replacement}`;
                  return domainPart.toLowerCase() === s.toLowerCase() || compiled
                    ? compiled
                      ? domainPart.replace(compiled, rule.replacement)
                      : r
                    : domainPart;
                })()
              : applyTransform(domainPart);
          const nextVal = rule.mode === 'clear' ? '' : `${local}${updatedDomain}`;
          if (nextVal !== em.value) {
            diffs.push({ field: `E-Mail ${idx + 1}`, before: em.value, after: nextVal || '(gelöscht)' });
            return { ...em, value: nextVal };
          }
          return em;
        }
        const nextVal = applyTransform(em.value);
        if (nextVal !== em.value) {
          diffs.push({ field: `E-Mail ${idx + 1}`, before: em.value, after: nextVal || '(gelöscht)' });
          return { ...em, value: nextVal };
        }
        return em;
      });
      if (rule.mode === 'clear') {
        next.emails = next.emails.filter((e) => e.value);
      }
    } else if (rule.field === 'phone') {
      next.phones = c.phones.map((p: ContactPhone, idx: number) => {
        const nextVal = applyTransform(p.value);
        if (nextVal !== p.value) {
          diffs.push({ field: `Telefon ${idx + 1}`, before: p.value, after: nextVal || '(gelöscht)' });
          return { ...p, value: nextVal };
        }
        return p;
      });
      if (rule.mode === 'clear') {
        next.phones = next.phones.filter((p) => p.value);
      }
    } else {
      const before = (c[rule.field] || '') as string;
      const after = applyTransform(before);
      if (after !== before) {
        const labels: Record<string, string> = {
          organization: 'Organisation',
          jobTitle: 'Position',
          notes: 'Notizen',
          website: 'Website',
          nickname: 'Spitzname',
          fullName: 'Anzeigename',
        };
        diffs.push({ field: labels[rule.field] || rule.field, before: before || '(leer)', after: after || '(leer)' });
        switch (rule.field) {
          case 'organization':
            next.organization = after;
            break;
          case 'jobTitle':
            next.jobTitle = after;
            break;
          case 'notes':
            next.notes = after;
            break;
          case 'website':
            next.website = after;
            break;
          case 'nickname':
            next.nickname = after;
            break;
          case 'fullName':
            next.fullName = after;
            break;
        }
      }
    }

    if (diffs.length > 0) {
      next.updatedAt = new Date().toISOString();
      next.dirty = true;
      previews.push({
        uid: c.uid,
        fullName: next.fullName || c.fullName || 'Unbenannt',
        action: 'update',
        fieldDiffs: diffs,
        nextContact: next,
        reason: 'Massenbearbeitung',
      });
    }
  }

  return { previews };
}

// ---------------------------------------------------------------------------
// 6. Addressbook Splitter / Merger
// ---------------------------------------------------------------------------

export interface SplitRule {
  matchBy: 'category' | 'organization' | 'domain';
  query: string;
}

export function buildSplitMoveChanges(
  contacts: Contact[],
  rule: SplitRule,
  targetBookUrl: string,
  targetBookName: string
): ToolChangePreview[] {
  const q = rule.query.trim().toLowerCase();
  if (!q || !targetBookUrl) return [];

  const previews: ToolChangePreview[] = [];
  for (const c of contacts) {
    if (c.addressbookUrl === targetBookUrl) continue;
    let matched = false;
    if (rule.matchBy === 'category') {
      matched = c.groups.some((g) => g.toLowerCase() === q || g.toLowerCase().includes(q));
    } else if (rule.matchBy === 'organization') {
      matched = (c.organization || '').toLowerCase().includes(q);
    } else if (rule.matchBy === 'domain') {
      const domainQ = q.replace(/^@/, '');
      matched = c.emails.some((e) => e.value.toLowerCase().endsWith(`@${domainQ}`) || e.value.toLowerCase().includes(`@${domainQ}`));
    }

    if (matched) {
      previews.push({
        uid: c.uid,
        fullName: c.fullName || c.organization || 'Unbenannt',
        action: 'move',
        targetAddressbookUrl: targetBookUrl,
        targetAddressbookName: targetBookName,
        fieldDiffs: [
          {
            field: 'Adressbuch',
            before: c.addressbookUrl ? 'Aktuelles Buch' : 'Lokal',
            after: targetBookName,
          },
        ],
        reason: `${rule.matchBy === 'category' ? 'Kategorie' : rule.matchBy === 'organization' ? 'Organisation' : 'Domain'} „${rule.query}“`,
      });
    }
  }
  return previews;
}

// ---------------------------------------------------------------------------
// 7. Group / Category Hygiene
// ---------------------------------------------------------------------------

export function levenshteinDistance(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;

  const prev = new Array<number>(t.length + 1);
  const curr = new Array<number>(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;

  for (let i = 1; i <= s.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= t.length; j++) prev[j] = curr[j];
  }
  return prev[t.length];
}

export interface GroupHygieneResult {
  counts: Array<{ name: string; count: number; defined: boolean }>;
  unusedGroups: string[];
  typoPairs: Array<{ a: string; b: string; countA: number; countB: number; distance: number }>;
  unassignedContactsCount: number;
}

export function analyzeGroups(contacts: Contact[], groups: ContactGroup[]): GroupHygieneResult {
  const countMap = new Map<string, number>();
  const definedSet = new Set(groups.map((g) => g.name));
  for (const g of groups) countMap.set(g.name, 0);

  let unassigned = 0;
  for (const c of contacts) {
    if (c.groups.length === 0) unassigned++;
    for (const name of c.groups) {
      countMap.set(name, (countMap.get(name) || 0) + 1);
    }
  }

  const allNames = Array.from(countMap.keys());
  const counts = allNames
    .map((name) => ({ name, count: countMap.get(name) || 0, defined: definedSet.has(name) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de'));

  const unusedGroups = counts.filter((g) => g.count === 0).map((g) => g.name);

  const typoPairs: GroupHygieneResult['typoPairs'] = [];
  for (let i = 0; i < allNames.length; i++) {
    for (let j = i + 1; j < allNames.length; j++) {
      const a = allNames[i];
      const b = allNames[j];
      const maxLen = Math.max(a.length, b.length);
      if (maxLen < 4) continue;
      const d = levenshteinDistance(a, b);
      if (d > 0 && d <= 2 && d / maxLen <= 0.4) {
        typoPairs.push({
          a,
          b,
          countA: countMap.get(a) || 0,
          countB: countMap.get(b) || 0,
          distance: d,
        });
      }
    }
  }

  return { counts, unusedGroups, typoPairs, unassignedContactsCount: unassigned };
}

export function buildGroupMergeChanges(
  contacts: Contact[],
  fromGroup: string,
  toGroup: string
): ToolChangePreview[] {
  const previews: ToolChangePreview[] = [];
  for (const c of contacts) {
    if (!c.groups.includes(fromGroup)) continue;
    const next = cloneContact(c);
    const updatedGroups = Array.from(new Set(c.groups.map((g) => (g === fromGroup ? toGroup : g))));
    next.groups = updatedGroups;
    next.updatedAt = new Date().toISOString();
    next.dirty = true;
    previews.push({
      uid: c.uid,
      fullName: c.fullName || 'Unbenannt',
      action: 'update',
      fieldDiffs: [
        { field: 'Gruppen', before: c.groups.join(', '), after: updatedGroups.join(', ') },
      ],
      nextContact: next,
      reason: `Gruppe „${fromGroup}“ → „${toGroup}“`,
    });
  }
  return previews;
}

export function buildGroupAutoAssignChanges(
  contacts: Contact[],
  matchBy: 'domain' | 'organization',
  query: string,
  targetGroup: string
): ToolChangePreview[] {
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const group = targetGroup.trim();
  if (!q || !group) return [];

  const previews: ToolChangePreview[] = [];
  for (const c of contacts) {
    if (c.groups.includes(group)) continue;
    const matched =
      matchBy === 'domain'
        ? c.emails.some((e) => e.value.toLowerCase().includes(`@${q}`))
        : (c.organization || '').toLowerCase().includes(q);
    if (!matched) continue;

    const next = cloneContact(c);
    next.groups = [...c.groups, group];
    next.updatedAt = new Date().toISOString();
    next.dirty = true;
    previews.push({
      uid: c.uid,
      fullName: c.fullName || 'Unbenannt',
      action: 'update',
      fieldDiffs: [
        { field: 'Gruppen', before: c.groups.join(', ') || '(keine)', after: next.groups.join(', ') },
      ],
      nextContact: next,
      reason: `Auto-Zuweisung „${group}“`,
    });
  }
  return previews;
}

// ---------------------------------------------------------------------------
// 8. Snapshot Diff
// ---------------------------------------------------------------------------

function diffTwoContacts(before: Contact, after: Contact): ToolFieldDiff[] {
  const diffs: ToolFieldDiff[] = [];
  const pairs: Array<[string, string, string]> = [
    ['Anzeigename', before.fullName, after.fullName],
    ['Vorname', before.firstName, after.firstName],
    ['Nachname', before.lastName, after.lastName],
    ['Organisation', before.organization || '', after.organization || ''],
    ['Position', before.jobTitle || '', after.jobTitle || ''],
    ['Geburtstag', before.birthday || '', after.birthday || ''],
    ['Website', before.website || '', after.website || ''],
    ['Notizen', before.notes || '', after.notes || ''],
    ['Telefon', before.phones.map((p) => p.value).join(', '), after.phones.map((p) => p.value).join(', ')],
    ['E-Mail', before.emails.map((e) => e.value).join(', '), after.emails.map((e) => e.value).join(', ')],
    ['Gruppen', before.groups.join(', '), after.groups.join(', ')],
    ['vCard-Version', before.vcardVersion || '4.0', after.vcardVersion || '4.0'],
  ];

  const addrBefore = before.addresses.map((a) => `${a.street}, ${a.postalCode} ${a.city}`).join(' | ');
  const addrAfter = after.addresses.map((a) => `${a.street}, ${a.postalCode} ${a.city}`).join(' | ');
  pairs.push(['Adressen', addrBefore, addrAfter]);

  for (const [label, b, a] of pairs) {
    if ((b || '') !== (a || '')) {
      diffs.push({ field: label, before: b || '(leer)', after: a || '(leer)' });
    }
  }
  return diffs;
}

export function diffSnapshots(currentContacts: Contact[], snapshot: BackupSnapshot): SnapshotDiffSummary {
  const beforeMap = new Map(snapshot.contacts.map((c) => [c.uid, c]));
  const currentMap = new Map(currentContacts.map((c) => [c.uid, c]));

  const added: SnapshotDiffEntry[] = [];
  const modified: SnapshotDiffEntry[] = [];
  const removed: SnapshotDiffEntry[] = [];

  for (const curr of currentContacts) {
    const prev = beforeMap.get(curr.uid);
    if (!prev) {
      added.push({
        uid: curr.uid,
        fullName: curr.fullName || 'Unbenannt',
        status: 'added',
        diffs: [
          {
            field: 'Neu hinzugefügt',
            before: '(nicht vorhanden)',
            after: curr.emails[0]?.value || curr.phones[0]?.value || 'Kontakt',
          },
        ],
      });
    } else {
      const diffs = diffTwoContacts(prev, curr);
      if (diffs.length > 0) {
        modified.push({
          uid: curr.uid,
          fullName: curr.fullName || prev.fullName || 'Unbenannt',
          status: 'modified',
          diffs,
        });
      }
    }
  }

  for (const prev of snapshot.contacts) {
    if (!currentMap.has(prev.uid)) {
      removed.push({
        uid: prev.uid,
        fullName: prev.fullName || 'Unbenannt',
        status: 'removed',
        diffs: [
          {
            field: 'Gelöscht',
            before: prev.emails[0]?.value || prev.phones[0]?.value || 'Kontakt',
            after: '(entfernt)',
          },
        ],
      });
    }
  }

  return {
    snapshotId: snapshot.id,
    snapshotLabel: snapshot.label,
    added,
    modified,
    removed,
  };
}

// ---------------------------------------------------------------------------
// 9. Completeness Check (Field-Gap Scanner)
// ---------------------------------------------------------------------------

export interface CompletenessEntry {
  uid: string;
  fullName: string;
  missingFields: string[];
  score: number; // 0..100
}

export function scanCompleteness(contacts: Contact[]): CompletenessEntry[] {
  const results: CompletenessEntry[] = [];
  for (const c of contacts) {
    const missing: string[] = [];
    const hasName = Boolean((c.firstName || '').trim() || (c.lastName || '').trim() || (c.fullName || '').trim());
    const hasPhone = c.phones.some((p) => p.value.trim().length > 0);
    const hasEmail = c.emails.some((e) => e.value.trim().length > 0);
    const hasAddress = c.addresses.some((a) => a.street.trim() || a.city.trim());
    const hasOrg = Boolean((c.organization || '').trim());
    const hasBday = Boolean((c.birthday || '').trim());

    if (!hasName) missing.push('Name');
    if (!hasPhone) missing.push('Telefon');
    if (!hasEmail) missing.push('E-Mail');
    if (!hasAddress) missing.push('Adresse');
    if (!hasOrg) missing.push('Organisation');
    if (!hasBday) missing.push('Geburtstag');

    // Prioritize entries missing critical fields (Name/Phone/Email)
    const weight = (hasName ? 25 : 0) + (hasPhone ? 25 : 0) + (hasEmail ? 20 : 0) + (hasAddress ? 10 : 0) + (hasOrg ? 10 : 0) + (hasBday ? 10 : 0);
    if (missing.length > 0) {
      results.push({
        uid: c.uid,
        fullName: c.fullName || c.organization || c.emails[0]?.value || 'Unbenannt',
        missingFields: missing,
        score: weight,
      });
    }
  }
  return results.sort((a, b) => a.score - b.score || b.missingFields.length - a.missingFields.length);
}

// ---------------------------------------------------------------------------
// 10. Photo Manager
// ---------------------------------------------------------------------------

export interface PhotoAnalysisResult {
  oversized: Array<{ uid: string; fullName: string; sizeKb: number; photoUrl: string }>;
  broken: Array<{ uid: string; fullName: string; reason: string }>;
  missing: Array<{ uid: string; fullName: string }>;
  healthyCount: number;
}

export function analyzePhotos(contacts: Contact[], maxBytes = 150 * 1024): PhotoAnalysisResult {
  const oversized: PhotoAnalysisResult['oversized'] = [];
  const broken: PhotoAnalysisResult['broken'] = [];
  const missing: PhotoAnalysisResult['missing'] = [];
  let healthyCount = 0;

  for (const c of contacts) {
    const name = c.fullName || c.organization || 'Unbenannt';
    if (!c.photoUrl) {
      missing.push({ uid: c.uid, fullName: name });
      continue;
    }
    if (c.photoUrl.startsWith('data:')) {
      const comma = c.photoUrl.indexOf(',');
      if (comma === -1 || !c.photoUrl.slice(0, comma).startsWith('data:image/')) {
        broken.push({ uid: c.uid, fullName: name, reason: 'Ungültiger Data-URI-Header' });
        continue;
      }
      const body = c.photoUrl.slice(comma + 1).replace(/\s+/g, '');
      if (body.length < 32 || !/^[A-Za-z0-9+/=]+$/.test(body)) {
        broken.push({ uid: c.uid, fullName: name, reason: 'Beschädigte Base64-Kodierung' });
        continue;
      }
      const bytes = Math.floor((body.length * 3) / 4);
      if (bytes > maxBytes) {
        oversized.push({
          uid: c.uid,
          fullName: name,
          sizeKb: Math.round(bytes / 1024),
          photoUrl: c.photoUrl,
        });
      } else {
        healthyCount++;
      }
    } else if (/^https?:\/\//i.test(c.photoUrl)) {
      healthyCount++;
    } else {
      broken.push({ uid: c.uid, fullName: name, reason: 'Nicht unterstütztes Bild-Schema' });
    }
  }

  return { oversized, broken, missing, healthyCount };
}

// ---------------------------------------------------------------------------
// 11. Client Compatibility Diagnostics
// ---------------------------------------------------------------------------

export interface CompatFinding {
  uid: string;
  fullName: string;
  client: 'Thunderbird' | 'Android / DAVx⁵' | 'Apple iOS';
  severity: HygieneSeverity;
  message: string;
}

export function analyzeClientCompatibility(contacts: Contact[]): CompatFinding[] {
  const findings: CompatFinding[] = [];
  for (const c of contacts) {
    const name = c.fullName || c.organization || 'Unbenannt';
    if (c.vcardVersion === '4.0' && c.extraProperties?.some((l) => /^X-AB|^X-SOCIALPROFILE/i.test(l))) {
      findings.push({
        uid: c.uid,
        fullName: name,
        client: 'Thunderbird',
        severity: 'info',
        message: 'Enthält Apple-/Social-X-Properties in vCard 4.0, die Thunderbird ggf. nicht anzeigt.',
      });
    }
    const prefPhones = c.phones.filter((p) => p.preferred).length;
    if (prefPhones > 1) {
      findings.push({
        uid: c.uid,
        fullName: name,
        client: 'Apple iOS',
        severity: 'warn',
        message: `${prefPhones} Telefonnummern sind als bevorzugt markiert – iOS nutzt meist nur die erste.`,
      });
    }
    if (c.extraProperties?.some((l) => /^IMPP/i.test(l))) {
      findings.push({
        uid: c.uid,
        fullName: name,
        client: 'Android / DAVx⁵',
        severity: 'info',
        message: 'IMPP-Messenger-Einträge können je nach Android-Kontakte-App ausgeblendet werden.',
      });
    }
    if (c.notes && c.notes.length > 2000) {
      findings.push({
        uid: c.uid,
        fullName: name,
        client: 'Android / DAVx⁵',
        severity: 'warn',
        message: `Sehr lange Notiz (${c.notes.length} Zeichen) – kann Synchronisation verlangsamen.`,
      });
    }
    if (c.birthday && c.birthday.startsWith('--') && c.vcardVersion === '3.0') {
      findings.push({
        uid: c.uid,
        fullName: name,
        client: 'Thunderbird',
        severity: 'warn',
        message: 'Geburtstag ohne Jahr (--MM-DD) ist erst ab vCard 4.0 standardisiert.',
      });
    }
    if (c.phones.length > 5) {
      findings.push({
        uid: c.uid,
        fullName: name,
        client: 'Thunderbird',
        severity: 'info',
        message: `${c.phones.length} Rufnummern – ältere Desktop-Clients kürzen auf die ersten 4–5.`,
      });
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// 12. Zombie Contacts Detector
// ---------------------------------------------------------------------------

export function findZombieContacts(contacts: Contact[]): Contact[] {
  return contacts.filter((c) => {
    const hasEmail = c.emails.some((e) => e.value.trim().length > 0);
    const hasPhone = c.phones.some((p) => p.value.trim().length > 0);
    const hasRealName = Boolean(
      (c.firstName || '').trim() ||
        (c.lastName || '').trim() ||
        ((c.fullName || '').trim() && !/^(unbenannt|ohne namen|unknown|new contact)$/i.test(c.fullName.trim()))
    );
    return !hasEmail && !hasPhone && (!hasRealName || !c.organization);
  });
}

// ---------------------------------------------------------------------------
// 13. CSV Mapper
// ---------------------------------------------------------------------------

export type CsvTargetField =
  | 'ignore'
  | 'firstName'
  | 'lastName'
  | 'fullName'
  | 'organization'
  | 'jobTitle'
  | 'phoneCell'
  | 'phoneWork'
  | 'email'
  | 'street'
  | 'postalCode'
  | 'city'
  | 'country'
  | 'birthday'
  | 'website'
  | 'notes'
  | 'groups';

export interface ParsedCsvTable {
  delimiter: ',' | ';' | '\t';
  headers: string[];
  rows: string[][];
}

export function parseCsvTable(text: string): ParsedCsvTable {
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) return { delimiter: ',', headers: [], rows: [] };

  const firstLine = clean.split(/\r?\n/)[0] || '';
  const countChar = (ch: string) => firstLine.split(ch).length - 1;
  const delimiter: ',' | ';' | '\t' =
    countChar(';') > countChar(',') && countChar(';') >= countChar('\t')
      ? ';'
      : countChar('\t') > countChar(',')
        ? '\t'
        : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);

  if (rows.length === 0) return { delimiter, headers: [], rows: [] };
  const [headers, ...dataRows] = rows;
  return { delimiter, headers, rows: dataRows };
}

export function guessColumnMapping(headers: string[]): CsvTargetField[] {
  return headers.map((h) => {
    const key = h.toLowerCase().trim();
    if (/^(vorname|first\s*name|given)/.test(key)) return 'firstName';
    if (/^(nachname|familienname|last\s*name|surname|family)/.test(key)) return 'lastName';
    if (/^(name|vollständiger\s*name|anzeigename|full\s*name|display)/.test(key)) return 'fullName';
    if (/(firma|organisation|company|org)/.test(key)) return 'organization';
    if (/(position|beruf|titel|job|role)/.test(key)) return 'jobTitle';
    if (/(mobil|handy|cell|mobile)/.test(key)) return 'phoneCell';
    if (/(telefon|tel|phone|geschäftlich|work)/.test(key)) return 'phoneWork';
    if (/(e-?mail|mail)/.test(key)) return 'email';
    if (/(straße|strasse|street|adresse)/.test(key)) return 'street';
    if (/(plz|postleitzahl|zip|postal)/.test(key)) return 'postalCode';
    if (/(stadt|ort|city)/.test(key)) return 'city';
    if (/(land|country)/.test(key)) return 'country';
    if (/(geburtstag|bday|birthday)/.test(key)) return 'birthday';
    if (/(website|webseite|url|homepage)/.test(key)) return 'website';
    if (/(notiz|note|kommentar|bemerkung)/.test(key)) return 'notes';
    if (/(gruppe|kategorie|category|tag|group)/.test(key)) return 'groups';
    return 'ignore';
  });
}

export function mapCsvRowsToContacts(
  rows: string[][],
  mapping: CsvTargetField[]
): Contact[] {
  const now = new Date().toISOString();
  const created: Contact[] = [];

  rows.forEach((row, rowIdx) => {
    const c: Contact = {
      uid: `csv-${Date.now()}-${rowIdx}-${Math.random().toString(36).slice(2, 7)}`,
      vcardVersion: '4.0',
      firstName: '',
      lastName: '',
      fullName: '',
      phones: [],
      emails: [],
      addresses: [],
      groups: [],
      updatedAt: now,
      dirty: true,
    };

    const addrDraft: ContactAddress = {
      id: `addr-${rowIdx}-0`,
      street: '',
      postalCode: '',
      city: '',
      region: '',
      country: '',
      type: 'home',
    };

    mapping.forEach((target, colIdx) => {
      const rawVal = (row[colIdx] || '').trim();
      if (!rawVal || target === 'ignore') return;
      switch (target) {
        case 'firstName':
          c.firstName = rawVal;
          break;
        case 'lastName':
          c.lastName = rawVal;
          break;
        case 'fullName':
          c.fullName = rawVal;
          break;
        case 'organization':
          c.organization = rawVal;
          break;
        case 'jobTitle':
          c.jobTitle = rawVal;
          break;
        case 'phoneCell':
          c.phones.push({ id: `tel-${rowIdx}-c-${colIdx}`, value: rawVal, type: 'cell' });
          break;
        case 'phoneWork':
          c.phones.push({ id: `tel-${rowIdx}-w-${colIdx}`, value: rawVal, type: 'work' });
          break;
        case 'email':
          c.emails.push({ id: `em-${rowIdx}-${colIdx}`, value: rawVal, type: 'home' });
          break;
        case 'street':
          addrDraft.street = rawVal;
          break;
        case 'postalCode':
          addrDraft.postalCode = rawVal;
          break;
        case 'city':
          addrDraft.city = rawVal;
          break;
        case 'country':
          addrDraft.country = rawVal;
          break;
        case 'birthday':
          c.birthday = rawVal;
          break;
        case 'website':
          c.website = rawVal;
          break;
        case 'notes':
          c.notes = c.notes ? `${c.notes}\n${rawVal}` : rawVal;
          break;
        case 'groups':
          c.groups.push(
            ...rawVal
              .split(/[;,]/)
              .map((g) => g.trim())
              .filter(Boolean)
          );
          break;
      }
    });

    if (addrDraft.street || addrDraft.postalCode || addrDraft.city || addrDraft.country) {
      c.addresses.push(addrDraft);
    }
    c.groups = Array.from(new Set(c.groups));
    c.fullName = buildFullName(c);

    if (c.fullName || c.emails.length > 0 || c.phones.length > 0 || c.organization) {
      created.push(c);
    }
  });

  return created;
}

// ---------------------------------------------------------------------------
// 14. Hygiene Report & Markdown Export
// ---------------------------------------------------------------------------

export function buildHygieneReport(
  contacts: Contact[],
  groups: ContactGroup[],
  duplicatePairs: DuplicatePair[],
  defaultCountryCode = '+49'
): HygieneReport {
  const issues: HygieneIssue[] = [];

  for (const d of duplicatePairs) {
    const primary = contacts.find((c) => c.uid === d.primaryUid);
    issues.push({
      id: `dup-${d.id}`,
      uid: d.primaryUid,
      fullName: primary?.fullName || 'Duplikat',
      severity: d.score >= 85 ? 'error' : 'warn',
      category: 'duplicate',
      message: d.explanation,
      detail: `Score ${d.score}%`,
    });
  }

  const phoneScan = buildPhoneNormalizationChanges(contacts, defaultCountryCode);
  for (const p of phoneScan.previews) {
    issues.push({
      id: `phone-norm-${p.uid}`,
      uid: p.uid,
      fullName: p.fullName,
      severity: 'info',
      category: 'phone',
      message: `${p.fieldDiffs.length} Rufnummer(n) nicht im E.164-Format`,
    });
  }
  for (const inv of phoneScan.invalidEntries) {
    issues.push({
      id: `phone-inv-${inv.uid}-${inv.phone}`,
      uid: inv.uid,
      fullName: inv.fullName,
      severity: 'warn',
      category: 'phone',
      message: `Ungültige Nummer „${inv.phone}“ (${inv.reason})`,
    });
  }

  const nameScan = buildNameHygieneChanges(contacts, { fixCasing: true });
  for (const n of nameScan.previews) {
    issues.push({
      id: `name-${n.uid}`,
      uid: n.uid,
      fullName: n.fullName,
      severity: 'info',
      category: 'name',
      message: 'Groß-/Kleinschreibung im Namen vereinheitlichbar',
    });
  }
  for (const org of nameScan.orgInPersonCandidates) {
    issues.push({
      id: `org-person-${org.uid}`,
      uid: org.uid,
      fullName: org.fullName,
      severity: 'warn',
      category: 'name',
      message: `Firmenname „${org.detectedName}“ steht im Personenfeld`,
    });
  }

  const addrDate = buildAddressDateChanges(contacts);
  for (const w of addrDate.warnings) {
    issues.push({
      id: `addr-date-${w.uid}-${w.field}`,
      uid: w.uid,
      fullName: w.fullName,
      severity: 'warn',
      category: w.field.includes('PLZ') ? 'address' : 'date',
      message: `${w.field}: ${w.message}`,
    });
  }

  const zombies = findZombieContacts(contacts);
  for (const z of zombies) {
    issues.push({
      id: `zombie-${z.uid}`,
      uid: z.uid,
      fullName: z.fullName || 'Leerer Kontakt',
      severity: 'error',
      category: 'zombie',
      message: 'Weder E-Mail noch Telefonnummer oder vollständiger Name vorhanden',
    });
  }

  const photos = analyzePhotos(contacts);
  for (const ov of photos.oversized) {
    issues.push({
      id: `photo-big-${ov.uid}`,
      uid: ov.uid,
      fullName: ov.fullName,
      severity: 'warn',
      category: 'photo',
      message: `Kontaktfoto sehr groß (${ov.sizeKb} KB)`,
    });
  }
  for (const br of photos.broken) {
    issues.push({
      id: `photo-broken-${br.uid}`,
      uid: br.uid,
      fullName: br.fullName,
      severity: 'error',
      category: 'photo',
      message: `Kontaktfoto fehlerhaft: ${br.reason}`,
    });
  }

  const compat = analyzeClientCompatibility(contacts);
  for (const cf of compat) {
    issues.push({
      id: `compat-${cf.uid}-${cf.client}`,
      uid: cf.uid,
      fullName: cf.fullName,
      severity: cf.severity,
      category: 'compat',
      message: `${cf.client}: ${cf.message}`,
    });
  }

  const groupAnalysis = analyzeGroups(contacts, groups);
  for (const tp of groupAnalysis.typoPairs) {
    issues.push({
      id: `grp-typo-${tp.a}-${tp.b}`,
      uid: '',
      fullName: `${tp.a} / ${tp.b}`,
      severity: 'info',
      category: 'group',
      message: `Ähnliche Gruppennamen gefunden („${tp.a}“ vs. „${tp.b}“)`,
    });
  }

  const countsByCategory: Record<string, number> = {};
  const countsBySeverity: Record<HygieneSeverity, number> = { info: 0, warn: 0, error: 0 };
  for (const iss of issues) {
    countsByCategory[iss.category] = (countsByCategory[iss.category] || 0) + 1;
    countsBySeverity[iss.severity]++;
  }

  // Domain stats
  const domainMap = new Map<string, number>();
  const phoneMap = new Map<string, Set<string>>();
  for (const c of contacts) {
    for (const em of c.emails) {
      const at = em.value.indexOf('@');
      if (at > -1) {
        const domain = em.value.slice(at + 1).toLowerCase().trim();
        if (domain) domainMap.set(domain, (domainMap.get(domain) || 0) + 1);
      }
    }
    for (const ph of c.phones) {
      const norm = normalizePhoneForCompare(ph.value, defaultCountryCode);
      if (norm.length >= 7) {
        const set = phoneMap.get(norm) || new Set<string>();
        set.add(c.fullName || c.organization || c.uid);
        phoneMap.set(norm, set);
      }
    }
  }

  const outdatedDomains = Array.from(domainMap.entries())
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const sharedPhones = Array.from(phoneMap.entries())
    .filter(([, names]) => names.size > 1)
    .map(([normalized, names]) => ({ normalized: `+${normalized}`, names: Array.from(names) }));

  return {
    generatedAt: new Date().toISOString(),
    totalContacts: contacts.length,
    totalGroups: groups.length,
    issues,
    countsByCategory,
    countsBySeverity,
    outdatedDomains,
    sharedPhones,
  };
}

export function hygieneReportToMarkdown(report: HygieneReport): string {
  const lines: string[] = [
    '# CardDAV Datenhygiene-Bericht',
    '',
    `- **Erstellt am:** ${new Date(report.generatedAt).toLocaleString('de-DE')}`,
    `- **Kontakte:** ${report.totalContacts}`,
    `- **Gruppen:** ${report.totalGroups}`,
    `- **Hinweise:** ${report.issues.length} (${report.countsBySeverity.error} kritisch, ${report.countsBySeverity.warn} Warnungen, ${report.countsBySeverity.info} Infos)`,
    '',
  ];

  if (report.sharedPhones.length > 0) {
    lines.push('## Gemeinsam genutzte Rufnummern', '');
    for (const sp of report.sharedPhones) {
      lines.push(`- \`${sp.normalized}\`: ${sp.names.join(', ')}`);
    }
    lines.push('');
  }

  if (report.outdatedDomains.length > 0) {
    lines.push('## E-Mail-Domains', '');
    for (const dm of report.outdatedDomains) {
      lines.push(`- \`@${dm.domain}\`: ${dm.count}×`);
    }
    lines.push('');
  }

  lines.push('## Festgestellte Punkte', '');
  if (report.issues.length === 0) {
    lines.push('Keine Auffälligkeiten gefunden.');
  } else {
    for (const iss of report.issues) {
      const icon = iss.severity === 'error' ? '[KRITISCH]' : iss.severity === 'warn' ? '[WARNUNG]' : '[INFO]';
      lines.push(`- ${icon} **${iss.fullName}** (${iss.category}): ${iss.message}`);
    }
  }
  return lines.join('\n');
}
