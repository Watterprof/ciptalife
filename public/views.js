import {
  badge, bedLabels, birthDate, button, clock, counts, date, dateInput, detailList, elapsed, empty, episodeLink, fullDate,
  h, heading, icon, initials, itemName, link, liveEpisode, noteTypes, number, openTask, when,
  options, orderTypes, panel, person, profession, sorted, status, table,
} from './ui.js';
import { roomTypeLabels } from '../src/room-types.js';

export const navGroups = [
  ['Rawat Inap', [
    ['monitoring', 'Pemantauan', 'heart', ['admin', 'nurse', 'doctor', 'loket', 'manager']],
    ['dashboard', 'Dashboard', 'grid', ['admin', 'nurse', 'doctor', 'loket', 'cashier', 'manager']],
    ['rooms', 'Parameter Ruangan', 'settings', ['admin', 'manager', 'nurse']],
  ]],
  ['Modul Bersama', [
    ['visits', 'Pendaftaran', 'list', ['admin', 'loket', 'doctor', 'nurse']],
    ['billing', 'Kasir', 'bill', ['admin', 'cashier']],
  ]],
  ['Layanan Unit', [
    ['pharmacy', 'Farmasi', 'pill', ['pharmacy']],
    ['support', 'Penunjang', 'flask', ['lab', 'radiology']],
  ]],
];
const extraRoutes = { visit: 'Detail Pendaftaran', episode: 'Detail Rawat Inap', tariffs: 'Master Tarif & Stok', pharmacy: 'Farmasi', support: 'Penunjang' };
export const routeName = route => navGroups.flatMap(group => group[1]).find(entry => entry[0] === route)?.[1] ?? extraRoutes[route] ?? 'Rawat Inap';
const role = state => state.user.role;
const clinicians = state => ['nurse', 'doctor'].includes(role(state));
const canRegister = state => ['admin', 'loket'].includes(role(state));

function metrics(stats, waiting) {
  const items = [
    ['Total bed', stats.total, stats.inactive + ' nonaktif', 'bed', 'teal'],
    ['Terisi', stats.occupied, 'Penempatan aktif', 'users', 'blue'],
    ['Siap dipakai', stats.ready, 'Bisa dipilih saat penempatan', 'check', 'green'],
    ['Pembersihan', stats.cleaning, 'Menunggu konfirmasi siap', 'broom', 'amber'],
    ['Menunggu penempatan', waiting, 'Lihat antrean', 'clock', waiting ? 'amber' : 'green', '#nurse/waiting'],
  ];
  return '<div class="metrics">' + items.map(([label, value, hint, glyph, variant, href]) => {
    const content = '<span class="metric-icon ' + variant + '">' + icon(glyph) + '</span><div><p>' + h(label) +
      '</p><strong>' + value + '</strong><small>' + h(hint) + '</small></div>';
    return href ? '<a class="metric metric-link" href="' + h(href) + '">' + content + '</a>' :
      '<article class="metric">' + content + '</article>';
  }).join('') + '</div>';
}

const segments = [['occupied', 'terisi'], ['ready', 'siap'], ['cleaning', 'pembersihan'], ['inactive', 'nonaktif']];

function capacityBar(stats) {
  // One cell per bed: CSP forbids inline styles, and a cell per bed reads exactly.
  return '<span class="capacity-bar" aria-hidden="true">' + segments.map(([key]) => ('<i class="seg ' + key + '"></i>').repeat(stats[key])).join('') + '</span>';
}

function roomRows(state) {
  return '<ul class="room-rows">' + state.rooms.map(room => {
    const stats = counts(state.beds.filter(bed => bed.room === room.id));
    const operational = stats.total - stats.inactive;
    const full = operational > 0 && stats.ready === 0;
    const summary = segments.map(([key, label]) => stats[key] + ' ' + label).join(' · ');
    return '<li><a class="room-row" href="#beds/' + h(room.id) + '" aria-label="' + h(room.name + ', ' + summary) + '"><span class="room-name"><strong>' + h(room.name) +
      '</strong><small>' + h(room.className + ' · Blok ' + room.block + ' · Lantai ' + room.floor) + '</small></span>' +
      '<span class="room-capacity">' + capacityBar(stats) + '<small>' + h(summary) + '</small></span>' +
      '<span class="room-availability">' + (operational === 0 ? badge('Tanpa kapasitas', 'neutral') : full ? badge('Penuh', 'amber') :
        '<strong>' + stats.ready + '</strong><small>siap</small>') + '</span>' + icon('chevron') + '</a></li>';
  }).join('') + '</ul>';
}

function legend() {
  return '<p class="legend">' + segments.map(([key, label]) => '<span><i class="seg ' + key + '"></i>' + label + '</span>').join('') + '</p>';
}

function admissionQueue(state) {
  const waiting = sorted(state.episodes.filter(episode => episode.status === 'waiting'), 'admittedAt').reverse();
  if (!waiting.length) return empty('Tidak ada pasien menunggu penempatan. Admisi yang belum mendapat bed muncul di sini.', 'check');
  return '<ul class="queue">' + waiting.map(episode => '<li><a class="queue-row" href="#episode/' + h(episode.id) + '">' +
    '<span class="avatar small">' + h(initials(episode.name)) + '</span><span><strong>' + h(episode.name) + '</strong><small>' +
    h([episode.rm, episode.source + (episode.origin ? ' ' + episode.origin : ''), 'Tujuan ' + episode.roomName].join(' · ')) + '</small></span>' +
    '<span class="queue-wait"><strong>' + h(elapsed(episode.admittedAt, state.now)) + '</strong><small>menunggu</small></span></a></li>').join('') + '</ul>';
}

function patientTable(episodes) {
  return '<div class="patient-table">' + table(['Pasien / RM', 'Episode / Pendaftaran', 'Asal', 'Ruang / Bed', 'Status', 'Aksi'], episodes.map(episode => [
    episodeLink(episode), '<strong>' + h(episode.id) + '</strong><small>' + h(episode.registration) + '</small>',
    h(episode.source), '<strong>' + h(episode.roomName) + '</strong><small>' + h(episode.bed ??
      (episode.lastBed ? episode.lastBed + ' (terakhir)' : 'Belum ditempatkan')) + '</small>' +
      (episode.status === 'waiting' && episode.roomRecommendation ? '<small>Rekomendasi: ' + h(roomTypeLabels[episode.roomRecommendation]) + '</small>' : ''),
    status(episode), link('Buka', 'episode/' + episode.id, 'chevron', 'text'),
  ]), 'Daftar pasien rawat inap', 'Tidak ada pasien yang cocok dengan pilihan ini. Ubah kata kunci atau kosongkan filter.') + '</div>';
}

