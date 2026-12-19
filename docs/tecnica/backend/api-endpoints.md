# API Reference

**Navigation**: [Home](../../INDEX.md) > [Backend](./README.md) > API Reference

**Status**: ✅ Production Ready | **Last Updated**: 2026-03-08

Complete reference of all API endpoints exposed by the Unified Backend. Only routes that are **mounted** in `app.ts` are documented.

**Note**: Ticketing system is **fully active** with user-facing endpoints (`/game/tickets`) and admin endpoints (`/admin/tickets`). Forum functionality is integrated within game endpoints.

---

## Overview

```mermaid
flowchart TB
    subgraph Mounted["Mounted Modules"]
        AUTH["/auth"]
        DOCS["/documents"]
        GAME["/game"]
        ADMIN["/admin"]
    end

    subgraph AuthEndpoints["Auth Endpoints"]
        A1["login, register"]
        A2["profile, occupations"]
        A3["password reset"]
    end

    subgraph GameEndpoints["Game Endpoints"]
        G1["characters, locations"]
        G2["messages, sessions"]
        G3["economy, housing"]
        G4["corporations, skills"]
        G5["items, relationships"]
        G6["tickets, forum"]
    end

    subgraph DocEndpoints["Documents Endpoints"]
        D1["list, search"]
        D2["favorites"]
    end

    subgraph AdminEndpoints["Admin Endpoints"]
        AD1["users, characters"]
        AD2["locations, documents"]
        AD3["tickets, system"]
    end

    AUTH --> AuthEndpoints
    DOCS --> DocEndpoints
    GAME --> GameEndpoints
    ADMIN --> AdminEndpoints
```

**Base URL**: `http://localhost:3001` (internal) or via API Gateway (port 8000)

---

## Auth Module (`/auth`)

Authentication, registration, profile management, and security.

| Method | Path | Description |
|--------|------|-------------|
| POST | `/auth/register` | User registration |
| POST | `/auth/register/check-availability` | Check username/email availability |
| GET | `/auth/check-username` | Check username availability |
| GET | `/auth/check-email` | Check email availability |
| GET | `/auth/verify-email/:token` | Verify email address |
| POST | `/auth/resend-verification` | Resend verification email |
| POST | `/auth/login` | User login |
| POST | `/auth/select-character` | Select active character |
| POST | `/auth/create-character` | Create new character |
| POST | `/auth/refresh` | Refresh JWT tokens |
| GET | `/auth/session` | Get current session |
| GET | `/auth/effective-permissions` | Get effective permissions |
| POST | `/auth/logout` | Logout (single session) |
| POST | `/auth/logout-all` | Logout all sessions |
| POST | `/auth/forgot-password` | Request password reset |
| GET | `/auth/reset-password/:token` | Verify reset token |
| POST | `/auth/reset-password/:token` | Reset password with token |
| POST | `/auth/change-password` | Change password (authenticated) |
| GET | `/auth/profile` | Get user profile |
| PUT | `/auth/profile` | Update profile |
| GET | `/auth/profile/export` | Export user data (GDPR) |
| POST | `/auth/profile/request-deletion` | Request account deletion |
| POST | `/auth/delete-account/:token` | Confirm account deletion |
| GET | `/auth/security/sessions` | List active sessions |
| DELETE | `/auth/security/sessions/:sessionId` | Terminate session |
| GET | `/auth/security/login-history` | Login history |
| GET | `/auth/security/alerts` | Security alerts |
| POST | `/auth/security/report-suspicious` | Report suspicious activity |
| POST | `/auth/security/acknowledge-alert/:alertId` | Acknowledge alert |
| GET | `/auth/occupations` | List all occupations |
| GET | `/auth/occupations/filtered` | List filtered occupations |

---

## Game Module (`/game`)

Core gameplay: characters, locations, housing, sessions, messaging, economy, and more.

