import { randomUUID } from 'node:crypto';
import { findItem, priceSnapshot, roomTariffCode, tariffCategories } from './catalog.js';

// Aturan biaya demo (lihat docs): kamar dihitung per blok 24 jam sejak pasien mulai menempati bed sampai keluar aktual.
// Blok yang sudah dimulai dihitung satu malam dengan tarif kamar yang ditempati pada awal blok. Obat rawat inap ditagih
// dari pemberian aktual di eMAR, resep pulang dari jumlah bersih yang diserahkan, BMHP dari pemakaian di luar isi paket.
const DAY = 86_400_000;
const uid = prefix => prefix + '-' + randomUUID().slice(0, 12);
const categoryOrder = Object.keys(tariffCategories);

function line(state, { key, category, source, name, code, qty, unit, at, snapshot, estimate, note, included = 0 }) {
  const priced = snapshot?.unitPrice != null ? snapshot : priceSnapshot(state, code, at);
  const unitPrice = priced.unitPrice;
  return {
    key, category, categoryLabel: tariffCategories[category], source, name, code: code ?? null, qty, unit: unit ?? priced.unit ?? '',
    unitPrice, subtotal: unitPrice == null ? null : unitPrice * qty, needsConfig: unitPrice == null, tariffId: priced.tariff ?? null,
    estimate: Boolean(estimate), at, note: note ?? '', included,
  };
}

export function placementAt(episode, time) {
  const places = [...episode.placements].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  return places.find(place => Date.parse(place.start) <= time && (place.end === null || time < Date.parse(place.end))) ??
    places.filter(place => Date.parse(place.start) <= time).at(-1) ?? places[0];
}

export function roomLines(state, episode, now) {
  if (!episode.placements.length) return [];
  const start = Math.min(...episode.placements.map(place => Date.parse(place.start)));
  const end = Date.parse(episode.exit?.at ?? now);
  const blocks = Math.max(1, Math.ceil((end - start) / DAY));
  const groups = [];
  for (let index = 0; index < blocks; index++) {
    const time = start + index * DAY;
    const place = placementAt(episode, time);
    const room = state.rooms.find(item => item.id === state.beds.find(bed => bed.id === place.bed)?.room);
    const at = new Date(time).toISOString();
    const code = roomTariffCode(state, room?.id, at);
    const snapshot = priceSnapshot(state, code, at);
    const previous = groups.at(-1);
    if (previous && previous.room === room?.id && previous.code === code && previous.snapshot.tariff === snapshot.tariff) {
      previous.count++;
      previous.placements.add(place.id);
      previous.beds.add(place.bed);
    } else groups.push({ index, time, room: room?.id, roomName: room ? room.name + ' · ' + room.className : 'Ruang tidak dikenal', code, snapshot, count: 1, placements: new Set([place.id]), beds: new Set([place.bed]) });
  }
  return groups.map(group => line(state, {
    key: 'KMR:' + episode.id + ':' + group.index, category: 'kamar', name: 'Kamar ' + group.roomName, code: group.code, qty: group.count,
    unit: 'malam', at: new Date(group.time).toISOString(), snapshot: group.snapshot, estimate: !episode.exit,
    source: { type: 'Penempatan bed', ids: [...group.placements], beds: [...group.beds], from: new Date(group.time).toISOString(),
      to: new Date(Math.min(group.time + group.count * DAY, end)).toISOString() },
    note: 'Blok 24 jam ke-' + (group.index + 1) + (group.count > 1 ? '–' + (group.index + group.count) : '') + (episode.exit ? '' : ' · berjalan'),
  }));
}

const effective = administration => administration.corrections?.at(-1) ?? administration;

