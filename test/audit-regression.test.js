import assert from 'node:assert/strict';
import test from 'node:test';
import { execute, occupancyReport, snapshot } from '../src/domain.js';
import { users } from '../src/master.js';
import { openStore } from '../src/store.js';

// Regressions for findings A-02 … A-19 in docs/audit-teknis-ciptalife.md. Synthetic data only.
const user = id => users.find(item => item.id === id);
const minutes = (base, offset) => new Date(Date.parse(base) + offset * 60_000).toISOString();
const useStore = t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  return store;
};
const act = (store, actor, action, input = {}, at) => store.write(state => execute(state, user(actor), { action, ...input }, at));
const episode = (store, id) => store.read().episodes.find(item => item.id === id);
function admitted(store, at) {
  const visit = act(store, 'loket', 'registerVisit', { rm: 'RM-016', unit: 'IGD', payer: 'Umum', text: 'Skenario sintetis', at }, at).visit;
  act(store, 'doctor', 'visitDecision', { visit, outcome: 'Rawat Inap', roomRecommendation: 'regular', text: 'Perlu rawat inap' }, at);
  return act(store, 'loket', 'admit', { visit, room: 'A', at }, at).episode;
}
function inCare(store, at) {
  const id = admitted(store, at);
  act(store, 'nurse', 'assign', { episode: id, bed: 'A-01', at }, at);
  return id;
}
function dispensedMedication(store, id) {
  act(store, 'doctor', 'order', { episode: id, type: 'medication', item: 'OBT-001', doseQty: '1', requestedQty: '3', route: 'Oral', schedule: '3x sehari', purpose: 'Selama dirawat' });
  const order = episode(store, id).orders.at(-1).id;
  act(store, 'pharmacy', 'verifyOrder', { episode: id, item: order });
  act(store, 'pharmacy', 'dispense', { episode: id, item: order, qty: '3', text: '3 tablet' });
  return order;
}

test('A-02 · Label jadwal beda kapitalisasi tetap satu dosis final; alergi wajib tercatat', t => {
  const store = useStore(t);
  const id = inCare(store);
  const order = dispensedMedication(store, id);
  const give = slot => act(store, 'nurse', 'administer', { episode: id, item: order, slot, status: 'Diberikan', verified: 'on', qty: '1' });
  assert.throws(() => give('Dosis pagi'), { status: 409, message: /alergi/ });
  act(store, 'nurse', 'allergy', { episode: id, status: 'Ada alergi', text: 'Amoksisilin, ruam' });
  assert.equal(episode(store, id).allergy, 'Alergi: Amoksisilin, ruam');
  assert.equal(episode(store, id).allergyCheck.author, 'nurse');
  give('Dosis pagi');
  assert.throws(() => give('dosis  PAGI'), { status: 409 });
  assert.throws(() => give('Dosis-pagi.'), { status: 409 });
  const saved = episode(store, id).orders.find(item => item.id === order).administrations;
  assert.equal(saved.filter(item => item.status === 'Diberikan').length, 1);
  assert.match(saved[0].text, /Amoksisilin/);
});

test('A-03 · Keluar aktual tidak boleh mendahului observasi yang sudah tersimpan', t => {
  const store = useStore(t);
  const start = new Date(Date.now() - 6 * 3_600_000).toISOString();
  const id = inCare(store, start);
  act(store, 'nurse', 'note', { episode: id, type: 'observation', metric: 'Suhu', value: '37', text: 'Observasi', at: minutes(start, 120) });
  act(store, 'doctor', 'plan', { episode: id, outcome: 'Pulang', text: 'Resume', education: 'Edukasi' }, minutes(start, 60));
  assert.throws(() => act(store, 'nurse', 'exit', { episode: id, text: 'Keluar', at: minutes(start, 110) }), { status: 409, message: /mendahului/ });
  assert.equal(episode(store, id).status, 'plan');
  act(store, 'nurse', 'exit', { episode: id, text: 'Keluar', at: minutes(start, 130) });
  assert.equal(episode(store, id).status, 'closed');
});

test('A-04 · Pengulangan dengan ID percobaan yang sama tidak menggandakan tindakan', t => {
  const store = useStore(t);
  const id = inCare(store);
  const command = { episode: id, service: 'T-001', qty: 1, text: 'Perawatan luka', clientRequest: 'retry-0001-abcd' };
  act(store, 'nurse', 'action', command);
  const replay = act(store, 'nurse', 'action', command);
  assert.equal(replay.replayed, true);
  act(store, 'nurse', 'action', { ...command, clientRequest: 'retry-0002-abcd' });
  assert.equal(episode(store, id).actions.length, 2);
  assert.throws(() => act(store, 'nurse', 'note', { ...command, type: 'nursing' }), { status: 409 });
});

