import type { Appearance, Relation } from '../psyche/types';
import { ageBandOf } from '../psyche/appearance';

export type Address = 'tu' | 'voi' | 'Lei';

/**
 * Come il bot dà del tu/voi/Lei a una persona: lo decide il CODICE una volta e lo salva nel rapporto, perché il modello
 * da solo mescolava le forme (tu, voi e Lei nella stessa battuta). Ordine: già deciso → scheda del bot → aspetto
 * (bambini e giovani: tu; adulti sconosciuti: Lei).
 */
export function decideAddress(input: { relation: Relation | null; botAddress?: Address; appearance: Appearance | null }): Address {
  if (input.relation?.address) return input.relation.address;
  if (input.botAddress) return input.botAddress;
  const band = ageBandOf(input.appearance?.apparentAge);
  return band === 'child' || band === 'young' ? 'tu' : 'Lei';
}

/** Come si dice al modello, in una frase di grammatica e non con un elenco di parole. */
export function addressLine(address: Address, gender: 'male' | 'female' | undefined): string[] {
  const how: Record<Address, string> = {
    tu: 'Dagli del TU, sempre: verbi alla seconda persona singolare (ti porto, siediti).',
    voi: 'Dagli del VOI, sempre: verbi alla seconda persona plurale (vi porto, sedetevi).',
    Lei: 'Dagli del LEI, sempre: verbi alla terza persona singolare (le porto, si accomodi, mi dica).',
  };
  return [
    how[address],
    'Una sola forma per tutta la battuta e per tutta la conversazione, anche negli ordini e nelle azioni.',
    gender
      ? `L'altro è ${gender === 'male' ? 'un uomo' : 'una donna'}: appellativi, aggettivi, participi e pronomi al ${gender === 'male' ? 'maschile' : 'femminile'}, anche dentro le azioni.`
      : 'Non sai se l\'altro è un uomo o una donna: evita aggettivi e participi che ne indichino il genere.',
  ];
}
