const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

export function stayDuration(from, to) {
  if (!from || !to) return '—';
  const totalMinutes = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / MINUTE_MS));
  if (totalMinutes < 60) return totalMinutes + ' mnt';
  const totalHours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (totalHours < 24) return totalHours + ' jam' + (mins ? ' ' + mins + ' mnt' : '');
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return days + ' hari' + (hours ? ' ' + hours + ' jam' : '');
}

export function roomGroups(rooms = []) {
  return [...new Set(rooms.map(room => (room.group ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
}

export function scopedRooms(rooms = [], { group = '', roomId = '', includeInactive = false } = {}) {
  return rooms.filter(room =>
    (includeInactive || room.active !== false) &&
    (!group || (room.group ?? '').trim() === group) &&
    (!roomId || room.id === roomId));
}

export function activePlacedEpisodes(episodes = []) {
  return episodes.filter(episode => ['care', 'plan'].includes(episode.status));
}

export function roomOperationalSummary(state, room, episodes = state.episodes ?? []) {
  const roomBeds = (state.beds ?? []).filter(bed => bed.room === room.id);
  const bedIds = new Set(roomBeds.map(bed => bed.id));
  const isActiveRoom = room.active !== false;
  const operationalBeds = isActiveRoom ? roomBeds.filter(bed => bed.status !== 'inactive').length : 0;
  const occupiedBeds = roomBeds.filter(bed => bed.status === 'occupied').length;
  const readyBeds = isActiveRoom ? roomBeds.filter(bed => bed.status === 'ready').length : 0;
  const cleaningBeds = roomBeds.filter(bed => bed.status === 'cleaning').length;
  const inactiveBeds = roomBeds.filter(bed => bed.status === 'inactive').length;
  const occupants = activePlacedEpisodes(episodes).filter(episode => episode.room === room.id || (episode.bed && bedIds.has(episode.bed)));
  const activePatients = new Set(occupants.map(episode => episode.rm)).size;
  const waitingEpisodes = episodes.filter(episode => episode.status === 'waiting' && episode.room === room.id);
  const pendingBills = state.roomPendingBills?.[room.id] ?? episodes.filter(episode =>
    episode.status === 'closed' && episode.room === room.id && episode.bill && episode.bill.status !== 'final').length;
  const occupancyPercent = operationalBeds > 0 ? (occupiedBeds / operationalBeds) * 100 : null;
  return {
    room,
    isActiveRoom,
    operationalBeds,
    occupiedBeds,
    readyBeds,
    cleaningBeds,
    inactiveBeds,
    occupants,
    activePatients,
    waitingEpisodes,
    pendingBills,
    occupancyPercent,
  };
}

export function workspaceSummary(state, { group = '', roomId = '', includeInactive = false } = {}) {
  const rooms = scopedRooms(state.rooms ?? [], { group, roomId, includeInactive });
  const summaries = rooms.map(room => roomOperationalSummary(state, room, state.episodes ?? []));
  const allOccupants = summaries.flatMap(summary => summary.occupants);
  const activePatients = new Set(allOccupants.map(episode => episode.rm)).size;
  const occupiedBeds = summaries.reduce((sum, summary) => sum + summary.occupiedBeds, 0);
  const readyBeds = summaries.reduce((sum, summary) => sum + summary.readyBeds, 0);
  const operationalBeds = summaries.reduce((sum, summary) => sum + summary.operationalBeds, 0);
  const cleaningBeds = summaries.reduce((sum, summary) => sum + summary.cleaningBeds, 0);
  const pendingBills = summaries.reduce((sum, summary) => sum + summary.pendingBills, 0);
  const occupancyPercent = operationalBeds > 0 ? (occupiedBeds / operationalBeds) * 100 : null;
  const roomSet = new Set(rooms.map(room => room.id));
  const waiting = (state.episodes ?? []).filter(episode => episode.status === 'waiting' && roomSet.has(episode.room));
  return {
    rooms: summaries,
    totals: {
      activePatients,
      occupiedBeds,
      readyBeds,
      operationalBeds,
      cleaningBeds,
      pendingBills,
      occupancyPercent,
    },
    waiting,
    groups: roomGroups(state.rooms ?? []),
  };
}

const effectiveAdmin = row => row.corrections?.at(-1) ?? row;
const sumQty = rows => (rows ?? []).reduce((total, row) => total + row.qty, 0);

export function episodeFollowUps(episode) {
  if (!episode?.details) return [];
  const items = [];
  for (const task of episode.tasks ?? []) {
    if (['Terbuka', 'Ditunda'].includes(task.status)) {
      items.push({ kind: 'Tindakan / Tugas', title: task.title, status: task.status, at: task.due });
    }
  }
  for (const order of episode.orders ?? []) {
    if (order.type !== 'medication') {
      if (!order.result) {
        items.push({ kind: order.type === 'radiology' ? 'Radiologi' : 'Lab', title: order.text, status: 'Menunggu hasil', at: order.at });
      } else if (!order.review) {
        items.push({ kind: order.type === 'radiology' ? 'Radiologi' : 'Lab', title: order.text, status: 'Hasil perlu ditinjau', at: order.result.at });
      }
      continue;
    }
    if (!order.stop && order.purpose === 'Selama dirawat') {
      const net = order.dispensings ? sumQty(order.dispensings) - sumQty(order.returns) : (order.dispensing ? Infinity : 0);
      const given = (order.administrations ?? []).reduce((total, row) => {
        const cur = effectiveAdmin(row);
        return total + (cur.status === 'Diberikan' ? cur.qty ?? 0 : 0);
      }, 0);
      if (!order.verification) {
        items.push({ kind: 'Resep', title: order.text, status: 'Menunggu verifikasi farmasi', at: order.at });
      } else if (net === 0) {
        items.push({ kind: 'Resep', title: order.text, status: 'Menunggu penyerahan farmasi', at: order.at });
      } else if (net - given > 0) {
        items.push({
          kind: 'Obat (eMAR)',
          title: order.text + ' · ' + order.schedule,
          status: Number.isFinite(net) ? 'Jadwal pemberian (sisa ' + (net - given) + ')' : 'Jadwal pemberian terbuka',
          at: order.at,
        });
      }
    }
  }
  if (episode.plan && episode.plan.outcome !== 'Lanjut rawat' && episode.status !== 'closed') {
    items.push({
      kind: episode.plan.outcome === 'Rujuk RS' ? 'Rujukan' : 'Rencana Pulang',
      title: episode.plan.outcome + (episode.plan.destination ? ' · ' + episode.plan.destination : ''),
      status: 'Menunggu proses pulang',
      at: episode.plan.at,
    });
  }
  return items.sort((a, b) => Date.parse(a.at ?? 0) - Date.parse(b.at ?? 0));
}

export function episodeAttentionNotes(episode) {
  if (!episode?.details) return { restricted: true, items: [] };
  const items = [];
  if (!episode.allergyCheck) {
    items.push({ tone: 'amber', text: 'Status alergi belum diverifikasi' });
  } else if (episode.allergyCheck.status === 'Ada alergi') {
    items.push({ tone: 'amber', text: episode.allergy, at: episode.allergyCheck.at });
  }
  if (episode.plan?.urgent && episode.status !== 'closed') {
    items.push({ tone: 'amber', text: 'Rujukan mendesak ke ' + episode.plan.destination, at: episode.plan.at });
  }
  for (const task of episode.tasks ?? []) {
    if (task.status === 'Ditunda') {
      items.push({ tone: 'amber', text: 'Instruksi ditunda: ' + task.title + (task.reason ? ' (' + task.reason + ')' : ''), at: task.history?.at(-1)?.at });
    }
  }
  for (const order of episode.orders ?? []) {
    if (order.type !== 'medication') continue;
    for (const row of order.administrations ?? []) {
      const current = effectiveAdmin(row);
      if (['Tidak diberikan', 'Ditolak'].includes(current.status)) {
        items.push({ tone: 'amber', text: order.text + ' ' + current.status.toLowerCase() + (row.text ? ': ' + row.text : ''), at: row.at });
      }
    }
  }
  const latestNote = [...(episode.notes ?? [])]
    .filter(note => note.type !== 'observation' && !episode.notes.some(other => other.previous === note.id))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || Date.parse(b.recordedAt) - Date.parse(a.recordedAt))[0];
  if (latestNote) {
    items.push({ tone: 'neutral', text: latestNote.text, at: latestNote.at });
  }
  return { restricted: false, items };
}

export function episodeReceivedServices(state, episode) {
  if (!episode) return [];
  const items = [];
  const itemById = id => (state.items ?? []).find(entry => entry.id === id);
  const roomByBed = bedId => {
    const bed = (state.beds ?? []).find(entry => entry.id === bedId);
    return (state.rooms ?? []).find(entry => entry.id === bed?.room);
  };
  for (const place of episode.placements ?? []) {
    const room = roomByBed(place.bed);
    items.push({
      key: 'place-' + place.id,
      at: place.start,
      type: 'Akomodasi Kamar',
      name: (room?.name ?? episode.roomName) + ' · Bed ' + place.bed,
      detail: place.reason,
      author: place.author,
      status: place.end ? 'Selesai (' + stayDuration(place.start, place.end) + ')' : 'Aktif',
    });
  }
  if (episode.details) {
    for (const note of episode.notes ?? []) {
      if (note.type === 'visit' && !note.previous) {
        items.push({
          key: 'visit-' + note.id,
          at: note.at,
          type: 'Visite Dokter',
          name: 'Visite dokter' + (note.diagnosis ? ' · ' + note.diagnosis : ''),
          detail: note.text,
          author: note.author,
          status: 'Tercatat',
        });
      }
    }
    for (const action of episode.actions ?? []) {
      const catalog = itemById(action.service);
      items.push({
        key: 'act-' + action.id,
        at: action.at,
        type: 'Tindakan',
        name: (catalog?.name ?? action.service) + ' × ' + action.qty,
        detail: action.text,
        author: action.author,
        status: 'Selesai',
      });
    }
    for (const order of episode.orders ?? []) {
      if (order.type === 'medication') {
        const given = (order.administrations ?? []).reduce((sum, row) => {
          const cur = effectiveAdmin(row);
          return sum + (cur.status === 'Diberikan' ? cur.qty ?? 0 : 0);
        }, 0);
        items.push({
          key: 'ord-' + order.id,
          at: order.at,
          type: 'Obat / Resep',
          name: order.text + ' (' + order.dose + ')',
          detail: [order.route, order.schedule, order.purpose, given > 0 ? 'Diberikan ' + given : ''].filter(Boolean).join(' · '),
          author: order.author,
          status: order.status,
        });
      } else {
        items.push({
          key: 'ord-' + order.id,
          at: order.at,
          type: order.type === 'radiology' ? 'Radiologi' : 'Pemeriksaan Lab',
          name: order.text,
          detail: order.result ? 'Hasil: ' + order.result.text : 'Order penunjang',
          author: order.author,
          status: order.result ? (order.review ? 'Hasil ditinjau' : 'Hasil tersedia') : order.status,
        });
      }
    }
    for (const supply of episode.supplies ?? []) {
      const catalog = itemById(supply.item);
      items.push({
        key: 'sup-' + supply.id,
        at: supply.at,
        type: 'BMHP',
        name: (catalog?.name ?? supply.item) + ' × ' + supply.qty + (catalog?.unit ? ' ' + catalog.unit : ''),
        detail: supply.text || (supply.action ? 'Terkait tindakan ' + supply.action : ''),
        author: supply.author,
        status: supply.action ? 'Terkait tindakan' : 'Terpakai',
      });
    }
  }
  return items.sort((a, b) => Date.parse(b.at ?? 0) - Date.parse(a.at ?? 0));
}

export { DAY_MS, HOUR_MS };
