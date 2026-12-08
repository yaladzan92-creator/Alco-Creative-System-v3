# ACS Storage Profile V1

Baseline direktori `16943c7`. Kontrak [ALCO STORAGE STANDARD V1.1](https://chatgpt.com/library?file_id=libfile_c9b38e16d69481919b006e74fa5c6c3a&account_id=personal).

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

Lihat [Panduan konfigurasi dan uji live OAuth Desktop](ACS_GOOGLE_DRIVE_OAUTH_SETUP.md).

- Aktifkan Drive API di proyek Google Cloud. Siapkan OAuth client bertipe **Desktop app** dan jalankan Electron dengan environment `ACS_GOOGLE_DESKTOP_CLIENT_ID` serta `ACS_GOOGLE_DESKTOP_CLIENT_SECRET` jika client mengharuskannya. Konfigurasi ini dibaca proses Electron. Gunakan OAuth client yang sama pada perangkat yang akan melihat arsip melalui Drive. File `.acsb` yang sudah diunduh dapat dibuka secara lokal tanpa OAuth.
- Otorisasi memakai browser sistem, callback loopback, PKCE dan state, serta scope `drive.file`. Putuskan akun untuk menghapus konfigurasi dan token lokal. Berkas yang sudah ada di Drive serta data bisnis lokal tetap tersedia.
- Cadangan baru bernama `ACS-Business-*.acsb` ditulis hanya ke `My Drive/Aladzan Corpora Apps/ALCO Creative System/Backups`. Periksa izin berbagi yang diwarisi folder tujuan. Tidak ada penghapusan atau rotasi otomatis. Aplikasi memverifikasi parent, identitas produk, dan SHA-256 Drive sebelum menandai sukses. Backup kosong ditolak. Template awal sendiri tidak dihitung sebagai data bisnis. Konfigurasi merek dapat dicadangkan meski belum ada proyek. Versi yang sudah tersimpan tidak ditimpa.
- Mode otomatis perlu diaktifkan secara eksplisit dengan kunci pemulihan. Debounce 30 detik setelah penyimpanan, dengan deduplikasi isi bisnis. Pemilihan proyek aktif saja tidak menghasilkan versi baru. Retry otomatis mulai dari 15 detik dan dibatasi 15 menit per jeda. Tombol backup manual mencoba kembali sekali untuk kegagalan sementara. Antrean menyimpan ciphertext dan ID file Drive yang sama untuk menghindari duplikat, termasuk setelah restart. Backup otomatis berjalan saat Electron aktif. Pemakaian dan penyimpanan lokal tetap tersedia saat offline.
- Referensi implementasi [OAuth Desktop](https://developers.google.com/identity/protocols/oauth2/native-app), [Drive resumable upload](https://developers.google.com/workspace/drive/api/guides/manage-uploads), [Drive file IDs](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/generateIds), dan [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage).

## Google Drive Directory Standard V1.1

| ID | Gap baseline dan perilaku pilot |
| --- | --- |
| GD-01 | Sebelumnya tanpa induk bersama. ACS memeriksa ID induk yang terlihat langsung di root My Drive, menolak nama kembar yang terlihat saat pengikatan, dan tidak membuat atau mengedit induk. |
| GD-02 | Sebelumnya semua backup ditulis ke root. File baru ditulis ke subfolder ACS dan Backups terikat. Pengikatan memvalidasi ketiga nama, tipe folder, relasi parent dan kemampuan menambah file. |
| GD-03 | Sebelumnya hanya marker file privat. Pemetaan menyimpan ID Drive ketiga folder, ID root akun, `permissionId` akun, serta appId `alco-creative-system`, di pengaturan safeStorage yang ada. Folder produk dan Backups ditandai dengan `properties.alcoAppId` dan `properties.alcoDirectory`; folder induk tetap netral. |
| GD-04 | Sebelumnya tanpa resolusi folder. Restart menggunakan pemetaan persisten dan memvalidasi ulang. Setelah disconnect, masuk ulang atau pada perangkat baru, tetapkan kembali ID yang sama. Binding ulang terhadap folder bertanda benar tidak menulis ulang metadata. Kandidat ambigu, folder dipindah, atau folder tersembunyi oleh scope menghentikan operasi baru. |
| GD-05 | Sebelumnya listing menggunakan marker privat tanpa parent. Upload, daftar dan unduh baru memeriksa parent dan metadata ACS. Restore memverifikasi checksum Drive serta appId, versi, autentikasi, dan integritas dari berkas. |
| GD-06 | Scope tetap `drive.file`. Mengetahui ID, memberi akses kepada akun Google, atau memakai proyek Cloud bersama tidak membuktikan ACS mendapat akses. Ketiga folder harus terlihat dan berstatus `isAppAuthorized` untuk ACS. Picker belum terintegrasi, sehingga folder yang belum diberi akses untuk client ACS menjadi blocker. |
| GD-07 | **Lihat Backup Lama** membaca backup ACS bertanda lama di root secara terpisah, tanpa folder baru. Backup lama yang pernah dipindahkan dapat diunduh di Drive lalu dibuka lewat **Pilih Berkas Pemulihan**. Antrean lama memeriksa dulu apakah ID sudah tersimpan di root. Jika berkas belum ada, antrean hanya boleh ditulis ke folder ACS, dengan ID semula. |
| GD-08 | ACS tidak membuat, memindahkan, atau menghapus folder. Pengikatan eksplisit hanya dapat menambahkan dua atribut pada folder produk ACS dan Backups yang terpilih. Backup versi lain, folder induk dan folder produk lain tidak diedit. Retensi otomatis tetap nonaktif. |
| GD-09 | Akun Drive tetap opsional. Disconnect menghapus pengaturan akun/ikatan lokal tanpa menghapus backup cloud atau data bisnis. Token, lisensi dan Gemini API key tidak diekspor. |
| GD-10 | Dua namespace produk, izin, ID tetap lintas sesi, duplikasi terlihat, akses file lama, verifikasi checksum dan isolasi unduhan diuji dengan respons Drive tiruan. Pengujian dua produk dengan akun Google live dan perangkat/profil baru tetap menjadi gerbang rilis. |

## Audit cakupan dan risiko

| Data aktif | Perlakuan |
| --- | --- |
| Proyek dan media yang tertanam, niche, produk, angle, offer, dan copy | Masuk backup dengan ID yang sama. URL eksternal dicadangkan sebagai referensi dan kontennya tetap bergantung pada sumber eksternal. |
| Profil bisnis, pustaka karakter UGC, tiga jenis draf Landing Builder, dan pointer proyek aktif | Masuk backup bila berformat valid. Perubahan pointer saja tidak memicu unggahan versi baru. |
| Branding dan URL Content Engine | Branding masuk backup. URL yang memuat query, fragmen, atau kredensial dikecualikan. Saat sumber restore tidak membawa pengganti, rekaman lokal yang tidak dapat dipindahkan dipertahankan. Jika ada pengganti valid, versi sebelumnya tersedia pada snapshot lokal. |
| Arsip migrasi, snapshot, dan pengaturan keamanan | Tetap lokal. Kata sandi admin, konfigurasi prompt AI, feature flags, dan konfigurasi rollback tetap berasal dari perangkat tujuan. |
| Sesi browser, preferensi UI, token OAuth, Gemini API key, dan lisensi | Di luar ekspor bisnis. Refresh token dan kunci otomatis disimpan dengan safeStorage. Token akses berada di memori Electron. Putuskan Drive menghapus token lokal. |

- Kehilangan perangkat sebelum unggahan terverifikasi dapat menghilangkan edit yang masih berada di antrean. Snapshot restore berada pada perangkat yang sama. Cadangan Drive dan berkas offline tetap memerlukan kunci pemulihan.
- Batas 128 MiB berlaku per berkas terenkripsi. Pengujian dengan data besar dari penggunaan produksi masih diperlukan. Penyaringan rahasia memeriksa nama kolom dan format URL. Rahasia yang dimasukkan ke teks bebas atau media pengguna ikut tercakup sebagai konten bisnis.

## Verifikasi

| Status | Bukti |
| --- | --- |
| PASS | Suite Node 24/24, termasuk 29 pemeriksaan lisensi dalam suite lisensi. Mencakup pengikatan direktori, isolasi dua namespace, pembacaan backup legacy, penggunaan ulang ID antrean lama, dan regresi enkripsi, restore, rollback serta pemulihan offline. |
| PASS | Google OAuth dan Drive dengan respons tiruan. Scope dan PKCE, refresh token, retry manual dan otomatis, pemulihan antrean setelah restart, ID stabil, pemeriksaan checksum remote, serta ekspor lokal saat koneksi Drive tertahan. |
| PASS | Electron 44.1.1 pada Windows mengenkripsi fixture dengan safeStorage dan mendekripsinya setelah proses Electron dimulai ulang. |
| PASS | Harness Electron 44.1.1 pada profil sintetis: `seed`, `verify`, `restart`. Chromium Local Storage lintas origin, preload dan IPC asli, backup/list/restore dengan Drive tiruan, kunci salah, pembatalan, rollback akibat gagal baca ulang, dan persistensi setelah proses baru. Runtime diagnostik memakai GPU dalam proses dan sandbox renderer dinonaktifkan khusus fixture. |
| FAIL | Mode sandbox normal pada host pengujian: Chromium renderer `launch-failed`, exit code 49 sebelum seed. Mode aplikasi tetap memakai konfigurasi keamanan semula. |
| NOT RUN | Penerimaan GD-10 pada dua produk dengan akun Drive live, grant nyata folder induk lintas OAuth client, perangkat fisik kedua, dialog interaktif dan upgrade installer. OAuth client Desktop belum dikonfigurasi di lingkungan uji dan Picker belum disediakan ACS. |

Renderer migrasi sekarang memuat `about:blank` sebelum mengaktifkan perintah DevTools. Inisialisasi DevTools dan pembacaan masing-masing origin memiliki batas waktu. Jika gagal, startup mencatat kegagalan migrasi dan tetap membuka aplikasi dengan sumber lama utuh.

Status rilis **IMPLEMENTED, verifikasi rilis masih terbuka**.
