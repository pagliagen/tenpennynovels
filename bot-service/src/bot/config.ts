import { z } from 'zod';

/**
 * La scheda di un bot: carattere, rapporti, stile. Vive nel database del servizio (collezione `bots`) e si modifica dal sito.
 * I numeri (Big Five, PAD, punteggi di rapporto) restano nel codice: al modello arrivano solo tradotti in frasi (`psyche/describe.ts`).
 * `characterId` è l'id del bot stesso: è così che compare nella storia di una conversazione (chi ha scritto una battuta).
 */
const score = z.number().min(0).max(100);


/** La scheda psicologica: numeri nel codice, tradotti in frasi prima di arrivare al modello. */
export const psycheSchema = z.object({
  /** Big Five, 1-100: la linea di condotta di fondo. */
  ocean: z.object({
    O: z.number().min(1).max(100),
    C: z.number().min(1).max(100),
    E: z.number().min(1).max(100),
    A: z.number().min(1).max(100),
    N: z.number().min(1).max(100),
  }),
  /** Motivazione profonda (Enneagramma). */
  enneagram: z.object({
    type: z.number().int().min(1).max(9),
    fear: z.string().min(3),
    desire: z.string().min(3),
  }),
  /** Umore di base (PAD, -1..1): a cui l'umore torna col tempo. */
  pad: z.object({
    p: z.number().min(-1).max(1),
    a: z.number().min(-1).max(1),
    d: z.number().min(-1).max(1),
  }),
  /** Come vede uno sconosciuto (0-100). Se manca, deriva da Gradevolezza e Nevroticismo. */
  stranger: z.object({ trust: score, respect: score, suspicion: score }).optional(),
});

export type Psyche = z.infer<typeof psycheSchema>;

const padOffset = z.object({
  p: z.number().min(-1).max(1).default(0),
  a: z.number().min(-1).max(1).default(0),
  d: z.number().min(-1).max(1).default(0),
});

/** Fasce d'età apparente (dalla scheda pubblica del personaggio, mai l'età reale). */
export const AGE_BANDS = ['child', 'young', 'adult', 'mature', 'old'] as const;

/** Un rapporto già esistente con un personaggio preciso (parente, creditore, rivale...). */
export const relationshipSchema = z.object({
  characterId: z.string().min(1),
  /** Chi è per il bot, in due parole: "tuo fratello minore", "il creditore". */
  label: z.string().min(2),
  backstory: z.string().optional(),
  /** Punteggi iniziali 0-100; se mancano, quelli di uno sconosciuto. */
  trust: score.optional(),
  respect: score.optional(),
  suspicion: score.optional(),
  /** Il bot lo conosce già per nome (default sì: lo ha già incontrato). */
  knowsName: z.boolean().default(true),
  /** Quanto questa persona sposta il suo umore mentre le parla (PAD, -1..1). */
  moodOffset: padOffset.default({ p: 0, a: 0, d: 0 }),
  /** Come reagisce a lei/lui, in una frase: finisce nel prompt. */
  hint: z.string().optional(),
});

/** Un atteggiamento verso una categoria di persone, in base a ciò che si vede. */
export const attitudeSchema = z.object({
  match: z.object({
    gender: z.enum(['male', 'female']).optional(),
    ageBand: z.enum(AGE_BANDS).optional(),
    /** La categoria a parole («sembra un agente di polizia o un militare»): la giudica il modello su ciò che si vede, non una ricerca di parole. */
    appearsLike: z.string().trim().min(5).max(200).optional(),
  }).refine((m) => Object.values(m).some((v) => v !== undefined), 'match vuoto: indica almeno un criterio'),
  trustShift: z.number().min(-50).max(50).default(0),
  respectShift: z.number().min(-50).max(50).default(0),
  suspicionShift: z.number().min(-50).max(50).default(0),
  moodOffset: padOffset.default({ p: 0, a: 0, d: 0 }),
  hint: z.string().optional(),
});

export type Relationship = z.infer<typeof relationshipSchema>;
export type Attitude = z.infer<typeof attitudeSchema>;


/** Un bot: scheda e stile. */
export const botDefSchema = z.object({
  name: z.string().min(1),
  /** L'id del bot (generato dal servizio). */
  characterId: z.string().min(1),
  persona: z.string().min(20),
  psyche: psycheSchema,
  /** Rapporti già esistenti con persone precise (per id della persona). */
  relationships: z.array(relationshipSchema).default([]),
  /** Atteggiamenti verso categorie di persone. */
  attitudes: z.array(attitudeSchema).default([]),
  /** Distretti che conosce bene oltre a quello in cui lavora. */
  knows: z.array(z.string().min(2)).default([]),
  /** Come dà del tu/voi/Lei a chi non conosce: se manca lo decide il codice (adulti sconosciuti: Lei; bambini e giovani: tu) e lo salva nel rapporto. */
  address: z.enum(['tu', 'voi', 'Lei']).optional(),
  historySize: z.number().int().min(1).max(50).default(12),
  /** Lunghezza voluta, chiesta nel prompt (non imposta tagliando l'output). */
  /** Fiducia (0-100) sotto la quale non racconta le voci sentite da altri. */
  shareTrust: z.number().int().min(0).max(100).default(50),
  /** Lunghezza della battuta in caratteri: chiesta nel prompt e controllata dopo (il tetto duro è MAX_REPLY_CHARS). */
  minChars: z.number().int().min(50).max(1100).default(800),
  maxChars: z.number().int().min(100).max(1200).default(1000),
  temperature: z.number().min(0).max(2).default(0.6),
});

/** Il bot dove lavora: `locationId` è il luogo in cui si trova. */
export const botSchema = botDefSchema.extend({ locationId: z.string().min(1) })
  .refine((b) => b.minChars < b.maxChars, { message: 'deve essere maggiore del minimo', path: ['maxChars'] });

export type BotConfig = z.infer<typeof botSchema>;
