import React from 'react';
import { date, noteTypes, number, person, profession, wibDay } from '../public/ui.js';
import { ActionButton, Badge, DataTable, Empty, Panel } from './common.jsx';

const cpptTypes = ['assessmentDoctor', 'assessmentNurse', 'visit', 'cpptDoctor', 'nursing'];
const metrics = ['Tekanan darah', 'Suhu', 'Nadi', 'Respirasi', 'SpO₂', 'Asupan cairan', 'Keluaran urine'];
const byTime = (a, b) => Date.parse(b.at) - Date.parse(a.at) || Date.parse(b.recordedAt) - Date.parse(a.recordedAt);

// Catatan amendemen membentuk rantai: catatan asal → versi berikutnya. Tampilkan satu kartu per rantai dengan versi terbaru di atas.
function chains(notes) {
  const next = new Map(notes.filter(note => note.previous).map(note => [note.previous, note]));
  return notes.filter(note => !note.previous).map(root => {
    const versions = [root];
    while (next.has(versions.at(-1).id)) versions.push(next.get(versions.at(-1).id));
    return { root, latest: versions.at(-1), versions };
  });
}

function inRange(note, from, to) {
  const day = wibDay(note.at);
  return (!from || day >= from) && (!to || day <= to);
}

function DateRange({ filter, onFilter }) {
  return <>
    <label><span>Dari tanggal</span><input type="date" value={filter.from ?? ''} onChange={event => onFilter('from', event.target.value)} /></label>
    <label><span>Sampai tanggal</span><input type="date" value={filter.to ?? ''} onChange={event => onFilter('to', event.target.value)} /></label>
  </>;
}

export function Cppt({ state, episode, filter, onFilter }) {
  const active = ['care', 'plan'].includes(episode.status);
  const all = chains(episode.notes.filter(note => cpptTypes.includes(note.type)));
  const rows = all.filter(({ latest, root }) => (!filter.type || root.type === filter.type) &&
    (!filter.profession || profession(state, root.author) === filter.profession) && inRange(root, filter.from, filter.to))
    .sort((a, b) => byTime(a.root, b.root));
  const legacyObservations = episode.notes.filter(note => note.type === 'observation').length;
  return <Panel title="CPPT" subtitle={'Asesmen, visite, dan catatan perkembangan terintegrasi. ' + rows.length + ' dari ' + all.length + ' catatan.'}
    action={active && ['doctor', 'nurse'].includes(state.user.role) ? <ActionButton action="note" label="Tambah catatan" icon="plus" variant="primary" data={{ episode: episode.id }} /> : null}>
    <div className="filters" role="group" aria-label="Filter CPPT">
      <label><span>Jenis catatan</span><select value={filter.type ?? ''} onChange={event => onFilter('type', event.target.value)}>
        <option value="">Semua jenis</option>{cpptTypes.map(type => <option key={type} value={type}>{noteTypes[type]}</option>)}</select></label>
      <label><span>Profesi</span><select value={filter.profession ?? ''} onChange={event => onFilter('profession', event.target.value)}>
        <option value="">Semua profesi</option><option>Dokter</option><option>Perawat</option></select></label>
      <DateRange filter={filter} onFilter={onFilter} />
    </div>
    {legacyObservations > 0 && <p className="form-note cppt-note">{legacyObservations} pengukuran tanda vital ditampilkan di tab Observasi dengan penulis, waktu, dan versi aslinya.</p>}
    {rows.length ? <div className="record-list">{rows.map(({ root, latest, versions }) => {
      const mine = latest.author === state.user.id && active;
      return <article key={root.id} className="record">
        <div className="record-title"><div><strong>{noteTypes[root.type]}</strong>
          <small>{person(state, root.author)} · {profession(state, root.author)} · waktu pelayanan {date(root.at)} · dicatat {date(root.recordedAt)}</small></div>
          {versions.length > 1 ? <Badge tone="blue">Versi {latest.version}</Badge> : <Badge>Versi 1</Badge>}</div>
        {latest.diagnosis && <p><strong>Diagnosis:</strong> {latest.diagnosis}</p>}
        <p>{latest.text}</p>
        {versions.length > 1 && <details className="history"><summary>Riwayat amendemen ({versions.length - 1})</summary><ol>{[...versions].reverse().map(item =>
          <li key={item.id}><strong>Versi {item.version ?? 1}{item === latest ? ' (berlaku)' : ''}</strong>
            <small>{person(state, item.author)} · {date(item.recordedAt)}{item.reason ? ' · alasan: ' + item.reason : ' · catatan asal'}</small>
            <small>{item.diagnosis ? 'Diagnosis: ' + item.diagnosis + ' · ' : ''}{item.text}</small></li>)}</ol></details>}
        {mine && <ActionButton action="amend" label="Amendemen" variant="text" data={{ episode: episode.id, item: latest.id }} />}
      </article>;
    })}</div> : <Empty>Tidak ada catatan yang cocok dengan filter. Ubah jenis, profesi, atau rentang tanggal.</Empty>}
  </Panel>;
}

