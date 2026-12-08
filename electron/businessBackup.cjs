const { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID } = require('node:crypto');

const appId = 'alco-creative-system';
const maxBackupBytes = 128 * 1024 * 1024;
const documentPath = /^(?:(?:projects|niches)\/[^/]+|products\/[^/]+(?:\/(?:angles|offers|copies)\/[^/]+)?|settings\/config|acs-business\/(?:alco_user_profile|ugc_character_library|alco_content_engine_url|alco_active_project_id|landing_(?:form|blueprint_sales_obj|blueprint_checkout_obj)_.+))$/;
const secret = /^(?:.*(?:password|passphrase|apikey|token|clientsecret|privatekey|licensekey|recoverykey)|credentials?|authorization|license)$/;
const localSecret = /^(?:.*(?:tokens?|credentials?|authorization|secret|encryptionkey|accesskey))$/;
const deviceSettings = new Set(['aiPrompts', 'featureFlags', 'rollbackConfig']);

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const newRecoveryKey = () => randomBytes(32).toString('base64url');
const isSecret = key => secret.test(key.toLowerCase().replace(/[^a-z]/g, ''));
const isLocalSecret = key => isSecret(key) || localSecret.test(key.toLowerCase().replace(/[^a-z]/g, ''));

function isCredentialUrl(value) {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.username || url.password || [...url.searchParams.keys()].some(key =>
      isLocalSecret(key) || /^(?:(?:key|sig|signature)$|x-(?:amz|goog)-)/i.test(key)));
  } catch { return false; }
}

function recoveryKey(text) {
  if (typeof text !== 'string' || !/^[\w-]{43}$/.test(text.trim())) throw new Error('Masukkan kunci pemulihan ACS yang valid.');
  const key = Buffer.from(text.trim(), 'base64url');
  if (key.length !== 32 || key.toString('base64url') !== text.trim()) throw new Error('Kunci pemulihan ACS tidak valid.');
  return key;
}

function stripSecrets(value, sensitive = isSecret) {
  if (Array.isArray(value)) return value.map(item => stripSecrets(item, sensitive));
  if (sensitive === isLocalSecret && typeof value === 'string' && isCredentialUrl(value)) return '';
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !sensitive(key) &&
      !['__proto__', 'constructor', 'prototype'].includes(key))
    .map(([key, item]) => [key, stripSecrets(item, sensitive)]));
}

const stripLocalSecrets = value => stripSecrets(value, isLocalSecret);
function projectIsStarter(path, record) {
  return path === 'projects/template-elite-pipeline' && record.currentStep === 8 &&
    record.name === 'Elite Agency Hyper-Growth Pipeline 🚀' &&
    record.toneOfVoice === 'Premium Executive' &&
    Object.keys(record).every(key => ['userId', 'name', 'currentStep', 'nicheData', 'toneOfVoice', 'updatedAt', 'createdAt'].includes(key)) &&
    JSON.stringify(record.nicheData) === JSON.stringify({ selectedOption: {
      name: 'Premium Digital Agency', description: 'Strategi digital instan bagi pebisnis digital berskala tinggi dengan konversi copy tingkat lanjut'
    } });
}

function projectBusinessRecords(raw, local = false) {
  const strip = local ? stripLocalSecrets : stripSecrets;
  const database = raw === null ? {} : JSON.parse(raw);
  if (!isRecord(database)) throw new Error('Format penyimpanan bisnis tidak valid.');
  const records = [];
  for (const [path, record] of Object.entries(database).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)) {
    if (!documentPath.test(path) || !isRecord(record)) continue;
    if (!path.startsWith('acs-business/')) {
      const portable = path === 'settings/config' ?
        Object.fromEntries(Object.entries(record).filter(([key]) => !deviceSettings.has(key))) : record;
      records.push([path, strip(portable)]);
      continue;
    }
    if (record.value === null) {
      records.push([path, { value: null }]);
      continue;
    }
    if (typeof record.value !== 'string') continue;
    if (path === 'acs-business/alco_content_engine_url') {
      try {
        const url = new URL(record.value);
        if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash) {
          records.push([path, { value: record.value }]);
        }
      } catch {}
    } else if (path === 'acs-business/alco_active_project_id') {
      records.push([path, { value: record.value }]);
    } else {
      try {
        const value = JSON.parse(record.value);
        if (isRecord(value) || Array.isArray(value)) records.push([path, { value: JSON.stringify(strip(value)) }]);
      } catch {}
    }
  }
  return Object.fromEntries(records);
}

