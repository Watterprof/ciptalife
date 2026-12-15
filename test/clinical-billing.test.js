import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { resetDemo, seedDemo } from '../scripts/demo-data.js';
import { episodeBill } from '../src/billing.js';
import { execute, snapshot } from '../src/domain.js';
import { users } from '../src/master.js';
import { demoPatients, demoState } from '../src/seed.js';
import { openStore } from '../src/store.js';

// Alur pemeriksaan, farmasi, eMAR, BMHP, rujukan, dan tagihan dengan data sintetis dan jam terkendali.
const HOUR = 3_600_000;
const user = id => users.find(item => item.id === id);
const useStore = t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  return store;
};
function clock(store, start = new Date(Date.now() - 72 * HOUR).toISOString()) {
  const at = hours => new Date(Date.parse(start) + hours * HOUR).toISOString();
  const act = (hours, actor, action, input = {}) => store.write(state => execute(state, user(actor), { action, ...input }, at(hours)));
  return { at, act };
}
const episodeOf = (store, id) => store.read().episodes.find(item => item.id === id);
const billOf = (store, id, now) => episodeBill(store.read(), episodeOf(store, id), now);
const totals = bill => Object.fromEntries(bill.categories.map(row => [row.category, row.total]));
function admitted({ act }, { rm = 'RM-016', room = 'A', bed = 'A-01', payer = 'Umum' } = {}) {
  const visit = act(0, 'loket', 'registerVisit', { rm, unit: 'IGD', payer, text: 'Skenario sintetis' }).visit;
  act(0, 'doctor', 'visitDecision', { visit, outcome: 'Rawat Inap', roomRecommendation: 'regular', text: 'Perlu rawat inap' });
  const episode = act(0, 'loket', 'admit', { visit, room, bed }).episode;
  act(0, 'nurse', 'allergy', { episode, status: 'Tidak ada alergi' });
  return episode;
}
function medication({ act }, episode, requestedQty = 2, at = 2) {
  act(at, 'doctor', 'order', { episode, type: 'medication', item: 'OBT-001', doseQty: '1', requestedQty: String(requestedQty), route: 'Oral', schedule: '2 kali sehari', purpose: 'Selama dirawat' });
}

test('Tagihan contoh Rp1.190.000: Kelas I 48 jam, 1 tindakan, 2 obat, 3 kasa, 1 visite; simpan ulang tidak menggandakan', t => {
  const store = useStore(t);
  const time = clock(store);
  const { act, at } = time;
  const id = admitted(time);
  act(1, 'doctor', 'note', { episode: id, type: 'visit', diagnosis: 'Diagnosis sintetis', text: 'Visite' });
  medication(time, id);
  const order = episodeOf(store, id).orders.at(-1).id;
  act(2.5, 'pharmacy', 'verifyOrder', { episode: id, item: order });
  act(3, 'pharmacy', 'dispense', { episode: id, item: order, qty: '2' });
  assert.equal(billOf(store, id, at(3)).lines.filter(row => row.category === 'obat').length, 0, 'obat diserahkan tetapi belum diberikan tidak ditagih');
  act(4, 'nurse', 'action', { episode: id, service: 'T-001', qty: '1', text: 'Tindakan selesai' });
  const supply = { episode: id, item: 'BMHP-001', qty: '3', text: 'Kasa', clientRequest: 'kasa-retry-0001' };
  act(5, 'nurse', 'useSupply', supply);
  assert.equal(act(5.1, 'nurse', 'useSupply', supply).replayed, true);
  act(6, 'nurse', 'administer', { episode: id, item: order, slot: 'Pagi', status: 'Diberikan', verified: 'on', qty: '1' });
  assert.throws(() => act(6.2, 'nurse', 'administer', { episode: id, item: order, slot: 'pagi', status: 'Diberikan', verified: 'on', qty: '1' }), { status: 409 });
  act(18, 'nurse', 'administer', { episode: id, item: order, slot: 'Malam', status: 'Diberikan', verified: 'on', qty: '1' });
  const running = billOf(store, id, at(30));
  assert.equal(running.statusLabel, 'Estimasi berjalan');
  assert.equal(running.lines.find(row => row.category === 'kamar').estimate, true);
  act(46, 'doctor', 'plan', { episode: id, outcome: 'Pulang', text: 'Resume', education: 'Edukasi' });
  act(48, 'nurse', 'exit', { episode: id, text: 'Pulang' });
  const bill = billOf(store, id, at(48));
  assert.equal(bill.total, 1_190_000);
  assert.deepEqual(totals(bill), { kamar: 900_000, visite: 75_000, tindakan: 150_000, obat: 50_000, bmhp: 15_000 });
  assert.equal(bill.lines.find(row => row.category === 'kamar').qty, 2);
  assert.ok(bill.lines.every(row => row.source.ids.length && row.unitPrice !== null));
  assert.equal(episodeOf(store, id).supplies.length, 1);
});

