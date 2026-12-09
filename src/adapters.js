import { services } from './master.js';

export function sourceCharges(episode) {
  return [
    ...episode.placements.map(place => ({
      id: place.id, label: 'Kamar · ' + place.bed, tariff: 'KAMAR-' + place.bed.split('-')[0],
      start: place.start, end: place.end, quantity: place.end ? (Date.parse(place.end) - Date.parse(place.start)) / 3_600_000 : null,
      unit: 'jam',
    })),
    ...episode.actions.map(action => {
      const service = services.find(item => item.id === action.service);
      return { id: action.id, label: service.name, tariff: service.tariff, start: action.at, end: null, quantity: action.qty, unit: 'tindakan' };
    }),
  ].map(item => ({ ...item, registration: episode.registration, status: 'Menunggu aturan tarif' }));
}

export function simulatedCashier(state, episode, actor, now) {
  const previous = state.billing[episode.id];
  // Keyed by source ID: a resend replaces each item instead of adding a duplicate row.
  const items = Object.fromEntries(sourceCharges(episode).map(charge => [charge.id, charge]));
  state.billing[episode.id] = {
    items, at: now, by: actor.id, status: 'Terkirim ke kasir simulasi',
    sends: (previous?.sends ?? 0) + 1, firstAt: previous?.firstAt ?? previous?.at ?? now,
  };
  return Object.keys(items).length;
}

export function simulatedIntegration(state, episode, target, requestId, ambiguous, now) {
  const key = episode.id + ':' + target + ':' + requestId;
  const existing = state.integrations.find(item => item.key === key);
  if (existing) return existing;
  const item = {
    key, target, requestId, episode: episode.id, at: now, checks: 0,
    status: ambiguous ? 'Perlu rekonsiliasi' : 'Terkonfirmasi',
    message: ambiguous ? 'Respons simulasi terputus setelah penerima menyimpan kiriman.' : 'Diterima oleh layanan simulasi.',
    externalId: target + '-SIM-' + (state.integrations.length + 1),
  };
  state.integrations.push(item);
  return item;
}
