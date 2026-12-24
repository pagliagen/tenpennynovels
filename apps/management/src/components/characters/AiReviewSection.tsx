/**
 * AiReviewSection - spunti di verifica dell'AI su un personaggio in attesa.
 *
 * Non è un verdetto: ogni rilievo cita le parole della scheda e dice cosa chiedere. La gravità si legge dal
 * simbolo e dalla parola, mai dal solo colore.
 */
import React from 'react';
import type { AiReview, AiReviewSeverity } from '@/types/api/CharacterAiReview';
import styles from '@/styles/components/AiReviewSection.module.scss';

const FIELD_LABELS: Record<string, string> = {
  identity: 'Identità', birth: 'Nascita', occupation: 'Occupazione', education: 'Istruzione', family: 'Stato civile e precedenti',
  health: 'Salute', appearance: 'Aspetto e descrizioni', briefHistory: 'Storia in breve', significantEvents: 'Fatti salienti',
  importantRelationships: 'Relazioni importanti', personality: 'Personalità', ideology: 'Ideologia e credo',
  significantPlaces: 'Luoghi significativi', fearsAndPhobias: 'Paure e fobie', secrets: 'Segreti', goalsAndMotivations: 'Obiettivi e motivazioni',
};

const CATEGORY_LABELS: Record<string, string> = {
  anacronismo: 'Anacronismo', incoerenza: 'Incoerenza interna', occupazione: 'Occupazione e storia',
  estrazione: 'Istruzione e ceto', verosimiglianza: 'Verosimiglianza', luoghi: 'Luoghi e ambientazione',
};

const SEVERITY: Record<AiReviewSeverity, { symbol: string; label: string }> = {
  alta: { symbol: '▲', label: 'Priorità alta' },
  media: { symbol: '■', label: 'Priorità media' },
  bassa: { symbol: '●', label: 'Nota' },
};

interface Props {
  review: AiReview | null | undefined;
  isLoading: boolean;
  isRunning: boolean;
  error: string | null;
  onRun: () => void;
}

export function AiReviewSection({ review, isLoading, isRunning, error, onRun }: Props) {
  return (
    <section className={styles.section} aria-label="Analisi AI">
      <header className={styles.header}>
        <h3>Analisi AI</h3>
        <button type="button" onClick={onRun} disabled={isRunning} className={styles.run}>
          {isRunning ? 'Analisi in corso…' : review ? 'Rianalizza' : 'Analizza con AI'}
        </button>
      </header>
      <p className={styles.disclaimer}>
        Spunti da verificare, non un verdetto: l&apos;AI legge solo il testo della scheda (non le statistiche) e può sbagliare.
      </p>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {isLoading && !review && <p className={styles.muted}>Carico l&apos;ultima analisi…</p>}
      {!isLoading && !review && !isRunning && !error && <p className={styles.muted}>Nessuna analisi ancora. Premi «Analizza con AI».</p>}

      {review && (
        <>
          <p className={styles.meta}>
            Eseguita il {new Date(review.createdAt).toLocaleString('it-IT')} · modello {review.model}
            {review.stale && <strong> · ATTENZIONE: il personaggio è stato reinviato dopo questa analisi</strong>}
          </p>

          {review.notes.length > 0 && (
            <ul className={styles.notes}>
              {review.notes.map((n) => <li key={n.code}><strong>Controllo automatico:</strong> {n.message}</li>)}
            </ul>
          )}

          {review.findings.length === 0 ? (
            <p className={styles.ok}>✔ L&apos;AI non ha trovato nulla da segnalare nel testo. Resta comunque da leggere la scheda.</p>
          ) : (
            <ol className={styles.findings}>
              {review.findings.map((f, i) => (
                <li key={`${f.field}-${i}`} className={styles.finding}>
                  <div className={styles.findingHead}>
                    <span className={styles.severity}><span aria-hidden="true">{SEVERITY[f.severity].symbol}</span> {SEVERITY[f.severity].label}</span>
                    <span>{CATEGORY_LABELS[f.category] ?? f.category}</span>
                    <span className={styles.field}>{FIELD_LABELS[f.field] ?? f.field}</span>
                  </div>
                  <blockquote className={styles.quote}>«{f.quote}»</blockquote>
                  <p>{f.observation}</p>
                  <p className={styles.question}><strong>Da chiedere / controllare:</strong> {f.question}</p>
                </li>
              ))}
            </ol>
          )}
          {review.dropped > 0 && <p className={styles.muted}>{review.dropped} rilievi scartati perché la citazione non compare nella scheda.</p>}
        </>
      )}
    </section>
  );
}
