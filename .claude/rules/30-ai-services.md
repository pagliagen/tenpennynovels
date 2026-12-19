# 30 — bot-service (`bot-service/`)

Banco di prova **locale e indipendente** per bot di chat con un LLM (Ollama). Sito su `http://127.0.0.1:8790` (tab Chat, Bot, Storico, Luoghi, Personaggi, Giornale, Lore, Agenti, Stato). Descrizione, avvio e sicurezza: `bot-service/README.md`.

**Il bot online non esiste.** Il vecchio disegno (ai-gateway, push dal backend, token per evento, `/bot-api`) è stato abbandonato il 2026-12-19 e `ai-gateway/` cancellato. In produzione `ENABLE_BOT_CHAT=false` e `ENABLE_BOT_CHARACTERS=false` (verificato il 2026-12-19; la vecchia nota «attiva dal 2026-10-25» era falsa), 0 personaggi bot nel DB. Restano nel `.env.production` `AI_GATEWAY_URL/SECRET`, `BOT_SERVICE_SECRET`, `BOT_REPLY_BASE_URL`: inerti, da togliere.

## Regole

- **Il servizio non conosce il gioco e il gioco non è impattato dal servizio.** Niente URL, token, import o codice condiviso. L'**unico** punto di contatto è il bottone «Aggiorna dalla sorgente» (`src/sync/`): legge da un Mongo **locale** (`SOURCE_MONGODB_URI`, solo `find` con proiezione e `maxTimeMS`, host non locali rifiutati) e **copia** nel DB proprio `botservice`. Nel resto del codice e nella UI non compaiono né «gioco» né la sorgente.
- **Il sync è default-deny e calcola gli embedding PRIMA di scrivere** (un errore lascia la copia intatta): luoghi `settings.visible === true` e non privati; personaggi `approved` con whitelist di campi (mai `age`, background, location corrente); documenti `ambientazione` pubblici, non bozza, visibili, non eliminati; sezioni scartate se brevi (<80 caratteri), se `stripGameMeta` ne toglie metà o se **titolo/intestazione** nominano il gioco («PvE e PvP», «Campagna e ritmo di gioco»: uno stesso chunk rompeva il personaggio).
- **Seam `World`** (`src/world/world.ts`: aspetto, ambiente, tag, conoscenza): oggi `LocalWorld` sulla copia. La pipeline (`src/bot/`) parla solo con `World`.
- **Solo locale.** Loopback, Host verificato, Origin e `application/json` per le scritture, CSP `default-src 'none'`, `textContent` mai `innerHTML`, `assertLocalMongoUri`. Unica uscita in rete: Open-Meteo, spegnibile dal tab Agenti.
- **Da tenere allineato a mano** col gioco: `src/world/tags.ts` (registro tag delle location) e `src/sync/gameMeta.ts`.
- **`LORE_MIN_COSINE` = 0.5**, misurata con bge-m3 (`npm run lore:eval`, 20+20 domande): pertinenti 0.412–0.678, fuori tema 0.311–0.482, i gruppi si sovrappongono; perde 2/20 pertinenti, margine 0.018, **in-sample**. Dipende da modello e documenti: cambiandoli si rifà.
- **Colori solo della landing**, in esadecimale nel CSS; l'utente è daltonico: mai solo colore (simbolo + parola).
- **I numeri non arrivano al modello.** Big Five, PAD e rapporti vivono nel codice e `psyche/describe.ts` li traduce in frasi; l'AI **classifica** (eventi da elenco chiuso, `psyche/appraise.ts`) e il codice limita (`psyche/dynamics.ts`). Negli help degli eventi dire **chi dà a chi** e cosa NON vale.
- **L'aspetto lo giudica il modello, ma con un guinzaglio** (`psyche/impression.ts`): `appearsLike` è una frase, non parole chiave. Il modello sceglie da un elenco numerato e ogni categoria vale solo se **cita una frase che compare davvero** nella descrizione (come `validateIntroducedName`); nel dubbio niente; fallimento = nessuna categoria. Il giudizio si calcola una volta per (aspetto, categorie, modello) e si riusa (`ImpressionCache`). Un falso positivo sposta fiducia e sospetto verso un innocente: la citazione vera non basta contro una lettura sbagliata («dritto come un soldato, ma veste da impiegato» dava «militare» 3/3 prima della regola «un paragone o un ma non basta»). Misura: `npm run impression:eval`, **in-sample** (la regola è stata scritta guardando proprio quel caso). Genere e fascia d'età restano confronti deterministici.
- **L'appraisal gira PRIMA della risposta, la chiusura dopo**, nello stesso job (coda a concurrency 1): chi si presenta è chiamato per nome subito. Il nome entra solo se compare davvero nel testo (`validateIntroducedName`).
- **L'umore cambia il modo, mai il se.** Niente violenza fisica sull'altro (regola 10 del prompt). Negli esempi dei prompt **niente nomi propri**; i divieti non entrano nel `knownText` del controllo sui nomi.
- **Luoghi e notizie entrano nel prompt solo su richiesta** (`needsLore` / tag): un 12B li ripeterebbe a ogni battuta. Il meteo idem.
- **Ollama:** modelli a ragionamento con `think: false`, il client riprova senza il parametro se rifiutato. Il tempo per risposta non è un vincolo (misurato: 20-30 s a battuta con gemma4:12b).
- **Test:** `cd bot-service && npm test` (112, senza Ollama né Mongo). Prova reale: tab Chat.

## Codice del gioco ora inerte (NON toccare senza richiesta)

`unified-backend`: `core/ai/AiGatewayClient`, `features/botChat` (forwarder, `/bot-api`), `features/botAdmin` e relativi flag. Senza gateway sono fail-closed (503 + avviso). Rimuoverli è una decisione dell'utente.

## Incidenti reali

- **2026-12-19, lore che parla del gioco** — nel sync due sezioni («Campagna e ritmo di gioco», «PvE e PvP») passavano il filtro. Fix: scarto per titolo/intestazione e termini `PvP`/`PG`/`Ten Penny Novels` in `gameMeta.ts`.
- **2026-10-25, bot creato in produzione per errore** — con il tab «Bot» attivo online «Crea bot» scrisse nel DB di produzione, perché gli id delle location sono uguali in tutti gli ambienti. Una parte dell'errore era stata dedurre l'assenza di un dato da un conteggio indiretto: **leggere il dato, non dedurlo**. Superato dalla rimozione del collegamento.
- **2026-10-17/25 (prompt)** — nome copiato dall'esempio («guarda John»), umore saturo (dominanza a 1,0: serve la spinta verso la base), critico LLM peggiorativo con un 9B (spento di default), meteo inventato («rumore della pioggia»), mancia fantasma («offri un giro» letto come mancia), violenza sul giocatore.
- **Seeder utenti** — importare una costante da `UserSeeder.ts` ne eseguiva il `main()` e con `--force` cancellava admin e personaggi: le costanti condivise stanno in `scripts/seeders/utils/`.
