const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { test } = require('node:test');
const { createProjectOutput, registerProjectOutput } = require('../electron/projectOutput.cjs');

const id = '12345678-1234-4234-8234-123456789abc';
const project = { name: 'Paket Parenting', ecosystemProjectId: id };
const marker = '.alco-project.json';

async function fixture(t) {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'alco-output-test-'));
  t.after(() => fs.rm(temporary, { recursive: true, force: true }));
  const documents = path.join(await fs.realpath(temporary), 'Redirected Documents');
  await fs.mkdir(documents);
  return { documents, root: path.join(documents, 'Aladzan Corpora Apps', 'Projects') };
}

function inNewProcess(modulePath, documents, project) {
  return JSON.parse(execFileSync(process.execPath, ['-e', `
    const [modulePath, documents, input] = process.argv.slice(1);
    require(modulePath).createProjectOutput({ documents: () => documents })(JSON.parse(input))
      .then(result => console.log(JSON.stringify(result)))
      .catch(error => { console.error(error.message); process.exitCode = 1; });
  `, modulePath, documents, JSON.stringify(project)], { encoding: 'utf8' }));
}

test('finds the same marker after restart and rename, with independent same-name projects', async t => {
  const { documents, root } = await fixture(t);
  const localModule = require.resolve('../electron/projectOutput.cjs');
  const first = inNewProcess(localModule, documents, project);
  const otherModule = process.env.ALCO_OTHER_OUTPUT_RESOLVER || localModule;
  const second = inNewProcess(otherModule, documents, {
    ...project, name: 'Nama berubah', projectOutputBinding: first.binding,
  });
  assert.deepEqual(second, first);
  assert.deepEqual(await fs.readdir(first.location), [marker]);
  const sameName = inNewProcess(otherModule, documents, {
    ...project, ecosystemProjectId: '22345678-1234-4234-8234-123456789abc',
  });
  assert.notEqual(sameName.location, first.location);
  assert.equal((await fs.readdir(root)).length, 2);
  const resolve = createProjectOutput({ documents: () => documents });
  for (const category of ['Produk', 'Media Iklan', 'Media Konten']) {
    const result = await resolve(project, { category });
    assert.equal(result.location, path.join(first.location, category));
  }
  assert.equal(JSON.parse(await fs.readFile(path.join(first.location, marker), 'utf8')).ecosystemProjectId, id);
});

test('concurrent resolutions cannot create two folders for the same ID', async t => {
  const { documents, root } = await fixture(t);
  const resolve = createProjectOutput({ documents: () => documents });
  const [first, second] = await Promise.all([resolve(project), resolve({ ...project, name: 'Label lain' })]);
  assert.deepEqual(second, first);
  assert.deepEqual(await fs.readdir(root), [first.binding]);
});

test('holds duplicate and damaged markers, missing bindings, traversal, and redirects outside root', async t => {
  const { documents, root } = await fixture(t);
  const resolve = createProjectOutput({ documents: () => documents });
  await assert.rejects(resolve(project, { category: '../Backup' }), /HOLD/);
  await assert.rejects(resolve({ ...project, projectOutputBinding: '..\\keluar' }), /HOLD/);
  await assert.rejects(fs.stat(root), { code: 'ENOENT' });
  const first = await resolve(project);
  const bound = { ...project, projectOutputBinding: first.binding };
  const duplicate = path.join(root, 'Salinan');
  await fs.mkdir(duplicate);
  await fs.copyFile(path.join(first.location, marker), path.join(duplicate, marker));
  await assert.rejects(resolve(bound), /Lebih dari satu/);
  await fs.unlink(path.join(duplicate, marker));
  await fs.rmdir(duplicate);
  const outside = path.join(documents, 'outside');
  await fs.mkdir(outside);
  const category = path.join(first.location, 'Produk');
  await fs.symlink(outside, category, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(resolve(bound, { category: 'Produk' }), /dialihkan/);
  assert.deepEqual(await fs.readdir(outside), []);
  await fs.writeFile(path.join(first.location, marker), '{');
  await assert.rejects(resolve(bound), /Marker proyek rusak/);
  await fs.rename(first.location, path.join(documents, 'moved'));
  await assert.rejects(resolve(bound), /tidak ditemukan/);
  assert.deepEqual(await fs.readdir(root), []);
});

test('reports permission and disk failures without publishing a false success', async t => {
  const { documents, root } = await fixture(t);
  const resolve = createProjectOutput({ documents: () => documents });
  const first = await resolve(project);
  for (const code of ['EACCES', 'ENOSPC']) {
    const io = { ...fs, link: async () => { throw Object.assign(new Error(code), { code }); } };
    const failing = createProjectOutput({ documents: () => documents, io });
    await assert.rejects(failing({
      name: 'Gagal', ecosystemProjectId: '32345678-1234-4234-8234-123456789abc',
    }), { code });
    assert.deepEqual(await fs.readdir(root), [first.binding]);
  }
});

test('IPC authorizes sender, reads persisted identity, and opens only a verified binding', async () => {
  let handle;
  const trusted = {};
  const calls = [];
  const bound = { ...project, projectOutputBinding: 'Paket Parenting' };
  registerProjectOutput({
    ipcMain: { handle: (_channel, handler) => { handle = handler; } }, channel: 'test',
    authorize: event => { if (event !== trusted) throw new Error('sender denied'); },
    readProject: async id => ({ local: bound, unbound: project })[id],
    resolve: async (row, options) => { calls.push([row, options]); return { location: 'fixture', binding: bound.projectOutputBinding }; },
    openPath: async location => { calls.push(location); return ''; },
  });
  await assert.rejects(handle({}, 'local', 'resolve'), /sender denied/);
  await assert.rejects(handle(trusted, '../../local', 'resolve'), /Permintaan/);
  await assert.rejects(handle(trusted, 'local', 'resolve', 'C:\\arbitrary'), /Permintaan/);
  await assert.rejects(handle(trusted, 'missing', 'resolve'), /tidak ditemukan/);
  await assert.rejects(handle(trusted, 'unbound', 'open'), /belum tersimpan/);
  assert.deepEqual(calls, []);
  await handle(trusted, 'local', 'open');
  assert.deepEqual(calls, [[bound, { category: undefined, openOnly: true }], 'fixture']);
});