test('Kamar per blok 24 jam: mutasi di dalam blok tidak menambah biaya, blok berikutnya memakai kamar di awal blok', t => {
  const store = useStore(t);
  const time = clock(store);
  const { act, at } = time;
  const id = admitted(time);
  act(10, 'nurse', 'transfer', { episode: id, bed: 'B-03', text: 'Pindah kelas' });
  const estimate = billOf(store, id, at(30)).lines.filter(row => row.category === 'kamar');
  assert.deepEqual(estimate.map(row => [row.code, row.qty]), [['KAMAR-A', 1], ['KAMAR-B', 1]]);
  act(48.5, 'doctor', 'plan', { episode: id, outcome: 'Pulang', text: 'Resume', education: 'Edukasi' });
  act(49, 'nurse', 'exit', { episode: id, text: 'Pulang' });
  const rooms = billOf(store, id, at(49)).lines.filter(row => row.category === 'kamar');
  assert.deepEqual(rooms.map(row => [row.code, row.qty, row.subtotal]), [['KAMAR-A', 1, 450_000], ['KAMAR-B', 2, 600_000]]);
  assert.ok(rooms.every(row => !row.estimate));
});

test('Farmasi: verifikasi, penyerahan parsial, stok berkurang sekali, retur menambah stok, koreksi eMAR menyesuaikan biaya', t => {
  const store = useStore(t);
  const time = clock(store);
  const { act, at } = time;
  const id = admitted(time);
  medication(time, id, 4);
  const order = episodeOf(store, id).orders.at(-1).id;
  const stock = () => store.read().stock['OBT-001'];
  const before = stock();
  assert.throws(() => act(3, 'pharmacy', 'dispense', { episode: id, item: order, qty: '2' }), { status: 409, message: /Verifikasi/ });
  assert.throws(() => act(3, 'nurse', 'dispense', { episode: id, item: order, qty: '2' }), { status: 403 });
  act(3, 'pharmacy', 'verifyOrder', { episode: id, item: order });
  const dispense = { episode: id, item: order, qty: '2', clientRequest: 'dispense-retry-01' };
  act(3.5, 'pharmacy', 'dispense', dispense);
  act(3.6, 'pharmacy', 'dispense', dispense);
  assert.equal(stock(), before - 2);
  assert.equal(episodeOf(store, id).orders.at(-1).status, 'Diserahkan sebagian');
  assert.throws(() => act(3.7, 'pharmacy', 'dispense', { episode: id, item: order, qty: '3' }), { status: 409, message: /melebihi resep/ });
  assert.throws(() => act(4, 'nurse', 'administer', { episode: id, item: order, slot: 'Pagi', status: 'Diberikan', verified: 'on', qty: '3' }), { status: 409, message: /sisa 2/ });
  act(4, 'nurse', 'administer', { episode: id, item: order, slot: 'Pagi', status: 'Diberikan', verified: 'on', qty: '2' });
  act(5, 'nurse', 'administer', { episode: id, item: order, slot: 'Siang', status: 'Tidak diberikan', text: 'Pasien tidur, dijadwalkan ulang.' });
  const given = episodeOf(store, id).orders.at(-1).administrations[0].id;
  assert.equal(billOf(store, id, at(6)).lines.find(row => row.category === 'obat').qty, 2);
  act(6, 'nurse', 'correctAdministration', { episode: id, item: order, administration: given, qty: '1', text: 'Salah input, hanya 1 tablet.' });
  const corrected = billOf(store, id, at(6)).lines.filter(row => row.category === 'obat');
  assert.deepEqual(corrected.map(row => [row.qty, row.subtotal]), [[1, 25_000]]);
  assert.equal(episodeOf(store, id).orders.at(-1).administrations[0].qty, 2, 'catatan asal tetap tersimpan');
  assert.throws(() => act(7, 'pharmacy', 'returnMedication', { episode: id, item: order, qty: '2', text: 'Retur' }), { status: 409 });
  act(7, 'pharmacy', 'returnMedication', { episode: id, item: order, qty: '1', text: 'Sisa dikembalikan' });
  assert.equal(stock(), before - 1);
  assert.equal(billOf(store, id, at(7)).lines.filter(row => row.category === 'obat').reduce((sum, row) => sum + row.subtotal, 0), 25_000);
  act(8, 'doctor', 'order', { episode: id, type: 'medication', item: 'OBT-001', doseQty: '1', requestedQty: '500', route: 'Oral', schedule: 'x', purpose: 'Selama dirawat' });
  const large = episodeOf(store, id).orders.at(-1).id;
  act(8.5, 'pharmacy', 'verifyOrder', { episode: id, item: large });
  assert.throws(() => act(9, 'pharmacy', 'dispense', { episode: id, item: large, qty: '500' }), { status: 409, message: /Stok/ });
});