function series(rows, metric) {
  if (metric === 'Tekanan darah') {
    return [['Sistolik', rows.map(row => [Date.parse(row.at), row.numeric?.systolic ?? Number(row.value.split('/')[0])])],
      ['Diastolik', rows.map(row => [Date.parse(row.at), row.numeric?.diastolic ?? Number(row.value.split('/')[1])])]];
  }
  return [[metric, rows.map(row => [Date.parse(row.at), row.numeric ?? Number(String(row.value).replace(',', '.'))])]];
}

function TrendChart({ metric, unit, rows }) {
  const data = series([...rows].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)), metric);
  const points = data.flatMap(([, values]) => values);
  if (points.length < 2) return <p className="form-note">Grafik tampil bila ada minimal dua pengukuran {metric.toLowerCase()}.</p>;
  const [w, hgt, pad] = [640, 200, 36];
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const spread = Math.max(...ys) - Math.min(...ys) || 1;
  const [y0, y1] = [Math.min(...ys) - spread * 0.15, Math.max(...ys) + spread * 0.15];
  const px = x => pad + (x - x0) / (x1 - x0 || 1) * (w - pad * 2);
  const py = y => hgt - pad + -(y - y0) / (y1 - y0) * (hgt - pad * 2);
  const ticks = [y0 + (y1 - y0) * 0.1, (y0 + y1) / 2, y1 - (y1 - y0) * 0.1];
  const summary = data.map(([name, values]) => name + ' dari ' + number(values[0][1]) + ' menjadi ' + number(values.at(-1)[1]) + ' ' + unit).join('; ');
  return <figure className="trend">
    <svg viewBox={'0 0 ' + w + ' ' + hgt} role="img" aria-label={'Tren ' + metric + ': ' + summary}>
      {ticks.map(tick => <g key={tick}><line className="grid" x1={pad} x2={w - pad / 2} y1={py(tick)} y2={py(tick)} />
        <text className="axis" x={pad - 6} y={py(tick) + 4} textAnchor="end">{number(tick, 0)}</text></g>)}
      {data.map(([name, values], index) => <g key={name} className={'series s' + index}>
        <polyline points={values.map(([x, y]) => px(x) + ',' + py(y)).join(' ')} />
        {values.map(([x, y]) => <circle key={x} cx={px(x)} cy={py(y)} r="3.5"><title>{name + ' ' + number(y) + ' ' + unit + ' · ' + date(new Date(x).toISOString())}</title></circle>)}
      </g>)}
      <text className="axis" x={pad} y={hgt - 8}>{date(new Date(x0).toISOString())}</text>
      <text className="axis" x={w - pad / 2} y={hgt - 8} textAnchor="end">{date(new Date(x1).toISOString())}</text>
    </svg>
    <figcaption>{data.length > 1 && <span className="legend">{data.map(([name], index) => <span key={name}><i className={'seg series-key s' + index} />{name}</span>)}</span>}
      {summary}. Satuan {unit}. Grafik ilustrasi data tercatat, bukan ambang klinis.</figcaption>
  </figure>;
}

