import test from 'node:test';
import assert from 'node:assert/strict';
import {
  contactToVCard,
  exportContactsToCsv,
  parseCsvContacts,
  parseJsonBackup,
  parseVCards,
} from './vcard';
import { findDuplicates, mergeContacts, normalizePhone } from './duplicates';
import { filterAndSortContacts, getInitials, sanitizeHref } from './contactsUtils';
import type { Contact } from '../types/contacts';

const sampleContact: Contact = {
  uid: 'uid-test-1',
  firstName: 'Max',
  lastName: 'Mustermann',
  fullName: 'Max Mustermann',
  organization: 'Beispiel GmbH',
  jobTitle: 'Entwickler',
  birthday: '1990-05-15',
  website: 'https://beispiel.example',
  notes: 'Zeile 1\nZeile 2, mit Komma; und Semikolon',
  phones: [{ id: 'p1', value: '+49 170 1234567', type: 'cell' }],
  emails: [{ id: 'e1', value: 'max@beispiel.example', type: 'work' }],
  addresses: [
    {
      id: 'a1',
      street: 'Hauptstraße 1',
      postalCode: '10115',
      city: 'Berlin',
      region: 'Berlin',
      country: 'Deutschland',
      type: 'home',
    },
  ],
  groups: ['Arbeit', 'Freunde'],
  starred: true,
  updatedAt: '2026-12-20T10:00:00.000Z',
};

test('vCard roundtrip preserves contact fields, groups, notes, and starred flag', () => {
  const vcf = contactToVCard(sampleContact);
  const parsed = parseVCards(vcf);
  assert.equal(parsed.length, 1);
  const c = parsed[0];
  assert.equal(c.uid, 'uid-test-1');
  assert.equal(c.firstName, 'Max');
  assert.equal(c.lastName, 'Mustermann');
  assert.equal(c.organization, 'Beispiel GmbH');
  assert.equal(c.birthday, '1990-05-15');
  assert.equal(c.phones[0].value, '+49 170 1234567');
  assert.equal(c.emails[0].value, 'max@beispiel.example');
  assert.equal(c.addresses[0].city, 'Berlin');
  assert.equal(c.notes, 'Zeile 1\nZeile 2, mit Komma; und Semikolon');
  assert.equal(c.starred, true);
  assert.deepEqual(c.groups.sort(), ['Arbeit', 'Freunde']);
});

test('vCard parser ignores unsafe javascript URLs and unfolds long lines', () => {
  const raw = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'UID:unsafe-1',
    'FN:Test Person',
    'URL:javascript:alert(1)',
    'NOTE:Erster Teil ',
    ' zweiter Teil',
    'END:VCARD',
  ].join('\r\n');
  const parsed = parseVCards(raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].website, undefined);
  assert.equal(parsed[0].notes, 'Erster Teil zweiter Teil');
});

test('CSV export guards formulas and roundtrips cleanly', () => {
  const risky: Contact = {
    ...sampleContact,
    uid: 'csv-1',
    notes: '=SUM(A1:A2)',
  };
  const csv = exportContactsToCsv([risky]);
  assert.ok(csv.includes("'=SUM(A1:A2)"));
  const imported = parseCsvContacts(csv);
  assert.equal(imported.length, 1);
  assert.equal(imported[0].fullName, 'Max Mustermann');
  assert.equal(imported[0].notes, '=SUM(A1:A2)');
  assert.deepEqual(imported[0].groups, ['Arbeit', 'Freunde']);
});

test('JSON backup parser handles structured backup payloads', () => {
  const payload = JSON.stringify({
    contacts: [sampleContact],
    groups: [{ id: 'g1', name: 'Arbeit', colorToken: 'blue' }],
  });
  const parsed = parseJsonBackup(payload);
  assert.ok(parsed);
  assert.equal(parsed.contacts.length, 1);
  assert.equal(parsed.groups.length, 1);
  assert.equal(parseJsonBackup('{bad json'), null);
});

