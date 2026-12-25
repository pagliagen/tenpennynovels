# bot-service

Banco di prova **locale e indipendente** per bot di chat con un LLM (Ollama in locale o OpenRouter). Un sito su `http://127.0.0.1:8790` per creare bot, parlarci, rileggere lo storico e vedere, per ogni battuta, come è stata prodotta.

**Non conosce il gioco.** Non ha URL, token né codice del gioco; il gioco non lo chiama e non ne è toccato. L'unico contatto è il bottone **«Aggiorna dalla sorgente»**: legge da un Mongo locale (sola lettura, solo `find`) e **copia** luoghi, personaggi pubblici, notizie e lore nel database proprio `botservice`. Tutto il resto lavora su quella copia. Se la sorgente non è configurata il sito funziona lo stesso con l'ultima copia.

## Avvio

```bash
nvm use && cd bot-service && npm install
cp .env.example .env        # poi compila MONGODB_URI (e, per copiare i dati, SOURCE_MONGODB_URI)
npm run dev                 # http://127.0.0.1:8790
npm test                    # 126 test, nessuno richiede Ollama né Mongo
npm run brain:eval          # 97 casi fissi sul «cervello» (serve Ollama, non Mongo)
```

Servono Ollama con il modello di ricerca (`bge-m3`, 1024 dimensioni) e, per la chat, o Ollama (`gemma4:12b`) o OpenRouter (`LLM_PROVIDER=openrouter` + `OPENROUTER_API_KEY` in `.env`, modello `google/gemma-4-26b-a4b-it`, con un modello per passo in `OPENROUTER_STEP_MODELS`: i prompt escono verso il fornitore), e un Mongo **locale**: un indirizzo non locale è rifiutato all'avvio, sorgente compresa.

## Il sito

| Tab | Cosa fa |
|---|---|
| Chat | scegli bot e chi sei (un personaggio copiato o un ospite col nome libero), scrivi, meteo forzabile; sotto ogni battuta «Come l'ha prodotta» |
| Bot | crea/modifica (da una scheda di esempio), memoria (umore e rapporti), azzera, elimina |
| Storico | tutte le conversazioni, filtro per bot, trascritto con le tracce |
| Luoghi, Personaggi, Giornale, Lore | ciò che è stato copiato, in sola lettura (il lore senza i vettori) |
| Agenti | i passi (le chiamate al modello), modello, parametri, tempi MISURATI sulle battute reali; scelta del modello e interruttori |
| Stato | servizi, conteggi, esito dell'ultimo aggiornamento |

Solo colori della landing, in esadecimale nel CSS; mai solo colore: sempre simbolo + parola.

## Come nasce una battuta

Il personaggio risponde in base a: il suo **carattere**, l'**aspetto** di chi ha davanti, lo **stato emotivo** che quella persona gli provoca, lo **storico** con lei e ciò che **sa** del mondo. Il modello fa tre mestieri, tutti con schema fisso; tutto il resto lo decide il codice sui campi, **non** con elenchi di parole (`src/bot/mind/`).

1. **Leggi** (`read.ts`): il modello classifica ciò che l'altro ha scritto, frase per frase: è la sua vita (`self`), una terza persona (`other`), un fatto del mondo (`world`) o una richiesta a lui (`request`)? è una confidenza? tocca un impegno preso con un altro? Le citazioni valgono solo se compaiono parola per parola nel messaggio. Insieme a `appraisal` (eventi, nome detto, cosa chiede del mondo) e a `impression` (categorie d'aspetto, una volta per persona) cambia umore e rapporto PRIMA di rispondere.
2. **Scrivi** (`write.ts`): una chiamata, con la scheda del momento (carattere, umore, chi hai davanti con la forma di cortesia e il genere già decisi dal codice, cosa ricordi, cosa sai, cosa hai promesso) e cinque principi. Niente scaletta, niente formato in un passo a parte, **nessuna misura di lunghezza**: viene dal personaggio (un laconico è breve). Se riprende frasi già dette si riscrive una volta (`repeat.ts`, trigrammi).
3. **Giudica** (`judge.ts`): il modello classifica ogni frase della battuta (cosa afferma, con quali parole copiate da quale fonte lo regge, se riporta come vissuto ciò che ha solo sentito, che forma di cortesia usa, a che genere si riferisce); il codice segnala le frasi senza fonte, il racconto altrui in prima persona, il tu/voi/Lei diverso da quello assegnato e il genere sbagliato. Fino a 2 riscritture con una correzione che dice cosa non va, si tiene la migliore e, in ultimo, si tolgono le frasi segnalate (meglio breve che falso). Un giudizio che non arriva non vale «nessun problema»: si riprova, poi si segnala (`non-giudicata`).
4. **Ricorda** (`remember.ts`, `learn.ts`): impegni presi dal bot (campo `kind`, non una ricerca di verbi), voci e indizi dalla lettura, riassunto del rapporto (≤2000 caratteri). Ciò che impara con un personaggio lo usa con tutti, con `shareTrust` come soglia di fiducia; la vita di chi parla e le confidenze non diventano mai voci.

Il registro (`tu`/`voi`/`Lei`) lo decide il codice una volta (`address.ts`): rapporto già salvato → campo `address` della scheda del bot → aspetto (bambini e giovani: tu; adulti sconosciuti: Lei) e lo salva in `relations.address`. I numeri (Big Five, PAD, rapporti) non arrivano al modello: `psyche/describe.ts` li traduce in frasi.

`minChars`/`maxChars` restano nella scheda dei bot già salvati ma **non vengono più usati**.

Le categorie d'aspetto della scheda sono frasi («sembra un agente di polizia»), non parole chiave: `attitudes[].match.appearsLike`. Misura dello step: `npm run impression:eval`.

**Il metro** (`src/bot/eval/cases.json`, `npm run brain:eval`): 97 casi presi dalla campagna di prove e da altri personaggi (fondatezza, lettura, registro e genere), con asserzioni su campi strutturati e mai su regex del testo; una parte (`holdout`) non si guarda quando si tara. **Regola:** nessun difetto visto dal vivo si corregge senza prima un caso che lo mostri, e nessuna eccezione o parola entra nel prompt o nel codice senza un caso che la richieda.

Il mondo entra da un'unica interfaccia, `World` (`src/world/world.ts`), implementata da `LocalWorld` sulla copia. Luoghi e notizie entrano nel prompt solo quando l'altro ne chiede.

## Sicurezza

Solo loopback, Host verificato (DNS rebinding), Origin e `Content-Type: application/json` per le scritture, file statici da whitelist, CSP `default-src 'none'`, mai `innerHTML`. Il sync è **default-deny**: luoghi `visible` e non privati, personaggi `approved` con whitelist di campi, solo documenti `ambientazione` pubblici; le frasi che parlano del gioco (`sync/gameMeta.ts`) e le sezioni che lo nominano nel titolo sono scartate.

## Da tenere allineato a mano (nessun codice condiviso col gioco)

- `src/world/tags.ts` ↔ registro dei tag delle location del gioco.
- `src/sync/gameMeta.ts` ↔ i modi in cui il lore parla del gioco.
- `LORE_MIN_COSINE` (0.5) è tarata su bge-m3 con `npm run lore:eval` (20 pertinenti + 20 fuori tema, in-sample, margine 0.018): cambiando modello o documenti si rifà.

## Non portato dalla versione precedente

Il designer di bot da descrizione (`designer.ts`), il collegamento al gioco (gateway, token, `/bot-api`) e le schede su file con `mapping.json`. Il codice della versione precedente è nella storia di git (ultimo commit prima del 2026-12-19, cartella `bot-service/`).
