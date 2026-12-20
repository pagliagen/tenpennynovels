import { z } from 'zod';

/** Reparti e priorità ammessi (gli stessi dello schema `Ticket`). */
export const CATEGORY_DEPARTMENTS = ['master', 'technical', 'moderation', 'administration', 'general'] as const;
export const CATEGORY_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

/** Descrizione: testo semplice (lo legge chi non mostra l'HTML) e HTML sanificato dal controller. */
export const CATEGORY_DESCRIPTION_LIMITS = { text: 600, html: 4000 } as const;

export const CATEGORY_KEY_PREFIX = 'ticket_category_';

/** Valore di una categoria: minuscole, cifre, underscore. Non si cambia dopo la creazione (i ticket lo salvano). */
export const categoryValueSchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{2,39}$/, 'Solo minuscole, cifre e underscore (3-40 caratteri, inizia con una lettera)');

const fields = {
  label: z.string().trim().min(2, 'Etichetta troppo corta').max(80),
  description: z.string().trim().max(CATEGORY_DESCRIPTION_LIMITS.text),
  descriptionHtml: z.string().max(CATEGORY_DESCRIPTION_LIMITS.html),
  department: z.enum(CATEGORY_DEPARTMENTS),
  defaultPriority: z.enum(CATEGORY_PRIORITIES),
  active: z.boolean(),
  autoClose: z.boolean(),
  autoCloseMessage: z.string().trim().max(500).nullable(),
  autoCloseDelaySeconds: z.number().int().min(0).max(7 * 24 * 3600),
};
// Creazione: i facoltativi hanno un default. Modifica: nessun default, solo i campi inviati
// (con i default una modifica parziale riscriveva i campi non inviati).
const createFields = {
  ...fields,
  description: fields.description.default(''),
  descriptionHtml: fields.descriptionHtml.default(''),
  active: fields.active.default(true),
  autoClose: fields.autoClose.default(false),
  autoCloseMessage: fields.autoCloseMessage.default(null),
  autoCloseDelaySeconds: fields.autoCloseDelaySeconds.default(0),
};

const autoCloseNeedsMessage = (v: { autoClose?: boolean; autoCloseMessage?: string | null }) =>
  !v.autoClose || !!v.autoCloseMessage;
const AUTO_CLOSE_ERROR = { message: "Con la chiusura automatica serve il messaggio da mandare", path: ['autoCloseMessage'] };

export const createCategorySchema = z
  .object({ value: categoryValueSchema, ...createFields })
  .refine(autoCloseNeedsMessage, AUTO_CLOSE_ERROR);

export const updateCategorySchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nessun campo da aggiornare' })
  .refine(autoCloseNeedsMessage, AUTO_CLOSE_ERROR);

export type CategoryInput = z.infer<typeof createCategorySchema>;
export type CategoryPatch = z.infer<typeof updateCategorySchema>;
