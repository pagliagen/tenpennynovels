import { useEffect, useState } from 'react';
import { useAdminTicketDetail, useAdminTicketActions } from '@/hooks/api/useAdminTicketDetail';
import type { TicketPriority, TicketStatus } from '@/lib/api/adminTicketDetail';
import { useConfirm } from '@/hooks/useConfirm';
import { useNotificationStore } from '@/store/notificationStore';
import listStyles from '@/styles/pages/TicketList.module.scss';
import styles from '@/styles/components/TicketDetail.module.scss';
import { backdropClose } from '@/lib/utils/backdrop';

const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Aperto',
  assigned: 'Assegnato',
  in_progress: 'In lavorazione',
  waiting_user: 'In attesa del giocatore',
  closed: 'Chiuso',
  reopened: 'Riaperto',
};
const PRIORITY_LABELS: Record<TicketPriority, string> = { low: 'Bassa', medium: 'Media', high: 'Alta', critical: 'Critica' };
const DEPARTMENT_LABELS: Record<string, string> = {
  master: 'Master',
  technical: 'Tecnico',
  moderation: 'Moderazione',
  administration: 'Amministrazione',
  general: 'Generale',
};

const formatDate = (iso?: string): string =>
  iso ? new Date(iso).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

const errorText = (err: unknown, fallback: string): string => (err instanceof Error && err.message ? err.message : fallback);

interface TicketDetailSidePanelProps {
  selectedTicketId: string | null;
  onClose: () => void;
}

export function TicketDetailSidePanel({ selectedTicketId, onClose }: TicketDetailSidePanelProps) {
  if (!selectedTicketId) return null;
  return <PanelBody key={selectedTicketId} ticketId={selectedTicketId} onClose={onClose} />;
}

