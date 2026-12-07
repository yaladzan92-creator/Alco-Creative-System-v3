const { contextBridge, ipcRenderer } = require('electron');

// Safe, minimal IPC exposure for ALCO License System
contextBridge.exposeInMainWorld('alcoLicense', {
  getStatus: () => ipcRenderer.invoke('alco-license-get-status'),
  getDeviceId: () => ipcRenderer.invoke('alco-license-get-device-id'),
  getRequestCode: (options) => ipcRenderer.invoke('alco-license-get-request-code', options),
  activate: (licenseKey) => ipcRenderer.invoke('alco-license-activate', licenseKey),
  removeLicense: () => ipcRenderer.invoke('alco-license-remove'),
  isElectron: true,
});

contextBridge.exposeInMainWorld('electron', {
  platform: process.platform,
  isElectron: true,
});

contextBridge.exposeInMainWorld('acsStorage', {
  migrationStatus: () => ipcRenderer.invoke('acs-storage-migration-status'),
  read: () => ipcRenderer.invoke('acs-storage-read'),
  write: (expected, raw, snapshot) => ipcRenderer.invoke('acs-storage-write', expected, raw, snapshot)
});

contextBridge.exposeInMainWorld('acsBusinessBackup', {
  status: () => ipcRenderer.invoke('acs-backup-status'),
  newKey: () => ipcRenderer.invoke('acs-backup-newKey'),
  connect: () => ipcRenderer.invoke('acs-backup-connect'),
  disconnect: () => ipcRenderer.invoke('acs-backup-disconnect'),
  automatic: (enabled, key) => ipcRenderer.invoke('acs-backup-automatic', enabled, key),
  exportFile: key => ipcRenderer.invoke('acs-backup-exportFile', key),
  backupDrive: key => ipcRenderer.invoke('acs-backup-backupDrive', key),
  listDrive: () => ipcRenderer.invoke('acs-backup-listDrive'),
  previewFile: key => ipcRenderer.invoke('acs-backup-previewFile', key),
  previewDrive: (id, key) => ipcRenderer.invoke('acs-backup-previewDrive', id, key),
  cancelRestore: () => ipcRenderer.invoke('acs-backup-cancelRestore'),
  restore: id => ipcRenderer.invoke('acs-backup-restore', id)
});