test('BMHP yang termasuk paket tindakan tidak ditagih terpisah; kelebihannya ditagih', t => {
  const store = useStore(t);
  const time = clock(store);
  const { act, at } = time;
  const id = admitted(time);
  act(2, 'nurse', 'action', { episode: id, service: 'T-002', qty: '1', text: 'Perawatan luka paket' });
  const action = episodeOf(store, id).actions.at(-1).id;
  act(2.1, 'nurse', 'useSupply', { episode: id, item: 'BMHP-001', qty: '3', actionRef: action });
  const supply = billOf(store, id, at(3)).lines.find(row => row.category === 'bmhp');
  assert.deepEqual([supply.qty, supply.included, supply.subtotal], [1, 2, 5_000]);
  assert.equal(billOf(store, id, at(3)).lines.find(row => row.category === 'tindakan').subtotal, 175_000);
  assert.throws(() => act(2.2, 'nurse', 'useSupply', { episode: id, item: 'BMHP-001', qty: '1', actionRef: 'ACT-tidak-ada' }), { status: 404 });
});

test('Tarif berversi: transaksi memakai harga sesuai masa berlaku; hanya admin yang mengelola master', t => {
  const store = useStore(t);
  const time = clock(store);
  const { act, at } = time;
  const id = admitted(time);
  act(5, 'doctor', 'note', { episode: id, type: 'visit', diagnosis: 'Dx', text: 'Visite pertama' });
  assert.throws(() => act(9, 'cashier', 'tariffSave', { code: 'VISITE', name: 'Visite dokter', category: 'visite', unit: 'kunjungan', price: '90000', validFrom: at(10) }), { status: 403 });
  act(9, 'admin', 'tariffSave', { code: 'VISITE', name: 'Visite dokter', category: 'visite', unit: 'kunjungan', price: '90000', validFrom: at(10) });
  assert.throws(() => act(9.5, 'admin', 'tariffSave', { code: 'VISITE', name: 'Visite dokter', category: 'visite', unit: 'kunjungan', price: '1', validFrom: at(1) }), { status: 409 });
  act(20, 'doctor', 'note', { episode: id, type: 'visit', diagnosis: 'Dx', text: 'Visite kedua' });
  const visits = billOf(store, id, at(21)).lines.filter(row => row.category === 'visite');
  assert.deepEqual(visits.map(row => row.unitPrice), [75_000, 90_000]);
  const versions = store.read().tariffs.filter(row => row.code === 'VISITE');
  assert.equal(versions.length, 2);
  assert.equal(versions[0].price, 75_000, 'nominal versi lama tidak diubah');
  assert.equal(versions[0].validTo, versions[1].validFrom);
});

