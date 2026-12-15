import assert from 'node:assert/strict';
import test from 'node:test';
import { localServer } from '../server.js';
import { execute, searchPatients, snapshot } from '../src/domain.js';
import { users } from '../src/master.js';
import { openStore } from '../src/store.js';

// Alur pendaftaran kunjungan → keputusan dokter → admisi → penempatan bed. Data sintetis.
const user = id => users.find(item => item.id === id);
const useStore = t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  return store;
};
const act = (store, actor, action, input = {}, at) => store.write(state => execute(state, user(actor), { action, ...input }, at));
const visitOf = (store, id) => store.read().visits.find(item => item.id === id);
const episodeOf = (store, id) => store.read().episodes.find(item => item.id === id);
const registerVisit = (store, input = {}) => act(store, 'loket', 'registerVisit', { rm: 'RM-016', unit: 'IGD', payer: 'BPJS', text: 'Sesak napas', ...input }).visit;
const decide = (store, visit, outcome = 'Rawat Inap', actor = 'doctor', roomRecommendation = 'regular') =>
  act(store, actor, 'visitDecision', { visit, outcome, roomRecommendation, text: 'Alasan klinis sintetis' });

test('Pasien lama ditemukan dari nama, RM, atau awal kata; hasil memuat nama, RM, dan tanggal lahir', t => {
  const state = useStore(t).read();
  const byName = searchPatients(state, user('loket'), 'lina');
  assert.deepEqual(byName.map(item => [item.name, item.rm, item.birth]), [['Lina Marlina', 'RM-016', '1997-05-18']]);
  assert.equal(searchPatients(state, user('loket'), 'MARLINA')[0].rm, 'RM-016');
  assert.equal(searchPatients(state, user('loket'), 'rm-017')[0].name, 'Fajar Ramadhan');
  assert.equal(searchPatients(state, user('loket'), 'Dewi')[0].name, 'Dewi Lestari');
  assert.deepEqual(searchPatients(state, user('loket'), 'zzzzzz'), []);
  assert.deepEqual(searchPatients(state, user('loket'), 'a'), []);
  assert.equal(searchPatients(state, user('admin'), 'Siti')[0].activeEpisode, 'RI-042');
  assert.throws(() => searchPatients(state, user('nurse'), 'Siti'), { status: 403 });
});

test('Pasien baru: nomor RM berurutan, data ganda ditolak dengan petunjuk RM yang ada', t => {
  const store = useStore(t);
  const last = Math.max(...store.read().patients.map(item => Number(item.rm.slice(3))));
  const rmAt = offset => 'RM-' + String(last + offset).padStart(3, '0');
  const created = act(store, 'loket', 'createPatient', { name: 'Rahma Fitri', gender: 'Perempuan', birth: '1990-02-03', nik: '3201010101900001', phone: '0812-3456' });
  assert.equal(created.rm, rmAt(1));
  assert.equal(act(store, 'admin', 'createPatient', { name: 'Joko Santoso', gender: 'Laki-laki', birth: '1985-12-30' }).rm, rmAt(2));
  assert.throws(() => act(store, 'loket', 'createPatient', { name: '  rahma   FITRI ', gender: 'Perempuan', birth: '1990-02-03' }), error => {
    assert.equal(error.status, 409);
    assert.equal(error.data.existing.rm, created.rm);
    return true;
  });
  assert.throws(() => act(store, 'loket', 'createPatient', { name: 'Orang Lain', gender: 'Perempuan', birth: '1991-01-01', nik: '3201010101900001' }), { status: 409 });
  assert.throws(() => act(store, 'loket', 'createPatient', { name: 'Nik Pendek', gender: 'Laki-laki', birth: '1991-01-01', nik: '123' }), { status: 400 });
  assert.throws(() => act(store, 'loket', 'createPatient', { name: 'Masa Depan', gender: 'Laki-laki', birth: '2999-01-01' }), { status: 400 });
  assert.throws(() => act(store, 'loket', 'createPatient', { name: 'Tanggal Palsu', gender: 'Laki-laki', birth: '2001-02-31' }), { status: 400 });
  assert.throws(() => act(store, 'loket', 'createPatient', { name: 'Bulan Palsu', gender: 'Laki-laki', birth: '2001-99-01' }), { status: 400 });
  assert.throws(() => act(store, 'nurse', 'createPatient', { name: 'Tidak Berwenang', gender: 'Laki-laki', birth: '1991-01-01' }), { status: 403 });
  const rm = created.rm;
  const visit = registerVisit(store, { rm, unit: 'Poli', poli: 'Poli Gigi' });
  assert.equal(visitOf(store, visit).rm, created.rm);
});

