import { SystemConfiguration } from '@database/models';
import { Ticket } from '../models/Ticket';
import { CATEGORY_KEY_PREFIX, type CategoryInput, type CategoryPatch } from '../utils/categoryRules';

/**
 * Categorie dei ticket: un solo punto di lettura e scrittura.
 * Stanno in `system_configurations` (sezione `ticket_system`, chiave `ticket_category_<valore>`), come le
 * 6 originali del seeder. Dal 2026-12-20 non c'è più un elenco nel codice: la creazione di un ticket,
 * il reparto e la priorità automatici e le etichette del gestionale leggono tutti da qui.
 * Il valore non si cambia mai (i ticket lo salvano); una categoria in uso si disattiva, non si elimina.
 */
export interface TicketCategoryDto {
  value: string;
  label: string;
  description: string;
  descriptionHtml: string;
  department: string;
  defaultPriority: string;
  active: boolean;
  autoClose: boolean;
  autoCloseMessage: string | null;
  autoCloseDelaySeconds: number;
}

interface StoredValue {
  label?: string;
  description?: string;
  descriptionHtml?: string;
  department?: string;
  defaultPriority?: string;
  autoClose?: boolean;
  autoCloseMessage?: string | null;
  autoCloseDelaySeconds?: number;
  [extra: string]: unknown;
}

const toDto = (doc: { configKey: string; isActive: boolean; value: unknown }): TicketCategoryDto => {
  const v = (doc.value ?? {}) as StoredValue;
  const value = doc.configKey.slice(CATEGORY_KEY_PREFIX.length);
  return {
    value,
    label: v.label || value,
    description: v.description || '',
    descriptionHtml: v.descriptionHtml || '',
    department: v.department || 'general',
    defaultPriority: v.defaultPriority || 'low',
    active: doc.isActive,
    autoClose: !!v.autoClose,
    autoCloseMessage: v.autoCloseMessage ?? null,
    autoCloseDelaySeconds: v.autoCloseDelaySeconds ?? 0,
  };
};

const keyOf = (value: string) => `${CATEGORY_KEY_PREFIX}${value}`;
const filterAll = { configSection: 'ticket_system' as const, configKey: { $regex: `^${CATEGORY_KEY_PREFIX}` } };

export class TicketCategoryService {
  /** Tutte le categorie (anche disattive), ordinate per etichetta. */
  static async listAll(): Promise<TicketCategoryDto[]> {
    const docs = await SystemConfiguration.find(filterAll).lean();
    return docs.map(toDto).sort((a, b) => a.label.localeCompare(b.label, 'it'));
  }

  /** Solo quelle che il giocatore può scegliere. */
  static async listActive(): Promise<TicketCategoryDto[]> {
    return (await TicketCategoryService.listAll()).filter((c) => c.active);
  }

  /** Categoria attiva per valore, o null. */
  static async getActive(value: string): Promise<TicketCategoryDto | null> {
    if (typeof value !== 'string') return null;
    const doc = await SystemConfiguration.findOne({ configKey: keyOf(value), configSection: 'ticket_system', isActive: true }).lean();
    return doc ? toDto(doc) : null;
  }

  /** Etichette per valore (anche categorie disattive: i ticket vecchi le conservano). */
  static async labels(): Promise<Record<string, string>> {
    return Object.fromEntries((await TicketCategoryService.listAll()).map((c) => [c.value, c.label]));
  }

  /** Quanti ticket usano ogni categoria. */
  static async usage(): Promise<Record<string, number>> {
    const rows = await Ticket.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$category', n: { $sum: 1 } } }]);
    return Object.fromEntries(rows.map((r) => [r._id, r.n]));
  }

  static async create(input: CategoryInput, userId?: string): Promise<TicketCategoryDto | 'DUPLICATE'> {
    if (await SystemConfiguration.exists({ configKey: keyOf(input.value) })) return 'DUPLICATE';
    const { value, active, ...rest } = input;
    const stored: StoredValue = { ...rest };
    const doc = await SystemConfiguration.create({
      configKey: keyOf(value),
      configSection: 'ticket_system',
      configType: 'json',
      value: stored,
      defaultValue: stored,
      description: `Categoria ticket: ${input.label}`,
      isActive: active,
      metadata: { lastUpdatedBy: userId, lastUpdatedAt: new Date(), version: 1 },
    });
    return toDto(doc);
  }

  /** Aggiorna solo i campi inviati; i campi che qui non si gestiscono (soglie, permessi) restano com'erano. */
  static async update(value: string, patch: CategoryPatch, userId?: string): Promise<TicketCategoryDto | null> {
    const doc = await SystemConfiguration.findOne({ configKey: keyOf(value), configSection: 'ticket_system' });
    if (!doc) return null;
    const { active, ...rest } = patch;
    const merged: StoredValue = { ...((doc.value ?? {}) as StoredValue), ...rest };
    if (merged.autoClose && !merged.autoCloseMessage) merged.autoClose = false;
    doc.value = merged;
    doc.markModified('value');
    if (active !== undefined) doc.isActive = active;
    doc.metadata = { ...(doc.metadata ?? {}), lastUpdatedBy: userId as never, lastUpdatedAt: new Date(), version: (doc.metadata?.version ?? 1) + 1 };
    await doc.save();
    return toDto(doc);
  }

  /** Elimina solo se nessun ticket la usa. */
  static async remove(value: string): Promise<'OK' | 'NOT_FOUND' | 'IN_USE'> {
    if (await Ticket.exists({ category: value })) return 'IN_USE';
    const res = await SystemConfiguration.deleteOne({ configKey: keyOf(value), configSection: 'ticket_system' });
    return res.deletedCount ? 'OK' : 'NOT_FOUND';
  }
}
