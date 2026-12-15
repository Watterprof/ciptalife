import React from 'react';
import { date, person, when } from '../public/ui.js';
import {
  episodeAttentionNotes, episodeFollowUps, stayDuration, workspaceSummary,
} from '../src/inpatient-metrics.js';
import { ActionButton, Badge, Empty, Heading, Panel, Patient } from './common.jsx';
import { Icon } from './template.jsx';

const statusTone = { care: 'green', plan: 'blue', waiting: 'amber', closed: 'neutral' };

function FollowUpsCell({ episode, now }) {
  if (!episode.details) return <span className="muted">Sesuai hak akses klinis</span>;
  const items = episodeFollowUps(episode);
  if (!items.length) return <span className="muted">Belum ada tindak lanjut tercatat</span>;
  return <ul className="cell-list">
    {items.slice(0, 4).map((item, index) => <li key={index}>
      <Badge tone={item.status.includes('Ditunda') || item.status.includes('Menunggu') ? 'amber' : 'blue'}>{item.kind}</Badge>
      <span> <strong>{item.title}</strong> <small>{[item.status, item.at && when(item.at, now)].filter(Boolean).join(' · ')}</small></span>
    </li>)}
    {items.length > 4 && <li><small>+{items.length - 4} tindak lanjut lainnya</small></li>}
  </ul>;
}

function AttentionCell({ episode }) {
  const { restricted, items } = episodeAttentionNotes(episode);
  if (restricted) return <span className="muted">Sesuai hak akses klinis</span>;
  if (!items.length) return <span className="muted">Tidak ada catatan perhatian</span>;
  return <ul className="cell-list">
    {items.slice(0, 3).map((item, index) => <li key={index}>
      <Badge tone={item.tone === 'amber' ? 'amber' : 'neutral'}>{item.tone === 'amber' ? 'Perhatian' : 'Catatan'}</Badge>
      <span> {item.text}</span>
    </li>)}
    {items.length > 3 && <li><small>+{items.length - 3} catatan lainnya</small></li>}
  </ul>;
}

