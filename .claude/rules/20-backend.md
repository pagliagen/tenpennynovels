---
paths:
  - "services/**"
  - "scripts/**"
---

# 20 — Backend (`services/`)

Regole normative per i 3 service. Architettura completa: `docs/tecnica/backend/`.

| Service | Porta | Ruolo | PM2 | Doc |
|---|---|---|---|---|
| api-gateway | 8000 | reverse proxy, rate limit, CORS, proxy WebSocket, CDN | cluster ×2 | `docs/tecnica/backend/api-gateway.md` |
| unified-backend | 3001 | logica di business (`core/` + 17 `features/` + `modules/game|admin`), Socket.IO, CRON | fork ×1 | `docs/tecnica/backend/unified-backend.md` |
| embeddings-worker | 5001 | embedding async, Qdrant, RAG "Bibliotecario", unico client del modello (OpenRouter) | fork ×1 | `docs/tecnica/backend/embeddings-worker.md` |

**Nessun client esterno raggiunge direttamente unified-backend o embeddings-worker**: tutto passa dal gateway.

---

## Regole trasversali

**Logging**: vedi tabella in `00-critical.md` §2. `embeddings-worker` usa un logger custom, non Winston.

**`_id` e formato response**: vedi `00-critical.md` §1 e §3.

**dotenv prima di tutto**: `require('dotenv').config()` deve precedere qualsiasi import, altrimenti la config legge `undefined`.
In PM2 si usa `bootstrap.js` (carica dotenv, poi `dist/index.js`) — non puntare PM2 direttamente a `dist/index.js`.

**Path alias**: `@shared/*`, `@modules/*`, `@database/*`, `@config/*`. In produzione risolti da `module-alias` (`_moduleAliases` in `package.json`). Mai import relativi profondi per codice condiviso.

**Build**: tutti con `tsc`. Il deploy reinstalla le devDependencies prima del build (serve `tsc`) e fa `npm prune --production` dopo.

**Soft delete**: `softDeletePlugin` sposta il record in `DeletedRecord` dentro una transazione, quindi richiede un replica set: il Mongo locale è standalone e `softDelete()` risponde 500 (visto il 2026-12-02; produzione non verificata). Le note master usano un semplice `deletedAt` filtrato a mano.

**Error handling**: `errorHandler` centralizzato, montato **ultimo**, preceduto da `notFoundHandler`. Traduce ValidationError/CastError/duplicate key/JWT in messaggi italiani con codice.

**Validazione**: express-validator con middleware che aggrega gli errori per campo.

**Health**: ogni service espone `/health`. Il gateway aggrega quelli dei backend.

---

## Prima di toccare un'area, apri la sua nota

Qui ci sono solo i divieti. Il perché, i casi limite, i test e gli incidenti stanno in `docs/tecnica/backend/note/`: **la riga qui sotto non basta per modificare l'area**.

| Se tocchi | Apri |
|---|---|
| proxy, rate limit, CORS, manifest delle feature | `gateway-e-struttura.md` |
| auth, ruoli, permessi, `socket.join`, emit | `auth-permessi.md` |
| personaggio, scheda, abilità, bozze, approvazione | `personaggi.md` |
| location, mappa, testo ricco, curiosità | `location.md` |
| router admin, audit, moderazione, eliminazioni | `admin-gestionale.md` |
| ticket, categorie, notifiche | `ticket.md` |
| scene, confronti, posta, banca, rendita, giornale | `gioco.md` |
| documenti, slug, gerarchia, SEO, sitemap | `documenti.md` |
| funzioni AI, editoriale, analisi personaggi | `ai-editoriale.md` |
| embedding, Qdrant, ricerca, moderazione automatica | `embeddings-ricerca.md` |
| Bibliotecario | `bibliotecario.md` |

---

## api-gateway

- Proxy WebSocket (`/socket.io/**`) montato **prima** dei proxy HTTP; rate limiter prima dei proxy.
- Dopo l'upgrade `res` è un socket: `if (!res.headersSent && typeof res.status === 'function')` (crash 2026-03-03).
- Inoltrare `Cookie`, `Authorization`, `set-cookie`. Per l'SSE togliere `accept-encoding`. `/admin` taglia a 30 s.
- CORS solo in sviluppo (in produzione Nginx).

