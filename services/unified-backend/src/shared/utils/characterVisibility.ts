import { Character, FilteredCharacter } from '../types/character';

/**
 * Campi sempre pubblici indipendentemente dalla configurazione fieldVisibility.
 * Sono metadati di sistema o info di presenza che non contengono dati sensibili.
 */
const SYSTEM_PUBLIC_FIELDS: (keyof Character)[] = [
  'id',
  'physicalDescription',
  'publicDescription',
  'socialClass',
  'visibleMarks',
  'isActive',
  'playerStatus',
  'createdAt',
  'updatedAt',
];

/**
 * Il background è sempre riservato (proprietario e master): la scheda lo mostra solo nel
 * BG privato, quindi non è rendibile pubblico dalla configurazione fieldVisibility.
 */
const NEVER_PUBLIC_FIELDS = [
  'background',
  'privateDescription',
  'hiddenMarks',
  // campo rimosso: nei documenti vecchi c'è ancora un nome scelto dal giocatore
  'firstName',
];

/**
 * Utility per filtrare i dati del personaggio in base ai permessi dell'utente
 */
export class CharacterVisibilityFilter {

  /**
   * Filtra i dati del personaggio per la visualizzazione pubblica.
   * Quando fieldVisibility è fornita (dalla config DB), il filtro è dinamico.
   * In assenza, usa la lista hardcoded di fallback per retrocompatibilità.
   */
  static filterForPublic(
    character: Character,
    fieldVisibility?: Record<string, boolean>
  ): FilteredCharacter {
    const result: Partial<Character> = {};

    // System fields: sempre pubblici
    for (const field of SYSTEM_PUBLIC_FIELDS) {
      if ((character as any)[field] !== undefined) {
        (result as any)[field] = (character as any)[field];
      }
    }

    if (fieldVisibility) {
      // Campi top-level configurabili
      for (const [field, isPublic] of Object.entries(fieldVisibility)) {
        if (!isPublic || NEVER_PUBLIC_FIELDS.includes(field)) continue;

        if ((character as any)[field] !== undefined) {
          (result as any)[field] = (character as any)[field];
        }
      }
    } else {
      // Fallback: lista hardcoded (retrocompatibilità)
      result.apparentAge = character.apparentAge;
      result.occupation = character.occupation;
    }

    return result as FilteredCharacter;
  }

  /**
   * Filtra i dati del personaggio per i master
   * (i master possono vedere tutto)
   */
  static filterForMaster(character: Character): FilteredCharacter {
    return { ...character };
  }

  /**
   * Filtra i dati del personaggio per il proprietario
   * (il proprietario del personaggio può vedere tutto)
   */
  static filterForOwner(character: Character): FilteredCharacter {
    return { ...character };
  }

  /**
   * Determina il livello di accesso e filtra di conseguenza.
   * Se fieldVisibility è fornita, il filtro pubblico è dinamico (da DB config).
   */
  static filterCharacter(
    character: Character,
    requestingUserId: string,
    isMaster: boolean = false,
    fieldVisibility?: Record<string, boolean>
  ): FilteredCharacter {

    if (character.userId === requestingUserId) {
      return this.filterForOwner(character);
    }

    if (isMaster) {
      return this.filterForMaster(character);
    }

    return this.filterForPublic(character, fieldVisibility);
  }

  /**
   * Filtra un array di personaggi
   */
  static filterCharacters(
    characters: Character[],
    requestingUserId: string,
    isMaster: boolean = false,
    fieldVisibility?: Record<string, boolean>
  ): FilteredCharacter[] {
    return characters.map(character =>
      this.filterCharacter(character, requestingUserId, isMaster, fieldVisibility)
    );
  }

  /**
   * Controlla se un utente può vedere i segreti di un personaggio
   */
  static canViewSecrets(
    character: Character,
    requestingUserId: string,
    isMaster: boolean = false
  ): boolean {
    return character.userId === requestingUserId || isMaster;
  }

  /**
   * Controlla se un utente può vedere la nazionalità di un personaggio
   */
  static canViewNationality(
    character: Character,
    requestingUserId: string,
    isMaster: boolean = false
  ): boolean {
    return character.userId === requestingUserId || isMaster;
  }
}
