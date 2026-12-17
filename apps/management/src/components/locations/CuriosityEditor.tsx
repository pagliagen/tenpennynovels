/**
 * LocationDescriptiveFields - pericolosità, nota di attenzione e «Cabinet of curiosities».
 *
 * La pericolosità è un registro chiuso deciso dal backend (`/admin/locations/danger-levels`);
 * la nota è testo libero e temporanea (si toglie a mano); le curiosità sono 0..N coppie
 * citazione + riferimento (un'unica stringa scritta a mano, es. «Westminster | Parliament Square | Gli occhi
 * della regina») che nel gioco è il link al «Link esterno». Tutto arriva al gioco (popup info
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
const LIMITS = { quote: 400, reference: 200, notice: 300, source: 500 } as const;

/** I due campi obbligatori: il link (`source`) è facoltativo. */
const FIELDS: (keyof Omit<LocationCuriosity, 'source'>)[] = ['quote', 'reference'];

/** Il link è facoltativo, ma se c'è deve essere http/https (come nel backend). */
function isValidSource(value: string | undefined): boolean {
  const v = (value ?? '').trim();
  if (v === '') return true;
  try {
    const { protocol } = new URL(v);
    return v.length <= LIMITS.source && (protocol === 'http:' || protocol === 'https:');
  } catch {
    return false;
  }
}

const isBlank = (c: LocationCuriosity): boolean => FIELDS.every((f) => c[f].trim() === '');
const isComplete = (c: LocationCuriosity): boolean => FIELDS.every((f) => c[f].trim() !== '');

/** Una riga a metà (alcuni campi sì, altri no) il backend la rifiuta: il modale non deve inviarla. */
export function hasIncompleteCuriosity(curiosities: LocationCuriosity[] | undefined): boolean {
  return (curiosities ?? []).some((c) => (!isBlank(c) && !isComplete(c)) || !isValidSource(c.source));
}

/** Toglie le righe vuote lasciate aperte per sbaglio. */
export function withoutBlankCuriosities(curiosities: LocationCuriosity[] | undefined): LocationCuriosity[] {
  return (curiosities ?? [])
    .filter((c) => !isBlank(c))
    .map(({ source, ...rest }) => (source?.trim() ? { ...rest, source: source.trim() } : rest));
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
                label="Riferimento"
                name={`curiosity-reference-${index}`}
                value={c.reference}
                maxLength={LIMITS.reference}
                onChange={(e: FormFieldChangeEvent) => update(index, 'reference', e.target.value)}
                placeholder="es. Westminster | Parliament Square | Gli occhi della regina"
                helpText="Testo libero: nel gioco è il link sotto la citazione."
              />
              <FormField
                label="Link esterno (URL)"
                name={`curiosity-source-${index}`}
                value={c.source ?? ''}
                maxLength={LIMITS.source}
                onChange={(e: FormFieldChangeEvent) => update(index, 'source', e.target.value)}
                placeholder="https://…"
                helpText="Dove porta il riferimento, in una nuova scheda. Senza link, il riferimento resta testo semplice."
                {...(isValidSource(c.source) ? {} : { error: 'Inserisci un indirizzo che inizi con http:// o https://' })}
              />
              {!isBlank(c) && !isComplete(c) && (
                <p className={formStyles.tagHint}>Compila citazione e riferimento, o rimuovi la curiosità.</p>
              )}
            </div>
          ))}

          {curiosities.length < MAX_CURIOSITIES && (
            <button
              type="button"
              className={styles.addBtn}
              onClick={() => onChange({ curiosities: [...curiosities, { quote: '', reference: '' }] })}
            >
              + Aggiungi curiosità
            </button>
          )}
        </div>
      </div>
    </>
  );
}