test('Kunjungan: poli wajib untuk Poli, satu kunjungan aktif per pasien, masuk daftar unit tujuan', t => {
  const store = useStore(t);
  assert.throws(() => registerVisit(store, { unit: 'Poli' }), { status: 400 });
  assert.throws(() => registerVisit(store, { unit: 'Poli', poli: 'Poli Rahasia' }), { status: 400 });
  assert.throws(() => registerVisit(store, { unit: 'Lainnya' }), { status: 400 });
  assert.throws(() => registerVisit(store, { rm: 'RM-001' }), { status: 409, message: /RI-042/ });
  assert.throws(() => registerVisit(store, { rm: 'RM-999' }), { status: 404 });
  const id = registerVisit(store, { unit: 'Poli', poli: 'Poli Anak' });
  assert.throws(() => registerVisit(store), { status: 409 });
  const listed = snapshot(store.read(), user('doctor')).visits.find(item => item.id === id);
  assert.equal(listed.poli, 'Poli Anak');
  assert.equal(listed.statusLabel, 'Menunggu pemeriksaan');
  assert.deepEqual(snapshot(store.read(), user('cashier')).visits, []);
});

test('Admisi dapat dimulai langsung dari data pendaftaran atau kunjungan tanpa duplikasi episode aktif', t => {
  const store = useStore(t);
  const id = registerVisit(store);
  assert.throws(() => act(store, 'loket', 'admit', { visit: 'KJ-9999', room: 'A' }), { status: 404 });
  assert.throws(() => act(store, 'nurse', 'admit', { visit: id, room: 'A' }), { status: 403 });
  // Admisi langsung dari kunjungan pendaftaran (dengan konfirmasi indikasi dan bed tersedia) berhasil memakai RM yang sama.
  const direct = act(store, 'loket', 'admit', { visit: id, room: 'A', bed: 'A-01', diagnosis: 'Obs demam', reason: 'Sesak napas perlu rawat inap' });
  assert.equal(direct.waiting, false);
  assert.equal(episodeOf(store, direct.episode).rm, 'RM-016');
  assert.equal(episodeOf(store, direct.episode).diagnosis, 'Obs demam');
  // Kunjungan yang sudah diadmisi atau dirujuk tidak boleh diadmisi ulang.
  assert.throws(() => act(store, 'loket', 'admit', { visit: id, room: 'A', bed: 'A-06' }), { status: 409 });
  const refVisit = registerVisit(store, { rm: 'RM-017' });
  act(store, 'doctor', 'visitDecision', { visit: refVisit, outcome: 'Rujuk RS', destination: 'RSUD', condition: 'Stabil', text: 'Rujuk' });
  assert.throws(() => act(store, 'loket', 'admit', { visit: refVisit, room: 'A', bed: 'A-06' }), { status: 409 });
});

test('Admisi mengambil data dari kunjungan dan keputusan dokter; bed yang ada langsung menjadi Dirawat', t => {
  const store = useStore(t);
  const id = registerVisit(store, { unit: 'Poli', poli: 'Poli Umum', payer: 'Umum', text: 'Nyeri dada' });
  decide(store, id, 'Rawat Inap', 'doctor2');
  const result = act(store, 'loket', 'admit', { visit: id, room: 'A', bed: 'A-01' });
  assert.equal(result.waiting, false);
  const episode = episodeOf(store, result.episode);
  assert.equal(episode.status, 'care');
  assert.equal(episode.placements[0].bed, 'A-01');
  assert.equal(episode.origin, id);
  assert.equal(episode.payer, 'Umum');
  assert.equal(episode.reason, 'Alasan klinis sintetis');
  assert.equal(episode.visitPoli, 'Poli Umum');
  assert.deepEqual(episode.doctors, ['doctor2']);
  assert.equal(episode.nurse, null);
  assert.equal(visitOf(store, id).status, 'admitted');
  assert.equal(snapshot(store.read(), user('admin')).beds.find(item => item.id === 'A-01').status, 'occupied');
  assert.throws(() => act(store, 'loket', 'admit', { visit: id, room: 'A' }), { status: 409 });
  assert.throws(() => decide(store, id), { status: 409 });
});

