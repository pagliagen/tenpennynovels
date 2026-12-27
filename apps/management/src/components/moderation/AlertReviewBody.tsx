import React from 'react';
import type { ModerationAlertRecord } from '@/lib/api/moderation';
import styles from '@/styles/pages/AutoModeration.module.scss';

export function ScoreDisplay({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const cls = score >= 0.85 ? styles.scoreHigh : score >= 0.7 ? styles.scoreMedium : styles.scoreLow;
  const bg = score >= 0.85 ? '#e74c3c' : score >= 0.7 ? '#f39c12' : '#27ae60';

  return (
    <div className={styles.scoreBar}>
      <div className={styles.scoreFill}>
        <div
          className={styles.scoreFillInner}
          style={{ '--score-pct': `${pct}%`, '--score-bg': bg } as React.CSSProperties}
        />
      </div>
      <span className={`${styles.scoreText} ${cls}`}>{pct}%</span>
    </div>
  );
}

interface AlertReviewBodyProps {
  alert: ModerationAlertRecord;
  /** Come si chiama il contenuto segnalato nelle azioni: «messaggio» o «post» */
  noun: string;
  status: string;
  action: string;
  notes: string;
  onStatusChange: (value: string) => void;
  onActionChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
  isSaving: boolean;
}

/** Parte comune dei modali di revisione di un alert: dati segnalati ed esito */
export function AlertReviewBody({
  alert, noun, status, action, notes, onStatusChange, onActionChange, onNotesChange, onClose, onConfirm, isSaving,
}: AlertReviewBodyProps): React.ReactElement {
  return (
    <>
      <div className={styles.modalField}>
        <span className={styles.fieldLabel}>Score tossicita</span>
        <div className={styles.modalValue}><ScoreDisplay score={alert.toxicityScore} /></div>
      </div>

      <div className={styles.modalField}>
        <span className={styles.fieldLabel}>Contenuto flaggato</span>
        <div className={styles.modalValuePreWrap}>{alert.content}</div>
      </div>

      <div className={styles.modalField}>
        <span className={styles.fieldLabel}>Data</span>
        <div className={styles.modalValue}>{new Date(alert.createdAt).toLocaleString('it-IT')}</div>
      </div>

      {alert.status === 'pending' ? (
        <>
          <div className={styles.modalField}>
            <label htmlFor="alert-review-esito-revisione">Esito revisione</label>
            <select id="alert-review-esito-revisione" value={status} onChange={(e) => onStatusChange(e.target.value)}>
              <option value="reviewed">Revisionato (nessuna azione)</option>
              <option value="dismissed">Archivia (falso positivo)</option>
              <option value="actioned">Sanziona</option>
            </select>
          </div>

          {status === 'actioned' && (
            <div className={styles.modalField}>
              <label htmlFor="alert-review-azione">Azione</label>
              <select id="alert-review-azione" value={action} onChange={(e) => onActionChange(e.target.value)}>
                <option value="">Seleziona...</option>
                <option value="warning">Avvertimento</option>
                <option value="message_hidden">Nascondi {noun}</option>
                <option value="message_deleted">Elimina {noun}</option>
              </select>
            </div>
          )}

          <div className={styles.modalField}>
            <label htmlFor="alert-review-note-opzionale">Note (opzionale)</label>
            <textarea id="alert-review-note-opzionale" value={notes} onChange={(e) => onNotesChange(e.target.value)} placeholder="Note sulla revisione..." />
          </div>

          <div className={styles.modalActions}>
            <button className={styles.cancelBtn} onClick={onClose}>Annulla</button>
            <button className={styles.confirmBtn} onClick={onConfirm} disabled={isSaving}>
              {isSaving ? 'Salvataggio...' : 'Conferma'}
            </button>
          </div>
        </>
      ) : (
        <>
          {alert.reviewNotes && (
            <div className={styles.modalField}>
              <span className={styles.fieldLabel}>Note revisione</span>
              <div className={styles.modalValue}>{alert.reviewNotes}</div>
            </div>
          )}
          {alert.actionTaken && (
            <div className={styles.modalField}>
              <span className={styles.fieldLabel}>Azione intrapresa</span>
              <div className={styles.modalValue}>{alert.actionTaken}</div>
            </div>
          )}
          <div className={styles.modalActions}>
            <button className={styles.cancelBtn} onClick={onClose}>Chiudi</button>
          </div>
        </>
      )}
    </>
  );
}
