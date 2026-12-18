/**
 * Finestra di validità di una notizia: UNA sola definizione per gioco, bot e gestionale.
 * `startsAt` incluso, `endsAt` escluso; senza `endsAt` la notizia non scade.
 */
export type NewspaperStatus = 'scheduled' | 'active' | 'expired';

export interface NewspaperWindow {
  startsAt: Date;
  endsAt?: Date | null;
}

export function statusOf(item: NewspaperWindow, now: Date): NewspaperStatus {
  if (item.startsAt.getTime() > now.getTime()) return 'scheduled';
  if (item.endsAt && item.endsAt.getTime() <= now.getTime()) return 'expired';
  return 'active';
}

export function isActive(item: NewspaperWindow, now: Date): boolean {
  return statusOf(item, now) === 'active';
}

/** Lo stesso criterio di `isActive`, come filtro Mongo. */
export function activeFilter(now: Date): Record<string, unknown> {
  return {
    startsAt: { $lte: now },
    $or: [{ endsAt: null }, { endsAt: { $exists: false } }, { endsAt: { $gt: now } }],
  };
}

export function statusFilter(status: NewspaperStatus, now: Date): Record<string, unknown> {
  if (status === 'active') return activeFilter(now);
  if (status === 'scheduled') return { startsAt: { $gt: now } };
  return { endsAt: { $ne: null, $lte: now } };
}
