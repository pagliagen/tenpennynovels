'use client';

import type { ReactNode } from 'react';

import styles from '@/styles/components/character/wizard/WizardFooter.module.scss';

interface WizardFooterProps {
  currentStep: number;
  totalSteps: number;
  helpText: ReactNode;
  onNext: () => void;
  isSubmitting?: boolean;
  customActions?: ReactNode;
}

export function WizardFooter({
  currentStep,
  totalSteps,
  helpText,
  onNext,
  isSubmitting = false,
  customActions,
}: WizardFooterProps): JSX.Element {
  const isLastStep = currentStep === totalSteps;

  return (
    <div className={styles.footer}>
      <span className={styles.helpText}>{helpText}</span>
      <div className={styles.actions}>
        {customActions}
        {/* L'invio sta nella scheda di Revisione */}
        {!isLastStep && (
          <button
            type="button"
            onClick={onNext}
            className={styles.buttonPrimary}
            disabled={isSubmitting}
          >
            Valida e Continua
          </button>
        )}
      </div>
    </div>
  );
}
