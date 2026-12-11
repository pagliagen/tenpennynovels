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
import { logger } from '@/lib/logger';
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

  return (
    <div className={styles.placeholderSkillManager}>
      {/* Header */}
      <div className={styles.placeholderHeader}>
        <strong>{isOccupationPlaceholder ? (primarySkillId ? '✓ ' : '⚠️ ') : ''}{placeholderSkill.name}</strong>
        <WarningIcon message={error} />
        <span className={styles.placeholderNote}>
          {isOccupationPlaceholder
            ? `Sul listino della professione: aggiungi almeno una ${placeholderTypeLabel}. La prima è la principale: viene portata a ${requiredMinimum} (costo già detratto dal pool Professione).`
            : `Aggiungi una ${placeholderTypeLabel} se vuoi: nessun minimo richiesto, spende dal pool hobby`}
        </span>
      </div>
      {error && (
        <p role="alert" className={styles.errorText}>
          {error}
        </p>
      )}

      {/* Derived Skills List */}
      {derivedSkills.length > 0 && (
        <div className={styles.derivedSkillsList}>
          <table className={styles.derivedSkillsTable}>
            <thead>
              <tr>
                {showPrimaryColumn && <th className={styles.radioCell}>Principale</th>}
                <th>Specializzazione</th>
                <th>Base</th>
                <th>Richiesti</th>
                <th>Totale</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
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

                return (
                  <tr key={ds.skillId} className={isPrimary ? styles.primaryRow : ''}>
                    {showPrimaryColumn && (
                      <td className={styles.radioCell}>
                        <input
                          type="radio"
                          name={`primary-${placeholderSkill.id}`}
                          checked={isPrimary}
                          onChange={() => handleSelectPrimary(ds.skillId)}
                          title={`Seleziona come principale (${requiredMinimum} punti)`}
                          aria-label={`${ds.specialization} come principale`}
                        />
                      </td>
                    )}
                    <td>
                      <strong>{ds.specialization}</strong>
                      {isPrimary && isOccupationPlaceholder && <span className={styles.primaryBadge}>★ principale</span>}
                      <WarningIcon message={rowError} />
                    </td>
                    <td>{skill.base}</td>
                    <td>{skill.requiredBonus > 0 ? `+${skill.requiredBonus}` : '-'}</td>
                    <td>
                      <SkillTotalInput
                        value={skill.total}
                        min={floor}
                        max={cap}
                        className={styles.totalInput}
                        ariaLabel={`Punti totali per ${placeholderSkill.name} (${ds.specialization})`}
                        onCommit={(total) => updateSkill(ds.skillId, { manualPoints: total - floor })}
                      />
                    </td>
                    <td>
                      {confirmingRemoval === ds.skillId ? (
                        <span className={styles.confirmRemoval}>
                          Rimuovere?
                          <button type="button" onClick={() => handleRemove(ds.skillId)} className={styles.deleteButton}>
                            Sì
                          </button>
                          <button type="button" onClick={() => setConfirmingRemoval(null)} className={styles.cancelButton}>
                            No
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmingRemoval(ds.skillId)}
                          className={styles.deleteButton}
                          title="Rimuovi"
                          aria-label={`Rimuovi ${ds.specialization}`}
                        >
                          🗑️
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {showPrimaryColumn && !primarySkillId && (
            <div className={styles.warningMessage}>
              ⚠️ Seleziona una {placeholderTypeLabel} come principale per soddisfare il requisito
            </div>
          )}
        </div>
      )}

      {/* Add Form */}
      {!isAdding && (
        <button
          type="button"
          onClick={() => setIsAdding(true)}
          className={styles.addButton}
        >
          + Aggiungi {placeholderTypeLabel}
        </button>
      )}

      {isAdding && (
        <div className={styles.addForm}>
          <div className={styles.addFormRow}>
            <input
              type="text"
              value={specialization}
              onChange={(e) => { setSpecialization(e.target.value); setInputError(''); }}
              placeholder={getPlaceholderExample(placeholderSkill.placeholderType)}
              className={`${styles.inputText} ${inputError ? styles.inputTextError : ''}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAdd();
                }
              }}
            />
            <button type="button" onClick={handleAdd} className={styles.confirmButton}>
              Aggiungi
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAdding(false);
                setSpecialization('');
                setInputError('');
              }}
              className={styles.cancelButton}
            >
              Annulla
            </button>
          </div>
          {inputError && (
            <div className={styles.inputErrorMessage}>{inputError}</div>
          )}
        </div>
      )}
    </div>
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
