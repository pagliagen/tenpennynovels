import type { RequestHandler } from 'express';

/**
 * Monta un router di feature che, da spento, viene saltato.
 *
 * NON deve rispondere 404 qui: più feature si montano sullo stesso prefisso (`/game/`),
 * quindi un 404 spegnerebbe anche tutte quelle montate dopo (incidente 2026-12-27).
 * Una rotta della feature spenta finisce comunque nel notFoundHandler finale.
 */
export function skipWhenDisabled(isEnabled: () => Promise<boolean>, router: RequestHandler): RequestHandler {
  return async (req, res, next) => {
    try {
      if (await isEnabled()) {
        router(req, res, next);
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
