const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>',
  bed: '<path d="M3 18V7m18 11v-5a2 2 0 0 0-2-2h-8v5m-8-3h8m-8 3h18M5 9h3"/>',
  hospital: '<path d="M4 21V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v15M2 21h20M9 21v-4h6v4m-3-14v6m-3-3h6"/>',
  heart: '<path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.4 1-1a5.5 5.5 0 0 0 0-7.8Z"/><path d="M3 12h4l2-3 3 6 2-3h7"/>',
  list: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2m-6 5h6m-6 4h6m-6 4h4"/>',
  pill: '<path d="M19.6 4.4a5.3 5.3 0 0 1 0 7.5l-7.7 7.7a5.3 5.3 0 0 1-7.5-7.5l7.7-7.7a5.3 5.3 0 0 1 7.5 0ZM8 8l8 8"/>',
  flask: '<path d="M9 3h6m-5 0v7l-5.5 8.5A1.6 1.6 0 0 0 6 21h12a1.6 1.6 0 0 0 1.5-2.5L14 10V3M8 15h8"/>',
  bill: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h3"/>',
  history: '<path d="M3 12a9 9 0 1 1 3 6.7M3 6v6h6m3-5v5l3 2"/>',
  swap: '<path d="M4 7h15m-4-4 4 4-4 4m5 6H5m4-4-4 4 4 4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M20 12l1.5-2.5-2-3.4-2.9.1-1.6-1-.8-2.7h-4l-.8 2.7-1.6 1-2.9-.1-2 3.4L4.4 12l-1.5 2.5 2 3.4 2.9-.1 1.6 1 .8 2.7h4l.8-2.7 1.6-1 2.9.1 2-3.4Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m10 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4m-5 4h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  broom: '<path d="M14 3 9.5 12.5M7 12h7l3 9H4l3-9Zm1.5 3.5L8 21m4.5-5.5V21"/>',
  alert: '<path d="M12 3 2 20h20L12 3Zm0 6v5m0 3h.01"/>',
  chart: '<path d="M4 20h17M7 17v-4m5 4V9m5 8V5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5M5 9a7 7 0 0 1 12-3l3 6M4 12l3 6a7 7 0 0 0 12-3"/>',
};

export function icon(name, className = '') {
  return '<svg class="icon ' + className + '" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[name] ?? icons.info) + '</svg>';
}

export const h = value => String(value ?? '').replace(/[&<>"']/g, mark => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[mark]);
export const initials = name => name.split(' ').filter(word => word.length > 2 && !word.endsWith('.')).slice(0, 2).map(word => word[0]).join('').toUpperCase();
const zone = 'Asia/Jakarta';
const local = new Intl.DateTimeFormat('id-ID', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' });
const full = new Intl.DateTimeFormat('id-ID', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const time = new Intl.DateTimeFormat('id-ID', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
export const date = value => value ? local.format(new Date(value)) + ' WIB' : '—';
export const fullDate = value => full.format(new Date(value));
const birthFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', dateStyle: 'long' });
export const birthDate = value => value ? birthFormat.format(new Date(value + 'T00:00:00Z')) : '—';
export const clock = value => time.format(new Date(value)) + ' WIB';
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: zone });
// Time only when the event is today (WIB); otherwise include the date so yesterday is never read as today.
export const when = (value, now) => dayKey.format(new Date(value)) === dayKey.format(new Date(now)) ? 'Hari ini ' + clock(value) : date(value);
export function elapsed(from, to) {
  const total = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
  const hours = Math.floor(total / 60);
  return (hours ? hours + ' jam ' : '') + (total % 60) + ' mnt';
}
export const number = (value, digits = 1) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: digits }).format(value);
export const dateInput = value => new Date(new Date(value).getTime() + 7 * 3_600_000).toISOString().slice(0, 16);
export const person = (state, id) => state.users.find(user => user.id === id)?.name ?? 'Belum ditetapkan';
export const profession = (state, id) => state.roles[state.users.find(user => user.id === id)?.role] ?? 'Petugas';
export const bedLabels = { ready: 'Tersedia', occupied: 'Terisi', cleaning: 'Pembersihan', inactive: 'Nonaktif' };
export const noteTypes = {
  assessmentDoctor: 'Asesmen medis', assessmentNurse: 'Asesmen keperawatan', visit: 'Visite dokter', cpptDoctor: 'CPPT dokter',
  nursing: 'CPPT perawat', observation: 'Observasi',
};
const money = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
export const rupiah = value => value === null || value === undefined ? '—' : 'Rp' + money.format(value);
export const wibDay = value => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(value));
export const itemName = (state, id) => state.items?.find(item => item.id === id)?.name ?? id;
export const orderTypes = { medication: 'Resep', lab: 'Laboratorium', radiology: 'Radiologi' };
export const openTask = task => ['Terbuka', 'Ditunda'].includes(task.status);
export const liveEpisode = episode => episode.status !== 'closed';
export const sorted = (items, key = 'at') => [...items].sort((a, b) => Date.parse(b[key]) - Date.parse(a[key]));
export const counts = beds => ({
  total: beds.length,
  occupied: beds.filter(bed => bed.status === 'occupied').length,
  ready: beds.filter(bed => bed.status === 'ready').length,
  cleaning: beds.filter(bed => bed.status === 'cleaning').length,
  inactive: beds.filter(bed => bed.status === 'inactive').length,
});

