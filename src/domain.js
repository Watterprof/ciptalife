import { randomUUID } from 'node:crypto';
import { FACILITY, poliList, roles, services, users } from './master.js';
import { simulatedCashier, simulatedIntegration, sourceCharges } from './adapters.js';

const uid = prefix => prefix + '-' + randomUUID().slice(0, 12);
const labels = { waiting: 'Menunggu Penempatan', care: 'Dirawat', plan: 'Rencana keluar', closed: 'Selesai' };
const registered = ['loket', 'admin'];
const clinical = ['nurse', 'doctor'];
const permissions = {
  createPatient: registered, registerVisit: registered, visitDecision: ['doctor'], admit: registered,
  assign: ['nurse', ...registered], transfer: ['nurse'], team: ['nurse'],
  note: clinical, amend: clinical, action: clinical, allergy: clinical, instruction: ['doctor'],
  changeTask: ['doctor'], performTask: ['nurse'], handover: ['nurse'], acceptHandover: ['nurse'],
  order: ['doctor'], dispense: ['pharmacy'], administer: ['nurse'], stopMedication: ['doctor'],
  result: ['lab', 'radiology'], reviewResult: ['doctor'], plan: ['doctor'], exit: ['nurse', 'doctor'],
  billing: ['cashier'], integrate: ['admin'], reconcile: ['admin'],
  bedStatus: ['nurse', 'admin'], addBed: ['admin'], addRoom: ['admin'], config: ['admin'],
};
const visitLabels = { exam: 'Menunggu pemeriksaan', inpatient: 'Perlu rawat inap', done: 'Selesai pelayanan', referred: 'Dirujuk', admitted: 'Masuk rawat inap' };
const decisionStatus = { 'Rawat Inap': 'inpatient', 'Selesai pelayanan': 'done', 'Rujuk RS': 'referred' };
const fold = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('id').replace(/\s+/g, ' ').trim();
const todayWib = now => new Date(Date.parse(now) + 7 * 3_600_000).toISOString().slice(0, 10);
const find = (items, id) => items.find(item => item.id === id);
const activePlace = episode => episode.placements.find(place => place.end === null);
const activeEpisode = episode => episode.status !== 'closed';
const minute = value => Math.floor(Date.parse(value) / 60_000);
const slotKey = slot => slot.toLocaleLowerCase('id').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Representational limits only. Clinical alert thresholds still need clinician sign-off.
const observationLimits = {
  Suhu: [30, 45], Nadi: [20, 250], Respirasi: [4, 80], 'SpO₂': [0, 100], 'Keluaran urine': [0, 10_000],
};

function bedActiveAt(bed, at) {
  const intervals = bed.capacity;
  if (!intervals?.length) return bed.status !== 'inactive';
  // Formulir mengumpulkan waktu per menit: bed yang diaktifkan pada 11:22:37 sudah dapat dipakai pada waktu 11:22.
  const time = minute(at);
  const current = intervals.filter(item => minute(item.at) <= time).at(-1);
  return Boolean(current?.active);
}

export function activeIntervals(bed, low, high) {
  const intervals = bed.capacity ?? [{ at: '2026-11-01T00:00:00+07:00', active: bed.status !== 'inactive' }];
  return intervals.flatMap((interval, index) => {
    if (!interval.active) return [];
    const next = intervals[index + 1]?.at;
    const start = Math.max(low, Date.parse(interval.at));
    const end = Math.min(high, next ? Date.parse(next) : high);
    return end > start ? [[start, end]] : [];
  });
}

// Latest clinical event that must happen while the patient is still on the ward.
function latestCareEvent(episode) {
  return [
    episode.admittedAt,
    ...episode.placements.map(place => place.start),
    ...episode.notes.map(note => note.at),
    ...episode.actions.map(action => action.at),
    ...episode.tasks.flatMap(task => task.history.map(item => item.at)),
    ...episode.orders.flatMap(order => (order.administrations ?? []).map(item => item.at)),
    episode.plan?.at,
  ].filter(Boolean).reduce((latest, at) => (Date.parse(at) > Date.parse(latest) ? at : latest));
}

