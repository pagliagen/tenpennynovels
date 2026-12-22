# bot-service

Banco di prova **locale e indipendente** per bot di chat con un LLM locale (Ollama). Un sito su `http://127.0.0.1:8790` per creare bot, parlarci, rileggere lo storico e vedere, per ogni battuta, come è stata prodotta.

**Non conosce il gioco.** Non ha URL, token né codice del gioco; il gioco non lo chiama e non ne è toccato. L'unico contatto è il bottone **«Aggiorna dalla sorgente»**: legge da un Mongo locale (sola lettura, solo `find`) e **copia** luoghi, personaggi pubblici, notizie e lore nel database proprio `botservice`. Tutto il resto lavora su quella copia. Se la sorgente non è configurata il sito funziona lo stesso con l'ultima copia.

## Avvio

```bash
nvm use && cd bot-service && npm install
cp .env.example .env        # poi compila MONGODB_URI (e, per copiare i dati, SOURCE_MONGODB_URI)
npm run dev                 # http://127.0.0.1:8790
npm test                    # 112 test, nessuno richiede Ollama né Mongo
```

Servono Ollama con il modello di chat (`gemma4:12b`) e di ricerca (`bge-m3`, 1024 dimensioni), e un Mongo **locale**: un indirizzo non locale è rifiutato all'avvio, sorgente compresa.

## Il sito

| Tab | Cosa fa |
|---|---|
| Chat | scegli bot e chi sei (un personaggio copiato o un ospite col nome libero), scrivi, meteo forzabile; sotto ogni battuta «Come l'ha prodotta» |
| Bot | crea/modifica (da una scheda di esempio), memoria (umore e rapporti), azzera, elimina |
| Storico | tutte le conversazioni, filtro per bot, trascritto con le tracce |
| Luoghi, Personaggi, Giornale, Lore | ciò che è stato copiato, in sola lettura (il lore senza i vettori) |
| Agenti | i passi della pipeline, modello, parametri, tempi MISURATI sulle battute reali; scelta del modello e interruttori |
| Stato | servizi, conteggi, esito dell'ultimo aggiornamento |

Solo colori della landing, in esadecimale nel CSS; mai solo colore: sempre simbolo + parola.

## Come nasce una battuta

`impression` (se la scheda ha categorie d'aspetto a parole, il modello riconosce quali valgono per chi ha davanti; solo se cita una frase che c'è davvero nella descrizione; una volta per persona, poi in cache) → `appraisal` (classifica cosa ha fatto l'altro: eventi da elenco chiuso, nome detto, cosa chiede del mondo) → aggiorna umore e rapporto → `plan` → `draft` → (`critique`, spento) → `format` → controlli deterministici (`quality.ts`) con fino a 2 `revise` → chiusura (conteggio e, ogni 3 scambi, riassunto). I numeri (Big Five, PAD, rapporti) non arrivano al modello: `psyche/describe.ts` li traduce in frasi. Codice in `src/bot/`, catalogo in `src/bot/agents.ts`.

Le categorie d'aspetto della scheda sono frasi («sembra un agente di polizia»), non parole chiave: `attitudes[].match.appearsLike`. Genere e fascia d'età restano confronti deterministici. Misura dello step: `npm run impression:eval` (5 personaggi reali, 4 negativi ambigui, 3 controlli positivi, 3 prove ciascuno).

Lunghezza delle battute: `minChars`/`maxChars` nella scheda (default 800-1000). Il modello non conta bene i caratteri, quindi il codice controlla (±10%) e rivede: circa un minuto a battuta. Misura: `npm run length:eval`.

Memoria come una giocata umana: ciò che il bot impara con un personaggio lo usa con tutti. Riassunto del rapporto a ogni battuta, promesse e indizi (`bot_promises`), voci sentite (`bot_heard`, con la scheda `shareTrust` come soglia di fiducia per riferirle). Una promessa la accetta il personaggio, non il codice. Se ne ha una fatta ad altri e chi gli parla offre un aggancio (un passo `hook` lo giudica) chiede una volta, senza dire per chi.

Niente informazioni senza riscontro: dopo la battuta un passo classifica ogni frase, il codice controlla che la fonte esista nei dati e toglie il resto; una battuta bocciata si riscrive da capo (max 2 volte). Costa tempo: da 50 s a oltre 200 s a battuta, secondo quante riscritture servono.

Il mondo entra da un'unica interfaccia, `World` (`src/world/world.ts`), implementata da `LocalWorld` sulla copia. Luoghi e notizie entrano nel prompt solo quando l'altro ne chiede.

## Sicurezza

Solo loopback, Host verificato (DNS rebinding), Origin e `Content-Type: application/json` per le scritture, file statici da whitelist, CSP `default-src 'none'`, mai `innerHTML`. Il sync è **default-deny**: luoghi `visible` e non privati, personaggi `approved` con whitelist di campi, solo documenti `ambientazione` pubblici; le frasi che parlano del gioco (`sync/gameMeta.ts`) e le sezioni che lo nominano nel titolo sono scartate.

## Da tenere allineato a mano (nessun codice condiviso col gioco)

- `src/world/tags.ts` ↔ registro dei tag delle location del gioco.
- `src/sync/gameMeta.ts` ↔ i modi in cui il lore parla del gioco.
- `LORE_MIN_COSINE` (0.5) è tarata su bge-m3 con `npm run lore:eval` (20 pertinenti + 20 fuori tema, in-sample, margine 0.018): cambiando modello o documenti si rifà.

## Non portato dalla versione precedente

Il designer di bot da descrizione (`designer.ts`), il collegamento al gioco (gateway, token, `/bot-api`) e le schede su file con `mapping.json`. Il codice della versione precedente è nella storia di git (ultimo commit prima del 2026-12-19, cartella `bot-service/`).
