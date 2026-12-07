const { test } = require('node:test');
const assert = require('node:assert/strict');
const { discoverOrigins, mergeLegacy } = require('../electron/legacyStorageMigration.cjs');

test('discover old ACS loopback ports from authorized startup log records', () => {
  const log = [
    '[2026-01-01] [Electron] Selected port 61001. Launching background Express server...',
    '[2026-01-01] [Electron] Development mode detected. Loading http://127.0.0.1:3105',
    '[2026-01-01] [Electron] Selected port 65536. Launching background Express server...',
    '[Server stdout] http://127.0.0.1:7654',
  ].join('\n');
  assert.deepEqual([...discoverOrigins(log, 'http://127.0.0.1:61002')], [61002, 3105, 61001, 3101, 3000].map(port => 'http://127.0.0.1:' + port));
});

test('migration preserves active documents, archives collisions and excludes credentials', () => {
  const previous = JSON.stringify({ 'projects/shared': { name: 'Active' } });
  const sources = [['http://127.0.0.1:61001', {
    alco_local_db: JSON.stringify({ 'projects/shared': { name: 'Different' }, 'projects/recovered': { name: 'Recovered' } }),
    alco_user_profile: '{"name":"Owner"}',
    landing_form_shared: '{"headline":"Legacy"}',
    alco_gemini_api_key: 'excluded-token',
  }], ['http://127.0.0.1:61002', { alco_local_db: '{damaged' }]];
  const { raw, archived } = mergeLegacy(previous, sources);
  const data = JSON.parse(raw);
  assert.equal(archived, 2);
  assert.equal(data['projects/shared'].name, 'Active');
  assert.equal(data['projects/recovered'].name, 'Recovered');
  assert.equal(data['acs-business/alco_user_profile'].value, '{"name":"Owner"}');
  assert.equal(data['acs-business/landing_form_shared'].value, '{"headline":"Legacy"}');
  assert.ok(Object.values(data).some(record => record.raw === '{damaged'));
  assert.ok(Object.values(data).some(record => record.raw === '{"name":"Different"}'));
  assert.ok(!raw.includes('excluded-token'));
  assert.deepEqual(mergeLegacy(raw, sources), { raw, archived: 0 });
  delete data['projects/recovered'];
  const afterDelete = JSON.stringify(data);
  assert.deepEqual(mergeLegacy(afterDelete, sources), { raw: afterDelete, archived: 0 });
});
