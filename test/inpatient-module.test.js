import assert from 'node:assert/strict';
import test from 'node:test';
import { localServer } from '../server.js';
import { execute, monthlyReport, snapshot } from '../src/domain.js';
import {
  episodeAttentionNotes, episodeFollowUps, episodeReceivedServices, stayDuration, workspaceSummary,
} from '../src/inpatient-metrics.js';
import { seed, users } from '../src/master.js';
import { demoState } from '../src/seed.js';
import { openStore } from '../src/store.js';

const user = id => users.find(item => item.id === id);
const useStore = (t, creator) => {
  const store = openStore(':memory:', creator);
  t.after(() => store.close());
  return store;
};
const act = (store, actor, action, input = {}, at) => store.write(state => execute(state, user(actor), { action, ...input }, at));

test('Database demo dari main mendapat katalog tanpa menghapus episode atau mengarang nominal kiriman lama', t => {
  const store = useStore(t, () => {
    const legacy = seed(new Date('2026-11-20T10:00:00+07:00'));
    for (const key of ['items', 'tariffs', 'stock', 'stockLedger']) delete legacy[key];
    for (const room of legacy.rooms) delete room.tariff;
    legacy.billing['RI-021'] = {
      at: '2026-11-09T09:15:00Z', status: 'Terkirim ke kasir simulasi',
      items: { lodging: { quantity: 25, unit: 'jam' } },
    };
    return legacy;
  });
  const state = store.read();
  assert.equal(state.rooms.find(room => room.id === 'B').tariff, 'KAMAR-B');
  assert.ok(state.items.some(item => item.id === 'LAB-001'));
  const bill = snapshot(state, user('cashier')).episodes.find(ep => ep.id === 'RI-021').bill;
  assert.equal(bill.queueNumber, 'KSR-RI-021');
  assert.equal(bill.inQueue, true);
  act(store, 'cashier', 'billing', { episode: 'RI-021' }, '2026-12-01T00:00:00+07:00');
  const report = monthlyReport(store.read(), user('manager'), '2026-11', '2026-12-15T10:00:00+07:00');
  const room = report.rooms.find(row => row.roomId === 'B');
  assert.equal(room.billsCount, 1);
  assert.equal(room.unpricedBillsCount, 1);
  assert.equal(room.billedTotal, null);
});

test('AC 1.1–1.3 · Parameter Ruangan menyimpan bed, PIC, tim, tarif; ruangan nonaktif dikecualikan dari admisi namun histori terjaga', t => {
  const store = useStore(t);
  assert.throws(() => act(store, 'nurse', 'saveRoom', { mode: 'create', id: 'E', name: 'Ruang Baru' }), { status: 403 });

  // Buat ruangan baru tanpa kelompok beserta 2 bed (1 siap, 1 nonaktif), PIC, tim pendukung, dan tarif kamar.
  act(store, 'admin', 'saveRoom', {
    mode: 'create',
    id: 'E',
    name: 'Ruang Kenanga',
    group: '',
    className: 'Kelas II',
    tariff: 'KAMAR-B',
    picDoctor: 'doctor',
    picNurse: 'nurse',
    supportTeam: ['pharmacy', 'lab'],
    active: true,
    beds: [{ suffix: '01', status: 'ready' }, { suffix: '02', status: 'inactive' }],
  });

  const afterCreate = snapshot(store.read(), user('admin'));
  const roomE = afterCreate.rooms.find(r => r.id === 'E');
  assert.equal(roomE.name, 'Ruang Kenanga');
  assert.equal(roomE.group, '');
  assert.equal(roomE.picDoctor, 'doctor');
  assert.equal(roomE.picNurse, 'nurse');
  assert.deepEqual(roomE.supportTeam, ['pharmacy', 'lab']);
  assert.equal(roomE.tariff, 'KAMAR-B');
  assert.equal(afterCreate.beds.find(b => b.id === 'E-01').status, 'ready');
  assert.equal(afterCreate.beds.find(b => b.id === 'E-02').status, 'inactive');

  // Bed nonaktif E-02 ditolak untuk admisi; bed aktif E-01 berhasil.
  assert.throws(() => act(store, 'loket', 'admit', { rm: 'RM-016', room: 'E', bed: 'E-02', reason: 'Observasi' }), { status: 409 });
  const ep = act(store, 'loket', 'admit', { rm: 'RM-016', room: 'E', bed: 'E-01', reason: 'Observasi' }).episode;

  // Tidak boleh menonaktifkan ruangan yang masih memiliki bed terisi.
  assert.throws(() => act(store, 'admin', 'saveRoom', {
    mode: 'edit', id: 'E', name: 'Ruang Kenanga', active: false, beds: [{ id: 'E-01', status: 'occupied' }],
  }), { status: 409 });

  // Pulangkan pasien dan bebaskan bed; kemudian nonaktifkan ruangan E.
  act(store, 'nurse', 'discharge', { episode: ep, text: 'Pulang baik' });
  act(store, 'nurse', 'bedStatus', { bed: 'E-01', status: 'ready' });
  act(store, 'admin', 'saveRoom', {
    mode: 'edit', id: 'E', name: 'Ruang Kenanga Nonaktif', group: 'Bangsal Cadangan', active: false,
    tariff: 'KAMAR-B', picDoctor: 'doctor2', picNurse: 'nurse2', supportTeam: ['pharmacy'],
    beds: [{ id: 'E-01', status: 'ready' }, { id: 'E-02', status: 'inactive' }],
  });

  const afterDeactivate = snapshot(store.read(), user('admin'));
  assert.equal(afterDeactivate.rooms.find(r => r.id === 'E').active, false);
  // Ruangan nonaktif ditolak pada admisi baru.
  assert.throws(() => act(store, 'loket', 'admit', { rm: 'RM-017', room: 'E', bed: 'E-01', reason: 'Coba' }), { status: 409 });
  // Histori episode yang sudah selesai tetap terjaga rujukan ruangannya.
  const closedEp = afterDeactivate.episodes.find(e => e.id === ep);
  assert.equal(closedEp.room, 'E');
  assert.equal(closedEp.roomName, 'Ruang Kenanga Nonaktif');
  assert.equal(closedEp.lastBed, 'E-01');
});

