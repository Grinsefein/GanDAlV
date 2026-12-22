import test from 'node:test';
import assert from 'node:assert/strict';
import type { BackupSnapshot, Contact, ContactGroup } from '../types/contacts';
import {
  analyzeClientCompatibility,
  analyzeGroups,
  analyzePhotos,
  buildAddressDateChanges,
  buildBulkEditChanges,
  buildHygieneReport,
  buildNameHygieneChanges,
  buildPhoneNormalizationChanges,
  buildSplitMoveChanges,
  buildVCardCleanupChanges,
  diffSnapshots,
  findZombieContacts,
  formatSmartName,
  guessColumnMapping,
  hygieneReportToMarkdown,
  mapCsvRowsToContacts,
  normalizePhoneE164,
  parseCsvTable,
  scanCompleteness,
  validateCalendarDate,
  validateSafeRegex,
} from './toolsEngine';

function makeContact(overrides: Partial<Contact>): Contact {
  return {
    uid: 'u1',
    firstName: 'Max',
    lastName: 'Mustermann',
    fullName: 'Max Mustermann',
    phones: [],
    emails: [],
    addresses: [],
    groups: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('normalizePhoneE164 normalizes German local, 0049, and redundant trunk zero', () => {
  assert.equal(normalizePhoneE164('0170 123 45-67', '+49'), '+491701234567');
  assert.equal(normalizePhoneE164('0049 40 3918204', '+49'), '+49403918204');
  assert.equal(normalizePhoneE164('+49 (0) 30 901820', '+49'), '+4930901820');
  assert.equal(normalizePhoneE164('0664 123456', '+43'), '+43664123456');

  const scan = buildPhoneNormalizationChanges(
    [
      makeContact({
        uid: 'p1',
        phones: [
          { id: '1', value: '0171 555 0199', type: 'cell' },
          { id: '2', value: '123', type: 'home' },
        ],
      }),
    ],
    '+49'
  );
  assert.equal(scan.previews.length, 1);
  assert.equal(scan.previews[0].fieldDiffs[0].after, '+491715550199');
  assert.equal(scan.invalidEntries.length, 1);
});

test('formatSmartName preserves German particles and titles', () => {
  assert.equal(formatSmartName('DR. MAX VON MUSTERMANN'), 'Dr. Max von Mustermann');
  assert.equal(formatSmartName('anna-maria van der berg'), 'Anna-Maria van der Berg');
  assert.equal(formatSmartName('Anna Weber'), 'Anna Weber');

  const scan = buildNameHygieneChanges(
    [
      makeContact({ uid: 'o1', firstName: 'Nordlicht', lastName: 'GmbH', fullName: 'Nordlicht GmbH' }),
      makeContact({ uid: 's1', firstName: 'Müller, Hans', lastName: '', fullName: 'Müller, Hans' }),
    ],
    { fixCasing: true, fixOrgFields: true, fixSwapped: true }
  );
  assert.equal(scan.orgInPersonCandidates.length, 1);
  assert.equal(scan.swappedCandidates.length, 1);
  assert.equal(scan.previews.length, 2);
});

test('validateCalendarDate & address/date validation detect placeholders and invalid dates', () => {
  assert.equal(validateCalendarDate('1900-05-12').valid, false);
  assert.equal(validateCalendarDate('1900-05-12').normalized, '--05-12');
  assert.equal(validateCalendarDate('--02-30').valid, false);
  assert.equal(validateCalendarDate('1991-04-18').valid, true);

  const scan = buildAddressDateChanges([
    makeContact({
      uid: 'a1',
      birthday: '1900-08-21',
      addresses: [
        { id: 'ad1', street: 'Hauptstr. 1', postalCode: '1234', city: 'Berlin', region: '', country: 'DE', type: 'home' },
      ],
    }),
  ]);
  assert.equal(scan.warnings.length, 2);
  assert.equal(scan.previews.length, 1);
  assert.equal(scan.previews[0].nextContact?.birthday, '--08-21');
  assert.equal(scan.previews[0].nextContact?.addresses[0].country, 'Deutschland');
});

test('buildVCardCleanupChanges converts version and strips junk X-props and empty fields', () => {
  const previews = buildVCardCleanupChanges(
    [
      makeContact({
        uid: 'v1',
        vcardVersion: '3.0',
        extraProperties: ['X-ABSHOWAS:COMPANY', 'IMPP:xmpp:max@example.com'],
        phones: [{ id: 't1', value: '   ', type: 'home' }],
        groups: ['Arbeit', 'Arbeit', ' '],
      }),
    ],
    { targetVersion: '4.0', removeJunkXProps: true, removeEmptyFields: true }
  );
  assert.equal(previews.length, 1);
  assert.equal(previews[0].nextContact?.vcardVersion, '4.0');
  assert.deepEqual(previews[0].nextContact?.extraProperties, ['IMPP:xmpp:max@example.com']);
  assert.equal(previews[0].nextContact?.phones.length, 0);
  assert.deepEqual(previews[0].nextContact?.groups, ['Arbeit']);
});

test('validateSafeRegex blocks catastrophic patterns and bulk domain edit replaces accurately', () => {
  assert.equal(validateSafeRegex('(a+)+$').valid, false);
  assert.equal(validateSafeRegex('@altefirma\\.de').valid, true);

  const res = buildBulkEditChanges(
    [
      makeContact({
        uid: 'b1',
        emails: [{ id: 'e1', value: 'max@altefirma.de', type: 'work' }],
      }),
    ],
    { field: 'domain', mode: 'replace', search: '@altefirma.de', replacement: '@neuefirma.de' }
  );
  assert.equal(res.error, undefined);
  assert.equal(res.previews.length, 1);
  assert.equal(res.previews[0].nextContact?.emails[0].value, 'max@neuefirma.de');
});

test('group analysis finds unused groups and Levenshtein typo pairs', () => {
  const groups: ContactGroup[] = [
    { id: '1', name: 'Freunde', colorToken: 'sage' },
    { id: '2', name: 'Freund', colorToken: 'blue' },
    { id: '3', name: 'Verwaist', colorToken: 'amber' },
  ];
  const res = analyzeGroups(
    [makeContact({ groups: ['Freunde'] }), makeContact({ uid: 'u2', groups: ['Freund'] })],
    groups
  );
  assert.deepEqual(res.unusedGroups, ['Verwaist']);
  assert.equal(res.typoPairs.length, 1);
  assert.equal(res.typoPairs[0].a, 'Freunde');
});

test('split move rules route matching contacts to target addressbook', () => {
  const moves = buildSplitMoveChanges(
    [
      makeContact({ uid: 'm1', addressbookUrl: '/book/a', groups: ['Arbeit'] }),
      makeContact({ uid: 'm2', addressbookUrl: '/book/b', groups: ['Arbeit'] }),
    ],
    { matchBy: 'category', query: 'Arbeit' },
    '/book/b',
    'Arbeit'
  );
  assert.equal(moves.length, 1);
  assert.equal(moves[0].uid, 'm1');
  assert.equal(moves[0].action, 'move');
});

test('snapshot diff reports added, modified, and removed contacts', () => {
  const snap: BackupSnapshot = {
    id: 's1',
    createdAt: '2026-01-01T00:00:00Z',
    label: 'Vorher',
    contactCount: 2,
    groupCount: 0,
    source: 'pre-tool',
    contacts: [
      makeContact({ uid: 'c1', fullName: 'Alt Name' }),
      makeContact({ uid: 'c2', fullName: 'Entfernt' }),
    ],
    groups: [],
  };
  const diff = diffSnapshots(
    [
      makeContact({ uid: 'c1', fullName: 'Neu Name' }),
      makeContact({ uid: 'c3', fullName: 'Frisch' }),
    ],
    snap
  );
  assert.equal(diff.added.length, 1);
  assert.equal(diff.modified.length, 1);
  assert.equal(diff.removed.length, 1);
});

test('completeness, photos, client compatibility, and zombie detection work', () => {
  const zombie = makeContact({ uid: 'z1', firstName: '', lastName: '', fullName: 'Unbenannt' });
  assert.equal(findZombieContacts([zombie]).length, 1);

  const comp = scanCompleteness([zombie]);
  assert.equal(comp.length, 1);
  assert.ok(comp[0].missingFields.includes('Telefon'));

  const photos = analyzePhotos([
    makeContact({ uid: 'ph1', photoUrl: 'data:text/plain;base64,abc' }),
    makeContact({ uid: 'ph2', photoUrl: `data:image/jpeg;base64,${'A'.repeat(220000)}` }),
  ]);
  assert.equal(photos.broken.length, 1);
  assert.equal(photos.oversized.length, 1);

  const compat = analyzeClientCompatibility([
    makeContact({
      uid: 'cc1',
      vcardVersion: '3.0',
      birthday: '--05-10',
      phones: [
        { id: '1', value: '+491', type: 'cell', preferred: true },
        { id: '2', value: '+492', type: 'work', preferred: true },
      ],
    }),
  ]);
  assert.equal(compat.length, 2);
});

test('CSV mapper parses semicolon CSV, guesses columns, and creates contacts', () => {
  const csv = 'Vorname;Nachname;E-Mail;Mobil;Gruppen\nAnna;"Weber";anna@example.de;0170123456;Arbeit, Freunde';
  const parsed = parseCsvTable(csv);
  assert.equal(parsed.delimiter, ';');
  const mapping = guessColumnMapping(parsed.headers);
  assert.deepEqual(mapping, ['firstName', 'lastName', 'email', 'phoneCell', 'groups']);
  const imported = mapCsvRowsToContacts(parsed.rows, mapping);
  assert.equal(imported.length, 1);
  assert.equal(imported[0].fullName, 'Anna Weber');
  assert.deepEqual(imported[0].groups, ['Arbeit', 'Freunde']);
});

test('hygiene report aggregates stats and exports markdown', () => {
  const report = buildHygieneReport(
    [
      makeContact({
        uid: 'r1',
        fullName: 'MAX MUSTER',
        phones: [{ id: '1', value: '0170123456', type: 'cell' }],
        emails: [{ id: '1', value: 'a@example.de', type: 'work' }],
      }),
      makeContact({
        uid: 'r2',
        fullName: 'Lisa Muster',
        phones: [{ id: '1', value: '+49170123456', type: 'cell' }],
      }),
    ],
    [],
    [],
    '+49'
  );
  assert.equal(report.sharedPhones.length, 1);
  const md = hygieneReportToMarkdown(report);
  assert.ok(md.includes('CardDAV Datenhygiene-Bericht'));
  assert.ok(md.includes('+49170123456'));
});
