import { randomUUID } from 'node:crypto';
import { FACILITY, poliList, roles, users } from './master.js';
import { simulatedCashier, simulatedIntegration } from './adapters.js';
import { findItem, priceSnapshot, tariffCategories } from './catalog.js';
import { billCommand, episodeBill, visitLines } from './billing.js';
import { roomTypeLabels } from './room-types.js';

const uid = prefix => prefix + '-' + randomUUID().slice(0, 12);
const labels = { waiting: 'Menunggu Penempatan', care: 'Dirawat', plan: 'Rencana keluar', closed: 'Selesai' };
const registered = ['loket', 'admin'];
const clinical = ['nurse', 'doctor'];
const permissions = {
  createPatient: registered, registerVisit: registered, visitDecision: ['doctor'], admit: registered,
  visitExam: ['doctor'], visitOrder: ['doctor'], visitAction: ['doctor'],
  verifyOrder: ['pharmacy'], returnMedication: ['pharmacy'], correctAdministration: ['nurse'], useSupply: ['nurse'],
  billVerify: ['cashier'], billFinalize: ['cashier'], billCorrect: ['cashier'], billPay: ['cashier'],
  tariffSave: ['admin'], tariffToggle: ['admin'], stockIn: ['admin', 'pharmacy'],
  assign: ['nurse', ...registered], transfer: ['nurse'], team: ['nurse'],
  note: clinical, amend: clinical, action: clinical, allergy: clinical, instruction: ['doctor'],
  changeTask: ['doctor'], performTask: ['nurse'], handover: ['nurse'], acceptHandover: ['nurse'],
  order: ['doctor'], dispense: ['pharmacy'], administer: ['nurse'], stopMedication: ['doctor'],
  result: ['lab', 'radiology'], reviewResult: ['doctor'], plan: ['doctor'], exit: ['nurse', 'doctor'], discharge: ['nurse', 'doctor'],
  billing: ['cashier', 'nurse', 'doctor'], integrate: ['admin'], reconcile: ['admin'],
  bedStatus: ['nurse', 'admin'], addBed: ['admin'], addRoom: ['admin'], saveRoom: ['admin'], config: ['admin'],
};
export const visitLabels = {
  exam: 'Menunggu pemeriksaan', examining: 'Sedang diperiksa', awaitingResult: 'Menunggu hasil', newResult: 'Hasil baru belum ditinjau',
  inpatient: 'Perlu rawat inap', done: 'Selesai pelayanan', referred: 'Dirujuk', admitted: 'Masuk rawat inap',
};
const openVisit = ['exam', 'examining', 'inpatient'];
export const defaultUnitDoctors = { IGD: ['doctor', 'doctor2'], 'Poli Umum': ['doctor', 'doctor2'], 'Poli Anak': ['doctor2'], 'Poli Gigi': ['doctor2'], 'Poli KIA': ['doctor'] };
const visitUnit = visit => visit.poli || 'IGD';
const decisionStatus = { 'Rawat Inap': 'inpatient', 'Selesai pelayanan': 'done', 'Rujuk RS': 'referred' };
const visitPrescriptionActions = ['verifyOrder', 'dispense', 'returnMedication', 'stopMedication'];
const fold = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('id').replace(/\s+/g, ' ').trim();
const todayWib = now => new Date(Date.parse(now) + 7 * 3_600_000).toISOString().slice(0, 10);
const find = (items, id) => items.find(item => item.id === id);
const activePlace = episode => episode.placements.find(place => place.end === null);
const activeEpisode = episode => episode.status !== 'closed';
const minute = value => Math.floor(Date.parse(value) / 60_000);
const slotKey = slot => slot.toLocaleLowerCase('id').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Representational limits only. Clinical alert thresholds still need clinician sign-off.
const observationLimits = {
  Suhu: [30, 45], Nadi: [20, 250], Respirasi: [4, 80], 'SpO₂': [0, 100], 'Keluaran urine': [0, 10_000], 'Asupan cairan': [0, 10_000],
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
    ...(episode.supplies ?? []).map(item => item.at),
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
  const payer = choice(input, 'payer', ['BPJS', 'Umum', 'Asuransi', 'Penjamin lainnya'], 'penjamin');
  const reason = value(input, 'text', 'keluhan atau alasan kunjungan');
  const visits = (state.visits ??= []);
  const open = visits.find(visit => visit.rm === patient.rm && openVisit.includes(visit.status));
  check(!open, 'Pasien sudah punya kunjungan aktif ' + open?.id + ' (' + visitLabels[open?.status] + '). Buka kunjungan tersebut.', 409, { visit: open?.id });
  const id = 'KJ-' + String(visits.length + 1).padStart(4, '0');
  visits.unshift({ id, rm: patient.rm, unit, poli, payer, reason, at: timestamp(input, now), status: 'exam', author: user.id,
    doctor: null, notes: [], orders: [], actions: [], decisions: [], decision: null, referral: null, episode: null });
  return { visit: id, message: 'Kunjungan ' + id + ' masuk daftar pelayanan ' + (poli || 'IGD') + '.' };
}

function visitDecision(state, input, user, now) {
  const visit = find(state.visits ?? [], input.visit);
  check(visit, 'Kunjungan tidak ditemukan.', 404);
  check(!visit.episode, 'Kunjungan sudah dilanjutkan ke rawat inap. Keputusan tidak dapat diubah dari sini.', 409);
  const outcome = choice(input, 'outcome', Object.keys(decisionStatus), 'keputusan dokter');
  const decision = { outcome, text: value(input, 'text', 'alasan atau catatan keputusan'), author: user.id, at: now };
  if (outcome === 'Rawat Inap') decision.roomRecommendation = choice(input, 'roomRecommendation', Object.keys(roomTypeLabels), 'rekomendasi ruang');
  if (outcome === 'Rujuk RS') {
    decision.referral = {
      destination: value(input, 'destination', 'tujuan rujukan', 200), condition: value(input, 'condition', 'kondisi pasien saat dirujuk', 1000),
      handover: typeof input.handover === 'string' ? input.handover.trim().slice(0, 1000) : '',
    };
    visit.referral = { ...decision.referral, reason: decision.text, author: user.id, at: now };
  }
  visit.doctor ??= user.id;
  (visit.decisions ??= []).push(decision);
  visit.decision = decision;
  visit.status = decisionStatus[outcome];
  return { visit: visit.id, message: outcome === 'Rawat Inap' ? 'Keputusan rawat inap dicatat. Petugas admisi dapat melanjutkan ke rawat inap.' : 'Keputusan dokter dicatat pada kunjungan.' };
}

