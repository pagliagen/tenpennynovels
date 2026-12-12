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

## api-gateway (8000)

**Ordine di montaggio — critico**: il proxy WebSocket (`/socket.io/**`) va montato **prima** dei proxy HTTP, altrimenti questi intercettano l'upgrade e la connessione fallisce. I rate limiter vanno **prima** dei proxy.

**`res.status` dopo l'upgrade WebSocket**: dopo l'upgrade `res` è un socket TCP e **non ha** `.status()`. Negli error handler:

```typescript
if (!res.headersSent && typeof res.status === 'function') { res.status(502).json(...); }
```

**Incidente 2026-03-03** — l'error handler del proxy Socket.IO chiamava `res.status(502)` e crashava a ogni errore di upgrade. Fix: il controllo sopra.

**Timeout** (`services/api-gateway/src/config.ts`, `config.proxy`): 30s per i proxy REST (`defaultTimeout`), 120s per `/documents` (ricerca semantica lenta, `documentsTimeout`), 60s per WebSocket (`socketTimeout`). Erano 10s e facevano fallire richieste legittime (2026-03-03).

**Rate limit**: doppio limite per `/documents` — 30 req/min non autenticati, 120 req/min autenticati (chiave = token, non IP, così i tab non si rubano quota). Disattivati in sviluppo. Bypass per le build Next.js via header secret.

**Proxy**: inoltrare `Cookie` e `Authorization` in ingresso e `set-cookie` in uscita, altrimenti l'auth si rompe.

**SSE**: per la ricerca semantica va rimosso `accept-encoding`, la compressione rompe lo stream.

**`POST /csp-report`**: raccoglie le segnalazioni CSP dei quattro siti (vedi `10-frontend.md`). È l'unica rotta anonima che scrive nei log: limite 30/min per IP, corpo ≤ 16 kb letto grezzo, campi troncati, sempre 204 (anche su corpo illeggibile).

**CORS**: attivo solo in sviluppo con whitelist; in produzione lo gestisce Nginx. Header necessari: `X-Session-Id`, `X-Tenpenny-Documents-Build`.

---

## unified-backend (3001)

**Struttura**: `core/` (dominio condiviso: `core/auth`, `character`, `chat`, `location`, `features`, `extensions`, `ai`), `features/` (17 feature, ciascuna con `manifest.ts` e `api.ts` pubblico: forum, tickets, documenti, economia, bot, editorial…) e `modules/game` + `modules/admin`. `app.ts` monta `/auth`, `/game`, `/admin`; le feature si montano da `bootstrapFeatures()` secondo il manifest. Le vecchie «6 moduli» (`modules/auth|documents|forum|tickets`) non esistono più; il codice è la fonte di verità, `docs/tecnica/backend/unified-backend.md` ne riporta la mappa.

**Controller statici**, logica di business nei service. I controller non fanno query dirette.

**Doppio livello di autenticazione**:

1. **Utente** — JWT in cookie HttpOnly `auth_token` (exp 24h, `sameSite: strict`, `secure` in prod)
2. **Personaggio** — `sessionId` opaco (UUID v4) in Redis via `SessionStore`, passato come header `X-Session-Id`

Catena middleware: `authenticateUser()` → `authenticateCharacter()` → `requireGameplayRole([...])` / `requireAdmin([...])`.

**Validazione di ownership obbligatoria**: `session.userId === req.user.userId`, altrimenti 403. Difesa in profondità: il possesso del `sessionId` non basta.

**I poteri elevati valgono solo su un personaggio `playerStatus: 'approved'`.** Vale sia per `isGestore` sia per i `gameplayRoles` master/moderatore: un personaggio draft/pending va trattato come un giocatore normale. `StatusRestrictions` in `config/permissions/game.ts` **non** è la sede giusta per farlo rispettare (elenca permessi bloccati uno per uno e non conteneva i `game:admin:*`).

**Ci sono quattro percorsi indipendenti che concedono poteri di ruolo, non uno.** Ogni fix va applicato a tutti, o resta un buco:

| Percorso | Dove | Stato |
|---|---|---|
| `hasGamePermission()` / `resolveEffectiveRoles()` | `config/permissions/game.ts` | filtra per stato ✅ |
| `hasAdminPermission()` | `config/permissions/admin.ts` | bypass `isGestore` **non** filtrato per stato ⚠️ |
| `requireGameplayRoles()` / `requireGameplayRole()` | `modules/game/middleware/auth.ts`, `core/auth/middleware/auth.ts` | filtra da 2026-08-22 (`requireApproved`, default `true`) |
| room Socket.IO all'handshake (`resolveLiveRooms()`) | `core/chat/liveRooms.ts`, `modules/game/websocket/index.ts` | filtra da 2026-11-15 |

**Eccezione voluta (2026-11-10): nel pannello admin `isGestore` vince anche su un personaggio non approvato** (`modules/admin/middleware/adminAuth.ts`, `requireAdminAccess`). L'admin di produzione (`System Administrator`) è in `draft` e senza questo eliminava documenti con 403 `documents.delete` (aveva solo i permessi del ruolo master). Il gioco (`hasGamePermission`, `requireGameplayRole`) continua a richiedere `approved`. Rischio accettato: un PG draft con `isGestore: true` ha tutto il pannello.

Per un check di ruolo preferire **`hasGamePermission()`**: risolve già stato, override e bypass gestore in un punto solo.

