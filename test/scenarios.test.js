import assert from 'node:assert/strict';
import { backup } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { localServer } from '../server.js';
import { execute, occupancyReport, snapshot } from '../src/domain.js';
import { seed, seedInstant, users } from '../src/master.js';
import { openStore } from '../src/store.js';
import { chargeLines } from '../src/billing.js';

const user = id => users.find(item => item.id === id);
const episode = (store, id) => store.read().episodes.find(item => item.id === id);
const act = (store, actor, action, input = {}, at) => store.write(state => execute(state, user(actor), { action, ...input }, at));
// Kunjungan → keputusan dokter → admisi. Tanpa bed, episode berstatus Menunggu Penempatan.
const admission = (store, input = {}, at) => {
  const { rm = 'RM-016', unit = 'IGD', poli, payer = 'Umum', room = 'A', bed } = input;
  const visit = act(store, 'loket', 'registerVisit', { rm, unit, poli, payer, text: 'Skenario sintetis' }, at).visit;
  act(store, 'doctor', 'visitDecision', { visit, outcome: 'Rawat Inap', roomRecommendation: 'regular', text: 'Perlu rawat inap (skenario sintetis)' }, at);
  return act(store, 'loket', 'admit', { visit, room, bed }, at).episode;
};
const admit = (store, id, bed = 'A-01', now) => act(store, 'nurse', 'assign', { episode: id, bed }, now);
// Dokter pemutus keputusan otomatis menjadi anggota tim; menambahkan dokter yang sama tidak diperlukan.
const team = (store, id, doctor = 'doctor') => (episode(store, id).doctors.includes(doctor) ? null : act(store, 'nurse', 'team', { episode: id, doctor }));
const care = (store, input = {}) => {
  const id = admission(store, input);
  admit(store, id);
  team(store, id);
  return id;
};
const discharge = (store, id) => {
  act(store, 'doctor', 'plan', { episode: id, outcome: 'Pulang', text: 'Resume simulasi', education: 'Tindak lanjut dicatat.' });
  act(store, 'nurse', 'exit', { episode: id, text: 'Serah terima simulasi' });
};
const useStore = t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  return store;
};

async function useApi(t, filename = ':memory:') {
  const server = localServer(filename);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const signIn = async id => {
    const response = await fetch(base + '/api/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: id }),
    });
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    return { response, cookie };
  };
  const post = (cookie, input) => fetch(base + '/api/actions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(input),
  });
  const state = cookie => fetch(base + '/api/state', { headers: cookie ? { Cookie: cookie } : {} }).then(response => response.json());
  return { signIn, post, state };
}

test('U-01 · Kunjungan IGD dan Poli memakai RM lama; admisi membawa asal dan nomor pendaftaran', t => {
  const store = useStore(t);
  const fromIgd = admission(store, { unit: 'IGD' });
  const fromPoli = admission(store, { rm: 'RM-017', unit: 'Poli', poli: 'Poli Umum' });
  assert.equal(episode(store, fromIgd).rm, 'RM-016');
  assert.equal(episode(store, fromIgd).source, 'IGD');
  assert.match(episode(store, fromIgd).origin, /^KJ-\d{4}$/);
  assert.equal(episode(store, fromPoli).source, 'Rawat Jalan');
  assert.equal(episode(store, fromPoli).visitPoli, 'Poli Umum');
  assert.notEqual(episode(store, fromPoli).registration, episode(store, fromIgd).registration);
  assert.equal(store.read().patients.filter(item => item.rm === 'RM-016').length, 1);
  assert.throws(() => act(store, 'loket', 'registerVisit', { rm: 'RM-016', unit: 'IGD', payer: 'Umum', text: 'Ganda' }), { status: 409 });
  assert.equal(episode(store, 'RI-021').rm, episode(store, 'RI-022').rm);
  assert.notEqual(episode(store, 'RI-021').registration, episode(store, 'RI-022').registration);
});