function placementQueue(state) {
  const waiting = state.episodes.filter(episode => episode.status === 'waiting');
  return panel('Menunggu Penempatan', 'Pasien yang admisinya sudah tersimpan dan menunggu bed.',
    waiting.length ? patientTable(waiting) : empty('Tidak ada pasien menunggu penempatan.', 'check'));
}

export function placementQueueView(state) {
  return heading(routeName('nurse'), 'Antrean penempatan sesuai akses akun.') + placementQueue(state);
}

function followUps(state, stats) {
  const live = state.episodes.filter(liveEpisode);
  const waiting = live.filter(episode => episode.status === 'waiting');
  const oldest = sorted(waiting, 'admittedAt').at(-1);
  const operational = stats.total - stats.inactive;
  const queueHref = ['nurse', 'admin'].includes(role(state)) ? 'nurse' : 'patients';
  const tiles = [
    [queueHref, 'Menunggu penempatan', waiting.length, waiting.length ? 'Terlama ' + elapsed(oldest.admittedAt, state.now) : 'Antrean kosong', waiting.length ? 'amber' : 'green', 'clock'],
    ['beds//ready', 'Bed siap dipakai', stats.ready, 'dari ' + operational + ' bed operasional', stats.ready ? 'green' : 'amber', 'bed'],
    ['beds//cleaning', 'Perlu konfirmasi bersih', stats.cleaning, stats.cleaning ? 'Belum bisa dipilih saat penempatan' : 'Tidak ada bed tertahan', stats.cleaning ? 'amber' : 'green', 'broom'],
  ];
  if (clinicians(state)) {
    const overdue = live.flatMap(episode => episode.tasks.filter(task => openTask(task) && Date.parse(task.due) < Date.parse(state.now)));
    tiles.push([role(state) === 'nurse' ? 'nurse' : 'doctor', 'Pekerjaan lewat jadwal', overdue.length,
      overdue.length ? 'Instruksi terbuka atau ditunda' : 'Semua sesuai jadwal', overdue.length ? 'amber' : 'green', 'alert']);
  } else if (canRegister(state)) {
    const ready = state.visits.filter(visit => visit.status === 'inpatient' && !visit.episode).length;
    tiles.push(['visits', 'Siap diadmisi', ready, ready ? 'Keputusan rawat inap sudah dicatat dokter' : 'Belum ada keputusan rawat inap', ready ? 'blue' : 'green', 'arrow']);
  } else {
    const planned = live.filter(episode => episode.status === 'plan').length;
    tiles.push(['patients', 'Rencana keluar', planned, planned ? 'Menunggu keluar aktual' : 'Belum ada rencana keluar', planned ? 'blue' : 'green', 'arrow']);
  }
  return '<section class="followups" aria-label="Perlu tindak lanjut">' + tiles.map(([href, label, value, hint, tone, glyph]) =>
    '<a class="followup ' + tone + '" href="#' + h(href) + '"><span class="followup-label">' + icon(glyph) + h(label) + '</span><strong>' + value +
    '</strong><small>' + h(hint) + '</small></a>').join('') + '</section>';
}

export function dashboard(state) {
  const stats = counts(state.beds);
  const operational = stats.total - stats.inactive;
  const actions = (canRegister(state) ? button('Daftarkan pasien', 'registerVisit', 'plus', 'primary') : '') + button('Perbarui', 'refresh', 'refresh');
  const active = sorted(state.episodes.filter(episode => liveEpisode(episode) && episode.status !== 'waiting'), 'admittedAt');
  const occupancy = operational ? number(stats.occupied / operational * 100, 0) + '%' : 'Tidak tersedia';
  const report = ['admin', 'manager'].includes(role(state)) ? link('BOR per periode', 'report', 'arrow', 'text') : '';
  return heading('Dasbor rawat inap', 'Status pukul ' + clock(state.now) + ', ' + fullDate(state.now) + '. Data sintetis lingkungan demo.', actions) +
    followUps(state, stats) +
    '<div class="dashboard-columns">' +
    panel('Kapasitas per ruang', 'Seluruh fasilitas. Keterisian saat ini ' + occupancy + ' (' + stats.occupied + ' dari ' + operational +
      ' bed operasional); ini bukan BOR periode.', legend() + roomRows(state), report) +
    panel('Menunggu Penempatan', 'Admisi tersimpan yang belum mendapat bed, terlama di atas.', admissionQueue(state),
      link('Daftar pasien', 'patients', 'arrow', 'text')) + '</div>' +
    panel('Pasien dalam perawatan', active.length + ' episode sesuai akses akun ' + state.roles[role(state)] + '.', patientTable(active.slice(0, 8)),
      active.length > 8 ? link('Lihat semua ' + active.length, 'patients', 'arrow', 'text') : '');
}

export function filterPatients(state, history, filter) {
  return sorted(state.episodes.filter(episode => {
    const query = (filter.query ?? '').trim().toLocaleLowerCase('id');
    return (history ? !liveEpisode(episode) : liveEpisode(episode)) &&
      (!query || [episode.name, episode.rm, episode.id, episode.registration, episode.bed].some(value => value?.toLowerCase().includes(query))) &&
      (!filter.block || episode.block === filter.block) && (!filter.floor || episode.floor === filter.floor) &&
      (!filter.status || episode.status === filter.status) && (!filter.source || episode.source === filter.source);
  }), 'admittedAt');
}

export function patientResults(state, history, filter) {
  const results = filterPatients(state, history, filter);
  return '<p class="result-count" role="status">' + results.length + ' episode ditemukan</p>' + patientTable(results);
}

export function patientsView(state, route, filter) {
  const history = route === 'history';
  const controls = [
    ['block', 'Blok', state.rooms.map(room => room.block)], ['floor', 'Lantai', state.rooms.map(room => room.floor)],
    ['source', 'Asal', ['IGD', 'Langsung', 'Rawat Jalan']],
    ...(!history ? [['status', 'Status', [['waiting', 'Menunggu Penempatan'], ['care', 'Dirawat'], ['plan', 'Rencana keluar']]]] : []),
  ];
  return heading(history ? 'Riwayat pasien' : 'Daftar pasien', history ? 'Telusuri episode yang telah selesai menurut rekam medis dan pendaftaran.' :
    'Cari pasien atau buka episode yang menunggu penempatan dan yang sedang berjalan.',
  !history && canRegister(state) ? button('Daftarkan pasien', 'registerVisit', 'plus', 'primary') : '') +
    '<section class="panel"><div class="filters" id="patient-filters"><label class="search-field"><span>Cari pasien</span><span class="input-icon">' +
    icon('search') + '<input type="search" name="query" value="' + h(filter.query) + '" placeholder="Nama, nomor RM, atau episode"></span></label>' +
    controls.map(([name, label, values]) => '<label><span id="filter-' + name + '-label">' + label +
      '</span><select name="' + name + '" aria-labelledby="filter-' + name + '-label">' +
      options([['', 'Semua ' + label.toLowerCase()], ...new Set(values)], filter[name] ?? '') + '</select></label>').join('') +
    '</div><div id="patient-results">' + patientResults(state, history, filter) + '</div></section>';
}

