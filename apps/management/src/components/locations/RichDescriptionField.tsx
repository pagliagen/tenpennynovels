/**
 * Campo «descrizione» con testo ricco, per la descrizione principale di una location e per quella di ogni posizione.
 * Tiene insieme testo semplice e HTML (vedi `LocationRichTextEditor`): il backend ricava comunque il testo
 * dall'HTML, quindi quello inviato serve soprattutto a mostrare il conteggio e a convalidare «obbligatorio».
 *
 * Il colore non è offerto: la descrizione si legge nel popup scuro del gioco, dove i colori della palette si ignorano.
 */
import React from 'react';

import { LocationRichTextEditor, plainToHtml } from '@/components/locations/LocationRichTextEditor';
import formStyles from '@/styles/components/FormField.module.scss';

interface RichDescriptionFieldProps {
  label: string;
  required?: boolean;
  locationId?: string | undefined;
  description: string;
  descriptionHtml?: string | undefined;
  maxChars: number;
  /** `false` per testi senza immagini (default `true`: location e posizioni). */
  imagesSupported?: boolean;
  onChange: (value: { description: string; descriptionHtml: string }) => void;
}

export function RichDescriptionField({ label, required, locationId, description, descriptionHtml, maxChars, imagesSupported = true, onChange }: RichDescriptionFieldProps): React.ReactElement {
  return (
    <div className={formStyles.formField}>
      <span className={formStyles.label}>
        {label}
        {required && <span className={formStyles.required}>*</span>}
      </span>
      <LocationRichTextEditor
        locationId={locationId}
        html={descriptionHtml || plainToHtml(description)}
        maxChars={maxChars}
        allowColor={false}
        imagesSupported={imagesSupported}
        blockSeparator={'\n'}
        ariaLabel={label}
        onChange={({ text, html }) => onChange({ description: text, descriptionHtml: html })}
      />
    </div>
  );
}
