import { z } from 'zod';
import { NEWSPAPER_TEXT_MAX } from '../models/NewspaperItem';

const date = z.coerce.date({ message: 'Data non valida' });

const text = z.string({ message: 'Testo obbligatorio' }).trim()
  .min(1, 'Il testo è obbligatorio')
  .max(NEWSPAPER_TEXT_MAX, `Massimo ${NEWSPAPER_TEXT_MAX} caratteri`);

/** `endsAt: null` = nessuna scadenza. */
const endsAt = z.union([z.null(), date]);

const endAfterStart = (b: { startsAt?: Date; endsAt?: Date | null }): boolean =>
  !b.startsAt || !b.endsAt || b.endsAt.getTime() > b.startsAt.getTime();
const endMessage = { message: 'La fine deve essere dopo l\'inizio', path: ['endsAt'] };

export const createNewspaperBody = z.object({
  text,
  startsAt: date,
  endsAt: endsAt.optional().default(null),
}).refine(endAfterStart, endMessage);

export const updateNewspaperBody = z.object({
  text: text.optional(),
  startsAt: date.optional(),
  endsAt: endsAt.optional(),
}).refine((b) => b.text !== undefined || b.startsAt !== undefined || b.endsAt !== undefined, { message: 'Niente da aggiornare' })
  .refine(endAfterStart, endMessage);

export const listNewspaperQuery = z.object({
  page: z.coerce.number().int().min(1).catch(1),
  limit: z.coerce.number().int().min(1).max(100).catch(25),
  status: z.enum(['scheduled', 'active', 'expired']).optional().catch(undefined),
});
