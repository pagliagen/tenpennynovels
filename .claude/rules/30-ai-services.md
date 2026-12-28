---
paths:
  - "bot-service/**"
---

# 30 — bot-service (`bot-service/`)

Banco di prova **locale e indipendente** per bot di chat con un LLM (Ollama). Sito su `http://127.0.0.1:8790` (tab Chat, Bot, Storico, Luoghi, Personaggi, Giornale, Lore, Agenti, Stato). Descrizione, avvio e sicurezza: `bot-service/README.md`.

**Il bot online non esiste.** Il vecchio disegno (ai-gateway, push dal backend, token per evento, `/bot-api`) è stato abbandonato il 2026-12-19 e `ai-gateway/` cancellato. In produzione `ENABLE_BOT_CHAT=false` e `ENABLE_BOT_CHARACTERS=false` (verificato il 2026-12-19; la vecchia nota «attiva dal 2026-10-25» era falsa), 0 personaggi bot nel DB. Il 2026-12-20 il codice del gioco legato al bot (feature `botAdmin` e `botChat`, `AiGatewayClient`, proxy `/bot-api` del gateway, tab «Bot» del gestionale, flag `bot_management_enabled`, utente `system-bot` e `BotCharacterSeeder`) è stato **rimosso**: il bot non è nel pacchetto di rilascio. Restano solo `bot-service/` e il bottone di sync. Eventuali `AI_GATEWAY_*`, `BOT_*`, `ENABLE_BOT_*` nel `.env.production` del server sono inerti: da togliere a mano.

## Prima di toccare un'area, apri la sua nota

In `bot-service/docs/`: `servizio.md` (sync, sicurezza, psiche, incidenti), `cervello.md` (pipeline, giudice, memoria), `misure.md` (modelli scelti e scartati: **leggerla prima di riprovare un modello**).

## Divieti

- Il servizio non conosce il gioco: niente URL, token, import o codice condiviso. Unico contatto il sync, in sola lettura da un Mongo **locale**, default-deny, embedding calcolati prima di scrivere.
- Sito e dati solo locali (loopback, Host/Origin verificati, CSP, `textContent` mai `innerHTML`). Escono in rete solo Open-Meteo e OpenRouter (`data_collection: 'deny'`, mai prompt nei log); embedding su Ollama.
- Allineare a mano `src/world/tags.ts` e `src/sync/gameMeta.ts`. La pipeline parla solo con `World`.
- I numeri (Big Five, PAD, rapporti) non arrivano al modello. L'AI classifica, il codice limita.
- **Nessun difetto visto dal vivo si corregge senza prima un caso** in `src/bot/eval/cases.json`; nessuna parola o eccezione in prompt o codice senza un caso. I casi `holdout` non si guardano mentre si tara.
- Un giudizio che non arriva non è «nessun problema». Niente informazioni senza riscontro.
- L'umore cambia il modo, mai il se: niente violenza sull'altro. Niente nomi propri negli esempi dei prompt.
- Modelli: non si scelgono a occhio (`npm run brain:eval`, almeno 3 run prima di credere a un miglioramento). Cambiare modello di embedding o documenti = rimisurare `LORE_MIN_COSINE`.
- Colori in esadecimale, mai solo colore (utente daltonico).
- Test: `cd bot-service && npm test`; `npm run brain:eval` richiede il modello.
