/**
 * LocationDescriptiveFields - pericolosità, nota di attenzione e «Cabinet of curiosities».
 *
 * La pericolosità è un registro chiuso deciso dal backend (`/admin/locations/danger-levels`);
 * la nota è testo libero e temporanea (si toglie a mano); le curiosità sono 0..N coppie
 * citazione + riferimento «distretto | luogo | titolo». Tutto arriva al gioco (popup info
 * della location) e al bot.
 */

import React from 'react';
import { FormField, type FormFieldChangeEvent } from '@/components/shared/FormField';
import { useLocationDangerLevels } from '@/hooks/api/useLocations';
import type { LocationCuriosity } from '@/types/api/Location';
import formStyles from '@/styles/components/CreateLocationModal.module.scss';
import styles from '@/styles/components/PositionsEditor.module.scss';

/** Stessi limiti del backend (`core/location/constants/locationCuriosities.ts`). */
export const MAX_CURIOSITIES = 10;
const LIMITS = { quote: 400, reference: 100, notice: 300 } as const;

const FIELDS: (keyof LocationCuriosity)[] = ['quote', 'district', 'place', 'title'];

const isBlank = (c: LocationCuriosity): boolean => FIELDS.every((f) => c[f].trim() === '');
const isComplete = (c: LocationCuriosity): boolean => FIELDS.every((f) => c[f].trim() !== '');

/** Una riga a metà (alcuni campi sì, altri no) il backend la rifiuta: il modale non deve inviarla. */
export function hasIncompleteCuriosity(curiosities: LocationCuriosity[] | undefined): boolean {
  return (curiosities ?? []).some((c) => !isBlank(c) && !isComplete(c));
}

/** Toglie le righe vuote lasciate aperte per sbaglio. */
export function withoutBlankCuriosities(curiosities: LocationCuriosity[] | undefined): LocationCuriosity[] {
  return (curiosities ?? []).filter((c) => !isBlank(c));
}

export interface LocationDescriptivePatch {
  curiosities?: LocationCuriosity[];
  dangerLevel?: string;
  notice?: string;
}

interface LocationDescriptiveFieldsProps {
  curiosities: LocationCuriosity[];
  dangerLevel: string;
  notice: string;
  onChange: (patch: LocationDescriptivePatch) => void;
}

export function LocationDescriptiveFields({
  curiosities,
  dangerLevel,
  notice,
  onChange
}: LocationDescriptiveFieldsProps): React.ReactElement {
  const { data: levels, isLoading, error } = useLocationDangerLevels();

  const update = (index: number, field: keyof LocationCuriosity, value: string): void => {
    onChange({ curiosities: curiosities.map((c, i) => (i === index ? { ...c, [field]: value } : c)) });
  };

  return (
    <>
      <div className={formStyles.section}>
        <h3>Pericolosità e avviso</h3>
        {error ? (
          <p className={formStyles.tagHint}>Livelli di pericolosità non disponibili.</p>
        ) : (
          <FormField
            label="Pericolosità"
            name="dangerLevel"
            type="select"
            disabled={isLoading}
            value={dangerLevel}
            onChange={(e: FormFieldChangeEvent) => onChange({ dangerLevel: e.target.value })}
            options={(levels ?? []).map((l) => ({ value: l.level, label: l.label }))}
          />
        )}
        <FormField
          label="Nota di attenzione"
          name="notice"
          type="textarea"
          value={notice}
          maxLength={LIMITS.notice}
          onChange={(e: FormFieldChangeEvent) => onChange({ notice: e.target.value })}
          placeholder="es. Transito delle carrozze temporaneamente sospeso"
          helpText="Temporanea: resta visibile finché non la svuoti. Lascia vuoto se non serve."
        />
      </div>

      <div className={formStyles.section}>
        <h3>Cabinet of curiosities</h3>
        <div className={styles.list}>
          {curiosities.length === 0 && <p className={styles.empty}>Nessuna curiosità.</p>}

          {curiosities.map((c, index) => (
            <div key={index} className={styles.positionRow}>
              <div className={styles.positionRowHeader}>
                <button
                  type="button"
                  className={styles.removeBtn}
                  onClick={() => onChange({ curiosities: curiosities.filter((_, i) => i !== index) })}
                >
                  Rimuovi
                </button>
              </div>
              <FormField
                label="Citazione"
                name={`curiosity-quote-${index}`}
                type="textarea"
                value={c.quote}
                maxLength={LIMITS.quote}
                onChange={(e: FormFieldChangeEvent) => update(index, 'quote', e.target.value)}
                placeholder="es. Una lancetta sopra il Big Ben segnala…"
              />
              <FormField
                label="Distretto"
                name={`curiosity-district-${index}`}
                value={c.district}
                maxLength={LIMITS.reference}
                onChange={(e: FormFieldChangeEvent) => update(index, 'district', e.target.value)}
                placeholder="es. Westminster"
              />
              <FormField
                label="Luogo"
                name={`curiosity-place-${index}`}
                value={c.place}
                maxLength={LIMITS.reference}
                onChange={(e: FormFieldChangeEvent) => update(index, 'place', e.target.value)}
                placeholder="es. Parliament Square"
              />
              <FormField
                label="Titolo"
                name={`curiosity-title-${index}`}
                value={c.title}
                maxLength={LIMITS.reference}
                onChange={(e: FormFieldChangeEvent) => update(index, 'title', e.target.value)}
                placeholder="es. Gli occhi della regina"
              />
              {!isBlank(c) && !isComplete(c) && (
                <p className={formStyles.tagHint}>Compila tutti e quattro i campi, o rimuovi la curiosità.</p>
              )}
            </div>
          ))}

          {curiosities.length < MAX_CURIOSITIES && (
            <button
              type="button"
              className={styles.addBtn}
              onClick={() => onChange({ curiosities: [...curiosities, { quote: '', district: '', place: '', title: '' }] })}
            >
              + Aggiungi curiosità
            </button>
          )}
        </div>
      </div>
    </>
  );
}
