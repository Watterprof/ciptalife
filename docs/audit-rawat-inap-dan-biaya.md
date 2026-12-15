# Audit Rawat Inap dan Biaya

Audit membandingkan `origin/main` (`88f138c`), ujung branch fitur saat pekerjaan dimulai (`96885a0`), dan perubahan yang sudah ada di working tree. `origin/main` merupakan leluhur branch fitur. Working tree sudah berisi implementasi parsial enam tampilan dan uji modul. Build awal berhasil dan 46 dari 47 tes awal lulus.

| Kebutuhan | Status | Bukti di repo sebelum perubahan | Tindakan |
| --- | --- | --- | --- |
| Navigasi dan rute | Sebagian | `public/app.js` di main dan `frontend/main.jsx` di branch fitur menampung jalur lama. Working tree sudah menyusun Pemantauan, Dashboard, Parameter Ruangan, dan modul bersama. | Pertahankan pintu masuk modul dan sambungkan tautan Farmasi serta Penunjang ke episode yang dipilih. |
| Parameter ruangan | Sebagian | Main memiliki pengaturan bed dan kapasitas di `src/domain.js`. Branch fitur memiliki master tarif di `src/catalog.js`. Working tree memiliki `frontend/rooms.jsx` dan aksi `saveRoom`. | Pertahankan konfigurasi dan validasi alokasi. Tambahkan konfirmasi bed siap dan versi referensi tarif kamar. |
| Pendaftaran dan admisi | Sebagian | Branch fitur menyimpan episode dari kunjungan Poli/IGD. Working tree sudah membuka admisi dari pasien terdaftar dan menguji permintaan HTTP yang berebut bed. | Lengkapi pengisian indikasi, validasi bed pada form dan API, pesan hasil, serta penyimpanan kunci percobaan admisi. |
| Nurse Station | Sebagian | Layar lama memiliki antrean penempatan dan tugas. Working tree sudah memiliki `frontend/monitoring.jsx` dan `src/inpatient-metrics.js`. | Pertahankan metrik bersama, kelompok, ruang kosong, dan penanggung jawab. Perbaiki pencarian dan pemulihan filter setelah membuka detail atau menggunakan tautan dashboard. |
| Detail pasien dan layanan | Sebagian | `public/views.js` dan `public/forms.js` sudah memuat formulir klinis berbasis episode. Working tree sudah memiliki `frontend/episode-detail.jsx`. | Gunakan formulir lama untuk aksi yang diizinkan, tampilkan layanan episode, dan teruskan konteks ke layar unit. |
| Biaya dan Kasir | Sebagian | `src/billing.js`, `src/adapters.js`, dan `frontend/billing.jsx` sudah mendukung rincian, antrean simulasi, verifikasi, finalisasi, dan pembayaran. Working tree sudah memiliki konfirmasi pulang dan simulasi gagal kirim. | Pertahankan pemisahan status keluar, pengiriman, dan pembayaran. Lengkapi tampilan kegagalan serta pelepasan bed melalui konfirmasi pembersihan. |
| Dashboard operasional | Sebagian | Branch fitur sudah memiliki dashboard. Working tree sudah berbagi perhitungan dengan pemantauan dan menyusun tautan ruang. | Verifikasi kesetaraan angka dan jalur ke cakupan ruangan yang dipilih. |
| Dashboard bulanan | Sebagian | Main memiliki kapasitas historis dan laporan rentang tanggal. Working tree menambahkan `GET /api/monthly`, tetapi uji tanggal tetap memakai seed relatif dan biaya memakai kalkulasi draf pada tanggal keluar. | Gunakan mesin okupansi yang sama dengan BOR, tentukan batas bulan WIB, laporkan tagihan terkirim dan pembayaran dari rekaman sumber, serta perbaiki fixture lintas bulan. |
| Fondasi teknis | Sudah berfungsi | `server.js`, `src/domain.js`, `src/store.js`, `package.json`, dan tes Node menyediakan akses per peran, API lokal, penyimpanan SQLite transaksional, build, dan tes. | Pertahankan kompatibilitas data lama. Jalankan build, tes, pemeriksaan Git, dan alur browser. |

## Definisi laporan

- Periode menggunakan awal bulan pukul 00.00 WIB hingga awal bulan berikutnya secara eksklusif. Untuk bulan berjalan, batas akhir adalah waktu saat laporan dimuat.
- Okupansi membagi jam penempatan yang beririsan dengan interval bed operasional dengan total jam bed operasional dalam periode. Satu hari-bed adalah 24 jam. Bed dalam pembersihan termasuk kapasitas operasional. Jika riwayat hanya mencakup sebagian periode, okupansi ditandai **Data historis belum tersedia**.
- Episode masuk dikelompokkan berdasarkan ruang tujuan pada waktu admisi. Episode selesai dikelompokkan berdasarkan lokasi terakhir pada tanggal keluar aktual. Untuk periode dengan riwayat parsial, angka volume menunjukkan kejadian yang tercatat.
- **Total Tagihan Dikirim** memakai nilai pada pengiriman pertama dan tanggal masuk antrean Kasir. **Pembayaran Tercatat** memakai nominal dan tanggal setiap pembayaran. Keduanya dikaitkan dengan ruang terakhir episode. Angka Rp0 menunjukkan transaksi tercatat dengan nilai nol. Periode tanpa transaksi diberi keterangan tersendiri.

## Menjalankan modul

Gunakan Node.js 24 atau lebih baru. Jalankan `npm.cmd ci`, lalu `npm.cmd start`. SQLite membuat database demo saat pertama dijalankan. Database demo lama dari `main` mendapat katalog, referensi tarif ruang bawaan, dan referensi antrean lama secara otomatis saat startup. Riwayat kiriman lama yang belum menyimpan nominal ditandai demikian. Skema SQLite tetap sama dan reset database tidak diperlukan.

Kasir, unit layanan, dan pemilihan akun memakai mekanisme demo lokal dengan data sintetis. Sambungan layanan eksternal dan autentikasi produksi memerlukan sistem tujuan yang berada di luar repo ini.

## Verifikasi

- Build produksi dan tes Node dijalankan dari repo. Repo menyediakan skrip build dan tes serta belum memiliki skrip lint atau typecheck.
- Playwright membuka Pendaftaran, membatalkan dan menyimpan admisi, mencoba ruangan penuh, memeriksa filter Pemantauan, mencatat tindakan, membatalkan dan mengonfirmasi pulang, memeriksa satu baris di Kasir, serta mengembalikan bed sesudah pembersihan. Laporan bulanan diuji pada periode tanpa riwayat dan lebar 390 piksel.
- Playwright juga menguji penyimpanan ruang, bed, tarif, dan penanggung jawab setelah reload. Dari detail pasien, order lab, resep, dan rujukan tersimpan pada episode yang sama. Tautan unit Farmasi dan Penunjang memuat episode tersebut.