test('U-02 · Penerimaan mengisi bed dan penambahan dokter mempertahankan anggota lama', t => {
  const store = useStore(t);
  const id = admission(store);
  assert.equal(episode(store, id).status, 'waiting');
  assert.throws(() => admit(store, id, 'A-02'), { status: 409 });
  assert.equal(episode(store, id).placements.length, 0);
  admit(store, id);
  team(store, id);
  team(store, id, 'doctor2');
  const after = snapshot(store.read(), user('nurse'));
  assert.equal(after.beds.find(item => item.id === 'A-01').status, 'occupied');
  assert.deepEqual(episode(store, id).doctors, ['doctor', 'doctor2']);
  assert.throws(() => act(store, 'admin', 'bedStatus', { bed: 'A-01', status: 'inactive' }), { status: 409 });
});

test('U-03 · Asesmen, observasi, dan dua visite tersimpan tanpa biaya monitoring', t => {
  const store = useStore(t);
  const id = care(store);
  team(store, id, 'doctor2');
  act(store, 'nurse', 'note', { episode: id, type: 'assessmentNurse', text: 'Asesmen simulasi' });
  act(store, 'nurse', 'note', { episode: id, type: 'observation', metric: 'Suhu', value: '37.2', text: 'Pengamatan simulasi' });
  for (const actor of ['doctor', 'doctor2']) {
    act(store, actor, 'note', { episode: id, type: 'visit', diagnosis: 'Diagnosis simulasi', text: 'Visite ' + actor });
  }
  const saved = episode(store, id);
  assert.deepEqual(saved.notes.map(item => item.author), ['nurse', 'nurse', 'doctor', 'doctor2']);
  assert.ok(saved.notes.every(item => item.recordedAt && item.at));
  assert.equal(saved.notes[1].unit, '°C');
  // Observasi tidak membentuk biaya; dua visite dari dua dokter membentuk dua jasa visite.
  assert.deepEqual(chargeLines(store.read(), saved, new Date().toISOString()).map(item => item.category), ['kamar', 'visite', 'visite']);
});

test('U-04 · Mutasi gagal mempertahankan lokasi; riwayat 25 dan 6 jam, kasir menagih per blok 24 jam', t => {
  // Data dasar tanpa riwayat seed tambahan: skenario ini memakai bed A-01 pada tanggal November.
  const store = openStore(':memory:', seed);
  t.after(() => store.close());
  const start = seedInstant('12', '09');
  const move = seedInstant('13', '10');
  const actionAt = seedInstant('13', '12');
  const end = seedInstant('13', '16');
  const historical = episode(store, 'RI-021');
  const hours = place => (Date.parse(place.end) - Date.parse(place.start)) / 3_600_000;
  assert.deepEqual(historical.placements.map(hours), [25, 6]);
  // 31 jam = 2 blok; kedua blok dimulai saat pasien masih di A-01, jadi mutasi dalam blok tidak menambah biaya kamar.
  const billed = chargeLines(store.read(), historical, new Date().toISOString());
  assert.deepEqual(billed.map(item => [item.code, item.qty, item.subtotal]), [['KAMAR-A', 2, 900_000], ['TINDAKAN-DEMO', 1, 150_000]]);
  const id = admission(store, {}, start);
  admit(store, id, 'A-01', start);
  assert.throws(() => act(store, 'nurse', 'transfer', { episode: id, bed: 'A-02', text: 'Penuh' }, move), { status: 409 });
  assert.equal(episode(store, id).placements[0].end, null);
  act(store, 'nurse', 'transfer', { episode: id, bed: 'B-03', text: 'Mutasi simulasi' }, move);
  act(store, 'nurse', 'action', { episode: id, service: 'T-001', qty: 1, text: 'Tindakan simulasi' }, actionAt);
  act(store, 'doctor', 'plan', { episode: id, outcome: 'Rujuk RS', destination: 'RS Demo', condition: 'Stabil', text: 'Resume simulasi', education: 'Tindak lanjut' }, end);
  act(store, 'nurse', 'exit', { episode: id, text: 'Serah terima simulasi' }, end);
  const saved = episode(store, id);
  assert.equal(saved.placements[0].end, saved.placements[1].start);
  assert.deepEqual(saved.placements.map(hours), [25, 6]);
  assert.deepEqual(chargeLines(store.read(), saved, end).map(item => [item.code, item.qty]), [['KAMAR-A', 2], ['TINDAKAN-DEMO', 1]]);
  for (let attempts = 0; attempts < 2; attempts++) act(store, 'cashier', 'billing', { episode: 'RI-021' });
  assert.equal(Object.keys(store.read().billing['RI-021'].items).length, 2);
  assert.equal(chargeLines(store.read(), episode(store, 'RI-022'), new Date().toISOString()).length, 0);
});

