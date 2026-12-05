/**
 * Ricerca per parola sulle sezioni dei documenti, a fasce: prima chi ha tutte le
 * parole in titolo o intestazione, poi chi le ha nel testo (o ne ha la maggior
 * parte), infine le corrispondenze approssimate (parola incompleta, refuso).
 * Dentro una fascia decide il punteggio di Elasticsearch.
 */

const HEADINGS = ['heading^3', 'title^2'];
const ALL = [...HEADINGS, 'content'];
const exact = (fields: string[]): string[] => fields.map((f) => f.replace(/^(\w+)/, '$1.exact'));

/** Refusi tollerati: nessuno fino a 4 lettere ("dama" non è "fama"), 1 fino a 7, poi 2 */
const FUZZINESS = 'AUTO:5,8';

export function keywordTiers(query: string): Array<Record<string, unknown>> {
  const phrase = { multi_match: { query, type: 'phrase', fields: ALL, boost: 2 } };
  const allWords = (fields: string[]) => ({ multi_match: { query, type: 'cross_fields', operator: 'and', fields } });
  return [
    { bool: { must: [allWords(HEADINGS)], should: [phrase] } },
    { bool: { must: [allWords(ALL)], should: [phrase] } },
    // la maggior parte delle parole: fino a 2 servono tutte, oltre il 70%
    { multi_match: { query, type: 'cross_fields', minimum_should_match: '2<70%', fields: ALL } },
    {
      bool: {
        minimum_should_match: 1,
        should: [
          { multi_match: { query, type: 'bool_prefix', operator: 'and', fields: exact(ALL) } },
          { multi_match: { query, operator: 'and', fuzziness: FUZZINESS, prefix_length: 1, fields: exact(ALL) } }
        ]
      }
    }
  ];
}

/** Unisce le fasce nell'ordine dato: ogni sezione compare nella prima in cui esce */
export function mergeTiers<T extends { chunkId: string }>(tiers: T[][], limit: number): Array<T & { rank: number }> {
  const seen = new Map<string, T>();
  for (const hit of tiers.flat()) if (!seen.has(hit.chunkId)) seen.set(hit.chunkId, hit);
  return [...seen.values()].slice(0, limit).map((hit, index) => ({ ...hit, rank: index + 1 }));
}
