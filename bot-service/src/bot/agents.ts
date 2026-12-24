import type { PipelineOptions } from './responder';

/**
 * Gli «agenti»: ogni chiamata al modello che il servizio fa per produrre una battuta, con un compito solo ciascuna.
 * Solo descrizione (per il sito): i parametri vanno tenuti allineati a quelli veri dei file indicati in `file`.
 */
export interface AgentInfo {
  /** Nome del passo come compare nelle tracce (`ReplyDebug.steps`). */
  id: string;
  label: string;
  purpose: string;
  /** Con quale modello gira. */
  model: 'chat' | 'embed';
  output: 'testo' | 'JSON a schema' | 'vettore';
  temperature: number | null;
  /** Tetto di token generati. */
  maxTokens: string;
  file: string;
  /** Quando gira. */
  when: string;
  /** Il passo si può spegnere dalle impostazioni (opzione di `PipelineOptions`). */
  switch?: keyof PipelineOptions;
}

export const AGENTS: AgentInfo[] = [
  { id: 'impression', label: 'Impressione (aspetto)', purpose: "Riconosce quali categorie della scheda («sembra un agente di polizia») descrivono la persona, giudicando da ciò che si vede. Ogni categoria vale solo se il modello cita una frase che c'è davvero nella descrizione; nel dubbio nessuna. Si calcola una volta per persona e si riusa.", model: 'chat', output: 'JSON a schema', temperature: 0.1, maxTokens: '220', file: 'bot/psyche/impression.ts', when: 'prima messaggio con una persona (poi in cache), solo se la scheda ha categorie a parole', switch: 'impression' },
  { id: 'read', label: 'Lettura', purpose: "Classifica ciò che l'altro ha scritto, frase per frase: è la sua vita, una voce su altri o sul mondo, una richiesta a lui? è una confidenza? tocca un impegno preso con un'altra persona? Il codice decide cosa se ne fa (fatti da ricordare, voci, indizi, domanda da fare) leggendo i campi; le citazioni valgono solo se compaiono parola per parola nel messaggio.", model: 'chat', output: 'JSON a schema', temperature: 0.1, maxTokens: '700', file: 'bot/mind/read.ts', when: 'sempre, PRIMA della risposta (se fallisce non si impara nulla dal messaggio)' },
  { id: 'appraisal', label: 'Valutazione', purpose: 'Classifica cosa ha appena fatto l\'altro (insulto, gentilezza, mancia…), se si è presentato, e cosa chiede del mondo. Un\'AI classifica, il codice calcola i numeri.', model: 'chat', output: 'JSON a schema', temperature: 0.1, maxTokens: '320', file: 'bot/psyche/appraise.ts', when: 'sempre, PRIMA della risposta (se fallisce, l\'umore decade e la risposta parte lo stesso)' },
  { id: 'draft', label: 'Scrittura', purpose: 'Scrive la battuta in una chiamata sola: carattere, umore, chi ha davanti (aspetto, rapporto, forma di cortesia e genere già decisi dal codice), cosa ricorda, cosa sa e cosa ha promesso, più cinque principi. Nessuna scaletta e nessuna misura fissa: la lunghezza viene dal personaggio. Si ripete una volta se riprende frasi già dette.', model: 'chat', output: 'testo', temperature: 0.6, maxTokens: '700', file: 'bot/mind/write.ts', when: 'sempre; di nuovo a ogni correzione del giudice' },
  { id: 'judge', label: 'Giudizio', purpose: "Classifica ogni frase della battuta: cosa afferma, con quali parole di quale fonte lo regge, se riporta come vissuto ciò che è stato solo sentito dire, che forma di cortesia usa e a che genere si riferisce. Il codice segnala le frasi senza fonte, il racconto altrui in prima persona, il tu/voi/Lei diverso da quello assegnato e il genere sbagliato; fino a due riscritture con la correzione, si tiene la migliore e, in ultimo, si tolgono le frasi segnalate.", model: 'chat', output: 'JSON a schema', temperature: 0, maxTokens: '250 + 120 a frase', file: 'bot/mind/judge.ts', when: 'sempre, dopo la bozza' },
  { id: 'summary', label: 'Riassunto del rapporto', purpose: 'Aggiorna il diario di cosa è successo con questa persona (fino a 2000 caratteri); se il modello fallisce accoda lo scambio grezzo.', model: 'chat', output: 'JSON a schema', temperature: 0.2, maxTokens: '900', file: 'bot/psyche/memory.ts', when: 'dopo ogni risposta' },
  { id: 'memories', label: 'Promesse e voci', purpose: 'Riconosce gli impegni che il bot ha preso nella sua risposta (campo «impegno», non una ricerca di verbi) e registra gli indizi per le promesse e le voci che la lettura ha classificato (mai la vita di chi parla né le confidenze); poi le usa con chiunque.', model: 'chat', output: 'JSON a schema', temperature: 0.1, maxTokens: '600', file: 'bot/mind/remember.ts', when: 'dopo ogni risposta' },
  { id: 'knowledge', label: 'Conoscenza del mondo', purpose: 'Quando la valutazione dice che l\'altro chiede di luoghi, storia o notizie, cerca nei dati copiati: luoghi per tag e vicinanza, notizie attive e, per il lore, la domanda diventa un vettore (modello di ricerca) confrontato per coseno con le sezioni.', model: 'embed', output: 'vettore', temperature: null, maxTokens: '—', file: 'world/localWorld.ts', when: 'solo se la domanda riguarda luoghi o mondo' },
];
