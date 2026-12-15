export async function api(path, payload, signal) {
  let response;
  try {
    response = await fetch(path, {
      signal,
      ...(payload && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(payload
      ? 'Koneksi terputus. Coba kirim kembali formulir yang sama.'
      : 'Koneksi ke server terputus. Coba muat ulang.');
  }
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error ?? 'Permintaan gagal.'), { data });
  return data;
}

export function readForm(form) {
  const input = Object.fromEntries(new FormData(form));
  for (const [key, value] of Object.entries(input)) {
    if (form.elements.namedItem(key)?.type === 'datetime-local' && value) {
      input[key] = new Date(value + '+07:00').toISOString();
    }
  }
  return input;
}