function admit(state, input, user, now) {
  let visit = null;
  let patient = null;
  if (input.visit) {
    visit = find(state.visits ?? [], input.visit);
    check(visit, 'Kunjungan tidak ditemukan.', 404);
    check(!visit.episode, 'Kunjungan ini sudah memiliki admisi rawat inap (' + visit.episode + ').', 409);
    check(visit.status !== 'referred', 'Kunjungan ini berkeputusan rujuk ke rumah sakit lain.', 409);
    patient = state.patients.find(item => item.rm === visit.rm);
    check(patient, 'Pasien tidak ditemukan.', 404);
  } else {
    patient = state.patients.find(item => item.rm === input.rm);
    check(patient, 'Pasien belum terdaftar. Pilih pasien dari data pendaftaran yang sudah ada.', 404);
  }
  const active = activeEpisodeOf(state, patient.rm);
  check(!active, 'Pasien sudah punya episode aktif ' + active?.id + '. Buka episode tersebut.', 409, { episode: active?.id });
  const room = find(state.rooms, input.room);
  check(room, 'Pilih ruang tujuan yang terdaftar.');
  check(room.active !== false, 'Ruangan sedang nonaktif dan tidak dapat dipilih untuk admisi.', 409);
  const bedCode = typeof input.bed === 'string' && input.bed.trim() ? input.bed.trim() : null;
  check(visit || bedCode, 'Pilih bed yang tersedia untuk mendaftarkan pasien rawat inap.');
  const bed = bedCode ? identifyBed(state, bedCode) : null;
  check(!bed || bed.room === room.id, 'Bed tidak berada di ruang yang dipilih.');
  const floor = visit?.decision?.at ?? visit?.at ?? patient.createdAt ?? '2026-01-01T00:00:00+07:00';
  const admittedAt = timestamp(input, now, floor);
  if (bed) {
    const blocked = bedBlock(state, bed, admittedAt);
    check(!blocked, blocked, 409);
  }
  const diagnosis = typeof input.diagnosis === 'string' ? input.diagnosis.trim().slice(0, 500) : (visit?.notes?.at(-1)?.diagnosis ?? '');
  const reasonText = typeof input.reason === 'string' && input.reason.trim() ? input.reason.trim().slice(0, 2500)
    : (visit?.decision?.text || visit?.reason || diagnosis);
  check(reasonText || diagnosis, 'Isi diagnosis atau indikasi masuk rawat inap.');
  const payer = typeof input.payer === 'string' && ['BPJS', 'Umum', 'Asuransi', 'Penjamin lainnya'].includes(input.payer)
    ? input.payer : (visit?.payer ?? (patient.bpjs ? 'BPJS' : 'Umum'));
  const id = 'RI-' + String(state.counter++).padStart(3, '0');
  const initialDoctors = visit?.decision?.author ? [visit.decision.author] : (visit?.doctor ? [visit.doctor] : []);
  const episode = {
    id, registration: 'REG-' + id, rm: patient.rm,
    source: visit ? (visit.unit === 'IGD' ? 'IGD' : 'Rawat Jalan') : 'Langsung',
    origin: visit?.id ?? '', visit: visit?.id ?? null,
    visitUnit: visit?.unit ?? '', visitPoli: visit?.poli ?? '', target: room.id, payer,
    reason: reasonText || diagnosis,
    admittedAt, status: 'waiting', doctors: initialDoctors, nurse: null, diagnosis, allergy: 'Belum diverifikasi',
    placements: [], notes: [], actions: [], supplies: [], tasks: [], orders: [], handovers: [], plan: null, exit: null, author: user.id,
  };
  state.episodes.unshift(episode);
  if (visit) {
    visit.episode = id;
    visit.status = 'admitted';
  }
  if (bed) {
    placement(state, episode, { bed: bed.id, at: admittedAt }, user, now, false);
    return { episode: id, visit: visit?.id ?? null, rm: patient.rm, bed: bed.id, waiting: false,
      message: patient.name + ' terdaftar di ' + room.name + ', bed ' + bed.id + '.' };
  }
  return {
    episode: id, visit: visit?.id ?? null, rm: patient.rm, bed: null, waiting: true,
    message: 'Admisi disimpan dengan status Menunggu Penempatan. Tetapkan bed saat sudah tersedia.',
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
      activeVisit: (state.visits ?? []).find(visit => visit.rm === patient.rm && openVisit.includes(visit.status))?.id ?? null,
    };
  }).filter(Boolean).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'id')).slice(0, 8).map(({ rank, ...row }) => row);
}

export function servesVisit(state, visit, user) {
  return user.role === 'doctor' && (visit.doctor === user.id || (state.settings.unitDoctors ?? defaultUnitDoctors)[visitUnit(visit)]?.includes(user.id));
}

export function visitPhase(visit) {
  if (!['exam', 'examining'].includes(visit.status)) return visit.status;
  const orders = (visit.orders ?? []).filter(order => order.type !== 'medication');
  if (orders.some(order => !order.result)) return 'awaitingResult';
  if (orders.some(order => order.result && !order.review)) return 'newResult';
  return visit.status;
}

function intValue(input, key, label, low, high) {
  const result = Number(input[key]);
  check(Number.isInteger(result) && result >= low && result <= high, label + ' harus bilangan bulat ' + low + '–' + high + '.');
  return result;
}

function catalogItem(state, id, kinds, label) {
  const item = findItem(state, id);
  check(item && kinds.includes(item.kind), 'Pilih ' + label + ' dari master.');
  return item;
}

function moveStock(state, item, delta, reason, ref, user, now) {
  state.stock ??= {};
  state.stockLedger ??= [];
  const current = state.stock[item.id] ?? 0;
  check(current + delta >= 0, 'Stok ' + item.name + ' tidak cukup: tersedia ' + current + ' ' + item.unit + ', dibutuhkan ' + -delta + '.', 409, { stock: current });
  state.stock[item.id] = current + delta;
  state.stockLedger.unshift({ id: uid('STK'), item: item.id, delta, balance: current + delta, reason, ref, author: user.id, at: now });
}

const sumQty = rows => (rows ?? []).reduce((total, row) => total + row.qty, 0);
const effectiveAdministration = row => row.corrections?.at(-1) ?? row;
// Order lama (sebelum jumlah dicatat) dianggap tidak terbatas agar histori tetap dapat dipakai.
export const netDispensed = order => order.dispensings ? sumQty(order.dispensings) - sumQty(order.returns) : order.dispensing ? Infinity : 0;
export const givenQty = order => (order.administrations ?? []).reduce((total, row) => {
  const current = effectiveAdministration(row);
  return total + (current.status === 'Diberikan' ? current.qty ?? 0 : 0);
}, 0);

function recordSupply(state, episode, input, user, now, extra = {}) {
  const item = catalogItem(state, input.item, ['bmhp'], 'BMHP');
  const qty = intValue(input, 'qty', 'Jumlah BMHP', 1, 100);
  const action = input.actionRef ? find(episode.actions, input.actionRef) : null;
  check(!input.actionRef || action, 'Tindakan terkait tidak ditemukan pada episode.', 404);
  const at = timestamp(input, now, episode.admittedAt);
  const entry = { id: uid('BHP'), item: item.id, qty, action: action?.id ?? null, text: typeof input.text === 'string' ? input.text.trim().slice(0, 500) : '',
    charge: priceSnapshot(state, item.tariff, at), ...stamp(user, at, now), ...extra };
  moveStock(state, item, -qty, 'Pemakaian BMHP', episode.id + ':' + entry.id, user, now);
  (episode.supplies ??= []).push(entry);
  return entry;
}

function recordAction(state, episode, input, user, now, extra = {}) {
  const item = catalogItem(state, input.service, ['tindakan'], 'tindakan');
  const qty = intValue(input, 'qty', 'Kuantitas tindakan', 1, 100);
  const at = timestamp(input, now, episode.admittedAt);
  const entry = { id: uid('ACT'), service: item.id, qty, text: value(input, 'text', 'hasil tindakan'), charge: priceSnapshot(state, item.tariff, at),
    ...stamp(user, at, now), ...extra };
  episode.actions.push(entry);
  return entry;
}

