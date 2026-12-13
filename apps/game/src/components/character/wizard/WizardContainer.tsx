'use client';

import { useRouter } from 'next/router';
import { useEffect, useRef, useMemo, useState, useCallback, type ReactNode } from 'react';

import { useCharacterForWizard, useCreateCharacter, useUpdateCharacter } from '@/hooks/useCharacter';
import { characterApi } from '@/lib/api/character';
import { api } from '@/lib/api/client';
import { logger } from '@/lib/logger';
import { useAuthStore } from '@/store/authStore';
import { useWizardStore } from '@/store/wizardStore';
import type { CharacterCreatePayload } from '@/types/wizard';
import styles from '@/styles/components/character/wizard/WizardContainer.module.scss';
import type { AuthSessionApiResponse } from '@/types/authSession';

import { Step1BasicInfo } from './steps/Step1BasicInfo';
import { Step2Occupation } from './steps/Step2Occupation';
import { Step3Stats } from './steps/Step3Stats';
import { Step4Skills } from './steps/Step4Skills';
import { Step5Background } from './steps/Step5Background';
import { Step6Review } from './steps/Step6Review';
import { validateAllSteps } from './validation/wizardValidation';
import { EyeIcon } from './EyeIcon';
import { WizardFooter } from './WizardFooter';
import { WizardHeader } from './WizardHeader';
import { WizardSlotsProvider, useWizardSlots } from './WizardSlotsContext';

type SubmitFeedback = {
  type: 'success' | 'error' | 'validation';
  message: string;
  details?: string[];
  warnings?: string[];
} | null;

interface WizardContainerProps {
  characterId?: string;
  onSubmittingChange?: (isSubmitting: boolean) => void;
}

const STEP_HELP_TEXTS: Record<number, ReactNode> = {
  1: (
    <>
      Compila tutti i campi richiesti. I campi marcati con <EyeIcon visible /> sono visibili solo a te e allo staff.
      Segni particolari, patologie e fedina penale possono restare vuoti.
    </>
  ),
  2: "Scegli l'occupazione o esperienza pregressa del tuo personaggio fino ad ora. Questa scelta influenzerà il background e le sue abilità.",
  3: 'Distribuisci 400 punti tra le 8 statistiche base del personaggio.',
  4: 'Assegna i punti abilità in base alla tua occupazione e intelligenza.',
  5: 'Sviluppa la storia e la personalità del tuo personaggio. Il background è visibile solo a te e allo staff.',
  6: 'Controlla tutti i dati e invia per approvazione.',
};

export function WizardContainer({ characterId, onSubmittingChange }: WizardContainerProps): JSX.Element {
  return (
    <WizardSlotsProvider>
      <WizardContainerInner characterId={characterId} onSubmittingChange={onSubmittingChange} />
    </WizardSlotsProvider>
  );
}

function useStoreHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    if (useWizardStore.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }

    let cancelled = false;
    const unsub = useWizardStore.persist.onFinishHydration(() => {
      if (!cancelled) setHydrated(true);
    });

    // Safety net: onFinishHydration doesn't reliably fire in some dev
    // environments (observed with Turbopack HMR) even though localStorage
    // reads are synchronous — force rehydration explicitly rather than
    // waiting indefinitely on an event that may never come.
    Promise.resolve(useWizardStore.persist.rehydrate()).then(() => {
      if (!cancelled) setHydrated(true);
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);
  return hydrated;
}

