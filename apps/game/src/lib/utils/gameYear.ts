/**
 * Anno di gioco = anno reale − 132 (il sito apre a febbraio 2027, che data 1895).
 * Mai una costante: l'anno prossimo si ferma. Speculare in `services/unified-backend/src/shared/utils/gameYear.ts`:
 * tenere allineato l'offset (nessun workspace).
 */
export const GAME_YEAR_OFFSET = 132;

export const gameYearOf = (date: Date = new Date()): number => date.getFullYear() - GAME_YEAR_OFFSET;
