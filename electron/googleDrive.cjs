const http = require('node:http');
const { once } = require('node:events');
const { createHash, randomBytes } = require('node:crypto');
const { maxBackupBytes, sha256 } = require('./businessBackup.cjs');

const scope = 'https://www.googleapis.com/auth/drive.file';
const api = 'https://www.googleapis.com/drive/v3';
const marker = 'acs-business-v1';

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

  async function authorize() {
    if (!configured) throw new DriveError('OAuth Desktop Google belum dikonfigurasi.');
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    let receive;
    let redirectUri;
    const server = http.createServer((req, res) => {
      const url = new URL('http://127.0.0.1' + (req.url || '/'));
      const code = url.searchParams.get('code');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (req.method !== 'GET' || url.pathname !== '/' || url.searchParams.get('state') !== state) {
        res.writeHead(400).end('Permintaan tidak valid.');
        return;
      }
      res.end('Kembali ke ALCO Creative System untuk melihat hasil otorisasi.');
      receive(code);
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
        access_type: 'offline', prompt: 'consent select_account',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256'
      }).toString();
      try { await openExternal(url.toString()); }
      catch { throw new DriveError('Browser sistem tidak dapat dibuka untuk otorisasi Google.'); }
      const code = await callback;
      if (!code) throw new DriveError('Otorisasi Google dibatalkan atau melewati batas waktu.');
      const data = await token({ code, code_verifier: verifier, redirect_uri: redirectUri, grant_type: 'authorization_code' });
      if (typeof data.refresh_token !== 'string' || !data.scope?.split(' ').includes(scope)) {
        throw new DriveError('Google tidak memberikan izin Drive yang diperlukan.');
      }
      access = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
      return data.refresh_token;
    } finally {
      clearTimeout(timeout);
      server.close();
      server.closeAllConnections();
    }
  }

  async function drive(refresh, route, options = {}, timeout) {
    if (!configured || !refresh) throw new DriveError('Sambungkan akun Google Drive terlebih dahulu.');
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!access || access.expires < Date.now() + 30_000) {
        const data = await token({ refresh_token: refresh, grant_type: 'refresh_token' });
        access = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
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
    if (typeof id !== 'string' || !/^[\w-]{1,150}$/.test(id)) throw new DriveError('ID backup Drive tidak valid.');
    return api + '/files/' + id + '?' + new URLSearchParams(query);
  }

  async function verify(refresh, id, hash) {
    const result = await drive(refresh, fileUrl(id, { fields: 'id,sha256Checksum,appProperties,trashed' }));
    const file = await result.json();
    if (file.trashed) throw new DriveError('Backup sudah berada di sampah Drive.', 404);
    if (file.id !== id || file.sha256Checksum !== hash || file.appProperties?.alcoBackup !== marker) {
      throw new DriveError('Checksum berkas Drive berbeda dari backup ACS.');
    }
  }

  return {
    configured, authorize,
    disconnect() { access = undefined; },
    async allocate(refresh) {
      const response = await drive(refresh, api + '/files/generateIds?count=1&space=drive');
      const id = (await response.json()).ids?.[0];
      fileUrl(id, {});
      return id;
    },
    verify,
    async upload(refresh, id, name, raw) {
      const mimeType = 'application/octet-stream';
      const metadata = JSON.stringify({ id, name, mimeType, appProperties: { alcoBackup: marker } });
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
      try { await verify(refresh, id, sha256(raw)); }
      catch (error) {
        if (error.status === 404) throw new DriveError('Drive belum mengonfirmasi berkas backup.', 404, true);
        throw error;
      }
    },
    async list(refresh) {
      const params = new URLSearchParams({
        q: "trashed = false and appProperties has { key='alcoBackup' and value='" + marker + "' }",
        spaces: 'drive', orderBy: 'createdTime desc', fields: 'nextPageToken,files(id,name,createdTime,size)', pageSize: '100'
      });
      const files = [];
      let response;
      do {
        response = await (await drive(refresh, api + '/files?' + params)).json();
        files.push(...(response.files || []));
        if (response.nextPageToken) params.set('pageToken', response.nextPageToken);
      } while (response.nextPageToken);
      return files.map(({ id, name, createdTime, size }) => ({ id, name, createdTime, size }));
    },
    async download(refresh, id) {
      const response = await drive(refresh, fileUrl(id, { alt: 'media' }), {}, 120_000);
      let size = 0;
      const parts = [];
      for await (const part of response.body) {
        size += part.byteLength;
        if (size > maxBackupBytes) throw new DriveError('Ukuran backup Drive melebihi batas ACS.');
        parts.push(part);
      }
      return Buffer.concat(parts).toString('utf8');
    }
  };
}

module.exports = { createGoogleDrive };
