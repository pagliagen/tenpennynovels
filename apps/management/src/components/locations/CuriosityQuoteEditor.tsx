/**
 * Editor della citazione di una curiosità: il testo ricco delle location (`LocationRichTextEditor`) con il
 * limite di 400 caratteri, in una riga sola (la legge il bot). Emette `quote` (testo semplice) e `quoteHtml`.
 */
import React from 'react';

import { LocationRichTextEditor } from '@/components/locations/LocationRichTextEditor';
import { CURIOSITY_QUOTE_MAX } from '@/lib/tiptap/curiosityStyles';

export interface QuoteValue {
  /** Testo visibile, senza stili né immagini. */
  quote: string;
  quoteHtml: string;
}

interface CuriosityQuoteEditorProps {
  /** Location a cui appartiene la curiosità: le immagini si caricano nella sua cartella della CDN. */
  locationId: string;
  /** HTML da mostrare (la citazione semplice di una curiosità vecchia va già avvolta in `<p>`). */
  html: string;
  onChange: (value: QuoteValue) => void;
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** HTML da dare all'editor per una curiosità: quello salvato, o il testo semplice avvolto in un paragrafo. */
export function quoteToHtml(quote: string, quoteHtml?: string): string {
  if (quoteHtml) return quoteHtml;
  return quote.trim() ? `<p>${escapeHtml(quote)}</p>` : '';
}

export function CuriosityQuoteEditor({ locationId, html, onChange }: CuriosityQuoteEditorProps): React.ReactElement {
  return (
    <LocationRichTextEditor
      locationId={locationId}
      html={html}
      maxChars={CURIOSITY_QUOTE_MAX}
      onChange={({ text, html: richHtml }) => onChange({ quote: text, quoteHtml: richHtml })}
    />
  );
}
