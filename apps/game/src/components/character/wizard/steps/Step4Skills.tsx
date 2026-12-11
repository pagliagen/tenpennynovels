/**
 * Step 4: Skills Component
 *
 * Skill allocation with budget enforcement (200 + INT/2 points).
 * Shows skill breakdown and occupation bonuses.
 *
 * @module components/character/wizard/steps/Step4Skills
 * @since 2.0.0
 */

'use client';

import { useEffect, useMemo } from 'react';

import { useSkills, useOccupations } from '@/hooks/useCharacterCreation';
import { computeSkillPools, computeSkillPoolUsage, isOccupationSkill, remainingSkillPoints, skillCreationCap } from '@/lib/utils/skillPools';
import { isChoiceSlot } from '@/lib/utils/occupationSlots';
import { useWizardStore, resolveSkillBaseValue } from '@/store/wizardStore';
import styles from '@/styles/components/character/wizard/Step4Skills.module.scss';

import { OccupationChoices } from '../shared/OccupationChoices';
import { PlaceholderSkillManager } from '../shared/PlaceholderSkillManager';
import { SkillTotalInput } from '../shared/SkillTotalInput';
import { useWizardToolbar } from '../WizardSlotsContext';
import { WarningIcon } from '../WarningIcon';
import { logger } from '@/lib/logger';


/**
 * Step 4: Skills Component
 *
 * @returns {JSX.Element} Step 4 form
 */
