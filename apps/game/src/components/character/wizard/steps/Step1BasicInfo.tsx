/**
 * Step 1: Basic Info Component
 *
 * Layout matching wizard1.png EXACTLY:
 * - Left: Nome+Cognome, DataNascita+EtàApparente, Genere+StatoCivile, Altezza+Peso, Titolo, Occupazione, Segni
 * - Right: Patologie, Fedina Penale
 *
 * @module components/character/wizard/steps/Step1BasicInfo
 * @since 2.0.0
 */

'use client';

import { MINIMUM_AGE } from '@/lib/utils/creationRules';
import { useWizardStore } from '@/store/wizardStore';
import styles from '@/styles/components/character/wizard/Step1BasicInfo.module.scss';
import { EyeIcon } from '../EyeIcon';
import { WarningIcon } from '../WarningIcon';

/**
 * Calculate age from birthdate relative to the setting's reference year
 * (1° gennaio dell'anno di ambientazione, es. 1895 per il Victorian setting)
 */
const calculateAge = (birthDateStr: string, referenceYear: number): number | null => {
  if (!birthDateStr || !/^\d{2}\/\d{2}\/\d{4}$/.test(birthDateStr)) return null;

  const [day, month, year] = birthDateStr.split('/').map(Number);

  if (!day || !month || !year || year >= referenceYear) return null;

  const birthDate = new Date(year, month - 1, day);
  const referenceDate = new Date(referenceYear, 0, 1);
  let age = referenceDate.getFullYear() - birthDate.getFullYear();
  const monthDiff = referenceDate.getMonth() - birthDate.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getDate() < birthDate.getDate())) {
    age--;
  }

  return age;
};

interface Step1BasicInfoProps {
  fieldVisibility?: Record<string, boolean>;
}

/**
 * Step 1: Basic Info Component
 */
