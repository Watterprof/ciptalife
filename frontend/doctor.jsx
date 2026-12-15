import React from 'react';
import { birthDate, date, elapsed, openTask, person, rupiah, when, wibDay } from '../public/ui.js';
import { orderList, visitTone } from '../public/views.js';
import { roomTypeLabels } from '../src/room-types.js';
import { ActionButton, Badge, DataTable, Details, Empty, Heading, LinkButton, Panel, Patient, Tabs } from './common.jsx';
import { Icon, Template } from './template.jsx';

const examPhases = ['exam', 'examining', 'awaitingResult', 'newResult'];
// Kunjungan yang sudah diputuskan rawat inap tampil setelah antrean pemeriksaan.
const order = visit => (examPhases.includes(visit.phase) ? examPhases.indexOf(visit.phase) : examPhases.length);
export const unitOf = visit => visit.poli || 'IGD';
export const servedUnits = (state, doctor) => Object.entries(state.unitDoctors).filter(([, ids]) => ids.includes(doctor)).map(([unit]) => unit);

function ExamQueue({ state, filter, onFilter }) {
  const doctor = state.user.role === 'doctor';
  const mine = doctor ? servedUnits(state, state.user.id) : Object.keys(state.unitDoctors);
  const unit = filter.unit ?? '';
  const scope = filter.scope ?? 'open';
  const today = wibDay(state.now);
  const rows = state.visits.filter(visit => (doctor ? visit.serves : true) && (!unit || unitOf(visit) === unit) &&
    (scope === 'open' ? examPhases.includes(visit.phase) || (visit.phase === 'inpatient' && !visit.episode) : wibDay(visit.at) === today))
    .sort((a, b) => order(a) - order(b) || Date.parse(a.at) - Date.parse(b.at));
  return <>
    <div className="filters top-filters">
      <label><span>Unit</span><select value={unit} onChange={event => onFilter('unit', event.target.value)}>
        <option value="">{doctor ? 'Semua unit saya' : 'Semua unit'}</option>{mine.map(name => <option key={name}>{name}</option>)}</select></label>
      <label><span>Tampilkan</span><select value={scope} onChange={event => onFilter('scope', event.target.value)}>
        <option value="open">Antrean aktif dan perlu tindak lanjut</option><option value="today">Semua kunjungan hari ini</option></select></label>
      <p className="form-note">{doctor ? 'Penugasan unit: ' + mine.join(', ') + '. Kunjungan yang sudah Anda periksa tetap tampil di sini.' : 'Tampilan admin hanya baca; aksi pemeriksaan oleh dokter penugasan.'}</p>
    </div>
    <Panel title="Antrean pemeriksaan Poli/IGD" subtitle={rows.length + ' kunjungan · urut menurut tahap lalu waktu daftar'}>
      <DataTable label="Antrean pemeriksaan" className="patient-table" headers={['Pasien / RM', 'Unit / Waktu', 'Keluhan', 'Status', 'Dokter', 'Aksi']}
        empty="Tidak ada pasien di antrean ini. Kunjungan baru dari loket muncul di sini sesuai unit penugasan."
        rows={rows.map(visit => ({ key: visit.id, cells: [
          <Patient name={visit.name} rm={visit.rm} meta={visit.gender + ' · lahir ' + birthDate(visit.birth)} href={'visit/' + visit.id} />,
          <><strong>{unitOf(visit)}</strong><small>{visit.id} · {when(visit.at, state.now)} · menunggu {elapsed(visit.at, state.now)}</small></>,
          visit.reason,
          <Badge tone={visitTone[visit.phase]}>{visit.statusLabel}</Badge>,
          visit.doctor ? person(state, visit.doctor) : 'Belum diperiksa',
          <LinkButton href={'visit/' + visit.id} label={visit.phase === 'exam' && visit.serves ? 'Periksa' : 'Buka'} />,
        ] }))} />
    </Panel>
  </>;
}

function WardList({ state }) {
  const today = wibDay(state.now);
  const doctor = state.user.role === 'doctor';
  const rows = state.episodes.filter(episode => episode.status !== 'closed' && episode.details);
  return <Panel title={doctor ? 'Pasien rawat inap tanggung jawab saya' : 'Semua pasien rawat inap'}
    subtitle={doctor ? rows.length + ' episode aktif dengan Anda sebagai anggota tim dokter.' : rows.length + ' episode aktif. Tampilan admin hanya baca; visite dicatat dokter penugasan.'}>
    <DataTable label="Pasien rawat inap" className="patient-table" headers={['Pasien / Bed', 'Diagnosis', 'Visite terakhir', 'Hasil baru', 'Instruksi terbuka', 'Aksi']}
      empty="Tidak ada pasien rawat inap dalam tanggung jawab Anda."
      rows={rows.map(episode => {
        const visits = episode.notes.filter(note => note.type === 'visit').sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
        const fresh = episode.orders.filter(order => order.result && !order.review);
        const open = episode.tasks.filter(openTask);
        const visitedToday = visits[0] && wibDay(visits[0].at) === today;
        return { key: episode.id, cells: [
          <Patient name={episode.name} rm={episode.rm} meta={(episode.bed ?? 'Menunggu bed') + ' · ' + episode.statusLabel} href={'episode/' + episode.id} />,
          episode.diagnosis || <span className="muted">Belum tercatat</span>,
          visits[0] ? <>{person(state, visits[0].author)}<small>{when(visits[0].at, state.now)}</small>{!visitedToday && <small className="warn-text">Belum visite hari ini</small>}</> : <Badge tone="amber">Belum visite</Badge>,
          fresh.length ? <Badge tone="blue">{fresh.length} belum ditinjau</Badge> : '—',
          open.length ? open.length + ' tugas' + (open.some(task => task.status === 'Ditunda') ? ' (ada ditunda)' : '') : '—',
          <div className="button-row">
            {doctor && episode.status !== 'waiting' && <ActionButton action="note" label="Catat visite" variant="text" data={{ episode: episode.id }} />}
            <LinkButton href={'episode/' + episode.id} label="Buka" />
          </div>,
        ] };
      })} />
  </Panel>;
}

