/**
 * Caricamento di una pagina di dettaglio statica (ISR).
 *
 * Una pagina con `props.error` è una pagina valida per Next: sostituisce quella
 * buona in cache. Perciò gli errori passeggeri si ritentano e, a sito acceso,
 * si rilanciano: Next continua a servire l'ultima versione riuscita (o, se non
 * esiste, risponde 500 senza metterlo in cache).
 *
 * @module lib/loadStaticDetail
 */

import type { GetStaticPropsResult } from 'next';

import { logger } from '@common/logger';

const RETRY_DELAYS_MS = [500, 1500];

export interface StaticDetailProps<T> {
  data: T | null;
  error?: string;
}

function statusOf(error: unknown): number | undefined {
  const e = error as { statusCode?: number; response?: { status?: number } } | null;
  return e?.statusCode ?? e?.response?.status;
}

export async function loadStaticDetail<T>(
  load: () => Promise<T>,
  context: { type: string; path: string },
  options: { isBuild: boolean; delaysMs?: number[] }
): Promise<GetStaticPropsResult<StaticDetailProps<T>>> {
  const delays = options.delaysMs ?? RETRY_DELAYS_MS;

  for (let attempt = 0; ; attempt++) {
    try {
      return { props: { data: await load() }, revalidate: 3600 };
    } catch (error) {
      if (statusOf(error) === 404) return { notFound: true };

      // Si ritenta qualunque altro stato: in produzione è capitato un 400
      // sporadico su un indirizzo che un attimo dopo rispondeva 200.
      const delay = delays[attempt];
      if (delay !== undefined) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }

      logger.error('[Dettaglio documento] Errore caricamento', { ...context, error });

      // In build un rilancio fermerebbe il deploy per una sola pagina.
      if (!options.isBuild) throw error;

      return {
        props: { data: null, error: 'Errore nel caricamento del documento. Riprova più tardi.' },
        revalidate: 60,
      };
    }
  }
}