export class RequestError extends Error {
  constructor(status, message, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

function check(condition, message, status = 400, data) {
  if (!condition) throw new RequestError(status, message, data);
}

function value(input, key, label, max = 2500) {
  const result = typeof input[key] === 'string' ? input[key].trim() : '';
  check(result.length > 0 && result.length <= max, 'Isi ' + label + ' (maksimal ' + max + ' karakter).');
  return result;
}

function choice(input, key, options, label) {
  const result = value(input, key, label);
  check(options.includes(result), 'Pilih ' + label + ' yang tersedia.');
  return result;
}

function timestamp(input, now, floor) {
  const at = input.at ? Date.parse(input.at) : Date.parse(now);
  const earliest = floor ? Date.parse(floor) : 0;
  // The browser collects minute precision. Keep server times monotonic within the same minute.
  check(Number.isFinite(at) && Math.floor(at / 60_000) >= Math.floor(earliest / 60_000) && at <= Date.parse(now),
    'Waktu aktual harus berada dalam urutan episode dan tidak melewati waktu sekarang.');
  return new Date(Math.max(at, earliest)).toISOString();
}

function assigned(episode, user) {
  return user.role === 'nurse' || (user.role === 'doctor' && episode.doctors.includes(user.id));
}

function stamp(user, at, recordedAt = at) {
  return { author: user.id, at, recordedAt };
}

function identifyBed(state, id) {
  const bed = find(state.beds, id);
  check(bed, 'Bed tidak ditemukan.', 404);
  return bed;
}

function occupancy(state, bed) {
  return state.episodes.find(episode => activePlace(episode)?.bed === bed.id);
}

function release(state, place, at) {
  place.end = at;
  identifyBed(state, place.bed).status = 'cleaning';
}

const activeEpisodeOf = (state, rm) => state.episodes.find(episode => episode.rm === rm && activeEpisode(episode));

function createPatient(state, input, user, now) {
  const name = value(input, 'name', 'nama pasien', 100);
  const gender = choice(input, 'gender', ['Laki-laki', 'Perempuan'], 'jenis kelamin');
  const birth = value(input, 'birth', 'tanggal lahir', 10);
  const birthDate = new Date(birth + 'T00:00:00Z');
  check(/^\d{4}-\d{2}-\d{2}$/.test(birth) && Number.isFinite(birthDate.getTime()) &&
    birthDate.toISOString().slice(0, 10) === birth, 'Isi tanggal lahir yang valid.');
  check(birth >= '1900-01-01' && birth <= todayWib(now), 'Tanggal lahir harus antara 1900 dan hari ini.');
  const optional = (key, pattern, message, max) => {
    const text = typeof input[key] === 'string' ? input[key].trim() : '';
    check(!text || (text.length <= max && pattern.test(text)), message);
    return text;
  };
  const nik = optional('nik', /^\d{16}$/, 'NIK harus 16 digit angka.', 16);
  const bpjs = optional('bpjs', /^\d{13}$/, 'Nomor BPJS harus 13 digit angka.', 13);
  const phone = optional('phone', /^[0-9+\-\s]{6,20}$/, 'Nomor telepon hanya berisi angka, spasi, + atau -.', 20);
  const address = optional('address', /^[\s\S]*$/, 'Alamat terlalu panjang.', 200);
  const duplicate = state.patients.find(patient => (fold(patient.name) === fold(name) && patient.birth === birth) ||
    (nik && patient.nik === nik) || (bpjs && patient.bpjs === bpjs));
  check(!duplicate, 'Pasien dengan data yang sama sudah terdaftar (' + duplicate?.name + ', ' + duplicate?.rm + '). Gunakan pasien tersebut agar nomor RM tidak ganda.', 409,
    { existing: { rm: duplicate?.rm, name: duplicate?.name, birth: duplicate?.birth } });
  const next = Math.max(0, ...state.patients.map(patient => Number(patient.rm.replace(/\D/g, '')) || 0)) + 1;
  const rm = 'RM-' + String(next).padStart(3, '0');
  state.patients.push({ rm, name, gender, birth, nik, bpjs, phone, address, origins: [], createdBy: user.id, createdAt: now });
  return { rm, name, message: 'Biodata disimpan dengan nomor RM ' + rm + '.' };
}

function registerVisit(state, input, user, now) {
  const patient = state.patients.find(item => item.rm === input.rm);
  check(patient, 'Pilih pasien dari hasil pencarian atau simpan biodata pasien baru terlebih dahulu.', 404);
  const active = activeEpisodeOf(state, patient.rm);
  check(!active, 'Pasien sedang dirawat inap (' + active?.id + '). Buka episode tersebut.', 409, { episode: active?.id });
  const unit = choice(input, 'unit', ['Poli', 'IGD'], 'tujuan kunjungan');
  const poli = unit === 'Poli' ? choice(input, 'poli', poliList, 'poli tujuan') : '';
  const payer = choice(input, 'payer', ['BPJS', 'Umum', 'Penjamin lainnya'], 'penjamin');
  const reason = value(input, 'text', 'keluhan atau alasan kunjungan');
  const visits = (state.visits ??= []);
  const open = visits.find(visit => visit.rm === patient.rm && ['exam', 'inpatient'].includes(visit.status));
  check(!open, 'Pasien sudah punya kunjungan aktif ' + open?.id + ' (' + visitLabels[open?.status] + '). Buka kunjungan tersebut.', 409, { visit: open?.id });
  const id = 'KJ-' + String(visits.length + 1).padStart(4, '0');
  visits.unshift({ id, rm: patient.rm, unit, poli, payer, reason, at: timestamp(input, now), status: 'exam', author: user.id, decisions: [], decision: null, episode: null });
  return { visit: id, message: 'Kunjungan ' + id + ' masuk daftar pelayanan ' + (poli || 'IGD') + '.' };
}

function visitDecision(state, input, user, now) {
  const visit = find(state.visits ?? [], input.visit);
  check(visit, 'Kunjungan tidak ditemukan.', 404);
  check(!visit.episode, 'Kunjungan sudah dilanjutkan ke rawat inap. Keputusan tidak dapat diubah dari sini.', 409);
  const outcome = choice(input, 'outcome', Object.keys(decisionStatus), 'keputusan dokter');
  const decision = { outcome, text: value(input, 'text', 'alasan atau catatan keputusan'), author: user.id, at: now };
  visit.decisions.push(decision);
  visit.decision = decision;
  visit.status = decisionStatus[outcome];
  return { visit: visit.id, message: outcome === 'Rawat Inap' ? 'Keputusan rawat inap dicatat. Petugas admisi dapat melanjutkan ke rawat inap.' : 'Keputusan dokter dicatat pada kunjungan.' };
}

function admit(state, input, user, now) {
  const visit = find(state.visits ?? [], input.visit);
  check(visit, 'Kunjungan tidak ditemukan.', 404);
  check(!visit.episode, 'Kunjungan ini sudah memiliki admisi rawat inap (' + visit.episode + ').', 409);
  check(visit.status === 'inpatient' && visit.decision?.outcome === 'Rawat Inap', 'Admisi rawat inap dibuka setelah dokter mencatat keputusan Rawat Inap pada kunjungan.', 409);
  const active = activeEpisodeOf(state, visit.rm);
  check(!active, 'Pasien sudah punya episode aktif ' + active?.id + '. Buka episode tersebut.', 409, { episode: active?.id });
  const room = find(state.rooms, input.room);
  check(room, 'Pilih ruang tujuan yang terdaftar.');
  const bed = typeof input.bed === 'string' && input.bed.trim() ? identifyBed(state, input.bed.trim()) : null;
  check(!bed || bed.room === room.id, 'Bed tidak berada di ruang yang dipilih.');
  const admittedAt = timestamp(input, now, visit.decision.at);
  const id = 'RI-' + String(state.counter++).padStart(3, '0');
  const episode = {
    id, registration: 'REG-' + id, rm: visit.rm, source: visit.unit === 'IGD' ? 'IGD' : 'Rawat Jalan', origin: visit.id, visit: visit.id,
    visitUnit: visit.unit, visitPoli: visit.poli, target: room.id, payer: visit.payer, reason: visit.decision.text,
    admittedAt, status: 'waiting', doctors: [visit.decision.author], nurse: null, diagnosis: '', allergy: 'Belum diverifikasi',
    placements: [], notes: [], actions: [], tasks: [], orders: [], handovers: [], plan: null, exit: null, author: user.id,
  };
  state.episodes.unshift(episode);
  visit.episode = id;
  visit.status = 'admitted';
  const blocked = bed ? bedBlock(state, bed, admittedAt) : null;
  if (bed && !blocked) {
    placement(state, episode, { bed: bed.id, at: admittedAt }, user, now, false);
    return { episode: id, visit: visit.id, waiting: false, message: 'Admisi disimpan. Pasien dirawat di ' + bed.id + '.' };
  }
  return {
    episode: id, visit: visit.id, waiting: true,
    message: 'Admisi disimpan dengan status Menunggu Penempatan. ' + (bed ? 'Bed ' + bed.id + ' belum dapat dipakai.' : 'Tetapkan bed saat sudah tersedia.'),
  };
}

export function searchPatients(state, user, query) {
  check(user.facility === state.facility && registered.includes(user.role), 'Pencarian pasien tersedia untuk petugas pendaftaran.', 403);
  const q = fold(query);
  if (q.length < 2) return [];
  const digits = q.replace(/\D/g, '');
  return state.patients.map(patient => {
    const name = fold(patient.name);
    const words = name.split(' ');
    let rank = null;
    if (name.startsWith(q) || words.some(word => word.startsWith(q))) rank = 0;
    else if (fold(patient.rm).includes(q)) rank = 0;
    else if (digits.length >= 8 && (patient.nik === digits || patient.bpjs === digits)) rank = 0;
    else if (name.includes(q)) rank = 1;
    if (rank === null) return null;
    return {
      rank, rm: patient.rm, name: patient.name, birth: patient.birth, gender: patient.gender,
      activeEpisode: activeEpisodeOf(state, patient.rm)?.id ?? null,
      activeVisit: (state.visits ?? []).find(visit => visit.rm === patient.rm && ['exam', 'inpatient'].includes(visit.status))?.id ?? null,
    };
  }).filter(Boolean).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'id')).slice(0, 8).map(({ rank, ...row }) => row);
}

