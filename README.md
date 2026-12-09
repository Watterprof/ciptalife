# CiptaLife Rawat Inap

Aplikasi demo lokal berbahasa Indonesia untuk meninjau alur pasien rawat inap Puskesmas. Demo menggunakan data sintetis dan logo yang diberikan. Aplikasi berjalan dengan Node.js 24 atau lebih baru dan SQLite bawaan Node.js.

## Jalankan di Windows

```powershell
npm.cmd start
```

Buka [http://127.0.0.1:3000](http://127.0.0.1:3000). Database dibuat di `data/ciptalife.sqlite` saat pertama dijalankan. Perubahan tersimpan saat aplikasi dimulai ulang.

Untuk membuka demo dengan database baru tanpa menghapus data yang ada, hentikan server yang aktif atau pilih port kosong, lalu jalankan:

```powershell
$env:CIPTALIFE_PORT = '3001'
$env:CIPTALIFE_DB = './data/review-baru.sqlite'
npm.cmd start
```

## Coba alur menurut peran

Gunakan nama akun di kanan atas untuk beralih profesi. Demo dimulai sebagai **Ayu Pratiwi · Admin**.

1. **Loket** — buka **Daftar pasien → Daftarkan pasien**. Untuk contoh baru, cari RM-016 (Lina Marlina), pilih IGD dan kunjungan asal yang ditawarkan. RM-017 dan RM-018 juga tersedia untuk latihan.
2. **Perawat** — buka episode dari daftar penerimaan. Pilih bed yang tersedia, tambahkan dokter dari daftar petugas, lalu catat asesmen atau observasi. **Tugas & Tindakan** memuat realisasi, instruksi terbuka, serta operan. **Pindah ruang** menyimpan periode asal dan tujuan. Bed asal masuk pembersihan. Dari **Manajemen bed** perawat bisa mengonfirmasi kesiapan bed.
3. **Dokter** — buka pasien penugasan dari **Ruang kerja dokter**. Catat visite, buat instruksi, kirim resep atau order penunjang, dan tinjau hasil. Gunakan **Pulang & Rujuk** untuk mencatat keputusan, resume, dan edukasi. Petugas yang berwenang mencatat keluar aktual setelah serah terima.
4. **Farmasi dan penunjang** — pilih akun Farmasi, Laboratorium, atau Radiologi. Catat penyerahan atau hasil pada order yang masuk. Kembali ke akun Perawat dan buka tab **Obat** untuk mencatat pemberian, penundaan, atau penolakan beserta alasan.
5. **Kasir** — buka **Kasir → RI-021 → Lihat rincian**. Contoh ini berisi 25 jam di A-01, 6 jam di B-03, dan satu tindakan pada REG-RI-021. Klik **Kirim ke kasir** dan **Kirim ulang**. Jumlah sumber tetap tiga. Cari RM-008 di daftar pasien untuk melihat episode aktif RI-022 dengan pendaftaran berbeda.
6. **Admin atau Pengelola** — gunakan **Laporan BOR** untuk memilih periode. Admin dapat menyimulasikan kiriman SATUSEHAT/BPJS dan rekonsiliasi, menambah ruang dan bed, mengubah status bed, mengatur shift/radiologi, dan membuka log audit.

## Verifikasi

```powershell
npm.cmd test
```

Pengujian mencakup U-01 sampai U-11 melalui logika transaksi SQLite dan API HTTP lokal sesuai skenario. Lihat [matriks tiket dan hasil uji](docs/validasi-demo.md). Tanggal, waktu, dan formulir menggunakan WIB.

## Rancangan dan cakupan

- `public/` berisi UI HTML, CSS, dan JavaScript. `server.js` melayani UI dan API lokal.
- `src/domain.js` memeriksa peran, fasilitas, penugasan dokter, dan transisi status. `src/store.js` memakai transaksi SQLite untuk menyimpan data demo. `src/adapters.js` memuat simulasi kasir dan status integrasi eksternal.
- Data master berasal dari skenario sintetis, termasuk akun yang dapat dipilih tanpa autentikasi produksi. Admin demo mendapat akses pendaftaran. Dokter mengakses episode sesuai penugasan. Kedua akun perawat mewakili satu tim bangsal yang berbagi pasien dan tugas antarshift.
- Satu RM dapat memiliki banyak episode, dengan satu episode terbuka per fasilitas. Asal IGD/rawat jalan memakai referensi sintetis dan satu pendaftaran rawat inap baru. Dokter pertama yang ditambahkan ditampilkan sebagai dokter utama dalam prosedur demo.
- BOR demo menggunakan jam hunian yang tumpang tindih dengan periode pengamatan dibagi jam kapasitas bed operasional pada periode yang sama. Pembersihan tetap bagian kapasitas operasional dan dikecualikan dari jumlah siap. Unit tanpa penyebut menampilkan “Tidak tersedia”.
- Registrasi lama, farmasi, penunjang, kasir, BPJS, dan SATUSEHAT memakai simulasi lokal. Tarif, pembulatan, SOP klinis, persetujuan Pak Indra, dan kesiapan pilot menunggu validasi pemilik masing-masing. Jalankan hanya dengan data sintetis pada alamat lokal.
