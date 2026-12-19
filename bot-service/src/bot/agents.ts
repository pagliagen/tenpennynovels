import type { PipelineOptions } from './pipeline';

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
  { id: 'appraisal', label: 'Valutazione', purpose: 'Classifica cosa ha appena fatto l\'altro (insulto, gentilezza, mancia…), se si è presentato, quali fatti ha detto e cosa chiede del mondo. Un\'AI classifica, il codice calcola i numeri.', model: 'chat', output: 'JSON a schema', temperature: 0.1, maxTokens: '320', file: 'bot/psyche/appraise.ts', when: 'sempre, PRIMA della risposta (se fallisce, l\'umore decade e la risposta parte lo stesso)' },
  { id: 'plan', label: 'Scaletta', purpose: 'Decide cosa dire o fare, in 1-3 punti. Serve al contenuto, non alla forma.', model: 'chat', output: 'JSON a schema', temperature: 0.4, maxTokens: '300', file: 'bot/pipeline/plan.ts', when: 'sempre se attivo', switch: 'plan' },
  { id: 'draft', label: 'Bozza', purpose: 'Scrive la battuta seguendo la scaletta, con persona, umore, rapporto, meteo e conoscenza del mondo nel prompt.', model: 'chat', output: 'testo', temperature: null, maxTokens: 'targetWords × 4 (min 200)', file: 'bot/prompt.ts', when: 'sempre (la temperatura è quella della scheda del bot)' },
  { id: 'critique', label: 'Critico', purpose: 'Cerca problemi di contenuto nella bozza. SPENTO di default: con un 9B segnalava problemi inesistenti in 8/8 casi e la riscrittura peggiorava.', model: 'chat', output: 'JSON a schema', temperature: 0.1, maxTokens: '300', file: 'bot/pipeline/critique.ts', when: 'solo se acceso', switch: 'critique' },
  { id: 'rewrite', label: 'Riscrittura', purpose: 'Corregge la bozza secondo i problemi del critico.', model: 'chat', output: 'testo', temperature: 0.5, maxTokens: 'targetWords × 4 (min 200)', file: 'bot/pipeline/rewrite.ts', when: 'solo se il critico trova problemi' },
  { id: 'format', label: 'Formato', purpose: 'Riscrive nel formato giusto: azioni in terza persona tra asterischi, parole in prima. È l\'ultimo passo di generazione, così garantisce la forma finale.', model: 'chat', output: 'testo', temperature: 0.2, maxTokens: '420', file: 'bot/pipeline/format.ts', when: 'sempre se attivo', switch: 'format' },
  { id: 'revise', label: 'Revisione', purpose: 'Se i controlli deterministici trovano difetti (ripetizioni, azioni in prima persona, nomi inventati, meteo non presente), rilancia il formato indicando il difetto.', model: 'chat', output: 'testo', temperature: 0.2, maxTokens: '420', file: 'bot/quality.ts', when: 'solo se restano difetti, fino al massimo impostato' },
  { id: 'summary', label: 'Riassunto del rapporto', purpose: 'Ogni 3 scambi riassume cosa il bot sa dell\'altro.', model: 'chat', output: 'JSON a schema', temperature: 0.2, maxTokens: '200', file: 'bot/psyche/memory.ts', when: 'dopo la risposta, ogni 3 scambi' },
  { id: 'knowledge', label: 'Conoscenza del mondo', purpose: 'Quando la valutazione dice che l\'altro chiede di luoghi, storia o notizie, cerca nei dati copiati: luoghi per tag e vicinanza, notizie attive e, per il lore, la domanda diventa un vettore (modello di ricerca) confrontato per coseno con le sezioni.', model: 'embed', output: 'vettore', temperature: null, maxTokens: '—', file: 'world/localWorld.ts', when: 'solo se la domanda riguarda luoghi o mondo' },
];