function visitCommand(state, action, visit, input, user, now) {
  if (user.role === 'doctor') check(servesVisit(state, visit, user), 'Kunjungan berada di luar unit atau penugasan Anda.', 403);
  if (action === 'visitDecision') return visitDecision(state, input, user, now);
  visit.notes ??= [];
  visit.orders ??= [];
  visit.actions ??= [];
  const examinable = ['exam', 'examining'].includes(visit.status);
  if (action === 'visitExam') {
    check(examinable, 'Kunjungan sudah memiliki keputusan akhir.', 409);
    visit.notes.push({ id: uid('PMR'), text: value(input, 'text', 'anamnesis dan pemeriksaan'), diagnosis: value(input, 'diagnosis', 'diagnosis kerja', 300),
      plan: typeof input.plan === 'string' ? input.plan.trim().slice(0, 1000) : '', ...stamp(user, timestamp(input, now, visit.at), now) });
    visit.doctor ??= user.id;
    visit.status = 'examining';
    return { visit: visit.id, message: 'Pemeriksaan dicatat pada kunjungan ' + visit.id + '.' };
  }
  if (action === 'visitOrder') {
    check(examinable, 'Kunjungan sudah memiliki keputusan akhir.', 409);
    if (input.type === 'medication') {
      visit.orders.push(prescription(state, input, user, now, 'Resep kunjungan'));
      visit.doctor ??= user.id;
      visit.status = 'examining';
      return { visit: visit.id, message: 'Resep kunjungan masuk antrean Farmasi.' };
    }
    const item = catalogItem(state, input.item, state.settings.radiology ? ['lab', 'radiologi'] : ['lab'], 'pemeriksaan penunjang');
    visit.orders.push({ id: uid('ORD'), type: item.kind === 'radiologi' ? 'radiology' : 'lab', item: item.id, text: item.name, status: 'Menunggu', ...stamp(user, now) });
    visit.doctor ??= user.id;
    visit.status = 'examining';
    return { visit: visit.id, message: 'Permintaan ' + item.name + ' masuk daftar kerja ' + (item.kind === 'radiologi' ? 'radiologi' : 'laboratorium') + '.' };
  }
  if (action === 'visitAction') {
    check(examinable, 'Kunjungan sudah memiliki keputusan akhir.', 409);
    const item = catalogItem(state, input.service, ['tindakan'], 'tindakan');
    const at = timestamp(input, now, visit.at);
    visit.actions.push({ id: uid('ACT'), service: item.id, qty: intValue(input, 'qty', 'Kuantitas tindakan', 1, 100), text: value(input, 'text', 'hasil tindakan'),
      charge: priceSnapshot(state, item.tariff, at), ...stamp(user, at, now) });
    visit.doctor ??= user.id;
    visit.status = 'examining';
    return { visit: visit.id, message: 'Tindakan dibukukan pada kunjungan ' + visit.id + ', terpisah dari tagihan rawat inap.' };
  }
  const order = find(visit.orders, input.item);
  check(order, 'Order tidak ditemukan pada kunjungan ini.', 404);
  if (visitPrescriptionActions.includes(action)) {
    check(order.type === 'medication', 'Order ini bukan resep.', 409);
    return { visit: visit.id, message: orderCommand(state, action, visit, input, user, now) };
  }
  if (action === 'result') {
    check(user.role === order.type && !order.result, 'Order tidak ditugaskan ke unit Anda atau sudah memiliki hasil.', 403);
    const at = timestamp(input, now, order.at);
    order.result = { text: value(input, 'text', 'hasil pemeriksaan'), ...stamp(user, at, now) };
    order.charge = priceSnapshot(state, findItem(state, order.item)?.tariff, at);
    order.status = 'Hasil tersedia';
    return { visit: visit.id, message: 'Hasil dikirim ke kunjungan ' + visit.id + '.' };
  }
  check(action === 'reviewResult', 'Aksi tidak ditemukan.', 404);
  check(order.result && !order.review, 'Hasil belum tersedia atau sudah ditinjau.', 409);
  order.review = { text: value(input, 'text', 'tindak lanjut'), ...stamp(user, now) };
  return { visit: visit.id, message: 'Tinjauan hasil disimpan.' };
}

function bedBlock(state, bed, at) {
  const room = find(state.rooms, bed.room);
  if (room?.active === false) return 'Ruangan tujuan sedang nonaktif. Pilih ruangan dan bed yang operasional.';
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

function clinicalNote(state, episode, input, user, now, amendment) {
  const parent = amendment ? find(episode.notes, input.item) : null;
  if (amendment) check(parent && parent.author === user.id &&
    !episode.notes.some(note => note.previous === parent.id), 'Pilih versi terakhir catatan milik Anda.', 403);
  const permitted = user.role === 'doctor' ? ['assessmentDoctor', 'visit', 'cpptDoctor'] : ['assessmentNurse', 'observation', 'nursing'];
  const type = parent?.type ?? choice(input, 'type', permitted, 'jenis catatan');
  const at = parent?.at ?? timestamp(input, now, episode.admittedAt);
  const entry = { id: uid('CT'), type, ...stamp(user, at, now), text: value(input, 'text', 'isi catatan') };
  if (amendment) Object.assign(entry, { previous: parent.id, version: (parent.version ?? 1) + 1, reason: value(input, 'reason', 'alasan amendemen') });
  if (type === 'observation') {
    entry.metric = choice(input, 'metric', ['Tekanan darah', 'Suhu', 'Nadi', 'Respirasi', 'SpO₂', 'Asupan cairan', 'Keluaran urine'], 'parameter');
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
    entry.unit = { 'Tekanan darah': 'mmHg', Suhu: '°C', Nadi: 'kali/menit', Respirasi: 'kali/menit', 'SpO₂': '%', 'Asupan cairan': 'mL', 'Keluaran urine': 'mL' }[entry.metric];
  }
  if (type === 'visit' || type === 'assessmentDoctor') {
    entry.diagnosis = value(input, 'diagnosis', 'diagnosis tercatat');
  }
  // Satu visite = satu jasa dokter. Amendemen memakai baris biaya catatan asal.
  if (type === 'visit' && !amendment) entry.charge = priceSnapshot(state, 'VISITE', at);
  episode.notes.push(entry);
  if (entry.diagnosis) {
    const clinical = episode.notes.filter(note => note.diagnosis);
    clinical.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || Date.parse(b.recordedAt) - Date.parse(a.recordedAt));
    episode.diagnosis = clinical[0].diagnosis;
  }
  return amendment ? 'Amendemen disimpan bersama versi sebelumnya.' : 'Catatan disimpan di episode pasien.';
}

