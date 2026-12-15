import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import logo from '../public/assets/logo.avif';
import '../public/styles.css';
import { api, readForm } from './api.js';
import { ActionDialog } from './dialog.jsx';
import { Icon, Template } from './template.jsx';
import { Visits } from './visits.jsx';
import { BillingPage } from './billing.jsx';
import { InpatientDashboard } from './dashboards.jsx';
import { VisitDetail } from './doctor.jsx';
import { EpisodeDetailPage } from './episode-detail.jsx';
import { MonitoringPage } from './monitoring.jsx';
import { RoomsPage } from './rooms.jsx';
import { TariffsPage } from './tariffs.jsx';
import { empty, fullDate, heading, initials } from '../public/ui.js';
import { navGroups, routeName, workView } from '../public/views.js';

const roleHomes = {
  nurse: 'monitoring',
  doctor: 'monitoring',
  pharmacy: 'pharmacy',
  lab: 'support',
  radiology: 'support',
  cashier: 'billing',
  loket: 'visits',
  manager: 'dashboard',
  admin: 'dashboard',
};

const routes = new Map(navGroups.flatMap(([, entries]) => entries).map(([id, , , roles]) => [id, roles]));
routes.set('episode');
routes.set('visit', ['admin', 'loket', 'doctor', 'nurse']);
routes.set('tariffs', ['admin', 'cashier', 'manager', 'pharmacy']);
routes.set('pharmacy', ['admin', 'pharmacy']);
routes.set('support', ['admin', 'lab', 'radiology']);

// Filter tab episode disimpan per episode agar pilihan pada satu pasien tidak menyaring pasien lain.
const filterKey = (page, id, tab) => {
  if (page === 'episode') return 'episode:' + id + ':' + (tab ?? '');
  if (page === 'dashboard') return 'dashboard:' + (id === 'bulanan' ? 'bulanan' : 'operasional');
  return page;
};

function locationRoute() {
  return location.hash.slice(1).split('/').map(value => {
    try { return decodeURIComponent(value); } catch { return ''; }
  });
}

function Sidebar({ state, page }) {
  return <aside id="sidebar" className="sidebar" aria-label="Navigasi modul">
    <a className="brand" href={'#' + roleHomes[state.user.role]} aria-label="CiptaLife, beranda"><img src={logo} width="500" height="153" alt="CiptaLife" /></a>
    <div className="facility"><Icon name="hospital" /><div><strong>{state.settings.facilityName}</strong><small>Unit Rawat Inap</small></div></div>
    <nav aria-label="Menu utama">{navGroups.map(([group, entries]) => {
      const visible = entries.filter(([, , , roles]) => !roles || roles.includes(state.user.role));
      return visible.length > 0 && <div className="nav-group" key={group}><p>{group}</p>
        {visible.map(([id, name, glyph]) => <a href={'#' + id} key={id}
          aria-current={id === page || (id === 'monitoring' && page === 'episode') || (id === 'visits' && page === 'visit') ? 'page' : undefined}>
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

function Page({ state, page, id, tab, filters, onFilter, onRefresh, onNotice, onClearRoomHash }) {
  const allowed = routes.get(page);
  if (allowed && !allowed.includes(state.user.role)) {
    return <Template html={heading('Akses sesuai peran', 'Buka menu yang tersedia untuk akun demo Anda.') + empty('Layar ini tersedia untuk profesi lain.')} />;
  }
  const key = filterKey(page, id, tab);
  const filter = filters[key] ?? {};
  if (page === 'monitoring') {
    return <MonitoringPage state={state} filter={filters.monitoring ?? {}} onFilter={onFilter} onClearRoomHash={onClearRoomHash} />;
  }
  if (page === 'dashboard') {
    return <InpatientDashboard state={state} tab={id} filter={filter} onFilter={onFilter} />;
  }
  if (page === 'rooms') {
    return <RoomsPage state={state} onRefresh={onRefresh} onNotice={onNotice} />;
  }
  if (page === 'episode') {
    return <EpisodeDetailPage state={state} id={id} tab={tab} filter={filter} onFilter={onFilter} />;
  }
  if (page === 'visits') return <Visits state={state} filter={filters.visits ?? {}} onFilter={onFilter} />;
  if (page === 'visit') return <VisitDetail state={state} id={id} />;
  if (page === 'billing') return <BillingPage state={state} id={id} filter={filter} onFilter={onFilter} />;
  if (page === 'tariffs') return <TariffsPage state={state} />;
  if (page === 'pharmacy') return <Template html={workView(state, 'pharmacy', id)} />;
  if (page === 'support') return <Template html={workView(state, 'support', id)} />;
  return null;
}

function App() {
  const [state, setState] = useState(null);
  const [location, setLocation] = useState(locationRoute);
  const [initialError, setInitialError] = useState('');
  const [menu, setMenu] = useState(false);
  const [filters, setFilters] = useState({});
  const [popup, setPopup] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const pending = useRef(false);
  const main = useRef(null);
  const returnFocus = useRef(null);
  const toastTimer = useRef(null);
  const focusAfterNav = useRef(false);
  const [path, id, tab] = location;
  const fallbackHome = state ? roleHomes[state.user.role] : 'dashboard';
  const page = routes.has(path) ? path : fallbackHome;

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

  // Terapkan tautan ruangan saat navigasi; pemuatan ulang data mempertahankan filter yang sudah dipilih.
  useEffect(() => {
    if (page === 'monitoring' && id && state?.rooms?.some(room => room.id === id)) {
      setFilters(current => ({
        ...current,
        monitoring: { ...current.monitoring, group: '', room: id },
      }));
    }
  }, [page, id, Boolean(state)]);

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
      const ready = next.beds.filter(bed => {
        if (bed.status !== 'ready') return false;
        const room = next.rooms.find(r => r.id === bed.room);
        return room && room.active !== false;
      });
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

  function clearRoomHash() {
    if (page === 'monitoring' && id) {
      window.history.replaceState(null, '', '#monitoring');
      setLocation(['monitoring']);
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
        close();
        if (page !== 'episode' || !next.episodes.some(item => item.id === id)) window.location.hash = roleHomes[next.user.role];
        notice('Akun aktif: ' + next.user.name);
        return;
      }
      const result = await api('/api/actions', { ...context, ...values, action, clientRequest: request });
      close();
      if (action === 'admit' && result.episode) window.location.hash = 'episode/' + result.episode;
      if (action === 'registerVisit') window.location.hash = 'visits';
      const next = await refresh();
      notice(result.message + (next ? '' : ' Tampilan belum diperbarui; pilih Perbarui.'));
    } catch (failure) {
      setError(failure.message);
      if (['admit', 'assign', 'transfer'].includes(action)) await refresh();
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
        <main id="main" tabIndex={-1} ref={main} onClick={handleAction}>
          {state ? <Page key={page + ':' + state.user.id} state={state} page={page} id={id} tab={tab}
            filters={filters} onFilter={updateFilter} onRefresh={refresh} onNotice={notice} onClearRoomHash={clearRoomHash} /> :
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
