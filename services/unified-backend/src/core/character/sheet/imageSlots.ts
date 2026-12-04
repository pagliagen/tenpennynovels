import type { ICharacter } from '../models/Character';

type ImageField = keyof Pick<ICharacter, 'avatar' | 'profileImage'>;

/**
 * Quali immagini del personaggio aggiorna un upload (`?slot=`):
 * `avatar` = miniatura (anagrafica, chat, presenti), `profileImage` = ritratto
 * grande della scheda, `png` = foto di un PNG fittizio: si salva il file senza
 * toccare il personaggio. Nessun default: uno slot assente o ignoto è rifiutato,
 * perché indovinare significa sovrascrivere una foto.
 */
const SLOT_FIELDS: Record<string, readonly ImageField[]> = {
  avatar: ['avatar'],
  profileImage: ['profileImage'],
  png: []
};

export function imageFieldsForSlot(slot: unknown): readonly ImageField[] | null {
  return typeof slot === 'string' && Object.hasOwn(SLOT_FIELDS, slot) ? SLOT_FIELDS[slot]! : null;
}