**Incidente 2026-08-19** — `/auth/session` restituiva tutti i `game:admin:*` a un PG in bozza con `gameplayRoles: ['master']`. Due bypass distinti nello stesso file, entrambi valutati **prima** dello stato: `if (isGestore) return ...` e i permessi di ruolo mai filtrati per stato. Il primo era già stato corretto in #59, il secondo no.
**Incidente 2026-08-22** — stessa classe, terzo percorso mai toccato dai fix precedenti: `requireGameplayRoles()` non guardava `playerStatus`, e la variante `core` valutava `if (isGestore) next()` prima dello stato. Raggio reale nullo (unici usi: `['player']`), ma il commento di `onGameMessages.ts` dichiarava «BLOCKED for DRAFT characters» ed era **falso** — né middleware né `OnGameMessageController` controllavano nulla. Fix: parametro `requireApproved` con default `true`; `offGameMessages.ts` ammette i draft di proposito e fa opt-out esplicito.

**Scheda personaggio: accesso e dati da un solo punto.** `core/character/sheet/access.ts` (`isSheetMaster` = solo `approved` + permesso di lettura privata; `sheetCapabilities` = matrice proprietario/altro/master) e `sheet/dto.ts` (`buildSheetDto`, whitelist per ruolo: un campo nuovo di `Character` non arriva a nessuno finché non lo si elenca). Tutti i controller della scheda (sheet, update, avatar, note, diario, progressione, inventario, scene, skill) usano `isSheetMaster`. Il background è sempre riservato: `fieldVisibility` non può renderlo pubblico. Test: `npx tsx --test src/core/character/sheet/__tests__/sheetAccess.test.ts`.
**Incidente 2026-12-02** (trovato in revisione, nessun abuso noto) — `?view=sheet` inviava a chiunque `character.background` (segreti compresi), `reviewHistory`, abilità ed equipaggiamento: il frontend li nascondeva soltanto. Gli stessi controller concedevano poteri master a personaggi non approvati, e la trascrizione di una `GamingSession` si leggeva senza avervi partecipato.
**Il nome del personaggio è `Character.name`** (quello con cui si accede), non modificabile da wizard né da scheda, master compreso; ovunque si mostra `name` + `surname`. Il campo `firstName` (nome RP scelto nel wizard) è stato rimosso il 2026-12-02 perché la scheda diceva «Clara Feldon» e i presenti «Tibbi Feldon»: non reintrodurlo. Nei documenti vecchi esiste ancora ed è in `NEVER_PUBLIC_FIELDS`.
**Cosa vede un altro giocatore**: solo i campi di `PUBLIC_SHEET_FIELDS` più background pubblico e abito indossato. `characterType` è riservato (rivelerebbe PNG e personaggi del master) e `currentLocation` non esce da `GET /characters/:id` né da `/characters/directory` (mandava l'id anche di location private). «Passa oggetto» vale solo fra personaggi approvati: `transferItem` rifiuta una sorgente non approvata (403 `CHARACTER_NOT_APPROVED`, salvo master), perché fino al 2026-12-02 una bozza poteva travasare oggetti a un personaggio in gioco.
**Guardaroba** (`CharacterWardrobeController`, proprietario o master): `Character.wardrobe[]` + `activeOutfitId`, massimo 12; agli estranei il DTO manda solo l'abito indossato. Foto solo da upload (un URL esterno esporrebbe l'IP di chi guarda), sulla CDN pubblica: chi ha l'URL la vede anche dopo che l'abito è stato tolto, finché non lo si elimina.
**Immagini del personaggio**: `avatar` (miniatura) e `profileImage` (ritratto grande, 340×455) sono separati; `POST /game/characters/:id/avatar` richiede `?slot=avatar|profileImage|png` (`sheet/imageSlots.ts`), senza default. **Incidente 2026-12-04** (trovato leggendo il codice) — il form dei PNG fittizi caricava sullo stesso endpoint, che assegnava sempre la foto al personaggio vero, sovrascrivendone entrambe le immagini.
**Correzioni del master dalla scheda**: `core/character/sheet/masterEdit.ts` (zod, un blocco per volta; stringa vuota = cancella) + `CharacterSheetMasterController` (`/characters/:id/sheet/*`) e `PATCH /characters/:id/inventory/:rowId`. Si scrive con `updateOne`, non `save()`: l'hook ricalcola le derivate e azzererebbe la SAN a POT. I PV veri sono in `combat` (li scrivono i confronti). `sheetOverrides` (esperienza, contatti) vale solo per la scheda: bonus delle skill e mercato continuano a usare l'occupazione del catalogo.
**Residuo noto:** `ChatController`, `LocationController`, `OnGameMessageController` e `FinancialController` hanno ancora il check inline senza stato (fuori dalla scheda, da verificare).

**Slot delle esperienze pregresse** (`features/occupazioni/utils/occupationSlots.ts`, speculare in `apps/game/src/lib/utils/occupationSlots.ts`): fisso, elenco a scelta o sottogruppo (`group`, opzioni da `Skill.category`). La scelta sta in `Character.selectedAlternativeSkills` (indice slot → skillId); solo fisse e scelte sono «di professione», mai la stessa abilità in due slot. **All'invio il server ricalcola** `base`, `requiredBonus` e `occupationBonus`: del client restano solo i `manualPoints` (prima si potevano inviare punti arbitrari). Il seeder fa upsert per nome: **non tornare a `deleteMany`**, `Character.occupation` e `Item.requirements.occupations` puntano agli `_id`.