### Characters

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/characters/my` | List user's characters |
| GET | `/game/characters/public-list` | List public characters |
| POST | `/game/characters/create` | Create character |
| GET | `/game/characters/:characterId` | Get character details |
| GET | `/game/characters/:characterId?view=sheet` | Get character sheet |
| GET | `/game/characters/:characterId/wizard` | Get character for wizard |
| GET | `/game/characters/:characterId/skills` | Get character skills |
| GET | `/game/characters/public/:characterId` | Get public character |
| PUT | `/game/characters/:characterId` | Update character |
| POST | `/game/characters/:characterId/submit` | Submit for approval |
| POST | `/game/characters/:characterId/select` | Select character |
| DELETE | `/game/characters/:characterId` | Delete character |
| POST | `/game/characters/set-location` | Set character location |
| GET | `/game/characters/:characterId/corporations` | Character corporations |
| GET | `/game/characters/:characterId/skill-points` | Get skill points |
| POST | `/game/characters/:characterId/apply-occupation-bonuses` | Apply occupation bonuses |
| GET | `/game/occupations/:occupationId/check-prerequisites` | Check occupation prerequisites |
| POST | `/game/characters/bot` | Create bot character (AI webhook) |
| POST | `/game/characters/bot/complete` | Complete bot creation (AI webhook) |

### Locations

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/locations` | Get accessible locations |
| GET | `/game/locations/:locationId` | Get location details |
| POST | `/game/locations/:locationId/enter` | Enter location |
| POST | `/game/locations/leave` | Leave location |
| GET | `/game/locations/:locationId/access` | Check access |
| POST | `/game/locations/:locationId/grant-access` | Grant access |
| GET | `/game/locations/:locationId/occupants` | List occupants |
| PATCH | `/game/locations/:locationId/occupant-tag` | Update occupant tag |
| GET | `/game/location-tags` | Get location tags (admin) |

### Messages

| Method | Path | Description |
|--------|------|-------------|
| POST | `/game/messages/send` | Send direct message |
| GET | `/game/messages/inbox` | Get inbox |
| GET | `/game/messages/sent` | Get sent messages |
| GET | `/game/messages/:messageId` | Read message |
| DELETE | `/game/messages/:messageId` | Delete message |
| GET | `/game/messages/unread-count` | Unread count |
| POST | `/game/messages` | Posta ON: nuovo messaggio (`category`: posta/telefonata = 1 destinatario; evento = più destinatari + `title`) |
| POST | `/game/ongame-threads/read-all` | Posta ON: «Segna tutto come letto» |
| POST | `/game/offgame-chats/read-all` | Chat OFF: «Segna tutto come letto» (`lastSeenMessageId` = ultimo messaggio di ogni chat) |
| GET | `/game/ongame-threads/search` | Posta ON: ids delle conversazioni con un messaggio che contiene `q` |
| POST | `/game/ongame-threads/:id/read` | Posta ON: segna letta (conversazione aperta) |
| POST | `/game/ongame-threads/:id/leave` | Posta ON: esce da un evento |
| GET | `/game/offgame-chats/search` | Chat OFF: ids delle chat con un messaggio che contiene `q` |
| POST | `/game/ongame-threads/:id/messages` | Posta ON: risposta in una conversazione (obbligatoria per gli eventi) |
| GET | `/game/ongame-threads` | Posta ON: elenco conversazioni |
| GET | `/game/ongame-threads/:id` | Posta ON: conversazione con messaggi (azzera i non letti) |
| DELETE | `/game/messages/:id` | Posta ON: elimina un proprio messaggio (entro 5 minuti) |
| PATCH | `/game/offgame-chats/:id/avatar` | Chat OFF: foto del gruppo (solo admin, multipart `file`) |
| DELETE | `/game/offgame-chats/:id/members/:characterId` | Chat OFF: rimuove un partecipante (solo admin) |

### Sessions

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/sessions/current` | Get current session |
| GET | `/game/sessions/active` | Get active sessions |
| GET | `/game/sessions/history` | Session history |
| DELETE | `/game/sessions/:sessionId` | Invalidate session |
| DELETE | `/game/sessions/others/all` | Invalidate other sessions |

### Economy

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/economy/bank` | Banca: saldo (contanti, deposito, classe sociale, rendita) |
| POST | `/game/economy/bank/transfer` | Banca: bonifico `{toCharacterId, amount, note?}` dal deposito al deposito (10/min) |
| GET | `/game/economy/bank/transactions` | Banca: registro delle transazioni (`page`, `limit`) |
| GET | `/game/economy/general-store` | Get general store |
| GET | `/game/economy/shops/:locationSlug` | Get shop items |
| POST | `/game/economy/purchase` | Purchase item |
| POST | `/game/economy/shops/:shopId/restock` | Restock shop |
| GET | `/game/economy/transactions` | Transaction history |
| POST | `/game/economy/admin/grant` | Admin money grant |
| POST | `/game/economy/admin/reset-credit` | Admin reset credit |
| GET | `/game/economy/admin/status` | System status |