## Permessi e accesso

- Controller statici, niente query dirette. Ownership: `session.userId === req.user.userId`, altrimenti 403.
- I poteri elevati (`isGestore`, ruoli) valgono **solo con `playerStatus: 'approved'`**, salvo il pannello admin (eccezione voluta). Ci sono **quattro percorsi indipendenti** che li concedono: ogni fix va su tutti. Usare `hasGamePermission()`.
- `requireAdminAccess` da solo **non è un permesso**: ogni route admin vuole `requireViewPermission`. Lo verifica `routePermissions.test.ts`, eseguito in CI: un'eccezione si dichiara lì con il motivo. Aperti per scelta `corporazioni` e `housing` (funzioni da definire).
- Router admin montati su `/`: **mai `router.use(...)` senza prefisso** (test `routerMounting.test.ts`).
- Ogni `socket.join` va autorizzato. Sussurri e `master_only` a `CHAT_MASTERS_ROOM`, **mai** a `staff`.
- Emettere da un controller = `getSocketIO()`, mai `req.app.get('io')` (è `undefined`, fallisce in silenzio).
- Cercare un utente per nome/email = `identifierFilter()`. `X-Session-Id`, non `character_context`.
- Una feature spenta si salta (`skipWhenDisabled`), non risponde 404: dopo un interruttore provare una rotta di un'altra feature (incidente 2026-12-27).
- Un documento di configurazione sta in `system_configurations`; una scrittura a mano richiede `DEL` della chiave Redis.

## Dati di gioco

- Scheda: accesso da `sheet/access.ts`, dati da `buildSheetDto` (whitelist). Il background è sempre riservato. Mai affidare al frontend il nascondere un dato.
- Il nome è `Character.name` + `surname`: non reintrodurre `firstName`.
- Scrivere con `updateOne` dove l'hook di `save()` ricalcola le derivate. I permessi si derivano dallo stato, non dall'array salvato.
- Abilità: chiave = `_id` della skill, **mai il nome** (incidente 2026-12-24); base solo con `resolveSkillBase`. Seeder: upsert, mai `deleteMany`.
- Chat OFF-GAME aperta anche alle bozze; Posta ON solo agli approvati.
- Banca: niente transazioni Mongo (locale standalone), addebito atomico con `findOneAndUpdate` condizionato; la rendita non si preleva.
- Anno di gioco da `gameYearOf`, mai una costante.
- Testo ricco: sanificare **sempre** lato backend; il testo semplice è derivato dall'HTML.
- Categorie dei ticket e reparti: dal database e da `departmentAccess.ts`, mai elenchi nel codice.
- Il gestionale dice cosa succede davvero eliminando; `reason` obbligatorio per oggetti, occupazioni, classi sociali.

## Documenti

- Lettura pubblica: **default-deny** da `PUBLIC_DOCUMENT_TYPES` + `documentAccess.ts`, su tutti i canali (dettaglio, liste, ricerca, semantica, preferiti, sitemap, indici).
- Lo slug lo decide il client. L'autosave salta hook, re-embed e revalidation. `bulkWrite` non fa partire gli hook.
- Eliminare = `softDelete()`, mai un flag `deleted`.

## AI, embedding, ricerca

- Modello solo via `embeddings-worker` (`core/ai`), `data_collection: 'deny'`, mai prompt nei log. Nei prompt editoriali solo contenuti pubblici. `/generate` non ha auth: il worker resta in loopback.
- Qdrant: point id UUID (`stableUUID`, deterministico), l'`_id` vero sta nel payload, si cancella **per filtro** su `chunkId`/`documentId`.
- Cambiare modello di embedding invalida tutti i vettori **senza errori**: si passa dalla migrazione, non dai seed. Le soglie dipendono dal modello: vanno rimisurate.
- Un documento alla volta (lock Redis per `documentId`).
- Il Bibliotecario è acceso solo se `keeper_qa_enabled` è `true`: `/health` verde non basta.

**Debito tecnico**: `ChatController.ts` ~2900 righe, alto accoppiamento: testare a fondo.
