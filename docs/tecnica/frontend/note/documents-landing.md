# App documents e landing

> Dettaglio e incidenti richiamati da `.claude/rules/10-frontend.md`: aprire prima di toccare quest'area. I divieti valgono come le rules; se divergono dal codice, decide il codice.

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