test('Kasir: item tanpa tarif ditahan, koreksi beralasan, verifikasi, final, pembayaran parsial dan lunas', t => {
  const store = useStore(t);
  const time = clock(store);
  const { act, at } = time;
  const id = admitted(time);
  act(2, 'nurse', 'useSupply', { episode: id, item: 'BMHP-002', qty: '2', text: 'Spuit' });
  act(3, 'nurse', 'action', { episode: id, service: 'T-001', qty: '2', text: 'Dua kali tindakan' });
  assert.throws(() => act(4, 'cashier', 'billVerify', { episode: id }), { status: 409, message: /keluar aktual/ });
  act(10, 'doctor', 'plan', { episode: id, outcome: 'Pulang', text: 'Resume', education: 'Edukasi' });
  act(11, 'nurse', 'exit', { episode: id, text: 'Pulang' });
  assert.throws(() => act(12, 'cashier', 'billVerify', { episode: id }), { status: 409, message: /BMHP-SPUIT/ });
  assert.equal(billOf(store, id, at(12)).needsConfig.length, 1);
  act(12.5, 'admin', 'tariffSave', { code: 'BMHP-SPUIT', name: 'Spuit 3 mL', category: 'bmhp', unit: 'buah', price: '3000', validFrom: '2026-01-01T00:00:00+07:00' });
  assert.equal(billOf(store, id, at(13)).needsConfig.length, 0);
  assert.throws(() => act(13, 'cashier', 'billPay', { episode: id, amount: '1000', method: 'Tunai' }), { status: 409, message: /Finalisasi/ });
  act(13, 'cashier', 'billVerify', { episode: id });
  const action = billOf(store, id, at(13)).lines.find(row => row.category === 'tindakan');
  assert.throws(() => act(13.5, 'cashier', 'billCorrect', { episode: id, item: action.key, qty: '1' }), { status: 400 });
  act(13.5, 'cashier', 'billCorrect', { episode: id, item: action.key, qty: '1', reason: 'Tindakan kedua tercatat ganda oleh shift malam.' });
  const corrected = billOf(store, id, at(14));
  assert.equal(corrected.status, 'draft', 'koreksi membatalkan verifikasi');
  assert.equal(corrected.lines.find(row => row.key === action.key).originalQty, 2);
  assert.equal(corrected.total, 450_000 + 150_000 + 6_000);
  assert.throws(() => act(14, 'cashier', 'billFinalize', { episode: id }), { status: 409 });
  act(14, 'cashier', 'billVerify', { episode: id });
  act(14.5, 'cashier', 'billFinalize', { episode: id });
  assert.throws(() => act(15, 'cashier', 'billCorrect', { episode: id, item: action.key, qty: '2', reason: 'x' }), { status: 409 });
  act(15, 'cashier', 'billPay', { episode: id, amount: '100000', method: 'Tunai' });
  assert.equal(billOf(store, id, at(15)).paymentLabel, 'Dibayar sebagian');
  assert.throws(() => act(15.5, 'cashier', 'billPay', { episode: id, amount: '600000', method: 'Tunai' }), { status: 409, message: /melebihi/ });
  act(16, 'cashier', 'billPay', { episode: id, amount: '506000', method: 'Transfer bank' });
  const paid = billOf(store, id, at(16));
  assert.deepEqual([paid.paymentLabel, paid.remaining, paid.payments.length], ['Lunas', 0, 2]);
  // Status klinis, tagihan, dan pengiriman simulasi terpisah.
  assert.equal(episodeOf(store, id).status, 'closed');
  assert.equal(store.read().billing[id], undefined);
  const bpjs = admitted(clock(store), { rm: 'RM-017', room: 'B', bed: 'B-03', payer: 'BPJS' });
  const coverage = billOf(store, bpjs, at(16)).coverage;
  assert.deepEqual([coverage.defined, coverage.amount], [false, null], 'tanggungan BPJS ditandai belum ditetapkan, bukan nol');
});

