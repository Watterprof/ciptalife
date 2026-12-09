import { dateInput, h, icon, noteTypes, options } from './ui.js';

const required = '<span class="req" aria-hidden="true"> *</span>';
const input = (name, label, config = {}) => '<label><span>' + h(label) + (config.optional ? ' (opsional)' : required) +
  '</span><input name="' + name + '" type="' + (config.type ?? 'text') + '" value="' + h(config.value) + '"' +
  (config.min ? ' min="' + h(config.min) + '"' : '') + (config.max ? ' max="' + h(config.max) + '"' : '') +
  (config.placeholder ? ' placeholder="' + h(config.placeholder) + '"' : '') + (config.attrs ?? '') + (config.optional ? '' : ' required') + '></label>';
const text = (name, label, config = {}) => '<label><span>' + h(label) + (config.optional ? ' (opsional)' : required) +
  '</span><textarea name="' + name + '" rows="3" maxlength="2500"' + (config.optional ? '' : ' required') + '>' + h(config.value) + '</textarea></label>';
const select = (name, label, entries, chosen, placeholder = '', optional = false) => '<label><span id="field-' + name + '-label">' + h(label) +
  (optional ? ' (opsional)' : required) + '</span><select name="' + name + '" aria-labelledby="field-' + name + '-label"' + (optional ? '' : ' required') + '>' +
  options(placeholder ? [['', placeholder], ...entries] : entries, chosen) + '</select></label>';
const check = (name, label) => '<label class="check-field"><input type="checkbox" name="' + name + '"><span>' + h(label) + '</span></label>';
const group = (id, content) => '<div class="conditional" data-group="' + id + '">' + content + '</div>';
const hidden = (name, value) => '<input type="hidden" name="' + name + '" value="' + h(value) + '">';
const at = (state, label = 'Waktu aktual (WIB)') => input('at', label, { type: 'datetime-local', value: dateInput(new Date()) });
const people = (state, role, exclude = []) => state.users.filter(item => item.role === role && !exclude.includes(item.id)).map(item => [item.id, item.name]);
const fields = {
  observation: note => group('observation',
    select('metric', 'Parameter dan satuan', [['Tekanan darah', 'Tekanan darah (mmHg)'], ['Suhu', 'Suhu (°C)'], ['Nadi', 'Nadi (kali/menit)'],
      ['Respirasi', 'Respirasi (kali/menit)'], ['SpO₂', 'SpO₂ (%)'], ['Keluaran urine', 'Keluaran urine (mL)']], note?.metric) +
    input('value', 'Nilai pengukuran', { value: note?.value, placeholder: 'Contoh 120/80 untuk tekanan darah' })),
  diagnosis: note => group('diagnosis', input('diagnosis', 'Diagnosis tercatat', { value: note?.diagnosis })),
};

