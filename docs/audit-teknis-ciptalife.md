# Audit teknis CiptaLife Rawat Inap

- **Tanggal audit** 9 Desember 2026, WIB
- **Versi yang diperiksa** `88f138c5ec211e9a53b943e6e7442e5b8582b899`, branch `main`
- **Ruang lingkup** Aplikasi lokal, API, penyimpanan SQLite, aturan bisnis, alur antarprofesi, antarmuka, dan pengujian.

## Ringkasan

CiptaLife sudah bisa mendemonstrasikan perjalanan pasien dari pendaftaran sampai pulang atau rujuk dan serah terima ke kasir simulasi. Episode, pendaftaran, dan rekam medis memiliki identitas berbeda. Penempatan bed diperbarui secara transaksional. Catatan, instruksi, resep, penyerahan farmasi, dan pemberian obat memiliki jejak masing-masing. Sebelas uji otomatis bawaan lulus, dan alur utama dijalankan ulang di Chromium.

**Keputusan audit** Demo layak dipakai untuk review stakeholder dengan data sintetis. Penggunaan data pasien nyata dan pilot operasional perlu ditahan sampai tiga temuan **P0** ditutup dan kesiapan pilot di bagian akhir terbukti.

| Prioritas | Jumlah | Arti |
|---|---:|---|
| P0 | 3 | Penghalang penggunaan data nyata atau alur klinis. Mencakup identitas pengguna, pencatatan dosis, dan urutan kejadian klinis. |
| P1 | 12 | Perlu diselesaikan untuk modul pilot terkait, atau dinyatakan di luar cakupan pilot bersama pemilik proses. |
| P2 | 6 | Peningkatan ketepatan tampilan, aksesibilitas, pengujian, dan perawatan kode. Masing-masing memiliki kriteria selesai. |

Tiga hasil yang perlu diperhatikan. Perbedaan kapitalisasi pada label jadwal bisa menghasilkan dua catatan pemberian untuk dosis yang sama. Waktu keluar bisa mendahului observasi yang telah tersimpan. Penempatan yang dimundurkan sebelum bed aktif dapat membuat BOR bernilai 200%. Ketiganya dikonfirmasi pada database in-memory dengan data sintetis.

## 1. Cakupan dan metode

- Menelaah kode `server.js`, seluruh modul di `src/` dan `public/`, konfigurasi proyek, 11 pengujian, README, serta matriks backlog lokal. Temuan dipetakan terhadap UR-01 sampai UR-22, RI-01 sampai RI-26, dan aturan bisnis pada Master Knowledge.
- Menjalankan `npm.cmd test` dengan Node.js v24.11.1 dan menjalankan ulang alur browser pada lebar 1440, 375, dan 320 piksel. Pemeriksaan Chromium meliputi keyboard dan dialog, pencarian dan filter, pendaftaran, penerimaan, penambahan dokter, observasi, rujukan, dan kasir simulasi.
- Menguji tambahan pada SQLite in-memory dengan jam sintetis terkendali. Kasus tambahan mencakup pencatatan dosis ganda, alergi yang belum diverifikasi, waktu keluar, revisi keputusan rujukan, pengiriman tagihan episode aktif, reaktivasi bed, BOR, dan lokasi historis. Hasilnya dicatat dalam audit ini dan belum masuk suite regresi permanen.
- Referensi kebutuhan berasal dari tiga dokumen yang menyertai pengembangan awal. Validasi lapangan, integrasi sistem eksternal, uji multi-fasilitas dengan identitas nyata, uji beban, pembaca layar, dan audit kepatuhan resmi belum dilakukan. Audit ini mencatat perilaku demo dan tidak mengubah kode aplikasi. [Panduan proyek](../README.md) · [Matriks pengerjaan awal](validasi-demo.md)

## 2. Inventaris fungsi dan hasil pengerjaan

