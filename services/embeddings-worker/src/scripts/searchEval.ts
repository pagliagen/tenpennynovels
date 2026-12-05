/**
 * Misura la ricerca: per ogni domanda di prova, in che posizione esce il
 * risultato atteso. Richiede worker, Elasticsearch, Qdrant e Mongo avviati.
 *
 *   npx tsx src/scripts/searchEval.ts [keyword-first|hybrid]
 *
 * Le attese si riferiscono ai documenti di ambientazione e regolamento.
 */
const BASE = process.env.SEARCH_EVAL_URL || 'http://localhost:5001';
const ES = process.env.ELASTICSEARCH_URL || 'http://localhost:9200';
const INDEX = `${process.env.ELASTICSEARCH_INDEX_PREFIX || 'tenpennynovels'}_document_chunks`;

/** [ricerca, testo che deve comparire in intestazione o contenuto del risultato] */
const CASES: Array<[string, RegExp]> = [
  ['regina vittoria', /regina vittoria/i],
  ['vittoria', /vittoria/i],
  ['scotland yard', /scotland yard/i],
  ['oppio', /oppio/i],
  ['laudano', /laudano/i],
  ['telegrafo', /telegrafo/i],
  ['bicicletta', /bicicletta/i],
  ['gradi di successo', /gradi di successo/i],
  ['forzare il tiro', /forzare il tiro/i],
  ['religioni', /religion/i],
  ['pistola', /pistol/i],
  ['carrozze', /carrozz/i],
  ["l'anestesia", /anestesia/i],
  ['matrimoni', /matrimoni/i],
  ['religone', /religion/i],
  ['telegarfo', /telegraf/i],
  ['criminlità', /criminalit/i],
  ['scienz', /scienz/i],
  ['suffrag', /suffrag/i],
  ['metropol', /metropol/i],
  ['porridge', /porridge/i],
  ['banshee', /banshee/i],
  ['jekyll', /jekyll/i],
  ['monete', /monete/i],
  ['funerale', /funerale/i],
  ['moda maschile', /moda maschile/i],
  ['omosessualità', /omosessualit/i],
  ['salasso', /salasso/i]
];

interface Result { chunkId: string; heading: string }

async function main(): Promise<void> {
  const ranking = process.argv[2] ?? 'keyword-first';
  let top1 = 0;
  let top5 = 0;
  let precise = 0;
  let shown = 0;
  for (const [query, expected] of CASES) {
    const res = await fetch(`${BASE}/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, limit: 10, minScore: 0.3, ranking })
    });
    const { results } = (await res.json()) as { results: Result[] };
    const texts = await Promise.all(results.slice(0, 5).map(async (r) => {
      const doc = await fetch(`${ES}/${INDEX}/_doc/${encodeURIComponent(r.chunkId)}`).then((x) => x.json()) as { _source?: { content?: string } };
      return `${r.heading}\n${doc._source?.content ?? ''}`;
    }));
    const hits = texts.map((t) => expected.test(t));
    const position = hits.indexOf(true) + 1;
    if (position === 1) top1++;
    if (position > 0) top5++;
    precise += hits.filter(Boolean).length;
    shown += hits.length;
    console.log(`${position || '-'}\t${hits.filter(Boolean).length}/${hits.length}\t${query}\t→ ${results[0]?.heading ?? 'nessun risultato'}`);
  }
  console.log(`\n[${ranking}] primo posto ${top1}/${CASES.length} · nei primi 5 ${top5}/${CASES.length} · risultati pertinenti fra i primi 5: ${precise}/${shown}`);
}

void main();
