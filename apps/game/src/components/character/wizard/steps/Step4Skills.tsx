/**
 * Step 4: Skills Component
 *
 * Skill allocation with budget enforcement (200 + INT/2 points).
 * Registro unico delle abilità, con filtri, ricerca e contatori dei punti.
 *
 * @module components/character/wizard/steps/Step4Skills
 * @since 2.0.0
 */

'use client';

import { useEffect, useMemo, useState } from 'react';

import { useSkills, useOccupations } from '@/hooks/useCharacterCreation';
import { computeSkillPools, computeSkillPoolUsage, isOccupationSkill, remainingSkillPoints, skillCreationCap } from '@/lib/utils/skillPools';
import { isChoiceSlot } from '@/lib/utils/occupationSlots';
import { useWizardStore, resolveSkillBaseValue } from '@/store/wizardStore';
import styles from '@/styles/components/character/wizard/Step4Skills.module.scss';

import { OccupationChoices } from '../shared/OccupationChoices';
import { PlaceholderSkillManager } from '../shared/PlaceholderSkillManager';
import { SkillTotalInput } from '../shared/SkillTotalInput';
import { WarningIcon } from '../WarningIcon';
import { logger } from '@/lib/logger';


const CATEGORY_LABELS: Record<string, string> = {
  artistic: 'Arti',
  combat: 'Combattimento',
  financial: 'Finanza',
  general: 'Generali',
  knowledge: 'Conoscenze',
  physical: 'Fisiche',
  social: 'Sociali',
  technical: 'Tecniche',
};