export function Step1BasicInfo({ fieldVisibility }: Step1BasicInfoProps): JSX.Element {
  const { basicInfo, updateBasicInfo, occupation, updateOccupation, stepErrors, creationConfig } = useWizardStore();

  const ageMin = Math.max(creationConfig?.limits.age.min ?? MINIMUM_AGE, MINIMUM_AGE);
  const ageMax = creationConfig?.limits.age.max ?? 80;
  const referenceYear = creationConfig?.limits.referenceYear ?? 1895;

  /**
   * Restituisce true (eye icon visibile) se il campo è privato.
   * Quando fieldVisibility non è ancora caricata, usa il default hardcoded.
   */
  const isPrivate = (configKey: string, defaultIsPublic = true): boolean =>
    fieldVisibility ? !fieldVisibility[configKey] : !defaultIsPublic;
  const errors = stepErrors[1] || {};

  const handleChange = (field: keyof typeof basicInfo, value: any) => {
    switch (field) {
      case 'weight':
        if (value && !/^\d+$/.test(value)) {
          value = '';
        }
        break;
      case 'height':
        if (value && !/^\d+$/.test(value)) {
          value = '';
        }
        break;
      default:
        stepErrors[1] = { ...stepErrors[1], [field]: '' };
    }
    updateBasicInfo(field, value);
  };

  const handleBirthDateChange = (value: string) => {
    const [, , yearStr] = value.split('/');
    const year = Number(yearStr);

        const minAge = ageMin;
    // Anno massimo consentito = referenceYear - minAge (approssimazione veloce per
    // bloccare subito anni palesemente fuori range; il controllo preciso sull'età
    // reale calcolata da calculateAge avviene comunque sotto)
    const maxYear = referenceYear - minAge;
    const age = calculateAge(value, referenceYear);

    // ETÀ APPARENTE resta agganciata all'età reale finché il giocatore non l'ha
    // scostata manualmente: senza questo controllo, ogni correzione della data di
    // nascita sovrascriverebbe silenziosamente un'età apparente scelta di proposito.
    const apparentAgeInSync = !basicInfo.apparentAge || basicInfo.apparentAge === basicInfo.age;

    updateBasicInfo('birthDate', value);

    // Blocca subito: anno oltre il massimo approssimato (troppo recente per avere minAge anni,
    // oppure successivo/uguale all'anno di ambientazione)
    if (!year || year > maxYear) {
      updateBasicInfo('age', null);
      if (apparentAgeInSync) updateBasicInfo('apparentAge', null);
      stepErrors[1] = {
        ...stepErrors[1],
        birthDate: `Anno di nascita non valido (deve essere prima del ${referenceYear}, personaggio maggiorenne)`,
      };
      return;
    }

    // Controllo preciso sull'età reale: un anno dentro maxYear può comunque risultare
    // sotto minAge se la nascita cade tardi nell'anno (compleanno non ancora raggiunto
    // al 1° gennaio dell'anno di ambientazione)
    if (age !== null && age < minAge) {
      updateBasicInfo('age', null);
      if (apparentAgeInSync) updateBasicInfo('apparentAge', null);
      stepErrors[1] = { ...stepErrors[1], birthDate: `Il personaggio deve avere almeno ${minAge} anni` };
      return;
    }

    stepErrors[1] = { ...stepErrors[1], birthDate: '' };

    if (age !== null && age <= ageMax) {
      updateBasicInfo('age', age);
      if (apparentAgeInSync) updateBasicInfo('apparentAge', age);
    } else {
      // Data incompleta (in digitazione) o età oltre il massimo
      updateBasicInfo('age', null);
      if (apparentAgeInSync) updateBasicInfo('apparentAge', null);
    }
  };

  return (
    <div className={styles.stepContent} data-step="basic-info">
      <div className={styles.panels}>
        {/* LEFT COLUMN */}
        <div className={styles.formColumn}>
          {/* NOME + COGNOME (stessa riga) */}
          <div className={styles.formRow}>
            <div className={styles.formGroupFull}>
              <div className={styles.formGroup}>
                <label htmlFor="firstName" className={styles.label}>
                  <EyeIcon visible={isPrivate('surname')} /> NOME
                </label>
                <input
                  type="text"
                  id="firstName"
                  value={basicInfo.firstName}
                  readOnly
                  aria-readonly="true"
                  className={styles.input}
                />
              </div>
              <small className={styles.helpText}>
                È il nome con cui accedi: non si può cambiare.
              </small>
            </div>


            <div className={styles.formGroupFull}>
              <div className={styles.formGroup}>
                <label htmlFor="lastName" className={styles.label}>
                  <EyeIcon visible={isPrivate('surname')} /> COGNOME
                  <WarningIcon message={errors.lastName} />
                </label>
                <input
                  type="text"
                  id="lastName"
                  value={basicInfo.lastName}
                  onChange={(e) => handleChange('lastName', e.target.value)}
                  className={`${styles.input} ${errors.lastName ? styles.inputError : ''}`}
                  placeholder="Cognome"
                />
              </div>
              <small className={styles.helpText}>
                Indicare il cognome del personaggio.
              </small>
            </div>
          </div>

          {/* DATA DI NASCITA + ETÀ APPARENTE (stessa riga) */}
          <div className={styles.formRow}>
            <div className={styles.formGroupFull}>
              <div className={styles.formGroup}>
                <label htmlFor="birthDate" className={styles.label}>
                  <EyeIcon visible={isPrivate('birthDate', false)} /> DATA DI NASCITA
                  <WarningIcon message={errors.birthDate} />
                </label>
                <input
                  type="text"
                  id="birthDate"
                  value={basicInfo.birthDate}
                  onChange={(e) => handleBirthDateChange(e.target.value)}
                  className={`${styles.input} ${errors.birthDate ? styles.inputError : ''}`}
                  placeholder="gg/mm/aaaa"
                />
              </div>
              <small className={styles.helpText}>
                {errors.birthDate ? errors.birthDate : 'Indicare la data di nascita del personaggio.'}
              </small>
            </div>

            <div className={styles.formGroupFull}>
              <div className={styles.formGroup}>
                <label htmlFor="apparentAge" className={styles.label}>
                  <EyeIcon visible={isPrivate('apparentAge')} /> ETÀ APPARENTE
                </label>
                <input
                  type="number"
                  id="apparentAge"
                  value={basicInfo.apparentAge}
                  onChange={(e) => handleChange('apparentAge', parseInt(e.target.value) || 0)}
                  className={styles.input}
                  min={ageMin}
                  max={ageMax}
                />
              </div>
              <small className={styles.helpText}>
                Indicare l'età apparente del personaggio.
              </small>
            </div>
          </div>

          {/* GENERE + STATO CIVILE (stessa riga) */}
          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label htmlFor="gender" className={styles.label}>
                <EyeIcon visible={isPrivate('gender')} /> GENERE
                <WarningIcon message={errors.gender} />
              </label>
              <select
                id="gender"
                value={basicInfo.gender}
                onChange={(e) => handleChange('gender', e.target.value)}
                className={`${styles.select} ${errors.gender ? styles.inputError : ''}`}
              >
                <option value="">Seleziona...</option>
                <option value="male">Maschile</option>
                <option value="female">Femminile</option>
              </select>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="maritalStatus" className={styles.label}>
                <EyeIcon visible={isPrivate('maritalStatus', false)} /> STATO CIVILE
                <WarningIcon message={errors.maritalStatus} />
              </label>
              <select
                id="maritalStatus"
                value={basicInfo.maritalStatus}
                onChange={(e) => handleChange('maritalStatus', e.target.value)}
                className={`${styles.select} ${errors.maritalStatus ? styles.inputError : ''}`}
              >
                <option value="">Seleziona...</option>
                <option value="single">Celibe/Nubile</option>
                <option value="married">Coniugato/a</option>
                <option value="widowed">Vedovo/a</option>
                <option value="divorced">Divorziato/a</option>
                <option value="engaged">Fidanzato/a</option>
              </select>
            </div>
          </div>

          {/* ALTEZZA + PESO (stessa riga) */}
          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label htmlFor="height" className={styles.label}>
                <EyeIcon visible={isPrivate('height')} /> ALTEZZA
                <WarningIcon message={errors.height} />
              </label>
              <input
                type="text"
                id="height"
                value={basicInfo.height}
                onChange={(e) => handleChange('height', e.target.value)}
                className={`${styles.input} ${errors.height ? styles.inputError : ''}`}
                placeholder={`es. 175`}
              />
              <span className={styles.unit}>in {creationConfig?.limits.height.unit ?? 'cm'}</span>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="weight" className={styles.label}>
                <EyeIcon visible={isPrivate('weight')} /> PESO
                <WarningIcon message={errors.weight} />
              </label>
              <input
                type="text"
                id="weight"
                value={basicInfo.weight}
                onChange={(e) => handleChange('weight', e.target.value)}
                className={`${styles.input} ${errors.weight ? styles.inputError : ''}`}
                placeholder={`es. 70`}
              />
              <span className={styles.unit}>in {creationConfig?.limits.weight.unit ?? 'kg'}</span>
            </div>
          </div>

          {/* OCCHI + CAPELLI (stessa riga, pubblici in scheda) */}
          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label htmlFor="eyeColor" className={styles.label}>
                <EyeIcon visible={false} /> OCCHI
                <WarningIcon message={errors.eyeColor} />
              </label>
              <input
                type="text"
                id="eyeColor"
                value={basicInfo.eyeColor}
                onChange={(e) => handleChange('eyeColor', e.target.value)}
                className={`${styles.input} ${errors.eyeColor ? styles.inputError : ''}`}
                maxLength={50}
                placeholder="es. Azzurri"
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="hairColor" className={styles.label}>
                <EyeIcon visible={false} /> CAPELLI
                <WarningIcon message={errors.hairColor} />
              </label>
              <input
                type="text"
                id="hairColor"
                value={basicInfo.hairColor}
                onChange={(e) => handleChange('hairColor', e.target.value)}
                className={`${styles.input} ${errors.hairColor ? styles.inputError : ''}`}
                maxLength={50}
                placeholder="es. Castani"
              />
            </div>
          </div>

          {/* SEGNI PARTICOLARI NON VISIBILI */}
          <div className={styles.formGroupFull}>
            <label htmlFor="hiddenMarks" className={styles.label}>
              <EyeIcon visible={isPrivate('hiddenMarks', false)} /> SEGNI PARTICOLARI NON VISIBILI
            </label>
            <textarea
              id="hiddenMarks"
              value={basicInfo.hiddenMarks}
              onChange={(e) => handleChange('hiddenMarks', e.target.value)}
              className={styles.textarea}
              rows={3}
            />
            <small className={styles.helpText}>
              Indicare i segni particolari non visibili del personaggio.
            </small>
          </div>

          {/* SEGNI PARTICOLARI VISIBILI */}
          <div className={styles.formGroupFull}>
            <label htmlFor="visibleMarks" className={styles.label}>
              <EyeIcon visible={false} /> SEGNI PARTICOLARI VISIBILI
            </label>
            <textarea
              id="visibleMarks"
              value={basicInfo.visibleMarks}
              onChange={(e) => handleChange('visibleMarks', e.target.value)}
              className={styles.textarea}
              rows={3}
            />
            <small className={styles.helpText}>
              Indicare i segni particolari visibili del personaggio.
            </small>
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div className={styles.infoColumn}>
          {/* PATOLOGIE */}
          <div className={styles.formGroupFull}>
            <label htmlFor="pathologies" className={styles.label}>
              <EyeIcon visible={isPrivate('pathologies', false)} /> PATOLOGIE
            </label>
            <textarea
              id="pathologies"
              value={basicInfo.pathologies}
              onChange={(e) => handleChange('pathologies', e.target.value)}
              className={styles.textarea}
              rows={12}
            />
            <small className={styles.helpText}>
              Indicare le patologie del personaggio.
            </small>
          </div>

          {/* FEDINA PENALE */}
          <div className={styles.formGroupFull}>
            <label htmlFor="criminalRecord" className={styles.label}>
              <EyeIcon visible={isPrivate('criminalRecord', false)} /> FEDINA PENALE
            </label>
            <textarea
              id="criminalRecord"
              value={basicInfo.criminalRecord}
              onChange={(e) => handleChange('criminalRecord', e.target.value)}
              className={styles.textarea}
              rows={8}
              placeholder="Nessuna, oppure descrivi..."
            />
            <small className={styles.helpText}>
              Indicare la fedina penale del personaggio.
            </small>
          </div>

          {/* TITOLO DI STUDIO */}
          <div className={styles.formGroupFull}>
            <div className={styles.formGroup}>
              <label htmlFor="educationTitle" className={styles.label}>
                <EyeIcon visible={isPrivate('educationTitle', false)} /> TITOLO DI STUDIO
                <WarningIcon message={errors.educationTitle} />
              </label>
              <input
                type="text"
                id="educationTitle"
                value={basicInfo.educationTitle}
                onChange={(e) => handleChange('educationTitle', e.target.value)}
                className={`${styles.input} ${errors.educationTitle ? styles.inputError : ''}`}
                placeholder="es. Laurea in Legge, Diploma..."
              />
            </div>
            <small className={styles.helpText}>
              Indicare il titolo di studio ed eventuale specializzazione, in coerenza con il valore di Educazione. Nessun PG è analfabeta e tutti sono in grado di leggere e scrivere.
            </small>
          </div>

          {/* OCCUPAZIONE ATTUALE */}
          <div className={styles.formGroupFull}>
            <div className={styles.formGroup}>
              <label htmlFor="currentOccupation" className={styles.label}>
                <EyeIcon visible={isPrivate('occupation')} /> OCCUPAZIONE ATTUALE
                <WarningIcon message={errors.currentOccupation} />
              </label>
              <input
                type="text"
                id="currentOccupation"
                value={occupation.currentOccupation || ''}
                onChange={(e) => {
                  stepErrors[1] = { ...stepErrors[1], currentOccupation: '' };
                  updateOccupation({ currentOccupation: e.target.value });
                }}
                className={`${styles.input} ${errors.currentOccupation ? styles.inputError : ''}`}
                placeholder="es. Avvocato, Medico..."
              />
            </div>
            <small className={styles.helpText}>
              {errors.currentOccupation ? errors.currentOccupation : "Indicare l'occupazione attuale del personaggio."}
            </small>
          </div>
        </div>
      </div>

      {/* Stamp */}
      <div className={styles.stamp}>
        <img src="/images/tenpenny.png" alt="" className={styles.stampImage} />
      </div>

    </div>
  );
}
