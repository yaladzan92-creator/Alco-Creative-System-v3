const http = require('node:http');
const { once } = require('node:events');
const { createHash, randomBytes } = require('node:crypto');
const { appId, maxBackupBytes, sha256 } = require('./businessBackup.cjs');

const scope = 'https://www.googleapis.com/auth/drive.file';
const api = 'https://www.googleapis.com/drive/v3';
const marker = 'acs-business-v1';
const folderMime = 'application/vnd.google-apps.folder';
const fileFields = 'id,name,mimeType,parents,trashed,driveId,properties,appProperties,isAppAuthorized,capabilities(canAddChildren,canEdit),createdTime,size,sha256Checksum';
const rootName = 'Aladzan Corpora Apps';
const productName = 'ALCO Creative System';
const idPattern = /^[\w-]{1,150}$/;

class DriveError extends Error {
  constructor(message, status = 0, retryable = false) {
    super(message);
    this.status = status;
    this.retryable = retryable;
  }
}

function createGoogleDrive({ clientId, clientSecret, openExternal, fetcher = fetch }) {
  let access;
  const configured = Boolean(clientId);
  async function request(url, options = {}, timeout = 30_000) {
    try {
      return await fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(timeout) });
    } catch {
      throw new DriveError('Drive tidak dapat dijangkau. Periksa koneksi internet.', 0, true);
    }
  }

  async function token(params) {
    const result = await request('https://oauth2.googleapis.com/token', {
      method: 'POST', body: new URLSearchParams({ client_id: clientId, ...(clientSecret ? { client_secret: clientSecret } : {}), ...params })
    });
    if (!result.ok) {
      if (result.status >= 500 || result.status === 429) throw new DriveError('Layanan otorisasi Google sedang tidak tersedia.', result.status, true);
      access = undefined;
      throw new DriveError('Otorisasi Google gagal. Sambungkan kembali akun Drive.', result.status);
    }
    let data;
    try { data = await result.json(); } catch (error) {
      if (['AbortError', 'TimeoutError', 'TypeError'].includes(error.name)) {
        throw new DriveError('Koneksi otorisasi Google terputus.', 0, true);
      }
      throw new DriveError('Respons otorisasi Google tidak valid.');
    }
    if (typeof data.access_token !== 'string' || !Number.isFinite(data.expires_in) || data.expires_in <= 0) {
      throw new DriveError('Respons otorisasi Google tidak valid.');
    }
    return data;
  }

  async function authorize(pick = false) {
    if (!configured) throw new DriveError('OAuth Desktop Google belum dikonfigurasi.');
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    let receive;
    let redirectUri;
    const server = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      const params = req.url?.startsWith('/?') ? new URLSearchParams(req.url.slice(2)) : null;
      if (req.method !== 'GET' || params?.get('state') !== state) {
        res.writeHead(400).end('Permintaan tidak valid.');
        return;
      }
      res.end('Kembali ke ALCO Creative System untuk melihat hasil otorisasi.');
      receive({ code: params.get('error') ? null : params.get('code'), ids: params.get('picked_file_ids') });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    redirectUri = 'http://127.0.0.1:' + server.address().port;
    let timeout;
    try {
      const callback = new Promise(resolve => {
        receive = resolve;
        timeout = setTimeout(() => resolve(null), 120_000);
      });
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({
        client_id: clientId, redirect_uri: redirectUri, response_type: 'code', state, scope,
        access_type: 'offline', prompt: pick ? 'consent' : 'consent select_account',
        ...(pick ? { trigger_onepick: 'true', allow_folder_selection: 'true', mimetypes: folderMime } : {}),
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256'
      }).toString();
      try { await openExternal(url.toString()); }
      catch { throw new DriveError('Browser sistem tidak dapat dibuka untuk otorisasi Google.'); }
      const result = await callback;
      const code = result?.code;
      if (!code) throw new DriveError('Otorisasi Google dibatalkan atau melewati batas waktu.');
      if (pick && !idPattern.test(result.ids || '')) throw new DriveError('Pilih tepat satu folder melalui Google Picker.');
      const data = await token({ code, code_verifier: verifier, redirect_uri: redirectUri, grant_type: 'authorization_code' });
      if (!data.refresh_token || typeof data.refresh_token !== 'string' || data.scope?.trim() !== scope) {
        throw new DriveError('Google tidak memberikan izin Drive yang diperlukan.');
      }
      access = { refresh: data.refresh_token, value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
      return pick ? { refresh: data.refresh_token, id: result.ids } : data.refresh_token;
    } finally {
      clearTimeout(timeout);
      server.close();
      server.closeAllConnections();
    }
  }

  async function drive(refresh, route, options = {}, timeout) {
    if (!configured || !refresh) throw new DriveError('Sambungkan akun Google Drive terlebih dahulu.');
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!access || access.refresh !== refresh || access.expires < Date.now() + 30_000) {
        const data = await token({ refresh_token: refresh, grant_type: 'refresh_token' });
        access = { refresh, value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
      }
      const result = await request(route, {
        ...options, headers: { ...options.headers, Authorization: 'Bearer ' + access.value }
      }, timeout);
      if (result.ok) return result;
      if (result.status === 401 && attempt === 0) {
        access = undefined;
        continue;
      }
      let reason;
      if (result.status === 403) {
        try { reason = (await result.json()).error?.errors?.[0]?.reason; } catch {}
      }
      const retryable = result.status >= 500 || result.status === 408 || result.status === 429 ||
        ['rateLimitExceeded', 'userRateLimitExceeded'].includes(reason);
      throw new DriveError(retryable ? 'Drive sedang sibuk. Coba kembali.' : 'Permintaan Drive ditolak atau berkas tidak tersedia.',
        result.status, retryable);
    }
  }

  function fileUrl(id, query) {
    if (typeof id !== 'string' || !idPattern.test(id)) throw new DriveError('ID berkas atau folder Drive tidak valid.');
    return api + '/files/' + id + '?' + new URLSearchParams(query);
  }

  function metadata(refresh, id) {
    return drive(refresh, fileUrl(id, { fields: fileFields })).then(result => result.json());
  }

  async function listFiles(refresh, q, orderBy = 'createdTime desc') {
    const params = new URLSearchParams({
      q: 'trashed = false and (' + q + ')', spaces: 'drive', orderBy,
      fields: 'nextPageToken,incompleteSearch,files(' + fileFields + ')', pageSize: '100'
    });
    const files = [];
    let response;
    do {
      response = await (await drive(refresh, api + '/files?' + params)).json();
      if (response.incompleteSearch) throw new DriveError('Pencarian Drive tidak lengkap. Coba lagi.', 0, true);
      files.push(...(response.files || []));
      if (response.nextPageToken) params.set('pageToken', response.nextPageToken);
    } while (response.nextPageToken);
    return files;
  }

  function validateFolder(folder, name, parent, needsWrite) {
    if (!folder || !idPattern.test(folder.id || '') || folder.name !== name || folder.mimeType !== folderMime ||
        folder.trashed || folder.driveId || folder.parents?.length !== 1 || folder.parents[0] !== parent ||
        folder.isAppAuthorized !== true || (needsWrite && !folder.capabilities?.canAddChildren)) {
      throw new DriveError('Struktur, parent, atau izin folder ACS tidak sesuai. Periksa folder dan akses drive.file.');
    }
  }

  function checkProductMetadata(folder, role, binding) {
    const props = folder.properties || {};
    const matches = props.alcoAppId === appId && props.alcoDirectory === role;
    if (matches) return true;
    if (binding && props.alcoAppId === undefined && props.alcoDirectory === undefined && folder.capabilities?.canEdit) return false;
    throw new DriveError('Metadata folder tidak cocok dengan ALCO Creative System.');
  }

  async function inspectDirectory(refresh, backupId, expected, needsWrite) {
    const about = await drive(refresh, api + '/about?fields=user(permissionId)').then(result => result.json());
    const accountId = about.user?.permissionId;
    if (typeof accountId !== 'string' || !accountId ||
        (expected && (expected.appId !== appId || expected.accountId !== accountId))) {
      throw new DriveError('Pemetaan folder Drive berasal dari akun atau aplikasi lain.');
    }
    const backup = await metadata(refresh, backupId);
    const product = await metadata(refresh, backup.parents?.[0]);
    const root = await metadata(refresh, product.parents?.[0]);
    const roots = await listFiles(refresh, "'root' in parents and mimeType = '" + folderMime + "' and name = '" + rootName + "'");
    const myDriveId = roots.find(item => item.id === root.id)?.parents?.[0];
    if (!myDriveId || !idPattern.test(myDriveId) || (expected && expected.myDriveId !== myDriveId)) {
      throw new DriveError('Folder induk tidak terlihat di root My Drive untuk OAuth ACS.');
    }
    validateFolder(root, rootName, myDriveId, false);
    validateFolder(product, productName, root.id, false);
    validateFolder(backup, 'Backups', product.id, needsWrite);
    const mapping = { accountId, myDriveId, appId, rootId: root.id, productId: product.id, backupId: backup.id };
    if (backup.id !== backupId || (expected && ['rootId', 'productId', 'backupId'].some(key => expected[key] !== mapping[key]))) {
      throw new DriveError('Folder Drive berpindah atau ID folder berubah. Periksa pemetaan.');
    }
    return { mapping, chain: [root, product, backup], roots };
  }

  async function bindDirectory(refresh, id) {
    const { mapping, chain, roots } = await inspectDirectory(refresh, id, undefined, true);
    const roles = ['product', 'backups'];
    const tagged = chain.slice(1).map((folder, index) => checkProductMetadata(folder, roles[index], true));
    if (chain[0].properties?.alcoAppId || chain[0].properties?.alcoDirectory) {
      throw new DriveError('Folder induk memiliki metadata khusus produk dan tidak dapat digunakan sebagai induk bersama.');
    }
    if (roots.some(root => root.id !== mapping.rootId)) {
      throw new DriveError('Folder induk Drive ambigu. Selesaikan folder bernama sama sebelum mengikat folder ACS.');
    }
    for (const folder of chain.slice(1)) {
      const name = folder.name.replace(/'/g, "\\'");
      const matches = await listFiles(refresh,
        "'" + folder.parents[0] + "' in parents and mimeType = '" + folderMime + "' and name = '" + name + "'");
      if (matches.some(candidate => candidate.id !== folder.id)) {
        throw new DriveError('Folder Drive ambigu. Selesaikan folder bernama sama sebelum mengikat folder ACS.');
      }
    }
    for (const [index, folder] of chain.slice(1).entries()) {
      if (tagged[index]) continue;
      await drive(refresh, fileUrl(folder.id, { fields: 'id' }), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ properties: { alcoAppId: appId, alcoDirectory: roles[index] } })
      });
    }
    await validateDirectory(refresh, mapping, true);
    return mapping;
  }

  async function validateDirectory(refresh, mapping, needsWrite) {
    if (!mapping) throw new DriveError('Tetapkan folder Backups ACS terlebih dahulu. Backup lokal tetap tersedia.');
    const { chain } = await inspectDirectory(refresh, mapping.backupId, mapping, needsWrite);
    if (chain[0].properties?.alcoAppId || chain[0].properties?.alcoDirectory) throw new DriveError('Metadata folder induk bersama tidak sesuai.');
    checkProductMetadata(chain[1], 'product', false);
    checkProductMetadata(chain[2], 'backups', false);
  }

  async function getAccountId(refresh) {
    const about = await drive(refresh, api + '/about?fields=user(permissionId)').then(result => result.json());
    const id = about.user?.permissionId;
    if (typeof id !== 'string' || !id) throw new DriveError('Identitas akun Drive tidak dapat diverifikasi.');
    return id;
  }

  const namedFolders = (refresh, parent, name) => {
    fileUrl(parent, {});
    return listFiles(refresh, "'" + parent + "' in parents and mimeType = '" + folderMime + "' and name = '" + name + "'");
  };

  async function findChild(refresh, parent, name, role) {
    const matches = await namedFolders(refresh, parent.id, name);
    if (matches.length > 1) throw new DriveError('Folder Drive ambigu. Selesaikan folder bernama sama di My Drive.');
    if (!matches.length) {
      if (!parent.capabilities?.canAddChildren) throw new DriveError('Izin menambah folder di parent belum tersedia.');
      return null;
    }
    const folder = await metadata(refresh, matches[0].id);
    if (folder.id !== matches[0].id) throw new DriveError('ID folder Drive berubah.');
    validateFolder(folder, name, parent.id, name === 'Backups');
    checkProductMetadata(folder, role, true);
    return folder;
  }

  async function planDirectory(refresh, rootId) {
    const root = await metadata(refresh, rootId);
    const visible = await namedFolders(refresh, 'root', rootName);
    if (visible.length !== 1 || visible[0].id !== rootId || root.id !== rootId ||
        root.properties?.alcoAppId || root.properties?.alcoDirectory) {
      throw new DriveError('Folder induk ambigu atau belum terverifikasi di root My Drive.');
    }
    validateFolder(root, rootName, visible[0].parents?.[0], false);
    if (!idPattern.test(root.parents[0] || '')) throw new DriveError('Parent My Drive tidak valid.');
    const product = await findChild(refresh, root, productName, 'product');
    const backup = product ? await findChild(refresh, product, 'Backups', 'backups') : null;
    return { rootId, productId: product?.id, backupId: backup?.id };
  }

  async function planFromSelection(refresh, id) {
    const selected = await metadata(refresh, id);
    if (selected.id !== id || ![rootName, productName, 'Backups'].includes(selected.name)) {
      throw new DriveError('Pilih Aladzan Corpora Apps, ALCO Creative System, atau folder Backups ACS.');
    }
    let rootId = id;
    if (selected.name === productName) rootId = selected.parents?.[0];
    if (selected.name === 'Backups') rootId = (await metadata(refresh, selected.parents?.[0])).parents?.[0];
    const plan = await planDirectory(refresh, rootId);
    if ((selected.name === productName && plan.productId !== id) || (selected.name === 'Backups' && plan.backupId !== id)) {
      throw new DriveError('Folder pilihan berada di luar jalur backup ACS.');
    }
    return plan;
  }

  async function createChild(refresh, parentId, name, role, id) {
    fileUrl(id, {});
    fileUrl(parentId, {});
    try {
      await drive(refresh, api + '/files?fields=id', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, name, mimeType: folderMime, parents: [parentId],
          properties: { alcoAppId: appId, alcoDirectory: role } })
      });
    } catch (error) {
      if (error.status !== 409) throw error;
    }
    const folder = await metadata(refresh, id);
    if (folder.id !== id) throw new DriveError('ID folder hasil pembuatan tidak cocok.');
    validateFolder(folder, name, parentId, true);
    checkProductMetadata(folder, role, false);
    return folder.id;
  }

  function isAcsFile(file, parent, legacy) {
    if (!file || typeof parent !== 'string' || file.trashed || file.driveId || file.mimeType !== 'application/octet-stream' ||
        file.parents?.length !== 1 || file.parents[0] !== parent || file.isAppAuthorized !== true ||
        file.appProperties?.alcoBackup !== marker) return false;
    return legacy ? !file.properties?.alcoAppId && !file.properties?.alcoDirectory :
      file.properties?.alcoAppId === appId && file.properties?.alcoDirectory === 'backup';
  }

  const legacyFiles = refresh => listFiles(refresh,
    "'root' in parents and appProperties has { key='alcoBackup' and value='" + marker + "' }");

  async function permittedFile(refresh, file, mapping) {
    if (mapping) return isAcsFile(file, mapping.backupId, false);
    const member = (await legacyFiles(refresh)).find(item => item.id === file.id);
    return Boolean(member && isAcsFile(file, member.parents?.[0], true));
  }

  async function verify(refresh, id, hash, mapping) {
    const file = await metadata(refresh, id);
    if (file.trashed && (!mapping || (file.id === id &&
        isAcsFile({ ...file, trashed: false }, mapping.backupId, false) && file.sha256Checksum === hash))) {
      const error = new DriveError('Backup sudah berada di sampah Drive.', 404);
      error.reason = 'trashed';
      throw error;
    }
    if (file.id !== id || !(await permittedFile(refresh, file, mapping)) || file.sha256Checksum !== hash) {
      throw new DriveError('Checksum atau namespace berkas Drive berbeda dari backup ACS.');
    }
  }

  return {
    configured, authorize: () => authorize(), pickFolder: () => authorize(true),
    bindDirectory, validateDirectory, getAccountId, planDirectory, planFromSelection, createChild,
    disconnect() { access = undefined; },
    async allocate(refresh) {
      const response = await drive(refresh, api + '/files/generateIds?count=1&space=drive');
      const id = (await response.json()).ids?.[0];
      fileUrl(id, {});
      return id;
    },
    verify,
    async upload(refresh, id, name, raw, mapping) {
      await validateDirectory(refresh, mapping, true);
      const mimeType = 'application/octet-stream';
      const metadata = JSON.stringify({ id, name, mimeType, parents: [mapping.backupId],
        appProperties: { alcoBackup: marker }, properties: { alcoAppId: appId, alcoDirectory: 'backup' } });
      try {
        const start = await drive(refresh, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
          method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mimeType,
            'X-Upload-Content-Length': String(Buffer.byteLength(raw)) }, body: metadata
        });
        const location = start.headers.get('location');
        const url = location ? new URL(location) : null;
        if (!url || !['https://www.googleapis.com', 'https://drive.googleapis.com'].includes(url.origin) ||
            url.pathname !== '/upload/drive/v3/files' || url.username || url.password) {
          throw new DriveError('Sesi upload Drive tidak valid.');
        }
        await drive(refresh, url.toString(), { method: 'PUT', headers: { 'Content-Type': mimeType }, body: raw }, 120_000);
      } catch (error) {
        if (error.status !== 409) throw error;
      }
      try { await verify(refresh, id, sha256(raw), mapping); }
      catch (error) {
        if (error.status === 404) throw new DriveError('Drive belum mengonfirmasi berkas backup.', 404, true);
        throw error;
      }
    },
    async list(refresh, mapping) {
      if (mapping) await validateDirectory(refresh, mapping, false);
      const files = mapping ? (await listFiles(refresh, "'" + mapping.backupId + "' in parents and appProperties has { key='alcoBackup' and value='" +
        marker + "' }")).filter(file => isAcsFile(file, mapping.backupId, false)) :
        (await legacyFiles(refresh)).filter(file => isAcsFile(file, file.parents?.[0], true));
      return files.map(({ id, name, createdTime, size }) => ({ id, name, createdTime, size }));
    },
    async download(refresh, id, mapping) {
      if (mapping) await validateDirectory(refresh, mapping, false);
      const file = await metadata(refresh, id);
      if (file.id !== id || !(await permittedFile(refresh, file, mapping)) || !/^[a-f0-9]{64}$/.test(file.sha256Checksum || '')) {
        throw new DriveError('Berkas berada di luar namespace backup ACS atau checksum Drive tidak tersedia.');
      }
      const response = await drive(refresh, fileUrl(id, { alt: 'media' }), {}, 120_000);
      let size = 0;
      const parts = [];
      for await (const part of response.body) {
        size += part.byteLength;
        if (size > maxBackupBytes) throw new DriveError('Ukuran backup Drive melebihi batas ACS.');
        parts.push(part);
      }
      const bytes = Buffer.concat(parts);
      if (sha256(bytes) !== file.sha256Checksum) throw new DriveError('Checksum unduhan Drive gagal diverifikasi.');
      return bytes.toString('utf8');
    }
  };
}

module.exports = { createGoogleDrive };
