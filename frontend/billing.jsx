import React, { useEffect, useState } from 'react';
import { date, person, rupiah } from '../public/ui.js';
import { ActionButton, Badge, DataTable, Details, Empty, Heading, LinkButton, Panel, Patient } from './common.jsx';
import { Icon } from './template.jsx';

const billTone = { estimate: 'amber', draft: 'neutral', verified: 'blue', final: 'green' };
const payTone = { 'Belum dibayar': 'amber', 'Dibayar sebagian': 'blue', Lunas: 'green' };
const clinicalTone = { waiting: 'amber', care: 'green', plan: 'blue', closed: 'neutral' };
const filters = [['', 'Semua'], ['estimate', 'Estimasi berjalan'], ['draft', 'Draf'], ['verified', 'Terverifikasi'], ['final', 'Final']];

function quantity(line) {
  const amount = line.qty + ' ' + line.unit;
  if (line.category !== 'kamar') return amount;
  return <>{amount}<small>{date(line.source.from)} s.d. {date(line.source.to)}</small></>;
}

function LineName({ state, line }) {
  return <>
    <strong>{line.name}</strong>
    <small>{[line.code ?? 'Tanpa kode tarif', line.note].filter(Boolean).join(' · ')}</small>
    {line.corrections?.map(item => <small key={item.id} className="warn-text">
      Koreksi {item.from} → {item.qty}: {item.reason} · {person(state, item.author)} · {date(item.at)}
    </small>)}
  </>;
}

function source(state, line) {
  return <>{line.source.type}<small>{line.source.ids.slice(0, 2).join(' · ')}{line.source.author ? ' · ' + person(state, line.source.author) : ''}</small></>;
}

function LinesTable({ state, episode, bill, editable }) {
  const groups = bill.categories.map(category => ({ ...category, lines: bill.lines.filter(line => line.category === category.category) }));
  if (!bill.lines.length) return <Empty>Belum ada layanan yang menjadi sumber biaya. Biaya kamar muncul setelah bed ditetapkan.</Empty>;
  return <div className="table-wrap bill-table" role="region" aria-label="Rincian biaya per kategori" tabIndex={0}>
    <table>
      <thead><tr><th scope="col">Tanggal</th><th scope="col">Item</th><th scope="col">Sumber</th><th scope="col">Qty / durasi</th>
        <th scope="col" className="num">Harga satuan</th><th scope="col" className="num">Subtotal</th>{editable && <th scope="col" className="no-print">Aksi</th>}</tr></thead>
      {groups.map(group => <tbody key={group.category}>
        <tr className="group-row"><th scope="rowgroup" colSpan={editable ? 7 : 6}>{group.label}</th></tr>
        {group.lines.map(line => <tr key={line.key} className={line.needsConfig ? 'needs-config' : undefined}>
          <td data-label="Tanggal">{date(line.at)}</td>
          <td data-label="Item"><LineName state={state} line={line} /></td>
          <td data-label="Sumber">{source(state, line)}</td>
          <td data-label="Qty / durasi">{quantity(line)}{line.originalQty !== undefined && <small>Semula {line.originalQty}</small>}</td>
          <td data-label="Harga satuan" className="num">{line.needsConfig ? <Badge tone="amber">Perlu tarif</Badge> : rupiah(line.unitPrice)}</td>
          <td data-label="Subtotal" className="num"><strong>{line.needsConfig ? '—' : rupiah(line.subtotal)}</strong>{line.estimate && <small>Estimasi</small>}</td>
          {editable && <td className="no-print" data-label="Aksi">
            <ActionButton action="billCorrect" label="Koreksi" variant="text" data={{ episode: episode.id, item: line.key }} />
          </td>}
        </tr>)}
        <tr className="subtotal-row"><th scope="row" colSpan={5}>Subtotal {group.label} ({group.count} baris)</th>
          <td className="num"><strong>{rupiah(group.total)}</strong></td>{editable && <td className="no-print" />}</tr>
      </tbody>)}
      <tfoot><tr className="total-row"><th scope="row" colSpan={5}>Total episode{bill.estimate ? ' (estimasi berjalan)' : ''}</th>
        <td className="num"><strong>{rupiah(bill.total)}</strong></td>{editable && <td className="no-print" />}</tr></tfoot>
    </table>
  </div>;
}

