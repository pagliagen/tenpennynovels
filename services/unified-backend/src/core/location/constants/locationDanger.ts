/**
 * Livello di pericolosità di una location: elenco CHIUSO (come i tag). La chiave è ciò che
 * sta nel DB, `label` ciò che leggono giocatori e gestionale. Un livello nuovo si aggiunge
 * qui, in ordine crescente di pericolo (l'ordine dell'oggetto è l'ordine mostrato).
 */
export const LOCATION_DANGER_DEFS = {
  sicura: { label: 'Zona sicura' },
  cautela: { label: 'Zona da percorrere con cautela' },
  pericolosa: { label: 'Zona pericolosa' },
  evitare: { label: 'Zona da evitare' },
} as const;

export type LocationDangerLevel = keyof typeof LOCATION_DANGER_DEFS;

export const LOCATION_DANGER_LEVELS = Object.keys(LOCATION_DANGER_DEFS) as LocationDangerLevel[];

export const DEFAULT_LOCATION_DANGER: LocationDangerLevel = 'sicura';

export function isLocationDangerLevel(value: unknown): value is LocationDangerLevel {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(LOCATION_DANGER_DEFS, value);
}

export function locationDangerList(): { level: LocationDangerLevel; label: string }[] {
  return LOCATION_DANGER_LEVELS.map((level) => ({ level, ...LOCATION_DANGER_DEFS[level] }));
}
