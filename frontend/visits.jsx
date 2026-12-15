import React, { useState } from 'react';
import { birthDate } from '../public/ui.js';
import { filterVisits, visitTable } from '../public/views.js';
import { ActionButton, Badge, DataTable, Heading, Panel, Patient } from './common.jsx';
import { Icon, Template } from './template.jsx';

const statuses = [
  ['', 'Semua status'], ['exam', 'Menunggu pemeriksaan'], ['examining', 'Sedang diperiksa'], ['inpatient', 'Perlu rawat inap'],
  ['done', 'Selesai pelayanan'], ['referred', 'Dirujuk'], ['admitted', 'Masuk rawat inap'],
];

export function Visits({ state, filter, onFilter }) {
  const [patientQuery, setPatientQuery] = useState('');
  const canAdmit = ['loket', 'admin'].includes(state.user.role);
  const visits = filterVisits(state, filter);
  const cleanQuery = patientQuery.trim().toLowerCase();
  const patients = (state.registeredPatients ?? []).filter(row => {
    if (!cleanQuery) return true;
    return [row.name, row.rm].some(val => val.toLowerCase().includes(cleanQuery));
  });
  const shownPatients = cleanQuery ? patients.slice(0, 12) : patients.slice(0, 8);

  return <>
    <Heading title="Pendaftaran dan Kunjungan"
      description="Daftar pasien terdaftar dan kunjungan Poli/IGD. Gunakan Daftarkan Rawat Inap untuk memulai episode rawat inap dari data pendaftaran.">
      {canAdmit && <ActionButton action="registerVisit" label="Daftarkan pasien" icon="plus" variant="primary" />}
    </Heading>

    {canAdmit && <Panel title="Pasien terdaftar"
      subtitle="Pilih pasien yang sudah terdaftar untuk langsung membuka form Registrasi Rawat Inap.">
      <div className="filters">
        <label className="search-field">
          <span>Cari pasien terdaftar</span>
          <span className="input-icon"><Icon name="search" />
            <input type="search" value={patientQuery} onChange={event => setPatientQuery(event.target.value)}
              placeholder="Ketik nama atau nomor RM" />
          </span>
        </label>
      </div>
      <p className="result-count" role="status">
        {cleanQuery
          ? patients.length + ' pasien cocok'
          : 'Menampilkan ' + shownPatients.length + ' dari ' + patients.length + ' pasien terdaftar'}
      </p>
      <DataTable label="Pasien terdaftar" className="patient-table"
        headers={['Pasien / RM', 'Tanggal lahir', 'Status layanan', 'Aksi']}
        empty="Tidak ada pasien terdaftar yang cocok dengan pencarian."
        rows={shownPatients.map(row => ({
          key: row.rm,
          cells: [
            <Patient name={row.name} rm={row.rm} meta={row.gender} />,
            birthDate(row.birth),
            row.activeEpisode
              ? <Badge tone="blue">Dirawat · {row.activeEpisode}</Badge>
              : row.activeVisit
                ? <Badge tone="amber">Kunjungan aktif · {row.activeVisit}</Badge>
                : <Badge tone="green">Siap didaftarkan</Badge>,
            row.activeEpisode
              ? <a className="button text" href={'#episode/' + row.activeEpisode}>Buka episode<Icon name="chevron" /></a>
              : <ActionButton action="admit" label="Daftarkan Rawat Inap" icon="arrow" variant="primary"
                data={{ rm: row.rm, ...(row.activeVisit ? { visit: row.activeVisit } : {}) }} />,
          ],
        }))} />
    </Panel>}

    <section className="panel">
      <div className="panel-heading">
        <div><h2>Kunjungan Poli dan IGD</h2><p>Riwayat dan antrean kunjungan asal pendaftaran.</p></div>
      </div>
      <div className="filters" id="visit-filters">
        <label className="search-field"><span>Cari kunjungan</span><span className="input-icon"><Icon name="search" />
          <input name="query" type="search" placeholder="Nama, nomor RM, atau nomor kunjungan" value={filter.query ?? ''}
            onChange={event => onFilter('query', event.target.value)} />
        </span></label>
        <label><span id="visit-unit-label">Tujuan</span>
          <select name="unit" aria-labelledby="visit-unit-label" value={filter.unit ?? ''} onChange={event => onFilter('unit', event.target.value)}>
            <option value="">Semua tujuan</option><option>IGD</option><option>Poli</option>
          </select>
        </label>
        <label><span id="visit-status-label">Status</span>
          <select name="status" aria-labelledby="visit-status-label" value={filter.status ?? ''} onChange={event => onFilter('status', event.target.value)}>
            {statuses.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </div>
      <p className="result-count" role="status">{visits.length} kunjungan ditemukan</p>
      <Template html={visitTable(state, visits)} />
    </section>
  </>;
}
