/**
 * Domande al Bibliotecario
 *
 * Archivio di ciò che i lettori hanno chiesto e di ciò che il Bibliotecario ha risposto. Si valuta ogni risposta
 * (valida / non valida) e, se non andava, si scrive quella giusta. Una voce raggruppa le richieste identiche
 * («Volte»). Le voci mai valutate scadono dopo 90 giorni senza nuove richieste; le valutate restano.
 * Una domanda valutata viene servita ai lettori così com'è quando la rifanno con lo stesso testo (a meno di maiuscole,
 * accenti e punteggiatura): la risposta scritta a mano vince su quella generata; «Non valida» senza correzione non si ripete.
 * Domande solo simili non corrispondono: serve lo stesso testo. Si possono collegare fino a 5 sezioni di documenti
 * pubblici: diventano i riferimenti della risposta o, senza risposta scritta, il contesto da cui risponde il modello.
 */

import Head from 'next/head';
import React, { useEffect, useState } from 'react';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { Modal } from '@/components/shared/Modal';
import {
  useDeleteLibrarianQuestion,
  useLibrarianQuestionStats,
  useLibrarianQuestions,
  useLinkableSections,
  useReviewLibrarianQuestion,
} from '@/hooks/api/useLibrarianQuestions';
import { useConfirm } from '@/hooks/useConfirm';
import { useNotificationStore } from '@/store/notificationStore';
import type { LibrarianQuestionRow, LinkedSection, QuestionRoute, QuestionStatus } from '@/lib/api/librarianQuestions';
import styles from '@/styles/pages/LibrarianQuestions.module.scss';

const ROUTE_LABELS: Record<QuestionRoute, string> = {
  direct: 'Link diretto',
  synthesis: 'Sintesi AI',
  not_covered: 'Non coperta',
  no_answer: 'Nessuna risposta',
};

const STATUS_LABELS: Record<QuestionStatus, string> = {
  pending: 'Da valutare',
  valid: 'Valida',
  invalid: 'Non valida',
};

const SCOPE_LABELS: Record<string, string> = {
  '': 'Tutti',
  ambientazione: 'Ambientazione',
  regolamento: 'Regolamento',
  'manuale-master': 'Manuale Master',
};

const TABS: { key: QuestionStatus | 'all'; label: string }[] = [
  { key: 'pending', label: 'Da valutare' },
  { key: 'valid', label: 'Valide' },
  { key: 'invalid', label: 'Non valide' },
  { key: 'all', label: 'Tutte' },
];

const formatDate = (value: string): string => new Date(value).toLocaleString('it-IT');

const sameSection = (a: Pick<LinkedSection, 'documentId' | 'slug'>, b: Pick<LinkedSection, 'documentId' | 'slug'>): boolean =>
  a.documentId === b.documentId && a.slug === b.slug;

const sectionLabel = (section: Pick<LinkedSection, 'title' | 'heading'>): string =>
  `${section.title} — ${section.heading || 'introduzione'}`;

