/**
 * Placeholder Skill Manager
 *
 * Manages placeholder skills (like "Lingua straniera", "Arte", etc.) that require specialization.
 * User adds multiple specializations and selects ONE as "primary" (receives required bonus to reach requiredMinimum).
 *
 * @module components/character/wizard/shared/PlaceholderSkillManager
 * @since 2.0.0
 */

'use client';

import { MAX_FOREIGN_LANGUAGES } from '@/lib/utils/creationRules';
import { skillCreationCap } from '@/lib/utils/skillPools';
import { useState } from 'react';

import { useWizardStore } from '@/store/wizardStore';
import styles from '@/styles/components/character/wizard/PlaceholderSkillManager.module.scss';
import { logger } from '@common/logger';
import { WarningIcon } from '../WarningIcon';
import { SkillTotalInput } from './SkillTotalInput';

interface PlaceholderSkillManagerProps {
  /** Placeholder skill definition from API */
  placeholderSkill: any;
  /** Required minimum value (config-driven, default 30) */
  requiredMinimum: number;
  /** Step-level validation error for this placeholder (validateStep4), if any */
  error?: string;
  /** Errori dello step: servono per quelli delle singole specializzazioni (skill_<id>) */
  stepErrors?: Record<string, string>;
}

/**
 * Placeholder Skill Manager Component
 *
 * Shows interface for adding/removing specializations.
 * User selects ONE specialization as "primary" (receives required bonus).
 *
 * @param {PlaceholderSkillManagerProps} props - Component props
 * @returns {JSX.Element} Placeholder skill manager
 */
