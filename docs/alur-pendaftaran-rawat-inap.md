# Alur Pendaftaran hingga Masuk Ruang Rawat Inap

Alur ini mencakup pasien dari **Poli** dan **IGD**, mulai dari penerimaan pasien sampai pasien menempati tempat tidur (bed) di ruang rawat inap.

## Flowchart

```mermaid
flowchart TD
    poli(["Jalur Poli"]) --> daftarPoli["Pendaftaran poli"]
    daftarPoli --> periksaPoli["Pemeriksaan dokter poli"]

    igd(["Jalur IGD"]) --> triase["Triase dan penanganan awal"]
    triase --> daftarIgd["Registrasi IGD sesuai kondisi pasien"]
    daftarIgd --> periksaIgd["Evaluasi dokter IGD"]

    periksaPoli --> keputusan{"Perlu dan bisa dirawat di RS ini?"}
    periksaIgd --> keputusan
    keputusan -->|"Tidak"| alternatif(["Lanjut pelayanan atau rujuk sesuai keputusan dokter"])
    keputusan -->|"Ya"| admisi["Petugas admisi mendaftarkan rawat inap"]
    admisi --> cekBed{"Ada bed yang sesuai dan siap dipakai?"}

    cekBed -->|"Belum tersedia"| tunggu["Menunggu Penempatan"]
    tunggu --> koordinasi["Koordinasi dengan ruang rawat inap dan pantau pasien"]
    koordinasi -->|"Cek ulang"| cekBed
    koordinasi -->|"Dokter memutuskan rujuk"| rujuk(["Ikuti alur rujukan"])

    cekBed -->|"Tersedia"| tetapkan["Tetapkan kamar dan bed"]
    tetapkan --> serahTerima["Pindahkan pasien dan serah terima ke perawat ruangan"]
    serahTerima --> masuk(["Pasien menempati bed di ruang rawat inap"])
```

## Tahapan dan penanggung jawab

| Tahap | Penanggung jawab | Kegiatan dan hasil |
| --- | --- | --- |
| 1. Penerimaan dan registrasi | Petugas pendaftaran dan tim IGD | Verifikasi identitas pasien. Gunakan nomor rekam medis (RM) yang sudah ada untuk pasien lama atau buat nomor RM untuk pasien baru. Di IGD, triase dan penanganan mendesak diprioritaskan, sementara registrasi menyesuaikan kondisi pasien dan SOP rumah sakit. |
| 2. Pemeriksaan dan keputusan rawat inap | Dokter poli atau IGD | Tentukan apakah pasien perlu dan dapat dirawat di rumah sakit tersebut. Jika ya, catat alasan dan waktu keputusan. Jika tidak, tentukan kelanjutan pelayanan atau rujukan. |
| 3. Pendaftaran rawat inap | Petugas admisi | Periksa episode rawat inap aktif. Jika belum ada, buat episode dengan nomor RM yang sama dan hubungkan ke kunjungan poli atau IGD. Catat penjamin dan dokter penanggung jawab pelayanan (DPJP). Status awal episode **Menunggu Penempatan**. |
| 4. Pengecekan dan penetapan bed | Perawat atau petugas yang berwenang | Cek bed yang sesuai dan siap dipakai. Jika belum ada, koordinasikan penempatan dengan ruang rawat inap dan ulangi pengecekan sesuai SOP. Saat bed ditetapkan, status episode berubah menjadi **Dirawat**. |
| 5. Pemindahan dan serah terima | Tim pengirim dan perawat ruangan | Pindahkan pasien ke ruang rawat inap. Perawat ruangan memverifikasi identitas dan menerima informasi tentang kondisi terakhir, alergi, dan instruksi aktif. Tahap selesai saat pasien menempati bed yang ditetapkan. |

Selama **Menunggu Penempatan**, pasien tetap dipantau sesuai SOP rumah sakit. Jika kondisi pasien berubah, dokter menilai ulang apakah pasien bisa tetap menunggu atau perlu dirujuk.

Diadaptasi dari *Ciptalife Rawat Inap Puskesmas v1.0*, bagian 3 (alur pelayanan), 10 (registrasi dan penempatan bed), dan 11 (status episode dan bed). Urutan registrasi IGD, kewenangan penempatan bed, serta pemindahan dan serah terima mengikuti SOP rumah sakit yang menerapkan alur ini.

## Implementasi di demo (9 Desember 2026)

| Tahap alur | Layar atau aksi di aplikasi | Aturan yang ditegakkan di server |
| --- | --- | --- |
| 1. Penerimaan dan registrasi | **Kunjungan → Daftarkan pasien.** Pilih pasien lama (cari nama atau RM) atau pasien baru (biodata). Isi tujuan Poli atau IGD, poli, penjamin, keluhan. | `createPatient` memeriksa data ganda (nama dan tanggal lahir, NIK, BPJS) dan membuat RM berurutan. `registerVisit` menolak pasien yang sedang dirawat inap atau punya kunjungan aktif. |
| 2. Keputusan rawat inap | Dokter: **Kunjungan → Catat keputusan** (Rawat Inap, Selesai pelayanan, Rujuk RS) beserta alasan. | `visitDecision` hanya untuk dokter. Keputusan dapat direvisi sebelum admisi dan riwayatnya disimpan. |
| 3. Pendaftaran rawat inap | Admisi: **Lanjutkan ke rawat inap** pada kunjungan berkeputusan Rawat Inap. Data pasien, kunjungan asal, penjamin, dan alasan terisi otomatis. Pilih ruang, bed, dan waktu masuk. | `admit` menolak kunjungan tanpa keputusan Rawat Inap, satu admisi per kunjungan, satu episode aktif per pasien. Dokter pemutus menjadi anggota tim pertama. |
| 4. Penetapan bed | Bed dipilih saat admisi atau nanti lewat **Tetapkan bed**. **Cek ulang bed** memperbarui ketersediaan. | Bed penuh atau sudah diambil: admisi tetap tersimpan **Menunggu Penempatan**. Setelah bed ditetapkan, status menjadi **Dirawat**. Dua petugas berebut bed: satu berhasil, satu mendapat pilihan ulang. |
| 5. Pemindahan dan serah terima | Perawat ruangan membuka episode, memeriksa alergi, dan mencatat asesmen. | Perawat penerima baru terisi bila perawat sendiri yang menetapkan bed. Bila admisi atau loket yang menetapkan, kolom tetap **Belum ditetapkan** sampai ada keputusan fasilitas tentang serah terima. |

Keputusan terbuka bagi fasilitas: siapa yang boleh menetapkan bed (demo mengizinkan perawat, loket, dan admin), apakah pasien yang datang langsung tanpa Poli atau IGD tetap diperbolehkan (demo memintanya melalui kunjungan IGD), dan pencatatan serah terima ke perawat ruangan.
