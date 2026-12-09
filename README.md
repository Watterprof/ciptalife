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

## Data demo: seed dan reset

```powershell
npm.cmd run seed:demo
```

Membuat data demo bila database belum ada. Bila data demo versi yang sama sudah ada, perintah ini tidak mengubah apa pun, sehingga aman dijalankan ulang tanpa data ganda.

```powershell
npm.cmd run reset:demo
```

Membuat ulang data demo dan menyimpan salinan cadangan `*.backup-<waktu>.sqlite` lebih dulu. Kedua perintah menolak database yang tidak bertanda demo (fasilitas selain `PKM-DEMO`). Pakai `$env:CIPTALIFE_DB` untuk menargetkan berkas lain. Hentikan server sebelum reset agar tampilan tidak memakai sesi lama.

Data demo mencakup 81 pasien fiktif, 64 kunjungan Poli/IGD, dan 26 episode rawat inap. Riwayat dua minggu dibuat lewat perintah aplikasi yang sama dengan UI dan mencakup antrean, admisi, perpindahan bed, catatan klinis, resep, retur, penunjang, rujukan, dan pembayaran. Pengelola bisa melihat BOR 3 dan 7 hari. Admin bisa membuka contoh integrasi terkonfirmasi dan menunggu rekonsiliasi.

| Pasien sintetis | Untuk dicoba |
| --- | --- |
| Rudi Hartono | Tagihan contoh Rp1.190.000: Kelas I tepat 48 jam, 1 tindakan, 2 unit obat, 3 pak kasa, 1 visite. Status Draf, siap diverifikasi dari **Kasir**. |
| Arif Nugroho (KJ terakhir) | Antrean Poli Umum. Teruskan manual: dokter memeriksa, keputusan rawat inap, admisi, bed. |
| Sari Wulandari | Dirawat 3 hari: pindah Kelas II → III, CPPT dan observasi beberapa hari, dispensing parsial, retur, koreksi eMAR, BMHP paket, dua item tanpa tarif. |
| Wati Suryani | Pasien lama dengan kunjungan sebelumnya; tagihan Final dan Lunas; biaya lab IGD dibukukan di kunjungan asal. |
| Yusuf Maulana | Rujukan mendesak dari rawat inap; tagihan masih Draf. |
| Bayu Aji, Ani Rahmawati, Hasan Basri, Eko Prasetyo | Dasbor Pemeriksaan: rujukan dari IGD, hasil baru belum ditinjau, menunggu hasil, selesai diperiksa. |
| Mira Puspita, Bagas Setiawan | Stasiun perawat menampilkan pasien menunggu bed isolasi dan pasien dengan rencana pulang yang menunggu keluar aktual. |
| Nadia Larasati, Rangga Prakoso, Hana Aprilia, Eko Prasetyo | Farmasi menampilkan resep Poli/IGD menunggu verifikasi, sudah diverifikasi, diserahkan sebagian, dan selesai. |
| Hasan Basri, Dian Maharani | Laboratorium dan Radiologi masing-masing punya order yang masih menunggu hasil. |

## Akun demo

Ganti akun dari nama di kanan atas. Tidak ada kata sandi; akun hanya untuk demo lokal.

| Akun | Peran | Mulai dari |
| --- | --- | --- |
| Ayu Pratiwi | Admin | Dapat **membuka semua menu dan membaca semua data** (klinis, obat, penunjang, tagihan, tarif, stok, audit). Aksi tulis klinis tetap hanya untuk profesi terkait; admin mengelola pendaftaran, bed, tarif, stok, dan pengaturan |
| Nanda Putri | Loket | Kunjungan Poli/IGD, admisi |
| dr. Nadia Putri | Dokter (IGD, Poli Umum, Poli KIA) | Ruang kerja dokter → Pemeriksaan Poli/IGD |
| dr. Aditya Pratama | Dokter (IGD, Poli Umum, Poli Anak, Poli Gigi) | Ruang kerja dokter |
| Ns. Dewi Lestari, Ns. Maya Sari | Perawat | Dasbor rawat inap (tugas shift, eMAR) |
| apt. Farah Azizah | Farmasi | Farmasi |
| Rizky Nugraha, Dimas Wibowo | Laboratorium, Radiologi | Penunjang |
| Ratna Ayu | Kasir | Kasir |
| Hani Rahma | Pengelola | Dasbor, Laporan BOR |

## Coba alur menurut peran