export function bedsView(state, roomId, filter) {
  const waiting = state.episodes.filter(episode => episode.status === 'waiting').length;
  const selected = state.rooms.some(room => room.id === roomId) ? roomId : '';
  const rooms = state.rooms.filter(room => !selected || room.id === selected);
  const cards = rooms.map(room => {
    const beds = state.beds.filter(bed => bed.room === room.id && (!filter.bedStatus || filter.bedStatus === bed.status));
    const stats = counts(state.beds.filter(bed => bed.room === room.id));
    return panel(room.name, 'Blok ' + room.block + ' · Lantai ' + room.floor + ' · ' + room.className + ' · ' + stats.ready + ' siap',
      beds.length ? '<div class="bed-grid">' + beds.map(bed => {
        const episode = state.episodes.find(item => item.id === bed.episode);
        const edit = !episode && bed.status !== 'occupied' && (role(state) === 'admin' || (role(state) === 'nurse' && bed.status !== 'inactive'));
        return '<article class="bed-card ' + bed.status + '"><div>' + icon(bed.status === 'cleaning' ? 'broom' : 'bed') + '<strong>' + h(bed.id) + '</strong>' +
          badge(bedLabels[bed.status], { ready: 'green', occupied: 'blue', cleaning: 'amber', inactive: 'neutral' }[bed.status]) +
          '</div><p>' + h(episode?.name ?? (bed.status === 'occupied' ? 'Sedang digunakan' : bedLabels[bed.status])) + '</p>' +
          (episode ? link('Buka episode', 'episode/' + episode.id, 'arrow', 'text') :
            (edit ? button(bed.status === 'cleaning' ? 'Konfirmasi siap' : 'Ubah status', 'bedStatus', null, 'text', { bed: bed.id }) : '')) + '</article>';
      }).join('') + '</div>' : empty('Tidak ada bed dengan status yang dipilih.', 'bed'));
  }).join('');
  return heading('Manajemen bed', 'Status bed saat ini di seluruh fasilitas. Bed nonaktif hanya dapat diaktifkan admin.', button('Perbarui', 'refresh', 'refresh')) +
    metrics(counts(state.beds), waiting) +
    '<div class="filters bed-filters"><label><span id="room-choice-label">Ruang</span><select id="room-choice" aria-labelledby="room-choice-label">' +
    options([['', 'Semua ruang'], ...state.rooms.map(room => [room.id, room.name])], selected) +
    '</select></label><label><span id="bed-filter-label">Status bed</span><select id="bed-filter" aria-labelledby="bed-filter-label">' +
    options([['', 'Semua status'], ...Object.entries(bedLabels)], filter.bedStatus ?? '') + '</select></label></div>' + cards;
}

function actionsPanel(state, episode) {
  const active = ['care', 'plan'].includes(episode.status);
  return panel('Tindakan aktual', 'Tindakan selesai menjadi sumber biaya pada pendaftaran episode.', table(['Tindakan', 'Jumlah', 'Waktu', 'Pelaksana', 'Sumber'],
    episode.actions.map(item => [
      '<strong>' + h(itemName(state, item.service)) + '</strong><small>' + h(item.text) + '</small>',
      h(item.qty), h(date(item.at)), h(person(state, item.author)), h(item.id) + (item.task ? '<small>Dari instruksi ' + h(item.task) + '</small>' : ''),
    ]), 'Daftar tindakan'), active && clinicians(state) ? button('Catat tindakan', 'action', 'plus', 'primary', { episode: episode.id }) : '');
}

function suppliesPanel(state, episode) {
  const active = ['care', 'plan'].includes(episode.status);
  return panel('Pemakaian BMHP', 'Jumlah aktual yang dipakai. Isi paket tindakan tidak ditagih terpisah.', table(['Barang', 'Jumlah', 'Waktu', 'Petugas', 'Keterangan'],
    (episode.supplies ?? []).map(item => {
      const catalog = state.items.find(row => row.id === item.item);
      return ['<strong>' + h(catalog?.name ?? item.item) + '</strong><small>' + h(item.id) + '</small>', h(item.qty + ' ' + (catalog?.unit ?? '')),
        h(date(item.at)), h(person(state, item.author)),
        h([item.action && 'Terkait tindakan ' + itemName(state, episode.actions.find(action => action.id === item.action)?.service), item.task && 'Dari instruksi ' + item.task, item.text].filter(Boolean).join(' · ') || '—')];
    }), 'Pemakaian BMHP', 'Belum ada pemakaian BMHP tercatat.'),
    active && state.user.role === 'nurse' ? button('Catat pemakaian BMHP', 'useSupply', 'plus', 'outline', { episode: episode.id }) : '');
}

function detailsPanel(state, episode) {
  return panel('Identitas episode', 'Informasi admisi dan penanggung jawab.', detailList([
    ['Nomor pendaftaran', episode.registration], ['Asal pasien', [episode.source, episode.visitPoli, episode.origin].filter(Boolean).join(' · ')],
    ['Waktu masuk', date(episode.admittedAt)], ['Penjamin', episode.payer],
    ['Lokasi', episode.roomName + (episode.bed ? ' · ' + episode.bed : episode.lastBed ? ' · ' + episode.lastBed + ' (terakhir)' : '')],
    ...(episode.roomRecommendation ? [['Rekomendasi ruang dari dokter', roomTypeLabels[episode.roomRecommendation]]] : []),
    ['Dokter utama', person(state, episode.doctors[0])],
    ['Dokter tambahan', episode.doctors.slice(1).map(id => person(state, id)).join(', ')],
    ['Perawat penerima', person(state, episode.nurse)],
    ...(episode.details ? [['Alasan masuk', episode.reason],
      ['Alergi', episode.allergy + (episode.allergyCheck ? ' · ' + person(state, episode.allergyCheck.author) + ', ' + date(episode.allergyCheck.at) : '')],
      ['Diagnosis tercatat', episode.diagnosis]] : []),
  ]));
}