export function PlaceholderSkillManager({
  placeholderSkill,
  requiredMinimum,
  error,
  stepErrors = {},
}: PlaceholderSkillManagerProps): JSX.Element {
  const { skills, dynamicSkills, occupation, creationConfig, addDynamicSkill, removeDynamicSkill, setPrimaryDynamicSkill, updateSkill } =
    useWizardStore();
  const [confirmingRemoval, setConfirmingRemoval] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [specialization, setSpecialization] = useState('');
  const [inputError, setInputError] = useState('');
  const [showInfo, setShowInfo] = useState(false);

  // Find all dynamic skills derived from this placeholder
  const derivedSkills = dynamicSkills.filter((ds) => ds.name === placeholderSkill.name);

  const isLanguage = placeholderSkill.placeholderType === 'lingua';

  // Il concetto di "principale" esiste SOLO se il placeholder è sul listino
  // della professione: lì occupa uno slot obbligatorio, quindi una
  // specializzazione va eletta e portata al minimo richiesto, e solo quella
  // spende dal pool Professione. Fuori dal listino non c'è nessuno slot da
  // occupare: sono tutte specializzazioni libere, senza minimo, a carico del
  // pool hobby — mostrare il radio "Principale" non avrebbe senso.
  const isOccupationPlaceholder = (occupation.requiredPlaceholderSkills || []).includes(
    placeholderSkill.name
  );

  // Get placeholder type label
  const placeholderTypeLabel = getPlaceholderTypeLabel(placeholderSkill.placeholderType);

  /**
   * Handle adding new specialization
   */
  const handleAdd = () => {
    setInputError('');
    const trimmedSpec = specialization.trim();
    if (!trimmedSpec) {
      setInputError('Inserisci una specializzazione valida');
      return;
    }

    if (
      derivedSkills.some((ds) => ds.specialization?.toLowerCase() === trimmedSpec.toLowerCase())
    ) {
      setInputError(`"${trimmedSpec}" è già stata aggiunta`);
      return;
    }

    if (isLanguage && derivedSkills.length >= MAX_FOREIGN_LANGUAGES) {
      setInputError(`Puoi conoscere al massimo ${MAX_FOREIGN_LANGUAGES} lingue straniere`);
      return;
    }

    // Generate unique skill ID
    const skillId = `${placeholderSkill.id}-${trimmedSpec.toLowerCase().replace(/\s+/g, '-')}`;

    // Add to dynamic skills (la principale la marca setPrimaryDynamicSkill qui sotto)
    addDynamicSkill({
      skillId,
      name: placeholderSkill.name,
      specialization: trimmedSpec,
      isPrimary: false,
    });

    // Initialize skill breakdown (il bonus richiesto lo assegna setPrimaryDynamicSkill)
    updateSkill(skillId, {
      base: placeholderSkill.baseValue,
      requiredBonus: 0,
      manualPoints: 0,
      occupationBonus: 0,
      total: placeholderSkill.baseValue,
      category: placeholderSkill.category,
    });

    // Sul listino della professione la prima specializzazione occupa lo slot: è
    // principale d'ufficio (le successive restano libere, a carico del pool hobby).
    // Il radio serve solo per spostare lo slot quando ce ne sono almeno due.
    if (isOccupationPlaceholder && derivedSkills.length === 0) {
      setPrimaryDynamicSkill(skillId);
    }

    logger.info(`[PlaceholderSkillManager] Added ${placeholderSkill.name} (${trimmedSpec})`);

    // Reset form
    setSpecialization('');
    setIsAdding(false);
  };

  /**
   * Handle removing specialization
   *
   * Conferma inline (non `window.confirm`): il primo clic arma il pulsante, il
   * secondo elimina. Se si toglie la principale e ne restano altre, la prima
   * rimasta prende lo slot: lasciarlo vuoto riportava lo step in errore.
   */
  const handleRemove = (skillId: string) => {
    const wasPrimary = derivedSkills.find((ds) => ds.skillId === skillId)?.isPrimary === true;
    const nextPrimary = derivedSkills.find((ds) => ds.skillId !== skillId);

    // removeDynamicSkill ripulisce anche il breakdown in `skills`
    removeDynamicSkill(skillId);
    setConfirmingRemoval(null);

    if (wasPrimary && isOccupationPlaceholder && nextPrimary) {
      setPrimaryDynamicSkill(nextPrimary.skillId);
    }

    logger.info(`[PlaceholderSkillManager] Removed ${skillId}${wasPrimary ? ' (was primary)' : ''}`);
  };

  /**
   * Handle selecting primary specialization
   */
  const handleSelectPrimary = (selectedSkillId: string) => {
    setPrimaryDynamicSkill(selectedSkillId);
    logger.info(`[PlaceholderSkillManager] Set primary: ${selectedSkillId}`);
  };

  // Il radio ha senso solo se c'è da scegliere fra due o più specializzazioni
  const showPrimaryColumn = isOccupationPlaceholder && derivedSkills.length > 1;

  // La principale è marcata esplicitamente: dedurla da requiredBonus > 0 non
  // funziona se la base del placeholder è già >= requiredMinimum (bonus = 0).
  const primarySkillId = isOccupationPlaceholder
    ? derivedSkills.find((ds) => ds.isPrimary)?.skillId
    : undefined;

  const listNote = isOccupationPlaceholder
    ? `Sul listino della professione: aggiungi almeno una ${placeholderTypeLabel}. La prima è la principale: viene portata a ${requiredMinimum} (costo già detratto dal pool Professione).`
    : `Aggiungi una ${placeholderTypeLabel} se vuoi: nessun minimo richiesto, spende dal pool hobby.`;

  return (
    <section className={styles.block}>
      <div className={styles.title}>
        <span className={styles.name}>
          {placeholderSkill.name}
          <button
            type="button"
            className={styles.info}
            aria-expanded={showInfo}
            aria-label={`Descrizione ${placeholderSkill.name}`}
            onClick={() => setShowInfo(!showInfo)}
          >
            ⓘ
          </button>
          <WarningIcon message={error} />
        </span>
        {isOccupationPlaceholder && <span className={styles.tagRequired}>REQ</span>}
        {isLanguage && (
          <span className={styles.counter}>
            {derivedSkills.length}/{MAX_FOREIGN_LANGUAGES}
          </span>
        )}
      </div>

      {showInfo && (
        <p className={styles.note}>
          {placeholderSkill.description} {listNote}
        </p>
      )}
      {error && (
        <p role="alert" className={styles.errorText}>
          {error}
        </p>
      )}

      {derivedSkills.map((ds) => {
        const skill = skills[ds.skillId] || {
          base: placeholderSkill.baseValue,
          requiredBonus: 0,
          manualPoints: 0,
          occupationBonus: 0,
          total: placeholderSkill.baseValue,
        };

        const isPrimary = ds.skillId === primarySkillId;
        const cap = skillCreationCap(creationConfig, skill.occupationBonus);
        const floor = skill.base + skill.requiredBonus + skill.occupationBonus;
        const rowError = stepErrors[`skill_${ds.skillId}`] || stepErrors[`skill_${ds.skillId}_min`];
        const commit = (total: number) => updateSkill(ds.skillId, { manualPoints: total - floor });
        const label = `${placeholderSkill.name} (${ds.specialization})`;

        return (
          <div key={ds.skillId} className={styles.entry}>
            <div className={styles.entryName}>
              <strong>{ds.specialization}</strong>
              <WarningIcon message={rowError} />
              {confirmingRemoval === ds.skillId ? (
                <span className={styles.confirmRemoval}>
                  Rimuovere?
                  <button type="button" onClick={() => handleRemove(ds.skillId)}>
                    Sì
                  </button>
                  <button type="button" onClick={() => setConfirmingRemoval(null)}>
                    No
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className={styles.remove}
                  onClick={() => setConfirmingRemoval(ds.skillId)}
                  title="Rimuovi"
                  aria-label={`Rimuovi ${ds.specialization}`}
                >
                  ×
                </button>
              )}
            </div>

            <div className={styles.entryValues}>
              <span className={styles.detail}>
                <span>Base {skill.base}%</span>
                {skill.requiredBonus > 0 && <span className={styles.tagRequired}>REQ · {skill.requiredBonus} pt</span>}
                {showPrimaryColumn ? (
                  <label className={styles.primary}>
                    <input
                      type="radio"
                      name={`primary-${placeholderSkill.id}`}
                      checked={isPrimary}
                      onChange={() => handleSelectPrimary(ds.skillId)}
                    />
                    Principale
                  </label>
                ) : (
                  isPrimary && <span>★ principale</span>
                )}
              </span>

              <div className={styles.score}>
                <button
                  type="button"
                  aria-label={`Riduci ${label}`}
                  disabled={skill.total <= floor}
                  onClick={() => commit(skill.total - 1)}
                >
                  −
                </button>
                <SkillTotalInput
                  value={skill.total}
                  min={floor}
                  max={cap}
                  className={styles.totalInput}
                  ariaLabel={`Punti totali per ${label}`}
                  onCommit={commit}
                />
                <button
                  type="button"
                  aria-label={`Aumenta ${label}`}
                  disabled={skill.total >= cap}
                  onClick={() => commit(skill.total + 1)}
                >
                  +
                </button>
              </div>
            </div>
          </div>
        );
      })}

      {showPrimaryColumn && !primarySkillId && (
        <p className={styles.errorText}>Seleziona una {placeholderTypeLabel} come principale.</p>
      )}

      {isAdding ? (
        <div className={styles.addForm}>
          <input
            type="text"
            value={specialization}
            onChange={(e) => { setSpecialization(e.target.value); setInputError(''); }}
            placeholder={getPlaceholderExample(placeholderSkill.placeholderType)}
            aria-label={`Nuova ${placeholderTypeLabel}`}
            className={styles.inputText}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
          />
          <button type="button" onClick={handleAdd}>
            Aggiungi
          </button>
          <button
            type="button"
            onClick={() => {
              setIsAdding(false);
              setSpecialization('');
              setInputError('');
            }}
          >
            Annulla
          </button>
          {inputError && <p className={styles.errorText}>{inputError}</p>}
        </div>
      ) : (
        <button type="button" onClick={() => setIsAdding(true)} className={styles.addButton}>
          + Aggiungi {placeholderTypeLabel}
        </button>
      )}
    </section>
  );
}

/**
 * Get placeholder type label (singular)
 */
function getPlaceholderTypeLabel(placeholderType?: string): string {
  switch (placeholderType) {
    case 'lingua':
      return 'lingua';
    case 'arte':
      return 'arte';
    case 'scienza':
      return 'scienza';
    default:
      return 'specializzazione';
  }
}

/**
 * Get placeholder example for input
 */
function getPlaceholderExample(placeholderType?: string): string {
  switch (placeholderType) {
    case 'lingua':
      return 'Es: Francese, Tedesco, Italiano...';
    case 'arte':
      return 'Es: Pittura, Scultura...';
    case 'scienza':
      return 'Es: Chimica, Fisica...';
    default:
      return 'Inserisci specializzazione';
  }
}