test('AC 2.1–2.4 · Registrasi Rawat Inap langsung dari pasien terdaftar, penolakan bentrok tanpa parsial, dan konkurensi HTTP', async t => {
  const server = localServer(':memory:');
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const signIn = async id => (await fetch(base + '/api/session', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: id }),
  })).headers.get('set-cookie').split(';')[0];
  const post = (cookie, input) => fetch(base + '/api/actions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(input),
  });
  const getState = cookie => fetch(base + '/api/state', { headers: { Cookie: cookie } }).then(r => r.json());

  const [loket1, loket2, nurse] = await Promise.all([signIn('loket'), signIn('loket'), signIn('nurse')]);
  const initial = await getState(loket1);
  const readyABefore = initial.beds.filter(b => b.room === 'A' && b.status === 'ready').length;
  assert.ok(readyABefore >= 2);

  // Dua petugas bersamaan memilih bed terakhir/sama A-01: tepat satu berhasil (200), satu ditolak (409) tanpa episode parsial.
  const [res1, res2] = await Promise.all([
    post(loket1, { action: 'admit', rm: 'RM-016', room: 'A', bed: 'A-01', diagnosis: 'Demam tinggi', reason: 'Observasi', clientRequest: 'adm-race-0001' }),
    post(loket2, { action: 'admit', rm: 'RM-017', room: 'A', bed: 'A-01', diagnosis: 'Nyeri akut', reason: 'Observasi', clientRequest: 'adm-race-0002' }),
  ]);
  const statuses = [res1.status, res2.status].sort();
  assert.deepEqual(statuses, [200, 409]);

  // Retry dengan clientRequest yang sama pada petugas yang berhasil tidak membuat episode kedua.
  const winPayload = res1.status === 200
    ? { action: 'admit', rm: 'RM-016', room: 'A', bed: 'A-01', diagnosis: 'Demam tinggi', reason: 'Observasi', clientRequest: 'adm-race-0001' }
    : { action: 'admit', rm: 'RM-017', room: 'A', bed: 'A-01', diagnosis: 'Nyeri akut', reason: 'Observasi', clientRequest: 'adm-race-0002' };
  const winnerRm = winPayload.rm;
  const loserRm = winnerRm === 'RM-016' ? 'RM-017' : 'RM-016';
  const replay = await post(loket1, winPayload);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).replayed, true);

  const afterRace = await getState(nurse);
  assert.equal(afterRace.episodes.filter(e => e.rm === winnerRm && e.status !== 'closed').length, 1);
  assert.equal(afterRace.episodes.filter(e => e.rm === loserRm && e.status !== 'closed').length, 0, 'tidak ada episode parsial untuk yang ditolak');
  assert.equal(afterRace.beds.filter(b => b.room === 'A' && b.status === 'ready').length, readyABefore - 1);
});

