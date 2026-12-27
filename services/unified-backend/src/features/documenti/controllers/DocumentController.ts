/**
 * DocumentController
 *
 * Handles document retrieval via direct Document lookup (no Route model).
 * Public API for documents visualization (frontend apps/documents).
 * Supports semantic search and favorites management.
 */

import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Document, { IDocument } from '../models/Document';
import DocumentSubtype from '../models/DocumentSubtype';
import { EmbeddingService } from '../services/EmbeddingService';
import { loadReassembledChunks } from '../services/ChunkLoader';
import { HierarchyService } from '../services/HierarchyService';
import { PreviewTokenService } from '../services/PreviewTokenService';
import { logger } from '@shared/utils/logger';
import { isQuestion } from '../utils/questionDetector';
import {
  applyReadableTypeFilter,
  canReadDocumentType,
  readableDocumentTypes,
} from '../utils/documentAccess';
import { isDocumentType, type DocumentType } from '../constants/documentTypes';
import { extensions } from '@core/extensions/registry';
import { llm } from '@core/ai';
import { redis } from '@config/runtime';
import { judgeRelevance, JUDGE_TIMEOUT_MS, passesFallback } from '../utils/searchJudge';
import { rankTermResults } from '../utils/termRanking';
import { excerptAround, SECTION_CONTEXT_CHARS } from '../utils/sectionExcerpt';

/** Quanto testo di una sezione vede il giudice di pertinenza: deve coincidere con JUDGE_MAX_TEXT_CHARS del worker (search/relevanceJudge.ts). */
const JUDGE_EXCERPT_CHARS = 700;
import type { ContextChunk } from '@core/extensions/points';

/** Slug del chunk con il testo prima del primo titolo (vedi ChunkParser nel worker). */
const INTRO_CHUNK_SLUG = 'intro-content';
/** Candidati chiesti al worker per una ricerca che non è una domanda. */
const TERM_FETCH_LIMIT = 20;

/**
 * Soglia di fetch vettoriale per le domande. Deve restare sotto NOT_COVERED_BELOW
 * (features/bibliotecario/utils/answerRouting.ts): il core non importa dalle feature.
 */
const QUESTION_FETCH_MIN_SIMILARITY = 0.1;

export class DocumentController {
  // ========== PUBLIC ROUTES ==========

  /**
   * GET /documents/:type/:path(*)
   * Get document by type + path (e.g., ambientazione/introduzione/presentazione)
   */
  static async getByPath(req: Request<{ type: string; path: string }>, res: Response): Promise<void> {
    const { type, path } = req.params;

    try {
      if (!isDocumentType(type)) {
        res.status(400).json({ result: false, error: 'Tipo non valido', code: 'INVALID_TYPE' });
        return;
      }

      // Tipi riservati (manuale master): serve il permesso di ruolo, che vive
      // sul personaggio — quindi l'header X-Session-Id, non il solo cookie JWT.
      if (!canReadDocumentType(req, type)) {
        res.status(403).json({
          result: false,
          error: 'Documento riservato ai master',
          code: 'DOCUMENT_TYPE_FORBIDDEN'
        });
        return;
      }

      const filter: Record<string, unknown> = {
        type,
        path,
        deletedAt: null,
        isDraft: false,
        visible: true
      };

      if (!req.user) {
        filter.isPublic = true;
      }

      const doc = await Document.findOne(filter);

      if (!doc) {
        res.status(404).json({ result: false, error: 'Risorsa non trovata', code: 'NOT_FOUND' });
        return;
      }

      await DocumentController.sendDetailResponse(doc, res);
    } catch (error: unknown) {
      logger.error('Error in getByPath:', error);
      res.status(500).json({ result: false, error: 'Errore recupero documento', code: 'GET_DOCUMENT_ERROR' });
    }
  }

