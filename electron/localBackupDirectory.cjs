const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { sha256, maxBackupBytes } = require('./businessBackup.cjs');

const warning = 'Jangan hapus folder backup. Menghapus folder ini dapat menyebabkan kehilangan cadangan data Anda.';

function createLocalBackupDirectory({ documents, internal, openPath, io = fs }) {
  const parent = path.join(documents, 'Aladzan Corpora Apps');
  const product = path.join(parent, 'ALCO Creative System');
  const location = path.join(product, 'Backups');
  const paths = { project: path.join(location, 'Projects'), business: path.join(location, 'Full Backup') };
  const marker = path.join(internal, 'local-backup-directory-initialized');
  const directories = [parent, product, location, paths.project, paths.business];

  async function exists(dir) {
    try {
      const entry = await io.lstat(dir);
      if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error('Lokasi backup harus berupa direktori biasa.');
      return true;
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  }

  async function inspect() {
    try {
      const initialized = await exists(marker);
      await io.stat(documents);
      for (const dir of directories) {
        if (!await exists(dir)) return { location, state: initialized ? 'missing' : 'first' };
      }
      await io.access(location, fs.constants.R_OK);
      for (const dir of Object.values(paths)) await io.access(dir, fs.constants.R_OK | fs.constants.W_OK);
      return { location, state: 'ready' };
    } catch {
      return { location, state: 'inaccessible' };
    }
  }

  async function prepare(recreate = false) {
    const { state } = await inspect();
    if (state === 'inaccessible') throw new Error('Lokasi backup tidak dapat diakses. Periksa izin atau kondisi penyimpanan.');
    if (state === 'missing' && recreate !== true) {
      throw new Error('Folder backup hilang. Konfirmasi pembuatan ulang di Backup Bisnis.');
    }
    if (state !== 'ready') {
      for (const dir of directories) {
        try { await io.mkdir(dir); } catch (error) { if (error.code !== 'EEXIST') throw error; }
        if (!await exists(dir)) throw new Error('Direktori backup tidak dapat disiapkan.');
      }
    }
    const note = path.join(parent, 'BACA SAYA - PENTING.txt');
    try {
      await io.writeFile(note, warning + '\r\n\r\nBackup baru tidak terenkripsi. Simpan salinan di tempat aman.\r\n' +
        'Membuat ulang folder tidak mengembalikan file backup lama.\r\n', { flag: 'wx' });
    } catch (error) { if (error.code !== 'EEXIST') throw error; }
    await io.mkdir(marker, { recursive: true });
    return location;
  }

  return {
    inspect,
    recreate: () => prepare(true),
    async open() {
      const result = await openPath(await prepare());
      if (result) throw new Error('Lokasi backup gagal dibuka.');
    },
    async save(kind, raw) {
      if (!Object.hasOwn(paths, kind) || typeof raw !== 'string' || Buffer.byteLength(raw) > maxBackupBytes) {
        throw new Error('Jenis atau ukuran backup ACS tidak valid.');
      }
      await prepare();
      const name = 'ACS-' + (kind === 'project' ? 'Project' : 'Business') + '-' +
        new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID() + (kind === 'project' ? '.json' : '.acsb');
      const file = path.join(paths[kind], name);
      const handle = await io.open(file, 'wx', 0o600);
      try {
        await handle.writeFile(raw, 'utf8');
        await handle.sync();
        if (sha256(await io.readFile(file)) !== sha256(raw)) throw new Error('Ekspor backup gagal diverifikasi.');
      } catch (error) {
        await handle.close().catch(() => {});
        await io.rm(file, { force: true }).catch(() => {});
        throw error;
      }
      await handle.close();
      return file;
    }
  };
}

module.exports = { createLocalBackupDirectory };