function placementPanel(state, episode) {
  return panel('Riwayat ruang', 'Waktu mutasi dan durasi setiap penempatan.', table(['Bed', 'Masuk', 'Selesai', 'Durasi', 'Alasan / Pelaksana'],
    episode.placements.map(place => [
      h(place.bed), h(date(place.start)), h(date(place.end)),
      place.end ? number((Date.parse(place.end) - Date.parse(place.start)) / 3_600_000) + ' jam' : 'Aktif',
      h(place.reason) + '<small>' + h(person(state, place.author)) + '</small>',
    ]), 'Riwayat penempatan'));
}

const netOf = order => order.netDispensed ?? (order.dispensings ? order.dispensings.reduce((sum, row) => sum + row.qty, 0) - (order.returns ?? []).reduce((sum, row) => sum + row.qty, 0) : null);
const effective = row => row.corrections?.at(-1) ?? row;
const givenOf = order => order.given ?? (order.administrations ?? []).reduce((sum, row) => sum + (effective(row).status === 'Diberikan' ? effective(row).qty ?? 0 : 0), 0);

function administrationRows(state, episode, order) {
  if (!order.administrations) return '';
  const canCorrect = state.user.role === 'nurse';
  return '<div class="inline-record"><strong>Pemberian di bangsal (eMAR)</strong>' + (order.administrations.length ? order.administrations.map(row => {
    const current = effective(row);
    return '<p>' + h([row.slot, current.status + (current.qty ? ' ' + current.qty + ' ' + (state.items.find(item => item.id === order.item)?.unit ?? '') : ''),
      row.text, person(state, row.author), date(row.at)].join(' · ')) +
      (row.corrections?.length ? '<small>' + h(row.corrections.map(item => 'Koreksi menjadi ' + item.qty + ' · ' + item.reason + ' · ' + person(state, item.author) + ' · ' + date(item.at)).join(' | ') +
        ' (catatan asal: ' + row.status + ' ' + row.qty + ')') + '</small>' : '') +
      (canCorrect && current.status === 'Diberikan' ? button('Koreksi', 'correctAdministration', null, 'text', { episode: episode.id, item: order.id, administration: row.id }) : '') + '</p>';
  }).join('') : '<p>Belum ada realisasi pemberian.</p>') + '</div>';
}

export function orderList(state, subject, type, scope = 'episode') {
  const items = subject.orders.filter(order => type === 'medication' ? order.type === type : order.type !== 'medication');
  if (!items.length) return empty(type === 'medication' ? 'Belum ada resep pada episode ini.' : 'Belum ada order penunjang.');
  return '<div class="record-list">' + sorted(items).map(order => {
    const active = scope === 'visit' ? subject.serves : ['care', 'plan'].includes(subject.status);
    const attributes = { [scope]: subject.id, item: order.id };
    const actions = [];
    const net = netOf(order);
    const given = givenOf(order);
    const unit = state.items.find(item => item.id === order.item)?.unit ?? '';
    if (order.type === 'medication') {
      if (role(state) === 'pharmacy' && !order.stop && !order.verification && order.item) actions.push(button('Verifikasi resep', 'verifyOrder', 'check', 'outline', attributes));
      if (role(state) === 'pharmacy' && !order.stop && order.verification && net < order.requestedQty) actions.push(button(net ? 'Serahkan sisa' : 'Serahkan obat', 'dispense', 'check', 'primary', attributes));
      if (role(state) === 'pharmacy' && net !== null && net - (order.purpose === 'Selama dirawat' ? given : 0) > 0) actions.push(button('Catat retur', 'returnMedication', null, 'outline', attributes));
      if (role(state) === 'nurse' && active && !order.stop && order.purpose === 'Selama dirawat' && (net === null ? order.dispensing : net - given > 0)) actions.push(button('Catat pemberian', 'administer', 'plus', 'outline', attributes));
      if (role(state) === 'doctor' && active && !order.stop) actions.push(button('Hentikan resep', 'stopMedication', null, 'outline', attributes));
    }
    if (role(state) === order.type && !order.result) actions.push(button('Catat hasil', 'result', 'plus', 'outline', attributes));
    if (role(state) === 'doctor' && order.result && !order.review) actions.push(button('Tinjau hasil', 'reviewResult', 'check', 'outline', attributes));
    const tone = order.stop ? 'neutral' : order.result || order.status === 'Diserahkan' ? 'green' : order.status === 'Diserahkan sebagian' ? 'blue' : 'amber';
    return '<article class="record"><div class="record-title"><div><strong>' + h(order.text) + '</strong><small>' +
      h(orderTypes[order.type] + ' · ' + order.id + ' · ' + person(state, order.author) + ' · ' + date(order.at)) + '</small></div>' +
      badge(order.status, tone) + '</div>' +
      (order.type === 'medication' ? '<p>' + h([order.dose, order.route, order.schedule, order.purpose].join(' · ')) + '</p>' +
        (net !== null ? '<dl class="qty-strip"><div><dt>Diminta</dt><dd>' + h(order.requestedQty + ' ' + unit) + '</dd></div><div><dt>Diserahkan bersih</dt><dd>' + h(net + ' ' + unit) +
          '</dd></div>' + (order.purpose === 'Selama dirawat' ? '<div><dt>Diberikan (eMAR)</dt><dd>' + h(given + ' ' + unit) + '</dd></div><div><dt>Sisa di bangsal</dt><dd>' + h(net - given + ' ' + unit) + '</dd></div>' : '') +
          (state.stock && order.item in state.stock ? '<div><dt>Stok farmasi</dt><dd>' + h(state.stock[order.item] + ' ' + unit) + '</dd></div>' : '') + '</dl>' : '') : '') +
      (order.verification ? '<small>' + h('Diverifikasi ' + person(state, order.verification.author) + ' · ' + date(order.verification.at) + (order.verification.text ? ' · ' + order.verification.text : '')) + '</small>' : '') +
      (order.dispensings ?? []).map(row => '<small>' + h('Diserahkan ' + row.qty + ' ' + unit + ' · ' + person(state, row.author) + ' · ' + date(row.at) + (row.text ? ' · ' + row.text : '')) + '</small>').join('') +
      (order.returns ?? []).map(row => '<small>' + h('Retur ' + row.qty + ' ' + unit + ' · ' + row.text + ' · ' + person(state, row.author) + ' · ' + date(row.at)) + '</small>').join('') +
      (order.dispensing ? '<p>' + h('Farmasi: ' + order.dispensing.text + ' · ' + person(state, order.dispensing.author) + ' · ' + date(order.dispensing.at)) + '</p>' : '') +
      (order.result ? '<p><strong>Hasil:</strong> ' + h(order.result.text) + '<small>' + h(person(state, order.result.author) + ' · ' + date(order.result.at)) + '</small></p>' : '') +
      (order.review ? '<p><strong>Tinjauan:</strong> ' + h(order.review.text) + '</p>' : '') +
      (order.stop ? '<p>' + h('Penghentian: ' + order.stop.text) + '</p>' : '') +
      (scope === 'episode' && order.type === 'medication' ? administrationRows(state, subject, order) : '') +
      (actions.length ? '<div class="button-row">' + actions.join('') + '</div>' : '') + '</article>';
  }).join('') + '</div>';
}

