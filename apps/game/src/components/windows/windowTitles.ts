import type { WindowData } from '@/types/window-manager';

/** Titoli brevi: nella linguetta ci stanno una dozzina di caratteri */
const TITLES: Record<string, string> = {
  messageOnGame: 'Posta Vittoriana',
  messageOffGame: 'Messaggi OFF',
  'character-directory': 'Anagrafe',
  'character-faceclaim': 'Prestavolto',
  presenti: 'Presenti',
  market: 'Mercato',
  tickets: 'Ticket',
  'change-password': 'Cambio Password'
};

/** Che popup è: il nome dell'utility, altrimenti il tipo di finestra */
export function popupKey(data: WindowData): string {
  return data.type === 'utility' ? data.utilityName : data.type;
}

export function popupTitle(data: WindowData): string {
  const key = popupKey(data);
  return TITLES[key] ?? key;
}