function hasBusinessData(data) {
  return Object.entries(data).some(([path, record]) => {
    if (/^(projects|products|niches)\//.test(path)) return Object.keys(record).length > 0 && !projectIsStarter(path, record);
    if (path === 'settings/config') return Object.keys(record).length > 0;
    if (!/^acs-business\/(alco_user_profile|ugc_character_library|landing_)/.test(path) || record.value === null) return false;
    return Object.keys(JSON.parse(record.value)).length > 0;
  });
}

function assertNonempty(data) {
  if (!hasBusinessData(data)) throw new Error('Belum ada data bisnis yang dapat dicadangkan.');
}

function fingerprint(data, key) {
  // The digest cannot be used to guess business data without the recovery key.
  const { 'acs-business/alco_active_project_id': _selection, ...business } = data;
  return createHmac('sha256', recoveryKey(key)).update(JSON.stringify(business)).digest('hex');
}

function encryptBackup(data, textKey, deviceId) {
  assertNonempty(data);
  const plaintext = Buffer.from(JSON.stringify(data));
  if (plaintext.length > (maxBackupBytes * 3 / 4) - 4096) throw new Error('Ukuran data melebihi batas backup ACS.');
  const header = { appId, schemaVersion: 1, backupFormatVersion: 1, createdAt: new Date().toISOString(),
    deviceId, backupId: randomUUID(), encryption: 'AES-256-GCM' };
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', recoveryKey(textKey), nonce);
  cipher.setAAD(Buffer.from(JSON.stringify(header)));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return JSON.stringify({ ...header, nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'),
    checksum: sha256(ciphertext), ciphertext: ciphertext.toString('base64') });
}

function parseArchive(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > maxBackupBytes) throw new Error('Ukuran backup ACS tidak valid.');
  let backup;
  try { backup = JSON.parse(raw); } catch { throw new Error('Berkas backup ACS rusak.'); }
  return backup;
}

function archiveHeader(backup) {
  if (!isRecord(backup) || backup.appId !== appId || backup.schemaVersion !== 1 ||
      !((backup.backupFormatVersion === 1 && backup.encryption === 'AES-256-GCM') ||
        (backup.backupFormatVersion === 2 && backup.encryption === 'none'))) {
    throw new Error('Versi atau jenis backup ACS tidak didukung.');
  }
  const header = Object.fromEntries(['appId', 'schemaVersion', 'backupFormatVersion', 'createdAt',
    'deviceId', 'backupId', 'encryption'].map(key => [key, backup[key]]));
  if (!Number.isFinite(Date.parse(header.createdAt)) ||
      ![header.backupId, header.deviceId].every(value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value))) {
    throw new Error('Metadata backup ACS tidak valid.');
  }
  return header;
}

function encryptedParts(backup) {
  if (!['ciphertext', 'tag', 'nonce'].every(key => typeof backup[key] === 'string')) {
    throw new Error('Metadata backup ACS tidak valid.');
  }
  const ciphertext = Buffer.from(backup.ciphertext, 'base64');
  const nonce = Buffer.from(backup.nonce, 'base64');
  const tag = Buffer.from(backup.tag, 'base64');
  if (sha256(ciphertext) !== backup.checksum || nonce.length !== 12 || tag.length !== 16) {
    throw new Error('Integritas backup ACS gagal diverifikasi.');
  }
  return { ciphertext, nonce, tag };
}

function decryptBackup(raw, textKey) {
  const backup = parseArchive(raw);
  const header = archiveHeader(backup);
  if (header.backupFormatVersion !== 1) throw new Error('Berkas bukan backup terenkripsi ACS.');
  const { ciphertext, nonce, tag } = encryptedParts(backup);
  const key = recoveryKey(textKey);
  let plaintext;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, nonce);
    decipher.setAAD(Buffer.from(JSON.stringify(header)));
    decipher.setAuthTag(tag);
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('Kunci pemulihan salah atau isi backup telah berubah.');
  }
  return checkedBusinessData(plaintext, header);
}

