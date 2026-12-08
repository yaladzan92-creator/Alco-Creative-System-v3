const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createGoogleDrive } = require('../electron/googleDrive.cjs');
const { appId, sha256 } = require('../electron/businessBackup.cjs');

const folderMime = 'application/vnd.google-apps.folder';
const marker = 'acs-business-v1';
const payload = 'encrypted fixture bytes';
const folder = (id, name, parent) => ({ id, name, parents: [parent], mimeType: folderMime,
  isAppAuthorized: true, capabilities: { canEdit: true, canAddChildren: true } });
const snapshot = (id, parent, owner) => ({ id, name: id + '.acsb', parents: [parent], isAppAuthorized: true,
  mimeType: 'application/octet-stream', appProperties: { alcoBackup: marker },
  properties: owner ? { alcoAppId: owner, alcoDirectory: 'backup' } : undefined, sha256Checksum: sha256(payload) });

function fixture() {
  const files = new Map([
    folder('company', 'Aladzan Corpora Apps', 'actual-root'),
    folder('acs', 'ALCO Creative System', 'company'),
    folder('acs-backups', 'Backups', 'acs'),
    { ...folder('engine', 'ALCO Content Engine', 'company'),
      properties: { alcoAppId: 'alco-content-engine', alcoDirectory: 'product' } },
    { ...folder('engine-backups', 'Backups', 'engine'),
      properties: { alcoAppId: 'alco-content-engine', alcoDirectory: 'backups' } },
    snapshot('current', 'acs-backups', appId),
    snapshot('legacy', 'actual-root'),
    snapshot('other', 'engine-backups', 'alco-content-engine'),
    snapshot('other-in-acs-folder', 'acs-backups', 'alco-content-engine'),
    snapshot('other-at-root', 'actual-root', 'alco-content-engine')
  ].map(file => [file.id, file]));
  const operations = [];
  const denied = new Set();
  const controls = { account: 'drive-account', badDownload: false };
  const client = () => createGoogleDrive({ clientId: 'test-desktop-client', fetcher: async (target, options) => {
    const url = new URL(target);
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'fixture', expires_in: 3600 });
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    const method = options.method || 'GET';
    operations.push({ method, path: url.pathname, search: url.searchParams });
    if (url.pathname.endsWith('/about')) return Response.json({ user: { permissionId: controls.account } });
    if (url.pathname === '/drive/v3/files') {
      assert.equal(method, 'GET');
      const query = url.searchParams.get('q');
      const parent = query.match(/'([\w-]+)' in parents/)[1];
      const name = query.match(/name = '([^']+)'/)?.[1];
      const visible = [...files.values()].filter(file => !denied.has(file.id) &&
        file.parents[0] === (parent === 'root' ? 'actual-root' : parent) &&
        (name ? file.name === name && file.mimeType === folderMime : file.appProperties?.alcoBackup === marker));
      return Response.json({ files: visible });
    }
    const id = url.pathname.split('/').at(-1);
    const value = files.get(id);
    if (denied.has(id) || !value) return new Response(null, { status: 404 });
    if (method === 'PATCH') {
      Object.assign(value, { properties: { ...value.properties, ...JSON.parse(options.body).properties } });
      return Response.json({ id });
    }
    assert.equal(method, 'GET');
    if (url.searchParams.get('alt') === 'media') return new Response(controls.badDownload ? 'wrong bytes' : payload);
    return Response.json(value);
  } });
  return { client, operations, files, denied, controls };
}

test('bind validates all parents and account, tags ACS only, and reuses the same IDs after reconnect', async () => {
  const { client, operations, files, controls } = fixture();
  const first = await client().bindDirectory('first-grant', 'acs-backups');
  assert.deepEqual(first, { accountId: 'drive-account', myDriveId: 'actual-root', appId, rootId: 'company',
    productId: 'acs', backupId: 'acs-backups' });
  assert.equal(files.get('company').properties, undefined);
  assert.equal(files.get('engine').properties.alcoAppId, 'alco-content-engine');
  assert.deepEqual(operations.filter(op => op.method === 'PATCH').map(op => op.path), ['/drive/v3/files/acs', '/drive/v3/files/acs-backups']);
  const second = client();
  assert.deepEqual(await second.bindDirectory('new-device-grant', 'acs-backups'), first);
  assert.equal(operations.filter(op => op.method === 'PATCH').length, 2);
  assert.equal(operations.filter(op => op.method === 'POST' || op.method === 'DELETE').length, 0);
  controls.account = 'different-account';
  await assert.rejects(second.list('new-device-grant', first), /akun atau aplikasi lain/);
});

test('ambiguity, insufficient permission, and the other product stop binding without writes', async () => {
  const { client, operations, files, denied } = fixture();
  const drive = client();
  files.set('company-duplicate', folder('company-duplicate', 'Aladzan Corpora Apps', 'actual-root'));
  await assert.rejects(drive.bindDirectory('grant', 'acs-backups'), /ambigu/);
  files.delete('company-duplicate');
  files.set('backups-duplicate', folder('backups-duplicate', 'Backups', 'acs'));
  await assert.rejects(drive.bindDirectory('grant', 'acs-backups'), /ambigu/);
  files.delete('backups-duplicate');
  denied.add('company');
  await assert.rejects(drive.bindDirectory('grant', 'acs-backups'), error => error.status === 404);
  denied.delete('company');
  files.get('acs-backups').capabilities.canAddChildren = false;
  await assert.rejects(drive.bindDirectory('grant', 'acs-backups'), /izin folder/);
  await assert.rejects(drive.bindDirectory('grant', 'engine-backups'), /Struktur/);
  assert.ok(operations.every(op => op.method === 'GET'));
});

test('listing and direct downloads isolate apps and retain legacy root access', async () => {
  const { client, files, operations, controls } = fixture();
  const drive = client();
  const mapping = await drive.bindDirectory('grant', 'acs-backups');
  assert.deepEqual((await drive.list('grant', mapping)).map(file => file.id), ['current']);
  assert.deepEqual((await drive.list('grant')).map(file => file.id), ['legacy']);
  assert.equal(await drive.download('grant', 'legacy'), payload);
  assert.equal(await drive.download('grant', 'current', mapping), payload);
  files.get('current').trashed = true;
  await assert.rejects(drive.verify('grant', 'current', sha256(payload), mapping), error => error.reason === 'trashed');
  await assert.rejects(drive.verify('grant', 'current', 'wrong-checksum', mapping),
    error => error.reason !== 'trashed' && /Checksum/.test(error.message));
  files.get('current').trashed = false;
  const reads = operations.filter(op => op.search.get('alt') === 'media').length;
  await assert.rejects(drive.download('grant', 'other', mapping), /namespace/);
  await assert.rejects(drive.download('grant', 'other-in-acs-folder', mapping), /namespace/);
  await assert.rejects(drive.download('grant', 'other-at-root'), /namespace/);
  await assert.rejects(drive.download('grant', 'legacy', mapping), /namespace/);
  assert.equal(operations.filter(op => op.search.get('alt') === 'media').length, reads);
  controls.badDownload = true;
  await assert.rejects(drive.download('grant', 'current', mapping), /Checksum unduhan/);
  files.get('acs-backups').parents = ['engine'];
  await assert.rejects(drive.list('grant', mapping), /Struktur|berpindah/);
  assert.deepEqual((await drive.list('grant')).map(file => file.id), ['legacy']);
});