const categoryLabel = (category: string): string => CATEGORY_LABELS[category] ?? category;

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

  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [openInfo, setOpenInfo] = useState<string | null>(null);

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

  const selectedOccupation = occupations?.find((occ) => occ.id === occupation.occupationId);

  /** Valori di riga: quello salvato o, finché non c'è, la base */
  const rows = allSkills.map((skillDef) => {
    const base = resolveSkillBaseValue(skillDef.baseFormula, skillDef.baseValue, stats);
    const skill = skills[skillDef.id] || {
      base,
      requiredBonus: 0,
      manualPoints: 0,
      occupationBonus: 0,
      total: base,
    };
    const isRequired =
      isOccupationSkill(skillDef.id, dynamicSkills, occupation) || skill.requiredBonus > 0;
    return { skillDef, skill, isRequired, isBonus: skill.occupationBonus > 0 };
  });

  const categories = [...new Set(allSkills.map((s) => s.category))].sort((a, b) =>
    categoryLabel(a).localeCompare(categoryLabel(b), 'it')
  );
  const filters = [
    { key: 'all', label: 'Tutte' },
    { key: 'required', label: `Requisiti ${rows.filter((r) => r.isRequired).length}` },
    { key: 'bonus', label: `Bonus ${rows.filter((r) => r.isBonus).length}` },
    ...categories.map((category) => ({ key: category, label: categoryLabel(category) })),
  ];

  const term = search.trim().toLocaleLowerCase('it');
  const matches = (name: string) => name.toLocaleLowerCase('it').includes(term);

  const visibleRows = rows
    .filter(({ skillDef, isRequired, isBonus }) => {
      if (!matches(skillDef.name)) return false;
      if (filter === 'all') return true;
      if (filter === 'required') return isRequired;
      if (filter === 'bonus') return isBonus;
      return skillDef.category === filter;
    });

  const visiblePlaceholders = placeholderSkills.filter((placeholder) => {
    const onList = (occupation.requiredPlaceholderSkills || []).includes(placeholder.name);
    const specializations = dynamicSkills.filter((ds) => ds.name === placeholder.name);
    if (!matches(placeholder.name) && !specializations.some((ds) => matches(ds.specialization ?? ''))) {
      return false;
    }
    if (filter === 'all') return true;
    if (filter === 'required') return onList;
    return placeholder.category === filter;
  });

  // Le specializzazioni (lingue) stanno nel registro, al loro posto nell'ordine
  const entries = [
    ...visibleRows.map((row) => ({ ...row, name: row.skillDef.name })),
    ...visiblePlaceholders.map((placeholder) => ({
      placeholder,
      name: placeholder.name,
      isRequired: (occupation.requiredPlaceholderSkills || []).includes(placeholder.name),
      isBonus: false,
    })),
  ].sort(
    (a, b) =>
      (filter === 'all'
        ? Number(b.isRequired) - Number(a.isRequired) || Number(b.isBonus) - Number(a.isBonus)
        : 0) || a.name.localeCompare(b.name, 'it')
  );

  const poolBoxes = [
    { name: 'Professione', spent: usage.spentOcc, total: pools.occPool, note: occupationFormula, title: 'Per le abilità del listino della professione' },
    { name: 'Hobby', spent: usage.spentHobby, total: pools.hobbyPool, note: hobbyFormula, title: 'Per tutte le altre abilità' },
    { name: 'Liberi', spent: usage.baseUsed, total: pools.basePool, note: 'per ultimi', title: 'Si usano solo quando Professione e Hobby sono esauriti' },
  ];

  return (
    <div className={styles.stepContent} data-step="skills">
      <div className={styles.topBar}>
        <div className={styles.head}>
          <div className={styles.job}>
            <strong>{selectedOccupation?.name ?? 'Nessuna esperienza'}</strong>
            <small>Registro delle abilità · massimo {skillCreationCap(creationConfig, 0)}%</small>
          </div>
          <div className={styles.pools}>
            {poolBoxes.map((pool) => (
              <div key={pool.name} className={styles.pool} title={pool.title}>
                <span>{pool.name}</span>
                <span>
                  <b>{pool.total - pool.spent}</b> / {pool.total} disponibili
                </span>
                <span>{pool.note}</span>
              </div>
            ))}
          </div>
        </div>

        <p className={styles.headline} data-state={budgetState} role="status" aria-live="polite">
          {budgetState === 'done' && <>✓ Hai speso tutti i punti</>}
          {budgetState === 'open' && (
            <>
              Ti restano <strong>{remaining}</strong> punti da spendere (vanno spesi tutti)
            </>
          )}
          {budgetState === 'over' && (
            <>
              Hai speso <strong>{Math.max(-remaining, usage.baseOverflow)}</strong> punti in più del disponibile
            </>
          )}
          <span> I punti obbligatori della professione sono già detratti.</span>
        </p>

        <div className={styles.filters}>
          {filters.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={`${styles.filter} ${filter === key ? styles.filterActive : ''}`}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
          <input
            type="search"
            className={styles.search}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cerca abilità…"
            aria-label="Cerca abilità"
          />
        </div>
      </div>

      {usage.totalSpent > pools.totalPool && (
        <div className={styles.warningBox}>
          ⚠️ Hai speso più punti di quanti ne siano ora disponibili (probabilmente EDU o INT sono cambiati in Caratteristiche). Riduci qualche abilità per rientrare nel budget.
        </div>
      )}

      {choiceSlots.length > 0 && (
        <div className={styles.choices}>
          <OccupationChoices slots={requiredSlots} error={errors.slotChoices} />
        </div>
      )}

      <div className={styles.register}>
        {entries.map((entry) => {
          if ('placeholder' in entry) {
            const { placeholder } = entry;
            return (
              <PlaceholderSkillManager
                key={placeholder.id}
                placeholderSkill={placeholder}
                requiredMinimum={requiredSkillMinimum}
                error={errors[`placeholder_${placeholder.name}`]}
                stepErrors={errors}
              />
            );
          }
          const { skillDef, skill, isBonus } = entry;
          const maxTotal = skillCreationCap(creationConfig, skill.occupationBonus);
          const minTotal = skill.base + skill.requiredBonus + skill.occupationBonus;
          const isLocked = 'lockedForPlayer' in skillDef && Boolean(skillDef.lockedForPlayer);
          const lockedTitle = isLocked ? 'La assegna solo il master, durante il gioco' : undefined;
          const skillError = errors[`skill_${skillDef.id}`] || errors[`skill_${skillDef.id}_min`];

          return (
            <div key={skillDef.id} className={styles.row}>
              <div className={styles.rowText}>
                <span className={styles.name}>
                  {skillDef.name}
                  <button
                    type="button"
                    className={styles.info}
                    aria-expanded={openInfo === skillDef.id}
                    aria-label={`Descrizione ${skillDef.name}`}
                    onClick={() => setOpenInfo(openInfo === skillDef.id ? null : skillDef.id)}
                  >
                    ⓘ
                  </button>
                  <WarningIcon message={skillError} />
                </span>
                <span className={styles.detail}>
                  <span>Base {skill.base}%</span>
                  {skill.requiredBonus > 0 ? (
                    <span className={styles.tagRequired} title={`Abilità obbligatoria, portata a ${requiredSkillMinimum}`}>
                      REQ · {skill.requiredBonus} pt
                    </span>
                  ) : (
                    isOccupationSkill(skillDef.id, dynamicSkills, occupation) && (
                      <span className={styles.tagRequired} title="Sul listino della professione: spende dal pool EDUxN">
                        Professione
                      </span>
                    )
                  )}
                  {isBonus && (
                    <span className={styles.tagBonus} title="Non conta verso il budget">
                      BONUS +{skill.occupationBonus}
                    </span>
                  )}
                  {skill.total >= maxTotal && <span title={`Limite massimo (${maxTotal}) raggiunto`}>Max</span>}
                </span>
              </div>

              <div className={styles.score} title={lockedTitle}>
                <button
                  type="button"
                  aria-label={`Riduci ${skillDef.name}`}
                  disabled={isLocked || skill.total <= minTotal}
                  onClick={() => handleTotalChange(skillDef.id, skill.total - 1)}
                >
                  −
                </button>
                <SkillTotalInput
                  value={skill.total}
                  min={minTotal}
                  max={maxTotal}
                  onCommit={(total) => handleTotalChange(skillDef.id, total)}
                  className={styles.totalInput}
                  disabled={isLocked}
                  title={lockedTitle}
                  ariaLabel={`Punti totali per ${skillDef.name}`}
                />
                <button
                  type="button"
                  aria-label={`Aumenta ${skillDef.name}`}
                  disabled={isLocked || skill.total >= maxTotal}
                  onClick={() => handleTotalChange(skillDef.id, skill.total + 1)}
                >
                  +
                </button>
              </div>

              {openInfo === skillDef.id && <p className={styles.description}>{skillDef.description}</p>}
            </div>
          );
        })}
      </div>

      {visibleRows.length + visiblePlaceholders.length === 0 && (
        <p className={styles.count}>Nessuna abilità trovata.</p>
      )}
      <p className={styles.count}>{visibleRows.length} abilità · registro unico</p>
    </div>
  );
}