function tasksPanel(state, episode) {
  const active = ['care', 'plan'].includes(episode.status);
  const items = episode.tasks.map(task => {
    const attributes = { episode: episode.id, item: task.id };
    return '<article class="record"><div class="record-title"><div><strong>' + h(task.title) + '</strong><small>' +
      h(task.id + ' · ' + person(state, task.author) + ' · Versi ' + task.version + ' · Jadwal ' + date(task.due)) +
      '</small></div>' + badge(task.status, openTask(task) ? 'amber' : 'green') + '</div>' +
      (task.reason ? '<p>' + h(task.reason) + '</p>' : '') +
      task.history.map(item => '<small>' + h([item.title, item.status, item.reason, person(state, item.author), date(item.at)].filter(Boolean).join(' · ')) + '</small>').join('') +
      (active && openTask(task) ? (role(state) === 'nurse' ? button('Catat pekerjaan', 'performTask', 'check', 'outline', attributes) :
        role(state) === 'doctor' ? button('Ubah instruksi', 'changeTask', null, 'outline', attributes) : '') : '') + '</article>';
  }).join('');
  return panel('Instruksi dan tugas', 'Daftar kerja yang terhubung ke episode.',
    items ? '<div class="record-list">' + items + '</div>' : empty('Belum ada tugas pada episode ini.'),
    active && role(state) === 'doctor' ? button('Buat instruksi', 'instruction', 'plus', 'outline', { episode: episode.id }) : '');
}

function handoversPanel(state, episode) {
  const items = episode.handovers.map(item => '<article class="record"><div class="record-title"><div><strong>Shift ' + h(item.shift) +
    '</strong><small>' + h(person(state, item.author) + ' → ' + person(state, item.recipient) + ' · ' + date(item.at)) +
    '</small></div>' + badge(item.accepted ? 'Diterima' : 'Menunggu konfirmasi', item.accepted ? 'green' : 'amber') +
    '</div><p>' + h(item.text) + '</p>' +
    item.outstanding.map(task => '<small>' + h([task.title, task.status, task.reason].filter(Boolean).join(' · ')) + '</small>').join('') +
    (item.accepted ? '<small>Penerimaan · ' + h(date(item.accepted.at)) + '</small>' : '') +
    (item.recipient === state.user.id && !item.accepted && liveEpisode(episode) ?
      button('Konfirmasi penerimaan', 'acceptHandover', 'check', 'outline', { episode: episode.id, item: item.id }) : '') + '</article>');
  return panel('Operan shift', 'Ringkasan SBAR dan tugas yang dibawa ke shift berikutnya.', items.length ? '<div class="record-list">' + items.join('') +
    '</div>' : empty('Belum ada operan.'), role(state) === 'nurse' && ['care', 'plan'].includes(episode.status) ?
    button('Buat operan', 'handover', 'plus', 'outline', { episode: episode.id }) : '');
}

function dischargePanel(state, episode) {
  const actions = [];
  if (role(state) === 'doctor' && ['care', 'plan'].includes(episode.status)) actions.push(button('Catat evaluasi', 'plan', 'plus', 'outline', { episode: episode.id }));
  if (clinicians(state) && episode.status === 'plan') actions.push(button('Catat keluar aktual', 'exit', 'check', 'primary', { episode: episode.id }));
  return panel('Evaluasi dan luaran', 'Keputusan klinis, resume, dan serah terima pasien.',
    episode.plan ? detailList([
      ['Keputusan', episode.plan.outcome + (episode.plan.urgent ? ' (mendesak)' : '')], ['Waktu keputusan', date(episode.plan.at)], ['Tujuan rujukan', episode.plan.destination],
      ['Kondisi saat dirujuk', episode.plan.condition],
      ['Resume medis', episode.plan.resume], ['Edukasi / tindak lanjut', episode.plan.education],
      ['Waktu keluar aktual', episode.exit ? date(episode.exit.at) : 'Belum tercatat'], ['Serah terima', episode.exit?.text],
    ]) + planHistory(state, episode) : empty('Belum ada keputusan evaluasi. Dokter mencatat lanjut rawat, pulang, atau rujuk dari tombol Catat evaluasi.'),
    '<div class="button-row">' + actions.join('') + '</div>');
}

function planHistory(state, episode) {
  const plans = episode.plans ?? [];
  if (plans.length < 2) return '';
  return '<details class="history"><summary>Riwayat keputusan (' + plans.length + ' versi)</summary><ol>' + [...plans].reverse().map(item =>
    '<li><strong>' + h('Versi ' + item.version + ' · ' + item.outcome) + '</strong><small>' + h([person(state, item.author), date(item.at),
      item.destination && 'Tujuan ' + item.destination, item.resume && 'Resume: ' + item.resume].filter(Boolean).join(' · ')) + '</small></li>').join('') + '</ol></details>';
}

function clinicalOverview(state, episode) {
  const current = episode.notes.filter(note => !episode.notes.some(item => item.previous === note.id));
  const latest = type => sorted(current.filter(item => item.type === type), 'at')[0];
  const observation = latest('observation');
  const visit = latest('visit');
  const assessment = sorted(current.filter(item => item.type.startsWith('assessment')), 'at')[0];
  const outstanding = episode.tasks.filter(openTask).length;
  const pending = episode.orders.filter(order => order.type !== 'medication' && !order.result).length;
  const action = episode.actions.at(-1);
  const meds = episode.orders.filter(order => order.type === 'medication');
  const moves = episode.placements.slice(1);
  return panel('Perkembangan dan pekerjaan', 'Ringkasan klinis dan operasional episode.', detailList([
    ['Asesmen terakhir', assessment ? person(state, assessment.author) + ' · ' + date(assessment.at) + ' · ' + assessment.text : 'Belum tercatat'],
    ['Visite terakhir', visit ? person(state, visit.author) + ' · ' + date(visit.at) + ' · ' + visit.text : 'Belum tercatat'],
    ['Observasi terakhir', observation ? observation.metric + ' ' + observation.value + ' ' + observation.unit + ' · ' + date(observation.at) : 'Belum tercatat'],
    ['Tindakan terakhir', action ? itemName(state, action.service) : 'Belum tercatat'],
    ['Instruksi terbuka', outstanding + ' tugas'], ['Hasil penunjang', pending + ' menunggu · ' + episode.orders.filter(order => order.result).length + ' tersedia'],
    ['Obat', meds.length + ' resep · ' + meds.filter(order => order.dispensing || order.dispensings?.length).length + ' sudah diserahkan farmasi'],
    ['Mutasi terakhir', moves.length ? moves.at(-1).bed + ' · ' + date(moves.at(-1).start) : 'Belum ada mutasi'],
  ]));
}

