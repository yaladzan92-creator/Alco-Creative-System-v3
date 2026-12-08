const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID, webcrypto } = require('node:crypto');
const { test } = require('node:test');
const ts = require('typescript');
const { createProjectStorage } = require('../electron/projectStorage.cjs');
const { createLocalBackupDirectory } = require('../electron/localBackupDirectory.cjs');
const { createBackupService } = require('../electron/backupService.cjs');
const { createRestore, makeLocalBackup, encryptBackup, newRecoveryKey, backupKind, sha256 } = require('../electron/businessBackup.cjs');
const { googleDriveEnabled } = require('../electron/releaseConfig.cjs');

const source = {
  'projects/test': { name: 'Project', media: 'data:image/png;base64,AAAA', nested: { refreshToken: 'fixture-secret' },
    signedMedia: 'https://assets.example/file?X-Amz-Signature=fixture-secret' },
  'settings/config': { name: 'Brand', developerPassword: 'fixture-secret', aiPrompts: { local: 'prompt' } },
  'settings/backup-device': { id: 'local-only' }
};

async function fixtures(t, overrides = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'acs-local-release-'));
  t.after(() => fs.rm(root, { force: true, recursive: true }));
  const documents = path.join(root, 'Documents');
  const internal = path.join(root, 'userData');
  await fs.mkdir(documents);
  await fs.mkdir(internal);
  const opened = [];
  const make = (io = fs) => createLocalBackupDirectory({ documents, internal, io,
    openPath: async file => { opened.push(file); return ''; }, ...overrides });
  return { root, documents, internal, opened, make };
}

test('fixed Documents tree, unique exclusive exports, note preservation and missing-folder confirmation', async t => {
  const { documents, make, opened } = await fixtures(t);
  const folder = make();
  const { location } = await folder.inspect();
  assert.equal((await folder.inspect()).state, 'first');
  assert.equal(location, path.join(documents, 'Aladzan Corpora Apps', 'ALCO Creative System', 'Backups'));
  const first = await folder.save('project', 'one');
  const second = await folder.save('project', 'two');
  assert.notEqual(first, second);
  assert.equal(path.dirname(first), path.join(location, 'Projects'));
  assert.equal(await fs.readFile(first, 'utf8'), 'one');
  const note = path.join(documents, 'Aladzan Corpora Apps', 'BACA SAYA - PENTING.txt');
  assert.match(await fs.readFile(note, 'utf8'), /Jangan hapus folder backup/);
  await fs.writeFile(note, 'existing note');
  await folder.open();
  assert.deepEqual(opened, [location]);
  assert.equal(await fs.readFile(note, 'utf8'), 'existing note');
  await fs.rm(location, { force: true, recursive: true });
  const restarted = make();
  assert.equal((await restarted.inspect()).state, 'missing');
  await assert.rejects(restarted.open(), /Konfirmasi/);
  await assert.rejects(restarted.save('project', 'new'), /Konfirmasi/);
  await restarted.recreate();
  assert.equal((await restarted.inspect()).state, 'ready');
  assert.deepEqual(await fs.readdir(path.join(location, 'Projects')), []);
  assert.equal(await fs.readFile(note, 'utf8'), 'existing note');
});

test('permission, shell and write failures leave existing backups intact', async t => {
  const { make } = await fixtures(t);
  const folder = make();
  const previous = await folder.save('business', 'previous');
  const denied = Object.assign(new Error('fixture denied'), { code: 'EACCES' });
  const blocked = make({ ...fs, async lstat() { throw denied; } });
  assert.equal((await blocked.inspect()).state, 'inaccessible');
  await assert.rejects(blocked.save('business', 'new'), /izin/);
  const broken = make({ ...fs, async readFile() { throw denied; } });
  await assert.rejects(broken.save('business', 'new'), /fixture denied/);
  assert.deepEqual(await fs.readdir(path.dirname(previous)), [path.basename(previous)]);
  assert.equal(await fs.readFile(previous, 'utf8'), 'previous');
  const { make: shellFixture } = await fixtures(t, { openPath: async () => 'OS error' });
  await assert.rejects(shellFixture().open(), /gagal dibuka/);
});

