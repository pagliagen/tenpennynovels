/**
 * Step 6: Revisione
 *
 * Riepilogo per sezione (con il rimando a ciascuna) e invio allo staff.
 *
 * @module components/character/wizard/steps/Step6Review
 * @since 2.0.0
 */

'use client';

import { logger } from '@common/logger';
import { useWizardStore } from '@/store/wizardStore';
import styles from '@/styles/components/character/wizard/Step6Review.module.scss';

import { STEP_LABELS } from '../WizardTabBar';

const REVIEWED_STEPS = [1, 2, 3, 4, 5];

interface Step6ReviewProps {
  onSubmit: () => Promise<void>;
  onGoToStep: (step: number) => void;
  isSubmitting: boolean;
}

export function Step6Review({ onSubmit, onGoToStep, isSubmitting }: Step6ReviewProps): JSX.Element {
  const { validateAll } = useWizardStore();

  // Dal risultato fresco di validateAll, non da stepErrors: quello si popola solo
  // mentre si interagisce con i campi e resta vuoto per gli step mai toccati
  const validation = validateAll();

  const errorsOf = (step: number): string[] =>
    Object.entries(validation.errors)
      .filter(([key]) => key.startsWith(`step${step}_`))
      .map(([, error]) => error);

  const handleSubmit = async () => {
    if (!validation.valid) return;

    try {
      await onSubmit();
    } catch (error) {
      logger.error('Submission error:', { error });
    }
  };

  return (
    <div className={styles.stepContent} data-step="conferma">
      <div className={styles.card}>
        <p>
          Hai raggiunto l&apos;ultima fase della procedura di creazione del personaggio.
          <br />
          Prima dell&apos;invio definitivo, assicurati che tutti i dati inseriti siano corretti e coerenti.
        </p>
        <p>
          Una volta confermato, il personaggio entrerà in fase di approvazione. Durante questo periodo potrai consultare
          i documenti ed esplorare le chat.
        </p>

        <ul className={styles.checks}>
          {REVIEWED_STEPS.map((step) => {
            const errors = errorsOf(step);
            const isValid = errors.length === 0;
            return (
              <li key={step} className={styles.check}>
                <span className={isValid ? styles.iconValid : styles.iconInvalid} aria-hidden>
                  {isValid ? '✓' : '✗'}
                </span>
                <span>
                  {STEP_LABELS[step]}
                  {!isValid && ` — ${errors.join(' · ')}`}
                </span>
                <button
                  type="button"
                  className={styles.openButton}
                  aria-label={`Apri ${STEP_LABELS[step]}`}
                  onClick={() => onGoToStep(step)}
                >
                  Apri
                </button>
              </li>
            );
          })}
        </ul>

        <p>I tempi di revisione possono arrivare fino a 48 ore.</p>

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!validation.valid || isSubmitting}
          className={styles.submitButton}
        >
          {isSubmitting ? 'Invio in corso...' : 'Invia allo staff'}
        </button>
      </div>
    </div>
  );
}
