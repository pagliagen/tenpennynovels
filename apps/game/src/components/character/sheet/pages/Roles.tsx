/**
 * Archivio delle giocate e lettore. Quando il proprietario apre la sezione si
 * generano i riassunti mancanti (una volta per scena); titolo e riassunto
 * restano sempre modificabili da lui.
 */
'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { CreateTicketModal } from '@/components/tickets/CreateTicketModal';
import {
  downloadSceneTranscript,
  downloadSessionTranscript,
  useCharacterChatScenes,
  useCharacterSessions,
  useRequestSceneSummary,
  useSceneTranscript,
  useSessionTranscript,
  useUpdateChatScene,
  type SceneSummaryStatus
} from '@/hooks/useCharacterDiary';
import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { PencilIcon } from '../icons';
import { Button, Empty, ErrorNote, formatDay, displayName } from './ui';

interface Role {
  kind: 'session' | 'scene';
  id: string;
  title: string;
  date: string;
  place?: string;
  summary?: string;
  /** Il giocatore ha scritto o svuotato il riassunto: non si chiede più */
  summaryEdited?: boolean;
  participants: string[];
}

/** Quanti riassunti si chiedono a ogni apertura della sezione: ogni chiamata al modello si paga */
const MAX_AUTO_SUMMARIES = 5;

type SummaryState = SceneSummaryStatus | 'loading';

const SUMMARY_MESSAGE: Record<SummaryState, string> = {
  loading: 'Sto preparando il riassunto…',
  ready: '',
  locked: 'Nessun riassunto.',
  pending: 'Il riassunto è in preparazione: riapri la giocata fra poco.',
  private: 'Per le giocate nei luoghi privati il riassunto si scrive a mano.',
  unavailable: 'Il riassunto automatico non è disponibile: si può scrivere a mano.',
  failed: 'Il riassunto automatico non è riuscito.'
};

export function Roles({ header, character, canEditSummary }: {
  header: ReactNode;
  character: CharacterSheetData['character'];
  canEditSummary: boolean;
}): JSX.Element {
  const sessions = useCharacterSessions(character._id);
  const scenes = useCharacterChatScenes(character._id);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const roles: Role[] = [
    ...(sessions.data?.sessions.map((s): Role => ({
      kind: 'session', id: s._id, title: s.title, date: s.sessionDate, summary: s.summary, participants: s.participants ?? []
    })) ?? []),
    ...(scenes.data?.scenes.map((s): Role => ({
      kind: 'scene', id: s._id, title: s.title, date: s.startedAt, place: s.locationName, summary: s.summary,
      summaryEdited: !!s.summaryEditedAt, participants: s.participants ?? []
    })) ?? [])
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const index = roles.findIndex((role) => `${role.kind}-${role.id}` === openKey);
  const current = roles[index];
  const open = (role?: Role) => setOpenKey(role ? `${role.kind}-${role.id}` : null);
  const loaded = !!sessions.data && !!scenes.data;
  const missing = roles.filter((role) => role.kind === 'scene' && !role.summary && !role.summaryEdited).map((role) => role.id);
  const summaries = useMissingSummaries(character._id, missing, canEditSummary && loaded);

  if (current) {
    return (
      <Reader
        key={openKey}
        character={character}
        role={current}
        summaryState={summaries[current.id]}
        canEditSummary={canEditSummary}
        position={`Giocata ${roles.length - index} di ${roles.length}`}
        onBack={() => open()}
        // l'elenco è dal più recente: "precedente" è quella giocata prima
        onPrevious={index < roles.length - 1 ? () => open(roles[index + 1]) : undefined}
        onNext={index > 0 ? () => open(roles[index - 1]) : undefined}
      />
    );
  }

  return (
    <>
      {header}
      <p className={styles.meta}>Archivio delle giocate registrate automaticamente</p>
      {(sessions.isLoading || scenes.isLoading) && <Empty>Caricamento…</Empty>}
      <ErrorNote error={sessions.error ?? scenes.error} />
      {!sessions.isLoading && !scenes.isLoading && roles.length === 0 && <p className={styles.meta}>Nessuna role registrata.</p>}
      {roles.map((role) => (
        <RoleCard
          key={`${role.kind}-${role.id}`}
          character={character}
          role={role}
          editable={canEditSummary && role.kind === 'scene'}
          summaryState={summaries[role.id]}
          onRead={() => open(role)}
        />
      ))}
    </>
  );
}

/** Chiede in fila i riassunti mancanti, a partire dalle giocate più recenti */
function useMissingSummaries(characterId: string, sceneIds: string[], enabled: boolean): Record<string, SummaryState> {
  const { mutateAsync } = useRequestSceneSummary(characterId);
  const [states, setStates] = useState<Record<string, SummaryState>>({});
  const queue = useRef(sceneIds);
  queue.current = sceneIds;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const run = async () => {
      for (const id of queue.current.slice(0, MAX_AUTO_SUMMARIES)) {
        if (cancelled) return;
        setStates((s) => ({ ...s, [id]: 'loading' }));
        const status = await mutateAsync(id).then((r) => r.status, () => 'failed' as const);
        setStates((s) => ({ ...s, [id]: status }));
      }
    };
    // Differita di un tick: in StrictMode l'effetto gira due volte
    const timer = setTimeout(run, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, mutateAsync]);

  return states;
}

