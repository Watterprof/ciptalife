import { episodeBill } from './billing.js';
import { execute } from './domain.js';
import { seed, users } from './master.js';

// Seed demo: data master dari master.js, lalu riwayat beberapa hari yang dijalankan lewat perintah domain yang sama dengan UI.
// Dengan begitu aturan bed, stok, eMAR, dan tagihan ikut divalidasi saat seeding. Semua pasien dan aktivitas sintetis.
const HOUR = 3_600_000;
const account = id => users.find(user => user.id === id);

export const demoPatients = {
  billExample: 'Rudi Hartono',
  activeInpatient: 'Sari Wulandari',
  manualFlow: 'Arif Nugroho',
};

export function demoState(now = new Date()) {
  const state = seed(now);
  addHistory(state, now);
  return state;
}

export function addHistory(state, now = new Date()) {
  const end = now.getTime();
  const at = hours => new Date(end - hours * HOUR).toISOString();
  const run = (hours, actor, action, input = {}) => execute(state, account(actor), { action, ...input }, at(hours));
  const patient = (hours, name, gender, birth, extra = {}) => run(hours, 'loket', 'createPatient', { name, gender, birth, ...extra }).rm;
  const visit = (hours, rm, unit, poli, payer, text) => run(hours, 'loket', 'registerVisit', { rm, unit, poli, payer, text }).visit;
  const episode = id => state.episodes.find(item => item.id === id);
  const visitOf = id => state.visits.find(item => item.id === id);
  const visitPrescription = (hours, doctor, id, requestedQty) => {
    run(hours, doctor, 'visitOrder', { visit: id, type: 'medication', item: 'OBT-001',
      doseQty: '1', route: 'Oral', schedule: 'Pagi dan malam (simulasi)', requestedQty: String(requestedQty) });
    return visitOf(id).orders.at(-1).id;
  };
  const lastOrder = id => episode(id).orders.at(-1).id;
  const lastTask = id => episode(id).tasks.at(-1);
  const lastAdministration = (id, order) => episode(id).orders.find(item => item.id === order).administrations.at(-1).id;
  const note = (hours, actor, id, type, text, extra = {}) => run(hours, actor, 'note', { episode: id, type, text, ...extra });
  const observe = (hours, id, metric, value) => note(hours, 'nurse', id, 'observation', 'Pengukuran rutin.', { metric, value });
  const prescribe = (hours, id, item, doseQty, requestedQty, schedule, purpose = 'Selama dirawat') =>
    run(hours, 'doctor' + (episode(id).doctors[0] === 'doctor2' ? '2' : ''), 'order', {
      episode: id, type: 'medication', item, doseQty: String(doseQty), requestedQty: String(requestedQty), route: item === 'OBT-002' ? 'Intravena' : 'Oral', schedule, purpose,
    });
  const give = (hours, id, order, slot, qty = 1) => run(hours, 'nurse', 'administer', { episode: id, item: order, slot, status: 'Diberikan', verified: 'on', qty: String(qty) });

  // 0. Dua minggu terakhir: rawat inap lampau dan kunjungan harian. Dijalankan lebih dulu karena memakai bed yang dibebaskan sebelum riwayat berikutnya.
  const stay = ({ name, gender, birth, from, room, bed, nights, payer = 'Umum', unit = 'IGD', complaint, dx, billing }) => {
    const rm = patient(from + 4, name, gender, birth);
    const v = visit(from + 3, rm, unit, unit === 'Poli' ? 'Poli Umum' : '', payer, complaint);
    run(from + 2.6, 'doctor', 'visitExam', { visit: v, text: complaint + ' Tanda vital stabil, kesadaran penuh.', diagnosis: dx, plan: 'Rawat inap untuk observasi dan terapi.' });
    run(from + 2.2, 'doctor', 'visitDecision', { visit: v, outcome: 'Rawat Inap', roomRecommendation: 'regular', text: dx + ', perlu observasi dan terapi di rawat inap.' });
    const id = run(from + 2, 'loket', 'admit', { visit: v, room, bed }).episode;
    run(from + 1.8, 'nurse', 'allergy', { episode: id, status: 'Tidak ada alergi' });
    note(from + 1.6, 'nurse', id, 'assessmentNurse', 'Asesmen keperawatan awal: kesadaran penuh, mobilisasi mandiri, risiko jatuh rendah.');
    prescribe(from + 1.2, id, 'OBT-001', 1, nights * 2, '2 kali sehari');
    const drug = lastOrder(id);
    run(from + 1, 'pharmacy', 'verifyOrder', { episode: id, item: drug });
    run(from + 0.9, 'pharmacy', 'dispense', { episode: id, item: drug, qty: String(nights * 2) });
    if (nights > 1) {
      run(from - 3, 'doctor', 'instruction', { episode: id, kind: 'tindakan', item: 'T-001', qty: '1', text: 'Ganti balut dan evaluasi', due: at(from - 5) });
      run(from - 5, 'nurse', 'performTask', { episode: id, item: episode(id).tasks.at(-1).id, status: 'Selesai', text: 'Tindakan selesai tanpa keluhan.' });
      run(from - 5.5, 'nurse', 'useSupply', { episode: id, item: 'BMHP-001', qty: '2', text: 'Kasa untuk balutan.' });
    }
    for (let day = 0; day < nights; day++) {
      const base = from - day * 24;
      note(base - 2, 'doctor', id, 'visit', 'Visite hari ' + (day + 1) + ': keluhan berkurang, terapi dilanjutkan.', { diagnosis: dx });
      observe(base - 3, id, 'Suhu', ['37.6', '37.1', '36.8'][day % 3]);
      observe(base - 3.05, id, 'Tekanan darah', '120/80');
      give(base - 6, id, drug, 'Hari ' + (day + 1) + ' pagi');
      give(base - 18, id, drug, 'Hari ' + (day + 1) + ' malam');
    }
    const out = from - nights * 24;
    run(out + 4, 'doctor', 'plan', { episode: id, outcome: 'Pulang', text: 'Klinis membaik, ' + dx.toLowerCase() + ' terkendali.', education: 'Obat dihabiskan, kontrol Poli Umum dalam lima hari.' });
    run(out + 3, 'nurse', 'exit', { episode: id, text: 'Pulang bersama keluarga, edukasi diberikan.' });
    run(out + 2.5, 'nurse', 'bedStatus', { bed, status: 'ready' });
    if (billing) run(out + 2, 'cashier', 'billVerify', { episode: id });
    if (['final', 'paid', 'partial'].includes(billing)) run(out + 1.5, 'cashier', 'billFinalize', { episode: id });
    const remaining = () => episodeBill(state, episode(id), at(out + 1)).remaining;
    if (billing === 'paid') run(out + 1, 'cashier', 'billPay', { episode: id, amount: String(remaining()), method: 'Tunai' });
    if (billing === 'partial') run(out + 1, 'cashier', 'billPay', { episode: id, amount: String(Math.floor(remaining() / 2)), method: 'Transfer bank' });
    return id;
  };
  stay({ name: 'Gunawan Pratama', gender: 'Laki-laki', birth: '1976-02-19', from: 330, room: 'A', bed: 'A-01', nights: 2, complaint: 'Batuk berdahak dan sesak ringan.', dx: 'Bronkitis akut', billing: 'final' });
  stay({ name: 'Lestari Ningsih', gender: 'Perempuan', birth: '1969-09-03', from: 300, room: 'B', bed: 'B-03', nights: 3, payer: 'BPJS', unit: 'Poli', complaint: 'Nyeri ulu hati dan mual dua hari.', dx: 'Gastritis akut', billing: 'partial' });
  stay({ name: 'Hendri Gunadi', gender: 'Laki-laki', birth: '1991-12-24', from: 262, room: 'C', bed: 'C-07', nights: 1, complaint: 'Diare dan lemas sejak kemarin.', dx: 'Dehidrasi ringan', billing: 'paid' });
  stay({ name: 'Mulyani Rahayu', gender: 'Perempuan', birth: '1983-05-30', from: 228, room: 'C', bed: 'C-05', nights: 2, payer: 'BPJS', complaint: 'Nyeri saat berkemih dan demam.', dx: 'Infeksi saluran kemih', billing: 'verify' });

  const given = ['Adi', 'Bima', 'Citra', 'Dian', 'Eka', 'Fitri', 'Galih', 'Hesti', 'Indra'];
  const family = ['Saputra', 'Wijaya', 'Lestari', 'Hidayat', 'Kusuma', 'Maulana', 'Pertiwi', 'Santoso', 'Rahman', 'Nugroho', 'Anggraini', 'Firmansyah'];
  const places = [['Poli', 'Poli Umum', 'doctor'], ['IGD', '', 'doctor2'], ['Poli', 'Poli Anak', 'doctor2'], ['Poli', 'Poli Umum', 'doctor2'],
    ['IGD', '', 'doctor'], ['Poli', 'Poli KIA', 'doctor'], ['Poli', 'Poli Gigi', 'doctor2']];
  const cases = [['Demam dan batuk tiga hari.', 'ISPA'], ['Nyeri kepala dan pusing.', 'Hipertensi'], ['Nyeri perut dan mual.', 'Dispepsia'], ['Gatal dan ruam kulit.', 'Dermatitis'],
    ['Nyeri sendi lutut.', 'Artritis'], ['Luka robek ringan.', 'Luka robek'], ['Demam anak dan pilek.', 'Infeksi virus'], ['Kontrol kehamilan trimester dua.', 'Kehamilan normal'], ['Nyeri gigi geraham.', 'Pulpitis']];
  let index = 0;
  for (let day = 14; day >= 1; day--) {
    for (const slot of [34, 31, 28]) {
      const hours = (day - 1) * 24 + slot;
      if (hours > 330) continue;
      const [unit, poli, doctor] = places[index % places.length];
      const [complaint, dx] = cases[index % cases.length];
      const name = given[index % given.length] + ' ' + family[(index * 5 + day) % family.length];
      const rm = patient(hours + 0.5, name, index % 2 ? 'Perempuan' : 'Laki-laki', (1950 + (index * 7) % 55) + '-' + String(1 + index % 12).padStart(2, '0') + '-' + String(1 + (index * 3) % 27).padStart(2, '0'));
      const v = visit(hours, rm, unit, poli, index % 3 ? 'BPJS' : 'Umum', complaint);
      run(hours - 0.3, doctor, 'visitExam', { visit: v, text: complaint + ' Pemeriksaan fisik dalam batas yang sesuai keluhan.', diagnosis: dx, plan: 'Terapi simptomatik dan edukasi.' });
      if (index % 3 === 0) {
        run(hours - 0.5, doctor, 'visitOrder', { visit: v, item: 'LAB-001' });
        run(hours - 0.9, 'lab', 'result', { visit: v, item: visitOf(v).orders.at(-1).id, text: 'Hasil dalam rentang yang dapat diterima untuk keluhan.' });
        run(hours - 1.1, doctor, 'reviewResult', { visit: v, item: visitOf(v).orders.at(-1).id, text: 'Hasil ditinjau, terapi dilanjutkan.' });
      }
      if (index % 5 === 4) run(hours - 1.3, doctor, 'visitAction', { visit: v, service: 'T-003', qty: '1', text: 'Tindakan sesuai indikasi.' });
      if (index % 11 === 10) {
        run(hours - 1.5, doctor, 'visitDecision', { visit: v, outcome: 'Rujuk RS', text: 'Butuh pemeriksaan spesialis.', destination: 'RSUD Kota Bogor (simulasi)',
          condition: 'Stabil, sadar penuh.', handover: 'Diantar keluarga membawa surat rujukan.' });
      } else run(hours - 1.5, doctor, 'visitDecision', { visit: v, outcome: 'Selesai pelayanan', text: dx + ', rawat jalan dengan edukasi dan kontrol bila memburuk.' });
      index++;
    }
  }

  // 1. Pasien lama dengan kunjungan Poli sebelumnya, lalu rawat inap dari IGD, pulang, tagihan final dan lunas.
  const wati = patient(220, 'Wati Suryani', 'Perempuan', '1972-06-14', { bpjs: '0001234567890' });
  const watiOld = visit(219.5, wati, 'Poli', 'Poli Umum', 'BPJS', 'Kontrol tekanan darah.');
  run(219, 'doctor2', 'visitExam', { visit: watiOld, text: 'TD 150/90, keluhan pusing ringan.', diagnosis: 'Hipertensi', plan: 'Lanjutkan obat rutin.' });
  run(218.5, 'doctor2', 'visitDecision', { visit: watiOld, outcome: 'Selesai pelayanan', text: 'Rawat jalan, obat rutin dilanjutkan, kontrol dua minggu.' });

  // 2. Contoh tagihan Rp1.190.000: Kelas I tepat 48 jam, 1 tindakan, 2 unit obat, 3 pak kasa, 1 visite.
  const rudi = patient(147, 'Rudi Hartono', 'Laki-laki', '1979-03-12', { nik: '3201011203790001', phone: '0812-1000-2001' });
  const rudiVisit = visit(146.5, rudi, 'IGD', '', 'Umum', 'Luka robek tungkai kanan dan demam sejak dua hari.');
  run(146, 'doctor', 'visitExam', { visit: rudiVisit, text: 'Luka robek 6 cm tungkai kanan, tanda infeksi lokal, suhu 38,4 °C.', diagnosis: 'Luka terinfeksi tungkai kanan', plan: 'Rawat inap untuk perawatan luka.' });
  run(145, 'doctor', 'visitDecision', { visit: rudiVisit, outcome: 'Rawat Inap', roomRecommendation: 'regular', text: 'Luka terinfeksi dengan demam, perlu perawatan luka dan observasi.' });
  const e1 = run(144, 'loket', 'admit', { visit: rudiVisit, room: 'A', bed: 'A-06' }).episode;
  run(143.5, 'nurse', 'allergy', { episode: e1, status: 'Tidak ada alergi' });
  note(143, 'nurse', e1, 'assessmentNurse', 'Asesmen keperawatan awal: nyeri skala 5, mobilisasi dibantu.');
  observe(142.5, e1, 'Suhu', '38.2');
  note(142, 'doctor', e1, 'visit', 'Visite: luka kemerahan, rencana perawatan luka dan obat oral.', { diagnosis: 'Luka terinfeksi tungkai kanan' });
  prescribe(141.5, e1, 'OBT-001', 1, 2, '2 kali sehari');
  const rudiDrug = lastOrder(e1);
  run(141, 'pharmacy', 'verifyOrder', { episode: e1, item: rudiDrug });
  run(140.5, 'pharmacy', 'dispense', { episode: e1, item: rudiDrug, qty: '2', text: 'Diserahkan ke perawat ruang Melati.' });
  run(140, 'doctor', 'instruction', { episode: e1, kind: 'tindakan', item: 'T-001', qty: '1', text: 'Debridemen ringan dan ganti balut', due: at(138) });
  run(138, 'nurse', 'performTask', { episode: e1, item: lastTask(e1).id, status: 'Selesai', text: 'Debridemen ringan selesai, luka dibalut.' });
  run(137.5, 'nurse', 'useSupply', { episode: e1, item: 'BMHP-001', qty: '3', text: 'Kasa untuk ganti balut.' });
  give(130, e1, rudiDrug, 'Hari 1 malam');
  give(118, e1, rudiDrug, 'Hari 2 pagi');
  observe(110, e1, 'Suhu', '37.1');
  run(98, 'doctor', 'plan', { episode: e1, outcome: 'Pulang', text: 'Luka membaik, afebris 24 jam.', education: 'Rawat luka di rumah; kontrol Poli Umum lima hari lagi.' });
  run(96, 'nurse', 'exit', { episode: e1, text: 'Pasien pulang bersama keluarga.' });
  run(95.8, 'nurse', 'billing', { episode: e1 });
  run(95.5, 'nurse', 'bedStatus', { bed: 'A-06', status: 'ready' });

  // 3. Wati: kunjungan IGD dengan lab di kunjungan asal (dibukukan terpisah), rawat inap, resep pulang, tagihan lunas.
  const watiVisit = visit(122, wati, 'IGD', '', 'Umum', 'Sesak napas dan batuk berdahak tiga hari.');
  run(121.5, 'doctor2', 'visitExam', { visit: watiVisit, text: 'Ronki basah kedua paru, SpO₂ 93%.', diagnosis: 'Pneumonia komunitas', plan: 'Oksigen, antibiotik, rawat inap.' });
  run(121.2, 'doctor2', 'visitOrder', { visit: watiVisit, item: 'LAB-001' });
  const watiLab = visitOf(watiVisit).orders.at(-1).id;
  run(120.8, 'lab', 'result', { visit: watiVisit, item: watiLab, text: 'Leukosit 14.500/µL, Hb 12,8 g/dL.' });
  run(120.5, 'doctor2', 'reviewResult', { visit: watiVisit, item: watiLab, text: 'Leukositosis, sesuai infeksi.' });
  run(120, 'doctor2', 'visitDecision', { visit: watiVisit, outcome: 'Rawat Inap', roomRecommendation: 'regular', text: 'Pneumonia dengan saturasi rendah, perlu oksigen dan antibiotik injeksi.' });
  const e4 = run(119.5, 'loket', 'admit', { visit: watiVisit, room: 'C', bed: 'C-06' }).episode;
  run(119, 'nurse', 'allergy', { episode: e4, status: 'Tidak ada alergi' });
  note(118.5, 'nurse', e4, 'assessmentNurse', 'Asesmen awal: sesak, batuk produktif, risiko jatuh rendah.');
  note(118, 'doctor2', e4, 'visit', 'Visite hari 1: oksigen nasal 3 L/menit, antibiotik injeksi.', { diagnosis: 'Pneumonia komunitas' });
  prescribe(117.8, e4, 'OBT-002', 1, 3, '1 kali sehari injeksi');
  const watiInj = lastOrder(e4);
  run(117.6, 'pharmacy', 'verifyOrder', { episode: e4, item: watiInj });
  run(117.4, 'pharmacy', 'dispense', { episode: e4, item: watiInj, qty: '3' });
  give(117, e4, watiInj, 'Injeksi hari 1');
  run(116, 'doctor2', 'order', { episode: e4, type: 'lab', item: 'LAB-001' });
  const watiWardLab = lastOrder(e4);
  run(112, 'lab', 'result', { episode: e4, item: watiWardLab, text: 'Leukosit 11.200/µL, membaik.' });
  run(111, 'doctor2', 'reviewResult', { episode: e4, item: watiWardLab, text: 'Respons terapi baik.' });
  give(105, e4, watiInj, 'Injeksi hari 2');
  note(94, 'doctor2', e4, 'visit', 'Visite hari 2: sesak berkurang, SpO₂ 97% tanpa oksigen.', { diagnosis: 'Pneumonia komunitas, perbaikan' });
  give(93, e4, watiInj, 'Injeksi hari 3');
  run(74, 'doctor2', 'plan', { episode: e4, outcome: 'Pulang', text: 'Klinis membaik, lanjut obat oral.', education: 'Habiskan obat; kontrol tiga hari.' });
  prescribe(73.5, e4, 'OBT-001', 1, 5, '3 kali sehari, 5 hari', 'Resep pulang');
  const watiHome = lastOrder(e4);
  run(73.2, 'pharmacy', 'verifyOrder', { episode: e4, item: watiHome });
  run(73, 'pharmacy', 'dispense', { episode: e4, item: watiHome, qty: '5', text: 'Resep pulang diserahkan ke keluarga.' });
  run(72, 'nurse', 'exit', { episode: e4, text: 'Pulang dijemput keluarga, edukasi obat diberikan.' });
  run(71, 'nurse', 'bedStatus', { bed: 'C-06', status: 'ready' });
  run(70, 'cashier', 'billVerify', { episode: e4 });
  run(69.8, 'cashier', 'billFinalize', { episode: e4 });
  run(69.5, 'cashier', 'billPay', { episode: e4, amount: String(episodeBill(state, episode(e4), at(69.5)).remaining), method: 'Tunai' });

  // 4. Rujukan darurat dari rawat inap saat tagihan dan pengiriman data belum selesai.
  const yusuf = patient(100, 'Yusuf Maulana', 'Laki-laki', '1965-11-30');
  const yusufVisit = visit(99.5, yusuf, 'IGD', '', 'BPJS', 'Nyeri dada kiri menjalar ke lengan sejak satu jam.');
  run(99.3, 'doctor', 'visitExam', { visit: yusufVisit, text: 'Nyeri dada tipikal, TD 160/95, EKG perlu dievaluasi.', diagnosis: 'Nyeri dada, curiga sindrom koroner akut' });
  run(99, 'doctor', 'visitDecision', { visit: yusufVisit, outcome: 'Rawat Inap', roomRecommendation: 'regular', text: 'Observasi nyeri dada dan stabilisasi sebelum keputusan rujukan.' });
  const e3 = run(98.5, 'loket', 'admit', { visit: yusufVisit, room: 'B', bed: 'B-06' }).episode;
  run(98.2, 'nurse', 'allergy', { episode: e3, status: 'Ada alergi', text: 'Aspirin, sesak napas' });
  note(98, 'doctor', e3, 'visit', 'Visite: nyeri menetap, perlu fasilitas kardiologi.', { diagnosis: 'Nyeri dada, curiga sindrom koroner akut' });
  observe(97.5, e3, 'Tekanan darah', '160/95');
  run(97, 'nurse', 'action', { episode: e3, service: 'T-003', qty: '1', text: 'Nebulisasi untuk sesak sebelum transportasi.' });
  run(96.5, 'doctor', 'plan', { episode: e3, outcome: 'Rujuk RS', destination: 'RSUD Kota Bogor (simulasi)', condition: 'Nyeri dada menetap, TD 160/95, sadar penuh.',
    urgent: 'on', text: 'Curiga SKA, butuh evaluasi kardiologi.', education: 'Keluarga diberi tahu alasan rujukan.' });
  run(96.2, 'nurse', 'exit', { episode: e3, text: 'Diantar ambulans dengan perawat pendamping; serah terima di IGD RS tujuan.' });
  run(95, 'nurse', 'bedStatus', { bed: 'B-06', status: 'ready' });

  // 5. Pasien aktif tiga hari: mutasi kamar, CPPT/observasi, dispensing parsial, obat tidak diberikan, retur, koreksi, BMHP paket.
  const sari = patient(76, 'Sari Wulandari', 'Perempuan', '1988-08-02', { phone: '0813-2000-3003' });
  const sariVisit = visit(75.5, sari, 'Poli', 'Poli Umum', 'BPJS', 'Diare dan muntah sejak kemarin, lemas.');
  run(75, 'doctor', 'visitExam', { visit: sariVisit, text: 'Turgor menurun, mukosa kering, nadi 110.', diagnosis: 'Gastroenteritis dengan dehidrasi sedang' });
  run(73.8, 'doctor', 'visitDecision', { visit: sariVisit, outcome: 'Rawat Inap', roomRecommendation: 'regular', text: 'Dehidrasi sedang, perlu cairan intravena dan observasi.' });
  const e2 = run(72, 'loket', 'admit', { visit: sariVisit, room: 'B', bed: 'B-05' }).episode;
  run(71.5, 'nurse', 'allergy', { episode: e2, status: 'Ada alergi', text: 'Amoksisilin, ruam kulit' });
  note(71, 'nurse', e2, 'assessmentNurse', 'Asesmen keperawatan: lemas, risiko jatuh sedang, nyeri perut skala 4.');
  note(70.5, 'doctor', e2, 'assessmentDoctor', 'Asesmen medis awal: dehidrasi sedang, tanpa tanda syok.', { diagnosis: 'Gastroenteritis dengan dehidrasi sedang' });
  const vitals = [[70, '100/70', '38.0', '108', '97'], [62, '105/70', '37.8', '102', '97'], [54, '110/75', '37.5', '96', '98'], [46, '112/76', '37.2', '92', '98'],
    [38, '115/75', '37.0', '88', '98'], [30, '118/78', '36.9', '86', '99'], [22, '120/80', '36.8', '84', '99'], [14, '118/76', '36.7', '82', '99'], [6, '120/78', '36.8', '80', '99']];
  for (const [hours, bp, temp, pulse, spo2] of vitals) {
    observe(hours, e2, 'Tekanan darah', bp);
    observe(hours - 0.05, e2, 'Suhu', temp);
    observe(hours - 0.1, e2, 'Nadi', pulse);
    observe(hours - 0.15, e2, 'SpO₂', spo2);
  }
  for (const [hours, intake, output] of [[60, '1200', '700'], [48, '1500', '1100'], [36, '1400', '1200'], [24, '1600', '1400'], [12, '1500', '1350']]) {
    observe(hours, e2, 'Asupan cairan', intake);
    observe(hours - 0.05, e2, 'Keluaran urine', output);
  }
  note(69, 'doctor', e2, 'visit', 'Visite hari 1: masih muntah, cairan intravena dilanjutkan.', { diagnosis: 'Gastroenteritis dengan dehidrasi sedang' });
  prescribe(68.5, e2, 'OBT-001', 1, 6, '3 kali sehari');
  const sariOral = lastOrder(e2);
  run(68, 'pharmacy', 'verifyOrder', { episode: e2, item: sariOral, text: 'Alergi amoksisilin dicek; obat aman.' });
  run(67.5, 'pharmacy', 'dispense', { episode: e2, item: sariOral, qty: '3', text: 'Penyerahan parsial; sisa menunggu stok satelit.' });
  give(66, e2, sariOral, 'Hari 1 siang');
  run(60, 'nurse', 'team', { episode: e2, doctor: 'doctor2' });
  give(58, e2, sariOral, 'Hari 1 malam');
  note(50, 'nurse', e2, 'nursing', 'CPPT perawat: muntah 2 kali, asupan oral sedikit.');
  run(49, 'nurse', 'amend', { episode: e2, item: episode(e2).notes.at(-1).id, reason: 'Koreksi jumlah muntah sesuai catatan shift.', text: 'CPPT perawat: muntah 3 kali, asupan oral sedikit.' });
  run(48.5, 'nurse', 'administer', { episode: e2, item: sariOral, slot: 'Hari 2 pagi', status: 'Tidak diberikan', text: 'Pasien muntah sebelum minum obat; dokter diberi tahu.' });
  note(45, 'doctor', e2, 'visit', 'Visite hari 2: muntah berkurang, obat oral diganti injeksi.', { diagnosis: 'Gastroenteritis dengan dehidrasi sedang, perbaikan' });
  note(44, 'doctor', e2, 'cpptDoctor', 'S: mual berkurang. O: nadi 92, turgor membaik. A: perbaikan. P: injeksi, diet lunak.');
  run(42, 'nurse', 'administer', { episode: e2, item: sariOral, slot: 'Hari 2 siang', status: 'Ditunda', text: 'Menunggu keputusan dokter tentang rute obat.' });
  run(40, 'pharmacy', 'returnMedication', { episode: e2, item: sariOral, qty: '1', text: 'Sisa obat oral dikembalikan karena terapi beralih ke injeksi.' });
  run(39.5, 'doctor', 'stopMedication', { episode: e2, item: sariOral, text: 'Diganti obat injeksi.' });
  prescribe(39, e2, 'OBT-002', 1, 4, '2 kali sehari injeksi');
  const sariInj = lastOrder(e2);
  run(38.8, 'pharmacy', 'verifyOrder', { episode: e2, item: sariInj });
  run(38.5, 'pharmacy', 'dispense', { episode: e2, item: sariInj, qty: '2', text: 'Penyerahan parsial 2 dari 4.' });
  note(33, 'doctor2', e2, 'visit', 'Visite bersama: pertimbangkan pindah kelas sesuai penjamin.', { diagnosis: 'Gastroenteritis dengan dehidrasi sedang, perbaikan' });
  run(30.5, 'nurse', 'transfer', { episode: e2, bed: 'C-05', text: 'Pindah ke Kelas III sesuai hak penjamin.' });
  give(30, e2, sariInj, 'Injeksi hari 2 malam', 2);
  run(29, 'nurse', 'correctAdministration', { episode: e2, item: sariInj, administration: lastAdministration(e2, sariInj), qty: '1', text: 'Salah input jumlah; hanya 1 ampul diberikan.' });
  run(28, 'nurse', 'bedStatus', { bed: 'B-05', status: 'ready' });
  run(26, 'doctor', 'instruction', { episode: e2, kind: 'tindakan', item: 'T-002', qty: '1', text: 'Perawatan luka bekas infus yang meradang', due: at(20) });
  run(20, 'nurse', 'performTask', { episode: e2, item: lastTask(e2).id, status: 'Selesai', text: 'Luka bekas infus dirawat, kemerahan berkurang.' });
  run(19.9, 'nurse', 'useSupply', { episode: e2, item: 'BMHP-001', qty: '3', actionRef: lastTask(e2).realization, text: '2 pak termasuk paket, 1 pak tambahan.' });
  note(21, 'doctor', e2, 'visit', 'Visite hari 3: asupan membaik, rencana pulang bila tanpa muntah 24 jam.', { diagnosis: 'Gastroenteritis, perbaikan' });
  give(18, e2, sariInj, 'Injeksi hari 3 pagi');
  run(17.5, 'nurse', 'useSupply', { episode: e2, item: 'BMHP-002', qty: '2', text: 'Spuit untuk injeksi.' });
  run(16, 'doctor', 'order', { episode: e2, type: 'radiology', item: 'RAD-001' });
  run(10, 'radiology', 'result', { episode: e2, item: lastOrder(e2), text: 'Tidak tampak infiltrat. Kesan paru normal.' });
  run(8, 'doctor', 'instruction', { episode: e2, kind: 'umum', text: 'Pantau tanda vital dan keseimbangan cairan tiap 4 jam.', due: at(3) });
  run(7, 'nurse', 'handover', { episode: e2, shift: 'Siang', recipient: 'nurse2', text: 'S: mual berkurang. B: gastroenteritis hari 3. A: hemodinamik stabil. R: lanjut injeksi, pantau cairan.' });

  // 6. Antrean pemeriksaan hari ini dan kemarin untuk Dasbor Pemeriksaan.
  const bayu = patient(28, 'Bayu Aji', 'Laki-laki', '2001-07-17');
  const bayuVisit = visit(27, bayu, 'IGD', '', 'Umum', 'Sesak berat, riwayat asma.');
  run(26.8, 'doctor', 'visitExam', { visit: bayuVisit, text: 'Wheezing luas, SpO₂ 90% setelah dua kali nebulisasi.', diagnosis: 'Asma eksaserbasi berat' });
  run(26.5, 'doctor', 'visitAction', { visit: bayuVisit, service: 'T-003', qty: '2', text: 'Nebulisasi dua kali, respons minimal.' });
  run(26, 'doctor', 'visitDecision', { visit: bayuVisit, outcome: 'Rujuk RS', text: 'Asma berat tidak membaik, butuh perawatan intensif.', destination: 'RS Paru (simulasi)',
    condition: 'Sesak menetap, SpO₂ 90% dengan oksigen, sadar penuh.', handover: 'Diantar ambulans Puskesmas; serah terima ke perawat IGD RS tujuan.' });
  const eko = patient(5.8, 'Eko Prasetyo', 'Laki-laki', '1983-10-10');
  const ekoVisit = visit(5.5, eko, 'Poli', 'Poli Umum', 'BPJS', 'Batuk pilek tiga hari.');
  run(5.2, 'doctor2', 'visitExam', { visit: ekoVisit, text: 'Faring hiperemis, paru bersih.', diagnosis: 'ISPA ringan' });
  const ekoRx = visitPrescription(5.1, 'doctor2', ekoVisit, 6);
  run(5, 'doctor2', 'visitDecision', { visit: ekoVisit, outcome: 'Selesai pelayanan', text: 'ISPA ringan, obat simptomatik, kontrol bila memburuk.' });
  run(4.8, 'pharmacy', 'verifyOrder', { visit: ekoVisit, item: ekoRx });
  run(4.5, 'pharmacy', 'dispense', { visit: ekoVisit, item: ekoRx, qty: '6', text: 'Obat diserahkan, aturan penggunaan dijelaskan.' });
  const ani = patient(4.8, 'Ani Rahmawati', 'Perempuan', '1990-04-04');
  const aniVisit = visit(4.5, ani, 'IGD', '', 'BPJS', 'Nyeri perut kanan bawah sejak pagi.');
  run(4.2, 'doctor2', 'visitExam', { visit: aniVisit, text: 'Nyeri tekan McBurney, suhu 37,9 °C.', diagnosis: 'Curiga apendisitis akut' });
  run(4.1, 'doctor2', 'visitOrder', { visit: aniVisit, item: 'LAB-001' });
  run(2, 'lab', 'result', { visit: aniVisit, item: visitOf(aniVisit).orders.at(-1).id, text: 'Leukosit 15.800/µL.' });
  const hasan = patient(3.2, 'Hasan Basri', 'Laki-laki', '1958-09-09');
  const hasanVisit = visit(3, hasan, 'Poli', 'Poli Umum', 'BPJS', 'Nyeri dan bengkak sendi lutut.');
  run(2.6, 'doctor', 'visitExam', { visit: hasanVisit, text: 'Lutut kanan bengkak, hangat.', diagnosis: 'Artritis lutut kanan' });
  run(2.5, 'doctor', 'visitOrder', { visit: hasanVisit, item: 'LAB-001' });

  // Radiologi punya order yang masih terbuka, sementara hasil Sari sudah tercatat.
  const dian = patient(2.8, 'Dian Maharani', 'Perempuan', '1989-09-21');
  const dianVisit = visit(2.6, dian, 'IGD', '', 'Asuransi', 'Batuk menetap dan nyeri dada saat batuk.');
  run(2.4, 'doctor2', 'visitExam', { visit: dianVisit, text: 'Pemeriksaan awal dan tanda vital tercatat.', diagnosis: 'Batuk persisten' });
  run(2.3, 'doctor2', 'visitOrder', { visit: dianVisit, item: 'RAD-001' });

  // Loket dan perawat melihat admisi yang sudah dibuat, tetapi bed isolasi masih penuh.
  const mira = patient(2.4, 'Mira Puspita', 'Perempuan', '1992-06-09');
  const miraVisit = visit(2.2, mira, 'IGD', '', 'BPJS', 'Demam, batuk, dan sesak sejak kemarin.');
  run(2, 'doctor', 'visitExam', { visit: miraVisit, text: 'Telaah awal selesai. Perlu observasi rawat inap.', diagnosis: 'Sindrom respirasi akut' });
  run(1.8, 'doctor', 'visitDecision', { visit: miraVisit, outcome: 'Rawat Inap', roomRecommendation: 'isolation', text: 'Observasi dengan penempatan di ruang isolasi.' });
  run(1.6, 'loket', 'admit', { visit: miraVisit, room: 'D' });

  // Bangsal masih menunggu keluar aktual dan ada tugas tertunda untuk operan.
  run(2, 'doctor', 'instruction', { episode: e2, kind: 'umum', text: 'Ulangi pencatatan asupan setelah pasien makan.', due: at(1) });
  run(1.3, 'nurse2', 'performTask', { episode: e2, item: lastTask(e2).id, status: 'Ditunda', text: 'Pasien masih makan. Akan dilanjutkan setelah makan.' });
  const bagas = patient(12, 'Bagas Setiawan', 'Laki-laki', '1986-01-13');
  const bagasVisit = visit(11.5, bagas, 'IGD', '', 'Umum', 'Pusing setelah aktivitas dan asupan berkurang.');
  run(11, 'doctor2', 'visitExam', { visit: bagasVisit, text: 'Asesmen awal selesai, stabil selama observasi.', diagnosis: 'Dehidrasi' });
  run(10.8, 'doctor2', 'visitDecision', { visit: bagasVisit, outcome: 'Rawat Inap', roomRecommendation: 'regular', text: 'Perlu observasi singkat.' });
  const bagasEpisode = run(10.5, 'loket', 'admit', { visit: bagasVisit, room: 'B' }).episode;
  run(10.4, 'nurse2', 'assign', { episode: bagasEpisode, bed: 'B-05' });
  note(10.2, 'nurse2', bagasEpisode, 'assessmentNurse', 'Pasien diterima di ruang Mawar. Keluhan berkurang, keluarga mendampingi.');
  run(2.5, 'doctor2', 'plan', { episode: bagasEpisode, outcome: 'Pulang', text: 'Keluhan membaik selama observasi.', education: 'Edukasi pulang sudah diberikan; keluarga sedang dalam perjalanan.' });
  run(1.4, 'nurse2', 'handover', { episode: bagasEpisode, shift: 'Malam', recipient: 'nurse', text: 'Rencana pulang sudah dicatat. Pantau sampai pasien dijemput keluarga.' });

  // Kunjungan dengan resep baru, diverifikasi, dan diserahkan sebagian.
  for (const [name, gender, birth, unit, poli, doctor, hours, stage] of [
    ['Nadia Larasati', 'Perempuan', '1998-08-12', 'Poli', 'Poli KIA', 'doctor', 1.8, 'new'],
    ['Rangga Prakoso', 'Laki-laki', '1994-04-17', 'Poli', 'Poli Gigi', 'doctor2', 2.9, 'verified'],
    ['Hana Aprilia', 'Perempuan', '2003-10-03', 'Poli', 'Poli Umum', 'doctor', 3.7, 'partial'],
  ]) {
    const rm = patient(hours + 0.2, name, gender, birth);
    const v = visit(hours, rm, unit, poli, 'Umum', 'Keluhan ringan dan kontrol lanjutan.');
    run(hours - 0.2, doctor, 'visitExam', { visit: v, text: 'Pemeriksaan awal selesai, kondisi umum stabil.', diagnosis: 'Keluhan ringan dalam evaluasi' });
    const rx = visitPrescription(hours - 0.25, doctor, v, 6);
    if (stage !== 'new') run(hours - 0.5, 'pharmacy', 'verifyOrder', { visit: v, item: rx });
    if (stage === 'partial') run(hours - 0.7, 'pharmacy', 'dispense', { visit: v, item: rx, qty: '3', text: 'Tiga unit diserahkan, sisanya pada penyerahan berikutnya.' });
  }

  // Tambahkan antrean baru untuk dokter di unit berbeda.
  const rafi = patient(0.65, 'Rafi Ananda', 'Laki-laki', '2018-02-19');
  visit(0.55, rafi, 'Poli', 'Poli Anak', 'BPJS', 'Demam sejak tadi malam.');
  const maya = patient(0.4, 'Maya Kirana', 'Perempuan', '1984-08-16');
  visit(0.3, maya, 'IGD', '', 'Asuransi', 'Terkilir setelah terpeleset.');
  const arif = patient(1.2, 'Arif Nugroho', 'Laki-laki', '1995-01-25', { phone: '0815-3000-4004' });
  visit(1, arif, 'Poli', 'Poli Umum', 'Umum', 'Demam tinggi dan nyeri ulu hati dua hari, lemas.');

  run(1, 'admin', 'integrate', { episode: e4, target: 'SATUSEHAT', requestId: 'DEMO-RI-WATI' });
  run(0.8, 'admin', 'integrate', { episode: e3, target: 'BPJS', requestId: 'DEMO-RI-YUSUF', ambiguous: 'on' });

  // Awal data operasional rawat inap demo (penempatan pertama). BOR periode yang lebih panjang dari ini (lebih dari 15 hari) ditampilkan "Belum tersedia".
  state.dataStart = at(360);
  state.historySeeded = true;
  return state;
}
