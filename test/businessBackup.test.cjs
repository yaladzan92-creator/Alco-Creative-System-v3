const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { createProjectStorage } = require('../electron/projectStorage.cjs');
const { createBackupService } = require('../electron/backupService.cjs');
const { createGoogleDrive } = require('../electron/googleDrive.cjs');
const {
  projectBusinessRecords, newRecoveryKey, encryptBackup, decryptBackup, createRestore, sha256
} = require('../electron/businessBackup.cjs');

const key = newRecoveryKey();
const example = {
  'projects/example': { name: 'Project', media: 'data:image/png;base64,AAAA', settings: { geminiApiKey: 'private', tokenCount: 7 } },
  'products/example': { name: 'Product' },
  'products/example/angles/angle': { title: 'Angle' },
  'products/example/offers/offer': { title: 'Offer' },
  'products/example/copies/copy': { title: 'Copy' },
  'niches/example': { name: 'Niche' },
  'settings/config': { name: 'Brand', licenseKey: 'private', aiPrompts: { test: 'private' } },
  'settings/backup-device': { id: 'excluded' },
  'acs-legacy/marker': { raw: 'excluded' },
  'acs-business/ugc_character_library': { value: JSON.stringify([{ name: 'Actor', refreshToken: 'private' }]) },
  'acs-business/landing_form_example': { value: JSON.stringify({ headline: 'Draft' }) },
  'acs-business/landing_blueprint_sales_obj_example': { value: JSON.stringify({ headline: 'Sales' }) },
  'acs-business/landing_blueprint_checkout_obj_example': { value: JSON.stringify({ headline: 'Checkout' }) },
  'acs-business/alco_user_profile': { value: JSON.stringify({ brandName: 'Brand' }) },
  'acs-business/alco_content_engine_url': { value: 'http://127.0.0.1:3200' },
  'acs-business/alco_active_project_id': { value: 'example' },
  'acs-business/alco_gemini_api_key': { value: 'private' }
};
const database = JSON.stringify(example);
const records = projectBusinessRecords(database);
const archive = () => encryptBackup(records, key, randomUUID());

async function temporary(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'acs-backup-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('encrypted payload contains business data and media but excludes credentials and archives', () => {
  const raw = archive();
  assert.ok(!raw.includes('Draft') && !raw.includes('Project') && !raw.includes(key));
  const { data, summary } = decryptBackup(raw, key);
  assert.deepEqual(data, records);
  for (const path of Object.keys(example).filter(path => !['settings/backup-device', 'acs-legacy/marker',
    'acs-business/alco_gemini_api_key'].includes(path))) assert.ok(Object.hasOwn(data, path), path);
  assert.equal(summary.projects, 1);
  assert.equal(data['projects/example'].media, example['projects/example'].media);
  assert.deepEqual(data['projects/example'].settings, { tokenCount: 7 });
  assert.equal(data['acs-business/ugc_character_library'].value, '[{"name":"Actor"}]');
  assert.ok(!JSON.stringify(data).includes('private') && !JSON.stringify(data).includes('excluded'));
  assert.throws(() => decryptBackup(raw, newRecoveryKey()), /Kunci pemulihan salah/);
  for (const change of [{ checksum: '0' }, { backupFormatVersion: 2 }, { createdAt: '2026-01-01T00:00:00Z' }]) {
    assert.throws(() => decryptBackup(JSON.stringify({ ...JSON.parse(raw), ...change }), key));
  }
});

test('empty data and untouched starter project cannot produce a backup', () => {
  assert.throws(() => encryptBackup({}, key, randomUUID()), /Belum ada data bisnis/);
  const starter = {
    'projects/template-elite-pipeline': {
      userId: 'local-user-id', name: 'Elite Agency Hyper-Growth Pipeline 🚀', currentStep: 8, toneOfVoice: 'Premium Executive',
      nicheData: { selectedOption: {
        name: 'Premium Digital Agency',
        description: 'Strategi digital instan bagi pebisnis digital berskala tinggi dengan konversi copy tingkat lanjut'
      } }
    }
  };
  assert.throws(() => encryptBackup(starter, key, randomUUID()), /Belum ada data bisnis/);
  starter['projects/template-elite-pipeline'].offerData = { name: 'New work' };
  assert.doesNotThrow(() => encryptBackup(starter, key, randomUUID()));
});