test('Rujukan darurat tetap berjalan saat tagihan belum diproses; bed pembersihan lalu siap setelah konfirmasi', t => {
  const store = useStore(t);
  const time = clock(store);
  const { act, at } = time;
  const id = admitted(time);
  assert.throws(() => act(2, 'doctor', 'plan', { episode: id, outcome: 'Rujuk RS', destination: 'RS Demo', text: 'Resume', education: 'Edukasi' }), { status: 400, message: /kondisi/ });
  act(2, 'doctor', 'plan', { episode: id, outcome: 'Rujuk RS', destination: 'RS Demo', condition: 'Sesak, SpO₂ 90%', urgent: 'on', text: 'Resume', education: 'Edukasi' });
  act(2.2, 'doctor', 'exit', { episode: id, text: 'Diantar ambulans; serah terima di IGD tujuan.' });
  const episode = episodeOf(store, id);
  assert.deepEqual([episode.status, episode.plan.condition, episode.plan.urgent], ['closed', 'Sesak, SpO₂ 90%', true]);
  assert.equal(billOf(store, id, at(3)).statusLabel, 'Draf');
  assert.equal(store.read().beds.find(bed => bed.id === 'A-01').status, 'cleaning');
  act(4, 'nurse', 'bedStatus', { bed: 'A-01', status: 'ready' });
  assert.equal(store.read().beds.find(bed => bed.id === 'A-01').status, 'ready');
});

test('Biaya Poli/IGD dibukukan di kunjungan asal dan tidak terhitung ulang di rawat inap', t => {
  const store = useStore(t);
  const { act, at } = clock(store);
  const visit = act(0, 'loket', 'registerVisit', { rm: 'RM-016', unit: 'IGD', payer: 'Umum', text: 'Sesak' }).visit;
  act(0.2, 'doctor', 'visitExam', { visit, text: 'Wheezing', diagnosis: 'Asma' });
  act(0.3, 'doctor', 'visitAction', { visit, service: 'T-003', qty: '1', text: 'Nebulisasi' });
  const prescription = { visit, type: 'medication', item: 'OBT-001', doseQty: '1', route: 'Oral', schedule: 'Jadwal demo', requestedQty: '4' };
  assert.throws(() => act(0.35, 'doctor', 'visitOrder', { ...prescription, item: 'LAB-001' }), { status: 400 });
  act(0.35, 'doctor', 'visitOrder', prescription);
  const visibleVisit = actor => snapshot(store.read(), user(actor), at(0.35)).visits.find(item => item.id === visit);
  assert.equal(visibleVisit('doctor').phase, 'examining');
  const item = visibleVisit('pharmacy').orders[0].id;
  assert.equal(visibleVisit('pharmacy').orders[0].status, 'Menunggu verifikasi');
  act(0.4, 'doctor', 'visitOrder', { visit, item: 'LAB-001' });
  const labOrder = visibleVisit('lab').orders[0].id;
  assert.equal(visibleVisit('lab').orders.length, 1);
  assert.equal(visibleVisit('pharmacy').orders.length, 1);
  assert.throws(() => act(0.5, 'pharmacy', 'verifyOrder', { visit, item: labOrder }), { status: 409 });
  assert.throws(() => act(0.5, 'doctor', 'verifyOrder', { visit, item }), { status: 403 });
  assert.throws(() => act(0.5, 'pharmacy', 'dispense', { visit, item, qty: '2' }), { status: 409 });
  act(0.6, 'lab', 'result', { visit, item: labOrder, text: 'Leukosit normal' });
  act(0.8, 'doctor', 'visitDecision', { visit, outcome: 'Rawat Inap', roomRecommendation: 'regular', text: 'Observasi' });
  const id = act(1, 'loket', 'admit', { visit, room: 'A', bed: 'A-01' }).episode;
  const stock = store.read().stock['OBT-001'];
  act(1.1, 'pharmacy', 'verifyOrder', { visit, item });
  act(1.2, 'pharmacy', 'dispense', { visit, item, qty: '3', clientRequest: 'dispense-visit-1' });
  act(1.2, 'pharmacy', 'dispense', { visit, item, qty: '3', clientRequest: 'dispense-visit-1' });
  act(1.3, 'pharmacy', 'returnMedication', { visit, item, qty: '1', text: 'Retur demo' });
  assert.equal(store.read().stock['OBT-001'], stock - 2);
  assert.deepEqual(billOf(store, id, at(2)).lines.map(row => row.category), ['kamar']);
  const cashier = snapshot(store.read(), user('cashier'), at(2)).episodes.find(item => item.id === id);
  assert.deepEqual(cashier.visitCharges.lines.map(row => [row.category, row.subtotal]), [['tindakan', 150_000], ['lab', 80_000], ['obat', 50_000]]);
  assert.equal(cashier.bill.total, 450_000);
});