test('Bed penuh: admisi tersimpan Menunggu Penempatan, cek ulang, lalu bed ditetapkan pada admisi yang sama', t => {
  const store = useStore(t);
  const id = registerVisit(store);
  decide(store, id, 'Rawat Inap', 'doctor', 'isolation');
  const full = act(store, 'loket', 'admit', { visit: id, room: 'D' });
  assert.equal(full.waiting, true);
  assert.match(full.message, /Menunggu Penempatan/);
  const episode = full.episode;
  assert.equal(episodeOf(store, episode).status, 'waiting');
  assert.equal(snapshot(store.read(), user('loket')).episodes.find(item => item.id === episode).statusLabel, 'Menunggu Penempatan');
  assert.equal(snapshot(store.read(), user('nurse')).episodes.find(item => item.id === episode).roomRecommendation, 'isolation');
  assert.equal(snapshot(store.read(), user('loket')).beds.filter(item => item.room === 'D' && item.status === 'ready').length, 0);
  assert.throws(() => act(store, 'loket', 'assign', { episode, bed: 'D-01' }), { status: 409 });
  assert.equal(episodeOf(store, episode).status, 'waiting');
  act(store, 'admin', 'addBed', { room: 'D', id: '05' });
  assert.equal(snapshot(store.read(), user('loket')).beds.find(item => item.id === 'D-05').status, 'ready');
  const placed = act(store, 'loket', 'assign', { episode, bed: 'D-05' });
  assert.match(placed.message, /bed terisi/);
  assert.equal(episodeOf(store, episode).status, 'care');
  assert.equal(episodeOf(store, episode).placements[0].bed, 'D-05');
  assert.equal(snapshot(store.read(), user('nurse')).episodes.find(item => item.id === episode).roomRecommendation, 'isolation');
  assert.equal(store.read().episodes.filter(item => item.visit === id).length, 1);
});

test('Bed yang dipilih sudah diambil pasien lain: alokasi ditolak tanpa episode parsial dan bed lain dapat dipilih ulang', t => {
  const store = useStore(t);
  const first = registerVisit(store, { rm: 'RM-016' });
  const second = registerVisit(store, { rm: 'RM-017' });
  decide(store, first);
  decide(store, second);
  assert.equal(act(store, 'loket', 'admit', { visit: first, room: 'A', bed: 'A-01' }).waiting, false);
  const episodeCountBefore = store.read().episodes.length;
  assert.throws(() => act(store, 'loket', 'admit', { visit: second, room: 'A', bed: 'A-01' }), { status: 409, message: /tidak tersedia/i });
  assert.equal(store.read().episodes.length, episodeCountBefore, 'tidak meninggalkan episode parsial');
  assert.equal(visitOf(store, second).episode, null, 'kunjungan kedua tetap terbuka untuk pilih ulang');
  const retried = act(store, 'loket', 'admit', { visit: second, room: 'A', bed: 'A-06' });
  assert.equal(retried.waiting, false);
  assert.equal(episodeOf(store, retried.episode).status, 'care');
  assert.equal(episodeOf(store, retried.episode).placements[0].bed, 'A-06');
  assert.throws(() => act(store, 'loket', 'admit', { visit: registerVisit(store, { rm: 'RM-018' }), room: 'A', bed: 'B-02' }), { status: 400 });
});

test('Admisi dari HTTP: validasi peran, pasien terdaftar langsung, dan penolakan bed bentrok tanpa episode parsial', async t => {
  const server = localServer(':memory:');
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const signIn = async id => (await fetch(base + '/api/session', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: id }),
  })).headers.get('set-cookie').split(';')[0];
  const post = (cookie, input) => fetch(base + '/api/actions', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(input) });
  const [loket, doctor] = await Promise.all([signIn('loket'), signIn('doctor')]);
  const visit = (await (await post(loket, { action: 'registerVisit', rm: 'RM-016', unit: 'IGD', payer: 'BPJS', text: 'Uji HTTP' })).json()).visit;
  assert.equal((await post(loket, { action: 'admit', visit, room: 'A', bed: 'A-02' })).status, 409);
  assert.equal((await post(doctor, { action: 'registerVisit', rm: 'RM-017', unit: 'IGD', payer: 'BPJS', text: 'x' })).status, 403);
  const hits = await (await fetch(base + '/api/patients?q=lina', { headers: { Cookie: loket } })).json();
  assert.equal(hits[0].rm, 'RM-016');
  assert.equal((await fetch(base + '/api/patients?q=lina', { headers: { Cookie: doctor } })).status, 403);
  const duplicate = await post(loket, { action: 'createPatient', name: 'Lina Marlina', gender: 'Perempuan', birth: '1997-05-18' });
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).existing.rm, 'RM-016');
});