test('preview and cancellation preserve active data, stale previews fail, and confirmed restore survives restart', async t => {
  const dir = await temporary(t);
  const source = createProjectStorage(dir);
  const old = JSON.stringify({ 'projects/old': { name: 'Keep a snapshot' }, 'acs-legacy/old': { raw: 'Legacy remains local' } });
  await source.write(null, old);
  const restore = createRestore(source);
  const canceled = await restore.preview(archive(), key);
  restore.cancel();
  await assert.rejects(restore.apply(canceled.id), /Tinjau kembali/);
  assert.equal(await source.read(), old);
  const stale = await restore.preview(archive(), key);
  const localSettings = { developerPassword: 'fixture-local-admin', aiPrompts: { test: 'Keep local' }, featureFlags: { example: true } };
  const localOnly = { 'acs-business/landing_form_local': { value: 'legacy draft in an unsupported format' } };
  const changed = JSON.stringify({ ...JSON.parse(old), ...localOnly, 'settings/config': { name: 'Written during preview', ...localSettings } });
  await source.write(old, changed);
  await assert.rejects(restore.apply(stale.id), /Data berubah/);
  assert.equal(await source.read(), changed);
  const confirmed = await restore.preview(archive(), key);
  await restore.apply(confirmed.id);
  const snapshots = (await fs.readdir(dir)).filter(name => name.startsWith('projects-before-restore-'));
  assert.equal(snapshots.length, 1);
  assert.equal(await fs.readFile(path.join(dir, snapshots[0]), 'utf8'), changed);
  const actual = JSON.parse(await createProjectStorage(dir).read());
  assert.deepEqual(actual, { 'acs-legacy/old': { raw: 'Legacy remains local' }, ...localOnly, ...records,
    'settings/config': { ...records['settings/config'], ...localSettings } });
});

test('full restore rolls back if the stored bytes cannot be verified', async t => {
  const dir = await temporary(t);
  let inject = false;
  let badRead = false;
  const storage = createProjectStorage(dir, {
    ...fs,
    async rename(from, to) {
      await fs.rename(from, to);
      if (inject && to.endsWith('projects-v1.json')) {
        inject = false;
        badRead = true;
      }
    },
    async readFile(...args) {
      if (badRead && args[0].endsWith('projects-v1.json')) {
        badRead = false;
        throw new Error('injected restore read failure');
      }
      return fs.readFile(...args);
    }
  });
  const current = '{"projects/current":{"name":"Verified previous data"}}';
  await storage.write(null, current);
  const restore = createRestore(storage);
  const preview = await restore.preview(archive(), key);
  inject = true;
  await assert.rejects(restore.apply(preview.id), /berhasil dipulihkan/);
  assert.equal(await storage.read(), current);
});

function testSafeStorage() {
  // Reversible placeholder for the platform keychain in Node-only tests.
  return {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from(Buffer.from(value).toString('base64')),
    decryptString: data => Buffer.from(data.toString(), 'base64').toString()
  };
}

test('local export and restore across two independent profiles work offline without Google', async t => {
  const dir = await temporary(t);
  const file = path.join(dir, 'offline.acsb');
  const first = createProjectStorage(path.join(dir, 'first'));
  await first.write(null, database);
  const drive = { configured: false };
  const source = createBackupService({ storage: first, directory: path.join(dir, 'settings-first'), drive,
    safeStorage: testSafeStorage(), dialogs: { save: async () => file } });
  await source.initialize();
  assert.equal(await source.exportFile(key), true);
  const second = createProjectStorage(path.join(dir, 'second'));
  let cancel = true;
  const destination = createBackupService({ storage: second, directory: path.join(dir, 'settings-second'), drive,
    safeStorage: testSafeStorage(), dialogs: { open: async () => cancel ? null : file } });
  assert.equal(await destination.previewFile(key), null);
  assert.equal(await second.read(), null);
  cancel = false;
  await assert.rejects(destination.previewFile(newRecoveryKey()), /Kunci pemulihan salah/);
  const prepared = await destination.previewFile(key);
  await destination.restore(prepared.id);
  assert.deepEqual(JSON.parse(await second.read()), records);
});

