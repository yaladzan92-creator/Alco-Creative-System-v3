const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const vm = require('node:vm');
const ts = require('typescript');
const { createProjectStorage } = require('../electron/projectStorage.cjs');

function memoryStorage(entries = []) {
  const values = new Map(entries);
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

async function renderer(localStorage, sessionStorage, acsStorage) {
  const input = await fs.readFile(path.join(__dirname, '../src/lib/firebase.ts'), 'utf8');
  const { outputText } = ts.transpileModule(input, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  const errors = [];
  vm.runInNewContext(outputText, {
    exports, localStorage, sessionStorage, window: { acsStorage }, crypto: webcrypto,
    require: () => ({ toast: { error: (...args) => errors.push(args) } }),
  });
  return { api: exports, errors };
}

const dbKey = 'alco_local_db';
const legacy = JSON.stringify({ 'projects/legacy': { name: 'Lama', image: 'data:image/png;base64,AAAA' } });

test('renderer migration is idempotent, keeps browser source and reopens with another origin', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'acs-renderer-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const local = memoryStorage([[dbKey, legacy]]);
  const { api } = await renderer(local, memoryStorage(), createProjectStorage(dir));
  const ref = api.doc(api.db, 'projects', 'legacy');
  assert.equal((await api.getDoc(ref)).data().image, 'data:image/png;base64,AAAA');
  await Promise.all([api.updateDoc(ref, { a: true }), api.updateDoc(ref, { b: true })]);
  const reopened = (await renderer(memoryStorage(), memoryStorage(), createProjectStorage(dir))).api;
  const record = (await reopened.getDoc(ref)).data();
  assert.equal(record.a, true);
  assert.equal(record.b, true);
  assert.equal(local.getItem(dbKey), legacy);
});

test('web quota rejects import and keeps active content intact', async () => {
  const local = memoryStorage([[dbKey, legacy]]);
  const write = local.setItem;
  local.setItem = (key, value) => {
    if (key === dbKey) throw new Error('Quota exceeded');
    write(key, value);
  };
  const { api, errors } = await renderer(local, memoryStorage());
  await assert.rejects(api.restoreProjectCopies([{ name: 'Impor' }]), /Quota exceeded/);
  assert.equal(local.getItem(dbKey), legacy);
  assert.equal(local.getItem('alco_local_db_before_restore'), legacy);
  assert.equal(errors.length, 1);
});

test('web restores copies as a single write and preserves legacy media', async () => {
  const local = memoryStorage([[dbKey, legacy]]);
  const { api } = await renderer(local, memoryStorage());
  await api.restoreProjectCopies([{ name: 'Satu' }, { name: 'Dua' }]);
  const projects = JSON.parse(local.getItem(dbKey));
  assert.equal(Object.keys(projects).length, 3);
  assert.equal(projects['projects/legacy'].image, 'data:image/png;base64,AAAA');
  assert.equal(local.getItem('alco_local_db_before_restore'), legacy);
});

test('portable backup verifies checksum and version while accepting legacy JSON', async () => {
  const input = await fs.readFile(path.join(__dirname, '../src/lib/projectBackup.ts'), 'utf8');
  const { outputText } = ts.transpileModule(input, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, crypto: webcrypto, TextEncoder });
  const project = { name: 'Lama', image: 'data:image/png;base64,AAAA' };
  const backup = await exports.makeProjectBackup(project, 'pseudonymous-device');
  for (const candidate of [project, [project], backup]) {
    const restored = await exports.parseProjectBackup(JSON.stringify(candidate));
    assert.equal(JSON.stringify(restored), JSON.stringify([project]));
  }
  await assert.rejects(exports.parseProjectBackup(JSON.stringify({ ...backup, name: 'Changed' })), /Checksum/);
  backup._acsBackup.backupFormatVersion++;
  await assert.rejects(exports.parseProjectBackup(JSON.stringify(backup)), /Versi/);
  await assert.rejects(exports.parseProjectBackup('broken'));
});