/** Titolo e riassunto di una giocata: si leggono, e il proprietario li modifica con la matita */
function RoleText({ characterId, role, editable, summaryState, meta, large }: {
  characterId: string;
  role: Role;
  editable: boolean;
  summaryState?: SummaryState;
  meta: ReactNode;
  large?: boolean;
}): JSX.Element {
  const update = useUpdateChatScene(characterId);
  /** `null` in lettura; in modifica solo i campi toccati, così un riassunto arrivato nel frattempo non si perde */
  const [draft, setDraft] = useState<{ title?: string; summary?: string } | null>(null);
  const placeholder = (summaryState && SUMMARY_MESSAGE[summaryState]) || 'Nessun riassunto.';
  const heading = large ? `${styles.title} ${styles.readerTitle}` : styles.roleTitle;

  if (!draft) {
    return (
      <>
        <div className={styles.roleHead}>
          <h3 className={heading}>{role.title}</h3>
          {editable && (
            <button type="button" className={styles.pencil} aria-label="Modifica titolo e riassunto" onClick={() => setDraft({})}>
              <PencilIcon />
            </button>
          )}
        </div>
        <div className={styles.recordMeta}>{meta}</div>
        <p className={styles.summaryBox}>{role.summary || placeholder}</p>
      </>
    );
  }

  const title = draft.title ?? role.title;
  const close = () => {
    update.reset();
    setDraft(null);
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    if (Object.keys(draft).length === 0) close();
    else update.mutate({ sceneId: role.id, ...draft }, { onSuccess: close });
  };

  return (
    <form onSubmit={save}>
      <label className={styles.field}>
        <span>Titolo</span>
        <input value={title} maxLength={150} required autoFocus onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
      </label>
      <label className={styles.field}>
        <span>Riassunto</span>
        <textarea
          value={draft.summary ?? role.summary ?? ''}
          placeholder={placeholder}
          maxLength={10000}
          rows={5}
          onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
        />
      </label>
      <ErrorNote error={update.error} />
      <div className={styles.itemActions}>
        <Button quiet onClick={close}>Annulla</Button>
        <Button type="submit" disabled={update.isPending || !title.trim()}>{update.isPending ? 'Salvataggio…' : 'Salva'}</Button>
      </div>
    </form>
  );
}