function serviceLines(state, episode) {
  const lines = [];
  for (const note of episode.notes.filter(item => item.type === 'visit' && !item.previous)) {
    lines.push(line(state, { key: 'VIS:' + note.id, category: 'visite', name: 'Visite dokter', code: 'VISITE', qty: 1, at: note.at,
      snapshot: note.charge, source: { type: 'Catatan visite', ids: [note.id], author: note.author } }));
  }
  for (const action of episode.actions) {
    const item = findItem(state, action.service);
    lines.push(line(state, { key: 'TND:' + action.id, category: 'tindakan', name: item?.name ?? 'Tindakan ' + action.service, code: item?.tariff, qty: action.qty, unit: item?.unit,
      at: action.at, snapshot: action.charge, source: { type: 'Tindakan selesai', ids: [action.id, action.task].filter(Boolean), author: action.author } }));
  }
  for (const order of episode.orders.filter(item => item.type !== 'medication' && item.result)) {
    const item = findItem(state, order.item);
    lines.push(line(state, { key: 'LAB:' + order.id, category: order.type === 'radiology' ? 'radiologi' : 'lab', name: item?.name ?? order.text,
      code: item?.tariff, qty: 1, unit: item?.unit, at: order.result.at, snapshot: order.charge, note: item ? '' : 'Order lama belum dipetakan ke master',
      source: { type: 'Hasil pemeriksaan', ids: [order.id], author: order.result.author } }));
  }
  return lines;
}

function medicationLines(state, orders) {
  const lines = [];
  for (const order of orders.filter(item => item.type === 'medication')) {
    const item = findItem(state, order.item);
    if (['Resep pulang', 'Resep kunjungan'].includes(order.purpose)) {
      const net = (order.dispensings ?? []).reduce((sum, row) => sum + row.qty, 0) - (order.returns ?? []).reduce((sum, row) => sum + row.qty, 0);
      const first = order.dispensings?.[0];
      const purpose = order.purpose.toLowerCase();
      if (net > 0) lines.push(line(state, { key: 'RSP:' + order.id, category: 'obat', name: (item?.name ?? order.text) + ' (' + purpose + ')', code: item?.tariff,
        qty: net, unit: item?.unit, at: first.at, snapshot: first.charge, source: { type: 'Penyerahan ' + purpose, ids: [order.id, ...(order.dispensings ?? []).map(row => row.id)] } }));
      continue;
    }
    for (const administration of order.administrations ?? []) {
      const current = effective(administration);
      if (current.status !== 'Diberikan' || !(current.qty > 0)) continue;
      lines.push(line(state, { key: 'MAR:' + administration.id, category: 'obat', name: item?.name ?? order.text, code: item?.tariff, qty: current.qty, unit: item?.unit,
        at: administration.at, snapshot: administration.charge, note: administration.corrections?.length ? 'Dikoreksi: ' + current.reason : '',
        source: { type: 'Pemberian eMAR', ids: [administration.id, order.id], author: administration.author } }));
    }
  }
  return lines;
}

function supplyLines(state, episode) {
  const allowance = new Map();
  const packages = new Map();
  for (const action of episode.actions) {
    const item = findItem(state, action.service);
    packages.set(action.id, item?.name ?? action.service);
    for (const part of item?.includes ?? []) allowance.set(action.id + ':' + part.item, part.qty * action.qty);
  }
  return (episode.supplies ?? []).filter(row => !row.cancelled).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).map(row => {
    const item = findItem(state, row.item);
    const key = row.action + ':' + row.item;
    const covered = row.action ? Math.min(allowance.get(key) ?? 0, row.qty) : 0;
    if (covered) allowance.set(key, allowance.get(key) - covered);
    return line(state, { key: 'BHP:' + row.id, category: 'bmhp', name: item?.name ?? row.item, code: item?.tariff, qty: row.qty - covered, unit: item?.unit, at: row.at,
      snapshot: row.charge, included: covered,
      note: covered ? 'Dipakai ' + row.qty + ' ' + (item?.unit ?? '') + '; ' + covered + ' termasuk paket ' + packages.get(row.action) + ', tidak ditagih terpisah' : '',
      source: { type: 'Pemakaian BMHP', ids: [row.id, row.action].filter(Boolean), author: row.author } });
  });
}