  /**
   * GET /documents/preview/:id?token=...
   *
   * Preview autenticata via token firmato (PreviewTokenService), non da sessione/cookie
   * cross-subdomain: ignora isDraft/visible/isPublic (a differenza di getByPath), così
   * l'iframe di preview nel gestionale può mostrare un documento non ancora pubblicato.
   */
  static async getPreviewById(req: Request<{ id: string }>, res: Response): Promise<void> {
    const { id } = req.params;

    try {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        res.status(400).json({ result: false, error: 'ID documento non valido', code: 'INVALID_DOCUMENT_ID' });
        return;
      }

      const token = req.query.token;
      if (typeof token !== 'string' || !PreviewTokenService.verify(token, id)) {
        res.status(403).json({ result: false, error: 'Token di preview non valido o scaduto', code: 'INVALID_PREVIEW_TOKEN' });
        return;
      }

      // Il plugin soft-delete esclude già i documenti cancellati dalle query di default.
      const doc = await Document.findById(id);

      if (!doc) {
        res.status(404).json({ result: false, error: 'Risorsa non trovata', code: 'NOT_FOUND' });
        return;
      }

      await DocumentController.sendDetailResponse(doc, res);
    } catch (error: unknown) {
      logger.error('Error in getPreviewById:', error);
      res.status(500).json({ result: false, error: 'Errore recupero documento', code: 'GET_DOCUMENT_ERROR' });
    }
  }

  /**
   * Assembla e invia la response di dettaglio documento (sections da child
   * documents + chunk), condivisa da getByPath e getPreviewById.
   */
  private static async sendDetailResponse(doc: IDocument, res: Response): Promise<void> {
    // Build response with sections from child documents + chunks
    const childrenWithDepth = await HierarchyService.fetchChildDocuments(doc._id);
    const hasChildren = childrenWithDepth.length > 0;

    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('Database connection not available');
    }

    const rootChunks = DocumentController.mergeSplitChunks(await db.collection('document_chunks').find({
      documentId: doc._id.toString(),
      isActive: true
    }).sort({ order: 1 }).toArray());

    const document = {
      _id: doc._id.toString(),
      slug: doc.slug,
      title: doc.title,
      description: doc.description || '',
      type: doc.type,
      path: doc.path,
      content: doc.content,
      tags: doc.tags || [],
      isDraft: doc.isDraft || false,
      draftNotes: doc.draftNotes,
      isPublic: doc.isPublic,
      createdAt: doc.createdAt,
      lastUpdated: doc.lastUpdated
    };

    const convertChunk = (chunk: { _id: { toString(): string }; documentId: { toString(): string }; heading: string; slug: string; content: string; headingLevel: number; order: number }, depth: number = 0) => ({
      _id: chunk._id.toString(),
      documentId: chunk.documentId.toString(),
      title: chunk.heading,
      slug: chunk.slug,
      content: DocumentController.convertPlainTextToHTML(chunk.content, chunk.headingLevel),
      order: chunk.order,
      // 2 = H2, 3 = H3: l'indice del sito mostra solo gli H2 (tocSections).
      headingLevel: chunk.headingLevel,
      depth
    });

    if (!hasChildren) {
      res.json({
        result: true,
        data: {
          route: { path: doc.path, type: doc.type, kind: 'document', isPublic: doc.isPublic, enabled: true },
          document,
          sections: rootChunks.map(c => convertChunk(c as unknown as Parameters<typeof convertChunk>[0])),
          hasChildren: false
        }
      });
      return;
    }

    // Build hierarchical children
    const hierarchicalChildren = await HierarchyService.buildHierarchicalChildren(
      doc._id, doc.path, doc.type, 0, 5
    );

    const hasAnyChildWithSeparatePage = (children: Array<{ hasOwnPage?: boolean; children?: Array<{ hasOwnPage?: boolean; children?: unknown[] }> }>): boolean =>
      children.some(child => child.hasOwnPage || hasAnyChildWithSeparatePage((child.children || []) as Array<{ hasOwnPage?: boolean; children?: Array<{ hasOwnPage?: boolean; children?: unknown[] }> }>));

    if (hasAnyChildWithSeparatePage(hierarchicalChildren)) {
      res.json({
        result: true,
        data: {
          route: { path: doc.path, type: doc.type, kind: 'document', isPublic: doc.isPublic, enabled: true },
          document,
          sections: rootChunks.map(c => convertChunk(c as unknown as Parameters<typeof convertChunk>[0])),
          hasChildren: false,
          childDocuments: hierarchicalChildren
        }
      });
      return;
    }

    // Assemble full hierarchy
    const allSections: Record<string, unknown>[] = rootChunks.map(c => ({ ...convertChunk(c as unknown as Parameters<typeof convertChunk>[0]), isRootChunk: true }));

    for (const { document: childDoc, depth, order } of childrenWithDepth) {
      const childChunks = DocumentController.mergeSplitChunks(await db.collection('document_chunks').find({
        documentId: childDoc._id.toString(),
        isActive: true
      }).sort({ order: 1 }).toArray());

      allSections.push({
        _id: childDoc._id.toString(),
        documentId: childDoc._id.toString(),
        title: childDoc.title,
        slug: childDoc.slug,
        content: `<h${depth + 1}>${childDoc.title}</h${depth + 1}>`,
        order,
        depth,
        isDocumentTitle: true
      });

      childChunks.forEach((chunk, chunkIndex: number) => {
        allSections.push({
          ...convertChunk(chunk as unknown as Parameters<typeof convertChunk>[0], depth),
          order: order + (chunkIndex * 0.01),
          parentDocumentId: childDoc._id.toString()
        });
      });
    }

    allSections.sort((a, b) => (a.order as number) - (b.order as number));

    res.json({
      result: true,
      data: {
        route: { path: doc.path, type: doc.type, kind: 'document', isPublic: doc.isPublic, enabled: true },
        document,
        sections: allSections,
        hasChildren: true,
        childDocuments: childrenWithDepth.map(({ document: childDoc, depth }) => ({
          _id: childDoc._id.toString(),
          slug: childDoc.slug,
          title: childDoc.title,
          hasOwnPage: false,
          depth,
          order: childDoc.order,
          children: []
        }))
      }
    });
  }

  /**
   * GET /documents/routes/list
   * List top-level documents (for navigation/menu)
   */
  static async listRoutes(req: Request, res: Response): Promise<void> {
    try {
      const { type, all } = req.query;

      const filter: Record<string, unknown> = {
        deletedAt: null,
        isDraft: { $ne: true },
        visible: { $ne: false },
      };

      // Include all documents (not just roots) when all=true (for ISR getStaticPaths)
      if (all !== 'true') {
        filter.parentId = null;
      }

      // Default-deny sui tipi: senza il permesso di lettura riservata il
      // manuale master non entra nemmeno quando `type` non è specificato.
      // CWE-943: il typeof esplicito è dentro applyReadableTypeFilter.
      applyReadableTypeFilter(filter, req, type);

      if (!req.user) {
        filter.isPublic = true;
      }

      const docs = await Document.find(filter)
        .select('path type title isPublic slug order')
        .sort({ type: 1, order: 1 })
        .lean();

      const data = docs.map(doc => ({
        ...doc,
        _id: doc._id.toString(),
        kind: 'document',
        hasDocument: doc._id
      }));

      res.json({ result: true, data });
    } catch (error: unknown) {
      logger.error('Error in listRoutes:', error);
      res.status(500).json({ result: false, error: 'Errore recupero documenti', code: 'LIST_DOCUMENTS_ERROR' });
    }
  }

  /**
   * GET /documents/routes/list-hierarchical
   * List documents grouped by subtype within each type
   */
  static async listRoutesHierarchical(req: Request, res: Response): Promise<void> {
    try {
      const readableTypes = readableDocumentTypes(req);

      const subtypes = await DocumentSubtype.find({ type: { $in: readableTypes } })
        .sort({ type: 1, order: 1 })
        .lean();

      const docFilter: Record<string, unknown> = {
        deletedAt: null,
        isDraft: { $ne: true },
        visible: { $ne: false },
        type: { $in: readableTypes },
      };

      if (!req.user) {
        docFilter.isPublic = true;
      }

      const allDocuments = await Document.find(docFilter)
        .select('slug title path type subtypeId order isPublic parentId')
        .sort({ order: 1 })
        .lean();

      // Index docs by parentId for fast tree building
      const childrenByParent = new Map<string, typeof allDocuments>();
      const rootDocs: typeof allDocuments = [];

      allDocuments.forEach(doc => {
        if (!doc.parentId) {
          rootDocs.push(doc);
        } else {
          const parentKey = doc.parentId.toString();
          if (!childrenByParent.has(parentKey)) {
            childrenByParent.set(parentKey, []);
          }
          childrenByParent.get(parentKey)!.push(doc);
        }
      });

      // Recursively build tree node
      const buildTreeNode = (doc: typeof allDocuments[number]): Record<string, unknown> => {
        const docId = doc._id.toString();
        const kids = childrenByParent.get(docId) || [];
        return {
          _id: docId,
          slug: doc.slug,
          title: doc.title,
          path: doc.path,
          isPublic: doc.isPublic,
          order: doc.order,
          children: kids.map(buildTreeNode),
        };
      };

      // Group root documents by subtypeId
      const docsBySubtype = new Map<string, Record<string, unknown>[]>();
      rootDocs.forEach(doc => {
        const key = doc.subtypeId?.toString() || 'default';
        if (!docsBySubtype.has(key)) {
          docsBySubtype.set(key, []);
        }
        docsBySubtype.get(key)!.push(buildTreeNode(doc));
      });

      // Build grouped response: le chiavi seguono i tipi leggibili, così il
      // frontend riceve sempre un array (anche vuoto) per ogni tipo che gli è
      // consentito vedere, e nessuna chiave per quelli che non gli competono.
      const grouped: Record<string, Record<string, unknown>[]> = Object.fromEntries(
        readableTypes.map(t => [t, [] as Record<string, unknown>[]])
      );

      subtypes.forEach(subtype => {
        const subtypeId = subtype._id.toString();
        const subtypeDocs = docsBySubtype.get(subtypeId) || [];

        if (subtypeDocs.length > 0 || req.user) {
          grouped[subtype.type]?.push({
            _id: subtypeId,
            slug: subtype.slug,
            title: subtype.title,
            order: subtype.order,
            expandedByDefault: subtype.expandedByDefault,
            documents: subtypeDocs
          });
        }
      });

      res.json({ result: true, data: { routes: grouped } });
    } catch (error: unknown) {
      logger.error('Error in listRoutesHierarchical:', error);
      res.status(500).json({ result: false, error: 'Errore recupero documenti gerarchici', code: 'LIST_HIERARCHICAL_ERROR' });
    }
  }

  /**
   * GET /documents/search
   * Full-text search using MongoDB text index
   */
  static async textSearch(req: Request, res: Response): Promise<void> {
    try {
      const { q, type } = req.query;

      if (!q || typeof q !== 'string') {
        res.status(400).json({ result: false, error: 'Query parameter "q" required', code: 'MISSING_QUERY' });
        return;
      }

      // MongoDB text search query
      const filter: Record<string, unknown> = {
        $text: { $search: q },
        deletedAt: null,
        isDraft: { $ne: true },
        visible: { $ne: false }
      };

      // Only show public documents to non-authenticated users
      if (!req.user) {
        filter.isPublic = true;
      }

      // Default-deny sui tipi: il manuale master non deve comparire nei
      // risultati di ricerca di chi non può aprirlo.
      applyReadableTypeFilter(filter, req, type);

      const results = await Document.find(filter)
        .select('title path type slug')
        .sort({ score: { $meta: 'textScore' } })
        .limit(20)
        .lean();

      const data = results.map(doc => ({
        title: doc.title,
        url: `/${doc.type}/${doc.path}`,
        type: doc.type
      }));

      res.json({
        result: true,
        data: {
          query: q,
          results: data,
          count: data.length
        }
      });
    } catch (error: unknown) {
      logger.error('[textSearch] Error:', error);
      res.status(500).json({ result: false, error: 'Search failed', code: 'SEARCH_ERROR' });
    }
  }

  /**
   * GET /documents/semantic-search
   */
  static async semanticSearch(req: Request, res: Response): Promise<void> {
    try {
      const { q: query, type, limit = 5, minSimilarity = 0.01 } = req.query;

      if (!query || typeof query !== 'string') {
        res.status(400).json({ result: false, error: 'Query richiesta', code: 'MISSING_QUERY' });
        return;
      }

      const displayLimit = Math.min(Number(limit) || 5, 10);
      const aiLimit = 10;
      const questionQuery = isQuestion(query);
      // Per parole singole si pesca più a fondo: le sezioni vicine per significato
      // risalgono la lista e non devono essere tagliate prima di riordinarla.
      const fetchLimit = questionQuery ? Math.max(displayLimit, aiLimit) : TERM_FETCH_LIMIT;
      const clientMinSimilarity = Number(minSimilarity);
      const scope = isDocumentType(type) && canReadDocumentType(req, type) ? type : undefined;

      // Per le domande il Bibliotecario decide in base al coseno grezzo, anche
      // nella fascia 0.1-0.3 che il client (minSimilarity=0.3) taglierebbe a
      // monte: sotto, la lista mostrata viene comunque filtrata come prima.
      const fetchMinScore = questionQuery ? Math.min(clientMinSimilarity, QUESTION_FETCH_MIN_SIMILARITY) : clientMinSimilarity;
      const search = (ranking: 'hybrid' | 'keyword-first') =>
        EmbeddingService.semanticSearch(query, scope, fetchLimit, fetchMinScore, undefined, undefined, ranking);

      // La lista mostrata ha sempre prima le corrispondenze per parola; il
      // Bibliotecario ragiona invece sulla fusione a pari peso.
      const [listedResults, contextResults] = await Promise.all([
        search('keyword-first'),
        questionQuery ? search('hybrid') : Promise.resolve([])
      ]);
      const searchResults = [...listedResults, ...contextResults];

      // Una domanda senza risultati resta in SSE: il client di useSSESearch non
      // sa leggere una risposta JSON, e il Bibliotecario deve poter rispondere
      // "non coperta" anche qui.
      if (searchResults.length === 0 && !questionQuery) {
        res.json({ result: true, data: { results: [], totalResults: 0, query } });
        return;
      }

      const chunkIds = [...new Set(searchResults.map(r => r.chunkId).filter(Boolean))];
      const db = mongoose.connection.db;
      if (!db) throw new Error('Database connection not available');

      const chunks = await loadReassembledChunks(db, chunkIds);

      const documentIds = chunks.map(c => c.documentId).filter(Boolean);
      const docFilter: Record<string, unknown> = {
        _id: { $in: documentIds.map(id => new mongoose.Types.ObjectId(id)) },
        deletedAt: null,
        isDraft: { $ne: true },
        visible: { $ne: false },
        // Seconda linea di difesa: i tipi riservati non vengono indicizzati
        // (Document.post('save')), ma se un documento cambia tipo o resta un
        // chunk orfano, il join qui lo scarta comunque.
        type: { $in: readableDocumentTypes(req) }
      };

      if (!req.user) {
        docFilter.isPublic = true;
      }

      const docs = await Document.find(docFilter).lean();
      const docMap = new Map(docs.map(d => [d._id.toString(), d]));

      const subtypeIds = [...new Set(docs.map(d => d.subtypeId.toString()))];
      const subtypes = await db.collection('document_subtypes').find({
        _id: { $in: subtypeIds.map(id => new mongoose.Types.ObjectId(id)) }
      }).toArray();
      const subtypeMap = new Map(subtypes.map(s => [s._id.toString(), s]));

      const RRF_K = 60;
      const maxRrfScore = 2 / (RRF_K + 1);

      // Risultato mostrato → match di ricerca da cui deriva (coseno, keyword).
      const sourceOf = new Map<object, { chunkId?: string; vectorScore?: number; keywordHit?: boolean; headingHit?: boolean; matchStart?: number; matchEnd?: number }>();

      const toItem = (result: (typeof searchResults)[number]) => {
        const chunk = chunks.find(c => c.chunkId === result.chunkId);
        if (!chunk) return null;

        const doc = docMap.get(chunk.documentId.toString());
        if (!doc) return null;

        // Il testo prima del primo titolo ha slug `intro-content` ma nessun
        // elemento con quell'id nella pagina: il link porta in cima al documento.
        const anchorSlug = result.slug === INTRO_CHUNK_SLUG ? '' : result.slug;
        const anchor = anchorSlug ? `#${anchorSlug}` : '';
        const subtype = subtypeMap.get(doc.subtypeId.toString());
        const normalizedScore = Math.min((result.score / maxRrfScore) * 100, 100);

        const item = {
          document: {
            _id: doc._id,
            slug: doc.slug,
            title: doc.title,
            content: chunk.content.substring(0, 300) + (chunk.content.length > 300 ? '...' : ''),
            tags: doc.tags || [],
            isDraft: doc.isDraft || false
          },
          route: {
            path: doc.path,
            type: doc.type,
            subtypeTitle: subtype?.title || '',
            anchor,
            fullPath: `/${doc.type}/${doc.path}${anchor}`
          },
          matchLevel: chunk.headingLevel,
          matchHeading: result.heading,
          similarity: result.score,
          matchScore: normalizedScore.toFixed(0) + '%',
          // Coseno grezzo e corrispondenza per parola: servono a capire perché
          // una sezione compare (undefined se il worker non li manda).
          vectorScore: (result as { vectorScore?: number }).vectorScore,
          keywordHit: (result as { keywordHit?: boolean }).keywordHit
        };
        sourceOf.set(item, result);
        return item;
      };
      const toItems = (found: typeof searchResults) =>
        found.map(toItem).filter((r): r is NonNullable<typeof r> => r !== null);

      // Testo della sezione da dare al giudice o al modello: tutta se sta nel tetto, altrimenti una finestra
      // attorno al pezzo che ha corrisposto. Gli offset valgono per il testo di UNA riga di `document_chunks`:
      // per le sezioni ricomposte da più righe (splitTotal > 1, oltre 10000 caratteri) non si usano.
      const matchedExcerpt = (
        chunkId: string,
        match: { matchStart?: number; matchEnd?: number } | undefined,
        maxChars: number
      ): string | undefined => {
        const chunk = chunks.find(c => c.chunkId === chunkId);
        if (!chunk) return undefined;
        const single = (chunk.splitTotal ?? 1) <= 1;
        return excerptAround(chunk.content, single ? match?.matchStart : undefined, single ? match?.matchEnd : undefined, maxChars);
      };

      const validResults = toItems(listedResults);

      // Lista mostrata: per le domande, stesso criterio di prima (match vettoriale ≥
      // minSimilarity oppure keyword). Un worker senza i nuovi campi non filtra.
      const prefiltered = questionQuery
        ? validResults.filter(r => {
            const match = sourceOf.get(r);
            if (!match || !('keywordHit' in match)) return true;
            return match.keywordHit === true || (match.vectorScore ?? 0) >= clientMinSimilarity;
          })
        : rankTermResults(validResults, r => sourceOf.get(r));

      // Il coseno e la parola non separano le sezioni pertinenti da quelle solo vicine per tema:
      // per le domande le giudica il modello (una chiamata, in cache). Senza modello, o se
      // la chiamata fallisce, resta una soglia fissa (passesFallback).
      let displayCandidates = prefiltered;
      if (questionQuery) {
        const chunkIdOf = (item: (typeof prefiltered)[number]) => sourceOf.get(item)?.chunkId ?? '';
        const kept = await judgeRelevance(
          query,
          prefiltered.map(item => ({
            id: chunkIdOf(item),
            title: item.document.title,
            heading: item.matchHeading ?? '',
            text: matchedExcerpt(chunkIdOf(item), sourceOf.get(item), JUDGE_EXCERPT_CHARS) ?? item.document.content
          })),
          {
            isAvailable: () => llm.isAvailable(),
            post: body => llm.post('/search/judge', body, JUDGE_TIMEOUT_MS),
            cacheGet: key => redis.get(key),
            cacheSet: (key, value, ttl) => redis.set(key, value, ttl),
            warn: (message, meta) => logger.warn(message, meta)
          }
        );
        displayCandidates = kept
          ? prefiltered.filter(item => kept.includes(chunkIdOf(item)))
          : prefiltered.filter(item => passesFallback(sourceOf.get(item)));
        logger.info('[Search] pertinenza', { mode: kept ? 'giudice' : 'soglia', candidates: prefiltered.length, kept: displayCandidates.length });
      }
      const displayResults = displayCandidates.slice(0, displayLimit);

      // Nessuna soglia sull'RRF: normalizzato è ~95-100% anche per query senza
      // risposta. Chi decide se serve l'AI è il router del Bibliotecario.
      const relevantResults = toItems(contextResults).slice(0, aiLimit);
      const shouldUseAI = questionQuery;

      if (!shouldUseAI) {
        res.json({
          result: true,
          data: { results: displayResults, totalResults: displayResults.length, query },
        });
        return;
      }

      // --- SSE mode: stream results + AI answer + enrichments ---
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      const sendSSE = (event: string, data: unknown) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      sendSSE('results', {
        result: true,
        data: { results: displayResults, totalResults: displayResults.length, query },
      });

      const keepAlive = setInterval(() => {
        res.write(': keepalive\n\n');
      }, 15000);

      const abortController = new AbortController();

      req.on('close', () => {
        abortController.abort();
        clearInterval(keepAlive);
      });

      const contextChunks: ContextChunk[] = relevantResults.map(r => {
        const match = sourceOf.get(r);
        const chunkId = match?.chunkId;
        const chunk = chunkId ? chunks.find(c => c.chunkId === chunkId) : null;
        return {
          heading: r.matchHeading,
          content: matchedExcerpt(chunkId ?? '', match, SECTION_CONTEXT_CHARS) ?? '',
          source: {
            documentId: r.document?._id?.toString(),
            slug: r.document?.slug,
            fullPath: r.route?.fullPath,
            title: r.document?.title,
            subtypeTitle: r.route?.subtypeTitle || '',
          },
          vectorScore: match?.vectorScore,
        };
      });

      await extensions.emit('documents.search.stream', {
        question: query,
        chunks: contextChunks,
        scope,
        sse: { send: sendSSE },
        signal: abortController.signal,
      });
      if (!abortController.signal.aborted) {
        sendSSE('complete', {});
        res.end();
      }
      clearInterval(keepAlive);
    } catch (error: unknown) {
      logger.error('Error in semanticSearch:', error);
      if (!res.headersSent) {
        res.status(500).json({ result: false, error: 'Errore semantic search', code: 'SEARCH_ERROR' });
      } else {
        try { res.end(); } catch { /* connection already closed */ }
      }
    }
  }

  /**
   * GET /documents/favorites
   */
  static async getFavorites(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ result: false, error: 'Autenticazione richiesta', code: 'UNAUTHORIZED' });
        return;
      }

      const db = mongoose.connection.db;
      if (!db) throw new Error('Database connection not available');

      const favorites = await db.collection('document_favorites').aggregate([
        { $match: { userId: req.user.userId } },
        {
          $lookup: {
            from: 'documents',
            localField: 'documentId',
            foreignField: '_id',
            as: 'document'
          }
        },
        { $unwind: '$document' },
        // Un preferito salvato quando si era master non deve restare visibile
        // dopo la perdita del ruolo.
        { $match: { 'document.type': { $in: readableDocumentTypes(req) } } },
        {
          $project: {
            id: '$_id',
            document: {
              _id: '$document._id',
              slug: '$document.slug',
              title: '$document.title',
              tags: '$document.tags',
              isDraft: '$document.isDraft',
              path: '$document.path',
              type: '$document.type'
            },
            route: {
              path: '$document.path',
              type: '$document.type'
            },
            addedAt: '$createdAt'
          }
        },
        { $sort: { addedAt: -1 } }
      ]).toArray();

      res.json({ result: true, data: favorites });
    } catch (error: unknown) {
      logger.error('Error in getFavorites:', error);
      res.status(500).json({ result: false, error: 'Errore recupero preferiti', code: 'GET_FAVORITES_ERROR' });
    }
  }

  /**
   * POST /documents/:type/:path/favorite
   */
  static async toggleFavorite(req: Request<{ type: string; path: string }>, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ result: false, error: 'Autenticazione richiesta', code: 'UNAUTHORIZED' });
        return;
      }

      const { type, path } = req.params;

      if (!canReadDocumentType(req, type)) {
        res.status(403).json({
          result: false,
          error: 'Documento riservato ai master',
          code: 'DOCUMENT_TYPE_FORBIDDEN'
        });
        return;
      }

      const document = await Document.findOne({
        type: type as DocumentType,
        path,
        deletedAt: null,
        isDraft: false,
        visible: true
      });

      if (!document) {
        res.status(404).json({ result: false, error: 'Documento non trovato', code: 'NOT_FOUND' });
        return;
      }

      const db = mongoose.connection.db;
      if (!db) throw new Error('Database connection not available');

      const existing = await db.collection('document_favorites').findOne({
        userId: req.user.userId,
        documentId: document._id
      });

      if (existing) {
        await db.collection('document_favorites').deleteOne({ _id: existing._id });
        res.json({ result: true, data: { favorited: false }, message: 'Rimosso dai preferiti' });
      } else {
        await db.collection('document_favorites').insertOne({
          userId: req.user.userId,
          documentId: document._id,
          createdAt: new Date()
        });
        res.json({ result: true, data: { favorited: true }, message: 'Aggiunto ai preferiti' });
      }
    } catch (error: unknown) {
      logger.error('Error in toggleFavorite:', error);
      res.status(500).json({ result: false, error: 'Errore toggle favorite', code: 'FAVORITE_ERROR' });
    }
  }

  /**
   * GET /documents/ai-status
   * Returns whether the AI gateway is healthy and available for Q&A.
   * aiAvailable resta false se nessuna feature registrata sul filter la
   * abilita (es. bibliotecario spento) — vedi core/extensions/registry.ts.
   */
  static async aiStatus(req: Request, res: Response): Promise<void> {
    try {
      const capabilities = await extensions.apply('documents.search.capabilities', { aiAvailable: false }, { userId: req.user?.userId });
      res.json({ result: true, data: capabilities });
    } catch {
      res.json({ result: true, data: { aiAvailable: false } });
    }
  }

  // ========== PRIVATE HELPERS ==========

  /**
   * Un H2/H3 troppo lungo per il subprocess Python (config.embeddings.maxTextChars
   * in embeddings-worker) viene spezzato in più righe di `document_chunks`:
   * stesso slug/headingLevel, splitIndex crescente (ChunkParser.splitOversizedChunk,
   * introdotto in 809b9381 il 2026-08-15). Mappare ogni riga 1:1 su una sezione
   * fa comparire quell'intestazione più volte nell'indice di apps/documents -
   * lo split non era mai stato propagato qui. Le si ricompone in una sola voce
   * per slug, concatenando il contenuto nell'ordine dei pezzi.
   */
  private static mergeSplitChunks(chunks: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
    const bySlug = new Map<string, Array<Record<string, unknown>>>();
    const slugOrder: string[] = [];

    for (const chunk of chunks) {
      const slug = chunk.slug as string;
      if (!bySlug.has(slug)) {
        bySlug.set(slug, []);
        slugOrder.push(slug);
      }
      bySlug.get(slug)!.push(chunk);
    }

    return slugOrder.map((slug) => {
      const pieces = bySlug.get(slug)!.sort(
        (a, b) => ((a.splitIndex as number) ?? 0) - ((b.splitIndex as number) ?? 0)
      );
      if (pieces.length === 1) return pieces[0]!;
      return { ...pieces[0], content: pieces.map((p) => p.content as string).join('\n\n') };
    });
  }

  private static convertPlainTextToHTML(content: string, headingLevel: number): string {
    if (!content || !content.trim()) return '<p>Contenuto non disponibile.</p>';

    const lines = content.trim().split('\n');
    const htmlParts: string[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (line.trim().match(/^[•\-\*]\s+/) || line.trim().match(/^\d+[\.\)]\s+/)) {
        const listItems: string[] = [];
        const isBullet = line.trim().match(/^[•\-\*]\s+/);

        while (i < lines.length && (lines[i].trim().match(/^[•\-\*]\s+/) || lines[i].trim().match(/^\d+[\.\)]\s+/))) {
          const itemText = lines[i].trim().replace(/^[•\-\*]\s+/, '').replace(/^\d+[\.\)]\s+/, '');
          const escaped = itemText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          listItems.push(`<li>${escaped}</li>`);
          i++;
        }

        const listTag = isBullet ? 'ul' : 'ol';
        htmlParts.push(`<${listTag}>\n${listItems.join('\n')}\n</${listTag}>`);
      } else if (line.trim()) {
        const escaped = line.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        htmlParts.push(`<p>${escaped}</p>`);
        i++;
      } else {
        i++;
      }
    }

    return htmlParts.join('\n');
  }
}