export function DoctorWorkspace({ state, tab, filter, onFilter }) {
  if (!['doctor', 'admin'].includes(state.user.role)) return null;
  const active = tab === 'ward' ? 'doctor/ward' : 'doctor/exam';
  const queue = state.visits.filter(visit => (state.user.role !== 'doctor' || visit.serves) && examPhases.includes(visit.phase)).length;
  const ward = state.episodes.filter(episode => episode.status !== 'closed' && episode.details).length;
  return <>
    <Heading title="Ruang kerja dokter" description="Pemeriksaan Poli/IGD dan pasien rawat inap dalam satu ruang kerja. Keputusan rawat inap membuka admisi bagi petugas berwenang." />
    <Tabs label="Ruang kerja dokter" active={active} tabs={[['doctor/exam', 'Pemeriksaan Poli/IGD', queue], ['doctor/ward', 'Rawat Inap', ward]]} />
    {active === 'doctor/ward' ? <WardList state={state} /> : <ExamQueue state={state} filter={filter} onFilter={onFilter} />}
  </>;
}

function OrderRecord({ state, visit, order, doctor }) {
  return <article className="record">
    <div className="record-title"><div><strong>{order.text}</strong><small>{order.type === 'radiology' ? 'Radiologi' : 'Laboratorium'} · {order.id} · {person(state, order.author)} · {date(order.at)}</small></div>
      <Badge tone={order.result ? (order.review ? 'green' : 'blue') : 'amber'}>{order.result ? (order.review ? 'Sudah ditinjau' : 'Hasil baru') : 'Menunggu hasil'}</Badge></div>
    {order.result ? <p><strong>Hasil:</strong> {order.result.text}<small>{person(state, order.result.author)} · {date(order.result.at)}</small></p> : <p className="muted">Hasil belum tersedia.</p>}
    {order.review && <p><strong>Tinjauan:</strong> {order.review.text}<small>{person(state, order.review.author)} · {date(order.review.at)}</small></p>}
    <div className="button-row">
      {doctor && order.result && !order.review && <ActionButton action="reviewResult" label="Tinjau hasil" icon="check" data={{ visit: visit.id, item: order.id }} />}
      {state.user.role === order.type && !order.result && <ActionButton action="result" label="Catat hasil" icon="plus" data={{ visit: visit.id, item: order.id }} />}
    </div>
  </article>;
}

