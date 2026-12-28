# Gateway e struttura

> Dettaglio e incidenti richiamati da `.claude/rules/20-backend.md`: aprire prima di toccare quest'area. I divieti valgono come le rules; se divergono dal codice, decide il codice.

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

**Struttura**: `core/` (dominio condiviso: `core/auth`, `character`, `chat`, `location`, `features`, `extensions`, `ai`), `features/` (17 feature, ciascuna con `manifest.ts` e `api.ts` pubblico: forum, tickets, documenti, economia, bot, editorial…) e `modules/game` + `modules/admin`. `app.ts` monta `/auth`, `/game`, `/admin`; le feature si montano da `bootstrapFeatures()` secondo il manifest. Le vecchie «6 moduli» (`modules/auth|documents|forum|tickets`) non esistono più; il codice è la fonte di verità, `docs/tecnica/backend/unified-backend.md` ne riporta la mappa.

**Una feature spenta si salta, non risponde 404** (`core/features/middleware/skipWhenDisabled.ts`): più feature stanno su `/game/`. **Incidente 2026-12-27** — spente le corporazioni, rispondevano 404 anche chat OFF-GAME e tutto ciò che è montato dopo, per alcune ore, in produzione; visto solo dal giocatore. Dopo aver cambiato un interruttore, provare una rotta di un'ALTRA feature.

**Controller statici**, logica di business nei service. I controller non fanno query dirette.

**Debito tecnico**: `ChatController.ts` è ~2900 righe e accorpa invio messaggi, editing, allegati, notifiche, broadcast e pub/sub. Modificarlo con cautela e testare a fondo: alto accoppiamento. Da splittare.

**Redis pub/sub** per la comunicazione cross-service (es. `embeddings:document:new` verso embeddings-worker).
