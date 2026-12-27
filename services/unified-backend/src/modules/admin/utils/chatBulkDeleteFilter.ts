import { Types } from 'mongoose';
import type { IChat } from '@core/chat/models/Chat';

export interface ChatBulkDeleteFilter {
  locationId?: string;
  characterId?: string;
  actionType?: IChat['actionType'];
  timestamp?: { $gte?: Date; $lte?: Date };
}

/**
 * Filtro della cancellazione in blocco della chat, dai campi grezzi del body.
 *
 * `null` = richiesta da rifiutare: un campo presente ma non valido (un oggetto come `{ $ne: null }`,
 * che cancellerebbe tutto) non va mai ignorato, perché senza di lui il filtro si allarga.
 */
export function buildChatBulkDeleteFilter(body: Record<string, unknown>): ChatBulkDeleteFilter | null {
  const { locationId, characterId, actionType, startDate, endDate } = body;
  const filter: ChatBulkDeleteFilter = {};

  for (const [key, value] of [['locationId', locationId], ['characterId', characterId]] as const) {
    if (value === undefined || value === null || value === '') continue;
    if (typeof value !== 'string' || !Types.ObjectId.isValid(value)) return null;
    filter[key] = new Types.ObjectId(value).toString();
  }

  if (actionType !== undefined && actionType !== null && actionType !== '') {
    if (typeof actionType !== 'string') return null;
    filter.actionType = String(actionType) as IChat['actionType'];
  }

  for (const [operator, value] of [['$gte', startDate], ['$lte', endDate]] as const) {
    if (value === undefined || value === null || value === '') continue;
    const date = typeof value === 'string' ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return null;
    filter.timestamp = { ...filter.timestamp, [operator]: date };
  }

  return filter;
}
