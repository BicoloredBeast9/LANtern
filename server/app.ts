import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { z } from 'zod';
import { changeRequestSchema, parseLibrary, type ImportResponse, type NetworkData } from '../shared/model.ts';
import { createExport, parseExport } from '../shared/transfer.ts';
import { applyChanges, ChangeError, ensureInternet, readState, replaceAll } from './changes.ts';
import { createBackup, type Db } from './db/open.ts';

interface AppOptions {
  db: Db;
  dataDir: string;
  libraryFile: string;
  webDir?: string;
  allowedHosts?: string[];
  logger?: boolean;
}

/**
 * There is no login, so a public website must not be able to reach this app through the
 * visitor's browser (DNS rebinding). Only IP addresses and local names are accepted.
 */
export function isLocalHost(host: string | undefined, allowedHosts: string[] = []): boolean {
  if (!host) return false;
  let name: string;
  try {
    name = new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    net.isIP(name.replace(/^\[|\]$/g, '')) !== 0 ||
    !name.includes('.') ||
    /\.(local|lan|home|internal|localdomain|localhost|home\.arpa)$/.test(name) ||
    allowedHosts.includes(name)
  );
}

export function buildApp({ db, dataDir, libraryFile, webDir, allowedHosts, logger = false }: AppOptions) {
  const app = Fastify({ logger, bodyLimit: 5 * 1024 * 1024 });

  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Frame-Options', 'DENY').header('X-Content-Type-Options', 'nosniff');
    if (!isLocalHost(request.headers.host, allowedHosts)) {
      return reply.code(403).send({ message: 'Unknown host name. Add it to ALLOWED_HOSTS to use it.' });
    }
    const { origin } = request.headers;
    if (origin && request.method !== 'GET' && !sameHost(origin, request.headers.host!)) {
      return reply.code(403).send({ message: 'Requests from other websites are not allowed.' });
    }
  });

  app.setErrorHandler((error: Error & { status?: number; statusCode?: number }, request, reply) => {
    if (error instanceof ChangeError) return reply.code(error.status).send({ message: error.message });
    if (error.statusCode && error.statusCode < 500) return reply.code(error.statusCode).send({ message: error.message });
    request.log.error(error);
    return reply.code(500).send({ message: 'Something went wrong on the server. Your change was not saved.' });
  });

  app.get('/api/health', async () => {
    readState(db);
    return { status: 'ok' };
  });

  app.get('/api/state', async () => readState(db));

  app.post('/api/changes', async (request) => {
    const parsed = changeRequestSchema.safeParse(request.body);
    if (!parsed.success) throw new ChangeError(400, 'The request is not valid.');
    return applyChanges(db, parsed.data);
  });

  app.get('/api/export', async (_request, reply) => {
    const file = createExport(readState(db).data);
    return reply
      .header('Content-Disposition', `attachment; filename="network-${file.exportedAt.slice(0, 10)}.json"`)
      .type('application/json')
      .send(JSON.stringify(file, null, 2));
  });

  app.post('/api/import', { bodyLimit: 25 * 1024 * 1024 }, async (request): Promise<ImportResponse> => {
    let data: NetworkData;
    try {
      data = parseExport(request.body);
    } catch (error) {
      throw new ChangeError(422, (error as Error).message);
    }
    const backup = createBackup(db.$client, dataDir);
    replaceAll(db, data);
    ensureInternet(db);
    return { ...readState(db), backup: path.basename(backup) };
  });

  // Read on every request, so edits to the file only need a page reload.
  app.get('/api/library', async (_request, reply) => {
    try {
      return { templates: parseLibrary(JSON.parse(fs.readFileSync(libraryFile, 'utf8'))) };
    } catch (error) {
      const detail = error instanceof z.ZodError ? z.prettifyError(error) : (error as Error).message;
      return reply.code(500).send({ message: `The device library could not be read: ${detail}` });
    }
  });

  if (webDir) app.register(fastifyStatic, { root: webDir });
  return app;
}

function sameHost(origin: string, host: string): boolean {
  try {
    return new URL(origin).host === host.toLowerCase();
  } catch {
    return false;
  }
}
