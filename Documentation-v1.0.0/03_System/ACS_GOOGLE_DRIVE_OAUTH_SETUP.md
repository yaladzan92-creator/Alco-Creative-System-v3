# Konfigurasi Google Drive Backup di ACS Desktop

## Google Cloud

1. Pilih proyek Google Cloud dan aktifkan **Google Drive API**.
2. Di **Google Auth Platform**, lengkapi Branding dan Audience. Jika audience External masih berstatus Testing, tambahkan akun Google uji ke **Test users**. Refresh token untuk aplikasi External dalam status Testing umumnya kedaluwarsa setelah tujuh hari untuk scope Drive.
3. Di Clients, buat OAuth client bertipe **Desktop app**. ACS membuka browser sistem dan memakai callback HTTP loopback pada port lokal dinamis dengan PKCE. Scope yang diminta adalah `https://www.googleapis.com/auth/drive.file`.
4. Gunakan client ID yang sama pada perangkat yang perlu menampilkan daftar backup Drive akun tersebut. Simpan kunci pemulihan terpisah dari file backup.

Rujukan [OAuth Desktop](https://developers.google.com/identity/protocols/oauth2/native-app), [masa berlaku refresh token](https://developers.google.com/identity/protocols/oauth2#expiration), dan [scope Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

## Development dan aplikasi terpasang

Tutup proses ACS yang sedang aktif sebelum menjalankan perintah. ACS mengambil variabel dari proses Electron saat startup. File `.env` untuk server development tidak otomatis mengatur proses Electron.

Di PowerShell 7, masukkan client ID dan client secret yang disediakan untuk client Desktop tersebut. Kosongkan input secret jika tidak diperlukan. Nilai hanya berlaku untuk sesi PowerShell dan proses yang dijalankannya.

```powershell
$env:ACS_GOOGLE_DESKTOP_CLIENT_ID = Read-Host 'Google Desktop OAuth client ID'
$oauthDesktopSecret = Read-Host 'Google Desktop OAuth client secret (jika ada)' -MaskInput
if ($oauthDesktopSecret) {
    $env:ACS_GOOGLE_DESKTOP_CLIENT_SECRET = $oauthDesktopSecret
} else {
    Remove-Item Env:ACS_GOOGLE_DESKTOP_CLIENT_SECRET -ErrorAction SilentlyContinue
}
Remove-Variable oauthDesktopSecret
```

Untuk development, jalankan `npm run dev` dari root repo pada terminal lain tanpa variabel OAuth. Setelah server tersedia di `http://127.0.0.1:3101`, jalankan Electron dari root repo pada sesi PowerShell yang berisi variabel OAuth.

```powershell
& .\node_modules\.bin\electron.cmd .
```

Untuk aplikasi terpasang, ambil lokasi executable dari properti shortcut, lalu jalankan dari sesi PowerShell yang sama. Gunakan versi terpasang yang sudah memuat fitur Backup Bisnis.

```powershell
$acsExe = Read-Host 'Path lengkap ALCO Creative System.exe tanpa tanda kutip'
if (!(Test-Path -LiteralPath $acsExe -PathType Leaf)) { throw 'Executable ACS tidak ditemukan' }
& $acsExe
```

Jika dijalankan dari shortcut, atur variabel lingkungan Windows pada akun pengguna sebelum peluncuran dan pastikan proses peluncur menerima environment terbaru. Jangan menaruh client secret di argumen shortcut, source, atau log. Setelah selesai menguji lewat PowerShell, tutup aplikasi sebelum mengakhiri sesi atau membersihkan variabel tersebut.

## Tetapkan direktori Google Drive V1.1

1. Buka **My Drive** di browser sebagai akun yang dihubungkan ke ACS. Gunakan folder `Aladzan Corpora Apps` yang sudah ada. Jika langkah ini dilakukan pertama kali, periksa dulu tidak ada duplikat, lalu buat folder yang belum ada hingga jalur `Aladzan Corpora Apps / ALCO Creative System / Backups`. Gunakan folder sungguhan di My Drive. Shared Drives dan shortcut tidak cocok dengan jalur ini.
2. Buka folder Backups dan salin ID sesudah `/folders/` pada alamat Drive. Tinjau izin berbagi yang diwarisi. Buka **Dashboard Proyek → Backup Bisnis**, hubungkan akun, masukkan ID, lalu klik **Tetapkan Folder**.
3. ACS membaca ketiga folder memakai token `drive.file`, memeriksa parent, identitas akun dan kemampuan menambah file, serta menandai dua folder khusus ACS. Aplikasi tidak mengubah induk bersama. ID tersimpan sampai akun diputus. Pada profil baru atau setelah login ulang, gunakan ID Backups yang sama untuk mengikat ulang.
4. Jika muncul `403`, `404`, atau folder tidak terlihat, pastikan OAuth client ACS memang memiliki grant per folder. ID saja dan berbagi folder ke alamat email tidak memberikan grant aplikasi. Grant folder yang sudah ada dapat diberikan melalui alur Google Picker yang menggunakan proyek/client yang sesuai. ACS pilot belum menyediakan Picker sendiri. Bila grant tersebut belum tersedia, hentikan alur Drive dan gunakan **Simpan Backup**. Jangan membuat struktur kedua atau menaikkan scope sebagai jalan pintas. [Scope Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) dan [Google Picker](https://developers.google.com/workspace/drive/picker/guides/web-picker).
5. **Lihat Backup Lama** tetap tersedia tanpa ikatan folder. Untuk backup lama yang telah dipindahkan dari root, unduh berkas `.acsb` dari Drive lalu gunakan **Pilih Berkas Pemulihan**.

## Uji live dengan akun dan profil uji

- Buka **Dashboard Proyek → Backup Bisnis**. Hubungkan Drive dan konfirmasi izin Google. Buat proyek sintetis dengan teks dan media. Buat recovery key dan simpan secara terpisah.
- Ikat folder dan buat backup manual. Periksa status terverifikasi, daftar ACS, dan pastikan file baru muncul di folder Backups ACS. Buat edit kedua lalu uji backup otomatis setelah debounce. Ulangi dengan koneksi sengaja terputus dan periksa data lokal masih dapat diakses serta backup berhasil setelah koneksi pulih.
- Dari produk ALCO kedua, validasi ID induk yang sama dengan OAuth client produk itu. Periksa ID folder produk dan Backups berbeda. Ulangi setelah login ulang dan pada profil baru. Uji akses ditolak, nama kembar, dan ID folder produk lain. Pastikan pencarian serta restore ACS hanya menerima backup ACS. Bagian ini masih perlu akun dan dua produk yang dapat diuji live.
- Buka backup di profil atau perangkat uji kedua dengan akun dan client yang sama. Uji kunci salah, batalkan pratinjau yang benar, lalu konfirmasi restore. Bandingkan isi proyek dan media setelah reload. Uji pula file `.acsb` lokal tanpa akun Google.
- Jika OAuth menolak akses, periksa tipe client, akun test user, status publikasi, dan kebijakan administrator Workspace. Jika refresh token kedaluwarsa, putuskan koneksi lokal lalu sambungkan kembali. Putuskan koneksi lokal tidak mencabut grant di akun Google. Cabut akses di akun Google jika ingin menghentikan otorisasi di sana.

Gunakan profil dengan data sintetis karena konfirmasi restore mengganti koleksi bisnis aktif. Untuk pengujian rollback tanpa mengganggu instalasi, gunakan harness Electron yang menyuntikkan kegagalan baca ulang pada profil sementara.

## Harness Electron

Jalankan dari root repo dengan executable Electron mandiri. Harness memakai profil sementara, Chrome Local Storage asli, IPC produksi, dan provider Drive tiruan. Hasil tercatat dalam `report-*.txt` di profil tersebut.

```powershell
$runtime = Read-Host 'Path lengkap electron.exe mandiri tanpa tanda kutip'
$harness = (Resolve-Path -LiteralPath test/desktopStorageIntegration.cjs).Path
$profile = Join-Path ([IO.Path]::GetTempPath()) ('acs-test-user-data-' + [guid]::NewGuid())
foreach ($stage in 'seed', 'verify', 'restart') {
    $argumentLine = '"{0}" {1} "{2}"' -f $harness, $stage, $profile
    $process = Start-Process -FilePath $runtime -ArgumentList $argumentLine -Wait -PassThru -WindowStyle Hidden
    Get-Content -LiteralPath (Join-Path $profile ('report-' + $stage + '.txt'))
    if ($process.ExitCode -ne 0) { throw "Harness gagal pada tahap $stage" }
}
```