/** Scarica e segnala: gli stessi comandi nell'archivio e nel lettore */
function useRoleActions(character: CharacterSheetData['character'], role: Role) {
  const [reporting, setReporting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const download = async () => {
    setError(null);
    try {
      await (role.kind === 'scene' ? downloadSceneTranscript : downloadSessionTranscript)(character._id, role.id);
    } catch (e: unknown) {
      setError(e);
    }
  };

  const buttons = (
    <>
      <Button quiet onClick={download}>Scarica giocata</Button>
      <Button quiet onClick={() => setReporting(true)}>Segnala al master</Button>
    </>
  );

  const modal = reporting && createPortal(
    <CreateTicketModal
      onClose={() => setReporting(false)}
      initialTitle={`Segnalazione role — ${role.title}`}
      initialContent={`Segnalo al master la role "${role.title}" del personaggio "${displayName(character)}".\n\nNota aggiuntiva:\n`}
    />,
    document.body
  );

  return { buttons, modal, error };
}

function RoleCard({ character, role, editable, summaryState, onRead }: {
  character: CharacterSheetData['character'];
  role: Role;
  editable: boolean;
  summaryState?: SummaryState;
  onRead: () => void;
}): JSX.Element {
  const actions = useRoleActions(character, role);
  return (
    <article className={styles.record}>
      <RoleText
        characterId={character._id}
        role={role}
        editable={editable}
        summaryState={summaryState}
        meta={[formatDay(role.date), role.participants.join(', ')].filter(Boolean).join(' · ')}
      />
      <div className={styles.itemActions}>
        <Button quiet onClick={onRead}>Leggi giocata</Button>
      </div>
      <div className={styles.itemActions}>{actions.buttons}</div>
      <ErrorNote error={actions.error} />
      {actions.modal}
    </article>
  );
}

/** Il trascritto arriva come testo `[data] Nome: messaggio`; le righe senza intestazione restano nel messaggio sopra */
function Transcript({ text }: { text: string }): JSX.Element {
  if (!text.trim()) return <p className={styles.meta}>(nessun messaggio)</p>;
  return (
    <div className={styles.transcript}>
      {text.split(/\n(?=\[)/).map((block, i) => {
        const [, when, who, what] = block.match(/^\[([^\]]*)\] ([^:]+): ([\s\S]*)$/) ?? [];
        return who ? <p key={i} title={when}><strong>{who}</strong> — {what}</p> : <p key={i}>{block}</p>;
      })}
    </div>
  );
}

interface ReaderProps {
  character: CharacterSheetData['character'];
  role: Role;
  canEditSummary: boolean;
  summaryState?: SummaryState;
  position: string;
  onBack: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
}

function Reader({ character, role, canEditSummary, summaryState, position, onBack, onPrevious, onNext }: ReaderProps): JSX.Element {
  const isScene = role.kind === 'scene';
  const sceneTranscript = useSceneTranscript(character._id, isScene ? role.id : undefined);
  const sessionTranscript = useSessionTranscript(character._id, isScene ? undefined : role.id);
  const transcript = isScene ? sceneTranscript : sessionTranscript;
  const summary = useRequestSceneSummary(character._id);
  const actions = useRoleActions(character, role);
  const { mutate: requestSummary } = summary;
  // Le giocate oltre il limite dell'apertura della sezione si riassumono quando si leggono
  const needsSummary = canEditSummary && isScene && !role.summary && !role.summaryEdited && !summaryState;

  // Differita di un tick: in StrictMode l'effetto gira due volte e una mutazione
  // lanciata al primo giro non aggiorna più il componente.
  useEffect(() => {
    if (!needsSummary) return;
    const timer = setTimeout(() => requestSummary(role.id), 0);
    return () => clearTimeout(timer);
  }, [needsSummary, role.id, requestSummary]);

  const ownState: SummaryState | undefined = summary.isPending ? 'loading' : summary.isError ? 'failed' : summary.data?.status;

  return (
    <article>
      <div className={styles.readerHead}>
        <Button quiet onClick={onBack}>← Archivio role</Button>
        <div>
          {onPrevious && <Button quiet onClick={onPrevious}>‹ Precedente</Button>}
          {onNext && <Button quiet onClick={onNext}>Successiva ›</Button>}
        </div>
      </div>
      <RoleText
        large
        characterId={character._id}
        role={role}
        editable={canEditSummary && isScene}
        summaryState={ownState ?? summaryState}
        meta={<span>{[formatDay(role.date), position, role.place, role.participants.join(', ')].filter(Boolean).join(' · ')}</span>}
      />

      <ErrorNote error={transcript.error ?? actions.error} />
      {transcript.isLoading && <Empty>Caricamento trascrizione…</Empty>}
      {transcript.data && <Transcript text={transcript.data.transcript} />}

      <div className={styles.readerActions}>{actions.buttons}</div>
      {actions.modal}
    </article>
  );
}
