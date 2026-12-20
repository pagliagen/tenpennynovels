# 10 — Frontend (`apps/`)

Regole normative per le 4 app Next.js. Descrizione completa di ciascuna app: `docs/tecnica/frontend/`.

| App | Porta | Stack specifico | Doc |
|---|---|---|---|
| landing | 4000 | **Fetch API** (non Axios), no state lib, react-hook-form + Zod | `docs/tecnica/frontend/landing-app.md` |
| game | 4001 | Axios, React Query, **11 store Zustand**, Socket.IO | `docs/tecnica/frontend/game-app.md` |
| documents | 4002 | Axios, React Query, SSR per SEO, read-only | `docs/tecnica/frontend/documents-app.md` |
| management | 4003 | Axios, React Query, TipTap, dnd-kit | `docs/tecnica/frontend/management-app.md` |

Comune a tutte: Next.js 16 **Pages Router** (non App Router), React 18, TypeScript strict, SCSS Modules, Zod.

---

## Regole trasversali

**Pages Router**: le route stanno in `pages/`, il codice in `src/`. Non introdurre `app/`.

**Path alias**: usa `@/*` → `src/*`. Mai import relativi profondi (`../../../hooks`).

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
| game | `eslint.config.mjs` (flat, ESLint `^9.39.x`) | `error` — off per `src/lib/logger.ts` |
| management | `eslint.config.mjs` (flat, ESLint `^9.39.x`) | `error` — off per `src/lib/logger.ts` |
| documents | `eslint.config.mjs` (flat, ESLint `^9.39.x`, + type-checking, `import/order`) | `error` — off per `src/lib/logger.ts` |
| landing | **nessuna config** | wrapper `@/lib/logger` presente ma non enforced |

Tutte e 3 usano flat config e `npm run lint` → `eslint .` (`next lint` non esiste più in Next.js 16). **Non salire a `eslint ^10`**: `eslint-config-next@16.2.12` include una `eslint-plugin-react` interna che usa `context.getFilename()`, rimossa in ESLint 10 — vedi incidente 2026-08-17 in `00-critical.md` §2.

---

## game (4001) — l'app più delicata

**WebSocket**: vedi regola 4 in `00-critical.md`. Mai `socket.on()` nei componenti.

**Optimistic updates**: vedi regola 5 in `00-critical.md`.

**11 store** in `apps/game/src/store/`: `authStore` (persistito), `chatStore`, `locationStore`, `gameStateStore`, `presenceStore`, `uiStore`, `windowManagerStore`, `wizardStore` (il più grande), `forumStore`, `audioManagerStore`, `characterSheetHeaderStore`.
Dettaglio delle responsabilità: `docs/tecnica/frontend/game-app.md`.

**Single point of write**: le transizioni di location passano solo da `gameStateStore.enterLocation()`/`leaveLocation()`, che gestiscono update ottimistico + persistenza HTTP + join/leave della room WebSocket. I componenti non chiamano le API di location direttamente né scrivono lo stato a mano.

**Incidente 2026-02-19** — i componenti chiamavano `joinLocation`/`leaveLocation` direttamente: UI che sfarfallava e occupanti non ripuliti lato backend. Fix: endpoint dedicato `POST /game/locations/leave` + centralizzazione nello store.

**Typing indicator**: emit throttled a 2s, indicatori scaduti ripuliti dopo 3s.

**Layout mobile del game = un solo breakpoint, `max-width: 1279px`** (mixin `mobile` in `styles/tokens/_mobile.scss`, hook `useIsMobile`). Sopra esistono solo 1280 (desktop) e 1600 (`COMPACT_LAYOUT_BREAKPOINT`: sidebar fissa ≥1600, drawer sotto). **Niente altri breakpoint** e nessuna soglia interna: sotto 1280 si usano `clamp`/flex/grid fluidi. Sotto 1280 `GameLayout` monta `MobileShell` (`components/layout/mobile/`): header + corpo + tab bar a 4 voci (pagina corrente, Presenti, Bacheca, Menu come bottom sheet). Presenti e Bacheca sono la finestra e il `ForumModal` di sempre; **un solo pannello a schermo intero alla volta** (`panels.ts`: le finestre si riducono, non si chiudono, così la scheda resta montata). Altezza reale in `--app-height` e `--mobile-tabbar-h` su `<html>` (`useMobileViewport`): popup, scheda e Bacheca stanno sopra la tab bar. **La shell mobile carica da sola i presenti** (`usePresence()`): sul desktop lo fa la sidebar, assente qui. Nel wizard i passi sono chip che scorrono in orizzontale. Non rimettere `maximum-scale`/`user-scalable=no` nel viewport. `.shell` non deve creare uno stacking context (finestre z≥1001, Bacheca 1000, tab bar 1920).

