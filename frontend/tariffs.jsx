import React from 'react';
import { date, person, rupiah } from '../public/ui.js';
import { ActionButton, Badge, DataTable, Heading, Panel } from './common.jsx';

const kinds = { obat: 'Obat', bmhp: 'BMHP', tindakan: 'Tindakan', lab: 'Laboratorium', radiologi: 'Radiologi' };

function current(state, code, now) {
  const time = Date.parse(now);
  return state.tariffs.filter(row => row.code === code && row.active && Date.parse(row.validFrom) <= time && (!row.validTo || time < Date.parse(row.validTo)))
    .sort((a, b) => Date.parse(b.validFrom) - Date.parse(a.validFrom))[0];
}

export function TariffsPage({ state }) {
  const admin = state.user.role === 'admin';
  const canSeeTariffs = state.tariffs.length > 0 || ['admin', 'cashier', 'manager'].includes(state.user.role);
  const codes = [...new Set(state.tariffs.map(row => row.code))];
  const usedBy = code => [
    ...state.rooms.filter(room => room.tariff === code).map(room => room.name),
    ...state.items.filter(item => item.tariff === code).map(item => item.name),
  ];
  return <>
    <Heading title="Master tarif dan stok" description="Tarif berversi menurut masa berlaku. Transaksi menyimpan harga satuan saat terjadi; versi lama tidak pernah diubah nominalnya.">
      {admin && <ActionButton action="tariffSave" label="Tambah tarif" icon="plus" variant="primary" />}
      {['admin', 'pharmacy'].includes(state.user.role) && <ActionButton action="stockIn" label="Catat penerimaan stok" icon="plus" />}
    </Heading>
    {canSeeTariffs && <Panel title="Tarif" subtitle={'Kebijakan simulasi demo · ' + codes.length + ' kode tarif. Kategori menentukan pengelompokan di Kasir.'}>
      <DataTable label="Master tarif" headers={['Kode / Item', 'Kategori', 'Satuan', 'Nominal', 'Masa berlaku', 'Status', 'Dipakai oleh', ...(admin ? ['Aksi'] : [])]}
        rows={codes.flatMap(code => state.tariffs.filter(row => row.code === code).sort((a, b) => Date.parse(b.validFrom) - Date.parse(a.validFrom)).map((row, index) => {
          const live = current(state, code, state.now)?.id === row.id;
          return { key: row.id, className: index ? 'version-row' : undefined, cells: [
            <><strong>{row.code}</strong><small>{row.name} · {row.id}{index ? ' · versi lama' : ''}</small></>,
            state.tariffCategories[row.category], row.unit, <strong className="num">{rupiah(row.price)}</strong>,
            <>{date(row.validFrom)}<small>{row.validTo ? 's.d. ' + date(row.validTo) : 'tanpa batas akhir'}</small></>,
            <Badge tone={!row.active ? 'neutral' : live ? 'green' : 'blue'}>{!row.active ? 'Nonaktif' : live ? 'Berlaku' : row.validTo && Date.parse(row.validTo) <= Date.parse(state.now) ? 'Berakhir' : 'Terjadwal'}</Badge>,
            index ? '—' : usedBy(code).join(', ') || '—',
            ...(admin ? [index ? '' : <div className="button-row">
              <ActionButton action="tariffSave" label="Versi baru" variant="text" data={{ tariff: row.id }} />
              <ActionButton action="tariffToggle" label={row.active ? 'Nonaktifkan' : 'Aktifkan'} variant="text" data={{ tariff: row.id, item: row.id }} />
            </div>] : []),
          ] };
        }))} />
    </Panel>}
    <Panel title="Katalog layanan dan barang" subtitle="Item yang dipilih dokter dan perawat. Item yang kode tarifnya belum ada di master ditandai agar dikonfigurasi sebelum tagihan difinalisasi.">
      <DataTable label="Katalog" headers={['Item', 'Jenis', 'Satuan', 'Kode tarif', 'Tarif berlaku', 'Isi paket']}
        rows={state.items.map(item => {
          const tariff = state.tariffs.length ? current(state, item.tariff, state.now) : null;
          return { key: item.id, cells: [<><strong>{item.name}</strong><small>{item.id}</small></>, kinds[item.kind], item.unit, item.tariff ?? '—',
            state.tariffs.length ? (tariff ? rupiah(tariff.price) + ' / ' + tariff.unit : <Badge tone="amber">Perlu konfigurasi tarif</Badge>) : 'Sesuai akses kasir',
            item.includes?.map(part => part.qty + ' ' + (state.items.find(row => row.id === part.item)?.name ?? part.item)).join(', ') || '—'] };
        })} />
    </Panel>
    <Panel title="Tarif kamar per ruang" subtitle="Biaya kamar dihitung per blok 24 jam sejak bed ditempati, memakai tarif ruang pada awal blok.">
      <DataTable label="Tarif kamar" headers={['Ruang', 'Kelas', 'Kode tarif', 'Tarif berlaku']}
        rows={state.rooms.map(room => {
          const tariff = state.tariffs.length ? current(state, room.tariff, state.now) : null;
          return { key: room.id, cells: [room.name, room.className, room.tariff ?? <Badge tone="amber">Belum ditetapkan</Badge>,
            state.tariffs.length ? (tariff ? rupiah(tariff.price) + ' / malam' : <Badge tone="amber">Perlu konfigurasi</Badge>) : 'Sesuai akses kasir'] };
        })} />
    </Panel>
    {Object.keys(state.stock).length > 0 && <Panel title="Stok obat dan BMHP" subtitle="Saldo berkurang satu kali per penyerahan farmasi atau pemakaian BMHP, bertambah saat retur atau penerimaan.">
      <DataTable label="Saldo stok" headers={['Barang', 'Saldo']} rows={state.items.filter(item => item.id in state.stock).map(item => ({
        key: item.id, cells: [<><strong>{item.name}</strong><small>{item.id}</small></>, <strong>{state.stock[item.id] + ' ' + item.unit}</strong>] }))} />
      {state.stockLedger.length > 0 && <details className="history"><summary>Riwayat mutasi stok ({state.stockLedger.length} terakhir)</summary>
        <DataTable label="Riwayat stok" headers={['Waktu', 'Barang', 'Mutasi', 'Saldo', 'Keterangan', 'Petugas']}
          rows={state.stockLedger.map(row => ({ key: row.id, cells: [date(row.at), state.items.find(item => item.id === row.item)?.name ?? row.item,
            (row.delta > 0 ? '+' : '') + row.delta, row.balance ?? '—', row.reason + (row.ref ? ' · ' + row.ref : ''), person(state, row.author)] }))} />
      </details>}
    </Panel>}
  </>;
}
