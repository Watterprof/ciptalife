import React from 'react';
import { date, person, rupiah } from '../public/ui.js';
import { episodeView as legacyEpisodeTab } from '../public/views.js';
import {
  episodeAttentionNotes, episodeFollowUps, episodeReceivedServices, stayDuration,
} from '../src/inpatient-metrics.js';
import { Cppt, Observations } from './clinical-notes.jsx';
import { ActionButton, Badge, DataTable, Details, Empty, Heading, LinkButton, Panel, Tabs } from './common.jsx';
import { Icon, Template } from './template.jsx';

const episodeTone = { waiting: 'amber', care: 'green', plan: 'blue', closed: 'neutral' };
const billTone = { estimate: 'amber', draft: 'neutral', verified: 'blue', final: 'green' };

function BillingSummaryPanel({ state, episode }) {
  const bill = episode.bill;
  const billing = episode.billing;
  const role = state.user.role;
  const closed = episode.status === 'closed';
  const canQueue = ['nurse', 'doctor', 'cashier'].includes(role);
  const canCashier = ['cashier', 'admin'].includes(role);
  const failed = billing?.status === 'Gagal dikirim';
  const queued = Boolean(billing?.queued);

  let sendTone = 'neutral';
  let sendLabel = 'Belum dikirim ke antrean kasir';
  if (failed) {
    sendTone = 'amber';
    sendLabel = 'Gagal dikirim ke Kasir';
  } else if (queued) {
    sendTone = 'green';
    sendLabel = 'Terkirim ke Antrean Kasir';
  } else if (!closed) {
    sendLabel = 'Estimasi berjalan (sebelum pulang)';
  }

  return <Panel title="Biaya"
    subtitle={bill
      ? (bill.estimate
        ? 'Estimasi biaya berdasarkan layanan dan tarif tercatat sebelum pasien dipulangkan.'
        : 'Rincian tagihan episode dan status pengiriman ke Kasir.')
      : 'Rincian biaya tersedia sesuai hak akses.'}
    action={<div className="button-row">
      {closed && !queued && canQueue && (
        <ActionButton action="billing" label={failed ? 'Kirim Ulang Tagihan ke Kasir' : 'Kirim Tagihan ke Kasir'}
          icon="swap" variant="primary" data={{ episode: episode.id }} />
      )}
      {canCashier && bill && (queued || bill.hasRecord) && (
        <LinkButton href={'billing/' + episode.id} label="Buka di Kasir" icon="bill" variant="outline" />
      )}
    </div>}>

    <div className="status-strip status-strip-2" aria-label="Status pemulangan dan tagihan">
      <div>
        <span>Status Finalisasi Pulang</span>
        <Badge tone={episodeTone[episode.status]}>{episode.statusLabel}</Badge>
        <small>
          {episode.exit
            ? 'Keluar ' + date(episode.exit.at) + ' · Bed ' + (episode.lastBed ?? '—') + ' dilepas'
            : episode.bed
              ? 'Masih dirawat di Bed ' + episode.bed
              : 'Menunggu penempatan bed'}
        </small>
      </div>
      <div>
        <span>Status Tagihan & Antrean Kasir</span>
        <Badge tone={sendTone}>{sendLabel}</Badge>
        <small>
          {queued
            ? [billing.billNumber, 'Antrean ' + billing.queueNumber, bill ? 'Kasir: ' + bill.statusLabel : ''].filter(Boolean).join(' · ')
            : failed
              ? billing.error
              : bill
                ? 'Nomor tagihan ' + bill.billNumber + ' · ' + bill.statusLabel
                : 'Belum dikirim'}
        </small>
      </div>
    </div>

    {failed && <p className="banner warning" role="alert">
      <Icon name="alert" />
      <span><strong>Pengiriman tagihan ke kasir gagal.</strong> {billing.error} Gunakan tombol Kirim Ulang Tagihan ke Kasir untuk mencoba lagi tanpa menggandakan tagihan.</span>
    </p>}

    {!bill ? (
      <Empty>Informasi estimasi dan rincian biaya tersedia untuk petugas klinis, kasir, dan admin.</Empty>
    ) : <>
      {bill.needsConfig.length > 0 && <p className="banner warning" role="note">
        <Icon name="alert" />
        <span>
          <strong>{bill.needsConfig.length} layanan belum dapat dihitung biayanya</strong> karena tarif belum dikonfigurasi:
          {' ' + [...new Set(bill.needsConfig.map(line => line.name + ' (' + (line.code ?? 'tanpa kode') + ')'))].join(', ')}.
        </span>
      </p>}

      {!bill.lines.length ? (
        <Empty>Belum ada layanan bertarif atau akomodasi bed yang tercatat.</Empty>
      ) : (
        <div className="table-wrap bill-table" role="region" aria-label="Rincian estimasi biaya" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Tanggal</th>
                <th scope="col">Layanan / Item</th>
                <th scope="col">Sumber</th>
                <th scope="col">Qty / Durasi</th>
                <th scope="col" className="num">Harga Satuan</th>
                <th scope="col" className="num">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {bill.lines.map(line => <tr key={line.key} className={line.needsConfig ? 'needs-config' : undefined}>
                <td data-label="Tanggal">{date(line.at)}</td>
                <td data-label="Layanan / Item">
                  <strong>{line.name}</strong>
                  <small>{[line.categoryLabel, line.code ?? 'Tanpa kode tarif', line.note].filter(Boolean).join(' · ')}</small>
                </td>
                <td data-label="Sumber">{line.source.type}</td>
                <td data-label="Qty / Durasi">
                  {line.qty} {line.unit}
                  {line.category === 'kamar' && <small>{date(line.source.from)} s.d. {date(line.source.to)}</small>}
                </td>
                <td data-label="Harga Satuan" className="num">
                  {line.needsConfig ? <Badge tone="amber">Belum dapat dihitung</Badge> : rupiah(line.unitPrice)}
                </td>
                <td data-label="Subtotal" className="num">
                  <strong>{line.needsConfig ? 'Belum dapat dihitung' : rupiah(line.subtotal)}</strong>
                  {line.estimate && !line.needsConfig && <small>Estimasi</small>}
                </td>
              </tr>)}
            </tbody>
            <tfoot>
              <tr className="total-row">
                <th scope="row" colSpan={5}>
                  {bill.estimate ? 'Estimasi biaya' : 'Total tagihan'}
                  {bill.needsConfig.length > 0 && <small> (belum termasuk item tanpa tarif)</small>}
                </th>
                <td className="num"><strong>{rupiah(bill.total)}</strong></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="form-note cppt-note">
        Penjamin: <strong>{episode.payer}</strong> · {bill.coverage.label} · Status kasir: <Badge tone={billTone[bill.status]}>{bill.statusLabel}</Badge>
        {queued && <> · Nomor tagihan: <strong>{billing.billNumber}</strong> · Referensi antrean: <strong>{billing.queueNumber}</strong></>}
      </p>
    </>}
  </Panel>;
}

export function EpisodeDetailPage({ state, id, tab, filter, onFilter }) {
  const episode = state.episodes.find(item => item.id === id);
  if (!episode) {
    return <>
      <Heading title="Detail Rawat Inap" description="Episode rawat inap tidak ditemukan dalam cakupan akses akun Anda.">
        <LinkButton href="monitoring" label="Kembali ke Pemantauan" variant="outline" icon="back" />
      </Heading>
      <Empty>Tidak ada episode untuk ditampilkan.</Empty>
    </>;
  }

  const room = state.rooms.find(item => item.id === episode.room);
  const role = state.user.role;
  const active = ['care', 'plan'].includes(episode.status);
  const waiting = episode.status === 'waiting';
  const isClinician = ['nurse', 'doctor'].includes(role);
  const canPlace = ['nurse', 'admin', 'loket'].includes(role);

  const tabs = [['overview', 'Ringkasan & Biaya']];
  if (episode.details) {
    tabs.push(
      ['notes', 'CPPT'],
      ['observations', 'Observasi'],
      ['care', 'Tindakan & Tugas'],
      ['medication', 'Obat & Resep'],
      ['lab', 'Penunjang (Lab)'],
      ['discharge', 'Pulang & Rujuk'],
    );
  } else if (episode.orders) {
    tabs.push([role === 'pharmacy' ? 'medication' : 'lab', 'Order unit']);
  }
  const activeTab = tabs.some(([key]) => key === tab) ? tab : 'overview';

  const followUps = episodeFollowUps(episode);
  const attention = episodeAttentionNotes(episode);
  const services = episodeReceivedServices(state, episode);

  return <>
    <a className="back-link" href="#monitoring"><Icon name="back" />Kembali ke Pemantauan Rawat Inap</a>

    <div className="patient-header">
      <div className="patient-identity">
        <span className="avatar large">{episode.name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()}</span>
        <div>
          <div className="identity-title">
            <h1>Detail Rawat Inap</h1>
            <Badge tone={episodeTone[episode.status]}>{episode.statusLabel}</Badge>
          </div>
          <p>
            <strong>{episode.name}</strong> · {[episode.rm, episode.id, episode.registration,
              episode.roomName, episode.bed ? 'Bed ' + episode.bed : (episode.lastBed ? 'Bed ' + episode.lastBed + ' (terakhir)' : 'Menunggu bed'),
              'Masuk ' + date(episode.admittedAt),
              'Lama dirawat ' + stayDuration(episode.admittedAt, episode.exit?.at ?? state.now),
            ].filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>
      <div className="button-row">
        {waiting && canPlace && <>
          <ActionButton action="assign" label="Tetapkan bed" icon="bed" variant="primary" data={{ episode: episode.id }} />
          <ActionButton action="recheck" label="Cek ulang bed" icon="refresh" data={{ episode: episode.id }} />
        </>}
        {active && isClinician && (
          <ActionButton action="discharge" label="Proses Pulang" icon="check" variant="primary" data={{ episode: episode.id }} />
        )}
        {active && role === 'nurse' && <>
          <ActionButton action="team" label="Tambah dokter" icon="plus" data={{ episode: episode.id }} />
          <ActionButton action="transfer" label="Pindah ruang" icon="swap" data={{ episode: episode.id }} />
        </>}
        {episode.details && active && isClinician && <>
          <ActionButton action="allergy" label={episode.allergyCheck ? 'Perbarui alergi' : 'Catat alergi'} icon="alert" data={{ episode: episode.id }} />
          <ActionButton action="note" label="Tambah catatan" icon="plus" data={{ episode: episode.id }} />
        </>}
      </div>
    </div>

    {waiting && (
      <p className="banner warning" role="status">
        <Icon name="clock" />
        <span><strong>Menunggu Penempatan.</strong> Episode sudah terdaftar di {episode.roomName} dan menunggu alokasi bed.</span>
      </p>
    )}

    {episode.details && active && !episode.allergyCheck && (
      <p className="banner warning" role="note">
        <Icon name="alert" />
        <span>Status alergi belum diverifikasi. Pemberian obat eMAR ditahan hingga status alergi dicatat.</span>
      </p>
    )}

    {tabs.length > 1 && <Tabs label="Bagian episode" active={'episode/' + id + (activeTab === 'overview' ? '' : '/' + activeTab)}
      tabs={tabs.map(([key, label]) => ['episode/' + id + (key === 'overview' ? '' : '/' + key), label])} />}

    {activeTab === 'notes' && episode.details ? (
      <Cppt state={state} episode={episode} filter={filter} onFilter={onFilter} />
    ) : activeTab === 'observations' && episode.details ? (
      <Observations state={state} episode={episode} filter={filter} onFilter={onFilter} />
    ) : activeTab !== 'overview' ? (
      <>
        <Panel title="Konteks Integrasi Layanan"
          subtitle={'Pasien: ' + episode.name + ' (' + episode.rm + ') · Episode: ' + episode.id + ' · ' + episode.roomName + (episode.bed ? ' · Bed ' + episode.bed : '')}
          action={<div className="button-row">
            {activeTab === 'lab' && ['admin', 'lab', 'radiology'].includes(role) && <LinkButton href={'support/' + episode.id} label="Buka daftar kerja Penunjang" icon="flask" variant="outline" />}
            {activeTab === 'medication' && ['admin', 'pharmacy'].includes(role) && <LinkButton href={'pharmacy/' + episode.id} label="Buka layar Farmasi" icon="pill" variant="outline" />}
            {activeTab === 'discharge' && active && role === 'doctor' && (
              <ActionButton action="plan" label="Buat Rujukan" icon="arrow" variant="primary" data={{ episode: episode.id, outcome: 'Rujuk RS' }} />
            )}
          </div>}>
          {activeTab === 'lab' && role !== 'doctor' && active && (
            <p className="form-note cppt-note">Pembuatan order pemeriksaan lab baru dilakukan oleh Dokter penanggung jawab. Anda tetap dapat meninjau seluruh order dan hasil pada episode ini.</p>
          )}
          {activeTab === 'medication' && role !== 'doctor' && active && (
            <p className="form-note cppt-note">Pembuatan resep baru dilakukan oleh Dokter penanggung jawab. Farmasi memverifikasi/menyerahkan obat dan Perawat mencatat eMAR di bawah ini.</p>
          )}
          {activeTab === 'discharge' && role !== 'doctor' && active && (
            <p className="form-note cppt-note">Pembuatan pengantar rujukan dilakukan oleh Dokter penanggung jawab. Untuk pemulangan sederhana, gunakan tombol Proses Pulang di atas.</p>
          )}
        </Panel>
        <Template html={legacyEpisodeTab(state, id, activeTab, true)} />
      </>
    ) : <>
      <div className="dashboard-columns">
        <Panel title="Ringkasan Episode & Penanggung Jawab" subtitle="Identitas episode, penanggung jawab pasien, dan konteks penanggung jawab ruangan.">
          <Details items={[
            ['Nomor Pendaftaran', episode.registration],
            ['Asal Pasien', [episode.source, episode.visitPoli, episode.origin].filter(Boolean).join(' · ') || 'Pendaftaran langsung'],
            ['Waktu Masuk', date(episode.admittedAt) + ' (' + stayDuration(episode.admittedAt, episode.exit?.at ?? state.now) + ')'],
            ['Lokasi', episode.roomName + (episode.bed ? ' · Bed ' + episode.bed : episode.lastBed ? ' · Bed ' + episode.lastBed + ' (terakhir)' : '')],
            ['Penjamin', episode.payer],
            ['Dokter Pasien', episode.doctors?.length ? episode.doctors.map(uid => person(state, uid)).join(', ') : 'Belum ditetapkan'],
            ['Perawat Pasien', episode.nurse ? person(state, episode.nurse) : 'Belum ditetapkan'],
            ['Dokter PJ Ruangan', room?.picDoctor ? person(state, room.picDoctor) : 'Belum ditetapkan'],
            ['Perawat PJ Ruangan', room?.picNurse ? person(state, room.picNurse) : 'Belum ditetapkan'],
          ]} />
        </Panel>

        <Panel title="Indikasi, Tindak Lanjut & Perhatian" subtitle="Ringkasan indikasi masuk, kebutuhan berikutnya, dan catatan perhatian.">
          <Details items={[
            ['Diagnosis tercatat', episode.diagnosis || 'Belum tercatat'],
            ['Indikasi masuk', episode.reason || 'Belum tercatat'],
            ['Status alergi', episode.details ? episode.allergy : 'Sesuai hak akses klinis'],
          ]} />
          <div className="summary-subblock">
            <h3>Kebutuhan Berikutnya</h3>
            {!episode.details ? (
              <p className="muted">Sesuai hak akses klinis.</p>
            ) : !followUps.length ? (
              <p className="muted">Belum ada tindak lanjut tercatat</p>
            ) : (
              <ul className="cell-list">
                {followUps.map((item, idx) => <li key={idx}>
                  <Badge tone="blue">{item.kind}</Badge> <strong>{item.title}</strong>
                  <small>{[item.status, item.at && date(item.at)].filter(Boolean).join(' · ')}</small>
                </li>)}
              </ul>
            )}
          </div>
          <div className="summary-subblock">
            <h3>Catatan Perhatian</h3>
            {attention.restricted ? (
              <p className="muted">Sesuai hak akses klinis.</p>
            ) : !attention.items.length ? (
              <p className="muted">Tidak ada catatan perhatian khusus.</p>
            ) : (
              <ul className="cell-list">
                {attention.items.map((item, idx) => <li key={idx}>
                  <Badge tone={item.tone === 'amber' ? 'amber' : 'neutral'}>{item.tone === 'amber' ? 'Perhatian' : 'Catatan'}</Badge> {item.text}
                </li>)}
              </ul>
            )}
          </div>
        </Panel>
      </div>

      {active && isClinician && <Panel title="Layanan Lanjutan">
        <div className="button-row service-actions">
          {role === 'doctor' && <>
            <ActionButton action="order" label="Pemeriksaan Lab" icon="flask" data={{ episode: id, type: 'lab' }} />
            <ActionButton action="order" label="Buat Resep" icon="pill" data={{ episode: id, type: 'medication' }} />
          </>}
          <ActionButton action="action" label="Catat Tindakan" icon="plus" data={{ episode: id }} />
          {role === 'doctor' && <ActionButton action="plan" label="Buat Rujukan" icon="arrow" data={{ episode: id, outcome: 'Rujuk RS' }} />}
        </div>
      </Panel>}

      <Panel title="Layanan yang Diterima" subtitle={'Daftar layanan yang tercatat pada episode ini (' + services.length + ').'}>
        <DataTable label="Layanan yang diterima"
          headers={['Waktu Layanan', 'Jenis Layanan', 'Uraian', 'Petugas', 'Status']}
          empty="Belum ada layanan yang tercatat pada episode ini."
          rows={services.map(item => ({
            key: item.key,
            cells: [
              date(item.at),
              <Badge tone="neutral">{item.type}</Badge>,
              <><strong>{item.name}</strong>{item.detail && <small>{item.detail}</small>}</>,
              person(state, item.author),
              <Badge tone={item.status.includes('Menunggu') ? 'amber' : 'green'}>{item.status}</Badge>,
            ],
          }))} />
      </Panel>

      <BillingSummaryPanel state={state} episode={episode} />
    </>}
  </>;
}