function taskCommand(state, action, episode, input, user, now) {
  if (action === 'instruction') {
    const kind = input.kind ? choice(input, 'kind', ['umum', 'tindakan', 'bmhp'], 'jenis instruksi') : 'umum';
    const due = value(input, 'due', 'jadwal pekerjaan');
    check(Number.isFinite(Date.parse(due)), 'Isi jadwal pekerjaan yang valid.');
    const task = { id: uid('TUG'), kind, due: new Date(due).toISOString(), status: 'Terbuka', version: 1, history: [], ...stamp(user, now) };
    if (kind === 'umum') task.title = value(input, 'text', 'instruksi');
    else {
      const item = catalogItem(state, input.item, [kind], kind === 'bmhp' ? 'BMHP' : 'tindakan');
      task.item = item.id;
      task.qty = intValue(input, 'qty', 'Jumlah', 1, 100);
      const note = typeof input.text === 'string' ? input.text.trim().slice(0, 500) : '';
      task.title = item.name + ' × ' + task.qty + ' ' + item.unit + (note ? ' — ' + note : '');
    }
    episode.tasks.push(task);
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
  const status = choice(input, 'status', ['Selesai', 'Ditunda'], 'status pekerjaan');
  const reason = value(input, 'text', 'hasil atau alasan penundaan');
  const at = timestamp(input, now, episode.admittedAt);
  // Realisasi tindakan/BMHP dari instruksi menjadi sumber biaya yang menunjuk tugas asalnya.
  if (status === 'Selesai' && task.kind === 'tindakan') task.realization = recordAction(state, episode, { service: task.item, qty: task.qty, text: reason, at }, user, now, { task: task.id }).id;
  if (status === 'Selesai' && task.kind === 'bmhp') task.realization = recordSupply(state, episode, { item: task.item, qty: task.qty, text: reason, at }, user, now, { task: task.id }).id;
  task.status = status;
  task.reason = reason;
  task.history.push({ status, reason, version: task.version, ...stamp(user, at, now) });
  return status === 'Selesai' && task.realization ? 'Pekerjaan selesai dan tercatat sebagai sumber biaya.' : 'Daftar kerja perawat diperbarui.';
}

function prescription(state, input, user, now, purpose) {
  const item = catalogItem(state, input.item, ['obat'], 'obat');
  const doseQty = intValue(input, 'doseQty', 'Jumlah per pemberian', 1, 20);
  return {
    id: uid('ORD'), type: 'medication', item: item.id, text: item.name, ...stamp(user, now),
    status: 'Menunggu verifikasi', administrations: [], dispensings: [], returns: [],
    doseQty, dose: doseQty + ' ' + item.unit, route: value(input, 'route', 'rute pemberian', 60),
    schedule: value(input, 'schedule', 'frekuensi dan jadwal', 120),
    requestedQty: intValue(input, 'requestedQty', 'Jumlah diminta ke farmasi', 1, 500), purpose,
  };
}

function orderCommand(state, action, subject, input, user, now) {
  if (action === 'order') {
    const type = choice(input, 'type', state.settings.radiology ? ['medication', 'lab', 'radiology'] : ['medication', 'lab'], 'tujuan order');
    if (type === 'medication') {
      const purpose = choice(input, 'purpose', ['Selama dirawat', 'Resep pulang'], 'jenis resep');
      subject.orders.push(prescription(state, input, user, now, purpose));
      return 'Resep masuk daftar kerja farmasi untuk diverifikasi.';
    }
    const item = catalogItem(state, input.item, [type === 'radiology' ? 'radiologi' : 'lab'], 'pemeriksaan');
    subject.orders.push({ id: uid('ORD'), type, item: item.id, text: item.name, ...stamp(user, now),
      status: 'Menunggu', administrations: [], dispensings: [], returns: [] });
    return 'Order masuk daftar kerja ' + (type === 'lab' ? 'laboratorium' : 'radiologi') + '.';
  }
  const order = find(subject.orders, input.item);
  check(order, 'Order tidak ditemukan.', 404);
  if (action === 'result') {
    check(user.role === order.type && order.status === 'Menunggu', 'Order tidak ditugaskan ke unit Anda atau sudah memiliki hasil.', 403);
    const at = timestamp(input, now, order.at);
    order.result = { text: value(input, 'text', 'hasil pemeriksaan'), ...stamp(user, at, now) };
    order.charge = priceSnapshot(state, findItem(state, order.item)?.tariff, at);
    order.status = 'Hasil tersedia';
    return 'Hasil dicatat pada episode pemesan.';
  }
  if (action === 'reviewResult') {
    check(order.result && !order.review, 'Hasil belum tersedia atau sudah ditinjau.', 409);
    order.review = { text: value(input, 'text', 'tindak lanjut'), ...stamp(user, now) };
    return 'Tinjauan hasil disimpan.';
  }
  check(order.type === 'medication', 'Order ini bukan resep.', 409);
  const item = findItem(state, order.item);
  order.dispensings ??= [];
  order.returns ??= [];
  if (action === 'returnMedication') {
    check(item, 'Resep lama belum terhubung ke master obat sehingga retur stok tidak dapat dicatat.', 409);
    const qty = intValue(input, 'qty', 'Jumlah retur', 1, 500);
    const returnable = netDispensed(order) - (order.purpose === 'Selama dirawat' ? givenQty(order) : 0);
    check(qty <= returnable, 'Jumlah retur melebihi obat yang diserahkan dan belum diberikan (sisa ' + returnable + ').', 409);
    order.returns.push({ id: uid('RTR'), qty, text: value(input, 'text', 'alasan retur', 500), ...stamp(user, now) });
    moveStock(state, item, qty, order.purpose === 'Resep kunjungan' ? 'Retur resep kunjungan' : 'Retur dari bangsal', subject.id + ':' + order.id, user, now);
    if (netDispensed(order) === 0) order.status = 'Diretur';
    return 'Retur ' + qty + ' ' + item.unit + ' dicatat. Stok bertambah.';
  }
  if (action === 'correctAdministration') {
    const row = find(order.administrations, input.administration);
    check(row && effectiveAdministration(row).status === 'Diberikan', 'Pilih realisasi pemberian yang akan dikoreksi.', 404);
    const qty = intValue(input, 'qty', 'Jumlah setelah koreksi', 0, 50);
    const current = effectiveAdministration(row).qty ?? 0;
    check(qty !== current, 'Jumlah koreksi sama dengan jumlah tercatat.', 409);
    check(qty - current <= netDispensed(order) - givenQty(order), 'Jumlah koreksi melebihi obat yang sudah diserahkan farmasi.', 409);
    (row.corrections ??= []).push({ qty, status: qty > 0 ? 'Diberikan' : 'Tidak diberikan', reason: value(input, 'text', 'alasan koreksi', 500), ...stamp(user, now) });
    return 'Koreksi pemberian tersimpan. Catatan asal tetap dapat dibaca.';
  }
  check(!order.stop, 'Resep sudah dihentikan.', 409);
  if (action === 'stopMedication') {
    order.stop = { text: value(input, 'text', 'alasan penghentian'), ...stamp(user, now) };
    order.status = 'Dihentikan';
    return 'Resep dihentikan. Riwayat pemberian dipertahankan.';
  }
  if (action === 'verifyOrder') {
    check(!order.verification, 'Resep sudah diverifikasi.', 409);
    order.verification = { text: typeof input.text === 'string' ? input.text.trim().slice(0, 500) : '', ...stamp(user, now) };
    order.status = 'Diverifikasi';
    return 'Resep diverifikasi. Lanjutkan penyiapan dan penyerahan.';
  }
  if (action === 'dispense') {
    check(item, 'Resep lama belum terhubung ke master obat. Minta dokter membuat resep dari master.', 409);
    check(order.verification, 'Verifikasi resep sebelum menyerahkan obat.', 409);
    const qty = intValue(input, 'qty', 'Jumlah diserahkan', 1, 500);
    const already = netDispensed(order);
    check(already + qty <= order.requestedQty, 'Jumlah melebihi resep: diminta ' + order.requestedQty + ', sudah diserahkan ' + already + '.', 409);
    const entry = { id: uid('DSP'), qty, text: typeof input.text === 'string' ? input.text.trim().slice(0, 500) : '', ...stamp(user, now) };
    if (['Resep pulang', 'Resep kunjungan'].includes(order.purpose)) entry.charge = priceSnapshot(state, item.tariff, now);
    moveStock(state, item, -qty, 'Penyerahan resep', subject.id + ':' + order.id, user, now);
    order.dispensings.push(entry);
    order.status = already + qty >= order.requestedQty ? 'Diserahkan' : 'Diserahkan sebagian';
    return 'Penyerahan ' + qty + ' ' + item.unit + ' dicatat.' + (order.purpose === 'Selama dirawat' ? ' Pemberian di bangsal masih terbuka.' : '');
  }
  check(order.purpose === 'Selama dirawat' && netDispensed(order) > 0, 'Pilih resep bangsal yang sudah diserahkan farmasi.', 409);
  const slot = value(input, 'slot', 'jadwal pemberian', 120);
  const key = slotKey(slot);
  check(key, 'Isi jadwal pemberian dengan huruf atau angka.');
  check(!order.administrations.some(row => (row.slotKey ?? slotKey(row.slot)) === key && row.status !== 'Ditunda'),
    'Dosis pada jadwal tersebut sudah memiliki realisasi final. Buka riwayat pemberian sebelum mencatat ulang.', 409);
  const status = choice(input, 'status', ['Diberikan', 'Ditunda', 'Ditolak', 'Tidak diberikan'], 'status pemberian');
  const at = timestamp(input, now, order.dispensings[0]?.at ?? order.dispensing?.at);
  const entry = { id: uid('MAR'), slot, slotKey: key, status, qty: 0, ...stamp(user, at, now) };
  if (status === 'Diberikan') {
    check(subject.allergyCheck, 'Status alergi pasien belum dicatat. Catat status alergi sebelum memberikan obat.', 409);
    check(input.verified === 'on', 'Konfirmasi verifikasi identitas pasien dan resep di samping tempat tidur.');
    entry.qty = intValue(input, 'qty', 'Jumlah diberikan', 1, 50);
    const available = netDispensed(order) - givenQty(order);
    check(entry.qty <= available, 'Jumlah melebihi obat yang sudah diserahkan dan belum diberikan (sisa ' + available + ').', 409);
    entry.text = 'Identitas dan resep diverifikasi di samping tempat tidur. Status alergi tercatat: ' + subject.allergy + '.';
    entry.charge = priceSnapshot(state, item?.tariff, at);
  } else entry.text = value(input, 'text', 'alasan pengecualian');
  order.administrations.push(entry);
  return 'Realisasi pemberian dicatat pada eMAR.';
}

function masterCommand(state, action, input, user, now) {
  if (action === 'bedStatus') {
    const bed = identifyBed(state, input.bed);
    check(!occupancy(state, bed), 'Bed masih terisi dan tidak dapat diubah.', 409);
    const next = choice(input, 'status', user.role === 'admin' ? ['ready', 'cleaning', 'inactive'] : ['ready', 'cleaning'], 'status bed');
    check(next === 'inactive' || find(state.rooms, bed.room)?.active !== false,
      'Aktifkan ruangan terlebih dahulu sebelum mengubah bed menjadi operasional.', 409);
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
    const tariff = typeof input.tariff === 'string' && input.tariff ? input.tariff : null;
    check(!tariff || (state.tariffs ?? []).some(item => item.code === tariff && item.category === 'kamar'), 'Pilih tarif kamar yang terdaftar.');
    state.rooms.push({
      id, name: value(input, 'name', 'nama ruang', 100),
      group: typeof input.group === 'string' ? input.group.trim().slice(0, 80) : '',
      block: value(input, 'block', 'blok', 20),
      floor: value(input, 'floor', 'lantai', 20),
      className: value(input, 'className', 'kelas', 40),
      tariff,
      picDoctor: null, picNurse: null, supportTeam: [], active: true,
    });
    return 'Ruang ditambahkan ke master fasilitas.' + (tariff ? '' : ' Tarif kamar belum ditetapkan.');
  }
  if (action === 'saveRoom') {
    const id = value(input, 'id', 'kode ruang', 16).toUpperCase();
    check(/^[A-Z0-9-]+$/.test(id), 'Kode ruang hanya berisi huruf, angka, dan tanda hubung.');
    const existing = find(state.rooms, id);
    const createMode = input.mode === 'create' || (!existing && input.mode !== 'edit');
    if (createMode) check(!existing, 'Kode ruang ' + id + ' sudah terdaftar.', 409);
    else check(existing, 'Ruangan tidak ditemukan.', 404);
    const name = value(input, 'name', 'nama ruangan', 100);
    const group = typeof input.group === 'string' ? input.group.trim().slice(0, 80) : '';
    const block = typeof input.block === 'string' && input.block.trim() ? input.block.trim().slice(0, 20) : '-';
    const floor = typeof input.floor === 'string' && input.floor.trim() ? input.floor.trim().slice(0, 20) : '-';
    const className = typeof input.className === 'string' && input.className.trim() ? input.className.trim().slice(0, 40) : 'Umum';
    const tariff = typeof input.tariff === 'string' && input.tariff.trim() ? input.tariff.trim() : null;
    check(!tariff || (state.tariffs ?? []).some(item => item.code === tariff && item.category === 'kamar'), 'Pilih tarif kamar yang terdaftar.');
    const picDoctor = typeof input.picDoctor === 'string' && input.picDoctor.trim() ? input.picDoctor.trim() : null;
    check(!picDoctor || users.some(item => item.id === picDoctor && item.role === 'doctor' && item.facility === state.facility), 'Pilih dokter penanggung jawab yang terdaftar.');
    const picNurse = typeof input.picNurse === 'string' && input.picNurse.trim() ? input.picNurse.trim() : null;
    check(!picNurse || users.some(item => item.id === picNurse && item.role === 'nurse' && item.facility === state.facility), 'Pilih perawat penanggung jawab yang terdaftar.');
    const rawTeam = Array.isArray(input.supportTeam) ? input.supportTeam
      : (typeof input.supportTeam === 'string' && input.supportTeam.trim() ? input.supportTeam.split(',').map(s => s.trim()).filter(Boolean) : []);
    const supportTeam = [...new Set(rawTeam)];
    check(supportTeam.every(uid => users.some(item => item.id === uid && item.facility === state.facility)), 'Pilih anggota tim pendukung yang terdaftar.');
    const active = input.active === undefined ? true : (input.active === true || input.active === 'true' || input.active === 'active');
    const existingBeds = state.beds.filter(bed => bed.room === id);
    if (!active && existingBeds.some(bed => occupancy(state, bed))) {
      throw new RequestError(409, 'Ruangan masih memiliki bed terisi dan tidak dapat dinonaktifkan.');
    }
    const rawBeds = Array.isArray(input.beds) ? input.beds : [];
    const seenSuffixes = new Set();
    const plannedUpdates = [];
    const plannedAdds = [];
    for (const row of rawBeds) {
      const bedObj = row && typeof row === 'object' ? row : {};
      const existingBed = bedObj.id ? existingBeds.find(item => item.id === bedObj.id) : null;
      const requestedStatus = bedObj.status ?? 'ready';
      if (existingBed) {
        if (occupancy(state, existingBed)) {
          check(!bedObj.status || bedObj.status === 'occupied', 'Bed ' + existingBed.id + ' masih terisi dan statusnya tidak dapat diubah.', 409);
        } else {
          check(['ready', 'cleaning', 'inactive'].includes(requestedStatus), 'Pilih status bed yang valid.');
          const nextStatus = active ? requestedStatus : 'inactive';
          if (nextStatus !== existingBed.status) {
            plannedUpdates.push({ bed: existingBed, nextStatus, reason: typeof bedObj.reason === 'string' && bedObj.reason.trim() ? bedObj.reason.trim().slice(0, 500) : 'Perubahan parameter ruangan' });
          }
        }
      } else {
        const suffix = value({ suffix: bedObj.suffix ?? '' }, 'suffix', 'kode atau nomor bed', 8).toUpperCase();
        check(/^[A-Z0-9]+$/.test(suffix), 'Kode bed hanya berisi huruf dan angka.');
        check(!seenSuffixes.has(suffix), 'Nomor bed ' + suffix + ' duplikat pada ruangan ini.');
        seenSuffixes.add(suffix);
        const bedId = id + '-' + suffix;
        check(!find(state.beds, bedId), 'Bed ' + bedId + ' sudah terdaftar.', 409);
        check(['ready', 'cleaning', 'inactive'].includes(requestedStatus), 'Pilih status awal bed yang valid.');
        const nextStatus = active ? requestedStatus : 'inactive';
        plannedAdds.push({ id: bedId, room: id, status: nextStatus, capacity: [{ at: now, active: nextStatus !== 'inactive' }] });
      }
    }
    if (!active) {
      for (const bed of existingBeds) {
        if (!occupancy(state, bed) && bed.status !== 'inactive' && !plannedUpdates.some(u => u.bed === bed)) {
          plannedUpdates.push({ bed, nextStatus: 'inactive', reason: 'Ruangan dinonaktifkan' });
        }
      }
    }
    const payload = { id, name, group, block, floor, className, tariff, picDoctor, picNurse, supportTeam, active };
    if (createMode) {
      state.rooms.push(payload);
    } else {
      if ((existing.tariff ?? null) !== tariff) {
        (existing.tariffHistory ??= [{ at: null, code: existing.tariff ?? null }]).push({ at: now, code: tariff });
      }
      Object.assign(existing, payload);
    }
    for (const { bed, nextStatus, reason } of plannedUpdates) {
      const capacityChange = (bed.status === 'inactive') !== (nextStatus === 'inactive');
      if (capacityChange) {
        bed.capacity ??= [{ at: '2026-11-01T00:00:00+07:00', active: bed.status !== 'inactive' }];
        bed.capacity.push({ at: now, active: nextStatus !== 'inactive' });
      }
      bed.history ??= [];
      bed.history.push({ from: bed.status, to: nextStatus, reason, ...stamp(user, now) });
      bed.status = nextStatus;
    }
    for (const newBed of plannedAdds) state.beds.push(newBed);
    return createMode ? 'Parameter ruangan dan bed berhasil ditambahkan.' : 'Parameter ruangan berhasil diperbarui.';
  }
  if (action === 'tariffSave') {
    const code = value(input, 'code', 'kode tarif', 30).toUpperCase();
    check(/^[A-Z0-9-]+$/.test(code), 'Kode tarif hanya berisi huruf, angka, dan tanda hubung.');
    const category = choice(input, 'category', Object.keys(tariffCategories), 'kategori');
    const price = intValue(input, 'price', 'Nominal tarif (rupiah)', 0, 100_000_000);
    const validFrom = value(input, 'validFrom', 'awal berlaku', 40);
    check(Number.isFinite(Date.parse(validFrom)), 'Isi awal berlaku yang valid.');
    const from = new Date(validFrom).toISOString();
    state.tariffs ??= [];
    const latest = state.tariffs.filter(item => item.code === code).sort((a, b) => Date.parse(b.validFrom) - Date.parse(a.validFrom))[0];
    check(!latest || Date.parse(from) > Date.parse(latest.validFrom), 'Versi baru harus berlaku setelah versi sebelumnya (' + latest?.validFrom + ').', 409);
    // Versi lama tidak diubah nominalnya; hanya ditutup masa berlakunya agar transaksi lama tetap memakai harga lamanya.
    if (latest && (!latest.validTo || Date.parse(latest.validTo) > Date.parse(from))) latest.validTo = from;
    state.tariffs.push({ id: 'TRF-' + String(state.tariffs.length + 1).padStart(4, '0'), code, name: value(input, 'name', 'nama item', 120), category,
      unit: value(input, 'unit', 'satuan', 30), price, validFrom: from, validTo: null, active: true, author: user.id, recordedAt: now, previous: latest?.id ?? null });
    return latest ? 'Versi baru tarif ' + code + ' tersimpan. Versi sebelumnya tetap dipakai untuk transaksi pada masa berlakunya.' : 'Tarif ' + code + ' ditambahkan ke master.';
  }
  if (action === 'tariffToggle') {
    const tariff = (state.tariffs ?? []).find(item => item.id === input.item);
    check(tariff, 'Tarif tidak ditemukan.', 404);
    tariff.active = !tariff.active;
    (tariff.history ??= []).push({ active: tariff.active, reason: value(input, 'reason', 'alasan perubahan status', 300), ...stamp(user, now) });
    return 'Tarif ' + tariff.code + (tariff.active ? ' diaktifkan.' : ' dinonaktifkan.');
  }
  if (action === 'stockIn') {
    const item = catalogItem(state, input.item, ['obat', 'bmhp'], 'barang');
    const qty = intValue(input, 'qty', 'Jumlah penerimaan', 1, 10_000);
    moveStock(state, item, qty, 'Penerimaan: ' + value(input, 'text', 'keterangan penerimaan', 200), null, user, now);
    return 'Stok ' + item.name + ' bertambah ' + qty + ' ' + item.unit + '.';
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
    case 'amend': return clinicalNote(state, episode, input, user, now, action === 'amend');
    case 'allergy': {
      const status = choice(input, 'status', ['Tidak ada alergi', 'Ada alergi'], 'status alergi');
      const detail = status === 'Ada alergi' ? value(input, 'text', 'zat dan reaksi alergi', 500) : '';
      const at = timestamp(input, now, episode.admittedAt);
      episode.allergyCheck = { status, detail, ...stamp(user, at, now) };
      (episode.allergyHistory ??= []).push(episode.allergyCheck);
      episode.allergy = status === 'Ada alergi' ? 'Alergi: ' + detail : status;
      return 'Status alergi dicatat bersama pencatat dan waktu.';
    }
    case 'action':
      recordAction(state, episode, input, user, now);
      return 'Tindakan dicatat sebagai sumber biaya.';
    case 'useSupply': {
      const entry = recordSupply(state, episode, input, user, now);
      const item = findItem(state, entry.item);
      return 'Pemakaian ' + entry.qty + ' ' + item.unit + ' ' + item.name + ' dicatat. Stok berkurang.';
    }
    case 'instruction':
    case 'changeTask':
    case 'performTask': return taskCommand(state, action, episode, input, user, now);
    case 'order':
    case 'result':
    case 'reviewResult':
    case 'dispense':
    case 'stopMedication':
    case 'verifyOrder':
    case 'returnMedication':
    case 'correctAdministration':
    case 'administer': return orderCommand(state, action, episode, input, user, now);
    case 'billVerify':
    case 'billFinalize':
    case 'billCorrect':
    case 'billPay': return billCommand(state, action, episode, input, user, now, { check, value });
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
        if (outcome === 'Rujuk RS') {
          plan.condition = value(input, 'condition', 'kondisi pasien saat dirujuk', 1000);
          plan.urgent = input.urgent === 'on';
        }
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
    case 'discharge': {
      const place = activePlace(episode);
      check(['care', 'plan'].includes(episode.status) && place, 'Pasien tidak berada dalam perawatan aktif di bed.', 409);
      const floor = latestCareEvent(episode);
      check(!input.at || minute(input.at) >= minute(floor),
        'Waktu keluar mendahului pelayanan yang sudah tercatat (' + new Date(floor).toISOString() + '). Periksa waktu keluar atau koreksi catatan terkait.', 409);
      const at = timestamp(input, now, floor);
      const noteText = typeof input.text === 'string' && input.text.trim()
        ? input.text.trim().slice(0, 2500)
        : 'Pasien dipulangkan dan tagihan diteruskan ke kasir.';
      if (!episode.plan || episode.plan.outcome === 'Lanjut rawat') {
        const plan = { outcome: 'Pulang', resume: noteText, education: 'Kontrol sesuai anjuran.', ...stamp(user, at, now) };
        episode.plans ??= episode.plan ? [{ ...episode.plan, version: 1 }] : [];
        plan.version = episode.plans.length + 1;
        episode.plans.push(plan);
        episode.plan = plan;
      }
      release(state, place, at);
      episode.exit = { ...stamp(user, at, now), text: noteText };
      episode.status = 'closed';
      if (input.simulateBillingFailure === 'on' || input.simulateBillingFailure === true) {
        const previous = state.billing[episode.id];
        state.billing[episode.id] = {
          items: previous?.items ?? {},
          at: now,
          by: user.id,
          queued: false,
          billNumber: state.bills?.[episode.id]?.billNumber ?? previous?.billNumber ?? ('TAG-' + episode.id),
          queueNumber: previous?.queueNumber ?? null,
          status: 'Gagal dikirim',
          error: 'Gagal meneruskan tagihan ke kasir (simulasi gangguan pengiriman). Coba kirim ulang dengan aman.',
          failedAt: now,
          sends: previous?.sends ?? 0,
          firstAt: previous?.firstAt ?? null,
        };
        return 'Pasien dipulangkan dan bed masuk pembersihan, tetapi pengiriman tagihan ke kasir gagal. Silakan coba kirim ulang.';
      }
      const count = simulatedCashier(state, episode, user, now);
      return 'Pasien dipulangkan (' + state.billing[episode.id].queueNumber + ') dan ' + count + ' rincian diteruskan ke antrean kasir.';
    }
    case 'billing': {
      check(episode.status === 'closed', 'Rincian dikirim ke kasir setelah keluar aktual tercatat. Periode kamar aktif belum memiliki durasi akhir.', 409);
      if (state.billing[episode.id]?.queued && (input.simulateBillingFailure === 'on' || input.simulateBillingFailure === true)) {
        return 'Tagihan sudah masuk antrean kasir (' + state.billing[episode.id].queueNumber + ').';
      }
      if (input.simulateBillingFailure === 'on' || input.simulateBillingFailure === true) {
        const previous = state.billing[episode.id];
        state.billing[episode.id] = {
          items: previous?.items ?? {},
          at: now,
          by: user.id,
          queued: false,
          billNumber: state.bills?.[episode.id]?.billNumber ?? previous?.billNumber ?? ('TAG-' + episode.id),
          queueNumber: previous?.queueNumber ?? null,
          status: 'Gagal dikirim',
          error: 'Gagal meneruskan tagihan ke kasir (simulasi gangguan pengiriman). Coba kirim ulang dengan aman.',
          failedAt: now,
          sends: previous?.sends ?? 0,
          firstAt: previous?.firstAt ?? null,
        };
        return 'Pengiriman tagihan ke kasir gagal. Silakan coba kirim ulang.';
      }
      const count = simulatedCashier(state, episode, user, now);
      return count + ' sumber dikirim ke antrean kasir (' + state.billing[episode.id].queueNumber + ').';
    }
    case 'integrate': {
      const target = choice(input, 'target', ['SATUSEHAT', 'BPJS'], 'layanan simulasi');
      simulatedIntegration(state, episode, target, value(input, 'requestId', 'referensi kiriman', 100), input.ambiguous === 'on', now);
      return 'Status pengiriman simulasi tersedia di daftar integrasi.';
    }
    default: throw new RequestError(404, 'Aksi tidak ditemukan.');
  }
}

const intake = { createPatient, registerVisit, admit };
const visitActions = ['visitExam', 'visitOrder', 'visitAction', 'visitDecision', 'result', 'reviewResult', ...visitPrescriptionActions];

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
  } else if (input.visit && visitActions.includes(action)) {
    const visit = find(state.visits ?? [], input.visit);
    check(visit, 'Kunjungan tidak ditemukan.', 404);
    result = visitCommand(state, action, visit, input, user, now);
  } else if (['bedStatus', 'addBed', 'addRoom', 'saveRoom', 'config', 'tariffSave', 'tariffToggle', 'stockIn'].includes(action)) {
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
    const allowedWhenClosed = ['amend', 'result', 'reviewResult', 'verifyOrder', 'dispense', 'returnMedication', 'billing', 'integrate',
      'billVerify', 'billFinalize', 'billCorrect', 'billPay'];
    check(activeEpisode(episode) || allowedWhenClosed.includes(action), 'Episode sudah ditutup.', 409);
    const allowedWhenWaiting = ['assign', 'team', 'integrate'];
    check(episode.status !== 'waiting' || allowedWhenWaiting.includes(action), 'Terima pasien sebelum mencatat pelayanan.', 409);
    result = { message: episodeCommand(state, action, episode, input, user, now), episode: episode.id };
    if (action === 'discharge' || action === 'billing') {
      const b = state.billing?.[episode.id];
      result.billingStatus = b?.status ?? null;
      result.billingQueued = Boolean(b?.queued);
      result.billNumber = b?.billNumber ?? ('TAG-' + episode.id);
      result.queueNumber = b?.queueNumber ?? null;
    }
  }
  state.audit.unshift({ id: uid('AUD'), action, actor: user.id, episode: result.episode ?? null, subject: input.item ?? input.bed ?? input.id ?? result.visit ?? result.rm ?? null, at: now });
  if (attempt) {
    state.requests[attempt] = { action, result, at: now };
    const keys = Object.keys(state.requests).filter(key => !['admit', 'discharge'].includes(state.requests[key].action));
    for (const stale of keys.slice(0, Math.max(0, keys.length - 500))) delete state.requests[stale];
  }
  return result;
}

