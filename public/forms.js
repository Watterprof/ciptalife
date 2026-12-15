import { bedLabels, dateInput, h, icon, noteTypes, options, rupiah } from './ui.js';
import { roomType, roomTypeLabels } from '../src/room-types.js';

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
const itemsOf = (state, kinds) => state.items.filter(item => kinds.includes(item.kind)).map(item => [item.id, item.name + ' (' + item.unit + ')']);
const stockNote = (state, id) => state.stock && id in state.stock ? ' · stok ' + state.stock[id] : '';
const people = (state, role, exclude = []) => state.users.filter(item => item.role === role && !exclude.includes(item.id)).map(item => [item.id, item.name]);
const fields = {
  observation: note => group('observation',
    select('metric', 'Parameter dan satuan', [['Tekanan darah', 'Tekanan darah (mmHg)'], ['Suhu', 'Suhu (°C)'], ['Nadi', 'Nadi (kali/menit)'],
      ['Respirasi', 'Respirasi (kali/menit)'], ['SpO₂', 'SpO₂ (%)'], ['Asupan cairan', 'Asupan cairan (mL)'], ['Keluaran urine', 'Keluaran urine (mL)']], note?.metric) +
    input('value', 'Nilai pengukuran', { value: note?.value, placeholder: 'Contoh 120/80 untuk tekanan darah' })),
  diagnosis: note => group('diagnosis', input('diagnosis', 'Diagnosis tercatat', { value: note?.diagnosis })),
};

function prescriptionFields(state, episode) {
  return select('item', 'Obat dari master', itemsOf(state, ['obat']), '', episode ? '' : 'Pilih obat') +
    (episode?.allergy ? '<p class="form-note">Status alergi: <strong>' + h(episode.allergy) + '</strong></p>' : '') +
    '<div class="form-grid">' + input('doseQty', 'Jumlah per pemberian', { type: 'number', value: episode ? 1 : '', min: 1, max: 20 }) +
    input('route', 'Rute pemberian', { placeholder: 'Oral, intravena, …' }) + '</div>' +
    input('schedule', 'Frekuensi dan jadwal', { placeholder: 'Contoh: 3 kali sehari setelah makan' }) +
    '<div class="form-grid">' + input('requestedQty', 'Jumlah diminta ke farmasi', { type: 'number', value: episode ? 6 : '', min: 1, max: 500 }) +
    (episode ? select('purpose', 'Jenis resep', ['Selama dirawat', 'Resep pulang']) : '') + '</div>';
}

