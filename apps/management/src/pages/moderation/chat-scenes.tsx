/**
 * Scene di gioco
 *
 * Le giocate chiuse, con la possibilità di dividerle: in una location c'è una sola scena aperta, quindi due
 * conversazioni contemporanee finiscono insieme. Si scelgono i messaggi che passano a una scena nuova.
 * I riassunti non modificati dai giocatori si rigenerano da soli alla loro prossima apertura.
 */

import Head from 'next/head';
import React, { useState } from 'react';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { Modal } from '@/components/shared/Modal';
import { useChatScene, useChatScenes, useSplitChatScene } from '@/hooks/api/useChatScenes';
import { useConfirm } from '@/hooks/useConfirm';
import { useNotificationStore } from '@/store/notificationStore';
import styles from '@/styles/pages/ChatScenes.module.scss';

const formatDate = (value: string): string => new Date(value).toLocaleString('it-IT');

function SceneSplitModal({ sceneId, onClose }: { sceneId: string; onClose: () => void }): React.ReactElement {
  const { data, isLoading, error } = useChatScene(sceneId);
  const split = useSplitChatScene();
  const addNotification = useNotificationStore((s) => s.addNotification);
  const { confirm, ConfirmDialogComponent } = useConfirm();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const messages = data?.messages ?? [];

  const toggle = (id: string): void => setSelected((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const selectFrom = (index: number): void => setSelected(new Set(messages.slice(index).map((m) => m._id)));
  const canSplit = selected.size > 0 && selected.size < messages.length && !split.isPending;

  const handleSplit = async (): Promise<void> => {
    const ok = await confirm({
      title: 'Dividere la scena?',
      message: `${selected.size} messaggi passano a una scena nuova. L'operazione non si può annullare. I riassunti non modificati dai giocatori si rigenerano.`,
    });
    if (!ok) return;
    try {
      await split.mutateAsync({ sceneId, messageIds: [...selected] });
      addNotification({ type: 'success', message: 'Scena divisa' });
      onClose();
    } catch (err) {
      setSelected(new Set());
      addNotification({ type: 'error', message: err instanceof Error ? err.message : 'Divisione non riuscita' });
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="large"
      title={data ? `${data.locationName} — ${formatDate(data.startedAt)}` : 'Scena'}
      footer={(
        <>
          <button type="button" className={styles.button} onClick={onClose}>Chiudi</button>
          <button type="button" className={styles.primary} disabled={!canSplit} onClick={handleSplit}>
            {split.isPending ? 'Divisione…' : `Sposta in una nuova scena (${selected.size})`}
          </button>
        </>
      )}
    >
      {isLoading && <LoadingSpinner />}
      {error && <p>{error instanceof Error ? error.message : 'Errore'}</p>}
      <p className={styles.hint}>Seleziona i messaggi che appartengono a un&apos;altra giocata. «Da qui in poi» seleziona tutti i successivi.</p>
      <ul className={styles.messages}>
        {messages.map((message, index) => (
          <li key={message._id} className={selected.has(message._id) ? styles.selected : undefined}>
            <label>
              <input type="checkbox" checked={selected.has(message._id)} onChange={() => toggle(message._id)} />
              <span>
                <span className={styles.srOnly}>Seleziona il messaggio di </span>
                <strong>{message.characterName}</strong>
                <small>{formatDate(message.timestamp)}{message.position ? ` · ${message.position}` : ''}</small>
                <span className={styles.content}>{message.content}</span>
              </span>
            </label>
            {index > 0 && <button type="button" className={styles.link} onClick={() => selectFrom(index)}>Da qui in poi</button>}
          </li>
        ))}
      </ul>
      {ConfirmDialogComponent}
    </Modal>
  );
}

export default function ChatScenesPage(): React.ReactElement {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isLoading, error } = useChatScenes(page, search);

  return (
    <ManagementLayout>
      <Head>
        <title>Ten Penny Novels | Scene di gioco</title>
      </Head>
      <div className={styles.page}>
        <header className={styles.header}>
          <h1>Scene di gioco</h1>
          <input
            className={styles.search}
            placeholder="Cerca per luogo"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          />
        </header>
        {isLoading && <LoadingSpinner />}
        {error && <p>{error instanceof Error ? error.message : 'Errore'}</p>}
        {data && (
          <>
            <table className={styles.table}>
              <thead>
                <tr><th>Luogo</th><th>Inizio</th><th>Messaggi</th><th>Partecipanti</th><th>Riassunto</th><th /></tr>
              </thead>
              <tbody>
                {data.list.map((scene) => (
                  <tr key={scene._id}>
                    <td>{scene.locationName}</td>
                    <td>{formatDate(scene.startedAt)}</td>
                    <td>{scene.messageCount}</td>
                    <td>{scene.participants.join(', ')}</td>
                    <td>{scene.hasSummary ? 'generato' : '—'}</td>
                    <td><button type="button" className={styles.button} onClick={() => setOpenId(scene._id)}>Apri</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.list.length === 0 && <p>Nessuna scena chiusa.</p>}
            <div className={styles.pager}>
              <button type="button" className={styles.button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Precedenti</button>
              <span>Pagina {data.pagination.currentPage} di {data.pagination.totalPages}</span>
              <button type="button" className={styles.button} disabled={page >= data.pagination.totalPages} onClick={() => setPage(page + 1)}>Successive</button>
            </div>
          </>
        )}
        {openId && <SceneSplitModal sceneId={openId} onClose={() => setOpenId(null)} />}
      </div>
    </ManagementLayout>
  );
}
