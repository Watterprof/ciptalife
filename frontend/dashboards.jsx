import React from 'react';
import { birthDate, clock, counts, date, elapsed, fullDate, number, openTask, person, rupiah, when, wibDay } from '../public/ui.js';
import { visitTone } from '../public/views.js';
import { ActionButton, Badge, DataTable, Empty, Heading, LinkButton, Panel, Patient } from './common.jsx';
import { servedUnits, unitOf } from './doctor.jsx';
import { Icon } from './template.jsx';

// Definisi indikator Dasbor Pemeriksaan. Setiap angka dihitung dari kunjungan pada tanggal dan cakupan yang dipilih.
const indicators = [
  ['queue', 'Antrean hari ini', 'Semua kunjungan terdaftar pada tanggal terpilih', () => true],
  ['waiting', 'Menunggu pemeriksaan', 'Belum ada catatan pemeriksaan dokter', visit => visit.phase === 'exam'],
  ['examining', 'Sedang diperiksa', 'Sudah diperiksa, belum ada keputusan, tanpa order yang menunggu', visit => visit.phase === 'examining'],
  ['awaiting', 'Menunggu hasil', 'Ada order penunjang yang belum berhasil', visit => visit.phase === 'awaitingResult'],
  ['fresh', 'Hasil baru belum ditinjau', 'Hasil tersedia tetapi belum ditinjau dokter', visit => visit.phase === 'newResult'],
  ['done', 'Selesai diperiksa', 'Keputusan lanjut pelayanan rawat jalan/selesai', visit => visit.phase === 'done'],
  ['inpatient', 'Keputusan rawat inap', 'Keputusan rawat inap, termasuk yang sudah diadmisi', visit => ['inpatient', 'admitted'].includes(visit.phase)],
  ['referred', 'Rujukan', 'Keputusan rujuk ke rumah sakit', visit => visit.phase === 'referred'],
];

