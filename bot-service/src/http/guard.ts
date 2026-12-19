/**
 * Un servizio su loopback non è per questo al sicuro: qualunque pagina aperta nel browser può chiamare
 * `http://127.0.0.1:<porta>` (CSRF) o farsi risolvere un proprio dominio su 127.0.0.1 (DNS rebinding).
 * Due difese: `Host` deve essere un nome locale con la nostra porta; ogni richiesta che scrive deve venire dal nostro stesso sito.
 */
export interface GuardInput {
  method: string;
  host: string | undefined;
  origin: string | undefined;
  contentType: string | undefined;
  port: number;
}

export type GuardResult = { ok: true } | { ok: false; status: number; message: string };

export function checkRequest(input: GuardInput): GuardResult {
  const hostOk = new RegExp(`^(localhost|127\\.0\\.0\\.1|\\[::1\\]):${input.port}$`, 'i').test(input.host ?? '');
  if (!hostOk) return { ok: false, status: 403, message: 'Host non ammesso' };
  if (input.method === 'GET' || input.method === 'HEAD') return { ok: true };

  // Chi scrive: l'Origin, se c'è, deve essere il nostro stesso indirizzo; e il corpo è JSON (un form cross-site non può esserlo).
  if (input.origin !== undefined && input.origin !== `http://${input.host}`) return { ok: false, status: 403, message: 'Origine non ammessa' };
  if (!/^application\/json\b/i.test(input.contentType ?? '')) return { ok: false, status: 415, message: 'Serve application/json' };
  return { ok: true };
}
