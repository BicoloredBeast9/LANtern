import fs from 'node:fs';
import path from 'node:path';
import { buildApp } from './app.ts';
import { ensureInternet } from './changes.ts';
import { openDatabase } from './db/open.ts';

const root = path.resolve(import.meta.dirname, '..');
const webDir = path.join(root, 'dist/web');

const dataDir = process.env.DATA_DIR ?? path.join(root, 'data');
const db = openDatabase({
  dataDir,
  migrationsDir: path.join(root, 'drizzle'),
  log: console.log,
});
ensureInternet(db);

const app = buildApp({
  db,
  dataDir,
  libraryFile: process.env.LIBRARY_FILE ?? path.join(root, 'library/devices.json'),
  webDir: fs.existsSync(webDir) ? webDir : undefined,
  allowedHosts: (process.env.ALLOWED_HOSTS ?? '').split(',').map((host) => host.trim().toLowerCase()).filter(Boolean),
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    db.$client.close();
    process.exit(0);
  });
}

const port = Number(process.env.PORT ?? 8080);
await app.listen({ host: '0.0.0.0', port });
console.log(`Listening on port ${port}`);
