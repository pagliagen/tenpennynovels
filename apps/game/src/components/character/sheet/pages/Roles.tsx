/**
 * Archivio delle giocate e lettore. Il riassunto si genera in differita quando
 * il proprietario apre una giocata che non lo ha (una volta per scena).
 */
'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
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

import { Button, Empty, ErrorNote, formatDay, sheetName } from './ui';

interface Role {
  kind: 'session' | 'scene';
  id: string;
  title: string;
  date: string;
  place?: string;
  summary?: string;
  participants: string[];
}

const SUMMARY_MESSAGE: Record<SceneSummaryStatus, string> = {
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
      kind: 'scene', id: s._id, title: s.title, date: s.startedAt, place: s.locationName, summary: s.summary, participants: s.participants ?? []
    })) ?? [])
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const index = roles.findIndex((role) => `${role.kind}-${role.id}` === openKey);
  const current = roles[index];
  const open = (role?: Role) => setOpenKey(role ? `${role.kind}-${role.id}` : null);

  if (current) {
    return (
      <Reader
        key={openKey}
        character={character}
        role={current}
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
        <RoleCard key={`${role.kind}-${role.id}`} character={character} role={role} onRead={() => open(role)} />
      ))}
    </>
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
      initialContent={`Segnalo al master la role "${role.title}" del personaggio "${sheetName(character)}".\n\nNota aggiuntiva:\n`}
    />,
    document.body
  );

  return { buttons, modal, error };
}

function RoleCard({ character, role, onRead }: { character: CharacterSheetData['character']; role: Role; onRead: () => void }): JSX.Element {
  const actions = useRoleActions(character, role);
  return (
    <article className={styles.record}>
      <h3>{role.title}</h3>
      <div className={styles.recordMeta}>{[formatDay(role.date), role.participants.join(', ')].filter(Boolean).join(' · ')}</div>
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
  position: string;
  onBack: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
}

function Reader({ character, role, canEditSummary, position, onBack, onPrevious, onNext }: ReaderProps): JSX.Element {
  const isScene = role.kind === 'scene';
  const sceneTranscript = useSceneTranscript(character._id, isScene ? role.id : undefined);
  const sessionTranscript = useSessionTranscript(character._id, isScene ? undefined : role.id);
  const transcript = isScene ? sceneTranscript : sessionTranscript;
  const summary = useRequestSceneSummary(character._id);
  const update = useUpdateChatScene(character._id);
  const [form, setForm] = useState<{ title: string; summary: string } | null>(null);
  const actions = useRoleActions(character, role);
  const { mutate: requestSummary } = summary;
  const needsSummary = canEditSummary && isScene && !role.summary;

  // Differita di un tick: in StrictMode l'effetto gira due volte e una mutazione
  // lanciata al primo giro non aggiorna più il componente.
  useEffect(() => {
    if (!needsSummary) return;
    const timer = setTimeout(() => requestSummary(role.id), 0);
    return () => clearTimeout(timer);
  }, [needsSummary, role.id, requestSummary]);

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!form?.title.trim()) return;
    update.mutate({ sceneId: role.id, title: form.title.trim(), summary: form.summary.trim() }, { onSuccess: () => setForm(null) });
  };

  const emptySummary = summary.isPending
    ? 'Sto preparando il riassunto…'
    : summary.isError
      ? SUMMARY_MESSAGE.failed
      : summary.data
        ? SUMMARY_MESSAGE[summary.data.status]
        : 'Nessun riassunto.';

  if (form) {
    return (
      <form onSubmit={save}>
        <h2 className={styles.formTitle}>Modifica giocata</h2>
        <label className={styles.field}>
          <span>Titolo</span>
          <input value={form.title} maxLength={150} required onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </label>
        <label className={styles.field}>
          <span>Riassunto</span>
          <textarea value={form.summary} maxLength={10000} rows={8} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
        </label>
        <ErrorNote error={update.error} />
        <div className={styles.formActions}>
          <Button quiet onClick={() => setForm(null)}>Annulla</Button>
          <Button type="submit" disabled={update.isPending}>{update.isPending ? 'Salvataggio…' : 'Salva'}</Button>
        </div>
      </form>
    );
  }

  return (
    <article>
      <div className={styles.readerHead}>
        <Button quiet onClick={onBack}>← Archivio role</Button>
        <div>
          {onPrevious && <Button quiet onClick={onPrevious}>‹ Precedente</Button>}
          {onNext && <Button quiet onClick={onNext}>Successiva ›</Button>}
        </div>
      </div>
      <h1 className={`${styles.title} ${styles.readerTitle}`}>{role.title}</h1>
      <p className={styles.meta}>
        {[formatDay(role.date), position, role.place].filter(Boolean).join(' · ')}
        <br />
        {role.participants.join(', ')}
      </p>
      <p className={styles.cardText}>{role.summary || emptySummary}</p>

      <ErrorNote error={transcript.error ?? actions.error} />
      {transcript.isLoading && <Empty>Caricamento trascrizione…</Empty>}
      {transcript.data && <Transcript text={transcript.data.transcript} />}

      <div className={styles.readerActions}>
        {actions.buttons}
        {isScene && canEditSummary && (
          <Button quiet onClick={() => setForm({ title: role.title, summary: role.summary ?? '' })}>Modifica</Button>
        )}
      </div>
      {actions.modal}
    </article>
  );
}
