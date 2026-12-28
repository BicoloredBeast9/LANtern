import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import fs from 'node:fs';
import path from 'node:path';
import * as schema from './schema.ts';

export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

interface OpenOptions {
  dataDir: string;
  migrationsDir: string;
  log?: (message: string) => void;
}

/** Opens the database, backing it up first if there are migrations to run. */
export function openDatabase({ dataDir, migrationsDir, log = () => {} }: OpenOptions): Db {
  fs.mkdirSync(dataDir, { recursive: true });
  const client = new Database(path.join(dataDir, 'network.sqlite'));
  try {
    client.pragma('journal_mode = WAL');
    const db = drizzle(client, { schema });
    runMigrations(client, db, dataDir, migrationsDir, log);
    client.pragma('foreign_keys = ON');
    db.insert(schema.meta).values({ id: 1, revision: 0 }).onConflictDoNothing().run();
    db.insert(schema.canvases).values({ id: 'main', name: 'Home network' }).onConflictDoNothing().run();
    return db;
  } catch (error) {
    client.close();
    throw error;
  }
}

function runMigrations(client: Database.Database, db: Db, dataDir: string, migrationsDir: string, log: (m: string) => void) {
  const journal = JSON.parse(fs.readFileSync(path.join(migrationsDir, 'meta/_journal.json'), 'utf8')) as {
    entries: { when: number }[];
  };
  const latest = Math.max(...journal.entries.map((entry) => entry.when));
  const applied = lastAppliedMigration(client);

  if (applied !== null && applied > latest) {
    throw new Error('The database was created by a newer version of this app. Update the app or restore an older backup.');
  }
  if (applied === latest) return;
  if (applied !== null) log(`Backup created before migration: ${createBackup(client, dataDir)}`);

  // Table rebuilds in SQLite migrations need foreign keys off, which is not possible inside a transaction.
  client.pragma('foreign_keys = OFF');
  migrate(db, { migrationsFolder: migrationsDir });
  const violations = client.pragma('foreign_key_check') as unknown[];
  if (violations.length > 0) throw new Error('The database contains broken references after migrating. Restore the backup.');
  log('Database migrated.');
}

function lastAppliedMigration(client: Database.Database): number | null {
  const table = client.prepare("SELECT 1 FROM sqlite_master WHERE name = '__drizzle_migrations'").get();
  if (!table) return null;
  const row = client.prepare('SELECT max(created_at) AS latest FROM __drizzle_migrations').get() as { latest: number | null };
  return row.latest === null ? null : Number(row.latest);
}

/** Writes a complete, checked copy of the database. Throws if that fails. */
export function createBackup(client: Database.Database, dataDir: string): string {
  const dir = path.join(dataDir, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `network-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
  client.prepare('VACUUM INTO ?').run(file);
  const copy = new Database(file, { readonly: true });
  try {
    if (copy.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error(`Backup ${file} is damaged.`);
  } finally {
    copy.close();
  }
  return file;
}
