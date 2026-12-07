# ACS Storage Profile V1

Baseline integrasi `fe133df`. Kontrak [ALCO STORAGE STANDARD V1](https://chatgpt.com/library?file_id=libfile_941779fef370819181937115a35c7ade&account_id=personal).

## Penyimpanan dan kompatibilitas

- Sumber data aktif desktop adalah `userData/acs-storage/projects-v1.json`. IPC hanya menerima frame utama dari origin loopback aplikasi. Penulisan memakai antrean, perbandingan data sebelumnya, file sementara, flush, penggantian atomik, dan baca ulang. Kegagalan verifikasi memicu rollback yang turut diverifikasi.
- Migrasi yang sudah ada tetap berjalan. Electron memeriksa port loopback saat ini, histori di `startup.log`, dan port 3101 serta 3000. Konflik diarsipkan di penyimpanan lokal. Backup bisnis tidak menyertakan arsip migrasi. Riwayat origin tanpa catatan dan sessionStorage lama berada di luar jangkauan migrasi.
- Web mempertahankan database localStorage serta ekspor dan impor JSON proyek. Fitur backup bisnis dan Drive di profil ini khusus Electron. Format backup proyek lama tetap kompatibel. Import proyek membuat salinan baru dan terpisah dari pemulihan data bisnis penuh.
- Gemini API key tetap melalui mekanisme localStorage yang ada. Lisensi dan penyimpanan keamanan terpisah dari data bisnis.

## Backup data bisnis desktop

- Buka **Dashboard Proyek → Backup Bisnis**. Backup meliputi proyek dan media yang tersimpan di proyek, produk beserta angle, penawaran dan copy, niche, konfigurasi merek, profil bisnis, UGC Character Library, draf Landing Builder, pointer proyek aktif, dan URL Content Engine yang bebas kredensial dan parameter URL. Snapshot, identitas internal, token, API key, lisensi, dan arsip migrasi dikecualikan. Kredensial admin, konfigurasi prompt AI, feature flags, dan histori rollback pengaturan tetap lokal saat pemulihan konfigurasi merek.
- Berkas `.acsb` memuat app ID, versi skema dan format, timestamp UTC, ID perangkat acak, ID backup, serta SHA-256 ciphertext. AES-256-GCM mengautentikasi header dan isi. Batas file 128 MiB setelah pengodean. Ekspor lokal memakai dialog native dan verifikasi baca ulang. Nama berkas tujuan harus baru.
- Kunci pemulihan acak 256-bit dibuat di aplikasi. Simpan kode terpisah dari backup dan masukkan kembali di perangkat tujuan. Kunci yang salah atau hilang membuat berkas tidak dapat dibuka. Cadangan lama tetap memerlukan kunci yang dipakai saat dibuat. Kunci untuk mode otomatis dan refresh token Drive disimpan dengan Electron safeStorage. Konfigurasi dan token tidak diekspor.
- Pemulihan berkas atau Drive memeriksa versi, checksum, autentikasi, dan skema sebelum menampilkan ringkasan. Konfirmasi eksplisit mengganti koleksi bisnis yang tercakup, dengan arsip migrasi dan data luar cakupan tetap lokal. Perubahan sejak pratinjau membatalkan restore. Aplikasi membuat snapshot sebelum menulis dan memverifikasi hasil. Jika verifikasi gagal setelah penggantian, aplikasi mencoba rollback dan memverifikasi hasilnya. Muat ulang aplikasi setelah pemulihan berhasil.

## Google Drive opsional

- Aktifkan Drive API di proyek Google Cloud. Siapkan OAuth client bertipe **Desktop app** dan jalankan Electron dengan environment `ACS_GOOGLE_DESKTOP_CLIENT_ID` serta `ACS_GOOGLE_DESKTOP_CLIENT_SECRET` jika client mengharuskannya. Konfigurasi ini dibaca proses Electron. Gunakan OAuth client yang sama pada perangkat yang akan melihat arsip melalui Drive. File `.acsb` yang sudah diunduh dapat dibuka secara lokal tanpa OAuth.
- Otorisasi memakai browser sistem, callback loopback, PKCE dan state, serta scope `drive.file`. Putuskan akun untuk menghapus konfigurasi dan token lokal. Berkas yang sudah ada di Drive serta data bisnis lokal tetap tersedia.
- Cadangan baru dibuat sebagai file privat bernama `ACS-Business-*.acsb` di My Drive. Tidak ada penghapusan atau rotasi otomatis. Aplikasi memverifikasi SHA-256 Drive sebelum menandai sukses. Backup kosong ditolak. Template awal sendiri tidak dihitung sebagai data bisnis. Konfigurasi merek dapat dicadangkan meski belum ada proyek. Versi yang sudah tersimpan tidak ditimpa.
- Mode otomatis perlu diaktifkan secara eksplisit dengan kunci pemulihan. Debounce 30 detik setelah penyimpanan, dengan deduplikasi isi bisnis. Pemilihan proyek aktif saja tidak menghasilkan versi baru. Retry otomatis mulai dari 15 detik dan dibatasi 15 menit per jeda. Tombol backup manual mencoba kembali sekali untuk kegagalan sementara. Antrean menyimpan ciphertext dan ID file Drive yang sama untuk menghindari duplikat, termasuk setelah restart. Backup otomatis berjalan saat Electron aktif. Pemakaian dan penyimpanan lokal tetap tersedia saat offline.
- Referensi implementasi [OAuth Desktop](https://developers.google.com/identity/protocols/oauth2/native-app), [Drive resumable upload](https://developers.google.com/workspace/drive/api/guides/manage-uploads), [Drive file IDs](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/generateIds), dan [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage).

## Verifikasi

| Status | Bukti |
| --- | --- |
| PASS | Suite Node 20/20, termasuk 29 pemeriksaan lisensi dalam suite lisensi. Enkripsi dan checksum, kunci salah, backup kosong, verifikasi restore, snapshot, konflik, rollback, serta ekspor dan pemulihan offline pada dua profil berbeda. |
| PASS | Google OAuth dan Drive dengan respons tiruan. Scope dan PKCE, refresh token, retry manual dan otomatis, pemulihan antrean setelah restart, ID stabil, pemeriksaan checksum remote, serta ekspor lokal saat koneksi Drive tertahan. |
| PASS | Electron 44.1.1 pada Windows mengenkripsi fixture dengan safeStorage dan mendekripsinya setelah proses Electron dimulai ulang. |
| FAIL | Harness Electron 44.1.1 gagal saat membuka fixture loopback saat seeding (`ERR_FAILED`). Probe Chromium mencatat renderer `launch-failed` dengan exit code 49. |
| NOT RUN | Skenario IPC native setelah seed, dialog interaktif, Google OAuth/Drive live, upgrade installer, dan uji perangkat fisik kedua. OAuth client Desktop belum dikonfigurasi di lingkungan uji. |

Status rilis **IMPLEMENTED, verifikasi rilis masih terbuka**.
