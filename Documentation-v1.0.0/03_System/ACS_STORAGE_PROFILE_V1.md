# ACS Storage Profile V1

Baseline pilot Picker `787e01e`. Kontrak [ALCO STORAGE STANDARD V1.1](https://chatgpt.com/library?file_id=libfile_c9b38e16d69481919b006e74fa5c6c3a&account_id=personal).

## Rilis sementara backup lokal

Baseline `07aaa9b`. Keputusan rilis ini menyediakan ekspor proyek JSON dan backup bisnis `.acsb` versi 2 tanpa enkripsi atau Recovery Key. Format bisnis memakai appId `alco-creative-system`, schemaVersion 1, ID perangkat pseudonim, ID backup, waktu UTC dan checksum SHA-256 atas metadata dan proyeksi bisnis. Checksum mendeteksi kerusakan. Pihak yang mengubah isi dapat menghitung ulang checksum, sehingga checksum bukan autentikasi. Rilis ini sengaja menangguhkan Google Drive dan menjaga kompatibilitas baca format bisnis terenkripsi versi 1. Standar induk tidak berubah.

Lokasi backup desktop berasal dari Documents yang dikembalikan Electron.

```text
Aladzan Corpora Apps/
  BACA SAYA - PENTING.txt
  ALCO Creative System/
    Backups/
      Projects/
      Full Backup/
```

- Folder dibuat ketika pengguna membuka lokasi atau menyimpan backup pertama. Aplikasi menggunakan nama unik, pembuatan file eksklusif, flush dan pembacaan kembali sebelum melaporkan sukses. Aplikasi tidak menimpa backup atau catatan yang sudah ada. Penanda di userData membedakan penggunaan pertama, folder hilang, serta kesalahan izin atau I/O. Pembuatan ulang membutuhkan konfirmasi dan tidak mengembalikan file lama. Database aktif tetap di userData. Tidak ada pemindahan backup, perubahan ACL, atau perubahan konfigurasi uninstall. Lokasi backup berada di luar direktori instalasi.
- **Pulihkan Backup** menerima file lokal JSON proyek serta `.acsb` bisnis versi 1 dan 2 sampai 128 MiB. Proyek melewati alur import-as-copy dan konfirmasi yang sudah ada. Backup bisnis versi 1 meminta key setelah file dikenali dan checksum ciphertext diperiksa. Versi 2 diverifikasi langsung. Restore bisnis memakai preview, konfirmasi, snapshot, verifikasi tulis, rollback dan perlindungan rekaman lokal sebagaimana sebelumnya.
- Export proyek mempertahankan data proyek yang tersimpan dan media tertanam. Referensi URL publik tetap berupa referensi, bukan salinan berkas remote. Draf eksternal dalam koleksi bisnis terpisah dicakup oleh full backup. Ekspor lokal menyaring kolom kredensial terstruktur dan URL autentikasi yang dikenali. Lisensi, token, konfigurasi Drive, serta API key lokal berada di luar proyeksi. Rahasia yang sengaja ditulis di teks bebas atau disematkan di media tidak dapat dikenali dengan andal.
- HOLD dikendalikan oleh `electron/releaseConfig.cjs`. Saat HOLD, client Drive tidak dibuat, startup tidak membuka konfigurasi Drive, scheduler tidak aktif, UI Drive tersembunyi dan IPC cloud ditolak. Pengaturan, token, folder mapping, dan antrean lama tetap di tempatnya. Catatan Drive di bawah mendeskripsikan implementasi yang ditangguhkan.
- Web tetap memakai alur unduh dan impor proyek existing. Folder Documents dan backup keseluruhan tersedia di Electron.

## Penyimpanan dan kompatibilitas

- Sumber data aktif desktop adalah `userData/acs-storage/projects-v1.json`. IPC hanya menerima frame utama dari origin loopback aplikasi. Penulisan memakai antrean, perbandingan data sebelumnya, file sementara, flush, penggantian atomik, dan baca ulang. Kegagalan verifikasi memicu rollback yang turut diverifikasi.
- Migrasi yang sudah ada tetap berjalan. Electron memeriksa port loopback saat ini, histori di `startup.log`, dan port 3101 serta 3000. Konflik diarsipkan di penyimpanan lokal. Backup bisnis tidak menyertakan arsip migrasi. Riwayat origin tanpa catatan dan sessionStorage lama berada di luar jangkauan migrasi.
- Web mempertahankan database localStorage serta ekspor dan impor JSON proyek. Fitur backup bisnis dan Drive di profil ini khusus Electron. Format backup proyek lama tetap kompatibel. Import proyek membuat salinan baru dan terpisah dari pemulihan data bisnis penuh.
- Gemini API key tetap melalui mekanisme localStorage yang ada. Lisensi dan penyimpanan keamanan terpisah dari data bisnis.

## Backup data bisnis desktop

- Buka **Dashboard Proyek → Backup Bisnis**. Backup meliputi proyek dan media yang tersimpan di proyek, produk beserta angle, penawaran dan copy, niche, konfigurasi merek, profil bisnis, UGC Character Library, draf Landing Builder, pointer proyek aktif, dan URL Content Engine yang bebas kredensial dan parameter URL. Snapshot, identitas internal, token, API key, lisensi, dan arsip migrasi dikecualikan. Kredensial admin, konfigurasi prompt AI, feature flags, dan histori rollback pengaturan tetap lokal saat pemulihan konfigurasi merek.
- Format bisnis terenkripsi versi 1 yang masih dapat dipulihkan memuat app ID, versi skema dan format, timestamp UTC, ID perangkat acak, ID backup, serta SHA-256 ciphertext. AES-256-GCM mengautentikasi header dan isi. Batas file 128 MiB setelah pengodean. Ekspor lokal memakai dialog native dan verifikasi baca ulang. Nama berkas tujuan harus baru.
- Pada implementasi terenkripsi sebelumnya, aplikasi membuat kunci pemulihan acak 256-bit. Simpan kode terpisah dari backup dan masukkan kembali di perangkat tujuan. Kunci yang salah atau hilang membuat berkas tidak dapat dibuka. Cadangan lama tetap memerlukan kunci yang dipakai saat dibuat. Kunci untuk mode otomatis dan refresh token Drive disimpan dengan Electron safeStorage. Konfigurasi dan token tidak diekspor.
- Pemulihan berkas atau Drive memeriksa versi, checksum, autentikasi, dan skema sebelum menampilkan ringkasan. Konfirmasi eksplisit mengganti koleksi bisnis yang tercakup, dengan arsip migrasi dan data luar cakupan tetap lokal. Perubahan sejak pratinjau membatalkan restore. Aplikasi membuat snapshot sebelum menulis dan memverifikasi hasil. Jika verifikasi gagal setelah penggantian, aplikasi mencoba rollback dan memverifikasi hasilnya. Muat ulang aplikasi setelah pemulihan berhasil.

## Google Drive opsional (ditangguhkan)

Lihat [Panduan konfigurasi dan uji live OAuth Desktop](ACS_GOOGLE_DRIVE_OAUTH_SETUP.md).

- Aktifkan Drive API di proyek Google Cloud. Siapkan OAuth client bertipe **Desktop app** dan jalankan Electron dengan environment `ACS_GOOGLE_DESKTOP_CLIENT_ID` serta `ACS_GOOGLE_DESKTOP_CLIENT_SECRET` jika client mengharuskannya. Konfigurasi ini dibaca proses Electron. Gunakan OAuth client yang sama pada perangkat yang akan melihat arsip melalui Drive. File `.acsb` yang sudah diunduh dapat dibuka secara lokal tanpa OAuth.
- Otorisasi memakai browser sistem, callback loopback, PKCE dan state, serta scope `drive.file`. Putuskan akun untuk menghapus konfigurasi dan token lokal. Berkas yang sudah ada di Drive serta data bisnis lokal tetap tersedia.
- Cadangan baru bernama `ACS-Business-*.acsb` ditulis hanya ke `My Drive/Aladzan Corpora Apps/ALCO Creative System/Backups`. Periksa izin berbagi yang diwarisi folder tujuan. Tidak ada penghapusan atau rotasi otomatis. Aplikasi memverifikasi parent, identitas produk, dan SHA-256 Drive sebelum menandai sukses. Backup kosong ditolak. Template awal sendiri tidak dihitung sebagai data bisnis. Konfigurasi merek dapat dicadangkan meski belum ada proyek. Versi yang sudah tersimpan tidak ditimpa.
- Mode otomatis perlu diaktifkan secara eksplisit dengan kunci pemulihan. Debounce 30 detik setelah penyimpanan, dengan deduplikasi isi bisnis. Pemilihan proyek aktif saja tidak menghasilkan versi baru. Retry otomatis mulai dari 15 detik dan dibatasi 15 menit per jeda. Tombol backup manual mencoba kembali sekali untuk kegagalan sementara. Antrean menyimpan ciphertext dan ID file Drive yang sama untuk menghindari duplikat, termasuk setelah restart. Backup otomatis berjalan saat Electron aktif. Pemakaian dan penyimpanan lokal tetap tersedia saat offline.
- Referensi implementasi [OAuth Desktop](https://developers.google.com/identity/protocols/oauth2/native-app), [Drive resumable upload](https://developers.google.com/workspace/drive/api/guides/manage-uploads), [Drive file IDs](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/generateIds), dan [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage).

Pemeriksaan backup terakhir memakai ID, parent, metadata ACS dan SHA-256 dari Drive. Pada mode otomatis, hasil verifikasi berlaku hingga 15 menit dalam proses berjalan. Pemeriksaan dijadwalkan lagi setelah berhasil, termasuk tanpa perubahan data, dan restart memulai dengan status belum terkonfirmasi. Backup manual selalu memverifikasi ulang sebelum memakai cadangan dengan fingerprint sama.

File yang terkonfirmasi berada di sampah dapat diganti memakai ID baru. Respons 404 tanpa bukti tersebut berarti file tidak tersedia atau izin baca berubah. Mode otomatis menahan unggahan pengganti sampai pengguna memeriksa Drive dan meminta backup manual. Jika izin ditolak, checksum berbeda atau jaringan bermasalah, status valid dihapus. Gangguan sementara dijadwalkan ulang. Retry unggahan tetap memakai ID dan ciphertext yang tercatat pada antrean.

## Google Drive Directory Standard V1.1

| ID | Gap baseline dan perilaku pilot |
| --- | --- |
| GD-01 | Sebelumnya tanpa induk bersama. ACS memeriksa ID induk yang terlihat langsung di root My Drive, menolak nama kembar yang terlihat saat pengikatan, dan tidak membuat atau mengedit induk. |
| GD-02 | Sebelumnya semua backup ditulis ke root. File baru ditulis ke subfolder ACS dan Backups terikat. Pengikatan memvalidasi ketiga nama, tipe folder, relasi parent dan kemampuan menambah file. |
| GD-03 | Sebelumnya hanya marker file privat. Pemetaan menyimpan ID Drive ketiga folder, ID root akun, `permissionId` akun, serta appId `alco-creative-system`, di pengaturan safeStorage yang ada. Folder produk dan Backups ditandai dengan `properties.alcoAppId` dan `properties.alcoDirectory`; folder induk tetap netral. |
| GD-04 | Picker mengembalikan ID tanpa input manual. ACS menyimpan reservasi folder sebelum pembuatan dan memakai kembali ID itu setelah retry atau restart. Pengikatan memvalidasi ulang akun, parent, metadata dan kandidat yang terlihat. Hasil ambigu menghentikan operasi. |
| GD-05 | Sebelumnya listing menggunakan marker privat tanpa parent. Upload, daftar dan unduh baru memeriksa parent dan metadata ACS. Restore memverifikasi checksum Drive serta appId, versi, autentikasi, dan integritas dari berkas. |
| GD-06 | Picker Desktop native memakai browser sistem, OAuth Desktop, PKCE, state, dan scope tunggal `drive.file`. Pemilihan induk saja belum membuktikan akses pada subfolder yang sudah ada. Ketiga folder harus dapat diverifikasi untuk client ACS. |
| GD-07 | **Lihat Backup Lama** membaca backup ACS bertanda lama di root secara terpisah, tanpa folder baru. Backup lama yang pernah dipindahkan dapat diunduh di Drive lalu dibuka lewat **Pilih Berkas Pemulihan**. Antrean lama memeriksa dulu apakah ID sudah tersimpan di root. Jika berkas belum ada, antrean hanya boleh ditulis ke folder ACS, dengan ID semula. |
| GD-08 | ACS membuat subfolder produk dan Backups yang belum ada setelah induk terverifikasi dan pengguna mengonfirmasi hasil pemeriksaan di My Drive. ACS tidak membuat atau mengedit induk bersama, dan tidak memindahkan atau menghapus backup lama. |
| GD-09 | Akun Drive tetap opsional. Disconnect menghapus pengaturan akun/ikatan lokal tanpa menghapus backup cloud atau data bisnis. Token, lisensi dan Gemini API key tidak diekspor. |
| GD-10 | OAuth/Picker tiruan dan dua namespace simulasi menguji validasi akun, konflik, isolasi serta pemakaian kembali reservasi. Uji grant induk bersama dengan dua produk nyata dan profil baru masih terbuka. |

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

## Verifikasi rilis lokal

| Status | Bukti |
| --- | --- |
| PASS | 33/33 tes Node dan 29/29 pemeriksaan lisensi. Mencakup proyek JSON lama, dua format bisnis, penyaringan kredensial, file rusak, checksum salah, konfirmasi, snapshot, folder hilang, izin dan I/O, serta konfigurasi dan antrean Drive lama yang dipertahankan saat HOLD. |
| PASS | Harness Electron 44.1.1 diagnostik `seed → verify → restart` menggunakan profil sementara. IPC berotorisasi, penolakan operasi Drive, tujuan tetap untuk shell.openPath, ekspor dan restore versi 2, cancel, rollback, dan restart. Dialog dan panggilan shell ditirukan. |
| FAIL | Renderer pada host pengujian gagal mulai di mode sandbox normal dengan exit code 49. Hanya fixture diagnostik memakai renderer tanpa sandbox. |
| NOT RUN | Dialog Windows dan File Explorer interaktif serta upgrade dan uninstall installer nyata. Drive live ditunda dan GD-10 tetap terbuka. |

Status **IMPLEMENTED**. Sebelum rilis komersial, verifikasi alur pada Windows dengan sandbox normal dan jalankan smoke test upgrade dan uninstall yang memeriksa cadangan di Documents.