export function badge(text, variant = 'neutral') {
  return '<span class="badge ' + variant + '"><i></i>' + h(text) + '</span>';
}

export function status(episode) {
  return badge(episode.statusLabel, { care: 'green', waiting: 'amber', plan: 'blue', closed: 'neutral' }[episode.status]);
}

export function button(label, action, glyph, variant = 'outline', attrs = {}) {
  const attributes = Object.entries(attrs).map(([key, value]) => ' data-' + key + '="' + h(value) + '"').join('');
  return '<button class="button ' + variant + '" type="button" data-action="' + h(action) + '"' + attributes + '>' +
    (glyph ? icon(glyph) : '') + h(label) + '</button>';
}

export function link(label, path, glyph, variant = 'outline') {
  return '<a class="button ' + variant + '" href="#' + h(path) + '">' + h(label) + (glyph ? icon(glyph) : '') + '</a>';
}

export function empty(text, glyph = 'list') {
  return '<div class="empty">' + icon(glyph) + '<p>' + h(text) + '</p></div>';
}

export function heading(title, description, actions = '', eyebrow = '') {
  return '<div class="page-heading"><div>' + (eyebrow ? '<p class="eyebrow">' + h(eyebrow) + '</p>' : '') +
    '<h1>' + h(title) + '</h1><p>' + h(description) + '</p></div>' + (actions ? '<div class="heading-actions">' + actions + '</div>' : '') + '</div>';
}

export function panel(title, subtitle, body, action = '') {
  return '<section class="panel"><div class="panel-heading"><div><h2>' + h(title) + '</h2>' +
    (subtitle ? '<p>' + h(subtitle) + '</p>' : '') + '</div>' + action + '</div>' + body + '</section>';
}

export function table(headers, rows, label, none = 'Belum ada data untuk ditampilkan.') {
  if (!rows.length) return empty(none);
  return '<div class="table-wrap" role="region" aria-label="' + h(label) + '" tabindex="0"><table role="table"><thead role="rowgroup"><tr role="row">' +
    headers.map(header => '<th scope="col" role="columnheader">' + h(header) + '</th>').join('') +
    '</tr></thead><tbody role="rowgroup">' + rows.map(row => '<tr role="row">' + row.map((cell, index) =>
      '<td role="cell" data-label="' + h(headers[index]) + '">' + cell + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
}

export function detailList(items) {
  return '<dl class="details">' + items.map(([term, value]) => '<div><dt>' + h(term) + '</dt><dd>' + h(value || '—') + '</dd></div>').join('') + '</dl>';
}

export function episodeLink(episode) {
  return '<a class="patient-link" href="#episode/' + h(episode.id) + '"><span class="avatar small">' + h(initials(episode.name)) + '</span><span><strong>' +
    h(episode.name) + '</strong><small>' + h(episode.rm) + '</small></span></a>';
}

export function options(entries, selected = '') {
  return entries.map(entry => {
    const [key, label] = Array.isArray(entry) ? entry : [entry, entry];
    return '<option value="' + h(key) + '"' + (key === selected ? ' selected' : '') + '>' + h(label) + '</option>';
  }).join('');
}