function applyCorrections(lines, corrections) {
  return lines.map(item => {
    const own = corrections.filter(correction => correction.key === item.key);
    if (!own.length) return item;
    const last = own.at(-1);
    return { ...item, qty: last.qty, originalQty: own[0].from, subtotal: item.unitPrice == null ? null : item.unitPrice * last.qty, corrections: own };
  });
}

export function chargeLines(state, episode, now) {
  return [...roomLines(state, episode, now), ...serviceLines(state, episode), ...medicationLines(state, episode.orders), ...supplyLines(state, episode)]
    .sort((a, b) => categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category) || Date.parse(a.at) - Date.parse(b.at));
}

// Biaya yang dibukukan pada kunjungan Poli/IGD. Tidak pernah ikut tagihan rawat inap.
export function visitLines(state, visit) {
  const lines = [];
  for (const action of visit.actions ?? []) {
    const item = findItem(state, action.service);
    lines.push(line(state, { key: 'KJT:' + action.id, category: 'tindakan', name: item?.name ?? action.service, code: item?.tariff, qty: action.qty, unit: item?.unit, at: action.at,
      snapshot: action.charge, source: { type: 'Tindakan kunjungan', ids: [action.id] } }));
  }
  for (const order of (visit.orders ?? []).filter(item => item.result)) {
    const item = findItem(state, order.item);
    lines.push(line(state, { key: 'KJL:' + order.id, category: order.type === 'radiology' ? 'radiologi' : 'lab', name: item?.name ?? order.text, code: item?.tariff,
      qty: 1, unit: item?.unit, at: order.result.at, snapshot: order.charge, source: { type: 'Hasil pemeriksaan kunjungan', ids: [order.id] } }));
  }
  return lines.concat(medicationLines(state, visit.orders ?? []));
}

const sum = (rows, key) => rows.reduce((total, row) => total + (row[key] ?? 0), 0);

export function coverageFor(payer) {
  return payer === 'Umum' ? { amount: 0, defined: true, label: 'Umum: seluruh biaya ditanggung pasien' }
    : { amount: null, defined: false, label: 'Tanggungan ' + payer + ' belum ditetapkan di sistem' };
}

export function episodeBill(state, episode, now) {
  const record = state.bills?.[episode.id];
  const final = record?.status === 'final';
  const lines = final ? record.lines : applyCorrections(chargeLines(state, episode, now), record?.corrections ?? []);
  const categories = categoryOrder.map(category => {
    const rows = lines.filter(row => row.category === category);
    return { category, label: tariffCategories[category], count: rows.length, total: sum(rows, 'subtotal') };
  }).filter(row => row.count);
  const total = sum(lines, 'subtotal');
  const coverage = coverageFor(episode.payer);
  const paid = sum(record?.payments ?? [], 'amount');
  const due = total - (coverage.amount ?? 0);
  const closed = episode.status === 'closed';
  const billingEntry = state.billing?.[episode.id];
  return {
    episode: episode.id, registration: episode.registration, lines, categories, total, coverage, due, paid, remaining: Math.max(0, due - paid),
    needsConfig: lines.filter(row => row.needsConfig), estimate: !closed,
    status: !closed ? 'estimate' : record?.status ?? 'draft',
    statusLabel: !closed ? 'Estimasi berjalan' : { draft: 'Draf', verified: 'Terverifikasi', final: 'Final' }[record?.status ?? 'draft'],
    paymentLabel: paid === 0 ? 'Belum dibayar' : paid < due ? 'Dibayar sebagian' : 'Lunas',
    billNumber: record?.billNumber ?? billingEntry?.billNumber ?? ('TAG-' + episode.id),
    queueNumber: billingEntry?.queueNumber ?? null,
    inQueue: billingEntry?.queued ?? Boolean(billingEntry || record),
    hasRecord: Boolean(record),
    verified: record?.verified ?? null, finalized: record?.finalized ?? null,
    corrections: record?.corrections ?? [], payments: record?.payments ?? [], history: record?.history ?? [],
  };
}

