import { backup, DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FACILITY, SEED_VERSION } from '../src/master.js';
import { demoState } from '../src/seed.js';

// Seed dan reset hanya menyentuh database demo: state dengan penanda demo atau fasilitas PKM-DEMO.
// Data selain demo tidak pernah diubah. Reset membuat salinan cadangan lebih dulu.
const isDemo = state => state?.demo === true || state?.facility === FACILITY;

function open(filename) {
  mkdirSync(dirname(filename), { recursive: true });
  const database = new DatabaseSync(filename);
  database.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL');
  database.exec('CREATE TABLE IF NOT EXISTS demo_state (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL CHECK (json_valid(data)), revision INTEGER NOT NULL) STRICT;');
  return database;
}

function current(database) {
  const row = database.prepare('SELECT data FROM demo_state WHERE id = 1').get();
  return row ? JSON.parse(row.data) : null;
}

export function seedDemo(filename, now = new Date()) {
  const database = open(filename);
  try {
    const state = current(database);
    if (!state) {
      database.prepare('INSERT INTO demo_state VALUES (1, ?, 0)').run(JSON.stringify(demoState(now)));
      return { status: 'seeded', message: 'Data demo dibuat di ' + filename + '.' };
    }
    if (!isDemo(state)) throw new Error('Database ' + filename + ' tidak bertanda demo. Seed dibatalkan; tidak ada data yang diubah.');
    if (state.seedVersion === SEED_VERSION && state.historySeeded) {
      return { status: 'unchanged', message: 'Data demo versi ' + SEED_VERSION + ' sudah ada. Tidak ada data yang digandakan.' };
    }
    return { status: 'outdated', message: 'Database demo memakai versi seed lama (' + (state.seedVersion ?? 'tanpa versi') + '). Jalankan npm run reset:demo untuk membuat ulang data demo.' };
  } finally {
    database.close();
  }
}

export async function resetDemo(filename, now = new Date()) {
  const database = open(filename);
  try {
    const state = current(database);
    if (state && !isDemo(state)) throw new Error('Database ' + filename + ' tidak bertanda demo. Reset dibatalkan; tidak ada data yang diubah.');
    let saved = null;
    if (state) {
      saved = filename.replace(/\.sqlite$/, '') + '.backup-' + now.toISOString().replace(/[:.]/g, '-') + '.sqlite';
      await backup(database, saved);
    }
    database.exec('BEGIN IMMEDIATE');
    database.prepare('DELETE FROM demo_state WHERE id = 1').run();
    database.prepare('INSERT INTO demo_state VALUES (1, ?, 0)').run(JSON.stringify(demoState(now)));
    database.exec('COMMIT');
    return { status: 'reset', backup: saved, message: 'Data demo dibuat ulang' + (saved ? '. Cadangan sebelumnya: ' + saved : '') + '.' };
  } catch (error) {
    if (database.isTransaction) database.exec('ROLLBACK');
    throw error;
  } finally {
    database.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, ...flags] = process.argv.slice(2);
  const filename = process.env.CIPTALIFE_DB ?? './data/ciptalife.sqlite';
  try {
    if (command === 'seed') console.log(seedDemo(filename).message);
    else if (command === 'reset') {
      if (!flags.includes('--confirm')) throw new Error('Reset menghapus transaksi demo di ' + filename + '. Ulangi dengan --confirm.');
      if (!existsSync(filename)) console.log('Database belum ada; membuat data demo baru.');
      console.log((await resetDemo(filename)).message);
    } else throw new Error('Gunakan: node scripts/demo-data.js seed | reset --confirm');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