export function listPublicUsers() {
  return users.filter(user => user.facility === FACILITY);
}

export function snapshot(state, user, now = new Date().toISOString()) {
  check(user.facility === state.facility, 'Akun tidak memiliki akses ke fasilitas ini.', 403);
  const canReadVisitDecision = ['loket', 'admin', 'doctor', 'nurse', 'manager'].includes(user.role);
  const episodes = state.episodes.filter(episode => {
    if (user.role === 'doctor') return assigned(episode, user);
    if (['pharmacy', 'lab', 'radiology'].includes(user.role)) return episode.orders.some(order => order.type === (user.role === 'pharmacy' ? 'medication' : user.role));
    return true;
  }).map(episode => {
    const patient = state.patients.find(item => item.rm === episode.rm);
    const place = activePlace(episode);
    const last = place ?? episode.placements.at(-1);
    const room = find(state.rooms, last ? identifyBed(state, last.bed).room : episode.target);
    const visit = (state.visits ?? []).find(item => item.id === episode.visit);
    const summary = {
      id: episode.id, registration: episode.registration, rm: patient.rm, name: patient.name, birth: patient.birth, gender: patient.gender,
      source: episode.source, origin: episode.origin, payer: episode.payer, admittedAt: episode.admittedAt,
      bed: place?.bed ?? null, lastBed: last?.bed ?? null, room: room.id, roomName: room.name, block: room.block, floor: room.floor,
      roomRecommendation: canReadVisitDecision ? visit?.decision?.roomRecommendation ?? null : null,
      status: episode.status, statusLabel: labels[episode.status], doctors: episode.doctors, nurse: episode.nurse,
    };
    // Admin membaca semuanya (klinis dan biaya). Hak tulis tetap ditentukan peran di server, bukan oleh tampilan ini.
    const billing = () => {
      return {
        bill: episodeBill(state, episode, now), billing: state.billing[episode.id] ?? null,
        visitCharges: visit ? { visit: visit.id, unit: visit.poli || 'IGD', lines: visitLines(state, visit) } : null,
      };
    };
    if (user.role === 'admin') return { ...summary, ...episode, supplies: episode.supplies ?? [], room: room.id, details: true, ...billing() };
    if (clinical.includes(user.role)) return { ...summary, ...episode, supplies: episode.supplies ?? [], room: room.id, details: true, ...billing() };
    if (user.role === 'cashier') return {
      ...summary, ...billing(), exit: episode.exit ? { at: episode.exit.at } : null,
      plan: episode.plan ? { outcome: episode.plan.outcome, destination: episode.plan.destination } : null,
    };
    if (['pharmacy', 'lab', 'radiology'].includes(user.role)) return {
      ...summary, allergy: user.role === 'pharmacy' ? episode.allergy : undefined,
      orders: episode.orders.filter(order => order.type === (user.role === 'pharmacy' ? 'medication' : user.role))
        .map(({ administrations, ...order }) => ({ ...order, netDispensed: Number.isFinite(netDispensed(order)) ? netDispensed(order) : null, given: givenQty({ administrations }) })),
    };
    return summary;
  });
  const beds = state.beds.map(({ capacity, ...bed }) => {
    const episode = occupancy(state, bed);
    const canSee = episode && episodes.some(item => item.id === episode.id) && !['pharmacy', 'lab', 'radiology'].includes(user.role);
    return { ...bed, status: episode ? 'occupied' : bed.status, episode: canSee ? episode.id : null };
  });
  const visitOrderType = { lab: 'lab', radiology: 'radiology', pharmacy: 'medication' }[user.role];
  const visitScope = canReadVisitDecision || visitOrderType;
  const visits = visitScope ? (state.visits ?? []).filter(visit => !visitOrderType || (visit.orders ?? []).some(order => order.type === visitOrderType)).map(visit => {
    const patient = state.patients.find(item => item.rm === visit.rm);
    if (user.role === 'pharmacy') return {
      id: visit.id, rm: visit.rm, name: patient?.name, unit: visit.unit, poli: visit.poli, at: visit.at,
      orders: visit.orders.filter(order => order.type === visitOrderType),
    };
    const phase = visitPhase(visit);
    const base = {
      id: visit.id, rm: visit.rm, name: patient?.name, birth: patient?.birth, gender: patient?.gender, unit: visit.unit, poli: visit.poli,
      unitName: visitUnit(visit), payer: visit.payer, reason: visit.reason, at: visit.at, status: visit.status, phase, statusLabel: visitLabels[phase],
      episode: visit.episode, doctor: visit.doctor ?? null,
      admissionDiagnosis: registered.includes(user.role) ? visit.notes?.at(-1)?.diagnosis ?? '' : undefined,
    };
    if (visitOrderType) return { ...base, orders: visit.orders.filter(order => order.type === visitOrderType) };
    return {
      ...base, decision: visit.decision, revisions: (visit.decisions ?? []).length, referral: visit.referral ?? null,
      notes: ['doctor', 'nurse', 'admin'].includes(user.role) ? visit.notes ?? [] : [], orders: visit.orders ?? [], actions: visit.actions ?? [],
      serves: servesVisit(state, visit, user),
      charges: ['admin', 'doctor', 'loket'].includes(user.role) ? visitLines(state, visit) : [],
    };
  }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)) : [];
  const billingRoles = ['admin', 'cashier', 'manager'].includes(user.role);
  const stockRoles = ['admin', 'pharmacy', 'nurse', 'manager'].includes(user.role);
  const registeredPatients = registered.includes(user.role)
    ? state.patients.map(patient => ({
      rm: patient.rm,
      name: patient.name,
      birth: patient.birth,
      gender: patient.gender,
      hasBpjs: Boolean(patient.bpjs),
      activeEpisode: activeEpisodeOf(state, patient.rm)?.id ?? null,
      activeVisit: (state.visits ?? []).find(visit => visit.rm === patient.rm && openVisit.includes(visit.status))?.id ?? null,
    }))
    : [];
  const roomPendingBills = ['admin', 'manager', 'nurse', 'doctor', 'loket', 'cashier'].includes(user.role)
    ? Object.fromEntries(state.rooms.map(room => {
      const pending = state.episodes.filter(ep => {
        if (ep.status !== 'closed') return false;
        const last = ep.placements.at(-1);
        const epRoom = last ? identifyBed(state, last.bed).room : ep.target;
        if (epRoom !== room.id) return false;
        const rec = state.bills?.[ep.id];
        const entry = state.billing?.[ep.id];
        return (entry?.queued ?? Boolean(entry || rec)) && rec?.status !== 'final';
      }).length;
      return [room.id, pending];
    }))
    : {};
  return {
    user, users: listPublicUsers(), roles, episodes, rooms: state.rooms, beds, settings: state.settings, now, visits, poli: poliList,
    unitDoctors: state.settings.unitDoctors ?? defaultUnitDoctors,
    registeredPatients,
    roomPendingBills,
    items: state.items ?? [], services: (state.items ?? []).filter(item => item.kind === 'tindakan'),
    tariffs: billingRoles ? state.tariffs ?? [] : (user.role === 'nurse' ? (state.tariffs ?? []).filter(t => t.category === 'kamar') : []),
    tariffCategories,
    stock: stockRoles ? state.stock ?? {} : {}, stockLedger: ['admin', 'pharmacy'].includes(user.role) ? (state.stockLedger ?? []).slice(0, 60) : [],
    indicators: ['admin', 'manager'].includes(user.role) ? inpatientIndicators(state, now) : null,
    audit: user.role === 'admin' ? state.audit : [],
    integrations: user.role === 'admin' ? state.integrations : [],
  };
}