function waitingBanner(state, episode) {
  if (episode.status !== 'waiting') return '';
  const here = state.beds.filter(bed => bed.room === episode.room && bed.status === 'ready').length;
  const elsewhere = state.beds.filter(bed => bed.room !== episode.room && bed.status === 'ready').length;
  return '<p class="banner warning" role="status">' + icon('clock') + '<span><strong>Menunggu Penempatan.</strong> Ruang tujuan ' + h(episode.roomName) + ': ' +
    (here ? here + ' bed siap.' : 'belum ada bed siap.') + (elsewhere ? ' Ruang lain: ' + elsewhere + ' bed siap.' : '') +
    ' Pasien tetap dipantau sesuai SOP selama menunggu. Pilih Cek ulang bed untuk memperbarui ketersediaan.</span></p>';
}

export function episodeView(state, id, tab, bodyOnly = false) {
  const episode = state.episodes.find(item => item.id === id);
  if (!episode) return heading('Episode tidak tersedia', 'Pilih episode yang berada dalam cakupan akun Anda.', link('Pemantauan Rawat Inap', 'monitoring', 'arrow')) + empty('Tidak ada episode untuk ditampilkan.');
  const attrs = { episode: id };
  const active = ['care', 'plan'].includes(episode.status);
  const actions = [];
  if (episode.status === 'waiting' && ['nurse', 'admin', 'loket'].includes(role(state))) {
    actions.push(button('Tetapkan bed', 'assign', 'bed', 'primary', attrs), button('Cek ulang bed', 'recheck', 'refresh', 'outline', attrs));
  }
  if (role(state) === 'nurse' && active) {
    actions.push(button('Tambah dokter', 'team', 'plus', 'outline', attrs), button('Pindah ruang', 'transfer', 'swap', 'outline', attrs));
  }
  if (episode.details && active && clinicians(state)) actions.push(button(episode.allergyCheck ? 'Perbarui alergi' : 'Catat alergi', 'allergy', 'alert', 'outline', attrs),
    button('Tambah catatan', 'note', 'plus', 'primary', attrs));
  if (episode.bill) actions.push(link('Rincian biaya', 'billing/' + episode.id, 'bill', 'outline'));
  const tabs = [['overview', 'Ringkasan']];
  if (episode.details) tabs.push(['notes', 'CPPT'], ['observations', 'Observasi'], ['care', 'Tugas, Tindakan & BMHP'], ['medication', 'Obat & eMAR'], ['lab', 'Penunjang'], ['discharge', 'Pulang & Rujuk']);
  if (episode.orders && !episode.details) tabs.push([role(state) === 'pharmacy' ? 'medication' : 'lab', 'Order unit']);
  const activeTab = tabs.some(([key]) => key === tab) ? tab : 'overview';
  const navigation = tabs.length > 1 ? '<nav class="tabs" aria-label="Bagian episode">' + tabs.map(([key, label]) =>
    '<a href="#episode/' + h(id) + '/' + key + '"' + (key === activeTab ? ' aria-current="page"' : '') + '>' + h(label) + '</a>').join('') + '</nav>' : '';
  let contents;
  switch (activeTab) {
    case 'notes':
    case 'observations': contents = '<div id="episode-react"></div>'; break;
    case 'care': contents = tasksPanel(state, episode) + actionsPanel(state, episode) + suppliesPanel(state, episode) + handoversPanel(state, episode); break;
    case 'medication': contents = panel('Resep dan pemberian obat', 'Penyerahan farmasi dan pemberian aktual tercatat terpisah.',
      orderList(state, episode, 'medication'), role(state) === 'doctor' && active ? button('Buat resep', 'order', 'plus', 'primary', { ...attrs, type: 'medication' }) : ''); break;
    case 'lab': contents = panel('Pemeriksaan penunjang', 'Permintaan, hasil, dan tindak lanjut pada episode yang sama.',
      orderList(state, episode, 'support'), role(state) === 'doctor' && active ? button('Buat order', 'order', 'plus', 'primary', { ...attrs, type: 'support' }) : ''); break;
    case 'discharge': contents = dischargePanel(state, episode); break;
    default: contents = detailsPanel(state, episode) + (episode.details ? clinicalOverview(state, episode) + placementPanel(state, episode) +
      (episode.plan ? dischargePanel(state, episode) : '') : '');
  }
  if (bodyOnly) return contents;
  return '<a class="back-link" href="#monitoring">' + icon('back') + 'Kembali ke pemantauan</a>' +
    '<div class="patient-header"><div class="patient-identity"><span class="avatar large">' + h(initials(episode.name)) + '</span><div><div class="identity-title"><h1>' +
    h(episode.name) + '</h1>' + status(episode) + '</div><p>' + h([episode.rm, episode.id, episode.gender, episode.bed ?? (episode.lastBed && episode.lastBed + ' (terakhir)')].filter(Boolean).join(' · ')) +
    '</p></div></div><div class="button-row">' + actions.join('') + '</div></div>' + waitingBanner(state, episode) +
    (episode.details && active && !episode.allergyCheck ? '<p class="banner warning" role="note">' + icon('alert') +
      'Status alergi belum diverifikasi. Pemberian obat tidak dapat dicatat “Diberikan” sebelum status alergi dicatat.</p>' : '') +
    navigation + contents;
}

function switchPanel(account, noun) {
  return panel('Akun ' + noun, 'Pilih akun demo untuk membuka daftar kerja profesi ini.',
    '<div class="record-list"><div class="button-row">' + button('Ganti akun demo', 'session', 'users', 'primary', { user: account }) + '</div></div>');
}