export function getForm(state, action, context) {
  const episode = state.episodes.find(item => item.id === context.episode);
  const note = episode?.notes?.find(item => item.id === context.item);
  const visit = state.visits?.find(item => item.id === context.visit);
  const labels = {
    session: ['Ganti akun demo', 'Pilih petugas yang akan menjalankan langkah berikutnya.', 'Gunakan akun'],
    registerVisit: ['Daftarkan pasien', 'Pendaftaran kunjungan awal ke Poli atau IGD. Rawat inap dibuka setelah dokter memeriksa.', 'Daftarkan kunjungan'],
    visitDecision: ['Catat keputusan dokter', 'Keputusan Rawat Inap membuka tindakan lanjutkan ke rawat inap bagi petugas admisi.', 'Simpan keputusan'],
    admit: ['Lanjutkan ke rawat inap', 'Data pasien, kunjungan asal, penjamin, dan alasan diambil dari kunjungan dan keputusan dokter.', 'Simpan admisi'],
    assign: ['Tetapkan bed', 'Pasien berstatus Menunggu Penempatan menjadi Dirawat setelah bed ditetapkan.', 'Tetapkan bed'],
    transfer: ['Pindah ruang', 'Penempatan asal ditutup saat penempatan baru dimulai.', 'Simpan mutasi'],
    allergy: ['Catat status alergi', 'Status ini dibaca perawat sebelum mencatat pemberian obat.', 'Simpan status alergi'],
    team: ['Tambah dokter', 'Dokter pertama pada daftar menjadi dokter utama di demo ini.', 'Tambah ke tim'],
    note: ['Tambah catatan', 'Catatan tersimpan dengan identitas akun dan waktu aktual.', 'Simpan catatan'],
    amend: ['Amendemen catatan', 'Versi lama tetap dapat dibaca.', 'Simpan amendemen'],
    action: ['Catat tindakan', 'Pilih layanan yang sudah dilakukan.', 'Simpan tindakan'],
    instruction: ['Buat instruksi', 'Instruksi masuk ke daftar kerja perawat.', 'Kirim instruksi'],
    changeTask: ['Ubah instruksi', 'Perubahan tercatat bersama versi sebelumnya.', 'Simpan perubahan'],
    performTask: ['Catat pekerjaan', 'Isi hasil tindakan atau alasan penundaan.', 'Simpan pekerjaan'],
    order: [context.type === 'medication' ? 'Buat resep' : 'Buat order penunjang', 'Order mengikuti nomor episode pasien.', 'Kirim order'],
    dispense: ['Catat penyerahan obat', 'Penyerahan masuk ke daftar pemberian di bangsal.', 'Simpan penyerahan'],
    administer: ['Catat pemberian obat', 'Isi jadwal dan status aktual di bangsal.', 'Simpan pemberian'],
    stopMedication: ['Hentikan resep', 'Cantumkan alasan penghentian resep.', 'Hentikan resep'],
    result: ['Catat hasil pemeriksaan', 'Hasil tampil pada episode yang mengirim order.', 'Simpan hasil'],
    reviewResult: ['Tinjau hasil', 'Catat rencana tindak lanjut setelah meninjau hasil.', 'Simpan tinjauan'],
    handover: ['Buat operan shift', 'Tugas terbuka dan ditunda ikut dalam ringkasan shift.', 'Kirim operan'],
    acceptHandover: ['Terima operan', 'Konfirmasi penerimaan tugas dan informasi dari shift sebelumnya.', 'Konfirmasi'],
    plan: ['Catat evaluasi', 'Pilih luaran berdasarkan evaluasi petugas yang berwenang.', 'Simpan keputusan'],
    exit: ['Catat keluar aktual', 'Waktu ini menutup episode dan memindahkan bed ke pembersihan.', 'Tutup episode'],
    billing: ['Kirim ke kasir simulasi', 'Periode kamar dan tindakan diteruskan dengan ID sumber yang sama.', 'Kirim rincian'],
    integrate: ['Simulasikan kiriman', 'Gunakan referensi yang sama untuk menguji pengiriman ulang.', 'Jalankan simulasi'],
    reconcile: ['Rekonsiliasi kiriman', 'Cocokkan referensi dengan penerima simulasi.', 'Cocokkan status'],
    bedStatus: ['Ubah status bed', 'Pastikan kesiapan bed sesuai kondisi ruang.', 'Simpan status'],
    addRoom: ['Tambah ruang', 'Ruang akan muncul pada dashboard kapasitas.', 'Simpan ruang'],
    addBed: ['Tambah bed', 'Bed baru berstatus tersedia.', 'Simpan bed'],
    config: ['Konfigurasi fasilitas', 'Pengaturan lokal untuk demo rawat inap.', 'Simpan konfigurasi'],
  };
  if (!labels[action]) return null;
  let body = '';
  switch (action) {
    case 'session':
      body = select('user', 'Akun', state.users.map(user => [user.id, user.name + ' · ' + state.roles[user.role]]), context.user ?? state.user.id);
      break;
    case 'assign':
    case 'transfer': {
      const beds = state.beds.filter(bed => bed.status === 'ready').sort((a, b) => Number(b.room === episode?.room) - Number(a.room === episode?.room));
      body = select('bed', 'Bed tujuan', beds.map(bed => [bed.id, bed.id + ' · ' + state.rooms.find(room => room.id === bed.room).name]), '',
        beds.length ? 'Pilih bed tersedia' : 'Tidak ada bed tersedia') + at(state);
      if (action === 'transfer') body += text('text', 'Alasan mutasi');
      break;
    }
    case 'allergy':
      body = '<p class="form-note">Status saat ini: ' + h(episode?.allergy ?? 'Belum diverifikasi') + '</p>' +
        select('status', 'Status alergi', ['Tidak ada alergi', 'Ada alergi'], '', 'Pilih status') +
        group('allergyDetail', text('text', 'Zat pemicu dan reaksi')) + at(state, 'Waktu verifikasi (WIB)');
      break;
    case 'team':
      body = select('doctor', 'Dokter', people(state, 'doctor', episode?.doctors), '', 'Pilih dokter');
      break;
    case 'note':
    case 'amend': {
      const types = state.user.role === 'doctor' ? ['assessmentDoctor', 'visit'] : ['assessmentNurse', 'observation', 'nursing'];
      body = action === 'amend' ? hidden('type', note?.type) + text('reason', 'Alasan amendemen') :
        select('type', 'Jenis catatan', types.map(type => [type, noteTypes[type]])) + at(state);
      body += fields.diagnosis(note) + fields.observation(note) + text('text', 'Isi catatan', { value: note?.text });
      break;
    }
    case 'action':
      body = select('service', 'Layanan', state.services.map(service => [service.id, service.name])) +
        input('qty', 'Kuantitas', { type: 'number', value: 1, min: 1, max: 100 }) + at(state) + text('text', 'Catatan tindakan');
      break;
    case 'instruction':
      body = text('text', 'Instruksi perawatan') + input('due', 'Jadwal pekerjaan (WIB)', { type: 'datetime-local', value: dateInput(Date.parse(state.now) + 3_600_000) });
      break;
    case 'changeTask':
      body = select('mode', 'Perubahan', ['Ubah instruksi', 'Hentikan']) +
        group('instruction', text('text', 'Instruksi baru', { value: episode?.tasks.find(task => task.id === context.item)?.title }) +
          input('due', 'Jadwal baru (WIB)', { type: 'datetime-local', optional: true })) +
        text('reason', 'Alasan perubahan');
      break;
    case 'performTask':
      body = select('status', 'Status pekerjaan', ['Selesai', 'Ditunda']) + at(state) + text('text', 'Hasil atau alasan penundaan');
      break;
    case 'order':
      body = context.type === 'medication' ? hidden('type', 'medication') + input('text', 'Nama obat') +
        '<div class="form-grid">' + input('dose', 'Dosis dan satuan') + input('route', 'Rute pemberian') + '</div>' +
        input('schedule', 'Frekuensi dan jadwal') + select('purpose', 'Jenis resep', ['Selama dirawat', 'Resep pulang']) :
        select('type', 'Unit tujuan', [['lab', 'Laboratorium'], ...(state.settings.radiology ? [['radiology', 'Radiologi']] : [])]) + input('text', 'Nama pemeriksaan');
      break;
    case 'dispense': body = text('text', 'Jumlah dan catatan penyerahan'); break;
    case 'administer': {
      body = (episode?.allergyCheck ? '<p class="form-note">Status alergi: <strong>' + h(episode.allergy) + '</strong></p>' :
        '<p class="form-warning" role="note">' + icon('alert') + 'Status alergi belum dicatat. Pemberian “Diberikan” akan ditolak sampai status alergi dicatat dari tab Ringkasan.</p>') +
        input('slot', 'Jadwal pemberian', { placeholder: 'Contoh: dosis pagi 9 Desember' }) + at(state) +
        select('status', 'Status pemberian', ['Diberikan', 'Ditunda', 'Ditolak']) +
        group('verified', check('verified', 'Saya telah memverifikasi identitas pasien dan resep di samping tempat tidur.')) +
        group('exception', text('text', 'Alasan pengecualian'));
      break;
    }
    case 'stopMedication': body = text('text', 'Alasan penghentian'); break;
    case 'result': body = at(state, 'Waktu hasil (WIB)') + text('text', 'Hasil pemeriksaan, satuan, dan referensi'); break;
    case 'reviewResult': body = text('text', 'Tindak lanjut'); break;
    case 'handover':
      body = select('shift', 'Shift penerima', state.settings.shifts) + select('recipient', 'Perawat penerima', people(state, 'nurse', [state.user.id])) +
        text('text', 'Ringkasan SBAR');
      break;
    case 'plan':
      body = select('outcome', 'Keputusan', ['Lanjut rawat', 'Pulang', 'Rujuk RS']) +
        group('destination', input('destination', 'Tujuan rujukan')) +
        group('resume', text('text', 'Resume medis') + text('education', 'Edukasi atau tindak lanjut'));
      break;
    case 'exit': body = at(state, 'Waktu pasien keluar (WIB)') + text('text', 'Catatan serah terima keluar'); break;
    case 'integrate':
      body = select('episode', 'Episode', state.episodes.map(item => [item.id, item.id + ' · ' + item.name])) +
        select('target', 'Tujuan simulasi', ['SATUSEHAT', 'BPJS']) + input('requestId', 'Referensi kiriman') +
        check('ambiguous', 'Simulasikan respons terputus setelah kiriman diterima.');
      break;
    case 'bedStatus':
      body = select('status', 'Status bed', Object.entries(bedLabels).filter(([key]) => key !== 'occupied' &&
        (key !== 'inactive' || state.user.role === 'admin')), state.beds.find(bed => bed.id === context.bed)?.status) +
        text('reason', 'Alasan perubahan', { optional: true }) +
        '<p class="form-note">Alasan wajib bila bed diaktifkan atau dinonaktifkan karena mengubah kapasitas operasional.</p>';
      break;
    case 'addRoom':
      body = input('name', 'Nama ruang') + '<div class="form-grid">' + input('id', 'Kode ruang') +
        input('block', 'Blok') + input('floor', 'Lantai') + input('className', 'Kelas') + '</div>';
      break;
    case 'addBed': body = input('id', 'Nomor bed', { placeholder: 'Contoh: 07' }); break;
    case 'config':
      body = input('facilityName', 'Nama fasilitas', { value: state.settings.facilityName }) +
        input('shifts', 'Shift, dipisahkan dengan koma', { value: state.settings.shifts.join(', ') }) +
        select('radiology', 'Layanan radiologi', [['on', 'Aktif'], ['off', 'Nonaktif']], state.settings.radiology ? 'on' : 'off');
      break;
  }
  const [title, description, submit] = labels[action];
  const subject = episode ?? visit;
  return {
    title, description, submit, body,
    identity: subject && [subject.name, subject.rm, subject.id].join(' · '),
  };
}
