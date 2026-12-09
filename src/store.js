import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { demoState } from './seed.js';

export function openStore(filename, createState = demoState) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const database = new DatabaseSync(filename);
  database.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL');
  database.exec(`
    CREATE TABLE IF NOT EXISTS demo_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data TEXT NOT NULL CHECK (json_valid(data)),
      revision INTEGER NOT NULL
    ) STRICT;
  `);
  if (!database.prepare('SELECT 1 FROM demo_state WHERE id = 1').get()) {
    database.prepare('INSERT OR IGNORE INTO demo_state VALUES (1, ?, 0)').run(JSON.stringify(createState()));
  }
  const load = database.prepare('SELECT data, revision FROM demo_state WHERE id = 1');
  const save = database.prepare('UPDATE demo_state SET data = ?, revision = revision + 1 WHERE id = 1');
  return {
    database,
    read: () => JSON.parse(load.get().data),
    write: operation => {
      database.exec('BEGIN IMMEDIATE');
      try {
        const state = JSON.parse(load.get().data);
        const result = operation(state);
        save.run(JSON.stringify(state));
        database.exec('COMMIT');
        return result;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => database.close(),
  };
}
