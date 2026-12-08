// Run with an unpacked Electron executable:
// electron test/desktopStorageIntegration.cjs <seed|verify|restart> <isolated-user-data>
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const [mode, profile] = process.argv.slice(2);
if (!profile || !['seed', 'verify', 'restart'].includes(mode) ||
    !path.basename(profile).startsWith('acs-test-user-data-')) throw new Error('Isolated test profile required.');

app.setPath('userData', path.resolve(profile));
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-http-cache');

const seedState = {
  'alco_local_db': JSON.stringify({ 'projects/legacy': { name: 'Legacy project', image: 'data:image/png;base64,AAAA' } }),
  'alco_user_profile': JSON.stringify({ name: 'Owner', brandName: 'Fixture' }),
  'ugc_character_library': JSON.stringify([{ id: 'character-1' }]),
  'landing_form_legacy': JSON.stringify({ headline: 'Legacy headline' }),
  'landing_blueprint_sales_obj_legacy': JSON.stringify({ sales: true }),
  'landing_blueprint_checkout_obj_legacy': JSON.stringify({ checkout: true }),
  'alco_content_engine_url': 'http://127.0.0.1:3200',
  'alco_gemini_api_key': 'fixture-secret-excluded',
};
const conflictingState = {
  alco_local_db: JSON.stringify({ 'projects/legacy': { name: 'Conflicting copy' }, 'projects/second': { name: 'Second origin' } }),
};
const filename = path.join(profile, 'report-' + mode + '.txt');
const active = path.join(profile, 'acs-storage', 'projects-v1.json');
const listen = () => new Promise((resolve, reject) => {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end('<!doctype html><title>ACS storage test</title>');
  });
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => resolve(server));
});
let timer;
let finished = false;
async function finish(error) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  await fs.writeFile(filename, error ? error.stack : 'PASS ' + mode);
  app.exit(error ? 1 : 0);
}

// Keep launch failures distinct from storage assertions and avoid waiting for the watchdog.
app.on('browser-window-created', (_event, window) => {
  window.webContents.on('render-process-gone', (_event, details) => {
    void finish(new Error('Electron renderer ' + details.reason + ' (exit code ' + details.exitCode + ')'));
  });
});

function mockDrive() {
  const files = new Map();
  const driveModule = require('../electron/googleDrive.cjs');
  driveModule.createGoogleDrive = () => ({
    configured: true,
    authorize: async () => 'fixture-refresh-token',
    bindDirectory: async (_refresh, id) => ({ backupId: id }),
    validateDirectory: async () => {},
    allocate: async () => 'fixture-id',
    async upload(_refresh, id, name, raw) { files.set(id, { id, name, raw }); },
    async verify(_refresh, id) { assert.ok(files.has(id)); },
    async list() { return [...files.values()].map(({ id, name }) => ({ id, name })); },
    async download(_refresh, id) { return files.get(id).raw; },
    disconnect() {}
  });
}

async function seed() {
  await app.whenReady();
  for (const entries of [seedState, conflictingState]) {
    const server = await listen();
    const port = server.address().port;
    const window = new BrowserWindow({ show: false });
    await window.loadURL('http://127.0.0.1:' + port);
    await window.webContents.executeJavaScript(`for (const [key, value] of Object.entries(${JSON.stringify(entries)})) localStorage.setItem(key, value)`);
    await window.webContents.session.flushStorageData();
    await fs.appendFile(path.join(profile, 'startup.log'), '[2026-01-01T00:00:00.000Z] [Electron] Selected port ' + port + '. Launching background Express server...\n');
    server.close();
    // Keep the BrowserWindow alive until the next one opens to avoid window-all-closed.
    window.hide();
  }
  await finish();
}

