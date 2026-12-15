# Matriks pelacakan CiptaLife Rawat Inap

Workspace awal kosong. Tidak tersedia kode CiptaLife lama, kontrak API, environment pilot, maupun bukti persetujuan stakeholder. Implementasi menggunakan spesifikasi pada ketiga Markdown yang dilampirkan dan logo yang diberikan. Prioritas mengikuti requirement UR-01–UR-22 dan skenario U-01–U-11. Master Knowledge menyediakan baseline untuk rincian klinis, use case, dan kandidat P2.

## Hasil yang dapat diulang

Jalankan `npm.cmd test` dari direktori proyek. Berkas [skenario otomatis](../test/scenarios.test.js) menggunakan data sintetis dan database terpisah dari demo. Status di bawah merupakan hasil verifikasi lokal, 9 Desember 2026 (WIB).

| Uji | Pelaku | Hasil aktual lokal |
|---|---|---|
| U-01 | Loket | IGD dan datang langsung mendapat pendaftaran masing-masing, RM terpakai kembali, pasien aktif ganda dan asal milik pasien lain ditolak. |
| U-02 | Perawat | A-02 yang terisi ditolak. A-01 terisi setelah penerimaan dan dua dokter tersimpan. |
| U-03 | Perawat, dua dokter | Asesmen, observasi dengan satuan, dan dua visite menyimpan penulis dan waktu. Observasi tidak membentuk sumber biaya. |
| U-04 | Perawat, dokter, kasir | Konflik mutasi mempertahankan periode asal. Periode 25 jam dan 6 jam serta satu tindakan dapat ditelusuri. Pengiriman ulang RI-021 menyimpan tiga sumber. |
| U-05 | Dokter, perawat | Lanjut rawat menjaga status aktif. Rujukan wajib memiliki tujuan. Rencana keluar mempertahankan bed. Keluar aktual menutup episode dan memulai pembersihan. |
| U-06 | Loket, dua perawat | Dua sesi HTTP memilih A-01. Satu menerima HTTP 200, lainnya HTTP 409 dan pasien tetap menunggu. |
| U-07 | Dokter, laboratorium, farmasi, perawat | Hasil dua episode dengan RM yang sama tetap terpisah. Penyerahan menyisakan pemberian terbuka. Penundaan, pemberian, duplikasi jadwal, dan penghentian resep diverifikasi. |
| U-08 | Dokter, dua perawat | Operan menyertakan tugas tertunda beserta alasan. Penerima yang benar dapat mengonfirmasi. Penghentian instruksi menyimpan histori. |
| U-09 | Dokter, perawat, admin, kasir | Rujukan selesai saat kasir masih tertunda. Simulasi pengiriman ambigu direkonsiliasi dengan ID penerima yang sama. Kirim ulang biaya mempertahankan jumlah item. |
| U-10 | Loket, dokter, akun luar fasilitas | Server menolak edit diagnosis oleh loket, akses akun luar fasilitas, dan pencatatan dokter di luar penugasan. Amendemen menyimpan versi, waktu, alasan, penulis, dan catatan sebelumnya. |
| U-11 | Admin, pengelola | Bed pembersihan dikecualikan dari jumlah siap, unit tanpa kapasitas menghasilkan penyebut nol, dan salinan SQLite dipulihkan dengan episode/periodisasi/catatan yang cocok. |

### Regresi temuan audit

[test/audit-regression.test.js](../test/audit-regression.test.js) menguji A-02 sampai A-09 dan A-19 dari [audit teknis](audit-teknis-ciptalife.md). Hasil lokal 9 Desember 2026: 20 dari 20 uji lulus. U-07 kini juga memeriksa bahwa pemberian “Diberikan” ditolak sebelum status alergi dicatat.

### Alur kunjungan, keputusan dokter, dan admisi

[test/admission-flow.test.js](../test/admission-flow.test.js) menguji pencarian pasien lama, pembuatan pasien baru dan pemeriksaan data ganda, pendaftaran kunjungan Poli dan IGD, penguncian admisi di server sebelum keputusan Rawat Inap, pengambilan data admisi dari kunjungan, bed penuh sampai ditetapkan pada admisi yang sama, dan bed yang diambil pasien lain. Hasil lokal 9 Desember 2026: 29 dari 29 uji lulus. Skenario U-01 dan U-06 kini berjalan lewat alur kunjungan, keputusan dokter, dan admisi.

## Pemeriksaan browser