export function workView(state, lane, episodeId) {
  const map = {
    nurse: ['Stasiun perawat', 'Kelola antrean penempatan, tugas, dan operan shift.', 'nurse', 'perawat'],
    doctor: ['Ruang kerja dokter', 'Tinjau pasien penugasan, hasil baru, dan evaluasi.', 'doctor', 'dokter'],
    pharmacy: ['Farmasi', 'Resep dan penyerahan farmasi simulasi.', 'pharmacy', 'farmasi'],
    support: ['Penunjang', 'Daftar order dan hasil pemeriksaan simulasi.', 'lab', 'penunjang'],
  };
  const [title, desc, account, noun] = map[lane];
  // Admin dapat membuka semua ruang kerja untuk membaca; aksi tulis tetap tersedia hanya untuk profesi terkait.
  const allowed = lane === 'support' ? ['admin', 'lab', 'radiology'] : [account, 'admin'];
  if (!allowed.includes(role(state))) return heading(title, desc) + switchPanel(account, noun);
  if (episodeId && ['pharmacy', 'support'].includes(lane)) {
    const episode = state.episodes.find(item => item.id === episodeId);
    return heading(title, desc, link('Kembali ke daftar', lane, 'back', 'outline')) +
      (episode ? panel(episode.name, episode.rm + ' · ' + episode.id,
        orderList(state, episode, lane === 'pharmacy' ? 'medication' : 'support'),
        link('Buka episode', 'episode/' + episode.id, 'arrow', 'text'))
        : empty('Episode tidak ditemukan dalam cakupan akses akun Anda.'));
  }
  if (lane === 'pharmacy') {
    const hasOpenPrescription = subject => subject.orders.some(order =>
      order.type === 'medication' && !order.stop && !['Diserahkan', 'Diretur'].includes(order.status));
    const visits = state.visits.filter(visit => visit.orders?.some(order => order.type === 'medication'));
    const openVisits = visits.filter(hasOpenPrescription);
    const closedVisits = visits.filter(visit => !hasOpenPrescription(visit));
    const visitPanel = visit => panel(visit.name, visit.rm + ' · ' + visit.id + ' · ' + (visit.poli || visit.unit), orderList(state, visit, 'medication', 'visit'));
    const open = state.episodes.filter(hasOpenPrescription);
    const rest = state.episodes.filter(episode => !open.includes(episode));
    const stockRows = state.items.filter(item => ['obat', 'bmhp'].includes(item.kind)).map(item => [
      '<strong>' + h(item.name) + '</strong><small>' + h(item.id + ' · ' + (item.kind === 'obat' ? 'Obat' : 'BMHP')) + '</small>', h((state.stock[item.id] ?? 0) + ' ' + item.unit),
      h(state.stockLedger.filter(row => row.item === item.id).slice(0, 1).map(row => (row.delta > 0 ? '+' : '') + row.delta + ' · ' + row.reason + ' · ' + date(row.at))[0] ?? '—')]);
    return heading(title, 'Verifikasi resep, periksa stok, serahkan (boleh parsial), dan catat retur. Pemberian ke pasien dicatat perawat di eMAR.',
      button('Catat penerimaan stok', 'stockIn', 'plus', 'outline')) +
      openVisits.map(visitPanel).join('') +
      (open.length ? open.map(episode => panel(episode.name, episode.rm + ' · ' + episode.id + ' · ' + episode.roomName + (episode.bed ? ' · ' + episode.bed : '') +
        (episode.allergy ? ' · ' + episode.allergy : ''), orderList(state, episode, 'medication'),
        link('Buka episode', 'episode/' + episode.id + '/medication', 'arrow', 'text'))).join('') : '') +
      (!open.length && !openVisits.length ? panel('Antrean resep', '', empty('Tidak ada resep yang menunggu verifikasi atau penyerahan.', 'check')) : '') +
      panel('Stok obat dan BMHP', 'Saldo berkurang satu kali per penyerahan atau pemakaian, bertambah saat retur atau penerimaan.', table(['Barang', 'Saldo', 'Mutasi terakhir'], stockRows, 'Stok farmasi')) +
      (closedVisits.length ? '<details class="history panel"><summary>Riwayat resep Poli/IGD (' + closedVisits.length + ' kunjungan)</summary>' +
        closedVisits.map(visitPanel).join('') + '</details>' : '') +
      (rest.length ? '<details class="history panel"><summary>Resep selesai atau dihentikan (' + rest.length + ' episode)</summary>' +
        rest.map(episode => panel(episode.name, episode.rm + ' · ' + episode.id, orderList(state, episode, 'medication'))).join('') + '</details>' : '');
  }
  if (lane === 'support') {
    const visitOrders = state.visits.map(visit => ({
      ...visit, orders: (visit.orders ?? []).filter(order => order.type !== 'medication'),
    })).filter(visit => visit.orders.length);
    return heading(title, desc) +
      (visitOrders.length ? visitOrders.map(visit => panel(visit.name + ' · Kunjungan ' + (visit.poli || 'IGD'), visit.rm + ' · ' + visit.id,
        '<div class="record-list">' + visit.orders.map(order => '<article class="record"><div class="record-title"><div><strong>' + h(order.text) + '</strong><small>' +
          h(orderTypes[order.type] + ' · ' + order.id + ' · ' + person(state, order.author) + ' · ' + date(order.at)) + '</small></div>' + badge(order.status, order.result ? 'green' : 'amber') + '</div>' +
          (order.result ? '<p><strong>Hasil:</strong> ' + h(order.result.text) + '</p>' : role(state) === order.type ? '<div class="button-row">' + button('Catat hasil', 'result', 'plus', 'outline', { visit: visit.id, item: order.id }) + '</div>' : '<p class="muted">Menunggu hasil dari unit penunjang.</p>') +
          '</article>').join('') + '</div>')).join('') : '') +
      (state.episodes.length ? state.episodes.map(episode => panel(episode.name + ' · Rawat inap', episode.rm + ' · ' + episode.id, orderList(state, episode, 'support'),
        link('Buka episode', 'episode/' + episode.id, 'arrow', 'text'))).join('') : '') +
      (!visitOrders.length && !state.episodes.length ? panel('Antrean order', '', empty('Belum ada order untuk akun ini.')) : '');
  }
  const active = state.episodes.filter(liveEpisode);
  const todo = active.flatMap(episode => episode.tasks.filter(openTask).map(task => [episode, task]));
  const incoming = active.filter(episode => episode.handovers.some(item => item.recipient === state.user.id && !item.accepted));
  return heading(title, desc) +
    (lane === 'nurse' ? placementQueue(state) +
      panel('Pekerjaan terbuka', 'Instruksi aktif dan pekerjaan yang ditunda.', table(['Pasien', 'Instruksi', 'Jadwal', 'Status', 'Aksi'],
        todo.map(([episode, task]) => [episodeLink(episode), h(task.title) + (task.reason ? '<small>' + h(task.reason) + '</small>' : ''),
          h(date(task.due)), badge(task.status, 'amber'), role(state) === 'nurse' ? button('Catat pekerjaan', 'performTask', 'check', 'text', { episode: episode.id, item: task.id }) : '—']),
      'Daftar tugas perawat')) + panel('Operan untuk saya', '', table(['Pasien', 'Aksi'], incoming.map(episode => [
        episodeLink(episode), link('Buka operan', 'episode/' + episode.id + '/care', 'arrow', 'text'),
      ]), 'Operan masuk')) : '') + panel('Pasien dalam perawatan', '', patientTable(active.filter(episode => episode.status !== 'waiting')));
}