test('Pemeriksaan Poli/IGD: antrean per unit dan penugasan, hasil lab kembali ke kunjungan, rujukan dari pemeriksaan', t => {
  const store = useStore(t);
  const { act } = clock(store);
  const visit = act(0, 'loket', 'registerVisit', { rm: 'RM-016', unit: 'Poli', poli: 'Poli Anak', payer: 'BPJS', text: 'Demam' }).visit;
  const phase = actor => snapshot(store.read(), user(actor)).visits.find(item => item.id === visit);
  assert.equal(phase('doctor').serves, false);
  assert.equal(phase('doctor2').serves, true);
  assert.throws(() => act(0.1, 'doctor', 'visitExam', { visit, text: 'x', diagnosis: 'y' }), { status: 403 });
  act(0.2, 'doctor2', 'visitExam', { visit, text: 'Faring hiperemis', diagnosis: 'Faringitis' });
  assert.equal(phase('doctor2').phase, 'examining');
  act(0.3, 'doctor2', 'visitOrder', { visit, item: 'LAB-001' });
  assert.equal(phase('doctor2').statusLabel, 'Menunggu hasil');
  const lab = snapshot(store.read(), user('lab')).visits.find(item => item.id === visit);
  assert.equal(lab.orders.length, 1);
  assert.equal(phase('pharmacy'), undefined);
  act(1, 'lab', 'result', { visit, item: lab.orders[0].id, text: 'Leukosit 13.000' });
  assert.equal(phase('doctor2').phase, 'newResult');
  act(1.2, 'doctor2', 'reviewResult', { visit, item: lab.orders[0].id, text: 'Infeksi bakteri' });
  assert.equal(phase('doctor2').phase, 'examining');
  assert.throws(() => act(1.5, 'doctor2', 'visitDecision', { visit, outcome: 'Rujuk RS', text: 'Rujuk' }), { status: 400 });
  act(1.5, 'doctor2', 'visitDecision', { visit, outcome: 'Rujuk RS', text: 'Butuh spesialis anak', destination: 'RSUD (simulasi)', condition: 'Stabil, demam 38,5', handover: 'Diantar keluarga' });
  const referred = phase('loket');
  assert.deepEqual([referred.phase, referred.referral.destination, referred.referral.condition], ['referred', 'RSUD (simulasi)', 'Stabil, demam 38,5']);
  assert.throws(() => act(2, 'loket', 'admit', { visit, room: 'A' }), { status: 409 });
});

test('Instruksi dokter dari master masuk daftar kerja perawat dan realisasinya menjadi sumber biaya', t => {
  const store = useStore(t);
  const time = clock(store);
  const { act, at } = time;
  const id = admitted(time);
  act(1, 'doctor', 'instruction', { episode: id, kind: 'tindakan', item: 'T-001', qty: '1', text: 'Ganti balut', due: at(2) });
  act(1.1, 'doctor', 'instruction', { episode: id, kind: 'bmhp', item: 'BMHP-001', qty: '2', due: at(2) });
  assert.throws(() => act(1.2, 'doctor', 'instruction', { episode: id, kind: 'tindakan', item: 'OBT-001', qty: '1', due: at(2) }), { status: 400 });
  const tasks = snapshot(store.read(), user('nurse')).episodes.find(item => item.id === id).tasks;
  assert.deepEqual(tasks.map(task => task.title), ['Tindakan perawatan demo × 1 tindakan — Ganti balut', 'Kasa steril × 2 pak']);
  const stock = store.read().stock['BMHP-001'];
  act(2, 'nurse', 'performTask', { episode: id, item: tasks[0].id, status: 'Ditunda', text: 'Pasien sedang makan' });
  assert.equal(episodeOf(store, id).actions.length, 0);
  act(3, 'nurse', 'performTask', { episode: id, item: tasks[0].id, status: 'Selesai', text: 'Selesai' });
  act(3.1, 'nurse', 'performTask', { episode: id, item: tasks[1].id, status: 'Selesai', text: 'Dipakai untuk balutan' });
  const episode = episodeOf(store, id);
  assert.equal(episode.actions[0].task, tasks[0].id);
  assert.equal(episode.supplies[0].task, tasks[1].id);
  assert.equal(store.read().stock['BMHP-001'], stock - 2);
  const lines = billOf(store, id, at(4)).lines;
  assert.ok(lines.find(row => row.category === 'tindakan').source.ids.includes(tasks[0].id));
  assert.equal(lines.find(row => row.category === 'bmhp').subtotal, 10_000);
});