test('AC 3.1–3.4 & AC 5.1–5.2 · Workspace Pemantauan dan Dashboard Operasional berbagi definisi yang sama dan menangani kapasitas nol', t => {
  const store = useStore(t, seed);
  // Tambahkan ruangan tanpa bed operasional untuk menguji AC 5.2 (kapasitas nol).
  act(store, 'admin', 'saveRoom', {
    mode: 'create', id: 'Z', name: 'Ruang Cadangan', group: 'Bangsal Cadangan', className: 'Kelas III', active: true, beds: [],
  });
  const snap = snapshot(store.read(), user('nurse'));
  const all = workspaceSummary(snap);
  const groupA = workspaceSummary(snap, { group: 'Bangsal Rawat Dewasa' });
  const roomZ = workspaceSummary(snap, { roomId: 'Z' });

  assert.equal(all.totals.activePatients, new Set(snap.episodes.filter(e => ['care', 'plan'].includes(e.status)).map(e => e.rm)).size);
  assert.equal(all.totals.occupiedBeds, snap.beds.filter(b => b.status === 'occupied').length);
  assert.equal(all.totals.readyBeds, snap.beds.filter(b => b.status === 'ready').length);
  assert.equal(groupA.rooms.length, 2);
  assert.equal(roomZ.totals.operationalBeds, 0);
  assert.equal(roomZ.totals.occupancyPercent, null);

  // Verifikasi kebutuhan berikutnya, catatan perhatian, layanan yang diterima, dan format lama dirawat.
  const ri042 = snap.episodes.find(e => e.id === 'RI-042');
  assert.ok(stayDuration(ri042.admittedAt, snap.now));
  assert.equal(episodeFollowUps(ri042).length, 0, 'episode tanpa tugas/order mengembalikan array kosong');
  assert.equal(episodeAttentionNotes(ri042).restricted, false);
  assert.ok(episodeReceivedServices(snap, ri042).length >= 1);

  const loketSnap = snapshot(store.read(), user('loket'));
  const ri042Loket = loketSnap.episodes.find(e => e.id === 'RI-042');
  assert.equal(episodeAttentionNotes(ri042Loket).restricted, true);
});

test('AC 4.1–4.5 · Detail Rawat Inap, antrean Kasir hanya setelah konfirmasi, idempotensi, dan penanganan gagal kirim', t => {
  const store = useStore(t);
  const epId = act(store, 'loket', 'admit', { rm: 'RM-016', room: 'A', bed: 'A-01', diagnosis: 'Observasi', reason: 'Demam' }).episode;
  act(store, 'nurse', 'action', { episode: epId, service: 'T-001', qty: '1', text: 'Tindakan awal' });

  // Sebelum proses pulang: ada estimasi biaya, belum ada di antrean kasir.
  const beforeDischarge = snapshot(store.read(), user('nurse')).episodes.find(e => e.id === epId);
  assert.equal(beforeDischarge.bill.estimate, true);
  assert.ok(beforeDischarge.bill.total >= 450_000 + 150_000);
  assert.equal(beforeDischarge.bill.inQueue, false);
  assert.equal(store.read().billing[epId], undefined);

  // Simulasi gagal pengiriman tagihan saat proses pulang (AC 4.5).
  const failRes = act(store, 'nurse', 'discharge', { episode: epId, text: 'Pulang', simulateBillingFailure: true });
  assert.equal(failRes.billingQueued, false);
  assert.equal(failRes.billingStatus, 'Gagal dikirim');
  const afterFail = snapshot(store.read(), user('nurse')).episodes.find(e => e.id === epId);
  assert.equal(afterFail.status, 'closed');
  assert.equal(afterFail.bed, null);
  assert.equal(store.read().beds.find(b => b.id === 'A-01').status, 'cleaning');
  assert.equal(afterFail.bill.inQueue, false, 'gagal kirim tidak boleh dianggap berhasil masuk antrean kasir');

  // Kirim ulang yang aman + percobaan kirim ulang berikutnya tidak menggandakan antrean (AC 4.4).
  const retry1 = act(store, 'nurse', 'billing', { episode: epId, clientRequest: 'bill-retry-1' });
  const retry2 = act(store, 'cashier', 'billing', { episode: epId, clientRequest: 'bill-retry-2' });
  assert.equal(retry1.billingQueued, true);
  assert.equal(retry2.billingQueued, true);
  assert.equal(retry1.queueNumber, retry2.queueNumber);
  assert.equal(retry1.billNumber, retry2.billNumber);
  const cashierView = snapshot(store.read(), user('cashier'));
  assert.equal(cashierView.episodes.filter(e => e.id === epId && e.bill.inQueue).length, 1);
});