export function billCommand(state, action, episode, input, user, now, { check, value }) {
  state.bills ??= {};
  const record = (state.bills[episode.id] ??= { status: 'draft', corrections: [], payments: [], history: [] });
  const bill = episodeBill(state, episode, now);
  const log = text => record.history.push({ text, author: user.id, at: now });
  if (action === 'billCorrect') {
    check(record.status !== 'final', 'Tagihan final tidak dapat dikoreksi. Catat koreksi sebelum finalisasi.', 409);
    const target = bill.lines.find(row => row.key === input.item);
    check(target, 'Pilih baris biaya yang akan dikoreksi.', 404);
    const qty = Number(input.qty);
    check(Number.isInteger(qty) && qty >= 0 && qty <= 1000, 'Jumlah koreksi harus bilangan bulat 0–1000.');
    check(qty !== target.qty, 'Jumlah koreksi sama dengan jumlah saat ini.', 409);
    const reason = value(input, 'reason', 'alasan koreksi', 500);
    record.corrections.push({ id: uid('KOR'), key: target.key, from: target.qty, qty, reason, author: user.id, at: now });
    if (record.status === 'verified') {
      record.status = 'draft';
      log('Verifikasi dibatalkan karena ada koreksi baris ' + target.name + '.');
    }
    log('Koreksi ' + target.name + ': ' + target.qty + ' → ' + qty + ' (' + reason + ').');
    return 'Koreksi tersimpan bersama alasan dan jejak perubahan.';
  }
  if (action === 'billVerify' || action === 'billFinalize') {
    check(episode.status === 'closed', 'Tagihan diverifikasi setelah keluar aktual tercatat. Selama dirawat, rincian berupa estimasi berjalan.', 409);
    check(!bill.needsConfig.length, 'Atur tarif untuk item berikut sebelum melanjutkan: ' + [...new Set(bill.needsConfig.map(row => row.code ?? row.name))].join(', ') + '.', 409,
      { needsConfig: bill.needsConfig.map(row => row.key) });
    if (action === 'billVerify') {
      check(record.status === 'draft', 'Tagihan sudah diverifikasi atau final.', 409);
      record.status = 'verified';
      record.verified = { author: user.id, at: now, total: bill.total };
      log('Diverifikasi dengan total ' + bill.total + '.');
      return 'Tagihan diverifikasi. Lanjutkan finalisasi untuk mencatat pembayaran.';
    }
    check(record.status === 'verified', 'Verifikasi tagihan sebelum finalisasi.', 409);
    record.lines = bill.lines;
    record.total = bill.total;
    record.status = 'final';
    record.finalized = { author: user.id, at: now, total: bill.total };
    log('Difinalisasi dengan total ' + bill.total + '.');
    return 'Tagihan final. Rincian dibekukan dan siap dibayar.';
  }
  check(action === 'billPay', 'Aksi kasir tidak dikenal.', 404);
  check(record.status === 'final', 'Finalisasi tagihan sebelum mencatat pembayaran.', 409);
  const amount = Number(input.amount);
  check(Number.isInteger(amount) && amount > 0, 'Jumlah dibayar harus bilangan bulat rupiah lebih dari 0.');
  check(amount <= bill.remaining, 'Jumlah dibayar melebihi sisa tagihan (' + bill.remaining + ').', 409);
  const method = typeof input.method === 'string' && ['Tunai', 'Transfer bank', 'Kartu debit'].includes(input.method) ? input.method : null;
  check(method, 'Pilih cara pembayaran yang tersedia.');
  const receipt = 'BYR-' + episode.id + '-' + String(record.payments.length + 1).padStart(2, '0');
  record.payments.push({ id: receipt, amount, method, author: user.id, at: now });
  log('Pembayaran ' + receipt + ' sebesar ' + amount + ' (' + method + ').');
  return 'Pembayaran ' + receipt + ' dicatat.';
}
