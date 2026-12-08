const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const {
  maxBackupBytes, newRecoveryKey, recoveryKey, sha256, fingerprint, projectBusinessRecords,
  assertNonempty, encryptBackup, makeLocalBackup, backupKind, stripLocalSecrets, createRestore
} = require('./businessBackup.cjs');

function createQueue() {
  let pending = Promise.resolve();
  return operation => {
    const result = pending.then(operation);
    pending = result.catch(() => {});
    return result;
  };
}

function createBackupService({ storage, directory, safeStorage, drive, dialogs, localDirectory, googleDriveEnabled = true,
  debounceMs = 30_000, retryMs = 15_000,
  verifyMs = 15 * 60_000 }) {
  const settingsFile = path.join(directory, 'drive-settings.enc');
  const pendingFile = path.join(directory, 'drive-pending.acsb');
  const deviceFile = path.join(directory, 'backup-device-id');
  const restore = createRestore(storage);
  let selectedArchive;
  let settings = {};
  let verifiedLast;
  let verifiedUntil = 0;
  let loadError;
  let timer;
  let retries = 0;
  let stopped = false;
  let errorMessage = null;
  let folderSelection;
  let deviceIdRequest;
  const enqueue = createQueue();
  const local = createQueue();

  function secureAvailable() {
    return safeStorage.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend?.() !== 'basic_text';
  }

  async function atomicReplace(file, bytes) {
    await fs.mkdir(directory, { recursive: true });
    const temp = file + '.' + randomUUID() + '.tmp';
    try {
      const handle = await fs.open(temp, 'wx', 0o600);
      try {
        await handle.writeFile(bytes);
        await handle.sync();
      } finally {
        await handle.close();
      }
      if (!(await fs.readFile(temp)).equals(bytes)) throw new Error('Verifikasi berkas backup lokal gagal.');
      await fs.rename(temp, file);
    } finally {
      await fs.rm(temp, { force: true }).catch(() => {});
    }
  }

  async function setSettings(next) {
    if (!secureAvailable()) throw new Error('Penyimpanan aman sistem operasi belum tersedia.');
    await atomicReplace(settingsFile, safeStorage.encryptString(JSON.stringify(next)));
    settings = next;
  }

  async function loadDeviceId() {
    try {
      const id = (await fs.readFile(deviceFile, 'utf8')).trim();
      if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) return id;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const id = randomUUID();
    await atomicReplace(deviceFile, Buffer.from(id));
    return id;
  }

  function deviceId() {
    deviceIdRequest ??= loadDeviceId().catch(error => {
      deviceIdRequest = undefined;
      throw error;
    });
    return deviceIdRequest;
  }

  async function readBackupFile(file) {
    const handle = await fs.open(file, 'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > maxBackupBytes) throw new Error('Ukuran berkas backup melebihi batas ACS.');
      const bytes = Buffer.alloc(stat.size);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(bytes, { offset, length: bytes.length - offset, position: offset });
        if (!bytesRead) throw new Error('Berkas backup berubah saat dibaca.');
        offset += bytesRead;
      }
      if ((await handle.stat()).size !== stat.size) throw new Error('Berkas backup berubah saat dibaca.');
      return bytes.toString('utf8');
    } finally {
      await handle.close();
    }
  }

  async function createExport(key) {
    return encryptBackup(projectBusinessRecords(await storage.read()), key, await deviceId());
  }

  function requireDrive() {
    if (!googleDriveEnabled) throw new Error('Google Drive dinonaktifkan pada rilis ini.');
  }

  function mustBeConnected() {
    requireDrive();
    if (loadError) throw new Error(loadError);
    if (!settings.refresh) throw new Error('Sambungkan akun Google Drive terlebih dahulu.');
    return settings.refresh;
  }

  function mustHaveDirectory() {
    if (!settings.driveDirectory) throw new Error('Tetapkan folder Backups ACS sebelum mengirim backup Drive.');
    return settings.driveDirectory;
  }

  function isLastVerified() {
    return Boolean(settings.last && settings.last === verifiedLast && settings.last.folderId === settings.driveDirectory?.backupId &&
      Date.now() < verifiedUntil);
  }

  function markLastVerified() {
    verifiedLast = settings.last;
    verifiedUntil = Date.now() + verifyMs;
  }

  async function finishUpload(refresh) {
    const { id, name, hash, digest } = settings.upload;
    let mapping = settings.upload.mapping;
    const raw = await readBackupFile(pendingFile);
    if (sha256(raw) !== hash) throw new Error('Berkas antrean Drive rusak. Hubungkan ulang Drive untuk mengatur ulang antrean.');
    if (!mapping) {
      // A pre-standard retry may already exist in My Drive. Verify it without moving it.
      try { await drive.verify(refresh, id, hash); }
      catch (error) {
        if (error.status !== 404) throw error;
        mapping = mustHaveDirectory();
        await setSettings({ ...settings, upload: { ...settings.upload, mapping } });
      }
    }
    if (mapping) await drive.upload(refresh, id, name, raw, mapping);
    const last = { id, name, hash, digest, folderId: mapping?.backupId, completedAt: new Date().toISOString() };
    await setSettings({ ...settings, upload: undefined, last });
    if (mapping) markLastVerified();
    await fs.rm(pendingFile, { force: true }).catch(() => {});
    return last;
  }

  async function uploadBackup(key, automatic) {
    errorMessage = null;
    recoveryKey(key);
    const refresh = mustBeConnected();
    const mapping = mustHaveDirectory();
    await drive.validateDirectory(refresh, mapping, true);
    if (settings.upload) await finishUpload(refresh);
    const data = projectBusinessRecords(await storage.read());
    assertNonempty(data);
    const digest = fingerprint(data, key);
    if (settings.last?.digest === digest && settings.last.folderId === mapping.backupId) {
      if (automatic && isLastVerified()) return settings.last;
      verifiedLast = undefined;
      try {
        await drive.verify(refresh, settings.last.id, settings.last.hash, mapping);
        markLastVerified();
        return settings.last;
      } catch (error) {
        if (error.status !== 404) throw error;
        if (automatic && error.reason !== 'trashed') {
          throw new Error('Backup terakhir tidak tersedia atau aksesnya berubah. Periksa di Drive, lalu gunakan Backup ke Drive untuk membuat pengganti.');
        }
      }
    }
    const raw = encryptBackup(data, key, await deviceId());
    const { backupId, createdAt } = JSON.parse(raw);
    const id = await drive.allocate(refresh);
    const name = 'ACS-Business-' + createdAt.replace(/[:.]/g, '-') + '-' + backupId + '.acsb';
    await atomicReplace(pendingFile, Buffer.from(raw));
    await setSettings({ ...settings, upload: { id, name, hash: sha256(raw), digest, mapping } });
    return finishUpload(refresh);
  }

  function schedule(delay = debounceMs) {
    if (!googleDriveEnabled || stopped || !settings.autoKey || !settings.refresh || !settings.driveDirectory || !drive.configured) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      void enqueue(async () => {
        if (stopped || !settings.autoKey || !settings.refresh) return;
        try {
          await uploadBackup(settings.autoKey, true);
          retries = 0;
          schedule(Math.max(1, verifiedUntil - Date.now()));
        } catch (error) {
          verifiedLast = undefined;
          errorMessage = error.message;
          if (error.retryable) schedule(Math.min(retryMs * 2 ** Math.min(retries++, 6), 15 * 60_000));
        }
      });
    }, delay);
    timer.unref();
  }

  const initialize = () => enqueue(async () => {
    if (!googleDriveEnabled) return;
    try {
      const bytes = await fs.readFile(settingsFile);
      if (!secureAvailable()) throw new Error();
      settings = JSON.parse(safeStorage.decryptString(bytes));
      schedule();
    } catch (error) {
      if (error.code !== 'ENOENT') loadError = 'Pengaturan Drive tidak dapat dibuka. Putuskan dan sambungkan kembali Google Drive.';
    }
  });

  return {
    initialize,
    changed() {
      const delay = verifiedLast ? Math.min(debounceMs, Math.max(1, verifiedUntil - Date.now())) : debounceMs;
      schedule(delay);
    },
    stop() { stopped = true; clearTimeout(timer); },
    status() {
      if (!googleDriveEnabled) return { googleDriveEnabled: false };
      return { googleDriveEnabled: true, configured: drive.configured, secure: secureAvailable(), connected: Boolean(settings.refresh),
        automatic: Boolean(settings.autoKey && settings.driveDirectory), directoryConfigured: Boolean(settings.driveDirectory),
        lastAt: isLastVerified() ? settings.last.completedAt : undefined,
        lastUnconfirmed: Boolean(settings.last) && !isLastVerified(), error: loadError || errorMessage };
    },
    newKey: newRecoveryKey,
    connect: () => enqueue(async () => {
      requireDrive();
      if (settings.refresh) throw new Error('Putuskan akun Drive yang aktif sebelum menyambungkan akun lain.');
      if (!secureAvailable()) throw new Error('Penyimpanan aman sistem operasi belum tersedia.');
      const refresh = await drive.authorize();
      await setSettings({ refresh });
      errorMessage = loadError = undefined;
    }),
    disconnect: () => enqueue(async () => {
      requireDrive();
      clearTimeout(timer);
      await fs.rm(settingsFile, { force: true });
      settings = {};
      folderSelection = undefined;
      loadError = errorMessage = null;
      retries = 0;
      await local(() => restore.cancel());
      drive.disconnect();
      await fs.rm(pendingFile, { force: true }).catch(() => {});
    }),
    pickDirectory: () => enqueue(async () => {
      folderSelection = undefined;
      const refresh = mustBeConnected();
      const accountId = await drive.getAccountId(refresh);
      const picked = await drive.pickFolder();
      if (await drive.getAccountId(picked.refresh) !== accountId) {
        throw new Error('Pilih folder menggunakan akun Google Drive yang sedang terhubung.');
      }
      const plan = await drive.planFromSelection(picked.refresh, picked.id);
      const journal = settings.directoryProvision;
      if (journal && (journal.rootId !== plan.rootId || journal.accountId !== accountId)) {
        throw new Error('Lanjutkan pembuatan folder yang tertunda pada induk yang sama.');
      }
      if (settings.upload?.mapping && settings.upload.mapping.backupId !== plan.backupId) {
        throw new Error('Selesaikan antrean backup pada folder yang terikat sebelum mengganti folder.');
      }
      folderSelection = { plan, accountId, refresh: picked.refresh, expires: Date.now() + 5 * 60_000 };
      return { needsCreation: !plan.backupId };
    }),
    confirmDirectory: allowCreate => enqueue(async () => {
      requireDrive();
      const selection = folderSelection;
      if (!selection || selection.expires <= Date.now()) throw new Error('Pilih ulang folder induk Drive.');
      const { plan, accountId, refresh } = selection;
      const current = await drive.planDirectory(refresh, plan.rootId);
      const journal = settings.directoryProvision || { rootId: plan.rootId, accountId };
      if (journal.fixedProductId && current.productId !== journal.fixedProductId) {
        throw new Error('Folder produk dari antrean pembuatan tidak lagi terlihat. Periksa aksesnya melalui Picker.');
      }
      for (const key of ['productId', 'backupId']) {
        if ((plan[key] && current[key] !== plan[key]) ||
            (current[key] && ((journal[key] && current[key] !== journal[key]) ||
            (!plan[key] && current[key] !== journal[key])))) {
          throw new Error('Folder berubah setelah dipilih. Periksa struktur di My Drive.');
        }
      }
      if (!current.backupId && allowCreate !== true) throw new Error('Konfirmasi pembuatan folder diperlukan.');
      if (await drive.getAccountId(refresh) !== accountId) throw new Error('Akun Drive berubah. Pilih ulang folder.');
      // Persist the selected account grant and each reservation before a network write.
      if (!current.backupId) {
        await setSettings({ ...settings, refresh, directoryProvision: {
          ...journal, fixedProductId: journal.productId ? undefined : current.productId
        } });
      }
      if (!current.productId) {
        const id = journal.productId || await drive.allocate(refresh);
        await setSettings({ ...settings, directoryProvision: { ...journal, productId: id } });
        current.productId = await drive.createChild(refresh, current.rootId, 'ALCO Creative System', 'product', id);
      }
      const checked = await drive.planDirectory(refresh, current.rootId);
      if (checked.productId !== current.productId || (current.backupId && checked.backupId !== current.backupId) ||
          (!current.backupId && checked.backupId && checked.backupId !== settings.directoryProvision.backupId)) {
        throw new Error('Folder berubah selama pengaturan. Periksa struktur di My Drive.');
      }
      let id = checked.backupId;
      if (!id) {
        id = settings.directoryProvision.backupId || await drive.allocate(refresh);
        await setSettings({ ...settings, directoryProvision: { ...settings.directoryProvision, backupId: id } });
        await drive.createChild(refresh, checked.productId, 'Backups', 'backups', id);
      }
      const mapping = await drive.bindDirectory(refresh, id);
      if (mapping.accountId !== accountId || mapping.rootId !== current.rootId || mapping.productId !== current.productId) {
        throw new Error('Pemetaan folder berubah. Periksa struktur di My Drive.');
      }
      await setSettings({ ...settings, refresh, driveDirectory: mapping, directoryProvision: undefined });
      folderSelection = undefined;
      errorMessage = null;
      retries = 0;
      schedule();
    }),
    cancelDirectory: () => enqueue(async () => { requireDrive(); folderSelection = undefined; }),
    bindDirectory: id => enqueue(async () => {
      requireDrive();
      if (settings.directoryProvision) throw new Error('Lanjutkan pengaturan folder melalui Google Picker.');
      const folderId = typeof id === 'string' ? id.trim() : '';
      if (settings.upload?.mapping && settings.upload.mapping.backupId !== folderId) {
        throw new Error('Selesaikan antrean backup pada folder yang terikat sebelum mengganti folder.');
      }
      const mapping = await drive.bindDirectory(mustBeConnected(), folderId);
      await setSettings({ ...settings, driveDirectory: mapping });
      errorMessage = null;
      retries = 0;
      schedule();
    }),
    automatic: (enabled, key) => enqueue(async () => {
      mustBeConnected();
      if (enabled) {
        mustHaveDirectory();
        recoveryKey(key);
      }
      await setSettings({ ...settings, autoKey: enabled ? key.trim() : undefined });
      retries = 0;
      errorMessage = null;
      clearTimeout(timer);
      if (enabled) schedule();
    }),
    exportFile: key => local(async () => {
      const raw = await createExport(key);
      const file = await dialogs.save('ACS-Business-' + new Date().toISOString().slice(0, 10) + '.acsb');
      if (!file) return false;
      const handle = await fs.open(file, 'wx', 0o600);
      try {
        await handle.writeFile(raw, 'utf8');
        await handle.sync();
        if (sha256(await readBackupFile(file)) !== sha256(raw)) throw new Error('Ekspor backup gagal diverifikasi.');
      } catch (error) {
        await handle.close();
        await fs.rm(file, { force: true }).catch(() => {});
        throw error;
      }
      await handle.close();
      return true;
    }),
    locationStatus: () => local(() => localDirectory.inspect()),
    recreateLocation: () => local(() => localDirectory.recreate()),
    openLocation: () => local(() => localDirectory.open()),
    exportLocal: () => local(async () => {
      const raw = makeLocalBackup(projectBusinessRecords(await storage.read(), true), await deviceId());
      return localDirectory.save('business', raw);
    }),
    exportProject: raw => local(async () => {
      if (backupKind(raw) !== 'project') throw new Error('Berkas proyek ACS tidak valid.');
      const { _acsBackup: header, ...data } = JSON.parse(raw);
      if (typeof data.name !== 'string' || !data.name.trim() ||
          header?.appId !== 'com.alco.creative.system' || header.schemaVersion !== 1 || header.backupFormatVersion !== 1 ||
          header.checksum !== sha256(JSON.stringify(data)) || JSON.stringify(stripLocalSecrets(data)) !== JSON.stringify(data)) {
        throw new Error('Metadata, checksum, atau isi backup proyek tidak valid.');
      }
      return localDirectory.save('project', raw);
    }),
    backupDrive: key => enqueue(async () => {
      requireDrive();
      try {
        const selectedKey = key || settings.autoKey;
        try { await uploadBackup(selectedKey, false); }
        catch (error) {
          verifiedLast = undefined;
          if (!error.retryable) throw error;
          await delay(Math.min(retryMs, 1_000));
          await uploadBackup(selectedKey, false);
        }
        schedule(Math.max(1, verifiedUntil - Date.now()));
        return settings.last;
      }
      catch (error) { verifiedLast = undefined; errorMessage = error.message; if (error.retryable) schedule(retryMs); throw error; }
    }),
    listDrive: legacy => enqueue(() => {
      const refresh = mustBeConnected();
      return drive.list(refresh, legacy === true ? undefined : mustHaveDirectory());
    }),
    previewFile: key => local(async () => {
      restore.cancel();
      selectedArchive = undefined;
      const file = await dialogs.open();
      if (!file) return null;
      const raw = await readBackupFile(file);
      const kind = backupKind(raw);
      if (kind === 'project') return { kind, raw };
      if (kind === 'encrypted' && key === undefined) {
        selectedArchive = { raw, expires: Date.now() + 5 * 60_000 };
        return { kind };
      }
      return restore.preview(raw, key);
    }),
    unlockFile: key => local(async () => {
      restore.cancel();
      if (!selectedArchive || selectedArchive.expires <= Date.now()) throw new Error('Pilih ulang backup terenkripsi ACS.');
      const preview = await restore.preview(selectedArchive.raw, key);
      selectedArchive = undefined;
      return preview;
    }),
    previewDrive: (id, key, legacy) => enqueue(async () => {
      const refresh = mustBeConnected();
      await local(() => restore.cancel());
      recoveryKey(key);
      const raw = await drive.download(refresh, id, legacy === true ? undefined : mustHaveDirectory());
      return local(() => restore.preview(raw, key));
    }),
    cancelRestore: () => local(() => { selectedArchive = undefined; restore.cancel(); }),
    restore: id => local(async () => { await restore.apply(id); schedule(); })
  };
}

module.exports = { createBackupService };
