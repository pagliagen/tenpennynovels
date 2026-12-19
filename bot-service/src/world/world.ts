import type { BotEnvironment } from '../bot/environment';
import type { BotKnowledge, LocationTagOption } from '../bot/knowledge';
import type { Appearance } from '../bot/psyche/types';

/**
 * Tutto ciò che il bot può chiedere al mondo. Una sola interfaccia: oggi la implementa `LocalWorld` (i dati copiati nel
 * database del servizio); i test ne usano una finta. Il bot non sa da dove arrivino le risposte.
 */
export interface World {
  getAppearance(personId: string): Promise<Appearance | null>;
  getEnvironment(): Promise<BotEnvironment | null>;
  getLocationTags(): Promise<LocationTagOption[]>;
  getKnowledge(params: { tags: string[]; placeName?: string; query?: string; fromLocationId: string; knownDistricts: string[] }): Promise<BotKnowledge | null>;
}