function FluidBalance({ rows }) {
  const days = [...new Set(rows.map(row => wibDay(row.at)))].sort().reverse();
  const total = (day, metric) => rows.filter(row => wibDay(row.at) === day && row.metric === metric).reduce((sum, row) => sum + (row.numeric ?? Number(row.value)), 0);
  return <DataTable label="Keseimbangan cairan harian" headers={['Tanggal', 'Asupan', 'Keluaran urine', 'Keseimbangan']}
    empty="Belum ada pencatatan asupan dan keluaran cairan."
    rows={days.map(day => {
      const hasIn = rows.some(row => wibDay(row.at) === day && row.metric === 'Asupan cairan');
      const hasOut = rows.some(row => wibDay(row.at) === day && row.metric === 'Keluaran urine');
      const balance = total(day, 'Asupan cairan') - total(day, 'Keluaran urine');
      return { key: day, cells: [day, hasIn ? number(total(day, 'Asupan cairan')) + ' mL' : 'Belum tercatat', hasOut ? number(total(day, 'Keluaran urine')) + ' mL' : 'Belum tercatat',
        hasIn && hasOut ? (balance > 0 ? '+' : '') + number(balance) + ' mL' : 'Tidak dihitung (data belum lengkap)'] };
    })} />;
}

export function Observations({ state, episode, filter, onFilter }) {
  const active = ['care', 'plan'].includes(episode.status);
  const current = chains(episode.notes.filter(note => note.type === 'observation')).map(chain => ({ ...chain.latest, amended: chain.versions.length > 1, root: chain.root }));
  const metric = filter.metric ?? '';
  const fluids = metric === 'balance';
  const rows = current.filter(row => (!metric || fluids ? true : row.metric === metric) && (!fluids || ['Asupan cairan', 'Keluaran urine'].includes(row.metric)) &&
    inRange(row, filter.from, filter.to)).sort(byTime);
  const unit = rows[0]?.unit ?? '';
  return <Panel title="Observasi" subtitle={'Pengukuran terstruktur dengan nilai, satuan, waktu aktual, dan petugas. ' + rows.length + ' dari ' + current.length + ' pengukuran.'}
    action={active && state.user.role === 'nurse' ? <ActionButton action="note" label="Catat observasi" icon="plus" variant="primary" data={{ episode: episode.id }} /> : null}>
    <div className="filters" role="group" aria-label="Filter observasi">
      <label><span>Jenis pengukuran</span><select value={metric} onChange={event => onFilter('metric', event.target.value)}>
        <option value="">Semua pengukuran</option>{metrics.map(name => <option key={name}>{name}</option>)}<option value="balance">Keseimbangan cairan</option></select></label>
      <DateRange filter={filter} onFilter={onFilter} />
    </div>
    {metric && !fluids && rows.length > 0 && <TrendChart metric={metric} unit={unit} rows={rows} />}
    {fluids && <FluidBalance rows={rows} />}
    {!metric && <p className="form-note cppt-note">Pilih satu jenis pengukuran untuk menampilkan grafik tren.</p>}
    <DataTable label="Daftar observasi" headers={['Waktu aktual', 'Pengukuran', 'Nilai', 'Petugas', 'Dicatat', 'Catatan']}
      empty="Tidak ada pengukuran yang cocok dengan filter."
      rows={rows.map(row => ({ key: row.id, cells: [date(row.at), row.metric, <strong>{row.value} {row.unit}</strong>, person(state, row.author),
        date(row.recordedAt), <>{row.text}{row.amended && <small>Diamendemen dari {row.root.value} {row.root.unit}: {row.reason}</small>}</>] }))} />
  </Panel>;
}