function bedBlock(state, bed, at) {
  if (bed.status !== 'ready' || occupancy(state, bed)) return 'Bed tujuan sudah tidak tersedia. Pilih bed lain.';
  if (state.episodes.some(item => item.placements.some(place => place.bed === bed.id && Date.parse(place.end) > Date.parse(at)))) {
    return 'Waktu penempatan bertumpang tindih dengan riwayat bed tujuan. Periksa waktu atau pilih bed lain.';
  }
  if (!bedActiveAt(bed, at)) return 'Bed belum aktif sebagai kapasitas operasional pada waktu tersebut. Periksa waktu penempatan.';
  return null;
}

function placement(state, episode, input, user, now, transfer) {
  check(transfer ? ['care', 'plan'].includes(episode.status) : episode.status === 'waiting',
    'Status episode tidak mengizinkan penempatan ini.', 409);
  const bed = identifyBed(state, input.bed);
  const old = activePlace(episode);
  const at = timestamp(input, now, old?.start ?? episode.admittedAt);
  const block = bedBlock(state, bed, at);
  check(!block, block, 409);
  const reason = transfer ? value(input, 'text', 'alasan mutasi') : 'Penempatan awal';
  if (old) release(state, old, at);
  episode.placements.push({ id: uid('BED'), bed: bed.id, start: at, end: null, reason, author: user.id });
  if (!transfer) {
    episode.status = 'care';
    if (user.role === 'nurse') episode.nurse = user.id;
  }
  return transfer ? 'Mutasi disimpan. Bed asal masuk pembersihan.' : 'Pasien diterima dan bed terisi.';
}