**Base delle abilità: si interpreta solo con `resolveSkillBase`** (`core/character/sheet/baseValue.ts`, speculare in `wizardStore.resolveSkillBaseValue`): numero, `VALUE:XX`, `FORMULA:STAT[/N]` (Schivare `FORMULA:DEX/2`). Tetto di creazione unico 85, bonus professione incluso. Su un DB popolato regole e basi si aggiornano con `update:*:skill-rules`, mai col seed skill `--force`. **Fino al 2026-12-05** c'erano quattro copie e due leggevano `stats.dex` (inesistente): dopo la creazione Schivare e Lingua Madre mai salvate valevano 0.

**Chat OFF-GAME: i draft possono usarle, senza vincoli di stato.** Servono proprio a chiedere informazioni (regolamento, creazione del personaggio) e `StatusRestrictions` non blocca nessun `offgame-chat:*`. Non aggiungere controlli su `playerStatus` in `OffGameChatController`. **Incidente 2026-10-17** — un controllo "DRAFT solo con APPROVATI" (`DRAFT_CHAT_RESTRICTION`, 2026-03-14) in `createChat` e `sendMessage`: in `sendMessage` il filtro girava su `chat.participants`, che include il mittente, quindi un draft non poteva **mai** inviare, nemmeno verso approvati (403 con messaggio che prometteva il contrario). Rimossi entrambi. Difese restanti contro l'abuso: `banChecks.chat()`, mute, `leave`, rate limit di rotta. Il commento di `requireCharacterAuth` ("deve essere APPROVED") era falso: non filtra per stato.