test('A-05 · Penempatan sebelum bed aktif ditolak dan BOR tidak melampaui 100%', t => {
  const store = useStore(t);
  const now = new Date();
  const created = minutes(now.toISOString(), -10);
  act(store, 'admin', 'addBed', { room: 'A', id: '09' }, created);
  const early = minutes(now.toISOString(), -30);
  const id = admitted(store, early);
  assert.throws(() => act(store, 'nurse', 'assign', { episode: id, bed: 'A-09', at: minutes(now.toISOString(), -20) }), { status: 409, message: /belum aktif/ });
  // Legacy data written before this rule: the report flags it instead of reporting 200%.
  store.write(state => {
    const target = state.episodes.find(item => item.id === id);
    target.status = 'care';
    target.placements.push({ id: 'BED-LEGACY', bed: 'A-09', start: minutes(now.toISOString(), -20), end: null, reason: 'Data lama', author: 'nurse' });
  });
  const report = occupancyReport(store.read(), user('manager'), minutes(now.toISOString(), -60), now.toISOString());
  const roomA = report.find(row => row.roomId === 'A');
  assert.ok(roomA.percent <= 100);
  assert.equal(roomA.anomalies.length, 1);
  assert.equal(roomA.anomalies[0].bed, 'A-09');
});

test('A-05 · Bed yang baru diaktifkan dapat dipakai pada waktu menit yang sama dengan pembulatan formulir', t => {
  const store = useStore(t);
  const start = '2026-12-09T04:20:00.000Z';
  const id = admitted(store, start);
  act(store, 'admin', 'addBed', { room: 'D', id: '05' }, '2026-12-09T04:22:37.000Z');
  assert.throws(() => act(store, 'nurse', 'assign', { episode: id, bed: 'D-05', at: '2026-12-09T04:21:00.000Z' }, '2026-12-09T04:23:00.000Z'), { status: 409, message: /belum aktif/ });
  act(store, 'nurse', 'assign', { episode: id, bed: 'D-05', at: '2026-12-09T04:22:00.000Z' }, '2026-12-09T04:23:00.000Z');
  assert.equal(episode(store, id).status, 'care');
});

test('A-06 · Perawat tidak dapat mengaktifkan bed nonaktif; admin wajib alasan', t => {
  const store = useStore(t);
  assert.throws(() => act(store, 'nurse', 'bedStatus', { bed: 'D-04', status: 'ready' }), { status: 403 });
  assert.throws(() => act(store, 'admin', 'bedStatus', { bed: 'D-04', status: 'ready' }), { status: 400 });
  act(store, 'admin', 'bedStatus', { bed: 'D-04', status: 'ready', reason: 'Perbaikan selesai' });
  const bed = store.read().beds.find(item => item.id === 'D-04');
  assert.equal(bed.status, 'ready');
  assert.equal(bed.history.at(-1).reason, 'Perbaikan selesai');
  act(store, 'nurse', 'bedStatus', { bed: 'C-08', status: 'ready' });
  assert.throws(() => act(store, 'nurse', 'bedStatus', { bed: 'C-08', status: 'ready' }), { status: 409 });
});

test('A-07 · Keputusan rujuk, lanjut rawat, lalu pulang tersimpan sebagai riwayat berversi', t => {
  const store = useStore(t);
  const id = inCare(store);
  act(store, 'doctor', 'plan', { episode: id, outcome: 'Rujuk RS', destination: 'RS Demo', condition: 'Stabil', text: 'Resume 1', education: 'Edukasi 1' });
  act(store, 'doctor', 'plan', { episode: id, outcome: 'Lanjut rawat' });
  act(store, 'doctor', 'plan', { episode: id, outcome: 'Pulang', text: 'Resume 3', education: 'Edukasi 3' });
  const saved = episode(store, id);
  assert.deepEqual(saved.plans.map(item => [item.version, item.outcome]), [[1, 'Rujuk RS'], [2, 'Lanjut rawat'], [3, 'Pulang']]);
  assert.equal(saved.plans[0].destination, 'RS Demo');
  assert.equal(saved.plan.outcome, 'Pulang');
});

test('A-08 · Kasir tidak dapat mengirim rincian episode yang masih dirawat', t => {
  const store = useStore(t);
  const id = inCare(store);
  assert.throws(() => act(store, 'cashier', 'billing', { episode: id }), { status: 409 });
  assert.equal(store.read().billing[id], undefined);
  act(store, 'cashier', 'billing', { episode: 'RI-021' });
  act(store, 'cashier', 'billing', { episode: 'RI-021' });
  assert.equal(store.read().billing['RI-021'].sends, 2);
  assert.equal(Object.keys(store.read().billing['RI-021'].items).length, 2);
});

test('A-09 · Observasi di luar rentang pencatatan ditolak dan disimpan sebagai angka', t => {
  const store = useStore(t);
  const id = inCare(store);
  const observe = (metric, value) => act(store, 'nurse', 'note', { episode: id, type: 'observation', metric, value, text: 'Observasi' });
  assert.throws(() => observe('SpO₂', '150'), { status: 400 });
  assert.throws(() => observe('Tekanan darah', '80/120'), { status: 400 });
  observe('SpO₂', '97');
  observe('Tekanan darah', '120/80');
  const notes = episode(store, id).notes;
  assert.equal(notes[0].numeric, 97);
  assert.deepEqual(notes[1].numeric, { systolic: 120, diastolic: 80 });
});

test('A-19 · Episode selesai menampilkan ruang dan bed terakhir, bukan tujuan awal', t => {
  const store = useStore(t);
  const ri021 = snapshot(store.read(), user('admin')).episodes.find(item => item.id === 'RI-021');
  assert.equal(ri021.room, 'B');
  assert.equal(ri021.lastBed, 'B-03');
  assert.equal(ri021.bed, null);
});
