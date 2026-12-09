import { randomUUID } from 'node:crypto';
import { FACILITY, roles, services, users } from './master.js';
import { simulatedCashier, simulatedIntegration, sourceCharges } from './adapters.js';

const uid = prefix => prefix + '-' + randomUUID().slice(0, 12);
const labels = { waiting: 'Menunggu', care: 'Dirawat', plan: 'Rencana keluar', closed: 'Selesai' };
const registered = ['loket', 'admin'];
const clinical = ['nurse', 'doctor'];
const permissions = {
  register: registered, assign: ['nurse'], transfer: ['nurse'], team: ['nurse'],
  note: clinical, amend: clinical, action: clinical, instruction: ['doctor'],
  changeTask: ['doctor'], performTask: ['nurse'], handover: ['nurse'], acceptHandover: ['nurse'],
  order: ['doctor'], dispense: ['pharmacy'], administer: ['nurse'], stopMedication: ['doctor'],
  result: ['lab', 'radiology'], reviewResult: ['doctor'], plan: ['doctor'], exit: ['nurse', 'doctor'],
  billing: ['cashier'], integrate: ['admin'], reconcile: ['admin'],
  bedStatus: ['nurse', 'admin'], addBed: ['admin'], addRoom: ['admin'], config: ['admin'],
};
const find = (items, id) => items.find(item => item.id === id);
const activePlace = episode => episode.placements.find(place => place.end === null);
const activeEpisode = episode => episode.status !== 'closed';

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function check(condition, message, status = 400) {
  if (!condition) throw new RequestError(status, message);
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

function register(state, input, user, now) {
  const patient = state.patients.find(item => item.rm === input.rm);
  check(patient, 'Pilih pasien dari daftar rekam medis.', 404);
  const duplicate = state.episodes.find(episode => episode.rm === patient.rm && activeEpisode(episode));
  check(!duplicate, 'Pasien sudah punya episode aktif ' + (duplicate?.id ?? '') + '. Buka episode tersebut.', 409);
  const source = choice(input, 'source', ['IGD', 'Langsung', 'Rawat Jalan'], 'asal pasien');
  const origin = source === 'Langsung' ? '' : value(input, 'origin', 'nomor kunjungan asal', 60);
  check(!origin || patient.origins.some(item => item.id === origin && item.source === source),
    'Nomor kunjungan asal harus sesuai dengan pasien dan unit asal.');
  check(!origin || !state.episodes.some(episode => episode.origin === origin), 'Kunjungan asal sudah terhubung ke episode.', 409);
  check(find(state.rooms, input.room), 'Pilih ruang tujuan yang terdaftar.');
  const payer = choice(input, 'payer', ['BPJS', 'Umum', 'Penjamin lainnya'], 'penjamin');
  const reason = value(input, 'text', 'alasan rawat inap');
  const admittedAt = timestamp(input, now);
  const id = 'RI-' + String(state.counter++).padStart(3, '0');
  state.episodes.unshift({
    id, registration: 'REG-' + id, rm: patient.rm, source, origin, target: input.room, payer, reason,
    admittedAt, status: 'waiting', doctors: [], nurse: null, diagnosis: '', allergy: 'Belum diverifikasi',
    placements: [], notes: [], actions: [], tasks: [], orders: [], handovers: [], plan: null, exit: null, author: user.id,
  });
  return { episode: id, message: 'Pendaftaran disimpan. Pasien masuk antrean penerimaan.' };
}

function placement(state, episode, input, user, now, transfer) {
  check(transfer ? ['care', 'plan'].includes(episode.status) : episode.status === 'waiting',
    'Status episode tidak mengizinkan penempatan ini.', 409);
  const bed = identifyBed(state, input.bed);
  check(bed.status === 'ready' && !occupancy(state, bed), 'Bed tujuan sudah tidak tersedia. Pilih bed lain.', 409);
  const old = activePlace(episode);
  const at = timestamp(input, now, old?.start ?? episode.admittedAt);
  check(!state.episodes.some(item => item.placements.some(place => place.bed === bed.id && Date.parse(place.end) > Date.parse(at))),
    'Waktu penempatan bertumpang tindih dengan riwayat bed tujuan. Periksa waktu atau pilih bed lain.', 409);
  const reason = transfer ? value(input, 'text', 'alasan mutasi') : 'Penempatan awal';
  if (old) release(state, old, at);
  episode.placements.push({ id: uid('BED'), bed: bed.id, start: at, end: null, reason, author: user.id });
  if (!transfer) {
    episode.status = 'care';
    episode.nurse = user.id;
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
    if (mode === 'Ubah instruksi') task.title = value(input, 'text', 'instruksi baru');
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
  check(!order.administrations.some(item => item.slot === slot && item.status !== 'Ditunda'), 'Jadwal tersebut sudah ditutup.', 409);
  const status = choice(input, 'status', ['Diberikan', 'Ditunda', 'Ditolak'], 'status pemberian');
  const text = status === 'Diberikan' ? 'Identitas, resep dan alergi diverifikasi.' : value(input, 'text', 'alasan pengecualian');
  if (status === 'Diberikan') check(input.verified === 'on', 'Konfirmasi verifikasi identitas, resep dan alergi pasien.');
  order.administrations.push({ id: uid('MAR'), slot, status, text, ...stamp(user, timestamp(input, now, order.dispensing.at), now) });
  return 'Realisasi pemberian dicatat pada eMAR.';
}

function masterCommand(state, action, input, user, now) {
  if (action === 'bedStatus') {
    const bed = identifyBed(state, input.bed);
    check(!occupancy(state, bed), 'Bed masih terisi dan tidak dapat diubah.', 409);
    const next = choice(input, 'status', user.role === 'admin' ? ['ready', 'cleaning', 'inactive'] : ['ready', 'cleaning'], 'status bed');
    if ((bed.status === 'inactive') !== (next === 'inactive')) {
      bed.capacity ??= [{ at: '2026-11-01T00:00:00+07:00', active: bed.status !== 'inactive' }];
      bed.capacity.push({ at: now, active: next !== 'inactive' });
    }
    bed.status = next;
    return 'Status bed diperbarui.';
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
      episode.plan = plan;
      episode.status = outcome === 'Lanjut rawat' ? 'care' : 'plan';
      return outcome === 'Lanjut rawat' ? 'Pasien tetap dalam perawatan.' : 'Rencana keluar disimpan. Bed masih terisi.';
    }
    case 'exit': {
      const place = activePlace(episode);
      check(episode.status === 'plan' && place, 'Simpan keputusan pulang atau rujuk sebelum mencatat keluar.', 409);
      const at = timestamp(input, now, new Date(Math.max(Date.parse(place.start), Date.parse(episode.plan.at))).toISOString());
      release(state, place, at);
      episode.exit = { ...stamp(user, at, now), text: value(input, 'text', 'catatan serah terima keluar') };
      episode.status = 'closed';
      return 'Episode ditutup. Bed masuk pembersihan.';
    }
    case 'billing': {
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

export function execute(state, user, input, now = new Date().toISOString()) {
  const action = input?.action;
  check(user.facility === state.facility, 'Akun tidak memiliki akses ke fasilitas ini.', 403);
  check(Object.hasOwn(permissions, action) && permissions[action].includes(user.role), 'Peran Anda tidak berwenang melakukan aksi ini.', 403);
  let result;
  if (action === 'register') {
    result = register(state, input, user, now);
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
  state.audit.unshift({ id: uid('AUD'), action, actor: user.id, episode: result.episode ?? null, subject: input.item ?? input.bed ?? input.id ?? null, at: now });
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
    const room = find(state.rooms, place ? identifyBed(state, place.bed).room : episode.target);
    const summary = {
      id: episode.id, registration: episode.registration, rm: patient.rm, name: patient.name, birth: patient.birth, gender: patient.gender,
      source: episode.source, origin: episode.origin, payer: episode.payer, admittedAt: episode.admittedAt,
      bed: place?.bed ?? null, room: room.id, roomName: room.name, block: room.block, floor: room.floor,
      status: episode.status, statusLabel: labels[episode.status], doctors: episode.doctors, nurse: episode.nurse,
    };
    if (clinical.includes(user.role)) return { ...summary, ...episode, details: true };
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
  return {
    user, users: listPublicUsers(), roles, episodes, rooms: state.rooms, beds, settings: state.settings, now,
    patients: registered.includes(user.role) ? state.patients : [],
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
    const operationalHours = bed => {
      const intervals = bed.capacity ?? [{ at: '2026-11-01T00:00:00+07:00', active: bed.status !== 'inactive' }];
      return intervals.reduce((total, interval, index) => {
        if (!interval.active) return total;
        const next = intervals[index + 1]?.at;
        const start = Math.max(low, Date.parse(interval.at));
        const end = Math.min(cutoff, next ? Date.parse(next) : cutoff);
        return total + Math.max(0, end - start) / 3_600_000;
      }, 0);
    };
    const denominator = beds.reduce((total, bed) => total + operationalHours(bed), 0);
    const breakdown = state.episodes.flatMap(episode => episode.placements
      .filter(place => beds.some(bed => bed.id === place.bed))
      .map(place => ({
        episode: episode.id, bed: place.bed,
        hours: Math.max(0, Math.min(place.end ? Date.parse(place.end) : cutoff, cutoff) - Math.max(Date.parse(place.start), low)) / 3_600_000,
      })).filter(item => item.hours > 0));
    const occupied = breakdown.reduce((total, item) => total + item.hours, 0);
    return { room: room.name, denominator, occupied, percent: denominator ? occupied / denominator * 100 : null, breakdown };
  });
}