test('Seed demo: riwayat terhubung, tagihan Rp1.190.000 siap dibuka, BOR periode hanya bila riwayat cukup', () => {
  const now = new Date();
  const state = demoState(now);
  const byName = name => state.patients.find(patient => patient.name === name).rm;
  const rudi = state.episodes.find(item => item.rm === byName(demoPatients.billExample));
  const cashier = snapshot(state, user('cashier'), now.toISOString()).episodes.find(item => item.id === rudi.id);
  assert.deepEqual([cashier.bill.total, cashier.bill.statusLabel, cashier.bill.paymentLabel], [1_190_000, 'Draf', 'Belum dibayar']);
  const sari = state.episodes.find(item => item.rm === byName(demoPatients.activeInpatient));
  assert.equal(sari.status, 'care');
  assert.equal(sari.placements.length, 2);
  assert.ok(sari.orders.some(order => order.status === 'Diserahkan sebagian'));
  assert.ok(sari.orders.some(order => order.returns?.length));
  assert.ok(sari.orders.flatMap(order => order.administrations).some(row => row.status === 'Tidak diberikan'));
  assert.ok(sari.notes.some(note => note.previous), 'ada amendemen');
  assert.ok(sari.supplies.length >= 2);
  const paid = Object.entries(state.bills).find(([, bill]) => bill.payments?.length);
  assert.ok(paid, 'ada tagihan lunas');
  assert.equal(state.visits.find(item => item.rm === byName(demoPatients.manualFlow)).status, 'exam');
  assert.ok(state.visits.some(item => item.status === 'referred'));
  const indicators = snapshot(state, user('manager'), now.toISOString()).indicators;
  for (const bor of indicators.bor) assert.ok(bor.percent > 0 && bor.percent <= 100, 'BOR ' + bor.days + ' hari dapat dihitung dari riwayat dua minggu');
  assert.ok(state.visits.filter(item => item.status === 'done').length >= 30, 'riwayat kunjungan harian beberapa hari');
  assert.deepEqual([...new Set(Object.values(state.bills).map(bill => bill.status))].sort(), ['final', 'verified']);
  assert.ok(Object.values(state.bills).some(bill => bill.payments.length && bill.payments.reduce((sum, row) => sum + row.amount, 0) < bill.total), 'ada tagihan dibayar sebagian');
  const yesterday = new Date(now.getTime() - 24 * HOUR).toISOString().slice(0, 10);
  assert.ok(state.visits.some(item => item.at.slice(0, 10) === yesterday || new Date(Date.parse(item.at) + 7 * HOUR).toISOString().slice(0, 10) === new Date(now.getTime() + 7 * HOUR - 24 * HOUR).toISOString().slice(0, 10)), 'ada kunjungan kemarin');
  assert.ok(indicators.occupancy.percent > 0);
  const snapshotFor = id => snapshot(state, user(id), now.toISOString());
  for (const actor of ['doctor', 'doctor2']) {
    const phases = new Set(snapshotFor(actor).visits.filter(visit => visit.serves).map(visit => visit.phase));
    for (const phase of ['exam', 'examining', 'awaitingResult', 'newResult', 'done']) assert.ok(phases.has(phase), actor + ': ' + phase);
  }
  const medicationStatuses = new Set(snapshotFor('pharmacy').visits.flatMap(visit => visit.orders.map(order => order.status)));
  for (const status of ['Menunggu verifikasi', 'Diverifikasi', 'Diserahkan sebagian', 'Diserahkan']) assert.ok(medicationStatuses.has(status), status);
  for (const actor of ['lab', 'radiology']) {
    const view = snapshotFor(actor);
    const orders = [...view.visits, ...view.episodes].flatMap(subject => subject.orders);
    assert.ok(orders.some(order => !order.result) && orders.some(order => order.result), actor);
  }
  for (const actor of ['nurse', 'nurse2']) {
    assert.ok(snapshotFor(actor).episodes.some(episode => episode.handovers.some(item => item.recipient === actor && !item.accepted)), actor);
  }
  assert.ok(snapshotFor('nurse').episodes.some(episode => episode.status === 'waiting' && episode.roomRecommendation === 'isolation'));
  assert.ok(snapshotFor('nurse').episodes.some(episode => episode.status === 'plan'));
  assert.ok(snapshotFor('cashier').episodes.some(episode => episode.bill.statusLabel === 'Final' && episode.bill.paymentLabel === 'Belum dibayar'));
  assert.deepEqual(new Set(snapshotFor('admin').integrations.map(item => item.status)), new Set(['Terkonfirmasi', 'Perlu rekonsiliasi']));
});

