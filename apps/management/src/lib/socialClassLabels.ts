/**
 * Etichette italiane per SocialClass — mirror di
 * services/unified-backend/src/shared/types/socialClass.ts (SOCIAL_CLASS_LABELS).
 * Solo per display: la classe sociale effettiva è sempre calcolata/validata server-side.
 */

import type { SocialClass } from '@/types/api/CharacterFinances';

export const SOCIAL_CLASS_LABELS: Record<SocialClass, string> = {
  destitute: 'Indigenza',
  poor: 'Povertà',
  modest: 'Sottoproletariato',
  working_class: 'Classe Lavoratrice',
  lower_middle: 'Lower Middle Class',
  middle_class: 'Middle Class',
  upper_middle: 'Upper Middle Class',
  wealthy: 'Borghesia Agiata',
  affluent: 'Alta Borghesia',
  elite: 'Élite Economica'
};