function clinicalNote(episode, input, user, now, amendment) {
  const parent = amendment ? find(episode.notes, input.item) : null;
  if (amendment) check(parent && parent.author === user.id &&
    !episode.notes.some(note => note.previous === parent.id), 'Pilih versi terakhir catatan milik Anda.', 403);
  const permitted = user.role === 'doctor' ? ['assessmentDoctor', 'visit'] : ['assessmentNurse', 'observation', 'nursing'];
  const type = parent?.type ?? choice(input, 'type', permitted, 'jenis catatan');
  const at = parent?.at ?? timestamp(input, now, episode.admittedAt);
  const entry = { id: uid('CT'), type, ...stamp(user, at, now), text: value(input, 'text', 'isi catatan') };
  if (amendment) Object.assign(entry, { previous: parent.id, version: (parent.version ?? 1) + 1, reason: value(input, 'reason', 'alasan amendemen') });
  if (type === 'observation') {
    entry.metric = choice(input, 'metric', ['Tekanan darah', 'Suhu', 'Nadi', 'Respirasi', 'SpO₂', 'Keluaran urine'], 'parameter');
    entry.value = value(input, 'value', 'nilai observasi', 25);
    const bloodPressure = entry.metric === 'Tekanan darah';
    check(bloodPressure ? /^\d{1,3}\/\d{1,3}$/.test(entry.value) : /^\d{1,5}([.,]\d{1,2})?$/.test(entry.value),
      bloodPressure ? 'Isi tekanan darah dengan format 120/80.' : 'Isi nilai observasi dengan angka.');
    if (bloodPressure) {
      const [systolic, diastolic] = entry.value.split('/').map(Number);
      check(systolic >= 40 && systolic <= 300 && diastolic >= 20 && diastolic <= 200 && systolic > diastolic,
        'Tekanan darah di luar rentang pencatatan (sistolik 40–300, diastolik 20–200, sistolik lebih tinggi). Periksa ulang nilai.');
      entry.numeric = { systolic, diastolic };
    } else {
      const numeric = Number(entry.value.replace(',', '.'));
      const [low, high] = observationLimits[entry.metric];
      check(numeric >= low && numeric <= high, entry.metric + ' harus berada pada rentang pencatatan ' + low + '–' + high + '. Periksa ulang nilai.');
      entry.numeric = numeric;
    }
    entry.unit = { 'Tekanan darah': 'mmHg', Suhu: '°C', Nadi: 'kali/menit', Respirasi: 'kali/menit', 'SpO₂': '%', 'Keluaran urine': 'mL' }[entry.metric];
  }
  if (type === 'visit' || type === 'assessmentDoctor') {
    entry.diagnosis = value(input, 'diagnosis', 'diagnosis tercatat');
  }
  episode.notes.push(entry);
  if (entry.diagnosis) {
    const clinical = episode.notes.filter(note => note.diagnosis);
    clinical.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || Date.parse(b.recordedAt) - Date.parse(a.recordedAt));
    episode.diagnosis = clinical[0].diagnosis;
  }
  return amendment ? 'Amendemen disimpan bersama versi sebelumnya.' : 'Catatan disimpan di episode pasien.';
}

function taskCommand(action, episode, input, user, now) {
  if (action === 'instruction') {
    const title = value(input, 'text', 'instruksi');
    const due = value(input, 'due', 'jadwal pekerjaan');
    check(Number.isFinite(Date.parse(due)), 'Isi jadwal pekerjaan yang valid.');
    episode.tasks.push({ id: uid('TUG'), title, due: new Date(due).toISOString(), status: 'Terbuka', version: 1, history: [], ...stamp(user, now) });
    return 'Instruksi diteruskan ke daftar kerja perawat.';
  }
  const task = find(episode.tasks, input.item);
  check(task && ['Terbuka', 'Ditunda'].includes(task.status), 'Pekerjaan sudah ditutup atau tidak ditemukan.', 409);
  if (action === 'changeTask') {
    const mode = choice(input, 'mode', ['Ubah instruksi', 'Hentikan'], 'perubahan instruksi');
    const reason = value(input, 'reason', 'alasan perubahan');
    task.history.push({ title: task.title, due: task.due, status: task.status, version: task.version, ...stamp(user, now), reason });
    task.version++;
    task.status = mode === 'Hentikan' ? 'Dihentikan' : 'Terbuka';
    if (mode === 'Ubah instruksi') {
      task.title = value(input, 'text', 'instruksi baru');
      if (input.due) {
        check(Number.isFinite(Date.parse(input.due)), 'Isi jadwal pekerjaan yang valid.');
        task.due = new Date(input.due).toISOString();
      }
      delete task.reason;
    }
    return 'Perubahan instruksi tercatat pada riwayat.';
  }
  task.status = choice(input, 'status', ['Selesai', 'Ditunda'], 'status pekerjaan');
  task.reason = value(input, 'text', 'hasil atau alasan penundaan');
  task.history.push({ status: task.status, reason: task.reason, version: task.version, ...stamp(user, timestamp(input, now, episode.admittedAt), now) });
  return 'Daftar kerja perawat diperbarui.';
}