export function VisitDetail({ state, id }) {
  const found = state.visits.find(item => item.id === id);
  const visit = found && { notes: [], orders: [], actions: [], charges: [], ...found };
  if (!visit) return <><Heading title="Kunjungan tidak tersedia" description="Pilih kunjungan yang berada dalam cakupan akun Anda." /><Empty>Tidak ada kunjungan untuk ditampilkan.</Empty></>;
  const doctor = state.user.role === 'doctor' && visit.serves;
  const open = ['exam', 'examining'].includes(visit.status);
  const admission = ['loket', 'admin'].includes(state.user.role) && !visit.episode && visit.status !== 'referred';
  const actions = [];
  if (doctor && open) actions.push(<ActionButton key="exam" action="visitExam" label="Catat pemeriksaan" icon="plus" variant="primary" data={{ visit: visit.id }} />,
    <ActionButton key="order" action="visitOrder" label="Order penunjang" icon="flask" data={{ visit: visit.id }} />,
    <ActionButton key="action" action="visitAction" label="Catat tindakan" icon="plus" data={{ visit: visit.id }} />);
  if (doctor && !visit.episode) actions.push(<ActionButton key="decision" action="visitDecision" label={visit.decision ? 'Ubah keputusan' : 'Tetapkan keputusan'} icon="check" variant={open ? 'outline' : 'primary'} data={{ visit: visit.id }} />);
  if (admission) actions.push(<ActionButton key="admit" action="admit" label="Daftarkan Rawat Inap" icon="arrow" variant="primary" data={{ visit: visit.id, rm: visit.rm }} />);
  if (visit.episode && state.episodes.some(episode => episode.id === visit.episode)) actions.push(<a key="episode" className="button outline" href={'#episode/' + visit.episode}>Buka episode {visit.episode}<Icon name="chevron" /></a>);
  const total = (visit.charges ?? []).reduce((sum, line) => sum + (line.subtotal ?? 0), 0);
  const exams = visit.orders.filter(order => order.type !== 'medication');
  const hasPrescription = visit.orders.some(order => order.type === 'medication');
  return <>
    <a className="back-link" href={state.user.role === 'doctor' ? '#doctor/exam' : '#visits'}><Icon name="back" />Kembali ke antrean</a>
    <div className="patient-header">
      <div className="patient-identity"><span className="avatar large">{visit.name.split(' ').map(word => word[0]).slice(0, 2).join('')}</span>
        <div><div className="identity-title"><h1>{visit.name}</h1><Badge tone={visitTone[visit.phase]}>{visit.statusLabel}</Badge></div>
          <p>{[visit.rm, visit.id, visit.gender, 'lahir ' + birthDate(visit.birth), unitOf(visit), visit.payer].filter(Boolean).join(' · ')}</p></div></div>
      <div className="button-row">{actions}</div>
    </div>
    {state.user.role === 'doctor' && !visit.serves && <p className="banner warning" role="note"><Icon name="alert" /><span>Kunjungan {unitOf(visit)} berada di luar unit penugasan Anda. Data dapat dibaca; pencatatan dilakukan dokter unit tersebut.</span></p>}
    <div className="dashboard-columns">
      <Panel title="Kunjungan" subtitle={'Didaftarkan ' + date(visit.at)}>
        <Details items={[['Keluhan', visit.reason], ['Tujuan', unitOf(visit)], ['Penjamin', visit.payer], ['Dokter pemeriksa', visit.doctor ? person(state, visit.doctor) : 'Belum diperiksa']]} />
      </Panel>
      <Panel title="Keputusan dokter" subtitle={visit.decision ? person(state, visit.decision.author) + ' · ' + date(visit.decision.at) + (visit.revisions > 1 ? ' · ' + visit.revisions + ' versi' : '') : 'Belum ada keputusan'}>
        {visit.decision ? <Details items={[['Keputusan', visit.decision.outcome], ['Alasan', visit.decision.text],
          ...(visit.decision.outcome === 'Rawat Inap' ? [['Rekomendasi ruang', roomTypeLabels[visit.decision.roomRecommendation] ?? 'Belum dicatat']] : []),
          ...(visit.referral ? [['Tujuan rujukan', visit.referral.destination], ['Kondisi saat dirujuk', visit.referral.condition], ['Serah terima', visit.referral.handover]] : []),
          ...(visit.episode ? [['Episode rawat inap', visit.episode]] : [])]} />
          : <Empty>Dokter mencatat pemeriksaan lalu menetapkan lanjut pelayanan, rujuk, atau rawat inap.</Empty>}
      </Panel>
    </div>
    <Panel title="Pemeriksaan" subtitle="Catatan dokter pada kunjungan ini.">
      {visit.notes.length ? <div className="record-list">{visit.notes.map(note => <article key={note.id} className="record">
        <div><strong>Diagnosis kerja: {note.diagnosis}</strong><small>{person(state, note.author)} · {date(note.at)}</small></div>
        <p>{note.text}</p>{note.plan && <p><strong>Rencana:</strong> {note.plan}</p>}
      </article>)}</div> : <Empty>{['doctor', 'nurse'].includes(state.user.role) ? 'Belum ada catatan pemeriksaan.' : 'Catatan pemeriksaan dapat dibaca tenaga kesehatan.'}</Empty>}
    </Panel>
    <Panel title="Pemeriksaan penunjang" subtitle="Hasil kembali ke kunjungan pemesan.">
      {exams.length ? <div className="record-list">{exams.map(order => <OrderRecord key={order.id} state={state} visit={visit} order={order} doctor={doctor} />)}</div>
        : <Empty>Belum ada order penunjang.</Empty>}
    </Panel>
    {hasPrescription && <Panel title="Resep obat" subtitle="Status verifikasi dan penyerahan oleh Farmasi.">
      <Template html={orderList(state, visit, 'medication', 'visit')} />
    </Panel>}
    {(visit.actions.length > 0 || (visit.charges ?? []).length > 0) && <Panel title="Tindakan dan biaya kunjungan" subtitle={'Dibukukan pada kunjungan ' + visit.id + ', terpisah dari tagihan rawat inap.' + (visit.charges?.length ? ' Total ' + rupiah(total) + '.' : '')}>
      <DataTable label="Tindakan kunjungan" headers={['Item', 'Jumlah', 'Waktu', 'Petugas / sumber', 'Subtotal']}
        rows={(visit.charges?.length ? visit.charges.map(line => ({ key: line.key, cells: [line.name, line.qty + ' ' + line.unit, date(line.at), line.source.type, rupiah(line.subtotal)] }))
          : visit.actions.map(action => ({ key: action.id, cells: [state.items.find(item => item.id === action.service)?.name ?? action.service, action.qty, date(action.at), person(state, action.author), '—'] })))} />
    </Panel>}
  </>;
}