| Area | Implementasi yang tersedia | Batas fungsi saat ini |
|---|---|---|
| Server dan sesi | Melayani HTML, CSS, JS, aset logo, proyeksi data, aksi dan BOR. JSON dibatasi 32 KiB. Cookie sesi menggunakan `HttpOnly` dan `SameSite=Strict`. CSP membatasi sumber aplikasi. Entry point terikat ke `127.0.0.1`. | Sesi dan pilihan profesi untuk demo, dengan admin sebagai identitas awal. [Server](../server.js#L19-L96) |
| Data master dan identitas | Fixture pasien, fasilitas, penjamin, ruang, bed, akun, asal kunjungan, episode aktif, dan riwayat RI-021. RM tetap sama saat pendaftaran baru, ID episode berbeda. | Identitas pasien dan referensi asal berasal dari fixture lokal. Pengaitan registrasi lama menunggu kontrak. [Seed](../src/master.js#L1-L99) · [Registrasi](../src/domain.js#L77-L98) |
| Daftar dan pencarian | Pencarian berdasarkan nama, RM, pendaftaran, episode dan bed. Filter blok, lantai, sumber dan status. Riwayat menyediakan jalan kembali ke episode. | Seluruh daftar yang boleh dilihat dimuat dalam satu respons. Lokasi yang terlihat di riwayat bisa berbeda dari lokasi terakhir. [Daftar pasien](../public/views.js#L69-L127) |
| Penerimaan dan mutasi | Pendaftaran membuat status menunggu. Satu penempatan aktif per episode, konflik bed ditolak, perpindahan menutup periode asal dan membuka tujuan dalam transaksi yang sama. Bed yang dilepas menjadi pembersihan. | Aturan waktu efektif dan transisi nonaktif belum lengkap. [Penempatan](../src/domain.js#L62-L117) · [Transaksi](../src/store.js#L20-L35) |
| Tim dan ruang kerja | Episode dapat memiliki beberapa dokter. Dokter dibatasi pada episode penugasan. Perawat memiliki antrean dan daftar kerja. Ringkasan episode menggabungkan identitas, catatan, observasi, obat, hasil, tugas, perpindahan, dan luaran. | Penugasan perawat mewakili tim bangsal bersama. Perubahan DPJP, pergantian perawat, batas penugasan per unit, dan riwayat keanggotaan tim belum dimodelkan. [Akses dan penugasan](../src/domain.js#L54-L56) · [Ruang kerja](../public/views.js#L176-L322) |
| CPPT dan observasi | Asesmen medis dan keperawatan, visite, catatan keperawatan, diagnosis, enam parameter observasi, satuan, waktu aktual, waktu entri, dan amendemen berantai. | Standar isian CPPT, tanda tangan/pengesahan, tren, dan eskalasi terstruktur belum tersedia. [Catatan klinis](../src/domain.js#L119-L146) |
| Instruksi dan tindakan | Instruksi dokter menjadi tugas perawat. Status tugas terbuka, ditunda, selesai, dan dihentikan tercatat. Tindakan aktual memiliki layanan, kuantitas, sumber biaya, dan pelaksana. | Perubahan tugas terbatas, tindakan belum terkait ke ID instruksi/order, dan retry tindakan belum punya identitas permintaan. [Tugas](../src/domain.js#L148-L171) · [Tindakan](../src/domain.js#L268-L280) |
| Farmasi dan eMAR | Resep bangsal/pulang, pencatatan penyerahan farmasi, penghentian resep, pemberian, penolakan dan penundaan. Peristiwa pemberian berdiri sendiri dari penyerahan. | Jadwal pemberian diisi dengan teks bebas. Verifikasi alergi belum dikelola sebagai data klinis. [Order dan pemberian](../src/domain.js#L173-L219) · [Tampilan obat](../public/views.js#L196-L221) |
| Laboratorium dan radiologi | Order dan hasil terkait ke episode, tipe unit diperiksa pada server, dokter dapat meninjau hasil. Radiologi dapat diaktifkan/dinonaktifkan dari konfigurasi. | Worklist lokal dengan hasil teks bebas. Pemeriksaan, satuan, spesimen, verifikasi, dan koreksi hasil perlu model dan kebijakan unit. [Penunjang](../src/domain.js#L173-L199) · [Daftar kerja](../public/views.js#L342-L368) |
| Operan | Perawat dapat mengirim catatan SBAR dan daftar tugas terbuka/ditunda kepada perawat penerima. Konfirmasi menyimpan identitas dan waktu penerima. | Operan menyimpan snapshot tugas sederhana tanpa jadwal/revisi. Belum ada rekonsiliasi bila tugas berubah setelah operan. [Operan](../src/domain.js#L287-L301) |
| Evaluasi, pulang, dan rujukan | Lanjut rawat, pulang dan rujuk RS. Tujuan rujukan, resume, edukasi, keputusan, dan keluar aktual disimpan. Rencana keluar tidak melepas bed. | Riwayat keputusan sebelumnya dan pengesahan resume belum tersedia. Alur rujukan darurat belum tervalidasi bersama petugas. [Luaran](../src/domain.js#L302-L322) |
| Kasir | Rincian periode kamar dan tindakan dengan ID sumber dan nomor pendaftaran. RI-021 berisi 25 jam, 6 jam, dan satu tindakan. Pengiriman ulang dengan sumber yang sama tetap tiga item. | Simulasi kasir. Aturan finalisasi dari UI belum ditegakkan di server. Tarif dan pembulatan menunggu keputusan resmi. [Sumber biaya](../src/adapters.js#L3-L23) · [Kasir](../public/views.js#L324-L380) |
| Dasbor dan BOR | Jumlah bed total, terisi, tersedia, dalam pembersihan dan nonaktif, kapasitas per ruang, pendaftaran terbaru, penyebut historis BOR, serta drill-down periode. | Angka historis bisa tidak konsisten jika kapasitas dan penempatan efektif berbeda. Dasbor juga mencampur kapasitas fasilitas dan daftar yang sudah disaring menurut profesi. [Dasbor](../public/views.js#L36-L94) · [BOR](../src/domain.js#L411-L441) |
| Pengaturan dan audit | Penambahan ruang/bed, perubahan status bed, pengaturan fasilitas, shift, radiologi, dan log mutasi data yang berhasil. | Master akun, role, fasilitas, serta penugasan belum dikelola persisten. Log akses baca/ditolak dan perubahan sebelum-sesudah belum tersedia. [Pengaturan](../src/domain.js#L222-L256) · [Audit](../src/domain.js#L336-L408) |
| SATUSEHAT dan BPJS | Simulasi status berhasil, respons ambigu, deduplikasi referensi, dan rekonsiliasi. | Request, penerima, timeout, dan status eksternal disimulasikan dalam state aplikasi. Kontrak, environment uji dan pengiriman nyata belum terhubung. [Adapter](../src/adapters.js#L25-L37) · [Rekonsiliasi](../src/domain.js#L345-L351) |
| Persistensi dan pemulihan | SQLite dengan WAL, `BEGIN IMMEDIATE`, rollback, dan cadangan yang diuji dapat dipulihkan. | Semua data disimpan dalam satu dokumen JSON. Migrasi, batasan referensial, retensi, backup operasional, observabilitas, dan pengujian skala belum tersedia. [Penyimpanan](../src/store.js#L6-L37) · [U-11](../test/scenarios.test.js#L252-L281) |

Alur status episode berjalan dari `waiting` ke `care` setelah bed ditetapkan. Dokter dapat mengubah `care` menjadi `plan` lalu petugas klinis menutupnya menjadi `closed` saat keluar aktual. Keputusan lanjut rawat mengembalikan `plan` ke `care`. Setelah tutup, server masih menerima amendemen, hasil, tinjauan hasil, dispensing, kasir, dan integrasi sesuai peran. Jalur pascatutup perlu dibedakan berdasarkan apakah tindakan klinis terjadi sebelum pasien keluar atau administrasinya diselesaikan kemudian. [Transisi episode](../src/domain.js#L302-L360)

### Cakupan pemeriksaan API

| Permukaan | Endpoint atau perintah yang diperiksa | Kontrol yang diperiksa |
|---|---|---|
| Sesi demo | `POST /api/session` | Pemilihan akun, penolakan fasilitas lain, penggantian cookie dan fallback sesi |
| Baca | `GET /api/state`, `GET /api/bor`, rute aset statis | Proyeksi data per peran, izin laporan, validasi periode, daftar aset dan kebijakan cache |
| Admisi dan tim | `register`, `assign`, `transfer`, `team` | Identitas, konflik episode/bed, rollback mutasi, dan penugasan |
| Dokumentasi dan tindakan | `note`, `amend`, `action` | Jenis entri menurut profesi, versi, waktu aktual, kuantitas dan sumber biaya |
| Instruksi dan operan | `instruction`, `changeTask`, `performTask`, `handover`, `acceptHandover` | Status tugas, revisi, pengecualian, penerima dan konfirmasi |
| Obat dan penunjang | `order`, `dispense`, `administer`, `stopMedication`, `result`, `reviewResult` | Pemisahan tahapan obat, unit tujuan, status, waktu dan hubungan order dengan episode |
| Keluar dan administrasi | `plan`, `exit`, `billing`, `integrate`, `reconcile` | Syarat luaran, waktu keluar, sumber biaya, status terpisah dan deduplikasi pengiriman |
| Pengaturan | `bedStatus`, `addBed`, `addRoom`, `config` | Izin admin/perawat, master unik, dampak terhadap kapasitas dan catatan perubahan |

Semua perintah mutasi di tabel dikirim melalui `POST /api/actions`. Daftar perintah merupakan cakupan penelaahan kode. Hasil uji runtime yang benar-benar dijalankan tercantum pada bagian 7. [Routing HTTP](../server.js#L59-L87) · [Pemetaan izin dan perintah](../src/domain.js#L7-L17)

## 3. Temuan prioritas P0

### A-01 · Identitas dan hak akses hanya aman dalam konteks demo

Server memakai akun admin ketika cookie tidak tersedia atau tidak dikenal. Endpoint sesi menerima pilihan ID akun sintetis tanpa autentikasi. Sesi tersimpan di memori dan hilang saat server dimulai ulang. Implementasi ini sesuai dengan demo lokal yang terdokumentasi, tetapi aturan profesi di `execute` tidak membuktikan siapa petugas sebenarnya. Selain itu, perawat memiliki akses ke seluruh episode fasilitas demo dan beberapa profesi menerima proyeksi identitas pasien yang lebih luas dari pekerjaan unitnya. [Sesi dan identitas](../server.js#L44-L76) · [Penugasan dan data per peran](../src/domain.js#L54-L56) · [Proyeksi](../src/domain.js#L370-L408)

**Perbaikan** Pisahkan mode demo dari mode operasional. Pada mode operasional, autentikasi wajib, sesi tidak sah berakhir dengan 401, dan cakupan akses diperiksa per fasilitas, unit, penugasan, aksi, serta atribut data. Terapkan autentikasi organisasi dan lifecycle sesi sesuai fasilitas.

**Selesai bila** Pengguna tanpa sesi atau dengan sesi habis tidak mendapat data atau hak tulis. Akun dari fasilitas/unit lain ditolak. Pergantian akun tidak bisa dilakukan dengan sekadar memilih identitas. Matriks akses positif dan negatif lulus pada API.

### A-02 · Dosis yang sama dapat tercatat dua kali dan status alergi belum dapat diverifikasi

Realiasi eMAR mengenali jadwal dengan teks bebas. Dua entri sintetis “Dosis pagi” dan “dosis pagi” sama-sama dapat disimpan sebagai `Diberikan` pada resep yang sama. Pencatatan juga diterima saat status alergi masih “Belum diverifikasi” karena server hanya membutuhkan checkbox dan kemudian menulis kalimat bahwa alergi sudah diverifikasi. Aplikasi belum menyediakan alur untuk memverifikasi atau memperbarui status alergi. **Dikonfirmasi di SQLite in-memory.** [Validasi eMAR](../src/domain.js#L179-L218) · [Form pemberian](../public/forms.js#L108-L123) · [Inisialisasi alergi](../src/domain.js#L91-L95)

**Perbaikan** Bentuk kejadian dosis terjadwal ber-ID stabil dari versi resep. Simpan riwayat penundaan dan paling banyak satu realisasi final per dosis. Gunakan status alergi terstruktur, pencatat dan waktu verifikasi, serta alur pengecualian yang disetujui klinisi. Bedakan verifikasi pasien di sisi tempat tidur dari penilaian alergi yang tersimpan.

**Selesai bila** Dua sesi yang menyelesaikan dosis yang sama hanya menghasilkan satu status final. Penundaan dapat ditindaklanjuti pada ID yang sama. Perilaku saat status alergi belum diketahui mengikuti kebijakan klinis dan tercatat dalam audit. Resep yang dihentikan tidak menghasilkan dosis baru.

### A-03 · Keluar aktual dapat dicatat sebelum kejadian pelayanan yang sudah disimpan

Validasi keluar hanya membandingkan waktu dengan keputusan keluar dan awal penempatan terakhir. Kasus sintetis menerima observasi pada menit 12 dan keluar aktual pada menit 11, meski observasi tersimpan lebih dulu. Jalur catatan juga memakai jam registrasi sebagai batas bawah, sehingga status episode aktif saja tidak membuktikan bahwa waktu peristiwa berada dalam periode pelayanan. Kelonggaran presisi menit sesuai antarmuka tidak menyelesaikan konflik antarperistiwa. **Dikonfirmasi di SQLite in-memory.** [Validasi waktu](../src/domain.js#L45-L52) · [Catatan](../src/domain.js#L119-L126) · [Keluar aktual](../src/domain.js#L314-L321)

**Perbaikan** Definisikan batas waktu per jenis peristiwa dan bedakan waktu layanan, waktu entri, waktu hasil diterbitkan, dan waktu koreksi. Saat penutupan, periksa kejadian klinis aktual yang wajib berlangsung selama rawat. Sediakan koreksi waktu yang diaudit. Hasil laboratorium atau pekerjaan administratif yang sah setelah keluar tetap mempunyai status tersendiri.

**Selesai bila** Episode tidak bisa ditutup dengan waktu yang mendahului pelayanan yang semestinya terjadi selama rawat. Mutasi dan pencatatan retrospektif mengikuti aturan yang sama. Amendemen dan hasil pascatutup tetap dapat disimpan melalui jalur yang berwenang.

## 4. Temuan prioritas P1

### A-04 · Pengiriman ulang aksi klinis dapat menggandakan transaksi

Sumber biaya kasir memakai ID tindakan sehingga pengiriman ulang paket kasir tidak menambah item. Namun setiap perintah mencatat tindakan, catatan, resep, atau instruksi membuat ID baru. Jika respons hilang setelah penyimpanan lalu petugas mengulang, tindakan yang sama dapat menjadi dua sumber biaya. UI menutup dialog sebelum pemuatan ulang data selesai, sehingga kegagalan refresh dapat membuat petugas ragu apakah aksi sudah tersimpan. [Aksi dan ID](../src/domain.js#L148-L185) · [Sumber tindakan](../src/domain.js#L270-L276) · [Alur submit](../public/app.js#L185-L204)

**Perbaikan dan selesai bila** Gunakan ID percobaan yang tetap untuk penyimpanan yang sama. Server harus membedakan pengulangan dari transaksi baru dan mengembalikan hasil awal ketika respons sebelumnya hilang. UI membedakan status “tersimpan, tampilan belum diperbarui” dari kegagalan simpan. Uji hilangnya respons, pengulangan, dan dua tindakan sah yang sengaja dibuat terpisah.

### A-05 · BOR dapat melampaui kapasitas operasional

Penyebut memakai riwayat interval bed aktif. Pembilang memakai penempatan tanpa memeriksa interval kapasitas yang sama. Bed sintetis baru dapat diberi penempatan efektif sebelum diaktifkan. Dalam uji tambahan, pembilang 20 menit dan penyebut 10 menit menghasilkan **BOR 200%**. Penyebut nol memang sudah ditangani. **Dikonfirmasi di SQLite in-memory.** [Penempatan](../src/domain.js#L100-L111) · [Pembuatan bed](../src/domain.js#L241-L248) · [Perhitungan BOR](../src/domain.js#L411-L440)

**Perbaikan dan selesai bila** Tolak penempatan di luar kapasitas efektif dan sediakan alur koreksi data historis. Rekap harus menandai anomali beserta sumber, sementara data valid menghasilkan pembilang yang dapat ditelusuri terhadap kapasitas pada interval yang sama. Uji bed baru/nonaktif, mutasi, batas periode, periode parsial, dan unit tanpa kapasitas. Sahkan definisi BOR dengan pengelola.

### A-06 · Transisi bed nonaktif dapat mengubah kapasitas tanpa kewenangan yang jelas

Perawat tidak dapat memilih `inactive` sebagai status tujuan, tetapi bisa membuka bed yang sudah nonaktif dan memilih `ready`. Server memvalidasi pilihan tujuan dan memastikan bed kosong, tanpa aturan berdasarkan kombinasi status asal, status tujuan, dan peran. Reaktivasi bed D-04 mengubah kapasitas pada uji tambahan. **Dikonfirmasi di SQLite in-memory.** [Aturan status](../src/domain.js#L222-L232) · [Tampilan bed](../public/views.js#L129-L151)

**Perbaikan dan selesai bila** Terapkan matriks transisi dengan alasan dan identitas pengubah. Uji pembersihan ke siap, reaktivasi dengan peran yang berwenang, serta penolakan untuk bed terisi atau peran yang tidak berhak menurut SOP fasilitas.

### A-07 · Keputusan pulang dan rujukan sebelumnya tertimpa

Setiap evaluasi menulis ulang `episode.plan`. Uji rujuk → lanjut rawat → pulang hanya menyisakan detail keputusan pulang. Audit mengetahui perintah `plan` pernah dipanggil, tetapi tujuan rujukan dan resume sebelumnya tidak bisa dibaca kembali. Resume juga belum memiliki alur draft, verifikasi, pengesahan, dan amendemen yang terpisah. **Penggantian data dikonfirmasi di SQLite in-memory.** [Penyimpanan keputusan](../src/domain.js#L302-L320) · [Jejak aksi](../src/domain.js#L360-L363)

**Perbaikan dan selesai bila** Simpan keputusan sebagai rangkaian versi dengan status, pencatat, waktu, alasan perubahan, dan referensi resume. Episode tertutup menunjuk versi yang berlaku saat keluar. Uji pergantian keputusan, pembatalan rencana, koreksi resume, dan pembacaan rekam jejak oleh peran yang tepat.

### A-08 · Aturan kirim tagihan tidak konsisten antara UI dan API

Tombol kirim tersedia bagi kasir pada episode selesai. Domain menerima aksi yang sama saat status `care`, lalu menyimpan sumber kamar dengan kuantitas `null` karena periode masih terbuka. Adapternya juga menampung item lama saat kirim ulang tanpa mekanisme pembatalan atau koreksi sumber. **Pengiriman episode aktif dikonfirmasi di SQLite in-memory.** [Status episode dan billing](../src/domain.js#L323-L359) · [Cache sumber biaya](../src/adapters.js#L3-L23) · [Tombol kasir](../public/views.js#L324-L335)

**Perbaikan dan selesai bila** Tetapkan mana yang boleh menjadi estimasi, paket terkirim, final, dikoreksi, dan dibayar. Terapkan syarat itu di API. Validasi tarif dengan kasir, simpan versi tarif dan keputusan pembulatan. Kasus RI-021 tetap berjumlah tiga sumber, periode aktif memakai jalur yang disepakati, dan koreksi item memiliki jejak tersendiri.

### A-09 · Validasi observasi dan urutan ringkasan belum menjaga kualitas data

Format angka diperiksa dengan pola teks. Uji tambahan berhasil menyimpan SpO₂ 150%, sehingga bentuk angka valid dapat menghasilkan satuan persen di luar rentang 0–100. Ringkasan “observasi terakhir” diurutkan menurut waktu entri, sehingga entri retrospektif atau amendemen yang lebih baru bisa menonjolkan pengukuran aktual yang lebih lama. Tren dan eskalasi terstruktur belum tersedia. **Penerimaan 150% dikonfirmasi di SQLite in-memory, masalah pengurutan dari penelaahan kode.** [Validasi observasi](../src/domain.js#L125-L143) · [Ringkasan episode](../public/views.js#L266-L285)

**Perbaikan dan selesai bila** Simpan angka komputabel dan satuan terkontrol, lalu validasi bentuk dan batas berdasarkan parameter. Aturan peringatan dan pengecualian disahkan klinisi. Ringkasan memilih versi sah terbaru dari observasi berdasarkan waktu aktual. Uji entri retrospektif, amendemen, data tidak diketahui, dan kasus di luar rentang representasi.

### A-10 · Penugasan tim belum mencerminkan pergantian petugas

Daftar dokter hanya dapat ditambah, dokter pertama dianggap dokter utama, dan perawat penerima diisi saat penempatan pertama. Belum ada perubahan DPJP, riwayat efektif penugasan, perpindahan tim ketika mutasi, dan pencabutan hak setelah penugasan berakhir. `team` juga diizinkan server pada episode menunggu, sementara tombolnya ditampilkan setelah penerimaan. [Penugasan server](../src/domain.js#L258-L267) · [Status dan pemberian akses](../src/domain.js#L353-L359) · [Aksi ruang kerja](../public/views.js#L287-L303)

**Perbaikan dan selesai bila** Tentukan kebijakan DPJP dan tim ruang bersama fasilitas. Simpan penugasan dengan peran, unit dan periode efektif. Uji pergantian tim, perpindahan ruang, serta akses baca/tulis sebelum dan sesudah perubahan. Identitas penulis catatan terdahulu harus tetap utuh.

### A-11 · Life cycle order, hasil, dan penyerahan farmasi masih sederhana

Order farmasi dan penunjang menggunakan teks bebas. Penyerahan bersifat sekali catat dengan jumlah sebagai teks. Hasil pemeriksaan hanya memiliki satu pencatatan dan satu tinjauan, tanpa proses penerimaan sampel, verifikasi, amendemen atau pembatalan. Server memperbolehkan penyerahan dan hasil pada episode selesai. Detail status yang diperlukan berbeda untuk resep bangsal, resep pulang, dan hasil yang terbit setelah keluar. [Manajemen order](../src/domain.js#L173-L219) · [Aksi pascatutup](../src/domain.js#L353-L359)

**Perbaikan dan selesai bila** Definisikan status, hak perubahan, jenis hasil, satuan, derivasi waktu, dan penanganan duplikasi bersama farmasi/lab/radiologi. Uji pengiriman parsial atau koreksi bila didukung fasilitas, pembatalan, hasil tertunda, dan aturan pascatutup pada episode yang tepat.

### A-12 · Instruksi dan operan belum menjamin tindak lanjut saat status berubah

Ubah instruksi memperbarui judul dan versi. Jadwal tidak ikut diperbarui, alasan terakhir pada tugas dapat tetap tampil setelah kembali terbuka, dan realisasi tindakan bertarif tidak memiliki rujukan ke instruksi. Operan membawa salinan status tugas tanpa jadwal atau versi. Jika tugas berubah setelah pengiriman, penerima melihat snapshot lama tanpa indikator perubahan. [Perintah tugas](../src/domain.js#L148-L171) · [Tindakan dan operan](../src/domain.js#L270-L301) · [Worklist](../public/views.js#L355-L367)

**Perbaikan dan selesai bila** Tautkan instruksi, versi, realisasi, penanggung jawab dan tenggat. Bedakan snapshot operan dari status saat ini. Tampilkan perubahan setelah pengiriman dan tindak lanjut pada shift penerima. Uji kondisi ditunda, diubah, diterima, dihentikan, dan tugas yang masih terbuka saat episode ditutup.

### A-13 · Integrasi belum memverifikasi hasil terhadap sistem tujuan

Adapter membuat status dan ID eksternal sintetis di SQLite. Rekonsiliasi mengubah record yang sama menjadi terkonfirmasi tanpa pembacaan dari penerima terpisah. Deduplikasi berdasarkan episode, target, dan referensi input menguji kirim ulang yang identik, belum menguji versi muatan atau retry lintas sistem. [Simulasi integrasi](../src/adapters.js#L25-L37) · [Rekonsiliasi](../src/domain.js#L345-L351)

**Perbaikan dan selesai bila** Tentukan integrasi yang masuk pilot dan dapatkan kontrak serta lingkungan uji yang diperlukan. Persistenkan identitas dan versi kiriman. Uji pengulangan, timeout setelah penerima menyimpan, perbedaan versi payload, pencocokan identitas di penerima, serta gagal sementara dan gagal permanen. Pastikan kegagalan integrasi tidak menahan alur keluar pasien.

### A-14 · Model penyimpanan dan pemulihan belum memadai untuk beban pilot

SQLite memberikan transaksi dan rollback lokal. Semua episode, audit, billing, dan integrasi diparsing dan ditulis ulang sebagai satu dokumen pada setiap mutasi sinkron. Constraint SQL menjaga bentuk JSON, sementara keunikan dan referensi bergantung pada kode. Kolom `revision` bertambah tetapi belum digunakan sebagai versi skema atau kontrak konkurensi. U-11 memulihkan salinan uji, belum membuktikan backup terjadwal atau prosedur pemulihan saat gangguan. [Penyimpanan SQLite](../src/store.js#L6-L37) · [Uji pemulihan](../test/scenarios.test.js#L252-L281)

**Perbaikan dan selesai bila** Gunakan model penyimpanan dengan constraint identitas dan referensi, migrasi berversi, dan operasi yang terukur terhadap volume fasilitas. Tetapkan target pemulihan dan backup bersama tim operasi. Uji beberapa koneksi/proses pada database yang sama, restore ke instans baru, dan rekonsiliasi transaksi setelah gangguan.

### A-15 · Jejak audit belum cukup untuk merekonstruksi akses dan perubahan sensitif

Audit menulis nama aksi, pelaku, episode/objek, dan waktu setelah mutasi sukses. Pembacaan, penolakan akses, perubahan sesi, nilai sebelum-sesudah, dan korelasi permintaan belum dicatat. Contohnya, log perubahan konfigurasi tidak menjelaskan shift yang diganti, dan log `plan` tidak menyimpan keputusan lama. Logging server yang tersedia menyasar exception. [Jejak audit](../src/domain.js#L336-L363) · [Error server](../server.js#L78-L88) · [Tampilan audit](../public/views.js#L393-L403)

**Perbaikan dan selesai bila** Tentukan kelas peristiwa audit, retensi, akses auditor dan integritas log. Simpan hasil akses yang relevan, identitas petugas, objek aktual, alasan dan referensi perubahan. Uji bahwa auditor dapat mengikuti satu episode dan perubahan konfigurasi tanpa menyalin isi klinis sensitif ke log aplikasi umum.

## 5. Temuan prioritas P2

| ID | Temuan | Perbaikan dan kriteria selesai |
|---|---|---|
| A-16 | **Snapshot dan peran di lebih dari satu tab dapat tidak sinkron.** Tampilan memakai akun dari state terakhir dan penggantian akun memakai cookie bersama antar-tab. Halaman tempat aksi dilakukan tidak selalu mengungkap bahwa cookie sudah berubah. Navigasi internal merender state yang sama tanpa meminta snapshot baru, sehingga daftar bed dari sesi lain dapat usang. [State browser](../public/app.js#L49-L89) · [Peralihan akun](../public/app.js#L172-L190) · [Cookie](../server.js#L54-L69) | Definisikan apakah sesi demo berbagi akun antar-tab. Perbarui state saat ada perubahan sesi atau konflik penempatan. Uji dua tab, tombol kembali, dan halaman yang dibuka lama agar identitas yang terlihat cocok dengan pencatat pada server. |
| A-17 | **Coverage dan CI belum mengikuti risiko.** Sebelas uji memberi baseline yang baik. Sebagian skenario memanggil fungsi domain, U-06/U-10 melewati HTTP. Skrip browser yang digunakan berada di folder lokal yang diabaikan Git. Repo berisi tangkapan layar tanpa runner E2E atau workflow CI. Uji U-06 mengirim dua request ke satu server; ini belum membuktikan konkurensi antarpeladen pada basis data yang sama. [Suite saat ini](../test/scenarios.test.js) · [Perintah pengujian](../package.json) · [Bukti browser](validasi-demo.md#pemeriksaan-browser) | Jadikan uji browser dapat dijalankan ulang dari checkout baru. Tambahkan regresi untuk A-02 sampai A-09, kontrak peran, dan kegagalan refresh. Jalankan di CI dengan fixture sintetis serta keluaran gagal yang dapat ditelusuri. |
| A-18 | **Aksesibilitas dasar tersedia, verifikasi menyeluruh masih tertunda.** Label, skip link, dialog native, fokus dan reduced motion ada. Kebanyakan field wajib mengandalkan atribut `required` dan label visualnya belum memberi penanda. Tabel non-pasien tetap mengandalkan gulir horizontal pada layar sempit. [Form](../public/forms.js#L1-L16) · [Struktur halaman](../public/index.html#L10-L39) · [CSS tabel dan layar sempit](../public/styles.css#L150-L157) | Tandai field wajib secara konsisten dan uji pembacaan label/pesan kesalahan menggunakan pembaca layar. Verifikasi zoom 200%/400%, urutan fokus dan tabel kasir, audit, BOR, dan riwayat pada perangkat pilot. Pertahankan akses keyboard pada dialog dan area yang dapat digulir. |
| A-19 | **Lokasi terakhir dan cakupan angka dapat salah dibaca.** RI-021 terakhir di B-03, tetapi ringkasan riwayat memakai target awal A karena penempatan aktif sudah berakhir. Dasbor menampilkan kapasitas seluruh fasilitas bersama daftar episode sesuai peran, tanpa label cakupan yang membedakan keduanya. Pendaftaran terbaru menampilkan jam tanpa tanggal, termasuk untuk hari sebelumnya. **Ketidaksesuaian RI-021 dikonfirmasi di in-memory.** [Proyeksi ruang](../src/domain.js#L377-L385) · [Ringkasan dan aktivitas dasbor](../public/views.js#L59-L94) | Bedakan lokasi tujuan awal, lokasi saat ini, dan lokasi terakhir. Tampilkan periode, cakupan fasilitas/penugasan, dan tanggal pada aktivitas yang bukan hari ini. Uji satu episode multiruang serta tiga profesi dengan cakupan berbeda. |
| A-20 | **Fixture historis dan jam pengujian bergantung pada kalender.** Sebagian fixture relatif terhadap waktu berjalan, sebagian tetap pada November 2026. BOR membaca jam proses langsung. Sebelum tanggal historis tersebut, suite dapat berbenturan dengan validasi waktu dan contoh BOR menampilkan data yang sulit dibaca. [Fixture](../src/master.js#L33-L46) · [Skenario RI-021](../src/master.js#L77-L93) · [Jam BOR](../src/domain.js#L411-L419) | Gunakan clock yang dapat diinjeksi dan fixture relatif terhadap tanggal tes yang dibekukan, atau tetapkan clock demo bersama fixture. Uji periode lintas hari dan zona waktu tanpa bergantung tanggal komputer. |
| A-21 | **Kontrak UI dan domain tersebar di beberapa modul.** Daftar hak aksi, hak navigasi, pilihan menu, dan formulir ditulis terpisah. Perbedaan tombol kasir versus API pada A-08 menunjukkan dampaknya. Setiap pemuatan snapshot memproyeksikan rekam data, dan beberapa daftar dirender ulang sepenuhnya ketika filter berubah. [Izin aksi](../src/domain.js#L9-L17) · [Rute UI](../public/app.js#L11-L15) · [Menu UI](../public/views.js#L7-L29) · [Filter](../public/app.js#L127-L144) | Jadikan kemampuan yang dikirim server sebagai sumber aksi UI, sambil tetap menegakkan izin di server. Tambahkan pagination dan proyeksi minimum saat volume membutuhkan. Uji bahwa opsi yang terlihat cocok dengan izin aksi dan tetapkan target kinerja berdasarkan data pilot. |

## 6. Pemetaan kebutuhan UR-01 sampai UR-22

**Ada di demo** berarti alur dapat digunakan dengan data sintetis. **Sebagian** berarti ada alur dasar dengan gap yang memengaruhi penerimaan pilot. **Simulasi** berarti integrasi atau realisasi eksternal direpresentasikan secara lokal. Status ini menilai kode dan bukti uji, tanpa menganggap acceptance stakeholder telah diterima.

| ID | Kebutuhan | Status audit dan rujukan |
|---|---|---|
| UR-01 | Pendaftaran dan identitas | **Ada di demo.** RM lama, asal dan referensi asal, ID episode baru, cegah episode aktif ganda. Perlu kontrak identitas sistem lama dan alur pembatalan masuk. |
| UR-02 | Kapasitas ruang | **Ada di demo.** Status bed dan kapasitas per ruang/kelas terlihat. Perlu kunci kapasitas historis dan transisi nonaktif. A-05, A-06. |
| UR-03 | Daftar pasien aktif | **Ada di demo.** Pencarian, filter blok/lantai/status/asal dan akses riwayat. Lokasi terakhir perlu dibedakan dari tujuan awal. A-19. |
| UR-04 | Penerimaan dan penempatan | **Ada di demo.** Konfirmasi mengisi bed siap, konflik mempertahankan pasien menunggu. Aturan efektif dan pembersihan perlu SOP. A-03, A-05, A-06. |
| UR-05 | Tim dan beberapa dokter | **Sebagian.** Beberapa dokter bisa ditambah dan penulis visite terpisah. DPJP/perawat pengganti dan riwayat penugasan belum ada. A-10. |
| UR-06 | Asesmen awal | **Sebagian.** Catatan medis dan keperawatan tersedia. Format terstruktur dan pengesahan perlu validasi klinis. A-09, A-15. |
| UR-07 | Monitoring harian | **Sebagian.** Nilai, satuan, pencatat dan waktu. Perlu validasi, tren dan eskalasi. A-03, A-09. |
| UR-08 | Visite dan diagnosis | **Ada di demo.** Entri per dokter dan amendemen berversi. Ketentuan pengesahan, diagnosis terstruktur dan provenance perlu dipastikan. A-03, A-15. |
| UR-09 | Tindakan bertarif | **Sebagian.** Tindakan punya ID sumber, layanan, kuantitas, dan referensi tarif. Deduplikasi aksi dan aturan harga belum selesai. A-04, A-08, A-12. |
| UR-10 | Mutasi dan durasi | **Ada di demo.** Perpindahan atomik, riwayat dua periode dan durasi. Kualitas waktu efektif dan lokasi terakhir perlu diperbaiki. A-03, A-05, A-19. |
| UR-11 | Laboratorium dan radiologi | **Simulasi.** Worklist, hasil, tinjauan, dan konfigurasi radiologi lokal. Perlu verifikasi/koreksi dan kontrak unit lama. A-11, A-13. |
| UR-12 | Resep dan pemberian obat | **Sebagian.** Resep, dispensing dan eMAR terpisah. Jadwal dosis, verifikasi alergi, dan lifecycle resep perlu diselesaikan. A-02, A-11. |
| UR-13 | Evaluasi satu layar | **Ada di demo.** Ringkasan dan tab episode menautkan catatan dan hasil. Perlu urutan kejadian yang benar serta informasi risiko yang dapat diverifikasi. A-02, A-09, A-19. |
| UR-14 | Pulang dan rujuk | **Sebagian.** Keputusan, tujuan, resume, edukasi dan keluar aktual ada. Riwayat/validasi waktu dan SOP darurat masih perlu pekerjaan. A-03, A-07. |
| UR-15 | Biaya per pendaftaran | **Simulasi.** RI-021 terbukti tiga sumber dan kirim ulang tetap tiga. State, tarif, koreksi, finalisasi, dan sambungan kasir belum siap. A-04, A-08. |
| UR-16 | Navigasi untuk review | **Ada di demo.** Pindah peran, navigasi episode, dan alur pendaftaran hingga kasir diverifikasi di browser. Review stakeholder menunggu pelaksanaan. A-16, A-18. |
| UR-17 | Operan antarshift | **Sebagian.** SBAR, tugas tersisa dan konfirmasi penerima. Perlu snapshot berversi, tindak lanjut dan visibilitas perubahan. A-12. |
| UR-18 | Instruksi dan pekerjaan | **Sebagian.** Instruksi menjadi pekerjaan; perubahan status tercatat. Jadwal, penugasan dan realisasi belum terhubung utuh. A-12. |
| UR-19 | Pembatasan akses dan versi | **Sebagian.** Penolakan role/fasilitas dan versi CPPT diuji. Identitas produksi, cakupan penugasan dan audit akses masih terbuka. A-01, A-10, A-15. |
| UR-20 | Pemantauan integrasi | **Simulasi.** Kirim, error ambigu dan rekonsiliasi internal. Perlu pengujian kontrak eksternal serta persistensi antrean. A-13, A-15. |
| UR-21 | Utilisasi, indikator dan drill-down | **Sebagian.** Ada dasbor kapasitas, BOR per ruang, dan rincian episode. Definisi indikator, konsistensi interval dan cakupan tampilan masih perlu validasi. A-05, A-19. |
| UR-22 | Konfigurasi fasilitas | **Sebagian.** Penambahan ruang/bed, shift dan radiologi. Master akun, role, penugasan efektif dan tata kelola perubahan belum lengkap. A-06, A-10, A-15. |

### Implikasi pada tiket RI

| Tiket | Yang sudah tercapai | Yang masih perlu ditutup |
|---|---|---|
| RI-01–RI-04 | Model RM/pendaftaran/episode, dasbor kapasitas, daftar dan pendaftaran sintetis | Identitas dan referensi asal dari sistem lama, validasi tampilan historis, penerimaan fasilitas |
| RI-05–RI-06 | Penempatan bed dan beberapa dokter | SOP transisi bed, aturan waktu, dan perubahan tim |
| RI-07–RI-10 | Asesmen, visite, observasi, tindakan, mutasi, dan ringkasan episode | Struktur klinis, validasi mutu, deduplikasi aksi, dan kronologi |
| RI-11–RI-13 | Evaluasi dan keluar aktual, tagihan simulasi RI-021, panduan demo antarprofesi | Versi keputusan/resume, kontrak kasir dan review Pak Indra |
| RI-14–RI-16 | Endpoint episode/master, transaksi penempatan, tim dan amendemen catatan lokal | Migrasi, identitas produksi, scope pengguna serta konsistensi timestamp/bed |
| RI-17–RI-20 | Instruksi dan tindakan, order/hasil simulasi, resep/eMAR dan operan | Keamanan jadwal pemberian, verifikasi alergi, lifecycle order/unit, dan tindak lanjut tugas |
| RI-21–RI-23 | Pulang/rujuk dan resume dasar, sumber biaya, dasbor, BOR, konfigurasi | SOP dan pengesahan, finalisasi tarif, serta penyebut BOR yang selaras dengan aktivitas bed |
| RI-24–RI-25 | Rekonsiliasi simulasi, izin server lokal, audit mutasi sukses dan uji restore | Kontrak eksternal, sesi produksi, audit akses, backup operasional dan pengujian beberapa proses |
| RI-26 | U-01 sampai U-11 lulus lokal. Dokumen dan alur review tersedia | UAT profesi terkait, persetujuan pemilik proses, uji gagal/recovery dan kriteria go-live |

Gizi terstruktur, pelaporan lintas fasilitas untuk Dinkes, dan komunikasi pasien/keluarga tetap mengikuti penetapan P2 pada backlog sumber. Status P2 pada backlog produk berbeda dari prioritas P2 untuk temuan audit teknis.

## 7. Hasil uji dan batas pembuktiannya

| Uji | Hasil ulang | Batas pembuktian |
|---|---|---|
| U-01 | Lulus | RM dan asal IGD/langsung benar pada fixture. Belum menguji sistem pendaftaran nyata atau pembatalan. |
| U-02 | Lulus | Bed terisi ditolak, penerimaan dan dua dokter tersimpan. Belum menutup reaktivasi bed nonaktif atau pergantian tim. |
| U-03 | Lulus | Asesmen, observasi, dua visite dan identitas pencatat, tanpa biaya observasi. Belum menutup rentang, tren atau observasi setelah waktu keluar. |
| U-04 | Lulus | Rollback konflik, periode 25 dan 6 jam, serta satu tindakan. Belum menguji koreksi tarif atau penempatan sebelum kapasitas aktif. |
| U-05 | Lulus | Evaluasi lanjut rawat, rujuk wajib tujuan, bed tetap terisi hingga keluar. Belum menguji jejak keputusan atau konflik waktu dengan kejadian klinis. |
| U-06 | Lulus | Dua sesi HTTP, satu bed, hasil 200 dan 409. Uji dijalankan pada satu server. |
| U-07 | Lulus | Order dua episode terpisah, dispensing dan eMAR berbeda, slot teks identik ditolak sesudah diberi. Label slot berbeda untuk jadwal yang sama belum tercakup. |
| U-08 | Lulus | Operan membawa satu tugas ditunda dan penerimaan tercatat. Belum menguji perubahan tugas antara pengiriman dan penerimaan. |
| U-09 | Lulus | Kiriman ambigu dan rekonsiliasi simulator tidak menahan rujukan, pengiriman ulang mempertahankan item. Belum menguji penerima independen. |
| U-10 | Lulus | Penolakan perubahan oleh loket/luar fasilitas dan amendemen dokter. Tidak menguji autentikasi produksi dan log akses yang ditolak. |
| U-11 | Lulus | Penyebut nol, pembersihan dan restore database sederhana. Kasus riwayat kapasitas berlainan dengan penempatan masih dapat menghasilkan BOR 200%. |

### Skenario tambahan yang dikonfirmasi

| Kasus sintetis | Hasil aktual | Temuan |
|---|---|---|
| Satu resep dengan dua isian label untuk jadwal yang sama | Dua realisasi berstatus `Diberikan`, status alergi episode tetap “Belum diverifikasi” | A-02 |
| Observasi setelah batas keluar yang dipilih | Observasi dan penutupan sama-sama tersimpan, waktu observasi melampaui waktu keluar aktual | A-03 |
| Bed aktif selama 10 menit di periode laporan, penempatan dimundurkan sehingga terhitung 20 menit | BOR menghasilkan 200% untuk ruang tersebut | A-05 |
| Perawat mengubah bed nonaktif menjadi siap | Perubahan berhasil dan masuk riwayat kapasitas | A-06 |
| Dokter mengubah rujuk menjadi lanjut rawat lalu menjadi pulang | Detail keputusan sebelumnya tidak lagi tersedia pada episode | A-07 |
| Pengiriman dari kasir pada episode `care` | Status kirim tersimpan dan sumber kamar punya kuantitas `null` | A-08 |
| Observasi persen di luar rentang representasi | Sistem menerima dan menyimpan nilai 150% | A-09 |
| Lokasi riwayat RI-021 dibanding periode ruang terakhir | Ringkasan menunjukkan A, penempatan terakhir menunjukkan B-03 | A-19 |

## 8. Urutan perbaikan dan kesiapan pilot

| Tahap | Pemilik yang disarankan | Pekerjaan dan bukti selesai |
|---|---|---|
| 1. Lindungi identitas dan kejadian klinis | Lead backend, penanggung jawab aplikasi, dokter dan perawat | Tutup A-01 sampai A-03. Uji akses tanpa sesi dan lintas unit, eMAR untuk dua sesi pada dosis yang sama, serta waktu keluar versus jejak pelayanan. |
| 2. Jaga konsistensi operasi | Backend, QA, perawat koordinator, kasir, pengelola | Tutup A-04 sampai A-09. Uji retry, anomali historis, perubahan bed, riwayat keputusan, finalisasi kasir, dan observasi. Validasi ulang data historis yang sudah tersimpan. |
| 3. Siapkan alur antarprofesi dan integrasi | Pemilik farmasi, lab/radiologi, tim perawat, integrator dan admin | Selesaikan bagian A-10 sampai A-15 yang masuk pilot. Sahkan handover dan lifecycle order, jalankan sandbox eksternal, backup/restore, dan audit akses. |
| 4. Verifikasi perangkat dan penerimaan | QA, pemilik proses, tim operasi, stakeholder | Jalankan A-16 sampai A-21 sesuai dampaknya. Lakukan UAT per peran, aksesibilitas, respons sistem, rujukan darurat, sesi banyak pengguna dan SOP downtime. Catat temuan serta persetujuan fasilitas. |

Sebelum menggunakan data nyata, minimum yang perlu dibuktikan adalah autentikasi produksi dan pengujian akses berdasarkan penugasan, integritas jadwal obat dan periode pelayanan, aturan bed/BOR yang sudah disetujui, migrasi dan pemulihan yang teruji, serta UAT dengan petugas yang akan memakai sistem. Pemilik proses juga perlu menetapkan model identitas asal, tanggung jawab DPJP, aturan verifikasi klinis, aturan tarif, kebijakan perubahan dokumen, dan integrasi mana yang wajib pada hari pertama pilot.

## 9. Status tindak lanjut, 9 Desember 2026

Perbaikan dikerjakan pada kode demo dengan data sintetis. Setiap butir memiliki uji regresi di [test/audit-regression.test.js](../test/audit-regression.test.js). `npm.cmd test` menjalankan 20 uji: 11 skenario U dan 9 regresi audit. Semuanya lulus pada Node.js v24.11.1. Status ini menilai perilaku demo, bukan kesiapan pilot.

| ID | Status | Perubahan | Yang masih menunggu pemilik proses |
|---|---|---|---|
| A-01 | Terbuka | Tidak diubah. Mode demo tetap memilih akun tanpa autentikasi. | Autentikasi organisasi, lifecycle sesi, cakupan per unit dan penugasan |
| A-02 | Ditutup di demo | Jadwal dosis dinormalisasi (huruf besar/kecil, spasi, tanda baca) sebagai `slotKey`; satu realisasi final per dosis. Aksi baru `allergy` menyimpan status alergi terstruktur beserta pencatat, waktu, dan riwayat. “Diberikan” ditolak (409) sampai status alergi tercatat. | Jadwal dosis terstruktur dari versi resep; kebijakan klinis bila alergi belum diketahui dalam kondisi darurat |
| A-03 | Ditutup di demo | Keluar aktual harus ≥ kejadian pelayanan terakhir: penempatan, catatan, tindakan, riwayat tugas, pemberian obat, dan keputusan. | Batas waktu per jenis peristiwa dan koreksi waktu yang diaudit |
| A-04 | Ditutup di demo | Setiap formulir membawa `clientRequest` acak. Server mengembalikan hasil awal untuk ID yang sama tanpa menyimpan ulang (maksimum 500 ID terakhir). UI membedakan “tersimpan, tampilan belum diperbarui” dari gagal simpan. | Retensi ID percobaan pada penyimpanan produksi |
| A-05 | Ditutup di demo | Penempatan/mutasi ditolak bila bed belum aktif pada waktu efektif. BOR memotong jam huni ke interval kapasitas aktif dan melaporkan anomali data lama. | Definisi BOR resmi dari Kapus |
| A-06 | Ditutup di demo | Aktivasi/nonaktivasi bed hanya oleh admin dan wajib alasan. Perawat hanya pembersihan ↔ siap. Setiap perubahan status tersimpan di `bed.history`. | SOP kesiapan bed fasilitas |
| A-07 | Ditutup di demo | Keputusan disimpan sebagai `episode.plans` berversi; tab Pulang & Rujuk menampilkan riwayat. | Alur draft, pengesahan, dan amendemen resume |
| A-08 | Ditutup di demo | API menolak kirim tagihan sebelum keluar aktual. Kirim ulang mengganti item per ID sumber dan mencatat jumlah pengiriman. | Status estimasi/final/dibayar dan aturan tarif |
| A-09 | Ditutup di demo | Rentang pencatatan per parameter (SpO₂ 0–100, suhu 30–45, dll.), nilai angka disimpan di `numeric`. Ringkasan memakai versi catatan terbaru menurut waktu aktual. | Ambang peringatan klinis dan eskalasi disahkan klinisi |
| A-10, A-11, A-13–A-18, A-20, A-21 | Terbuka | Tidak diubah pada putaran ini. A-18 sebagian: field wajib kini bertanda `*` dengan keterangan di formulir. | Sesuai tabel temuan di atas |
| A-12 | Sebagian | Ubah instruksi dapat mengganti jadwal, dan alasan penundaan lama dihapus saat tugas dibuka ulang. | Tautan instruksi ke realisasi dan snapshot operan berversi |
| A-19 | Ditutup di demo | Episode selesai menampilkan ruang dan bed terakhir (RI-021 → B-03). Dasbor memberi label cakupan “seluruh fasilitas” vs “sesuai akses akun”, dan waktu bukan hari ini menampilkan tanggal. | — |

### Perubahan tampilan dasbor

Dasbor disusun ulang di sekitar keputusan petugas. Bagian atas berisi empat ubin tindak lanjut yang dapat diklik: menunggu penerimaan dengan lama tunggu terlama, bed siap dari total operasional, bed yang menunggu konfirmasi bersih, dan pekerjaan lewat jadwal (perawat/dokter) atau rencana keluar (peran lain). Panel kapasitas memakai satu sel per bed dengan legenda dan angka teks, sehingga warna bukan satu-satunya penanda. Panel ini juga menyatakan bahwa keterisian saat ini bukan BOR periode. Antrean penerimaan menggantikan daftar “pendaftaran terbaru”. Banner hijau bergradien dengan ornamen lingkaran dihapus, dan ukuran teks terkecil dinaikkan ke 11 px.

### Perubahan alur admisi, 9 Desember 2026

Pendaftaran kini menghasilkan **kunjungan** (Poli atau IGD) terlebih dahulu. Admisi rawat inap baru dibuka sesudah dokter mencatat keputusan Rawat Inap, dan syarat itu ditegakkan di server. Pasien baru dibuat lewat aksi tersendiri dengan pemeriksaan data ganda. Pencarian pasien berpindah dari snapshot ke `GET /api/patients`, sehingga daftar pasien tidak lagi dikirim ke browser. Penjelasan alur ada di [alur-pendaftaran-rawat-inap.md](alur-pendaftaran-rawat-inap.md). Dampaknya pada temuan: UR-01 kini memakai nomor kunjungan sebagai referensi asal (sebelumnya fixture lokal), tetapi pengaitan ke registrasi lama tetap menunggu kontrak. A-05 mendapat tambahan toleransi per menit pada aktivasi bed agar sesuai presisi formulir.
