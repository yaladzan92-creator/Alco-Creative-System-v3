import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface BackupStatus {
  googleDriveEnabled: boolean;
  configured: boolean;
  secure: boolean;
  connected: boolean;
  directoryConfigured: boolean;
  automatic: boolean;
  lastAt?: string;
  lastUnconfirmed?: boolean;
  error?: string;
}

interface BackupLocation {
  location: string;
  state: "first" | "ready" | "missing" | "inaccessible";
}

interface DriveBackup {
  id: string;
  name: string;
  createdTime: string;
}

interface RestorePreview {
  id: string;
  createdAt: string;
  records: number;
  projects: number;
}

interface BackupBridge {
  status(): Promise<BackupStatus>;
  locationStatus(): Promise<BackupLocation>;
  openLocation(): Promise<void>;
  recreateLocation(): Promise<string>;
  exportLocal(): Promise<string>;
  exportProject(raw: string): Promise<string>;
  newKey(): Promise<string>;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  pickDirectory(): Promise<{ needsCreation: boolean }>;
  confirmDirectory(create: boolean): Promise<void>;
  cancelDirectory(): Promise<void>;
  automatic(enabled: boolean, key?: string): Promise<void>;
  exportFile(key: string): Promise<boolean>;
  backupDrive(key?: string): Promise<{ completedAt: string }>;
  listDrive(legacy?: boolean): Promise<DriveBackup[]>;
  previewFile(): Promise<RestorePreview | { kind: "project"; raw: string } | { kind: "encrypted" } | null>;
  unlockFile(key: string): Promise<RestorePreview>;
  previewDrive(id: string, key: string, legacy?: boolean): Promise<RestorePreview>;
  cancelRestore(): Promise<void>;
  restore(id: string): Promise<void>;
}

declare global {
  interface Window { acsBusinessBackup?: BackupBridge }
}

interface BackupDialogProps {
  projects: { id: string; name: string }[];
  onExportProject: (project: { id: string; name: string }) => Promise<string | undefined>;
  onImportProject: (raw: string) => Promise<void>;
}

