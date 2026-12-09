import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import logo from '../public/assets/logo.avif';
import '../public/styles.css';
import { api, readForm } from './api.js';
import { ActionDialog } from './dialog.jsx';
import { Icon, Template } from './template.jsx';
import { Visits } from './visits.jsx';
import { BillingPage } from './billing.jsx';
import { Cppt, Observations } from './clinical-notes.jsx';
import { ExamDashboard, InpatientDashboard } from './dashboards.jsx';
import { DoctorWorkspace, VisitDetail } from './doctor.jsx';
import { TariffsPage } from './tariffs.jsx';
import { empty, fullDate, heading, initials } from '../public/ui.js';
import {
  bedsView, episodeView, integrationView, masterView, navGroups, patientsView, placementQueueView,
  reportResults, reportView, routeName, workView,
} from '../public/views.js';

const roleHomes = { nurse: 'dashboard', doctor: 'doctor/exam', pharmacy: 'pharmacy', lab: 'support', radiology: 'support', cashier: 'billing', loket: 'visits', manager: 'report', admin: 'dashboard' };
const routes = new Map(navGroups.flatMap(([, entries]) => entries).map(([id, , , roles]) => [id, roles]));
routes.set('episode');
routes.set('visit', ['admin', 'loket', 'doctor', 'nurse', 'lab', 'radiology', 'manager']);
// Filter tab episode disimpan per episode agar pilihan pada satu pasien tidak menyaring pasien lain.
const filterKey = (page, id, tab) => (page === 'episode' ? 'episode:' + id + ':' + (tab ?? '') : page);

function locationRoute() {
  return location.hash.slice(1).split('/').map(value => {
    try { return decodeURIComponent(value); } catch { return ''; }
  });
}

function Sidebar({ state, page }) {
  return <aside id="sidebar" className="sidebar" aria-label="Navigasi modul">
    <a className="brand" href="#dashboard" aria-label="CiptaLife, dasbor"><img src={logo} width="500" height="153" alt="CiptaLife" /></a>
    <div className="facility"><Icon name="hospital" /><div><strong>{state.settings.facilityName}</strong><small>Unit Rawat Inap</small></div></div>
    <nav aria-label="Menu utama">{navGroups.map(([group, entries]) => {
      const visible = entries.filter(([, , , roles]) => !roles || roles.includes(state.user.role));
      return visible.length > 0 && <div className="nav-group" key={group}><p>{group}</p>
        {visible.map(([id, name, glyph]) => <a href={'#' + id} key={id}
          aria-current={id === page || (id === 'patients' && page === 'episode') ? 'page' : undefined}>
          <Icon name={glyph} />{name}
        </a>)}
      </div>;
    })}</nav>
    <div className="sidebar-foot"><span className="demo-dot" /><div><strong>Lingkungan demo</strong><small>Data pasien sintetis</small></div></div>
  </aside>;
}

function Topbar({ state, page, menu, setMenu, openSession }) {
  return <header className="topbar">
    <button className="icon-button menu" type="button" aria-controls="sidebar" aria-expanded={menu}
      aria-label={menu ? 'Tutup menu' : 'Buka menu'} onClick={() => setMenu(!menu)}><Icon name="menu" /></button>
    <div className="breadcrumbs"><span>Rawat Inap</span><Icon name="chevron" /><strong>{routeName(page)}</strong></div>
    <div className="top-actions">
      <div className="header-date"><Icon name="calendar" />{fullDate(state.now)}</div>
      <button className="profile" type="button" onClick={openSession} aria-label={'Ganti akun demo, ' + state.user.name}>
        <span className="avatar">{initials(state.user.name)}</span>
        <span className="profile-copy"><strong>{state.user.name}</strong><small>{state.roles[state.user.role]} · Akun demo</small></span>
        <Icon name="down" />
      </button>
    </div>
  </header>;
}

