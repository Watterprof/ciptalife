// Master tarif, katalog barang/layanan, dan stok. Nilai tarif di sini adalah kebijakan simulasi demo.

export const tariffCategories = {
  kamar: 'Kamar', visite: 'Jasa dokter', tindakan: 'Tindakan', lab: 'Laboratorium', radiologi: 'Radiologi', obat: 'Obat', bmhp: 'BMHP',
};

export const demoTariffs = [
  ['KAMAR-A', 'Kelas I – Melati', 'kamar', 'malam', 450_000],
  ['KAMAR-B', 'Kelas II – Mawar', 'kamar', 'malam', 300_000],
  ['KAMAR-C', 'Kelas III – Anggrek', 'kamar', 'malam', 200_000],
  ['KAMAR-ISO', 'Ruang Isolasi', 'kamar', 'malam', 550_000],
  ['VISITE', 'Visite dokter', 'visite', 'kunjungan', 75_000],
  ['TINDAKAN-DEMO', 'Tindakan perawatan demo', 'tindakan', 'tindakan', 150_000],
  ['TINDAKAN-LUKA', 'Perawatan luka, paket termasuk 2 pak kasa', 'tindakan', 'tindakan', 175_000],
  ['OBAT-DEMO', 'Obat simulasi', 'obat', 'unit', 25_000],
  ['BMHP-DEMO', 'Kasa steril', 'bmhp', 'pak', 5_000],
  ['LAB-DEMO', 'Pemeriksaan lab demo', 'lab', 'pemeriksaan', 80_000],
];

// Barang dan layanan yang dapat dipilih dokter/perawat. `tariff` menunjuk kode tarif; `includes` = isi paket.
// RAD-001 dan BMHP-002 sengaja menunjuk kode yang belum ada di master agar alur "perlu konfigurasi tarif" dapat dicoba.
export const demoItems = [
  { id: 'OBT-001', kind: 'obat', name: 'Obat simulasi tablet 500 mg', unit: 'unit', tariff: 'OBAT-DEMO' },
  { id: 'OBT-002', kind: 'obat', name: 'Obat simulasi injeksi', unit: 'unit', tariff: 'OBAT-DEMO' },
  { id: 'BMHP-001', kind: 'bmhp', name: 'Kasa steril', unit: 'pak', tariff: 'BMHP-DEMO' },
  { id: 'BMHP-002', kind: 'bmhp', name: 'Spuit 3 mL', unit: 'buah', tariff: 'BMHP-SPUIT' },
  { id: 'T-001', kind: 'tindakan', name: 'Tindakan perawatan demo', unit: 'tindakan', tariff: 'TINDAKAN-DEMO' },
  { id: 'T-002', kind: 'tindakan', name: 'Perawatan luka (paket)', unit: 'tindakan', tariff: 'TINDAKAN-LUKA', includes: [{ item: 'BMHP-001', qty: 2 }] },
  { id: 'T-003', kind: 'tindakan', name: 'Nebulisasi', unit: 'tindakan', tariff: 'TINDAKAN-DEMO' },
  { id: 'LAB-001', kind: 'lab', name: 'Pemeriksaan lab demo (darah rutin)', unit: 'pemeriksaan', tariff: 'LAB-DEMO' },
  { id: 'RAD-001', kind: 'radiologi', name: 'Rontgen thorax', unit: 'pemeriksaan', tariff: 'RAD-THORAX' },
];

export const roomTariffs = { A: 'KAMAR-A', B: 'KAMAR-B', C: 'KAMAR-C', D: 'KAMAR-ISO' };
export const openingStock = { 'OBT-001': 200, 'OBT-002': 80, 'BMHP-001': 150, 'BMHP-002': 120 };
export const tariffStart = '2026-01-01T00:00:00+07:00';

export function seedCatalog(now) {
  const tariffs = demoTariffs.map(([code, name, category, unit, price], index) => ({
    id: 'TRF-' + String(index + 1).padStart(4, '0'), code, name, category, unit, price,
    validFrom: tariffStart, validTo: null, active: true, author: 'admin', recordedAt: now,
  }));
  const stockLedger = Object.entries(openingStock).map(([item, qty], index) => ({
    id: 'STK-' + String(index + 1).padStart(4, '0'), item, delta: qty, reason: 'Saldo awal demo', ref: null, author: 'pharmacy', at: now,
  }));
  return { tariffs, items: structuredClone(demoItems), stock: { ...openingStock }, stockLedger };
}

export const findItem = (state, id) => state.items?.find(item => item.id === id);

// Tarif berversi: satu kode dapat punya beberapa versi dengan masa berlaku berbeda. Versi lama tidak pernah diubah nominalnya.
export function tariffAt(state, code, at) {
  if (!code) return null;
  const time = Date.parse(at);
  return (state.tariffs ?? []).filter(tariff => tariff.code === code && tariff.active && Date.parse(tariff.validFrom) <= time &&
    (!tariff.validTo || time < Date.parse(tariff.validTo))).sort((a, b) => Date.parse(b.validFrom) - Date.parse(a.validFrom))[0] ?? null;
}

// Harga yang dibekukan pada kejadian sumber saat transaksi dibuat.
export function priceSnapshot(state, code, at) {
  const tariff = tariffAt(state, code, at);
  return tariff ? { code, tariff: tariff.id, unitPrice: tariff.price, unit: tariff.unit, pricedAt: at } : { code, tariff: null, unitPrice: null, pricedAt: at };
}

export function roomTariffCode(state, roomId, at) {
  const room = state.rooms.find(item => item.id === roomId);
  if (at && room?.tariffHistory?.length) {
    const version = room.tariffHistory.findLast(item => !item.at || Date.parse(item.at) <= Date.parse(at));
    return version?.code ?? null;
  }
  return room?.tariff ?? null;
}
