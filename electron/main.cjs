const { app, BrowserWindow, ipcMain, dialog, safeStorage, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');
const net = require('net');
const {
  evaluateStoredLicense,
  generateDeviceId,
  generateRequestCode,
  saveLicenseKey,
  removeStoredLicense,
} = require('./licenseVerifier.cjs');

const { createProjectStorage } = require('./projectStorage.cjs');
const { createProjectOutput, registerProjectOutput } = require('./projectOutput.cjs');
let mainWindow = null;
let serverProcess = null;
let logFilePath = null;

function writeStartupLog(message, error) {
  const details = error ? ` ${error.stack || error.message || String(error)}` : '';
  const line = `[${new Date().toISOString()}] ${message}${details}`;
  console.log(line);

  if (!logFilePath) {
    return;
  }

  try {
    fs.appendFileSync(logFilePath, `${line}\n`, 'utf8');
  } catch (logError) {
    console.error('[Electron] Failed to write startup log:', logError);
  }
}

// Enforce single instance to prevent duplicate processes from locking files/ports
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

function stopServerProcess() {
  if (!serverProcess) return;
  const proc = serverProcess;
  serverProcess = null;

  try {
    if (proc.connected) {
      proc.send({ type: 'shutdown' });
      proc.disconnect();
    }
  } catch (_e) {
    // Ignore if IPC already closed
  }

  try {
    proc.kill('SIGTERM');
  } catch (_e) {
    // Ignore if already terminated
  }

  // On Windows, cleanly terminate the child process tree for this specific PID
  if (process.platform === 'win32' && proc.pid) {
    try {
      const { execSync } = require('child_process');
      execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' });
    } catch (_e) {
      // Process already exited
    }
  }
}

// Register IPC handlers for ALCO License System
ipcMain.handle('alco-license-get-status', async () => {
  const userDataDir = app.getPath('userData');
  const result = evaluateStoredLicense(userDataDir);
  writeStartupLog(`[License] evaluation status=${result.status}`);
  return result;
});

ipcMain.handle('alco-license-get-device-id', async () => {
  return generateDeviceId();
});

ipcMain.handle('alco-license-get-request-code', async (_event, options = {}) => {
  const deviceId = generateDeviceId();
  return generateRequestCode(deviceId, options);
});

ipcMain.handle('alco-license-activate', async (_event, licenseKey) => {
  const userDataDir = app.getPath('userData');
  const result = saveLicenseKey(userDataDir, licenseKey);
  writeStartupLog(`[License] verification status=${result.status}`);
  return result;
});

ipcMain.handle('alco-license-remove', async () => {
  const userDataDir = app.getPath('userData');
  const result = removeStoredLicense(userDataDir);
  writeStartupLog(`[License] remove status=${result.status}`);
  return result;
});

const projectStorage = createProjectStorage(path.join(app.getPath('userData'), 'acs-storage'));
const { createBackupService } = require('./backupService.cjs');
const { createGoogleDrive } = require('./googleDrive.cjs');
const { googleDriveEnabled } = require('./releaseConfig.cjs');
const { createLocalBackupDirectory } = require('./localBackupDirectory.cjs');
const backupDirectory = path.join(app.getPath('userData'), 'acs-storage', 'backup');
const localDirectory = createLocalBackupDirectory({
  documents: app.getPath('documents'), internal: backupDirectory, openPath: dir => shell.openPath(dir)
});
const backupFilters = [{ name: 'Backup ACS', extensions: ['acsb', 'json'] }];
const businessBackup = createBackupService({
  storage: projectStorage,
  directory: backupDirectory, localDirectory, googleDriveEnabled,
  safeStorage,
  drive: googleDriveEnabled ? createGoogleDrive({
    clientId: process.env.ACS_GOOGLE_DESKTOP_CLIENT_ID,
    clientSecret: process.env.ACS_GOOGLE_DESKTOP_CLIENT_SECRET,
    openExternal: url => shell.openExternal(url)
  }) : null,
  dialogs: {
    async save(defaultPath) {
      const result = await dialog.showSaveDialog(mainWindow, { defaultPath, filters: backupFilters });
      return result.canceled ? null : result.filePath;
    },
    async open() {
      const { location, state } = await localDirectory.inspect();
      const result = await dialog.showOpenDialog(mainWindow, { filters: backupFilters, properties: ['openFile'],
        ...(state === 'ready' ? { defaultPath: location } : {}) });
      return result.canceled ? null : result.filePaths[0];
    }
  }
});
const { migrateLegacy } = require('./legacyStorageMigration.cjs');
let appOrigin = null;
let migrationStatus = null;
async function loadApp(port) {
  const window = mainWindow;
  const origin = 'http://127.0.0.1:' + port;
  try {
    let log = '';
    try {
      log = await fs.promises.readFile(logFilePath, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    migrationStatus = await migrateLegacy(projectStorage, BrowserWindow, window.webContents.session, log, origin);
    writeStartupLog('[Storage] Migrasi selesai. Origin gagal=' + migrationStatus.failures + ', rekaman baru untuk diperiksa=' + migrationStatus.archived);
  } catch {
    migrationStatus = { failed: true };
    writeStartupLog('[Storage] Migrasi legacy gagal. Data sumber dipertahankan.');
  }
  if (window.isDestroyed()) return;
  appOrigin = origin;
  void window.loadURL(origin);
}
function assertStorageSender(event) {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || !event.senderFrame ||
      event.senderFrame !== mainWindow.webContents.mainFrame ||
      !appOrigin || new URL(event.senderFrame.url).origin !== appOrigin) {
    throw new Error('Akses penyimpanan ditolak.');
  }
}

registerProjectOutput({
  ipcMain, channel: 'acs-project-output', authorize: assertStorageSender,
  readProject: async id => JSON.parse((await projectStorage.read()) ?? '{}')['projects/' + id],
  resolve: createProjectOutput({ documents: () => app.getPath('documents') }),
  openPath: location => shell.openPath(location),
});

ipcMain.handle('acs-storage-migration-status', (event) => {
  assertStorageSender(event);
  return migrationStatus;
});
ipcMain.handle('acs-storage-read', (event) => {
  assertStorageSender(event);
  return projectStorage.read();
});
ipcMain.handle('acs-storage-write', async (event, expected, raw, snapshot) => {
  assertStorageSender(event);
  await projectStorage.write(expected, raw, snapshot === true);
  if (expected !== raw) businessBackup.changed();
});
const cloudBackupActions = ['newKey', 'connect', 'disconnect', 'bindDirectory', 'pickDirectory', 'confirmDirectory',
  'cancelDirectory', 'automatic', 'exportFile', 'backupDrive', 'listDrive', 'previewDrive'];
for (const action of ['status', 'locationStatus', 'recreateLocation', 'openLocation', 'exportLocal', 'exportProject',
  'previewFile', 'unlockFile', 'cancelRestore', 'restore', ...cloudBackupActions]) {
  ipcMain.handle('acs-backup-' + action, (event, ...args) => {
    assertStorageSender(event);
    if (!googleDriveEnabled && cloudBackupActions.includes(action)) throw new Error('Google Drive dinonaktifkan pada rilis ini.');
    return businessBackup[action](...args);
  });
}
function getFreePort(callback) {
  const server = net.createServer();
  server.on('error', (err) => {
    writeStartupLog('[Electron] Failed to allocate a free local port.', err);
    callback(null);
  });
  server.listen(0, '127.0.0.1', () => {
    const port = server.address().port;
    server.close(() => {
      callback(port);
    });
  });
}

function checkServerReady(port, callback) {
  // ALCO Standard v2.2: Health check internal service (target HTTP 200)
  const req = http.get(`http://127.0.0.1:${port}/api/ping`, (res) => {
    writeStartupLog(`[Electron] Health check (/api/ping) returned HTTP ${res.statusCode}.`);
    if (res.statusCode === 200) {
      callback(true);
    } else {
      callback(false);
    }
  });
  req.on('error', (err) => {
    writeStartupLog(`[Electron] Health check failed on port ${port}.`, err);
    callback(false);
  });
  req.end();
}

function pollServer(port, callback) {
  let attempts = 0;
  const maxAttempts = 200; // 200 attempts * 100ms = 20 seconds
  const interval = setInterval(() => {
    checkServerReady(port, (ready) => {
      attempts++;
      if (ready) {
        clearInterval(interval);
        callback(true);
      } else if (attempts >= maxAttempts) {
        clearInterval(interval);
        callback(false);
      }
    });
  }, 100);
}

function createWindow() {
  logFilePath = path.join(app.getPath('userData'), 'startup.log');
  writeStartupLog('[Electron] Starting ALCO Creative System.');
  writeStartupLog(`[Electron] executable=${process.execPath}`);
  writeStartupLog(`[Electron] appPath=${app.getAppPath()}`);
  writeStartupLog(`[Electron] resourcesPath=${process.resourcesPath}`);

  const iconCandidates = [
    path.join(__dirname, '../alco-creative-system.ico'),
    path.join(app.getAppPath(), 'alco-creative-system.ico'),
    path.join(process.resourcesPath || '', 'alco-creative-system.ico'),
  ];
  let windowIcon;
  for (const candidate of iconCandidates) {
    if (candidate && fs.existsSync(candidate)) {
      windowIcon = candidate;
      break;
    }
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    title: "ALCO Creative System",
    autoHideMenuBar: true,
    ...(windowIcon ? { icon: windowIcon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const isDev = !app.isPackaged || process.env.NODE_ENV === 'development';

  if (isDev) {
    const port = process.env.PORT || 3101;
    writeStartupLog(`[Electron] Development mode detected. Loading http://127.0.0.1:${port}`);
    loadApp(port);
  } else {
    writeStartupLog('[Electron] Production mode detected. Selecting a dynamic available port...');
    getFreePort((port) => {
      if (!port) {
        loadStartupError('Port lokal tidak tersedia untuk menjalankan server aplikasi.');
        return;
      }

      writeStartupLog(`[Electron] Selected port ${port}. Launching background Express server...`);
      let unpackedDir = path.join(process.resourcesPath, 'app.asar.unpacked');
      let distDir = path.join(unpackedDir, 'dist');
      let serverPath = path.join(distDir, 'server.cjs');
      let firebaseConfigPath = path.join(unpackedDir, 'firebase-applet-config.json');

      if (!fs.existsSync(serverPath)) {
        // Fallback for unpacked development staging or non-asar layouts
        const appPathDist = path.join(app.getAppPath(), 'dist');
        if (fs.existsSync(path.join(appPathDist, 'server.cjs'))) {
          unpackedDir = app.getAppPath();
          distDir = appPathDist;
          serverPath = path.join(distDir, 'server.cjs');
          firebaseConfigPath = path.join(unpackedDir, 'firebase-applet-config.json');
        }
      }

      writeStartupLog(`[Electron] unpackedDir=${unpackedDir}`);
      writeStartupLog(`[Electron] distDir=${distDir}`);
      writeStartupLog(`[Electron] serverPath=${serverPath}`);
      writeStartupLog(`[Electron] firebaseConfigPath=${firebaseConfigPath}`);
      writeStartupLog(`[Electron] serverExists=${fs.existsSync(serverPath)}`);
      writeStartupLog(`[Electron] firebaseConfigExists=${fs.existsSync(firebaseConfigPath)}`);

      if (!fs.existsSync(serverPath)) {
        writeStartupLog('[Electron] Production server file is missing.');
        loadStartupError(`File server tidak ditemukan: ${serverPath}`);
        return;
      }

      const serverEnvironment = { ...process.env };
      delete serverEnvironment.ACS_GOOGLE_DESKTOP_CLIENT_ID;
      delete serverEnvironment.ACS_GOOGLE_DESKTOP_CLIENT_SECRET;
      serverProcess = spawn(process.execPath, [serverPath], {
        cwd: distDir,
        env: {
          ...serverEnvironment,
          ELECTRON_RUN_AS_NODE: '1',
          NODE_ENV: 'production',
          PORT: String(port),
          ELECTRON_RUN: 'true',
          APP_SERVER_DIR: distDir,
          FIREBASE_CONFIG_PATH: firebaseConfigPath
        },
        stdio: ['ignore', 'pipe', 'pipe']
      });

      writeStartupLog(`[Electron] Spawned server process pid=${serverProcess.pid}.`);

      serverProcess.stdout.on('data', (data) => {
        writeStartupLog(`[Server stdout] ${String(data).trimEnd()}`);
      });

      serverProcess.stderr.on('data', (data) => {
        writeStartupLog(`[Server stderr] ${String(data).trimEnd()}`);
      });

      serverProcess.on('error', (err) => {
        writeStartupLog('[Electron] Failed to start production express server:', err);
      });

      serverProcess.on('exit', (code, signal) => {
        writeStartupLog(`[Electron] Server process exited with code=${code} signal=${signal}.`);
      });

      pollServer(port, (success) => {
        if (success) {
          writeStartupLog(`[Electron] Server is ready on port ${port}. Loading URL...`);
          loadApp(port);
        } else {
          writeStartupLog('[Electron] Local server did not respond in time.');
          loadStartupError('Server lokal tidak merespons dalam batas waktu yang ditentukan.');
        }
      });
    });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function loadStartupError(reason) {
  writeStartupLog(`[Electron] Showing startup fallback. reason=${reason}`);
  const errorHtml = `
            <!DOCTYPE html>
            <html>
            <head>
              <meta charset="UTF-8">
              <title>ALCO Creative System Error</title>
              <style>
                body {
                  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                  background-color: #f8fafc;
                  color: #0f172a;
                  display: flex;
                  flex-direction: column;
                  align-items: center;
                  justify-content: center;
                  height: 100vh;
                  margin: 0;
                  text-align: center;
                }
                .container {
                  max-width: 480px;
                  padding: 32px;
                  background: white;
                  border-radius: 16px;
                  box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);
                  border: 1px solid #e2e8f0;
                }
                h1 { font-size: 20px; font-weight: 700; margin-bottom: 12px; color: #e11d48; }
                p { font-size: 14px; color: #475569; line-height: 1.6; margin-bottom: 24px; }
                button {
                  background-color: #0284c7;
                  color: white;
                  border: none;
                  padding: 10px 20px;
                  font-size: 14px;
                  font-weight: 600;
                  border-radius: 8px;
                  cursor: pointer;
                }
                button:hover { background-color: #0369a1; }
              </style>
            </head>
            <body>
              <div class="container">
                <h1>Koneksi Gagal</h1>
                <p>Gagal memulai server lokal untuk ALCO Creative System. Silakan coba buka kembali aplikasi ini atau hubungi tim teknis.</p>
                <button onclick="window.location.reload()">Muat Ulang</button>
              </div>
            </body>
            </html>
          `;
  mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(errorHtml)}`);
}

app.whenReady().then(() => {
  void businessBackup.initialize();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

let storageFlushed = false;
app.on('before-quit', (event) => {
  businessBackup.stop();
  if (!storageFlushed) {
    event.preventDefault();
    projectStorage.flush().then(() => {
      storageFlushed = true;
      app.quit();
    });
    return;
  }
  stopServerProcess();
});

app.on('window-all-closed', () => {
  stopServerProcess();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  stopServerProcess();
});

process.on('exit', () => {
  stopServerProcess();
});

process.on('SIGINT', () => {
  stopServerProcess();
  process.exit(0);
});

process.on('SIGTERM', () => {
  stopServerProcess();
  process.exit(0);
});