function orderCommand(state, action, episode, input, user, now) {
  if (action === 'order') {
    const type = choice(input, 'type', state.settings.radiology ? ['medication', 'lab', 'radiology'] : ['medication', 'lab'], 'tujuan order');
    const text = value(input, 'text', type === 'medication' ? 'obat' : 'nama pemeriksaan');
    const order = { id: uid('ORD'), type, text, ...stamp(user, now), status: 'Menunggu', administrations: [] };
    if (type === 'medication') {
      order.dose = value(input, 'dose', 'dosis dan satuan');
      order.route = value(input, 'route', 'rute pemberian');
      order.schedule = value(input, 'schedule', 'frekuensi dan jadwal');
      order.purpose = choice(input, 'purpose', ['Selama dirawat', 'Resep pulang'], 'jenis resep');
    }
    episode.orders.push(order);
    return 'Order dikirim ke unit tujuan simulasi.';
  }
  const order = find(episode.orders, input.item);
  check(order, 'Order tidak ditemukan.', 404);
  if (action === 'result') {
    check(user.role === order.type && order.status === 'Menunggu', 'Order tidak ditugaskan ke unit Anda atau sudah memiliki hasil.', 403);
    order.result = { text: value(input, 'text', 'hasil pemeriksaan'), ...stamp(user, timestamp(input, now, order.at), now) };
    order.status = 'Hasil tersedia';
    return 'Hasil dicatat pada episode pemesan.';
  }
  if (action === 'reviewResult') {
    check(order.result && !order.review, 'Hasil belum tersedia atau sudah ditinjau.', 409);
    order.review = { text: value(input, 'text', 'tindak lanjut'), ...stamp(user, now) };
    return 'Tinjauan hasil disimpan.';
  }
  check(order.type === 'medication' && !order.stop, 'Resep tidak aktif.', 409);
  if (action === 'stopMedication') {
    order.stop = { text: value(input, 'text', 'alasan penghentian'), ...stamp(user, now) };
    order.status = 'Dihentikan';
    return 'Resep dihentikan. Riwayat pemberian dipertahankan.';
  }
  if (action === 'dispense') {
    check(!order.dispensing, 'Resep sudah diserahkan.', 409);
    order.dispensing = { text: value(input, 'text', 'jumlah dan catatan penyerahan'), ...stamp(user, now) };
    order.status = 'Diserahkan';
    return 'Penyerahan farmasi dicatat. Pemberian masih terbuka.';
  }
  check(order.dispensing && order.purpose === 'Selama dirawat', 'Pilih resep bangsal yang sudah diserahkan farmasi.', 409);
  const slot = value(input, 'slot', 'jadwal pemberian', 120);
  const key = slotKey(slot);
  check(key, 'Isi jadwal pemberian dengan huruf atau angka.');
  check(!order.administrations.some(item => (item.slotKey ?? slotKey(item.slot)) === key && item.status !== 'Ditunda'),
    'Dosis pada jadwal tersebut sudah memiliki realisasi final. Buka riwayat pemberian sebelum mencatat ulang.', 409);
  const status = choice(input, 'status', ['Diberikan', 'Ditunda', 'Ditolak'], 'status pemberian');
  let text;
  if (status === 'Diberikan') {
    check(episode.allergyCheck, 'Status alergi pasien belum dicatat. Catat status alergi sebelum memberikan obat.', 409);
    check(input.verified === 'on', 'Konfirmasi verifikasi identitas pasien dan resep di samping tempat tidur.');
    text = 'Identitas dan resep diverifikasi di samping tempat tidur. Status alergi tercatat: ' + episode.allergy + '.';
  } else text = value(input, 'text', 'alasan pengecualian');
  order.administrations.push({ id: uid('MAR'), slot, slotKey: key, status, text, ...stamp(user, timestamp(input, now, order.dispensing.at), now) });
  return 'Realisasi pemberian dicatat pada eMAR.';
}

