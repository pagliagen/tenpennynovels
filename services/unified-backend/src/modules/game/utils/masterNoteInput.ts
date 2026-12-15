import { z } from 'zod';

const content = z.string().trim().min(1, 'Il testo è obbligatorio').max(10000);
const title = z.string().trim().min(1, 'Il titolo è obbligatorio').max(120);
const noteDate = z.iso.date('Data non valida').transform((value) => new Date(value));
const damageType = z.enum(['physical', 'mental'], { error: 'Tipo di danno non valido' });

/** Le note hanno titolo e data, i danni solo il tipo: la categoria non cambia più dopo la creazione */
const isPublic = z.boolean({ error: 'Visibilità non valida' });
const general = z.object({ title, noteDate, content, isPublic: isPublic.optional() });
const damage = z.object({ damageType, content, isPublic: isPublic.optional() });

export const createMasterNoteSchema = z.discriminatedUnion('category', [
  general.extend({ category: z.literal('general') }),
  damage.extend({ category: z.literal('damage') })
], { error: 'Categoria non valida' });

export const updateMasterNoteSchema = { general, damage };
