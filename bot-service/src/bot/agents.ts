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
  { id: 'draft', label: 'Bozza', purpose: 'Scrive la battuta seguendo la scaletta, con persona, umore, rapporto, meteo e conoscenza del mondo nel prompt.', model: 'chat', output: 'testo', temperature: null, maxTokens: 'maxChars / 2 + 100', file: 'bot/prompt.ts', when: 'sempre (la temperatura è quella della scheda del bot)' },
  { id: 'critique', label: 'Critico', purpose: 'Cerca problemi di contenuto nella bozza. SPENTO di default: con un 9B segnalava problemi inesistenti in 8/8 casi e la riscrittura peggiorava.', model: 'chat', output: 'JSON a schema', temperature: 0.1, maxTokens: '300', file: 'bot/pipeline/critique.ts', when: 'solo se acceso', switch: 'critique' },
  { id: 'rewrite', label: 'Riscrittura', purpose: 'Corregge la bozza secondo i problemi del critico.', model: 'chat', output: 'testo', temperature: 0.5, maxTokens: 'maxChars / 2 + 100', file: 'bot/pipeline/rewrite.ts', when: 'solo se il critico trova problemi' },
  { id: 'format', label: 'Formato', purpose: 'Riscrive nel formato giusto: azioni in terza persona tra asterischi, parole in prima. È l\'ultimo passo di generazione, così garantisce la forma finale.', model: 'chat', output: 'testo', temperature: 0.2, maxTokens: 'maxChars / 2 + 100', file: 'bot/pipeline/format.ts', when: 'sempre se attivo', switch: 'format' },
  { id: 'revise', label: 'Revisione', purpose: "Se i controlli trovano difetti, rigenera: col passo formato, oppure, se la battuta è fuori misura, riscrivendo il contenuto e poi riformattando (due chiamate).", model: 'chat', output: 'testo', temperature: 0.2, maxTokens: '420', file: 'bot/quality.ts', when: 'solo se restano difetti, fino al massimo impostato' },
  { id: 'verify', label: 'Controllo dei riscontri', purpose: 'Toglie dalla battuta le affermazioni senza una fonte nei dati del bot; non riscrive nulla.', model: 'chat', output: 'JSON a schema', temperature: 0, maxTokens: '300 + 90 a frase', file: 'bot/psyche/verify.ts', when: 'dopo ogni bozza definitiva' },
  { id: 'orphans', label: 'Frasi orfane', purpose: 'Dopo un taglio indica le frasi rimaste senza senso; il codice le toglie.', model: 'chat', output: 'JSON a schema', temperature: 0, maxTokens: '150', file: 'bot/psyche/repair.ts', when: 'solo se anche le riscritture sono bocciate e si deve tagliare' },
  { id: 'redo', label: 'Riscrittura da capo', purpose: 'Se il controllo boccia qualcosa rigenera la battuta (scaletta, bozza, formato) e la ricontrolla.', model: 'chat', output: 'testo', temperature: null, maxTokens: 'come la bozza', file: 'bot/psyche/repair.ts', when: 'dopo una bocciatura, fino a 2 volte' },
  { id: 'summary', label: 'Riassunto del rapporto', purpose: 'Aggiorna il diario di cosa è successo con questa persona (fino a 2000 caratteri); se il modello fallisce accoda lo scambio grezzo.', model: 'chat', output: 'JSON a schema', temperature: 0.2, maxTokens: '900', file: 'bot/psyche/memory.ts', when: 'dopo ogni risposta' },
  { id: 'hook', label: 'Aggancio per una domanda', purpose: 'Se ha un impegno preso con un altro giocatore, giudica solo se ciò che dice chi gli parla offre un aggancio naturale per chiedergli notizie; di chiedere decide il codice, una volta per conversazione.', model: 'chat', output: 'JSON a schema', temperature: 0, maxTokens: '40', file: 'bot/psyche/promises.ts', when: 'solo se ci sono impegni presi con altri e il giocatore non è inviso' },
  { id: 'memories', label: 'Promesse e voci', purpose: 'Registra ciò che il bot si impegna a fare, gli indizi per quelle promesse e le notizie sentite, che poi usa con chiunque (non le confidenze); vale solo ciò che è citato parola per parola.', model: 'chat', output: 'JSON a schema', temperature: 0.1, maxTokens: '600', file: 'bot/psyche/promises.ts', when: 'dopo ogni risposta' },
  { id: 'knowledge', label: 'Conoscenza del mondo', purpose: 'Quando la valutazione dice che l\'altro chiede di luoghi, storia o notizie, cerca nei dati copiati: luoghi per tag e vicinanza, notizie attive e, per il lore, la domanda diventa un vettore (modello di ricerca) confrontato per coseno con le sezioni.', model: 'embed', output: 'vettore', temperature: null, maxTokens: '—', file: 'world/localWorld.ts', when: 'solo se la domanda riguarda luoghi o mondo' },
];