export function integrationView(state) {
  return heading('Pemantauan integrasi', 'Simulasi pengiriman dan rekonsiliasi berdasarkan ID episode.',
    button('Simulasikan kiriman', 'integrate', 'plus', 'primary')) +
    panel('Log pengiriman', 'Lingkungan simulasi SATUSEHAT dan BPJS.',
      table(['Episode', 'Layanan', 'Status', 'Referensi penerima', 'Tindak lanjut'], state.integrations.map(item => [
        h(item.episode), h(item.target), badge(item.status, item.status === 'Terkonfirmasi' ? 'green' : 'amber') + '<small>' + h(item.message) + '</small>',
        h(item.externalId) + '<small>' + h(date(item.at)) + '</small>',
        item.status !== 'Terkonfirmasi' ? button('Rekonsiliasi', 'reconcile', 'refresh', 'outline', { item: item.key }) : h(item.checks ? 'Sudah dicocokkan' : 'Diterima'),
      ]), 'Log pengiriman simulasi'));
}

export function masterView(state) {
  return heading('Pengaturan fasilitas', 'Kelola ruang, bed, shift, dan layanan yang tersedia.', button('Ubah konfigurasi', 'config', 'settings', 'outline')) +
    panel('Konfigurasi', '', detailList([['Fasilitas', state.settings.facilityName], ['Shift', state.settings.shifts.join(', ')],
      ['Radiologi', state.settings.radiology ? 'Aktif' : 'Nonaktif'], ['Akun demo', state.users.length + ' akun lintas profesi']])) +
    panel('Master ruang', '', table(['Kode', 'Ruang', 'Blok', 'Lantai', 'Kelas', 'Bed', 'Aksi'], state.rooms.map(room => [
      h(room.id), h(room.name), h(room.block), h(room.floor), h(room.className), h(state.beds.filter(bed => bed.room === room.id).length),
      button('Tambah bed', 'addBed', 'plus', 'text', { room: room.id }),
    ]), 'Master ruang'), button('Tambah ruang', 'addRoom', 'plus', 'primary')) +
    panel('Jejak audit', 'Riwayat perubahan yang berhasil disimpan.', table(['Waktu', 'Akun', 'Aksi', 'Episode / Objek'],
      state.audit.map(item => [h(date(item.at)), h(person(state, item.actor)), h(item.action), h([item.episode, item.subject].filter(Boolean).join(' · ') || '—')]), 'Jejak audit'));
}

export function reportView(state) {
  const start = dateInput(new Date(Date.parse(state.now) - 7 * 86_400_000)).slice(0, 10) + 'T00:00';
  return heading('Laporan BOR', 'Hitung jam hunian dibandingkan jam bed operasional pada periode yang dipilih.') +
    '<section class="panel"><form id="report-form" class="filters"><label><span>Mulai periode (WIB)</span><input type="datetime-local" name="start" required value="' +
    h(start) + '"></label><label><span>Akhir periode (WIB)</span><input type="datetime-local" name="end" required value="' +
    h(dateInput(state.now)) + '"></label><button class="button primary" type="submit">' + icon('chart') +
    'Hitung BOR</button></form><p id="report-feedback" class="result-count" role="status">Pilih periode untuk menghitung BOR simulasi.</p><div id="report-results"></div></section>';
}

export function reportResults(rows) {
  return table(['Ruang', 'Jam huni', 'Jam bed operasional', 'BOR', 'Sumber hunian'], rows.map(row => [
    h(row.room) + (row.anomalies?.length ? '<small class="warn-text">' + h(row.anomalies.length + ' periode di luar kapasitas aktif tidak dihitung') + '</small>' : ''),
    number(row.occupied), number(row.denominator), row.percent === null ? 'Tidak tersedia<small>Tidak ada jam bed operasional</small>' : number(row.percent) + '%',
    row.breakdown.length ? '<details><summary>' + row.breakdown.length + ' periode</summary>' + row.breakdown.map(item =>
      '<p><a href="#episode/' + h(item.episode) + '">' + h(item.episode) + '</a> · ' + h(item.bed) + ' · ' + number(item.hours) + ' jam</p>').join('') +
      '</details>' : 'Tidak ada hunian',
  ]), 'Laporan BOR periodik');
}

export const visitTone = { exam: 'amber', examining: 'blue', awaitingResult: 'amber', newResult: 'blue', inpatient: 'blue', done: 'neutral', referred: 'neutral', admitted: 'green' };

function visitActions(state, visit) {
  const actions = [];
  actions.push(link('Buka', 'visit/' + visit.id, 'chevron', 'text'));
  if (canRegister(state) && !visit.episode && visit.status !== 'referred') {
    const variant = visit.status === 'inpatient' && visit.decision?.outcome === 'Rawat Inap' ? 'primary' : 'outline';
    actions.push(button('Daftarkan Rawat Inap', 'admit', 'arrow', variant, { visit: visit.id, rm: visit.rm }));
  }
  if (visit.episode && state.episodes.some(episode => episode.id === visit.episode)) actions.push(link('Buka episode ' + visit.episode, 'episode/' + visit.episode, 'arrow', 'text'));
  return '<div class="button-row">' + actions.join('') + '</div>';
}

export function visitTable(state, visits) {
  return '<div class="patient-table">' + table(['Pasien / RM', 'Kunjungan', 'Penjamin', 'Keluhan dan keputusan', 'Status', 'Aksi'], visits.map(visit => [
    '<strong>' + h(visit.name) + '</strong><small>' + h(visit.rm + ' · Lahir ' + birthDate(visit.birth)) + '</small>',
    '<strong>' + h(visit.id) + '</strong><small>' + h((visit.poli || 'IGD') + ' · ' + when(visit.at, state.now)) + '</small>',
    h(visit.payer),
    h(visit.reason) + (visit.decision ? '<small>' + h('Keputusan: ' + visit.decision.outcome + ' · ' + person(state, visit.decision.author) + ' · ' + visit.decision.text) + '</small>' : ''),
    badge(visit.statusLabel, visitTone[visit.phase ?? visit.status]), visitActions(state, visit),
  ]), 'Daftar kunjungan', 'Belum ada kunjungan yang cocok. Daftarkan pasien dari tombol Daftarkan pasien, atau ubah filter.') + '</div>';
}

export function filterVisits(state, filter) {
  const query = (filter.query ?? '').trim().toLocaleLowerCase('id');
  return state.visits.filter(visit => (!filter.unit || filter.unit === visit.unit) && (!filter.status || visit.status === filter.status) &&
    (!query || [visit.name, visit.rm, visit.id].some(value => value?.toLowerCase().includes(query))));
}
