# Tagihan dan alur klinis rawat inap (demo)

Dokumen ini menjelaskan aturan yang diterapkan di kode demo untuk pemeriksaan Poli/IGD, rawat inap, farmasi, rujukan, dan kasir. Semua tarif adalah **kebijakan simulasi demo**, bukan tarif resmi fasilitas. Prinsip yang diikuti dari *Ciptalife Rawat Inap Master Knowledge V1.0*: satu identitas pasien, episode terhubung ke kunjungan asal, penempatan bed, Patient 360°, pemisahan order–dispensing–pemberian obat, serta pemisahan status klinis dan billing (BR10, BR14, BR15).

## Alur dan siapa melakukan apa

| Langkah | Peran | Hasil di aplikasi |
| --- | --- | --- |
| Pendaftaran kunjungan | Loket | Kunjungan Poli/IGD (`KJ-…`) masuk antrean unit tujuan. |
| Pemeriksaan | Dokter unit penugasan | Catatan pemeriksaan, order lab/radiologi, tindakan kunjungan, keputusan lanjut pelayanan / rujuk / rawat inap. |
| Admisi | Loket atau admin | Episode `RI-…` dengan kunjungan asal, penjamin, dan alasan dari keputusan dokter. Bed penuh → Menunggu Penempatan. |
| Penempatan | Perawat, loket, admin | Bed ditetapkan pada episode yang sama; status Dirawat. |
| Order | Dokter | Obat, tindakan, BMHP, pemeriksaan dipilih dari master; masuk daftar kerja farmasi, perawat, lab, atau radiologi. |
| Farmasi | Farmasi | Verifikasi → serah (boleh parsial) → retur. Stok berkurang satu kali per penyerahan. |
| eMAR | Perawat | Pemberian aktual dengan jumlah; Ditunda/Ditolak/Tidak diberikan wajib alasan; koreksi menyimpan catatan asal. |
| Tindakan dan BMHP | Perawat | Tindakan selesai dan pemakaian BMHP aktual; BMHP mengurangi stok. |
| Keluar / rujuk | Dokter, perawat | Keputusan dan waktu keluar aktual terpisah. Rujukan mendesak tidak menunggu tagihan. Bed → pembersihan → siap setelah konfirmasi. |
| Kasir | Kasir | Verifikasi, koreksi beralasan, finalisasi, pembayaran, cetak rincian dan bukti. |

## Aturan biaya

| Komponen | Sumber biaya | Aturan demo |
| --- | --- | --- |
| Kamar | Penempatan bed | Satu malam = blok 24 jam sejak mulai menempati bed sampai keluar aktual. Blok yang sudah dimulai dihitung satu malam. Tarif kamar yang dipakai adalah kamar pada **awal blok**, sehingga mutasi di dalam satu blok tidak menghasilkan dua biaya kamar. Selama dirawat, baris kamar berstatus estimasi. |
| Jasa dokter | Catatan **Visite dokter** | Satu visite = satu baris VISITE. Amendemen tidak menambah biaya. Asesmen medis dan CPPT dokter tidak ditagih. |
| Tindakan | Tindakan selesai | Termasuk tindakan dari instruksi dokter yang dicatat selesai oleh perawat; sumber menunjuk tugas asalnya. |
| Lab / radiologi | Order yang hasilnya sudah dicatat | Order yang belum ada hasil tidak ditagih. |
| Obat selama dirawat | Pemberian **Diberikan** di eMAR | Jumlah aktual (setelah koreksi). Resep dan penyerahan farmasi tidak ditagih, sehingga tidak ada tagihan ganda. Retur mengembalikan stok tanpa mengubah tagihan karena tagihan sudah mengikuti pemberian. |
| Resep pulang | Penyerahan farmasi | Jumlah bersih diserahkan dikurangi retur. |
| BMHP | Pemakaian aktual | Bila pemakaian ditautkan ke tindakan paket (contoh: Perawatan luka paket termasuk 2 pak kasa), jumlah dalam paket tidak ditagih terpisah; kelebihannya ditagih. |
| Biaya kunjungan Poli/IGD | Tindakan dan hasil lab pada kunjungan | Dibukukan di kunjungan asal dan ditampilkan terpisah di Kasir; tidak masuk total rawat inap. |

