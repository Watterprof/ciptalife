import { getForm, syncForm } from './forms.js';
import { empty, h, heading } from './ui.js';
import {
  bedsView, billingView, dashboard, episodeView, integrationView, masterView, patientResults,
  patientsView, reportResults, reportView, routeName, shell, workView,
} from './views.js';

const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const filter = { patients: {}, history: {}, beds: {} };
const knownRoutes = ['dashboard', 'patients', 'history', 'beds', 'episode', 'nurse', 'doctor', 'pharmacy', 'support', 'billing', 'report', 'integration', 'master'];
const roleHomes = { nurse: 'nurse', doctor: 'doctor', pharmacy: 'pharmacy', lab: 'support', radiology: 'support', cashier: 'billing', loket: 'patients', manager: 'report', admin: 'dashboard' };
const access = { nurse: ['admin', 'nurse'], doctor: ['admin', 'doctor'], pharmacy: ['admin', 'pharmacy'], support: ['admin', 'lab', 'radiology'],
  billing: ['admin', 'cashier'], report: ['admin', 'manager'], integration: ['admin'], master: ['admin'] };
let state;
let toastTimer;
let returnFocus;

function route() {
  return location.hash.slice(1).split('/').map(value => {
    try { return decodeURIComponent(value); } catch { return ''; }
  });
}

async function api(path, payload) {
  const response = await fetch(path, payload ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  } : undefined);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'Permintaan gagal. Coba lagi.');
  return data;
}

function notice(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3700);
}

function setMenu(open) {
  document.querySelector('#layout').classList.toggle('menu-open', open);
  const toggle = document.querySelector('[data-menu]');
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Tutup menu' : 'Buka menu');
}

function render(focus = false) {
  if (!state) return;
  const [path, id, tab] = route();
  const page = knownRoutes.includes(path) ? path : 'dashboard';
  shell(state, page);
  if (access[page] && !access[page].includes(state.user.role)) {
    main.innerHTML = heading('Akses sesuai peran', 'Buka menu yang tersedia untuk akun demo Anda.') + empty('Layar ini tersedia untuk profesi lain.');
  } else {
    const views = {
      dashboard: () => dashboard(state),
      patients: () => patientsView(state, 'patients', filter.patients),
      history: () => patientsView(state, 'history', filter.history),
      beds: () => bedsView(state, id, filter.beds),
      episode: () => episodeView(state, id, tab),
      nurse: () => workView(state, 'nurse'),
      doctor: () => workView(state, 'doctor'),
      pharmacy: () => workView(state, 'pharmacy'),
      support: () => workView(state, 'support'),
      billing: () => billingView(state, id),
      report: () => reportView(state),
      integration: () => integrationView(state),
      master: () => masterView(state),
    };
    main.innerHTML = views[page]();
  }
  document.title = routeName(page) + ' · CiptaLife';
  if (focus) {
    setMenu(false);
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

async function refresh() {
  try {
    state = await api('/api/state');
    render();
  } catch (error) {
    if (!state) main.innerHTML = heading('Ruang kerja belum tersedia', error.message) +
      '<button class="button primary" type="button" data-action="refresh">Muat ulang</button>';
    else notice(error.message);
  }
}

document.addEventListener('click', event => {
  if (event.target.closest('[data-menu]')) {
    setMenu(!document.querySelector('#layout').classList.contains('menu-open'));
    return;
  }
  if (event.target.closest('[data-close]')) {
    dialog.close();
    return;
  }
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const { action, ...context } = control.dataset;
  if (action === 'refresh') {
    refresh();
    return;
  }
  const form = getForm(state, action, context);
  if (!form) return;
  returnFocus = control;
  dialog.innerHTML = form;
  syncForm(dialog.querySelector('form'), state);
  dialog.showModal();
  (dialog.querySelector('input:not([type=hidden]):not(:disabled), select:not(:disabled), textarea:not(:disabled)') ??
    dialog.querySelector('[data-close]')).focus();
});

dialog.addEventListener('close', () => {
  if (returnFocus?.isConnected) returnFocus.focus();
  else main.focus({ preventScroll: true });
});
dialog.addEventListener('cancel', event => {
  if (dialog.querySelector('[type=submit]')?.disabled) event.preventDefault();
});

document.addEventListener('input', event => {
  if (event.target.closest('#action-form') && ['patientSearch', 'rm', 'source', 'type', 'outcome', 'status', 'mode'].includes(event.target.name)) {
    syncForm(event.target.form, state);
  }
  if (event.target.closest('#patient-filters')) {
    const history = route()[0] === 'history';
    const current = history ? filter.history : filter.patients;
    current[event.target.name] = event.target.value;
    document.querySelector('#patient-results').innerHTML = patientResults(state, history, current);
  }
});

document.addEventListener('change', event => {
  if (event.target.id === 'room-choice') location.hash = 'beds' + (event.target.value ? '/' + encodeURIComponent(event.target.value) : '');
  if (event.target.id === 'bed-filter') {
    filter.beds.bedStatus = event.target.value;
    render();
    document.querySelector('#bed-filter')?.focus();
  }
});

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!['action-form', 'report-form'].includes(form.id)) return;
  event.preventDefault();
  const submit = form.querySelector('[type=submit]');
  if (submit.disabled) return;
  const input = Object.fromEntries(new FormData(form));
  for (const [key, value] of Object.entries(input)) {
    if (form.elements.namedItem(key)?.type === 'datetime-local' && value) {
      const parsed = new Date(value + '+07:00');
      if (!Number.isNaN(parsed.getTime())) input[key] = parsed.toISOString();
    }
  }
  submit.disabled = true;
  for (const close of dialog.querySelectorAll('[data-close]')) close.disabled = true;
  try {
    if (form.id === 'report-form') {
      const feedback = document.querySelector('#report-feedback');
      feedback.textContent = 'Menghitung jam hunian…';
      const rows = await api('/api/bor?' + new URLSearchParams(input));
      document.querySelector('#report-results').innerHTML = reportResults(rows);
      feedback.textContent = 'Periode dihitung sampai waktu pengamatan. Sumber: penempatan dan riwayat kapasitas bed demo.';
      return;
    }
    if (input.action === 'session') {
      const previousRoute = route();
      state = await api('/api/session', { user: input.user });
      dialog.close();
      const keepEpisode = previousRoute[0] === 'episode' && state.episodes.some(item => item.id === previousRoute[1]);
      if (keepEpisode) render(true);
      else {
        location.hash = roleHomes[state.user.role];
        render(true);
      }
      notice('Akun aktif: ' + state.user.name);
      return;
    }
    const result = await api('/api/actions', input);
    dialog.close();
    state = await api('/api/state');
    if (input.action === 'register') location.hash = 'episode/' + result.episode;
    render(true);
    notice(result.message);
  } catch (error) {
    if (form.id === 'report-form') {
      const feedback = document.querySelector('#report-feedback');
      if (feedback) feedback.textContent = error.message;
    } else if (dialog.open) {
      const message = form.querySelector('#form-error');
      message.hidden = false;
      message.textContent = error.message;
      message.focus();
    } else notice(error.message);
  } finally {
    submit.disabled = false;
    for (const close of dialog.querySelectorAll('[data-close]')) close.disabled = false;
  }
});

window.addEventListener('hashchange', () => {
  if (route()[0] === 'main') return main.focus();
  render(true);
});
refresh();