function masterCommand(state, action, input, user, now) {
  if (action === 'bedStatus') {
    const bed = identifyBed(state, input.bed);
    check(!occupancy(state, bed), 'Bed masih terisi dan tidak dapat diubah.', 409);
    const next = choice(input, 'status', user.role === 'admin' ? ['ready', 'cleaning', 'inactive'] : ['ready', 'cleaning'], 'status bed');
    const capacityChange = (bed.status === 'inactive') !== (next === 'inactive');
    check(!capacityChange || user.role === 'admin', 'Hanya admin fasilitas yang dapat mengaktifkan atau menonaktifkan bed.', 403);
    check(next !== bed.status, 'Bed sudah berstatus tersebut.', 409);
    const reason = capacityChange ? value(input, 'reason', 'alasan perubahan kapasitas', 500)
      : (typeof input.reason === 'string' ? input.reason.trim().slice(0, 500) : '');
    if (capacityChange) {
      bed.capacity ??= [{ at: '2026-11-01T00:00:00+07:00', active: bed.status !== 'inactive' }];
      bed.capacity.push({ at: now, active: next !== 'inactive' });
    }
    bed.history ??= [];
    bed.history.push({ from: bed.status, to: next, reason, ...stamp(user, now) });
    bed.status = next;
    return capacityChange ? 'Status bed dan kapasitas operasional diperbarui.' : 'Status bed diperbarui.';
  }
  if (action === 'addRoom') {
    const id = value(input, 'id', 'kode ruang', 10).toUpperCase();
    check(/^[A-Z0-9]+$/.test(id) && !find(state.rooms, id), 'Kode ruang harus unik dan berisi huruf atau angka.');
    state.rooms.push({ id, name: value(input, 'name', 'nama ruang', 100), block: value(input, 'block', 'blok', 20),
      floor: value(input, 'floor', 'lantai', 20), className: value(input, 'className', 'kelas', 40) });
    return 'Ruang ditambahkan ke master fasilitas.';
  }
  if (action === 'addBed') {
    const room = find(state.rooms, input.room);
    check(room, 'Pilih ruang yang terdaftar.');
    const suffix = value(input, 'id', 'nomor bed', 8).toUpperCase();
    const id = room.id + '-' + suffix;
    check(/^[A-Z0-9]+$/.test(suffix) && !find(state.beds, id), 'Nomor bed harus unik di dalam ruang dan berisi huruf atau angka.');
    state.beds.push({ id, room: room.id, status: 'ready', capacity: [{ at: now, active: true }] });
    return 'Bed baru siap digunakan.';
  }
  state.settings.radiology = choice(input, 'radiology', ['on', 'off'], 'status radiologi') === 'on';
  const shifts = [...new Set(value(input, 'shifts', 'daftar shift', 120).split(',').map(shift => shift.trim()).filter(Boolean))];
  check(shifts.length >= 2, 'Isi minimal dua shift dipisahkan dengan koma.');
  state.settings.shifts = shifts;
  state.settings.facilityName = value(input, 'facilityName', 'nama fasilitas', 100);
  return 'Konfigurasi fasilitas disimpan.';
}

function episodeCommand(state, action, episode, input, user, now) {
  switch (action) {
    case 'assign': return placement(state, episode, input, user, now, false);
    case 'transfer': return placement(state, episode, input, user, now, true);
    case 'team': {
      const doctor = users.find(item => item.id === input.doctor && item.role === 'doctor' && item.facility === user.facility);
      check(doctor && !episode.doctors.includes(doctor.id), 'Pilih dokter yang belum bertugas pada episode.');
      episode.doctors.push(doctor.id);
      return 'Dokter ditambahkan ke tim perawatan.';
    }
    case 'note':
    case 'amend': return clinicalNote(episode, input, user, now, action === 'amend');
    case 'allergy': {
      const status = choice(input, 'status', ['Tidak ada alergi', 'Ada alergi'], 'status alergi');
      const detail = status === 'Ada alergi' ? value(input, 'text', 'zat dan reaksi alergi', 500) : '';
      const at = timestamp(input, now, episode.admittedAt);
      episode.allergyCheck = { status, detail, ...stamp(user, at, now) };
      (episode.allergyHistory ??= []).push(episode.allergyCheck);
      episode.allergy = status === 'Ada alergi' ? 'Alergi: ' + detail : status;
      return 'Status alergi dicatat bersama pencatat dan waktu.';
    }
    case 'action': {
      check(find(services, input.service), 'Pilih tindakan dari master layanan.');
      const qty = Number(input.qty);
      check(Number.isInteger(qty) && qty >= 1 && qty <= 100, 'Kuantitas tindakan harus berupa bilangan bulat 1–100.');
      const entry = { id: uid('ACT'), service: input.service, qty, text: value(input, 'text', 'hasil tindakan'), ...stamp(user, timestamp(input, now, episode.admittedAt), now) };
      episode.actions.push(entry);
      return 'Tindakan dicatat sebagai sumber biaya.';
    }
    case 'instruction':
    case 'changeTask':
    case 'performTask': return taskCommand(action, episode, input, user, now);
    case 'order':
    case 'result':
    case 'reviewResult':
    case 'dispense':
    case 'stopMedication':
    case 'administer': return orderCommand(state, action, episode, input, user, now);
    case 'handover': {
      const shift = choice(input, 'shift', state.settings.shifts, 'shift penerima');
      const recipient = users.find(item => item.id === input.recipient && item.role === 'nurse' && item.facility === user.facility && item.id !== user.id);
      check(recipient, 'Pilih perawat penerima operan.');
      const outstanding = episode.tasks.filter(task => ['Terbuka', 'Ditunda'].includes(task.status))
        .map(({ id, title, status, reason }) => ({ id, title, status, reason }));
      episode.handovers.push({ id: uid('OPR'), shift, recipient: recipient.id, text: value(input, 'text', 'ringkasan SBAR'), outstanding, ...stamp(user, now) });
      return 'Operan dikirim bersama tugas yang masih terbuka.';
    }
    case 'acceptHandover': {
      const handover = find(episode.handovers, input.item);
      check(handover && handover.recipient === user.id && !handover.accepted, 'Operan sudah dikonfirmasi atau bukan untuk akun Anda.', 403);
      handover.accepted = stamp(user, now);
      return 'Penerimaan operan terkonfirmasi.';
    }
    case 'plan': {
      const outcome = choice(input, 'outcome', ['Lanjut rawat', 'Pulang', 'Rujuk RS'], 'luaran');
      const plan = { outcome, ...stamp(user, now) };
      if (outcome !== 'Lanjut rawat') {
        plan.resume = value(input, 'text', 'resume medis');
        plan.education = value(input, 'education', 'edukasi atau tindak lanjut');
        plan.destination = outcome === 'Rujuk RS' ? value(input, 'destination', 'tujuan rujukan') : '';
      }
      episode.plans ??= episode.plan ? [{ ...episode.plan, version: 1 }] : [];
      plan.version = episode.plans.length + 1;
      episode.plans.push(plan);
      episode.plan = plan;
      episode.status = outcome === 'Lanjut rawat' ? 'care' : 'plan';
      return outcome === 'Lanjut rawat' ? 'Pasien tetap dalam perawatan.' : 'Rencana keluar disimpan. Bed masih terisi.';
    }
    case 'exit': {
      const place = activePlace(episode);
      check(episode.status === 'plan' && place, 'Simpan keputusan pulang atau rujuk sebelum mencatat keluar.', 409);
      const floor = latestCareEvent(episode);
      check(!input.at || minute(input.at) >= minute(floor),
        'Waktu keluar mendahului pelayanan yang sudah tercatat (' + new Date(floor).toISOString() + '). Periksa waktu keluar atau koreksi catatan terkait.', 409);
      const at = timestamp(input, now, floor);
      release(state, place, at);
      episode.exit = { ...stamp(user, at, now), text: value(input, 'text', 'catatan serah terima keluar') };
      episode.status = 'closed';
      return 'Episode ditutup. Bed masuk pembersihan.';
    }
    case 'billing': {
      check(episode.status === 'closed', 'Rincian dikirim ke kasir setelah keluar aktual tercatat. Periode kamar aktif belum memiliki durasi akhir.', 409);
      const count = simulatedCashier(state, episode, user, now);
      return count + ' sumber tersedia di kasir simulasi.';
    }
    case 'integrate': {
      const target = choice(input, 'target', ['SATUSEHAT', 'BPJS'], 'layanan simulasi');
      simulatedIntegration(state, episode, target, value(input, 'requestId', 'referensi kiriman', 100), input.ambiguous === 'on', now);
      return 'Status pengiriman simulasi tersedia di daftar integrasi.';
    }
    default: throw new RequestError(404, 'Aksi tidak ditemukan.');
  }
}