export function ExamDashboard({ state, filter, onFilter }) {
  const doctorRole = state.user.role === 'doctor';
  const day = filter.date ?? wibDay(state.now);
  const units = doctorRole ? servedUnits(state, state.user.id) : Object.keys(state.unitDoctors);
  const doctors = state.users.filter(user => user.role === 'doctor' && (!doctorRole || user.id === state.user.id));
  const doctor = doctorRole ? state.user.id : filter.doctor ?? '';
  const unit = filter.unit ?? '';
  const scoped = state.visits.filter(visit => wibDay(visit.at) === day && (!unit || unitOf(visit) === unit) &&
    (!doctor || visit.doctor === doctor || (!visit.doctor && state.unitDoctors[unitOf(visit)]?.includes(doctor))) && (!doctorRole || visit.serves));
  const selected = indicators.find(([id]) => id === (filter.indicator ?? 'queue')) ?? indicators[0];
  const list = scoped.filter(selected[3]).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const byUnit = units.map(name => [name, scoped.filter(visit => unitOf(visit) === name).length]);
  return <>
    <Heading title="Dasbor pemeriksaan" description={'Kunjungan Poli/IGD pada ' + fullDate(day + 'T12:00:00+07:00') + '. Diperbarui pukul ' + clock(state.now) + '. Pilih indikator untuk melihat kunjungan penyusunnya.'}>
      <ActionButton action="refresh" label="Perbarui" icon="refresh" />
    </Heading>
    <div className="filters top-filters">
      <label><span>Tanggal</span><input type="date" value={day} onChange={event => onFilter('date', event.target.value)} /></label>
      <label><span>Unit</span><select value={unit} onChange={event => onFilter('unit', event.target.value)}>
        <option value="">{doctorRole ? 'Semua unit saya' : 'Semua unit'}</option>{units.map(name => <option key={name}>{name}</option>)}</select></label>
      <label><span>Dokter</span><select value={doctor} disabled={doctorRole} onChange={event => onFilter('doctor', event.target.value)}>
        {!doctorRole && <option value="">Semua dokter</option>}{doctors.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}</select></label>
    </div>
    <section className="indicator-grid" aria-label="Indikator pemeriksaan">
      {indicators.map(([id, label, hint, rule]) => {
        const value = scoped.filter(rule).length;
        return <button key={id} type="button" className={'indicator' + (selected[0] === id ? ' selected' : '')} aria-pressed={selected[0] === id} onClick={() => onFilter('indicator', id)}>
          <span>{label}</span><strong>{value}</strong><small>{hint}</small>
        </button>;
      })}
    </section>
    <p className="unit-strip" aria-label="Antrean per unit">{byUnit.map(([name, value]) =>
      <button key={name} type="button" className={'chip' + (unit === name ? ' selected' : '')} aria-pressed={unit === name} onClick={() => onFilter('unit', unit === name ? '' : name)}>{name}: <strong>{value}</strong></button>)}</p>
    <Panel title={selected[1] + ' · ' + list.length + ' kunjungan'} subtitle={selected[2] + '. Angka di atas sama dengan jumlah baris di daftar ini.'}>
      <DataTable label={'Kunjungan: ' + selected[1]} className="patient-table" headers={['Pasien / RM', 'Unit / Waktu', 'Keluhan', 'Status', 'Dokter', 'Aksi']}
        empty="Tidak ada kunjungan untuk indikator, tanggal, dan cakupan ini."
        rows={list.map(visit => ({ key: visit.id, cells: [
          <Patient name={visit.name} rm={visit.rm} meta={'lahir ' + birthDate(visit.birth)} href={'visit/' + visit.id} />,
          <><strong>{unitOf(visit)}</strong><small>{visit.id} · {clock(visit.at)}</small></>,
          visit.reason, <Badge tone={visitTone[visit.phase]}>{visit.statusLabel}</Badge>,
          visit.doctor ? person(state, visit.doctor) : '—', <LinkButton href={'visit/' + visit.id} label="Buka" />,
        ] }))} />
    </Panel>
  </>;
}

const segments = [['occupied', 'terisi'], ['ready', 'siap'], ['cleaning', 'pembersihan'], ['inactive', 'nonaktif']];

function Capacity({ state }) {
  return <ul className="room-rows">{state.rooms.map(room => {
    const stats = counts(state.beds.filter(bed => bed.room === room.id));
    const operational = stats.total - stats.inactive;
    const summary = segments.map(([key, label]) => stats[key] + ' ' + label).join(' · ');
    return <li key={room.id}><a className="room-row" href={'#beds/' + room.id} aria-label={room.name + ', ' + summary}>
      <span className="room-name"><strong>{room.name}</strong><small>{room.className} · Blok {room.block} · Lantai {room.floor}</small></span>
      <span className="room-capacity"><span className="capacity-bar" aria-hidden="true">{segments.flatMap(([key]) => Array.from({ length: stats[key] }, (_, index) => <i key={key + index} className={'seg ' + key} />))}</span><small>{summary}</small></span>
      <span className="room-availability">{operational === 0 ? <Badge>Tanpa kapasitas</Badge> : stats.ready === 0 ? <Badge tone="amber">Penuh</Badge> : <><strong>{stats.ready}</strong><small>siap</small></>}</span>
      <Icon name="chevron" />
    </a></li>;
  })}</ul>;
}

function percent(value) {
  return value === null || value === undefined ? 'Belum tersedia' : number(value) + '%';
}