test('duplicate detection matches German phone formats and merges without data loss', () => {
  assert.equal(normalizePhone('+49 170 4829103'), normalizePhone('0170-4829103'));
  assert.equal(normalizePhone('0049 170 4829103'), normalizePhone('0170 4829103'));

  const a: Contact = {
    ...sampleContact,
    uid: 'dup-a',
    phones: [{ id: 'p1', value: '+49 170 4829103', type: 'cell' }],
    emails: [{ id: 'e1', value: 'anna@example.com', type: 'work' }],
    groups: ['Arbeit'],
    notes: 'Notiz A',
  };
  const b: Contact = {
    ...sampleContact,
    uid: 'dup-b',
    fullName: 'Max Musterman',
    phones: [
      { id: 'p2', value: '0170 4829103', type: 'cell' },
      { id: 'p3', value: '+49 40 998877', type: 'home' },
    ],
    emails: [{ id: 'e2', value: 'privat@example.com', type: 'home' }],
    groups: ['Freunde'],
    notes: 'Notiz B',
  };

  const pairs = findDuplicates([a, b]);
  assert.equal(pairs.length, 1);
  assert.ok(pairs[0].score >= 90);
  assert.ok(pairs[0].reasons.includes('phone'));
  assert.ok(pairs[0].reasons.includes('name'));

  const merged = mergeContacts(a, b);
  assert.equal(merged.phones.length, 2);
  assert.equal(merged.emails.length, 2);
  assert.deepEqual(merged.groups.sort(), ['Arbeit', 'Freunde']);
  assert.ok(merged.notes?.includes('Notiz A'));
  assert.ok(merged.notes?.includes('Notiz B'));
});

test('filterAndSortContacts and sanitizeHref work deterministically', () => {
  const c1: Contact = { ...sampleContact, uid: '1', firstName: 'Zara', lastName: 'Alpha', fullName: 'Zara Alpha', groups: ['Familie'] };
  const c2: Contact = { ...sampleContact, uid: '2', firstName: 'Anton', lastName: 'Zeta', fullName: 'Anton Zeta', groups: ['Arbeit'], starred: false };

  const byFirst = filterAndSortContacts([c1, c2], { query: '', groupFilter: null, sortMode: 'firstName' });
  assert.equal(byFirst[0].uid, '2');

  const byLast = filterAndSortContacts([c1, c2], { query: '', groupFilter: null, sortMode: 'lastName' });
  assert.equal(byLast[0].uid, '1');

  const filtered = filterAndSortContacts([c1, c2], { query: 'Zeta', groupFilter: 'Arbeit', sortMode: 'firstName' });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].uid, '2');

  assert.equal(sanitizeHref('javascript:alert(1)', 'web'), undefined);
  assert.equal(sanitizeHref('https://nextcloud.example', 'web'), 'https://nextcloud.example/');
  assert.equal(sanitizeHref('+49 170 123', 'tel'), 'tel:+49170123');
  assert.equal(getInitials('Anna Weber (Mobil)'), 'AW');
  assert.equal(getInitials('Dr. Sabine Berger'), 'SB');
  assert.equal(getInitials('Madonna'), 'MA');
});