test('automatic Drive backup debounces, retries one persisted ID after restart, and rejects an empty replacement', async t => {
  const dir = await temporary(t);
  const storage = createProjectStorage(path.join(dir, 'active'));
  await storage.write(null, database);
  let allocations = 0;
  let offline = true;
  const uploaded = new Map();
  const attempts = [];
  const drive = {
    configured: true,
    authorize: async () => 'fixture-refresh-token',
    bindDirectory: async (_refresh, id) => ({ backupId: id }),
    validateDirectory: async () => {},
    disconnect() {},
    allocate: async () => 'test-id-' + ++allocations,
    async upload(_refresh, id, name, raw) {
      attempts.push({ id, name, raw });
      if (offline) throw Object.assign(new Error('fixture offline'), { retryable: true });
      uploaded.set(id, raw);
    },
    async verify() {},
    list: async () => [...uploaded.keys()].map(id => ({ id })),
    download: async (_refresh, id) => uploaded.get(id)
  };
  const settingsDir = path.join(dir, 'cloud');
  const make = () => createBackupService({ storage, directory: settingsDir, drive, safeStorage: testSafeStorage(),
    dialogs: {}, debounceMs: 20, retryMs: 15 });
  async function until(predicate) {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('Automatic backup did not reach expected state');
  }

  const first = make();
  t.after(() => first.stop());
  await first.initialize();
  await first.connect();
  await assert.rejects(first.backupDrive(key), /Tetapkan folder/);
  await first.bindDirectory('fixture-backups');
  await first.automatic(true, key);
  first.changed();
  const next = JSON.stringify({ ...example, 'projects/example': { name: 'Latest autosaved edit' } });
  await storage.write(database, next);
  first.changed();
  first.changed();
  await until(() => attempts.length >= 2);
  first.stop();
  assert.equal(attempts[0].id, attempts[1].id);
  assert.equal(attempts[0].raw, attempts[1].raw);
  assert.equal(decryptBackup(attempts[0].raw, key).data['projects/example'].name, 'Latest autosaved edit');
  assert.equal(allocations, 1);
  assert.equal(first.status().lastAt, undefined);
  assert.equal(await storage.read(), next);

  offline = false;
  const second = make();
  t.after(() => second.stop());
  await second.initialize();
  assert.equal(second.status().directoryConfigured, true);
  await until(() => second.status().lastAt !== undefined);
  assert.equal(allocations, 1);
  assert.equal(await second.listDrive().then(files => files.length), 1);
  assert.equal(uploaded.get('test-id-1'), attempts[0].raw);
  await storage.write(next, '{}');
  await assert.rejects(second.backupDrive(key), /Belum ada data bisnis/);
  assert.equal(uploaded.size, 1);
  const prepared = await second.previewDrive('test-id-1', key);
  await second.restore(prepared.id);
  assert.equal(JSON.parse(await storage.read())['projects/example'].name, 'Latest autosaved edit');
  await second.disconnect();
  assert.equal(second.status().connected, false);
  assert.equal(uploaded.size, 1);
});

test('manual Drive backup retries a temporary failure without enabling automatic backup', async t => {
  const dir = await temporary(t);
  const storage = createProjectStorage(path.join(dir, 'active'));
  await storage.write(null, database);
  const attempts = [];
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const drive = {
    configured: true, authorize: async () => 'refresh', allocate: async () => 'manual-id',
    bindDirectory: async (_refresh, id) => ({ backupId: id }),
    validateDirectory: async () => {},
    async upload(_refresh, id, _name, raw) {
      attempts.push({ id, raw });
      if (attempts.length === 1) {
        started.resolve();
        await release.promise;
        throw Object.assign(new Error('fixture offline'), { retryable: true });
      }
    },
    async verify() {}
  };
  const service = createBackupService({ storage, directory: path.join(dir, 'backup'), drive,
    safeStorage: testSafeStorage(), dialogs: { save: async () => path.join(dir, 'working-offline.acsb') }, retryMs: 10 });
  t.after(() => service.stop());
  await service.initialize();
  await service.connect();
  await service.bindDirectory('fixture-backups');
  const cloud = service.backupDrive(key);
  await started.promise;
  let timeout;
  try {
    const offline = await Promise.race([service.exportFile(key), new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error('Drive blocked the offline export')), 10_000);
    })]);
    assert.equal(offline, true);
  } finally {
    clearTimeout(timeout);
    release.resolve();
    assert.equal((await cloud).id, 'manual-id');
  }
  assert.deepEqual(attempts[0], attempts[1]);
  assert.equal(service.status().automatic, false);
});