function Indicators({ state, stats }) {
  const operational = stats.total - stats.inactive;
  const occupancy = state.indicators?.occupancy ?? { percent: operational ? stats.occupied / operational * 100 : null, occupied: stats.occupied, operational };
  return <section className="indicator-grid compact" aria-label="Indikator rawat inap">
    <div className="indicator static"><span>Keterisian bed saat ini</span><strong>{percent(occupancy.percent)}</strong>
      <small>{occupancy.occupied} dari {occupancy.operational} bed operasional, snapshot {clock(state.now)}. Bukan BOR periode.</small></div>
    {state.indicators ? state.indicators.bor.map(bor => <div key={bor.days} className="indicator static"><span>BOR {bor.days} hari terakhir</span><strong>{percent(bor.percent)}</strong>
      <small>{bor.percent === null ? bor.reason : number(bor.occupiedHours, 0) + ' jam huni / ' + number(bor.denominator, 0) + ' jam bed operasional.'}</small></div>)
      : <div className="indicator static"><span>BOR periode</span><strong>—</strong><small>Tersedia untuk pengelola dan admin di Laporan BOR.</small></div>}
  </section>;
}

function waitingRows(state) {
  return state.episodes.filter(episode => episode.status === 'waiting').sort((a, b) => Date.parse(a.admittedAt) - Date.parse(b.admittedAt));
}

function ManagerWork({ state }) {
  const waiting = waitingRows(state);
  const cleaning = state.beds.filter(bed => bed.status === 'cleaning');
  const full = state.rooms.filter(room => !state.beds.some(bed => bed.room === room.id && bed.status === 'ready'));
  const planned = state.episodes.filter(episode => episode.status === 'plan');
  const config = state.episodes.filter(episode => episode.bill?.needsConfig.length);
  return <Panel title="Kapasitas dan hambatan" subtitle="Hal yang menahan alur pasien hari ini.">
    <ul className="work-list">
      <li><strong>{waiting.length} pasien menunggu bed</strong><small>{waiting.length ? waiting.map(episode => episode.name + ' (' + elapsed(episode.admittedAt, state.now) + ', tujuan ' + episode.roomName + ')').join(', ') : 'Tidak ada'}</small></li>
      <li><strong>{cleaning.length} bed menunggu konfirmasi bersih</strong><small>{cleaning.map(bed => bed.id).join(', ') || 'Tidak ada'}</small></li>
      <li><strong>{full.length} ruang tanpa bed siap</strong><small>{full.map(room => room.name).join(', ') || 'Semua ruang punya bed siap'}</small></li>
      <li><strong>{planned.length} rencana keluar belum keluar aktual</strong><small>{planned.map(episode => episode.name + ' · ' + episode.plan?.outcome).join(', ') || 'Tidak ada'}</small></li>
      {state.user.role === 'admin' && <li><strong>{config.length} tagihan dengan item tanpa tarif</strong><small>{config.map(episode => episode.id).join(', ') || 'Semua item bertarif'} · <a href="#tariffs">Master tarif</a></small></li>}
    </ul>
  </Panel>;
}

