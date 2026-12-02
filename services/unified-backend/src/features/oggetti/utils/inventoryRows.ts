/**
 * Spostamento di quantità fra righe di inventario. Due righe sono "la stessa
 * pila" solo se oggetto, stato di equipaggiamento e personalizzazioni coincidono.
 */
export interface InventoryRow {
  _id?: unknown;
  itemId: { toString(): string };
  quantity: number;
  isEquipped?: boolean;
  isVisible?: boolean;
  condition?: unknown;
  customName?: string;
  customDescription?: string;
}

export function isSameStack(a: InventoryRow, b: InventoryRow): boolean {
  return (
    a.itemId.toString() === b.itemId.toString() &&
    !!a.isEquipped === !!b.isEquipped &&
    (a.customName ?? '') === (b.customName ?? '') &&
    (a.customDescription ?? '') === (b.customDescription ?? '') &&
    (a.condition ?? '') === (b.condition ?? '')
  );
}

/** Quanto spostare: intero fra 1 e la quantità della riga; assente = tutta */
export function parseQuantity(raw: unknown, available: number): number | null {
  if (raw === undefined || raw === null) return available;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= available ? value : null;
}

export type EquipPlan<T> =
  | { kind: 'none' }
  /** tutta la riga cambia stato */
  | { kind: 'flip' }
  /** quantità aggiunta a una pila esistente; la riga d'origine si riduce o sparisce */
  | { kind: 'merge'; into: T; removeSource: boolean }
  /** la riga si divide */
  | { kind: 'split' };

export function planEquip<T extends InventoryRow>(rows: T[], source: T, equip: boolean, quantity: number): EquipPlan<T> {
  if (!!source.isEquipped === equip) return { kind: 'none' };
  const target: InventoryRow = {
    itemId: source.itemId,
    quantity: 0,
    isEquipped: equip,
    customName: source.customName,
    customDescription: source.customDescription,
    condition: source.condition
  };
  const into = rows.find((row) => row !== source && isSameStack(row, target));
  if (into) return { kind: 'merge', into, removeSource: quantity >= source.quantity };
  return quantity >= source.quantity ? { kind: 'flip' } : { kind: 'split' };
}