### Housing

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/housing/districts` | List districts |
| GET | `/game/housing/available/:district` | Available properties |
| GET | `/game/housing/my-properties` | My properties |
| GET | `/game/housing/:propertyId` | Property details |
| POST | `/game/housing/rent` | Rent property |
| POST | `/game/housing/purchase` | Purchase property |
| POST | `/game/housing/:propertyId/pay-rent` | Pay rent |
| PUT | `/game/housing/:propertyId/guests` | Manage guests |

### Corporations

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/corporations` | List corporations |
| GET | `/game/corporations/:corporationId` | Get corporation |
| POST | `/game/corporations/:corporationId/join` | Join corporation |
| POST | `/game/corporations/:corporationId/leave` | Leave corporation |
| GET | `/game/corporations/:corporationId/invitations` | Get invitations |
| PUT | `/game/corporations/:corporationId/invitations/:invitationId` | Handle invitation |

### Skills

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/skills` | Get character skills |
| GET | `/game/skills/categories` | Get skill categories |
| GET | `/game/skills/placeholders` | Get placeholder skills |
| GET | `/game/skills/:skillId` | Get skill details |

### Items

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/items` | Get available items |
| GET | `/game/items/categories` | Get item categories |
| GET | `/game/items/search` | Search items |

### Relationships

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/relationships` | Get relationships |
| GET | `/game/relationships/types` | Get relationship types |
| POST | `/game/relationships` | Propose relationship |
| PUT | `/game/relationships/:relationshipId/respond` | Respond to proposal |
| DELETE | `/game/relationships/:relationshipId` | End relationship |

### Location Chats

| Method | Path | Description |
|--------|------|-------------|
| POST | `/game/chats` | Create chat message |
| GET | `/game/chats/:locationId` | Get chat messages |
| PATCH | `/game/chats/:messageId` | Update message |
| DELETE | `/game/chats/:messageId` | Delete message |
| POST | `/game/chats/social-conflict` | Create social conflict |
| DELETE | `/game/chats/:locationId/clear` | Clear chat (moderation) |
| POST | `/game/chats/bot` | Create bot message |

### Character Creation

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/character-creation-config` | Get creation config |
| GET | `/game/character-creation-config/occupations` | Get occupations |
| GET | `/game/character-creation-config/skills` | Get skills |

### AI Webhooks

| Method | Path | Description |
|--------|------|-------------|
| POST | `/game/webhooks/bot-response` | Bot response callback (Local AI) |

### Presence

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/presence` | Global presence (include `isStaff` e `status`) |
| PATCH | `/game/presence/status` | Cambia lo stato del PROPRIO personaggio: body `{ availableToPlay: boolean, reason?: string (max 80) }`. Permesso `game:presence:status:update`. Broadcast `presence_status_update` |
| POST | `/game/presence/leave` | Cleanup alla chiusura della tab (sendBeacon) |

### Other Game Routes

| Method | Path | Description |
|--------|------|-------------|
| GET | `/game/health` | Health check |
| GET | `/game/occupations` | List occupations |
| GET | `/game/newspaper` | Notizie del giornale valide adesso (max 6, le più recenti per prima). Permesso `game:newspaper:read` |
| GET | `/game/api-docs` | API documentation |

---

## Documents Module (`/documents`)

Document management, semantic search, and favorites.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/documents/routes/list` | List documents |
| GET | `/documents/routes/list-hierarchical` | Hierarchical document list |
| GET | `/documents/semantic-search` | Semantic search (Qdrant) |
| GET | `/documents/ask` | AI-powered Q&A |
| GET | `/documents/:type/:category/:slug` | Get document by path |
| GET | `/documents/:type/:path` | Get document by path |
| GET | `/documents/favorites` | Get user favorites |
| POST | `/documents/:type/:category/:slug/favorite` | Toggle favorite |
| POST | `/documents/:type/:path/favorite` | Toggle favorite |

---

## Admin Module (`/admin`)

Administrative operations: user management, character approval, locations, documents, tickets, system config, audit logs.

### Authentication

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/me` | Get admin user info |
| GET | `/admin/my-characters` | Get user's characters |

### User Management

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/users` | List users |
| GET | `/admin/users/:id` | Get user |
| PATCH | `/admin/users/:id` | Update user |
| POST | `/admin/users/:id/ban` | Ban user |
| DELETE | `/admin/users/:id/ban` | Unban user |
| POST | `/admin/users/:id/roles` | Assign roles |
| PATCH | `/admin/users/:id/permissions` | Update permissions |
| POST | `/admin/users/:id/impersonate` | Impersonate user |
| POST | `/admin/users/:id/restore` | Restore deleted user |

