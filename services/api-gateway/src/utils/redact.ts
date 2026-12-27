import winston from 'winston';

/** Token e sessionId nelle URL (e qualunque JWT) non devono finire nei log. */
const SECRETS = /([?&](?:token|sessionId)=)[^&#\s"']+|eyJ[\w-]{8,}\.[\w-]+\.[\w-]*/gi;

// Il gateway scrive solo campi di testo di primo livello (messaggio, url, pagina CSP): basta quello.
export const redactFormat = winston.format((info) => {
  for (const [key, value] of Object.entries(info)) {
    if (typeof value === 'string') info[key] = value.replace(SECRETS, '$1***');
  }
  return info;
});
