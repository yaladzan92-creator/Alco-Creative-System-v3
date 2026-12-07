const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function validate(raw) {
  const data = JSON.parse(raw);
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.entries(data).some(([key, value]) =>
        !key.includes('/') || !value || typeof value !== 'object' || Array.isArray(value))) {
    throw new Error('Format database proyek tidak valid.');
  }
}

function createProjectStorage(directory, io = fs) {
  const active = path.join(directory, 'projects-v1.json');
  let pending = Promise.resolve();

  function enqueue(operation) {
    const result = pending.then(operation);
    pending = result.catch(() => {});
    return result;
  }

  async function read() {
    let raw;
    try {
      raw = await io.readFile(active, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    validate(raw);
    return raw;
  }

  async function atomicWrite(target, raw, verify = true) {
    const temporary = target + '.' + randomUUID() + '.tmp';
    let renamed = false;
    try {
      const file = await io.open(temporary, 'wx', 0o600);
      try {
        await file.writeFile(raw, 'utf8');
        await file.sync();
      } finally {
        await file.close();
      }
      if (await io.readFile(temporary, 'utf8') !== raw) throw new Error('Verifikasi file sementara gagal.');
      await io.rename(temporary, target);
      renamed = true;
      if (verify && await io.readFile(target, 'utf8') !== raw) throw new Error('Verifikasi file tersimpan gagal.');
    } catch (error) {
      if (renamed) {
        const failure = new Error('Verifikasi setelah penggantian file gagal.', { cause: error });
        failure.replaced = true;
        throw failure;
      }
      throw error;
    } finally {
      if (!renamed) await io.rm(temporary, { force: true }).catch(() => {});
    }
  }

  return {
    read: () => enqueue(read),
    flush: () => pending,
    write: (expected, raw, snapshot = false) => enqueue(async () => {
      if (typeof raw !== 'string' || (expected !== null && typeof expected !== 'string')) {
        throw new Error('Permintaan penyimpanan tidak valid.');
      }
      validate(raw);
      const previous = await read();
      if (previous !== expected) throw new Error('Data berubah. Muat ulang sebelum mencoba lagi.');
      await io.mkdir(directory, { recursive: true });
      if (snapshot && previous !== null) {
        await atomicWrite(path.join(directory, 'projects-before-restore-' + randomUUID() + '.json'), previous);
      }
      try {
        await atomicWrite(active, raw);
      } catch (error) {
        if (error.replaced) {
          try {
            if (previous === null) await io.rm(active);
            else await atomicWrite(active, previous);
            if (await read() !== previous) throw new Error('Rollback tidak terverifikasi.');
          } catch {
            throw new Error('Penyimpanan dan rollback gagal. Periksa snapshot sebelum mencoba lagi.');
          }
          throw new Error('Penyimpanan gagal. Data sebelumnya berhasil dipulihkan.');
        }
        throw error;
      }
    })
  };
}

module.exports = { createProjectStorage };
