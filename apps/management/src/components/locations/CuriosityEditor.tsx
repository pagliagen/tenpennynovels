/**
 * CuriosityEditor - «Cabinet of curiosities» di una location.
 *
 * 0..N coppie citazione + riferimento (un'unica stringa scritta a mano, es. «Westminster |
 * Parliament Square | Gli occhi della regina») che nel gioco è il link al «Link esterno».
 * Arrivano al gioco (popup info della location) e al bot.
 */

import React from 'react';
import { Trash2 } from 'lucide-react';
import { FormField, type FormFieldChangeEvent } from '@/components/shared/FormField';
import { CuriosityQuoteEditor, quoteToHtml } from '@/components/locations/CuriosityQuoteEditor';
import type { LocationCuriosity } from '@/types/api/Location';
import formStyles from '@/styles/components/CreateLocationModal.module.scss';
import styles from '@/styles/components/PositionsEditor.module.scss';
import pageStyles from '@/styles/pages/LocationDescriptive.module.scss';

/** Stessi limiti del backend (`core/location/constants/locationCuriosities.ts`). */
export const MAX_CURIOSITIES = 10;
const LIMITS = { quote: 400, reference: 200, source: 500 } as const;

/** I due campi obbligatori: il link (`source`) è facoltativo. */
const FIELDS: ('quote' | 'reference')[] = ['quote', 'reference'];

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
  return (curiosities ?? []).some(
    (c) => (!isBlank(c) && !isComplete(c)) || !isValidSource(c.source) || c.quote.trim().length > LIMITS.quote
  );
}

/** Toglie le righe vuote lasciate aperte per sbaglio. */
export function withoutBlankCuriosities(curiosities: LocationCuriosity[] | undefined): LocationCuriosity[] {
  return (curiosities ?? [])
    .filter((c) => !isBlank(c))
    .map(({ source, ...rest }) => (source?.trim() ? { ...rest, source: source.trim() } : rest));
}

interface CuriosityEditorProps {
  /** Location a cui appartengono: le immagini si caricano nella sua cartella della CDN. */
  locationId: string;
  curiosities: LocationCuriosity[];
  onChange: (curiosities: LocationCuriosity[]) => void;
}

export function CuriosityEditor({ locationId, curiosities, onChange }: CuriosityEditorProps): React.ReactElement {
  const update = (index: number, field: keyof LocationCuriosity, value: string): void => {
    onChange(curiosities.map((c, i) => (i === index ? { ...c, [field]: value } : c)));
  };

  return (
    <div className={styles.list}>
      {curiosities.length === 0 && <p className={styles.empty}>Nessuna curiosità.</p>}

      {curiosities.map((c, index) => (
        <div key={index} className={styles.positionRow}>
          <div className={styles.positionRowHeader}>
            <button
              type="button"
              className={pageStyles.deleteBtn}
              title="Elimina questa curiosità"
              aria-label={`Elimina la curiosità ${index + 1}`}
              onClick={() => onChange(curiosities.filter((_, i) => i !== index))}
            >
              <Trash2 size={16} aria-hidden="true" />
              Elimina
            </button>
          </div>
          <div className={pageStyles.quoteField}>
            <span className={pageStyles.quoteLabel}>Citazione</span>
            <CuriosityQuoteEditor
              locationId={locationId}
              html={quoteToHtml(c.quote, c.quoteHtml)}
              onChange={({ quote, quoteHtml }) => {
                onChange(curiosities.map((x, i) => {
                  if (i !== index) return x;
                  const { quoteHtml: _old, ...rest } = x;
                  return quoteHtml ? { ...rest, quote, quoteHtml } : { ...rest, quote };
                }));
              }}
            />
          </div>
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
          onClick={() => onChange([...curiosities, { quote: '', reference: '' }])}
        >
          + Aggiungi curiosità
        </button>
      )}
    </div>
  );
}