test('Perintah seed demo tidak menggandakan data; reset hanya untuk database demo dan membuat cadangan', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'ciptalife-seed-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const demo = join(directory, 'demo.sqlite');
  assert.equal(seedDemo(demo).status, 'seeded');
  assert.equal(seedDemo(demo).status, 'unchanged');
  const count = () => {
    const database = new DatabaseSync(demo);
    const patients = JSON.parse(database.prepare('SELECT data FROM demo_state').get().data).patients.length;
    database.close();
    return patients;
  };
  const patients = count();
  seedDemo(demo);
  assert.equal(count(), patients);
  const reset = await resetDemo(demo);
  assert.ok(reset.backup && existsSync(reset.backup));
  assert.equal(count(), patients);
  const other = join(directory, 'other.sqlite');
  const database = new DatabaseSync(other);
  database.exec('CREATE TABLE demo_state (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL CHECK (json_valid(data)), revision INTEGER NOT NULL) STRICT;');
  database.prepare('INSERT INTO demo_state VALUES (1, ?, 0)').run(JSON.stringify({ facility: 'PKM-NYATA', patients: [{ rm: 'RM-1' }] }));
  database.close();
  assert.throws(() => seedDemo(other), /tidak bertanda demo/);
  await assert.rejects(resetDemo(other), /tidak bertanda demo/);
  const untouched = new DatabaseSync(other);
  assert.equal(JSON.parse(untouched.prepare('SELECT data FROM demo_state').get().data).facility, 'PKM-NYATA');
  untouched.close();
});

test('Admin membaca semua data klinis dan biaya tetapi tidak dapat menulis sebagai profesi klinis', () => {
  const now = new Date();
  const state = demoState(now);
  const admin = snapshot(state, user('admin'), now.toISOString());
  const ward = admin.episodes.find(item => item.status === 'care' && item.orders.length);
  assert.ok(ward.details && ward.notes.length && ward.tasks && ward.orders.length && ward.bill && ward.supplies, 'episode lengkap untuk admin');
  assert.ok(admin.visits.some(item => item.notes.length), 'catatan pemeriksaan kunjungan terbaca');
  assert.ok(admin.tariffs.length && admin.items.length && Object.keys(admin.stock).length && admin.stockLedger.length && admin.indicators, 'master tarif, stok, dan indikator terbaca');
  assert.ok(admin.integrations && admin.audit, 'integrasi dan audit terbaca');
  const doctor = snapshot(state, user('doctor'), now.toISOString());
  assert.ok(doctor.episodes.length < admin.episodes.length, 'dokter tetap hanya melihat pasien penugasan');
  const attempt = (action, extra) => assert.throws(() => execute(structuredClone(state), user('admin'), { action, episode: ward.id, ...extra }, now.toISOString()), { status: 403 });
  attempt('note', { type: 'visit', text: 'x', diagnosis: 'y' });
  attempt('administer', { item: ward.orders[0].id, slot: 'x', status: 'Diberikan' });
  attempt('allergy', { status: 'Tidak ada alergi' });
  attempt('performTask', { item: 'x', status: 'Selesai', text: 'x' });
  attempt('billPay', { amount: '1000', method: 'Tunai' });
  attempt('plan', { outcome: 'Lanjut rawat' });
});
