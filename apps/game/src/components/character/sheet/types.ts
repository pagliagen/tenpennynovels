export type SheetPage = 'background' | 'private' | 'diary' | 'skills' | 'inventory' | 'notes';

export const NAV_ITEMS: Array<{ key: 'anagraphic' | SheetPage; label: string; privateOnly?: boolean }> = [
  { key: 'anagraphic', label: 'Anagrafica' },
  { key: 'background', label: 'Background' },
  { key: 'inventory', label: 'Inventario' },
  { key: 'notes', label: 'Note', privateOnly: true }
];

export const SIDE_ACTIONS: Array<{ key: SheetPage; label: string; icon: string; width: number; height: number }> = [
  { key: 'private', label: 'BG privato', icon: '/images/character-sheet/icon-private.png', width: 16, height: 46 },
  { key: 'diary', label: 'Diario', icon: '/images/character-sheet/icon-diary.png', width: 27, height: 44 },
  { key: 'skills', label: 'Skill', icon: '/images/character-sheet/icon-skills.png', width: 32, height: 32 }
];