1. **Loket** — **Kunjungan Poli/IGD → Daftarkan pasien**. Pilih pasien lama (ketik nama, misalnya “lina”) atau pasien baru (biodata, RM dibuat setelah cek data ganda). Pilih Poli atau IGD.
2. **Dokter** — **Ruang kerja dokter → Pemeriksaan Poli/IGD** menampilkan antrean unit penugasan. Buka kunjungan, **Catat pemeriksaan**, **Order penunjang** atau **Catat tindakan**, lalu **Tetapkan keputusan**: lanjut pelayanan, rujuk (tujuan, kondisi, serah terima), atau rawat inap. Tab **Rawat Inap** berisi pasien tanggung jawab, visite terakhir, dan hasil baru.
3. **Loket (admisi)** — pada kunjungan berkeputusan rawat inap pilih **Lanjutkan ke rawat inap**. Bila ruang penuh, episode tersimpan **Menunggu Penempatan**; **Cek ulang bed** lalu **Tetapkan bed** pada episode yang sama.
4. **Dokter di episode** — **Obat & eMAR → Buat resep** memilih obat dari master; **Tugas, Tindakan & BMHP → Buat instruksi** memilih tindakan atau BMHP dari master; **Penunjang → Buat order**.
5. **Farmasi** — **Verifikasi resep**, **Serahkan obat** (boleh sebagian; stok berkurang sekali), **Catat retur**. **Catat penerimaan stok** menambah saldo.
6. **Perawat** — **Catat alergi**, **Catat pemberian** di eMAR dengan jumlah aktual (atau Ditunda/Ditolak/Tidak diberikan beserta alasan), **Koreksi** pemberian, **Catat pekerjaan** untuk instruksi, **Catat pemakaian BMHP**. Tab **CPPT** dan **Observasi** punya filter jenis, profesi, tanggal, dan grafik seri terpilih.
7. **Kasir** — **Kasir → Rudi Hartono** menampilkan rincian per kategori, harga satuan, subtotal, dan total Rp1.190.000. **Verifikasi**, **Finalisasi**, **Catat pembayaran**, **Cetak rincian** atau **Cetak bukti**. Koreksi baris menyimpan alasan.
8. **Admin** — **Master tarif & stok** untuk tarif berversi; **Pengaturan** untuk ruang dan bed; **Laporan BOR** untuk periode bebas.

Aturan tagihan, farmasi, dan status terpisah dijelaskan di [docs/tagihan-dan-alur-klinis.md](docs/tagihan-dan-alur-klinis.md).

## Verifikasi

```powershell
npm.cmd run build
npm.cmd test
```

Pengujian mencakup U-01 sampai U-11 melalui logika transaksi SQLite dan API HTTP lokal sesuai skenario, ditambah regresi audit (`test/audit-regression.test.js`), alur admisi (`test/admission-flow.test.js`), serta tagihan, farmasi, eMAR, BMHP, rujukan, dan seed demo (`test/clinical-billing.test.js`). Lihat [matriks tiket dan hasil uji](docs/validasi-demo.md) dan [audit teknis beserta status tindak lanjut](docs/audit-teknis-ciptalife.md#9-status-tindak-lanjut-9-desember-2026). Tanggal, waktu, dan formulir menggunakan WIB.

## Rancangan dan cakupan

- `frontend/` berisi komponen React, state antarmuka, formulir pendaftaran/admisi, dan klien API. `public/` berisi CSS, logo, dan pembantu presentasi modul yang dipakai ulang sebagai elemen React.
- Vite membangun aset produksi di `dist/`. `server.js` menyajikan build dan API pada origin yang sama, termasuk URL navigasi hash yang digunakan sebelumnya.
- `src/domain.js` memeriksa peran, fasilitas, penugasan dokter, dan transisi status. `src/store.js` memakai transaksi SQLite untuk menyimpan data demo. `src/catalog.js` berisi master tarif, katalog, dan stok. `src/billing.js` membentuk baris biaya dan menjalankan verifikasi, koreksi, finalisasi, dan pembayaran. `src/seed.js` membangun riwayat demo. `src/adapters.js` memuat simulasi pengiriman ke kasir dan integrasi eksternal.
- Data master berasal dari skenario sintetis, termasuk akun yang dapat dipilih tanpa autentikasi produksi. Admin demo mendapat akses pendaftaran. Dokter mengakses episode sesuai penugasan. Kedua akun perawat mewakili satu tim bangsal yang berbagi pasien dan tugas antarshift.
- Satu RM dapat memiliki banyak episode, dengan satu episode terbuka per fasilitas. Asal IGD atau Poli berupa nomor kunjungan (KJ) yang dibuat loket, dan satu admisi membuat satu pendaftaran rawat inap baru. Pencarian pasien berjalan di server dan hanya untuk loket dan admin. Dokter yang mencatat keputusan Rawat Inap menjadi dokter pertama (utama dalam prosedur demo) pada episode.
- BOR demo menggunakan jam hunian yang tumpang tindih dengan periode pengamatan dibagi jam kapasitas bed operasional pada periode yang sama. Pembersihan tetap bagian kapasitas operasional dan dikecualikan dari jumlah siap. Unit tanpa penyebut menampilkan “Tidak tersedia”.
- Registrasi lama, farmasi, penunjang, kasir, BPJS, dan SATUSEHAT memakai simulasi lokal. Tarif demo (lihat docs/tagihan-dan-alur-klinis.md), tanggungan penjamin, SOP klinis, persetujuan Pak Indra, dan kesiapan pilot menunggu validasi pemilik masing-masing. Jalankan hanya dengan data sintetis pada alamat lokal.
