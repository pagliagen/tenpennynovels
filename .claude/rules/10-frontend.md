---
paths:
  - "apps/**"
  - "shared/frontend/**"
---

# 10 — Frontend (`apps/`)

Regole normative per le 4 app Next.js. Descrizione completa di ciascuna app: `docs/tecnica/frontend/`.

| App | Porta | Stack specifico | Doc |
|---|---|---|---|
| landing | 4000 | **Fetch API** (non Axios), no state lib, react-hook-form + Zod | `docs/tecnica/frontend/landing-app.md` |
| game | 4001 | Axios, React Query, **11 store Zustand**, Socket.IO | `docs/tecnica/frontend/game-app.md` |
| documents | 4002 | Axios, React Query, SSR per SEO, read-only | `docs/tecnica/frontend/documents-app.md` |
| management | 4003 | Axios, React Query, TipTap, dnd-kit | `docs/tecnica/frontend/management-app.md` |

Comune a tutte: Next.js 16 **Pages Router** (non App Router), React 18, TypeScript strict, SCSS Modules, Zod.

## Prima di toccare un'area, apri la sua nota

Qui ci sono solo i divieti. Il perché, i casi limite e gli incidenti stanno in `docs/tecnica/frontend/note/`: `comune.md` (sessione, CSP, ESLint), `game.md`, `management.md`, `documents-landing.md`. **La riga qui sotto non basta per modificare l'area.**

## Comuni

- Pages Router: non introdurre `app/`. Path `@/*`. `shared/frontend/` (`@common/*`) solo per codice che deve comportarsi uguale in più app: una modifica lì va buildata su tutte; il resto resta duplicato per scelta.
- React Query = stato server, Zustand = stato client, mai copie. Selettori `useStore((s) => s.campo)`. Query key gerarchiche.
- Auth a cookie HttpOnly (`withCredentials` / `credentials: 'include'`).
- `sessionId` del personaggio in `sessionStorage`, **mai `localStorage`**, header `X-Session-Id`. Arriva in query: leggerlo dall'URL al momento della richiesta (non da un effect), ripulire con `router.asPath`, propagarlo nelle redirect SSR; in management attendere `router.isReady`.
- Ciò che dipende dal personaggio e finisce in `localStorage` va legato al suo id.
- Dominio esterno nuovo = aggiungerlo a `apps/cspReportOnly.js` (CSP solo in segnalazione).
- Solo SCSS Modules. ESLint `^9`, non salire a 10. Ogni app ha un error boundary.

## game

- WebSocket solo via `WebSocketContext`; niente invalidate dopo un toggle ottimistico.
- `refetchOnMount: false` globale: dopo una scrittura `invalidateQueries({ refetchType: 'all' })`.
- Transizioni di location solo da `gameStateStore.enterLocation()`/`leaveLocation()`.
- Un solo breakpoint mobile (`max-width: 1279px`, mixin `mobile`, `useIsMobile`): niente altre soglie. Niente `user-scalable=no`; `.shell` senza stacking context.
- Popup: una sola cornice (`Window.tsx`) e una sola geometria (`popupGeometry.ts`).
- Messaggi: ordine lista congelato, scroll solo se eri in fondo, invio ottimistico con rollback, eventi appesi alla cache.
- Mercato: reparto da `Item.marketSection`, non `category`; nessun prerequisito d'acquisto.

## management

- **Le scritture non si ritentano mai** da sole.
- Nomi dei permessi: quelli di `config/permissions/` del backend, mai inventati.
- TipTap v3: sincronizzazioni programmatiche con `{ emitUpdate: false }` (un testo si è perso sul DB, 2026-09-18).
- Slug solo da «Salva» e solo se cambiato, mai dall'autosave. Documenti + route con `POST /admin/routes`.
- Editor: dimensioni, blocchi di layout e stili sono **registri chiusi** duplicati fra gestionale, `HtmlGenerator`, sanitizer e SCSS: cambiarli tutti insieme (`management.md`).
- Immagini del catalogo: `imageUrl` (CDN) **e** `image` (file del gioco).
- Pagina nuova: voce in `NAV_ITEMS` + icona, pagina, API, hook, permesso, route (skill `/new-management-page`).

## documents e landing

- documents è in sola lettura, SSR/ISR per SEO. `/manuale-master/*` resta **client-only**: niente ISR, SSR, sitemap.
- Sul sito pubblico `style` solo per i colori (`sanitizeDocumentHtml.ts`, allineato a `HtmlGenerator`). Tipo di documento con `resolveDocumentSection()`. Un solo `useSearchState` (`SearchContext`).
- landing: `fetch` (non Axios), nessuna libreria di stato, chiamate solo da `src/services/*`.