test('local format restores without a key, preserves local records, and rejects corrupted or tampered files', async t => {
  const { internal } = await fixtures(t);
  const storage = createProjectStorage(internal);
  const active = { ...source, 'acs-legacy/preserved': { raw: 'preserved' } };
  await storage.write(null, JSON.stringify(active));
  const raw = makeLocalBackup(source, randomUUID());
  assert.equal(backupKind(raw), 'business');
  assert.equal(JSON.parse(raw).backupFormatVersion, 2);
  assert.ok(!raw.includes('fixture-secret') && !raw.includes('local-only') && !raw.includes('aiPrompts'));
  assert.ok(raw.includes('data:image/png;base64,AAAA'));
  const restore = createRestore(storage);
  for (const invalid of ['{', JSON.stringify({ ...JSON.parse(raw), checksum: 'wrong' }),
    JSON.stringify({ ...JSON.parse(raw), appId: 'foreign-app' })]) {
    await assert.rejects(restore.preview(invalid));
    assert.equal(await storage.read(), JSON.stringify(active));
  }
  const { checksum: _old, ...altered } = JSON.parse(raw);
  altered.data['projects/test'].refreshToken = 'malicious';
  await assert.rejects(restore.preview(JSON.stringify({ ...altered, checksum: sha256(JSON.stringify(altered)) })), /skema bisnis/);
  const canceled = await restore.preview(raw);
  restore.cancel();
  await assert.rejects(restore.apply(canceled.id), /Tinjau/);
  const preview = await restore.preview(raw);
  await restore.apply(preview.id);
  const actual = JSON.parse(await createProjectStorage(internal).read());
  assert.equal(actual['settings/config'].developerPassword, 'fixture-secret');
  assert.deepEqual(actual['acs-legacy/preserved'], active['acs-legacy/preserved']);
  assert.deepEqual(actual['settings/backup-device'], active['settings/backup-device']);
  assert.ok((await fs.readdir(internal)).some(file => file.startsWith('projects-before-restore-')));
});

test('release HOLD preserves saved automatic settings and queue while local backup and legacy restore work', async t => {
  const { internal, make } = await fixtures(t);
  const storage = createProjectStorage(internal);
  await storage.write(null, JSON.stringify(source));
  const key = newRecoveryKey();
  const legacy = path.join(internal, 'legacy.acsb');
  await fs.writeFile(legacy, encryptBackup({ 'projects/old': { name: 'Legacy' } }, key, randomUUID()));
  const oldSettings = JSON.stringify({ refresh: 'fixture', autoKey: key, driveDirectory: { backupId: 'fixture' }, upload: { id: 'queued' } });
  await fs.writeFile(path.join(internal, 'drive-settings.enc'), oldSettings);
  await fs.writeFile(path.join(internal, 'drive-pending.acsb'), 'preserve queue');
  let selected = legacy;
  const blocked = { get() { assert.fail('HOLD accessed Drive or safeStorage'); } };
  const service = createBackupService({ storage, directory: internal, localDirectory: make(), googleDriveEnabled,
    drive: new Proxy({}, blocked), safeStorage: new Proxy({}, blocked), dialogs: { open: async () => selected }, debounceMs: 1 });
  t.after(() => service.stop());
  assert.equal(googleDriveEnabled, false);
  await service.initialize();
  service.changed();
  for (const action of ['connect', 'disconnect', 'listDrive', 'backupDrive', 'pickDirectory', 'previewDrive', 'automatic']) {
    await assert.rejects(service[action](key, key), /dinonaktifkan/);
  }
  const full = await service.exportLocal();
  assert.equal(backupKind(await fs.readFile(full, 'utf8')), 'business');
  assert.deepEqual(await service.previewFile(), { kind: 'encrypted' });
  await assert.rejects(service.unlockFile(newRecoveryKey()), /salah/);
  const legacyPreview = await service.unlockFile(key);
  await service.restore(legacyPreview.id);
  assert.equal(JSON.parse(await storage.read())['projects/old'].name, 'Legacy');
  selected = full;
  await service.restore((await service.previewFile()).id);
  assert.equal(JSON.parse(await storage.read())['projects/test'].name, 'Project');
  selected = null;
  assert.equal(await service.previewFile(), null);
  assert.equal(await fs.readFile(path.join(internal, 'drive-settings.enc'), 'utf8'), oldSettings);
  assert.equal(await fs.readFile(path.join(internal, 'drive-pending.acsb'), 'utf8'), 'preserve queue');
});

test('project export preserves media and metadata without a key and imports old JSON', async t => {
  const { internal, make } = await fixtures(t);
  const content = await fs.readFile(path.join(__dirname, '../src/lib/projectBackup.ts'), 'utf8');
  const code = ts.transpileModule(content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const projectModule = { exports: {} };
  new Function('exports', 'crypto', code)(projectModule.exports, webcrypto);
  const { makeProjectBackup, parseProjectBackup } = projectModule.exports;
  const project = await makeProjectBackup(source['projects/test'], 'fixture-device');
  assert.doesNotMatch(JSON.stringify(project), /fixture-secret/);
  let selected;
  const service = createBackupService({ directory: internal, googleDriveEnabled, localDirectory: make(), dialogs: { open: async () => selected } });
  selected = await service.exportProject(JSON.stringify(project));
  assert.equal(path.basename(path.dirname(selected)), 'Projects');
  const file = await service.previewFile();
  assert.equal(file.kind, 'project');
  assert.equal((await parseProjectBackup(file.raw))[0].media, source['projects/test'].media);
  await assert.rejects(parseProjectBackup(JSON.stringify({ ...project, name: 'tampered' })), /Checksum/);
  assert.equal((await parseProjectBackup('{"name":"Legacy project"}'))[0].name, 'Legacy project');
});
