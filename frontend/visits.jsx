import React from 'react';
import { filterVisits, visitTable } from '../public/views.js';
import { Icon, Template } from './template.jsx';

const statuses = [
  ['', 'Semua status'], ['exam', 'Menunggu pemeriksaan'], ['examining', 'Sedang diperiksa'], ['inpatient', 'Perlu rawat inap'],
  ['done', 'Selesai pelayanan'], ['referred', 'Dirujuk'], ['admitted', 'Masuk rawat inap'],
];

export function Visits({ state, filter, onFilter }) {
  const visits = filterVisits(state, filter);
  return <>
    <div className="page-heading">
      <div>
        <h1>Kunjungan Poli dan IGD</h1>
        <p>Daftar pelayanan unit tujuan. Admisi rawat inap dibuka setelah dokter mencatat keputusan Rawat Inap.</p>
      </div>
      {['loket', 'admin'].includes(state.user.role) && <div className="heading-actions">
        <button className="button primary" type="button" data-action="registerVisit"><Icon name="plus" />Daftarkan pasien</button>
      </div>}
    </div>
    <section className="panel">
      <div className="filters" id="visit-filters">
        <label className="search-field"><span>Cari pasien</span><span className="input-icon"><Icon name="search" />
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