- Chromium pada lebar 1440 px. Navigasi keyboard, pembatalan dialog dengan Escape, pencarian RM, dan filter blok diperiksa. Jalur pendaftaran → penempatan → tambah dokter → observasi → rujukan aktual → kasir simulasi berhasil. [Dasbor desktop](../output/playwright/dashboard-desktop.png) · [Catatan episode](../output/playwright/episode-desktop.png).
- Putaran 9 Desember 2026, siang: dasbor baru pada 1440 px dan 375 px tanpa gulir horizontal. Penerimaan RI-022 ke A-01, pencatatan alergi beserta hilangnya banner peringatan, penolakan SpO₂ 150% di dalam formulir, dan tautan ubin “Perlu konfirmasi bersih” ke filter bed diperiksa di panel browser Claude. Data lama `data/ciptalife.sqlite` terbaca tanpa error oleh kode baru.
- Alur pendaftaran baru di panel browser Claude (1280 px dan 375 px): pilihan pasien lama memfokuskan kolom cari, hasil memuat nama, RM, dan tanggal lahir, “Pasien tidak ditemukan” menawarkan cek ulang atau pasien baru, biodata duplikat menawarkan pasien yang ada, Poli meminta poli tujuan, dokter mencatat keputusan, dan admisi ke Ruang Isolasi yang penuh tersimpan Menunggu Penempatan lalu menjadi Dirawat di D-05 sesudah bed ditambahkan. Pemeriksaan ini menemukan satu cacat (bed baru ditolak pada menit yang sama dengan aktivasinya) yang sudah diperbaiki dan diberi tes.
- Chromium pada lebar 375 px dan 320 px. Dasbor menggunakan daftar pasien yang dapat dibaca tanpa gulir horizontal. Menu seluler, filter ruang, dan bed dengan hasil kosong diperiksa. [Dasbor seluler](../output/playwright/dashboard-mobile.png).

## Tabel tiket

