const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createProjectStorage } = require('../electron/projectStorage.cjs');

const old = JSON.stringify({ 'projects/old': { name: 'Lama', image: 'data:image/png;base64,AAAA' } });
const next = JSON.stringify({ ...JSON.parse(old), 'projects/new': { name: 'Baru' } });

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'acs-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return { dir, active: path.join(dir, 'projects-v1.json'), storage: createProjectStorage(dir) };
}

test('legacy initialization preserves payload across restart and rejects repeated initialization', async t => {
  const { dir, storage } = await fixture(t);
  assert.equal(await storage.read(), null);
  await storage.write(null, old);
  const restarted = createProjectStorage(dir);
  await assert.rejects(restarted.write(null, next), /Data berubah/);
  assert.equal(await restarted.read(), old);
});

test('queues competing writes, stores snapshot on restore and reopens complete data', async t => {
  const { dir, storage } = await fixture(t);
  await storage.write(null, old);
  const results = await Promise.allSettled([
    storage.write(old, next, true),
    storage.write(old, '{}'),
  ]);
  assert.deepEqual(results.map(result => result.status), ['fulfilled', 'rejected']);
  const snapshot = (await fs.readdir(dir)).find(name => name.startsWith('projects-before-restore-'));
  assert.equal(await fs.readFile(path.join(dir, snapshot), 'utf8'), old);
  assert.equal(await createProjectStorage(dir).read(), next);
});

test('invalid JSON cannot replace active data and corrupt active data is preserved', async t => {
  const { active, storage } = await fixture(t);
  await storage.write(null, old);
  await assert.rejects(storage.write(old, '{'));
  assert.equal(await storage.read(), old);
  await fs.writeFile(active, 'broken');
  await assert.rejects(storage.read());
  await assert.rejects(storage.write(null, next));
  assert.equal(await fs.readFile(active, 'utf8'), 'broken');
});

test('rename failure leaves prior active data and cleans temporary file', async t => {
  const { dir, storage } = await fixture(t);
  await storage.write(null, old);
  const failing = createProjectStorage(dir, { ...fs, rename: async () => { throw new Error('EACCES'); } });
  await assert.rejects(failing.write(old, next), /EACCES/);
  assert.deepEqual(await fs.readdir(dir), ['projects-v1.json']);
  assert.equal(await storage.read(), old);
});

test('post-rename verification failure rolls back to verified prior state', async t => {
  const { dir, active, storage } = await fixture(t);
  await storage.write(null, old);
  let failRead = false;
  const failing = createProjectStorage(dir, {
    ...fs,
    async rename(from, to) {
      await fs.rename(from, to);
      failRead = to === active && await fs.readFile(to, 'utf8') === next;
    },
    async readFile(file, encoding) {
      if (file === active && failRead) {
        failRead = false;
        throw new Error('Injected read failure');
      }
      return fs.readFile(file, encoding);
    },
  });
  await assert.rejects(failing.write(old, next, true), /berhasil dipulihkan/);
  assert.equal(await storage.read(), old);
});
