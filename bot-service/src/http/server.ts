import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { logger } from '../shared/logger';
import { checkRequest } from './guard';
import type { ApiHandler } from './api';

const SITE_DIR = path.resolve(__dirname, '..', '..', 'site');
/** Solo questi file, per nome: niente percorsi costruiti dall'URL. */
const FILES: Record<string, { file: string; type: string }> = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8' },
  '/style.css': { file: 'style.css', type: 'text/css; charset=utf-8' },
};
/** Una scheda di bot con rapporti e atteggiamenti è lunga ma mai MB. */
const MAX_BODY_BYTES = 256 * 1024;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(json) });
  res.end(json);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('Corpo troppo grande'), { status: 413 });
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('JSON non valido'), { status: 400 });
  }
}

export function createHttpServer(port: number, handle: ApiHandler): Server {
  return createServer((req, res) => {
    void (async () => {
      try {
        const method = req.method ?? 'GET';
        const guard = checkRequest({ method, host: req.headers.host, origin: req.headers.origin, contentType: req.headers['content-type'], port });
        if (!guard.ok) return sendJson(res, guard.status, { error: guard.message });

        const { pathname } = new URL(req.url ?? '/', 'http://internal');
        const asset = method === 'GET' ? FILES[pathname] : undefined;
        if (asset) {
          const content = await readFile(path.join(SITE_DIR, asset.file));
          res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': asset.type, 'Content-Length': content.length });
          return void res.end(content);
        }
        if (pathname.startsWith('/api/')) {
          const body = method === 'GET' || method === 'DELETE' ? undefined : await readJson(req);
          const result = await handle(method, pathname, body);
          if (result) return sendJson(res, result.status, result.body);
        }
        sendJson(res, 404, { error: 'Non trovato' });
      } catch (error: unknown) {
        const e = error as { status?: number; message?: string; details?: unknown };
        // Errori attesi (validazione, non trovato, occupato): si dicono. Il resto è interno e non si dettaglia.
        if (typeof e.status === 'number' && e.status < 500) return sendJson(res, e.status, { error: e.message, ...(e.details ? { details: e.details } : {}) });
        logger.error('Errore HTTP', { error: error instanceof Error ? error.message : String(error) });
        sendJson(res, 500, { error: 'Errore interno' });
      }
    })();
  });
}
