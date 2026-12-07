const { createHash } = require('node:crypto');

const businessKeys = ['alco_user_profile', 'ugc_character_library', 'alco_content_engine_url', 'alco_active_project_id'];
const databaseKeys = ['alco_local_db', 'alco_local_db_before_restore'];
const landingKeys = /^landing_(?:form|blueprint_sales_obj|blueprint_checkout_obj)_.+$/;

function discoverOrigins(log, current) {
  const origins = new Set([current]);
  for (const line of log.split(/\r?\n/).reverse()) {
    const match = line.match(/^\[[^\]]+\] \[Electron\] (?:Selected port (\d+)\.|Development mode detected\. Loading http:\/\/127\.0\.0\.1:(\d+)$)/);
    if (!match) continue;
    const port = Number(match[1] || match[2]);
    if (port > 0 && port <= 65535) origins.add('http://127.0.0.1:' + port);
  }
  origins.add('http://127.0.0.1:3101');
  origins.add('http://127.0.0.1:3000');
  return origins;
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function withTimeout(operation, ms, label) {
  let timeout;
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Migrasi legacy timeout: ' + label)), ms);
      })
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

async function readOrigins(BrowserWindow, browserSession, origins) {
  const window = new BrowserWindow({
    show: false,
    webPreferences: { session: browserSession, sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  const contents = window.webContents;
  const debug = contents.debugger;
  const sources = [];
  let failures = 0;
  let expectedUrl;
  try {
    // Start the hidden renderer before sending commands to its DevTools target.
    await withTimeout(window.loadURL('about:blank'), 5_000, 'membuka renderer migrasi');
    debug.attach('1.3');
    debug.on('message', (_event, method, params) => {
      if (method !== 'Fetch.requestPaused') return;
      const { requestId, request, resourceType } = params;
      if (request.url === expectedUrl && resourceType === 'Document') {
        void debug.sendCommand('Fetch.fulfillRequest', {
          requestId, responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'text/html' }, { name: 'Content-Security-Policy', value: "default-src 'none'" }],
          body: Buffer.from('<!doctype html><title>ACS storage migration</title>').toString('base64')
        }).catch(() => {});
      } else {
        void debug.sendCommand('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      }
    });
    const initializeDebugger = async () => {
      await debug.sendCommand('Network.enable');
      await debug.sendCommand('Network.setBypassServiceWorker', { bypass: true });
      await debug.sendCommand('Network.setCacheDisabled', { cacheDisabled: true });
      await debug.sendCommand('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    };
    await withTimeout(initializeDebugger(), 5_000, 'inisialisasi debugger Chromium');
    for (const origin of origins) {
      expectedUrl = origin + '/.acs-storage-migration';
      try {
        await withTimeout(window.loadURL(expectedUrl), 2_500, 'membuka origin');
        if (contents.getURL() !== expectedUrl) throw new Error('Origin tidak cocok');
        const read = `Object.fromEntries(Object.keys(localStorage).filter(key => ${JSON.stringify([...databaseKeys, ...businessKeys])}.includes(key) || ${landingKeys}.test(key)).map(key => [key, localStorage.getItem(key)]))`;
        sources.push([origin, await withTimeout(contents.executeJavaScript(read), 2_500, 'membaca origin')]);
      } catch {
        failures++;
        contents.stop();
      }
    }
  } finally {
    if (!window.isDestroyed()) window.destroy();
  }
  return { sources, failures };
}

function mergeLegacy(previous, sources) {
  const data = previous === null ? {} : JSON.parse(previous);
  let changed = false;
  let archived = 0;
  for (const [origin, values] of sources) {
    for (const [key, raw] of Object.entries(values)) {
      if (typeof raw !== 'string' || (!databaseKeys.includes(key) && !businessKeys.includes(key) && !landingKeys.test(key))) continue;
      if (key === 'alco_local_db') {
        let documents;
        try { documents = JSON.parse(raw); } catch {}
        if (!documents || typeof documents !== 'object' || Array.isArray(documents)) {
          archive(key, raw);
          continue;
        }
        for (const [document, record] of Object.entries(documents)) {
          if (!/^\w[^/]*(?:\/[^/]+)+$/.test(document) || document.startsWith('acs-legacy/') ||
              document.startsWith('acs-business/') || !record || typeof record !== 'object' || Array.isArray(record)) {
            archive(document, JSON.stringify(record));
            continue;
          }
          importRecord(document, record);
        }
      } else if (key === 'alco_local_db_before_restore') {
        archive(key, raw, false);
      } else {
        importRecord('acs-business/' + key, { value: raw });
      }
    }
    function importRecord(key, record) {
      const raw = JSON.stringify(record);
      const marker = 'acs-legacy/' + digest(JSON.stringify([origin, key, raw]));
      if (Object.hasOwn(data, marker)) return;
      if (!Object.hasOwn(data, key)) {
        data[key] = record;
        data[marker] = { origin, key };
        changed = true;
      } else if (JSON.stringify(data[key]) === raw) {
        data[marker] = { origin, key };
        changed = true;
      } else {
        archive(key, raw);
      }
    }
    function archive(key, raw, review = true) {
      const marker = 'acs-legacy/' + digest(JSON.stringify([origin, key, raw]));
      if (Object.hasOwn(data, marker)) return;
      data[marker] = { origin, key, raw };
      if (review) archived++;
      changed = true;
    }
  }
  return { raw: changed ? JSON.stringify(data) : previous, archived };
}

async function migrateLegacy(storage, BrowserWindow, browserSession, log, current) {
  const { sources, failures } = await readOrigins(BrowserWindow, browserSession, discoverOrigins(log, current));
  const previous = await storage.read();
  const { raw, archived } = mergeLegacy(previous, sources);
  if (raw !== previous) await storage.write(previous, raw, true);
  return { failures, archived };
}

module.exports = { discoverOrigins, mergeLegacy, migrateLegacy };