function checkedBusinessData(plaintext, header) {
  let parsed;
  try { parsed = JSON.parse(plaintext); } catch { throw new Error('Isi backup ACS rusak.'); }
  const data = projectBusinessRecords(plaintext, header.backupFormatVersion === 2);
  if (JSON.stringify(data) !== JSON.stringify(parsed)) throw new Error('Backup memuat rekaman di luar skema bisnis ACS.');
  assertNonempty(data);
  return { data, summary: { createdAt: header.createdAt, records: Object.keys(data).length,
    projects: Object.keys(data).filter(path => path.startsWith('projects/')).length } };
}

function makeLocalBackup(data, deviceId) {
  data = projectBusinessRecords(JSON.stringify(data), true);
  assertNonempty(data);
  const payload = { appId, schemaVersion: 1, backupFormatVersion: 2, createdAt: new Date().toISOString(),
    deviceId, backupId: randomUUID(), encryption: 'none', data };
  const raw = JSON.stringify({ ...payload, checksum: sha256(JSON.stringify(payload)) });
  if (Buffer.byteLength(raw) > maxBackupBytes) throw new Error('Ukuran backup ACS melebihi batas 128 MiB.');
  return raw;
}

function backupKind(raw) {
  const backup = parseArchive(raw);
  if (Array.isArray(backup) || (isRecord(backup) && !Object.hasOwn(backup, 'backupFormatVersion') &&
      !Object.hasOwn(backup, 'ciphertext') && typeof backup.name === 'string')) return 'project';
  const header = archiveHeader(backup);
  if (header.backupFormatVersion === 1) {
    encryptedParts(backup);
    return 'encrypted';
  }
  return 'business';
}

function decodeBusinessBackup(raw, key) {
  const backup = parseArchive(raw);
  const header = archiveHeader(backup);
  if (header.backupFormatVersion === 1) return decryptBackup(raw, key);
  const payload = { ...header, data: backup.data };
  if (!isRecord(backup.data) || Object.keys(backup).length !== Object.keys(payload).length + 1 ||
      sha256(JSON.stringify(payload)) !== backup.checksum) throw new Error('Integritas backup ACS gagal diverifikasi.');
  return checkedBusinessData(JSON.stringify(backup.data), header);
}

function createRestore(storage) {
  let pending;
  return {
    cancel() { pending = undefined; },
    async preview(raw, key) {
      pending = undefined;
      const { data, summary } = decodeBusinessBackup(raw, key);
      const expected = await storage.read();
      const current = expected === null ? {} : JSON.parse(expected);
      const portableCurrent = projectBusinessRecords(expected);
      const preserved = Object.fromEntries(Object.entries(current).filter(([path]) =>
        !Object.hasOwn(portableCurrent, path) && !Object.hasOwn(data, path)));
      const localSettings = Object.fromEntries(Object.entries(current['settings/config'] || {})
        .filter(([key]) => isLocalSecret(key) || deviceSettings.has(key)));
      if (Object.keys(localSettings).length) data['settings/config'] = { ...data['settings/config'], ...localSettings };
      const id = randomUUID();
      pending = { id, expected, raw: JSON.stringify({ ...preserved, ...data }), expires: Date.now() + 5 * 60_000 };
      return { ...summary, id };
    },
    async apply(id) {
      if (!pending || pending.id !== id || pending.expires <= Date.now()) throw new Error('Tinjau kembali backup sebelum memulihkan.');
      const restore = pending;
      pending = undefined;
      await storage.write(restore.expected, restore.raw, true);
    }
  };
}

module.exports = { appId, maxBackupBytes, newRecoveryKey, recoveryKey, sha256, fingerprint, projectBusinessRecords,
  stripLocalSecrets, assertNonempty, encryptBackup, decryptBackup, makeLocalBackup, backupKind, createRestore };
