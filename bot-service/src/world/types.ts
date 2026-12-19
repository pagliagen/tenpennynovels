/**
 * Il mondo che il bot conosce, come lo tiene QUESTO servizio nel suo database. Nessun campo è «di altri»: le
 * forme sono nostre, e chi le riempie (`src/sync/`) deve rispettarle. Ciò che non è qui, il bot non lo può sapere.
 */
export type PlaceLevel = 'root' | 'district' | 'quartiere' | 'location';

export interface Place {
  _id: string;
  name: string;
  slug: string;
  description: string;
  level: PlaceLevel;
  parentId: string | null;
  tags: string[];
  /** Avviso temporaneo del luogo, se c'è. */
  notice: string | null;
  curiosities: { quote: string; reference: string }[];
}

/** Come appare una persona a chi la guarda: solo ciò che è visibile a tutti. */
export interface Person {
  _id: string;
  name: string;
  surname: string;
  gender?: 'male' | 'female';
  /** Età apparente, mai quella reale. */
  apparentAge?: number;
  physicalDescription?: string;
  publicDescription?: string;
  height?: string;
  hairColor?: string;
  eyeColor?: string;
  visibleMarks?: string;
}

export interface NewsItem {
  _id: string;
  text: string;
  startsAt: Date;
  endsAt: Date | null;
}

export interface LoreSection {
  _id: string;
  documentId: string;
  title: string;
  heading: string;
  text: string;
  embedding: number[];
  embedModel: string;
}

/** Esito di un aggiornamento dalla sorgente: cosa è entrato e cosa è stato lasciato fuori (e perché). */
export interface SyncRun {
  _id: string;
  startedAt: Date;
  ms: number;
  ok: boolean;
  error?: string;
  counts: { places: number; people: number; news: number; lore: number };
  excluded: { places: number; people: number; lore: number };
  embedModel: string;
}