export function BusinessBackupDialog({ projects, onExportProject, onImportProject }: BackupDialogProps) {
  const bridge = window.acsBusinessBackup;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dismissible, setDismissible] = useState(false);
  const [key, setKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState<BackupStatus>();
  const [location, setLocation] = useState<BackupLocation>();
  const [confirmRecreate, setConfirmRecreate] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [encrypted, setEncrypted] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveBackup[]>([]);
  const [folderPlan, setFolderPlan] = useState<{ needsCreation: boolean } | null>(null);
  const [checkedMyDrive, setCheckedMyDrive] = useState(false);
  const [legacyFiles, setLegacyFiles] = useState(false);
  const [selected, setSelected] = useState("");
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    if (!open || !bridge) return;
    const refresh = () => {
      void bridge.status().then(setStatus).catch(() => {});
      void bridge.locationStatus().then(setLocation).catch(() => setLocation(undefined));
    };
    refresh();
    const timer = window.setInterval(refresh, 3_000);
    return () => window.clearInterval(timer);
  }, [open, bridge]);

  if (!bridge) return null;
  const hasKey = key.trim().length > 0;
  const project = projects.find(item => item.id === projectId) ?? projects[0];
  const locationBlocked = !location || location.state === "missing" || location.state === "inaccessible";

  async function loadFiles(legacy: boolean) {
    setDriveFiles([]);
    if (folderPlan) void bridge!.cancelDirectory().catch(() => {});
    setFolderPlan(null);
    setCheckedMyDrive(false);
    setSelected("");
    const files = await bridge!.listDrive(legacy);
    setLegacyFiles(legacy);
    setDriveFiles(files);
    setSelected(files[0]?.id ?? "");
    if (!files.length) setNotice(legacy ? "Belum ada backup lama ACS di root My Drive." : "Belum ada backup di folder Backups ACS.");
  }

  async function run(action: () => Promise<void>, canClose = false) {
    setBusy(true);
    setDismissible(canClose);
    setFailure("");
    setNotice("");
    try {
      await action();
      setStatus(await bridge!.status());
    } catch (error) {
      setFailure(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, "") :
        "Operasi backup gagal.");
    } finally {
      await bridge!.locationStatus().then(setLocation).catch(() => setLocation(undefined));
      setBusy(false);
      setDismissible(false);
    }
  }

  function close() {
    if (busy && !dismissible) return;
    if (restored) { window.location.reload(); return; }
    if (preview || encrypted) void bridge!.cancelRestore().catch(() => {});
    setPreview(null);
    setEncrypted(false);
    setConfirmRecreate(false);
    setOpen(false);
    setKey("");
    setShowKey(false);
    setFailure("");
    setNotice("");
    setDriveFiles([]);
    setSelected("");
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>Backup Bisnis</Button>
      <Dialog open={open} onOpenChange={next => { if (!next) close(); }}>
        <DialogContent showCloseButton={false} className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogTitle>Backup & Pulihkan Data Bisnis</DialogTitle>
          <DialogDescription>
            Backup baru tidak terenkripsi. Checksum mendeteksi kerusakan dan tidak mengautentikasi perubahan yang disengaja.
          </DialogDescription>
          <p className="text-sm font-semibold">Jangan hapus folder backup. Menghapus folder ini dapat menyebabkan kehilangan cadangan data Anda.</p>

          {restored ? (
            <p role="status">Pemulihan berhasil diverifikasi. Muat ulang untuk membuka data yang dipulihkan.</p>
          ) : preview ? (
            <div className="space-y-2">
              <p>{preview.projects} proyek dan {preview.records} rekaman bisnis dari {new Date(preview.createdAt).toLocaleString()}.</p>
              <p>Pemulihan mengganti data bisnis aktif. Aplikasi menyimpan snapshot lokal sebelum perubahan.</p>
              <DialogFooter>
                <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
                  await bridge.cancelRestore();
                  setPreview(null);
                })}>Batal</Button>
                <Button disabled={busy} onClick={() => void run(async () => {
                  const id = preview.id;
                  setPreview(null);
                  await bridge.restore(id);
                  setRestored(true);
                })}>Ganti Data dan Pulihkan</Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              {(encrypted || status?.googleDriveEnabled) && <fieldset disabled={busy} className="space-y-2">
                <label htmlFor="acs-recovery-key" className="text-sm font-semibold">Kunci pemulihan</label>
                <Input id="acs-recovery-key" type={showKey ? "text" : "password"} autoComplete="off"
                  spellCheck={false} value={key} onChange={event => setKey(event.target.value)} />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setShowKey(value => !value)}>{showKey ? "Sembunyikan" : "Tampilkan"} Kunci</Button>
                  {encrypted && <Button size="sm" disabled={!hasKey} onClick={() => void run(async () => {
                    setPreview(await bridge.unlockFile(key));
                    setEncrypted(false);
                    setKey("");
                  })}>Buka Backup Lama</Button>}
                  {status?.googleDriveEnabled && <Button size="sm" variant="outline" disabled={hasKey} onClick={() => void run(async () => {
                    setKey(await bridge.newKey());
                    setShowKey(true);
                    setNotice("Salin kunci ini ke tempat aman sebelum membuat backup. Kunci lama tetap diperlukan untuk backup lama.");
                  })}>Buat Kunci Baru</Button>}
                </div>
              </fieldset>}
              <fieldset disabled={busy} className="space-y-2 border-t pt-3">
                <legend className="text-sm font-semibold">Berkas lokal</legend>
                {location && <p className="break-all text-sm">{location.location}</p>}
                {location?.state === "first" && <p className="text-sm">Folder akan dibuat saat pertama kali digunakan.</p>}
                {location?.state === "inaccessible" && <p role="alert">Lokasi backup tidak dapat diakses. Periksa izin atau kondisi penyimpanan.</p>}
                {location?.state === "missing" && <div className="space-y-2">
                  <p role="alert">Folder backup sebelumnya hilang. Membuat ulang folder tidak memulihkan file lama.</p>
                  {confirmRecreate ? <div className="flex gap-2">
                    <Button variant="outline" onClick={() => setConfirmRecreate(false)}>Batal</Button>
                    <Button onClick={() => void run(async () => {
                      await bridge.recreateLocation();
                      setConfirmRecreate(false);
                      setNotice("Folder backup dibuat ulang.");
                    })}>Konfirmasi Buat Ulang</Button>
                  </div> : <Button variant="outline" onClick={() => setConfirmRecreate(true)}>Buat Ulang Folder</Button>}
                </div>}
                {project && <label className="block text-sm">
                  <span className="sr-only">Proyek yang dicadangkan</span>
                  <select className="w-full rounded border bg-background p-2" value={project.id}
                    onChange={event => setProjectId(event.target.value)}>
                    {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>}
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" disabled={locationBlocked} onClick={() => void run(() => bridge.openLocation())}>Buka Lokasi Backup</Button>
                  <Button variant="outline" disabled={!project || locationBlocked} onClick={() => void run(async () => {
                    if (project) setNotice("Backup proyek tersimpan di " + await onExportProject(project));
                  })}>Backup Proyek</Button>
                  <Button variant="outline" disabled={locationBlocked} onClick={() => void run(async () => {
                    setNotice("Backup keseluruhan tersimpan di " + await bridge.exportLocal());
                  })}>Backup Keseluruhan</Button>
                  <Button variant="outline" onClick={() => void run(async () => {
                    setEncrypted(false);
                    setKey("");
                    const result = await bridge.previewFile();
                    if (!result) return;
                    if ("kind" in result) {
                      if (result.kind === "encrypted") setEncrypted(true);
                      else {
                        await onImportProject(result.raw);
                        setOpen(false);
                      }
                    } else setPreview(result);
                  })}>Pulihkan Backup</Button>
                </div>
              </fieldset>
              {status?.googleDriveEnabled && <fieldset disabled={busy} className="space-y-2 border-t pt-3">
                <legend className="text-sm font-semibold">Google Drive (opsional)</legend>
                <p className="text-sm text-muted-foreground">
                  {status?.connected ? "Akun tersambung." : "Akun belum tersambung."}
                  {status?.connected && (status.directoryConfigured ? " Folder Backups terikat." : " Tetapkan folder Backups ACS.")}
                  {status?.automatic && " Backup otomatis aktif saat aplikasi berjalan."}
                  {status?.lastAt && " Backup terverifikasi terakhir " + new Date(status.lastAt).toLocaleString() + "."}
                  {status?.lastUnconfirmed && " Backup terakhir belum terkonfirmasi di Drive."}
                </p>
                {status && !status.configured && <p className="text-sm">OAuth Desktop Google belum dikonfigurasi.</p>}
                {status && !status.secure && <p className="text-sm">Penyimpanan aman sistem operasi tidak tersedia.</p>}
                <div className="flex flex-wrap gap-2">
                  {status?.connected || status?.error?.includes("Pengaturan") ? (
                    <Button size="sm" variant="outline" onClick={() => void run(async () => {
                      await bridge.disconnect();
                      setDriveFiles([]);
                      setSelected("");
                    })}>Putuskan Drive</Button>
                  ) : (
                    <Button size="sm" variant="outline" disabled={!status?.configured || !status.secure}
                      onClick={() => void run(() => bridge.connect(), true)}>Hubungkan Google Drive</Button>
                  )}
                  {status?.connected && <>
                    <Button size="sm" variant="outline" disabled={!status.directoryConfigured || (!status.automatic && !hasKey)}
                      onClick={() => void run(() => bridge.automatic(!status.automatic, key))}>
                      {status.automatic ? "Matikan Backup Otomatis" : "Aktifkan Backup Otomatis"}
                    </Button>
                    <Button size="sm" variant="outline" disabled={!status.directoryConfigured || (!hasKey && !status.automatic)} onClick={() => void run(async () => {
                      await bridge.backupDrive(key || undefined);
                    }, true)}>Backup ke Drive</Button>
                    <Button size="sm" variant="outline" disabled={!status.directoryConfigured}
                      onClick={() => void run(() => loadFiles(false), true)}>Lihat Backup Drive</Button>
                    <Button size="sm" variant="outline" onClick={() => void run(() => loadFiles(true), true)}>Lihat Backup Lama</Button>
                  </>}
                </div>
                {status?.connected && <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">Pilih Aladzan Corpora Apps di My Drive. Jika folder ACS sudah ada namun belum terlihat, pilih subfolder yang belum diberi akses melalui Picker.</p>
                  <Button size="sm" variant="outline" onClick={() => void run(async () => {
                    setFolderPlan(null);
                    setCheckedMyDrive(false);
                    setFolderPlan(await bridge.pickDirectory());
                  })}>Pilih Folder Drive</Button>
                  {folderPlan?.needsCreation && <label className="flex gap-2 text-sm">
                    <input type="checkbox" checked={checkedMyDrive} onChange={event => setCheckedMyDrive(event.target.checked)} />
                    Saya sudah memeriksa My Drive dan memastikan subfolder yang belum terlihat memang belum ada.
                  </label>}
                  {folderPlan && <Button size="sm" variant="outline" disabled={folderPlan.needsCreation && !checkedMyDrive}
                    onClick={() => void run(async () => {
                    await bridge.confirmDirectory(checkedMyDrive);
                    setFolderPlan(null);
                    setCheckedMyDrive(false);
                    setSelected("");
                    setDriveFiles([]);
                    setNotice("Jalur dan akses folder Backups ACS terverifikasi.");
                  })}>{folderPlan.needsCreation ? "Buat Subfolder ACS" : "Gunakan Folder"}</Button>}
                  {folderPlan && <Button size="sm" variant="ghost" onClick={() => void run(async () => {
                    await bridge.cancelDirectory();
                    setFolderPlan(null);
                    setCheckedMyDrive(false);
                  })}>Batal Memilih Folder</Button>}
                </div>}
                {driveFiles.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <label htmlFor="acs-drive-backup" className="text-sm">Pilih backup Drive</label>
                    <select id="acs-drive-backup" className="rounded border bg-background p-2 text-sm" value={selected}
                      onChange={event => setSelected(event.target.value)}>
                      {driveFiles.map(file => <option key={file.id} value={file.id}>
                        {new Date(file.createdTime).toLocaleString()} — {file.name}
                      </option>)}
                    </select>
                    <Button size="sm" variant="outline" disabled={!hasKey || !selected} onClick={() => void run(async () => {
                      setPreview(await bridge.previewDrive(selected, key, legacyFiles));
                    })}>Tinjau Pemulihan Drive</Button>
                  </div>
                )}
              </fieldset>}
            </div>
          )}
          {busy && <p role="status" className="text-sm">Memproses…</p>}
          {(failure || status?.error) && <p role="alert" className="text-sm text-destructive">{failure || status?.error}</p>}
          {notice && <p role="status" className="text-sm">{notice}</p>}
          {!preview && <DialogFooter>
            <Button variant="outline" disabled={busy && !dismissible} onClick={close}>{restored ? "Muat Ulang Aplikasi" : "Tutup"}</Button>
          </DialogFooter>}
        </DialogContent>
      </Dialog>
    </>
  );
}