function PanelBody({ ticketId, onClose }: { ticketId: string; onClose: () => void }) {
  const { data, isLoading, error } = useAdminTicketDetail(ticketId);
  const actions = useAdminTicketActions(ticketId);
  const addNotification = useNotificationStore((s) => s.addNotification);
  const { confirmWithInput, ConfirmDialogComponent } = useConfirm();

  const [reply, setReply] = useState('');
  const [internal, setInternal] = useState(false);
  const ticket = data?.ticket;

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const notify = (type: 'success' | 'error', message: string): void => {
    addNotification({ type, message });
  };
  const closed = ticket?.status === 'closed';

  const run = async (fn: () => Promise<unknown>, ok: string, fail: string): Promise<void> => {
    try {
      await fn();
      notify('success', ok);
    } catch (err) {
      notify('error', errorText(err, fail));
    }
  };

  const handleSend = async (): Promise<void> => {
    const content = reply.trim();
    if (!content) return;
    try {
      await actions.sendMessage.mutateAsync({ content, isInternal: internal });
      setReply('');
      notify('success', internal ? 'Nota interna aggiunta' : 'Risposta inviata al giocatore');
    } catch (err) {
      notify('error', errorText(err, 'Messaggio non inviato'));
    }
  };

  const handleClose = async (): Promise<void> => {
    const { confirmed, inputValue } = await confirmWithInput({
      title: 'Chiudi il ticket',
      message: 'Il testo che scrivi viene mostrato al GIOCATORE come messaggio «Ticket chiuso: …». Dopo la chiusura non si può più rispondere.',
      type: 'warning',
      confirmLabel: 'Chiudi il ticket',
      input: { placeholder: 'Esito o motivo della chiusura (visibile al giocatore)', required: true, multiline: true },
    });
    if (!confirmed || !inputValue) return;
    await run(() => actions.close.mutateAsync(inputValue), 'Ticket chiuso', 'Chiusura non riuscita');
  };

  const busy = Object.values(actions).some((m) => m.isPending);

  return (
    <div className={listStyles.sidePanelOverlay} role="presentation" onClick={backdropClose(onClose)}>
      <div className={listStyles.sidePanel} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="ticket-side-panel-title">
        <div className={listStyles.sidePanelHeader}>
          <h2 id="ticket-side-panel-title">{ticket?.title ?? 'Ticket'}</h2>
          <button type="button" onClick={onClose} aria-label="Chiudi il pannello">✕</button>
        </div>

        <div className={listStyles.sidePanelContent}>
          {isLoading && <p className={styles.muted}>Caricamento…</p>}
          {error && <p className={styles.error}>{errorText(error, 'Ticket non caricato')}</p>}

          {ticket && data && (
            <>
              <div className={styles.badges}>
                <span className={styles.badge}>Stato: {STATUS_LABELS[ticket.status]}</span>
                <span className={styles.badge}>Priorità: {PRIORITY_LABELS[ticket.priority]}</span>
                <span className={styles.badge}>Reparto: {DEPARTMENT_LABELS[ticket.department] ?? ticket.department}</span>
              </div>

              <dl className={styles.meta}>
                <dt>Categoria</dt><dd>{ticket.categoryLabel}</dd>
                <dt>Aperto da</dt><dd>{ticket.createdBy.name}</dd>
                <dt>Creato il</dt><dd>{formatDate(ticket.createdAt)}</dd>
                <dt>Assegnato a</dt><dd>{ticket.assignedTo ? `${ticket.assignedTo.name} (dal ${formatDate(ticket.assignedAt)})` : 'Nessuno'}</dd>
                {closed && (<><dt>Chiuso il</dt><dd>{formatDate(ticket.closedAt)}{ticket.closedBy ? ` da ${ticket.closedBy.name}` : ''}</dd></>)}
              </dl>

              {!closed && (
                <div className={styles.actions}>
                  {ticket.assignedTo ? (
                    <button type="button" className={styles.btn} disabled={busy} onClick={() => run(() => actions.release.mutateAsync(), 'Ticket rilasciato nella coda', 'Rilascio non riuscito')}>
                      Rilascia nella coda
                    </button>
                  ) : (
                    <button type="button" className={`${styles.btn} ${styles.primary}`} disabled={busy} onClick={() => run(() => actions.take.mutateAsync(), 'Ticket preso in carico', 'Presa in carico non riuscita')}>
                      Prendi in carico
                    </button>
                  )}
                  <label>
                    <span className={styles.muted}>Priorità </span>
                    <select
                      className={styles.select}
                      value={ticket.priority}
                      disabled={busy}
                      onChange={(e) => run(() => actions.setPriority.mutateAsync({ priority: e.target.value as TicketPriority }), 'Priorità aggiornata', 'Priorità non aggiornata')}
                    >
                      {(Object.keys(PRIORITY_LABELS) as TicketPriority[]).map((p) => (<option key={p} value={p}>{PRIORITY_LABELS[p]}</option>))}
                    </select>
                  </label>
                  <button type="button" className={`${styles.btn} ${styles.danger}`} disabled={busy} onClick={handleClose}>Chiudi il ticket…</button>
                </div>
              )}

              <h3 className={styles.sectionTitle}>Conversazione ({data.messages.length})</h3>
              <div className={styles.thread}>
                {data.messages.length === 0 && <p className={styles.muted}>Nessun messaggio.</p>}
                {data.messages.map((m) => (
                  <div key={m.id} className={`${styles.message} ${m.sender.type === 'staff' ? styles.staff : ''} ${m.isInternal ? styles.internal : ''}`}>
                    <div className={styles.messageHead}>
                      <span>
                        <span className={styles.tag}>{m.sender.name}</span> · {m.sender.type === 'staff' ? 'Staff' : 'Giocatore'}
                        {m.isInternal && <span className={styles.tag}> · NOTA INTERNA (il giocatore non la vede)</span>}
                      </span>
                      <span>{formatDate(m.sentAt)}</span>
                    </div>
                    <div className={styles.messageBody}>{m.content}</div>
                  </div>
                ))}
              </div>

              {closed ? (
                <p className={styles.muted}>Il ticket è chiuso: non si può rispondere.</p>
              ) : (
                <>
                  <h3 className={styles.sectionTitle}>Rispondi</h3>
                  <textarea className={styles.textarea} value={reply} maxLength={5000} onChange={(e) => setReply(e.target.value)} placeholder="Scrivi un messaggio…" aria-label="Messaggio" />
                  <label className={styles.check}>
                    <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
                    Nota interna: la vede solo lo staff
                  </label>
                  <button type="button" className={`${styles.btn} ${styles.primary}`} disabled={busy || !reply.trim()} onClick={handleSend}>
                    {internal ? 'Aggiungi nota interna' : 'Invia al giocatore'}
                  </button>
                </>
              )}

              <NoteEditor
                key={ticket.internalNotes ?? ''}
                saved={ticket.internalNotes ?? ''}
                disabled={busy}
                onSave={(note) => run(() => actions.saveNote.mutateAsync(note), 'Appunti salvati', 'Appunti non salvati')}
              />
            </>
          )}
        </div>
        {ConfirmDialogComponent}
      </div>
    </div>
  );
}

/** `key` = testo salvato: quando cambia (salvataggio, rilettura) l'editor riparte da lì senza effetti. */
function NoteEditor({ saved, disabled, onSave }: { saved: string; disabled: boolean; onSave: (note: string) => Promise<void> }) {
  const [note, setNote] = useState(saved);
  return (
    <>
      <h3 className={styles.sectionTitle}>Appunti interni del ticket</h3>
      <textarea className={styles.textarea} value={note} maxLength={5000} onChange={(e) => setNote(e.target.value)} aria-label="Appunti interni" />
      <button type="button" className={styles.btn} disabled={disabled || note === saved} onClick={() => onSave(note)}>
        Salva appunti
      </button>
    </>
  );
}