function Page({ state, page, id, tab, filters, report, onFilter }) {
  if (page === 'nurse' && id === 'waiting') return <Template html={placementQueueView(state)} />;
  const allowed = routes.get(page);
  if (allowed && !allowed.includes(state.user.role)) {
    return <Template html={heading('Akses sesuai peran', 'Buka menu yang tersedia untuk akun demo Anda.') + empty('Layar ini tersedia untuk profesi lain.')} />;
  }
  const filter = filters[filterKey(page, id, tab)] ?? {};
  if (page === 'visits') return <Visits state={state} filter={filters.visits ?? {}} onFilter={onFilter} />;
  if (page === 'dashboard') return <InpatientDashboard state={state} />;
  if (page === 'exam-dashboard') return <ExamDashboard state={state} filter={filter} onFilter={onFilter} />;
  if (page === 'doctor' && ['doctor', 'admin'].includes(state.user.role)) return <DoctorWorkspace state={state} tab={id} filter={filter} onFilter={onFilter} />;
  if (page === 'visit') return <VisitDetail state={state} id={id} />;
  if (page === 'billing') return <BillingPage state={state} id={id} filter={filter} onFilter={onFilter} />;
  if (page === 'tariffs') return <TariffsPage state={state} />;
  if (page === 'episode' && ['notes', 'observations'].includes(tab)) {
    const episode = state.episodes.find(item => item.id === id);
    if (episode?.details) {
      const Section = tab === 'notes' ? Cppt : Observations;
      return <Template html={episodeView(state, id, tab)} slots={{ 'episode-react': <Section state={state} episode={episode} filter={filter} onFilter={onFilter} /> }} />;
    }
  }
  const bedStatus = tab && tab !== 'all' ? tab : '';
  const bedRoom = state.rooms.some(room => room.id === id) ? id : '';
  const pages = {
    patients: () => patientsView(state, 'patients', filters.patients ?? {}),
    history: () => patientsView(state, 'history', filters.history ?? {}),
    beds: () => bedsView(state, id, { bedStatus }),
    episode: () => episodeView(state, id, tab),
    nurse: () => workView(state, 'nurse'),
    doctor: () => workView(state, 'doctor'),
    pharmacy: () => workView(state, 'pharmacy'),
    support: () => workView(state, 'support'),
    integration: () => integrationView(state),
    master: () => masterView(state),
    report: () => reportView(state),
  };
  return <Template html={pages[page]()} values={page === 'beds' ? { 'room-choice': bedRoom, 'bed-filter': bedStatus } : undefined}
    slots={page === 'report' ? {
      'report-feedback': <p className={'result-count' + (report.error ? ' form-error' : '')} role="status">
        {report.message ?? 'Pilih periode untuk melihat BOR.'}
      </p>,
      'report-results': report.rows ? <Template html={reportResults(report.rows)} /> : null,
    } : undefined} />;
}