export function MonitoringPage({ state, filter, onFilter, onClearRoomHash }) {
  const group = filter.group ?? '';
  const roomFilter = filter.room ?? '';
  const query = filter.query ?? '';
  const cleanQuery = query.trim().toLowerCase();

  const summary = workspaceSummary(state, { group, roomId: roomFilter });
  const roomsInGroup = state.rooms.filter(room => room.active !== false && (!group || (room.group ?? '').trim() === group));
  const showGroupFilter = summary.groups.length > 0;
  const canAssignBed = ['nurse', 'admin', 'loket'].includes(state.user.role);

  function handleGroupChange(nextGroup) {
    onFilter('group', nextGroup);
    onClearRoomHash?.();
    if (roomFilter) {
      const stillInGroup = state.rooms.some(r => r.id === roomFilter && (!nextGroup || (r.group ?? '').trim() === nextGroup));
      if (!stillInGroup) {
        onFilter('room', '');
      }
    }
  }

  function handleRoomChange(nextRoom) {
    onFilter('room', nextRoom);
    onClearRoomHash?.();
  }

  return <>
    <Heading title="Pemantauan Rawat Inap"
      description="Pantau pasien yang sedang dirawat, penghuni tiap ruangan, tim penanggung jawab, dan kebutuhan tindak lanjut berikutnya.">
      <ActionButton action="refresh" label="Perbarui" icon="refresh" />
    </Heading>

    <section className="panel">
      <div className="filters" id="monitoring-filters">
        <button type="button" className={'button ' + (!roomFilter && !group ? 'primary' : 'outline')} onClick={() => {
          handleGroupChange('');
          handleRoomChange('');
        }}>Semua Ruangan</button>
        {showGroupFilter && <label>
          <span>Kelompok / Bagian</span>
          <select name="group" value={group} onChange={e => handleGroupChange(e.target.value)}>
            <option value="">Semua kelompok</option>
            {summary.groups.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>}
        <label>
          <span>Ruangan</span>
          <select name="room" value={roomFilter} onChange={e => handleRoomChange(e.target.value)}>
            <option value="">Semua ruangan</option>
            {roomsInGroup.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </label>
        <label className="search-field">
          <span>Cari pasien</span>
          <span className="input-icon"><Icon name="search" />
            <input name="query" type="search" value={query} onChange={e => onFilter('query', e.target.value)}
              placeholder="Nama pasien atau nomor RM" />
          </span>
        </label>
      </div>
    </section>

    <section className="metrics" aria-label="Ringkasan pemantauan rawat inap">
      <article className="metric">
        <span className="metric-icon teal"><Icon name="users" /></span>
        <div>
          <p>Pasien Aktif</p>
          <strong>{summary.totals.activePatients}</strong>
          <small>Episode rawat inap aktif dalam cakupan</small>
        </div>
      </article>
      <article className="metric">
        <span className="metric-icon blue"><Icon name="bed" /></span>
        <div>
          <p>Bed Terisi</p>
          <strong>{summary.totals.occupiedBeds}</strong>
          <small>Dari {summary.totals.operationalBeds} bed operasional</small>
        </div>
      </article>
      <article className="metric">
        <span className="metric-icon green"><Icon name="check" /></span>
        <div>
          <p>Bed Tersedia</p>
          <strong>{summary.totals.readyBeds}</strong>
          <small>{summary.totals.cleaningBeds ? summary.totals.cleaningBeds + ' bed pembersihan' : 'Siap ditempati'}</small>
        </div>
      </article>
    </section>

    {summary.waiting.length > 0 && (!cleanQuery || summary.waiting.some(ep =>
      [ep.name, ep.rm, ep.id].some(v => v?.toLowerCase().includes(cleanQuery)))) && (
      <Panel title={'Menunggu Penempatan Bed (' + summary.waiting.length + ')'}
        subtitle="Pasien yang sudah diadmisi dan menunggu penetapan bed.">
        <ul className="queue">
          {summary.waiting
            .filter(ep => !cleanQuery || [ep.name, ep.rm, ep.id].some(v => v?.toLowerCase().includes(cleanQuery)))
            .map(ep => <li key={ep.id} className="queue-row">
              <Patient name={ep.name} rm={ep.rm} meta={ep.roomName} href={'episode/' + ep.id} />
              <span>
                <Badge tone="amber">{ep.statusLabel}</Badge>
                <small>{ep.reason}</small>
              </span>
              <div className="button-row">
                {canAssignBed && <ActionButton action="assign" label="Tetapkan bed" icon="bed" variant="primary" data={{ episode: ep.id }} />}
                <a className="button outline" href={'#episode/' + ep.id}>Detail<Icon name="chevron" /></a>
              </div>
            </li>)}
        </ul>
      </Panel>
    )}

    {!summary.rooms.length ? (
      <Panel title="Daftar Ruangan">
        <Empty>Tidak ada ruangan operasional yang cocok dengan filter yang dipilih.</Empty>
      </Panel>
    ) : summary.rooms.map(({ room, operationalBeds, occupiedBeds, readyBeds, cleaningBeds, occupants }) => {
      const filteredOccupants = occupants.filter(ep =>
        !cleanQuery || [ep.name, ep.rm, ep.bed, ep.id].some(v => v?.toLowerCase().includes(cleanQuery)));
      return <section key={room.id} className="panel room-monitor" aria-label={'Ruangan ' + room.name}>
        <div className="panel-heading room-monitor-head">
          <div>
            <div className="room-title-row">
              <h2>{room.name}</h2>
              <Badge tone="neutral">{room.id} · {room.className}</Badge>
              {room.group && <Badge tone="blue">{room.group}</Badge>}
            </div>
            <p className="room-pic-line">
              <span>Dokter PJ Ruangan: <strong>{room.picDoctor ? person(state, room.picDoctor) : 'Belum ditetapkan'}</strong></span>
              {' · '}
              <span>Perawat PJ Ruangan: <strong>{room.picNurse ? person(state, room.picNurse) : 'Belum ditetapkan'}</strong></span>
            </p>
          </div>
          <div className="room-cap-summary">
            <strong>{occupiedBeds} / {operationalBeds} bed terisi</strong>
            <small>{readyBeds} bed tersedia{cleaningBeds ? ' · ' + cleaningBeds + ' pembersihan' : ''}</small>
          </div>
        </div>

        {occupants.length === 0 ? (
          <Empty icon="bed">Belum ada pasien aktif</Empty>
        ) : filteredOccupants.length === 0 ? (
          <Empty icon="search">Tidak ada pasien di {room.name} yang cocok dengan pencarian &ldquo;{query}&rdquo;.</Empty>
        ) : (
          <div className="table-wrap monitor-table" role="region" aria-label={'Pasien di ' + room.name} tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Pasien & Bed</th>
                  <th scope="col">Masuk & Lama Dirawat</th>
                  <th scope="col">Diagnosis / Indikasi</th>
                  <th scope="col">Penanggung Jawab Pasien</th>
                  <th scope="col">Kebutuhan Berikutnya</th>
                  <th scope="col">Catatan Perhatian</th>
                </tr>
              </thead>
              <tbody>
                {filteredOccupants.map(ep => <tr key={ep.id}>
                  <td data-label="Pasien & Bed" className="col-patient">
                    <div className="monitor-patient-cell">
                      <Patient name={ep.name} rm={ep.rm} href={'episode/' + ep.id} />
                      <div className="monitor-bed-badges">
                        <Badge tone="blue">Bed {ep.bed}</Badge>
                        <Badge tone={statusTone[ep.status]}>{ep.statusLabel}</Badge>
                      </div>
                    </div>
                  </td>
                  <td data-label="Masuk & Lama Dirawat">
                    <strong>{stayDuration(ep.admittedAt, state.now)}</strong>
                    <small>{date(ep.admittedAt)}</small>
                  </td>
                  <td data-label="Diagnosis / Indikasi">
                    {ep.diagnosis || ep.reason || <span className="muted">Belum tercatat</span>}
                  </td>
                  <td data-label="Penanggung Jawab Pasien">
                    <div><small>Dokter pasien:</small> <strong>{ep.doctors?.length ? ep.doctors.map(id => person(state, id)).join(', ') : 'Belum ditetapkan'}</strong></div>
                    <div><small>Perawat pasien:</small> <strong>{ep.nurse ? person(state, ep.nurse) : 'Belum ditetapkan'}</strong></div>
                  </td>
                  <td data-label="Kebutuhan Berikutnya" className="col-followups">
                    <FollowUpsCell episode={ep} now={state.now} />
                  </td>
                  <td data-label="Catatan Perhatian">
                    <AttentionCell episode={ep} />
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      </section>;
    })}
  </>;
}