const intake = { createPatient, registerVisit, visitDecision, admit };

export function execute(state, user, input, now = new Date().toISOString()) {
  const action = input?.action;
  check(user.facility === state.facility, 'Akun tidak memiliki akses ke fasilitas ini.', 403);
  check(Object.hasOwn(permissions, action) && permissions[action].includes(user.role), 'Peran Anda tidak berwenang melakukan aksi ini.', 403);
  const attempt = typeof input.clientRequest === 'string' && /^[\w-]{8,64}$/.test(input.clientRequest) ? user.id + ':' + input.clientRequest : null;
  state.requests ??= {};
  if (attempt && state.requests[attempt]) {
    const previous = state.requests[attempt];
    check(previous.action === action, 'ID percobaan sudah dipakai untuk aksi lain. Muat ulang formulir.', 409);
    return { ...previous.result, replayed: true, message: previous.result.message + ' (pengiriman ulang dikenali, tidak disimpan dua kali)' };
  }
  let result;
  if (Object.hasOwn(intake, action)) {
    result = intake[action](state, input, user, now);
  } else if (['bedStatus', 'addBed', 'addRoom', 'config'].includes(action)) {
    result = { message: masterCommand(state, action, input, user, now) };
  } else if (action === 'reconcile') {
    const item = state.integrations.find(row => row.key === input.item);
    check(item, 'Kiriman tidak ditemukan.', 404);
    item.checks++;
    item.status = 'Terkonfirmasi';
    item.message = 'Kiriman ditemukan di penerima simulasi dan dicocokkan dengan ID yang sama.';
    result = { episode: item.episode, message: 'Rekonsiliasi simulasi selesai.' };
  } else {
    const episode = find(state.episodes, input.episode);
    check(episode, 'Episode tidak ditemukan.', 404);
    if (clinical.includes(user.role)) check(assigned(episode, user), 'Episode berada di luar penugasan akun Anda.', 403);
    const allowedWhenClosed = ['amend', 'result', 'reviewResult', 'dispense', 'billing', 'integrate'];
    check(activeEpisode(episode) || allowedWhenClosed.includes(action), 'Episode sudah ditutup.', 409);
    const allowedWhenWaiting = ['assign', 'team', 'integrate'];
    check(episode.status !== 'waiting' || allowedWhenWaiting.includes(action), 'Terima pasien sebelum mencatat pelayanan.', 409);
    result = { message: episodeCommand(state, action, episode, input, user, now), episode: episode.id };
  }
  state.audit.unshift({ id: uid('AUD'), action, actor: user.id, episode: result.episode ?? null, subject: input.item ?? input.bed ?? input.id ?? result.visit ?? result.rm ?? null, at: now });
  if (attempt) {
    state.requests[attempt] = { action, result, at: now };
    const keys = Object.keys(state.requests);
    for (const stale of keys.slice(0, Math.max(0, keys.length - 500))) delete state.requests[stale];
  }
  return result;
}

