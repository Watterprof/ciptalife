import React, { useEffect, useState } from 'react';
import { clock, date, fullDate, number, rupiah, wibDay } from '../public/ui.js';
import { scopedRooms, workspaceSummary } from '../src/inpatient-metrics.js';
import { api } from './api.js';
import { ActionButton, Badge, DataTable, Heading, LinkButton, Panel, Tabs } from './common.jsx';
import { Icon } from './template.jsx';

const monthFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', month: 'long', year: 'numeric' });

function formatMonthLabel(month) {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return month || '—';
  return monthFormat.format(new Date(month + '-01T12:00:00+07:00'));
}

function formatPercent(value, fallback = 'Kapasitas belum tersedia') {
  return value === null || value === undefined ? fallback : number(value) + '%';
}

function OperationalView({ state, filter, onFilter }) {
  const group = filter.group ?? '';
  const roomFilter = filter.room ?? '';
  const summary = workspaceSummary(state, { group, roomId: roomFilter });
  const roomsInGroup = state.rooms.filter(room => room.active !== false && (!group || (room.group ?? '').trim() === group));
  const showGroupFilter = summary.groups.length > 0;
  const isAllRooms = !group && !roomFilter;
  const canMonitor = state.user.role !== 'cashier';

  function selectAllRooms() {
    onFilter('group', '');
    onFilter('room', '');
  }

  function handleGroupChange(nextGroup) {
    onFilter('group', nextGroup);
    if (roomFilter) {
      const stillInGroup = state.rooms.some(r => r.id === roomFilter && (!nextGroup || (r.group ?? '').trim() === nextGroup));
      if (!stillInGroup) onFilter('room', '');
    }
  }

  return <>
    <section className="panel">
      <div className="filters" id="dashboard-op-filters">
        <button type="button" className={'button ' + (isAllRooms ? 'primary' : 'outline')} onClick={selectAllRooms}>
          Semua Ruangan
        </button>
        {showGroupFilter && <label>
          <span>Kelompok / Bagian</span>
          <select name="group" value={group} onChange={e => handleGroupChange(e.target.value)}>
            <option value="">Semua kelompok</option>
            {summary.groups.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>}
        <label>
          <span>Ruangan</span>
          <select name="room" value={roomFilter} onChange={e => onFilter('room', e.target.value)}>
            <option value="">Semua ruangan</option>
            {roomsInGroup.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </label>
      </div>
    </section>

    <section className="metrics" aria-label="Indikator operasional rawat inap">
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
          <small>Penempatan aktif dalam cakupan</small>
        </div>
      </article>
      <article className="metric">
        <span className="metric-icon green"><Icon name="check" /></span>
        <div>
          <p>Bed Tersedia</p>
          <strong>{summary.totals.readyBeds}</strong>
          <small>{summary.totals.cleaningBeds ? summary.totals.cleaningBeds + ' bed dalam pembersihan' : 'Siap ditempati'}</small>
        </div>
      </article>
      <article className="metric">
        <span className="metric-icon amber"><Icon name="chart" /></span>
        <div>
          <p>Okupansi Saat Ini</p>
          <strong className={summary.totals.operationalBeds === 0 ? 'metric-text' : undefined}>
            {summary.totals.operationalBeds === 0 ? 'Kapasitas belum tersedia' : formatPercent(summary.totals.occupancyPercent)}
          </strong>
          <small>
            {summary.totals.operationalBeds === 0
              ? 'Tidak ada bed operasional pada cakupan ini'
              : summary.totals.occupiedBeds + ' dari ' + summary.totals.operationalBeds + ' bed operasional'}
          </small>
        </div>
      </article>
    </section>

    <Panel title="Ringkasan per Ruangan"
      action={canMonitor && <LinkButton href="monitoring" label="Buka Pemantauan" icon="arrow" variant="outline" />}>
      <DataTable label="Ringkasan operasional per ruangan"
        headers={[
          'Ruangan',
          ...(showGroupFilter ? ['Kelompok'] : []),
          'Kapasitas Operasional',
          'Bed Terisi',
          'Bed Tersedia',
          'Pasien Aktif',
          'Okupansi',
          'Tagihan Menunggu Proses',
        ]}
        empty="Tidak ada ruangan operasional yang cocok dengan filter."
        rows={summary.rooms.map(({ room, operationalBeds, occupiedBeds, readyBeds, cleaningBeds, activePatients, occupancyPercent, pendingBills }) => ({
          key: room.id,
          cells: [
            <>
              {canMonitor ? <a className="room-nav-link" href={'#monitoring/' + encodeURIComponent(room.id)}>
                <strong>{room.name}</strong>
              </a> : <strong>{room.name}</strong>}
              <small>{room.id} · {room.className}</small>
            </>,
            ...(showGroupFilter ? [room.group || <span className="muted">Tanpa kelompok</span>] : []),
            operationalBeds > 0 ? <strong>{operationalBeds} bed</strong> : <span className="muted">Kapasitas belum tersedia</span>,
            <strong>{occupiedBeds}</strong>,
            <>
              <strong>{readyBeds}</strong>
              {cleaningBeds > 0 && <small>{cleaningBeds} pembersihan</small>}
            </>,
            <strong>{activePatients}</strong>,
            operationalBeds > 0 ? number(occupancyPercent) + '%' : <span className="muted">Kapasitas belum tersedia</span>,
            pendingBills > 0 ? <Badge tone="amber">{pendingBills} tagihan menunggu</Badge> : <span className="muted">Tidak ada</span>,
          ],
        }))} />
    </Panel>

  </>;
}

function MonthlyView({ state, filter, onFilter }) {
  const defaultMonth = wibDay(state.now).slice(0, 7);
  const month = filter.month || defaultMonth;
  const group = filter.group ?? '';
  const roomFilter = filter.room ?? '';
  const [reportState, setReportState] = useState({ loading: true, data: null, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    setReportState(prev => ({ ...prev, loading: true, error: '' }));
    api('/api/monthly?month=' + encodeURIComponent(month), undefined, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setReportState({ loading: false, data, error: '' });
      })
      .catch(error => {
        if (!controller.signal.aborted) setReportState({ loading: false, data: null, error: error.message });
      });
    return () => controller.abort();
  }, [month, state.now, state.episodes.length, state.rooms.length, state.beds.length]);

  const allGroups = [...new Set((state.rooms ?? []).map(r => (r.group ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
  const showGroupFilter = allGroups.length > 0;
  const selectableRooms = scopedRooms(state.rooms, { group, includeInactive: true });

  function handleGroupChange(nextGroup) {
    onFilter('group', nextGroup);
    if (roomFilter) {
      const stillInGroup = state.rooms.some(r => r.id === roomFilter && (!nextGroup || (r.group ?? '').trim() === nextGroup));
      if (!stillInGroup) onFilter('room', '');
    }
  }

  const report = reportState.data;
  const scopedReportRooms = (report?.rooms ?? []).filter(row =>
    (!group || (row.group ?? '').trim() === group) &&
    (!roomFilter || row.roomId === roomFilter) &&
    (roomFilter || row.active || row.operationalHours > 0 || row.occupiedHours > 0 ||
      row.admissionsCount > 0 || row.dischargesCount > 0 || row.billsCount > 0 || row.paymentsCount > 0));

  const totalOccupiedHours = scopedReportRooms.reduce((s, r) => s + r.occupiedHours, 0);
  const totalOperationalHours = scopedReportRooms.reduce((s, r) => s + r.operationalHours, 0);
  const totalOccupiedDays = totalOccupiedHours / 24;
  const totalOperationalDays = totalOperationalHours / 24;
  const totalAdmissions = scopedReportRooms.reduce((s, r) => s + r.admissionsCount, 0);
  const totalDischarges = scopedReportRooms.reduce((s, r) => s + r.dischargesCount, 0);
  const hasUnavailableHistory = scopedReportRooms.some(r => r.occupancyStatus === 'unavailable');
  const totalBilled = scopedReportRooms.reduce((s, r) => s + (r.billedTotal ?? 0), 0);
  const totalPaid = scopedReportRooms.reduce((s, r) => s + (r.paidTotal ?? 0), 0);
  const hasBills = scopedReportRooms.some(row => row.billedTotal !== null);
  const hasUnpricedBills = scopedReportRooms.some(row => row.unpricedBillsCount > 0);
  const hasPayments = scopedReportRooms.some(row => row.paymentsCount > 0);
  const totalIncomplete = scopedReportRooms.reduce((s, r) => s + (r.incompleteItemsCount ?? 0), 0);

  let occupancyHeadline = 'Data historis belum tersedia';
  let occupancyHint = '';
  if (report?.isFuture) {
    occupancyHeadline = 'Periode belum berjalan';
    occupancyHint = 'Bulan yang dipilih belum memiliki data pengamatan.';
  } else if (hasUnavailableHistory || !scopedReportRooms.length) {
    occupancyHeadline = 'Data historis belum tersedia';
    occupancyHint = report?.dataStart
      ? 'Riwayat operasional tercatat mulai ' + date(report.dataStart) + '.'
      : 'Data historis kapasitas atau penempatan belum tersedia untuk periode ini.';
  } else if (totalOperationalHours <= 0) {
    occupancyHeadline = 'Kapasitas belum tersedia';
    occupancyHint = 'Tidak ada hari-bed operasional pada cakupan ini.';
  } else {
    occupancyHeadline = number((totalOccupiedHours / totalOperationalHours) * 100) + '%';
    occupancyHint = number(totalOccupiedDays) + ' hari-bed terisi ÷ ' + number(totalOperationalDays) + ' hari-bed operasional';
  }

  return <>
    <section className="panel">
      <div className="filters" id="dashboard-monthly-filters">
        <label>
          <span>Bulan laporan</span>
          <input type="month" name="month" value={month} onChange={e => onFilter('month', e.target.value)} />
        </label>
        {showGroupFilter && <label>
          <span>Kelompok / Bagian</span>
          <select name="group" value={group} onChange={e => handleGroupChange(e.target.value)}>
            <option value="">Semua kelompok</option>
            {allGroups.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>}
        <label>
          <span>Ruangan</span>
          <select name="room" value={roomFilter} onChange={e => onFilter('room', e.target.value)}>
            <option value="">Semua ruangan</option>
            {selectableRooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </label>
      </div>
      {report && <p className="result-count">
        Periode: <strong>{formatMonthLabel(report.month)}</strong>
        {report.isCurrentMonth && report.cutoff && <> · <strong>Batas data: {date(report.cutoff)}</strong> (bulan berjalan)</>}
        {!report.isCurrentMonth && !report.isFuture && <> · <strong>Batas data: {date(report.periodEnd)}</strong></>}
        {' · '}{report.formula}
      </p>}
    </section>

    {reportState.loading ? (
      <Panel title="Memuat Dashboard Bulanan"><p className="loading" role="status">Menghitung okupansi, volume episode, dan biaya bulanan…</p></Panel>
    ) : reportState.error ? (
      <Panel title="Dashboard Bulanan gagal dimuat">
        <p className="form-error" role="alert">{reportState.error}</p>
      </Panel>
    ) : <>
      <section className="metrics" aria-label="Ringkasan bulanan rawat inap">
        <article className="metric">
          <span className="metric-icon teal"><Icon name="chart" /></span>
          <div>
            <p>Okupansi Bulanan</p>
            <strong className={occupancyHeadline.length > 10 ? 'metric-text' : undefined}>{occupancyHeadline}</strong>
            <small>{occupancyHint}</small>
          </div>
        </article>
        <article className="metric">
          <span className="metric-icon blue"><Icon name="users" /></span>
          <div>
            <p>Episode Masuk</p>
            <strong>{report.isFuture ? '—' : totalAdmissions}</strong>
            <small>Admisi pada {formatMonthLabel(report.month)}</small>
          </div>
        </article>
        <article className="metric">
          <span className="metric-icon green"><Icon name="check" /></span>
          <div>
            <p>Episode Selesai</p>
            <strong>{report.isFuture ? '—' : totalDischarges}</strong>
            <small>Keluar aktual pada {formatMonthLabel(report.month)}</small>
          </div>
        </article>
        <article className="metric">
          <span className="metric-icon amber"><Icon name="bill" /></span>
          <div>
            <p>Biaya Rawat Inap</p>
            {!report.canSeeBilling ? (
              <><strong className="metric-text">Sesuai hak akses</strong><small>Tersedia untuk pengelola, kasir, dan admin.</small></>
            ) : !hasBills && !hasPayments && !hasUnpricedBills ? (
              <strong className="metric-text">Belum ada data biaya</strong>
            ) : <>
              {hasBills && <><strong className="metric-money">{rupiah(totalBilled)}</strong><small>Total tagihan dikirim</small></>}
              {hasUnpricedBills && <small>Histori nominal sebagian tagihan belum tersedia.</small>}
              {hasPayments && <small>Pembayaran tercatat: {rupiah(totalPaid)}</small>}
              {totalIncomplete > 0 && <small className="warn-text">{totalIncomplete} item belum memiliki tarif aktif</small>}
            </>}
          </div>
        </article>
      </section>

      <Panel title="Rincian Bulanan per Ruangan"
        subtitle="Episode dihitung dari kejadian tercatat. Biaya mengikuti tanggal pengiriman pertama tagihan dan tanggal pembayaran.">
        <DataTable label="Laporan bulanan per ruangan"
          headers={[
            'Ruangan',
            'Hari-bed Terisi',
            'Hari-bed Operasional',
            'Okupansi Bulanan',
            'Episode Masuk',
            'Episode Selesai',
            ...(report.canSeeBilling ? ['Total Tagihan Dikirim', 'Pembayaran Tercatat'] : []),
          ]}
          empty="Tidak ada ruangan pada cakupan periode ini."
          rows={scopedReportRooms.map(row => ({
            key: row.roomId,
            cells: [
              <>
                <strong>{row.roomName}</strong>
                <small>{[row.roomId, row.group || 'Tanpa kelompok', !row.active && 'Nonaktif'].filter(Boolean).join(' · ')}</small>
              </>,
              row.occupancyStatus === 'ok' ? <>
                <strong>{number(row.occupiedBedDays)} hari-bed</strong>
                <small>{number(row.occupiedHours)} jam huni</small>
              </> : '—',
              row.occupancyStatus === 'ok' ? <>
                <strong>{number(row.operationalBedDays)} hari-bed</strong>
                <small>{number(row.operationalHours)} jam operasional</small>
              </> : '—',
              row.occupancyStatus === 'ok'
                ? <strong>{number(row.occupancyPercent)}%</strong>
                : <Badge tone="neutral">{row.occupancyMessage || 'Data historis belum tersedia'}</Badge>,
              <>
                <strong>{report.isFuture ? '—' : row.admissionsCount}</strong>
                {row.admissionIds.length > 0 && <details className="mini-trace">
                  <summary>Telusuri</summary>
                  <small>{row.admissionIds.map(id => <React.Fragment key={id}><a href={'#episode/' + id}>{id}</a>{' '}</React.Fragment>)}</small>
                </details>}
              </>,
              <>
                <strong>{report.isFuture ? '—' : row.dischargesCount}</strong>
                {row.dischargeIds.length > 0 && <details className="mini-trace">
                  <summary>Telusuri</summary>
                  <small>{row.dischargeIds.map(id => <React.Fragment key={id}><a href={'#episode/' + id}>{id}</a>{' '}</React.Fragment>)}</small>
                </details>}
              </>,
              ...(report.canSeeBilling ? [
                <>
                  {row.billedTotal !== null ? rupiah(row.billedTotal) : row.unpricedBillsCount ? 'Nominal historis belum tersedia' : 'Belum ada tagihan'}
                  {row.incompleteItemsCount > 0 && <small className="warn-text">{row.incompleteItemsCount} item tanpa tarif</small>}
                </>,
                row.paidTotal === null ? 'Belum ada pembayaran' : rupiah(row.paidTotal),
              ] : []),
            ],
          }))} />
      </Panel>
    </>}
  </>;
}

export function InpatientDashboard({ state, tab, filter, onFilter }) {
  const activeTab = tab === 'bulanan' ? 'bulanan' : 'operasional';
  return <>
    <Heading title="Dashboard Rawat Inap"
      description={'Status pukul ' + clock(state.now) + ', ' + fullDate(state.now) + '. Pantau operasional saat ini atau tinjau laporan bulanan.'}>
      <ActionButton action="refresh" label="Perbarui" icon="refresh" />
    </Heading>
    <Tabs label="Tampilan Dashboard Rawat Inap" active={activeTab === 'bulanan' ? 'dashboard/bulanan' : 'dashboard'}
      tabs={[['dashboard', 'Operasional'], ['dashboard/bulanan', 'Bulanan']]} />
    {activeTab === 'bulanan'
      ? <MonthlyView state={state} filter={filter} onFilter={onFilter} />
      : <OperationalView state={state} filter={filter} onFilter={onFilter} />}
  </>;
}
