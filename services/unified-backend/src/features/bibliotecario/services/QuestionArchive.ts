import { logger } from '@shared/utils/logger';
import { resolvePublicSections, type PublicSection, type SectionRef } from '../../documenti/api';
import { escapeRegex } from '@shared/utils/validation';
import {
  LibrarianQuestion,
  QUESTION_ROUTES,
  QUESTION_STATUSES,
  MAX_LINKED_SECTIONS,
  type ILibrarianQuestion,
  type ILinkedSection,
  type IQuestionSource,
  type QuestionRoute,
  type QuestionStatus,
} from '../models/LibrarianQuestion';
import { MAX_ANSWER_CHARS, MAX_QUESTION_CHARS, normalizeQuestion, questionKey } from '../utils/questionKey';
import { pickReusableAnswer } from '../utils/reusableAnswer';

/** Una voce da valutare senza nuove richieste scade dopo questo tempo. */
export const PENDING_RETENTION_DAYS = 90;
/** Tetto di voci NUOVE al giorno per processo: chiunque può fare domande anonime. */
export const MAX_NEW_ENTRIES_PER_DAY = 300;
const MAX_SOURCES = 5;

export interface RecordInput {
  question: string;
  scope?: string;
  route: QuestionRoute;
  topCosine: number;
  answer?: string;
  model?: string;
  sources?: IQuestionSource[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
let newEntriesDay = '';
let newEntriesToday = 0;
let lastWarnAt = 0;

function takeNewEntrySlot(now: Date): boolean {
  const day = now.toISOString().slice(0, 10);
  if (day !== newEntriesDay) {
    newEntriesDay = day;
    newEntriesToday = 0;
  }
  if (newEntriesToday >= MAX_NEW_ENTRIES_PER_DAY) return false;
  newEntriesToday += 1;
  return true;
}

/** Solo per i test. */
export function resetNewEntryCounter(): void {
  newEntriesDay = '';
  newEntriesToday = 0;
}

function warnOncePerMinute(message: string, error: unknown): void {
  const now = Date.now();
  if (now - lastWarnAt < 60_000) return;
  lastWarnAt = now;
  logger.warn(message, { error: error instanceof Error ? error.message : String(error) });
}

export class QuestionArchiveError extends Error {
  constructor(message: string, readonly status: 400 | 404, readonly code: string) {
    super(message);
  }
}

export type ReviewedReply =
  | { key: string; kind: 'answer'; answer: string; sources: IQuestionSource[] }
  | { key: string; kind: 'context'; sections: PublicSection[] };

const toSource = (section: PublicSection): IQuestionSource => ({ heading: section.heading, title: section.title, fullPath: section.fullPath });

const pendingExpiry = (now: Date): Date => new Date(now.getTime() + PENDING_RETENTION_DAYS * DAY_MS);

export class QuestionArchive {
  /**
   * Registra una domanda e la risposta data. Non lancia mai e non va atteso:
   * la ricerca non deve rallentare né rompersi per l'archivio.
   */
  static async record(input: RecordInput): Promise<void> {
    try {
      const question = input.question.trim().slice(0, MAX_QUESTION_CHARS);
      const normalized = normalizeQuestion(question);
      if (normalized.length < 3) return;

      const scope = input.scope ?? '';
      const key = questionKey(normalized, scope);
      const now = new Date();
      const generated = {
        route: input.route,
        topCosine: Math.round((input.topCosine || 0) * 1000) / 1000,
        answer: (input.answer ?? '').slice(0, MAX_ANSWER_CHARS),
        sources: (input.sources ?? []).slice(0, MAX_SOURCES),
        ...(input.model ? { aiModel: input.model } : {}),
      };

      // Voce già nota: si conta la richiesta. La valutazione e la risposta valutata non si toccano.
      const existing = await LibrarianQuestion.findOneAndUpdate(
        { key },
        { $inc: { askedCount: 1 }, $set: { lastAskedAt: now } },
        { returnDocument: 'before' },
      ).lean();

      if (existing) {
        // Finché è da valutare mostra l'ultima risposta; una voce già valutata resta com'è.
        if (existing.status === 'pending') {
          await LibrarianQuestion.updateOne({ key, status: 'pending' }, { $set: { ...generated, expiresAt: pendingExpiry(now) } });
        }
        return;
      }

      if (!takeNewEntrySlot(now)) return;

      try {
        await LibrarianQuestion.create({
          key, question, normalized, scope, ...generated,
          askedCount: 1, firstAskedAt: now, lastAskedAt: now, status: 'pending', expiresAt: pendingExpiry(now),
        });
      } catch (error: unknown) {
        // Due richieste identiche in contemporanea: la seconda trova la voce creata dalla prima.
        if ((error as { code?: number }).code === 11000) {
          await LibrarianQuestion.updateOne({ key }, { $inc: { askedCount: 1 }, $set: { lastAskedAt: now } });
          return;
        }
        throw error;
      }
    } catch (error: unknown) {
      warnOncePerMinute('[Bibliotecario] archivio domande non scritto', error);
    }
  }

  /**
   * Risposta già valutata per questa domanda, solo a corrispondenza esatta del testo normalizzato.
   * Prima nella sezione richiesta, poi in «Tutti» (una risposta valutata per «Tutti» vale per ogni sezione).
   * Le sezioni collegate si rileggono ogni volta (titolo, link e testo aggiornati) e solo se ancora pubbliche.
   * Non lancia: in caso di errore si risponde come se la voce non ci fosse.
   */
  static async findReusable(question: string, scope: string): Promise<ReviewedReply | null> {
    try {
      const normalized = normalizeQuestion(question.trim());
      if (normalized.length < 3) return null;
      for (const candidateScope of scope === '' ? [''] : [scope, '']) {
        const key = questionKey(normalized, candidateScope);
        const entry = await LibrarianQuestion.findOne({ key }, { status: 1, route: 1, answer: 1, correctedAnswer: 1, sources: 1, linkedSections: 1 }).lean();
        if (!entry) continue;
        const decision = pickReusableAnswer({
          status: entry.status, route: entry.route, answer: entry.answer, correctedAnswer: entry.correctedAnswer,
          sources: entry.sources, linkedCount: entry.linkedSections?.length ?? 0,
        });
        if (!decision) continue;
        const sections = entry.linkedSections?.length ? await resolvePublicSections(entry.linkedSections) : [];
        if (decision.kind === 'answer') {
          return { key, kind: 'answer', answer: decision.answer, sources: sections.length ? sections.map(toSource) : decision.storedSources };
        }
        if (sections.length) return { key, kind: 'context', sections };
        // Tutte le sezioni collegate sono sparite (o non sono più pubbliche): se la voce era stata confermata, vale la risposta confermata.
        if (entry.status === 'valid' && entry.answer.trim()) return { key, kind: 'answer', answer: entry.answer, sources: entry.sources };
      }
      return null;
    } catch (error: unknown) {
      warnOncePerMinute('[Bibliotecario] lettura risposte valutate non riuscita', error);
      return null;
    }
  }

  /** Conta una richiesta servita da una risposta valutata. Non lancia. */
  static async touch(key: string): Promise<void> {
    try {
      await LibrarianQuestion.updateOne({ key }, { $inc: { askedCount: 1 }, $set: { lastAskedAt: new Date() } });
    } catch (error: unknown) {
      warnOncePerMinute('[Bibliotecario] archivio domande non aggiornato', error);
    }
  }

  static async list(options: {
    page: number;
    pageSize: number;
    status?: QuestionStatus;
    route?: QuestionRoute;
    scope?: string;
    search?: string;
    sort: 'recent' | 'frequent';
  }) {
    const filter: Record<string, unknown> = {};
    if (options.status) filter.status = options.status;
    if (options.route) filter.route = options.route;
    if (options.scope !== undefined) filter.scope = options.scope;
    if (options.search) {
      const normalized = normalizeQuestion(options.search);
      if (normalized) filter.normalized = { $regex: escapeRegex(normalized) };
    }
    const sort: Record<string, 1 | -1> = options.sort === 'frequent' ? { askedCount: -1, lastAskedAt: -1 } : { lastAskedAt: -1 };
    const [rows, total] = await Promise.all([
      LibrarianQuestion.find(filter, { key: 0, normalized: 0 }).sort(sort).skip((options.page - 1) * options.pageSize).limit(options.pageSize).lean(),
      LibrarianQuestion.countDocuments(filter),
    ]);
    return { rows, total };
  }

  /** Conteggi per le schede del gestionale: per stato e per esito del routing. */
  static async stats() {
    const [byStatus, byRoute] = await Promise.all([
      LibrarianQuestion.aggregate<{ _id: QuestionStatus; n: number }>([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
      LibrarianQuestion.aggregate<{ _id: QuestionRoute; n: number }>([{ $match: { status: 'pending' } }, { $group: { _id: '$route', n: { $sum: 1 } } }]),
    ]);
    const status = Object.fromEntries(QUESTION_STATUSES.map((s) => [s, byStatus.find((x) => x._id === s)?.n ?? 0])) as Record<QuestionStatus, number>;
    const pendingByRoute = Object.fromEntries(QUESTION_ROUTES.map((r) => [r, byRoute.find((x) => x._id === r)?.n ?? 0])) as Record<QuestionRoute, number>;
    return { status, pendingByRoute };
  }

  /**
   * Valutazione. `pending` rimette la voce in coda (e riattiva la scadenza);
   * `valid`/`invalid` la fissano e la tolgono dalla scadenza.
   */
  static async review(
    id: string,
    patch: { status?: QuestionStatus; correctedAnswer?: string; linkedSections?: SectionRef[] },
    reviewer: string,
  ): Promise<ILibrarianQuestion | null> {
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, ''> = {};
    const now = new Date();

    if (patch.correctedAnswer !== undefined) {
      const text = patch.correctedAnswer.trim().slice(0, MAX_ANSWER_CHARS);
      if (text) $set.correctedAnswer = text;
      else $unset.correctedAnswer = '';
    }
    if (patch.linkedSections !== undefined) {
      const refs = patch.linkedSections.slice(0, MAX_LINKED_SECTIONS);
      const resolved = refs.length ? await resolvePublicSections(refs) : [];
      // Una sezione non trovata o non pubblica non si collega mai: meglio un errore che un collegamento muto.
      if (resolved.length !== refs.length) {
        throw new QuestionArchiveError('Una delle sezioni non esiste o non è pubblica', 400, 'SECTION_NOT_PUBLIC');
      }
      const linked: ILinkedSection[] = resolved.map((r) => ({ documentId: r.documentId, slug: r.slug, title: r.title, heading: r.heading, fullPath: r.fullPath }));
      $set.linkedSections = linked;
    }
    if (patch.status) {
      $set.status = patch.status;
      if (patch.status === 'pending') {
        $set.expiresAt = pendingExpiry(now);
        $unset.reviewedAt = '';
        $unset.reviewedBy = '';
      } else {
        $set.reviewedAt = now;
        $set.reviewedBy = reviewer;
        $unset.expiresAt = '';
      }
    }
    const update: Record<string, unknown> = {};
    if (Object.keys($set).length) update.$set = $set;
    if (Object.keys($unset).length) update.$unset = $unset;
    if (!Object.keys(update).length) return LibrarianQuestion.findById(id).lean();
    return LibrarianQuestion.findByIdAndUpdate(id, update, { returnDocument: 'after', projection: { key: 0, normalized: 0 } }).lean();
  }

  static async remove(id: string): Promise<boolean> {
    return (await LibrarianQuestion.findByIdAndDelete(id)) !== null;
  }
}
