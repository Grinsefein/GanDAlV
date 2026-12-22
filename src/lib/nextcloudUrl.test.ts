import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNextcloudBaseUrl } from './nextcloudUrl';
import { validateSafeServerUrl } from '../../server/carddav';

test('normalizeNextcloudBaseUrl accepts bare domains, slashes, ports, and subpaths', () => {
  const bare = normalizeNextcloudBaseUrl('cloud.example.com');
  assert.equal(bare.ok, true);
  if (bare.ok) {
    assert.equal(bare.normalizedUrl, 'https://cloud.example.com');
    assert.equal(bare.wasUpgraded, true);
  }

  const slashes = normalizeNextcloudBaseUrl('  cloud.example.com///  ');
  assert.equal(slashes.ok, true);
  if (slashes.ok) {
    assert.equal(slashes.normalizedUrl, 'https://cloud.example.com');
  }

  const sub = normalizeNextcloudBaseUrl('cloud.example.com/nextcloud/');
  assert.equal(sub.ok, true);
  if (sub.ok) {
    assert.equal(sub.normalizedUrl, 'https://cloud.example.com/nextcloud');
    assert.equal(sub.basePath, '/nextcloud');
  }

  const port = normalizeNextcloudBaseUrl('cloud.example.com:8443/');
  assert.equal(port.ok, true);
  if (port.ok) {
    assert.equal(port.normalizedUrl, 'https://cloud.example.com:8443');
  }
});

test('normalizeNextcloudBaseUrl strips pasted Nextcloud DAV and app URLs cleanly', () => {
  const dav = normalizeNextcloudBaseUrl('https://cloud.example.com/remote.php/dav/addressbooks/users/max/');
  assert.equal(dav.ok, true);
  if (dav.ok) assert.equal(dav.normalizedUrl, 'https://cloud.example.com');

  const subDav = normalizeNextcloudBaseUrl('cloud.example.com/nextcloud/remote.php/dav/');
  assert.equal(subDav.ok, true);
  if (subDav.ok) assert.equal(subDav.normalizedUrl, 'https://cloud.example.com/nextcloud');

  const contacts = normalizeNextcloudBaseUrl('https://cloud.example.com/index.php/apps/contacts/direct?foo=1#bar');
  assert.equal(contacts.ok, true);
  if (contacts.ok) assert.equal(contacts.normalizedUrl, 'https://cloud.example.com');

  const wellKnown = normalizeNextcloudBaseUrl('cloud.example.com/.well-known/carddav');
  assert.equal(wellKnown.ok, true);
  if (wellKnown.ok) assert.equal(wellKnown.normalizedUrl, 'https://cloud.example.com');
});

test('normalizeNextcloudBaseUrl rejects unsafe schemes and embedded credentials', () => {
  assert.equal(normalizeNextcloudBaseUrl('').ok, false);
  assert.equal(normalizeNextcloudBaseUrl('javascript:alert(1)').ok, false);
  assert.equal(normalizeNextcloudBaseUrl('ftp://cloud.example.com').ok, false);
  assert.equal(normalizeNextcloudBaseUrl('https://user:pass@cloud.example.com').ok, false);
});

test('validateSafeServerUrl blocks private/loopback/metadata hosts and accepts public domains', async () => {
  for (const blocked of [
    'localhost',
    'http://127.0.0.1:8080',
    '192.168.1.50',
    '10.0.0.5',
    '172.16.0.10',
    '169.254.169.254',
    'nextcloud.local',
    'http://[::1]:8080',
  ]) {
    await assert.rejects(() => validateSafeServerUrl(blocked), /sicherheitsgründen|privates|lokale|erreichbar|öffentlich/i);
  }

  const ok = await validateSafeServerUrl('nextcloud.com');
  assert.equal(ok.url.origin, 'https://nextcloud.com');
  assert.ok(ok.pinnedAddress.length > 0);
  assert.ok(ok.pinnedFamily === 4 || ok.pinnedFamily === 6);
});