**Una bozza legge le schede altrui, non la propria** (decisione dell'utente, 2026-12-12): l'hook di `Character.ts` non salva più `-game:character:read` (prima ogni bozza prendeva 403 su `?view=sheet` degli altri); alla propria scheda il frontend sostituisce il wizard. Lo vede solo la vista pubblica (`isSheetMaster` richiede `approved`). I documenti già salvati hanno ancora il deny: `scripts/migrations/002-draft-can-read-other-characters.ts` (`--dry-run`), **da eseguire in produzione dopo il deploy**.

**Permessi derivati dallo stato, non denormalizzati.** `game:character:wizard` viene calcolato in `getCharacterGamePermissions()` da `playerStatus === 'draft'`. Non fidarsi dell'array `characterPermissions` come sorgente: l'hook `pre('save')` di `Character.ts` lo popola solo su `isModified('playerStatus')`, quindi ogni `updateOne`/`findByIdAndUpdate`, fix manuale sul DB o `Object.assign` che rimpiazza l'array in blocco (`CharacterApprovalController`, `allowedFields`) lasciava un draft senza il permesso e col wizard irraggiungibile (incidenti 2026-08-14 e 2026-08-19). Un `-game:character:wizard` esplicito continua a vincere.

**Cercare un utente per «nome o email» = `identifierFilter()`** (`core/auth/utils/identifier.ts`), mai `email: x.toLowerCase()`: la registrazione salva l'email normalizzata (per Gmail senza punti). Fino al 2026-12-07 chi scriveva `nome.cognome@gmail.com` non risultava né al login né al recupero password. Il reset password segna anche l'email come verificata, e l'email di reset riporta lo username (unico modo per recuperarlo).

Il cookie `character_context` è **deprecato**: usare `X-Session-Id`. Flusso completo: `docs/tecnica/backend/authentication.md`.

**WebSocket**: Socket.IO con adapter Redis (scaling orizzontale). All'handshake verifica JWT dai cookie + `sessionId` dalla query, poi join della room `character:<id>`. Broadcast per room.

**La room è l'unica autorità sulla consegna dal vivo: ogni `socket.join` va autorizzato.** `join_location` passa da `authorizeLocationJoin()` (`core/location/services/`: stesse regole di `POST /game/locations/:id/enter`, lette dal DB al momento). Sussurri, `master_only` e confronti non mascherati vanno a `CHAT_MASTERS_ROOM` (permesso `CHAT_MASTER_ACTION`, solo approvati), **mai a `staff`**, che porta solo notifiche di ticket e approvazioni e ammette il gestore in bozza. Il `sessionId` senza cookie utente non identifica nessuno (`authenticateCharacter` lo ignora).
**Incidente 2026-11-15** (trovato in revisione, nessun abuso noto) — tre falle della stessa classe: `join_location` senza alcun controllo (qualunque personaggio leggeva dal vivo una location privata); room `staff` assegnata da `gameplayRoles` senza lo stato (un master in bozza riceveva i sussurri); controllo di proprietà della sessione scritto `req.user && ...`, quindi saltato senza cookie (bastava l'header `X-Session-Id` di un master per leggere il manuale riservato). In più `ws.tenpennynovels.com` inoltrava tutto il backend e non solo `/socket.io/`.

**Emettere da un controller = `getSocketIO()`** (`modules/game/websocket/socketInstance.ts`), mai `req.app.get('io')`: non c'è nessun `app.set('io')`, quindi vale `undefined` e l'`if (io)` salta **senza errori**. **Incidente 2026-12-06** (trovato scrivendo l'evento `character_inventory_updated`) — chat off-game: messaggi, letture, nome chat e «sta scrivendo» non arrivavano mai dal vivo all'altro giocatore (nessun toast, nessun badge fino al refresh); stessa causa già vista nei confronti. Verificato dal vivo prima e dopo. Le room personali sono `character_<id>`.

**Redis pub/sub** per la comunicazione cross-service (es. `embeddings:document:new` verso embeddings-worker).

**Tipi di documento e lettura riservata.** Sorgente unica: `features/documenti/constants/documentTypes.ts`. `manuale-master` è a lettura riservata (permesso `game:documents:master-manual:read`, ruolo master), gli altri due sono pubblici. Regola: ogni percorso di lettura pubblica parte da `PUBLIC_DOCUMENT_TYPES` e passa da `utils/documentAccess.ts` — **default-deny**, mai una lista di esclusioni. I canali da coprire sono cinque, non uno: dettaglio, `routes/list`, `routes/list-hierarchical`, `/search`, `/semantic-search`, più i preferiti. Fuori dai canali pubblici: escluso da `SitemapService`, non indicizzato (il `post('save')` di `Document.ts` pubblica un evento *deleted* quando un documento pubblico diventa riservato, altrimenti i chunk già in Qdrant/ES restano cercabili da chiunque) e non revalidato.

Il permesso vive sul **personaggio**, quindi richiede `X-Session-Id`: le route pubbliche montano `authenticateCharacter(false)`. Su `apps/documents` questo implica che le pagine riservate siano **client-only** — vedi `10-frontend.md`.

**Revalidation ISR di `apps/documents`**: `Document.ts` (post-save hook) chiama fire-and-forget `POST /api/revalidate` su `apps/documents` (`DocumentsRevalidator.ts`, secret condiviso `DOCUMENTS_REVALIDATE_SECRET`) per rigenerare subito la pagina statica. Le pagine dettaglio di `regolamento`/`ambientazione` sono ISR con `revalidate: 3600`: senza questo trigger, un salvataggio da gestionale non si vede sul sito pubblico per fino a un'ora (fix 2026-08-18).

**Slug, titolo e rinomina.** Lo slug non si deriva mai dal titolo lato backend: lo decide il client (creazione e modifica in management). `PATCH /admin/documents/:id` con `slug` valida formato (`utils/slugValidation.ts`, stesso pattern di `apps/documents/.../api/revalidate.ts`, che altrimenti scarta il path in silenzio) e unicità (400 `INVALID_SLUG`, 409 `DUPLICATE_SLUG`). Il `path` dipende solo da `subtype.slug + doc.slug`, quindi il cambio di slug non ha cascata sui figli. **L'autosave (`PATCH /:id/autosave`) bypassa hook, re-embed e revalidation ISR**: il titolo autosalvato è già su DB quando arriva "Salva", perciò `isModified('title')` è falso e non ci si può affidare ai flag di modifica. Il post-save di `Document.ts` rigenera quindi a ogni save sia il documento (e il path precedente) sia la **pagina del padre**, che elenca titolo e link dei figli (altrimenti la rinomina compare lì dopo fino a 1h). Il vecchio URL dopo un cambio di slug dà 404 (nessun redirect) e resta in sitemap fino alle 03:00.

**Un documento nuovo va in coda.** `createDocument` senza `order` usa `nextSiblingOrder(max dei fratelli)` (`utils/documentOrder.ts`): prima nasceva con 0 e le liste, ordinate per `order` crescente, lo mettevano in cima. I documenti creati prima restano a 0 finché non si riordinano.

**Eliminare un documento = `softDelete()`** (`deleteDocument`): copia in `DeletedRecord` e rimuove dalla collection in transazione; il `findOneAndDelete` interno fa partire la pulizia di chunk/vettori e il controller revalida pagina e padre. Fino al 2026-11-10 impostava `deleted: true`, campo assente dallo schema: Mongoose lo scartava e il pulsante **non eliminava nulla** (restava nascosto dal 403 ai non-admin). Rifiuta se ha figli. Non ci sono filtri `deleted`/`deletedAt` sensati nelle query: l'eliminazione è fisica, con archivio.

**Gerarchia documenti (`parentId`).** Si cambia genitore solo con `PATCH /admin/documents/:id/move` (`DocumentMoveService`): valida cicli, stesso tipo e **stesso sottotipo** (il `path` dipende dal sottotipo: un figlio in un sottotipo diverso starebbe nel sidebar sotto uno e avrebbe l'URL dell'altro) e profondità ≤ `MAX_DOCUMENT_DEPTH` (5, il `maxDepth` di `HierarchyService`: oltre, i figli spariscono dalla pagina pubblica senza errore). Scrive con `bulkWrite`, quindi **niente hook**: la revalidation ISR di vecchio padre, nuovo padre e documento spostato è esplicita nel service, perché il dettaglio del padre elenca i figli. `PATCH /:id` con `parentId` passa dalle stesse regole. Il frontend replica il check (`apps/management/src/lib/documentTree.ts`) solo per non proporre drop rifiutati: l'autorità è il backend. Il backend non ha un test runner: `npx tsx --test src/features/documenti/utils/__tests__/documentMove.test.ts`.

**AI del gioco = OpenRouter, da un solo punto.** Chiave (`OPENROUTER_API_KEY`) e client stanno solo in `embeddings-worker` (`services/llm/OpenRouterClient.ts`: `data_collection: 'deny'`, mai prompt nei log); il backend ci passa tramite `core/ai` (`llm`: `/health` → `llm`, `POST /generate`, `/summarize/scene`). **Regola unica: l'AI c'è finché c'è chiave e credito**, altrimenti il campo si compila a mano. Un 402 spegne tutto per 5 minuti e logga un errore; dopo la ricarica si riaccende da solo. `/generate` non ha autenticazione: il worker deve restare in loopback (`HTTP_BIND_HOST`) e il gateway non lo espone.

**Editoriale (`features/editorial`).** La revisione di canone è deterministica e sempre attiva. Le funzioni con il modello (manifest `editorialAi`) richiedono `ENABLE_IA_EDITORIAL=true` **e** il modello disponibile (`requiresAiService: 'llm'`); altrimenti route AI 404 e `editorialAiEnabled: false` (il gestionale mostra solo i campi manuali). **Non aggiungere un secondo canale** per dire alla UI cosa è acceso. Un flag solo per ciò che usa un modello. **Suggerimenti per le location**: non scrivono mai, il codice verifica la bozza (`utils/validators.ts`: lunghezza, anni, anacronismi, nomi non presenti nelle fonti, fatti persi); i controlli informano, non bloccano. Nei prompt solo contenuti già pubblici. La lettura dei documenti passa da `documenti/api`. Il checker di confini legge un solo `dependsOn` per directory: i due manifest vanno allineati.

**Scene di chat (`features/fineSessione`).** Una scena aperta per location: ogni messaggio standard vi entra, il cron la chiude dopo 60' di silenzio. **Niente AI per segmentare**: il classificatore «continua/indipendente» (rimosso) chiudeva la scena altrui a ogni dubbio, errore o flag spento. **Riassunto in differita**: `POST .../chat-scenes/:id/summary` quando il **proprietario** apre la sezione Role della scheda (al più 5 per apertura) o una singola giocata; si genera una volta (lock + `revision` su `ChatScene`) e si copia nelle copie non modificate. Titolo e riassunto sono sempre modificabili dal proprietario: una copia con `editedAt` non si riscrive, salvo il riassunto ancora vuoto e mai toccato (`summaryEditedAt`) (`utils/sceneRules.ts`, filtro nella stessa scrittura). Luoghi privati: niente AI. Trascritto e download usano `VISIBLE_MESSAGE_FILTER` (fino a questa modifica includevano messaggi cancellati e nascosti). Un moderatore divide le scene chiuse (`/admin/chat-scenes`, permesso `chat.scenes.manage`); non esiste l'unione. `updateMany` su `Chat` non specchia su `ChatBackup`: farlo a mano, senza upsert.

**Confronti: un solo punto applica l'esito.** Reazione, rinuncia, abbandono ed esito forzato passano da `ConfrontationController.settleReaction`; il danno sta in `modules/game/utils/damageCalculator.ts` (formule `1d8+1d6+3`, `bd`/`db`; una formula illeggibile lancia errore), l'arma vale solo se la sua `weaponStats.skill` è l'abilità d'attacco (altrimenti mani nude), le difese fisiche le calcola `features/confronti/utils/defenseOptions.ts` (dei `counterSkills` contano solo quelli sociali). Un attacco fallito non colpisce mai; negli scontri i PV si fermano a 0, sotto scende solo il master. Le coppie si caricano con `npm run seed:skill-confrontations`: **con la collection vuota non parte nessun confronto**. La rendita (`features/economia`) si accumula fino a 4 settimane: decide `creditLine.nextResetDate`, il cron gira ogni ora e all'avvio. Regole di creazione extra (età ≥ 18, tre lingue, abilità `lockedForPlayer`): `modules/game/utils/creationRules.ts`, speculare nel gioco.
**Incidente 2026-12-05** (trovato confrontando regolamento e codice) — il bonus al danno non era mai applicato (oggetti con `+bd`, parser che cercava `db`), «non mi difendo» dava «colpito» senza danno, un doppio fallimento andava a segno; in produzione `skill_confrontations` era vuota.

**Chat dei bot (`features/botChat`).** Il gioco spinge ogni messaggio pubblico di una location con un bot al servizio AI esterno (`BotChatForwarder`, via gateway) con la storia e `reply: {baseUrl, token}`; il servizio risponde su `/bot-api` con un token firmato per evento (UN bot, UNA location, 15 min, ambiente del backend). Parte solo con la config completa (`ENABLE_BOT_CHAT`, `BOT_SERVICE_SECRET` ≥ 32, `BOT_REPLY_BASE_URL`, gateway). `/internal/bot-chat` non esiste più. Dettagli e rationale in `30-ai-services.md`. Il forwarder parte da `server.ts` **dopo** `redis.connect()` (i manifest si leggono prima: `onBoot` sarebbe troppo presto).

**Il tab «Bot» (`features/botAdmin`, `ENABLE_BOT_CHARACTERS`; ogni bot ha un ambiente, vedi `30-ai-services.md`) usa `aiGateway.call(servizio, azione, corpo)`** (400/409/429 dei servizi passano con messaggio e `code`). `unified-backend` ha ora `zod` fra le dipendenze (prima non c'era, nonostante la regola in `40-workflow.md`): usarlo per i dati in ingresso delle nuove feature. Dettagli in `30-ai-services.md`.

**Descrizione SEO (`POST /admin/editorial/ai/documents/:id/generate-seo`) è l'unica funzione AI che SALVA su una pagina pubblica**, e solo a richiesta. Input solo titolo + testo; salva una bozza solo se tutti i controlli passano (fino a 3 tentativi, poi 422 `SEO_CHECKS_FAILED`). Scrive con `findOneAndUpdate` e rigenera la pagina ISR; a mano: `PATCH /admin/documents/:id/seo-description`. **Il proxy `/admin` dell'api-gateway taglia a 30 s** (il client del modello ha 25 s): un'operazione più lunga richiede SSE (con `res.flush()`, vedi `30-ai-services.md`) o un job.
`stripGameMeta` sta in `documenti` (`documenti/api`) ed è usato sia dal bot sia dall'editoriale. **Nei prompt editoriali solo contenuti già pubblici** (ambientazione, descrizioni di location, tag). L'unica chat che esce verso OpenRouter è il trascritto delle scene da riassumere (luoghi privati esclusi). La lettura dei documenti passa da `documenti/api` (`readDocumentsForReview`). Il checker di confini legge un solo `dependsOn` per directory (l'ultimo): i due manifest di `editorial` vanno tenuti allineati. Per provare l'admin panel in locale serve un personaggio admin **approved** (il seed lo crea in bozza).

**CRON**: generazione sitemap (giornaliera 03:00, `node-cron`, **nessun run all'avvio** del processo — non fidarsi di versioni precedenti di questa rule). Rigenerata anche ad ogni deploy dalla pipeline, vedi `40-workflow.md`. Cleanup presenze: ogni 5 min, dietro feature flag.

**Debito tecnico**: `ChatController.ts` è ~2900 righe e accorpa invio messaggi, editing, allegati, notifiche, broadcast e pub/sub. Modificarlo con cautela e testare a fondo: alto accoppiamento. Da splittare.

---

## embeddings-worker (5001)

**Coda embedding**: **BullMQ** (non Bull v3, migrato in #31 - la vecchia nota su "Bull v3 non supporta processor tipizzati" era superata), concorrenza 5, 3 tentativi, backoff esponenziale da 2s (`config.queue`). I job falliti finiscono in una **Dead Letter Queue** con flag `retryable` (errori di validazione/modello = permanenti, rete/timeout = ritentabili).

**Un documento alla volta**: gli eventi Redis `embeddings:document:*` includono `Date.now()` nel `jobId` (`start()` in `embedding-worker.ts`), quindi due save ravvicinati sullo stesso documento (autosave!) finiscono in due job BullMQ distinti, potenzialmente eseguiti in concorrenza sui 5 worker slot. `handleDocumentEvent()` acquisisce un lock Redis per `documentId` prima di processare (rilasciato in `finally`): senza, due job concorrenti sullo stesso documento possono creare righe duplicate in `documentchunks` (`updateOne(...,{upsert:true})` su una chiave senza indice unico non è atomico sotto concorrenza) o farsi cancellare a vicenda i chunk appena scritti via `pruneStaleChunks()`.

**Incidente 2026-09-09** — l'indice (TOC) di `apps/documents` mostrava H2 duplicati o, in alcuni casi, l'indice non compariva. Causa reale (diversa da quella temuta): non era la race di cui sopra, ma `DocumentController.sendDetailResponse()` che mappava 1:1 ogni riga di `documentchunks` su una sezione dell'indice, senza tenere conto che `ChunkParser.splitOversizedChunk()` (introdotto in 809b9381, 2026-08-15) spezza un H2/H3 troppo lungo in più righe con lo stesso slug (`splitIndex` crescente) - un'intestazione lunga appariva quindi ripetuta una volta per pezzo. Fix: `DocumentController.mergeSplitChunks()` ricompone i pezzi in una sola sezione per slug prima di rispondere. La race sull'upsert concorrente è comunque reale (mai riprodotta con dati concreti, ma il gap architetturale c'è) ed è stata chiusa nello stesso commit col lock Redis per documento.

**Qdrant — regole che hanno già causato bug**:

1. **Point ID in formato UUID**, non ObjectId MongoDB. Serve la conversione `objectIdToUUID()` (24 hex → 8-4-4-4-12). Qdrant rifiuta l'ObjectId.
2. **L'ObjectId va nel payload**: in lettura usa `result.payload.documentId`, **non** `result.id` (che è l'UUID e non è interrogabile su MongoDB).
3. **Point ID dei chunk documento deterministico**: `stableUUID(documentId:slug:splitIndex)` in `embedding-worker.ts`, non `crypto.randomUUID()`. Con ID casuale ogni retry BullMQ o re-embed produceva un punto orfano mai ripulito.

**Incidenti 2026-02-23** — tre bug nella stessa area: ObjectId rifiutato da Qdrant; ricerca semantica che restituiva l'UUID come `documentId`; filtro per tipo che cercava la chiave `type` mentre il payload ha `documentType`. Verifica sempre che le chiavi del filtro combacino coi campi reali del payload.

**Incidente 2026-08-15** — Qdrant/ElasticSearch a 3818 punti contro 453 chunk reali in MongoDB per `document_chunks`. Causa doppia: `crypto.randomUUID()` come point ID (ogni retry creava un punto nuovo invece di sovrascrivere) + nessun cleanup quando un update rinominava/rimuoveva una sezione H2/H3 (il vecchio slug restava orfano finché non arrivava un delete sull'intero documento). Fix: point ID deterministico (regola 3 sopra) + `pruneStaleChunks()` in `embedding-worker.ts`, che ad ogni evento `document created/updated`, dopo che tutte le sezioni correnti sono salvate con successo, cancella da Mongo+Qdrant+ES i chunk con chiave `(slug, splitIndex)` non più presente. `deleteDocumentEmbeddings()` ora pulisce anche `documentchunks` in MongoDB (prima restavano orfani lì, ripuliti solo su Qdrant/ES).

**Chunking**: split strutturale per heading H2/H3 del Delta TipTap (non a dimensione fissa, nessuna libreria tipo LangChain, nessun overlap tra chunk), poi split per lunghezza solo se una sezione supera `config.embeddings.maxTextChars` (10000, limite hard del subprocess Python — sopra viene rifiutato, non troncato). Vedi `src/utils/ChunkParser.ts`.

**Ricerca sui documenti (`src/search/`).** Per parola (Elasticsearch, a fasce: titolo/intestazione → testo → parole incomplete e refusi) più significato (Qdrant). `/search` con `ranking: 'keyword-first'` (lista mostrata dal sito) mette prima ogni corrispondenza per parola; il default `hybrid` (RRF a pari peso) resta per Bibliotecario, bot ed editoriale. `<prefisso>_document_chunks` è un **alias**: chi cambia la mappatura alza `VERSION` in `documentChunkIndex.ts` e il worker migra all'avvio. Misura prima/dopo ogni modifica: `npm run search:eval`. **Incidente 2026-12-05** — l'analizzatore chiamato `italian` era ridefinito come `standard`: «di» corrispondeva a 448 sezioni su 459 e «religioni» a nessuna.

**Parole singole (non domande): ordine e taglio senza modello** (`features/documenti/utils/termRanking.ts`). Prima le parole in titolo o intestazione (`headingHit` del worker), poi le sezioni con coseno ≥ 0.5, poi le parole citate nel testo; il solo-significato più debole sparisce, salvo riempire fino a 3 risultati con coseno ≥ 0.45. Perché: la lista veniva riempita fino a 10 («pedinare»: 4 giuste più Ticket e PNG di Chat) e una citazione di passaggio stava sopra la sezione giusta («occulto» non corrisponde per parola a «occultismo»). Il modello qui non serve: una parola non dà un criterio e la ricerca parte mentre si scrive. Soglie scelte a occhio su 30 parole del regolamento (2026-12-07), **non** etichettate né coperte da `search:eval`, che misura solo il worker. Limiti: una lista può restare vuota («arresto») e le citazioni nel testo restano in coda («furtività»).

**Pertinenza delle domande: la giudica il modello, non una soglia.** Il coseno non separa le sezioni utili da quelle solo vicine per tema (misurato su 14 domande del regolamento, 36 utili e 78 inutili etichettati a mano: «Sparo rapido» 0.69 per «tiro di dado» è inutile, «Punti ferita e KO» 0.48 è utile; anche le corrispondenze per parola portano rumore, «Forzare il tiro» per «Come si lotta?» era semantico). Per le **domande** (`isQuestion`), dopo `/search`, `DocumentController` chiama `judgeRelevance` (`features/documenti/utils/searchJudge.ts`): **una sola chiamata** con tutti i candidati a `POST /search/judge` del worker (`search/relevanceJudge.ts`: prompt, schema, 700 caratteri a sezione), cache Redis 1h per (domanda normalizzata, sezioni), timeout 8 s. Modello `SEARCH_JUDGE_MODEL` (default `google/gemini-3.5-flash-lite`, ~0,0005 $ e ~0,7 s a ricerca): **non** quello del Bibliotecario, perché Gemma 26B come giudice è instabile (a «Cosa sono i punti ferita?» rispose «nessuna sezione» su 10 ovvie) e `anthropic/claude-haiku-5.5` non regge lo schema JSON stretto su OpenRouter. **Senza modello, senza credito o in errore: ripiego** `passesFallback` (parola sempre, significato solo con coseno ≥ 0.55), mai una ricerca rotta. Il giudice **non recupera** ciò che la ricerca non trova («Cosa significa critico?» non porta «Gradi di successo» fra i candidati). Il test del 2026-12-06 era su 14 domande e una sola esecuzione: prima di cambiare modello o prompt rifare la misura con più domande. Il testo prima del primo titolo (`intro-content`) non ha un elemento con quell'id nella pagina: il link del risultato è senza ancora.

**Collection** (384 dimensioni, distanza cosine): `documents`, `document_chunks`, `forum_posts`, `chat_messages`.

**Cache**: hash SHA-256 del testo come chiave (`hashContent`), TTL 1h. Con cache ~50ms, senza ~1.5s. `stableUUID` usa ancora MD5 di proposito: serve un digest da 32 hex per il formato UUID dei point ID Qdrant.

**Python**: subprocess `sentence-transformers` (`paraphrase-multilingual-MiniLM-L12-v2`), ~60s di caricamento modello all'avvio.

**RAG "Bibliotecario"** — feature di produzione:
`POST /ask` (generazione su contesto già recuperato), `POST /ask/enrich` (arricchimento progressivo da fonti successive, max 3 step).
Il retrieval lo fa unified-backend via `/search`, non `/ask`.
`/extract-keywords` e `/extract-insight` sono stati **rimossi il 2026-08-16**: nessun chiamante vivo nel repo (dead code post-refactor).
**Accensione.** Il Bibliotecario è dietro il flag runtime `keeper_qa_enabled` (manifest `features/bibliotecario`, default `false`): un worker sano e `llm: true` in `/health` **non** significano che sia attivo. Il flag sta nella collection **`system_configurations`** (il modello fissa `collection:`; `systemconfigurations`, il nome che Mongoose deriverebbe, è un'altra collection e una scrittura lì viene ignorata senza errori). `ConfigurationService` mette il valore in Redis (`system_config:<key>`, TTL 1h) e una scrittura diretta su Mongo non lo invalida: farlo con `PATCH /admin/system/configurations/:configKey` o con `DEL` della chiave. Verifica end-to-end: `GET /documents/ai-status` → `aiAvailable: true`, poi una domanda su `/documents/semantic-search`.

**Modello (OpenRouter, default `google/gemma-4-26b-a4b-it`).** `QA_MAX_CONTEXT_CHARS`/`QA_MAX_CHUNK_CHARS`/`QA_MAX_ANSWER_TOKENS` decidono lunghezza e spesa. **La lunghezza della risposta si chiede nel prompt, non si impone tagliando l'output** (`RAGPipeline` dichiara un budget di parole); `truncated` nel log `RAG answer generated` segnala che non basta. `MAX_ENRICHMENT_STEPS = 0` in `searchStream.ts`: era un limite della vecchia CPU, da riportare a 3 dopo aver misurato qualità e costo. Lezione del periodo Ollama su VPS (11 GB, niente swap): un modello locale arrivava a 7 GB residenti.

**Quando parte il Bibliotecario (`features/bibliotecario/utils/answerRouting.ts`, `decideRoute`).** Non decide il punteggio RRF di `/search`: è basato sul rank, quindi il primo risultato vale ~95-100% anche per "chi ha vinto i Mondiali 2006?" (la vecchia `MIN_AI_SCORE = 35` non scartava mai nulla). Si usa il **coseno grezzo di Qdrant**, che il worker espone come `vectorScore` (insieme a `keywordHit`), più la somiglianza domanda↔intestazione. Tre esiti: **direct** (una sezione si intitola come la domanda → nessuna AI, il link è già in cima), **synthesis** (fino a 3 chunk di documenti diversi all'AI), **not_covered** (miglior coseno < `NOT_COVERED_BELOW` = 0.27 → `ai_answer` statico "Non ho trovato nulla di pertinente in <Sezione>.", nessuna chiamata al modello). Con **una sola fonte** serve `SINGLE_SOURCE_MIN_COSINE` = 0.4, altrimenti è `not_covered`: il 2026-10-16 la quest in ambientazione (coseno 0.298, un solo chunk debole) ha prodotto luoghi inesistenti nei documenti (Lambeth, Stepney, "foreste vicine a Londra"), perché un 4b riempie i vuoti. Le soglie sono misurate su MiniLM (non coperte 0.16-0.26, borderline coperte 0.30, trasversali 0.37-0.62) con margine stretto e **dipendono dal modello di embedding**: ogni decisione è loggata (`[Bibliotecario] route`) per ritararle. Per le domande il controller recupera i match vettoriali da 0.1 (il client manda `minSimilarity=0.3`, che nascondeva la fascia decisiva) e poi filtra la lista mostrata come prima. Le domande restano **sempre in SSE**, anche a zero risultati: il client di `useSSESearch` non sa leggere una risposta JSON. Test: `npx tsx --test src/features/bibliotecario/utils/__tests__/answerRouting.test.ts`.

**Archivio delle domande (`features/bibliotecario`, `/admin/librarian-questions`, permesso `librarian.questions.manage`, ruoli master e amministratore).** Ogni domanda fatta con il Bibliotecario acceso viene registrata da `searchStream.ts` (fire-and-forget, `QuestionArchive.record` non lancia mai) in `librarian_questions`: **una voce per domanda normalizzata + sezione** (`askedCount`), senza utente, personaggio né IP; testo ≤300 caratteri, tetto di 300 voci nuove al giorno per processo. Si registrano tutti gli esiti: `direct`, `synthesis`, `not_covered`, `no_answer`. Una risposta generata che dice «non lo so» è `synthesis` per il codice (non è riconoscibile): la distingue chi valuta. Stati `pending/valid/invalid` + `correctedAnswer`; una voce **valutata non si sovrascrive** (nuove richieste contano solo), una `pending` mostra l'ultima risposta e **scade dopo 90 giorni** senza richieste (indice TTL su `expiresAt`, tolto alla valutazione). **Riuso a corrispondenza esatta** (`QuestionArchive.findReusable`, `utils/reusableAnswer.ts`, prima del routing, `model: 'curated'`): stessa domanda normalizzata nella stessa sezione, poi in «Tutti»; vince `correctedAnswer`, una voce `valid` senza correzione conferma la risposta generata, `pending` e `invalid` senza correzione non si servono mai. **Sezioni collegate** (`linkedSections`, max 5, scelte nel gestionale da `documenti/api` `searchPublicSections`; salvate solo se `resolvePublicSections` le trova **pubbliche**, default-deny: mai `manuale-master`, bozze, non visibili): con una risposta servita diventano i riferimenti; senza risposta scritta **il modello risponde partendo da quelle, qualunque sia lo stato** (valida o no: una «valida» con un «non lo so» generato non le scavalca, incidente 2026-12-12) (messe per prime nel contesto di `searchStream.ts`, `kind: 'context'`). Si rileggono a ogni richiesta: una sezione rinominata si aggiorna, una sparita si salta. **Nessun riuso per somiglianza** (Qdrant): servirebbe una soglia misurata su domande etichettate, una risposta sbagliata servita sicura è peggio di «non lo so». Il campo del modello si chiama `aiModel` (`model` è riservato a Mongoose). Rotte `gated: false` (si leggono anche col flag spento). Test: `npx tsx --test src/features/bibliotecario/utils/__tests__/questionKey.test.ts`. Gestionale: `apps/management/src/pages/documents/librarian-questions.tsx` (valutazione con update ottimistico, regola 5).

**Incidente 2026-10-16** — "attiva il Bibliotecario" dato per fatto perché `/health` del worker era verde, ma il flag era `false`: l'utente vedeva solo i link. Poi la prima scrittura del flag era finita nella collection sbagliata (sopra) e la cache Redis serviva ancora `false`. Fix: scrittura su `system_configurations` + `DEL` della chiave.

`/health` resta gated **solo** sul subprocess Python: senza AI `/search` continua a funzionare. Lo stato del modello è nel campo separato `llm` (+ `llmReason`), che unified-backend legge con cache 60s.

**Dockerfile**: è `FROM python:3.12-slim`, non Node — esiste per il subprocess Python. In produzione il processo Node gira via PM2 sull'host. Non applicargli il pattern multi-stage Node.
