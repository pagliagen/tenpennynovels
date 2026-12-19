/**
 * Location API Types
 *
 * Tipi per le location nel pannello di gestione.
 * Struttura gerarchica: root → district → location
 */

export type LocationLevel = 'root' | 'district' | 'quartiere' | 'location';

export interface MapPosition {
  x: number;
  y: number;
}

export interface LocationPosition {
  name: string;
  image?: string;
  /** Testo semplice: il backend lo ricava da `descriptionHtml`, se c'è. */
  description?: string;
  /** Con stili e immagini, già sanificato dal backend. */
  descriptionHtml?: string;
}

export interface LocationSettings {
  visible: boolean;
  chat: boolean;
  shop: boolean;
  private: boolean;
}

export interface LocationStatistics {
  totalVisits: number;
  uniqueVisitors: number;
  currentOccupants: number;
  averageStayTime: string;
  messagesExchanged: number;
}

export interface LocationManagement {
  createdBy: string;
  lastModified: string;
  modifiedBy: string;
}

/** Citazione + riferimento scritto a mano («Westminster | Parliament Square | Gli occhi della regina»). */
export interface LocationCuriosity {
  /** Testo semplice (limite 400): lo legge il bot. Con `quoteHtml` è il testo visibile di quello. */
  quote: string;
  /** Citazione con stili e immagini, sanificata dal backend. Assente = testo semplice. */
  quoteHtml?: string;
  /** Un'unica stringa libera: nel gioco è il link. */
  reference: string;
  /** Dove porta il riferimento (http/https), opzionale. */
  source?: string;
}

export interface Location {
  _id: string;
  name: string;
  slug: string;
  district: string;
  description: string;
  /** Descrizione con stili e immagini (sanificata dal backend); assente = vale `description`. */
  descriptionHtml?: string;
  locationLevel: LocationLevel;
  parentLocation: string | null;
  parentLocationName: string | null;
  sortOrder: number;
  imageUrl: string | null;
  /** Nome del file statico del gioco (`/artifacts/locations/`): ripiego quando manca `imageUrl`. */
  image?: string | null;
  descriptionImages: string[];
  /** Categorie del luogo (registro chiuso lato backend): le legge il bot per rispondere senza inventare. */
  tags: string[];
  /** «Cabinet of curiosities»: 0..N citazioni con riferimento. */
  curiosities: LocationCuriosity[];
  /** Chiave del registro chiuso (`GET /admin/locations/danger-levels`). */
  dangerLevel: string;
  /** Nota di attenzione temporanea, gestita a mano. Vuota = nessuna. */
  notice: string;
  positions: LocationPosition[];
  maxOccupants: number | null;
  settings: LocationSettings;
  statistics: LocationStatistics;
  management: LocationManagement;
}

export interface LocationDetail extends Location {
  childCount: number;
}

export interface LocationTreeNode {
  _id: string;
  name: string;
  slug: string;
  district: string;
  locationLevel: LocationLevel;
  parentId: string | null;
  sortOrder: number;
  visible: boolean;
  private: boolean;
  chat: boolean;
  shop: boolean;
  imageUrl: string | null;
  image?: string | null;
  currentOccupants: number;
  mapPosition: MapPosition | null;
  dangerLevel: string;
  notice: string;
  curiosities: LocationCuriosity[];
  children: LocationTreeNode[];
}

export interface LocationHierarchyResponse {
  tree: LocationTreeNode[];
  totalLocations: number;
  publicLocations: number;
  privateLocations: number;
}

export interface LocationStatsResponse {
  total: number;
  visible: number;
  hidden: number;
  private: number;
  withChat: number;
  withShop: number;
  activeOccupants: number;
  totalVisits: number;
  messagesExchanged: number;
  topDistricts: { name: string; count: number }[];
}

export interface LocationListParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  search?: string;
  district?: string;
  locationLevel?: LocationLevel;
  showHidden?: boolean;
}

export interface LocationListResponse {
  result: boolean;
  data: {
    locations: Location[];
    pagination: {
      page: number;
      totalPages: number;
      totalItems: number;
      pageSize: number;
      hasNextPage: boolean;
      hasPrevPage: boolean;
    };
  };
}

export interface CreateLocationData {
  name: string;
  description: string;
  /** Descrizione con stili e immagini (sanificata dal backend); assente = vale `description`. */
  descriptionHtml?: string;
  locationLevel: LocationLevel;
  district?: string;
  parentLocation?: string | null;
  imageUrl?: string;
  descriptionImages?: string[];
  tags?: string[];
  curiosities?: LocationCuriosity[];
  dangerLevel?: string;
  notice?: string;
  positions?: LocationPosition[];
  maxOccupants?: number;
  settings?: Partial<LocationSettings>;
}

export interface UpdateLocationData {
  name?: string;
  description?: string;
  /** Descrizione con stili e immagini (sanificata dal backend); assente = vale `description`. */
  descriptionHtml?: string;
  district?: string;
  locationLevel?: LocationLevel;
  parentLocation?: string | null;
  imageUrl?: string;
  descriptionImages?: string[];
  tags?: string[];
  curiosities?: LocationCuriosity[];
  dangerLevel?: string;
  notice?: string;
  positions?: LocationPosition[];
  maxOccupants?: number;
  sortOrder?: number;
  settings?: Partial<LocationSettings>;
}

/** Un tag del registro (`GET /admin/locations/tags`). */
export interface LocationTagOption {
  tag: string;
  label: string;
  hint: string;
}

/** Un livello di pericolosità del registro (`GET /admin/locations/danger-levels`). */
export interface LocationDangerOption {
  level: string;
  label: string;
}

/** Campi descrittivi modificabili da soli (`PATCH /admin/locations/:id/descriptive`). */
export interface LocationDescriptivePatch {
  curiosities?: LocationCuriosity[];
  dangerLevel?: string;
  notice?: string;
}