// Keterisian saat ini dan BOR periode adalah dua indikator berbeda. BOR hanya dihitung bila riwayat data mencakup seluruh periode.
export function inpatientIndicators(state, now) {
  const operational = state.beds.filter(bed => bed.status !== 'inactive').length;
  const occupied = state.beds.filter(bed => occupancy(state, bed)).length;
  const since = state.dataStart ? Date.parse(state.dataStart) : null;
  const bor = [7, 3].map(days => {
    const start = Date.parse(now) - days * 86_400_000;
    if (!since || since > start) {
      return { days, percent: null, reason: since ? 'Riwayat data rawat inap baru ' + Math.floor((Date.parse(now) - since) / 86_400_000) + ' hari; perlu ' + days + ' hari penuh.'
        : 'Awal riwayat data belum tercatat.' };
    }
    const rows = occupancyReportRows(state, start, Date.parse(now), Date.parse(now));
    const occupiedHours = rows.reduce((total, row) => total + row.occupied, 0);
    const denominator = rows.reduce((total, row) => total + row.denominator, 0);
    return { days, percent: denominator ? occupiedHours / denominator * 100 : null, occupiedHours, denominator, reason: denominator ? '' : 'Tidak ada jam bed operasional.' };
  });
  return { occupancy: { occupied, operational, percent: operational ? occupied / operational * 100 : null, at: now }, bor, dataStart: state.dataStart ?? null };
}