test('U-05 · Evaluasi lanjut rawat dan rujukan memisahkan keputusan dari keluar aktual', t => {
  const store = useStore(t);
  const id = care(store);
  act(store, 'doctor', 'plan', { episode: id, outcome: 'Lanjut rawat' });
  assert.equal(episode(store, id).status, 'care');
  assert.throws(() => act(store, 'doctor', 'plan', { episode: id, outcome: 'Rujuk RS', text: 'Resume', education: 'Edukasi' }), { status: 400 });
  act(store, 'doctor', 'plan', { episode: id, outcome: 'Rujuk RS', destination: 'RS Demo', condition: 'Stabil', text: 'Resume', education: 'Edukasi' });
  assert.equal(episode(store, id).placements[0].end, null);
  assert.equal(episode(store, id).status, 'plan');
  act(store, 'nurse', 'exit', { episode: id, text: 'Tercatat keluar' });
  assert.equal(episode(store, id).plan.destination, 'RS Demo');
  assert.equal(episode(store, id).status, 'closed');
  assert.equal(store.read().beds.find(item => item.id === 'A-01').status, 'cleaning');
});

test('U-06 · Dua sesi HTTP berebut bed yang sama, satu tetap menunggu', async t => {
  const api = await useApi(t);
  const loket = (await api.signIn('loket')).cookie;
  const doctor = (await api.signIn('doctor')).cookie;
  const ids = [];
  for (const rm of ['RM-016', 'RM-017']) {
    const visit = await api.post(loket, { action: 'registerVisit', rm, unit: 'IGD', payer: 'Umum', text: 'Uji konkurensi' });
    assert.equal(visit.status, 200);
    const visitId = (await visit.json()).visit;
    assert.equal((await api.post(doctor, { action: 'visitDecision', visit: visitId, outcome: 'Rawat Inap', roomRecommendation: 'regular', text: 'Perlu rawat inap' })).status, 200);
    const response = await api.post(loket, { action: 'admit', visit: visitId, room: 'A' });
    assert.equal(response.status, 200);
    ids.push((await response.json()).episode);
  }
  const nurses = await Promise.all(['nurse', 'nurse2'].map(api.signIn));
  const attempts = await Promise.all(nurses.map(({ cookie }, index) => api.post(cookie, { action: 'assign', episode: ids[index], bed: 'A-01' })));
  assert.deepEqual(attempts.map(response => response.status).sort(), [200, 409]);
  const state = await api.state(nurses[0].cookie);
  assert.deepEqual(state.episodes.filter(item => ids.includes(item.id)).map(item => item.status).sort(), ['care', 'waiting']);
  assert.equal(state.episodes.filter(item => item.bed === 'A-01').length, 1);
});