function Receipt({ state, episode, bill, payment, selected }) {
  return <section className={'receipt print-only' + (selected ? ' selected' : '')} aria-hidden={!selected}>
    <h2>{state.settings.facilityName} · Bukti pembayaran</h2>
    <Details items={[
      ['Nomor bukti', payment.id], ['Pasien', episode.name + ' · ' + episode.rm], ['Episode', episode.id + ' · ' + episode.registration],
      ['Tanggal', date(payment.at)], ['Jumlah dibayar', rupiah(payment.amount)], ['Cara bayar', payment.method], ['Kasir', person(state, payment.author)],
      ['Total tagihan', rupiah(bill.total)], ['Sisa setelah pembayaran', rupiah(bill.remaining)],
    ]} />
    <p className="form-note">Dokumen demo dengan data sintetis.</p>
  </section>;
}

function BillDetail({ state, episode }) {
  const bill = episode.bill;
  const cashier = state.user.role === 'cashier';
  const closed = episode.status === 'closed';
  const [printing, setPrinting] = useState(null);
  useEffect(() => {
    if (!printing) return undefined;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done, { once: true });
    const timer = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('afterprint', done);
    };
  }, [printing]);
  const editable = cashier && closed && bill.status !== 'final';
  const actions = [];
  if (cashier && closed && bill.status === 'draft') actions.push(<ActionButton key="verify" action="billVerify" label="Verifikasi tagihan" icon="check" variant="primary" data={{ episode: episode.id }} disabled={bill.needsConfig.length > 0} />);
  if (cashier && bill.status === 'verified') actions.push(<ActionButton key="final" action="billFinalize" label="Finalisasi" icon="check" variant="primary" data={{ episode: episode.id }} />);
  if (cashier && bill.status === 'final' && bill.remaining > 0) actions.push(<ActionButton key="pay" action="billPay" label="Catat pembayaran" icon="bill" variant="primary" data={{ episode: episode.id }} />);
  if (cashier && closed) actions.push(<ActionButton key="send" action="billing" label={episode.billing ? 'Kirim ulang ke kasir simulasi' : 'Kirim ke kasir simulasi'} icon="swap" data={{ episode: episode.id }} />);
  const coverage = bill.coverage.defined ? rupiah(bill.coverage.amount) : 'Belum ditetapkan';
  return <div className={'bill-detail' + (printing && printing !== 'detail' ? ' print-receipt' : '')}>
    <a className="back-link no-print" href="#billing"><Icon name="back" />Kembali ke daftar kasir</a>
    <div className="bill-sheet">
      <div className="patient-header">
        <div className="patient-identity"><span className="avatar large">{episode.name.split(' ').map(word => word[0]).slice(0, 2).join('')}</span>
          <div><div className="identity-title"><h1>Rincian biaya · {episode.name}</h1></div>
            <p>{[episode.rm, episode.id, episode.registration, 'Penjamin ' + episode.payer].join(' · ')}</p></div></div>
        <div className="button-row no-print">{actions}
          <button className="button outline" type="button" onClick={() => setPrinting('detail')}><Icon name="list" />Cetak rincian</button>
          <a className="button text" href={'#episode/' + episode.id}>Buka episode<Icon name="chevron" /></a>
        </div>
      </div>
      <div className="status-strip" aria-label="Status terpisah">
        <div><span>Status klinis</span><Badge tone={clinicalTone[episode.status]}>{episode.statusLabel}</Badge><small>{episode.exit ? 'Keluar ' + date(episode.exit.at) : 'Masuk ' + date(episode.admittedAt)}</small></div>
        <div><span>Status tagihan</span><Badge tone={billTone[bill.status]}>{bill.statusLabel}</Badge>
          <small>{bill.finalized ? 'Final ' + date(bill.finalized.at) + ' · ' + person(state, bill.finalized.author) : bill.verified ? 'Diverifikasi ' + person(state, bill.verified.author) : closed ? 'Menunggu verifikasi kasir' : 'Nilai berubah sampai keluar aktual'}</small></div>
        <div><span>Pembayaran</span><Badge tone={payTone[bill.paymentLabel]}>{bill.paymentLabel}</Badge><small>Dibayar {rupiah(bill.paid)}</small></div>
        <div><span>Pengiriman simulasi</span><Badge tone={episode.billing?.queued ? 'green' : episode.billing?.error ? 'amber' : 'neutral'}>{episode.billing?.status ?? 'Belum dikirim'}</Badge>
          {episode.billing?.error && <small>{episode.billing.error}</small>}
          {episode.billing?.queued && <small>Terakhir dikirim {date(episode.billing.at)}</small>}</div>
      </div>
      {bill.estimate && <p className="banner warning" role="note"><Icon name="clock" /><span><strong>Estimasi berjalan.</strong> Pasien masih dirawat; biaya kamar dihitung sampai saat ini dan akan bertambah per blok 24 jam sampai keluar aktual.</span></p>}
      {bill.needsConfig.length > 0 && <div className="banner warning" role="alert"><Icon name="alert" /><span>
        <strong>{bill.needsConfig.length} item belum memiliki tarif aktif.</strong> Atur tarif sebelum verifikasi dan finalisasi: {[...new Set(bill.needsConfig.map(line => line.name + ' (' + (line.code ?? 'tanpa kode') + ')'))].join(', ')}.
        {state.user.role === 'admin' && <> <a href="#tariffs">Buka master tarif</a>.</>}
      </span></div>}
      <Panel title="Rincian per kategori" subtitle={'Setiap baris menunjuk kejadian sumbernya. Harga satuan dibekukan saat transaksi terjadi. ' + bill.lines.length + ' baris.'}>
        <LinesTable state={state} episode={episode} bill={bill} editable={editable} />
      </Panel>
      <div className="dashboard-columns">
        <Panel title="Penjamin dan pembayaran" subtitle={bill.coverage.label}>
          <Details items={[
            ['Penjamin', episode.payer], ['Total episode', rupiah(bill.total)], ['Nilai tanggungan', coverage],
            ['Ditagihkan', rupiah(bill.due) + (bill.coverage.defined ? '' : ' (sementara, tanggungan belum ditetapkan)')], ['Sudah dibayar', rupiah(bill.paid)], ['Sisa', rupiah(bill.remaining)],
          ]} />
          <DataTable label="Riwayat pembayaran" headers={['Nomor bukti', 'Tanggal', 'Cara', 'Jumlah', 'Aksi']} empty="Belum ada pembayaran."
            rows={bill.payments.map(payment => ({ key: payment.id, cells: [payment.id, date(payment.at), payment.method, rupiah(payment.amount),
              <button className="button text no-print" type="button" onClick={() => setPrinting(payment.id)}>Cetak bukti</button>] }))} />
        </Panel>
        <Panel title="Jejak tagihan" subtitle="Verifikasi, koreksi, finalisasi, dan pembayaran.">
          {bill.history.length ? <ol className="timeline">{[...bill.history].reverse().map((item, index) =>
            <li key={index}><strong>{item.text}</strong><small>{person(state, item.author)} · {date(item.at)}</small></li>)}</ol>
            : <Empty>Belum ada perubahan status tagihan.</Empty>}
        </Panel>
      </div>
      {episode.visitCharges && <Panel title={'Biaya kunjungan asal ' + episode.visitCharges.visit + ' · ' + episode.visitCharges.unit}
        subtitle="Dibukukan pada kunjungan Poli/IGD dan tidak dihitung ulang pada tagihan rawat inap ini.">
        <DataTable label="Biaya kunjungan asal" headers={['Tanggal', 'Item', 'Qty', 'Harga satuan', 'Subtotal']} empty="Tidak ada biaya yang dibukukan pada kunjungan asal."
          rows={episode.visitCharges.lines.map(line => ({ key: line.key, cells: [date(line.at), line.name, line.qty + ' ' + line.unit, rupiah(line.unitPrice), rupiah(line.subtotal)] }))} />
      </Panel>}
    </div>
    {bill.payments.map(payment => <Receipt key={payment.id} state={state} episode={episode} bill={bill} payment={payment} selected={printing === payment.id} />)}
  </div>;
}

