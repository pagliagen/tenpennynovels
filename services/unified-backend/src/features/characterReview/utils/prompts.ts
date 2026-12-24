import { CATEGORIES, CATEGORY_KEYS, SEVERITIES } from './findings';
import { FIELD_KEYS, type Dossier } from './dossier';

/**
 * Prompt del controllo di coerenza. Il personaggio è inventato dal giocatore: nessun dato personale.
 * Niente numeri (statistiche, punteggi, budget): li controlla il codice. Qui si giudica solo il TESTO.
 * Il modello dà spunti di verifica per lo staff, mai un verdetto.
 */

export const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: CATEGORY_KEYS },
          severity: { type: 'string', enum: [...SEVERITIES] },
          field: { type: 'string', enum: FIELD_KEYS },
          quote: { type: 'string' },
          observation: { type: 'string' },
          question: { type: 'string' },
        },
        required: ['category', 'severity', 'field', 'quote', 'observation', 'question'],
        additionalProperties: false,
      },
    },
  },
  required: ['findings'],
  additionalProperties: false,
} as const;

export function buildReviewPrompt(dossier: Dossier, gameYear: number): { system: string; user: string } {
  const system = [
    `Assisti lo staff di un gioco di ruolo ambientato nella Londra vittoriana, nell'anno ${gameYear}. Un giocatore ha creato un personaggio e lo staff deve approvarlo.`,
    'Leggi la scheda e segnala SOLO ciò che merita una verifica umana. Non approvi e non rifiuti: dai spunti, il giudizio è dello staff.',
    '',
    'Cosa cercare:',
    ...CATEGORY_KEYS.map((k) => `- ${k}: ${CATEGORY_DESCRIPTIONS[k]}`),
    '',
    'Regole:',
    '- Ogni rilievo cita parole ESATTE copiate dal campo indicato (almeno una frase breve). Senza una citazione vera il rilievo non vale.',
    '- Segnala solo ciò che è davvero discutibile nel testo. Una scheda coerente ha un elenco vuoto: non inventare rilievi per riempire.',
    '- Un dettaglio solo inusuale ma possibile NON è un rilievo. Ciò che il giocatore ha scritto senza contraddirsi con altro nella scheda NON è un rilievo.',
    '- Non giudicare lo stile, la qualità della scrittura, né la moralità del personaggio: lo staff accetta anche personaggi cupi o criminali.',
    '- Ignora statistiche e punteggi: non li vedi e non li giudichi. Non fare conti su età e date: li controlla il codice.',
    '- Una scheda breve o povera di dettagli non è un rilievo: segnala solo ciò che è scritto e non torna.',
    '- "observation" dice cosa non torna, in una o due frasi. "question" è la domanda da fare al giocatore o il controllo da fare. Tono neutro, mai accusatorio.',
    '- "severity": alta = probabile errore da correggere prima di approvare; media = da chiedere al giocatore; bassa = nota facoltativa.',
    '- Italiano. Rispondi SOLO con il JSON richiesto.',
  ].join('\n');
  const user = `Scheda del personaggio:\n\n${dossier.text}\n\nSegnala i punti da verificare.`;
  return { system, user };
}

const CATEGORY_DESCRIPTIONS: Record<keyof typeof CATEGORIES, string> = {
  anacronismo: `fatti, oggetti, tecnologie, istituzioni, espressioni o eventi che non esistono nella Londra vittoriana o non esistevano ancora (o già più) nell'anno di gioco`,
  incoerenza: 'parti della scheda che si contraddicono fra loro (luoghi, parenti, date, fatti, carattere)',
  occupazione: `l'occupazione non è spiegata dalla storia, o la storia la contraddice (formazione, anni di esperienza, come ci è arrivato)`,
  estrazione: 'titolo di studio, ceto, ricchezza o relazioni che non quadrano con le origini descritte',
  verosimiglianza: 'imprese, relazioni o poteri fuori misura per una persona comune dell’epoca (parenti illustri, imprese impossibili, tratti soprannaturali non giustificati)',
  luoghi: 'luoghi, quartieri, istituzioni o usanze descritti in modo incompatibile con Londra o con la storia reale',
};