**Mercato (`windows/contents/market/`) = scaffale illustrato + reparti.** La schermata principale è lo sfondo `public/images/market/sfondo-mercato.jpg` con 6 bottoni HTML posizionati in **percentuale** (`shelfConfig.ts`, unica sorgente: coordinate misurate sul mockup, `?marketDebug=1` in sviluppo ne disegna i riquadri). Il reparto di un item è `Item.marketSection`, **non** `category` (che governa equip e uso). `tradeOccupations` è solo evidenza («Il tuo mestiere»): per scelta di prodotto non ci sono prerequisiti, né di lavoro né di abilità. L'intestazione con i penny compare solo dentro un reparto, mai sullo scaffale.

**Popup = una sola cornice (`components/windows/Window.tsx`), una sola misura (`popupGeometry.ts`).** La forma è il disegno `images/windows/popup-frame.webp` (linguetta, fogli, «– X» stampati): proporzioni fisse, area utile circa 776×521 (cornice 960×733), quindi un contenuto nuovo va pensato per quello spazio senza ripetere il titolo. Bordo e sfondo dell'area interna si cambiano per popup con `.window[data-popup='nome']` (variabili `--popup-panel-*`); il titolo breve sta in `TITLES`. La scheda personaggio ha la sua cornice (`SheetWindow`); il trascinamento è condiviso (`useWindowShell.ts`). Una finestra nuova nasce al centro o, se il posto è occupato, sfalsata senza mai uscire dallo schermo (`windowPlacement.ts`, test `node:test` accanto: il jest del gioco non è configurato per TypeScript).

**Mappa rapida = finestra del window manager sul desktop** (`type: 'quickMap'`, `components/quickMap/QuickMapWindow.tsx`): si sposta dalla barra verde in alto, è un singleton (riaprirla porta in primo piano la stessa) e **non si riduce a icona** (nessun «riduci»); misura in `popupGeometry.ts` (`getQuickMapWindowSize`: foglio 880×658 scalato + 140 px di Signal Board a destra + barra da 28). Sotto 1280 resta la modale a schermo intero di `QuickMap` (`windowScale` assente), non spostabile. Il testo delle curiosità in mappa vale 12px, come «Normale (12px)» dell'editor del gestionale (scala 10/12/14/16/22; i valori stanno in `curiosityHtml.ts` del backend e in `curiosityStyles.ts` del gestionale); il popup della location resta a 15px.

**Popup Messaggi (`components/messages/`, un'unica finestra ON/OFF).** Tre regole nate da difetti reali: (1) **l'ordine della lista si congela all'arrivo dei dati** («non letti prima» vale una volta sola: leggere una conversazione azzera il contatore e la farebbe scendere mentre la leggi; le nuove vanno in cima; si rifà riaprendo la finestra); (2) **lo scroll scende solo se eri già in fondo** (o se l'ultimo messaggio è tuo), altrimenti compare «N nuovi messaggi ↓» (`useStickToBottom`); (3) **un messaggio inviato compare subito** come `pending` («invio…») con rollback e testo rimesso nel compositore su errore, e uno ricevuto dal WebSocket si **appende** alla cache (mai `invalidateQueries`: regola 5). Le **bozze** (testo e oggetto) vivono in `sessionStorage` per personaggio (`usePersistedMap`), mai `localStorage`. I bottoni di comando sono gli stessi in ON e OFF: niente override di `padding`/`flex` per `data-mode=on`. In ON il compositore è disabilitato per i personaggi non approvati (il server risponde 403). Il CSS viene dal prototipo e legge `data-mode`/`data-mobile-view` dal `.window` (`MessagesWindow`).

**12 `actionType` di messaggio** in location chat (standard, whisper, ooc, master, moderation, dice_roll, stat_check, skill_check, item_use, social_confrontation, combat_action, confrontation_reaction_request; 10 componenti, `skill_check` usa `StandardMessage`): catalogo in `docs/tecnica/frontend/game-app.md`.

---

## management (4003)

**Auth**: su 401 redirect alla landing per il login. I permessi sono verificati dal backend; `isGestore` bypassa i controlli.

