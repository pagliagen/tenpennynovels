/**
 * Archivio delle giocate e lettore. Il riassunto si genera in differita quando
 * il proprietario apre una giocata che non lo ha (una volta per scena).
 */
'use client';

import { useEffect, useState, type FormEvent } from 'react';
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

export function Roles({ character, canEditSummary }: { character: CharacterSheetData['character']; canEditSummary: boolean }): JSX.Element {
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
        onBack={() => open()}
        // l'elenco è dal più recente: "precedente" è quella giocata prima
        onPrevious={index < roles.length - 1 ? () => open(roles[index + 1]) : undefined}
        onNext={index > 0 ? () => open(roles[index - 1]) : undefined}
      />
    );
  }

  if (sessions.isLoading || scenes.isLoading) return <Empty>Caricamento…</Empty>;

  return (
    <>
      <ErrorNote error={sessions.error ?? scenes.error} />
      {roles.length === 0 && <Empty>Nessuna role registrata.</Empty>}
      <ul className={styles.list}>
        {roles.map((role) => (
          <li key={`${role.kind}-${role.id}`}>
            <button type="button" onClick={() => open(role)}>
              <strong>{role.title}</strong>
              <time>{formatDay(role.date)}</time>
              {role.participants.length > 0 && <small>{role.participants.join(', ')}</small>}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

interface ReaderProps {
  character: CharacterSheetData['character'];
  role: Role;
  canEditSummary: boolean;
  onBack: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
}

function Reader({ character, role, canEditSummary, onBack, onPrevious, onNext }: ReaderProps): JSX.Element {
  const isScene = role.kind === 'scene';
  const sceneTranscript = useSceneTranscript(character._id, isScene ? role.id : undefined);
  const sessionTranscript = useSessionTranscript(character._id, isScene ? undefined : role.id);
  const transcript = isScene ? sceneTranscript : sessionTranscript;
  const summary = useRequestSceneSummary(character._id);
  const update = useUpdateChatScene(character._id);
  const [form, setForm] = useState<{ title: string; summary: string } | null>(null);
  const [reporting, setReporting] = useState(false);
  const [downloadError, setDownloadError] = useState<unknown>(null);
  const { mutate: requestSummary } = summary;
  const needsSummary = canEditSummary && isScene && !role.summary;

  // Differita di un tick: in StrictMode l'effetto gira due volte e una mutazione
  // lanciata al primo giro non aggiorna più il componente.
  useEffect(() => {
    if (!needsSummary) return;
    const timer = setTimeout(() => requestSummary(role.id), 0);
    return () => clearTimeout(timer);
  }, [needsSummary, role.id, requestSummary]);

  const download = async () => {
    setDownloadError(null);
    try {
      await (isScene ? downloadSceneTranscript : downloadSessionTranscript)(character._id, role.id);
    } catch (error: unknown) {
      setDownloadError(error);
    }
  };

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

  return (
    <article>
      <div className={styles.row}>
        <Button quiet onClick={onBack}>← Archivio</Button>
        <Button quiet onClick={onPrevious} disabled={!onPrevious}>‹ Precedente</Button>
        <Button quiet onClick={onNext} disabled={!onNext}>Successiva ›</Button>
      </div>

      {form ? (
        <form onSubmit={save}>
          <label className={styles.field}>
            <span>Titolo</span>
            <input value={form.title} maxLength={150} required onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <label className={styles.field}>
            <span>Riassunto</span>
            <textarea value={form.summary} maxLength={10000} rows={8} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
          </label>
          <ErrorNote error={update.error} />
          <div className={styles.row}>
            <Button type="submit" disabled={update.isPending}>{update.isPending ? 'Salvataggio…' : 'Salva'}</Button>
            <Button quiet onClick={() => setForm(null)}>Annulla</Button>
          </div>
        </form>
      ) : (
        <>
          <h2 className={styles.subtitle}>{role.title}</h2>
          <p className={styles.meta}>
            {[formatDay(role.date), role.place, role.participants.join(', ')].filter(Boolean).join(' · ')}
          </p>
          <p className={styles.cardText}>{role.summary || emptySummary}</p>
          <div className={styles.row}>
            <Button onClick={download}>Scarica</Button>
            <Button quiet onClick={() => setReporting(true)}>Segnala</Button>
            {isScene && canEditSummary && (
              <Button quiet onClick={() => setForm({ title: role.title, summary: role.summary ?? '' })}>Modifica</Button>
            )}
          </div>
        </>
      )}

      <ErrorNote error={transcript.error ?? downloadError} />
      {transcript.isLoading && <Empty>Caricamento trascrizione…</Empty>}
      {transcript.data && <pre className={styles.transcript}>{transcript.data.transcript || '(nessun messaggio)'}</pre>}

      {reporting && createPortal(
        <CreateTicketModal
          onClose={() => setReporting(false)}
          initialTitle={`Segnalazione role — ${role.title}`}
          initialContent={`Segnalo al master la role "${role.title}" del personaggio "${sheetName(character)}".\n\nNota aggiuntiva:\n`}
        />,
        document.body
      )}
    </article>
  );
}