function App() {
  const [state, setState] = useState(null);
  const [location, setLocation] = useState(locationRoute);
  const [initialError, setInitialError] = useState('');
  const [menu, setMenu] = useState(false);
  const [filters, setFilters] = useState({});
  const [report, setReport] = useState({});
  const [popup, setPopup] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const pending = useRef(false);
  const reportPending = useRef(false);
  const main = useRef(null);
  const returnFocus = useRef(null);
  const toastTimer = useRef(null);
  const focusAfterNav = useRef(false);
  const [path, id, tab] = location;
  const page = routes.has(path) ? path : 'dashboard';

  function notice(message) {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 4200);
  }

  async function refresh() {
    try {
      const next = await api('/api/state');
      setState(next);
      setInitialError('');
      return next;
    } catch (failure) {
      if (state) notice(failure.message);
      else setInitialError(failure.message);
      return null;
    }
  }

  useEffect(() => {
    refresh();
    function changed() {
      const next = locationRoute();
      if (next[0] === 'main') {
        main.current?.focus();
        return;
      }
      focusAfterNav.current = true;
      setLocation(next);
      setMenu(false);
    }
    window.addEventListener('hashchange', changed);
    return () => {
      window.removeEventListener('hashchange', changed);
      clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    document.title = routeName(page) + ' · CiptaLife';
    if (focusAfterNav.current) {
      main.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
      focusAfterNav.current = false;
    }
  }, [location, page]);

  function open(action, context, trigger) {
    if (state && !pending.current) {
      returnFocus.current = trigger;
      setError('');
      setPopup({ action, context, request: crypto.randomUUID() });
    }
  }

  function close() {
    setPopup(null);
    requestAnimationFrame(() => {
      if (returnFocus.current?.isConnected) returnFocus.current.focus();
      else main.current?.focus({ preventScroll: true });
    });
  }

  async function handleAction(event) {
    const control = event.target.closest('[data-action]');
    if (!control) return;
    const { action, ...context } = control.dataset;
    if (action === 'refresh') {
      await refresh();
    } else if (action === 'recheck') {
      const next = await refresh();
      const episode = next?.episodes.find(item => item.id === context.episode);
      if (!episode) return;
      const ready = next.beds.filter(bed => bed.status === 'ready');
      const here = ready.filter(bed => bed.room === episode.room).length;
      notice(here ? here + ' bed siap di ' + episode.roomName + '. Pilih Tetapkan bed.'
        : 'Belum ada bed siap di ' + episode.roomName + '. ' +
          (ready.length ? 'Ruang lain: ' + ready.length + ' bed siap.' : 'Tidak ada bed siap di fasilitas.'));
    } else open(action, context, control);
  }

  function updateFilter(name, value) {
    const key = filterKey(page, id, tab);
    setFilters(current => ({ ...current, [key]: { ...current[key], [name]: value } }));
  }

  function handleChange(event) {
    const control = event.target;
    if (control.closest('#patient-filters')) {
      updateFilter(control.name, control.value);
    }
    if (control.id === 'room-choice' || control.id === 'bed-filter') {
      const room = control.id === 'room-choice' ? control.value : id ?? '';
      const status = control.id === 'bed-filter' ? control.value : tab ?? '';
      window.history.replaceState(null, '', '#beds/' + encodeURIComponent(room) + (status ? '/' + status : ''));
      setLocation(['beds', room, status]);
    }
  }

  async function handleReport(event) {
    if (event.target.id !== 'report-form') return;
    event.preventDefault();
    if (reportPending.current) return;
    reportPending.current = true;
    setReport({ message: 'Menghitung jam hunian…' });
    try {
      const rows = await api('/api/bor?' + new URLSearchParams(readForm(event.target)));
      setReport({ rows, message: 'Periode dihitung sampai waktu pengamatan. Sumber: penempatan dan riwayat kapasitas bed demo.' });
    } catch (failure) {
      setReport({ error: true, message: failure.message });
    } finally {
      reportPending.current = false;
    }
  }

  async function submit(values) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    const { action, context, request } = popup;
    try {
      if (action === 'session') {
        const next = await api('/api/session', { user: values.user });
        setState(next);
        setFilters({});
        setReport({});
        close();
        if (page !== 'episode' || !next.episodes.some(item => item.id === id)) window.location.hash = roleHomes[next.user.role];
        notice('Akun aktif: ' + next.user.name);
        return;
      }
      const result = await api('/api/actions', { ...context, ...values, action, clientRequest: request });
      close();
      if (action === 'admit') window.location.hash = 'episode/' + result.episode;
      if (action === 'registerVisit') window.location.hash = 'visits';
      const next = await refresh();
      notice(result.message + (next ? '' : ' Tampilan belum diperbarui; pilih Perbarui.'));
    } catch (failure) {
      setError(failure.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <>
    <a className="skip" href="#main">Lewati ke konten</a>
    <div id="layout" className={state ? 'layout' + (menu ? ' menu-open' : '') : undefined}>
      {state && <Sidebar state={state} page={page} />}
      <div className="page">
        {state && <Topbar state={state} page={page} menu={menu} setMenu={setMenu} openSession={event => open('session', {}, event.currentTarget)} />}
        <main id="main" tabIndex={-1} ref={main} onClick={handleAction} onChange={handleChange} onSubmit={handleReport}>
          {state ? <Page key={page + ':' + state.user.id} state={state} page={page} id={id} tab={tab} filters={filters} report={report} onFilter={updateFilter} /> :
            initialError ? <><h1>Ruang kerja belum tersedia</h1><p role="alert">{initialError}</p>
              <button type="button" className="button primary" onClick={refresh}>Muat ulang</button></> :
              <p role="status" className="loading">Memuat ruang kerja rawat inap…</p>}
        </main>
      </div>
    </div>
    {popup && <ActionDialog key={popup.request} state={state} popup={popup} busy={busy} error={error} onClose={close} onSubmit={submit} />}
    <div id="toast" className={'toast' + (toast ? ' visible' : '')} role="status" aria-live="polite">{toast}</div>
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
