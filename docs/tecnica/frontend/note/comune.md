# Regole comuni alle app

> Dettaglio e incidenti richiamati da `.claude/rules/10-frontend.md`: aprire prima di toccare quest'area. I divieti valgono come le rules; se divergono dal codice, decide il codice.

## Regole trasversali

**Pages Router**: le route stanno in `pages/`, il codice in `src/`. Non introdurre `app/`.

**Path alias**: usa `@/*` → `src/*`. Mai import relativi profondi (`../../../hooks`).

**`shared/frontend/` (alias `@common/*`)**: solo codice consolidato che deve comportarsi allo stesso modo in più app (`logger`, `errors`, `imageProcessing`). Una modifica lì tocca tutte le app che lo importano: vanno buildate tutte. Il resto resta duplicato per scelta (2026-12-27): ogni app vive di vita propria. La cartella non ha `node_modules`: una libreria usata lì va mappata nei `paths` del `tsconfig` di ogni app (`axios`, `zod` → `./node_modules/…`), altrimenti il build fallisce con «Cannot find module». La risoluzione fuori dalla cartella dell'app si appoggia al `package-lock.json` in radice. `shared/` non è lintato da nessuno.

**React Query = server state · Zustand = client state.** Non mescolare: nessuna copia di dati server dentro Zustand.

**Query keys gerarchiche**: `['documents']` → `['documents','list',type]` → `['documents','detail',id]`. Permette invalidazioni selettive.

**Selettori Zustand**: `useStore((s) => s.field)`, non destructuring dell'intero store (causa re-render su ogni cambio).

**Cookie**: autenticazione via cookie HttpOnly. Il frontend non legge né scrive il token. Serve `withCredentials: true` (Axios) o `credentials: 'include'` (fetch).

**Sessione personaggio multi-tab**: `sessionId` in **`sessionStorage`** (per-tab), mai `localStorage` (condiviso tra tab → il tab 1 vedrebbe il personaggio del tab 2). Inviato come header `X-Session-Id`.
Su redirect cross-origin arriva come query param: leggerlo, salvarlo in `sessionStorage`, poi ripulire l'URL. In management **attendere `router.isReady`** prima di processarlo.

**Tre modi di perdere il `sessionId` in arrivo, tutti visti dal vivo** (2026-08-22, `apps/documents`). Sono latenti finché nessuna feature usa davvero il personaggio: si manifestano tutti insieme il giorno in cui una lo usa.

1. **La redirect SSR non conserva la query string.** Il link del gioco punta alla root, e `getServerSideProps` redirige al primo documento foglia: `redirect: { destination }` scarta `?sessionId=`, che muore lato server prima di qualunque JS. Propagarlo esplicitamente (`withSessionId()` in `lib/characterSession.ts`).
2. **Gli effect dei figli girano prima di quelli del padre.** `AuthInitializer` è dentro `_app`: il suo `GET /auth/session` partiva prima che l'effect di `_app` scrivesse `sessionStorage`, tornava senza `gamePermissions` e non riprovava mai (effect a dipendenze stabili). Non affidarsi all'ordine: leggere il sessionId dall'URL al momento della richiesta (`getCharacterSessionId()`), non da un effect.
3. **`router.pathname` non è `router.asPath`.** La pulizia dell'URL faceva `router.replace(router.pathname)`, che su una rotta dinamica è il template `/ambientazione/[...slug]`: non ripuliva niente e il sessionId restava nell'URL, in cronologia e nei link copiati. Usare `router.asPath.split('?')[0]`.

**Tutto ciò che dipende dal personaggio e finisce in `localStorage` va legato al suo id.** `localStorage` è condiviso fra schede, personaggi e utenti dello stesso browser, mentre il personaggio è per scheda. `apps/game` `locationStore` tiene `cachedCharacterId`: cache di un altro personaggio = svuotata prima del render; oltre 5 minuti si rilegge in background (gli eventi WebSocket che la aggiornano arrivano solo a chi è online e non esiste un evento di revoca); il logout la azzera. Fino al 2026-11-15 un personaggio vedeva per 7 giorni le location accessibili del precedente, private comprese. `authStore` persiste ancora `selectedCharacter` nello stesso spazio (debito aperto).

**Content-Security-Policy: oggi solo in segnalazione.** I quattro `next.config.ts` mandano `Content-Security-Policy-Report-Only` (solo in produzione; policy unica in `apps/cspReportOnly.js`, un file e non una cartella perché deploy e install iterano su `apps/*/`) e il browser segnala le violazioni a `POST /csp-report` dell'api-gateway, che le scrive nei log come `[CSP] violazione segnalata`. Un dominio esterno nuovo (script, iframe, API) va aggiunto alla policy dell'app che lo usa. Passare alla policy vera solo a log puliti: gli script inline di Google Analytics (landing, documents) vanno prima spostati o autorizzati con hash.

**Stili**: solo SCSS Modules (`*.module.scss`). CSS globale solo in `globals.scss`. Variabili CSS in `:root`.

**`apps/game` ha `refetchOnMount: false` globale.** Un elenco smontato mentre è aperto il suo form non si rilegge al ritorno, anche se invalidato: dopo la scrittura serve `invalidateQueries({ queryKey, refetchType: 'all' })` (2026-12-02: note e diario sembravano non salvarsi).

**Error boundary**: ogni app deve averne uno per evitare il crash totale.

---

## ESLint — configurazione reale (disomogenea)

| App | Config | `no-console` |
|---|---|---|
| game | `eslint.config.mjs` (flat, ESLint `^9.39.x`) | `error` |
| management | `eslint.config.mjs` (flat, ESLint `^9.39.x`) | `error` |
| documents | `eslint.config.mjs` (flat, ESLint `^9.39.x`, + type-checking, `import/order`) | `error` |
| landing | **nessuna config** | wrapper `@common/logger` presente ma non enforced |

Tutte e 3 usano flat config e `npm run lint` → `eslint .` (`next lint` non esiste più in Next.js 16). **Non salire a `eslint ^10`**: `eslint-config-next@16.2.12` include una `eslint-plugin-react` interna che usa `context.getFilename()`, rimossa in ESLint 10 — vedi incidente 2026-08-17 in `00-critical.md` §2.
