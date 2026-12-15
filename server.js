import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execute, monthlyReport, occupancyReport, RequestError, searchPatients, snapshot } from './src/domain.js';
import { users } from './src/master.js';
import { openStore } from './src/store.js';

const assetTypes = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', avif: 'image/avif' };
const defaultUser = users.find(user => user.id === 'admin');

function json(response, status, data, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  response.end(JSON.stringify(data));
}

async function body(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new RequestError(415, 'Gunakan data JSON.');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 32_768) throw new RequestError(413, 'Ukuran data melebihi batas.');
    chunks.push(chunk);
  }
  try {
    const input = JSON.parse(Buffer.concat(chunks));
    if (!input || Array.isArray(input) || typeof input !== 'object') throw new Error('Expected object');
    return input;
  } catch {
    throw new RequestError(400, 'Data formulir tidak valid.');
  }
}

export function localServer(filename = process.env.CIPTALIFE_DB ?? './data/ciptalife.sqlite') {
  const store = openStore(filename);
  const sessions = new Map();
  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    try {
      const url = new URL(request.url, 'http://localhost');
      const { pathname } = url;
      const token = request.headers.cookie?.match(/(?:^|;\s*)ciptalife_session=([^;]+)/)?.[1];
      const user = sessions.get(token) ?? defaultUser;
      if (request.method === 'POST' && request.headers.origin && new URL(request.headers.origin).host !== request.headers.host) {
        throw new RequestError(403, 'Permintaan harus berasal dari aplikasi lokal.');
      }
      if (request.method === 'POST' && pathname === '/api/session') {
        const input = await body(request);
        const selected = users.find(account => account.id === input.user);
        if (!selected) throw new RequestError(404, 'Akun demo tidak ditemukan.');
        const data = snapshot(store.read(), selected);
        sessions.delete(token);
        const session = randomUUID();
        sessions.set(session, selected);
        return json(response, 200, data, { 'Set-Cookie': 'ciptalife_session=' + session + '; Path=/; HttpOnly; SameSite=Strict' });
      }
      if (request.method === 'GET' && pathname === '/api/state') return json(response, 200, snapshot(store.read(), user));
      if (request.method === 'GET' && pathname === '/api/patients') return json(response, 200, searchPatients(store.read(), user, url.searchParams.get('q')));
      if (request.method === 'GET' && pathname === '/api/bor') {
        return json(response, 200, occupancyReport(store.read(), user, url.searchParams.get('start'), url.searchParams.get('end')));
      }
      if (request.method === 'GET' && pathname === '/api/monthly') {
        return json(response, 200, monthlyReport(store.read(), user, url.searchParams.get('month')));
      }
      if (request.method === 'POST' && pathname === '/api/actions') {
        const input = await body(request);
        const result = store.write(state => execute(state, user, input));
        return json(response, 200, result);
      }
      if (request.method === 'GET') {
        const asset = /^\/assets\/[a-zA-Z0-9_-]+\.(js|css|avif)$/.exec(pathname);
        const originalLogo = pathname === '/assets/logo.avif';
        if (pathname === '/' || asset) {
          const path = pathname === '/' ? './dist/index.html' : (originalLogo ? './public' : './dist') + pathname;
          try {
            const bytes = await readFile(new URL(path, import.meta.url));
            response.writeHead(200, {
              'Content-Type': asset ? assetTypes[asset[1]] : 'text/html; charset=utf-8',
              'Cache-Control': asset && !originalLogo ? 'public, max-age=31536000, immutable' : 'no-cache',
            });
            return response.end(bytes);
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            if (pathname === '/') throw new RequestError(503, 'Build frontend belum tersedia. Jalankan npm run build.');
            throw new RequestError(404, 'Aset tidak ditemukan.');
          }
        }
      }
      throw new RequestError(404, 'Halaman tidak ditemukan.');
    } catch (error) {
      if (!(error instanceof RequestError)) console.error(error);
      json(response, error.status ?? 500, error.status ? { error: error.message, ...error.data } : { error: 'Demo lokal mengalami gangguan. Coba lagi.' });
    }
  });
  server.on('close', () => store.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.CIPTALIFE_PORT ?? 3000);
  const server = localServer();
  server.on('error', error => {
    if (error.code !== 'EADDRINUSE') throw error;
    console.error('Port ' + port + ' sudah dipakai proses lain, kemungkinan server CiptaLife versi lama yang masih berjalan.\n' +
      'Hentikan proses itu (Get-NetTCPConnection -LocalPort ' + port + ' lalu Stop-Process -Id <PID>) atau pilih port lain dengan $env:CIPTALIFE_PORT.');
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => console.log('CiptaLife tersedia di http://127.0.0.1:' + port));
}