test('lossless vCard 4.0 roundtrip preserves X-properties, PREF params, yearless BDAY, and KIND:group', () => {
  const rawV4 = [
    'BEGIN:VCARD',
    'VERSION:4.0',
    'UID:v4-lossless-1',
    'FN:Maja 🚀 Österreicher',
    'N:Österreicher;Maja;Maria;Dr.;MBA',
    'BDAY:--05-14',
    'ANNIVERSARY:2018-09-22',
    'TEL;TYPE=CELL,VOICE;PREF=1:+49 170 9988776',
    'TEL;TYPE=HOME,VOICE:+49 40 123456',
    'ADR;TYPE=HOME:Postfach 12;Hinterhaus;Musterstraße 5;Hamburg;HH;20249;Deutschland',
    'X-SOCIALPROFILE;TYPE=mastodon:https://mastodon.example/@maja',
    'X-ABShowAs:COMPANY',
    'PRODID:-//Test//Lossless 1.0//DE',
    'NOTE:Eintrag mit Backslash \\\\ und Komma\\, plus Emoji 🌍🎉🚀 und viel Text zum sicheren Byte-Folding!',
    'END:VCARD',
  ].join('\r\n');

  const parsed = parseVCards(rawV4);
  assert.equal(parsed.length, 1);
  const c = parsed[0];
  assert.equal(c.vcardVersion, '4.0');
  assert.equal(c.birthday, '--05-14');
  assert.equal(c.anniversary, '2018-09-22');
  assert.equal(c.middleName, 'Maria');
  assert.equal(c.namePrefix, 'Dr.');
  assert.equal(c.nameSuffix, 'MBA');
  assert.equal(c.addresses[0].poBox, 'Postfach 12');
  assert.equal(c.addresses[0].extended, 'Hinterhaus');
  assert.equal(c.phones[0].preferred, true);
  assert.ok(c.extraProperties?.some((l) => l.startsWith('X-SOCIALPROFILE')));
  assert.ok(c.extraProperties?.some((l) => l.startsWith('X-ABShowAs')));

  const reserialized = contactToVCard(c);
  assert.ok(reserialized.includes('VERSION:4.0'));
  assert.ok(reserialized.includes('BDAY:--05-14'));
  assert.ok(reserialized.includes('X-SOCIALPROFILE'));
  assert.ok(reserialized.includes('X-ABShowAs:COMPANY'));
  assert.ok(reserialized.includes('PREF=1'));
  assert.ok(!reserialized.includes('undefined'));
  assert.ok(!reserialized.includes('null'));

  // Re-parse folded UTF-8 lines to ensure no emoji/umlaut corruption
  const reparsed = parseVCards(reserialized)[0];
  assert.equal(reparsed.fullName, 'Maja 🚀 Österreicher');
  assert.ok(reparsed.notes?.includes('🌍🎉🚀'));

  // Check group vCard parsing
  const rawGroup = [
    'BEGIN:VCARD',
    'VERSION:4.0',
    'UID:grp-1',
    'FN:Sportteam',
    'KIND:group',
    'MEMBER:urn:uuid:uid-a',
    'MEMBER:urn:uuid:uid-b',
    'END:VCARD',
  ].join('\r\n');
  const parsedGroup = parseVCards(rawGroup)[0];
  assert.equal(parsedGroup.kind, 'group');
  assert.deepEqual(parsedGroup.members, ['uid-a', 'uid-b']);
});

test('UTF-8 line folding respects 75-byte octet limit without splitting multi-byte chars', async () => {
  const { foldLineUtf8 } = await import('./vcard');
  const encoder = new TextEncoder();
  const longEmojiLine = `NOTE:${'äöü🚀'.repeat(25)}`;
  const folded = foldLineUtf8(longEmojiLine, 75);
  const lines = folded.split('\r\n');
  assert.ok(lines.length > 2);
  for (const line of lines) {
    assert.ok(encoder.encode(line).length <= 75, `Line exceeded 75 bytes: ${encoder.encode(line).length}`);
    assert.ok(!line.includes('\uFFFD'));
  }
});

test('pure calendar dates never shift across timezones', async () => {
  const { formatGermanDate } = await import('./contactsUtils');
  const { normalizeCalendarDate } = await import('./vcard');
  assert.equal(normalizeCalendarDate('1990-05-14T00:00:00Z'), '1990-05-14');
  assert.equal(normalizeCalendarDate('19900514'), '1990-05-14');
  assert.equal(normalizeCalendarDate('--0514'), '--05-14');
  assert.equal(formatGermanDate('1990-05-14'), '14. Mai 1990');
  assert.equal(formatGermanDate('--05-14'), '14. Mai');
});