test('U-07 · Dua kunjungan memiliki hasil sendiri dan dispensing terpisah dari eMAR', t => {
  const store = useStore(t);
  const first = care(store);
  act(store, 'doctor', 'order', { episode: first, type: 'lab', item: 'LAB-001' });
  const firstOrder = episode(store, first).orders[0].id;
  discharge(store, first);
  act(store, 'nurse', 'bedStatus', { bed: 'A-01', status: 'ready' });
  const second = care(store, { source: 'IGD', origin: 'IGD-146' });
  act(store, 'doctor', 'order', { episode: second, type: 'lab', item: 'LAB-001' });
  const secondOrder = episode(store, second).orders[0].id;
  act(store, 'lab', 'result', { episode: first, item: firstOrder, text: 'Hasil pertama' });
  assert.throws(() => act(store, 'lab', 'result', { episode: first, item: secondOrder, text: 'Tidak boleh tertukar' }), { status: 404 });
  act(store, 'lab', 'result', { episode: second, item: secondOrder, text: 'Hasil kedua' });
  act(store, 'doctor', 'order', { episode: second, type: 'medication', item: 'OBT-001', doseQty: '1', requestedQty: '3',
    route: 'Oral', schedule: '3 kali sehari', purpose: 'Selama dirawat' });
  const medication = episode(store, second).orders[1].id;
  assert.throws(() => act(store, 'pharmacy', 'dispense', { episode: second, item: medication, qty: '3' }), { status: 409 });
  act(store, 'pharmacy', 'verifyOrder', { episode: second, item: medication });
  act(store, 'pharmacy', 'dispense', { episode: second, item: medication, qty: '3', text: 'Penyerahan simulasi' });
  assert.equal(episode(store, first).orders[0].result.text, 'Hasil pertama');
  assert.equal(episode(store, second).orders[0].result.text, 'Hasil kedua');
  const dispensed = episode(store, second).orders[1];
  assert.equal(dispensed.status, 'Diserahkan');
  assert.equal(dispensed.administrations.length, 0);
  act(store, 'nurse', 'administer', { episode: second, item: medication, slot: 'Pagi', status: 'Ditunda', text: 'Alasan simulasi' });
  assert.throws(() => act(store, 'nurse', 'administer', { episode: second, item: medication, slot: 'Pagi', status: 'Diberikan', verified: 'on', qty: '1' }), { status: 409 });
  act(store, 'nurse', 'allergy', { episode: second, status: 'Tidak ada alergi' });
  act(store, 'nurse', 'administer', { episode: second, item: medication, slot: 'Pagi', status: 'Diberikan', verified: 'on', qty: '1' });
  assert.throws(() => act(store, 'nurse', 'administer', { episode: second, item: medication, slot: 'Pagi', status: 'Diberikan', verified: 'on' }), { status: 409 });
  act(store, 'doctor', 'stopMedication', { episode: second, item: medication, text: 'Penghentian simulasi' });
  assert.throws(() => act(store, 'nurse', 'administer', { episode: second, item: medication, slot: 'Siang', status: 'Diberikan', verified: 'on' }), { status: 409 });
  assert.equal(episode(store, second).orders[1].administrations.length, 2);
});

test('U-08 · Tugas ditunda tetap tersedia pada operan dan penerimaan tercatat', t => {
  const store = useStore(t);
  const id = care(store);
  act(store, 'doctor', 'instruction', { episode: id, text: 'Instruksi simulasi', due: new Date().toISOString() });
  const task = episode(store, id).tasks[0].id;
  act(store, 'nurse', 'performTask', { episode: id, item: task, status: 'Ditunda', text: 'Alasan simulasi' });
  act(store, 'nurse', 'handover', { episode: id, shift: 'Siang', recipient: 'nurse2', text: 'Tindak lanjut pada shift berikutnya.' });
  const handover = episode(store, id).handovers[0];
  assert.equal(handover.outstanding[0].id, task);
  assert.equal(handover.outstanding[0].reason, 'Alasan simulasi');
  assert.throws(() => act(store, 'nurse', 'acceptHandover', { episode: id, item: handover.id }), { status: 403 });
  act(store, 'nurse2', 'acceptHandover', { episode: id, item: handover.id });
  act(store, 'doctor', 'changeTask', { episode: id, item: task, mode: 'Hentikan', reason: 'Alasan perubahan' });
  const saved = episode(store, id);
  assert.equal(saved.handovers[0].accepted.author, 'nurse2');
  assert.equal(saved.tasks[0].history.length, 2);
  assert.equal(saved.tasks[0].status, 'Dihentikan');
});

