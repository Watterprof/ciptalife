import { episodeBill } from './billing.js';

// Pengiriman simulasi memakai baris biaya yang sama dengan halaman Kasir; status pengiriman terpisah dari pembayaran.
export function simulatedCashier(state, episode, actor, now) {
  const previous = state.billing[episode.id];
  // Kunci per baris sumber: kirim ulang mengganti baris yang sama, bukan menambah baris ganda.
  const items = Object.fromEntries(episodeBill(state, episode, now).lines.map(line => [line.key, { ...line, registration: episode.registration }]));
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