function WizardContainerInner({ characterId, onSubmittingChange }: WizardContainerProps): JSX.Element {
  const router = useRouter();
  const { footerActionsContent } = useWizardSlots();
  const { selectedCharacter, setSelectedCharacter, setGamePermissions, setAdminPanelAccessFromSession, setCharacterBan } =
    useAuthStore();
  const {
    currentStep,
    setCurrentStep,
    nextStep,
    validateAll,
    transformForBackend,
    reset,
    loadFromDraft,
    markServerSynced,
    loadCreationConfig,
    creationConfig,
    basicInfo,
    occupation,
    stats,
    skills,
    dynamicSkills,
    background,
    _draftCharacterId,
    _serverUpdatedAt,
  } = useWizardStore();

  const hasHydrated = useStoreHydrated();

  const {
    data: existingCharacter,
    isLoading: isLoadingCharacter,
    isError: isCharacterError,
    error: characterError,
    refetch: refetchCharacter,
  } = useCharacterForWizard(
    characterId || '',
    { enabled: !!characterId }
  );

  const createCharacter = useCreateCharacter();
  const updateCharacter = useUpdateCharacter(characterId || '');

  const [submitFeedback, setSubmitFeedback] = useState<SubmitFeedback>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const feedbackRef = useRef<HTMLDivElement>(null);

  const clearFeedback = useCallback(() => setSubmitFeedback(null), []);

  useEffect(() => {
    // Wait for localStorage rehydration BEFORE anything else.
    // React Query may return cached data synchronously on first render,
    // which would cause loadFromDraft to overwrite localStorage data
    // before Zustand has had a chance to rehydrate from it.
    if (!hasHydrated) {
      logger.info('[WizardContainer] load-effect: skipped, store not hydrated yet');
      return;
    }
    if (!characterId || !existingCharacter) {
      logger.info('[WizardContainer] load-effect: skipped, missing characterId or existingCharacter', {
        value: { characterId, hasExistingCharacter: !!existingCharacter, isLoadingCharacter, isCharacterError },
      });
      return;
    }

    // ✅ FIX: Read firstName from store at execution time (not from dependencies)
    // This prevents infinite loop when user types in firstName field
    const currentFirstName = useWizardStore.getState().basicInfo.firstName;
    const draftMatchesCharacter = _draftCharacterId === characterId
      && currentFirstName.trim() !== '';

    // Draft locale già di questo personaggio: vince lui, sempre.
    //
    // Il wizard NON ha un salvataggio intermedio — l'unica scrittura sul server
    // è il submit finale (updateCharacter + submitForApproval qui sotto), quindi
    // la copia di lavoro è il draft in localStorage e il documento su Mongo è
    // fermo all'ultimo tentativo di invio. Prima si ricaricava dal server ogni
    // volta che il suo `updatedAt` non coincideva con `_serverUpdatedAt`: al
    // primo refresh dopo una qualunque scrittura server-side (un submit fallito
    // in validazione scrive comunque il personaggio, o una modifica dello staff)
    // il giocatore si ritrovava silenziosamente riportato allo stato salvato,
    // perdendo tutto il lavoro della sessione. Sintomo osservato: professione
    // cambiata nello Step 2, refresh, e la professione tornava quella vecchia —
    // con il listino ricalcolato di conseguenza (banner "Lingua straniera sul
    // listino della professione" ricomparso).
    //
    // `_serverUpdatedAt` resta registrato per sapere su quale revisione del
    // server si basa il draft, ma non decide più il ricaricamento.
    if (draftMatchesCharacter) {
      // Il nome però è sempre quello del server: bozze locali vecchie ne hanno uno scelto a mano
      if (currentFirstName !== existingCharacter.name) {
        useWizardStore.getState().updateBasicInfo('firstName', existingCharacter.name);
      }
      logger.info('[WizardContainer] load-effect: skipped, il draft locale è di questo personaggio e ha la precedenza', {
        value: { _draftCharacterId, _serverUpdatedAt, serverUpdatedAt: existingCharacter.updatedAt },
      });
      return;
    }

    logger.info('[WizardContainer] load-effect: calling loadFromDraft', {
      value: { characterId, name: existingCharacter.name },
    });
    loadFromDraft(existingCharacter);
  }, [hasHydrated, characterId, existingCharacter, _draftCharacterId, _serverUpdatedAt, loadFromDraft, isLoadingCharacter, isCharacterError]);

  // Load character creation config from backend on mount
  useEffect(() => {
    if (!creationConfig) {
      loadCreationConfig();
    }
  }, [creationConfig, loadCreationConfig]);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash) {
      const stepMatch = hash.match(/^#step-(\d+)$/);
      if (stepMatch && stepMatch[1]) {
        const step = parseInt(stepMatch[1], 10);
        if (step >= 1 && step <= 6) {
          setCurrentStep(step);
        }
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.location.hash = `#step-${currentStep}`;
    }
  }, [currentStep]);

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash;
      const stepMatch = hash.match(/^#step-(\d+)$/);
      if (stepMatch && stepMatch[1]) {
        const step = parseInt(stepMatch[1], 10);
        if (step >= 1 && step <= 6 && step !== currentStep) {
          setCurrentStep(step);
        }
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [currentStep, setCurrentStep]);

  const stepValidation = useMemo(() => {
    const results = validateAllSteps({
      basicInfo,
      occupation,
      stats,
      skills,
      dynamicSkills,
      background,
      creationConfig,
    });
    const validation: Record<number, boolean> = {};
    for (let i = 1; i <= 6; i++) {
      validation[i] = results[i]?.valid ?? true;
    }
    return validation;
  }, [basicInfo, occupation, stats, skills, dynamicSkills, background, creationConfig]);

  /**
   * Salva la bozza sul server.
   *
   * Il wizard è lungo (6 step, 15-30 minuti dichiarati): fino ad ora l'unica
   * scrittura era il submit finale, quindi tutto il lavoro viveva solo nel
   * localStorage del browser — perso cambiando macchina, profilo o pulendo i
   * dati del sito, e invisibile allo staff finché il personaggio non veniva
   * inviato.
   *
   * `skills`/`dynamicSkills` vengono omesse finché la mappa delle abilità è
   * vuota (Step 4 mai aperto in questa sessione): mandare `dynamicSkills: []`
   * cancellerebbe sul server le specializzazioni già salvate, perché
   * CharacterController le sostituisce in blocco.
   */
  const persistDraft = useCallback(async (): Promise<void> => {
    if (!characterId) return;

    const fullPayload = transformForBackend();
    const { skills: _skills, dynamicSkills: _dynamicSkills, ...payloadWithoutSkills } = fullPayload;
    const skillsLoaded = Object.keys(useWizardStore.getState().skills).length > 0;
    const payload: Partial<CharacterCreatePayload> = skillsLoaded
      ? { ...fullPayload }
      : { ...payloadWithoutSkills };

    // Campi ancora vuoti allo Step 1: `occupation` è un ObjectId ref e `gender`
    // un enum, quindi la stringa vuota fa fallire il salvataggio in validazione
    // Mongoose invece di essere trattata come "non compilato".
    if (!payload.occupation) delete payload.occupation;
    if (!payload.gender) delete payload.gender;

    setIsSavingDraft(true);
    try {
      const saved = await updateCharacter.mutateAsync(payload);
      markServerSynced(saved?.updatedAt);
      logger.info('[WizardContainer] bozza salvata sul server', { value: { characterId } });
    } catch (error: any) {
      logger.error('[WizardContainer] salvataggio bozza fallito', { error });
      setSubmitFeedback({
        type: 'error',
        message: `Non sono riuscito a salvare la bozza sul server: ${error?.message || 'errore sconosciuto'}. I dati restano in questo browser, riprova al prossimo passaggio.`,
      });
    } finally {
      setIsSavingDraft(false);
    }
  }, [characterId, transformForBackend, updateCharacter, markServerSynced]);

  const handleNext = () => {
    // La navigazione non aspetta la rete: se lo step è valido si prosegue subito
    // e il salvataggio va in background (il draft locale resta comunque la copia
    // di lavoro, quindi un errore di rete non fa perdere niente).
    if (!nextStep()) {
      // nextStep ha già scritto gli errori dello step nello store: li si mostra
      // in chiaro (prima c'era solo un ⚠️ con tooltip accanto ai campi, invisibile
      // su touch e senza un solo messaggio che dicesse cosa mancava).
      const errors = Object.values(useWizardStore.getState().stepErrors[currentStep] ?? {});
      setSubmitFeedback({
        type: 'validation',
        message: errors.length === 1 ? 'Per continuare manca ancora:' : 'Per continuare completa:',
        details: errors,
      });
      setTimeout(() => feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
      return;
    }
    clearFeedback();
    void persistDraft();
  };

  const handleStepClick = (step: number) => {
    clearFeedback();
    setCurrentStep(step);
  };

  const handleSubmit = async () => {
    clearFeedback();

    const validation = validateAll();
    if (!validation.valid) {
      setSubmitFeedback({
        type: 'validation',
        message: 'Correggi gli errori prima di inviare il personaggio',
        details: Object.values(validation.errors),
      });
      setTimeout(() => feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
      return;
    }

    onSubmittingChange?.(true);

    try {
      const payload = transformForBackend();
      let finalCharacterId: string;

      if (characterId) {
        const character = await updateCharacter.mutateAsync(payload);
        finalCharacterId = character._id;
      } else {
        const character = await createCharacter.mutateAsync(payload);
        finalCharacterId = character._id;
      }

      await characterApi.submitForApproval(finalCharacterId);

      // Refresh session to update permissions (wizard access removed for pending characters)
      try {
        const session = await api.get<AuthSessionApiResponse>('/auth/session');
        if (session.success && session.data?.valid) {
          if (session.data.user) {
            setAdminPanelAccessFromSession(!!session.data.user.canAccessAdminPanel);
          }
          if (session.data.character) {
            setSelectedCharacter(session.data.character);
          }
          if (session.data.gamePermissions) {
            setGamePermissions(session.data.gamePermissions);
          }
          setCharacterBan(session.data.ban ?? null);
        }
      } catch {
        // Non-critical: permissions will refresh on next page load
      }

      setSubmitFeedback({
        type: 'success',
        message: 'Personaggio inviato per approvazione! Lo staff lo revisionerà a breve.',
      });

      setTimeout(() => {
        onSubmittingChange?.(false);
        reset();
        router.push('/');
      }, 2500);
    } catch (error: any) {
      onSubmittingChange?.(false);
      const rawErrors = error?.details?.errors || error?.details;
      const rawWarnings = error?.details?.warnings;

      const toDetailsArray = (raw: any): string[] | undefined => {
        if (!raw) return undefined;
        if (Array.isArray(raw)) return raw.length > 0 ? raw : undefined;
        if (typeof raw === 'object') {
          const vals = Object.values(raw).filter((v) => typeof v === 'string') as string[];
          return vals.length > 0 ? vals : undefined;
        }
        return undefined;
      };

      setSubmitFeedback({
        type: 'error',
        message: error.message || 'Errore sconosciuto durante l\'invio',
        details: toDetailsArray(rawErrors),
        warnings: toDetailsArray(rawWarnings),
      });
      setTimeout(() => feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
    }
  };

  const isSubmitting = createCharacter.isPending || updateCharacter.isPending;

  const fieldVisibility = creationConfig?.fieldVisibility;

  const renderStepContent = () => {
    switch (currentStep) {
      case 1: return <Step1BasicInfo fieldVisibility={fieldVisibility} />;
      case 2: return <Step2Occupation />;
      case 3: return <Step3Stats />;
      case 4: return <Step4Skills />;
      case 5: return <Step5Background />;
      case 6: return <Step6Review onSubmit={handleSubmit} isSubmitting={isSubmitting} />;
      default: return null;
    }
  };

  if (characterId && isLoadingCharacter) {
    return (
      <div className={styles.wizardContainer}>
        <div className={styles.loading}>Caricamento dati personaggio...</div>
      </div>
    );
  }

  if (characterId && isCharacterError) {
    return (
      <div className={styles.wizardContainer}>
        <div className={styles.loading}>
          <p>Errore nel caricamento del personaggio: {characterError?.message || 'Errore sconosciuto'}</p>
          <button
            type="button"
            onClick={() => refetchCharacter()}
            className={styles.retryButton}
          >
            Riprova
          </button>
        </div>
      </div>
    );
  }

  const charName = selectedCharacter?.name || 'Nuovo Personaggio';

  return (
    <div className={styles.wizardContainer}>
      <WizardHeader
        characterName={charName}
        currentStep={currentStep}
        onStepClick={handleStepClick}
        stepValidation={stepValidation}
      />
      <div className={styles.wizardBody}>
        <div className={`${styles.wizardBodyBackground} ${currentStep === 6 ? styles.step6 : ''}`}></div>
        <div className={styles.wizardContent}>
          {submitFeedback && (
            <div
              ref={feedbackRef}
              className={`${styles.feedbackBanner} ${styles[`feedback--${submitFeedback.type}`]}`}
            >
              <div className={styles.feedbackHeader}>
                <span className={styles.feedbackIcon}>
                  {submitFeedback.type === 'success' && '\u2713'}
                  {submitFeedback.type === 'error' && '\u2717'}
                  {submitFeedback.type === 'validation' && '\u26A0'}
                </span>
                <span className={styles.feedbackMessage}>{submitFeedback.message}</span>
                <button
                  type="button"
                  className={styles.feedbackClose}
                  onClick={clearFeedback}
                  aria-label="Chiudi"
                >&times;</button>
              </div>
              {submitFeedback.details && submitFeedback.details.length > 0 && (
                <ul className={styles.feedbackDetails}>
                  {submitFeedback.details.map((detail, i) => (
                    <li key={i}>{detail}</li>
                  ))}
                </ul>
              )}
              {submitFeedback.warnings && submitFeedback.warnings.length > 0 && (
                <ul className={styles.feedbackWarnings}>
                  {submitFeedback.warnings.map((warning, i) => (
                    <li key={i}>{warning}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {renderStepContent()}
        </div>
      </div>
      <WizardFooter
        currentStep={currentStep}
        totalSteps={6}
        helpText={STEP_HELP_TEXTS[currentStep] || ''}
        onNext={handleNext}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting || isSavingDraft}
        customActions={footerActionsContent}
      />
    </div>
  );
}