export function Step4Skills(): JSX.Element {
  const { stats, skills, occupation, dynamicSkills, updateSkill, autoAssignRequiredSkills, stepErrors, creationConfig } = useWizardStore();
  const errors = stepErrors[4] || {};

  // Fetch skills from API
  const { data: apiSkills, isLoading, error: apiError } = useSkills();

  // Fetch occupations to get required skills data
  const { data: occupations } = useOccupations();

  // Three pools: base (flexible) + occupation (EDUxN, professione) + hobby (INTxN)
  const pools = computeSkillPools(stats, creationConfig);
  const usage = computeSkillPoolUsage(skills, dynamicSkills, occupation, pools);
  const occupationFormula = creationConfig?.skills.occupationPointsFormula ?? 'EDUx4';
  const hobbyFormula = creationConfig?.skills.hobbyPointsFormula ?? 'INTx2';

  const remaining = remainingSkillPoints(pools, usage);
  const isOver = remaining < 0 || usage.baseOverflow > 0;
  const budgetState = isOver ? 'over' : remaining === 0 ? 'done' : 'open';

  useWizardToolbar(() => (
    <div className={styles.pointsBanner} data-state={budgetState} role="status" aria-live="polite">
      <div className={styles.pointsHeadline}>
        {budgetState === 'done' && <span>✓ Hai speso tutti i punti</span>}
        {budgetState === 'open' && (
          <span>
            Ti restano <strong>{remaining}</strong> punti da spendere (vanno spesi tutti)
          </span>
        )}
        {budgetState === 'over' && (
          <span>
            Hai speso <strong>{Math.max(-remaining, usage.baseOverflow)}</strong> punti in più del disponibile
          </span>
        )}
      </div>
      <div className={styles.pointsPools}>
        <span title="Per le abilità del listino della professione">
          Professione ({occupationFormula}) {usage.spentOcc}/{pools.occPool}
        </span>
        <span title="Per tutte le altre abilità">
          Hobby ({hobbyFormula}) {usage.spentHobby}/{pools.hobbyPool}
        </span>
        <span title="Si usano solo quando Professione e Hobby sono esauriti">
          Liberi {usage.baseUsed}/{pools.basePool}
        </span>
        <span className={styles.pointsHint}>I punti obbligatori della professione sono già detratti.</span>
      </div>
    </div>
  ), [usage.spentOcc, usage.spentHobby, usage.baseUsed, usage.baseOverflow, pools.occPool, pools.hobbyPool, pools.basePool, occupationFormula, hobbyFormula, remaining, budgetState]);

  // Initialize skills with base values from API (resolve formulas with current stats)
  useEffect(() => {
    if (!apiSkills) return;

    apiSkills.forEach((skillDef) => {
      const resolvedBase = resolveSkillBaseValue(skillDef.baseFormula, skillDef.baseValue, stats);
      const existingSkill = skills[skillDef.id];

      if (!existingSkill) {
        updateSkill(skillDef.id, {
          base: resolvedBase,
          requiredBonus: 0,
          manualPoints: 0,
          occupationBonus: 0,
          total: resolvedBase,
          category: skillDef.category,
        });
      } else if (existingSkill.base !== resolvedBase) {
        updateSkill(skillDef.id, {
          ...existingSkill,
          base: resolvedBase,
          total: resolvedBase + existingSkill.requiredBonus + existingSkill.manualPoints + existingSkill.occupationBonus,
        });
      }
    });

    // Stessa riconciliazione per le specializzazioni, che ereditano la base dal
    // placeholder padre: se quella base è una FORMULA su una stat cambia allo
    // Step 3, e i draft salvati prima del fix di persistenza hanno base 0.
    const requiredMinimum = creationConfig?.occupation?.requiredSkillMinimum ?? 30;
    dynamicSkills.forEach((ds) => {
      const placeholder = apiSkills.find((s) => s.name === ds.name);
      if (!placeholder) return;

      const resolvedBase = resolveSkillBaseValue(placeholder.baseFormula, placeholder.baseValue, stats);
      const existingSkill = skills[ds.skillId];
      // Il requiredBonus (portare la skill al minimo richiesto) esiste solo per
      // la principale di un placeholder sul listino della professione: è lì che
      // c'è uno slot obbligatorio da soddisfare. Altrove nessun minimo.
      const requiredBonus =
        ds.isPrimary && (occupation.requiredPlaceholderSkills || []).includes(ds.name)
          ? Math.max(0, requiredMinimum - resolvedBase)
          : 0;

      if (!existingSkill) {
        updateSkill(ds.skillId, {
          base: resolvedBase,
          requiredBonus,
          manualPoints: 0,
          occupationBonus: 0,
          total: resolvedBase + requiredBonus,
          category: placeholder.category,
        });
      } else if (existingSkill.base !== resolvedBase || existingSkill.requiredBonus !== requiredBonus) {
        updateSkill(ds.skillId, {
          ...existingSkill,
          base: resolvedBase,
          requiredBonus,
          total: resolvedBase + requiredBonus + existingSkill.manualPoints + existingSkill.occupationBonus,
        });
      }
    });
  }, [apiSkills, skills, updateSkill, stats, dynamicSkills, creationConfig, occupation.requiredPlaceholderSkills]);

  /**
   * Auto-Assign Required Skills
   *
   * Triggers when:
   * - Component mounts with occupation selected
   * - Occupation changes
   * - Skill definitions load
   *
   * Ensures mandatory occupation skills automatically reach required minimum (config-driven, default 30).
   */
  useEffect(() => {
    // Guard: require occupation, skills, and occupations data
    if (!occupation.occupationId || !apiSkills?.length || !occupations?.length) {
      return;
    }

    // Find selected occupation
    const selectedOccupation = occupations.find(
      (occ) => occ.id === occupation.occupationId
    );

    if (!selectedOccupation) {
      logger.warn('[Step4Skills] Selected occupation not found in data');
      return;
    }

    // Auto-assign required skills
    autoAssignRequiredSkills(selectedOccupation, apiSkills);
  }, [
    occupation.occupationId,
    apiSkills,
    occupations,
    autoAssignRequiredSkills,
    stats,
    occupation.selectedAlternativeSkills,
  ]);

  // Griglia: solo le abilità normali. Le specializzazioni dei placeholder (lingue,
  // arti, scienze) si modificano nel loro gestore, con i punti nella stessa riga:
  // in coda a questa lista finivano al 67° posto, lontane da dove si creano.
  // NOTE: useMemo must be called BEFORE any return statements (React hooks rule)
  const allSkills = useMemo(() => (apiSkills ?? []).filter((s) => !s.isPlaceholder), [apiSkills]);

  /**
   * Handle total value change (user inputs desired total)
   * Reverse-calculates manualPoints from total
   */
  const handleTotalChange = (skillId: string, newTotal: number) => {
    const skill = skills[skillId];
    if (!skill) return;

    const base = skill.base;
    const occupationBonus = skill.occupationBonus;
    const requiredBonus = skill.requiredBonus;

    // Reverse calculation: manualPoints = total - base - requiredBonus - occupationBonus.
    // Qui nessun blocco (il campo tiene lo stato intermedio mentre si scrive e
    // porta il valore nei limiti all'uscita, vedi SkillTotalInput); il budget lo
    // valida validateStep4 (wizardValidation.ts) al cambio di step.
    const calculatedManual = newTotal - base - requiredBonus - occupationBonus;

    updateSkill(skillId, {
      manualPoints: calculatedManual,
    });
  };

  // Una bozza salvata prima del blocco può avere punti su un'abilità del master:
  // il campo è disattivato, quindi si azzerano qui
  useEffect(() => {
    for (const skill of apiSkills ?? []) {
      if (skill.lockedForPlayer && skills[skill.id]?.manualPoints) updateSkill(skill.id, { manualPoints: 0 });
    }
  }, [apiSkills, skills, updateSkill]);

  // Loading state
  if (isLoading) {
    return (
      <div className={styles.stepContent} data-step="skills">
        <h2 className={styles.stepTitle}>Abilità</h2>
        <div className={styles.infoBox}>⏳ Caricamento abilità...</div>
      </div>
    );
  }

  // Error state
  if (apiError || !apiSkills) {
    return (
      <div className={styles.stepContent} data-step="skills">
        <h2 className={styles.stepTitle}>Abilità</h2>
        <div className={styles.errorSummary}>
          <h4>❌ Errore nel caricamento delle abilità</h4>
          <p>{apiError?.message || 'Impossibile caricare le abilità dal server'}</p>
        </div>
      </div>
    );
  }

  // Placeholder skills that need specialization (e.g. Lingua Straniera, Arte, Scienza)
  const placeholderSkills = apiSkills.filter((s) => s.isPlaceholder);

  const requiredSlots = occupations?.find((occ) => occ.id === occupation.occupationId)?.requiredSkillSlots ?? [];
  const choiceSlots = requiredSlots.filter(isChoiceSlot);

  // Required minimum from global config (occupation.requiredSkillMinimum), default 30
  const requiredSkillMinimum = creationConfig?.occupation?.requiredSkillMinimum ?? 30;

  return (
    <div className={styles.stepContent} data-step="skills">
      <div className={styles.skillsContent}>
        {usage.totalSpent > pools.totalPool && (
          <div className={styles.warningBox}>
            ⚠️ Hai speso più punti di quanti ne siano ora disponibili (probabilmente EDU o INT sono cambiati tornando allo Step 3). Riduci qualche abilità per rientrare nel budget.
          </div>
        )}

        {choiceSlots.length > 0 && (
          <div className={styles.section}>
            <h3 className={styles.sectionTitle}>Abilità a scelta della professione</h3>
            <OccupationChoices slots={requiredSlots} error={errors.slotChoices} />
          </div>
        )}

        {/* Placeholder Skills (specializations like Lingua Straniera) */}
        {placeholderSkills.length > 0 && (
          <div className={styles.section}>
            <h3 className={styles.sectionTitle}>Abilità con Specializzazione</h3>
            {placeholderSkills.map((placeholderSkill) => (
              <PlaceholderSkillManager
                key={placeholderSkill.id}
                placeholderSkill={placeholderSkill}
                requiredMinimum={requiredSkillMinimum}
                error={errors[`placeholder_${placeholderSkill.name}`]}
                stepErrors={errors}
              />
            ))}
          </div>
        )}

        {/* All Skills - 3 Column Layout */}
        <div className={styles.section}>
          <h3 className={styles.sectionTitle}>Tutte le abilità</h3>
          <div className={styles.skillsGrid}>
            {allSkills.map((skillDef) => {
              const rbFiltered = resolveSkillBaseValue(skillDef.baseFormula, skillDef.baseValue, stats);
              const skill = skills[skillDef.id] || {
                base: rbFiltered,
                requiredBonus: 0,
                manualPoints: 0,
                occupationBonus: 0,
                total: rbFiltered,
              };

              const maxTotal = skillCreationCap(creationConfig, skill.occupationBonus);
              const minTotal = skill.base + skill.requiredBonus + skill.occupationBonus;
              const isAtCap = skill.total >= maxTotal;
              const skillError = errors[`skill_${skillDef.id}`] || errors[`skill_${skillDef.id}_min`];

              return (
                <div key={skillDef.id} className={styles.skillCard}>
                  <div className={styles.skillCardHeader}>
                    <strong className={styles.skillName}>{skillDef.name}</strong>
                    <WarningIcon message={skillError} />
                  </div>

                  <div className={styles.skillCardBody}>
                    <SkillTotalInput
                      value={skill.total}
                      min={minTotal}
                      max={maxTotal}
                      onCommit={(total) => handleTotalChange(skillDef.id, total)}
                      className={styles.totalInput}
                      disabled={'lockedForPlayer' in skillDef && skillDef.lockedForPlayer}
                      title={'lockedForPlayer' in skillDef && skillDef.lockedForPlayer ? 'La assegna solo il master, durante il gioco' : undefined}
                      ariaLabel={`Punti totali per ${skillDef.name}`}
                    />
                    {isAtCap && (
                      <span className={styles.capWarning} title={`Limite massimo (${maxTotal}) raggiunto`}>
                        ⚠️ Max
                      </span>
                    )}
                  </div>

                    <div className={styles.skillCardFooter}>
                    <div className={styles.badgeRow}>
                        <span className={styles.badgeBase}>Base: {skill.base}</span>
                    </div>
                      {skill.occupationBonus > 0 && (
                        <span className={styles.badgeBonus} title="Non conta verso il budget">
                          +{skill.occupationBonus}
                        </span>
                      )}
                      {isOccupationSkill(skillDef.id, dynamicSkills, occupation) && (
                        <span className={styles.badgeOccupation} title="Sul listino della professione: spende dal pool EDUxN">
                          Professione
                        </span>
                      )}
                      {skill.requiredBonus > 0 && (
                        <span className={styles.badgeRequired} title={`Abilità obbligatoria, portata a ${requiredSkillMinimum}`}>
                          Richiesta
                        </span>
                      )}
                    </div>
                </div>
              );
            })}
          </div>
        </div>

      </div>
    </div>
  );
}