test('AC 6.1–6.4 · Dashboard Bulanan menghitung episode lintas batas bulan, hari-bed, biaya, dan histori tidak tersedia', t => {
  const store = useStore(t, () => seed(new Date('2026-11-20T10:00:00+07:00')));
  // Buat episode yang dimulai November (2026-11-28) dan masih dirawat hingga Desember (2026-12-05).
  const novStart = '2026-11-28T00:00:00+07:00';
  const decExit = '2026-12-05T00:00:00+07:00';
  const decNow = '2026-12-15T10:00:00+07:00';
  const ep = act(store, 'loket', 'admit', { rm: 'RM-016', room: 'A', bed: 'A-01', reason: 'Lintas bulan', at: novStart }, novStart).episode;
  act(store, 'nurse', 'discharge', { episode: ep, text: 'Pulang', at: decExit, simulateBillingFailure: true }, decExit);
  const beforeSend = monthlyReport(store.read(), user('manager'), '2026-12', '2026-12-06T00:00:00+07:00');
  assert.equal(beforeSend.rooms.find(r => r.roomId === 'A').billedTotal, null);
  act(store, 'nurse', 'billing', { episode: ep }, '2026-12-07T00:00:00+07:00');

  const decReport = monthlyReport(store.read(), user('manager'), '2026-12', decNow);
  const roomA = decReport.rooms.find(r => r.roomId === 'A');
  assert.equal(decReport.isCurrentMonth, true);
  assert.equal(decReport.cutoff, new Date(decNow).toISOString());
  assert.equal(roomA.admissionsCount, 0, 'masuk bulan November tidak dihitung sebagai admission Desember');
  assert.equal(roomA.dischargesCount, 1, 'keluar 5 Desember dihitung sebagai discharge Desember');
  assert.equal(roomA.occupancyEpisodes.find(item => item.episode === ep).bedDays, 4, 'hanya 4 hari di bulan Desember (1–5 Des)');
  assert.ok(roomA.billedTotal > 0);
  assert.equal(roomA.billsCount, 1);
  assert.equal(roomA.paidTotal, null);

  const doctorRoom = monthlyReport(store.read(), user('doctor'), '2026-12', decNow).rooms.find(r => r.roomId === 'A');
  assert.equal(doctorRoom.dischargesCount, roomA.dischargesCount);
  assert.ok(!doctorRoom.dischargeIds.includes(ep));
  assert.ok(!doctorRoom.occupancyEpisodes.some(row => row.episode === ep));
  assert.equal(doctorRoom.billedTotal, null);

  // Bulan Oktober 2026 (sebelum kapasitas bed 2026-11-01) menampilkan Data historis belum tersedia.
  const octReport = monthlyReport(store.read(), user('manager'), '2026-10', decNow);
  assert.equal(octReport.rooms[0].occupancyStatus, 'unavailable');
  assert.equal(octReport.rooms[0].occupancyMessage, 'Data historis belum tersedia');

  // Pada seed demo lengkap (dataStart di akhir Nov/awal Des), bulan 2026-11 menandai Data historis belum tersedia.
  const demo = useStore(t, () => demoState(new Date(decNow)));
  const demoNov = monthlyReport(demo.read(), user('manager'), '2026-11', decNow);
  assert.equal(demoNov.rooms[0].occupancyStatus, 'unavailable');
  assert.equal(demoNov.rooms[0].occupancyMessage, 'Data historis belum tersedia');
});