test('pre-standard pending backup keeps its ID and is only uploaded to the bound folder', async t => {
  const dir = await temporary(t);
  const storage = createProjectStorage(path.join(dir, 'active'));
  await storage.write(null, database);
  const vault = testSafeStorage();
  const raw = archive();
  const { fingerprint } = require('../electron/businessBackup.cjs');
  const upload = { id: 'old-reservation', name: 'pending.acsb', hash: sha256(raw), digest: fingerprint(records, key) };
  await fs.writeFile(path.join(dir, 'drive-settings.enc'), vault.encryptString(JSON.stringify({ refresh: 'fixture', upload })));
  await fs.writeFile(path.join(dir, 'drive-pending.acsb'), raw);
  const uploads = [];
  const drive = {
    configured: true, bindDirectory: async (_refresh, id) => ({ backupId: id }), async validateDirectory() {},
    async verify(_refresh, _id, _hash, mapping) {
      if (!mapping) throw Object.assign(new Error('No existing root file'), { status: 404 });
    },
    async upload(_refresh, id, _name, bytes, mapping) { uploads.push({ id, bytes, folder: mapping.backupId }); },
    allocate() { assert.fail('An existing reservation must be reused'); },
    async list(_refresh, mapping) { return mapping ? [] : [{ id: 'existing-legacy-backup' }]; }
  };
  const service = createBackupService({ storage, directory: dir, safeStorage: vault, drive, dialogs: {} });
  t.after(() => service.stop());
  await service.initialize();
  assert.deepEqual(await service.listDrive(true), [{ id: 'existing-legacy-backup' }]);
  await assert.rejects(service.backupDrive(key), /Tetapkan folder/);
  assert.equal(uploads.length, 0);
  await service.bindDirectory('bound-folder');
  assert.equal((await service.backupDrive(key)).id, upload.id);
  assert.deepEqual(uploads.map(item => ({ id: item.id, hash: sha256(item.bytes), folder: item.folder })),
    [{ id: upload.id, hash: upload.hash, folder: 'bound-folder' }]);
});