function NurseWork({ state }) {
  const live = state.episodes.filter(episode => ['care', 'plan'].includes(episode.status));
  const tasks = live.flatMap(episode => episode.tasks.filter(openTask).map(task => ({ episode, task }))).sort((a, b) => Date.parse(a.task.due) - Date.parse(b.task.due));
  const sum = rows => (rows ?? []).reduce((total, row) => total + row.qty, 0);
  const effective = row => row.corrections?.at(-1) ?? row;
  const meds = live.flatMap(episode => episode.orders.filter(order => order.type === 'medication' && order.purpose === 'Selama dirawat' && !order.stop).map(order => {
    const net = sum(order.dispensings) - sum(order.returns);
    const given = (order.administrations ?? []).reduce((total, row) => total + (effective(row).status === 'Diberikan' ? effective(row).qty ?? 0 : 0), 0);
    const last = [...(order.administrations ?? [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    return { episode, order, net, given, last };
  }));
  const handovers = live.filter(episode => episode.handovers.some(item => item.recipient === state.user.id && !item.accepted));
  return <>
    <Panel title="Tugas shift" subtitle={tasks.length + ' instruksi terbuka atau ditunda; yang lewat jadwal di atas.'} action={<LinkButton href="nurse" label="Stasiun perawat" />}>
      <DataTable label="Tugas shift" headers={['Pasien', 'Instruksi', 'Jadwal', 'Status', 'Aksi']} empty="Tidak ada instruksi terbuka."
        rows={tasks.map(({ episode, task }) => ({ key: task.id, cells: [<Patient name={episode.name} rm={episode.bed} href={'episode/' + episode.id + '/care'} />,
          <>{task.title}{task.reason && <small>{task.reason}</small>}</>,
          <>{when(task.due, state.now)}{Date.parse(task.due) < Date.parse(state.now) && <small className="warn-text">Lewat jadwal {elapsed(task.due, state.now)}</small>}</>,
          <Badge tone="amber">{task.status}</Badge>, <ActionButton action="performTask" label="Catat" variant="text" data={{ episode: episode.id, item: task.id }} />] }))} />
    </Panel>
    <Panel title="eMAR bangsal" subtitle="Resep aktif selama dirawat: diserahkan farmasi, diberikan, dan sisa di bangsal.">
      <DataTable label="eMAR" headers={['Pasien', 'Obat', 'Diserahkan', 'Diberikan', 'Sisa', 'Pemberian terakhir', 'Aksi']} empty="Tidak ada resep aktif."
        rows={meds.map(({ episode, order, net, given, last }) => ({ key: order.id, cells: [<Patient name={episode.name} rm={episode.bed} href={'episode/' + episode.id + '/medication'} />,
          <>{order.text}<small>{order.dose} · {order.schedule}</small></>, net === 0 ? <Badge tone="amber">Belum diserahkan</Badge> : net, given, net - given,
          last ? <>{last.status}<small>{last.slot} · {when(last.at, state.now)}</small></> : '—',
          net - given > 0 ? <ActionButton action="administer" label="Catat pemberian" variant="text" data={{ episode: episode.id, item: order.id }} /> : '—'] }))} />
    </Panel>
    {handovers.length > 0 && <Panel title="Operan menunggu konfirmasi saya" subtitle="Terima operan agar tugas terbuka diteruskan.">
      <ul className="work-list">{handovers.map(episode => <li key={episode.id}><a href={'#episode/' + episode.id + '/care'}>{episode.name} · {episode.bed}</a></li>)}</ul>
    </Panel>}
  </>;
}

function DoctorWork({ state }) {
  const today = wibDay(state.now);
  const mine = state.episodes.filter(episode => ['care', 'plan', 'waiting'].includes(episode.status));
  const notVisited = mine.filter(episode => episode.status !== 'waiting' && !episode.notes.some(note => note.type === 'visit' && wibDay(note.at) === today));
  const fresh = mine.flatMap(episode => episode.orders.filter(order => order.result && !order.review).map(order => ({ episode, order })));
  const attention = mine.flatMap(episode => [
    ...episode.tasks.filter(task => task.status === 'Ditunda').map(task => ({ episode, text: 'Instruksi ditunda: ' + task.title + (task.reason ? ' (' + task.reason + ')' : ''), at: task.history.at(-1)?.at })),
    ...episode.orders.flatMap(order => (order.administrations ?? []).filter(row => ['Tidak diberikan', 'Ditolak', 'Ditunda'].includes(row.status) &&
      Date.parse(state.now) - Date.parse(row.at) < 48 * 3_600_000).map(row => ({ episode, text: order.text + ' ' + row.status.toLowerCase() + ': ' + row.text, at: row.at }))),
  ]).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const visits = state.visits.filter(visit => visit.serves && ['exam', 'examining', 'awaitingResult', 'newResult'].includes(visit.phase));
  return <>
    <Panel title="Pasien tanggung jawab saya" subtitle={mine.length + ' pasien · ' + notVisited.length + ' belum visite hari ini'} action={<LinkButton href="doctor/ward" label="Ruang kerja dokter" />}>
      <DataTable label="Pasien tanggung jawab" headers={['Pasien / Bed', 'Diagnosis', 'Visite hari ini', 'Aksi']} empty="Tidak ada pasien rawat inap dalam tanggung jawab Anda."
        rows={mine.map(episode => ({ key: episode.id, cells: [<Patient name={episode.name} rm={episode.bed ?? 'Menunggu bed'} href={'episode/' + episode.id} />,
          episode.diagnosis || '—', notVisited.includes(episode) ? <Badge tone="amber">Belum</Badge> : episode.status === 'waiting' ? '—' : <Badge tone="green">Sudah</Badge>,
          episode.status !== 'waiting' ? <ActionButton action="note" label="Catat visite" variant="text" data={{ episode: episode.id }} /> : '—'] }))} />
    </Panel>
    <div className="dashboard-columns">
      <Panel title="Hasil baru belum ditinjau" subtitle={fresh.length + ' hasil'}>
        {fresh.length ? <ul className="work-list">{fresh.map(({ episode, order }) => <li key={order.id}><a href={'#episode/' + episode.id + '/lab'}>{episode.name}: {order.text}</a>
          <small>{order.result.text} · {when(order.result.at, state.now)}</small></li>)}</ul> : <Empty icon="check">Semua hasil sudah ditinjau.</Empty>}
      </Panel>
      <Panel title="Perlu perhatian (eskalasi)" subtitle="Dari catatan perawat: instruksi ditunda dan obat tidak diberikan/ditunda 48 jam terakhir. Bukan alert otomatis.">
        {attention.length ? <ul className="work-list">{attention.map((item, index) => <li key={index}><a href={'#episode/' + item.episode.id}>{item.episode.name}</a>
          <small>{item.text}{item.at ? ' · ' + when(item.at, state.now) : ''}</small></li>)}</ul> : <Empty icon="check">Tidak ada catatan yang perlu ditindaklanjuti.</Empty>}
      </Panel>
    </div>
    <Panel title="Kunjungan Poli/IGD menunggu Anda" subtitle={visits.length + ' kunjungan'} action={<LinkButton href="doctor/exam" label="Antrean pemeriksaan" />}>
      {visits.length ? <ul className="work-list">{visits.map(visit => <li key={visit.id}><a href={'#visit/' + visit.id}>{visit.name} · {unitOf(visit)}</a><small>{visit.statusLabel} · {when(visit.at, state.now)}</small></li>)}</ul>
        : <Empty icon="check">Tidak ada kunjungan menunggu.</Empty>}
    </Panel>
  </>;
}

function FrontWork({ state }) {
  const ready = state.visits.filter(visit => visit.status === 'inpatient' && !visit.episode);
  const waiting = waitingRows(state);
  return <Panel title="Admisi" subtitle="Keputusan rawat inap yang belum diadmisi dan pasien yang menunggu bed.">
    <ul className="work-list">
      {ready.map(visit => <li key={visit.id}><a href={'#visit/' + visit.id}>{visit.name} · {visit.id}</a><small>Keputusan rawat inap {when(visit.decision.at, state.now)} · siap diadmisi</small></li>)}
      {waiting.map(episode => <li key={episode.id}><a href={'#episode/' + episode.id}>{episode.name} · {episode.id}</a><small>Menunggu bed {elapsed(episode.admittedAt, state.now)} · tujuan {episode.roomName}</small></li>)}
      {!ready.length && !waiting.length && <li><strong>Tidak ada admisi tertunda.</strong></li>}
    </ul>
  </Panel>;
}

function CashierWork({ state }) {
  const drafts = state.episodes.filter(episode => episode.bill && episode.status === 'closed' && episode.bill.status !== 'final');
  const unpaid = state.episodes.filter(episode => episode.bill?.status === 'final' && episode.bill.remaining > 0);
  return <Panel title="Pekerjaan kasir" subtitle="Tagihan pasien yang sudah keluar.">
    <ul className="work-list">
      {drafts.map(episode => <li key={episode.id}><a href={'#billing/' + episode.id}>{episode.name} · {episode.id}</a><small>{episode.bill.statusLabel} · {rupiah(episode.bill.total)}</small></li>)}
      {unpaid.map(episode => <li key={episode.id}><a href={'#billing/' + episode.id}>{episode.name} · {episode.id}</a><small>Final, sisa {rupiah(episode.bill.remaining)}</small></li>)}
      {!drafts.length && !unpaid.length && <li><strong>Tidak ada tagihan tertunda.</strong></li>}
    </ul>
  </Panel>;
}

export function InpatientDashboard({ state }) {
  const role = state.user.role;
  const stats = counts(state.beds);
  const waiting = waitingRows(state);
  const work = { admin: [ManagerWork, FrontWork], manager: [ManagerWork], nurse: [NurseWork], doctor: [DoctorWork], loket: [FrontWork], cashier: [CashierWork] }[role] ?? [];
  return <>
    <Heading title="Dasbor rawat inap" description={'Status pukul ' + clock(state.now) + ', ' + fullDate(state.now) + '. Daftar kerja di bawah menyesuaikan peran ' + state.roles[role] + '.'}>
      {['admin', 'loket'].includes(role) && <ActionButton action="registerVisit" label="Daftarkan pasien" icon="plus" variant="primary" />}
      <ActionButton action="refresh" label="Perbarui" icon="refresh" />
    </Heading>
    <section className="followups" aria-label="Status bed">
      {[['beds//ready', 'Bed siap dipakai', stats.ready, 'dari ' + (stats.total - stats.inactive) + ' operasional', 'bed', stats.ready ? 'green' : 'amber'],
        ['beds', 'Bed terisi', stats.occupied, 'penempatan aktif', 'users', 'blue'],
        ['beds//cleaning', 'Pembersihan', stats.cleaning, 'belum bisa dipilih', 'broom', stats.cleaning ? 'amber' : 'green'],
        ['beds//inactive', 'Nonaktif', stats.inactive, 'di luar kapasitas', 'alert', 'neutral']].map(([href, label, value, hint, glyph, tone]) =>
        <a key={label} className={'followup ' + tone} href={'#' + href}><span className="followup-label"><Icon name={glyph} />{label}</span><strong>{value}</strong><small>{hint}</small></a>)}
    </section>
    <Indicators state={state} stats={stats} />
    {work.map((Section, index) => <Section key={index} state={state} />)}
    <div className="dashboard-columns">
      <Panel title="Kapasitas per ruang" subtitle="Seluruh fasilitas, satu kotak per bed." action={['admin', 'manager'].includes(role) ? <LinkButton href="report" label="Laporan BOR" /> : null}>
        <p className="legend">{segments.map(([key, label]) => <span key={key}><i className={'seg ' + key} />{label}</span>)}</p>
        <Capacity state={state} />
      </Panel>
      <Panel title="Menunggu penempatan" subtitle="Admisi tersimpan yang belum mendapat bed, terlama di atas.">
        {waiting.length ? <ul className="queue">{waiting.map(episode => <li key={episode.id}><a className="queue-row" href={'#episode/' + episode.id}>
          <span className="avatar small">{episode.name.split(' ').map(word => word[0]).slice(0, 2).join('')}</span>
          <span><strong>{episode.name}</strong><small>{episode.rm} · {episode.source} · tujuan {episode.roomName}</small></span>
          <span className="queue-wait"><strong>{elapsed(episode.admittedAt, state.now)}</strong><small>menunggu</small></span></a></li>)}</ul>
          : <Empty icon="check">Tidak ada pasien menunggu penempatan.</Empty>}
      </Panel>
    </div>
  </>;
}