export function getForm(state, action, context) {
  const episode = state.episodes.find(item => item.id === context.episode);
  const note = episode?.notes?.find(item => item.id === context.item);
  const visit = state.visits?.find(item => item.id === context.visit);
  const order = (episode?.orders ?? visit?.orders)?.find(item => item.id === context.item);
  const item = state.items?.find(row => row.id === order?.item);
  const sum = rows => (rows ?? []).reduce((total, row) => total + row.qty, 0);
  const net = order ? sum(order.dispensings) - sum(order.returns) : 0;
  const effective = row => row.corrections?.at(-1) ?? row;
  const given = order ? (order.administrations ?? []).reduce((total, row) => total + (effective(row).status === 'Diberikan' ? effective(row).qty ?? 0 : 0), 0) : 0;
  const tariff = state.tariffs?.find(row => row.id === context.tariff);
  const bill = episode?.bill;
  const line = bill?.lines.find(row => row.key === context.item);
  const labels = {
    session: ['Ganti akun demo', 'Pilih petugas yang akan menjalankan langkah berikutnya.', 'Gunakan akun'],
    registerVisit: ['Daftarkan pasien', 'Pendaftaran kunjungan awal ke Poli atau IGD. Rawat inap dibuka setelah dokter memeriksa.', 'Daftarkan kunjungan'],
    visitDecision: ['Catat keputusan dokter', 'Keputusan Rawat Inap membuka tindakan lanjutkan ke rawat inap bagi petugas admisi.', 'Simpan keputusan'],
    admit: ['Registrasi Rawat Inap', 'Identitas diambil dari pendaftaran yang sudah ada. Konfirmasi indikasi, ruangan, dan bed.', 'Simpan Admisi'],
    assign: ['Tetapkan bed', 'Pasien berstatus Menunggu Penempatan menjadi Dirawat setelah bed ditetapkan.', 'Tetapkan bed'],
    transfer: ['Pindah ruang', 'Penempatan asal ditutup saat penempatan baru dimulai.', 'Simpan mutasi'],
    allergy: ['Catat status alergi', 'Status ini dibaca perawat sebelum mencatat pemberian obat.', 'Simpan status alergi'],
    team: ['Tambah dokter', 'Dokter pertama pada daftar menjadi dokter utama di demo ini.', 'Tambah ke tim'],
    note: ['Tambah catatan', 'Catatan tersimpan dengan identitas akun dan waktu aktual.', 'Simpan catatan'],
    amend: ['Amendemen catatan', 'Versi lama tetap dapat dibaca.', 'Simpan amendemen'],
    action: ['Catat tindakan', 'Pilih layanan yang sudah dilakukan.', 'Simpan tindakan'],
    instruction: ['Buat instruksi', 'Pilih tindakan atau BMHP dari master, atau tulis instruksi umum. Instruksi masuk ke daftar kerja perawat.', 'Kirim instruksi'],
    useSupply: ['Catat pemakaian BMHP', 'Jumlah aktual yang dipakai mengurangi stok dan menjadi sumber biaya, kecuali isi paket tindakan.', 'Simpan pemakaian'],
    verifyOrder: ['Verifikasi resep', 'Periksa obat, dosis, rute, alergi, dan stok sebelum menyiapkan.', 'Verifikasi'],
    returnMedication: ['Catat retur obat', 'Obat yang dikembalikan menambah stok. Pemberian yang sudah tercatat tidak berubah.', 'Simpan retur'],
    correctAdministration: ['Koreksi pemberian obat', 'Catatan asal tetap tersimpan. Biaya obat mengikuti jumlah setelah koreksi.', 'Simpan koreksi'],
    visitExam: ['Catat pemeriksaan', 'Anamnesis, pemeriksaan fisik, dan diagnosis kerja pada kunjungan Poli/IGD.', 'Simpan pemeriksaan'],
    visitOrder: ['Order penunjang', 'Pilih pemeriksaan atau order obat untuk kunjungan ini.', 'Kirim order'],
    visitAction: ['Catat tindakan kunjungan', 'Dibukukan pada kunjungan Poli/IGD, terpisah dari tagihan rawat inap.', 'Simpan tindakan'],
    tariffSave: [tariff ? 'Versi baru tarif ' + tariff.code : 'Tambah tarif', tariff ? 'Versi lama tetap dipakai untuk transaksi pada masa berlakunya.' : 'Kode baru masuk master tarif.', 'Simpan tarif'],
    tariffToggle: [tariff?.active ? 'Nonaktifkan tarif' : 'Aktifkan tarif', 'Transaksi baru tidak memakai tarif nonaktif.', 'Simpan status'],
    stockIn: ['Catat penerimaan stok', 'Saldo bertambah dan tercatat di riwayat stok.', 'Simpan penerimaan'],
    billVerify: ['Verifikasi tagihan', 'Pastikan setiap baris sesuai sumber layanan. Koreksi setelah verifikasi membatalkan verifikasi.', 'Verifikasi'],
    billFinalize: ['Finalisasi tagihan', 'Rincian dibekukan. Koreksi tidak dapat dilakukan setelah final.', 'Finalisasi'],
    billCorrect: ['Koreksi baris biaya', 'Alasan, petugas, dan waktu disimpan. Jumlah asal tetap terlihat.', 'Simpan koreksi'],
    billPay: ['Catat pembayaran', 'Status pembayaran terpisah dari status klinis dan pengiriman.', 'Simpan pembayaran'],
    changeTask: ['Ubah instruksi', 'Perubahan tercatat bersama versi sebelumnya.', 'Simpan perubahan'],
    performTask: ['Catat pekerjaan', 'Isi hasil tindakan atau alasan penundaan.', 'Simpan pekerjaan'],
    order: [context.type === 'medication' ? 'Buat resep' : 'Buat order penunjang', 'Order mengikuti nomor episode pasien.', 'Kirim order'],
    dispense: ['Catat penyerahan obat', visit ? 'Penyerahan dicatat pada kunjungan Poli/IGD.' : 'Penyerahan masuk ke daftar pemberian di bangsal.', 'Simpan penyerahan'],
    administer: ['Catat pemberian obat', 'Isi jadwal dan status aktual di bangsal.', 'Simpan pemberian'],
    stopMedication: ['Hentikan resep', 'Cantumkan alasan penghentian resep.', 'Hentikan resep'],
    result: ['Catat hasil pemeriksaan', 'Hasil tampil pada episode yang mengirim order.', 'Simpan hasil'],
    reviewResult: ['Tinjau hasil', 'Catat rencana tindak lanjut setelah meninjau hasil.', 'Simpan tinjauan'],
    handover: ['Buat operan shift', 'Tugas terbuka dan ditunda ikut dalam ringkasan shift.', 'Kirim operan'],
    acceptHandover: ['Terima operan', 'Konfirmasi penerimaan tugas dan informasi dari shift sebelumnya.', 'Konfirmasi'],
    plan: ['Catat evaluasi', 'Pilih luaran berdasarkan evaluasi petugas yang berwenang.', 'Simpan keputusan'],
    exit: ['Catat keluar aktual', 'Waktu ini menutup episode dan memindahkan bed ke pembersihan.', 'Tutup episode'],
    discharge: ['Proses Pulang', 'Konfirmasi pemulangan pasien dan kirim tagihan ke antrean kasir.', 'Kirim Tagihan ke Kasir'],
    billing: ['Kirim Tagihan ke Kasir', 'Rincian tagihan episode diteruskan ke antrean kasir.', 'Kirim Tagihan ke Kasir'],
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
      const recommendation = action === 'assign' ? episode?.roomRecommendation : null;
      const beds = state.beds.filter(bed => {
        if (bed.status !== 'ready') return false;
        const room = state.rooms.find(item => item.id === bed.room);
        return room && room.active !== false;
      }).map(bed => {
        const room = state.rooms.find(item => item.id === bed.room);
        return { bed, room, matches: Boolean(recommendation && roomType(room) === recommendation) };
      }).sort((a, b) => Number(b.matches) - Number(a.matches) ||
        Number(b.bed.room === episode?.room) - Number(a.bed.room === episode?.room));
      const choices = beds.map(({ bed, room, matches }) => [
        bed.id, bed.id + ' · ' + room.name + (recommendation ? (matches ? ' · Sesuai rekomendasi' : ' · Di luar rekomendasi') : ''),
      ]);
      body = recommendation ? '<p class="form-note">Rekomendasi ruang dari dokter: <strong>' + h(roomTypeLabels[recommendation]) + '</strong>.</p>' : '';
      body += select('bed', 'Bed tujuan', choices, '',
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
      const types = state.user.role === 'doctor' ? ['assessmentDoctor', 'visit', 'cpptDoctor'] : ['assessmentNurse', 'observation', 'nursing'];
      body = action === 'amend' ? hidden('type', note?.type) + text('reason', 'Alasan amendemen') :
        select('type', 'Jenis catatan', types.map(type => [type, noteTypes[type]])) + at(state);
      body += fields.diagnosis(note) + fields.observation(note) + text('text', 'Isi catatan', { value: note?.text });
      break;
    }
    case 'action':
    case 'visitAction':
      body = select('service', 'Tindakan dari master', state.services.map(service => [service.id, service.name])) +
        input('qty', 'Kuantitas', { type: 'number', value: 1, min: 1, max: 100 }) + at(state) + text('text', 'Catatan tindakan');
      break;
    case 'instruction':
      body = select('kind', 'Jenis instruksi', [['umum', 'Instruksi umum (monitoring, perawatan)'], ['tindakan', 'Tindakan dari master'], ['bmhp', 'BMHP dari master']]) +
        group('kindUmum', text('text', 'Instruksi perawatan')) +
        group('kindTindakan', select('item', 'Tindakan', itemsOf(state, ['tindakan'])) + input('qty', 'Jumlah', { type: 'number', value: 1, min: 1, max: 100 }) + text('text', 'Catatan instruksi', { optional: true })) +
        group('kindBmhp', select('item', 'BMHP', itemsOf(state, ['bmhp'])) + input('qty', 'Jumlah', { type: 'number', value: 1, min: 1, max: 100 }) + text('text', 'Catatan instruksi', { optional: true })) +
        input('due', 'Jadwal pekerjaan (WIB)', { type: 'datetime-local', value: dateInput(Date.parse(state.now) + 3_600_000) });
      break;
    case 'useSupply':
      body = select('item', 'BMHP', state.items.filter(row => row.kind === 'bmhp').map(row => [row.id, row.name + ' (' + row.unit + ')' + stockNote(state, row.id)])) +
        input('qty', 'Jumlah dipakai', { type: 'number', value: 1, min: 1, max: 100 }) +
        select('actionRef', 'Terkait tindakan', (episode?.actions ?? []).map(row => [row.id, (state.items.find(entry => entry.id === row.service)?.name ?? row.service) + ' · ' + row.id]), '', 'Tidak terkait tindakan', true) +
        '<p class="form-note">Isi paket tindakan (misalnya kasa pada Perawatan luka paket) tidak ditagih terpisah bila pemakaian ditautkan ke tindakannya.</p>' +
        at(state) + text('text', 'Keterangan', { optional: true });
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
      body = context.type === 'medication' ? hidden('type', 'medication') + prescriptionFields(state, episode) :
        select('type', 'Unit tujuan', [['lab', 'Laboratorium'], ...(state.settings.radiology ? [['radiology', 'Radiologi']] : [])], context.type === 'lab' ? 'lab' : '') +
        group('orderLab', select('item', 'Pemeriksaan laboratorium', itemsOf(state, ['lab']))) +
        group('orderRadiology', select('item', 'Pemeriksaan radiologi', itemsOf(state, ['radiologi'])));
      break;
    case 'visitOrder':
      body = select('type', 'Jenis order', [['exam', 'Pemeriksaan penunjang'], ['medication', 'Order obat']]) +
        group('visitExamOrder', select('item', 'Pemeriksaan', itemsOf(state, state.settings.radiology ? ['lab', 'radiologi'] : ['lab']))) +
        group('visitMedicationOrder', prescriptionFields(state));
      break;
    case 'visitExam':
      body = text('text', 'Anamnesis dan pemeriksaan') + input('diagnosis', 'Diagnosis kerja') + text('plan', 'Rencana', { optional: true }) + at(state, 'Waktu pemeriksaan (WIB)');
      break;
    case 'verifyOrder':
      body = '<p class="form-note">' + h([order?.text, order?.dose, order?.route, order?.schedule, 'diminta ' + order?.requestedQty + ' ' + (item?.unit ?? '')].join(' · ')) + '</p>' +
        '<p class="form-note">Status alergi pasien: <strong>' + h(episode?.allergy ?? 'Belum diverifikasi') + '</strong>' + h(stockNote(state, order?.item)) + '</p>' +
        text('text', 'Catatan verifikasi', { optional: true });
      break;
    case 'dispense': {
      const remaining = Math.max(0, (order?.requestedQty ?? 0) - net);
      body = '<p class="form-note">' + h('Diminta ' + order?.requestedQty + ', sudah diserahkan ' + net + ', stok farmasi ' + (state.stock?.[order?.item] ?? 0) + ' ' + (item?.unit ?? '')) + '</p>' +
        input('qty', 'Jumlah diserahkan sekarang', { type: 'number', value: Math.min(remaining, state.stock?.[order?.item] ?? remaining) || 1, min: 1, max: remaining || 1 }) +
        '<p class="form-note">Penyerahan sebagian diperbolehkan. Stok berkurang satu kali sesuai jumlah ini.</p>' + text('text', 'Catatan penyerahan', { optional: true });
      break;
    }
    case 'returnMedication':
      body = '<p class="form-note">' + h('Dapat diretur: ' + (net - (order?.purpose === 'Selama dirawat' ? given : 0)) + ' ' + (item?.unit ?? '')) + '</p>' +
        input('qty', 'Jumlah retur', { type: 'number', value: 1, min: 1 }) + text('text', 'Alasan retur');
      break;
    case 'correctAdministration': {
      const row = order?.administrations?.find(entry => entry.id === context.administration);
      body = '<p class="form-note">' + h('Tercatat: ' + (row ? effective(row).status + ' ' + effective(row).qty + ' ' + (item?.unit ?? '') + ' · ' + row.slot : '—')) + '</p>' +
        input('qty', 'Jumlah setelah koreksi (0 = tidak diberikan)', { type: 'number', value: 0, min: 0, max: 50 }) + text('text', 'Alasan koreksi');
      break;
    }
    case 'administer': {
      body = (episode?.allergyCheck ? '<p class="form-note">Status alergi: <strong>' + h(episode.allergy) + '</strong></p>' :
        '<p class="form-warning" role="note">' + icon('alert') + 'Status alergi belum dicatat. Pemberian “Diberikan” akan ditolak sampai status alergi dicatat dari tab Ringkasan.</p>') +
        '<p class="form-note">' + h((order?.text ?? '') + ' · ' + (order?.dose ?? '') + ' · ' + (order?.schedule ?? '') + ' · sisa di bangsal ' + (net - given) + ' ' + (item?.unit ?? '')) + '</p>' +
        input('slot', 'Jadwal pemberian', { placeholder: 'Contoh: dosis pagi 9 Desember' }) + at(state) +
        select('status', 'Status pemberian', ['Diberikan', 'Ditunda', 'Ditolak', 'Tidak diberikan']) +
        group('verified', input('qty', 'Jumlah diberikan', { type: 'number', value: order?.doseQty ?? 1, min: 1, max: 50 }) +
          check('verified', 'Saya telah memverifikasi identitas pasien dan resep di samping tempat tidur.')) +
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
      body = select('outcome', 'Keputusan', ['Lanjut rawat', 'Pulang', 'Rujuk RS'], context.outcome) +
        group('destination', input('destination', 'Tujuan rujukan') + text('condition', 'Kondisi pasien saat dirujuk') +
          check('urgent', 'Rujukan mendesak. Pasien dapat keluar walau tagihan atau pengiriman data belum selesai.')) +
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
        (key !== 'inactive' || state.user.role === 'admin')), context.status ?? state.beds.find(bed => bed.id === context.bed)?.status) +
        text('reason', 'Alasan perubahan', { optional: true }) +
        '<p class="form-note">Alasan wajib bila bed diaktifkan atau dinonaktifkan karena mengubah kapasitas operasional.</p>';
      break;
    case 'addRoom':
      body = input('name', 'Nama ruang') + '<div class="form-grid">' + input('id', 'Kode ruang') +
        input('block', 'Blok') + input('floor', 'Lantai') + input('className', 'Kelas') + '</div>' +
        select('tariff', 'Tarif kamar', (state.tariffs ?? []).filter(row => row.category === 'kamar' && row.active).map(row => [row.code, row.code + ' · ' + row.name + ' · ' + rupiah(row.price)]), '', 'Belum ditetapkan', true);
      break;
    case 'tariffSave':
      body = '<div class="form-grid">' + input('code', 'Kode tarif', { value: tariff?.code ?? context.code, attrs: tariff ? ' readonly' : ' pattern="[A-Za-z0-9-]+" maxlength="30"' }) +
        select('category', 'Kategori', Object.entries(state.tariffCategories ?? {}), tariff?.category ?? context.category) + '</div>' +
        input('name', 'Nama item', { value: tariff?.name }) +
        '<div class="form-grid">' + input('unit', 'Satuan', { value: tariff?.unit, placeholder: 'malam, unit, pak, …' }) +
        input('price', 'Nominal (rupiah)', { type: 'number', value: tariff?.price, min: 0, max: 100000000 }) + '</div>' +
        input('validFrom', 'Berlaku mulai (WIB)', { type: 'datetime-local', value: dateInput(tariff ? Date.parse(state.now) : Date.parse('2026-01-01T00:00:00+07:00')) });
      break;
    case 'tariffToggle': body = text('reason', 'Alasan perubahan status'); break;
    case 'stockIn':
      body = select('item', 'Barang', state.items.filter(row => ['obat', 'bmhp'].includes(row.kind)).map(row => [row.id, row.name + stockNote(state, row.id)]), context.item) +
        input('qty', 'Jumlah diterima', { type: 'number', value: 10, min: 1, max: 10000 }) + input('text', 'Keterangan (nomor faktur atau sumber)');
      break;
    case 'billVerify':
    case 'billFinalize':
      body = '<p class="form-note">' + h('Total ' + rupiah(bill?.total) + ' dari ' + (bill?.lines.length ?? 0) + ' baris biaya · ' + (bill?.coverage.label ?? '')) + '</p>';
      break;
    case 'billCorrect':
      body = '<p class="form-note">' + h((line?.name ?? '') + ' · tercatat ' + (line?.qty ?? '') + ' ' + (line?.unit ?? '') + ' × ' + rupiah(line?.unitPrice)) + '</p>' +
        input('qty', 'Jumlah setelah koreksi', { type: 'number', value: line?.qty ?? 0, min: 0, max: 1000 }) + text('reason', 'Alasan koreksi');
      break;
    case 'billPay':
      body = '<p class="form-note">' + h('Sisa tagihan ' + rupiah(bill?.remaining) + (bill?.coverage.defined ? '' : ' · ' + bill?.coverage.label)) + '</p>' +
        input('amount', 'Jumlah dibayar (rupiah)', { type: 'number', value: bill?.remaining, min: 1, max: bill?.remaining }) +
        select('method', 'Cara pembayaran', ['Tunai', 'Transfer bank', 'Kartu debit']);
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
