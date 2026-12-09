# CiptaLife Rawat Inap

Aplikasi demo lokal berbahasa Indonesia untuk meninjau alur pasien rawat inap Puskesmas. Demo menggunakan data sintetis dan logo CiptaLife. Frontend memakai React dan Vite. API berjalan dengan Node.js 24 atau lebih baru dan SQLite bawaan Node.js.

## Jalankan di Windows

```powershell
npm.cmd ci
npm.cmd start
```

`npm.cmd start` membuat build produksi lalu menjalankan server. Buka [http://127.0.0.1:3000](http://127.0.0.1:3000). Database dibuat di `data/ciptalife.sqlite` saat pertama dijalankan. Perubahan tersimpan saat aplikasi dimulai ulang.

Untuk membuka demo dengan database baru tanpa menghapus data yang ada, hentikan server yang aktif atau pilih port kosong, lalu jalankan:

```powershell
$env:CIPTALIFE_PORT = '3001'
$env:CIPTALIFE_DB = './data/review-baru.sqlite'
npm.cmd start
```

## Coba alur menurut peran

Gunakan nama akun di kanan atas untuk beralih profesi. Demo dimulai sebagai **Ayu Pratiwi · Admin**.

1. **Loket** — buka **Kunjungan → Daftarkan pasien**. Pilih **Ya, pasien lama** lalu ketik nama (misalnya “lina” untuk RM-016) atau nomor RM, dan pilih dari hasil. Atau pilih **Belum, pasien baru**, isi biodata, dan simpan: sistem memeriksa data ganda lalu membuat nomor RM. Isi tujuan Poli atau IGD, penjamin, dan keluhan, lalu **Daftarkan kunjungan**. Kunjungan masuk daftar pelayanan dengan status Menunggu pemeriksaan.
   - **Dokter** — buka **Kunjungan** (atau **Ruang kerja dokter**) dan pilih **Catat keputusan**. Keputusan **Rawat Inap** beserta alasannya membuka tombol **Lanjutkan ke rawat inap** bagi loket.
   - **Loket (admisi)** — pilih **Lanjutkan ke rawat inap**. Data pasien, kunjungan asal, penjamin, dan alasan terisi otomatis. Pilih ruang, bed, dan waktu masuk. Bila ruang penuh, admisi tetap tersimpan **Menunggu Penempatan**. Dari episode itu pilih **Cek ulang bed** lalu **Tetapkan bed** saat bed tersedia, dan statusnya menjadi **Dirawat**. KJ-0002 pada data awal sudah siap diadmisi. Alur lengkap ada di [docs/alur-pendaftaran-rawat-inap.md](docs/alur-pendaftaran-rawat-inap.md).
2. **Perawat** — buka episode dari daftar **Menunggu Penempatan**. Tetapkan bed bila belum, tambahkan dokter lain dari daftar petugas, lalu catat status alergi dan asesmen atau observasi. Banner kuning tampil sampai status alergi dicatat, dan pemberian obat “Diberikan” ditolak sebelum itu. **Tugas & Tindakan** memuat realisasi, instruksi terbuka, serta operan. **Pindah ruang** menyimpan periode asal dan tujuan. Bed asal masuk pembersihan. Dari **Manajemen bed** perawat bisa mengonfirmasi kesiapan bed.
3. **Dokter** — buka pasien penugasan dari **Ruang kerja dokter**. Catat visite, buat instruksi, kirim resep atau order penunjang, dan tinjau hasil. Gunakan **Pulang & Rujuk** untuk mencatat keputusan, resume, dan edukasi. Petugas yang berwenang mencatat keluar aktual setelah serah terima.
4. **Farmasi dan penunjang** — pilih akun Farmasi, Laboratorium, atau Radiologi. Catat penyerahan atau hasil pada order yang masuk. Kembali ke akun Perawat dan buka tab **Obat** untuk mencatat pemberian, penundaan, atau penolakan beserta alasan.
5. **Kasir** — buka **Kasir → RI-021 → Lihat rincian**. Contoh ini berisi 25 jam di A-01, 6 jam di B-03, dan satu tindakan pada REG-RI-021. Klik **Kirim ke kasir** dan **Kirim ulang**. Jumlah sumber tetap tiga. Cari RM-008 di daftar pasien untuk melihat episode aktif RI-022 dengan pendaftaran berbeda.
6. **Admin atau Pengelola** — gunakan **Laporan BOR** untuk memilih periode. Admin dapat menyimulasikan kiriman SATUSEHAT/BPJS dan rekonsiliasi, menambah ruang dan bed, mengubah status bed, mengatur shift/radiologi, dan membuka log audit.

## Verifikasi

```powershell
npm.cmd run build
npm.cmd test
```

Pengujian mencakup U-01 sampai U-11 melalui logika transaksi SQLite dan API HTTP lokal sesuai skenario, ditambah regresi untuk temuan audit A-02 sampai A-09 dan A-19 di `test/audit-regression.test.js`. Lihat [matriks tiket dan hasil uji](docs/validasi-demo.md) dan [audit teknis beserta status tindak lanjut](docs/audit-teknis-ciptalife.md#9-status-tindak-lanjut-9-desember-2026). Tanggal, waktu, dan formulir menggunakan WIB.

## Rancangan dan cakupan

- `frontend/` berisi komponen React, state antarmuka, formulir pendaftaran/admisi, dan klien API. `public/` berisi CSS, logo, dan pembantu presentasi modul yang dipakai ulang sebagai elemen React.
- Vite membangun aset produksi di `dist/`. `server.js` menyajikan build dan API pada origin yang sama, termasuk URL navigasi hash yang digunakan sebelumnya.
- `src/domain.js` memeriksa peran, fasilitas, penugasan dokter, dan transisi status. `src/store.js` memakai transaksi SQLite untuk menyimpan data demo. `src/adapters.js` memuat simulasi kasir dan status integrasi eksternal.
- Data master berasal dari skenario sintetis, termasuk akun yang dapat dipilih tanpa autentikasi produksi. Admin demo mendapat akses pendaftaran. Dokter mengakses episode sesuai penugasan. Kedua akun perawat mewakili satu tim bangsal yang berbagi pasien dan tugas antarshift.
- Satu RM dapat memiliki banyak episode, dengan satu episode terbuka per fasilitas. Asal IGD atau Poli berupa nomor kunjungan (KJ) yang dibuat loket, dan satu admisi membuat satu pendaftaran rawat inap baru. Pencarian pasien berjalan di server dan hanya untuk loket dan admin. Dokter yang mencatat keputusan Rawat Inap menjadi dokter pertama (utama dalam prosedur demo) pada episode.
- BOR demo menggunakan jam hunian yang tumpang tindih dengan periode pengamatan dibagi jam kapasitas bed operasional pada periode yang sama. Pembersihan tetap bagian kapasitas operasional dan dikecualikan dari jumlah siap. Unit tanpa penyebut menampilkan “Tidak tersedia”.
- Registrasi lama, farmasi, penunjang, kasir, BPJS, dan SATUSEHAT memakai simulasi lokal. Tarif, pembulatan, SOP klinis, persetujuan Pak Indra, dan kesiapan pilot menunggu validasi pemilik masing-masing. Jalankan hanya dengan data sintetis pada alamat lokal.
