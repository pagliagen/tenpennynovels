# Autenticazione, permessi, room WebSocket

> Dettaglio e incidenti richiamati da `.claude/rules/20-backend.md`: aprire prima di toccare quest'area. I divieti valgono come le rules; se divergono dal codice, decide il codice.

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

**Utenti: `isActive` vale davvero dal 2026-12-19.** Prima il flag «Disattiva» del gestionale non era letto da nessuno (login, `authenticateUser` e `requireAdminAccess` non lo controllavano): disattivare non impediva nulla. Ora login e i due middleware rispondono 403 `ACCOUNT_DISABLED` (una lettura `User` per richiesta admin). `modules/admin/utils/userActionRules.ts`: nessuno banna, disattiva o si toglie l'accesso al pannello da solo; `canAccessAdminPanel` e `userRoles` si cambiano solo con `manager.manage_user_permissions`; un ban temporaneo deve finire nel futuro. Il form del gestionale (react-hook-form) tiene `accountStatus.isActive` sia piatto sia annidato: vale l'annidato.

**Eccezione voluta (2026-11-10): nel pannello admin `isGestore` vince anche su un personaggio non approvato** (`modules/admin/middleware/adminAuth.ts`, `requireAdminAccess`). L'admin di produzione (`System Administrator`) è in `draft` e senza questo eliminava documenti con 403 `documents.delete` (aveva solo i permessi del ruolo master). Il gioco (`hasGamePermission`, `requireGameplayRole`) continua a richiedere `approved`. Rischio accettato: un PG draft con `isGestore: true` ha tutto il pannello.

Per un check di ruolo preferire **`hasGamePermission()`**: risolve già stato, override e bypass gestore in un punto solo.

**Incidente 2026-08-19** — `/auth/session` restituiva tutti i `game:admin:*` a un PG in bozza con `gameplayRoles: ['master']`. Due bypass distinti nello stesso file, entrambi valutati **prima** dello stato: `if (isGestore) return ...` e i permessi di ruolo mai filtrati per stato. Il primo era già stato corretto in #59, il secondo no.
**Incidente 2026-08-22** — stessa classe, terzo percorso mai toccato dai fix precedenti: `requireGameplayRoles()` non guardava `playerStatus`, e la variante `core` valutava `if (isGestore) next()` prima dello stato. Raggio reale nullo (unici usi: `['player']`), ma il commento di `onGameMessages.ts` dichiarava «BLOCKED for DRAFT characters» ed era **falso** — né middleware né `OnGameMessageController` controllavano nulla. Fix: parametro `requireApproved` con default `true`; `offGameMessages.ts` ammette i draft di proposito e fa opt-out esplicito.

Il cookie `character_context` è **deprecato**: usare `X-Session-Id`. Flusso completo: `docs/tecnica/backend/authentication.md`.

**WebSocket**: Socket.IO con adapter Redis (scaling orizzontale). All'handshake verifica JWT dai cookie + `sessionId` dalla query, poi join della room `character:<id>`. Broadcast per room.

**La room è l'unica autorità sulla consegna dal vivo: ogni `socket.join` va autorizzato.** `join_location` passa da `authorizeLocationJoin()` (`core/location/services/`: stesse regole di `POST /game/locations/:id/enter`, lette dal DB al momento). Sussurri, `master_only` e confronti non mascherati vanno a `CHAT_MASTERS_ROOM` (permesso `CHAT_MASTER_ACTION`, solo approvati), **mai a `staff`**, che porta solo notifiche di ticket e approvazioni e ammette il gestore in bozza. Il `sessionId` senza cookie utente non identifica nessuno (`authenticateCharacter` lo ignora).
**Incidente 2026-11-15** (trovato in revisione, nessun abuso noto) — tre falle della stessa classe: `join_location` senza alcun controllo (qualunque personaggio leggeva dal vivo una location privata); room `staff` assegnata da `gameplayRoles` senza lo stato (un master in bozza riceveva i sussurri); controllo di proprietà della sessione scritto `req.user && ...`, quindi saltato senza cookie (bastava l'header `X-Session-Id` di un master per leggere il manuale riservato). In più `ws.tenpennynovels.com` inoltrava tutto il backend e non solo `/socket.io/`.

**Emettere da un controller = `getSocketIO()`** (`modules/game/websocket/socketInstance.ts`), mai `req.app.get('io')`: non c'è nessun `app.set('io')`, quindi vale `undefined` e l'`if (io)` salta **senza errori**. **Incidente 2026-12-06** (trovato scrivendo l'evento `character_inventory_updated`) — chat off-game: messaggi, letture, nome chat e «sta scrivendo» non arrivavano mai dal vivo all'altro giocatore (nessun toast, nessun badge fino al refresh); stessa causa già vista nei confronti. Verificato dal vivo prima e dopo. Le room personali sono `character_<id>`.