**Tab «Bot» di `characters/character-list` (inerte dal 2026-12-19: nessun gateway, resta nascosto)**: compare solo con `featureFlagsStore.botAdminEnabled` (`ENABLE_BOT_CHARACTERS`; mostra solo i bot del proprio ambiente; vedi `30-ai-services.md`) e mostra `BotsPanel`, non la tabella dei personaggi. Il filtro precedente su `char.isBot` non faceva nulla: quel campo non è mai esistito nel modello né nel DB (i bot sono i personaggi dell'utente `system-bot`). La generazione legge un flusso **SSE con `fetch`** (`lib/api/bots.ts`, `takeSseEvents`): Axios non lo legge. In locale i personaggi dei bot compaiono anche in «Tutti» e «PG Principale» (`characterType: 'pg_principale'`).

**Le scritture non si ritentano mai da sole** (dal 2026-12-19 `withRetry` stesso scarta POST/PUT/PATCH/DELETE e i 429: ~20 file API lo usavano anche per le scritture, una DELETE partiva 3 volte) (`lib/api/client.ts`, `NO_RETRY`; `mutations.retry: false`). Un timeout o un 5xx non dice se il backend ha eseguito: il proxy `/admin` taglia a 30 s mentre l'operazione può completarsi, e prima una POST poteva ripartire fino a 6 volte (3 di `withRetry` × 2 di React Query). Solo le letture hanno il retry.

**Mutazioni con audit**: create/update/delete tracciano l'autore (`createdBy`, `lastModifiedBy`, `deletedBy`). Preferire **soft delete** (`deletedAt`) all'eliminazione fisica.

**Documenti**: si creano sempre atomicamente documento + route via `POST /admin/routes`. `CreateRouteModal` è stato rimosso (2026-03-02): non reintrodurlo. La voce "crea rotta" nel context menu serve solo a recuperare documenti orfani.

**TipTap v3: `setContent` emette `update` per default** (in v2 no). Ogni sincronizzazione programmatica di un editor controllato va con `{ emitUpdate: false }`, altrimenti `onChange` la scambia per una modifica dell'utente (`apps/game` `ForumRichTextEditor` lo faceva già).
**Incidente 2026-09-18** — aprendo un documento esistente da gestionale, l'effect di sync in `DocumentContentEditor` spingeva nell'editor lo stato iniziale vuoto di `EditDocumentModal`; l'`update` emesso sovrascriveva il contenuto appena caricato e l'autosave (1s dopo, senza digitare) lo scriveva vuoto sul DB. Sintomo: il testo originale spariva al primo salvataggio, mentre i documenti *nuovi* (dove si digita dopo il load) sembravano funzionare. Regressione dalla migrazione a v3 (2026-09-07). Fix: `emitUpdate: false` + stato iniziale `null` nella modale (il guard di caricamento non montava l'editor prima del dato). Test: `EditDocumentModal.test.tsx`.

**Lista documenti con filtro di testo (2026-12-19):** l'albero si apre tutto e il trascinamento è spento (`DocumentTreeView` `filtered`): le posizioni di `PATCH /move` verrebbero calcolate su un albero parziale. Si spegne con una soglia di attivazione impossibile sul `PointerSensor`, **non** cambiando la lunghezza dell'array dei sensori (dnd-kit avvisa e rompe). L'eliminazione di un documento è un archivio (`softDelete`), quella di un sottotipo è fisica e rifiutata se ha documenti.

**Rinomina documento (`EditDocumentModal`).** Lo slug è l'URL pubblico: il modal ha il campo Slug che segue il titolo (`slugify` in `lib/utils/slug.ts`, condiviso con `CreateDocumentModal`) finché non lo si modifica a mano. Va inviato **solo da "Salva" e solo se cambiato**, mai dall'autosave (che non ricalcola `path` né rigenera le pagine pubbliche). Se il documento è pubblicato (`!isDraft`) il cambio chiede conferma perché il vecchio URL smette di funzionare. Prima il modal non aveva il campo e rinominare non poteva cambiare l'URL.

**Editor documenti (`DocumentContentEditor` + `components/documents/editor/`).** Resta TipTap v3 (il contenuto è JSON TipTap letto da `HtmlGenerator`, chunking/embedding, SEO e dalle estensioni di incolla: cambiare motore significherebbe migrare i documenti, vedi analisi 2026-11-04: TinyMCE/CKEditor sono HTML, `reactjs-tiptap-editor` scarta l'intero documento se manca anche una sola estensione e porta 82 dipendenze). Toolbar a icone (`lucide-react`), popover per colore (griglia 7×10 stile Google Docs in `lib/tiptap/colorGrid.ts` + tema + recenti + `react-colorful`), link e immagine, barra tabella contestuale. `shouldRerenderOnTransaction: true` è obbligatorio: in TipTap v3 senza, i pulsanti non seguono il cursore. **Dimensione del carattere = scala a 5 gradini** (`lib/tiptap/fontSizes.ts`), mai px liberi: i valori sono scritti nel JSON e devono coincidere con `FONT_SIZE_CLASSES` in `HtmlGenerator.ts` e con le classi `fs-*` di `DocumentDetail.module.scss` (tre posti, niente workspace). `PasteColorCleanup` toglie anche le dimensioni incollate da Word. **Immagini** (`lib/tiptap/documentImage.ts`): ridimensionamento nativo di TipTap (maniglie agli angoli, proporzioni fisse) e attributo `align` (`left`/`right` = testo intorno, `center`, nessuno = nel testo) dalla barra contestuale `ImageBar`; sul sito escono solo `width` (intero, l'altezza segue) e una classe `img-*` (`IMAGE_ALIGN_CLASSES` in `HtmlGenerator.ts`, classi in `DocumentDetail.module.scss`, `width` ammesso dal sanitizer solo su `<img>`). Il NodeView del resize non rilegge `width`/`height` da `updateAttributes`: «Dimensione originale» sostituisce il nodo. **Blocchi di layout** (`lib/tiptap/layoutBlock.ts`): un `div` con classe da **registro chiuso** (`row`, `cols-2`, `cols-3`, `callout`, `quote` → `blk-*`) che contiene **colonne esplicite** (`layoutColumn` → `div.blk-col`, ognuna con più blocchi; barra contestuale `+ Colonna`/`− Colonna`). La prima versione trattava ogni blocco come colonna: un solo paragrafo = una colonna sola e niente più paragrafi per colonna, mai `class`/`style` liberi (scelta dell'utente, 2026-12-12). **`quote` = «foglietto»** (carta + francobollo `public/images/quote-stamp.png` come sfondo CSS, font Special Elite locale in `apps/documents/public/fonts`): 3 colonne a struttura FISSA con ruolo per posizione (testo, fonte, luogo e data; `fixed` in `LAYOUT_VARIANTS`, niente `+/− Colonna`); gli stili stanno su `nth-child`. Registro in tre posti: `LAYOUT_BLOCK_CLASSES` (`HtmlGenerator.ts`), `LAYOUT_COLUMN_CLASS` e `LAYOUT_CLASSES` (`sanitizeDocumentHtml.ts`, che ammette `div` solo con quelle classi) e SCSS del sito/editor; un test in management ne controlla due. Dentro **mai titoli** (`ChunkParser` e l'indice leggono solo i titoli di primo livello). Comandi scritti a mano: `wrapIn` inventa wrapper intermedi e «riesce» anche con un H2 nella selezione. Il modal di modifica è `size="fullscreen"` con pannello laterale (titolo, slug, sottotipo) e l'editor con `fill`.

**Cell renderer**: registry centralizzato in `apps/management/src/lib/cellRenderers/` (è una **directory**, non un singolo file) per formattazione uniforme di date, booleani, stati e azioni nelle tabelle.

**Nomi dei permessi: quelli del backend, mai inventati.** `NAV_ITEMS`, Dashboard e notifiche usavano stringhe che l'enum non ha (`users.list`, `characters.approve`…): un admin non gestore vedeva quasi nessuna voce di menu (corretti il 2026-12-19). Prima di scrivere un permesso, cercalo in `services/unified-backend/src/config/permissions/`. La pagina «Permessi» legge il catalogo vero da `GET /admin/characters/permissions-catalog` (ruoli = `gameplayRoles` `player|master|moderatore`; override di gioco in `characterPermissions`, del pannello in `adminPermissions`, `-perm` nega). Il backend rifiuta con 400 `INVALID_PERMISSIONS` i nomi sconosciuti e con 403 chi non ha `manager.manage_user_permissions` (il flag `isGestore` lo cambia solo un gestore).
**Tabelle server-side**: `ConfigurableDataTable` con `onSearchChange` non filtra più la pagina caricata (ricerca, ordinamento e filtri di `GET /admin/characters` stanno in `modules/admin/utils/characterListQuery.ts`); `useCharacters` usa `keepPreviousData`, altrimenti la tabella si smonta a ogni lettera.

**Ticket (`components/tickets/TicketDetailSidePanel.tsx`, 2026-12-19).** Fino a oggi il pannello «Visualizza» era un segnaposto («planned for future release»): dal gestionale non si poteva né leggere né rispondere a un ticket, nemmeno con il backend pronto. Ora mostra dettaglio, conversazione (le **note interne** sono marcate con la scritta, non solo col colore), prendi in carico/rilascia, priorità, chiusura e appunti. **`close` vuole `resolution` (non `reason`) e quel testo arriva al GIOCATORE come «Ticket chiuso: …»**: i dialoghi lo dicono. Dopo un'azione si rileggono lista e dettaglio (non sono toggle ottimistici). **Una pagina con una funzione dichiarata «futura» è un buco: cerca `planned for`/`TODO` nei componenti collegati dal menu.**

**Menu = rail stile Magento (`components/layout/Sidebar.tsx`, 2026-12-20; voci in `navItems.ts`).** Colonna di 80px FISSA (`position: sticky`, alta quanto la finestra, scorre da sola se serve) con una voce per sezione (icona lucide + nome sotto); un clic apre di fianco il pannello con le pagine, Esc/clic fuori/scelta di una pagina lo chiudono, col pannello aperto il mouse cambia sezione. «Sistema» sta in fondo (`FOOTER_KEYS`). La sezione e la pagina correnti si segnano con bordo + grassetto + `aria-current`, mai solo colore; i conteggi in attesa sono numeri con bordo. **Perché non più l'albero a fisarmonica:** era alto 1461px, non fisso (sidebar alta quanto la pagina: scorrendo una tabella lunga il menu spariva) e a 900px di altezza la voce attiva restava sotto la piega. Il gestionale è per schermi larghi (`.layout` ha `min-width: 1024px`): niente regole per il telefono (la vecchia a 768px non poteva funzionare). Niente transizioni né animazioni (scelta dell'utente). Una voce nuova: `navItems.ts` + icona per `key` in `ICONS`; test in `Sidebar.test.tsx`.
**Form lunghi dei modali = `components/shared/TabbedForm.tsx` (2026-12-19).** Tab con pannelli scorrevoli, tutti montati (un campo in un tab nascosto non perde il valore) e `inert` quelli non visibili; il tab attivo lo tiene il componente, il `Modal` smonta alla chiusura quindi si riparte dal primo. Lo usano oggetti (Base, Disponibilità, Proprietà, Shop, Finanza, Immagine), occupazioni (Base, Skill base, Skill bonus, Immagine) e i due modali delle location (Base, Impostazioni, Posizioni, Immagine). **L'immagine sta sempre nel suo tab**, e il salvataggio parte dal bottone del footer (`onClick`), non dal submit nativo: un `required` in un tab nascosto non blocca nulla in silenzio.

**Immagini del catalogo nel gestionale (2026-12-19).** Location, oggetti e occupazioni hanno due sorgenti: `imageUrl` (upload sulla CDN) e `image` (file statico o percorso del GIOCO, `apps/game/public/artifacts/{locations,items,occupations}/`). Per le occupazioni `image` può essere anche un URL CDN. Il seed riempie solo `image` (227 oggetti, 78 location, 57 occupazioni: `imageUrl` vuoto), quindi leggere solo `imageUrl` mostrava **nessuna immagine** anche con il file presente. Si risolvono con `lib/utils/{locationImage,itemImage,occupationImage}.ts` (prefisso `API_CONFIG.GAME_URL`; i percorsi relativi non esistono sul sito del gestionale) e, nei form, il file statico è solo un'anteprima di ripiego (`ImageUploader` `fallbackUrl`), mai salvato come `imageUrl`. Nelle tabelle la colonna è `imageDisplay`, calcolata nella pagina.

### Aggiungere una pagina — checklist obbligatoria

L'errore più frequente è saltare il punto 1: la pagina è raggiungibile via URL ma invisibile nel menu.

1. **Voce in `NAV_ITEMS`** in `apps/management/src/components/layout/Sidebar.tsx` (`key`, `label`, `href`, `permission`)
2. File pagina in `src/pages/<categoria>/<nome>.tsx` — il path deve combaciare con `href`
3. API client in `src/lib/api/<nome>.ts`
4. Hook React Query in `src/hooks/api/use<Nome>.ts`
5. Permesso in `services/unified-backend/src/config/permissions/` se non esiste
6. Route backend nel modulo admin con middleware di auth

Skill disponibile: `/new-management-page`.

---

## documents (4002)

**SSR per SEO**: le pagine documento usano `getServerSideProps` e inoltrano i cookie all'API. Rendering client-side = invisibile a Google.

**Build bypass**: durante `next build` l'API può non essere raggiungibile. L'header `X-Tenpenny-Documents-Build` (secret condiviso col gateway) salta il rate limit; in fase di build si usa un mock.

**Read-only**: nessuna mutazione sui documenti. L'editing sta in management. Eccezione: i preferiti dell'utente.

**Contenuti riservati = pagine client-only.** `/manuale-master/*` non usa `getStaticProps` né `getServerSideProps`, e non è una svista: l'ISR è una cache **condivisa** fra tutti i visitatori (la prima visita di un master servirebbe la pagina a chiunque), e l'SSR non vede `sessionStorage`, dove vive il `sessionId` che identifica il personaggio. Conseguenze volute: niente indicizzazione, niente sitemap, niente JSON-LD. Non "ottimizzare" queste pagine aggiungendoci ISR.
Il `sessionId` arriva solo dal link nella TopBar del game (`?sessionId=`) ed è per-tab: chi apre `documenti.` direttamente **non** vede il manuale anche se è master. `MasterManualGate` lo dice esplicitamente invece di mostrare un 404. Il gating lato frontend è solo cosmetico: l'autorità è il backend.

**Il tipo di documento non si deduce con un ternario.** `Sidebar`/`HamburgerMenu` usavano `isOnRegolamento ? 'regolamento' : 'ambientazione'`: usare `resolveDocumentSection()` (`utils/documentSection.ts`).

**Ricerca semantica**: endpoint dedicato con fallback su ricerca testuale. Query minima 3 caratteri.
**Ricerca e Bibliotecario partono da «Tutti»** (scelta dell'utente, 2026-12-05); la sezione si restringe con i filtri del pannello. Rischio accettato: una risposta può fondere ambientazione e regolamento (il motivo per cui dal 2026-10-16 si limitava alla sezione corrente); ogni fonte mostra la sua sezione. Dopo un deploy una scheda già aperta continua a girare col JS vecchio finché non si ricarica: verificare in un browser pulito.
**Stato unico in `contexts/SearchContext.tsx`**: `useSearchState` va istanziato solo lì (una seconda istanza ripete la chiamata al modello). Chiudere il pannello conserva query e risultati; li azzera solo lo svuotamento del campo. Un solo campo (`SearchField`), in testata; `/search?q=` apre il pannello. L'evidenziazione avvolge nodi di testo già sanificati (`lib/search/highlight.ts`), mai regex sull'HTML. Test: `npx tsx --test src/lib/__tests__/search.test.ts`.

**Il sito pubblico ammette `style` solo per i colori.** `DocumentDetail.tsx` (il percorso vivo di tutte le rotte e dell'anteprima) sanifica con `lib/sanitizeDocumentHtml.ts`: DOMPurify con un hook che tiene solo `color` e `background-color` con valore esadecimale o `rgb()/rgba()` e toglie ogni altra dichiarazione (fino al 2026-11-20 `style` era scartato del tutto e colore ed evidenziatore salvati dall'editor non arrivavano ai lettori). `HtmlGenerator` valida lo stesso formato prima di scrivere (`safeCssColor`): i due criteri vanno tenuti allineati. La dimensione del carattere resta una **classe** (`fs-sm|lg|xl|xxl`, valori fuori scala scartati), mai `style`. `DocumentSection.tsx` non è importato da nessuna parte. Test: `npx tsx --test src/lib/__tests__/sanitizeDocumentHtml.test.ts` (node:test, non jest: l'app non ha una config jest).

**Font vittoriani** via `next/font/local` con variabili CSS. Nessun CDN esterno.

---

## landing (4000)

**Fetch API, non Axios** — è l'unica app così. Wrapper in `src/lib/api/client.ts` con retry a backoff esponenziale, timeout e deduplica delle richieste in volo.

**Nessuna libreria di state**: solo `useState`/`useEffect`. Non introdurre Zustand o Context per l'auth: lo stato di sessione vive nei cookie HttpOnly.

**Service layer**: le chiamate passano da `src/services/*` (`AuthService`, `CharacterService`), mai `fetch` diretto nei componenti.

**Flusso selezione personaggio**: login → lista personaggi → `POST /auth/characters/select` → il backend crea la sessione Redis e restituisce `sessionId` → salvataggio in `sessionStorage` → redirect a `game.` con `?sessionId=...`.

**Validazione**: react-hook-form + Zod. La validazione server è l'autorità finale: mappare gli errori del backend sui campi del form.
