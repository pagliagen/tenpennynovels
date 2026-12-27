import winston from 'winston';

/** Token e sessionId nelle URL (e qualunque JWT) non devono finire nei log. */
const SECRETS = /([?&](?:token|sessionId)=)[^&#\s"']+|eyJ[\w-]{8,}\.[\w-]+\.[\w-]*/gi;

export function redact(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return value.replace(SECRETS, (_m, param: string | undefined) => `${param ?? ''}***`);
  if (depth > 4 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  // copia: l'oggetto del chiamante non va modificato
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, depth + 1)]));
}

export const redactFormat = winston.format((info) => {
  for (const key of Object.keys(info)) info[key] = redact(info[key]);
  return info;
});
