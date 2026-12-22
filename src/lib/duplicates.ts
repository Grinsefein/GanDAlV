import type { Contact, DuplicatePair, DuplicateReason } from '../types/contacts';

export function normalizePhone(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('49') && digits.length >= 10) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length >= 8) digits = digits.slice(1);
  return digits;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      const cost = b.charAt(i - 1) === a.charAt(j - 1) ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j - 1] + cost,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j] + 1
      );
    }
  }
  return matrix[b.length][a.length];
}

function nameSimilarity(a: string, b: string): number {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  // Check reversed order (e.g. "Weber Lukas" vs "Lukas Weber")
  const tokensA = na.split(' ').sort().join(' ');
  const tokensB = nb.split(' ').sort().join(' ');
  if (tokensA === tokensB) return 0.98;

  const maxLen = Math.max(na.length, nb.length);
  const dist = levenshtein(na, nb);
  return 1 - dist / maxLen;
}

export function findDuplicates(contacts: Contact[], dismissedIds: string[] = []): DuplicatePair[] {
  const dismissed = new Set(dismissedIds);
  const pairs: DuplicatePair[] = [];

  for (let i = 0; i < contacts.length; i++) {
    for (let j = i + 1; j < contacts.length; j++) {
      const a = contacts[i];
      const b = contacts[j];
      const pairKey = [a.uid, b.uid].sort().join('::');
      if (dismissed.has(pairKey)) continue;

      const reasons: DuplicateReason[] = [];
      let score = 0;
      const details: string[] = [];

      // Email match
      const emailsA = new Set(a.emails.map((e) => normalizeEmail(e.value)).filter(Boolean));
      const sharedEmail = b.emails.find((e) => emailsA.has(normalizeEmail(e.value)));
      if (sharedEmail) {
        reasons.push('email');
        score += 55;
        details.push(`Gleiche E-Mail (${sharedEmail.value})`);
      }

      // Phone match (compare last 7+ digits)
      const phonesA = a.phones.map((p) => normalizePhone(p.value)).filter((d) => d.length >= 7);
      const sharedPhone = b.phones.find((p) => {
        const norm = normalizePhone(p.value);
        if (norm.length < 7) return false;
        return phonesA.some((pa) => pa === norm || pa.endsWith(norm) || norm.endsWith(pa));
      });
      if (sharedPhone) {
        reasons.push('phone');
        score += 50;
        details.push(`Gleiche Rufnummer (${sharedPhone.value})`);
      }

      // Name match
      const sim = nameSimilarity(a.fullName, b.fullName);
      if (sim >= 0.84) {
        reasons.push('name');
        score += Math.round(sim * 45);
        details.push(sim >= 0.98 ? 'Identischer Name' : 'Sehr ähnlicher Name');
      }

      if (reasons.length > 0 && score >= 45) {
        // Choose richer record as primary
        const completenessA =
          a.phones.length + a.emails.length + a.addresses.length + (a.organization ? 1 : 0) + (a.birthday ? 1 : 0) + (a.notes ? 1 : 0);
        const completenessB =
          b.phones.length + b.emails.length + b.addresses.length + (b.organization ? 1 : 0) + (b.birthday ? 1 : 0) + (b.notes ? 1 : 0);

        const primary = completenessA >= completenessB ? a : b;
        const secondary = completenessA >= completenessB ? b : a;

        pairs.push({
          id: pairKey,
          primaryUid: primary.uid,
          secondaryUid: secondary.uid,
          score: Math.min(100, score),
          reasons,
          explanation: details.join(' · '),
        });
      }
    }
  }

  return pairs.sort((x, y) => y.score - x.score);
}

export function mergeContacts(primary: Contact, secondary: Contact): Contact {
  const seenPhones = new Set(primary.phones.map((p) => normalizePhone(p.value)));
  const mergedPhones = [...primary.phones];
  for (const p of secondary.phones) {
    const norm = normalizePhone(p.value);
    if (!norm || !seenPhones.has(norm)) {
      seenPhones.add(norm);
      mergedPhones.push(p);
    }
  }

  const seenEmails = new Set(primary.emails.map((e) => normalizeEmail(e.value)));
  const mergedEmails = [...primary.emails];
  for (const e of secondary.emails) {
    const norm = normalizeEmail(e.value);
    if (!norm || !seenEmails.has(norm)) {
      seenEmails.add(norm);
      mergedEmails.push(e);
    }
  }

  const addrKey = (a: { street: string; postalCode: string; city: string }) =>
    `${a.street.trim().toLowerCase()}|${a.postalCode.trim()}|${a.city.trim().toLowerCase()}`;
  const seenAddresses = new Set(primary.addresses.map(addrKey));
  const mergedAddresses = [...primary.addresses];
  for (const a of secondary.addresses) {
    const k = addrKey(a);
    if (!seenAddresses.has(k)) {
      seenAddresses.add(k);
      mergedAddresses.push(a);
    }
  }

  const mergedGroups = Array.from(new Set([...primary.groups, ...secondary.groups]));
  const mergedExtras = Array.from(
    new Set([...(primary.extraProperties || []), ...(secondary.extraProperties || [])])
  );

  let mergedNotes = primary.notes || '';
  if (secondary.notes && !mergedNotes.includes(secondary.notes.trim())) {
    mergedNotes = mergedNotes ? `${mergedNotes}\n---\n${secondary.notes.trim()}` : secondary.notes.trim();
  }

  return {
    ...primary,
    vcardVersion: primary.vcardVersion || secondary.vcardVersion,
    firstName: primary.firstName || secondary.firstName,
    lastName: primary.lastName || secondary.lastName,
    middleName: primary.middleName || secondary.middleName,
    namePrefix: primary.namePrefix || secondary.namePrefix,
    nameSuffix: primary.nameSuffix || secondary.nameSuffix,
    fullName: primary.fullName || secondary.fullName,
    nickname: primary.nickname || secondary.nickname,
    organization: primary.organization || secondary.organization,
    jobTitle: primary.jobTitle || secondary.jobTitle,
    birthday: primary.birthday || secondary.birthday,
    anniversary: primary.anniversary || secondary.anniversary,
    website: primary.website || secondary.website,
    photoUrl: primary.photoUrl || secondary.photoUrl,
    photoRemoved: primary.photoUrl ? false : secondary.photoUrl ? false : primary.photoRemoved,
    notes: mergedNotes || undefined,
    phones: mergedPhones,
    emails: mergedEmails,
    addresses: mergedAddresses,
    groups: mergedGroups,
    extraProperties: mergedExtras.length > 0 ? mergedExtras : undefined,
    starred: Boolean(primary.starred || secondary.starred),
    updatedAt: new Date().toISOString(),
    dirty: true,
  };
}
