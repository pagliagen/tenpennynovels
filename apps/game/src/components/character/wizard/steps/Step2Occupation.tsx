/**
 * Step 2: Occupation Component
 *
 * Registro delle esperienze: schede raggruppate per categoria, con ricerca e filtro.
 *
 * @module components/character/wizard/steps/Step2Occupation
 * @since 2.0.0
 */

'use client';

import { useState, useMemo } from 'react';

import { useOccupations } from '@/hooks/useCharacterCreation';
import { useWizardStore } from '@/store/wizardStore';
import styles from '@/styles/components/character/wizard/Step2Occupation.module.scss';

import { OccupationCard } from '../shared/OccupationCard';
import { getCategoryLabel } from '../shared/OccupationIconMap';
import { WarningIcon } from '../WarningIcon';


/**
 * Step 2: Occupation Component
 *
 * @returns {JSX.Element} Step 2 form
 */
export function Step2Occupation(): JSX.Element {
  const { occupation, updateOccupation, stepErrors } = useWizardStore();
  const errors = stepErrors[2] || {};
  const { data: occupations, isLoading, error: apiError } = useOccupations();
  const [selectedCategory, setSelectedCategory] = useState('');
  const [search, setSearch] = useState('');

  const categories = useMemo(
    () =>
      [...new Set((occupations ?? []).map((o) => o.category))].sort((a, b) =>
        getCategoryLabel(a).localeCompare(getCategoryLabel(b), 'it')
      ),
    [occupations]
  );

  // Gruppi non vuoti dopo filtro e ricerca, nell'ordine delle categorie
  const groups = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('it');
    return categories
      .filter((category) => !selectedCategory || category === selectedCategory)
      .map((category) => ({
        category,
        items: (occupations ?? []).filter(
          (o) => o.category === category && o.name.toLocaleLowerCase('it').includes(term)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [occupations, categories, selectedCategory, search]);

  const shown = groups.reduce((total, group) => total + group.items.length, 0);
  const selected = occupations?.find((o) => o.id === occupation.occupationId);

  const handleSelect = (occupationId: string) => {
    const occ = occupations?.find((o) => o.id === occupationId);
    if (occ) {
      // Solo l'occupationId (esperienza pregressa, usata per calcolo skill points):
      // "Occupazione Attuale" in Informazioni Base è un campo distinto, compilato
      // liberamente dal giocatore, e non va sovrascritto qui.
      updateOccupation({ occupationId: occ.id });
    }
  };

  // Loading state
  if (isLoading) {
    return (
      <div className={styles.stepContent} data-step="occupation">
        <div className={styles.loading}>
          <span className={styles.loadingIcon}>⏳</span>
          <p>Caricamento occupazioni...</p>
        </div>
      </div>
    );
  }

  // Error state
  if (apiError || !occupations) {
    return (
      <div className={styles.stepContent} data-step="occupation">
        <div className={styles.errorState}>
          <h4>❌ Errore nel caricamento delle occupazioni</h4>
          <p>{apiError?.message || 'Impossibile caricare le occupazioni dal server'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.stepContent} data-step="occupation">
      {errors.occupationId && (
        <p>
          <WarningIcon message={errors.occupationId} /> Seleziona un&apos;occupazione per continuare.
        </p>
      )}
      <div className={styles.tools}>
        <span className={styles.chosen}>
          Scelto: <strong>{selected?.name.toUpperCase() ?? '—'}</strong>
        </span>
        <input
          type="search"
          className={styles.search}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cerca mestiere…"
          aria-label="Cerca mestiere"
        />
        <select
          className={styles.category}
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          aria-label="Categoria"
        >
          <option value="">Tutte le categorie</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {getCategoryLabel(category)}
            </option>
          ))}
        </select>
      </div>

      {groups.map(({ category, items }) => (
        <section key={category}>
          <h2 className={styles.categoryHeading}>
            <span>{getCategoryLabel(category)}</span>
            <small>{items.length}</small>
          </h2>
          <div className={styles.grid}>
            {items.map((occ) => (
              <OccupationCard
                key={occ.id}
                occupation={occ}
                isSelected={occupation.occupationId === occ.id}
                onSelect={() => handleSelect(occ.id)}
              />
            ))}
          </div>
        </section>
      ))}

      <p className={styles.count}>
        {shown === 0 ? 'Nessun mestiere trovato.' : `${shown} esperienze · clicca per selezionare · le scelte si completano nelle abilità`}
      </p>
    </div>
  );
}