export function BillingPage({ state, id, filter, onFilter }) {
  const episode = state.episodes.find(item => item.id === id && item.bill);
  if (episode) return <BillDetail state={state} episode={episode} />;
  const query = (filter.query ?? '').trim().toLowerCase();
  const scope = filter.scope ?? 'queue';
  const all = state.episodes.filter(item => item.bill && item.status === 'closed' && (scope === 'all_closed' || item.bill.inQueue));
  const rows = all.filter(item => (!filter.status || item.bill.status === filter.status) &&
    (!query || [item.name, item.rm, item.id, item.registration, item.bill.billNumber, item.bill.queueNumber].some(value => value?.toLowerCase().includes(query))))
    .sort((a, b) => Number(b.status === 'closed') - Number(a.status === 'closed') || Date.parse(b.exit?.at ?? b.admittedAt) - Date.parse(a.exit?.at ?? a.admittedAt));
  const count = status => all.filter(item => item.bill.status === status).length;
  const unpaid = all.filter(item => item.bill.status === 'final' && item.bill.remaining > 0).length;
  return <>
    <Heading title="Kasir rawat inap" description="Antrean tagihan rawat inap yang telah diproses pulang dan diteruskan ke kasir." />
    <section className="followups" aria-label="Ringkasan tagihan">
      {[['draft', 'Draf menunggu verifikasi', count('draft'), 'Siap diverifikasi kasir'], ['verified', 'Terverifikasi', count('verified'), 'Siap difinalisasi'],
        ['final', 'Final belum lunas', unpaid, 'Menunggu pembayaran']].map(([status, label, value, hint]) =>
        <button key={status} type="button" className={'followup' + (filter.status === status ? ' selected' : '')} aria-pressed={filter.status === status}
          onClick={() => onFilter('status', filter.status === status ? '' : status)}>
          <span className="followup-label"><Icon name="bill" />{label}</span><strong>{value}</strong><small>{hint}</small>
        </button>)}
    </section>
    <section className="panel">
      <div className="filters">
        <label className="search-field"><span>Cari pasien</span><span className="input-icon"><Icon name="search" />
          <input type="search" value={filter.query ?? ''} onChange={event => onFilter('query', event.target.value)} placeholder="Nama, RM, episode, atau nomor tagihan" /></span></label>
        <label><span>Cakupan antrean</span><select value={scope} onChange={event => onFilter('scope', event.target.value)}>
          <option value="queue">Antrean Kasir (terkirim)</option><option value="all_closed">Semua episode pulang</option></select></label>
        <label><span>Status tagihan</span><select value={filter.status ?? ''} onChange={event => onFilter('status', event.target.value)}>
          {filters.filter(([v]) => v !== 'estimate').map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <p className="result-count" role="status">{rows.length} tagihan dalam daftar</p>
      <DataTable label="Daftar tagihan episode" className="patient-table" headers={['Pasien / RM', 'Tagihan / Antrean', 'Status klinis', 'Tagihan', 'Pembayaran', 'Total', 'Aksi']}
        empty="Tidak ada tagihan yang cocok dalam antrean kasir."
        rows={rows.map(item => ({ key: item.id, cells: [
          <Patient name={item.name} rm={item.rm} href={'billing/' + item.id} />,
          <><strong>{item.bill.billNumber}</strong><small>{[item.id, item.bill.queueNumber ?? 'Belum masuk antrean', item.payer].filter(Boolean).join(' · ')}</small></>,
          <><Badge tone={clinicalTone[item.status]}>{item.statusLabel}</Badge><small>{item.exit ? 'Keluar ' + date(item.exit.at) : 'Masuk ' + date(item.admittedAt)}</small></>,
          <><Badge tone={billTone[item.bill.status]}>{item.bill.statusLabel}</Badge>{item.bill.needsConfig.length > 0 && <small className="warn-text">{item.bill.needsConfig.length} item perlu tarif</small>}</>,
          <Badge tone={payTone[item.bill.paymentLabel]}>{item.bill.paymentLabel}</Badge>,
          <strong className="num">{rupiah(item.bill.total)}</strong>,
          <LinkButton href={'billing/' + item.id} label="Lihat rincian" />,
        ] }))} />
    </section>
  </>;
}