**Harga dan versi tarif.** Tarif disimpan per kode dengan masa berlaku. Perubahan nominal membuat versi baru; versi lama ditutup masa berlakunya dan tidak diubah. Setiap kejadian sumber menyimpan harga satuan dan ID versi tarif saat transaksi terjadi. Item yang kode tarifnya belum ada ditandai **Perlu tarif** dan menahan verifikasi serta finalisasi sampai admin menambahkannya di **Master tarif & stok**.

**Simpan ulang.** Setiap formulir membawa ID percobaan; pengiriman ulang ID yang sama mengembalikan hasil awal tanpa menyimpan dua kali. Baris biaya dibentuk dari ID sumber, sehingga perhitungan ulang dan pengiriman ulang ke kasir simulasi tidak menggandakan baris. Pemberian obat pada jadwal yang sama ditolak walau labelnya ditulis berbeda.

**Status terpisah.** Kasir menampilkan empat status yang berdiri sendiri: status klinis (Dirawat/Selesai), status tagihan (Estimasi berjalan → Draf → Terverifikasi → Final), pembayaran (Belum dibayar → Dibayar sebagian → Lunas), dan pengiriman simulasi. Koreksi setelah verifikasi mengembalikan tagihan ke Draf. Setelah Final, rincian dibekukan dan tidak dapat dikoreksi.

**Penjamin.** Penjamin Umum ditanggung pasien seluruhnya. Untuk BPJS dan penjamin lain belum ada aturan tanggungan yang sah di sistem, sehingga nilai tanggungan ditampilkan **Belum ditetapkan** dan jumlah ditagihkan diberi label sementara.

## Tarif demo

| Kode | Item | Satuan | Tarif |
| --- | --- | --- | ---: |
| KAMAR-A | Kelas I – Melati | malam | Rp450.000 |
| KAMAR-B | Kelas II – Mawar | malam | Rp300.000 |
| KAMAR-C | Kelas III – Anggrek | malam | Rp200.000 |
| KAMAR-ISO | Ruang Isolasi | malam | Rp550.000 |
| VISITE | Visite dokter | kunjungan | Rp75.000 |
| TINDAKAN-DEMO | Tindakan perawatan demo | tindakan | Rp150.000 |
| TINDAKAN-LUKA | Perawatan luka, paket termasuk 2 pak kasa | tindakan | Rp175.000 |
| OBAT-DEMO | Obat simulasi | unit | Rp25.000 |
| BMHP-DEMO | Kasa steril | pak | Rp5.000 |
| LAB-DEMO | Pemeriksaan lab demo | pemeriksaan | Rp80.000 |

`TINDAKAN-LUKA` ditambahkan untuk mendemonstrasikan paket. Item **Rontgen thorax** (`RAD-THORAX`) dan **Spuit 3 mL** (`BMHP-SPUIT`) sengaja belum bertarif untuk memperlihatkan alur “perlu konfigurasi”.

**Contoh verifikasi.** Kelas I tepat 48 jam (2 × Rp450.000 = Rp900.000) + 1 tindakan Rp150.000 + 2 unit obat Rp50.000 + 3 pak kasa Rp15.000 + 1 visite Rp75.000 = **Rp1.190.000**. Pasien seed Rudi Hartono dan uji otomatis menghasilkan angka ini.

## Dasbor

- **Dasbor pemeriksaan**: indikator per tanggal, unit, dan dokter dihitung dari kunjungan dalam cakupan akses; klik indikator menampilkan kunjungan penyusunnya. Dokter hanya melihat unit penugasannya.
- **Dasbor rawat inap**: kapasitas per ruang, status bed, pasien menunggu bed, serta daftar kerja per peran (pengelola: hambatan; perawat: tugas shift dan eMAR; dokter: pasien tanggung jawab, visite, hasil baru, eskalasi dari catatan perawat). Keterisian saat ini dan BOR periode ditampilkan sebagai indikator berbeda. BOR periode hanya dihitung bila riwayat data mencakup seluruh periode; bila belum, tampil “Belum tersedia” beserta alasannya.

## Yang belum dibuktikan

- Tarif, aturan paket, tanggungan BPJS, dan definisi BOR adalah asumsi demo dan perlu disahkan kasir, pengelola tarif, dan Kapus.
- Kewenangan penempatan bed (perawat, loket, admin) dan siapa yang boleh menutup rujukan mengikuti asumsi demo.
- Cetak rincian dan bukti memakai dialog cetak browser; hasil cetak fisik belum diperiksa.
- Autentikasi produksi (temuan audit A-01) dan integrasi nyata kasir/SATUSEHAT/BPJS masih terbuka.