async function verify() {
  mockDrive();
  const server = await listen();
  process.env.PORT = String(server.address().port);
  let injectFailure = false;
  let failRead = false;
  const rename = fs.rename;
  const readFile = fs.readFile;
  fs.rename = async (source, destination) => {
    await rename(source, destination);
    if (destination === active && injectFailure) {
      injectFailure = false;
      failRead = true;
    }
  };
  fs.readFile = async (file, ...args) => {
    if (file === active && failRead) {
      failRead = false;
      throw new Error('Injected verification error.');
    }
    return readFile(file, ...args);
  };
  app.once('browser-window-created', (_event, window) => {
    window.hide();
    const url = 'http://127.0.0.1:' + process.env.PORT + '/';
    const execute = source => window.webContents.executeJavaScript(source);
    window.webContents.on('did-finish-load', async () => {
      if (window.webContents.getURL() !== url) return;
      try {
        const status = await execute('window.acsStorage.migrationStatus()');
        assert.equal(status.failures, 0);
        const raw = await execute('window.acsStorage.read()');
        const data = JSON.parse(raw);
        // Last recorded origin has precedence for collisions. The first origin is archived intact.
        assert.equal(data['projects/legacy'].name, 'Conflicting copy');
        assert.equal(data['projects/second'].name, 'Second origin');
        for (const key of Object.keys(seedState).filter(key => !['alco_gemini_api_key', 'alco_local_db'].includes(key))) {
          assert.equal(data['acs-business/' + key].value, seedState[key]);
        }
        assert.ok(!raw.includes('fixture-secret-excluded'));
        assert.ok(Object.values(data).some(record => record.raw?.includes('data:image/png;base64,AAAA')));
        if (mode === 'verify') {
          const restored = JSON.stringify({ ...data, 'projects/restored': { name: 'Restored via IPC' } });
          await execute(`window.acsStorage.write(${JSON.stringify(raw)}, ${JSON.stringify(restored)}, true)`);
          assert.equal(await execute('window.acsStorage.read()'), restored);
          const invalid = JSON.stringify({ ...data, 'projects/uncommitted': { name: 'Injected failure' } });
          injectFailure = true;
          await assert.rejects(execute(`window.acsStorage.write(${JSON.stringify(restored)}, ${JSON.stringify(invalid)}, true)`), /berhasil dipulihkan/);
          assert.equal(await execute('window.acsStorage.read()'), restored);
          const backup = (method, ...args) => execute(
            'window.acsBusinessBackup[' + JSON.stringify(method) + '](...' + JSON.stringify(args) + ')'
          );
          assert.equal((await backup('status')).connected, false);
          await backup('connect');
          await backup('bindDirectory', 'fixture-backups');
          assert.equal((await backup('status')).directoryConfigured, true);
          const key = await backup('newKey');
          await backup('backupDrive', key);
          const files = await backup('listDrive');
          assert.equal(files.length, 1);
          const changed = JSON.stringify({ ...JSON.parse(restored), 'projects/restored': { name: 'After backup' } });
          await execute(`window.acsStorage.write(${JSON.stringify(restored)}, ${JSON.stringify(changed)}, false)`);
          await assert.rejects(backup('previewDrive', files[0].id, await backup('newKey')), /Kunci pemulihan salah/);
          assert.equal(await execute('window.acsStorage.read()'), changed);
          const preview = await backup('previewDrive', files[0].id, key);
          await backup('cancelRestore');
          await assert.rejects(backup('restore', preview.id), /Tinjau kembali/);
          const rollback = await backup('previewDrive', files[0].id, key);
          injectFailure = true;
          await assert.rejects(backup('restore', rollback.id), /berhasil dipulihkan/);
          assert.equal(await execute('window.acsStorage.read()'), changed);
          const confirmed = await backup('previewDrive', files[0].id, key);
          await backup('restore', confirmed.id);
          assert.equal(JSON.parse(await execute('window.acsStorage.read()'))['projects/restored'].name, 'Restored via IPC');
          await backup('disconnect');
        } else {
          assert.equal(data['projects/restored'].name, 'Restored via IPC');
          assert.equal(data['projects/uncommitted'], undefined);
          assert.equal(status.archived, 0);
        }
        server.close();
        await finish();
      } catch (error) {
        await finish(error);
      }
    });
  });
  require('../electron/main.cjs');
}

(async () => {
  await fs.mkdir(profile, { recursive: true });
  timer = setTimeout(() => { void finish(new Error('Electron test timeout in ' + mode)); }, 150_000);
  await (mode === 'seed' ? seed() : verify());
})().catch(finish);