export function occupancyReport(state, user, start, end) {
  check(user.facility === state.facility && ['admin', 'manager'].includes(user.role), 'Laporan tersedia untuk admin dan pengelola.', 403);
  const low = Date.parse(start);
  const high = Date.parse(end);
  check(Number.isFinite(low) && Number.isFinite(high) && high > low && high - low <= 366 * 86_400_000,
    'Isi periode laporan yang valid, maksimal 366 hari.');
  const cutoff = Math.min(high, Date.now());
  check(cutoff > low, 'Periode laporan belum memiliki waktu pengamatan.');
  return occupancyReportRows(state, low, high, cutoff);
}

function occupancyReportRows(state, low, high, cutoff) {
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

export function monthlyReport(state, user, monthInput, now = new Date().toISOString()) {
  const allowedRoles = ['admin', 'manager', 'cashier', 'nurse', 'doctor', 'loket'];
  check(user.facility === state.facility && allowedRoles.includes(user.role), 'Laporan bulanan tersedia untuk petugas fasilitas ini.', 403);
  const rawMonth = typeof monthInput === 'string' ? monthInput.trim() : '';
  check(!rawMonth || /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth), 'Pilih bulan laporan yang valid (YYYY-MM).');
  const month = rawMonth || todayWib(now).slice(0, 7);
  const [yearNum, monthNum] = month.split('-').map(Number);
  check(yearNum >= 1 && yearNum < 9999, 'Pilih tahun laporan yang valid.');
  const nextMonth = monthNum === 12 ? String(yearNum + 1).padStart(4, '0') + '-01'
    : month.slice(0, 4) + '-' + String(monthNum + 1).padStart(2, '0');
  const periodStart = month + '-01T00:00:00+07:00';
  const periodEnd = nextMonth + '-01T00:00:00+07:00';
  const low = Date.parse(periodStart);
  const high = Date.parse(periodEnd);
  const nowMs = Date.parse(now);
  const isCurrentMonth = nowMs >= low && nowMs < high;
  const isFuture = nowMs <= low;
  const cutoff = Math.min(high, nowMs);
  const effectiveCutoff = cutoff > low ? cutoff : low;
  const dataStartMs = state.dataStart ? Date.parse(state.dataStart) : null;
  const earliestCapacityMs = state.beds.flatMap(b => b.capacity ?? []).reduce((min, item) => {
    const t = Date.parse(item.at);
    return Number.isFinite(t) && t < min ? t : min;
  }, Infinity);
  const canSeeBilling = ['admin', 'manager', 'cashier'].includes(user.role);
  const canTrace = episode => user.role !== 'doctor' || assigned(episode, user);
  const inPeriod = at => Date.parse(at) >= low && Date.parse(at) < effectiveCutoff;
  const occupancyByRoom = new Map(cutoff > low
    ? occupancyReportRows(state, low, high, effectiveCutoff).map(row => [row.roomId, row])
    : []);
  const visibleEpisodes = new Set(state.episodes.filter(canTrace).map(episode => episode.id));

  const bedRoomMap = new Map(state.beds.map(bed => [bed.id, bed.room]));
  const dischargedRoomOf = episode => (episode.placements?.at(-1)?.bed ? bedRoomMap.get(episode.placements.at(-1).bed) : null) ?? episode.target;

  const rooms = state.rooms.map(room => {
    const occupancy = occupancyByRoom.get(room.id);
    const operationalHours = occupancy?.denominator ?? 0;
    const occupiedHours = occupancy?.occupied ?? 0;

    let occupancyStatus = 'ok';
    let occupancyMessage = '';
    let occupancyPercent = operationalHours > 0 ? (occupiedHours / operationalHours) * 100 : null;
    if (isFuture) {
      occupancyStatus = 'future';
      occupancyPercent = null;
      occupancyMessage = 'Periode belum berjalan';
    } else if (dataStartMs > low || (low < earliestCapacityMs && Number.isFinite(earliestCapacityMs)) ||
      state.beds.some(bed => bed.room === room.id && !bed.capacity?.length)) {
      occupancyStatus = 'unavailable';
      occupancyPercent = null;
      occupancyMessage = 'Data historis belum tersedia';
    } else if (operationalHours <= 0) {
      occupancyStatus = 'no_capacity';
      occupancyMessage = 'Kapasitas belum tersedia';
    }
    if (occupancy?.anomalies.length && occupancyStatus !== 'future') {
      occupancyStatus = 'unavailable';
      occupancyPercent = null;
      occupancyMessage = 'Data historis belum tersedia';
    }

    const admissions = state.episodes.filter(ep => ep.target === room.id && inPeriod(ep.admittedAt));
    const endedInRoom = state.episodes.filter(ep => dischargedRoomOf(ep) === room.id);
    const discharges = endedInRoom.filter(ep => inPeriod(ep.exit?.at));

    let billedTotal = null;
    let paidTotal = null;
    let billsCount = 0;
    let unpricedBillsCount = 0;
    let paymentsCount = 0;
    let incompleteItemsCount = 0;
    if (canSeeBilling) {
      for (const ep of endedInRoom) {
        const entry = state.billing?.[ep.id];
        const record = state.bills?.[ep.id];
        if (entry && entry.queued !== false && inPeriod(entry.firstAt ?? entry.at)) {
          const lines = Object.values(entry.items ?? {});
          const sentTotal = Object.hasOwn(entry, 'firstTotal') ? entry.firstTotal
            : lines.reduce((total, line) => total + (line.subtotal ?? 0), 0);
          if (sentTotal === null) unpricedBillsCount++;
          else billedTotal = (billedTotal ?? 0) + sentTotal;
          incompleteItemsCount += lines.filter(line => line.needsConfig).length;
          billsCount++;
        }
        for (const payment of record?.payments ?? []) {
          if (!inPeriod(payment.at)) continue;
          paidTotal = (paidTotal ?? 0) + payment.amount;
          paymentsCount++;
        }
      }
    }

    return {
      roomId: room.id,
      roomName: room.name,
      group: room.group ?? '',
      active: room.active !== false,
      occupiedHours,
      occupiedBedDays: occupiedHours / 24,
      operationalHours,
      operationalBedDays: operationalHours / 24,
      occupancyPercent,
      occupancyStatus,
      occupancyMessage,
      admissionsCount: admissions.length,
      dischargesCount: discharges.length,
      admissionIds: admissions.filter(canTrace).map(ep => ep.id),
      dischargeIds: discharges.filter(canTrace).map(ep => ep.id),
      occupancyEpisodes: (occupancy?.breakdown ?? []).filter(item => visibleEpisodes.has(item.episode))
        .map(item => ({ ...item, bedDays: item.hours / 24 })),
      billedTotal,
      paidTotal,
      billsCount,
      unpricedBillsCount,
      paymentsCount,
      incompleteItemsCount,
    };
  });

  return {
    month,
    periodStart,
    periodEnd,
    cutoff: cutoff > low ? new Date(effectiveCutoff).toISOString() : null,
    isCurrentMonth,
    isFuture,
    dataStart: state.dataStart ?? null,
    canSeeBilling,
    formula: 'Okupansi bulanan = Total hari-bed terisi ÷ Total hari-bed operasional × 100%',
    rooms,
  };
}