function SectionPicker({ linked, onAdd }: { linked: LinkedSection[]; onAdd: (section: LinkedSection) => void }): React.ReactElement {
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);
  const { data, isFetching } = useLinkableSections(search);
  const choices = (data ?? []).filter((choice) => !linked.some((l) => sameSection(l, choice)));

  return (
    <div className={styles.picker}>
      <input
        className={styles.search}
        placeholder="Cerca un documento o una sezione da collegare (almeno 2 lettere)"
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      {isFetching && <small className={styles.hint}>Ricerca…</small>}
      {search.length >= 2 && !isFetching && choices.length === 0 && <small className={styles.hint}>Nessuna sezione pubblica trovata.</small>}
      {choices.length > 0 && (
        <ul className={styles.choices}>
          {choices.map((choice) => (
            <li key={`${choice.documentId}-${choice.slug}`}>
              <span>{sectionLabel(choice)} <small>({choice.type})</small></span>
              <button type="button" className={styles.button} onClick={() => onAdd(choice)}>Collega</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReviewModal({ row, onClose }: { row: LibrarianQuestionRow; onClose: () => void }): React.ReactElement {
  const review = useReviewLibrarianQuestion();
  const remove = useDeleteLibrarianQuestion();
  const addNotification = useNotificationStore((s) => s.addNotification);
  const { confirm, ConfirmDialogComponent } = useConfirm();
  const [corrected, setCorrected] = useState(row.correctedAnswer ?? '');
  const [linked, setLinked] = useState<LinkedSection[]>(row.linkedSections ?? []);
  const busy = review.isPending || remove.isPending;
  const linkedChanged = linked.length !== (row.linkedSections ?? []).length || linked.some((l, i) => !sameSection(l, (row.linkedSections ?? [])[i] ?? { documentId: '', slug: '' }));

  const save = async (status: QuestionStatus): Promise<void> => {
    const changed = corrected.trim() !== (row.correctedAnswer ?? '');
    try {
      await review.mutateAsync({
        id: row._id,
        patch: { status, ...(changed ? { correctedAnswer: corrected } : {}), ...(linkedChanged ? { linkedSections: linked } : {}) },
      });
      addNotification({ type: 'success', message: 'Valutazione salvata' });
      onClose();
    } catch (err) {
      addNotification({ type: 'error', message: err instanceof Error ? err.message : 'Valutazione non salvata' });
    }
  };

  const handleDelete = async (): Promise<void> => {
    const ok = await confirm({ title: 'Eliminare la domanda?', message: 'La voce sparisce dall\'archivio. Se qualcuno la rifà ne nasce una nuova da valutare.' });
    if (!ok) return;
    try {
      await remove.mutateAsync(row._id);
      addNotification({ type: 'success', message: 'Domanda eliminata' });
      onClose();
    } catch (err) {
      addNotification({ type: 'error', message: err instanceof Error ? err.message : 'Eliminazione non riuscita' });
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="large"
      title={row.question}
      footer={(
        <>
          <button type="button" className={styles.danger} disabled={busy} onClick={handleDelete}>Elimina</button>
          <button type="button" className={styles.button} onClick={onClose}>Chiudi</button>
          {row.status !== 'pending' && <button type="button" className={styles.button} disabled={busy} onClick={() => save('pending')}>Rimetti in coda</button>}
          <button type="button" className={styles.button} disabled={busy} onClick={() => save('invalid')}>Non valida</button>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => save('valid')}>Valida</button>
        </>
      )}
    >
      <dl className={styles.meta}>
        <div><dt>Sezione</dt><dd>{SCOPE_LABELS[row.scope] ?? row.scope}</dd></div>
        <div><dt>Esito</dt><dd>{ROUTE_LABELS[row.route]}</dd></div>
        <div><dt>Coseno migliore</dt><dd>{row.topCosine.toFixed(2)}</dd></div>
        <div><dt>Volte</dt><dd>{row.askedCount}</dd></div>
        <div><dt>Ultima</dt><dd>{formatDate(row.lastAskedAt)}</dd></div>
        <div><dt>Stato</dt><dd>{STATUS_LABELS[row.status]}{row.reviewedBy ? ` (${row.reviewedBy})` : ''}</dd></div>
      </dl>

      <h3 className={styles.sectionTitle}>Risposta data{row.aiModel ? ` · ${row.aiModel}` : ''}</h3>
      {row.answer
        ? <p className={styles.answer}>{row.answer}</p>
        : <p className={styles.hint}>{row.route === 'direct' ? 'Nessuna risposta generata: il lettore ha ricevuto il link alla sezione.' : 'Nessuna risposta generata.'}</p>}

      {row.sources.length > 0 && (
        <>
          <h3 className={styles.sectionTitle}>Fonti</h3>
          <ul className={styles.sources}>
            {row.sources.map((source) => (
              <li key={`${source.title}-${source.heading}`}>{source.title}{source.heading && source.heading !== source.title ? ` — ${source.heading}` : ''}</li>
            ))}
          </ul>
        </>
      )}

      <h3 className={styles.sectionTitle}>Sezioni collegate (massimo 5)</h3>
      <p className={styles.hint}>Se non scrivi una risposta, il Bibliotecario risponde partendo da queste sezioni (valida o non valida non cambia nulla) e le mostra come riferimenti. Se scrivi una risposta, vale la tua e le sezioni restano come riferimenti. Solo documenti pubblici. Per salvare premi «Valida» o «Non valida»; la voce deve essere valutata, non «Da valutare».</p>
      {linked.length > 0 && (
        <ul className={styles.choices}>
          {linked.map((section) => (
            <li key={`${section.documentId}-${section.slug}`}>
              <span>{sectionLabel(section)}</span>
              <button type="button" className={styles.button} onClick={() => setLinked(linked.filter((l) => !sameSection(l, section)))}>Scollega</button>
            </li>
          ))}
        </ul>
      )}
      {linked.length < 5 && <SectionPicker linked={linked} onAdd={(section) => setLinked([...linked, section])} />}

      <h3 className={styles.sectionTitle}>Risposta corretta (facoltativa)</h3>
      <p className={styles.hint}>Se la risposta data non andava, scrivi qui quella giusta e premi «Valida»: i lettori che rifanno la stessa domanda riceveranno questa. «Non valida» senza testo non cambia nulla per i lettori.</p>
      <textarea
        className={styles.textarea}
        rows={5}
        maxLength={4000}
        value={corrected}
        onChange={(e) => setCorrected(e.target.value)}
      />
      {ConfirmDialogComponent}
    </Modal>
  );
}

export default function LibrarianQuestionsPage(): React.ReactElement {
  const [tab, setTab] = useState<QuestionStatus | 'all'>('pending');
  const [route, setRoute] = useState<QuestionRoute | ''>('');
  const [scope, setScope] = useState<string | undefined>(undefined);
  const [sort, setSort] = useState<'recent' | 'frequent'>('recent');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, isLoading, error } = useLibrarianQuestions({
    page, search, sort,
    ...(tab !== 'all' ? { status: tab } : {}),
    ...(route ? { route } : {}),
    ...(scope !== undefined ? { scope } : {}),
  });
  const { data: stats } = useLibrarianQuestionStats();
  const openRow = data?.list.find((row) => row._id === openId);

  const resetPage = (): void => setPage(1);
  const countOf = (key: QuestionStatus | 'all'): number | undefined => {
    if (!stats) return undefined;
    return key === 'all' ? stats.status.pending + stats.status.valid + stats.status.invalid : stats.status[key];
  };

  return (
    <ManagementLayout>
      <Head>
        <title>Domande al Bibliotecario · Ten Penny Novels</title>
      </Head>
      <div className={styles.page}>
        <header className={styles.header}>
          <h1>Domande al Bibliotecario</h1>
          <input
            className={styles.search}
            placeholder="Cerca nella domanda"
            value={search}
            onChange={(e) => { setSearch(e.target.value); resetPage(); }}
          />
        </header>

        <div className={styles.tabs} role="tablist">
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={tab === key ? styles.tabActive : styles.tab}
              onClick={() => { setTab(key); resetPage(); }}
            >
              {label}{countOf(key) !== undefined ? ` (${countOf(key)})` : ''}
            </button>
          ))}
        </div>

        <div className={styles.filters}>
          <label>
            Esito{' '}
            <select value={route} onChange={(e) => { setRoute(e.target.value as QuestionRoute | ''); resetPage(); }}>
              <option value="">Tutti</option>
              {(Object.keys(ROUTE_LABELS) as QuestionRoute[]).map((key) => (
                <option key={key} value={key}>
                  {ROUTE_LABELS[key]}{key === 'not_covered' && stats ? ` (da valutare: ${stats.pendingByRoute.not_covered})` : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sezione{' '}
            <select value={scope ?? '*'} onChange={(e) => { setScope(e.target.value === '*' ? undefined : e.target.value); resetPage(); }}>
              <option value="*">Qualsiasi</option>
              {Object.entries(SCOPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Ordina{' '}
            <select value={sort} onChange={(e) => { setSort(e.target.value as 'recent' | 'frequent'); resetPage(); }}>
              <option value="recent">Più recenti</option>
              <option value="frequent">Più frequenti</option>
            </select>
          </label>
        </div>

        {isLoading && <LoadingSpinner />}
        {error && <p>{error instanceof Error ? error.message : 'Errore'}</p>}
        {data && (
          <>
            <table className={styles.table}>
              <thead>
                <tr><th>Domanda</th><th>Sezione</th><th>Esito</th><th>Coseno</th><th>Volte</th><th>Ultima</th><th>Stato</th><th /></tr>
              </thead>
              <tbody>
                {data.list.map((row) => (
                  <tr key={row._id}>
                    <td className={styles.question}>
                      {row.question}
                      {(row.correctedAnswer || row.answer) && (
                        <span className={styles.answerPreview}>{row.correctedAnswer ? `✎ ${row.correctedAnswer}` : row.answer}</span>
                      )}
                    </td>
                    <td>{SCOPE_LABELS[row.scope] ?? row.scope}</td>
                    <td>{ROUTE_LABELS[row.route]}</td>
                    <td>{row.topCosine.toFixed(2)}</td>
                    <td>{row.askedCount}</td>
                    <td>{formatDate(row.lastAskedAt)}</td>
                    <td>{STATUS_LABELS[row.status]}{row.correctedAnswer ? ' ✎' : ''}{row.linkedSections?.length ? ` 🔗${row.linkedSections.length}` : ''}</td>
                    <td><button type="button" className={styles.button} onClick={() => setOpenId(row._id)}>Apri</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.list.length === 0 && (
              <p>
                {search.trim() || route || scope
                  ? 'Nessuna domanda con questi filtri.'
                  : tab === 'pending' && (countOf('all') ?? 0) > 0
                    ? `Niente da valutare. Le altre ${countOf('all')} domande sono già state valutate (tab «Valide» o «Non valide»).`
                    : 'Nessuna domanda.'}
              </p>
            )}
            <div className={styles.pager}>
              <button type="button" className={styles.button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Precedenti</button>
              <span>Pagina {data.pagination.currentPage} di {data.pagination.totalPages}</span>
              <button type="button" className={styles.button} disabled={page >= data.pagination.totalPages} onClick={() => setPage(page + 1)}>Successive</button>
            </div>
          </>
        )}
        {openRow && <ReviewModal key={openRow._id} row={openRow} onClose={() => setOpenId(null)} />}
      </div>
    </ManagementLayout>
  );
}