| Tiket | Requirement | Peran | Dependensi | Artefak dan langkah uji | Hasil aktual | Status | Keputusan atau akses tersisa |
|---|---|---|---|---|---|---|---|
| RI-01 | UR-01/10/15 | Analis, dev | — | `src/domain.js`, `src/adapters.js`; U-01/U-04 | RM-008 tetap sama di RI-021/022, pendaftaran dan tagihan terpisah | Terverifikasi di demo | Dev sistem lama memeriksa kunci registrasi/episode dan modul reuse |
| RI-02 | UR-02 | Perawat | RI-01 | Dasbor → Kapasitas per ruang; U-02/U-11 | Dasbor mengambil status aktual bed. Isolasi memiliki nol bed siap pada data awal | Terverifikasi di demo | Kapus menetapkan master pilot |
| RI-03 | UR-03 | Loket | RI-01 | Daftar pasien → cari RM dan pilih blok/lantai; Kunjungan → cari pasien | Tautan pasien membuka pendaftaran sesuai episode | Terverifikasi di demo | Loket memvalidasi kolom daftar |
| RI-04 | UR-01 | Loket | RI-03 | Kunjungan → Daftarkan pasien (lama/baru); U-01, admission-flow | Kunjungan IGD dan Poli memakai RM lama atau RM baru tanpa data ganda; admisi dibuka setelah keputusan dokter | Terverifikasi di demo | Loket dan dev mengikat pendaftaran asal |
| RI-05 | UR-04 | Perawat, loket | RI-02/04 | Admisi atau Episode menunggu → Tetapkan bed; U-02/U-06, admission-flow | Bed ready terisi, bed penuh menyimpan Menunggu Penempatan, konflik ditolak dan dapat dipilih ulang | Terverifikasi di demo | Kepala ruang menetapkan penempatan dan kesiapan |
| RI-06 | UR-05 | Perawat, dokter | RI-05 | Episode → Tambah dokter; U-02/U-03 | Dua dokter dan identitas visite tetap tersimpan | Terverifikasi di demo | Fasilitas menetapkan DPJP, rotasi, dan cakupan tim |
| RI-07 | UR-06/08 | Dokter, perawat | RI-05/06 | CPPT & Observasi; U-03 | Asesmen dan visite tercatat per waktu dan profesi | Terverifikasi di demo | Dokter dan perawat memvalidasi formulir |
| RI-08 | UR-07/09 | Perawat | RI-05 | CPPT & Observasi, Tugas & Tindakan; U-03/U-04 | Observasi tanpa biaya. Tindakan tersimpan dengan referensi tarif master demo | Terverifikasi di demo | Kasir memvalidasi layanan bertarif |
| RI-09 | UR-10 | Perawat | RI-05 | Episode → Pindah ruang; U-04 | Akhir dan awal periode sama, bed asal masuk pembersihan | Terverifikasi di demo | Koordinator menetapkan SOP bed |
| RI-10 | UR-13 | Dokter, perawat | RI-06–09 | Episode → Ringkasan; U-03/U-05/U-07 | Ringkasan menyatukan catatan, hasil, tugas, resep, dan mutasi | Terverifikasi di demo | Nakes memvalidasi ringkasan |
| RI-11 | UR-14 | Dokter, perawat | RI-10 | Pulang & Rujuk; U-05/U-09 | Rencana keluar, resume, dan keluar aktual tercatat | Terverifikasi di demo | Klinisi memvalidasi luaran dan SOP rujukan |
| RI-12 | UR-15 | Kasir | RI-08/09/11 | Kasir RI-021; U-04/U-09, A-08 | 25 jam, 6 jam, 1 tindakan, tiga ID setelah kirim ulang; episode aktif ditolak | Terverifikasi di demo | Kasir menentukan tarif dan pembulatan |
| RI-13 | UR-16 | Pak Indra, analis | RI-10–12 | Panduan demo di README, ganti akun di header | Peran dan jalur klik tersedia | Menunggu keputusan/akses | Jadwal dan masukan Pak Indra |
| RI-14 | UR-01/03/22 | Backend, loket | RI-01 | Registrasi dan daftar; U-01/U-06 | Transaksi lokal menolak episode ganda | Terverifikasi di demo | Master pasien dan pengenal sistem lama |
| RI-15 | UR-02/04/10 | Backend, perawat | RI-14 | Manajemen bed, riwayat; U-02/U-04/U-06 | Satu bed terisi oleh satu episode, rollback pada konflik | Terverifikasi di demo | Uji concurrency dan SOP fasilitas pilot |
| RI-16 | UR-05/06/08/13/19 | Dokter, perawat, rekam medis | RI-14 | Episode dan CPPT; U-03/U-10 | Pembatasan loket dan penugasan dokter diuji lewat server | Terverifikasi di demo | Role dan autentikasi produksi, formulir CPPT sah |
| RI-17 | UR-07/09/18 | Dokter, perawat | RI-16 | Tugas & Tindakan; U-03/U-08 | Monitoring dengan satuan, realisasi, instruksi berversi | Terverifikasi di demo | Klinisi menetapkan formularium dan jadwal |
| RI-18 | UR-11/13 | Lab, radiologi, dokter | RI-14/16 | Penunjang, pengaturan radiologi; U-07 | Hasil lokal kembali ke episode pemesan | Terverifikasi di demo | Kontrak dan uji modul penunjang pilot |
| RI-19 | UR-12/18 | Farmasi, perawat, dokter | RI-16/17 | Obat, Farmasi; U-07, A-02 | Order, penyerahan, dan pemberian terpisah; satu dosis final per jadwal; alergi wajib tercatat | Terverifikasi di demo | Jadwal pemberian dan integrasi farmasi lama |
| RI-20 | UR-17/18 | Perawat | RI-17/19 | Operan shift; U-08 | Tugas outstanding dan penerimaan tersimpan | Terverifikasi di demo | Koordinator menetapkan shift dan format SBAR |
| RI-21 | UR-10/13/14 | Dokter, perawat | RI-15/16 | Pulang & Rujuk; U-05/U-09 | Resume, waktu, rujukan, dan bed cleaning tercatat | Terverifikasi di demo | SOP eskalasi, resume resmi, dan uji rujukan lapangan |
| RI-22 | UR-09/15 | Kasir, dev integrasi | RI-15/17 | Kasir RI-021; U-04/U-09 | Sinkronisasi simulasi memakai ID sumber idempoten | Terverifikasi di demo | Tarif efektif dan kontrak kasir lama |
| RI-23 | UR-02/21/22 | Admin, pengelola | RI-14/15/17 | Dasbor, Laporan BOR, Pengaturan; U-02/U-11, A-05/A-06 | Status per bed, penyebut nol, rekap periodik ≤100% dengan anomali ditandai, transisi bed nonaktif khusus admin | Terverifikasi di demo | Fasilitas menyetujui definisi BOR dan konfigurasi pilot |
| RI-24 | UR-20 | Admin, dev integrasi | Kontrak layanan | Integrasi; U-09 | Respons ambigu dan rekonsiliasi diuji dengan adapter simulasi | Menunggu keputusan/akses | Kontrak, sandbox, kredensial, dan cakupan resmi SATUSEHAT/BPJS |
| RI-25 | UR-19/20/22 | Dev, QA, admin | RI-14 | API, audit, SQLite; U-10/U-11 | Akses tulis ditolak sesuai peran/fasilitas. Audit perubahan sukses dan restore salinan lulus | Menunggu keputusan/akses | SSO, aturan penugasan perawat, log akses produksi, target pemulihan, beban, dan SOP downtime |
| RI-26 | UR-01–22 | QA, Pak Indra, fasilitas | Penerimaan cakupan pilot | README, matriks, `npm.cmd test`; U-01–11, regresi audit | 20/20 uji teknis lokal lulus | Menunggu keputusan/akses | UAT stakeholder, regresi sistem lama, uji klinis lapangan dan persetujuan fasilitas |

Gizi terstruktur, pelaporan lintas fasilitas untuk Dinkes, dan komunikasi pasien/keluarga tetap kandidat P2. Pengaturan lokal mencakup ruang, bed, dan shift. Daftar akun sintetis ditetapkan dalam kode. Forms review, penggunaan data nyata, penjadwalan eksternal, dan deployment pilot memerlukan keputusan fasilitas.
