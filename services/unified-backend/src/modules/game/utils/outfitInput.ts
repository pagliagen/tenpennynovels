import { z } from 'zod';

export const MAX_OUTFITS = 12;

export const outfitSchema = z.object({
  name: z.string({ error: 'Il nome è obbligatorio' }).trim().min(1, 'Il nome è obbligatorio').max(80, 'Nome troppo lungo'),
  description: z.string().trim().max(2000, 'Descrizione troppo lunga').default('')
});