export function listPublicUsers() {
  return users.filter(user => user.facility === FACILITY);
}

export function snapshot(state, user, now = new Date().toISOString()) {
  check(user.facility === state.facility, 'Akun tidak memiliki akses ke fasilitas ini.', 403);
  const episodes = state.episodes.filter(episode => {
    if (user.role === 'doctor') return assigned(episode, user);
    if (['pharmacy', 'lab', 'radiology'].includes(user.role)) return episode.orders.some(order => order.type === (user.role === 'pharmacy' ? 'medication' : user.role));
    return true;
  }).map(episode => {
    const patient = state.patients.find(item => item.rm === episode.rm);
    const place = activePlace(episode);
    const last = place ?? episode.placements.at(-1);
    const room = find(state.rooms, last ? identifyBed(state, last.bed).room : episode.target);
    const summary = {
      id: episode.id, registration: episode.registration, rm: patient.rm, name: patient.name, birth: patient.birth, gender: patient.gender,
      source: episode.source, origin: episode.origin, payer: episode.payer, admittedAt: episode.admittedAt,
      bed: place?.bed ?? null, lastBed: last?.bed ?? null, room: room.id, roomName: room.name, block: room.block, floor: room.floor,
      status: episode.status, statusLabel: labels[episode.status], doctors: episode.doctors, nurse: episode.nurse,
    };
    if (clinical.includes(user.role)) return { ...summary, ...episode, room: room.id, details: true };
    if (user.role === 'cashier' || user.role === 'admin') return {
      ...summary, charges: sourceCharges(episode), billing: state.billing[episode.id] ?? null,
      exit: episode.exit ? { at: episode.exit.at } : null,
    };
    if (['pharmacy', 'lab', 'radiology'].includes(user.role)) return {
      ...summary, orders: episode.orders.filter(order => order.type === (user.role === 'pharmacy' ? 'medication' : user.role))
        .map(({ administrations, ...order }) => order),
    };
    return summary;
  });
  const beds = state.beds.map(({ capacity, ...bed }) => {
    const episode = occupancy(state, bed);
    const canSee = episode && episodes.some(item => item.id === episode.id) && !['pharmacy', 'lab', 'radiology'].includes(user.role);
    return { ...bed, status: episode ? 'occupied' : bed.status, episode: canSee ? episode.id : null };
  });
  const visits = ['loket', 'admin', 'doctor', 'nurse'].includes(user.role) ? (state.visits ?? []).map(visit => {
    const patient = state.patients.find(item => item.rm === visit.rm);
    return {
      id: visit.id, rm: visit.rm, name: patient?.name, birth: patient?.birth, unit: visit.unit, poli: visit.poli, payer: visit.payer,
      reason: visit.reason, at: visit.at, status: visit.status, statusLabel: visitLabels[visit.status], episode: visit.episode,
      decision: visit.decision, revisions: visit.decisions.length,
    };
  }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)) : [];
  return {
    user, users: listPublicUsers(), roles, episodes, rooms: state.rooms, beds, settings: state.settings, now, visits, poli: poliList,
    services: clinical.includes(user.role) ? services : [],
    audit: user.role === 'admin' ? state.audit : [],
    integrations: user.role === 'admin' ? state.integrations : [],
  };
}

export function occupancyReport(state, user, start, end) {
  check(user.facility === state.facility && ['admin', 'manager'].includes(user.role), 'Laporan tersedia untuk admin dan pengelola.', 403);
  const low = Date.parse(start);
  const high = Date.parse(end);
  check(Number.isFinite(low) && Number.isFinite(high) && high > low && high - low <= 366 * 86_400_000,
    'Isi periode laporan yang valid, maksimal 366 hari.');
  const cutoff = Math.min(high, Date.now());
  check(cutoff > low, 'Periode laporan belum memiliki waktu pengamatan.');
  return state.rooms.map(room => {
    const beds = state.beds.filter(bed => bed.room === room.id);
    const windows = new Map(beds.map(bed => [bed.id, activeIntervals(bed, low, cutoff)]));
    const denominator = [...windows.values()].flat().reduce((total, [start, end]) => total + (end - start) / 3_600_000, 0);
    const anomalies = [];
    const breakdown = state.episodes.flatMap(episode => episode.placements
      .filter(place => windows.has(place.bed))
      .map(place => {
        const start = Math.max(Date.parse(place.start), low);
        const end = Math.min(place.end ? Date.parse(place.end) : cutoff, cutoff);
        const raw = Math.max(0, end - start) / 3_600_000;
        const hours = windows.get(place.bed).reduce((total, [open, close]) =>
          total + Math.max(0, Math.min(end, close) - Math.max(start, open)) / 3_600_000, 0);
        if (raw - hours > 1 / 60) anomalies.push({ episode: episode.id, bed: place.bed, hours: raw - hours });
        return { episode: episode.id, bed: place.bed, hours };
      }).filter(item => item.hours > 0));
    const occupied = breakdown.reduce((total, item) => total + item.hours, 0);
    return { room: room.name, roomId: room.id, denominator, occupied, percent: denominator ? occupied / denominator * 100 : null, breakdown, anomalies };
  });
}