test('Desktop OAuth uses drive.file and PKCE, and Drive conflict retry verifies the original SHA-256', async () => {
  let uploadCount = 0;
  let expectedHash = '';
  let accessToken = 'access-1';
  let refreshes = 0;
  let challenge;
  let callbackUri;
  let rejectUploadUrl = false;
  const folder = (id, name, parent, properties = {}) => ({ id, name, parents: [parent], properties,
    mimeType: 'application/vnd.google-apps.folder', isAppAuthorized: true, capabilities: { canAddChildren: true } });
  const root = folder('alco-root', 'Aladzan Corpora Apps', 'my-drive');
  const product = folder('product', 'ALCO Creative System', root.id, { alcoAppId: 'alco-creative-system', alcoDirectory: 'product' });
  const backups = folder('backup-folder', 'Backups', product.id, { alcoAppId: 'alco-creative-system', alcoDirectory: 'backups' });
  const mapping = { accountId: 'fixture-account', appId: 'alco-creative-system', myDriveId: 'my-drive',
    rootId: root.id, productId: product.id, backupId: backups.id };
  const client = createGoogleDrive({
    clientId: 'fixture', clientSecret: 'fixture', async openExternal(target) {
      const auth = new URL(target);
      assert.equal(auth.origin, 'https://accounts.google.com');
      assert.equal(auth.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.file');
      assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
      challenge = auth.searchParams.get('code_challenge');
      callbackUri = auth.searchParams.get('redirect_uri');
      assert.equal(new URL(callbackUri).hostname, '127.0.0.1');
      const invalid = await fetch(callbackUri + '?state=wrong&code=fake');
      assert.equal(invalid.status, 400);
      const result = await fetch(callbackUri + '?state=' + auth.searchParams.get('state') + '&code=fixture');
      assert.equal(result.status, 200);
    },
    async fetcher(target, options) {
      const url = new URL(target);
      if (url.hostname === 'oauth2.googleapis.com') {
        if (options.body.get('grant_type') === 'authorization_code') {
          const verifier = options.body.get('code_verifier');
          assert.equal(Buffer.from(sha256(verifier), 'hex').toString('base64url'), challenge);
          assert.equal(options.body.get('redirect_uri'), callbackUri);
        } else {
          refreshes++;
          accessToken = 'access-2';
        }
        return Response.json({ access_token: accessToken, expires_in: 3600, refresh_token: 'refresh',
          scope: 'https://www.googleapis.com/auth/drive.file' });
      }
      assert.equal(options.headers.Authorization, 'Bearer ' + accessToken);
      if (url.pathname.endsWith('/generateIds')) {
        if (!refreshes) return new Response(null, { status: 401 });
        return Response.json({ ids: ['fixture-id'] });
      }
      if (url.pathname.endsWith('/about')) return Response.json({ user: { permissionId: mapping.accountId } });
      if (url.pathname === '/drive/v3/files') return Response.json({ files: [root] });
      const match = [root, product, backups].find(item => url.pathname.endsWith('/' + item.id));
      if (match) return Response.json(match);
      if (url.pathname === '/upload/drive/v3/files' && options.method === 'POST') {
        const metadata = JSON.parse(options.body);
        assert.equal(metadata.id, 'fixture-id');
        assert.deepEqual(metadata.parents, [backups.id]);
        if (rejectUploadUrl) return new Response(null, { headers: { location: 'https://invalid.test/upload/drive/v3/files' } });
        if (uploadCount) return new Response(null, { status: 409 });
        return new Response(null, { headers: { location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=fixture' } });
      }
      if (url.pathname === '/upload/drive/v3/files') {
        assert.equal(options.method, 'PUT');
        uploadCount++;
        expectedHash = sha256(options.body);
        return Response.json({ id: 'fixture-id' });
      }
      return Response.json({ id: 'fixture-id', sha256Checksum: expectedHash, parents: [backups.id],
        mimeType: 'application/octet-stream', isAppAuthorized: true,
        appProperties: { alcoBackup: 'acs-business-v1' }, properties: { alcoAppId: 'alco-creative-system', alcoDirectory: 'backup' } });
    }
  });
  const refresh = await client.authorize();
  assert.equal(refresh, 'refresh');
  const id = await client.allocate(refresh);
  assert.equal(refreshes, 1);
  await client.upload(refresh, id, 'first.acsb', 'verified payload', mapping);
  await client.upload(refresh, id, 'first.acsb', 'verified payload', mapping);
  assert.equal(uploadCount, 1);
  await assert.rejects(client.verify(refresh, id, 'wrong', mapping), /Checksum/);
  rejectUploadUrl = true;
  await assert.rejects(client.upload(refresh, id, 'first.acsb', 'verified payload', mapping), /Sesi upload Drive tidak valid/);
});

test('unchanged automatic backup revalidates, stops on ambiguous 404, and manual action replaces it once', async t => {
  const dir = await temporary(t);
  let allocations = 0;
  let checks = 0;
  let reason;
  const storage = createProjectStorage(path.join(dir, 'active'));
  await storage.write(null, database);
  const drive = {
    configured: true, authorize: async () => 'grant',
    bindDirectory: async (_refresh, id) => ({ backupId: id }), validateDirectory: async () => {},
    allocate: async () => 'backup-' + ++allocations, upload: async () => {},
    async verify() {
      checks++;
      if (reason) throw Object.assign(new Error('fixture unavailable'), reason);
    }
  };
  const make = () => createBackupService({ storage, directory: path.join(dir, 'cloud'), drive,
    safeStorage: testSafeStorage(), dialogs: {}, verifyMs: 120, debounceMs: 10, retryMs: 10 });
  async function until(predicate) {
    const deadline = Date.now() + 8000;
    while (!predicate() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(predicate(), 'periodic verification did not reach expected state');
  }
  const first = make();
  t.after(() => first.stop());
  await first.initialize(); await first.connect(); await first.bindDirectory('folder');
  await first.backupDrive(key);
  assert.ok(first.status().lastAt);
  first.stop();
  const second = make();
  t.after(() => second.stop());
  await second.initialize();
  assert.equal(second.status().lastAt, undefined);
  assert.equal(second.status().lastUnconfirmed, true);
  await second.automatic(true, key);
  await until(() => checks > 0 && second.status().lastAt);
  assert.equal(allocations, 1);

  reason = { status: 404, reason: 'trashed' };
  await until(() => allocations === 2 && second.status().lastAt);
  reason = { status: 404 };
  await until(() => second.status().error?.includes('aksesnya berubah'));
  assert.equal(second.status().lastAt, undefined);
  assert.equal(allocations, 2);
  await second.backupDrive(key);
  assert.equal(allocations, 3);
  assert.ok(second.status().lastAt);

  for (const failure of [{ status: 403 }, { retryable: true }, { status: 0 }]) {
    reason = failure;
    await assert.rejects(second.backupDrive(key), /fixture unavailable/);
    assert.equal(second.status().lastUnconfirmed, true);
    assert.equal(second.status().lastAt, undefined);
    assert.equal(allocations, 3);
  }
});