### Character Management

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/characters` | List characters |
| GET | `/admin/characters/pending` | Pending approvals |
| GET | `/admin/characters/:id` | Get character |
| POST | `/admin/characters/:id/approve` | Approve character |
| POST | `/admin/characters/:id/reject` | Reject character |
| PATCH | `/admin/characters/:id` | Update character |
| DELETE | `/admin/characters/:id` | Delete character |
| POST | `/admin/characters/:id/revert-draft` | Revert to draft |
| GET | `/admin/characters/:id/audit` | Character audit log |

### Location Management

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/locations` | List locations |
| GET | `/admin/locations/tags` | Registro chiuso dei tag delle location (`core/location/constants/locationTags.ts`) |
| GET | `/admin/editorial/canon-check` | Revisione di canone (anni, slug, anacronismi, documenti vuoti, luoghi con descrizione breve). Deterministica, sola lettura, sempre attiva |
| POST | `/admin/editorial/ai/locations/:id/suggest-description` | Bozza di descrizione dal modello (con controlli). Non salva. Solo con `ENABLE_IA_EDITORIAL=true` e gateway AI attivo, altrimenti 404 |
| POST | `/admin/editorial/ai/suggest-positions` | Fino a 3 posizioni interne (nome + frase) dal form `{name, description?, tags?, existing?}`: funziona anche in creazione. Non salva |
| POST | `/bot-api/messages` | **[inerte dal 2026-12-19]** Risposta di un bot in chat (servizio AI esterno). `Authorization: Bearer <token per evento>` (firmato con `BOT_SERVICE_SECRET`, valido per UN bot in UNA location, 15 min, ambiente del backend): `characterId`/`locationId` devono coincidere col token (403 altrimenti). Personaggio `system-bot` approvato. 404 se la chat dei bot non è configurata per intero |
| GET | `/bot-api/characters/:id`, `/bot-api/environment`, `/bot-api/knowledge/tags` · POST `/bot-api/knowledge` | **[inerte dal 2026-12-19]** Aspetto pubblico, meteo, tag e conoscenza del mondo per il bot. Stesso token. Inoltrate dall'api-gateway (`/bot-api`) |
| GET | `/admin/bots` | **[inerte dal 2026-12-19]** Elenco dei bot (da bot-service, con location e stato del personaggio), **solo i bot dell'ambiente di questo backend** più il numero di quelli di altri ambienti (`hiddenOtherEnvironments`). Solo con `ENABLE_BOT_CHARACTERS=true` e `character-bot` raggiungibile, altrimenti 404. Permesso `characters.detail.read` |
| POST | `/admin/bots/design` | **[inerte dal 2026-12-19]** Genera la bozza di un bot `{locationId, description}` in **SSE** (`progress` ogni 5 s, poi `result` `{draft, checks, attempts, ms}` o `error`). Non salva. `characters.detail.edit`. Errori di validazione come JSON normale (422 `INSUFFICIENT_INPUT`, 409 `LOCATION_TAKEN`) |
| POST | `/admin/bots` | **[inerte dal 2026-12-19]** Crea il bot `{locationId, draft}`: personaggio approvato dell'utente `system-bot` + scheda e mapping in bot-service + ricarica. 409 se manca l'utente di sistema, il nome è in uso o la location ha già un bot. `characters.detail.approve` |
| POST | `/admin/editorial/ai/documents/:id/generate-seo` | Genera la descrizione SEO dal titolo e dal testo del documento **e la salva** (solo se la bozza supera tutti i controlli, fino a 3 tentativi; 422 `SEO_CHECKS_FAILED` e nulla salvato altrimenti). Permesso `documents.update`. Stesso gating AI |
| PATCH | `/admin/documents/:id/seo-description` | Modifica a mano della descrizione SEO (max 300 caratteri). Permesso `documents.update`. Non fa re-embed; rigenera la pagina ISR |
| POST | `/admin/editorial/ai/locations/:id/suggest-tags` | Tag suggeriti (solo dal registro). Non salva. Stesse condizioni |
| GET | `/admin/locations/:id` | Get location |
| POST | `/admin/locations` | Create location |
| PUT | `/admin/locations/:id` | Update location |
| PATCH | `/admin/locations/:id` | Partial update |
| DELETE | `/admin/locations/:id` | Delete location |

