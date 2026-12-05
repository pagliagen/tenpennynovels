/**
 * Indice Elasticsearch delle sezioni dei documenti: mappatura e migrazione.
 *
 * Il nome usato da chi scrive e legge (`<prefisso>_document_chunks`) è un alias
 * verso un indice versionato: l'analizzatore non si cambia a indice esistente,
 * quindi una nuova mappatura = nuovo indice, copia, scambio atomico dell'alias.
 */
import type { Client as ElasticsearchClient } from '@elastic/elasticsearch';
import { config } from '../config';
import { logger } from '../utils/logger';

/** Alzare a ogni modifica di mappatura: al riavvio il worker ricostruisce l'indice */
const VERSION = 2;

export const documentChunkIndex = (): string => `${config.services.elasticsearch.indexPrefix}_document_chunks`;

// `italian` è l'analizzatore di Elasticsearch (parole vuote, elisioni, desinenze).
// Fino alla v1 era ridefinito come `standard` e non faceva nulla di tutto ciò.
// `exact` tiene le parole come scritte: serve a parole incomplete e refusi.
const TEXT = { type: 'text', analyzer: 'italian', fields: { exact: { type: 'text', analyzer: 'standard' } } } as const;

const MAPPINGS = {
  properties: {
    chunkId: { type: 'keyword' },
    documentId: { type: 'keyword' },
    slug: { type: 'keyword' },
    title: TEXT,
    heading: TEXT,
    content: TEXT,
    documentType: { type: 'keyword' },
    headingLevel: { type: 'integer' },
    parentSlug: { type: 'keyword' },
    isActive: { type: 'boolean' },
    createdAt: { type: 'date' }
  }
} as const;

/**
 * Crea l'indice o migra quello di una versione precedente copiandone le sezioni
 * (nessun embedding da ricalcolare) e aggiungendo il titolo del documento.
 * Va chiamata prima che il worker elabori eventi: una scrittura durante la copia
 * andrebbe persa. Finché lo scambio non avviene, il vecchio indice resta in uso.
 */
export async function ensureDocumentChunkIndex(
  es: ElasticsearchClient,
  loadTitles: (documentIds: string[]) => Promise<Map<string, string>>
): Promise<void> {
  const name = documentChunkIndex();
  const target = `${name}_v${VERSION}`;
  // Migrato solo se l'alias punta già a `target`: la sua mera esistenza non basta
  if (await es.indices.existsAlias({ name, index: target })) return;
  const exists = await es.indices.exists({ index: name });

  // Un indice `target` senza alias è il resto di una migrazione interrotta
  await es.indices.delete({ index: target }, { ignore: [404] });
  await es.indices.create({ index: target, mappings: MAPPINGS as any });

  if (!exists) {
    await es.indices.putAlias({ index: target, name });
    logger.info(`📦 Indice Elasticsearch creato: ${target}`);
    return;
  }

  const sources: Array<{ id: string; source: Record<string, unknown> }> = [];
  for await (const hit of es.helpers.scrollSearch<Record<string, unknown>>({ index: name, size: 500 })) {
    for (const item of hit.body.hits.hits) sources.push({ id: item._id!, source: item._source! });
  }
  const titles = await loadTitles([...new Set(sources.map((s) => String(s.source.documentId)))]);

  if (sources.length > 0) {
    const response = await es.bulk({
      refresh: true,
      operations: sources.flatMap(({ id, source }) => [
        { index: { _index: target, _id: id } },
        { ...source, title: titles.get(String(source.documentId)) ?? '' }
      ])
    });
    if (response.errors) throw new Error(`Migrazione dell'indice ${name} fallita: scrittura incompleta in ${target}`);
  }

  // Il vecchio può essere un indice vero (v1) o l'alias di una versione precedente
  const previous = await es.indices.getAlias({ name }, { ignore: [404] }) as Record<string, unknown>;
  const aliased = Object.keys(previous).filter((key) => key.startsWith(name));
  await es.indices.updateAliases({
    actions: [
      ...(aliased.length > 0 ? aliased.map((index) => ({ remove_index: { index } })) : [{ remove_index: { index: name } }]),
      { add: { index: target, alias: name } }
    ]
  });
  logger.info(`📦 Indice Elasticsearch migrato a ${target} (${sources.length} sezioni)`);
}