test('U-09 · Kiriman ambigu bisa direkonsiliasi tanpa duplikasi dan rujukan tetap berjalan', t => {
  const store = useStore(t);
  const id = care(store);
  const command = { episode: id, target: 'SATUSEHAT', requestId: 'REF-1', ambiguous: 'on' };
  const matching = () => store.read().integrations.filter(item => item.episode === id && item.target === command.target && item.requestId === command.requestId);
  act(store, 'admin', 'integrate', command);
  const [item] = matching();
  assert.equal(item.status, 'Perlu rekonsiliasi');
  act(store, 'doctor', 'plan', { episode: id, outcome: 'Rujuk RS', destination: 'RS Demo', condition: 'Stabil', text: 'Resume', education: 'Edukasi' });
  act(store, 'nurse', 'exit', { episode: id, text: 'Rujukan diserahterimakan' });
  assert.equal(episode(store, id).status, 'closed');
  assert.equal(store.read().billing[id], undefined);
  act(store, 'admin', 'integrate', command);
  act(store, 'admin', 'reconcile', { item: item.key });
  act(store, 'admin', 'integrate', command);
  const reconciled = matching();
  assert.equal(reconciled.length, 1);
  assert.equal(reconciled[0].externalId, item.externalId);
  assert.equal(reconciled[0].status, 'Terkonfirmasi');
  for (let attempts = 0; attempts < 2; attempts++) act(store, 'cashier', 'billing', { episode: id });
  assert.equal(Object.keys(store.read().billing[id].items).length, 1);
});

test('U-10 · Server menolak loket dan akun fasilitas lain; dokter mengamendemen catatan sendiri', async t => {
  const api = await useApi(t);
  const [loket, doctor, other] = await Promise.all(['loket', 'doctor', 'other'].map(api.signIn));
  assert.equal(other.response.status, 403);
  const draft = { action: 'note', episode: 'RI-042', type: 'visit', text: 'Catatan simulasi', diagnosis: 'Diagnosis awal' };
  assert.equal((await api.post(loket.cookie, draft)).status, 403);
  assert.equal((await api.post(doctor.cookie, { ...draft, episode: 'RI-041' })).status, 403);
  assert.equal((await api.post(doctor.cookie, draft)).status, 200);
  const first = (await api.state(doctor.cookie)).episodes.find(item => item.id === 'RI-042').notes.find(item => item.type === 'visit');
  const correction = { ...draft, action: 'amend', item: first.id, reason: 'Perbaikan simulasi', diagnosis: 'Diagnosis diperbarui' };
  assert.equal((await api.post(loket.cookie, correction)).status, 403);
  assert.equal((await api.post(doctor.cookie, correction)).status, 200);
  const corrected = (await api.state(doctor.cookie)).episodes.find(item => item.id === 'RI-042').notes;
  assert.equal(corrected.find(item => item.id === first.id).diagnosis, 'Diagnosis awal');
  const amendment = corrected.find(item => item.previous === first.id);
  assert.equal(amendment.version, 2);
  assert.equal(amendment.author, 'doctor');
  assert.equal(amendment.reason, 'Perbaikan simulasi');
  assert.ok(amendment.recordedAt);
  assert.equal((await api.state(loket.cookie)).episodes.find(item => item.id === 'RI-042').notes, undefined);
});

test('U-11 · Penyebut nol, bed pembersihan, dan pemulihan salinan SQLite', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'ciptalife-test-'));
  const path = join(directory, 'source.sqlite');
  const copyPath = join(directory, 'backup.sqlite');
  const store = openStore(path);
  let restored;
  t.after(() => {
    restored?.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const id = care(store);
  act(store, 'nurse', 'note', { episode: id, type: 'assessmentNurse', text: 'Catatan untuk uji pemulihan' });
  discharge(store, id);
  act(store, 'admin', 'addRoom', { id: 'TEST', name: 'Ruang kosong', block: 'E', floor: '2', className: 'Kelas II' });
  const state = store.read();
  const now = new Date();
  const start = new Date(now.getTime() - 48 * 3_600_000).toISOString();
  const report = occupancyReport(state, user('manager'), start, now.toISOString());
  assert.equal(report.find(item => item.room === 'Ruang kosong').percent, null);
  assert.equal(report.find(item => item.room === 'Ruang kosong').occupied, 0);
  assert.ok(report.every(item => item.percent === null || item.percent >= 0 && item.percent <= 100));
  const beds = snapshot(state, user('admin')).beds;
  assert.equal(beds.find(item => item.id === 'A-01').status, 'cleaning');
  assert.ok(!beds.filter(item => item.status === 'ready').some(item => item.id === 'A-01'));
  await backup(store.database, copyPath);
  restored = openStore(copyPath);
  assert.deepEqual(restored.read(), state);
  assert.deepEqual(episode(restored, id), episode(store, id));
});