### Document Management

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/documents` | List documents |
| POST | `/admin/documents` | Create document |
| GET | `/admin/documents/:id` | Get document |
| GET | `/admin/documents/:id/with-children` | Get with children |
| PUT | `/admin/documents/reorder` | Reorder documents |
| PATCH | `/admin/documents/:id/move` | Sposta un documento: body `{ parentId: string \| null, beforeId?: string \| null }` (nuovo genitore, `null` = primo livello; `beforeId` = fratello davanti a cui inserire, assente = in coda). Errori 400: `DOCUMENT_MOVE_CYCLE`, `DOCUMENT_MOVE_SUBTYPE_MISMATCH`, `DOCUMENT_MOVE_TYPE_MISMATCH`, `DOCUMENT_MOVE_TOO_DEEP`, `BEFORE_SIBLING_NOT_FOUND` |
| PATCH | `/admin/documents/:id` | Update document |
| DELETE | `/admin/documents/:id` | Delete document |
| PATCH | `/admin/documents/:id/toggle-visibility` | Toggle visibility |
| PATCH | `/admin/documents/:id/toggle-draft` | Toggle draft |
| POST | `/admin/documents/:id/regenerate-chunks` | Regenerate chunks |

### CDN Management

| Method | Path | Description |
|--------|------|-------------|
| POST | `/admin/cdn/upload` | Upload asset |
| DELETE | `/admin/cdn/:id` | Delete asset |
| GET | `/admin/cdn` | List assets |

### Ticket Management

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/tickets/dashboard` | Ticket dashboard |
| GET | `/admin/tickets` | List all tickets |
| GET | `/admin/tickets/my` | My assigned tickets |
| GET | `/admin/tickets/department` | Department tickets |
| GET | `/admin/tickets/department/:dept` | Specific department |
| GET | `/admin/tickets/stats` | Ticket statistics |
| GET | `/admin/tickets/staff` | Staff list |
| GET | `/admin/tickets/:id` | Get ticket |
| PUT | `/admin/tickets/:id/assign` | Assign ticket |
| PUT | `/admin/tickets/:id/reassign` | Reassign ticket |
| PUT | `/admin/tickets/:id/transfer` | Transfer ticket |
| PUT | `/admin/tickets/:id/close` | Close ticket |
| POST | `/admin/tickets/:id/messages` | Add staff message |
| PUT | `/admin/tickets/:id/priority` | Update priority |
| PUT | `/admin/tickets/:id/internal-note` | Update internal note |
| POST | `/admin/tickets/:id/take` | Self-assign ticket |
| POST | `/admin/tickets/:id/release` | Release ticket |
| POST | `/admin/tickets/bulk-assign` | Bulk assign |

### System Configuration

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/system/config` | Get config |
| PATCH | `/admin/system/config` | Update config |
| POST | `/admin/system/broadcast` | Send broadcast |

### Audit Logs & Deleted Records

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/deleted-records` | List deleted records |
| POST | `/admin/deleted-records/restore` | Restore record |
| DELETE | `/admin/deleted-records/:id` | Permanently delete |
| POST | `/admin/deleted-records/bulk-restore` | Bulk restore |

### Other Admin Routes

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/analytics/dashboard` | Analytics dashboard |
| GET | `/admin/analytics/health` | Health check |
| GET | `/admin/corporations` | Corporation management |
| GET | `/admin/housing/properties` | Housing management |
| GET | `/admin/occupations` | Occupation management |
| GET | `/admin/chat/overview` | Chat monitoring |
| GET | `/admin/forum` | Forum management |
| GET | `/admin/experience/overview` | Experience management |
| GET | `/admin/sessions/overview` | Session management |
| GET | `/admin/character-sessions` | Character sessions |
| GET | `/admin/location-actions` | Location actions |
| GET, POST | `/admin/newspaper` | Giornale: elenco (`?status=scheduled|active|expired`, paginato) e creazione. Permesso `newspaper.manage` |
| PATCH, DELETE | `/admin/newspaper/:id` | Modifica (campi non inviati = non toccati, `endsAt: null` toglie la scadenza) ed eliminazione fisica |

---

## Health Check

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Unified backend health check |

---

## Related Documentation

- [Unified Backend Architecture](./unified-backend.md) - Module structure
- [API Gateway](./api-gateway.md) - Proxy configuration
- [Authentication System](./authentication.md) - JWT and permissions
